import * as dotenv from "dotenv";
dotenv.config();

function required(key: string): string {
  const value = process.env[key];
  if (!value || value.trim() === "") {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value.trim();
}

function optional(key: string, fallback: string): string {
  return process.env[key]?.trim() || fallback;
}

function optionalNumber(key: string, fallback: number): number {
  const val = process.env[key];
  if (!val) return fallback;
  const parsed = parseFloat(val);
  if (isNaN(parsed)) throw new Error(`${key} must be a valid number`);
  return parsed;
}

export const config = {
  solana: {
    rpcUrl: required("SOLANA_RPC_URL"),
    programId: required("PROGRAM_ID"),
    oraclePrivateKey: required("ORACLE_PRIVATE_KEY"),
  },
  helius: {
    // Optional: when unset the oracle runs on the RPC reconciler poller
    // alone (getProgramAccounts). Set both to also stream account updates
    // over Yellowstone gRPC for lower-latency detection.
    grpcEndpoint: optional("HELIUS_GRPC_ENDPOINT", ""),
    apiKey: optional("HELIUS_API_KEY", ""),
  },
  ai: {
    // At least one provider key is required (validated below). With only one
    // configured the oracle runs single-model consensus — automatic
    // RELEASE/REFUND still works but loses the dual-model disagreement
    // protection. Set both for production.
    geminiApiKey: optional("GEMINI_API_KEY", ""),
    anthropicApiKey: optional("ANTHROPIC_API_KEY", ""),
    geminiModel: optional("GEMINI_MODEL", "gemini-3.5-flash"),
    anthropicModel: optional("ANTHROPIC_MODEL", "claude-sonnet-4-6"),
    approvalThreshold: optionalNumber("APPROVAL_CONFIDENCE_THRESHOLD", 0.8),
    rejectionThreshold: optionalNumber("REJECTION_CONFIDENCE_THRESHOLD", 0.75),
    providers: (() => {
      const gemini = !!optional("GEMINI_API_KEY", "");
      const anthropic = !!optional("ANTHROPIC_API_KEY", "");
      if (!gemini && !anthropic) {
        throw new Error(
          "At least one of GEMINI_API_KEY or ANTHROPIC_API_KEY is required — the oracle cannot verify deliverables without a model provider.",
        );
      }
      return { gemini, anthropic };
    })(),
  },
  server: {
    port: (() => {
      const raw = optional("PORT", "3001");
      const parsed = parseInt(raw, 10);
      if (isNaN(parsed) || parsed < 1 || parsed > 65535) {
        throw new Error(
          `PORT must be a valid port number (1-65535), got: "${raw}"`,
        );
      }
      return parsed;
    })(),
    corsOrigins: optional("CORS_ALLOWED_ORIGINS", ""),
    rateLimitWindowMs: optionalNumber("RATE_LIMIT_WINDOW_MS", 60_000),
    rateLimitMax: optionalNumber("RATE_LIMIT_MAX_REQUESTS", 20),
    // /submit triggers real on-chain settlement. In production an API key is
    // mandatory — an unauthenticated submit endpoint lets anyone move escrowed
    // funds (subject to model consensus, which attacker-controlled deliverable
    // text can influence). Dev keeps the open default for local testing.
    apiKey: (() => {
      const key = optional("ORACLE_API_KEY", "");
      if (!key && optional("NODE_ENV", "development") === "production") {
        throw new Error(
          "ORACLE_API_KEY is required when NODE_ENV=production: /submit moves on-chain funds and must not be publicly callable.",
        );
      }
      return key;
    })(),
  },
  chain: {
    // How often the RPC reconciler re-reads all program accounts and heals
    // the store (covers gRPC outages, restarts, and missed events).
    // 0 disables the poller — only safe when a gRPC stream is configured.
    pollIntervalSeconds: optionalNumber("ORACLE_POLL_INTERVAL_SECONDS", 30),
  },
  sentry: {
    dsn: optional("SENTRY_DSN", ""),
    enabled: !!process.env.SENTRY_DSN,
  },
  isDev: optional("NODE_ENV", "development") === "development",
} as const;
