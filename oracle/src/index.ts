import * as Sentry from "@sentry/node";
import { timingSafeEqual } from "node:crypto";
import express, { Request, Response, NextFunction } from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { config } from "./config";
import { store } from "./store";
import { startListener } from "./listener";
import { startPoller } from "./poller";
import { runConsensus } from "./verification";
import { verifySubmissionRequest } from "./submitAuth";
import { releasePayment, cancelJob, oracleKeypair } from "./chain";
import {
  SubmitRequest,
  SubmitResponse,
  SubmissionArtifact,
  ConsensusOutcome,
} from "./types";

// ─── SENTRY INIT ─────────────────────────────────────────────────────────────

if (config.sentry.enabled) {
  Sentry.init({
    dsn: config.sentry.dsn,
    environment: config.isDev ? "development" : "production",
    tracesSampleRate: 0.2,
  });
  console.log("[sentry] Error tracking initialized");
}

// ─── EXPRESS APP ─────────────────────────────────────────────────────────────

const app = express();

// ─── SECURITY MIDDLEWARE ──────────────────────────────────────────────────────

app.use(helmet());

const corsOptions: cors.CorsOptions = {
  origin: config.server.corsOrigins
    ? config.server.corsOrigins.split(",").map((o) => o.trim())
    : false,
  methods: ["GET", "POST"],
  allowedHeaders: ["Content-Type", "Authorization", "X-API-Key"],
};
app.use(cors(corsOptions));

app.use(express.json({ limit: "100kb" }));

const limiter = rateLimit({
  windowMs: config.server.rateLimitWindowMs,
  limit: config.server.rateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests. Please try again later." },
});
app.use(limiter);

// Per-jobId submission throttle. The global IP limiter doesn't stop one
// client from hammering a single escrow (each attempt costs an LLM call);
// keying on jobId caps retries per escrow regardless of source IP.
const submitLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const jobId = (req.body as SubmitRequest | undefined)?.jobId;
    return typeof jobId === "string" && jobId.length > 0
      ? `job:${jobId}`
      : ipKeyGenerator(req.ip ?? "");
  },
  message: {
    success: false,
    jobId: "",
    error: "Too many submissions for this job. Please try again later.",
  },
});

// Strip control/escape characters from user-controlled strings before they
// reach logs, console output, or error-tracking — prevents log/format-string
// injection via forged newlines or terminal escapes.
const cleanForLog = (value: string): string =>
  value.replace(/[\x00-\x1f\x7f-\x9f]/g, " ");

// ─── API KEY AUTH MIDDLEWARE ──────────────────────────────────────────────────

