import { useState } from "react";
import { useParams, Link } from "wouter";
import {
  ChevronLeft,
  ExternalLink,
  CheckCircle2,
  XCircle,
  Clock,
  FileText,
  Link2,
  Braces,
  Database,
  PenLine,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { motion } from "framer-motion";
import {
  useGetJob,
  useSubmitDeliverable,
  useUpdateJob,
  getGetJobQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useWallet } from "@solana/wallet-adapter-react";
import { buildSubmissionMessage } from "@mappers-protocol/sdk";
import bs58 from "bs58";
import { StatusBadge } from "@/components/status-badge";
import { formatLamports, truncatePubkey, formatDate } from "@/lib/format";
import { Reveal, EASE, SpotlightCard } from "@/components/motion";
import { Panel, InfoRow, Field } from "@/components/ui-bits";

type DeliverableType = "url" | "ipfs" | "text" | "json";

const DELIVERABLE_ICONS: Record<DeliverableType, typeof Link2> = {
  url: Link2,
  ipfs: Database,
  text: FileText,
  json: Braces,
};

const TYPE_PLACEHOLDER: Record<DeliverableType, string> = {
  url: "https://github.com/…",
  ipfs: "Qm…",
  text: "Describe what was delivered…",
  json: '{ "repo": "…", "commit": "…" }',
};

function OutcomeBanner({ outcome }: { outcome: string }) {
  const ok = outcome === "RELEASE";
  const esc = outcome === "ESCALATE";
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.4, ease: EASE }}
      className={`glass rounded-2xl px-6 py-8 text-center border ${
        ok
          ? "border-[#2dffb3]/30 bg-[#2dffb3]/[0.06]"
          : esc
            ? "border-amber-400/25 bg-amber-400/[0.05]"
            : "border-rose-400/25 bg-rose-400/[0.05]"
      }`}
    >
      {ok ? (
        <CheckCircle2 className="w-10 h-10 text-[#2dffb3] mx-auto mb-3" />
      ) : esc ? (
        <Clock className="w-10 h-10 text-amber-300 mx-auto mb-3" />
      ) : (
        <XCircle className="w-10 h-10 text-rose-400 mx-auto mb-3" />
      )}
      <p className="display text-xl font-bold text-white mb-1">
        {ok
          ? "Payment released"
          : esc
            ? "Escalated to arbitration"
            : "Refund issued"}
      </p>
      <p className="text-[11px] font-mono text-white/40">
        {ok
          ? "Consensus approved — funds settled on-chain."
          : esc
            ? "Models disagreed — a human arbitrator must decide."
            : "Consensus rejected — client refunded on-chain."}
      </p>
    </motion.div>
  );
}

/* Lifecycle rail: Created → Funded → Verified → Settled */
function Lifecycle({
  status,
  createdAt,
}: {
  status: string;
  createdAt: string;
}) {
  const stages = [
    { label: "Created", done: true },
    { label: "Funded", done: true },
    { label: "Verified", done: status !== "pending" },
    {
      label: status === "cancelled" ? "Refunded" : "Settled",
      done: status !== "pending",
    },
  ];
  const failed = status === "cancelled";
  return (
    <div className="flex items-center gap-0 px-5 md:px-6 py-4 overflow-x-auto">
      {stages.map((s, i) => (
        <div
          key={s.label}
          className="flex items-center flex-1 min-w-[90px] last:flex-none"
        >
          <div className="flex flex-col items-center gap-1.5">
            <motion.span
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{
                delay: 0.2 + i * 0.12,
                type: "spring",
                stiffness: 300,
                damping: 18,
              }}
              className={`w-3 h-3 rounded-full border-2 ${
                s.done
                  ? failed && i === stages.length - 1
                    ? "bg-rose-400 border-rose-400/60 shadow-[0_0_10px_rgba(251,113,133,0.6)]"
                    : "bg-[#2dffb3] border-[#2dffb3]/60 shadow-[0_0_10px_rgba(45,255,179,0.6)]"
                  : "bg-transparent border-white/20"
              }`}
            />
            <span
              className={`text-[8px] font-mono uppercase tracking-[0.15em] whitespace-nowrap ${
                s.done ? "text-white/60" : "text-white/25"
              }`}
            >
              {s.label}
            </span>
          </div>
          {i < stages.length - 1 && (
            <div className="flex-1 h-px mx-2 bg-white/[0.08] relative overflow-hidden min-w-[16px]">
              <motion.div
                className={`absolute inset-y-0 left-0 ${failed && i === stages.length - 2 ? "bg-rose-400/60" : "bg-[#2dffb3]/60"}`}
                initial={{ width: 0 }}
                animate={{ width: stages[i + 1].done ? "100%" : "0%" }}
                transition={{
                  duration: 0.6,
                  delay: 0.3 + i * 0.12,
                  ease: EASE,
                }}
              />
            </div>
          )}
        </div>
      ))}
      <span className="hidden lg:block text-[9px] font-mono text-white/25 ml-3 whitespace-nowrap">
        {formatDate(createdAt)}
      </span>
    </div>
  );
}

