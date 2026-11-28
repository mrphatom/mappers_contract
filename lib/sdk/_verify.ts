/* Live verification: spec commitment + freelancer signature, end-to-end.
 * Run: cd lib/sdk && pnpm exec tsx _verify.ts
 */
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import * as anchor from "@coral-xyz/anchor";
import { MappersClient } from "./src/client.js";
import { buildSubmissionMessage, signSubmission } from "./src/spec.js";

const RPC = "http://localhost:8899";
const API = "http://localhost:3000/api";
const ORACLE_URL = "http://localhost:3001";
const ORACLE_KEY = "test-oracle-key";
const ORACLE = new PublicKey("DtJ9aVNHZxynuWwPtdgDJ2wZY8do1CxcYaJCheD6pxEh");

const SPEC = {
  description: "Reply with exactly the token MAPPERS_OK and nothing else.",
  acceptanceCriteria: ["Output is exactly MAPPERS_OK"],
};
const GOOD_DELIVERABLE = "MAPPERS_OK";
const BAD_DELIVERABLE = "this is unrelated garbage";

async function airdrop(conn: Connection, pk: PublicKey, sol = 5) {
  const sig = await conn.requestAirdrop(pk, sol * 1e9);
  await conn.confirmTransaction(sig, "confirmed");
}

async function waitForOracleJob(jobId: string, tries = 30) {
  for (let i = 0; i < tries; i++) {
    const r = await fetch(`${ORACLE_URL}/jobs/${jobId}`, {
      headers: { "x-api-key": ORACLE_KEY },
    });
    if (r.ok) return true;
    await new Promise((r) => setTimeout(r, 2000));
  }
  return false;
}

async function oracleSubmit(body: unknown) {
  const r = await fetch(`${ORACLE_URL}/submit`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": ORACLE_KEY },
    body: JSON.stringify(body),
  });
  return { status: r.status, body: await r.json() };
}

async function apiSubmit(jobId: string, data: unknown) {
  const r = await fetch(`${API}/jobs/${jobId}/submit`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(data),
  });
  return { status: r.status, body: await r.json() };
}

async function main() {
  const conn = new Connection(RPC, "confirmed");
  const client = Keypair.generate();
  const freelancer = Keypair.generate();
  await airdrop(conn, client.publicKey);
  await airdrop(conn, ORACLE, 2); // oracle pays settlement tx fees

  const provider = new anchor.AnchorProvider(conn, new anchor.Wallet(client), {
    commitment: "confirmed",
  });
  const sdk = new MappersClient(provider);
  const results: string[] = [];
  const check = (name: string, ok: boolean, detail = "") => {
    results.push(`${ok ? "PASS" : "FAIL"} ${name} ${detail}`);
    console.log(`${ok ? "✅" : "❌"} ${name} ${detail}`);
  };

  async function createEscrow(jobId: string) {
    const sig = await sdk.initializeJob({
      jobId,
      amount: 10_000_000,
      freelancer: freelancer.publicKey,
      oracle: ORACLE,
      durationSeconds: 86400,
      spec: SPEC,
    });
    await fetch(`${API}/jobs`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jobId,
        clientPubkey: client.publicKey.toBase58(),
        freelancerPubkey: freelancer.publicKey.toBase58(),
        oraclePubkey: ORACLE.toBase58(),
        amountLamports: "10000000",
        description: SPEC.description,
        acceptanceCriteria: SPEC.acceptanceCriteria,
        txSig: sig,
      }),
    });
    const detected = await waitForOracleJob(jobId);
    check(`oracle detected ${jobId}`, detected);
    return sig;
  }

  // ── 1. LEGIT FLOW via api-server ──────────────────────────────────────────
  const job1 = `ok-${Date.now()}`;
  await createEscrow(job1);
  const sig1 = signSubmission(
    freelancer,
    buildSubmissionMessage({
      jobId: job1,
      deliverableType: "text",
      deliverable: GOOD_DELIVERABLE,
    }),
  );
  const r1 = await apiSubmit(job1, {
    deliverable: GOOD_DELIVERABLE,
    deliverableType: "text",
    freelancerSignature: sig1,
    // spec fields in body are ignored — server uses DB spec
    description: "SUBSTITUTED SPEC",
    acceptanceCriteria: ["anything"],
  });
  check(
    "legit submit RELEASED",
    r1.status === 200 && r1.body.outcome === "RELEASE",
    `status=${r1.status} outcome=${r1.body.outcome} err=${r1.body.error ?? ""}`,
  );

  // ── 2. ATTACK: spec substitution (direct oracle) ──────────────────────────
  const job2 = `atk-spec-${Date.now()}`;
  await createEscrow(job2);
  const atkSpec = await oracleSubmit({
    jobId: job2,
    description: "Say the word hello.",
    acceptanceCriteria: ["Output contains hello"],
    deliverable: "hello",
    deliverableType: "text",
    freelancerSignature: "invalid-sig",
  });
  check(
    "spec substitution rejected",
    atkSpec.status === 400 && /spec hash/.test(atkSpec.body.error ?? ""),
    `status=${atkSpec.status} err=${atkSpec.body.error ?? ""}`,
  );

  // ── 3. ATTACK: third-party griefing (valid spec, bad signature) ───────────
  const grief = await oracleSubmit({
    jobId: job2,
    description: SPEC.description,
    acceptanceCriteria: SPEC.acceptanceCriteria,
    deliverable: BAD_DELIVERABLE,
    deliverableType: "text",
    freelancerSignature: "not-a-real-signature",
  });
  check(
    "unsigned/third-party submit rejected",
    grief.status === 403,
    `status=${grief.status} err=${grief.body.error ?? ""}`,
  );

  // ── 4. LEGIT REFUND path: freelancer signs garbage deliverable ────────────
  const sigBad = signSubmission(
    freelancer,
    buildSubmissionMessage({
      jobId: job2,
      deliverableType: "text",
      deliverable: BAD_DELIVERABLE,
    }),
  );
  const rBad = await oracleSubmit({
    jobId: job2,
    description: SPEC.description,
    acceptanceCriteria: SPEC.acceptanceCriteria,
    deliverable: BAD_DELIVERABLE,
    deliverableType: "text",
    freelancerSignature: sigBad,
  });
  check(
    "freelancer-signed bad deliverable -> REFUND",
    rBad.status === 200 && rBad.body.outcome === "REFUND",
    `status=${rBad.status} outcome=${rBad.body.outcome} err=${rBad.body.error ?? ""}`,
  );

  // ── 5. ATTACK: replay signature for different deliverable ─────────────────
  const job3 = `atk-replay-${Date.now()}`;
  await createEscrow(job3);
  const replay = await oracleSubmit({
    jobId: job3,
    description: SPEC.description,
    acceptanceCriteria: SPEC.acceptanceCriteria,
    deliverable: "different content entirely",
    deliverableType: "text",
    freelancerSignature: sig1, // signature was for job1/GOOD_DELIVERABLE
  });
  check(
    "replayed signature rejected",
    replay.status === 403,
    `status=${replay.status} err=${replay.body.error ?? ""}`,
  );

  const failed = results.filter((r) => r.startsWith("FAIL"));
  console.log(
    `\n${results.length - failed.length}/${results.length} checks passed`,
  );
  if (failed.length) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
