import { Decimal } from "decimal.js";
import { prisma } from "@/lib/db";
import { replay, type EngineTrade } from "@/lib/holdings";
import { toTradeDTO, type TradeDTO } from "@/services/accounts";

export interface AllocationRowDTO {
  key: string;
  label: string;
  kind: "cash" | "asset";
  value: string | null;
  pct: string | null;
}

export interface DashboardDTO {
  totals: {
    cash: string;
    positionsValue: string;
    totalValue: string;
    costBasis: string;
    unrealized: string | null;
    realized: string;
    unknownPriceCount: number;
  };
  allocation: AllocationRowDTO[];
  recentTrades: TradeDTO[];
}

export async function getDashboard(): Promise<DashboardDTO> {
  const [accounts, assets, trades] = await Promise.all([
    prisma.account.findMany({ select: { id: true, name: true, cash: true } }),
    prisma.asset.findMany({
      select: { id: true, symbol: true, name: true, price: true },
    }),
    prisma.trade.findMany({
      select: {
        id: true,
        accountId: true,
        assetId: true,
        side: true,
        quantity: true,
        price: true,
        tradeDate: true,
        createdAt: true,
      },
    }),
  ]);

  const assetById = new Map(assets.map((a) => [a.id, a]));

  const tradesByPair = new Map<string, EngineTrade[]>();
  for (const t of trades) {
    if (!t.assetId) continue;
    if (t.side !== "BUY" && t.side !== "SELL") continue;
    const key = `${t.accountId}:${t.assetId}`;
    let g = tradesByPair.get(key);
    if (!g) {
      g = [];
      tradesByPair.set(key, g);
    }
    g.push({
      id: t.id,
      side: t.side,
      quantity: t.quantity,
      price: t.price,
      tradeDate: t.tradeDate,
      createdAt: t.createdAt,
    });
  }

  const cash = accounts.reduce(
    (sum, a) => sum.plus(a.cash),
    new Decimal(0),
  );

  const perAsset = new Map<
    string,
    { quantity: Decimal; costBasis: Decimal; realized: Decimal }
  >();
  for (const [key, engineTrades] of tradesByPair) {
    const assetId = key.slice(key.indexOf(":") + 1);
    const r = replay(engineTrades);
    const acc =
      perAsset.get(assetId) ??
      {
        quantity: new Decimal(0),
        costBasis: new Decimal(0),
        realized: new Decimal(0),
      };
    acc.quantity = acc.quantity.plus(r.quantity);
    acc.costBasis = acc.costBasis.plus(r.costBasis);
    acc.realized = acc.realized.plus(r.realized);
    perAsset.set(assetId, acc);
  }

  const assetRows: AllocationRowDTO[] = [];
  let positionsValue = new Decimal(0);
  let costBasis = new Decimal(0);
  let realized = new Decimal(0);
  let unknownPriceCount = 0;

  for (const [assetId, agg] of perAsset) {
    const asset = assetById.get(assetId);
    if (!asset) continue;
    realized = realized.plus(agg.realized);
    costBasis = costBasis.plus(agg.costBasis);

    const value = asset.price === null ? null : agg.quantity.times(asset.price);
    if (value === null) {
      if (!agg.quantity.isZero()) unknownPriceCount += 1;
    } else {
      positionsValue = positionsValue.plus(value);
    }
    assetRows.push({
      key: assetId,
      label: asset.symbol,
      kind: "asset",
      value: value === null ? null : value.toString(),
      pct: null,
    });
  }

  assetRows.sort((a, b) => {
    const av = a.value === null ? -1 : parseFloat(a.value);
    const bv = b.value === null ? -1 : parseFloat(b.value);
    return bv - av;
  });

  const totalValue = cash.plus(positionsValue);
  const allocation: AllocationRowDTO[] = [
    {
      key: "cash",
      label: "Cash",
      kind: "cash",
      value: cash.toString(),
      pct: totalValue.isZero()
        ? "0"
        : cash.div(totalValue).times(100).toFixed(1),
    },
    ...assetRows.map((row) => ({
      ...row,
      pct:
        row.value === null || totalValue.isZero()
          ? null
          : new Decimal(row.value).div(totalValue).times(100).toFixed(1),
    })),
  ];

  const recent = await prisma.trade.findMany({
    include: { asset: true, account: true },
    orderBy: [{ tradeDate: "desc" }, { createdAt: "desc" }],
    take: 8,
  });

  return {
    totals: {
      cash: cash.toString(),
      positionsValue: positionsValue.toString(),
      totalValue: totalValue.toString(),
      costBasis: costBasis.toString(),
      unrealized: unknownPriceCount > 0 ? null : positionsValue.minus(costBasis).toString(),
      realized: realized.toString(),
      unknownPriceCount,
    },
    allocation,
    recentTrades: recent.map(toTradeDTO),
  };
}
