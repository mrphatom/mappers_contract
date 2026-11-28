import {
  Router,
  type IRouter,
  type Request,
  type Response,
  type NextFunction,
} from "express";
import { timingSafeEqual } from "node:crypto";
import bs58 from "bs58";
import { eq, and, sql, type SQL } from "drizzle-orm";
import { db, jobsTable } from "@workspace/db";
import {
  ListJobsQueryParams,
  CreateJobBody,
  GetJobParams,
  GetJobResponse,
  UpdateJobParams,
  UpdateJobBody,
  SubmitDeliverableParams,
  SubmitDeliverableBody,
  SubmitDeliverableResponse,
  GetStatsResponse,
} from "@workspace/api-zod";
import { logger } from "../lib/logger";

const router: IRouter = Router();

const ORACLE_URL = process.env["ORACLE_URL"] ?? "http://localhost:3001";
const ORACLE_API_KEY = process.env["ORACLE_API_KEY"] ?? "";
const WRITE_API_KEY = process.env["API_KEY"] ?? "";

if (!WRITE_API_KEY) {
  logger.warn(
    "API_KEY is not set — job write endpoints (POST/PATCH /jobs, POST /jobs/:id/submit) are unauthenticated. Set API_KEY in production.",
  );
}

function safeKeyEqual(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function isValidPubkey(value: string): boolean {
  try {
    return bs58.decode(value).length === 32;
  } catch {
    return false;
  }
}

/**
 * Optional write protection. Reads stay public (the dashboard lists jobs);
 * mutations require X-API-Key when API_KEY is configured. When it is not
 * configured the endpoints stay open — matching previous behavior — but a
 * startup warning is logged above.
 */
function requireWriteKey(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!WRITE_API_KEY) {
    next();
    return;
  }
  const raw =
    req.headers["x-api-key"] ??
    req.headers["authorization"]?.replace(/^Bearer\s+/i, "");
  const provided = Array.isArray(raw) ? raw[0] : raw;
  if (!provided || !safeKeyEqual(provided, WRITE_API_KEY)) {
    res.status(401).json({ error: "Unauthorized: invalid or missing API key" });
    return;
  }
  next();
}

function parsePagination(req: Request): { limit: number; offset: number } {
  const rawLimit = Number.parseInt(String(req.query["limit"] ?? "100"), 10);
  const rawOffset = Number.parseInt(String(req.query["offset"] ?? "0"), 10);
  const limit = Number.isFinite(rawLimit)
    ? Math.min(Math.max(rawLimit, 1), 500)
    : 100;
  const offset = Number.isFinite(rawOffset) ? Math.max(rawOffset, 0) : 0;
  return { limit, offset };
}

// ─── LIST JOBS ────────────────────────────────────────────────────────────────

router.get("/jobs", async (req, res): Promise<void> => {
  const parsed = ListJobsQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { status, clientPubkey } = parsed.data;

  const conditions: SQL[] = [];
  if (status) conditions.push(eq(jobsTable.status, status));
  if (clientPubkey) conditions.push(eq(jobsTable.clientPubkey, clientPubkey));

  let query = db.select().from(jobsTable).$dynamic();
  if (conditions.length > 0) {
    query = query.where(and(...conditions));
  }

  const { limit, offset } = parsePagination(req);

  const jobs = await query
    .orderBy(jobsTable.createdAt)
    .limit(limit)
    .offset(offset);
  res.json(jobs);
});

// ─── CREATE JOB ───────────────────────────────────────────────────────────────

