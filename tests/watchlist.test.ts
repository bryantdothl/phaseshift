import { describe, expect, it } from "vitest";
import { rankScreens, screenCandles } from "@/engine/watchlist";
import { pickCandidates } from "@/lib/server/watchlist";
import type { Candle } from "@/engine/quant";
import type { RadarRow } from "@/engine/radar";

const NOW = 2_000_000_000;
function candles(n: number, spikeAgoCandles: number | null, lastAgoMin = 2): Candle[] {
  const end = NOW - lastAgoMin * 60;
  const out: Candle[] = [];
  let p = 1;
  for (let i = 0; i < n; i++) {
    const t = end - (n - 1 - i) * 300;
    const wiggle = 1 + ((i * 7919) % 11 - 5) / 1000;
    const spike = spikeAgoCandles !== null && i === n - 1 - spikeAgoCandles ? 1.4 : 1;
    const o = p;
    p = p * wiggle * spike;
    out.push({ t, o, h: Math.max(o, p), l: Math.min(o, p), c: p, v: 100 });
  }
  return out;
}

describe("ready-to-analyse screening", () => {
  it("marks a pool with a recent outsized 5m move as ready, with the move and its age", () => {
    const s = screenCandles(candles(200, 6), NOW);
    expect(s.state).toBe("ready");
    expect(s.strongest!.returnPct).toBeGreaterThan(30);
    expect(s.strongest!.agoMin).toBe(32);
  });
  it("separates quiet, too new, stale and missing pools", () => {
    expect(screenCandles(candles(200, null), NOW).state).toBe("quiet");
    expect(screenCandles(candles(10, null), NOW).state).toBe("too_new");
    expect(screenCandles(candles(200, 6, 180), NOW).state).toBe("stale");
    expect(screenCandles(null, NOW).state).toBe("no_data");
  });
  it("ranks ready pools first, strongest move first", () => {
    const r = rankScreens([
      { id: "q", screen: screenCandles(candles(200, null), NOW) },
      { id: "r", screen: screenCandles(candles(200, 6), NOW) },
      { id: "n", screen: screenCandles(candles(10, null), NOW) },
    ]);
    expect(r.map((x) => x.id)).toEqual(["r", "q", "n"]);
  });
  it("screens the top movers and newest pools once each", () => {
    const row = (pool: string) => ({ pool }) as RadarRow;
    const c = pickCandidates([row("a"), row("b")], [row("b"), row("c")]);
    expect(c.map((x) => `${x.board}:${x.row.pool}`)).toEqual(["moving:a", "moving:b", "new:c"]);
  });
});
