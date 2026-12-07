import { describe, expect, it } from "vitest";
import { buildTimeline, candleBound, exactBound, overlaps, strictlyPrecedes } from "@/engine/timeline";
import type { Observation } from "@/engine/types";

const obs = (id: string, time: Observation["time"]): Observation => ({
  id, kind: "trade_flow", basis: "observed", subject: "x", label: id, value: 1, time, sourceCallIds: ["c"], derivedFrom: [],
});

describe("interval ordering", () => {
  it("a block timestamp inside a candle cannot be ordered against it", () => {
    const candle = candleBound(1000, 300);
    const tx = exactBound(1100);
    expect(overlaps(candle, tx)).toBe(true);
    expect(strictlyPrecedes(exactBound(999), candle)).toBe(true);
  });
  it("ranks only strictly ordered events apart", () => {
    const tl = buildTimeline([obs("lp", exactBound(900)), obs("candle", candleBound(1000, 300)), obs("trade", exactBound(1100)), obs("later", exactBound(1400))]);
    const rank = Object.fromEntries(tl.map((t) => [t.observationId, t.rank]));
    expect(rank.lp).toBe(0);
    expect(rank.candle).toBe(1);
    expect(rank.trade).toBe(1);
    expect(rank.later).toBe(2);
  });
});
