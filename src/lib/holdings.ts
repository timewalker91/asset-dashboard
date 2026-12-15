import { Decimal } from "decimal.js";

export type TradeSide = "BUY" | "SELL";

export interface EngineTrade {
  id: string;
  side: TradeSide;
  quantity: Decimal.Value;
  price: Decimal.Value;
  tradeDate: Date;
  createdAt: Date;
}

export interface ReplayResult {
  valid: boolean;
  quantity: Decimal;
  avgCost: Decimal;
  costBasis: Decimal;
  realized: Decimal;
  tradeCount: number;
}

export function compareTrades(a: EngineTrade, b: EngineTrade): number {
  const byDate = a.tradeDate.getTime() - b.tradeDate.getTime();
  if (byDate !== 0) return byDate;
  const byCreated = a.createdAt.getTime() - b.createdAt.getTime();
  if (byCreated !== 0) return byCreated;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function emptyPosition(): ReplayResult {
  return {
    valid: true,
    quantity: new Decimal(0),
    avgCost: new Decimal(0),
    costBasis: new Decimal(0),
    realized: new Decimal(0),
    tradeCount: 0,
  };
}

export function toEngineTrade(t: {
  id: string;
  side: TradeSide;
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

export function replay(trades: EngineTrade[]): ReplayResult {
  const ordered = [...trades].sort(compareTrades);

  let quantity = new Decimal(0);
  let avgCost = new Decimal(0);
  let realized = new Decimal(0);
  let valid = true;
  let processed = 0;

  for (const t of ordered) {
    const q = new Decimal(t.quantity);
    const p = new Decimal(t.price);
    if (!q.isPositive() || !p.isPositive()) {
      throw new Error(`Trade ${t.id}: quantity and price must be positive`);
    }

    if (t.side === "BUY") {
      const totalCost = avgCost.times(quantity).plus(p.times(q));
      quantity = quantity.plus(q);
      avgCost = quantity.isZero() ? new Decimal(0) : totalCost.div(quantity);
    } else {
      realized = realized.plus(p.minus(avgCost).times(q));
      quantity = quantity.minus(q);
      if (quantity.isNegative()) valid = false;
    }

    processed += 1;
    if (!valid) break;
  }

  return {
    valid,
    quantity,
    avgCost,
    costBasis: quantity.times(avgCost),
    realized,
    tradeCount: processed,
  };
}