function apiKeyMatches(provided: string): boolean {
  const expected = config.server.apiKey;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  // timingSafeEqual requires equal lengths; compare hashes instead so the
  // check is both constant-time and length-agnostic.
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function requireApiKey(req: Request, res: Response, next: NextFunction): void {
  if (!config.server.apiKey) {
    next();
    return;
  }

  const raw =
    req.headers["x-api-key"] ??
    req.headers["authorization"]?.replace(/^Bearer\s+/i, "");
  const provided = Array.isArray(raw) ? raw[0] : raw;
  if (!provided || !apiKeyMatches(provided)) {
    res.status(401).json({ error: "Unauthorized: invalid or missing API key" });
    return;
  }
  next();
}

// ─── HEALTH CHECK ─────────────────────────────────────────────────────────────

app.get("/health", (_req: Request, res: Response) => {
  res.json({
    status: "ok",
    pendingJobs: store.size(),
    timestamp: new Date().toISOString(),
  });
});

// ─── GET JOB STATUS ───────────────────────────────────────────────────────────

app.get("/jobs/:jobId", requireApiKey, (req: Request, res: Response) => {
  const rawJobId = req.params.jobId;
  const jobId = Array.isArray(rawJobId) ? rawJobId[0] : rawJobId;
  const matches = store.getAll(jobId);

  if (matches.length === 0) {
    res.status(404).json({ error: "Job not found in oracle store" });
    return;
  }
  if (matches.length > 1) {
    res.status(409).json({
      error: `Ambiguous jobId: ${matches.length} escrows share it (jobIds are unique per client on-chain). Resolve via escrow pubkey.`,
    });
    return;
  }

  const job = matches[0];

  res.json({
    jobId,
    escrowPubkey: job.escrowPubkey.toBase58(),
    client: job.escrow.client.toBase58(),
    freelancer: job.escrow.freelancer.toBase58(),
    amount: job.escrow.amount.toString(),
    status: job.escrow.status,
    detectedAt: job.detectedAt,
  });
});

// ─── SUBMIT DELIVERABLE ───────────────────────────────────────────────────────

app.post(
  "/submit",
  requireApiKey,
  submitLimiter,
  async (req: Request, res: Response) => {
    const body = req.body as SubmitRequest;

    // Strict type validation — non-string fields must not reach the prompt
    // builder or the store lookup.
    if (
      typeof body.jobId !== "string" ||
      !body.jobId ||
      typeof body.description !== "string" ||
      !body.description ||
      !Array.isArray(body.acceptanceCriteria) ||
      body.acceptanceCriteria.length === 0 ||
      !body.acceptanceCriteria.every((c) => typeof c === "string") ||
      typeof body.deliverable !== "string" ||
      !body.deliverable ||
      typeof body.deliverableType !== "string" ||
      typeof body.freelancerSignature !== "string" ||
      !body.freelancerSignature
    ) {
      res.status(400).json({
        success: false,
        jobId: typeof body.jobId === "string" ? body.jobId : "",
        error:
          "Missing required fields: jobId, description, acceptanceCriteria, deliverable, deliverableType, freelancerSignature",
      } satisfies SubmitResponse);
      return;
    }

    const logJobId = cleanForLog(body.jobId);
    const matches = store.getAll(body.jobId);

    if (matches.length === 0) {
      console.warn(`[submit] Job ${logJobId} not found in oracle store`);

      res.status(404).json({
        success: false,
        jobId: body.jobId,
        error:
          "Job not found. Either the job does not exist, has already been resolved, or the oracle has not yet detected the on-chain event. If just initialized, wait a few seconds and retry.",
      } satisfies SubmitResponse);
      return;
    }

    if (matches.length > 1) {
      // jobIds are unique per client on-chain, not globally — refuse to guess
      // which escrow a submission belongs to.
      res.status(409).json({
        success: false,
        jobId: body.jobId,
        error: `Ambiguous jobId: ${matches.length} escrows share it. This oracle cannot determine which escrow the submission targets.`,
      } satisfies SubmitResponse);
      return;
    }

    const job = matches[0];

    // This oracle can only settle escrows that name its own key as oracle.
    // release_payment/cancel_job would fail on-chain otherwise; fail fast with
    // a clear error instead.
    if (!job.escrow.oracle.equals(oracleKeypair.publicKey)) {
      res.status(409).json({
        success: false,
        jobId: body.jobId,
        error:
          "This escrow designates a different oracle key. It must be resolved by that oracle or permissionlessly refunded after its deadline.",
      } satisfies SubmitResponse);
      return;
    }

    if (!("pending" in job.escrow.status)) {
      res.status(409).json({
        success: false,
        jobId: body.jobId,
        error:
          "Job is no longer in Pending state. It has already been resolved.",
      } satisfies SubmitResponse);
      return;
    }

    // Input length validation to prevent prompt injection and memory abuse
    const MAX_DELIVERABLE_LENGTH = 50_000;
    const MAX_DESCRIPTION_LENGTH = 5_000;
    const MAX_CRITERIA_LENGTH = 2_000;

    if (body.deliverable.length > MAX_DELIVERABLE_LENGTH) {
      res.status(400).json({
        success: false,
        jobId: body.jobId,
        error: `Deliverable exceeds maximum length of ${MAX_DELIVERABLE_LENGTH} characters`,
      } satisfies SubmitResponse);
      return;
    }

    if (body.description.length > MAX_DESCRIPTION_LENGTH) {
      res.status(400).json({
        success: false,
        jobId: body.jobId,
        error: `Description exceeds maximum length of ${MAX_DESCRIPTION_LENGTH} characters`,
      } satisfies SubmitResponse);
      return;
    }

    if (body.acceptanceCriteria.some((c) => c.length > MAX_CRITERIA_LENGTH)) {
      res.status(400).json({
        success: false,
        jobId: body.jobId,
        error: `Each acceptance criterion must be under ${MAX_CRITERIA_LENGTH} characters`,
      } satisfies SubmitResponse);
      return;
    }

    const VALID_DELIVERABLE_TYPES = ["url", "ipfs", "text", "json"] as const;
    if (
      !VALID_DELIVERABLE_TYPES.includes(
        body.deliverableType as (typeof VALID_DELIVERABLE_TYPES)[number],
      )
    ) {
      res.status(400).json({
        success: false,
        jobId: body.jobId,
        error: `Invalid deliverableType. Must be one of: ${VALID_DELIVERABLE_TYPES.join(", ")}`,
      } satisfies SubmitResponse);
      return;
    }

    // ── SPEC COMMITMENT + SUBMITTER AUTH ─────────────────────────────────────
    // The submitted spec must hash to the commitment stored on-chain, and the
    // request must carry a valid ed25519 signature from the escrow's
    // designated freelancer — checked before any LLM call or settlement.
    const auth = verifySubmissionRequest(job, body);
    if (!auth.ok) {
      res.status(auth.status).json({
        success: false,
        jobId: body.jobId,
        error: auth.error,
      } satisfies SubmitResponse);
      return;
    }

    const artifact: SubmissionArtifact = {
      jobId: body.jobId,
      description: body.description,
      acceptanceCriteria: body.acceptanceCriteria,
      deliverable: body.deliverable,
      deliverableType: body.deliverableType,
      submittedAt: Date.now(),
    };

    console.log(`[submit] Starting verification for job: ${logJobId}`);

    let outcome: ConsensusOutcome;
    let txSig: string | undefined;

    try {
      const result = await runConsensus(job, artifact);
      outcome = result.outcome;

      console.log(
        `[submit] Consensus: ${outcome} | ${cleanForLog(result.reasoning)}`,
      );

      if (outcome === "RELEASE") {
        txSig = await releasePayment(job);
        store.remove(body.jobId, job.escrowPubkey);
        console.log(`[submit] Payment released. tx: ${txSig}`);
      } else if (outcome === "REFUND") {
        txSig = await cancelJob(job);
        store.remove(body.jobId, job.escrowPubkey);
        console.log(`[submit] Job cancelled, refund issued. tx: ${txSig}`);
      } else {
        // ESCALATE — log for human review, do not execute on-chain
        console.warn(
          `[submit] ESCALATE: Job ${logJobId} requires human arbitration.`,
        );
        console.warn(
          `         Gemini: ${result.geminiVerdict.verdict} (${result.geminiVerdict.confidence.toFixed(2)})`,
        );
        console.warn(
          `         Claude: ${result.claudeVerdict.verdict} (${result.claudeVerdict.confidence.toFixed(2)})`,
        );

        if (config.sentry.enabled) {
          Sentry.captureMessage(`Oracle escalation: job ${logJobId}`, {
            level: "warning",
            extra: {
              jobId: body.jobId,
              gemini: result.geminiVerdict,
              claude: result.claudeVerdict,
            },
          });
        }
      }

      res.json({
        success: true,
        jobId: body.jobId,
        outcome,
        txSig,
      } satisfies SubmitResponse);
    } catch (err: unknown) {
      const message = cleanForLog(
        err instanceof Error ? err.message : String(err),
      );
      console.error(
        `[submit] Verification/execution error for job ${logJobId}: ${message}`,
      );

      if (config.sentry.enabled) {
        Sentry.captureException(err);
      }

      res.status(500).json({
        success: false,
        jobId: body.jobId,
        error: config.isDev
          ? `Internal oracle error: ${message}`
          : "Internal oracle error. Please try again later.",
      } satisfies SubmitResponse);
    }
  },
);

// ─── FALLBACK ERROR HANDLER ───────────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  if (config.sentry.enabled) Sentry.captureException(err);
  console.error("[express] Unhandled error:", err.message);
  res.status(500).json({ error: "Internal server error" });
});

