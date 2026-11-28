import { type ReactNode } from "react";
import { motion } from "framer-motion";
import { EASE } from "./motion";

/* Section card with eyebrow header */
export function Panel({
  title,
  right,
  children,
  className = "",
  delay = 0,
}: {
  title?: string;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay, ease: EASE }}
      className={`glass rounded-2xl overflow-hidden ${className}`}
    >
      {(title || right) && (
        <header className="flex items-center justify-between px-5 md:px-6 py-3.5 border-b border-white/[0.05]">
          {title ? <span className="eyebrow">{title}</span> : <span />}
          {right}
        </header>
      )}
      {children}
    </motion.section>
  );
}

/* Definition row for detail views */
export function InfoRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 px-5 md:px-6 py-3 border-b border-white/[0.04] last:border-b-0">
      <span className="eyebrow shrink-0 pt-0.5">{label}</span>
      <div className="text-xs font-mono text-white/70 text-right break-all min-w-0">
        {children}
      </div>
    </div>
  );
}

/* Copy-to-clipboard mono chip */
export function MonoChip({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-white/[0.04] border border-white/[0.07] font-mono text-[10px] text-white/60 ${className}`}
    >
      {children}
    </span>
  );
}

/* Pulsing status dot */
export function StatusDot({
  color,
  pulse = false,
}: {
  color: string;
  pulse?: boolean;
}) {
  return (
    <span
      className={`inline-block w-1.5 h-1.5 rounded-full ${pulse ? "pulse-dot" : ""}`}
      style={{ background: color }}
    />
  );
}

/* Form field wrapper */
export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="flex flex-col gap-2 block">
      <span className="eyebrow">{label}</span>
      {children}
      {hint && (
        <span className="text-[10px] font-mono text-white/25 leading-relaxed">
          {hint}
        </span>
      )}
    </label>
  );
}