router.post("/jobs", requireWriteKey, async (req, res): Promise<void> => {
  const parsed = CreateJobBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const {
    jobId,
    clientPubkey,
    freelancerPubkey,
    oraclePubkey,
    amountLamports,
    description,
    acceptanceCriteria,
    txSig,
  } = parsed.data;

  // Pubkeys are stored verbatim and later surfaced to clients — reject
  // anything that is not a canonical 32-byte base58 Solana address.
  for (const [name, value] of [
    ["clientPubkey", clientPubkey],
    ["freelancerPubkey", freelancerPubkey],
    ["oraclePubkey", oraclePubkey],
  ] as const) {
    if (!isValidPubkey(value)) {
      res
        .status(400)
        .json({ error: `${name} is not a valid Solana public key` });
      return;
    }
  }

  try {
    const [job] = await db
      .insert(jobsTable)
      .values({
        jobId,
        clientPubkey,
        freelancerPubkey,
        oraclePubkey,
        amountLamports,
        status: "pending",
        description: description ?? null,
        acceptanceCriteria: acceptanceCriteria
          ? JSON.stringify(acceptanceCriteria)
          : null,
        txSig: txSig ?? null,
      })
      .returning();

    req.log.info({ jobId }, "Job registered");
    res.status(201).json(GetJobResponse.parse(job));
  } catch (err) {
    // jobs.job_id has a UNIQUE constraint — surface duplicates as 409, not 500.
    // drizzle-orm wraps pg errors in DrizzleQueryError, so the SQLSTATE lives
    // on err.cause, not err itself.
    const pgCode =
      typeof err === "object" && err !== null
        ? ((err as { code?: string }).code ??
          (err as { cause?: { code?: string } }).cause?.code)
        : undefined;
    if (pgCode === "23505") {
      res
        .status(409)
        .json({ error: "A job with this jobId is already registered" });
      return;
    }
    throw err;
  }
});

// ─── GET JOB ─────────────────────────────────────────────────────────────────

router.get("/jobs/:jobId", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.jobId)
    ? req.params.jobId[0]
    : req.params.jobId;
  const params = GetJobParams.safeParse({ jobId: raw });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [job] = await db
    .select()
    .from(jobsTable)
    .where(eq(jobsTable.jobId, params.data.jobId));

  if (!job) {
    res.status(404).json({ error: "Job not found" });
    return;
  }

  res.json(GetJobResponse.parse(job));
});

// ─── UPDATE JOB ───────────────────────────────────────────────────────────────

router.patch(
  "/jobs/:jobId",
  requireWriteKey,
  async (req, res): Promise<void> => {
    const raw = Array.isArray(req.params.jobId)
      ? req.params.jobId[0]
      : req.params.jobId;
    const params = UpdateJobParams.safeParse({ jobId: raw });
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }

    const parsed = UpdateJobBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }

    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (parsed.data.status !== undefined)
      updates["status"] = parsed.data.status;
    if (parsed.data.txSig !== undefined) updates["txSig"] = parsed.data.txSig;
    if (parsed.data.description !== undefined)
      updates["description"] = parsed.data.description;

    const [job] = await db
      .update(jobsTable)
      .set(updates)
      .where(eq(jobsTable.jobId, params.data.jobId))
      .returning();

    if (!job) {
      res.status(404).json({ error: "Job not found" });
      return;
    }

    res.json(GetJobResponse.parse(job));
  },
);

// ─── SUBMIT DELIVERABLE ───────────────────────────────────────────────────────

