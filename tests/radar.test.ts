import { describe, expect, it } from "vitest";
import { impactPct, toRadarRow } from "@/engine/radar";
import type { PoolSummary } from "@/engine/ports";

const now = Date.parse("2026-12-08T00:00:00Z");
const pool = (o: Partial<PoolSummary>): PoolSummary => ({
  address: "P1", name: "ABC / SOL", dexId: "pumpswap", baseTokenAddress: "T1", quoteTokenAddress: "So1", createdAt: "2026-12-01T00:00:00Z",
  reserveUsd: 200_000, fdvUsd: 1e6, volumeUsd: { h1: 10_000, h24: 300_000 }, priceChangePct: { m5: 1, h1: 2, h24: 3 },
  tx24h: { buys: 500, sells: 480, buyers: 300, sellers: 250 }, priceUsd: 0.01, tx1h: { buys: 30, sells: 28, buyers: 20, sellers: 18 }, ...o,
});

describe("radar rows", () => {
  it("models price impact of a $1k buy on a constant-product pool", () => {
    expect(impactPct(20_000)).toBeCloseTo(21, 0);
    expect(impactPct(2_000_000)).toBeCloseTo(0.2, 2);
    expect(impactPct(null)).toBeNull();
  });
  it("a calm, deep pool has no flags", () => {
    const r = toRadarRow(pool({}), now);
    expect(r.symbol).toBe("ABC");
    expect(r.flags).toEqual([]);
    expect(r.turnover).toBeCloseTo(1.5);
  });
  it("flags spike, new, thin, one-sided, churn and few traders from the data", () => {
    const r = toRadarRow(
      pool({ createdAt: "2026-12-07T20:00:00Z", reserveUsd: 20_000, volumeUsd: { h1: 50_000, h24: 400_000 }, priceChangePct: { m5: -14, h1: -30 }, tx24h: { buys: 100, sells: 90, buyers: 40, sellers: 30 }, tx1h: { buys: 4, sells: 40, buyers: 3, sellers: 20 } }),
      now,
    );
    expect(r.flags.map((f) => f.code).sort()).toEqual(["CHURN", "FEW_TRADERS", "NEW", "ONE_SIDED", "SPIKE", "THIN"]);
    expect(r.flags.find((f) => f.code === "SPIKE")!.label).toBe("-14% in 5m");
  });
  it("labels pools under an hour old in minutes", () => {
    const r = toRadarRow(pool({ createdAt: "2026-12-07T23:40:00Z" }), now);
    expect(r.flags.find((f) => f.code === "NEW")!.label).toBe("20m old");
  });
  it("caps the price-impact label for near-empty pools", () => {
    const r = toRadarRow(pool({ reserveUsd: 100 }), now);
    expect(r.flags.find((f) => f.code === "THIN")!.label).toBe("$1k moves >1000%");
  });
});
