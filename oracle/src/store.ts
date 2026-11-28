import { PublicKey } from "@solana/web3.js";
import { StoredJob, GigEscrow } from "./types";

/**
 * Job store keyed by on-chain jobId.
 *
 * On-chain, jobIds are only unique per client (escrow PDA seeds are
 * ["gig-escrow", client, job_id]), so two different clients can legitimately
 * use the same jobId. A flat jobId -> job map silently overwrites one escrow
 * with the other, which would let a submission resolve the wrong escrow (or
 * make a victim's job unresolvable until its deadline). To stay correct, each
 * jobId maps to a list of escrows; lookups that need a single job refuse to
 * guess when more than one escrow shares the jobId.
 */
class JobStore {
  private readonly jobs = new Map<string, StoredJob[]>();

  upsert(jobId: string, escrowPubkey: PublicKey, escrow: GigEscrow): void {
    const list = this.jobs.get(jobId) ?? [];
    const idx = list.findIndex((j) => j.escrowPubkey.equals(escrowPubkey));
    const entry: StoredJob = {
      escrowPubkey,
      escrow,
      detectedAt: idx >= 0 ? list[idx].detectedAt : Date.now(),
    };
    if (idx >= 0) list[idx] = entry;
    else list.push(entry);
    this.jobs.set(jobId, list);
  }

  /** All escrows known for a jobId (usually exactly one). */
  getAll(jobId: string): StoredJob[] {
    return this.jobs.get(jobId) ?? [];
  }

  /**
   * The single escrow for a jobId, or undefined when zero or multiple escrows
   * share it. Callers that must act on exactly one escrow should use getAll()
   * and handle the ambiguous case explicitly.
   */
  get(jobId: string): StoredJob | undefined {
    const list = this.jobs.get(jobId);
    return list && list.length === 1 ? list[0] : undefined;
  }

  /**
   * Remove escrows for a jobId. When `escrowPubkey` is given, only that escrow
   * is removed (used when a single escrow resolves while others share the
   * jobId); otherwise every escrow for the jobId is dropped.
   */
  remove(jobId: string, escrowPubkey?: PublicKey): void {
    if (!escrowPubkey) {
      this.jobs.delete(jobId);
      return;
    }
    const list = this.jobs.get(jobId);
    if (!list) return;
    const next = list.filter((j) => !j.escrowPubkey.equals(escrowPubkey));
    if (next.length === 0) this.jobs.delete(jobId);
    else this.jobs.set(jobId, next);
  }

  /** All pending escrows across every jobId. */
  allPending(): StoredJob[] {
    const out: StoredJob[] = [];
    for (const list of this.jobs.values()) {
      for (const j of list) {
        if ("pending" in j.escrow.status) out.push(j);
      }
    }
    return out;
  }

  hasPending(jobId: string): boolean {
    const list = this.jobs.get(jobId);
    return !!list?.some((j) => "pending" in j.escrow.status);
  }

  /** Total number of tracked escrows across all jobIds. */
  size(): number {
    let n = 0;
    for (const list of this.jobs.values()) n += list.length;
    return n;
  }
}

// Singleton — shared across listener and HTTP handlers
export const store = new JobStore();