router.post(
  "/jobs/:jobId/submit",
  requireWriteKey,
  async (req, res): Promise<void> => {
    const raw = Array.isArray(req.params.jobId)
      ? req.params.jobId[0]
      : req.params.jobId;
    const params = SubmitDeliverableParams.safeParse({ jobId: raw });
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }

    const parsed = SubmitDeliverableBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }

    const { jobId } = params.data;

    // The verification spec comes from the server-side job record — never
    // from the request body — so a caller cannot substitute an easier spec
    // at submission time. The oracle additionally checks the spec against
    // the hash committed on-chain at initialize_job.
    const [job] = await db
      .select()
      .from(jobsTable)
      .where(eq(jobsTable.jobId, jobId))
      .limit(1);

    if (!job) {
      res.status(404).json({ error: "Job not found" });
      return;
    }

    if (!job.description || !job.acceptanceCriteria) {
      res.status(400).json({
        error:
          "Job has no registered spec (description/acceptanceCriteria). It cannot be verified — settle manually or refund after the on-chain deadline.",
      });
      return;
    }

    let acceptanceCriteria: string[];
    try {
      const parsedCriteria: unknown = JSON.parse(job.acceptanceCriteria);
      if (
        !Array.isArray(parsedCriteria) ||
        !parsedCriteria.every((c) => typeof c === "string")
      ) {
        throw new Error("not a string array");
      }
      acceptanceCriteria = parsedCriteria;
    } catch {
      res.status(500).json({ error: "Stored acceptanceCriteria is corrupt" });
      return;
    }

    let oracleResult: unknown;
    let oracleStatus = 200;
    try {
      const oracleRes = await fetch(`${ORACLE_URL}/submit`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(ORACLE_API_KEY ? { "X-API-Key": ORACLE_API_KEY } : {}),
        },
        body: JSON.stringify({
          jobId,
          description: job.description,
          acceptanceCriteria,
          deliverable: parsed.data.deliverable,
          deliverableType: parsed.data.deliverableType,
          freelancerSignature: parsed.data.freelancerSignature,
        }),
      });
      oracleStatus = oracleRes.status;
      oracleResult = await oracleRes.json();
    } catch (err) {
      req.log.warn(
        { err, jobId },
        "Oracle unreachable — returning stub escalation",
      );
      const stub = SubmitDeliverableResponse.parse({
        success: false,
        jobId,
        outcome: null,
        txSig: null,
        error:
          "Oracle is not reachable. Ensure the oracle middleware is running with valid API keys.",
      });
      res.status(503).json(stub);
      return;
    }

    // Forward the oracle's own error responses (401/404/409/500) instead of
    // masking them as a 500 "unexpected shape".
    if (oracleStatus >= 400) {
      res.status(oracleStatus).json(oracleResult);
      return;
    }

    // The oracle omits txSig/error keys when unset, but the generated
    // schema declares them required-nullable — normalize before parsing or
    // every successful settlement would 500 here (after settling on-chain).
    const normalized =
      typeof oracleResult === "object" && oracleResult !== null
        ? {
            ...(oracleResult as Record<string, unknown>),
            outcome: (oracleResult as { outcome?: unknown }).outcome ?? null,
            txSig: (oracleResult as { txSig?: unknown }).txSig ?? null,
            error: (oracleResult as { error?: unknown }).error ?? null,
          }
        : oracleResult;
    const result = SubmitDeliverableResponse.safeParse(normalized);
    if (!result.success) {
      res.status(500).json({ error: "Unexpected oracle response shape" });
      return;
    }

    if (result.data.outcome === "RELEASE") {
      await db
        .update(jobsTable)
        .set({
          status: "completed",
          txSig: result.data.txSig ?? null,
          updatedAt: new Date(),
        })
        .where(eq(jobsTable.jobId, jobId));
    } else if (result.data.outcome === "REFUND") {
      await db
        .update(jobsTable)
        .set({
          status: "cancelled",
          txSig: result.data.txSig ?? null,
          updatedAt: new Date(),
        })
        .where(eq(jobsTable.jobId, jobId));
    }

    req.log.info(
      { jobId, outcome: result.data.outcome },
      "Deliverable submitted",
    );
    res.json(result.data);
  },
);

// ─── STATS ────────────────────────────────────────────────────────────────────

router.get("/stats", async (_req, res): Promise<void> => {
  const rows = await db
    .select({
      status: jobsTable.status,
      count: sql<number>`cast(count(*) as int)`,
      totalLamports: sql<string>`coalesce(sum(cast(${jobsTable.amountLamports} as bigint))::text, '0')`,
    })
    .from(jobsTable)
    .groupBy(jobsTable.status);

  let total = 0;
  let pending = 0;
  let completed = 0;
  let cancelled = 0;
  let pendingLamports = BigInt(0);

  for (const row of rows) {
    total += row.count;
    if (row.status === "pending") {
      pending = row.count;
      pendingLamports = BigInt(row.totalLamports ?? "0");
    } else if (row.status === "completed") {
      completed = row.count;
    } else if (row.status === "cancelled") {
      cancelled = row.count;
    }
  }

  res.json(
    GetStatsResponse.parse({
      total,
      pending,
      completed,
      cancelled,
      totalEscrowedLamports: pendingLamports.toString(),
    }),
  );
});

// ─── ORACLE HEALTH PROXY ──────────────────────────────────────────────────────

router.get("/oracle/health", async (_req, res): Promise<void> => {
  try {
    const oracleRes = await fetch(`${ORACLE_URL}/health`);
    const body = await oracleRes.json();
    res.json(body);
  } catch (err) {
    logger.warn({ err }, "Oracle health check failed");
    res.status(503).json({
      status: "unreachable",
      pendingJobs: 0,
      timestamp: new Date().toISOString(),
    });
  }
});

export default router;
