import { PublicKey } from "@solana/web3.js";
import { config } from "./config";
import { store } from "./store";
import { connection } from "./chain";
import { tryDecodeGigEscrow } from "./listener";

const PROGRAM_ID = new PublicKey(config.solana.programId);

/**
 * RPC reconciler — the durability safety net for job detection.
 *
 * The gRPC listener is low-latency but single-vendor (Helius) and lossy:
 * stream drops, oracle restarts, or provider outages mean missed
 * initialize_job events, leaving escrows unresolvable through /submit
 * until their on-chain deadline. This poller periodically re-reads every
 * account owned by the program via plain RPC and reconciles the store:
 *
 *   - pending on-chain  -> upsert (covers missed gRPC events)
 *   - resolved on-chain -> remove (covers missed close events)
 *   - account gone      -> remove (escrow closed after release/refund)
 *
 * It also heals the store after a restart when the gRPC stream replays
 * nothing, and it is the *only* detection path when HELIUS_GRPC_ENDPOINT
 * is not configured.
 */
export async function reconcileOnce(): Promise<number> {
  const accounts = await connection.getProgramAccounts(PROGRAM_ID, {
    commitment: "confirmed",
  });

  const seen = new Set<string>();
  let pending = 0;

  for (const { pubkey, account } of accounts) {
    const data =
      account.data instanceof Buffer
        ? account.data
        : Buffer.from(account.data as Uint8Array);
    const escrow = tryDecodeGigEscrow(data);
    if (!escrow) continue;

    seen.add(pubkey.toBase58());
    if ("pending" in escrow.status) {
      pending++;
      store.upsert(escrow.jobId, pubkey, escrow);
    } else {
      store.remove(escrow.jobId, pubkey);
    }
  }

  // Escrows that resolved or timed out are closed on-chain and disappear
  // from getProgramAccounts — drop any stale store entries for them.
  for (const job of store.all()) {
    if (!seen.has(job.escrowPubkey.toBase58())) {
      store.remove(job.escrow.jobId, job.escrowPubkey);
    }
  }

  return pending;
}

let timer: NodeJS.Timeout | null = null;
let running = false;

async function tick(): Promise<void> {
  if (running) return; // don't overlap slow RPC calls
  running = true;
  try {
    const pending = await reconcileOnce();
    console.log(`[poller] Reconciled — ${pending} pending escrow(s) on-chain`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[poller] Reconcile failed: ${msg}`);
  } finally {
    running = false;
  }
}

export function startPoller(): void {
  const intervalMs = config.chain.pollIntervalSeconds * 1000;
  if (intervalMs <= 0) {
    console.log("[poller] Disabled (ORACLE_POLL_INTERVAL_SECONDS=0)");
    return;
  }
  console.log(
    `[poller] RPC reconciler active — every ${config.chain.pollIntervalSeconds}s`,
  );
  void tick(); // immediate first reconcile on boot
  timer = setInterval(() => void tick(), intervalMs);
  timer.unref?.();
}

export function stopPoller(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
