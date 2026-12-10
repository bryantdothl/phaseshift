import { describe, expect, it } from "vitest";
import { estimateExit, sellSizeAtImpact } from "../src/engine/exitSurface";

describe("exit surface model", () => {
  it("estimates fee-less proceeds and average execution impact", () => {
    const result = estimateExit(10_000, 500);
    expect(result).not.toBeNull();
    expect(result!.quoteReserveUsd).toBe(5_000);
    expect(result!.estimatedProceedsUsd).toBeCloseTo(454.54545, 4);
    expect(result!.modeledImpactPct).toBeCloseTo(9.090909, 4);
  });

  it("inverts the impact curve for a selected threshold", () => {
    const size = sellSizeAtImpact(10_000, 5);
    expect(size).toBeCloseTo(263.1578947, 5);
    const estimate = estimateExit(10_000, size!);
    expect(estimate!.modeledImpactPct).toBeCloseTo(5, 8);
  });

  it("rejects missing, non-positive and out-of-range inputs", () => {
    expect(estimateExit(0, 100)).toBeNull();
    expect(estimateExit(10_000, 0)).toBeNull();
    expect(estimateExit(Number.NaN, 10)).toBeNull();
    expect(sellSizeAtImpact(10_000, 0)).toBeNull();
    expect(sellSizeAtImpact(10_000, 100)).toBeNull();
  });
});
