import { Decimal } from "decimal.js";
import { prisma } from "@/lib/db";
import { replay, type EngineTrade } from "@/lib/holdings";
import { ServiceError } from "@/lib/http";

const FINNHUB_BASE_URL =
  process.env.FINNHUB_BASE_URL ?? "https://finnhub.io/api/v1/quote";

export function priceFromQuote(json: unknown): Decimal | null {
  if (typeof json !== "object" || json === null) return null;
  const c = (json as { c?: unknown }).c;
  if (typeof c !== "number" || !Number.isFinite(c) || c <= 0) return null;
  try {
    return new Decimal(c);
  } catch {
    return null;
  }
}

export interface PriceRefreshResult {
  updated: number;
  failed: { symbol: string; reason: string }[];
  message: string;
}

export async function refreshPrices(): Promise<PriceRefreshResult> {
  const key = process.env.FINNHUB_API_KEY;
  if (!key) {
    throw new ServiceError(
      503,
      "No market-data API key configured. Set FINNHUB_API_KEY in .env - existing prices were kept.",
    );
  }

  const [allAssets, trades] = await Promise.all([
    prisma.asset.findMany({ select: { id: true, symbol: true } }),
    prisma.trade.findMany({
      select: {
        id: true,
        assetId: true,
        accountId: true,
        side: true,
        quantity: true,
        price: true,
        tradeDate: true,
        createdAt: true,
      },
    }),
  ]);

  // Only refresh assets the user currently holds shares of.
  const pairs = new Map<string, EngineTrade[]>();
  for (const t of trades) {
    if (t.side === "DEPOSIT" || t.side === "WITHDRAW" || !t.assetId) continue;
    const key = `${t.accountId}:${t.assetId}`;
    let g = pairs.get(key);
    if (!g) {
      g = [];
      pairs.set(key, g);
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
  const heldIds = new Set<string>();
  for (const [key, engineTrades] of pairs) {
    if (!replay(engineTrades).quantity.isZero()) {
      heldIds.add(key.slice(key.indexOf(":") + 1));
    }
  }

  const assets = allAssets
    .filter((a) => heldIds.has(a.id))
    .sort((a, b) => a.symbol.localeCompare(b.symbol));
  if (assets.length === 0) {
    return {
      updated: 0,
      failed: [],
      message:
        "You don't currently hold any shares — nothing to refresh. Prices update when you record trades.",
    };
  }

  const failed: { symbol: string; reason: string }[] = [];
  let updated = 0;

  for (const asset of assets) {
    try {
      const res = await fetch(
        `${FINNHUB_BASE_URL}?symbol=${encodeURIComponent(asset.symbol)}&token=${encodeURIComponent(key)}`,
        { signal: AbortSignal.timeout(5000) },
      );
      if (!res.ok) {
        failed.push({
          symbol: asset.symbol,
          reason:
            res.status === 429
              ? "rate limited by the free-tier API"
              : `API returned ${res.status}`,
        });
      } else {
        const price = priceFromQuote(await res.json());
        if (!price) {
          failed.push({ symbol: asset.symbol, reason: "no data for this symbol" });
        } else {
          await prisma.asset.update({
            where: { id: asset.id },
            data: { price: price.toString(), priceAsOf: new Date() },
          });
          updated += 1;
        }
      }
    } catch {
      failed.push({ symbol: asset.symbol, reason: "request failed or timed out" });
    }
    // Finnhub's free tier allows ~60 requests/minute.
    await new Promise((r) => setTimeout(r, 1100));
  }

  const total = assets.length;
  const keptList =
    failed.length > 10
      ? failed.slice(0, 10).map((f) => f.symbol).join(", ") +
        `, and ${failed.length - 10} more`
      : failed.map((f) => f.symbol).join(", ");
  const kept =
    failed.length > 0 ? ` Kept previous prices for: ${keptList}.` : "";
  let message: string;
  if (updated === 0) {
    message = `No prices updated (${total} failed). Existing prices were kept.${kept}`;
  } else if (updated < total) {
    message = `Updated ${updated} of ${total} prices (quotes may be ~15 min delayed).${kept}`;
  } else {
    message = `Updated all ${updated} prices (quotes may be ~15 min delayed).`;
  }

  return { updated, failed, message };
}
