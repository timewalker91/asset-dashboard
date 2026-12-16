import "dotenv/config";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

const day = (n: number): Date => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - n);
  d.setUTCHours(0, 0, 0, 0);
  return d;
};

const accounts = [
  { name: "Fidelity Brokerage", type: "BROKERAGE", cash: "5215.40" },
  { name: "Vanguard IRA", type: "IRA", cash: "12050.75" },
] as const;

const assets = [
  { symbol: "AAPL", name: "Apple Inc.", price: "228.40" },
  { symbol: "MSFT", name: "Microsoft Corp.", price: "431.20" },
  { symbol: "VTI", name: "Vanguard Total Stock Market ETF", price: "287.63" },
  { symbol: "SCHD", name: "Schwab US Dividend Equity ETF", price: "82.41" },
  { symbol: "NVDA", name: "NVIDIA Corp.", price: "133.07" },
  { symbol: "AMZN", name: "Amazon.com Inc.", price: "201.35" },
  { symbol: "GOOGL", name: "Alphabet Inc.", price: "174.82" },
  { symbol: "META", name: "Meta Platforms Inc.", price: "583.16" },
  { symbol: "VOO", name: "Vanguard S&P 500 ETF", price: "521.44" },
  { symbol: "VXUS", name: "Vanguard Total International Stock ETF", price: "61.27" },
] as const;

// [accountName, symbol, side, quantity, price, daysAgo, note?]
const trades: ReadonlyArray<
  [string, string, "BUY" | "SELL", string, string, number, string?]
> = [
  ["Fidelity Brokerage", "AAPL", "BUY", "10", "175.33", 400],
  ["Fidelity Brokerage", "AAPL", "BUY", "5", "189.77", 320, "dipped on earnings"],
  ["Fidelity Brokerage", "AAPL", "SELL", "3", "205.10", 210, "trimmed"],
  ["Fidelity Brokerage", "MSFT", "BUY", "8", "388.02", 300],
  ["Fidelity Brokerage", "MSFT", "BUY", "0.5", "402.55", 150, "fractional auto-invest"],
  ["Fidelity Brokerage", "VTI", "BUY", "20", "251.44", 380],
  ["Fidelity Brokerage", "VTI", "SELL", "5", "269.80", 120],
  ["Fidelity Brokerage", "SCHD", "BUY", "15", "74.20", 350, "dividend ETF, monthly buy plan"],
  ["Vanguard IRA", "MSFT", "BUY", "12", "356.11", 420],
  ["Vanguard IRA", "MSFT", "SELL", "4", "410.63", 90],
  ["Vanguard IRA", "VTI", "BUY", "25", "244.90", 430],
  ["Vanguard IRA", "NVDA", "BUY", "10", "118.20", 260],
  ["Vanguard IRA", "NVDA", "BUY", "5.5", "124.88", 200],
  ["Vanguard IRA", "SCHD", "BUY", "30", "77.35", 390],
  ["Vanguard IRA", "SCHD", "SELL", "10", "81.02", 60, "rebalance"],
];

async function main(): Promise<void> {
  for (const a of accounts) {
    await prisma.account.upsert({
      where: { name: a.name },
      update: {},
      create: { ...a },
    });
  }
  const now = new Date();
  for (const s of assets) {
    await prisma.asset.upsert({
      where: { symbol: s.symbol },
      update: {},
      create: { ...s, priceAsOf: now },
    });
  }

  const tradeCount = await prisma.trade.count();
  if (tradeCount > 0) {
    console.log(`Trades table has ${tradeCount} rows - skipping trade seed.`);
    return;
  }

  const accountIds = new Map(
    (await prisma.account.findMany()).map((a) => [a.name, a.id]),
  );
  const assetIds = new Map(
    (await prisma.asset.findMany()).map((s) => [s.symbol, s.id]),
  );

  await prisma.$transaction(
    trades.map(([accountName, symbol, side, quantity, price, daysAgo, note]) =>
      prisma.trade.create({
        data: {
          accountId: accountIds.get(accountName)!,
          assetId: assetIds.get(symbol)!,
          side,
          quantity,
          price,
          tradeDate: day(daysAgo),
          note: note ?? null,
        },
      }),
    ),
  );
  console.log(`Seeded ${trades.length} trades.`);
}

main()
  .then(() => pool.end())
  .catch(async (e) => {
    console.error(e);
    await pool.end();
    process.exit(1);
  });
