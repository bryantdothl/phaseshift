import { DEFAULT_ANOMALY, scoreAnomalies, type Candle } from "./quant";

/**
 * Screening for the "Ready to analyse" list: does this pool have enough 5-minute history for a baseline,
 * and did it make a move in the last 24 hours that stands out against its own history (|robust z| ≥ 4)?
 * Same detector and threshold the full investigation uses, so a "ready" pool will be investigated, not skipped.
 */
export type ScreenState = "ready" | "quiet" | "too_new" | "stale" | "no_data";

export interface Screen {
  state: ScreenState;
  candles: number;
  /** strongest unusual 5m move in the last 24 h */
  strongest: { t: number; returnPct: number; z: number; agoMin: number } | null;
  /** unusual 5m moves in the last 24 h */
  anomalies24h: number;
  lastCandleAgoMin: number | null;
  reason: string;
}

export const READY_LOOKBACK_SEC = 24 * 3600;
export const STALE_AFTER_MIN = 60;

export function screenCandles(candles: Candle[] | null, nowSec: number): Screen {
  if (!candles || candles.length === 0) return { state: "no_data", candles: 0, strongest: null, anomalies24h: 0, lastCandleAgoMin: null, reason: "CoinGecko returned no 5-minute candles" };
  const last = candles.at(-1)!.t;
  const lastAgo = Math.max(0, Math.round((nowSec - last) / 60));
  if (candles.length < DEFAULT_ANOMALY.minBaseline + 2)
    return { state: "too_new", candles: candles.length, strongest: null, anomalies24h: 0, lastCandleAgoMin: lastAgo, reason: `Only ${candles.length} five-minute candles; at least ${DEFAULT_ANOMALY.minBaseline + 2} are needed for a baseline` };
  if (lastAgo > STALE_AFTER_MIN)
    return { state: "stale", candles: candles.length, strongest: null, anomalies24h: 0, lastCandleAgoMin: lastAgo, reason: `No trade for ${lastAgo} minutes` };
  const recent = scoreAnomalies(candles).filter((a) => a.metric === "return" && nowSec - a.t <= READY_LOOKBACK_SEC);
  if (!recent.length)
    return { state: "quiet", candles: candles.length, strongest: null, anomalies24h: 0, lastCandleAgoMin: lastAgo, reason: "No 5-minute move in the last 24 hours stood out against the pool's own history" };
  const s = [...recent].sort((a, b) => Math.abs(b.z) - Math.abs(a.z) || b.t - a.t)[0]!;
  const returnPct = (Math.exp(s.value) - 1) * 100;
  const agoMin = Math.max(0, Math.round((nowSec - s.t) / 60));
  return {
    state: "ready",
    candles: candles.length,
    strongest: { t: s.t, returnPct, z: s.z, agoMin },
    anomalies24h: recent.length,
    lastCandleAgoMin: lastAgo,
    reason: `5m ${returnPct >= 0 ? "+" : ""}${returnPct.toFixed(1)}% with robust z ${s.z.toFixed(1)}, ${agoMin < 60 ? `${agoMin} min` : `${Math.round(agoMin / 60)} h`} ago`,
  };
}

const ORDER: Record<ScreenState, number> = { ready: 0, quiet: 1, too_new: 2, stale: 3, no_data: 4 };

/** Ready pools first, strongest move first; ties go to the more recent move. */
export function rankScreens<T extends { screen: Screen }>(items: T[]): T[] {
  return [...items].sort(
    (a, b) =>
      ORDER[a.screen.state] - ORDER[b.screen.state] ||
      Math.abs(b.screen.strongest?.z ?? 0) - Math.abs(a.screen.strongest?.z ?? 0) ||
      (a.screen.strongest?.agoMin ?? 1e9) - (b.screen.strongest?.agoMin ?? 1e9),
  );
}
