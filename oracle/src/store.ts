import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { dirname } from "node:path";
import { PublicKey } from "@solana/web3.js";
import BN from "bn.js";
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
 *
 * The store is persisted to a JSON file (debounced, atomic rename) so a
 * restart does not lose track of pending escrows — without it, jobs detected
 * by the listener would become unresolvable through /submit until their
 * on-chain deadline. Pass `null` to disable persistence (tests).
 */

// ─── PERSISTENCE SERIALIZATION ────────────────────────────────────────────────

interface SerializedEscrow {
  client: string;
  freelancer: string;
  oracle: string;
  amount: string;
  jobId: string;
  status: "pending" | "completed" | "cancelled";
  escrowBump: number;
  vaultBump: number;
  deadline: string;
  specHash: string; // hex
}

interface SerializedJob {
  jobId: string;
  escrowPubkey: string;
  detectedAt: number;
  escrow: SerializedEscrow;
}

interface SerializedStore {
  version: 1;
  jobs: SerializedJob[];
}

function statusToString(
  status: GigEscrow["status"],
): SerializedEscrow["status"] {
  if ("completed" in status) return "completed";
  if ("cancelled" in status) return "cancelled";
  return "pending";
}

function stringToStatus(s: SerializedEscrow["status"]): GigEscrow["status"] {
  return { [s]: {} } as GigEscrow["status"];
}

function serializeJob(job: StoredJob): SerializedJob {
  const { escrow } = job;
  return {
    jobId: job.escrow.jobId,
    escrowPubkey: job.escrowPubkey.toBase58(),
    detectedAt: job.detectedAt,
    escrow: {
      client: escrow.client.toBase58(),
      freelancer: escrow.freelancer.toBase58(),
      oracle: escrow.oracle.toBase58(),
      amount: escrow.amount.toString(),
      jobId: escrow.jobId,
      status: statusToString(escrow.status),
      escrowBump: escrow.escrowBump,
      vaultBump: escrow.vaultBump,
      deadline: escrow.deadline.toString(),
      specHash: Buffer.from(escrow.specHash).toString("hex"),
    },
  };
}

function deserializeJob(raw: SerializedJob): StoredJob | null {
  try {
    return {
      escrowPubkey: new PublicKey(raw.escrowPubkey),
      detectedAt: raw.detectedAt,
      escrow: {
        client: new PublicKey(raw.escrow.client),
        freelancer: new PublicKey(raw.escrow.freelancer),
        oracle: new PublicKey(raw.escrow.oracle),
        amount: new BN(raw.escrow.amount),
        jobId: raw.escrow.jobId,
        status: stringToStatus(raw.escrow.status),
        escrowBump: raw.escrow.escrowBump,
        vaultBump: raw.escrow.vaultBump,
        deadline: new BN(raw.escrow.deadline),
        specHash:
          typeof raw.escrow.specHash === "string"
            ? Buffer.from(raw.escrow.specHash, "hex")
            : new Uint8Array(32),
      },
    };
  } catch {
    return null; // corrupt entry — skip rather than fail boot
  }
}

const PERSIST_DEBOUNCE_MS = 250;

class JobStore {
  private readonly jobs = new Map<string, StoredJob[]>();
  private readonly persistPath: string | null;
  private persistTimer: NodeJS.Timeout | null = null;

  constructor(persistPath: string | null = null) {
    this.persistPath = persistPath;
    if (this.persistPath) this.load();
  }

  private load(): void {
    const path = this.persistPath;
    if (!path || !existsSync(path)) return;
    try {
      const raw = JSON.parse(readFileSync(path, "utf8")) as SerializedStore;
      if (raw.version !== 1 || !Array.isArray(raw.jobs)) return;
      let restored = 0;
      for (const entry of raw.jobs) {
        const job = deserializeJob(entry);
        if (!job) continue;
        const list = this.jobs.get(job.escrow.jobId) ?? [];
        list.push(job);
        this.jobs.set(job.escrow.jobId, list);
        restored++;
      }
      if (restored > 0) {
        console.log(`[store] Restored ${restored} escrow(s) from ${path}`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[store] Could not load ${path}: ${msg} — starting empty`);
    }
  }

  private schedulePersist(): void {
    if (!this.persistPath || this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.persist();
    }, PERSIST_DEBOUNCE_MS);
    // Don't keep the process alive solely for a pending write.
    this.persistTimer.unref?.();
  }

  private persist(): void {
    const path = this.persistPath;
    if (!path) return;
    try {
      const jobs: SerializedJob[] = [];
      for (const list of this.jobs.values()) {
        for (const job of list) jobs.push(serializeJob(job));
      }
      const payload: SerializedStore = { version: 1, jobs };
      mkdirSync(dirname(path), { recursive: true });
      const tmp = `${path}.tmp`;
      writeFileSync(tmp, JSON.stringify(payload));
      renameSync(tmp, path);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[store] Failed to persist to ${path}: ${msg}`);
    }
  }

  /** Flush any pending debounced write immediately (shutdown/tests). */
  flush(): void {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    this.persist();
  }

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
    this.schedulePersist();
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
      if (this.jobs.delete(jobId)) this.schedulePersist();
      return;
    }
    const list = this.jobs.get(jobId);
    if (!list) return;
    const next = list.filter((j) => !j.escrowPubkey.equals(escrowPubkey));
    if (next.length === 0) this.jobs.delete(jobId);
    else this.jobs.set(jobId, next);
    this.schedulePersist();
  }

  /** All tracked escrows across every jobId (pending and resolved). */
  all(): StoredJob[] {
    const out: StoredJob[] = [];
    for (const list of this.jobs.values()) out.push(...list);
    return out;
  }

  /** All pending escrows across every jobId. */
  allPending(): StoredJob[] {
    return this.all().filter((j) => "pending" in j.escrow.status);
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

// Singleton — shared across listener, poller, and HTTP handlers.
// Persistence is enabled by default (ORACLE_STORE_PATH, default
// ./oracle-store.json) and disabled under the test runner.
const defaultStorePath =
  process.env.NODE_ENV === "test" || process.env.VITEST
    ? null
    : (process.env.ORACLE_STORE_PATH ?? "./oracle-store.json");

export const store = new JobStore(defaultStorePath);
