# Issue backlog: ajo-circles-api

Draft issues for maintainers to review and post. Each has context, acceptance criteria, likely files and a complexity estimate (Trivial / Medium / High).

---

### 1. Full SEP-10: multisig signers and stellar.toml

**Complexity:** High · **Labels:** `auth`, `stellar`

**Context.** `/auth/verify` only accepts a signature from the account's master key (`verifyChallengeTxSigners` with `[account]`). Accounts with multisig or a disabled master key cannot sign in, and there is no `stellar.toml` advertising the web auth endpoint.

**Acceptance criteria**

- [ ] For existing accounts, load signers and thresholds from the network and verify with `WebAuth.verifyChallengeTxThreshold` at the medium threshold.
- [ ] Accounts that do not exist yet still work with the master key.
- [ ] Serve `/.well-known/stellar.toml` with `WEB_AUTH_ENDPOINT` and `SIGNING_KEY`.
- [ ] Unit tests for a 2-of-3 multisig account (mocked account lookup) and an account with master weight 0.

**Files likely touched:** `src/auth/auth.service.ts`, `src/auth/auth.controller.ts`, `src/stellar/stellar.service.ts`, `src/auth/auth.service.spec.ts`

---

### 2. Keeper job that releases due payouts

**Complexity:** High · **Labels:** `enhancement`, `stellar`

**Context.** `payout` is permissionless but someone must submit it. If nobody does, recipients wait. The API already knows every round's deadline.

**Acceptance criteria**

- [ ] A `KeeperService` (off by default, `KEEPER_ENABLED`) finds active circles whose current round is due (everyone paid, or deadline passed) and submits `payout` from a funded keeper key (`KEEPER_SECRET`).
- [ ] At most one attempt per round per minute; failures are logged with the contract error name.
- [ ] Tests with a mocked contract client for due, not-due and already-paid rounds.
- [ ] `.env.example` and README document the keeper and the fee it pays.

**Files likely touched:** new `src/keeper/*`, `src/config/env.ts`, `.env.example`, `README.md`

---

### 3. Email verification for reminder addresses

**Complexity:** Medium · **Labels:** `privacy`, `enhancement`

**Context.** `PATCH /me` stores any email and reminders start immediately, so someone could sign up a third party's address.

**Acceptance criteria**

- [ ] Setting an email stores it as unverified and sends a one-time link (token expires in 24 h).
- [ ] `GET /me/verify-email?token=` marks it verified; reminders only go to verified addresses.
- [ ] Every reminder email has a one-click unsubscribe link.
- [ ] Prisma migration; unit and integration tests.

**Files likely touched:** `prisma/schema.prisma`, new migration, `src/wallets/*`, `src/reminders/reminders.service.ts`, `test/integration/api.int.spec.ts`

---

### 4. SMS and WhatsApp reminders

**Complexity:** High · **Labels:** `enhancement`, `notifications`

**Context.** Many savings-group members use phones more than email. Reminders should support SMS or WhatsApp through a provider interface.

**Acceptance criteria**

