import { Prisma } from "@/generated/prisma/client";
import { Decimal } from "decimal.js";
import { prisma } from "@/lib/db";
import {
  replay,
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
  const engineTrades: EngineTrade[] = [];
  for (const t of rows) {
    if (t.side !== "BUY" && t.side !== "SELL") continue;
    engineTrades.push({
      id: t.id,
      side: t.side,
      quantity: t.quantity,
      price: t.price,
      tradeDate: t.tradeDate,
      createdAt: t.createdAt,
    });
  }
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

      const account = await tx.account.findUnique({
        where: { id: input.accountId },
      });
      if (!account) throw new ServiceError(404, "Account not found.");

      const side = input.side;
      let assetId: string | null = null;
      let price = "0";
      let cashDelta = new Decimal(0);

      if (side === "DEPOSIT" || side === "WITHDRAW") {
        cashDelta =
          side === "DEPOSIT"
            ? new Decimal(input.quantity)
            : new Decimal(input.quantity).neg();
        if (side === "WITHDRAW" && account.cash.plus(cashDelta).isNegative()) {
          throw new ServiceError(
            409,
            `"${account.name}" only has ${account.cash.toFixed(2)} in cash — can't withdraw ${new Decimal(input.quantity).toFixed(2)}.`,
          );
        }
      } else {
        if (side !== "BUY" && side !== "SELL") {
          throw new ServiceError(400, "Invalid side for a security trade.");
        }
        if (input.assetId === undefined || input.price === undefined) {
          throw new ServiceError(
            400,
            "A security trade needs an asset and a price per share.",
          );
        }
        const asset = await tx.asset.findUnique({
          where: { id: input.assetId },
        });
        if (!asset) throw new ServiceError(404, "Asset not found.");

        const candidate: EngineTrade = {
          id: "candidate",
          side,
          quantity: input.quantity,
          price: input.price,
          tradeDate: input.tradeDate,
          createdAt: new Date(),
        };
        await assertTimelineValid(tx, input.accountId, input.assetId, candidate);

        assetId = input.assetId;
        price = input.price;
        // A buy takes the cost out of the account's cash; a sell adds it.
        cashDelta =
          side === "BUY"
            ? new Decimal(input.quantity).times(input.price).neg()
            : new Decimal(input.quantity).times(input.price);
        if (account.cash.plus(cashDelta).isNegative()) {
          throw new ServiceError(
            409,
            `"${account.name}" doesn't have enough cash for this buy — it has ${account.cash.toFixed(2)}, the buy costs ${cashDelta.negated().toFixed(2)}.`,
          );
        }
      }

      const t = await tx.trade.create({
        data: {
          accountId: input.accountId,
          assetId,
          side,
          quantity: input.quantity,
          price,
          tradeDate: input.tradeDate,
          note: input.note ?? null,
        },
        include: { asset: true, account: true },
      });
      if (!cashDelta.isZero()) {
        await tx.account.update({
          where: { id: input.accountId },
          data: { cash: account.cash.plus(cashDelta) },
        });
      }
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
      if (
        existing.side === "DEPOSIT" ||
        existing.side === "WITHDRAW" ||
        !existing.assetId
      ) {
        throw new ServiceError(
          409,
          "Deposits and withdrawals are part of the permanent history and can't be edited.",
        );
      }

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

      if (merged.side === "DEPOSIT" || merged.side === "WITHDRAW") {
        throw new ServiceError(
          409,
          "Trades can't be converted into deposits or withdrawals.",
        );
      }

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

      // Cash: undo the old trade's effect, apply the new one. A buy takes
      // quantity × price out of cash, a sell adds it; cash can't go below zero.
      const oldCost = existing.quantity.times(existing.price);
      const oldEffect = existing.side === "BUY" ? oldCost.neg() : oldCost;
      const newCost = new Decimal(merged.quantity).times(merged.price);
      const newEffect = merged.side === "BUY" ? newCost.neg() : newCost;

      const [oldAccount, newAccount] = await Promise.all([
        tx.account.findUnique({ where: { id: existing.accountId } }),
        merged.accountId === existing.accountId
          ? Promise.resolve(null)
          : tx.account.findUnique({ where: { id: merged.accountId } }),
      ]);
      if (!oldAccount) throw new ServiceError(404, "Account not found.");
      if (merged.accountId !== existing.accountId && !newAccount) {
        throw new ServiceError(404, "Account not found.");
      }

      if (newAccount) {
        const oldCashAfterUndo = oldAccount.cash.minus(oldEffect);
        if (oldCashAfterUndo.isNegative()) {
          throw new ServiceError(
            409,
            `Removing this trade would take "${oldAccount.name}" below zero cash (${oldCashAfterUndo.toFixed(2)}).`,
          );
        }
        const newCashAfterApply = newAccount.cash.plus(newEffect);
        if (newCashAfterApply.isNegative()) {
          throw new ServiceError(
            409,
            `"${newAccount.name}" doesn't have enough cash for this change — it has ${newAccount.cash.toFixed(2)}, it would need ${newEffect.negated().toFixed(2)}.`,
          );
        }
      } else {
        const finalCash = oldAccount.cash.minus(oldEffect).plus(newEffect);
        if (finalCash.isNegative()) {
          throw new ServiceError(
            409,
            `"${oldAccount.name}" doesn't have enough cash for this change — it would end at ${finalCash.toFixed(2)}.`,
          );
        }
      }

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

      // Same account: apply the net cash effect once. Different accounts:
      // undo on the old account, apply on the new one.
      if (merged.accountId === existing.accountId) {
        const net = newEffect.minus(oldEffect);
        if (!net.isZero()) {
          await tx.account.update({
            where: { id: existing.accountId },
            data: { cash: oldAccount.cash.plus(net) },
          });
        }
      } else {
        await tx.account.update({
          where: { id: existing.accountId },
          data: { cash: oldAccount.cash.minus(oldEffect) },
        });
        await tx.account.update({
          where: { id: merged.accountId },
          data: { cash: newAccount!.cash.plus(newEffect) },
        });
      }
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
      if (
        existing.side === "DEPOSIT" ||
        existing.side === "WITHDRAW" ||
        !existing.assetId
      ) {
        throw new ServiceError(
          409,
          "Deposits and withdrawals are part of the permanent history and can't be deleted.",
        );
      }

      await lockAccounts(tx, [existing.accountId]);

      // Cash: removing the trade undoes its effect. Deleting a sell takes its
      // proceeds back out, which can't push cash below zero.
      const cost = existing.quantity.times(existing.price);
      const effect = existing.side === "BUY" ? cost.neg() : cost;
      const account = await tx.account.findUnique({
        where: { id: existing.accountId },
      });
      if (!account) throw new ServiceError(404, "Account not found.");
      const cashAfterUndo = account.cash.minus(effect);
      if (cashAfterUndo.isNegative()) {
        throw new ServiceError(
          409,
          `Deleting this trade would take "${account.name}" below zero cash (${cashAfterUndo.toFixed(2)}).`,
        );
      }

      await assertTimelineValid(
        tx,
        existing.accountId,
        existing.assetId,
        null,
        existing.id,
      );

      await tx.trade.delete({ where: { id } });
      if (!effect.isZero()) {
        await tx.account.update({
          where: { id: existing.accountId },
          data: { cash: cashAfterUndo },
        });
      }
      return { ok: true } as const;
    });
  } catch (e) {
    if (e instanceof ServiceError) throw e;
    handlePrismaError(e, "trade");
  }
}
