import { sha256 } from "@noble/hashes/sha256";
import { bytesToHex, hexToBytes, utf8ToBytes } from "@noble/hashes/utils";
import { Keypair } from "@solana/web3.js";
import bs58 from "bs58";
import nacl from "tweetnacl";

/**
 * Canonical job-spec commitment — the single source of truth shared by the
 * SDK (which computes it at `initialize_job` time) and the oracle (which
 * recomputes it at `/submit` time and compares against the on-chain
 * `spec_hash`). Any drift between the two implementations silently breaks
 * verification, so the encoding is deliberately simple and unambiguous:
 *
 *   SHA-256 over:
 *     u32be(byteLen(description)) || utf8(description)
 *     u32be(criteriaCount)
 *     for each criterion: u32be(byteLen(c)) || utf8(c)
 *
 * Length prefixes make the encoding injective — no pair of distinct specs
 * can produce the same byte stream.
 */
export function computeSpecHash(
  description: string,
  acceptanceCriteria: string[],
): Uint8Array {
  const parts: Uint8Array[] = [];

  const descBytes = utf8ToBytes(description);
  const descLen = new Uint8Array(4);
  new DataView(descLen.buffer).setUint32(0, descBytes.length, false);
  parts.push(descLen, descBytes);

  const count = new Uint8Array(4);
  new DataView(count.buffer).setUint32(0, acceptanceCriteria.length, false);
  parts.push(count);

  for (const criterion of acceptanceCriteria) {
    const cBytes = utf8ToBytes(criterion);
    const cLen = new Uint8Array(4);
    new DataView(cLen.buffer).setUint32(0, cBytes.length, false);
    parts.push(cLen, cBytes);
  }

  const total = parts.reduce((n, p) => n + p.length, 0);
  const buf = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    buf.set(p, offset);
    offset += p.length;
  }

  return sha256(buf);
}

/** SHA-256 of the deliverable body, hex-encoded. Bound into the signature. */
export function computeDeliverableHash(deliverable: string): string {
  return bytesToHex(sha256(utf8ToBytes(deliverable)));
}

/**
 * The exact byte string the freelancer's ed25519 key must sign to authorize
 * a submission. Binding jobId + deliverable type + deliverable hash means a
 * signature cannot be replayed for a different job or deliverable. The spec
 * itself needs no binding here — the oracle already enforces that the
 * submitted spec hashes to the on-chain commitment before checking the
 * signature.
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
 * Sign a submission message with the freelancer keypair. Returns the
 * base58-encoded ed25519 signature to send as `freelancerSignature`.
 */
export function signSubmission(keypair: Keypair, message: string): string {
  const signature = nacl.sign.detached(
    utf8ToBytes(message),
    keypair.secretKey,
  ) as Uint8Array;
  return bs58.encode(signature);
}

/** Verify a base58 submission signature against a Solana pubkey (base58). */
export function verifySubmissionSignature(params: {
  message: string;
  signatureBase58: string;
  signerPubkeyBase58: string;
}): boolean {
  try {
    const messageBytes = utf8ToBytes(params.message);
    const signature = bs58.decode(params.signatureBase58);
    const publicKey = bs58.decode(params.signerPubkeyBase58);
    return nacl.sign.detached.verify(messageBytes, signature, publicKey);
  } catch {
    return false;
  }
}

/** Zero-filled spec hash — "no spec committed" sentinel. */
export const EMPTY_SPEC_HASH = new Uint8Array(32);

/** True when a 32-byte spec hash is the all-zero sentinel. */
export function isEmptySpecHash(hash: Uint8Array): boolean {
  return hash.every((b) => b === 0);
}

/** Parse a hex spec hash (64 chars) into bytes. */
export function specHashFromHex(hex: string): Uint8Array {
  const bytes = hexToBytes(hex);
  if (bytes.length !== 32) {
    throw new Error(`spec hash must be 32 bytes, got ${bytes.length}`);
  }
  return bytes;
}
