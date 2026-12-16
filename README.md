# Asset Dashboard

A personal portfolio dashboard for stocks and ETFs held in a regular brokerage
account and an IRA. Record your trades and cash balances in one place and
review what you own, what it's worth, and how it's doing. **It only records
and reviews** — no broker connections, no order placement, US dollars only.

**Who it's for:** someone with US stocks and ETFs split across a taxable
brokerage account and an IRA who wants one place to keep a personal ledger of
trades and cash. Broker sites show each account in isolation; spreadsheets
drift from reality. Use it to log every buy and sell, keep prices roughly
current, and answer "what do I own, what is it worth, and how is it doing?"
across all accounts at once.

Holdings are **never stored**. They are calculated from your trades using the
average-cost method, so the trade list is the single source of truth and
nothing can drift. Cash balances change only through **deposits and
withdrawals**, which are recorded as history rows like trades. All money and
quantity math uses exact decimals — prices to the cent, fractional shares
(e.g. `0.5`) supported.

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
cp .env.example .env          # compose reads POSTGRES_* from here — required
docker compose up -d --build                     # db + migrations + app on 127.0.0.1:3000
docker compose --profile seed up seed            # optional: load demo data (idempotent)
```

On every start the `migrate` service runs `prisma migrate deploy` and the app
waits for it to finish, so a fresh empty volume comes up with a complete
schema. Data lives in the named volume `pgdata` and survives
`docker compose down` / `up`. `docker compose down -v` wipes it.

### Prices

Every asset has a current price and the time it was last set. You can:

- type a price by hand on the asset's detail page, or
- press **Refresh Prices** on the dashboard — the server fetches quotes from
  Finnhub for the assets you currently hold and saves each price with a
  timestamp.

If `FINNHUB_API_KEY` is missing from `.env` or the API fails, the app keeps
working with the last known prices and shows a clear message (per-symbol
failures are reported). **Refresh Prices only fetches assets you currently
hold shares of** (not the whole catalog), one at a time, ~1.1 s apart, to stay
inside Finnhub's free-tier limit of ~60 requests/minute. Free-tier quotes are
delayed ~15 minutes; symbols must be US stocks/ETFs and unknown symbols come
back as "no data".

## Main workflows

### Record a trade

1. Press **Record Trade** on the Dashboard — the record form opens right
   there (the button always says Record Trade; close the form with Cancel).
2. Pick the account, then **search for the asset by typing letters** — the
   box matches every catalog symbol containing them (e.g. "AA" offers AAPL,
   and name matches like FICO/"Fair Isaac"). Choose **Buy** or **Sell**,
   enter quantity (fractional shares OK, e.g. `0.5`), price per share, the
   trade date (pre-filled with today, in your local time zone), and an
   optional note.
3. The **Assets** page has a **Sell** button per row that opens the same form
   pre-set to SELL for that asset, and each account row on the **Accounts**
   page has a **Record** button that opens it for that account.
4. Every page recalculates from the database the moment you open it —
   Dashboard, Accounts and Assets always reflect the newest trade.
5. A buy moves cash out of the account (refused if it can't cover it); a
   sell moves the proceeds in.

### Manage accounts

1. Go to **Accounts** and press **Add Account** (always visible); choose a
   name and type (BROKERAGE or IRA — a label only) and a starting **Market
   Value**, which is deposited as the account's cash.
2. After adding, the app asks whether to record trades in the new account
   right away; each row also has a **Record** button for that. In the
   add-account flow, after every recorded trade it asks again — "Record
   another asset?" — until you decline, so you can enter a whole portfolio
   in one go.
3. **Deposit** adds cash to an account; **Withdraw** takes cash out (it can't
   overdraw — the balance can't go below zero). Both are recorded as
   DEPOSIT/WITHDRAW rows in the History page, with an optional note.
4. **Delete** removes the account *and* its trades. Because holdings and P/L
   are always recalculated from the remaining trades, every total (that
   account's, and the dashboard's) stays consistent automatically.

### Review the portfolio

1. The **Dashboard** shows total value (cash + positions), the allocation bar
   (per asset and cash), unrealized and realized P/L, and your most recent
   history.
2. **Every stat card is clickable** — Total value, Cash, Positions, Unrealized
   P/L and Realized P/L each expand a per-account breakdown so you can see
   where the number comes from.
3. Click an **asset** for its detail page (what each account holds, current
   price and when it was set, its trade history), or an **account** for its
   detail page (cash, holdings, trade history).

### Manage assets

1. Go to **Assets** and **search by symbol or name** — the catalog ships with
   362 US stocks and ETFs, and the box matches anything containing the
   letters you type. Assets you currently hold are pinned to the top of the
   list with a **Held** column, and the card shows the **total market
   value** of everything you hold (assets without a price are listed but
   not counted).
2. Set an asset's price by hand from the asset's detail page, or use
   **Refresh Prices** on the Dashboard for live quotes of what you hold.
3. **Sell** opens the trade form pre-set to SELL for that asset.

## Business rules

- A **sell can't exceed** what that account held at that point in time. Every
  trade create, edit and delete replays the full chronological timeline
  (ordered by trade date, then creation time, then id) and is refused with
  HTTP 409 if any holding would drop below zero at any point.
- **Buys and sells move cash.** A BUY takes quantity × price out of the
  account's cash and is refused (HTTP 409) if the account doesn't have
  enough; a SELL adds the proceeds. Editing or deleting a trade undoes the
  old cash effect and applies the new one in the same transaction, and the
  change is refused if cash would end up below zero.
- **Deposits and withdrawals are cash movements**, recorded as DEPOSIT /
  WITHDRAW rows in the same history (no asset attached; the amount is stored
  in the quantity column). A deposit increases the account's cash, a
  withdrawal decreases it and is refused if the balance would go negative.
  They are permanent history — the UI offers no edit or delete, and the API
  refuses to change or remove them.
- **Deleting an account or asset also deletes its trades** (the database
  cascades them), and every derived number — holdings, balances, P/L,
  allocation — is recalculated from the trades that remain, so nothing has to
  be "fixed up" by hand.
- **Cash can't be negative** and changes only through deposits, withdrawals,
  buys and sells — there is no other way to set it.
- **Trade dates can't be in the future.**
- Account type (BROKERAGE/IRA) is a label only — the math is identical.
- Realized P/L is computed per account+asset pair (like a brokerage would),
  then summed; unrealized P/L uses each asset's current price. Dashboard
  totals and allocation include cash.

## Architecture

**The problem it solves:** a person with stocks and ETFs spread across a
taxable brokerage account and an IRA has no single, trustworthy view of what
they own — broker sites show each account in isolation, and a spreadsheet has
to be maintained by hand and quietly drifts from the truth. Asset Dashboard
keeps one local ledger of trades and cash and derives everything else
(holdings, average cost, value, P/L) from that ledger on demand, so the view
can't disagree with the data.

**The main workflows** map directly onto the pages: *record* (Add Trade on
the dashboard, deposits and withdrawals on Accounts, Sell from Assets),
*keep current* (prices via Finnhub for what you hold, or by hand), and
*review* (clickable dashboard stat breakdowns, allocation and P/L, then
account and asset detail pages, with everything also listed in History).

**How the models relate:** `Account` and `Asset` are independent things, and
`Trade` is the bridge between them — a BUY/SELL trade links one account to
one asset with a side, quantity, price and date; a DEPOSIT/WITHDRAW row links
to just the account and moves its cash. Nothing derived is stored: holdings,
average cost, value and P/L are computed from the trade history every time
they're asked for.

**How data moves from page to database and back:** a page (a React client
component) calls a small fetch helper (`src/lib/api.ts`) which hits an API
route handler under `src/app/api/**`. The handler validates the input with a
zod schema (`src/lib/validation.ts`), then calls a service in
`src/services/*`, which enforces the business rules and runs the Prisma query
against Postgres. The service derives holdings and P/L with the pure engine in
`src/lib/holdings.ts` and returns the numbers; the handler turns them into
JSON, the page re-renders, and the UI never touches the database directly.

```
Browser (React client components — src/app/*)
   │  fetch JSON (src/lib/api.ts)
   ▼
API route handlers (src/app/api/**)          ← the ONLY routes into the DB;
   │                                            validate input with zod (src/lib/validation.ts)
   ▼
Services (src/services/*) — business rules, Prisma queries
   │   (business-rule errors thrown as ServiceError, mapped to HTTP in src/lib/http.ts)
   ├── Holdings engine (src/lib/holdings.ts) — pure functions: average cost,
   │   realized/unrealized P/L, "never below zero" timeline checks
   └── Prisma client (src/lib/db.ts, @prisma/adapter-pg)
          ▼
       PostgreSQL 17 (Docker, named volume pgdata)

Prices: services/prices.ts ── server-side fetch with FINNHUB_API_KEY ──▶ Finnhub
```

- The UI is never allowed to talk to the database directly; every database
  operation goes through an API route handler.
- Trade and cash-movement mutations run inside a transaction that locks the
  account row (`SELECT … FOR UPDATE`), so concurrent double-clicks are
  serialized: the loser waits, re-validates against committed data, and gets
  a 409 (this is also what keeps cash from being overdrawn twice).
- All decimals are `Decimal` in the database and strings over JSON; they are
  only formatted for display.

### API endpoints

| Endpoint | Methods | Purpose |
|---|---|---|
| `/api/accounts` | GET, POST | list (trade counts, position/market value, unrealized + realized P/L per account) / create |
| `/api/accounts/[id]` | GET, PATCH, DELETE | detail (cash, holdings, history) / edit / delete (cascades its trades) |
| `/api/assets` | GET, POST | list / create |
| `/api/assets/[id]` | GET, PATCH, DELETE | detail (per-account holdings, history) / edit incl. hand price / delete (cascades its trades) |
| `/api/trades` | GET, POST | history list (`?accountId=&assetId=`) / record a BUY, SELL, DEPOSIT or WITHDRAW |
| `/api/trades/[id]` | PATCH, DELETE | edit / delete BUY-SELL trades (re-validates the timeline; cash movements are permanent) |
| `/api/prices/refresh` | POST | fetch quotes from Finnhub for currently held assets, update prices + timestamps |
| `/api/dashboard` | GET | totals, allocation (incl. cash), unrealized + realized P/L, recent history |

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
        string   cash "Decimal(18,2), >= 0, changed by deposits/withdrawals"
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
        string   accountId FK "Cascade on delete"
        string   assetId FK "nullable: DEPOSIT/WITHDRAW rows have no asset; Cascade on delete"
        string   side "enum: BUY, SELL, DEPOSIT or WITHDRAW"
        string   quantity "Decimal(18,6): shares, or the cash amount for deposits/withdrawals"
        string   price "Decimal(18,4), per share; 0 for cash movements"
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
        UI["Pages: / (dashboard), /accounts, /assets, /trades (History)<br/>client components, src/app/**"]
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
  `cash` (Decimal 18,2, ≥ 0; changes only through deposits, withdrawals,
  buys and sells).
- **Asset** — `symbol` (unique, uppercase), `name`, `price` (Decimal 18,4,
  nullable until set), `priceAsOf` timestamp. The catalog ships with 362 US
  stocks and ETFs.
- **Trade** (the history) — `side` (BUY, SELL, DEPOSIT or WITHDRAW), account,
  asset (null for cash movements), `quantity` (Decimal 18,6 — shares, or the
  cash amount for deposits/withdrawals), `price` per share (Decimal 18,4; 0
  for cash movements), `tradeDate` (date only), optional `note`.
- **Holdings, average cost, P/L** — derived on every read by
  `src/lib/holdings.ts`; nothing derived is ever stored.

## Environment variables

Copy `.env.example` to `.env` and fill it in. `.env` is git-ignored — never
commit real values. All example values below are safe placeholders for local
development.

| Variable | Required | Example value | Used for |
|---|---|---|---|
| `DATABASE_URL` | Yes | `postgresql://dashboard:dashboard@localhost:5432/asset_dashboard` | Prisma's connection string (local dev + migrations). Inside Docker, compose overrides it with `db:5432`. |
| `POSTGRES_USER` | Yes (Docker) | `dashboard` | Postgres container's superuser name (must match the user in `DATABASE_URL`). |
| `POSTGRES_PASSWORD` | Yes (Docker) | `dashboard` | Postgres container's password (local-only placeholder — change it if you expose the port). |
| `POSTGRES_DB` | Yes (Docker) | `asset_dashboard` | Database name created on first start (must match `DATABASE_URL`). |
| `FINNHUB_API_KEY` | No | `YOUR_FINNHUB_KEY` | Enables **Refresh Prices**; free key at finnhub.io. Left empty, the app works with hand-entered prices. |
| `FINNHUB_BASE_URL` | No | `http://localhost:4599/quote` | Dev/testing only: points the quote fetcher at another endpoint (e.g. a local mock). Leave unset. |

## Development scripts

| Command | What it does |
|---|---|
| `npm run dev` | start the app on http://localhost:3000 |
| `npm run build` / `npm start` | production build / run |
| `npm run lint` | ESLint |
| `npm test` | vitest unit tests for the holdings engine and quote parsing |
| `npm run db:up` / `npm run db:migrate` / `npm run db:seed` / `npm run db:studio` | Docker Postgres / `prisma migrate dev` / idempotent seed / Prisma Studio |

The seed loads made-up data only: 2 accounts, 362 assets (real US symbols
with placeholder prices — press **Refresh Prices** after setting your Finnhub
key to make them real), 15 security trades with fractional shares, and one
initial-funding deposit per account sized so the cash balances match the
buys and sells. It is safe to run twice — it upserts accounts/assets by
unique key and only adds trades if the trades table is empty.

## Scope

Recording and reviewing only. No broker connections, no automatic cash
movements, US dollars only, single user (no auth).

## Development process

All development was done with Viber under my direction, and I used Claude to
help me plan and review Viber's output.
