import { PublicKey } from "@solana/web3.js";
import { BN } from "@coral-xyz/anchor";

// ─── ON-CHAIN TYPES ───────────────────────────────────────────────────────────

export type JobStatus =
  | { pending: Record<string, never> }
  | { completed: Record<string, never> }
  | { cancelled: Record<string, never> };

export function isJobPending(status: JobStatus): boolean {
  return "pending" in status;
}

export function isJobCompleted(status: JobStatus): boolean {
  return "completed" in status;
}

export function isJobCancelled(status: JobStatus): boolean {
  return "cancelled" in status;
}

export interface GigEscrowAccount {
  client: PublicKey;
  freelancer: PublicKey;
  oracle: PublicKey;
  amount: BN;
  jobId: string;
  status: JobStatus;
  escrowBump: number;
  vaultBump: number;
  /** Unix timestamp after which anyone may call `refund_after_timeout`. */
  deadline: BN;
  /**
   * SHA-256 commitment to the job spec committed at initialization.
   * All-zero means no spec was committed — the oracle will refuse to
   * auto-settle such escrows.
   */
  specHash: Uint8Array;
}

export interface FetchedEscrow {
  publicKey: PublicKey;
  account: GigEscrowAccount;
}

// ─── INSTRUCTION PARAMS ───────────────────────────────────────────────────────

export interface JobSpec {
  /** Job brief the deliverable is verified against. */
  description: string;
  /** Conditions the deliverable must satisfy. */
  acceptanceCriteria: string[];
}

export interface InitializeJobParams {
  jobId: string;
  amount: BN | number | bigint;
  freelancer: PublicKey;
  oracle: PublicKey;
  /** Settlement window in seconds. Program enforces 3,600–15,552,000. Defaults to 7 days. */
  durationSeconds?: BN | number | bigint;
  /**
   * The job spec to commit on-chain (SHA-256 hash stored in the escrow).
   * The oracle only auto-settles submissions whose spec hashes to this
   * commitment, so omitting it leaves the escrow unresolvable by the
   * oracle — pass `specHash` directly to commit a precomputed hash.
   */
  spec?: JobSpec;
  /** Precomputed 32-byte spec hash (alternative to `spec`). */
  specHash?: Uint8Array;
}

export interface ReleasePaymentParams {
  escrowPubkey: PublicKey;
  escrow: GigEscrowAccount;
}

export interface CancelJobParams {
  escrowPubkey: PublicKey;
  escrow: GigEscrowAccount;
}

export interface RefundAfterTimeoutParams {
  escrowPubkey: PublicKey;
  escrow: GigEscrowAccount;
}

// ─── ORACLE HTTP API TYPES ────────────────────────────────────────────────────

export type DeliverableType = "url" | "ipfs" | "text" | "json";

export interface SubmitRequest {
  jobId: string;
  description: string;
  acceptanceCriteria: string[];
  deliverable: string;
  deliverableType: DeliverableType;
  /**
   * Base58 ed25519 signature by the escrow's freelancer key over
   * `buildSubmissionMessage(...)` — proves the designated freelancer
   * authored this submission and prevents griefing by third parties.
   */
  freelancerSignature: string;
}

export type ConsensusOutcome = "RELEASE" | "REFUND" | "ESCALATE";

export interface SubmitResponse {
  success: boolean;
  jobId: string;
  outcome?: ConsensusOutcome;
  txSig?: string;
  error?: string;
}

export interface OracleHealthResponse {
  status: string;
  pendingJobs: number;
  timestamp: string;
}

export interface OracleJobResponse {
  jobId: string;
  escrowPubkey: string;
  client: string;
  freelancer: string;
  amount: string;
  status: "pending" | "completed" | "cancelled";
  detectedAt: number;
}
