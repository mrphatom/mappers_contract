import * as anchor from "@coral-xyz/anchor";
import { BN, AnchorProvider, Program, Idl } from "@coral-xyz/anchor";
import { PublicKey, SystemProgram } from "@solana/web3.js";
import {
  GigEscrowAccount,
  FetchedEscrow,
  InitializeJobParams,
  ReleasePaymentParams,
  CancelJobParams,
  RefundAfterTimeoutParams,
} from "./types.js";
import {
  MAPPERS_PROGRAM_ID,
  MINIMUM_ESCROW_LAMPORTS,
  DEFAULT_JOB_DURATION_SECONDS,
} from "./constants.js";
import { deriveEscrowPda, deriveVaultPda } from "./pda.js";
import { computeSpecHash, EMPTY_SPEC_HASH } from "./spec.js";
import { IDL } from "./idl.js";

// ─── ACCOUNT MAPPING ──────────────────────────────────────────────────────────
// The on-chain IDL serializes fields in snake_case (job_id, escrow_bump, …)
// while the public SDK surface stays camelCase. Decode raw accounts here so
// callers never see wire-format names.

interface RawGigEscrow {
  client: PublicKey;
  freelancer: PublicKey;
  oracle: PublicKey;
  amount: BN;
  // Anchor ≥0.31 camelCases IDL field names on decode; older clients return
  // the wire-format snake_case. Accept either.
  job_id?: string;
  jobId?: string;
  status: GigEscrowAccount["status"];
  escrow_bump?: number;
  escrowBump?: number;
  vault_bump?: number;
  vaultBump?: number;
  deadline: BN;
  spec_hash?: number[] | Uint8Array;
  specHash?: number[] | Uint8Array;
}

function toGigEscrowAccount(raw: RawGigEscrow): GigEscrowAccount {
  const jobId = raw.job_id ?? raw.jobId;
  if (jobId === undefined) {
    throw new Error("GigEscrow account missing job_id field — IDL mismatch?");
  }
  return {
    client: raw.client,
    freelancer: raw.freelancer,
    oracle: raw.oracle,
    amount: raw.amount,
    jobId,
    status: raw.status,
    escrowBump: raw.escrow_bump ?? raw.escrowBump ?? 0,
    vaultBump: raw.vault_bump ?? raw.vaultBump ?? 0,
    deadline: raw.deadline,
    specHash: toBytes32(raw.spec_hash ?? raw.specHash),
  };
}

function toBytes32(value: number[] | Uint8Array | undefined): Uint8Array {
  if (value === undefined) return new Uint8Array(32);
  const bytes = value instanceof Uint8Array ? value : Uint8Array.from(value);
  if (bytes.length !== 32) {
    throw new Error(
      `GigEscrow spec_hash must be 32 bytes, got ${bytes.length}`,
    );
  }
  return bytes;
}

function toFetchedEscrow(raw: {
  publicKey: PublicKey;
  account: RawGigEscrow;
}): FetchedEscrow {
  return { publicKey: raw.publicKey, account: toGigEscrowAccount(raw.account) };
}

// ─── MAPPERS CLIENT ───────────────────────────────────────────────────────────

export class MappersClient {
  readonly provider: AnchorProvider;
  readonly programId: PublicKey;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private readonly program: Program<Idl>;

  constructor(
    provider: AnchorProvider,
    programId: PublicKey = MAPPERS_PROGRAM_ID,
  ) {
    this.provider = provider;
    this.programId = programId;

    const idlWithAddress = {
      ...IDL,
      address: programId.toBase58(),
    } as unknown as Idl;
    this.program = new anchor.Program(idlWithAddress, provider);
  }

  // ─── PDA HELPERS ─────────────────────────────────────────────────────────

  deriveEscrowPda(client: PublicKey, jobId: string): [PublicKey, number] {
    return deriveEscrowPda(client, jobId, this.programId);
  }

  deriveVaultPda(client: PublicKey, jobId: string): [PublicKey, number] {
    return deriveVaultPda(client, jobId, this.programId);
  }

  // ─── READS ───────────────────────────────────────────────────────────────

