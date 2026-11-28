# Changelog

All notable changes to Mappers Protocol are documented here. The project follows semantic versioning for release tags.

## [Unreleased]

Post-release fixes found by exercising the SDK and API server end-to-end against a local `solana-test-validator` and PostgreSQL.

### Fixed

- SDK: `lib/sdk/src/idl.ts` and `oracle/idl.json` were stale — missing `duration_seconds`, `refund_after_timeout`, and `deadline`, and using camelCase field names the program never emits. Both are regenerated from `anchor build` output. Anchor 0.32's `BorshCoder` requires the full IDL (types, accounts, errors) to construct, which the hand-written IDL lacked.
- SDK: fetched `GigEscrow` accounts decode with snake_case wire names (`job_id`, `escrow_bump`, `vault_bump`). `client.ts` now maps them to the camelCase `GigEscrowAccount` shape with a dual snake/camel fallback.
- SDK: `GigEscrowAccount` gained the `deadline` field; `InitializeJobParams` gained `durationSeconds` (optional, defaults to 7 days via `DEFAULT_JOB_DURATION_SECONDS`); `initializeJob` validates amount and duration bounds client-side before sending.
- SDK: added `refundAfterTimeout()` — the permissionless post-deadline refund instruction was missing from the client entirely.
- API server: duplicate `jobId` returned 500 instead of the intended 409 — drizzle-orm wraps pg errors in `DrizzleQueryError`, so the SQLSTATE `23505` lives on `err.cause`, not `err`.
- Oracle: `GigEscrow` decoding produced snake_case fields (`job_id`, `escrow_bump`) and PascalCase status variants (`Pending`) while the rest of the oracle expected camelCase/lowercase — `escrow.jobId` was `undefined`, which broke store keys, vault PDA derivation, and would have failed every settlement transaction. Added `normalizeGigEscrow` applied to both the gRPC listener decode and `fetchEscrow`; `GigEscrow` type gained the missing `deadline` field.
- API server: submit proxy returned 500 "Unexpected oracle response shape" _after_ the oracle had already settled on-chain — the oracle omits `txSig`/`error` keys when unset but the generated `SubmitDeliverableResponse` schema declares them required-nullable. The route now normalizes missing keys to `null` before parsing.
- Oracle verification: `ANTHROPIC_API_KEY` (and `GEMINI_API_KEY`) are no longer individually required — at least one provider key must be set. With a single key the oracle runs single-provider consensus: the configured model's verdict decides RELEASE/REFUND at the existing confidence thresholds, sub-threshold or ambiguous verdicts still ESCALATE, and a startup warning notes the disabled dual-model protection. Previously, running with only one key meant every submission escalated (the missing provider always failed).
- Oracle durability: the pending-job store was in-memory only and detection depended entirely on a single-vendor Helius gRPC stream. The store now persists to `ORACLE_STORE_PATH` (default `./oracle-store.json`, debounced atomic writes, restored on boot), and a new RPC reconciler poller (`ORACLE_POLL_INTERVAL_SECONDS`, default 30s, `0` disables) re-reads all program accounts via `getProgramAccounts` — upserting pending escrows, removing resolved/closed ones, and healing missed events. `HELIUS_GRPC_ENDPOINT`/`HELIUS_API_KEY` are now optional; the oracle runs on the poller alone when unset.

### Verified

- SDK end-to-end on `solana-test-validator`: `initializeJob` (explicit and default duration), `fetchEscrow`/`fetchEscrowByJobId`/`fetchAllEscrows`/`fetchEscrowsByClient`, `releasePayment` (client-signed), `cancelJob` (oracle-signed refund), `refundAfterTimeout` after clock warp (client refunded, escrow closed), re-init after PDA close, and byte-length jobId rejection — 15/15 checks.
- Oracle HTTP surface: `ORACLE_API_KEY` enforcement (401 without/with wrong key), strict `/submit` body validation, 404 on unknown job, 409 on ambiguous jobId.
- API server against real PostgreSQL: schema push, authenticated CRUD, duplicate → 409, PATCH status, pubkey validation, stats, oracle health proxy, and `/jobs/:jobId/submit` proxying to the oracle with correct upstream error forwarding.
- Oracle resilience on `solana-test-validator` with **no Helius configured**: RPC poller detected all 7 pending escrows within one interval, `/jobs/:jobId` served correct normalized data, and a process restart restored all 7 escrows from the persisted store (`[store] Restored 7 escrow(s)`).
- **Full live pipeline with a real Gemini key** (`gemini-2.5-flash`; `gemini-3.8-flash` was returning 503/high-demand during testing): escrow init via SDK → api-server `POST /api/jobs` → oracle poller detection → `POST /api/jobs/:jobId/submit` proxy → Gemini verdict APPROVED 1.00 → on-chain `release_payment` (freelancer paid, escrow closed) → api-server DB auto-updated to `completed` with txSig. Verified twice end-to-end.

## [0.1.1] - 2026-11-28

A security-hardening release. It resolves the failing Security Audit workflow, closes several oracle/API-server authorization and injection gaps, fixes an on-chain job-ID collision that could resolve the wrong escrow, and adds local on-chain verification evidence.

### Security

