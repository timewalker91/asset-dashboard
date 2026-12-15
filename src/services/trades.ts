import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import {
  replay,
  toEngineTrade,
  type EngineTrade,
  type ReplayResult,
} from "@/lib/holdings";
import { ServiceError } from "@/lib/http";
import { handlePrismaError, toTradeDTO, type TradeDTO } from "@/services/accounts";
import type { TradeCreateInput, TradeUpdateInput } from "@/lib/validation";

type Tx = Prisma.TransactionClient;

async function lockAccounts(tx: Tx, ids: string[]): Promise<void> {
  const sorted = [...new Set(ids)].sort();
  if (sorted.length === 0) return;
  await tx.$queryRaw`SELECT id FROM "Account" WHERE id IN (${Prisma.join(sorted)}) FOR UPDATE`;
}

async function replayPair(
  tx: Tx,
  accountId: string,
  assetId: string,
  candidate: EngineTrade | null,
  excludeId?: string,
): Promise<ReplayResult> {
  const rows = await tx.trade.findMany({
    where: {
      accountId,
      assetId,
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: {
      id: true,
      side: true,
      quantity: true,
      price: true,
      tradeDate: true,
      createdAt: true,
    },
  });
  const engineTrades = rows.map(toEngineTrade);
  if (candidate) engineTrades.push(candidate);
  return replay(engineTrades);
}

async function assertTimelineValid(
  tx: Tx,
  accountId: string,
  assetId: string,
  candidate: EngineTrade | null,
  excludeId?: string,
): Promise<void> {
  const r = await replayPair(tx, accountId, assetId, candidate, excludeId);
  if (r.valid) return;

  const [account, asset] = [
    await tx.account.findUnique({ where: { id: accountId } }),
    await tx.asset.findUnique({ where: { id: assetId } }),
  ];
  throw new ServiceError(
    409,
    `This change would make the ${asset?.symbol ?? "asset"} holding in "${account?.name ?? "account"}" drop below zero at some point.`,
  );
}

export async function listTrades(params: {
  accountId?: string;
  assetId?: string;
}): Promise<TradeDTO[]> {
  const trades = await prisma.trade.findMany({
    where: {
      accountId: params.accountId,
      assetId: params.assetId,
    },
    include: { asset: true, account: true },
    orderBy: [{ tradeDate: "desc" }, { createdAt: "desc" }],
  });
  return trades.map(toTradeDTO);
}

export async function createTrade(input: TradeCreateInput): Promise<TradeDTO> {
  try {
    return await prisma.$transaction(async (tx) => {
      await lockAccounts(tx, [input.accountId]);

      const [account, asset] = [
        await tx.account.findUnique({ where: { id: input.accountId } }),
        await tx.asset.findUnique({ where: { id: input.assetId } }),
      ];
      if (!account) throw new ServiceError(404, "Account not found.");
      if (!asset) throw new ServiceError(404, "Asset not found.");

      const candidate: EngineTrade = {
        id: "candidate",
        side: input.side,
        quantity: input.quantity,
        price: input.price,
        tradeDate: input.tradeDate,
        createdAt: new Date(),
      };
      await assertTimelineValid(tx, input.accountId, input.assetId, candidate);

      const t = await tx.trade.create({
        data: {
          accountId: input.accountId,
          assetId: input.assetId,
          side: input.side,
          quantity: input.quantity,
          price: input.price,
          tradeDate: input.tradeDate,
          note: input.note ?? null,
        },
        include: { asset: true, account: true },
      });
      return toTradeDTO(t);
    });
  } catch (e) {
    if (e instanceof ServiceError) throw e;
    handlePrismaError(e, "trade");
  }
}

export async function updateTrade(
  id: string,
  input: TradeUpdateInput,
): Promise<TradeDTO> {
  try {
    return await prisma.$transaction(async (tx) => {
      const existing = await tx.trade.findUnique({ where: { id } });
      if (!existing) throw new ServiceError(404, "Trade not found.");

      const merged = {
        accountId: input.accountId ?? existing.accountId,
        assetId: input.assetId ?? existing.assetId,
        side: input.side ?? existing.side,
        quantity: input.quantity ?? existing.quantity.toString(),
        price: input.price ?? existing.price.toString(),
        tradeDate: input.tradeDate ?? existing.tradeDate,
        note:
          input.note === undefined
            ? existing.note
            : input.note === ""
              ? null
              : input.note,
      };

      if (merged.accountId !== existing.accountId) {
        const a = await tx.account.findUnique({
          where: { id: merged.accountId },
        });
        if (!a) throw new ServiceError(404, "Account not found.");
      }
      if (merged.assetId !== existing.assetId) {
        const s = await tx.asset.findUnique({ where: { id: merged.assetId } });
        if (!s) throw new ServiceError(404, "Asset not found.");
      }

      await lockAccounts(tx, [existing.accountId, merged.accountId]);

      const pairs = new Set(
        [
          [existing.accountId, existing.assetId],
          [merged.accountId, merged.assetId],
        ].map(([a, s]) => `${a}:${s}`),
      );
      for (const pair of pairs) {
        const [accountId, assetId] = pair.split(":");
        const isMergedPair =
          accountId === merged.accountId && assetId === merged.assetId;
        const candidate: EngineTrade | null = isMergedPair
          ? {
              id: existing.id,
              side: merged.side,
              quantity: merged.quantity,
              price: merged.price,
              tradeDate: merged.tradeDate,
              createdAt: existing.createdAt,
            }
          : null;
        await assertTimelineValid(
          tx,
          accountId,
          assetId,
          candidate,
          existing.id,
        );
      }

      const t = await tx.trade.update({
        where: { id },
        data: {
          accountId: merged.accountId,
          assetId: merged.assetId,
          side: merged.side,
          quantity: merged.quantity,
          price: merged.price,
          tradeDate: merged.tradeDate,
          note: merged.note,
        },
        include: { asset: true, account: true },
      });
      return toTradeDTO(t);
    });
  } catch (e) {
    if (e instanceof ServiceError) throw e;
    handlePrismaError(e, "trade");
  }
}

export async function deleteTrade(id: string): Promise<{ ok: true }> {
  try {
    return await prisma.$transaction(async (tx) => {
      const existing = await tx.trade.findUnique({ where: { id } });
      if (!existing) throw new ServiceError(404, "Trade not found.");

      await lockAccounts(tx, [existing.accountId]);
      await assertTimelineValid(
        tx,
        existing.accountId,
        existing.assetId,
        null,
        existing.id,
      );

      await tx.trade.delete({ where: { id } });
      return { ok: true } as const;
    });
  } catch (e) {
    if (e instanceof ServiceError) throw e;
    handlePrismaError(e, "trade");
  }
}
