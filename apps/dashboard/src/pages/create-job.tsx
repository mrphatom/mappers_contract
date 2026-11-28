import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import {
  Plus,
  Trash2,
  Wallet,
  ExternalLink,
  Loader2,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  FileText,
  Users,
  Rocket,
  Check,
} from "lucide-react";
import { useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { BN } from "@coral-xyz/anchor";
import { useCreateJob } from "@workspace/api-client-react";
import { useMappersClient } from "@/hooks/use-mappers-client";
import { WalletButton } from "@/components/wallet-button";
import { EASE } from "@/components/motion";
import { Field } from "@/components/ui-bits";

type TxPhase = "idle" | "signing" | "confirming" | "done";

const STEPS = [
  { n: 1, label: "Spec", icon: FileText },
  { n: 2, label: "Parties", icon: Users },
  { n: 3, label: "Launch", icon: Rocket },
];

export default function CreateJob() {
  const [, navigate] = useLocation();
  const createJob = useCreateJob();
  const { publicKey, connected } = useWallet();
  const mappersClient = useMappersClient();

  const [step, setStep] = useState(1);
  const [form, setForm] = useState({
    jobId: "",
    clientPubkey: "",
    freelancerPubkey: "",
    oraclePubkey: "",
    amountSol: "",
    description: "",
  });
  const [criteria, setCriteria] = useState<string[]>([""]);
  const [error, setError] = useState<string | null>(null);
  const [txPhase, setTxPhase] = useState<TxPhase>("idle");
  const [txSig, setTxSig] = useState<string | null>(null);
  const [onChain, setOnChain] = useState(false);

  useEffect(() => {
    if (publicKey && !form.clientPubkey) {
      setForm((f) => ({ ...f, clientPubkey: publicKey.toBase58() }));
    }
  }, [publicKey]);

  const set =
    (key: keyof typeof form) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((f) => ({ ...f, [key]: e.target.value }));

  const addCriterion = () => setCriteria((c) => [...c, ""]);
  const removeCriterion = (i: number) =>
    setCriteria((c) => c.filter((_, idx) => idx !== i));
  const setCriterion = (i: number, val: string) =>
    setCriteria((c) => c.map((v, idx) => (idx === i ? val : v)));

  const validCriteria = criteria.filter((c) => c.trim() !== "");

  function validateStep(n: number): boolean {
    setError(null);
    if (n === 1) {
      if (!form.jobId.trim()) return fail("Job ID is required.");
      if (form.jobId.trim().length > 32)
        return fail("Job ID must be ≤ 32 characters.");
      if (!form.description.trim())
        return fail(
          "Description is required — it is committed on-chain as the job spec.",
        );
      if (validCriteria.length === 0)
        return fail(
          "At least one acceptance criterion is required — it is committed on-chain as the job spec.",
        );
    }
    if (n === 2) {
      if (!form.clientPubkey.trim())
        return fail("Client public key is required.");
      if (!form.freelancerPubkey.trim())
        return fail("Freelancer public key is required.");
      if (!form.oraclePubkey.trim())
        return fail("Oracle public key is required.");
      const lamports = Math.round(parseFloat(form.amountSol) * 1e9);
      if (isNaN(lamports) || lamports <= 0)
        return fail("Enter a valid positive SOL amount.");
    }
    return true;
  }
  const fail = (msg: string) => {
    setError(msg);
    return false;
  };

  function validate(): {
    amountLamports: number;
    acceptanceCriteria: string[];
  } | null {
    const amountLamports = Math.round(parseFloat(form.amountSol) * 1e9);
    if (isNaN(amountLamports) || amountLamports <= 0) {
      setError("Enter a valid positive SOL amount.");
      return null;
    }
    if (!form.jobId.trim()) {
      setError("Job ID is required.");
      return null;
    }
    if (form.jobId.trim().length > 32) {
      setError("Job ID must be ≤ 32 characters.");
      return null;
    }
    if (!form.clientPubkey.trim()) {
      setError("Client public key is required.");
      return null;
    }
    if (!form.freelancerPubkey.trim()) {
      setError("Freelancer public key is required.");
      return null;
    }
    if (!form.oraclePubkey.trim()) {
      setError("Oracle public key is required.");
      return null;
    }
    return { amountLamports, acceptanceCriteria: validCriteria };
  }

  function registerInDb(sig?: string) {
    const result = validate();
    if (!result) return;
    const { amountLamports, acceptanceCriteria } = result;

    // The spec sent here MUST be byte-identical to the spec committed
    // on-chain — the oracle hashes it and compares against spec_hash.
    createJob.mutate(
      {
        data: {
          jobId: form.jobId.trim(),
          clientPubkey: form.clientPubkey.trim(),
          freelancerPubkey: form.freelancerPubkey.trim(),
          oraclePubkey: form.oraclePubkey.trim(),
          amountLamports: amountLamports.toString(),
          description: form.description.trim() || undefined,
          acceptanceCriteria:
            acceptanceCriteria.length > 0 ? acceptanceCriteria : undefined,
          txSig: sig,
        },
      },
      {
        onSuccess: (job) => navigate(`/jobs/${job.jobId}`),
        onError: (err) =>
          setError(
            err instanceof Error ? err.message : "Failed to register job.",
          ),
      },
    );
  }

  const handleRegisterOnly = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setOnChain(false);
    registerInDb();
  };

  const handleInitOnChain = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setOnChain(true);

    if (!mappersClient || !publicKey) {
      setError("Connect your wallet first.");
      return;
    }

    const result = validate();
    if (!result) return;
    const { amountLamports, acceptanceCriteria } = result;

    if (!form.description.trim() || acceptanceCriteria.length === 0) {
      setError(
        "Description and at least one acceptance criterion are required — they are committed on-chain as the job spec.",
      );
      setOnChain(false);
      return;
    }

    let sig: string;
    try {
      setTxPhase("signing");

      sig = await mappersClient.initializeJob({
        jobId: form.jobId.trim(),
        amount: new BN(amountLamports),
        freelancer: new PublicKey(form.freelancerPubkey.trim()),
        oracle: new PublicKey(form.oraclePubkey.trim()),
        spec: {
          description: form.description.trim(),
          acceptanceCriteria,
        },
      });

      setTxPhase("confirming");
      setTxSig(sig);
    } catch (err) {
      setTxPhase("idle");
      setError(
        err instanceof Error
          ? err.message.replace(/\n/g, " ").slice(0, 200)
          : "Transaction failed.",
      );
      return;
    }

    setTxPhase("done");
    registerInDb(sig);
  };

  const busy =
    createJob.isPending || txPhase === "signing" || txPhase === "confirming";

  const next = () => {
    if (validateStep(step)) setStep((s) => Math.min(3, s + 1));
  };
  const back = () => setStep((s) => Math.max(1, s - 1));

  return (
    <div className="flex-1 flex flex-col">
      {/* Header */}
      <div className="relative px-5 md:px-10 pt-8 md:pt-10 pb-6 border-b border-white/[0.05]">
        <div className="max-w-3xl mx-auto">
          <span className="eyebrow !text-[#2dffb3]/80 block mb-2">
            Launch sequence
          </span>
          <h1 className="display text-3xl md:text-5xl font-bold tracking-tight text-white">
            New escrow
          </h1>
          <p className="text-[11px] font-mono text-white/35 mt-2">
            Spec is committed on-chain as SHA-256 — the oracle can only settle
            against it.
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-5 md:px-10 py-8">
        <div className="max-w-3xl mx-auto">
          {/* Stepper */}
          <div className="flex items-center gap-0 mb-8">
            {STEPS.map(({ n, label, icon: Icon }, i) => {
              const done = step > n;
              const active = step === n;
              return (
                <div
                  key={n}
                  className="flex items-center flex-1 last:flex-none"
                >
                  <button
                    type="button"
                    onClick={() => n < step && setStep(n)}
                    className={`flex items-center gap-2.5 ${n < step ? "cursor-pointer" : "cursor-default"}`}
                  >
                    <motion.span
                      animate={active ? { scale: [1, 1.06, 1] } : { scale: 1 }}
                      transition={{
                        duration: 1.6,
                        repeat: active ? Infinity : 0,
                      }}
                      className={`flex items-center justify-center w-9 h-9 rounded-xl border font-mono text-xs font-bold transition-colors ${
                        done
                          ? "bg-[#2dffb3]/15 border-[#2dffb3]/40 text-[#2dffb3]"
                          : active
                            ? "bg-[#2dffb3]/[0.08] border-[#2dffb3]/30 text-[#2dffb3] shadow-[0_0_18px_rgba(45,255,179,0.15)]"
                            : "glass border-white/[0.07] text-white/30"
                      }`}
                    >
                      {done ? (
                        <Check className="w-4 h-4" />
                      ) : (
                        <Icon className="w-4 h-4" />
                      )}
                    </motion.span>
                    <span
                      className={`hidden sm:block text-[10px] font-mono uppercase tracking-[0.18em] ${
                        active
                          ? "text-white/80"
                          : done
                            ? "text-[#2dffb3]/70"
                            : "text-white/25"
                      }`}
                    >
                      {label}
                    </span>
                  </button>
                  {i < STEPS.length - 1 && (
                    <div className="flex-1 h-px mx-3 bg-white/[0.07] relative overflow-hidden">
                      <motion.div
                        className="absolute inset-y-0 left-0 bg-gradient-to-r from-[#2dffb3]/60 to-[#7dd3fc]/60"
                        initial={false}
                        animate={{ width: done ? "100%" : "0%" }}
                        transition={{ duration: 0.5, ease: EASE }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Wallet banner */}
          <div
            className={`glass rounded-xl px-4 py-3 text-[11px] font-mono mb-6 border-l-2 ${
              connected
                ? "border-l-[#2dffb3]/50 bg-[#2dffb3]/[0.04]"
                : "border-l-amber-400/50 bg-amber-400/[0.04]"
            }`}
          >
            {connected ? (
              <span className="text-white/55">
                Wallet{" "}
                <span className="text-[#2dffb3]">
                  {publicKey?.toBase58().slice(0, 8)}…
                  {publicKey?.toBase58().slice(-6)}
                </span>{" "}
                connected — on-chain init enabled.
              </span>
            ) : (
              <span className="text-amber-300/80">
                Connect a wallet for on-chain init, or register DB-only below.
              </span>
            )}
          </div>

          <AnimatePresence mode="wait">
            <motion.form
              key={step}
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 }}
              transition={{ duration: 0.3, ease: EASE }}
              className="space-y-5"
              onSubmit={(e) => e.preventDefault()}
            >
              {/* ── STEP 1: Spec ─────────────────────────── */}
              {step === 1 && (
                <>
                  <Field
                    label="Job ID"
                    hint="Max 32 characters. Unique slug, e.g. gig-001."
                  >
                    <input
                      className="field"
                      placeholder="gig-001"
                      value={form.jobId}
                      onChange={set("jobId")}
                      maxLength={32}
                      required
                      autoComplete="off"
                      autoCapitalize="none"
                    />
                  </Field>

                  <Field
                    label="Description"
                    hint="Committed on-chain — the oracle verifies deliverables against exactly this text."
                  >
                    <textarea
                      className="field resize-none"
                      rows={4}
                      placeholder="Build a Solana token staking UI with…"
                      value={form.description}
                      onChange={set("description")}
                      required
                    />
                  </Field>

                  <Field
                    label="Acceptance criteria"
                    hint="Each criterion the AI oracle will evaluate."
                  >
                    <div className="space-y-2.5">
                      {criteria.map((c, i) => (
                        <div key={i} className="flex gap-2">
                          <input
                            className="field flex-1"
                            placeholder={`Criterion ${i + 1}…`}
                            value={c}
                            onChange={(e) => setCriterion(i, e.target.value)}
                          />
                          {criteria.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeCriterion(i)}
                              className="w-[46px] flex items-center justify-center glass rounded-xl text-rose-400/60 hover:text-rose-400 hover:border-rose-400/30 active:scale-95 transition-all shrink-0"
                              aria-label="Remove criterion"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={addCriterion}
                        className="flex items-center gap-1.5 text-[11px] font-mono text-white/30 hover:text-[#2dffb3] transition-colors py-1"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add criterion
                      </button>
                    </div>
                  </Field>
                </>
              )}

              {/* ── STEP 2: Parties ─────────────────────── */}
              {step === 2 && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <Field
                      label="Client pubkey"
                      hint={
                        connected
                          ? "Auto-filled from wallet."
                          : "Base58 Solana address."
                      }
                    >
                      <div className="relative">
                        <input
                          className={`field ${connected ? "pr-10" : ""}`}
                          placeholder="6LUVzT…rFq9W"
                          value={form.clientPubkey}
                          onChange={set("clientPubkey")}
                          required
                          autoComplete="off"
                          autoCapitalize="none"
                          spellCheck={false}
                        />
                        {connected && (
                          <Wallet className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2dffb3]/60 pointer-events-none" />
                        )}
                      </div>
                    </Field>
                    <Field
                      label="Freelancer pubkey"
                      hint="Base58 Solana address."
                    >
                      <input
                        className="field"
                        placeholder="9Kx2bP…uMn3R"
                        value={form.freelancerPubkey}
                        onChange={set("freelancerPubkey")}
                        required
                        autoComplete="off"
                        autoCapitalize="none"
                        spellCheck={false}
                      />
                    </Field>
                  </div>

                  <Field
                    label="Oracle pubkey"
                    hint="AI oracle keypair that adjudicates this escrow."
                  >
                    <input
                      className="field"
                      placeholder="C2SY2M…iWdH"
                      value={form.oraclePubkey}
                      onChange={set("oraclePubkey")}
                      required
                      autoComplete="off"
                      autoCapitalize="none"
                      spellCheck={false}
                    />
                  </Field>

                  <Field
                    label="Escrow amount (SOL)"
                    hint="Minimum ~0.000890880 SOL (rent-exempt)."
                  >
                    <input
                      className="field"
                      type="number"
                      step="0.000000001"
                      min="0.000000001"
                      inputMode="decimal"
                      placeholder="1.5"
                      value={form.amountSol}
                      onChange={set("amountSol")}
                      required
                    />
                  </Field>
                </>
              )}

              {/* ── STEP 3: Review + launch ─────────────── */}
              {step === 3 && (
                <div className="space-y-5">
                  {/* Review card */}
                  <div className="glass rounded-2xl overflow-hidden">
                    {[
                      ["Escrow", form.jobId || "—"],
                      ["Amount", `${form.amountSol || "0"} SOL`],
                      [
                        "Client",
                        form.clientPubkey
                          ? `${form.clientPubkey.slice(0, 8)}…${form.clientPubkey.slice(-6)}`
                          : "—",
                      ],
                      [
                        "Freelancer",
                        form.freelancerPubkey
                          ? `${form.freelancerPubkey.slice(0, 8)}…${form.freelancerPubkey.slice(-6)}`
                          : "—",
                      ],
                      [
                        "Oracle",
                        form.oraclePubkey
                          ? `${form.oraclePubkey.slice(0, 8)}…${form.oraclePubkey.slice(-6)}`
                          : "—",
                      ],
                      ["Criteria", `${validCriteria.length} committed`],
                    ].map(([k, v], i) => (
                      <div
                        key={k}
                        className={`flex justify-between gap-4 px-5 py-3 ${i > 0 ? "border-t border-white/[0.04]" : ""}`}
                      >
                        <span className="eyebrow">{k}</span>
                        <span className="text-xs font-mono text-white/70 truncate">
                          {v}
                        </span>
                      </div>
                    ))}
                    <div className="border-t border-white/[0.04] px-5 py-4">
                      <p className="text-[11px] font-mono text-white/40 leading-relaxed line-clamp-3">
                        {form.description}
                      </p>
                    </div>
                  </div>

                  {/* Tx status */}
                  {txPhase !== "idle" && (
                    <div
                      className={`glass rounded-xl px-4 py-3.5 text-[11px] font-mono space-y-2 ${
                        txPhase === "done"
                          ? "border-[#2dffb3]/20 bg-[#2dffb3]/[0.05]"
                          : ""
                      }`}
                    >
                      {txPhase === "signing" && (
                        <div className="flex items-center gap-2.5 text-amber-300">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Awaiting wallet signature…
                        </div>
                      )}
                      {txPhase === "confirming" && (
                        <div className="flex items-center gap-2.5 text-[#2dffb3]">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Confirming on devnet…
                        </div>
                      )}
                      {txPhase === "done" && txSig && (
                        <>
                          <div className="text-[#2dffb3] font-bold flex items-center gap-2">
                            <Sparkles className="w-3.5 h-3.5" /> Escrow
                            initialized on-chain
                          </div>
                          <a
                            href={`https://explorer.solana.com/tx/${txSig}?cluster=devnet`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-1.5 text-[#2dffb3]/70 hover:text-[#2dffb3] transition-colors"
                          >
                            <ExternalLink className="w-3 h-3" /> View on Solana
                            Explorer
                          </a>
                        </>
                      )}
                    </div>
                  )}

                  {!connected && <WalletButton />}

                  {error && (
                    <div className="glass rounded-xl px-4 py-3 text-xs font-mono text-rose-400 border-rose-500/20 bg-rose-500/[0.05]">
                      {error}
                    </div>
                  )}
                </div>
              )}

              {/* Nav buttons */}
              <div className="flex items-center gap-3 pt-2">
                {step > 1 && (
                  <button type="button" onClick={back} className="btn-ghost">
                    <ChevronLeft className="w-4 h-4" /> Back
                  </button>
                )}
                {step < 3 ? (
                  <button
                    type="button"
                    onClick={next}
                    className="btn-primary flex-1"
                  >
                    Continue <ChevronRight className="w-4 h-4" />
                  </button>
                ) : (
                  <>
                    {connected && mappersClient && (
                      <button
                        type="submit"
                        disabled={busy}
                        onClick={handleInitOnChain}
                        className="btn-primary flex-1"
                      >
                        {txPhase === "signing" ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />{" "}
                            Awaiting signature…
                          </>
                        ) : txPhase === "confirming" ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />{" "}
                            Confirming…
                          </>
                        ) : createJob.isPending && onChain ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />{" "}
                            Saving…
                          </>
                        ) : (
                          "Init on-chain + register"
                        )}
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={busy}
                      onClick={handleRegisterOnly}
                      className={
                        connected && mappersClient
                          ? "btn-ghost flex-1"
                          : "btn-primary flex-1"
                      }
                    >
                      {createJob.isPending && !onChain
                        ? "Registering…"
                        : connected && mappersClient
                          ? "Register only"
                          : "Register escrow"}
                    </button>
                  </>
                )}
                <a href="/jobs" className="btn-ghost !px-4">
                  Cancel
                </a>
              </div>
            </motion.form>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
