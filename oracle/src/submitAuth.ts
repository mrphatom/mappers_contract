import { StoredJob, SubmitRequest } from "./types";
import {
  computeSpecHash,
  buildSubmissionMessage,
  verifySubmissionSignature,
  isEmptySpecHash,
} from "./spec";

export type SubmissionAuthResult =
  { ok: true } | { ok: false; status: number; error: string };

/**
 * Authorize a /submit request against the escrow's on-chain commitments.
 *
 * Two independent checks, both required before any LLM call or settlement:
 *
 * 1. SPEC COMMITMENT — the submitted spec (description + acceptance
 *    criteria) must SHA-256-hash to the `spec_hash` the client committed
 *    on-chain at initialize_job. Without this, a freelancer could submit
 *    an easier spec than the client agreed to and be paid for it.
 *
 * 2. SUBMITTER AUTHENTICATION — the request must carry a valid ed25519
 *    signature from the escrow's designated freelancer key over the
 *    canonical submission message. Without this, anyone could force a
 *    REFUND (cancel_job) on a pending job or spam verification attempts.
 */
export function verifySubmissionRequest(
  job: StoredJob,
  body: SubmitRequest,
): SubmissionAuthResult {
  const { escrow } = job;

  if (isEmptySpecHash(escrow.specHash)) {
    return {
      ok: false,
      status: 409,
      error:
        "This escrow has no committed spec hash. It cannot be verified by the oracle — it must be settled manually by the client or refunded after its deadline.",
    };
  }

  const submittedSpecHash = computeSpecHash(
    body.description,
    body.acceptanceCriteria,
  );
  if (!Buffer.from(submittedSpecHash).equals(Buffer.from(escrow.specHash))) {
    return {
      ok: false,
      status: 400,
      error:
        "Submitted spec does not match the spec hash committed on-chain at escrow creation.",
    };
  }

  const message = buildSubmissionMessage({
    jobId: body.jobId,
    deliverableType: body.deliverableType,
    deliverable: body.deliverable,
  });
  if (
    !verifySubmissionSignature({
      message,
      signatureBase58: body.freelancerSignature,
      freelancer: escrow.freelancer,
    })
  ) {
    return {
      ok: false,
      status: 403,
      error:
        "Invalid freelancerSignature — submissions must be signed by the escrow's designated freelancer key.",
    };
  }

  return { ok: true };
}
