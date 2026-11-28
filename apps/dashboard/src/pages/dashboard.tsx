import { useEffect, useState, type ReactNode } from "react";
import { Link } from "wouter";
import {
  ArrowUpRight,
  ArrowRight,
  Radio,
  ShieldCheck,
  Wallet,
  BadgeCheck,
  Zap,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useGetStats, useListJobs } from "@workspace/api-client-react";
import { StatusBadge } from "@/components/status-badge";
import { formatLamports, truncatePubkey, formatDate } from "@/lib/format";
import {
  CountUp,
  Reveal,
  SpotlightCard,
  TiltCard,
  Magnetic,
  EASE,
} from "@/components/motion";
import { Panel, StatusDot } from "@/components/ui-bits";

const PROGRAM_ID = "C2SY2MDge8KLkbxs4AqDBRTvgmaJ1xrBnNpL1oWciWdH";

/* ── Live escrow card — cycles real jobs, 3D tilt ──────────── */
function LiveEscrowCard({ jobs }: { jobs: any[] }) {
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    if (jobs.length < 2) return;
    const t = setInterval(() => setIdx((i) => (i + 1) % jobs.length), 4200);
    return () => clearInterval(t);
  }, [jobs.length]);

  const job = jobs[idx % Math.max(jobs.length, 1)];
  const statusColor =
    job?.status === "completed"
      ? "#2dffb3"
      : job?.status === "cancelled"
        ? "#fb7185"
        : "#fbbf24";

  return (
    <div className="relative w-full max-w-sm mx-auto lg:mx-0">
      {/* orbit rings */}
      <div className="absolute -inset-8 pointer-events-none">
        <div className="absolute inset-0 rounded-full border border-[#2dffb3]/10 animate-spin-slow" />
        <div className="absolute inset-4 rounded-full border border-dashed border-[#a855f7]/15 animate-spin-slow [animation-direction:reverse] [animation-duration:22s]" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-[#2dffb3] shadow-[0_0_20px_#2dffb3] animate-pulse" />
      </div>

      <TiltCard max={7} className="relative">
        <AnimatePresence mode="wait">
          <motion.div
            key={job?.jobId ?? "empty"}
            initial={{ opacity: 0, y: 24, rotateX: 8 }}
            animate={{ opacity: 1, y: 0, rotateX: 0 }}
            exit={{ opacity: 0, y: -16 }}
            transition={{ duration: 0.55, ease: EASE }}
            className="border-beam glass-deep rounded-2xl p-6 relative overflow-hidden"
          >
            <div className="absolute -top-16 -right-16 w-48 h-48 rounded-full bg-[#2dffb3]/10 blur-3xl pointer-events-none" />
            <div className="flex items-center justify-between mb-5">
              <span className="eyebrow">Live escrow</span>
              <span className="flex items-center gap-1.5 text-[9px] font-mono text-[#2dffb3]">
                <Radio className="w-3 h-3 animate-pulse" /> on-chain
              </span>
            </div>

            {job ? (
              <>
                <div className="flex items-baseline gap-2 mb-1">
                  <span className="display text-4xl font-bold text-white tabular-nums">
                    ◎ {formatLamports(job.amountLamports)}
                  </span>
                  <span className="text-[10px] font-mono text-white/35">
                    SOL
                  </span>
                </div>
                <div className="flex items-center gap-2 mb-5">
                  <StatusBadge status={job.status} />
                  <span className="text-[10px] font-mono text-white/30">
                    {job.jobId}
                  </span>
                </div>

                <div className="space-y-2.5 pt-4 border-t border-white/[0.06]">
                  {[
                    ["Client", job.clientPubkey],
                    ["Freelancer", job.freelancerPubkey],
                  ].map(([label, pk]) => (
                    <div
                      key={label}
                      className="flex items-center justify-between gap-3"
                    >
                      <span className="text-[9px] font-mono uppercase tracking-[0.18em] text-white/30">
                        {label}
                      </span>
                      <span className="text-[10px] font-mono text-white/55 flex items-center gap-1.5">
                        {truncatePubkey(pk as string)}
                        <BadgeCheck className="w-3 h-3 text-[#2dffb3]/60" />
                      </span>
                    </div>
                  ))}
                </div>

                <div className="mt-5 h-1 rounded-full overflow-hidden bg-white/[0.05]">
                  <motion.div
                    className="h-full rounded-full"
                    style={{
                      background: `linear-gradient(90deg, ${statusColor}88, ${statusColor})`,
                    }}
                    initial={{ width: "8%" }}
                    animate={{
                      width:
                        job.status === "completed"
                          ? "100%"
                          : job.status === "cancelled"
                            ? "100%"
                            : "45%",
                    }}
                    transition={{ duration: 1.2, ease: EASE }}
                  />
                </div>
                <div className="flex justify-between mt-1.5">
                  <span className="text-[8px] font-mono text-white/25 uppercase tracking-widest">
                    {job.status === "pending"
                      ? "Awaiting oracle verdict"
                      : "Lifecycle complete"}
                  </span>
                  <span className="text-[8px] font-mono text-white/25">
                    {formatDate(job.createdAt)}
                  </span>
                </div>
              </>
            ) : (
              <div className="py-10 text-center">
                <Zap className="w-8 h-8 text-white/15 mx-auto mb-3" />
                <p className="text-xs font-mono text-white/30">
                  No escrows on-chain yet.
                </p>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </TiltCard>
    </div>
  );
}

/* ── Marquee ticker ────────────────────────────────────────── */
function Ticker({ jobs }: { jobs: any[] }) {
  const items = jobs.length
    ? jobs
    : [{ jobId: "—", amountLamports: "0", status: "pending" }];
  const doubled = [...items, ...items];
  return (
    <div className="relative overflow-hidden border-y border-white/[0.05] bg-white/[0.015] py-3">
      <div className="marquee-track flex w-max items-center gap-10 px-4">
        {doubled.map((j, i) => (
          <span
            key={i}
            className="flex items-center gap-2.5 text-[10px] font-mono whitespace-nowrap"
          >
            <StatusDot
              color={
                j.status === "completed"
                  ? "#2dffb3"
                  : j.status === "cancelled"
                    ? "#fb7185"
                    : "#fbbf24"
              }
            />
            <span className="text-[#2dffb3]/80 font-bold">{j.jobId}</span>
            <span className="text-white/35">
              ◎ {formatLamports(j.amountLamports)}
            </span>
            <span className="text-white/25 uppercase tracking-widest">
              {j.status}
            </span>
            <span className="text-white/10">◆</span>
          </span>
        ))}
      </div>
      <div className="absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-[#05070f] to-transparent pointer-events-none" />
      <div className="absolute inset-y-0 right-0 w-24 bg-gradient-to-l from-[#05070f] to-transparent pointer-events-none" />
    </div>
  );
}

/* ── Bento stat cell ───────────────────────────────────────── */
function BentoCell({
  label,
  children,
  sub,
  className = "",
  delay = 0,
}: {
  label: string;
  children: ReactNode;
  sub?: string;
  className?: string;
  delay?: number;
}) {
  return (
    <Reveal delay={delay} className={className}>
      <SpotlightCard
        accent="green"
        className="glass rounded-2xl p-5 md:p-6 h-full card-sheen transition-all duration-300 hover:-translate-y-1 hover:border-white/[0.14]"
      >
        <span className="eyebrow block mb-3">{label}</span>
        <div className="display text-3xl md:text-4xl font-bold text-white leading-none tabular-nums">
          {children}
        </div>
        {sub && (
          <span className="text-[9px] font-mono text-white/30 mt-2.5 block">
            {sub}
          </span>
        )}
      </SpotlightCard>
    </Reveal>
  );
}

/* ── Settlement pipeline — horizontal stage cards ──────────── */
function Pipeline({ stats }: { stats?: any }) {
  const stages = [
    {
      label: "Funded",
      sub: "lamports locked",
      count: stats?.total ?? 0,
      color: "#fbbf24",
    },
    {
      label: "Verifying",
      sub: "dual-model consensus",
      count: stats?.pending ?? 0,
      color: "#7dd3fc",
    },
    {
      label: "Settled",
      sub: "released on-chain",
      count: stats?.completed ?? 0,
      color: "#2dffb3",
    },
    {
      label: "Refunded",
      sub: "cancelled escrows",
      count: stats?.cancelled ?? 0,
      color: "#fb7185",
    },
  ];
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 h-full">
      {stages.map((s, i) => (
        <motion.div
          key={s.label}
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5, delay: i * 0.08, ease: EASE }}
          className="relative glass rounded-2xl p-4 md:p-5 overflow-hidden flex flex-col justify-between min-h-[110px]"
        >
          <div
            className="absolute -top-8 -right-8 w-24 h-24 rounded-full blur-2xl opacity-20 pointer-events-none"
            style={{ background: s.color }}
          />
          <div className="flex items-center gap-2">
            <StatusDot color={s.color} pulse={i === 1} />
            <span className="text-[9px] font-mono uppercase tracking-[0.18em] text-white/40">
              {s.label}
            </span>
          </div>
          <div>
            <div className="display text-2xl md:text-3xl font-bold text-white tabular-nums">
              {s.count}
            </div>
            <div className="text-[9px] font-mono text-white/30 mt-1">
              {s.sub}
            </div>
          </div>
        </motion.div>
      ))}
    </div>
  );
}

