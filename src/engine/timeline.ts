import type { Observation, TimeBound, TimelineEntry } from "./types";

/** Strict ordering: a happened before b only if a's latest possible time is before b's earliest. */
export function strictlyPrecedes(a: TimeBound, b: TimeBound): boolean {
  return a.end < b.start;
}

export function overlaps(a: TimeBound, b: TimeBound): boolean {
  return !strictlyPrecedes(a, b) && !strictlyPrecedes(b, a);
}

/**
 * Orders observations by their time uncertainty intervals.
 * rank(i) = 1 + max rank of every observation that strictly precedes i (0 if none).
 * Two entries sharing a rank cannot be ordered with the available resolution,
 * which is exactly what a 5-minute candle versus an exact block timestamp should produce.
 */
export function buildTimeline(obs: Observation[]): TimelineEntry[] {
  const items = [...obs].sort((a, b) => a.time.start - b.time.start || a.time.end - b.time.end);
  const ranks: number[] = [];
  for (let i = 0; i < items.length; i++) {
    let r = 0;
    for (let j = 0; j < i; j++) {
      if (strictlyPrecedes(items[j]!.time, items[i]!.time)) r = Math.max(r, ranks[j]! + 1);
    }
    ranks.push(r);
  }
  return items.map((o, i) => ({ observationId: o.id, label: o.label, time: o.time, rank: ranks[i]! }));
}

/** Interval for an OHLCV candle: the event inside it happened somewhere in [open, open + granularity). */
export function candleBound(openTs: number, granularitySec: number): TimeBound {
  return { start: openTs, end: openTs + granularitySec - 1, granularitySec, origin: "candle_open" };
}

export function exactBound(ts: number): TimeBound {
  return { start: ts, end: ts, granularitySec: 0, origin: "block_timestamp" };
}

export function windowBound(start: number, end: number): TimeBound {
  return { start, end, granularitySec: end - start, origin: "window" };
}

export function isoToUnix(iso: string): number {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) throw new Error(`bad timestamp ${iso}`);
  return Math.floor(t / 1000);
}
