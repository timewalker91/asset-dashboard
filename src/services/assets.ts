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
}): AssetDTO {
  return {
    id: a.id,
    symbol: a.symbol,
    name: a.name,
    price: a.price === null ? null : a.price.toString(),
    priceAsOf: a.priceAsOf === null ? null : a.priceAsOf.toISOString(),
    tradeCount: a._count.trades,
  };
}

export async function listAssets(): Promise<AssetDTO[]> {
  const rows = await prisma.asset.findMany({
    orderBy: { symbol: "asc" },
    include: { _count: { select: { trades: true } } },
  });
  return rows.map(toAssetDTO);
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
  const tradeCount = await prisma.trade.count({ where: { assetId: id } });
  if (tradeCount > 0) {
    const asset = await prisma.asset.findUnique({ where: { id } });
    if (!asset) throw new ServiceError(404, "Asset not found.");
    throw new ServiceError(
      409,
      `${asset.symbol} (${asset.name}) has ${tradeCount} trade${tradeCount === 1 ? "" : "s"} and can't be deleted.`,
    );
  }
  try {
    await prisma.asset.delete({ where: { id } });
  } catch (e) {
    handlePrismaError(e, "asset");
  }
  return { ok: true };
}
