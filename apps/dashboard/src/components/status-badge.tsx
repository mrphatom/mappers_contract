export function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    pending:
      "text-amber-300 border-amber-400/30 bg-amber-400/[0.08] shadow-[0_0_14px_rgba(251,191,36,0.12)]",
    completed:
      "text-[#2dffb3] border-[#2dffb3]/30 bg-[#2dffb3]/[0.08] shadow-[0_0_14px_rgba(45,255,179,0.14)]",
    cancelled:
      "text-rose-400 border-rose-400/30 bg-rose-400/[0.08] shadow-[0_0_14px_rgba(251,113,133,0.1)]",
  };
  const dots: Record<string, string> = {
    pending: "bg-amber-400",
    completed: "bg-[#2dffb3]",
    cancelled: "bg-rose-400",
  };
  const ping: Record<string, string> = {
    pending: "bg-amber-400",
    completed: "bg-[#2dffb3]",
    cancelled: "bg-rose-400",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-mono font-semibold tracking-wider border rounded-full uppercase backdrop-blur-sm ${styles[status] ?? "text-muted-foreground border-white/10 bg-white/5"}`}
    >
      <span
        className={`relative w-1.5 h-1.5 rounded-full ${dots[status] ?? "bg-muted-foreground"} ${status === "pending" ? "animate-pulse" : ""}`}
      >
        {(status === "pending" || status === "completed") && (
          <span
            className={`absolute inset-0 rounded-full animate-ping opacity-60 ${ping[status] ?? ""}`}
          />
        )}
      </span>
      {status}
    </span>
  );
}