/* ── Page ──────────────────────────────────────────────────── */
export default function Dashboard() {
  const { data: stats, isLoading: statsLoading } = useGetStats();
  const { data: jobs, isLoading: jobsLoading } = useListJobs();
  const recentJobs = (jobs ?? []).slice().reverse().slice(0, 8);

  return (
    <div className="flex-1 flex flex-col">
      {/* ── HERO ─────────────────────────────────────────── */}
      <section className="relative px-5 md:px-10 pt-8 md:pt-12 pb-10 md:pb-14 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-[#2dffb3]/[0.06] via-transparent to-transparent pointer-events-none" />
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[700px] h-[300px] bg-[#a855f7]/[0.07] blur-[120px] rounded-full pointer-events-none" />

        <div className="relative max-w-6xl mx-auto grid lg:grid-cols-[1.15fr_0.85fr] gap-10 lg:gap-8 items-center">
          <div>
            <Reveal>
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full glass border-white/[0.08] mb-6">
                <span className="pulse-dot bg-[#2dffb3]" />
                <span className="text-[9px] font-mono uppercase tracking-[0.22em] text-white/50">
                  Solana Devnet · Live
                </span>
              </div>
            </Reveal>

            <Reveal delay={0.08}>
              <h1 className="display font-bold tracking-[-0.04em] leading-[0.95] text-[13vw] sm:text-6xl md:text-7xl xl:text-[86px]">
                <span className="block text-white">Escrow that</span>
                <span className="block gradient-text">settles itself.</span>
              </h1>
            </Reveal>

            <Reveal delay={0.16}>
              <p className="mt-6 text-sm md:text-[15px] text-white/45 font-mono max-w-md leading-relaxed">
                Fund a job on-chain. The oracle adjudicates deliverables against
                a spec committed as SHA-256. Settlement is automatic,
                irreversible, and trustless.
              </p>
            </Reveal>

            <Reveal
              delay={0.24}
              className="mt-8 flex flex-wrap items-center gap-4"
            >
              <Magnetic strength={0.15}>
                <Link href="/jobs/new" className="inline-block">
                  <span className="btn-primary !px-7 !py-3.5 !text-[13px]">
                    Launch an escrow
                    <ArrowRight className="w-4 h-4" />
                  </span>
                </Link>
              </Magnetic>
              <Link
                href="/jobs"
                className="inline-flex items-center gap-2 text-[11px] font-mono text-white/40 hover:text-white/80 transition-colors group"
              >
                Browse registry
                <ArrowUpRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
              </Link>
            </Reveal>

            <Reveal delay={0.32} className="mt-10">
              <div className="flex items-center gap-6 text-[9px] font-mono text-white/25 uppercase tracking-[0.2em]">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="w-3 h-3 text-[#2dffb3]/60" />{" "}
                  Spec-committed
                </span>
                <span className="flex items-center gap-1.5">
                  <Wallet className="w-3 h-3 text-[#a855f7]/60" /> Sig-gated
                </span>
                <span className="flex items-center gap-1.5">
                  <Zap className="w-3 h-3 text-[#7dd3fc]/60" /> Dual-model AI
                </span>
              </div>
            </Reveal>
          </div>

          <Reveal delay={0.2} className="hidden sm:block">
            <LiveEscrowCard jobs={jobs ?? []} />
          </Reveal>
        </div>
      </section>

      {/* ── TICKER ───────────────────────────────────────── */}
      <Ticker jobs={jobs ?? []} />

      {/* ── BODY ─────────────────────────────────────────── */}
      <div className="flex-1 px-5 md:px-10 py-10 md:py-14 max-w-6xl mx-auto w-full space-y-10">
        {/* Bento telemetry */}
        <section>
          <Reveal>
            <div className="flex items-end justify-between mb-5">
              <div>
                <span className="eyebrow !text-[#2dffb3]/80 block mb-1.5">
                  Protocol telemetry
                </span>
                <h2 className="display text-2xl md:text-3xl font-bold text-white tracking-tight">
                  Settlement at a glance
                </h2>
              </div>
              <a
                href={`https://explorer.solana.com/address/${PROGRAM_ID}?cluster=devnet`}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden md:flex items-center gap-1.5 text-[10px] font-mono text-white/30 hover:text-[#2dffb3]/80 transition-colors"
              >
                <ShieldCheck className="w-3 h-3" />
                {truncatePubkey(PROGRAM_ID)} · devnet
              </a>
            </div>
          </Reveal>

          {statsLoading ? (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="glass rounded-2xl shimmer h-[130px]" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <BentoCell label="Total escrows" delay={0}>
                <CountUp value={stats?.total ?? 0} />
              </BentoCell>
              <BentoCell
                label="Awaiting oracle"
                sub="pending verification"
                delay={0.06}
              >
                <CountUp value={stats?.pending ?? 0} />
              </BentoCell>
              <BentoCell
                label="Settled on-chain"
                sub="released to freelancers"
                delay={0.12}
              >
                <CountUp value={stats?.completed ?? 0} />
              </BentoCell>
              <BentoCell
                label="Value locked"
                sub="lamports in vaults"
                delay={0.18}
              >
                <CountUp
                  value={
                    parseFloat(
                      (stats?.totalEscrowedLamports ?? "0") as string,
                    ) / 1e9
                  }
                  decimals={3}
                />
                <span className="text-lg text-white/40 ml-1">SOL</span>
              </BentoCell>
            </div>
          )}
        </section>

        {/* Pipeline */}
        <Reveal delay={0.05}>
          <Panel
            title="Settlement pipeline"
            className="!rounded-3xl"
            right={
              <span className="text-[9px] font-mono text-white/25 uppercase tracking-widest">
                live distribution
              </span>
            }
          >
            <div className="p-4 md:p-5">
              <Pipeline stats={stats} />
            </div>
          </Panel>
        </Reveal>

        {/* Recent escrows */}
        <Reveal delay={0.08}>
          <Panel
            title="Recent escrows"
            className="!rounded-3xl"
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

        {/* Oracle feature card */}
        <Reveal delay={0.12}>
          <TiltCard max={4}>
            <Link href="/oracle" className="block">
              <SpotlightCard
                accent="purple"
                className="border-beam glass rounded-3xl p-6 md:p-8 flex flex-col md:flex-row md:items-center gap-5 card-sheen"
              >
                <div className="relative flex-1">
                  <span className="eyebrow !text-[#a855f7]/80 block mb-2">
                    Oracle status
                  </span>
                  <p className="display text-xl md:text-3xl font-bold text-white leading-snug tracking-tight">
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
