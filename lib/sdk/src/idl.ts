export const IDL = {
  address: "C2SY2MDge8KLkbxs4AqDBRTvgmaJ1xrBnNpL1oWciWdH",
  metadata: {
    name: "project_mappers",
    version: "0.1.0",
    spec: "0.1.0",
    description: "Created with Anchor",
  },
  instructions: [
    {
      name: "cancel_job",
      discriminator: [126, 241, 155, 241, 50, 236, 83, 118],
      accounts: [
        {
          name: "oracle",
          signer: true,
          relations: ["escrow_account"],
        },
        {
          name: "client",
          writable: true,
          relations: ["escrow_account"],
        },
        {
          name: "escrow_account",
          writable: true,
          pda: {
            seeds: [
              {
                kind: "const",
                value: [103, 105, 103, 45, 101, 115, 99, 114, 111, 119],
              },
              {
                kind: "account",
                path: "escrow_account.client",
                account: "GigEscrow",
              },
              {
                kind: "account",
                path: "escrow_account.job_id",
                account: "GigEscrow",
              },
            ],
          },
        },
        {
          name: "vault_account",
          writable: true,
          pda: {
            seeds: [
              {
                kind: "const",
                value: [118, 97, 117, 108, 116],
              },
              {
                kind: "account",
                path: "escrow_account.client",
                account: "GigEscrow",
              },
              {
                kind: "account",
                path: "escrow_account.job_id",
                account: "GigEscrow",
              },
            ],
          },
        },
        {
          name: "system_program",
          address: "11111111111111111111111111111111",
        },
      ],
      args: [],
    },
    {
      name: "initialize_job",
      discriminator: [137, 22, 138, 41, 76, 208, 114, 50],
      accounts: [
        {
          name: "client",
          writable: true,
          signer: true,
        },
        {
          name: "freelancer",
        },
        {
          name: "oracle",
        },
        {
          name: "escrow_account",
          writable: true,
        },
        {
          name: "vault_account",
          writable: true,
        },
        {
          name: "system_program",
          address: "11111111111111111111111111111111",
        },
      ],
      args: [
        {
          name: "job_id",
          type: "string",
        },
        {
          name: "amount",
          type: "u64",
        },
        {
          name: "duration_seconds",
          type: "i64",
        },
        {
          name: "spec_hash",
          type: {
            array: ["u8", 32],
          },
        },
      ],
    },
    {
      name: "refund_after_timeout",
      docs: [
        "Permissionless liveness escape hatch. Anyone may call this once the",
        "job's deadline has passed — the caller only pays the transaction fee;",
        "funds always flow to the stored `client`, never to the caller. This",
        "closes the fund-lock risk that exists if the oracle key is lost,",
        "offline, or the AI consensus loop escalates a job and no human ever",
        "resolves it. The vault's full live balance is refunded, matching the",
        "dust-sweep behavior of `release_payment` and `cancel_job`.",
      ],
      discriminator: [213, 61, 128, 68, 149, 201, 53, 130],
      accounts: [
        {
          name: "payer",
          docs: [
            "always flow to the stored `client`, never to this signer, so any",
            "party (the client themselves, or an automated keeper) may trigger",
            "the timeout refund once the deadline has passed.",
          ],
          signer: true,
        },
        {
          name: "client",
          writable: true,
          relations: ["escrow_account"],
        },
        {
          name: "escrow_account",
          writable: true,
          pda: {
            seeds: [
              {
                kind: "const",
                value: [103, 105, 103, 45, 101, 115, 99, 114, 111, 119],
              },
              {
                kind: "account",
                path: "escrow_account.client",
                account: "GigEscrow",
              },
              {
                kind: "account",
                path: "escrow_account.job_id",
                account: "GigEscrow",
              },
            ],
          },
        },
        {
          name: "vault_account",
          writable: true,
          pda: {
            seeds: [
              {
                kind: "const",
                value: [118, 97, 117, 108, 116],
              },
              {
                kind: "account",
                path: "escrow_account.client",
                account: "GigEscrow",
              },
              {
                kind: "account",
                path: "escrow_account.job_id",
                account: "GigEscrow",
              },
            ],
          },
        },
        {
          name: "system_program",
          address: "11111111111111111111111111111111",
        },
      ],
      args: [],
    },
    {
      name: "release_payment",
      discriminator: [24, 34, 191, 86, 145, 160, 183, 233],
      accounts: [
        {
          name: "authority",
          signer: true,
        },
        {
          name: "freelancer",
          writable: true,
          relations: ["escrow_account"],
        },
        {
          name: "client",
          writable: true,
          relations: ["escrow_account"],
        },
        {
          name: "escrow_account",
          writable: true,
          pda: {
            seeds: [
              {
                kind: "const",
                value: [103, 105, 103, 45, 101, 115, 99, 114, 111, 119],
              },
              {
                kind: "account",
                path: "escrow_account.client",
                account: "GigEscrow",
              },
              {
                kind: "account",
                path: "escrow_account.job_id",
                account: "GigEscrow",
              },
            ],
          },
        },
        {
          name: "vault_account",
          writable: true,
          pda: {
            seeds: [
              {
                kind: "const",
                value: [118, 97, 117, 108, 116],
              },
              {
                kind: "account",
                path: "escrow_account.client",
                account: "GigEscrow",
              },
              {
                kind: "account",
                path: "escrow_account.job_id",
                account: "GigEscrow",
              },
            ],
          },
        },
        {
          name: "system_program",
          address: "11111111111111111111111111111111",
        },
      ],
      args: [],
    },
  ],
  accounts: [
    {
      name: "GigEscrow",
      discriminator: [28, 152, 50, 155, 169, 194, 206, 20],
    },
  ],
  errors: [
    {
      code: 6000,
      name: "JobIdTooLong",
      msg: "Job ID exceeds the 32-character maximum.",
    },
    {
      code: 6001,
      name: "InvalidAmount",
      msg: "Funding amount must be greater than zero lamports.",
    },
    {
      code: 6002,
      name: "AmountBelowRentExemption",
      msg: "Amount is below the vault rent-exempt minimum.",
    },
    {
      code: 6003,
      name: "JobNotPending",
      msg: "Job is not in a Pending state.",
    },
    {
      code: 6004,
      name: "UnauthorizedExecution",
      msg: "Signer is neither the escrow client nor the designated oracle.",
    },
    {
      code: 6005,
      name: "InvalidFreelancerTarget",
      msg: "Target account does not match the assigned freelancer.",
    },
    {
      code: 6006,
      name: "InvalidOracleAuthority",
      msg: "Only the designated oracle can authorize cancellation.",
    },
    {
      code: 6007,
      name: "InvalidClientAuthority",
      msg: "Refund target does not match the original client.",
    },
    {
      code: 6008,
      name: "DeadlineNotReached",
      msg: "The settlement deadline has not been reached yet.",
    },
    {
      code: 6009,
      name: "InvalidDuration",
      msg: "Duration must be between 1 hour and 180 days.",
    },
    {
      code: 6010,
      name: "DurationOverflow",
      msg: "Deadline calculation overflowed the i64 range.",
    },
  ],
  types: [
    {
      name: "GigEscrow",
      type: {
        kind: "struct",
        fields: [
          {
            name: "client",
            type: "pubkey",
          },
          {
            name: "freelancer",
            type: "pubkey",
          },
          {
            name: "oracle",
            type: "pubkey",
          },
          {
            name: "amount",
            type: "u64",
          },
          {
            name: "job_id",
            type: "string",
          },
          {
            name: "status",
            type: {
              defined: {
                name: "JobStatus",
              },
            },
          },
          {
            name: "escrow_bump",
            type: "u8",
          },
          {
            name: "vault_bump",
            type: "u8",
          },
          {
            name: "deadline",
            type: "i64",
          },
          {
            name: "spec_hash",
            docs: [
              "SHA-256 commitment to the job spec (description + acceptance",
              "criteria) the client agreed to. The oracle refuses to auto-settle",
              "escrows whose submitted spec does not hash to this value, which",
              "prevents spec substitution at verification time. All-zero means no",
              "spec was committed — such escrows can only be settled manually by",
              "the client or permissionlessly refunded after the deadline.",
            ],
            type: {
              array: ["u8", 32],
            },
          },
        ],
      },
    },
    {
      name: "JobStatus",
      type: {
        kind: "enum",
        variants: [
          {
            name: "Pending",
          },
          {
            name: "Completed",
          },
          {
            name: "Cancelled",
          },
        ],
      },
    },
  ],
} as const;
