import { PublicKey } from "@solana/web3.js";

export const MAPPERS_PROGRAM_ID = new PublicKey(
  "C2SY2MDge8KLkbxs4AqDBRTvgmaJ1xrBnNpL1oWciWdH",
);

export const PDA_SEEDS = {
  ESCROW: "gig-escrow",
  VAULT: "vault",
} as const;

export const JOB_ID_MAX_LENGTH = 32;

export const MINIMUM_ESCROW_LAMPORTS = 890_880;

/** Default settlement window: 7 days. Program enforces 3,600–15,552,000 s. */
export const DEFAULT_JOB_DURATION_SECONDS = 604_800;
