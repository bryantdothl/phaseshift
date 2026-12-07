/**
 * "What happened next": compares a pool's price and liquidity now with the values recorded
 * when the case was opened. It reports movement; it does not grade the verdict, because a
 * later move has many possible causes.
 */
export interface FollowUpInput {
  /** close of the last 5m candle at or before the end of the event window */
  priceAtWindowEnd: number | null;
  priceAtWindowEndTs: number | null;
  /** close of the latest 5m candle */
  priceNow: number | null;
  priceNowTs: number | null;
  /** pool reserve recorded in the case and now */
  liquidityThen: number | null;
  liquidityNow: number | null;
  /** case finished (ISO) and the current time (unix seconds) */
  finishedAt: string;
  nowSec: number;
}

export interface FollowUp {
  state: "ok" | "too_soon" | "no_data";
  hoursSinceCase: number;
  priceChangePct: number | null;
  liquidityChangePct: number | null;
  priceAtWindowEnd: number | null;
  priceNow: number | null;
  liquidityThen: number | null;
  liquidityNow: number | null;
  /** plain sentences for the UI */
  read: string[];
}

/** Below this age the comparison is noise. */
export const FOLLOWUP_MIN_MINUTES = 30;

const pct = (a: number, b: number) => (b / a - 1) * 100;
const fmtPct = (x: number) => `${x >= 0 ? "+" : ""}${x.toFixed(Math.abs(x) < 10 ? 1 : 0)}%`;
const fmtUsd = (x: number) => `$${x >= 1000 ? Math.round(x).toLocaleString("en-US") : x.toFixed(0)}`;

function age(hours: number): string {
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} minutes`;
  if (hours < 48) return `${Math.round(hours)} hours`;
  return `${Math.round(hours / 24)} days`;
}

export function computeFollowUp(i: FollowUpInput): FollowUp {
  const finished = Date.parse(i.finishedAt) / 1000;
  const hoursSinceCase = Number.isFinite(finished) ? Math.max(0, (i.nowSec - finished) / 3600) : 0;
  const base = {
    hoursSinceCase,
    priceAtWindowEnd: i.priceAtWindowEnd,
    priceNow: i.priceNow,
    liquidityThen: i.liquidityThen,
    liquidityNow: i.liquidityNow,
  };
  if (hoursSinceCase * 60 < FOLLOWUP_MIN_MINUTES) {
    return { ...base, state: "too_soon", priceChangePct: null, liquidityChangePct: null, read: [`The case is ${age(hoursSinceCase)} old. A comparison makes sense after ${FOLLOWUP_MIN_MINUTES} minutes.`] };
  }
  const priceOk = i.priceAtWindowEnd !== null && i.priceAtWindowEnd > 0 && i.priceNow !== null && i.priceNow > 0;
  const liqOk = i.liquidityThen !== null && i.liquidityThen > 0 && i.liquidityNow !== null && i.liquidityNow >= 0;
  const priceChangePct = priceOk ? pct(i.priceAtWindowEnd!, i.priceNow!) : null;
  const liquidityChangePct = liqOk ? pct(i.liquidityThen!, i.liquidityNow!) : null;
  if (priceChangePct === null && liquidityChangePct === null) {
    return { ...base, state: "no_data", priceChangePct, liquidityChangePct, read: ["CoinGecko returned no recent candles or reserve for this pool, so there is nothing to compare."] };
  }
  const read: string[] = [];
  if (priceChangePct !== null) {
    const stale = i.priceNowTs !== null && i.nowSec - i.priceNowTs > 6 * 3600;
    read.push(
      `Price is ${fmtPct(priceChangePct)} from where it stood when the event window closed` +
        (stale ? `; the pool has had no trade for ${age((i.nowSec - i.priceNowTs!) / 3600)}, so this is the last traded price.` : "."),
    );
  }
  if (liquidityChangePct !== null) {
    read.push(`Pool liquidity is ${fmtUsd(i.liquidityNow!)} against ${fmtUsd(i.liquidityThen!)} when the case was opened (${fmtPct(liquidityChangePct)}).`);
    if (liquidityChangePct <= -50) read.push("More than half of the pool's liquidity has left since the case. Large trades will now move the price much further.");
  }
  if (priceChangePct !== null && priceChangePct <= -50) read.push("The price has more than halved since the event window.");
  read.push(`Measured ${age(hoursSinceCase)} after the case. This shows what happened next; it does not prove the verdict right or wrong, because later moves have many causes.`);
  return { ...base, state: "ok", priceChangePct, liquidityChangePct, read };
}
