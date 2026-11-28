import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  beforeAll,
  afterAll,
} from "vitest";
import { PublicKey, Keypair } from "@solana/web3.js";
import BN from "bn.js";
import nacl from "tweetnacl";
import bs58 from "bs58";
import request from "supertest";
import express, { Request, Response, NextFunction } from "express";
import rateLimit from "express-rate-limit";
import { store } from "../store";
import { verifySubmissionRequest } from "../submitAuth";
import { computeSpecHash, buildSubmissionMessage } from "../spec";
import {
  GigEscrow,
  StoredJob,
  SubmissionArtifact,
  ConsensusResult,
} from "../types";

// ─── HELPERS ──────────────────────────────────────────────────────────────────

// A real ed25519 keypair stands in for the escrow's freelancer; submissions
// must be signed by it (the oracle verifies the signature on-chain identity).
const FREELANCER = Keypair.generate();

const TEST_SPEC = {
  description: "Build something",
  acceptanceCriteria: ["Responsive"],
};
const TEST_SPEC_HASH = computeSpecHash(
  TEST_SPEC.description,
  TEST_SPEC.acceptanceCriteria,
);

function signSubmission(
  jobId: string,
  deliverable: string,
  deliverableType: string,
  keypair: Keypair = FREELANCER,
): string {
  const message = buildSubmissionMessage({
    jobId,
    deliverableType,
    deliverable,
  });
  const signature = nacl.sign.detached(
    Buffer.from(message, "utf8"),
    keypair.secretKey,
  );
  return bs58.encode(signature);
}

/** A fully valid /submit body for the default TEST_SPEC. */
function validSubmitBody(
  jobId: string,
  overrides: Record<string, unknown> = {},
) {
  const deliverable = "https://example.com";
  const deliverableType = "url";
  return {
    jobId,
    description: TEST_SPEC.description,
    acceptanceCriteria: TEST_SPEC.acceptanceCriteria,
    deliverable,
    deliverableType,
    freelancerSignature: signSubmission(jobId, deliverable, deliverableType),
    ...overrides,
  };
}

function makeEscrow(overrides: Partial<GigEscrow> = {}): GigEscrow {
  return {
    client: PublicKey.default,
    freelancer: FREELANCER.publicKey,
    oracle: PublicKey.default,
    amount: new BN(2_000_000_000),
    jobId: "http-test-001",
    status: { pending: {} },
    escrowBump: 255,
    vaultBump: 254,
    deadline: new BN(1_800_000_000),
    specHash: TEST_SPEC_HASH,
    ...overrides,
  };
}

// ─── BUILD A MINIMAL EXPRESS APP ──────────────────────────────────────────────
// We recreate the route handlers from index.ts without the bootstrap/sentry/listener
// dependencies. This tests the HTTP layer in isolation.

