import { createHash } from "node:crypto";
import { Keypair } from "@solana/web3.js";
import nacl from "tweetnacl";
import bs58 from "bs58";

/**
 * Canonical job-spec commitment — MUST stay byte-identical to
 * `computeSpecHash` in lib/sdk/src/spec.ts. The SDK computes this at
 * `initialize_job` time; the oracle recomputes it at `/submit` time and
 * compares against the on-chain `spec_hash`. Any drift silently breaks
 * verification.
 *
 *   SHA-256 over:
 *     u32be(byteLen(description)) || utf8(description)
 *     u32be(criteriaCount)
 *     for each criterion: u32be(byteLen(c)) || utf8(c)
 */
export function computeSpecHash(
  description: string,
  acceptanceCriteria: string[],
): Buffer {
  const parts: Buffer[] = [];

  const descBytes = Buffer.from(description, "utf8");
  const descLen = Buffer.alloc(4);
  descLen.writeUInt32BE(descBytes.length, 0);
  parts.push(descLen, descBytes);

  const count = Buffer.alloc(4);
  count.writeUInt32BE(acceptanceCriteria.length, 0);
  parts.push(count);

  for (const criterion of acceptanceCriteria) {
    const cBytes = Buffer.from(criterion, "utf8");
    const cLen = Buffer.alloc(4);
    cLen.writeUInt32BE(cBytes.length, 0);
    parts.push(cLen, cBytes);
  }

  return createHash("sha256").update(Buffer.concat(parts)).digest();
}

/** SHA-256 of the deliverable body, hex-encoded. Bound into the signature. */
export function computeDeliverableHash(deliverable: string): string {
  return createHash("sha256").update(deliverable, "utf8").digest("hex");
}

/**
 * The exact byte string the freelancer's ed25519 key must sign to authorize
 * a submission — identical to `buildSubmissionMessage` in the SDK.
 */
export function buildSubmissionMessage(params: {
  jobId: string;
  deliverableType: string;
  deliverable: string;
}): string {
  return [
    "mappers:submit:v1",
    params.jobId,
    params.deliverableType,
    computeDeliverableHash(params.deliverable),
  ].join("\n");
}

/**
 * Verify a base58 ed25519 signature over the submission message against the
 * escrow's designated freelancer pubkey. Returns false on any malformed
 * input rather than throwing.
 */
export function verifySubmissionSignature(params: {
  message: string;
  signatureBase58: string;
  freelancer: Keypair["publicKey"];
}): boolean {
  try {
    const signature = bs58.decode(params.signatureBase58);
    if (signature.length !== 64) return false;
    return nacl.sign.detached.verify(
      Buffer.from(params.message, "utf8"),
      signature,
      params.freelancer.toBytes(),
    );
  } catch {
    return false;
  }
}

/** True when a spec hash is the all-zero "no spec committed" sentinel. */
export function isEmptySpecHash(hash: Uint8Array): boolean {
  return hash.length === 32 && hash.every((b) => b === 0);
}