- [ ] A `NotificationChannel` interface with email, SMS and WhatsApp implementations; the provider (for example Twilio or Africa's Talking) is selected by env.
- [ ] Members choose channels on `PATCH /me`; phone numbers are verified with a code before use.
- [ ] `ReminderLog` records the channel; each channel is reminded at most once per round.
- [ ] Log transport for development, like email.

**Files likely touched:** `src/reminders/*`, `src/wallets/*`, `prisma/schema.prisma`, `.env.example`

---

### 5. Notify on payout received and on defaults

**Complexity:** Medium · **Labels:** `enhancement`, `notifications`

**Context.** Members only get "due soon" reminders. They should also hear when they receive a pot, or when a missed contribution was taken from their collateral.

**Acceptance criteria**

- [ ] After the indexer projects `paid_out` or `defaulted`, a notification is queued for the affected member (if they have a verified contact).
- [ ] Sending happens outside the indexer transaction and is retried; a slow mail server must not slow indexing.
- [ ] Integration test: replaying a `paid_out` event twice sends one notification.

**Files likely touched:** `src/indexer/indexer.service.ts`, `src/reminders/*`, `test/integration/api.int.spec.ts`

---

### 6. RPC failover across multiple endpoints

**Complexity:** Medium · **Labels:** `reliability`, `indexer`

**Context.** The indexer and faucet use one `STELLAR_RPC_URL`. If that provider is down, indexing stops.

**Acceptance criteria**

- [ ] `STELLAR_RPC_URLS` accepts a comma-separated list; `STELLAR_RPC_URL` keeps working.
- [ ] The event source rotates to the next URL after repeated failures and reports the active URL in `/health`.
- [ ] Unit test with two fake sources where the first fails.

**Files likely touched:** `src/config/env.ts`, `src/stellar/stellar.service.ts`, `src/indexer/indexer.module.ts`, `src/health/health.controller.ts`

---

### 7. Prometheus metrics endpoint

**Complexity:** Medium · **Labels:** `observability`

**Context.** `/health` gives a snapshot but there is no history of indexer lag, event throughput or request latency.

**Acceptance criteria**

- [ ] `GET /metrics` in Prometheus text format: indexer lag (ledgers), events applied (counter, by type), sync errors, HTTP requests by route and status, reminder emails sent.
- [ ] Endpoint can be disabled or protected with a bearer token via env.
- [ ] Example Grafana panel JSON in `docs/`.

**Files likely touched:** new `src/metrics/*`, `src/indexer/indexer.service.ts`, `src/app.module.ts`, `.env.example`

---

### 8. Reconciliation job against contract state

**Complexity:** Medium · **Labels:** `indexer`, `reliability`

**Context.** If an event is ever mis-decoded or missed, the read model drifts from the chain and nothing notices.

**Acceptance criteria**

- [ ] A scheduled job reads `get_circle` and the current `get_round` for active circles and compares status, current round, members and contributions with Postgres.
- [ ] Mismatches are logged and counted; `RECONCILE_FIX=true` makes it correct the row and record what changed.
- [ ] Test with a deliberately corrupted row.

**Files likely touched:** new `src/indexer/reconcile.service.ts`, `src/stellar/stellar.service.ts`, tests

---

### 9. Cursor-based pagination for `/circles`

**Complexity:** Trivial · **Labels:** `good first issue`, `api`

**Context.** `GET /circles` uses `limit` / `offset`, which gets slow and skips rows when new circles arrive while paging.

**Acceptance criteria**

- [ ] Accept `cursor` (an opaque string encoding the last `chainId`) and return `nextCursor`; keep `offset` for backwards compatibility.
- [ ] Swagger documents both.
- [ ] Integration test pages through all circles with `limit=1`.

**Files likely touched:** `src/circles/circles.dto.ts`, `src/circles/circles.service.ts`, `test/integration/api.int.spec.ts`

---

### 10. Persist faucet cooldowns

**Complexity:** Trivial · **Labels:** `good first issue`, `faucet`

**Context.** `FaucetService` keeps the per-address cooldown in memory, so a restart (or running two instances) resets it.

**Acceptance criteria**

- [ ] A `FaucetGrant` table records address, amount, tx hash and time.
- [ ] The cooldown check reads the latest grant; behaviour otherwise unchanged.
- [ ] Unit test updated; migration added.

**Files likely touched:** `prisma/schema.prisma`, new migration, `src/faucet/faucet.service.ts`, `src/faucet/faucet.service.spec.ts`

---

### 11. Structured JSON logs with request ids

**Complexity:** Medium · **Labels:** `observability`, `dx`

**Context.** Logs are Nest's default text format, which is hard to search in production and does not tie a request to the queries and RPC calls it caused.

**Acceptance criteria**

- [ ] `LOG_FORMAT=json` switches to JSON logs (for example via `nestjs-pino`), with `requestId` on every line during a request.
- [ ] Emails and JWTs are redacted from logs.
- [ ] Text logs stay the default in development.

**Files likely touched:** `src/main.ts`, `src/app.module.ts`, `src/config/env.ts`, `.env.example`

---

### 12. Reliability score v2: recency and size

**Complexity:** Medium · **Labels:** `enhancement`, `reputation`

**Context.** The score treats a missed 1 USDC round three years ago the same as a missed 500 USDC round last week.

**Acceptance criteria**

- [ ] Documented formula weighting each settled round by recency (for example a 180-day half-life) and contribution size.
- [ ] Returned as `scoreV2` alongside the existing `score`, so the web app can switch over separately.
- [ ] Pure function with table-driven unit tests; README explains both scores.

**Files likely touched:** `src/wallets/reliability.ts`, `src/wallets/reliability.spec.ts`, `src/wallets/wallets.service.ts`, `src/wallets/wallets.dto.ts`, `README.md`

---

### 13. List and revoke invites

**Complexity:** Trivial · **Labels:** `good first issue`, `invites`

**Context.** An organiser cannot see which invite links exist for a circle or kill one that leaked.

**Acceptance criteria**

- [ ] `GET /circles/:id/invites` (admin or member) lists active invites.
- [ ] `DELETE /invites/:code` (creator or circle admin) revokes it; resolving a revoked code returns 410.
- [ ] Integration tests for both, including a forbidden caller.

**Files likely touched:** `src/invites/*`, `prisma/schema.prisma`, `test/integration/api.int.spec.ts`

---

### 14. Integration test for the retention fallback

**Complexity:** Trivial · **Labels:** `good first issue`, `testing`

**Context.** When the stored cursor is older than RPC retention, `IndexerService` restarts at the oldest ledger. This path is only covered by `isRetentionError` unit tests.

**Acceptance criteria**

- [ ] The fake event source throws a realistic "startLedger must be between…" error for an old cursor.
- [ ] Test asserts the indexer recovers, applies the remaining events and saves a new cursor.

**Files likely touched:** `test/integration/api.int.spec.ts`

---

### 15. HTTP hardening

**Complexity:** Trivial · **Labels:** `security`

**Context.** The API has validation and rate limiting but no security headers or body size limit.

**Acceptance criteria**

- [ ] Add `helmet` with a CSP suitable for Swagger UI at `/docs`.
- [ ] JSON body limit of 32 KB.
- [ ] `trust proxy` configurable so rate limits use the client IP behind a load balancer.
- [ ] Test that an oversized body returns 413.

**Files likely touched:** `src/setup-app.ts`, `src/config/env.ts`, `.env.example`

---

### 16. Publish a Docker image on release

**Complexity:** Medium · **Labels:** `ci`, `deployment`

**Context.** CI builds the Docker image but throws it away.

**Acceptance criteria**

- [ ] On a `v*` tag, build multi-arch (amd64, arm64) and push to `ghcr.io/<owner>/ajo-circles-api` with the version and `latest` tags.
- [ ] Image runs as a non-root user (already true) and passes a container scan (for example Trivy) in CI.
- [ ] README shows `docker run` with the required env vars.

**Files likely touched:** new `.github/workflows/release.yml`, `Dockerfile`, `README.md`

---

### 17. Re-index command

**Complexity:** Medium · **Labels:** `indexer`, `dx`

**Context.** Fixing a projection bug requires rebuilding the read model from a known ledger, which today means editing tables by hand.

**Acceptance criteria**

- [ ] `pnpm reindex --from-ledger <n>` (or `--from-raw` to replay stored `ChainEvent` rows without RPC) rebuilds derived tables in a transaction.
- [ ] Off-chain tables (`Wallet`, `Invite`, `CircleMetadata`, `ReminderLog`) are never touched.
- [ ] Refuses to run while the API's indexer is running against the same database (advisory lock).

**Files likely touched:** new `scripts/reindex.ts`, `src/indexer/indexer.service.ts`, `src/indexer/projector.ts`, `package.json`

---

### 18. Event schema versioning in the decoder

**Complexity:** Medium · **Labels:** `indexer`

**Context.** If the contract changes an event's fields, the decoder throws and stores the event as `unknown`. Upgrades need a way to decode old and new shapes.

**Acceptance criteria**

- [ ] Decoder dispatches on `(name, version)`; version comes from an optional event field or the contract's Wasm hash at that ledger.
- [ ] `unknown` events are counted in `/health` and can be replayed after upgrading the API (see issue 17).
- [ ] Unit tests for two versions of `paid_out`.

**Files likely touched:** `src/indexer/event-decoder.ts`, `src/indexer/event-decoder.spec.ts`, `src/health/health.controller.ts`

---

### 19. Generate a typed client from the OpenAPI spec

**Complexity:** Medium · **Labels:** `dx`

**Context.** The web app hand-writes response types in `src/lib/api.ts`, which can drift from the DTOs here.

**Acceptance criteria**

- [ ] `pnpm openapi:export` writes `openapi.json` from the app without starting the server or touching the database.
- [ ] CI checks the committed `openapi.json` is current.
- [ ] Short guide for the web repo on generating types (for example with `openapi-typescript`).

**Files likely touched:** new `scripts/export-openapi.ts`, `openapi.json`, `.github/workflows/ci.yml`, `README.md`
