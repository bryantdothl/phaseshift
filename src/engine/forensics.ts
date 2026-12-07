// Forensic measures over the event window. Pure functions; each is unit-tested in tests/forensics.test.ts.
import type { LiquidityEvent, Trade } from "./ports";

/* ---------------------------------------------------------------- same-block coordination */

export interface BlockCluster {
  block: number;
  wallets: string[];
  volumeUsd: number;
  txs: string[];
}

/**
 * Groups trades on one side by block. A block where two or more DIFFERENT wallets traded the same
 * direction is a synchronized cluster. On its own this is weak evidence (busy launches put unrelated
 * wallets in one slot); it is combined with funding ancestry before any coordination claim.
 */
export function sameBlockClusters(trades: Trade[], side: "buy" | "sell"): { clusters: BlockCluster[]; clusteredShare: number; totalUsd: number } {
  const bySlot = new Map<number, Trade[]>();
  let total = 0;
  for (const t of trades) {
    if (t.kind !== side) continue;
    total += t.volumeUsd;
    if (t.block == null) continue;
    const arr = bySlot.get(t.block) ?? [];
    arr.push(t);
    bySlot.set(t.block, arr);
  }
  const clusters: BlockCluster[] = [];
  for (const [block, ts] of bySlot) {
    const wallets = [...new Set(ts.map((t) => t.wallet))];
    if (wallets.length >= 2) {
      clusters.push({ block, wallets, volumeUsd: ts.reduce((a, t) => a + t.volumeUsd, 0), txs: ts.map((t) => t.txHash) });
    }
  }
  clusters.sort((a, b) => b.volumeUsd - a.volumeUsd);
  const clustered = clusters.reduce((a, c) => a + c.volumeUsd, 0);
  return { clusters, clusteredShare: total > 0 ? clustered / total : 0, totalUsd: total };
}

/** Liquidity removals that share a block with a sell, or were made by a wallet that also sold in the window. */
export function atomicExits(lp: LiquidityEvent[], trades: Trade[]): { sameBlock: LiquidityEvent[]; sameWallet: LiquidityEvent[] } {
  const sellBlocks = new Set(trades.filter((t) => t.kind === "sell" && t.block != null).map((t) => t.block));
  const sellers = new Set(trades.filter((t) => t.kind === "sell").map((t) => t.wallet));
  const removes = lp.filter((e) => e.kind === "remove");
  return {
    sameBlock: removes.filter((e) => e.block != null && sellBlocks.has(e.block)),
    sameWallet: removes.filter((e) => sellers.has(e.wallet)),
  };
}

/* ---------------------------------------------------------------- wash-like round trips */

/**
 * Round-trip share: for each wallet, matched volume = min(bought, sold) in the window.
 * share = Σ 2·matched / total traded volume. A wallet that buys and sells the same amount adds
 * activity without changing its position, the footprint of wash trading or of market-making bots.
 */
export function roundTripShare(trades: Trade[]): { share: number; wallets: number; totalUsd: number } {
  const by = new Map<string, { b: number; s: number }>();
  let total = 0;
  for (const t of trades) {
    const w = by.get(t.wallet) ?? { b: 0, s: 0 };
    if (t.kind === "buy") w.b += t.volumeUsd;
    else w.s += t.volumeUsd;
    by.set(t.wallet, w);
    total += t.volumeUsd;
  }
  let matched = 0;
  let wallets = 0;
  for (const w of by.values()) {
    const m = Math.min(w.b, w.s);
    if (m > 0) {
      matched += 2 * m;
      wallets++;
    }
  }
  return { share: total > 0 ? matched / total : 0, wallets, totalUsd: total };
}

/* ---------------------------------------------------------------- arrival dynamics */

/**
 * Goh–Barabási burstiness of inter-arrival times: B = (σ − μ) / (σ + μ) ∈ [−1, 1].
 * B ≈ 0 for a Poisson process, → 1 for bursty (clustered) arrivals, → −1 for regular arrivals.
 * Returns null with fewer than 3 events.
 */
export function burstiness(timestamps: number[]): number | null {
  const ts = [...timestamps].sort((a, b) => a - b);
  if (ts.length < 3) return null;
  const gaps: number[] = [];
  for (let i = 1; i < ts.length; i++) gaps.push(ts[i]! - ts[i - 1]!);
  const mu = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  const sd = Math.sqrt(gaps.reduce((a, g) => a + (g - mu) ** 2, 0) / gaps.length);
  if (sd + mu === 0) return null;
  return (sd - mu) / (sd + mu);
}

/**
 * Follow-on ratio: of the directional volume after the first large trade (≥ the 90th percentile
 * trade), how much came from wallets that had not traded before it. High values describe a crowd
 * reacting to an initial shock rather than the initial actor continuing.
 */