function buildTestApp(
  mockRunConsensus?: (
    job: StoredJob,
    artifact: SubmissionArtifact,
  ) => Promise<ConsensusResult>,
  mockReleasePayment?: (job: StoredJob) => Promise<string>,
  mockCancelJob?: (job: StoredJob) => Promise<string>,
) {
  const app = express();
  app.use(express.json());

  app.get("/health", (_req: Request, res: Response) => {
    res.json({
      status: "ok",
      pendingJobs: store.size(),
      timestamp: new Date().toISOString(),
    });
  });

  app.get("/jobs/:jobId", (req: Request, res: Response) => {
    const { jobId } = req.params;
    const job = store.get(jobId);

    if (!job) {
      res.status(404).json({ error: "Job not found in oracle store" });
      return;
    }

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

  // Mirror the production per-jobId throttle so the test app satisfies the
  // same rate-limiting contract CodeQL enforces on auth-adjacent routes.
  const submitLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 1000,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => {
      const jobId = (req.body as { jobId?: string } | undefined)?.jobId;
      return typeof jobId === "string" && jobId.length > 0
        ? `job:${jobId}`
        : "anon";
    },
  });

  app.post("/submit", submitLimiter, async (req: Request, res: Response) => {
    const body = req.body;

    if (
      !body.jobId ||
      !body.description ||
      !Array.isArray(body.acceptanceCriteria) ||
      body.acceptanceCriteria.length === 0 ||
      !body.deliverable ||
      !body.deliverableType ||
      !body.freelancerSignature
    ) {
      res.status(400).json({
        success: false,
        jobId: body.jobId ?? "",
        error:
          "Missing required fields: jobId, description, acceptanceCriteria, deliverable, deliverableType, freelancerSignature",
      });
      return;
    }

    const job = store.get(body.jobId);

    if (!job) {
      res.status(404).json({
        success: false,
        jobId: body.jobId,
        error:
          "Job not found. Either the job does not exist, has already been resolved, or the oracle has not yet detected the on-chain event. If just initialized, wait a few seconds and retry.",
      });
      return;
    }

    if (!("pending" in job.escrow.status)) {
      res.status(409).json({
        success: false,
        jobId: body.jobId,
        error:
          "Job is no longer in Pending state. It has already been resolved.",
      });
      return;
    }

    const auth = verifySubmissionRequest(job, body);
    if (!auth.ok) {
      res.status(auth.status).json({
        success: false,
        jobId: body.jobId,
        error: auth.error,
      });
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

    try {
      const result = await mockRunConsensus!(job, artifact);
      let txSig: string | undefined;

      if (result.outcome === "RELEASE") {
        txSig = await mockReleasePayment!(job);
        store.remove(body.jobId);
      } else if (result.outcome === "REFUND") {
        txSig = await mockCancelJob!(job);
        store.remove(body.jobId);
      }

      res.json({
        success: true,
        jobId: body.jobId,
        outcome: result.outcome,
        txSig,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({
        success: false,
        jobId: body.jobId,
        error: `Internal oracle error: ${message}`,
      });
    }
  });

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    res.status(500).json({ error: "Internal server error" });
  });

  return app;
}

// ─── TEST SUITE ───────────────────────────────────────────────────────────────

describe("HTTP endpoints", () => {
  beforeEach(() => {
    // Clear the store
    for (const job of store.allPending()) {
      store.remove(job.escrow.jobId);
    }
  });

  // ── /health ───────────────────────────────────────────────────────────────

  describe("GET /health", () => {
    it("returns 200 with status ok and pending job count", async () => {
      const app = buildTestApp();

      const res = await request(app).get("/health");

      expect(res.status).toBe(200);
      expect(res.body.status).toBe("ok");
      expect(res.body.pendingJobs).toBe(0);
      expect(res.body.timestamp).toBeDefined();
    });

    it("reflects pending job count", async () => {
      store.upsert(
        "health-job-1",
        PublicKey.default,
        makeEscrow({ jobId: "health-job-1" }),
      );

      const app = buildTestApp();
      const res = await request(app).get("/health");

      expect(res.body.pendingJobs).toBe(1);
      store.remove("health-job-1");
    });
  });

  // ── /jobs/:jobId ──────────────────────────────────────────────────────────

  describe("GET /jobs/:jobId", () => {
    it("returns 404 for unknown job", async () => {
      const app = buildTestApp();
      const res = await request(app).get("/jobs/unknown-id");

      expect(res.status).toBe(404);
      expect(res.body.error).toContain("Job not found");
    });

    it("returns job details for existing job", async () => {
      const escrow = makeEscrow({ jobId: "job-detail-1" });
      store.upsert("job-detail-1", PublicKey.default, escrow);

      const app = buildTestApp();
      const res = await request(app).get("/jobs/job-detail-1");

      expect(res.status).toBe(200);
      expect(res.body.jobId).toBe("job-detail-1");
      expect(res.body.escrowPubkey).toBe(PublicKey.default.toBase58());
      expect(res.body.amount).toBe("2000000000");
      expect(res.body.status).toEqual({ pending: {} });

      store.remove("job-detail-1");
    });
  });

  // ── POST /submit ──────────────────────────────────────────────────────────

  describe("POST /submit", () => {
    it("returns 400 when required fields are missing", async () => {
      const app = buildTestApp();
      const res = await request(app).post("/submit").send({
        jobId: "test",
        // missing other fields
      });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toContain("Missing required fields");
    });

    it("returns 400 when acceptanceCriteria is empty", async () => {
      const app = buildTestApp();
      const res = await request(app)
        .post("/submit")
        .send(validSubmitBody("test", { acceptanceCriteria: [] }));

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it("returns 404 when job is not in store", async () => {
      const app = buildTestApp();
      const res = await request(app)
        .post("/submit")
        .send(validSubmitBody("not-in-store"));

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toContain("Job not found");
    });

    it("returns 409 when job is not pending", async () => {
      store.upsert(
        "completed-job",
        PublicKey.default,
        makeEscrow({ jobId: "completed-job", status: { completed: {} } }),
      );

      const app = buildTestApp();
      const res = await request(app)
        .post("/submit")
        .send(validSubmitBody("completed-job"));

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toContain("no longer in Pending state");
      store.remove("completed-job");
    });

    it("returns RELEASE outcome and removes job from store", async () => {
      store.upsert(
        "release-me",
        PublicKey.default,
        makeEscrow({ jobId: "release-me" }),
      );

      const mockConsensus = vi.fn().mockResolvedValue({
        outcome: "RELEASE",
        geminiVerdict: {
          model: "gemini",
          verdict: "APPROVED",
          confidence: 0.95,
          reasoning: "Good",
          criteriaMet: ["A"],
          criteriaFailed: [],
        },
        claudeVerdict: {
          model: "claude",
          verdict: "APPROVED",
          confidence: 0.9,
          reasoning: "Good",
          criteriaMet: ["A"],
          criteriaFailed: [],
        },
        reasoning: "Both approved",
        processedAt: Date.now(),
      });
      const mockRelease = vi.fn().mockResolvedValue("tx-sig-release-123");

      const app = buildTestApp(mockConsensus, mockRelease);
      const res = await request(app)
        .post("/submit")
        .send(validSubmitBody("release-me"));

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.outcome).toBe("RELEASE");
      expect(res.body.txSig).toBe("tx-sig-release-123");
      expect(store.get("release-me")).toBeUndefined();
    });

    it("returns REFUND outcome and removes job from store", async () => {
      store.upsert(
        "refund-me",
        PublicKey.default,
        makeEscrow({ jobId: "refund-me" }),
      );

      const mockConsensus = vi.fn().mockResolvedValue({
        outcome: "REFUND",
        geminiVerdict: {
          model: "gemini",
          verdict: "REJECTED",
          confidence: 0.85,
          reasoning: "Bad",
          criteriaMet: [],
          criteriaFailed: ["A"],
        },
        claudeVerdict: {
          model: "claude",
          verdict: "REJECTED",
          confidence: 0.8,
          reasoning: "Bad",
          criteriaMet: [],
          criteriaFailed: ["A"],
        },
        reasoning: "Both rejected",
        processedAt: Date.now(),
      });
      const mockCancel = vi.fn().mockResolvedValue("tx-sig-cancel-456");

      const app = buildTestApp(mockConsensus, undefined, mockCancel);
      const res = await request(app)
        .post("/submit")
        .send(validSubmitBody("refund-me"));

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.outcome).toBe("REFUND");
      expect(res.body.txSig).toBe("tx-sig-cancel-456");
      expect(store.get("refund-me")).toBeUndefined();
    });

    it("returns ESCALATE outcome without on-chain action", async () => {
      store.upsert(
        "escalate-me",
        PublicKey.default,
        makeEscrow({ jobId: "escalate-me" }),
      );

      const mockConsensus = vi.fn().mockResolvedValue({
        outcome: "ESCALATE",
        geminiVerdict: {
          model: "gemini",
          verdict: "APPROVED",
          confidence: 0.95,
          reasoning: "Good",
          criteriaMet: ["A"],
          criteriaFailed: [],
        },
        claudeVerdict: {
          model: "claude",
          verdict: "REJECTED",
          confidence: 0.85,
          reasoning: "Bad",
          criteriaMet: [],
          criteriaFailed: ["A"],
        },
        reasoning: "Divergent",
        processedAt: Date.now(),
      });

      const app = buildTestApp(mockConsensus);
      const res = await request(app)
        .post("/submit")
        .send(validSubmitBody("escalate-me"));

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.outcome).toBe("ESCALATE");
      expect(res.body.txSig).toBeUndefined();
      // Job should still be in store (not removed on ESCALATE)
      expect(store.get("escalate-me")).toBeDefined();
      store.remove("escalate-me");
    });

    it("returns 500 when consensus throws an error", async () => {
      store.upsert(
        "error-job",
        PublicKey.default,
        makeEscrow({ jobId: "error-job" }),
      );

      const mockConsensus = vi
        .fn()
        .mockRejectedValue(new Error("AI service unavailable"));

      const app = buildTestApp(mockConsensus);
      const res = await request(app)
        .post("/submit")
        .send(validSubmitBody("error-job"));

      expect(res.status).toBe(500);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toContain("AI service unavailable");
      store.remove("error-job");
    });

    it("returns 400 when jobId is missing from body", async () => {
      const app = buildTestApp();
      const res = await request(app)
        .post("/submit")
        .send({
          description: "Build something",
          acceptanceCriteria: ["Responsive"],
          deliverable: "https://example.com",
          deliverableType: "url",
        });

      expect(res.status).toBe(400);
      expect(res.body.jobId).toBe("");
    });

    it("returns 400 when the submitted spec does not match the on-chain commitment", async () => {
      store.upsert(
        "spec-mismatch",
        PublicKey.default,
        makeEscrow({ jobId: "spec-mismatch" }),
      );

      const mockConsensus = vi.fn();
      const app = buildTestApp(mockConsensus);
      const res = await request(app)
        .post("/submit")
        .send(
          validSubmitBody("spec-mismatch", {
            // Freelancer tries to substitute an easier spec post-hoc.
            description: "Say the word hello",
            acceptanceCriteria: ["Output contains hello"],
          }),
        );

      expect(res.status).toBe(400);
      expect(res.body.error).toContain("spec hash committed on-chain");
      // The LLM must never be called for an unauthenticated spec.
      expect(mockConsensus).not.toHaveBeenCalled();
      store.remove("spec-mismatch");
    });

    it("returns 403 when the signature is not from the escrow freelancer", async () => {
      store.upsert(
        "bad-sig",
        PublicKey.default,
        makeEscrow({ jobId: "bad-sig" }),
      );

      const mockConsensus = vi.fn();
      const app = buildTestApp(mockConsensus);
      const res = await request(app)
        .post("/submit")
        .send(
          validSubmitBody("bad-sig", {
            // Signed by an attacker keypair, not the escrow's freelancer.
            freelancerSignature: signSubmission(
              "bad-sig",
              "https://example.com",
              "url",
              Keypair.generate(),
            ),
          }),
        );

      expect(res.status).toBe(403);
      expect(res.body.error).toContain("freelancerSignature");
      expect(mockConsensus).not.toHaveBeenCalled();
      store.remove("bad-sig");
    });

    it("returns 403 when the signature was made for different content", async () => {
      store.upsert(
        "replay-sig",
        PublicKey.default,
        makeEscrow({ jobId: "replay-sig" }),
      );

      const mockConsensus = vi.fn();
      const app = buildTestApp(mockConsensus);
      const res = await request(app)
        .post("/submit")
        .send(
          validSubmitBody("replay-sig", {
            // Valid freelancer signature, but over a different deliverable —
            // must not authorize this one.
            freelancerSignature: signSubmission(
              "replay-sig",
              "https://example.com/other",
              "url",
            ),
          }),
        );

      expect(res.status).toBe(403);
      expect(mockConsensus).not.toHaveBeenCalled();
      store.remove("replay-sig");
    });

    it("returns 409 when the escrow has no committed spec hash", async () => {
      store.upsert(
        "no-spec",
        PublicKey.default,
        makeEscrow({ jobId: "no-spec", specHash: new Uint8Array(32) }),
      );

      const mockConsensus = vi.fn();
      const app = buildTestApp(mockConsensus);
      const res = await request(app)
        .post("/submit")
        .send(validSubmitBody("no-spec"));

      expect(res.status).toBe(409);
      expect(res.body.error).toContain("no committed spec hash");
      expect(mockConsensus).not.toHaveBeenCalled();
      store.remove("no-spec");
    });
  });
});
