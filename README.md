# Asset Dashboard

A personal portfolio dashboard for stocks and ETFs held in a regular brokerage
account and an IRA. Record your trades and cash balances in one place and
review what you own, what it's worth, and how it's doing. **It only records
and reviews** — no broker connections, no order placement, US dollars only.

Holdings are **never stored**. They are calculated from your trades using the
average-cost method, so the trade list is the single source of truth and
nothing can drift. Cash balances are entered and updated by hand (trades do
not change them automatically). All money and quantity math uses exact
decimals — prices to the cent, fractional shares (e.g. `0.5`) supported.

## Stack

- Next.js (App Router, TypeScript) — all pages are client components that talk
  to the API; the UI never touches the database directly
- API route handlers for every database operation
- Prisma 7 (driver adapter `@prisma/adapter-pg`) on PostgreSQL 17
- Docker Compose runs the app and the database with a named volume, so data
  survives restarts
- Vitest unit tests for the holdings engine and quote parsing
- Optional live quotes from Finnhub's free API (server-side only; the API key
  lives in `.env`, never in the browser or the repo)

## Setup (local development)

Prerequisites: Node 20+ and Docker.

```bash
cp .env.example .env        # fill in FINNHUB_API_KEY (optional — see below)
npm install                 # also runs prisma generate
npm run db:up               # start Postgres 17 in Docker (127.0.0.1:5432)
npm run db:migrate          # create/update the schema
npm run db:seed             # load made-up demo data (safe to run twice)
npm run dev                 # http://localhost:3000
```

Reset everything from scratch:

```bash
docker compose down -v          # wipes the database volume
npm run db:up && npm run db:migrate && npm run db:seed
```

### Run everything in Docker

```bash
docker compose up -d --build                     # db + migrations + app on 127.0.0.1:3000
docker compose --profile seed up seed            # optional: load demo data (idempotent)
```

On every start the `migrate` service runs `prisma migrate deploy` and the app
waits for it to finish, so a fresh empty volume comes up with a complete
schema. Data lives in the named volume `pgdata` and survives
`docker compose down` / `up`. `docker compose down -v` wipes it.

### Prices

Every asset has a current price and the time it was last set. You can:

- type a price by hand (Assets page, or the asset detail page), or
- press **Refresh prices** on the dashboard — the server fetches quotes from
  Finnhub and saves each price with a timestamp.

If `FINNHUB_API_KEY` is missing from `.env` or the API fails, the app keeps
working with the last known prices and shows a clear message (per-symbol
failures are reported). Free-tier quotes are delayed ~15 minutes. Symbols
must be US stocks/ETFs; unknown symbols come back as "no data".

## Business rules

- A **sell can't exceed** what that account held at that point in time. Every
  trade create, edit and delete replays the full chronological timeline
  (ordered by trade date, then creation time, then id) and is refused with
  HTTP 409 if any holding would drop below zero at any point.
- An **account or asset that has trades can't be deleted** (HTTP 409 with a
  clear message). Editing them is fine.
- **Cash can't be negative** and is only changed by hand.
- **Trade dates can't be in the future.**
- Account type (BROKERAGE/IRA) is a label only — the math is identical.
- Realized P/L is computed per account+asset pair (like a brokerage would),
  then summed; unrealized P/L uses each asset's current price. Dashboard
  totals and allocation include cash.

## Architecture

```
Browser (React client components — src/app/*)
   │  fetch JSON (src/lib/api.ts)
   ▼
API route handlers (src/app/api/**)          ← the ONLY routes into the DB
   ▼
Services (src/services/*) — validation (zod), business rules, error mapping
   ├── Holdings engine (src/lib/holdings.ts) — pure functions: average cost,
   │   realized/unrealized P/L, "never below zero" timeline checks
   └── Prisma client (src/lib/db.ts, @prisma/adapter-pg)
          ▼
       PostgreSQL 17 (Docker, named volume pgdata)

Prices: services/prices.ts ── server-side fetch with FINNHUB_API_KEY ──▶ Finnhub
```

- The UI is never allowed to talk to the database directly; every database
  operation goes through an API route handler.
- Trade mutations (create/edit/delete) run inside a transaction that locks the
  account row (`SELECT … FOR UPDATE`), so concurrent double-clicks are
  serialized: the loser waits, re-validates against committed data, and gets
  a 409.
- All decimals are `Decimal` in the database and strings over JSON; they are
  only formatted for display.

### API endpoints

