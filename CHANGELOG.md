# Changelog

All notable changes to Mappers Protocol are documented here. The project follows semantic versioning for release tags.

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
