import { useState } from "react";
import { Link } from "wouter";
import { motion } from "framer-motion";
import { Search, ArrowUpRight, Plus } from "lucide-react";
import { useListJobs } from "@workspace/api-client-react";
import { StatusBadge } from "@/components/status-badge";
import { formatLamports, truncatePubkey, formatDate } from "@/lib/format";
import {
  Reveal,
  SpotlightCard,
  Stagger,
  staggerItem,
} from "@/components/motion";
import { Panel } from "@/components/ui-bits";

type StatusFilter = "all" | "pending" | "completed" | "cancelled";

const TABS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "pending", label: "Pending" },
  { value: "completed", label: "Settled" },
  { value: "cancelled", label: "Refunded" },
];

const TAB_DOT: Record<StatusFilter, string> = {
  all: "#94a3b8",
  pending: "#fbbf24",
  completed: "#2dffb3",
  cancelled: "#fb7185",
};

export default function Jobs() {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [search, setSearch] = useState("");

  const { data: jobs, isLoading } = useListJobs(
    statusFilter !== "all" ? { status: statusFilter } : undefined,
  );

  const filtered = (jobs ?? []).filter((job) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      job.jobId.toLowerCase().includes(q) ||
      job.clientPubkey.toLowerCase().includes(q) ||
      job.freelancerPubkey.toLowerCase().includes(q) ||
      (job.description ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="flex-1 flex flex-col">
      {/* Header */}
      <div className="relative px-5 md:px-10 pt-5 md:pt-7 pb-5 border-b border-white/[0.05]">
        <div className="max-w-6xl mx-auto">
          <Reveal>
            <span className="eyebrow !text-[#2dffb3]/80 block mb-2">
              Escrow registry
            </span>
            <div className="flex items-end justify-between gap-4">
              <h1 className="display text-3xl md:text-5xl font-bold tracking-tight text-white">
                All escrows
              </h1>
              <Link
                href="/jobs/new"
                className="btn-primary !min-h-[42px] !px-4 shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span className="hidden sm:inline">New escrow</span>
              </Link>
            </div>
            <p className="text-[11px] font-mono text-white/35 mt-2">
              {isLoading
                ? "Syncing registry…"
                : `${filtered.length} record${filtered.length !== 1 ? "s" : ""} on devnet`}
            </p>
          </Reveal>
        </div>
      </div>

      {/* Filter bar */}
      <div className="px-5 md:px-10 py-4 border-b border-white/[0.05]">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            {TABS.map(({ value, label }) => {
              const active = statusFilter === value;
              return (
                <button
                  key={value}
                  onClick={() => setStatusFilter(value)}
                  className={`relative flex items-center gap-2 px-3.5 py-2 text-[10px] font-mono font-medium rounded-full border transition-colors duration-200 ${
                    active
                      ? "text-white"
                      : "text-white/35 border-white/[0.07] bg-white/[0.02] hover:text-white/70 hover:border-white/[0.14]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="jobs-tab-pill"
                      className="absolute inset-0 rounded-full border border-white/[0.12] bg-white/[0.07]"
                      transition={{
                        type: "spring",
                        stiffness: 500,
                        damping: 35,
                      }}
                    />
                  )}
                  <span
                    className="relative w-1.5 h-1.5 rounded-full"
                    style={{ background: TAB_DOT[value] }}
                  />
                  <span className="relative">{label}</span>
                </button>
              );
            })}
          </div>

          <div className="relative sm:ml-auto sm:w-72">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/25 pointer-events-none" />
            <input
              type="search"
              placeholder="Filter by ID, key, or description…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="field !py-2.5 !pl-9 !text-[11px] w-full"
            />
          </div>
        </div>
      </div>

      {/* List */}
      <div className="flex-1 px-5 md:px-10 py-6 max-w-6xl mx-auto w-full">
        <Panel className="!rounded-3xl">
          {/* Desktop rows */}
          <div className="hidden md:block">
            <div className="grid grid-cols-[1.1fr_0.8fr_0.8fr_0.5fr_0.6fr_0.7fr] gap-4 px-5 py-3 border-b border-white/[0.05]">
              {[
                "Escrow",
                "Client",
                "Freelancer",
                "Amount",
                "Status",
                "Created",
              ].map((h) => (
                <span key={h} className="eyebrow !text-white/20">
                  {h}
                </span>
              ))}
            </div>
            <Stagger>
              {isLoading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <div
                    key={i}
                    className="px-5 py-4 border-b border-white/[0.03]"
                  >
                    <div className="h-3 bg-white/[0.05] rounded-full animate-pulse w-3/4" />
                  </div>
                ))
              ) : filtered.length === 0 ? (
                <div className="px-6 py-16 text-center">
                  <p className="text-white/30 font-mono text-sm">
                    {search ? "No escrows match." : "Registry empty."}
                  </p>
                </div>
              ) : (
                filtered.map((job) => {
                  const accent =
                    job.status === "completed"
                      ? "#2dffb3"
                      : job.status === "cancelled"
                        ? "#fb7185"
                        : "#fbbf24";
                  return (
                    <motion.div
                      key={job.id}
                      variants={staggerItem}
                      className="group relative"
                    >
                      <span
                        className="absolute left-0 top-3 bottom-3 w-[2px] rounded-full opacity-50 group-hover:opacity-100 transition-opacity z-10"
                        style={{
                          background: accent,
                          boxShadow: `0 0 12px ${accent}66`,
                        }}
                      />
                      <SpotlightCard className="block">
                        <Link
                          href={`/jobs/${job.jobId}`}
                          className="grid grid-cols-[1.1fr_0.8fr_0.8fr_0.5fr_0.6fr_0.7fr] gap-4 items-center pl-6 pr-5 py-5 border-b border-white/[0.03] last:border-b-0 hover:bg-white/[0.03] transition-colors"
                        >
                          <span className="min-w-0">
                            <span className="block text-base font-mono font-bold text-[#2dffb3]/90 truncate group-hover:text-[#2dffb3] transition-colors">
                              {job.jobId}
                            </span>
                            {job.description && (
                              <span className="block text-[10px] font-mono text-white/25 truncate mt-1">
                                {job.description}
                              </span>
                            )}
                          </span>
                          <span
                            className="text-[11px] font-mono text-white/40 truncate"
                            title={job.clientPubkey}
                          >
                            {truncatePubkey(job.clientPubkey)}
                          </span>
                          <span
                            className="text-[11px] font-mono text-white/40 truncate"
                            title={job.freelancerPubkey}
                          >
                            {truncatePubkey(job.freelancerPubkey)}
                          </span>
                          <span className="text-[12px] font-mono text-[#2dffb3] tabular-nums">
                            ◎ {formatLamports(job.amountLamports)}
                          </span>
                          <span>
                            <StatusBadge status={job.status} />
                          </span>
                          <span className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-mono text-white/25 whitespace-nowrap">
                              {formatDate(job.createdAt)}
                            </span>
                            <ArrowUpRight className="w-4 h-4 text-white/15 group-hover:text-[#2dffb3] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
                          </span>
                        </Link>
                      </SpotlightCard>
                    </motion.div>
                  );
                })
              )}
            </Stagger>
          </div>

          {/* Mobile rows */}
          <div className="md:hidden divide-y divide-white/[0.04]">
            {isLoading ? (
              Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="px-5 py-5 shimmer h-20" />
              ))
            ) : filtered.length === 0 ? (
              <div className="px-6 py-16 text-center text-white/30 font-mono text-sm">
                {search ? "No escrows match." : "Registry empty."}
              </div>
            ) : (
              filtered.map((job) => (
                <Link
                  key={job.id}
                  href={`/jobs/${job.jobId}`}
                  className="flex items-center justify-between gap-3 px-5 py-4 active:bg-white/[0.03] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-mono font-bold text-[#2dffb3]/90 truncate">
                      {job.jobId}
                    </div>
                    <div className="text-[10px] font-mono text-white/30 mt-1 truncate">
                      ◎ {formatLamports(job.amountLamports)} ·{" "}
                      {truncatePubkey(job.freelancerPubkey)}
                    </div>
                  </div>
                  <StatusBadge status={job.status} />
                </Link>
              ))
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
}