export function followOn(trades: Trade[], side: "buy" | "sell"): { firstShockTs: number | null; newWalletShare: number | null; newWallets: number } {
  const dir = trades.filter((t) => t.kind === side).sort((a, b) => a.ts - b.ts);
  if (dir.length < 5) return { firstShockTs: null, newWalletShare: null, newWallets: 0 };
  const sizes = dir.map((t) => t.volumeUsd).sort((a, b) => a - b);
  const p90 = sizes[Math.floor(0.9 * (sizes.length - 1))]!;
  const shock = dir.find((t) => t.volumeUsd >= p90)!;
  const before = new Set(trades.filter((t) => t.ts < shock.ts || t.txHash === shock.txHash).map((t) => t.wallet));
  const after = dir.filter((t) => t.ts > shock.ts || (t.ts === shock.ts && t.txHash !== shock.txHash));
  const tot = after.reduce((a, t) => a + t.volumeUsd, 0);
  const fresh = after.filter((t) => !before.has(t.wallet));
  const freshUsd = fresh.reduce((a, t) => a + t.volumeUsd, 0);
  return { firstShockTs: shock.ts, newWalletShare: tot > 0 ? freshUsd / tot : null, newWallets: new Set(fresh.map((t) => t.wallet)).size };
}

/* ---------------------------------------------------------------- constant-product counterfactual */

/**
 * Price ratio after a net sell of V USD into a constant-product pool whose quote side holds H USD
 * (half of total reserve), fee-less: the quote leaves the pool, so price_after/price_before = ((H − V')/H)²
 * where V' is the quote paid out. Solving x·y = k for a sell of base worth V at the pre-trade price:
 *   base reserve value B = H, new base value B + V, price ratio = (H / (H + V))².
 * For a net buy of V: ratio = ((H + V) / H)².
 */
export function cpPriceRatio(halfReserveUsd: number, netFlowUsd: number, side: "buy" | "sell"): number | null {
  if (!(halfReserveUsd > 0) || !(netFlowUsd >= 0)) return null;
  return side === "sell" ? (halfReserveUsd / (halfReserveUsd + netFlowUsd)) ** 2 : ((halfReserveUsd + netFlowUsd) / halfReserveUsd) ** 2;
}

export interface Counterfactual {
  netFlowUsd: number;
  modelReturnWithLp: number; // log return predicted if the removed liquidity had stayed
  modelReturnActual: number; // log return predicted with liquidity after removals
  amplification: number | null; // modelReturnActual / modelReturnWithLp
  explainedShare: number | null; // modelReturnActual / observed log return
}

/**
 * Counterfactual for a drop (or rise): replays the window's net directional flow through a
 * constant-product pool twice, once with the estimated pre-event reserve and once with that reserve
 * minus the liquidity removed. Both are model values (labelled as such), not observations.
 */
export function constantProductCounterfactual(
  preReserveUsd: number,
  removedUsd: number,
  addedUsd: number,
  netFlowUsd: number,
  side: "buy" | "sell",
  observedLogReturn: number,
): Counterfactual | null {
  if (!(preReserveUsd > 0) || netFlowUsd <= 0) return null;
  const withLp = cpPriceRatio(preReserveUsd / 2, netFlowUsd, side);
  const after = Math.max(1, preReserveUsd - removedUsd + addedUsd);
  const actual = cpPriceRatio(after / 2, netFlowUsd, side);
  if (withLp === null || actual === null) return null;
  const a = Math.log(actual);
  const w = Math.log(withLp);
  return {
    netFlowUsd,
    modelReturnWithLp: w,
    modelReturnActual: a,
    amplification: w !== 0 ? a / w : null,
    explainedShare: observedLogReturn !== 0 ? a / observedLogReturn : null,
  };
}

/** Net directional flow: sells − buys on a drop, buys − sells on a rise (never negative). */
export function netDirectionalFlow(trades: Trade[], side: "buy" | "sell"): number {
  let s = 0;
  for (const t of trades) s += t.kind === side ? t.volumeUsd : -t.volumeUsd;
  return Math.max(0, s);
}

/* ---------------------------------------------------------------- funding ancestry */

export interface WalletOrigin {
  wallet: string;
  funder: string | null;
  firstSeen: number | null; // unix seconds of the oldest signature found
  complete: boolean; // false when the wallet has more history than the bounded scan covers
}

/** Groups wallets whose first SOL came from the same funder. Only complete origins are used. */
export function commonFunders(origins: WalletOrigin[]): { funder: string; wallets: string[] }[] {
  const by = new Map<string, string[]>();
  for (const o of origins) {
    if (!o.complete || !o.funder) continue;
    by.set(o.funder, [...(by.get(o.funder) ?? []), o.wallet]);
  }
  return [...by.entries()].filter(([, w]) => w.length >= 2).map(([funder, wallets]) => ({ funder, wallets }));
}

/** Share of wallets (with a known first-seen time) created within `days` before the reference time. */
export function freshWalletShare(origins: WalletOrigin[], refTs: number, days = 7): { share: number | null; known: number } {
  const known = origins.filter((o) => o.complete && o.firstSeen !== null);
  if (known.length === 0) return { share: null, known: 0 };
  const fresh = known.filter((o) => refTs - (o.firstSeen as number) <= days * 86400);
  return { share: fresh.length / known.length, known: known.length };
}
