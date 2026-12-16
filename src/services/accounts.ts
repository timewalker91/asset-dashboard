import { Prisma } from "@/generated/prisma/client";
import { Decimal } from "decimal.js";
import { prisma } from "@/lib/db";
import { replay, type EngineTrade } from "@/lib/holdings";
import { ServiceError } from "@/lib/http";
import type {
  AccountCreateInput,
  AccountUpdateInput,
} from "@/lib/validation";

export interface AccountDTO {
  id: string;
  name: string;
  type: "BROKERAGE" | "IRA";
  cash: string;
  tradeCount: number;
  positionsValue: string;
  marketValue: string;
  unrealized: string | null;
  realized: string;
}

export interface HoldingRowDTO {
  assetId: string;
  symbol: string;
  assetName: string;
  quantity: string;
  avgCost: string;
  costBasis: string;
  price: string | null;
  value: string | null;
  unrealized: string | null;
  realized: string;
}

export interface TradeDTO {
  id: string;
  side: "BUY" | "SELL" | "DEPOSIT" | "WITHDRAW";
  quantity: string;
  price: string;
  tradeDate: string;
  note: string | null;
  asset: { id: string; symbol: string; name: string } | null;
  account: { id: string; name: string };
  createdAt: string;
}

export interface AccountDetailDTO {
  account: AccountDTO;
  holdings: HoldingRowDTO[];
  trades: TradeDTO[];
}

const s = (d: Decimal | null): string | null => (d === null ? null : d.toString());

export function toTradeDTO(t: {
  id: string;
  side: "BUY" | "SELL" | "DEPOSIT" | "WITHDRAW";
  quantity: { toString(): string };
  price: { toString(): string };
  tradeDate: Date;
  note: string | null;
  createdAt: Date;
  asset: { id: string; symbol: string; name: string } | null;
  account: { id: string; name: string };
}): TradeDTO {
  return {
    id: t.id,
    side: t.side,
    quantity: t.quantity.toString(),
    price: t.price.toString(),
    tradeDate: t.tradeDate.toISOString().slice(0, 10),
    note: t.note,
    asset: t.asset
      ? { id: t.asset.id, symbol: t.asset.symbol, name: t.asset.name }
      : null,
    account: t.account,
    createdAt: t.createdAt.toISOString(),
  };
}

function toHoldingRow(
  asset: { id: string; symbol: string; name: string; price: Decimal | null },
  r: ReturnType<typeof replay>,
): HoldingRowDTO {
  const price = asset.price;
  const value = price === null ? null : r.quantity.times(price);
  const unrealized =
    price === null || r.quantity.isZero()
      ? null
      : value!.minus(r.costBasis);
  return {
    assetId: asset.id,
    symbol: asset.symbol,
    assetName: asset.name,
    quantity: r.quantity.toString(),
    avgCost: r.avgCost.toString(),
    costBasis: r.costBasis.toString(),
    price: s(price),
    value: s(value),
    unrealized: s(unrealized),
    realized: r.realized.toString(),
  };
}

export function handlePrismaError(e: unknown, what: string): never {
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (e.code === "P2002") {
      throw new ServiceError(409, `That ${what} already exists.`);
    }
    if (e.code === "P2025") {
      throw new ServiceError(404, `${what} not found.`);
    }
    if (e.code === "P2003") {
      throw new ServiceError(
        409,
        `This ${what} is referenced by trades and can't be changed that way.`,
      );
    }
  }
  throw e as Error;
}

export async function listAccounts(): Promise<AccountDTO[]> {
  const rows = await prisma.account.findMany({
    orderBy: { name: "asc" },
    include: {
      _count: { select: { trades: true } },
      trades: {
        select: {
          id: true,
          assetId: true,
          side: true,
          quantity: true,
          price: true,
          tradeDate: true,
          createdAt: true,
          asset: { select: { price: true } },
        },
      },
    },
  });
  return rows.map(toAccountDTO);
}

type AccountTradeRow = {
  id: string;
  assetId: string | null;
  side: "BUY" | "SELL" | "DEPOSIT" | "WITHDRAW";
  quantity: Decimal;
  price: Decimal;
  tradeDate: Date;
  createdAt: Date;
  asset: { price: Decimal | null } | null;
};