export default function JobDetail() {
  const { jobId } = useParams<{ jobId: string }>();
  const qc = useQueryClient();

  const {
    data: job,
    isLoading,
    error,
  } = useGetJob(jobId ?? "", {
    query: { enabled: !!jobId, queryKey: ["job", jobId] },
  });

  const submitDeliverable = useSubmitDeliverable();
  const updateJob = useUpdateJob();
  const { publicKey, connected, signMessage } = useWallet();

  const [deliverableType, setDeliverableType] =
    useState<DeliverableType>("url");
  const [deliverable, setDeliverable] = useState("");
  const [outcome, setOutcome] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const invalidate = () =>
    qc.invalidateQueries({ queryKey: getGetJobQueryKey(jobId ?? "") });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setOutcome(null);

    // Only the escrow's designated freelancer may submit — the oracle
    // verifies an ed25519 signature over this exact deliverable.
    if (!connected || !publicKey || !signMessage) {
      setSubmitError("Connect the freelancer wallet to sign the submission.");
      return;
    }
    if (job && publicKey.toBase58() !== job.freelancerPubkey) {
      setSubmitError(
        "The connected wallet is not this escrow's freelancer — only the designated freelancer can submit.",
      );
      return;
    }

    const message = buildSubmissionMessage({
      jobId: jobId ?? "",
      deliverableType,
      deliverable,
    });

    let freelancerSignature: string;
    try {
      const signature = await signMessage(new TextEncoder().encode(message));
      freelancerSignature = bs58.encode(signature);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Wallet signature rejected.",
      );
      return;
    }

    submitDeliverable.mutate(
      {
        jobId: jobId ?? "",
        data: {
          deliverable,
          deliverableType,
          freelancerSignature,
        },
      },
      {
        onSuccess: (result) => {
          setOutcome(result.outcome ?? null);
          setSubmitted(true);
          invalidate();
        },
        onError: (err) =>
          setSubmitError(
            err instanceof Error ? err.message : "Submission failed.",
          ),
      },
    );
  };

  if (isLoading) {
    return (
      <div className="flex-1 px-5 md:px-10 py-10 max-w-4xl mx-auto w-full space-y-4">
        <div className="h-10 bg-white/[0.04] rounded-xl animate-pulse w-64" />
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="glass rounded-2xl shimmer h-28" />
        ))}
      </div>
    );
  }

  if (error || !job) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
        <div className="glass rounded-2xl px-8 py-12 max-w-sm">
          <p className="text-white/30 font-mono text-sm mb-4">
            Escrow not found.
          </p>
          <Link
            href="/jobs"
            className="text-[#2dffb3] text-xs font-mono hover:text-[#2dffb3]/70 transition-colors inline-flex items-center gap-1"
          >
            <ChevronLeft className="w-3 h-3" /> Back to registry
          </Link>
        </div>
      </div>
    );
  }

  const parsedCriteria: string[] = (() => {
    if (!job.acceptanceCriteria) return [];
    try {
      return JSON.parse(job.acceptanceCriteria) as string[];
    } catch {
      return [];
    }
  })();

  const isFreelancer =
    connected && publicKey?.toBase58() === job.freelancerPubkey;

  return (
    <div className="flex-1 flex flex-col">
      {/* Header */}
      <div className="relative px-5 md:px-10 pt-8 md:pt-10 pb-6 border-b border-white/[0.05]">
        <div className="max-w-4xl mx-auto">
          <Reveal>
            <Link
              href="/jobs"
              className="inline-flex items-center gap-1.5 text-[10px] font-mono text-white/30 hover:text-white/70 mb-4 transition-colors"
            >
              <ChevronLeft className="w-3 h-3" /> Registry
            </Link>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="display text-3xl md:text-4xl font-bold tracking-tight text-white font-mono">
                {job.jobId}
              </h1>
              <StatusBadge status={job.status} />
            </div>
            <p className="text-[10px] font-mono text-white/30 mt-2">
              Created {formatDate(job.createdAt)} · Updated{" "}
              {formatDate(job.updatedAt)}
            </p>
          </Reveal>
        </div>
      </div>

      <div className="flex-1 px-5 md:px-10 py-8 max-w-4xl mx-auto w-full space-y-5">
        {/* Lifecycle */}
        <Reveal>
          <Panel className="!rounded-2xl !border-white/[0.06]">
            <Lifecycle status={job.status} createdAt={job.createdAt} />
          </Panel>
        </Reveal>

        {/* Admin actions */}
        {job.status === "pending" && (
          <Reveal delay={0.05}>
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                onClick={() =>
                  updateJob.mutate(
                    { jobId: jobId ?? "", data: { status: "completed" } },
                    { onSuccess: invalidate },
                  )
                }
                disabled={updateJob.isPending}
                className="btn-ghost flex-1 !border-[#2dffb3]/25 !text-[#2dffb3] hover:!bg-[#2dffb3]/[0.08] hover:!border-[#2dffb3]/40"
              >
                <CheckCircle2 className="w-4 h-4" /> Mark complete
              </button>
              <button
                onClick={() =>
                  updateJob.mutate(
                    { jobId: jobId ?? "", data: { status: "cancelled" } },
                    { onSuccess: invalidate },
                  )
                }
                disabled={updateJob.isPending}
                className="btn-ghost flex-1 !border-rose-400/25 !text-rose-400 hover:!bg-rose-400/[0.08] hover:!border-rose-400/40"
              >
                <XCircle className="w-4 h-4" /> Cancel escrow
              </button>
            </div>
          </Reveal>
        )}

        {outcome && <OutcomeBanner outcome={outcome} />}

        {/* Two-column on desktop */}
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
          <div className="lg:col-span-3 space-y-5">
            {/* Committed spec */}
            {(job.description || parsedCriteria.length > 0) && (
              <Reveal delay={0.08}>
                <Panel title="Committed spec" className="!rounded-2xl">
                  <div className="px-5 md:px-6 py-4 space-y-4">
                    {job.description && (
                      <p className="text-sm text-white/65 leading-relaxed">
                        {job.description}
                      </p>
                    )}
                    {parsedCriteria.length > 0 && (
                      <ul className="space-y-2.5">
                        {parsedCriteria.map((c, i) => (
                          <li
                            key={i}
                            className="text-xs font-mono flex gap-3 items-start text-white/60"
                          >
                            <span className="text-[#2dffb3]/60 shrink-0 mt-0.5 font-bold">
                              ›
                            </span>
                            <span>{c}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="text-[9px] font-mono text-white/25 pt-2 border-t border-white/[0.05] flex items-center gap-1.5">
                      <ShieldCheck className="w-3 h-3 text-[#2dffb3]/50" />
                      SHA-256 committed on-chain — immutable
                    </p>
                  </div>
                </Panel>
              </Reveal>
            )}

            {/* Submit console */}
            {job.status === "pending" && !submitted && (
              <Reveal delay={0.1}>
                <Panel
                  title="Submit deliverable"
                  className="!rounded-2xl"
                  right={
                    isFreelancer ? (
                      <span className="flex items-center gap-1.5 text-[9px] font-mono text-[#2dffb3]/80 uppercase tracking-widest">
                        <PenLine className="w-3 h-3" /> Freelancer verified
                      </span>
                    ) : connected ? (
                      <span className="text-[9px] font-mono text-amber-300/70 uppercase tracking-widest">
                        Wrong wallet
                      </span>
                    ) : null
                  }
                >
                  <form
                    onSubmit={handleSubmit}
                    className="p-5 md:p-6 space-y-5"
                  >
                    <div className="flex flex-col gap-2">
                      <span className="eyebrow">Deliverable type</span>
                      <div className="flex gap-2 flex-wrap">
                        {(
                          ["url", "ipfs", "text", "json"] as DeliverableType[]
                        ).map((t) => {
                          const Icon = DELIVERABLE_ICONS[t];
                          const active = deliverableType === t;
                          return (
                            <button
                              key={t}
                              type="button"
                              onClick={() => setDeliverableType(t)}
                              className={`relative flex items-center gap-1.5 px-3.5 py-2 text-[10px] font-mono rounded-full border transition-all duration-200 ${
                                active
                                  ? "text-[#2dffb3] border-[#2dffb3]/40 bg-[#2dffb3]/[0.1] shadow-[0_0_14px_rgba(45,255,179,0.12)]"
                                  : "text-white/35 border-white/[0.08] bg-white/[0.02] hover:text-white/70 hover:border-white/[0.16]"
                              }`}
                            >
                              <Icon className="w-3 h-3" />
                              {t}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <Field
                      label={
                        deliverableType === "url"
                          ? "Deliverable URL"
                          : deliverableType === "ipfs"
                            ? "IPFS CID / gateway"
                            : deliverableType === "json"
                              ? "JSON payload"
                              : "Deliverable text"
                      }
                    >
                      <textarea
                        className="field resize-none"
                        rows={4}
                        placeholder={TYPE_PLACEHOLDER[deliverableType]}
                        value={deliverable}
                        onChange={(e) => setDeliverable(e.target.value)}
                        required
                      />
                    </Field>

                    {submitError && (
                      <div className="glass rounded-xl px-4 py-3 text-xs font-mono text-rose-400 border-rose-500/20 bg-rose-500/[0.05]">
                        {submitError}
                      </div>
                    )}

                    <div className="border-t border-white/[0.05] pt-5 space-y-4">
                      <p className="text-[10px] font-mono text-white/30 leading-relaxed">
                        You'll sign this deliverable with the freelancer wallet
                        — the signature binds job ID, type, and content hash.
                        The oracle verifies against the committed spec.
                      </p>
                      <button
                        type="submit"
                        disabled={submitDeliverable.isPending}
                        className="btn-primary w-full"
                      >
                        {submitDeliverable.isPending ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />{" "}
                            Oracle verifying…
                          </>
                        ) : (
                          "Sign & submit for verification"
                        )}
                      </button>
                    </div>
                  </form>
                </Panel>
              </Reveal>
            )}

            {submitted && outcome && (
              <Reveal>
                <button
                  onClick={() => {
                    setSubmitted(false);
                    setOutcome(null);
                    setDeliverable("");
                  }}
                  className="text-xs font-mono text-white/30 hover:text-white/70 transition-colors inline-flex items-center gap-1.5"
                >
                  <ChevronLeft className="w-3 h-3" /> Submit another deliverable
                </button>
              </Reveal>
            )}

            {job.status !== "pending" && (
              <Reveal>
                <div className="glass rounded-2xl px-6 py-8 text-center font-mono text-sm text-white/30">
                  This escrow is <StatusBadge status={job.status} /> — closed.
                </div>
              </Reveal>
            )}
          </div>

          {/* Sidebar: parties */}
          <div className="lg:col-span-2 space-y-5">
            <Reveal delay={0.12}>
              <Panel title="Parties" className="!rounded-2xl">
                <InfoRow label="Amount">
                  <span className="text-[#2dffb3] font-bold">
                    ◎ {formatLamports(job.amountLamports)} SOL
                  </span>
                </InfoRow>
                <InfoRow label="Client">
                  <span className="flex flex-col items-end gap-0.5">
                    <span className="text-white/70">
                      {truncatePubkey(job.clientPubkey)}
                    </span>
                    <span className="text-[8.5px] text-white/25 break-all hidden lg:block">
                      {job.clientPubkey}
                    </span>
                  </span>
                </InfoRow>
                <InfoRow label="Freelancer">
                  <span className="flex flex-col items-end gap-0.5">
                    <span className="text-white/70">
                      {truncatePubkey(job.freelancerPubkey)}
                    </span>
                    <span className="text-[8.5px] text-white/25 break-all hidden lg:block">
                      {job.freelancerPubkey}
                    </span>
                  </span>
                </InfoRow>
                <InfoRow label="Oracle">
                  {truncatePubkey(job.oraclePubkey)}
                </InfoRow>
                {job.txSig && (
                  <InfoRow label="Init tx">
                    <a
                      href={`https://explorer.solana.com/tx/${job.txSig}?cluster=devnet`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#2dffb3]/70 hover:text-[#2dffb3] transition-colors"
                    >
                      {truncatePubkey(job.txSig)}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </InfoRow>
                )}
              </Panel>
            </Reveal>

            {/* Spec hash visual */}
            <Reveal delay={0.16}>
              <SpotlightCard accent="purple" className="glass rounded-2xl p-5">
                <span className="eyebrow !text-[#a855f7]/80 block mb-2">
                  Spec commitment
                </span>
                <p className="text-[11px] font-mono text-white/45 leading-relaxed">
                  SHA-256(spec) is stored on-chain in the escrow account. Any
                  submission whose spec doesn't hash to this value is rejected
                  before the LLM runs.
                </p>
                <div className="mt-3 flex items-center gap-2">
                  <div className="h-1 flex-1 rounded-full bg-gradient-to-r from-[#2dffb3]/50 via-[#7dd3fc]/40 to-[#a855f7]/50" />
                </div>
              </SpotlightCard>
            </Reveal>
          </div>
        </div>
      </div>
    </div>
  );
}
