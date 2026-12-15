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
  side: "BUY" | "SELL";
  quantity: string;
  price: string;
  tradeDate: string;
  note: string | null;
  asset: { id: string; symbol: string; name: string };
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
  side: "BUY" | "SELL";
  quantity: { toString(): string };
  price: { toString(): string };
  tradeDate: Date;
  note: string | null;
  createdAt: Date;
  asset: { id: string; symbol: string; name: string };
  account: { id: string; name: string };
}): TradeDTO {
  return {
    id: t.id,
    side: t.side,
    quantity: t.quantity.toString(),
    price: t.price.toString(),
    tradeDate: t.tradeDate.toISOString().slice(0, 10),
    note: t.note,
    asset: t.asset,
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

function toEngineTrade(t: {
  id: string;
  side: "BUY" | "SELL";
  quantity: Decimal;
  price: Decimal;
  tradeDate: Date;
  createdAt: Date;
}): EngineTrade {
  return {
    id: t.id,
    side: t.side,
    quantity: t.quantity,
    price: t.price,
    tradeDate: t.tradeDate,
    createdAt: t.createdAt,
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
    include: { _count: { select: { trades: true } } },
  });
  return rows.map((a) => ({
    id: a.id,
    name: a.name,
    type: a.type,
    cash: a.cash.toString(),
    tradeCount: a._count.trades,
  }));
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
    g.trades.push(toEngineTrade(t));
  }

  const holdings = [...byAsset.values()].map((g) =>
    toHoldingRow(g.asset, replay(g.trades)),
  );
  holdings.sort((a, b) => a.symbol.localeCompare(b.symbol));

  return {
    account: {
      id: account.id,
      name: account.name,
      type: account.type,
      cash: account.cash.toString(),
      tradeCount: account.trades.length,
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
      include: { _count: { select: { trades: true } } },
    });
    return {
      id: a.id,
      name: a.name,
      type: a.type,
      cash: a.cash.toString(),
      tradeCount: a._count.trades,
    };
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
      include: { _count: { select: { trades: true } } },
    });
    return {
      id: a.id,
      name: a.name,
      type: a.type,
      cash: a.cash.toString(),
      tradeCount: a._count.trades,
    };
  } catch (e) {
    handlePrismaError(e, "account");
  }
}

export async function deleteAccount(id: string): Promise<{ ok: true }> {
  const tradeCount = await prisma.trade.count({ where: { accountId: id } });
  if (tradeCount > 0) {
    const account = await prisma.account.findUnique({ where: { id } });
    if (!account) throw new ServiceError(404, "Account not found.");
    throw new ServiceError(
      409,
      `"${account.name}" has ${tradeCount} trade${tradeCount === 1 ? "" : "s"} and can't be deleted.`,
    );
  }
  try {
    await prisma.account.delete({ where: { id } });
  } catch (e) {
    handlePrismaError(e, "account");
  }
  return { ok: true };
}
