import { PublicKey } from "@solana/web3.js";
import BN from "bn.js";
import { ModelVerdict, Verdict } from "./types";

/**
 * Parsed JSON shape returned by both AI models.
 */
export interface ParsedModelResponse {
  verdict: string;
  confidence: number;
  reasoning: string;
  criteria_met: string[];
  criteria_failed: string[];
}

/**
 * Converts a parsed AI response into a typed ModelVerdict.
 */
export function toModelVerdict(
  modelName: string,
  parsed: ParsedModelResponse,
): ModelVerdict {
  return {
    model: modelName,
    verdict: parsed.verdict as Verdict,
    confidence: parsed.confidence,
    reasoning: parsed.reasoning,
    criteriaMet: parsed.criteria_met,
    criteriaFailed: parsed.criteria_failed,
  };
}

/**
 * Derives the Vault PDA for a given client and job ID.
 */
export function deriveVaultPda(
  client: PublicKey,
  jobId: string,
  programId: PublicKey,
): PublicKey {
  const [vaultPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("vault"), client.toBuffer(), Buffer.from(jobId)],
    programId,
  );
  return vaultPda;
}

/**
 * Normalizes a raw decoded GigEscrow account into the oracle's GigEscrow type.
 *
 * The on-chain IDL uses Rust field names: snake_case account fields
 * (job_id, escrow_bump, vault_bump) and PascalCase JobStatus variants
 * (Pending/Completed/Cancelled). Anchor's BorshCoder returns them verbatim,
 * while the rest of the oracle expects camelCase fields and lowercase
 * status keys — without this mapping, escrow.jobId is undefined (breaking
 * store keys, vault PDA derivation, and settlement) and "pending" in
 * escrow.status is always false.
 */
export function normalizeGigEscrow(raw: {
  client: PublicKey;
  freelancer: PublicKey;
  oracle: PublicKey;
  amount: BN;
  jobId?: string;
  job_id?: string;
  status:
    | { pending?: Record<string, never>; Pending?: Record<string, never> }
    | { completed?: Record<string, never>; Completed?: Record<string, never> }
    | { cancelled?: Record<string, never>; Cancelled?: Record<string, never> };
  escrowBump?: number;
  escrow_bump?: number;
  vaultBump?: number;
  vault_bump?: number;
  deadline?: BN;
  specHash?: number[] | Uint8Array;
  spec_hash?: number[] | Uint8Array;
}): import("./types").GigEscrow {
  const s = raw.status as Record<string, unknown>;
  const status = (
    "completed" in s || "Completed" in s
      ? { completed: {} }
      : "cancelled" in s || "Cancelled" in s
        ? { cancelled: {} }
        : { pending: {} }
  ) as import("./types").GigEscrow["status"];

  return {
    client: raw.client,
    freelancer: raw.freelancer,
    oracle: raw.oracle,
    amount: raw.amount,
    jobId: raw.jobId ?? raw.job_id ?? "",
    status,
    escrowBump: raw.escrowBump ?? raw.escrow_bump ?? 0,
    vaultBump: raw.vaultBump ?? raw.vault_bump ?? 0,
    deadline: raw.deadline ?? new BN(0),
    specHash: toSpecHashBytes(raw.spec_hash ?? raw.specHash),
  };
}

function toSpecHashBytes(value: number[] | Uint8Array | undefined): Uint8Array {
  if (value === undefined) return new Uint8Array(32);
  const bytes = value instanceof Uint8Array ? value : Uint8Array.from(value);
  if (bytes.length !== 32) {
    // A malformed spec_hash means the account layout doesn't match the
    // IDL — surface it loudly rather than silently treating the escrow as
    // spec-less (which would make it unresolvable).
    throw new Error(
      `GigEscrow spec_hash must be 32 bytes, got ${bytes.length}`,
    );
  }
  return bytes;
}
