import type { ReactNode } from "react";
import { Link } from "wouter";
import { ArrowUpRight, ArrowRight, Radio, ShieldCheck } from "lucide-react";
import { motion } from "framer-motion";
import { useGetStats, useListJobs } from "@workspace/api-client-react";
import { StatusBadge } from "@/components/status-badge";
import { formatLamports, truncatePubkey, formatDate } from "@/lib/format";
import {
  CountUp,
  Reveal,
  SpotlightCard,
  Stagger,
  staggerItem,
  Magnetic,
  TiltCard,
  EASE,
} from "@/components/motion";
import { Panel, StatusDot } from "@/components/ui-bits";

const PROGRAM_ID = "C2SY2MDge8KLkbxs4AqDBRTvgmaJ1xrBnNpL1oWciWdH";

/* ── Settlement pipeline visualization ─────────────────────── */
function Pipeline({
  stats,
}: {
  stats?: { pending: number; completed: number; cancelled: number };
}) {
  const stages = [
    {
      label: "Funded",
      sub: "escrow locked",
      count: stats?.pending ?? 0,
      color: "#fbbf24",
    },
    {
      label: "Verifying",
      sub: "AI consensus",
      count: stats?.pending ?? 0,
      color: "#7dd3fc",
    },
    {
      label: "Settled",
      sub: "on-chain",
      count: stats?.completed ?? 0,
      color: "#2dffb3",
    },
    {
      label: "Refunded",
      sub: "cancelled",
      count: stats?.cancelled ?? 0,
      color: "#fb7185",
    },
  ];
  return (
    <div className="relative">
      <svg
        className="absolute inset-x-0 top-1/2 -translate-y-1/2 w-full h-10 pointer-events-none"
        preserveAspectRatio="none"
        viewBox="0 0 100 20"
      >
        <path
          d="M0 10 H100"
          fill="none"
          stroke="url(#pipeGrad)"
          strokeWidth="1"
          strokeDasharray="3 5"
          className="flow-dash"
          opacity="0.5"
        />
        <defs>
          <linearGradient id="pipeGrad" x1="0" x2="1">
            <stop offset="0%" stopColor="#fbbf24" stopOpacity="0.6" />
            <stop offset="50%" stopColor="#7dd3fc" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#2dffb3" stopOpacity="0.8" />
          </linearGradient>
        </defs>
      </svg>
      <div className="relative grid grid-cols-2 md:grid-cols-4 gap-3">
        {stages.map((s, i) => (
          <motion.div
            key={s.label}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.3 + i * 0.1, ease: EASE }}
            className="glass rounded-xl px-4 py-3.5 relative overflow-hidden"
          >
            <div
              className="absolute -top-6 -right-6 w-16 h-16 rounded-full blur-2xl opacity-25"
              style={{ background: s.color }}
            />
            <div className="flex items-center gap-2 mb-1.5">
              <StatusDot color={s.color} pulse={i === 1} />
              <span className="text-[9px] font-mono uppercase tracking-[0.18em] text-white/40">
                {s.label}
              </span>
            </div>
            <div className="display text-2xl font-bold text-white tabular-nums">
              {s.count}
            </div>
            <div className="text-[9px] font-mono text-white/30 mt-0.5">
              {s.sub}
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

/* ── Stat tile ──────────────────────────────────────────────── */
function StatTile({
  label,
  children,
  sub,
  accent,
  className = "",
}: {
  label: string;
  children: ReactNode;
  sub?: string;
  accent?: "mint" | "violet" | "sky" | "amber" | "rose";
  className?: string;
}) {
  const ring =
    accent === "mint"
      ? "hover:border-[#2dffb3]/30"
      : accent === "violet"
        ? "hover:border-[#a855f7]/30"
        : accent === "sky"
          ? "hover:border-[#7dd3fc]/30"
          : accent === "amber"
            ? "hover:border-[#fbbf24]/30"
            : accent === "rose"
              ? "hover:border-[#fb7185]/30"
              : "hover:border-white/[0.16]";

  return (
    <SpotlightCard
      accent={
        accent === "violet" ? "purple" : accent === "sky" ? "blue" : "green"
      }
      className={`glass rounded-2xl p-5 card-sheen transition-all duration-300 hover:-translate-y-1 ${ring} ${className}`}
    >
      <div className="relative">
        <span className="eyebrow block mb-3">{label}</span>
        <div className="display text-[26px] md:text-3xl font-bold text-white leading-none tabular-nums">
          {children}
        </div>
        {sub && (
          <span className="text-[9px] font-mono text-white/30 mt-2 block">
            {sub}
          </span>
        )}
      </div>
    </SpotlightCard>
  );
}

/* ── Page ───────────────────────────────────────────────────── */
export default function Dashboard() {
  const { data: stats, isLoading: statsLoading } = useGetStats();
  const { data: jobs, isLoading: jobsLoading } = useListJobs();
  const recentJobs = (jobs ?? []).slice().reverse().slice(0, 8);

  return (
    <div className="flex-1 flex flex-col">
      {/* Hero */}
      <div className="relative px-5 md:px-10 pt-8 md:pt-12 pb-8 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-[#2dffb3]/[0.05] via-transparent to-transparent pointer-events-none" />
        <div className="relative max-w-6xl mx-auto">
          <Reveal>
            <div className="flex items-center gap-2 mb-3">
              <Radio className="w-3.5 h-3.5 text-[#2dffb3]" />
              <span className="eyebrow !text-[#2dffb3]/80">
                Live · Solana Devnet
              </span>
            </div>
            <h1 className="display text-4xl md:text-6xl font-bold tracking-tight leading-[1.02]">
              <span className="text-white">Autonomous</span>{" "}
              <span className="gradient-text">escrow,</span>
              <br />
              <span className="text-white/85">verified by AI.</span>
            </h1>
            <p className="mt-4 text-sm md:text-base text-white/40 font-mono max-w-xl leading-relaxed">
              Fund a job on-chain. The oracle adjudicates deliverables against a
              committed spec. Settlement is irreversible — and automatic.
            </p>
          </Reveal>

          <Reveal delay={0.15} className="mt-7">
            <Magnetic strength={0.18}>
              <Link href="/jobs/new" className="inline-block">
                <span className="btn-primary !px-7 !py-3.5 !text-[13px]">
                  Launch an escrow
                  <ArrowRight className="w-4 h-4" />
                </span>
              </Link>
            </Magnetic>
          </Reveal>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 px-5 md:px-10 pb-10 md:pb-14 max-w-6xl mx-auto w-full space-y-8">
        {/* Pipeline */}
        <Reveal>
          <Pipeline stats={stats} />
        </Reveal>

        {/* Bento stats */}
        <Reveal delay={0.05}>
          <div className="flex items-center justify-between mb-4">
            <span className="eyebrow">Protocol telemetry</span>
            <a
              href={`https://explorer.solana.com/address/${PROGRAM_ID}?cluster=devnet`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 text-[10px] font-mono text-white/30 hover:text-[#2dffb3]/80 transition-colors"
            >
              <ShieldCheck className="w-3 h-3" />
              {truncatePubkey(PROGRAM_ID)} · devnet
            </a>
          </div>
          <Stagger className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {statsLoading ? (
              Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="glass rounded-2xl p-5 shimmer h-[110px]"
                />
              ))
            ) : (
              <>
                <motion.div variants={staggerItem}>
                  <StatTile label="Total escrows" accent="mint">
                    <CountUp value={stats?.total ?? 0} />
                  </StatTile>
                </motion.div>
                <motion.div variants={staggerItem}>
                  <StatTile
                    label="Awaiting oracle"
                    accent="sky"
                    sub="pending verification"
                  >
                    <CountUp value={stats?.pending ?? 0} />
                  </StatTile>
                </motion.div>
                <motion.div variants={staggerItem}>
                  <StatTile
                    label="Settled"
                    accent="mint"
                    sub="released on-chain"
                  >
                    <CountUp value={stats?.completed ?? 0} />
                  </StatTile>
                </motion.div>
                <motion.div variants={staggerItem}>
                  <StatTile
                    label="Value locked"
                    accent="violet"
                    sub="in active vaults"
                  >
                    <CountUp
                      value={
                        parseFloat(
                          (stats?.totalEscrowedLamports ?? "0") as string,
                        ) / 1e9
                      }
                      decimals={3}
                    />
                    <span className="text-lg text-white/50 ml-1">SOL</span>
                  </StatTile>
                </motion.div>
              </>
            )}
          </Stagger>
        </Reveal>

        {/* Recent escrows */}
        <Reveal delay={0.08}>
          <Panel
            title="Recent escrows"
            right={
              <Link
                href="/jobs"
                className="flex items-center gap-1 text-[10px] font-mono text-[#2dffb3]/70 hover:text-[#2dffb3] transition-colors"
              >
                View all <ArrowUpRight className="w-3 h-3" />
              </Link>
            }
          >
            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs font-mono">
                <thead>
                  <tr className="border-b border-white/[0.05]">
                    {[
                      "Escrow",
                      "Client",
                      "Freelancer",
                      "Amount",
                      "Status",
                      "Created",
                    ].map((h) => (
                      <th
                        key={h}
                        className="eyebrow !text-white/20 text-left px-5 py-3 font-normal whitespace-nowrap"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {jobsLoading ? (
                    Array.from({ length: 5 }).map((_, i) => (
                      <tr key={i} className="border-b border-white/[0.03]">
                        {Array.from({ length: 6 }).map((__, j) => (
                          <td key={j} className="px-5 py-4">
                            <div className="h-2.5 bg-white/[0.05] rounded-full animate-pulse w-20" />
                          </td>
                        ))}
                      </tr>
                    ))
                  ) : recentJobs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-14 text-center">
                        <p className="text-white/30 font-mono text-sm mb-3">
                          No escrows yet.
                        </p>
                        <Link
                          href="/jobs/new"
                          className="text-[#2dffb3] text-xs font-mono hover:text-[#2dffb3]/70 transition-colors inline-flex items-center gap-1"
                        >
                          Create the first one{" "}
                          <ArrowRight className="w-3 h-3" />
                        </Link>
                      </td>
                    </tr>
                  ) : (
                    recentJobs.map((job, i) => (
                      <motion.tr
                        key={job.id}
                        initial={{ opacity: 0, x: -12 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{
                          duration: 0.45,
                          delay: 0.1 + i * 0.045,
                          ease: EASE,
                        }}
                        className="border-b border-white/[0.03] last:border-b-0 hover:bg-white/[0.025] transition-colors group"
                      >
                        <td className="px-5 py-4">
                          <Link
                            href={`/jobs/${job.jobId}`}
                            className="text-[#2dffb3]/90 hover:text-[#2dffb3] transition-colors font-semibold"
                          >
                            {job.jobId}
                          </Link>
                        </td>
                        <td
                          className="px-5 py-4 text-white/35"
                          title={job.clientPubkey}
                        >
                          {truncatePubkey(job.clientPubkey)}
                        </td>
                        <td
                          className="px-5 py-4 text-white/35"
                          title={job.freelancerPubkey}
                        >
                          {truncatePubkey(job.freelancerPubkey)}
                        </td>
                        <td className="px-5 py-4 text-[#2dffb3]/80 tabular-nums">
                          ◎ {formatLamports(job.amountLamports)}
                        </td>
                        <td className="px-5 py-4">
                          <StatusBadge status={job.status} />
                        </td>
                        <td className="px-5 py-4 text-white/25 whitespace-nowrap">
                          {formatDate(job.createdAt)}
                        </td>
                      </motion.tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="md:hidden divide-y divide-white/[0.04]">
              {jobsLoading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="p-5 shimmer h-24" />
                ))
              ) : recentJobs.length === 0 ? (
                <div className="p-8 text-center text-white/30 font-mono text-sm">
                  No escrows yet.
                </div>
              ) : (
                recentJobs.map((job) => (
                  <Link
                    key={job.id}
                    href={`/jobs/${job.jobId}`}
                    className="flex items-center justify-between gap-3 px-5 py-4 active:bg-white/[0.03] transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-mono font-bold text-[#2dffb3]/90 truncate">
                        {job.jobId}
                      </div>
                      <div className="text-[10px] font-mono text-white/30 mt-1">
                        ◎ {formatLamports(job.amountLamports)} ·{" "}
                        {formatDate(job.createdAt)}
                      </div>
                    </div>
                    <StatusBadge status={job.status} />
                  </Link>
                ))
              )}
            </div>
          </Panel>
        </Reveal>

        {/* Tilt feature card */}
        <Reveal delay={0.12}>
          <TiltCard max={4} className="max-w-6xl mx-auto">
            <Link href="/oracle" className="block">
              <SpotlightCard
                accent="purple"
                className="glass rounded-2xl p-6 md:p-8 flex flex-col md:flex-row md:items-center gap-5 card-sheen"
              >
                <div className="relative flex-1">
                  <span className="eyebrow !text-[#a855f7]/80 block mb-2">
                    Oracle status
                  </span>
                  <p className="display text-xl md:text-2xl font-bold text-white leading-snug">
                    Dual-model consensus.
                    <br />
                    <span className="text-white/50">
                      Spec-committed. Signature-gated.
                    </span>
                  </p>
                </div>
                <span className="btn-ghost shrink-0">
                  Inspect oracle <ArrowUpRight className="w-3.5 h-3.5" />
                </span>
              </SpotlightCard>
            </Link>
          </TiltCard>
        </Reveal>
      </div>
    </div>
  );
}
