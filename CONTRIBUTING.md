# Contributing to ajo-circles-api

Thanks for helping build Ajo Circles! This repo holds the NestJS API and event indexer (TypeScript). The project is split into three repos: `ajo-circles-contracts`, `ajo-circles-api` and `ajo-circles-web`.

## Setup

```bash
pnpm install             # also generates the Prisma client and builds the bindings package
pnpm env:init            # writes .env with fresh local secrets
docker compose up -d db  # Postgres 17 on :5432 (creates ajo and ajo_test)
pnpm db:deploy && pnpm db:seed
pnpm dev                 # http://localhost:4000/docs
```

Before pushing, run:

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm test:int && pnpm build
```

`pnpm test:int` needs the Docker database. It only touches the `ajo_test` database.

## Claiming an issue

1. Pick an open issue. Issues labelled `good first issue` are scoped for a first contribution. Complexity labels (`Trivial`, `Medium`, `High`) are rough effort guides.
2. Comment on the issue saying you would like to work on it and briefly how you plan to approach it. If you found it through the Drips Wave program, apply through Drips as well.
3. Wait for a maintainer to assign it to you before starting, so two people do not work on the same thing.
4. Open a draft PR early. If an assigned issue has no activity for 7 days, a maintainer may unassign it; just comment if you need more time.
5. Work on one assigned issue at a time unless a maintainer says otherwise.

## Branches

Branch from `main` and name the branch after its type and issue: `feat/12-commit-reveal-order`, `fix/31-indexer-cursor`, `docs/7-threat-model`. Keep branches focused on a single issue and rebase on `main` before asking for review.

## Commit messages

We use [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<optional scope>): <summary in the imperative, lower case>

<optional body: what and why>

Closes #<issue>
```

Types: `feat`, `fix`, `docs`, `test`, `refactor`, `perf`, `build`, `ci`, `chore`. Mark breaking changes with `!` (`feat(circle)!: rename payout to release`) and explain them in a `BREAKING CHANGE:` footer. Prefer several small commits that each build and pass tests over one large commit.

## Code style

- Strict TypeScript; no `any` without a comment explaining why.
- Validate every request body and query with class-validator DTOs and document them with `@nestjs/swagger` decorators.
- Amounts stay as decimal strings in JSON and `Decimal(39,0)` in Postgres; never convert i128 values to `number`.
- Indexer changes must stay idempotent: replaying any event must not change the result.

## Tests

Unit tests live next to the code (`*.spec.ts`). Database behaviour belongs in `test/integration/`. Contract events can be captured as fixtures with `scripts/capture-events.ts`.

## Pull request checklist

- [ ] Linked issue in the description with `Closes #N`
- [ ] Tests added or updated for the change
- [ ] `pnpm lint && pnpm typecheck && pnpm test && pnpm test:int && pnpm build` pass locally
- [ ] Docs (README, comments, `.env.example`) updated if behaviour or configuration changed
- [ ] Commits follow Conventional Commits
- [ ] No secrets, private keys or personal data in code, fixtures or logs

## Conduct

By participating you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).
