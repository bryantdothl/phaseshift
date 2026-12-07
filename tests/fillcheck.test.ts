import { describe, expect, it } from "vitest";
import { expectedImpact, fillCheck, tradeAction } from "@/engine/fillcheck";
import { parseTokenPrice } from "@/lib/coingecko/client";
import { parseFillParams } from "@/lib/server/fill";

const NOW = 2_000_000_000;
const market = (priceUsd: number | null, reserveUsd: number | null = 100_000, lastTradeTs: number | null = NOW - 60) => ({ priceUsd, reserveUsd, lastTradeTs });

describe("constant-product impact allowance", () => {
  it("matches the average execution price of x·y=k", () => {
    // reserve 100k → quote side 50k. Buying $5k: average price 1 + 5k/50k = +10%.
    expect(expectedImpact("buy", 5_000, 100_000)).toBeCloseTo(0.1);
    // Selling $5k: average price 50k/55k → −9.09%.
    expect(expectedImpact("sell", 5_000, 100_000)).toBeCloseTo(5_000 / 55_000);
    expect(expectedImpact("buy", 0, 100_000)).toBeNull();
  });
});

describe("fill check", () => {
  it("PASS when the quote is worse than market only by the pool's own impact", () => {
    const r = fillCheck({ side: "buy", quotePriceUsd: 1.1, sizeUsd: 5_000 }, market(1), NOW);
    expect(r.verdict).toBe("PASS");
    expect(r.adversePct).toBeCloseTo(10);
    expect(r.excessPct).toBeCloseTo(0);
  });
  it("BLOCK when the excess over impact reaches the threshold; FLAG at half of it", () => {
    expect(fillCheck({ side: "buy", quotePriceUsd: 1.04 }, market(1), NOW).verdict).toBe("BLOCK");
    expect(fillCheck({ side: "buy", quotePriceUsd: 1.02 }, market(1), NOW).verdict).toBe("FLAG");
    expect(fillCheck({ side: "buy", quotePriceUsd: 1.01 }, market(1), NOW).verdict).toBe("PASS");
  });
  it("sell side: receiving less is adverse, receiving more is fine", () => {
    expect(fillCheck({ side: "sell", quotePriceUsd: 0.9 }, market(1), NOW).verdict).toBe("BLOCK");
    expect(fillCheck({ side: "sell", quotePriceUsd: 1.05 }, market(1), NOW).verdict).toBe("PASS");
  });
  it("NO_MARKET, STALE_MARKET and invalid quotes", () => {
    expect(fillCheck({ side: "buy", quotePriceUsd: 1 }, market(null), NOW).verdict).toBe("NO_MARKET");
    expect(fillCheck({ side: "buy", quotePriceUsd: 1 }, market(1, 100_000, NOW - 7200), NOW).verdict).toBe("STALE_MARKET");
    expect(fillCheck({ side: "buy", quotePriceUsd: 0 }, market(1), NOW).verdict).toBe("BLOCK");
  });
  it("combined action", () => {
    expect(tradeAction("RED_FLAGS", "PASS")).toBe("block");
    expect(tradeAction("NO_RED_FLAGS_FOUND", "BLOCK")).toBe("block");
    expect(tradeAction("NO_RED_FLAGS_FOUND", "FLAG")).toBe("review");
    expect(tradeAction("INCOMPLETE", null)).toBe("review");
    expect(tradeAction("NO_RED_FLAGS_FOUND", "PASS")).toBe("allow");
    expect(tradeAction(null, "PASS")).toBe("allow");
  });
});

describe("inputs and parsing", () => {
  it("validates parameters", () => {
    expect(parseFillParams(new URLSearchParams("address=bad&side=buy&quotePrice=1"))).toMatch(/address/);
    expect(parseFillParams(new URLSearchParams("address=So11111111111111111111111111111111111111112&side=hold&quotePrice=1"))).toMatch(/side/);
    expect(parseFillParams({ address: "So11111111111111111111111111111111111111112", side: "sell", quotePrice: 2, sizeUsd: 100 })).toMatchObject({ input: { side: "sell", quotePriceUsd: 2, sizeUsd: 100 } });
  });
  it("parses the on-chain simple price response, case-insensitive address match", () => {
    const raw = { data: { attributes: { token_prices: { abcDEF: "1.25" }, total_reserve_in_usd: { abcDEF: "200000" }, h24_volume_usd: { abcDEF: "5000" }, last_trade_timestamp: { abcDEF: 1712534400 } } } };
    expect(parseTokenPrice(raw, "ABCdef")).toEqual({ priceUsd: 1.25, reserveUsd: 200000, volume24hUsd: 5000, lastTradeTs: 1712534400 });
    expect(parseTokenPrice({ data: { attributes: { token_prices: {} } } }, "x")).toEqual({ priceUsd: null, reserveUsd: null, volume24hUsd: null, lastTradeTs: null });
    expect(parseTokenPrice({}, "x")).toBeNull();
  });
});

describe("fill check wording", () => {
  it("says a better-than-market quote is better, not 'within' the allowance", () => {
    const r = fillCheck({ side: "buy", quotePriceUsd: 0.5, sizeUsd: 100 }, market(1), NOW);
    expect(r.verdict).toBe("PASS");
    expect(r.reason).toMatch(/better than market/);
  });
});
