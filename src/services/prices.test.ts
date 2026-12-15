import { describe, expect, it } from "vitest";
import { priceFromQuote } from "./prices";

describe("priceFromQuote", () => {
  it("extracts the current price", () => {
    const q = { c: 261.74, d: 0.42, dp: 0.16, h: 263.31, l: 260.63, o: 261.07, pc: 261.32, t: 1715275200 };
    expect(priceFromQuote(q)?.toString()).toBe("261.74");
  });

  it("returns null for unknown symbols (Finnhub sends zeros)", () => {
    const q = { c: 0, d: null, dp: null, h: 0, l: 0, o: 0, pc: 0, t: 0 };
    expect(priceFromQuote(q)).toBeNull();
  });

  it("returns null for garbage responses", () => {
    expect(priceFromQuote(null)).toBeNull();
    expect(priceFromQuote("oops")).toBeNull();
    expect(priceFromQuote({})).toBeNull();
    expect(priceFromQuote({ c: "123.45" })).toBeNull();
    expect(priceFromQuote({ c: Number.NaN })).toBeNull();
  });
});
