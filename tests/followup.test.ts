import { describe, expect, it } from "vitest";
import { computeFollowUp } from "@/engine/followup";

const finishedAt = "2026-12-07T12:00:00.000Z";
const t0 = Date.parse(finishedAt) / 1000;
const base = { priceAtWindowEnd: 2, priceAtWindowEndTs: t0 - 600, priceNow: 1, priceNowTs: t0 + 7200, liquidityThen: 20_000, liquidityNow: 8_000, finishedAt };

describe("what happened next", () => {
  it("waits until the case is old enough", () => {
    const f = computeFollowUp({ ...base, nowSec: t0 + 600 });
    expect(f.state).toBe("too_soon");
    expect(f.priceChangePct).toBeNull();
  });
  it("reports price and liquidity change and flags large drops", () => {
    const f = computeFollowUp({ ...base, nowSec: t0 + 7200 });
    expect(f.state).toBe("ok");
    expect(f.priceChangePct).toBeCloseTo(-50);
    expect(f.liquidityChangePct).toBeCloseTo(-60);
    expect(f.read.join(" ")).toContain("More than half of the pool's liquidity has left");
    expect(f.read.join(" ")).toContain("does not prove the verdict right or wrong");
  });
  it("says when the last trade is old", () => {
    const f = computeFollowUp({ ...base, priceNowTs: t0, nowSec: t0 + 30 * 3600 });
    expect(f.read[0]).toContain("no trade for");
  });
  it("returns no_data when nothing comparable came back", () => {
    const f = computeFollowUp({ ...base, priceNow: null, liquidityNow: null, nowSec: t0 + 7200 });
    expect(f.state).toBe("no_data");
  });
});
