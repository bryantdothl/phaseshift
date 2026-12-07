import { describe, expect, it } from "vitest";
import { cumulativeReturn, cusum, hhi, mad, median, normalizedEntropy, robustZ, scoreAnomalies, topShare, type Candle } from "@/engine/quant";

const flat = (n: number, price = 1, vol = 100): Candle[] =>
  Array.from({ length: n }, (_, i) => {
    const c = price * (1 + 0.001 * Math.sin(i)); // small deterministic wiggle so MAD > 0
    return { t: 1_000_000 + i * 300, o: c, h: c, l: c, c, v: vol * (1 + 0.1 * Math.cos(i)) };
  });

describe("robust statistics", () => {
  it("median and MAD", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(mad([1, 1, 1])).toBe(0);
    expect(mad([1, 2, 3, 4, 100])).toBeCloseTo(1.4826, 4);
  });
  it("robustZ is null on a zero-spread baseline", () => {
    expect(robustZ(5, [1, 1, 1])).toBeNull();
    expect(robustZ(3, [1, 2, 3, 4, 5])).toBeCloseTo(0, 6);
  });
});

describe("anomaly scoring", () => {
  it("flags a single crash candle and its volume spike, not the calm baseline", () => {
    const cs = flat(120);
    cs[110] = { ...cs[110]!, c: cs[109]!.c * 0.6, v: 50_000 };
    const a = scoreAnomalies(cs);
    const ret = a.filter((x) => x.metric === "return");
    expect(ret.some((x) => x.t === cs[110]!.t && x.value < 0)).toBe(true);
    expect(a.some((x) => x.metric === "volume" && x.t === cs[110]!.t)).toBe(true);
    expect(ret.every((x) => x.t >= cs[110]!.t)).toBe(true);
  });
  it("does not score before the baseline is long enough", () => {
    const cs = flat(20);
    cs[10] = { ...cs[10]!, c: 0.1 };
    expect(scoreAnomalies(cs)).toHaveLength(0);
  });
});

describe("CUSUM", () => {
  it("detects a sustained downward shift and finds its onset", () => {
    const z = [...Array(20).fill(0), ...Array(10).fill(-2)];
    const r = cusum(z);
    expect(r.direction).toBe("down");
    expect(r.onsetIndex).toBe(20);
    expect(r.alarmIndex).toBeGreaterThan(20);
  });
  it("stays quiet on noise below k", () => {
    expect(cusum(Array(50).fill(0.4)).alarmIndex).toBe(-1);
  });
});

describe("concentration", () => {
  it("HHI bounds", () => {
    expect(hhi([1])).toBe(1);
    expect(hhi([1, 1, 1, 1])).toBeCloseTo(0.25);
    expect(Number.isNaN(hhi([]))).toBe(true);
  });
  it("entropy is 1 for equal weights and lower when skewed", () => {
    expect(normalizedEntropy([5, 5, 5, 5])).toBeCloseTo(1);
    expect(normalizedEntropy([97, 1, 1, 1])).toBeLessThan(0.3);
  });
  it("top share", () => {
    expect(topShare([50, 30, 10, 10], 2)).toBeCloseTo(0.8);
  });
});

describe("cumulative return", () => {
  it("uses the last close at or before each bound", () => {
    const cs: Candle[] = [
      { t: 0, o: 1, h: 1, l: 1, c: 1, v: 0 },
      { t: 300, o: 1, h: 1, l: 1, c: 2, v: 0 },
      { t: 600, o: 2, h: 2, l: 2, c: 4, v: 0 },
    ];
    expect(cumulativeReturn(cs, 10, 650)).toBeCloseTo(Math.log(4));
    expect(cumulativeReturn(cs, -100, 650)).toBeNull();
  });
});
