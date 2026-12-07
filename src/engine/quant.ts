// Quantitative methods. Pure functions, no I/O. Each has a unit test in tests/quant.test.ts.
// Thresholds are relative to the asset's own trailing baseline (robust z-scores),
// so a thin long-tail pool and a deep pool are each judged against themselves.

export interface Candle {
  t: number; // candle open, unix seconds
  o: number;
  h: number;
  l: number;
  c: number;
  v: number; // volume in USD
}

export function median(xs: number[]): number {
  if (xs.length === 0) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** Median absolute deviation, scaled by 1.4826 so it estimates sigma for normal data. */
export function mad(xs: number[]): number {
  const m = median(xs);
  return 1.4826 * median(xs.map((x) => Math.abs(x - m)));
}

/** Robust z = (x - median) / MAD. Returns null when the baseline has no spread. */
export function robustZ(x: number, baseline: number[]): number | null {
  const s = mad(baseline);
  if (!Number.isFinite(s) || s === 0) return null;
  return (x - median(baseline)) / s;
}

/** r_t = ln(c_t / c_{t-1}). Candles must be sorted ascending by t. */
export function logReturns(candles: Candle[]): { t: number; r: number }[] {
  const out: { t: number; r: number }[] = [];
  for (let i = 1; i < candles.length; i++) {
    const a = candles[i - 1]!.c;
    const b = candles[i]!.c;
    if (a > 0 && b > 0) out.push({ t: candles[i]!.t, r: Math.log(b / a) });
  }
  return out;
}

export interface AnomalyPoint {
  t: number;
  metric: "return" | "volume";
  value: number;
  z: number;
  baselineSize: number;
}

export interface AnomalyConfig {
  /** Number of trailing candles used as the baseline (excluding the candle tested). */
  baselineWindow: number;
  /** Minimum baseline size before a score is produced. */
  minBaseline: number;
  /** |robust z| at or above this flags an anomaly. */
  zThreshold: number;
}

export const DEFAULT_ANOMALY: AnomalyConfig = { baselineWindow: 96, minBaseline: 24, zThreshold: 4 };

/**
 * Trailing robust z-scores for log returns and log(1+volume).
 * The baseline for candle i is candles [i-window, i-1], so a spike never dilutes its own baseline.
 */
export function scoreAnomalies(candles: Candle[], cfg: AnomalyConfig = DEFAULT_ANOMALY): AnomalyPoint[] {
  const rets = logReturns(candles);
  const out: AnomalyPoint[] = [];
  for (let i = 0; i < rets.length; i++) {
    const base = rets.slice(Math.max(0, i - cfg.baselineWindow), i).map((x) => x.r);
    if (base.length < cfg.minBaseline) continue;
    const z = robustZ(rets[i]!.r, base);
    if (z !== null && Math.abs(z) >= cfg.zThreshold) {
      out.push({ t: rets[i]!.t, metric: "return", value: rets[i]!.r, z, baselineSize: base.length });
    }
  }
  const lv = candles.map((c) => ({ t: c.t, x: Math.log1p(Math.max(0, c.v)) }));
  for (let i = 0; i < lv.length; i++) {
    const base = lv.slice(Math.max(0, i - cfg.baselineWindow), i).map((x) => x.x);
    if (base.length < cfg.minBaseline) continue;
    const z = robustZ(lv[i]!.x, base);
    if (z !== null && z >= cfg.zThreshold) {
      out.push({ t: lv[i]!.t, metric: "volume", value: candles[i]!.v, z, baselineSize: base.length });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

export interface CusumResult {
  /** Index into the input series of the first alarm, or -1. */
  alarmIndex: number;
  direction: "up" | "down" | null;
  /** Index where the cumulative sum last left zero before the alarm (estimated change onset). */
  onsetIndex: number;
}

/**
 * Two-sided tabular CUSUM on standardized values.
 * S+_t = max(0, S+_{t-1} + z_t - k),  S-_t = max(0, S-_{t-1} - z_t - k); alarm when either exceeds h.
 */
export function cusum(z: number[], k = 0.5, h = 5): CusumResult {
  let sp = 0;
  let sn = 0;
  let onP = 0;
  let onN = 0;
  for (let i = 0; i < z.length; i++) {
    const x = z[i]!;
    const nsp = Math.max(0, sp + x - k);
    const nsn = Math.max(0, sn - x - k);
    if (sp === 0 && nsp > 0) onP = i;
    if (sn === 0 && nsn > 0) onN = i;
    sp = nsp;
    sn = nsn;
    if (sp > h) return { alarmIndex: i, direction: "up", onsetIndex: onP };
    if (sn > h) return { alarmIndex: i, direction: "down", onsetIndex: onN };
  }
  return { alarmIndex: -1, direction: null, onsetIndex: -1 };
}

/** Herfindahl-Hirschman index on non-negative weights, in [1/n, 1]. Returns NaN for empty or all-zero input. */
export function hhi(weights: number[]): number {
  const w = weights.filter((x) => x > 0);
  const total = w.reduce((a, b) => a + b, 0);
  if (total <= 0) return NaN;
  return w.reduce((a, x) => a + (x / total) ** 2, 0);
}

/** Shannon entropy of the weight distribution normalised to [0,1] by ln(n). 1 = perfectly even. */
export function normalizedEntropy(weights: number[]): number {
  const w = weights.filter((x) => x > 0);
  const total = w.reduce((a, b) => a + b, 0);
  if (w.length < 2 || total <= 0) return w.length === 1 ? 0 : NaN;
  const h = -w.reduce((a, x) => a + (x / total) * Math.log(x / total), 0);
  return h / Math.log(w.length);
}

/** Share of total held by the largest n weights. */
export function topShare(weights: number[], n: number): number {
  const total = weights.reduce((a, b) => a + Math.max(0, b), 0);
  if (total <= 0) return NaN;
  const top = [...weights].sort((a, b) => b - a).slice(0, n).reduce((a, b) => a + Math.max(0, b), 0);
  return top / total;
}

/** Cumulative log return between the closes at or before t0 and t1. Null if not covered. */
export function cumulativeReturn(candles: Candle[], t0: number, t1: number): number | null {
  const before = (t: number) => {
    let best: Candle | undefined;
    for (const c of candles) if (c.t <= t) best = c;
    return best;
  };
  const a = before(t0);
  const b = before(t1);
  if (!a || !b || a.c <= 0 || b.c <= 0 || b.t <= a.t) return null;
  return Math.log(b.c / a.c);
}
