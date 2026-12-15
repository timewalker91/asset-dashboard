import { describe, expect, it } from "vitest";
import { replay, type EngineTrade } from "./holdings";

const at = (
  id: string,
  side: "BUY" | "SELL",
  quantity: string,
  price: string,
  day: string,
  createdMs = 0,
): EngineTrade => ({
  id,
  side,
  quantity,
  price,
  tradeDate: new Date(`${day}T00:00:00.000Z`),
  createdAt: new Date(1700000000000 + createdMs),
});

describe("replay", () => {
  it("computes average cost across buys", () => {
    const r = replay([
      at("1", "BUY", "10", "100", "2025-01-01"),
      at("2", "BUY", "5", "115", "2025-02-01"),
    ]);
    expect(r.valid).toBe(true);
    expect(r.quantity.toNumber()).toBe(15);
    expect(r.avgCost.toNumber()).toBe(105);
    expect(r.costBasis.toNumber()).toBe(1575);
    expect(r.realized.toNumber()).toBe(0);
  });

  it("handles fractional shares exactly", () => {
    const r = replay([
      at("1", "BUY", "0.5", "200", "2025-01-01"),
      at("2", "BUY", "0.25", "160", "2025-01-02"),
    ]);
    expect(r.quantity.toFixed(6)).toBe("0.750000");
    expect(r.costBasis.toNumber()).toBe(140);
    expect(r.avgCost.toFixed(6)).toBe("186.666667");
  });

  it("keeps avg cost on a partial sell and books realized P/L", () => {
    const r = replay([
      at("1", "BUY", "10", "100", "2025-01-01"),
      at("2", "SELL", "4", "120", "2025-02-01"),
    ]);
    expect(r.quantity.toNumber()).toBe(6);
    expect(r.avgCost.toNumber()).toBe(100);
    expect(r.costBasis.toNumber()).toBe(600);
    expect(r.realized.toNumber()).toBe(80);
  });

  it("books a loss when selling below cost", () => {
    const r = replay([
      at("1", "BUY", "10", "100", "2025-01-01"),
      at("2", "SELL", "10", "90", "2025-02-01"),
    ]);
    expect(r.valid).toBe(true);
    expect(r.quantity.isZero()).toBe(true);
    expect(r.realized.toNumber()).toBe(-100);
    expect(r.costBasis.isZero()).toBe(true);
  });

  it("rejects a sell larger than the holding", () => {
    const r = replay([
      at("1", "BUY", "10", "100", "2025-01-01"),
      at("2", "SELL", "11", "100", "2025-02-01"),
    ]);
    expect(r.valid).toBe(false);
  });

  it("rejects a sell with no prior buy", () => {
    expect(replay([at("1", "SELL", "1", "50", "2025-01-01")]).valid).toBe(
      false,
    );
  });

  it("rejects a timeline that dips negative even if later trades fix it", () => {
    const r = replay([
      at("1", "BUY", "10", "100", "2025-01-01"),
      at("2", "SELL", "15", "100", "2025-02-01"),
      at("3", "BUY", "20", "100", "2025-03-01"),
    ]);
    expect(r.valid).toBe(false);
  });

  it("detects the delete-a-buy-that-a-sell-needs case", () => {
    const before = replay([
      at("1", "BUY", "10", "100", "2025-01-01"),
      at("2", "SELL", "6", "110", "2025-02-01"),
    ]);
    expect(before.valid).toBe(true);
    const afterDelete = replay([at("2", "SELL", "6", "110", "2025-02-01")]);
    expect(afterDelete.valid).toBe(false);
  });

  it("orders same-day trades by createdAt", () => {
    const buy = at("b", "BUY", "10", "100", "2025-01-01", 0);
    const sell = at("s", "SELL", "10", "200", "2025-01-01", 1000);
    const r = replay([sell, buy]);
    expect(r.valid).toBe(true);
    expect(r.realized.toNumber()).toBe(1000);
    expect(r.quantity.isZero()).toBe(true);
  });

  it("orders same-day, same-createdAt trades by id", () => {
    const buy = at("b", "BUY", "10", "100", "2025-01-01");
    const sell = at("a", "SELL", "5", "90", "2025-01-01");
    const r = replay([buy, sell]);
    expect(r.valid).toBe(false);
  });

  it("is exact where floats are not (0.1 + 0.2)", () => {
    const r = replay([
      at("1", "BUY", "0.1", "100", "2025-01-01"),
      at("2", "BUY", "0.2", "100", "2025-01-02"),
    ]);
    expect(r.quantity.toFixed(10)).toBe("0.3000000000");
    expect(r.costBasis.toFixed(10)).toBe("30.0000000000");
  });

  it("handles an empty trade list", () => {
    const r = replay([]);
    expect(r.valid).toBe(true);
    expect(r.quantity.isZero()).toBe(true);
    expect(r.costBasis.isZero()).toBe(true);
    expect(r.realized.isZero()).toBe(true);
  });
});