function accountPositionTotals(trades: AccountTradeRow[]): {
  positionsValue: Decimal;
  unrealized: Decimal | null;
  realized: Decimal;
} {
  const groups = new Map<
    string,
    { price: Decimal | null; trades: EngineTrade[] }
  >();
  for (const t of trades) {
    if (t.side === "DEPOSIT" || t.side === "WITHDRAW" || !t.assetId) continue;
    let g = groups.get(t.assetId);
    if (!g) {
      g = { price: t.asset?.price ?? null, trades: [] };
      groups.set(t.assetId, g);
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
  let positionsValue = new Decimal(0);
  let unrealized: Decimal | null = new Decimal(0);
  let realized = new Decimal(0);
  for (const g of groups.values()) {
    const r = replay(g.trades);
    realized = realized.plus(r.realized);
    if (g.price === null) {
      if (!r.quantity.isZero()) unrealized = null;
      continue;
    }
    if (!r.quantity.isZero()) {
      const value = r.quantity.times(g.price);
      positionsValue = positionsValue.plus(value);
      if (unrealized !== null) {
        unrealized = unrealized.plus(value.minus(r.costBasis));
      }
    }
  }
  return { positionsValue, unrealized, realized };
}

function toAccountDTO(a: {
  id: string;
  name: string;
  type: "BROKERAGE" | "IRA";
  cash: Decimal;
  _count: { trades: number };
  trades: AccountTradeRow[];
}): AccountDTO {
  const { positionsValue, unrealized, realized } =
    accountPositionTotals(a.trades);
  return {
    id: a.id,
    name: a.name,
    type: a.type,
    cash: a.cash.toString(),
    tradeCount: a._count.trades,
    positionsValue: positionsValue.toString(),
    marketValue: a.cash.plus(positionsValue).toString(),
    unrealized: unrealized === null ? null : unrealized.toString(),
    realized: realized.toString(),
  };
}

export async function getAccountDetail(id: string): Promise<AccountDetailDTO> {
  const account = await prisma.account.findUnique({
    where: { id },
    include: {
      trades: {
        include: { asset: true, account: true },
        orderBy: [
          { tradeDate: "desc" },
          { createdAt: "desc" },
        ],
      },
    },
  });
  if (!account) throw new ServiceError(404, "Account not found.");

  const byAsset = new Map<
    string,
    {
      asset: { id: string; symbol: string; name: string; price: Decimal | null };
      trades: EngineTrade[];
    }
  >();
  for (const t of account.trades) {
    if (t.side === "DEPOSIT" || t.side === "WITHDRAW" || !t.assetId || !t.asset)
      continue;
    let g = byAsset.get(t.assetId);
    if (!g) {
      g = {
        asset: {
          id: t.asset.id,
          symbol: t.asset.symbol,
          name: t.asset.name,
          price: t.asset.price,
        },
        trades: [],
      };
      byAsset.set(t.assetId, g);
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

  const holdings = [...byAsset.values()].map((g) =>
    toHoldingRow(g.asset, replay(g.trades)),
  );
  holdings.sort((a, b) => a.symbol.localeCompare(b.symbol));

  const positions = holdings.reduce(
    (sum, h) => (h.value === null ? sum : sum.plus(new Decimal(h.value))),
    new Decimal(0),
  );
  const hasUnknownPrice = holdings.some(
    (h) => h.price === null && !new Decimal(h.quantity).isZero(),
  );
  const unrealized = holdings.reduce(
    (sum, h) =>
      h.unrealized === null
        ? sum
        : sum === null
          ? null
          : sum.plus(new Decimal(h.unrealized)),
    new Decimal(0) as Decimal | null,
  );
  const realized = holdings.reduce(
    (sum, h) => sum.plus(new Decimal(h.realized)),
    new Decimal(0),
  );

  return {
    account: {
      id: account.id,
      name: account.name,
      type: account.type,
      cash: account.cash.toString(),
      tradeCount: account.trades.length,
      positionsValue: positions.toString(),
      marketValue: account.cash.plus(positions).toString(),
      unrealized: hasUnknownPrice ? null : unrealized!.toString(),
      realized: realized.toString(),
    },
    holdings,
    trades: account.trades.map(toTradeDTO),
  };
}

export async function createAccount(
  input: AccountCreateInput,
): Promise<AccountDTO> {
  try {
    const a = await prisma.account.create({
      data: {
        name: input.name,
        type: input.type,
        cash: input.cash ?? "0",
      },
      include: {
        _count: { select: { trades: true } },
        trades: {
          select: {
            id: true,
            assetId: true,
            side: true,
            quantity: true,
            price: true,
            tradeDate: true,
            createdAt: true,
            asset: { select: { price: true } },
          },
        },
      },
    });
    return toAccountDTO(a);
  } catch (e) {
    handlePrismaError(e, "account name");
  }
}

export async function updateAccount(
  id: string,
  input: AccountUpdateInput,
): Promise<AccountDTO> {
  if (input.cash !== undefined) {
    const cash = new Decimal(input.cash);
    if (cash.isNegative()) {
      throw new ServiceError(400, "Cash balance can't be negative.");
    }
  }
  try {
    const a = await prisma.account.update({
      where: { id },
      data: {
        name: input.name,
        type: input.type,
        cash: input.cash,
      },
      include: {
        _count: { select: { trades: true } },
        trades: {
          select: {
            id: true,
            assetId: true,
            side: true,
            quantity: true,
            price: true,
            tradeDate: true,
            createdAt: true,
            asset: { select: { price: true } },
          },
        },
      },
    });
    return toAccountDTO(a);
  } catch (e) {
    handlePrismaError(e, "account");
  }
}

export async function deleteAccount(id: string): Promise<{ ok: true }> {
  try {
    await prisma.account.delete({ where: { id } });
  } catch (e) {
    handlePrismaError(e, "account");
  }
  return { ok: true };
}