  async fetchEscrow(escrowPubkey: PublicKey): Promise<GigEscrowAccount> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const raw = (await (this.program.account as any).gigEscrow.fetch(
      escrowPubkey,
    )) as RawGigEscrow;
    return toGigEscrowAccount(raw);
  }

  async fetchEscrowByJobId(
    client: PublicKey,
    jobId: string,
  ): Promise<GigEscrowAccount> {
    const [escrowPda] = this.deriveEscrowPda(client, jobId);
    return this.fetchEscrow(escrowPda);
  }

  async fetchAllEscrows(): Promise<FetchedEscrow[]> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const raws = (await (this.program.account as any).gigEscrow.all()) as {
      publicKey: PublicKey;
      account: RawGigEscrow;
    }[];
    return raws.map(toFetchedEscrow);
  }

  async fetchEscrowsByClient(client: PublicKey): Promise<FetchedEscrow[]> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const raws = (await (this.program.account as any).gigEscrow.all([
      {
        memcmp: {
          offset: 8,
          bytes: client.toBase58(),
        },
      },
    ])) as { publicKey: PublicKey; account: RawGigEscrow }[];
    return raws.map(toFetchedEscrow);
  }

  // ─── INSTRUCTIONS ─────────────────────────────────────────────────────────

  async initializeJob(params: InitializeJobParams): Promise<string> {
    const { jobId, amount, freelancer, oracle } = params;
    const durationSeconds =
      params.durationSeconds ?? DEFAULT_JOB_DURATION_SECONDS;

    // The program limits job_id to 32 *bytes* (Rust String::len), not UTF-16
    // code units — a 20-char emoji string is 80 bytes and would be rejected
    // on-chain. Check the byte length to match.
    if (Buffer.byteLength(jobId, "utf8") > 32) {
      throw new Error(
        `Job ID exceeds 32-byte maximum (${Buffer.byteLength(jobId, "utf8")} bytes).`,
      );
    }

    const bnDuration =
      durationSeconds instanceof BN
        ? durationSeconds
        : new BN(durationSeconds.toString());

    const signer = this.provider.wallet.publicKey;
    const bnAmount = amount instanceof BN ? amount : new BN(amount.toString());
    if (bnAmount.lt(new BN(MINIMUM_ESCROW_LAMPORTS))) {
      throw new Error(
        `Amount ${bnAmount.toString()} lamports is below the rent-exempt minimum (${MINIMUM_ESCROW_LAMPORTS}).`,
      );
    }
    if (bnDuration.lt(new BN(3_600)) || bnDuration.gt(new BN(15_552_000))) {
      throw new Error(
        `Duration must be between 3,600 and 15,552,000 seconds (got ${bnDuration.toString()}).`,
      );
    }

    let specHashBytes: Uint8Array;
    if (params.specHash) {
      if (params.specHash.length !== 32) {
        throw new Error(
          `specHash must be 32 bytes, got ${params.specHash.length}`,
        );
      }
      specHashBytes = params.specHash;
    } else if (params.spec) {
      specHashBytes = computeSpecHash(
        params.spec.description,
        params.spec.acceptanceCriteria,
      );
    } else {
      specHashBytes = EMPTY_SPEC_HASH;
    }

    const [escrowPda] = this.deriveEscrowPda(signer, jobId);
    const [vaultPda] = this.deriveVaultPda(signer, jobId);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const txSig = await (this.program.methods as any)
      .initializeJob(jobId, bnAmount, bnDuration, Array.from(specHashBytes))
      .accounts({
        client: signer,
        freelancer,
        oracle,
        escrowAccount: escrowPda,
        vaultAccount: vaultPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc({ commitment: "confirmed" });

    return txSig as string;
  }

  async releasePayment(params: ReleasePaymentParams): Promise<string> {
    const { escrowPubkey, escrow } = params;
    const authority = this.provider.wallet.publicKey;
    const [vaultPda] = deriveVaultPda(
      escrow.client,
      escrow.jobId,
      this.programId,
    );

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const txSig = await (this.program.methods as any)
      .releasePayment()
      .accounts({
        authority,
        freelancer: escrow.freelancer,
        client: escrow.client,
        escrowAccount: escrowPubkey,
        vaultAccount: vaultPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc({ commitment: "confirmed" });

    return txSig as string;
  }

  async cancelJob(params: CancelJobParams): Promise<string> {
    const { escrowPubkey, escrow } = params;
    const oracle = this.provider.wallet.publicKey;
    const [vaultPda] = deriveVaultPda(
      escrow.client,
      escrow.jobId,
      this.programId,
    );

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const txSig = await (this.program.methods as any)
      .cancelJob()
      .accounts({
        oracle,
        client: escrow.client,
        escrowAccount: escrowPubkey,
        vaultAccount: vaultPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc({ commitment: "confirmed" });

    return txSig as string;
  }

  /**
   * Permissionless timeout refund. Callable by anyone once the escrow's
   * on-chain `deadline` has passed; funds always return to the stored client.
   */
  async refundAfterTimeout(params: RefundAfterTimeoutParams): Promise<string> {
    const { escrowPubkey, escrow } = params;
    const payer = this.provider.wallet.publicKey;
    const [vaultPda] = deriveVaultPda(
      escrow.client,
      escrow.jobId,
      this.programId,
    );

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const txSig = await (this.program.methods as any)
      .refundAfterTimeout()
      .accounts({
        payer,
        client: escrow.client,
        escrowAccount: escrowPubkey,
        vaultAccount: vaultPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc({ commitment: "confirmed" });

    return txSig as string;
  }
}
