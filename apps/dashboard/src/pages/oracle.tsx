import {
  RefreshCw,
  Activity,
  Cpu,
  Network,
  BarChart3,
  Zap,
} from "lucide-react";
import { motion } from "framer-motion";
import { useGetOracleHealth, useGetStats } from "@workspace/api-client-react";
import { formatLamports } from "@/lib/format";
import { Reveal, CountUp, EASE } from "@/components/motion";
import { Panel, InfoRow } from "@/components/ui-bits";

function StatusOrb({ ok, loading }: { ok: boolean | null; loading: boolean }) {
  if (loading)
    return (
      <div className="relative">
        <div className="w-4 h-4 rounded-full bg-white/20 animate-pulse" />
      </div>
    );
  if (ok === null)
    return (
      <div className="relative">
        <div className="absolute inset-0 rounded-full bg-amber-400/30 animate-ping" />
        <div className="w-4 h-4 rounded-full bg-amber-400" />
      </div>
    );
  return (
    <div className="relative">
      {ok && (
        <div className="absolute inset-0 rounded-full bg-[#2dffb3]/40 animate-ping" />
      )}
      <div
        className={`w-4 h-4 rounded-full ${ok ? "bg-[#2dffb3] shadow-[0_0_14px_rgba(45,255,179,0.7)]" : "bg-rose-500 shadow-[0_0_14px_rgba(251,113,133,0.6)]"}`}
      />
    </div>
  );
}

