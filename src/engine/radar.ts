import type { PoolSummary } from "./ports";

/**
 * Market radar: turns one CoinGecko megafilter snapshot into rows a person can read at a glance.
 * Every flag is a plain fact computed from the snapshot; none of them is a buy or sell signal.
 */
export type Board = "moving" | "volume" | "new" | "just";

export interface RadarFlag {
  code: "SPIKE" | "NEW" | "THIN" | "ONE_SIDED" | "CHURN" | "FEW_TRADERS";
  label: string;
  why: string;
}

export interface RadarRow {
  pool: string;
  name: string;
  symbol: string;
  token: string | null;
  dex: string | null;
  priceUsd: number | null;
  change: { m5: number | null; h1: number | null; h6: number | null; h24: number | null };
  volume: { h1: number | null; h24: number | null };
  liquidityUsd: number | null;
  fdvUsd: number | null;
  ageHours: number | null;
  trades1h: { buys: number; sells: number } | null;
  traders24h: { buyers: number; sellers: number } | null;
  /** 24h volume divided by liquidity */
  turnover: number | null;
  /** price move of a $1,000 buy on a fee-less constant-product pool with this liquidity (model) */
  impact1kPct: number | null;
  flags: RadarFlag[];
  /** when PHASESHIFT first saw this pool on the Just launched feed */
  firstSeenAt?: string | null;
}

export const IMPACT_SIZE_USD = 1000;

/** Fee-less constant product: quote-side reserve H = liquidity/2, a buy of V moves price by ((H+V)/H)^2 - 1. */
export function impactPct(liquidityUsd: number | null, sizeUsd = IMPACT_SIZE_USD): number | null {
  if (liquidityUsd === null || liquidityUsd <= 0) return null;
  const h = liquidityUsd / 2;
  return (((h + sizeUsd) / h) ** 2 - 1) * 100;
}

const usd = (x: number) => (x >= 1e6 ? `$${(x / 1e6).toFixed(1)}M` : x >= 1e3 ? `$${(x / 1e3).toFixed(0)}k` : `$${x.toFixed(0)}`);

export function toRadarRow(p: PoolSummary, nowMs: number): RadarRow {
  const symbol = (p.name.split("/")[0] ?? p.name).trim() || p.name;
  const ageHours = p.createdAt ? Math.max(0, (nowMs - Date.parse(p.createdAt)) / 3_600_000) : null;
  const liq = p.reserveUsd;
  const v24 = p.volumeUsd.h24 ?? null;
  const turnover = liq && liq > 0 && v24 !== null ? v24 / liq : null;
  const impact = impactPct(liq);
  const t1 = p.tx1h ? { buys: p.tx1h.buys, sells: p.tx1h.sells } : null;
  const flags: RadarFlag[] = [];
  const m5 = p.priceChangePct.m5 ?? null;
  if (m5 !== null && Math.abs(m5) >= 10) flags.push({ code: "SPIKE", label: `${m5 > 0 ? "+" : ""}${m5.toFixed(0)}% in 5m`, why: "The price moved 10% or more in the last five minutes." });
  if (ageHours !== null && ageHours < 24) flags.push({ code: "NEW", label: ageHours < 1 ? `${Math.max(1, Math.round(ageHours * 60))}m old` : `${Math.floor(ageHours)}h old`, why: "The pool was created less than 24 hours ago, so it has little history to compare against." });
  if (impact !== null && impact >= 5) flags.push({ code: "THIN", label: impact > 1000 ? "$1k moves >1000%" : `$1k moves ${impact.toFixed(0)}%`, why: `Only ${usd(liq!)} of liquidity: a $1,000 buy would move the price ${impact > 1000 ? "more than 1,000%" : `about ${impact.toFixed(0)}%`} (constant-product model, before fees).` });
  if (t1 && t1.buys + t1.sells >= 20) {
    const share = t1.buys / (t1.buys + t1.sells);
    if (share >= 0.8 || share <= 0.2)
      flags.push({ code: "ONE_SIDED", label: `${Math.round(share * 100)}% buys 1h`, why: `In the last hour ${Math.round(share * 100)}% of ${t1.buys + t1.sells} trades were buys: the flow is one-sided.` });
  }
  if (turnover !== null && turnover >= 10) flags.push({ code: "CHURN", label: `vol ${turnover.toFixed(0)}× liquidity`, why: "24h volume is ten times the pool's liquidity or more. That can be real demand or the same money trading back and forth; an investigation measures round-trip volume." });
  const traders = p.tx24h ? { buyers: p.tx24h.buyers, sellers: p.tx24h.sellers } : null;
  if (traders && v24 !== null && v24 >= 50_000 && traders.buyers + traders.sellers > 0 && traders.buyers + traders.sellers < 100)
    flags.push({ code: "FEW_TRADERS", label: `${traders.buyers + traders.sellers} traders`, why: `${usd(v24)} of 24h volume came from fewer than 100 distinct wallets.` });
  return {
    pool: p.address,
    name: p.name,
    symbol,
    token: p.baseTokenAddress,
    dex: p.dexId,
    priceUsd: p.priceUsd ?? null,
    change: { m5, h1: p.priceChangePct.h1 ?? null, h6: p.priceChangePct.h6 ?? null, h24: p.priceChangePct.h24 ?? null },
    volume: { h1: p.volumeUsd.h1 ?? null, h24: v24 },
    liquidityUsd: liq,
    fdvUsd: p.fdvUsd,
    ageHours,
    trades1h: t1,
    traders24h: traders,
    turnover,
    impact1kPct: impact,
    flags,
  };
}
