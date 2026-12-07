/**
 * Fill Check: is a swap quote worse than the market can explain?
 *
 * Inputs: CoinGecko's on-chain token price (best pool by liquidity and activity) and that token's total
 * pool reserve, plus the quote an agent is about to execute (effective USD price per token, side, optional size).
 *
 * adverse   = how much worse the quote is than the market price
 *             buy:  quote / market − 1        (paying more)
 *             sell: 1 − quote / market        (receiving less)
 * expected  = average-price impact a fee-less constant-product pool with quote-side depth H = reserve / 2
 *             would charge for a trade of sizeUsd:
 *             buy:  V / H
 *             sell: V / (H + V)
 * excess    = adverse − expected
 *
 * Only `excess` is judged, so ordinary price impact on a thin pool is not mistaken for a bad quote.
 * Deterministic; not a prediction or financial advice.
 */
export type FillVerdict = "PASS" | "FLAG" | "BLOCK" | "NO_MARKET" | "STALE_MARKET";

export interface FillInput {
  side: "buy" | "sell";
  quotePriceUsd: number;
  sizeUsd?: number;
  /** Excess deviation that blocks the trade, in percent. FLAG starts at half of it. */
  maxExcessPct?: number;
  /** A market price whose last trade is older than this is treated as stale. */
  maxStaleSec?: number;
}

export interface MarketPrice {
  priceUsd: number | null;
  reserveUsd: number | null;
  lastTradeTs: number | null;
}

export interface FillResult {
  verdict: FillVerdict;
  marketPriceUsd: number | null;
  quotePriceUsd: number;
  adversePct: number | null;
  expectedImpactPct: number | null;
  excessPct: number | null;
  thresholdPct: number;
  lastTradeAgeSec: number | null;
  reason: string;
}

export const FILL_DEFAULTS = { maxExcessPct: 3, maxStaleSec: 1800 } as const;

export function expectedImpact(side: "buy" | "sell", sizeUsd: number, reserveUsd: number): number | null {
  if (!(sizeUsd > 0) || !(reserveUsd > 0)) return null;
  const h = reserveUsd / 2;
  return side === "buy" ? sizeUsd / h : sizeUsd / (h + sizeUsd);
}

export function fillCheck(input: FillInput, market: MarketPrice, nowSec: number): FillResult {
  const threshold = input.maxExcessPct ?? FILL_DEFAULTS.maxExcessPct;
  const maxStale = input.maxStaleSec ?? FILL_DEFAULTS.maxStaleSec;
  const base = { marketPriceUsd: market.priceUsd, quotePriceUsd: input.quotePriceUsd, thresholdPct: threshold };
  const age = market.lastTradeTs !== null ? Math.max(0, nowSec - market.lastTradeTs) : null;
  if (!(input.quotePriceUsd > 0)) {
    return { ...base, verdict: "BLOCK", adversePct: null, expectedImpactPct: null, excessPct: null, lastTradeAgeSec: age, reason: "Quote price must be a positive number" };
  }
  if (market.priceUsd === null || !(market.priceUsd > 0)) {
    return { ...base, verdict: "NO_MARKET", adversePct: null, expectedImpactPct: null, excessPct: null, lastTradeAgeSec: age, reason: "CoinGecko has no on-chain price for this token" };
  }
  const ratio = input.quotePriceUsd / market.priceUsd;
  const adverse = input.side === "buy" ? ratio - 1 : 1 - ratio;
  const exp = input.sizeUsd !== undefined && market.reserveUsd !== null ? expectedImpact(input.side, input.sizeUsd, market.reserveUsd) : null;
  const excess = adverse - (exp ?? 0);
  const pct = (x: number) => Math.round(x * 10000) / 100;
  const out = { ...base, adversePct: pct(adverse), expectedImpactPct: exp === null ? null : pct(exp), excessPct: pct(excess), lastTradeAgeSec: age };
  if (age !== null && age > maxStale) {
    return { ...out, verdict: "STALE_MARKET", reason: `Market price is from a trade ${Math.round(age / 60)} min ago; compare against a fresher price` };
  }
  const expTxt = exp === null ? "no size given, so no impact allowance" : `the pool curve explains ${pct(exp)}%`;
  if (excess * 100 >= threshold) {
    return { ...out, verdict: "BLOCK", reason: `Quote is ${pct(adverse)}% worse than market; ${expTxt}; excess ${pct(excess)}% ≥ ${threshold}%` };
  }
  if (excess * 100 >= threshold / 2) {
    return { ...out, verdict: "FLAG", reason: `Quote is ${pct(adverse)}% worse than market; ${expTxt}; excess ${pct(excess)}% ≥ ${threshold / 2}%` };
  }
  if (adverse < 0) {
    return { ...out, verdict: "PASS", reason: `Quote is ${pct(-adverse)}% better than market for this side, so it costs nothing extra; a quote far better than market usually means a stale or mistaken price` };
  }
  return { ...out, verdict: "PASS", reason: `Quote is within ${threshold / 2}% of what the market and pool depth explain (${expTxt})` };
}

/** Combined decision an agent can act on: block if either check blocks; review if either is uncertain. */
export function tradeAction(guardVerdict: string | null, fill: FillVerdict | null): "allow" | "review" | "block" {
  if (guardVerdict === "RED_FLAGS" || fill === "BLOCK") return "block";
  if (guardVerdict === "CAUTION" || guardVerdict === "INCOMPLETE" || fill === "FLAG" || fill === "NO_MARKET" || fill === "STALE_MARKET") return "review";
  return "allow";
}
