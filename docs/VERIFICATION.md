# Local Verification Evidence

Verification of the `fix/security-audit-overrides` branch (PR #37), run locally
on 2026-11-28. This complements CI — every gate below was executed on a real
machine, including a full on-chain Anchor test against `solana-test-validator`.

## Toolchain

| Tool        | Version                                                 | Source                                                                                         |
| ----------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Node.js     | v24.22.3                                                | nvm                                                                                            |
| pnpm        | 12.23.0                                                 | corepack                                                                                       |
| Solana CLI  | 1.18.26 (`src:c2b35002; feat:3241752014, client:Agave`) | anza-xyz/agave release tarball — same version pinned in `.github/workflows/anchor.yml`         |
| Anchor CLI  | 0.30.1                                                  | `npm i -g @coral-xyz/anchor-cli@0.30.1` — same install method as `metadaoproject/setup-anchor` |
| Rust        | nightly-2025-04-01 (build), stable 1.100.1              | rustup — nightly matches CI's `RUSTUP_TOOLCHAIN`                                               |
| cargo-audit | 0.23.0                                                  | rustsec prebuilt binary                                                                        |

Note: `cargo install anchor-cli --version 0.30.1` fails on current stable Rust —
transitive `ahash 0.7.6` requires the removed `stdsimd` feature gate. CI avoids
this by installing the prebuilt npm package; the same applies locally.

## Results

### Typecheck — PASS

```
$ pnpm run typecheck
apps/api-server typecheck: Done
apps/dashboard  typecheck: Done
oracle          typecheck: Done
scripts         typecheck: Done
```

### Build — PASS

```
$ pnpm run build
apps/api-server build: ⚡ Done in 351ms   (esbuild → dist/*.mjs)
apps/dashboard  build: ✓ 2104 modules transformed → dist/public/
```

### Oracle unit tests — PASS (80/80)

```
$ pnpm run test:oracle
 Test Files  5 passed (5)
      Tests  80 passed (80)
```

Includes new tests covering the production `ORACLE_API_KEY` requirement.

### Security audit (pnpm) — PASS

```
$ pnpm audit --audit-level=high
0 high/critical vulnerabilities (25 low/moderate remain, below the CI gate)
```

### cargo audit — PASS (CI-equivalent flags)

```
$ cargo audit --ignore RUSTSEC-2022-0093 --ignore RUSTSEC-2024-0344
warning: 12 allowed warnings found
(exit 0)
```

The two ignores are the advisories CI already excludes: Solana 1.18.26
transitively pins `curve25519-dalek 3.2.1` (RUSTSEC-2024-0344), which cannot be
upgraded independently of Anchor 0.30.1 — see `.github/workflows/security.yml`.

### anchor build — PASS

```
$ RUSTUP_TOOLCHAIN=nightly-2025-04-01 anchor build
   Compiling project_mappers v0.1.0
    Finished `test` profile [unoptimized + debuginfo] target(s)
```

Artifacts produced:

```
target/deploy/project_mappers.so   270,536 bytes  (SBF/BPF bytecode)
target/deploy/project_mappers-keypair.json
target/idl/project_mappers.json    11,283 bytes   (Anchor IDL)
```

Only pre-existing `unexpected cfg` warnings from anchor-lang/spl macros; no errors.

### anchor test — PASS (10/10 on-chain)

```
$ RUSTUP_TOOLCHAIN=nightly-2025-04-01 anchor test --skip-lint
```

`solana-test-validator` v1.18.26 started, the program was deployed from
`target/deploy/project_mappers.so`, and the ts-mocha suite executed real
transactions against the BPF program:

```
  project_mappers
    initialize_job
      ✔ creates escrow, locks SOL in vault, stores correct state (412ms)
      ✔ rejects job_id longer than 32 characters
      ✔ rejects zero amount
      ✔ rejects amount below rent-exempt floor
    release_payment
      ✔ oracle releases payment to freelancer and closes escrow (413ms)
      ✔ client can manually release payment (807ms)
      ✔ rejects unauthorized signer (823ms)
      ✔ rejects double-spend on completed job (810ms)
    cancel_job
      ✔ oracle refunds client and closes escrow (409ms)
      ✔ rejects cancel by non-oracle signer (820ms)

  10 passing (7s)
```

This exercises real escrow creation with SOL locked in the vault PDA,
oracle-signed release and refund transactions, and on-chain rejection of
unauthorized signers, non-oracle cancellation, and double-spend — verified by
the runtime, not mocks.

## CI status on PR #37

All checks green: `pnpm-audit`, `cargo-audit`, `workspace`, `oracle`,
`format-check`, `check`, `check-title`, `anchor-build-test` (4m48s),
`analyze (javascript-typescript)` (CodeQL), Vercel deploy.