/* Consensus visualization: two model bars */
function ModelBars({ pending }: { pending: number }) {
  const active = pending > 0;
  return (
    <div className="px-5 md:px-6 py-5 space-y-4">
      {[
        { name: "Gemini", role: "primary judge", color: "#7dd3fc", w: 92 },
        { name: "Claude", role: "independent judge", color: "#a855f7", w: 88 },
      ].map((m, i) => (
        <div key={m.name}>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[10px] font-mono text-white/55">
              {m.name} <span className="text-white/25">· {m.role}</span>
            </span>
            <span className="text-[9px] font-mono" style={{ color: m.color }}>
              {active ? "consensus active" : "standby"}
            </span>
          </div>
          <div className="h-1 rounded-full bg-white/[0.05] overflow-hidden">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${m.w}%` }}
              transition={{ duration: 1.1, delay: 0.3 + i * 0.15, ease: EASE }}
              className="h-full rounded-full"
              style={{
                background: `linear-gradient(90deg, ${m.color}55, ${m.color})`,
              }}
            />
          </div>
        </div>
      ))}
      <p className="text-[9px] font-mono text-white/25 leading-relaxed pt-1">
        Models never see each other's output — divergent verdicts escalate to
        human arbitration instead of settling.
      </p>
    </div>
  );
}

export default function Oracle() {
  const {
    data: health,
    isLoading: healthLoading,
    error: healthError,
    refetch,
    isFetching,
  } = useGetOracleHealth({
    query: { refetchInterval: 15_000, queryKey: ["oracle-health"] },
  });
  const { data: stats } = useGetStats();

  const isUp = health?.status === "ok" || health?.status === "healthy";
  const isUnreachable = !!healthError || health?.status === "unreachable";

  const statusLabel = healthLoading
    ? "Checking…"
    : isUnreachable
      ? "Unreachable"
      : isUp
        ? "Online"
        : "Degraded";

  const orbState = healthLoading
    ? null
    : isUnreachable
      ? false
      : isUp
        ? true
        : null;
  const pending = health?.pendingJobs ?? 0;

  return (
    <div className="flex-1 flex flex-col">
      {/* Header */}
      <div className="relative px-5 md:px-10 pt-8 md:pt-10 pb-8 border-b border-white/[0.05] overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-r from-[#a855f7]/[0.05] via-transparent to-[#2dffb3]/[0.04] pointer-events-none" />
        <div className="relative max-w-4xl mx-auto">
          <Reveal>
            <span className="eyebrow !text-[#a855f7]/80 block mb-2">
              Verification middleware
            </span>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <h1 className="display text-3xl md:text-5xl font-bold tracking-tight text-white">
                Oracle
              </h1>
              <motion.button
                onClick={() => refetch()}
                disabled={isFetching}
                whileTap={{ scale: 0.96 }}
                className="btn-ghost !min-h-[42px] disabled:opacity-40"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isFetching ? "animate-spin" : ""}`}
                />
                <span className="hidden sm:inline">Refresh</span>
              </motion.button>
            </div>
            <p className="text-[11px] font-mono text-white/35 mt-2">
              Dual-model consensus · spec-hash gated · signature verified
            </p>
          </Reveal>
        </div>
      </div>

      <div className="flex-1 px-5 md:px-10 py-8 max-w-4xl mx-auto w-full">
        <div className="space-y-5">
          {/* Status hero */}
          <Reveal>
            <div
              className={`glass rounded-2xl overflow-hidden transition-all duration-500 relative ${
                isUp ? "shadow-[0_0_50px_rgba(45,255,179,0.06)]" : ""
              }`}
            >
              <div
                className={`absolute inset-x-0 top-0 h-px transition-colors duration-500 ${
                  isUp
                    ? "bg-gradient-to-r from-transparent via-[#2dffb3]/50 to-transparent"
                    : "bg-gradient-to-r from-transparent via-rose-400/50 to-transparent"
                }`}
              />
              <div className="flex flex-col sm:flex-row">
                <div className="flex-1 p-6 md:p-8">
                  <div className="flex items-center gap-3 mb-4">
                    <StatusOrb ok={orbState} loading={healthLoading} />
                    <span
                      className={`display text-2xl md:text-3xl font-bold tracking-tight ${
                        healthLoading
                          ? "text-white/30"
                          : isUnreachable
                            ? "text-rose-400"
                            : isUp
                              ? "text-[#2dffb3]"
                              : "text-amber-300"
                      }`}
                    >
                      {statusLabel}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-4">
                    <div>
                      <span className="eyebrow block mb-1">Pending</span>
                      <span className="display text-2xl font-bold text-white tabular-nums">
                        {healthLoading ? "—" : <CountUp value={pending} />}
                      </span>
                    </div>
                    <div>
                      <span className="eyebrow block mb-1">Poll</span>
                      <span className="display text-2xl font-bold text-white">
                        5s
                      </span>
                    </div>
                    <div>
                      <span className="eyebrow block mb-1">Rate cap</span>
                      <span className="display text-2xl font-bold text-white">
                        20/hr
                      </span>
                    </div>
                  </div>
                </div>
                <div className="sm:w-64 border-t sm:border-t-0 sm:border-l border-white/[0.05] bg-white/[0.015]">
                  <ModelBars pending={pending} />
                </div>
              </div>
            </div>
          </Reveal>

          {/* Offline banner */}
          {isUnreachable && (
            <Reveal delay={0.06}>
              <div className="glass rounded-2xl overflow-hidden border-rose-400/25">
                <div className="px-5 py-3.5 border-b border-rose-400/20 bg-rose-400/[0.06]">
                  <p className="text-xs font-mono font-bold text-rose-400 flex items-center gap-2">
                    <Zap className="w-3.5 h-3.5" /> Oracle not reachable
                  </p>
                </div>
                <div className="p-5 space-y-3">
                  <p className="text-xs font-mono text-rose-400/60">
                    Start the oracle middleware to enable AI verification:
                  </p>
                  <pre className="bg-black/50 rounded-xl px-4 py-4 text-[10px] font-mono text-white/40 overflow-x-auto leading-relaxed border border-white/[0.05]">
                    {`cd oracle
npm install
cp .env.example .env
# Fill SOLANA_RPC_URL, PROGRAM_ID,
# ORACLE_PRIVATE_KEY, HELIUS_GRPC_ENDPOINT,
# HELIUS_API_KEY, GEMINI_API_KEY,
# ANTHROPIC_API_KEY
npm run dev`}
                  </pre>
                </div>
              </div>
            </Reveal>
          )}

          {/* Protocol info */}
          <Reveal delay={0.08}>
            <Panel
              title="Protocol"
              className="!rounded-2xl"
              right={<Network className="w-3.5 h-3.5 text-white/20" />}
            >
              <InfoRow label="Program ID">
                <span className="text-[#2dffb3]">C2SY2M…iWdH</span>
              </InfoRow>
              <InfoRow label="Network">Solana Devnet</InfoRow>
              <InfoRow label="Framework">Anchor 0.30 / SBF</InfoRow>
              <InfoRow label="PDA seeds">"gig-escrow" · "vault"</InfoRow>
              <InfoRow label="Spec commitment">SHA-256 on-chain</InfoRow>
              <InfoRow label="Submit auth">ed25519 freelancer sig</InfoRow>
            </Panel>
          </Reveal>

          {/* Consensus thresholds */}
          <Reveal delay={0.12}>
            <Panel
              title="Consensus thresholds"
              className="!rounded-2xl"
              right={<Cpu className="w-3.5 h-3.5 text-white/20" />}
            >
              <InfoRow label="Release">
                <span className="text-[#2dffb3]">
                  Both models ≥ 0.80 approval
                </span>
              </InfoRow>
              <InfoRow label="Refund">Both models ≥ 0.75 rejection</InfoRow>
              <InfoRow label="Escalate">Divergent → human arbitration</InfoRow>
              <InfoRow label="Models">
                Gemini + Claude · no shared context
              </InfoRow>
            </Panel>
          </Reveal>

          {/* Endpoints */}
          <Reveal delay={0.16}>
            <Panel
              title="Endpoints"
              className="!rounded-2xl"
              right={<Activity className="w-3.5 h-3.5 text-white/20" />}
            >
              <InfoRow label="GET /health">Liveness + pending count</InfoRow>
              <InfoRow label="GET /jobs/:id">Tracked job state</InfoRow>
              <InfoRow label="POST /submit">Trigger AI verification</InfoRow>
              <InfoRow label="Auth">ORACLE_API_KEY (server-side)</InfoRow>
            </Panel>
          </Reveal>

          {/* Protocol stats */}
          {stats && (
            <Reveal delay={0.2}>
              <Panel
                title="Protocol stats"
                className="!rounded-2xl"
                right={<BarChart3 className="w-3.5 h-3.5 text-white/20" />}
              >
                <div className="grid grid-cols-2 sm:grid-cols-5 divide-x divide-white/[0.04]">
                  {[
                    ["Total", stats.total],
                    ["Pending", stats.pending],
                    ["Settled", stats.completed],
                    ["Refunded", stats.cancelled],
                    [
                      "Locked SOL",
                      parseFloat(stats.totalEscrowedLamports) / 1e9,
                    ],
                  ].map(([label, val]) => (
                    <div
                      key={label as string}
                      className="px-4 py-4 text-center"
                    >
                      <span className="eyebrow block mb-1.5">{label}</span>
                      <span className="display text-lg font-bold text-white tabular-nums">
                        {typeof val === "number" && !Number.isInteger(val) ? (
                          val.toFixed(3)
                        ) : typeof val === "number" ? (
                          <CountUp value={val as number} />
                        ) : (
                          String(val)
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </Panel>
            </Reveal>
          )}

          <p className="text-[9px] font-mono text-white/20 text-center pb-2">
            Escrowed{" "}
            {stats ? `◎ ${formatLamports(stats.totalEscrowedLamports)}` : "—"}{" "}
            across protocol
          </p>
        </div>
      </div>
    </div>
  );
}
