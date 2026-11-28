# Release Notes

## v0.1.1 — 2026-11-28

Mappers Protocol v0.1.1 is a security-hardening release. It clears the failing Security Audit workflow, closes authorization and prompt-injection gaps in the Oracle and API server, fixes an on-chain job-ID collision that could settle the wrong escrow, and ships recorded local on-chain verification evidence.

### Highlights

| Area         | Change                                                                                                                                                                                                   |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dependencies | All high/critical transitive npm vulnerabilities pinned to patched versions; `pnpm audit --audit-level=high` reports zero findings.                                                                      |
| Oracle       | `ORACLE_API_KEY` required in production; timing-safe key check; auth on job reads; wrong-oracle submissions rejected; prompt-delimiter injection stripped; single-provider failure degrades to ESCALATE. |
| Job store    | Store keys job IDs to a list of escrows (IDs are unique per client on-chain); ambiguous lookups return 409 instead of resolving the wrong escrow.                                                        |
| API server   | helmet, body limits, rate limiting, generic 500s; optional `API_KEY` write auth; pubkey validation; pagination cap; honest oracle error forwarding.                                                      |
| SDK          | `OracleClient` accepts an API key; job ID length checked in UTF-8 bytes to match the 32-byte on-chain limit.                                                                                             |
| CI           | Dependabot ignores breaking majors for `@solana/web3.js`/`anchor-lang`; semantic-title check no longer fails on merge commits.                                                                           |

### Validation

Typecheck, workspace build, and 80 Oracle unit tests pass locally; `pnpm audit` and `cargo audit` (CI flags) report zero high/critical findings; `anchor build` produces the SBF artifact and IDL; `anchor test` passes 10/10 on-chain integration tests against `solana-test-validator`. Full command output is in [`docs/VERIFICATION.md`](../VERIFICATION.md). All remote workflows pass on `main`.

### Deployment notes

- Set `ORACLE_API_KEY` on the Oracle — mandatory when `NODE_ENV=production`.
- Set `API_KEY` and `ORACLE_API_KEY` on the API server to enable write authentication and forward the key upstream.
- SDK consumers of an authenticated Oracle: `new OracleClient(url, apiKey)`.

See the repository [`CHANGELOG.md`](../../CHANGELOG.md) and the [GitHub release](https://github.com/mrphatom/mappers_contract/releases/tag/v0.1.1) for the release record.

## v0.1.0 — 2026-08-18

Mappers Protocol v0.1.0 is the first tagged repository release. It establishes the reproducible baseline for the Solana escrow program, Oracle middleware, API/dashboard workspace, shared libraries, CI/CD gates, and version-controlled documentation.

### Included in this release

| Area            | Baseline                                                                                                                |
| --------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Escrow          | Anchor program with separate GigEscrow and Vault PDAs, lifecycle validation, rent reclamation, and bounded job-ID seeds |
| Oracle          | Node.js workspace package with Helius Yellowstone gRPC listener and independent Gemini/Claude verdict handling          |
| API             | Express 5 server with Drizzle ORM and PostgreSQL integration                                                            |
| Dashboard       | React 19, Vite, Tailwind CSS, shadcn/ui, and generated TanStack Query hooks                                             |
| SDK and schemas | TypeScript SDK, OpenAPI source, Zod schemas, and generated React client                                                 |
| Automation      | CI, Anchor, Security Audit, CodeQL, DCO, semantic-title, wiki-sync, and Dependabot workflows                            |
| Deployment      | Devnet program `52yt1gCbPeiKP4JYjUVKmMJSgBMMcUx8xRGqozMKX2Mu`                                                           |

### Validation

The release baseline passed root frozen-lockfile installation, shared-library typechecking, full workspace typechecking and build, Oracle strict typechecking, 78 Oracle tests, and the remote Anchor build and integration suite. The five required main-branch workflows passed for the release preparation commit.

### Known boundaries

Mainnet-Beta is not deployed. Production Oracle key management, operational monitoring, and broader end-to-end Devnet demonstrations remain future work. Dependabot ignores a small number of dependency names whose updater currently returns opaque upstream errors; those dependencies remain subject to manual review.

See the repository [`CHANGELOG.md`](../../CHANGELOG.md) and the [GitHub release](https://github.com/mrphatom/mappers_contract/releases/tag/v0.1.0) for the release record.
