<!--
Suggested GitHub description:
  Event indexer and REST API for Ajo Circles: rotating savings circles on Stellar Soroban, with wallet sign-in, invites, reliability scores and reminders.
Suggested topics:
  stellar, soroban, nestjs, indexer, prisma, postgresql, sep-10, rosca, savings, financial-inclusion, drips-wave
-->

# Ajo Circles: API

**Indexes every Ajo Circles contract event into Postgres and serves circles, reliability scores, invite links and deadline reminders over REST.**

The other two repos are `ajo-circles-contracts` (the Soroban `circle` contract) and `ajo-circles-web` (the web app).

## The problem

Rotating savings groups (ajo, esusu, susu, chama, tanda) help hundreds of millions of people save. They rely on one trusted collector, keep their records on paper, and fall apart when someone defaults. Ajo Circles moves the money and the rules into a Soroban contract. This API adds what a contract should not do itself: fast queries over history, a reliability score that follows a member between circles, invite links, and email reminders before each deadline.

## Why Stellar and Soroban

- **Contract events are the source of truth.** Every join, contribution, default and payout is a typed Soroban event. The indexer replays them with Stellar RPC `getEvents`, so the API can always be rebuilt from the chain.
- **Wallet-native sign-in.** Authentication follows SEP-10: the API issues a challenge transaction, the member signs it with Freighter, xBull, Albedo or Lobstr, and nothing is ever submitted or paid for.
- **USDC with anchors.** Amounts are USDC (or the TUSDC test asset), and the same accounts can cash in and out through SEP-24 anchors.

## Architecture

```mermaid
flowchart LR
  subgraph Stellar["Stellar testnet"]
    C["circle contract"]
    RPC["Stellar RPC"]
  end
  subgraph API["ajo-circles-api (this repo)"]
    IDX["IndexerService<br/>polls getEvents, saves cursor"]
    PROJ["Projector<br/>idempotent upserts"]
    REST["REST controllers<br/>circles · wallets · invites · auth · faucet"]
    REM["RemindersService"]
  end
  DB[("Postgres")]
  WEB["ajo-circles-web"]
  MAIL["SMTP / console"]
  C -. events .-> RPC
  IDX -- "getEvents(cursor)" --> RPC
  IDX --> PROJ --> DB
  REST --> DB
  REM --> DB
  REM --> MAIL
  WEB -- "REST + JWT" --> REST
```

**Indexer guarantees**

- The RPC cursor is saved after every page, so restarts resume where they stopped.
- Each event is applied in its own transaction that first inserts the raw `ChainEvent` row keyed by the RPC event id. A duplicate id means the event was already applied, so replays and overlapping pages change nothing.
- If the saved position falls outside RPC retention, the indexer restarts at the oldest retained ledger and backfills circle terms from contract state.

## Quickstart

Requires Node 20+, pnpm and Docker.

```bash
pnpm install             # also generates the Prisma client and builds the contract bindings
pnpm env:init            # .env with fresh local secrets, pointing at the testnet deployment
docker compose up -d db  # Postgres 17
pnpm db:deploy && pnpm db:seed
pnpm dev                 # http://localhost:4000/docs
```

`docker compose up --build` runs Postgres and the API together. To use the TUSDC faucet locally, set `TUSDC_ISSUER_SECRET` in `.env` (`stellar keys secret ajo-issuer` after running `make deploy-testnet` in the contracts repo).

## API

OpenAPI docs are served at **`/docs`** (JSON at `/docs-json`).

| Method      | Path                                             | Auth                  | Description                                             |
| ----------- | ------------------------------------------------ | --------------------- | ------------------------------------------------------- |
| GET         | `/health`                                        |                       | Database and indexer status, including lag in ledgers   |
| GET         | `/auth/challenge?account=G…`                     |                       | SEP-10-style challenge transaction                      |
| POST        | `/auth/verify`                                   |                       | Signed challenge → JWT                                  |
| GET / PATCH | `/me`                                            | JWT                   | Reminder email and preferences                          |
| GET         | `/circles?status=&member=&admin=&limit=&offset=` |                       | List circles                                            |
| GET         | `/circles/:id`                                   |                       | Circle with members, rounds, contributions, defaults    |
| GET         | `/circles/:id/rounds`                            |                       | Round timeline                                          |
| GET         | `/circles/:id/members`                           |                       | Members in join order                                   |
| PATCH       | `/circles/:id/metadata`                          | JWT (circle admin)    | Name and description                                    |
| POST        | `/circles/:id/invites`                           | JWT (admin or member) | Create an invite link                                   |
| GET         | `/invites/:code`                                 |                       | Resolve an invite (404 unknown, 410 expired or used up) |
| POST        | `/invites/:code/accept`                          | JWT                   | Count an invite use                                     |
| GET         | `/wallets/:address/reliability`                  |                       | Reliability score across circles                        |
| GET         | `/wallets/:address/circles`                      |                       | Circles a wallet belongs to                             |
| GET         | `/faucet`, POST `/faucet/tusdc`                  |                       | Testnet-only TUSDC faucet                               |

