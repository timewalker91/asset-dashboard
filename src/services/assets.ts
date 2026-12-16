import { Decimal } from "decimal.js";
import { prisma } from "@/lib/db";
import { replay, type EngineTrade } from "@/lib/holdings";
import { ServiceError } from "@/lib/http";
import { handlePrismaError, toTradeDTO, type TradeDTO } from "@/services/accounts";
import type { AssetCreateInput, AssetUpdateInput } from "@/lib/validation";

export interface AssetDTO {
  id: string;
  symbol: string;
  name: string;
  price: string | null;
  priceAsOf: string | null;
  tradeCount: number;
  heldQuantity: string;
}

export interface AccountHoldingDTO {
  accountId: string;
  accountName: string;
  quantity: string;
  avgCost: string;
  costBasis: string;
  value: string | null;
  unrealized: string | null;
  realized: string;
}

export interface AssetDetailDTO {
  asset: AssetDTO;
  holdings: AccountHoldingDTO[];
  totals: {
    quantity: string;
    costBasis: string;
    value: string | null;
    unrealized: string | null;
    realized: string;
  };
  trades: TradeDTO[];
}

function toAssetDTO(a: {
  id: string;
  symbol: string;
  name: string;
  price: Decimal | null;
  priceAsOf: Date | null;
  _count: { trades: number };
  heldQuantity?: string;
}): AssetDTO {
  return {
    id: a.id,
    symbol: a.symbol,
    name: a.name,
    price: a.price === null ? null : a.price.toString(),
    priceAsOf: a.priceAsOf === null ? null : a.priceAsOf.toISOString(),
    tradeCount: a._count.trades,
    heldQuantity: a.heldQuantity ?? "0",
  };
}

export async function listAssets(): Promise<AssetDTO[]> {
  const [rows, trades] = await Promise.all([
    prisma.asset.findMany({
      orderBy: { symbol: "asc" },
      include: { _count: { select: { trades: true } } },
    }),
    prisma.trade.findMany({
      where: { side: { in: ["BUY", "SELL"] } },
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

  // Current position per asset, summed across accounts (same engine the
  // dashboard uses): replay each account+asset pair, then add up.
  const byPair = new Map<string, EngineTrade[]>();
  for (const t of trades) {
    if (!t.assetId) continue;
    if (t.side !== "BUY" && t.side !== "SELL") continue;
    const key = `${t.accountId}:${t.assetId}`;
    let g = byPair.get(key);
    if (!g) {
      g = [];
      byPair.set(key, g);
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
  const heldByAsset = new Map<string, Decimal>();
  for (const [key, engineTrades] of byPair) {
    const assetId = key.slice(key.indexOf(":") + 1);
    const q = replay(engineTrades).quantity;
    heldByAsset.set(
      assetId,
      (heldByAsset.get(assetId) ?? new Decimal(0)).plus(q),
    );
  }

  return rows.map((a) =>
    toAssetDTO({
      ...a,
      heldQuantity: (heldByAsset.get(a.id) ?? new Decimal(0)).toString(),
    }),
  );
}

export async function getAssetDetail(id: string): Promise<AssetDetailDTO> {
  const asset = await prisma.asset.findUnique({
    where: { id },
    include: {
      trades: {
        include: { asset: true, account: true },
        orderBy: [{ tradeDate: "desc" }, { createdAt: "desc" }],
      },
    },
  });
  if (!asset) throw new ServiceError(404, "Asset not found.");

  const byAccount = new Map<
    string,
    { accountName: string; trades: EngineTrade[] }
  >();
  for (const t of asset.trades) {
    if (t.side !== "BUY" && t.side !== "SELL") continue;
    let g = byAccount.get(t.accountId);
    if (!g) {
      g = { accountName: t.account.name, trades: [] };
      byAccount.set(t.accountId, g);
    }
    g.trades.push({
      id: t.id,
      side: t.side,
      quantity: t.quantity,
      price: t.price,
      tradeDate: t.tradeDate,
      createdAt: t.createdAt,
    });
  }

  const price = asset.price;
  const holdings: AccountHoldingDTO[] = [];
  let totalQuantity = new Decimal(0);
  let totalCostBasis = new Decimal(0);
  let totalRealized = new Decimal(0);
  let totalValue = new Decimal(0);
  let anyUnknownPrice = false;

  for (const [accountId, g] of byAccount) {
    const r = replay(g.trades);
    const value = price === null ? null : r.quantity.times(price);
    const unrealized =
      price === null || r.quantity.isZero() ? null : value!.minus(r.costBasis);
    holdings.push({
      accountId,
      accountName: g.accountName,
      quantity: r.quantity.toString(),
      avgCost: r.avgCost.toString(),
      costBasis: r.costBasis.toString(),
      value: value === null ? null : value.toString(),
      unrealized: unrealized === null ? null : unrealized.toString(),
      realized: r.realized.toString(),
    });
    totalQuantity = totalQuantity.plus(r.quantity);
    totalCostBasis = totalCostBasis.plus(r.costBasis);
    totalRealized = totalRealized.plus(r.realized);
    if (value === null) anyUnknownPrice = true;
    else totalValue = totalValue.plus(value);
  }
  holdings.sort((a, b) => a.accountName.localeCompare(b.accountName));

  const totalUnrealized =
    price === null || anyUnknownPrice
      ? totalValue.isZero() && totalCostBasis.isZero()
        ? new Decimal(0)
        : null
      : totalValue.minus(totalCostBasis);

  return {
    asset: toAssetDTO({ ...asset, _count: { trades: asset.trades.length } }),
    holdings,
    totals: {
      quantity: totalQuantity.toString(),
      costBasis: totalCostBasis.toString(),
      value: anyUnknownPrice ? null : totalValue.toString(),
      unrealized: totalUnrealized === null ? null : totalUnrealized.toString(),
      realized: totalRealized.toString(),
    },
    trades: asset.trades.map(toTradeDTO),
  };
}

export async function createAsset(input: AssetCreateInput): Promise<AssetDTO> {
  try {
    const a = await prisma.asset.create({
      data: {
        symbol: input.symbol,
        name: input.name,
        price: input.price,
        priceAsOf: input.price === undefined ? null : new Date(),
      },
      include: { _count: { select: { trades: true } } },
    });
    return toAssetDTO(a);
  } catch (e) {
    handlePrismaError(e, "symbol");
  }
}

export async function updateAsset(
  id: string,
  input: AssetUpdateInput,
): Promise<AssetDTO> {
  try {
    const current = await prisma.asset.findUnique({ where: { id } });
    if (!current) throw new ServiceError(404, "Asset not found.");
    const priceChanged =
      input.price !== undefined &&
      (current.price === null || !current.price.eq(new Decimal(input.price)));
    const a = await prisma.asset.update({
      where: { id },
      data: {
        symbol: input.symbol,
        name: input.name,
        price: input.price,
        priceAsOf: priceChanged ? new Date() : undefined,
      },
      include: { _count: { select: { trades: true } } },
    });
    return toAssetDTO(a);
  } catch (e) {
    if (e instanceof ServiceError) throw e;
    handlePrismaError(e, "asset");
  }
}

export async function deleteAsset(id: string): Promise<{ ok: true }> {
  try {
    await prisma.asset.delete({ where: { id } });
  } catch (e) {
    handlePrismaError(e, "asset");
  }
  return { ok: true };
}