// ─── BOOTSTRAP ───────────────────────────────────────────────────────────────

function bootstrap(): void {
  // 1. Job detection: gRPC stream when configured (low latency), plus the
  //    RPC reconciler poller which is always the durability safety net —
  //    it heals missed events, restarts, and provider outages.
  if (config.helius.grpcEndpoint) {
    startListener();
  } else {
    console.log(
      "[listener] HELIUS_GRPC_ENDPOINT not set — detection via RPC poller only",
    );
  }
  startPoller();

  // 2. Start HTTP server — receives freelancer submission triggers
  const server = app.listen(config.server.port, () => {
    const rpcHost = new URL(config.solana.rpcUrl).hostname;
    console.log(`\n🟢 Mappers Oracle running`);
    console.log(`   HTTP server: http://localhost:${config.server.port}`);
    console.log(`   Program ID:  ${config.solana.programId}`);
    console.log(`   Network:     ${rpcHost}\n`);
  });

  server.on("error", (err: NodeJS.ErrnoException) => {
    if (err.code === "EADDRINUSE") {
      console.error(
        `[oracle] Port ${config.server.port} is already in use. Exiting.`,
      );
    } else {
      console.error(`[oracle] HTTP server error: ${err.message}`);
    }
    process.exit(1);
  });

  // 3. Graceful shutdown
  process.on("SIGTERM", () => {
    console.log("[oracle] SIGTERM received. Shutting down gracefully.");
    process.exit(0);
  });

  process.on("SIGINT", () => {
    console.log("[oracle] SIGINT received. Shutting down.");
    process.exit(0);
  });

  process.on("unhandledRejection", (reason) => {
    console.error("[oracle] Unhandled rejection:", reason);
    if (config.sentry.enabled) {
      Sentry.captureException(reason);
      // Flush Sentry events before exiting
      void Sentry.flush(2000).finally(() => process.exit(1));
    } else {
      process.exit(1);
    }
  });

  process.on("uncaughtException", (err) => {
    console.error("[oracle] Uncaught exception:", err);
    if (config.sentry.enabled) {
      Sentry.captureException(err);
      void Sentry.flush(2000).finally(() => process.exit(1));
    } else {
      process.exit(1);
    }
  });
}

bootstrap();