**Reliability score** = on-time contributions ÷ settled rounds × 100, across every circle a wallet belongs to. A round is settled once it has been paid out; in a settled round each member either paid (on time or late) or was covered from collateral (missed). Rounds still collecting do not count, so nobody is penalised before a deadline.

**Reminders** run every 10 minutes (configurable). Members who have not paid the current round get one email when the deadline is within `REMINDER_LEAD_HOURS`. With `MAIL_TRANSPORT=log` (the default) emails are printed to the console.

## Database

Prisma schema: [`prisma/schema.prisma`](prisma/schema.prisma).

| Model                                                        | Source  | Purpose                                                   |
| ------------------------------------------------------------ | ------- | --------------------------------------------------------- |
| `Circle`, `Member`, `Round`, `Contribution`, `DefaultRecord` | indexer | Read model of on-chain state                              |
| `ChainEvent`                                                 | indexer | Raw event log; primary key = RPC event id (idempotency)   |
| `IndexerCursor`                                              | indexer | Saved RPC cursor per contract                             |
| `CircleMetadata`                                             | API     | Off-chain name and description                            |
| `Wallet`                                                     | API     | Reminder email and preferences                            |
| `Invite`                                                     | API     | Invite codes with expiry and use limits                   |
| `AuthChallenge`                                              | API     | Issued challenges; `usedAt` blocks replays                |
| `ReminderLog`                                                | API     | One row per sent reminder; unique key prevents duplicates |

## Testing

```bash
pnpm test       # unit tests (Vitest), including real testnet events as fixtures
pnpm test:int   # integration tests against the Docker Postgres (ajo_test database only)
pnpm lint && pnpm typecheck && pnpm build
```

The integration suite replays the captured testnet events through the real indexer and app, checks the projection, proves replays are idempotent and that a restart resumes from the saved cursor, then exercises REST, sign-in, invites, metadata permissions and reminders over HTTP.

## Testnet deployment

|                      | Address                                                                                                                                                                 |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `circle` contract    | [`CBG72AWLFSARFQ3D45ZLSDLCVPKE6HKJXJ6ELPUYX5QCDHSKRI2F32KI`](https://stellar.expert/explorer/testnet/contract/CBG72AWLFSARFQ3D45ZLSDLCVPKE6HKJXJ6ELPUYX5QCDHSKRI2F32KI) |
| TUSDC (SAC)          | [`CAATWVLVLRNQDVKTFACR53QRMF2A7A5DV2RPWCEQSBKN5LRUIINCCV5A`](https://stellar.expert/explorer/testnet/contract/CAATWVLVLRNQDVKTFACR53QRMF2A7A5DV2RPWCEQSBKN5LRUIINCCV5A) |
| Indexer start ledger | `6022647`                                                                                                                                                               |

## Screenshots

| Swagger docs                                             | Health endpoint                                         |
| -------------------------------------------------------- | ------------------------------------------------------- |
| _screenshot placeholder: `docs/screenshots/swagger.png`_ | _screenshot placeholder: `docs/screenshots/health.png`_ |

## Roadmap

- [x] Idempotent event indexer with persisted cursor and retention fallback
- [x] SEP-10-style wallet sign-in, invites, reliability score, email reminders
- [ ] Full SEP-10 (multisig signers, stellar.toml, client domains)
- [ ] Keeper that triggers due payouts automatically
- [ ] SMS and WhatsApp reminders
- [ ] Prometheus metrics and RPC failover
- [ ] Generated TypeScript client for the web app from the OpenAPI spec

The full backlog of scoped issues is in [`ISSUES.md`](ISSUES.md).

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

## License

[Apache-2.0](LICENSE)