- Pinned patched versions for all high/critical transitive npm vulnerabilities (`proxy-addr`, `body-parser`, `fast-uri`, `toml`, `brace-expansion`, `markdown-it`, `source-map-js`, `js-yaml`, `vite`, `zod`). `pnpm audit --audit-level=high` now reports zero findings.
- Oracle: `ORACLE_API_KEY` is required when `NODE_ENV=production` — `/submit` moves on-chain funds and previously ran unauthenticated whenever the variable was unset.
- Oracle: timing-safe API key comparison; `/jobs/:jobId` reads now require the API key as well.
- Oracle: `/submit` rejects escrows that designate a different oracle key instead of failing late on-chain.
- Oracle: prompt-injection defense strips structural delimiter tags (`job_metadata`, `job_description`, `acceptance_criteria`, `deliverable`) from untrusted job fields before they reach the model prompts.
- API server: `helmet`, 100kb request body limits, a 300 requests/minute rate limit, and a generic 500 error handler replace the previous unauthenticated, unhardened surface.
- API server: optional write authentication via `API_KEY` (`X-API-Key` or `Authorization: Bearer`) protects job creation, updates, and deliverable submission; reads remain public for the dashboard. A startup warning is logged while the variable is unset.
- API server: Solana public keys are validated as canonical 32-byte base58 on job creation; pagination is capped at 500; duplicate `jobId` returns 409; oracle 4xx responses are forwarded instead of masked as 500; oracle-unreachable degrades to a 503 stub; `ORACLE_API_KEY` is forwarded to the oracle.
- Dependabot now ignores semver-major updates for `@solana/web3.js` and `anchor-lang`, which previously produced CI-failing grouped upgrades.

### Fixed

- Oracle store collision: on-chain job IDs are unique per client, not globally. The store now maps each job ID to a list of escrows, `/submit` and `/jobs/:jobId` return 409 on ambiguity, and resolution removes only the escrow that settled — a submission can no longer resolve or evict the wrong escrow.
- Oracle resilience: a single LLM provider failure degrades to ESCALATE (human arbitration) instead of a 500 that left jobs unresolvable; only a total outage of both providers errors.
- SDK: `OracleClient` accepts an optional API key and sends `X-API-Key`; the job ID length check now measures UTF-8 bytes to match the program's 32-byte limit.
- CI: the Semantic PR Title `check-commit` job no longer fails on GitHub merge commits pushed to `main` (merge-commit detection now reads commit headers directly, which is safe under shallow checkout).

### Added

- `docs/VERIFICATION.md` records the complete local verification run for this release: typecheck, workspace build, 80 Oracle unit tests, `pnpm audit`, `cargo audit` with CI flags, `anchor build` artifacts, and 10/10 on-chain Anchor integration tests against `solana-test-validator`.

## [0.1.0] - 2026-08-18

The first public repository release establishes the Solana escrow program, Oracle middleware, API/dashboard workspace, SDK, security gates, and contributor documentation as a reproducible baseline.

### Added

- Anchor-based Solana escrow program with separate GigEscrow and Vault PDAs.
- Devnet deployment at `52yt1gCbPeiKP4JYjUVKmMJSgBMMcUx8xRGqozMKX2Mu`.
- Oracle middleware for Helius Yellowstone gRPC event streaming and dual-model Gemini/Claude verification.
- Express 5 API server with PostgreSQL and Drizzle ORM integration.
- React 19 dashboard with generated TanStack Query client libraries.
- TypeScript SDK and shared API schema packages.
- Version-controlled wiki documentation under `docs/wiki/` with automated synchronization to the GitHub Wiki.
- Required CI, Anchor, security, CodeQL, semantic-title, and DCO validation workflows.
- Dependabot coverage for the root pnpm workspace, Cargo program, and GitHub Actions.

### Changed

- Oracle is now a first-class member of the root pnpm workspace and uses the root `pnpm-lock.yaml`.
- Root validation commands include Oracle typechecking and tests through `pnpm run typecheck:oracle` and `pnpm run test:oracle`.
- Anchor test execution uses the repository’s pinned TypeScript configuration and CI compatibility toolchain.
- PDA derivation and initialization enforce the Solana 32-byte seed boundary for job IDs.
- Documentation now reflects the actual monorepo layout, current toolchain, release process, and CI/CD gates.

### Fixed

- Dependabot’s unsupported nested pnpm workspace updater failure.
- Oracle’s strict Express middleware and Yellowstone client type compatibility issues.
- Missing direct Oracle runtime dependency for `bn.js` under pnpm’s strict workspace resolution.
- Anchor test runner compatibility with the repository TypeScript toolchain.
- DCO and semantic-title validation for Dependabot-generated pull requests.

### Security

- Root workspace installs enforce a minimum package release age and an explicit build-script allowlist.
- Security Audit runs Cargo and pnpm audits with only documented Solana transitive advisories ignored.
- CodeQL and DCO checks run as protected repository gates.
- Secrets remain environment-provided; private keys and model credentials are not included in the release.

[0.1.1]: https://github.com/mrphatom/mappers_contract/releases/tag/v0.1.1
[0.1.0]: https://github.com/mrphatom/mappers_contract/releases/tag/v0.1.0