| Endpoint | Methods | Purpose |
|---|---|---|
| `/api/accounts` | GET, POST | list (with trade counts) / create |
| `/api/accounts/[id]` | GET, PATCH, DELETE | detail (cash, holdings, trades) / edit / delete (refused if trades exist) |
| `/api/assets` | GET, POST | list / create |
| `/api/assets/[id]` | GET, PATCH, DELETE | detail (per-account holdings, history) / edit incl. hand price / delete (refused if trades exist) |
| `/api/trades` | GET, POST | list (`?accountId=&assetId=`) / record |
| `/api/trades/[id]` | PATCH, DELETE | edit / delete (both re-validate the timeline) |
| `/api/prices/refresh` | POST | fetch quotes from Finnhub, update prices + timestamps |
| `/api/dashboard` | GET | totals, allocation (incl. cash), unrealized + realized P/L, recent trades |

Errors: `400` validation, `404` not found, `409` business rules, `503` market
data unavailable. All responses are JSON; error bodies are `{ "error": "…" }`.

### Entity-relationship diagram

Matches `prisma/schema.prisma` (holds are derived, not stored — there is no
Holdings table).

```mermaid
erDiagram
    ACCOUNT {
        string   id PK "cuid"
        string   name "unique"
        string   type "enum: BROKERAGE or IRA, label only"
        string   cash "Decimal(18,2), >= 0, hand-edited"
        datetime createdAt
        datetime updatedAt
    }
    ASSET {
        string   id PK "cuid"
        string   symbol "unique, stored uppercase"
        string   name
        string   price "Decimal(18,4), nullable until first set"
        datetime priceAsOf "when the price was last set, nullable"
        datetime createdAt
        datetime updatedAt
    }
    TRADE {
        string   id PK "cuid"
        string   accountId FK "Restrict on delete"
        string   assetId FK "Restrict on delete"
        string   side "enum: BUY or SELL"
        string   quantity "Decimal(18,6), fractional shares"
        string   price "Decimal(18,4), per share"
        date     tradeDate "date only, not in the future"
        string   note "optional"
        datetime createdAt "tie-breaker for same-day ordering"
        datetime updatedAt
    }
    ACCOUNT ||--o{ TRADE : records
    ASSET   ||--o{ TRADE : "is traded in"
```

### Data flow diagram

```mermaid
flowchart TB
    subgraph browser["Browser"]
        UI["Pages: / (dashboard), /accounts, /assets, /trades<br/>client components, src/app/**"]
    end
    subgraph server["Next.js server, port 3000"]
        API["API route handlers, src/app/api/**"]
        SVC["Services, src/services/*: accounts, assets, trades, dashboard, prices"]
        ENG["Holdings engine, src/lib/holdings.ts:<br/>pure average-cost math + timeline checks"]
        DB["Prisma client, src/lib/db.ts, adapter @prisma/adapter-pg"]
    end
    subgraph docker["Docker Compose"]
        PG[("PostgreSQL 17, named volume pgdata")]
    end
    FH["Finnhub quotes API"]

    UI -->|"fetch JSON via src/lib/api.ts"| API
    API --> SVC
    SVC --> ENG
    SVC --> DB
    DB --> PG
    SVC -->|"POST /api/prices/refresh, key from .env only"| FH
```

## Data model (summary)

- **Account** — `name` (unique), `type` (BROKERAGE or IRA, label only),
  `cash` (Decimal 18,2, hand-edited, ≥ 0).
- **Asset** — `symbol` (unique, uppercase), `name`, `price` (Decimal 18,4,
  nullable until set), `priceAsOf` timestamp.
- **Trade** — `side` (BUY/SELL), account, asset, `quantity` (Decimal 18,6,
  fractional), `price` per share (Decimal 18,4), `tradeDate` (date only),
  optional `note`.
- **Holdings, average cost, P/L** — derived on every read by
  `src/lib/holdings.ts`; nothing derived is ever stored.

## Development scripts

| Command | What it does |
|---|---|
| `npm run dev` | start the app on http://localhost:3000 |
| `npm run build` / `npm start` | production build / run |
| `npm run lint` | ESLint |
| `npm test` | vitest unit tests for the holdings engine and quote parsing |
| `npm run db:up` / `npm run db:migrate` / `npm run db:seed` / `npm run db:studio` | Docker Postgres / `prisma migrate dev` / idempotent seed / Prisma Studio |

The seed loads made-up data only: 2 accounts, 5 assets, 15 trades with
fractional shares, buys and sells. It is safe to run twice — it upserts
accounts/assets by unique key and only adds trades if the trades table is
empty.

## Scope

Recording and reviewing only. No broker connections, no automatic cash
movements, US dollars only, single user (no auth).
