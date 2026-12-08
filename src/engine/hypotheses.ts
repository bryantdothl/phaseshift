import type { HypothesisCheck, HypothesisResult, HypothesisStatus } from "./types";

/**
 * Findings the agent measured for the event window. Each numeric finding carries the
 * observation id that holds it, so every hypothesis check is traceable.
 * A field is undefined when the data needed for it was not available.
 */
export interface Measured {
  value: number;
  obsId: string;
}

export interface Findings {
  direction: "up" | "down";
  /** Primary pool cumulative log return over the event window. */
  primaryReturn: Measured;
  /** Liquidity removed in [onset - lead, event end] as a fraction of the pre-event reserve estimate. */
  liquidityRemovedFrac?: Measured;
  /** Liquidity added in the same window, as a fraction. */
  liquidityAddedFrac?: Measured;
  /** True when at least one removal strictly precedes the anomaly candle. */
  removalPrecedesMove?: Measured;
  /** Reason liquidity data is missing, if it is. */
  liquidityGapObsId?: string;
  /** Share of directional volume (sells on a drop, buys on a rise) from the top 3 wallets. */
  top3DirectionalShare?: Measured;
  /** HHI of directional volume by wallet. */
  directionalHhi?: Measured;
  /** Normalised entropy of directional volume by wallet. */
  directionalEntropy?: Measured;
  /** Distinct wallets trading in the event direction. */
  directionalWallets?: Measured;
  /** Total trades seen in the window. */
  tradeCount?: Measured;
  /** SOL benchmark cumulative log return over the same window. */
  benchmarkReturn?: Measured;
  /** Secondary pool of the same token, cumulative log return over the window. */
  secondaryReturn?: Measured;
  /** Relative holder-count change across the window (fraction). */
  holderChange?: Measured;
  /** Constant-product model: how many times larger the move was with liquidity removed vs kept. */
  lpAmplification?: Measured;
  /** Share of directional volume executed in blocks shared by 2+ different wallets. */
  sameBlockShare?: Measured;
  /** Largest group of top directional wallets sharing a first funder (count of wallets). */
  commonFunderWallets?: Measured;
  /** How many top directional wallets had complete funding ancestry. */
  originsKnown?: Measured;
  /** Share of top directional wallets first seen within 7 days of the event. */
  freshWalletShare?: Measured;
  /** 1 if the token's developer wallet sold or removed liquidity in the window, 0 if it was checked and did not. */
  developerActed?: Measured;
  /** Share of directional volume from wallets that are among the token's lifetime top traders by realized profit. */
  insiderShare?: Measured;
  /** Share of directional volume from wallets that are among the token's current top 40 holders (pool accounts excluded). */
  topHolderShare?: Measured;
  /** Share of window volume that is buy/sell round trips by the same wallet. */
  roundTripShare?: Measured;
}

/** Documented thresholds. Changing one changes the method version in the report. */
export const THRESHOLDS = {
  liquidityMaterialFrac: 0.2,
  liquidityNegligibleFrac: 0.02,
  concentratedTop3: 0.5,
  concentratedHhi: 0.25,
  dispersedTop3: 0.25,
  dispersedMinWallets: 30,
  broadMinWallets: 50,
  broadMinEntropy: 0.7,
  minTradesForFlow: 10,
  benchmarkMaterial: Math.log(1.03),
  benchmarkFlat: Math.log(1.01),
  venueConfinedRatio: 1 / 3,
  venueSharedRatio: 2 / 3,
  holderMaterial: 0.01,
  lpAmplificationMaterial: 1.5,
  lpAmplificationNegligible: 1.1,
  sameBlockMaterial: 0.3,
  sameBlockNegligible: 0.05,
  commonFunderMin: 2,
  freshMaterial: 0.5,
  insiderMaterial: 0.3,
  washMaterial: 0.3,
  washNegligible: 0.05,
} as const;

export type Thresholds = { -readonly [K in keyof typeof THRESHOLDS]: number };

export const METHOD_VERSION = "hypotheses-v3";

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const retPct = (lr: number) => `${((Math.exp(lr) - 1) * 100).toFixed(1)}%`;

function decide(checks: HypothesisCheck[]): HypothesisStatus {
  const s = checks.filter((c) => c.outcome === "supports").length;
  const k = checks.filter((c) => c.outcome === "contradicts").length;
  if (s === 0 && k === 0) return "INSUFFICIENT_DATA";
  if (s > 0 && k > 0) return "INCONCLUSIVE";
  if (k > 0) return "CONTRADICTED";
  return "SUPPORTED";
}

const checks_ = (n: number) => `${n} ${n === 1 ? "check" : "checks"}`;

function rationale(status: HypothesisStatus, checks: HypothesisCheck[]): string {
  const s = checks.filter((c) => c.outcome === "supports").length;
  const k = checks.filter((c) => c.outcome === "contradicts").length;
  const m = checks.filter((c) => c.outcome === "missing").length;
  const tail = m ? ` ${checks_(m)} could not run for lack of data.` : "";
  switch (status) {
    case "SUPPORTED":
      return `${checks_(s)} ${s === 1 ? "is" : "are"} consistent with this explanation and none contradict it. Consistency is not proof of cause.${tail}`;
    case "CONTRADICTED":
      return `${checks_(k)} ${k === 1 ? "contradicts" : "contradict"} this explanation and none support it.${tail}`;
    case "INCONCLUSIVE":
      return `Evidence points both ways: ${s} supporting and ${checks_(k).replace(/^\d+ /, `${k} contradicting `)}.${tail}`;
    default:
      return `No check could be evaluated with the data available.${tail}`;
  }
}

function result(id: string, title: string, statement: string, checks: HypothesisCheck[]): HypothesisResult {
  const status = decide(checks);
  return { id, title, statement, status, checks, rationale: rationale(status, checks) };
}

function liquidityHypothesis(f: Findings, T: Thresholds): HypothesisResult {
  const checks: HypothesisCheck[] = [];
  const flowKey = f.direction === "down" ? f.liquidityRemovedFrac : f.liquidityAddedFrac;
  const verb = f.direction === "down" ? "removed" : "added";
  if (!flowKey) {
    checks.push({
      id: "H-LIQ-1",
      description: "Size of liquidity change around the move",
      outcome: "missing",
      observationIds: f.liquidityGapObsId ? [f.liquidityGapObsId] : [],
      wouldChangeIf: "Liquidity events become available for this pool's DEX",
    });
  } else if (flowKey.value >= T.liquidityMaterialFrac) {
    checks.push({
      id: "H-LIQ-1",
      description: `${pct(flowKey.value)} of pre-event liquidity was ${verb} in the window (threshold ${pct(T.liquidityMaterialFrac)})`,
      outcome: "supports",
      observationIds: [flowKey.obsId],
    });
  } else if (flowKey.value < T.liquidityNegligibleFrac) {
    checks.push({
      id: "H-LIQ-1",
      description: `Only ${pct(flowKey.value)} of pre-event liquidity was ${verb} in the window (below ${pct(T.liquidityNegligibleFrac)})`,
      outcome: "contradicts",
      observationIds: [flowKey.obsId],
      wouldChangeIf: "Removals larger than the threshold appear just outside the analysed window",
    });
  } else {
    checks.push({
      id: "H-LIQ-1",
      description: `${pct(flowKey.value)} of liquidity ${verb}: between negligible and material thresholds`,
      outcome: "missing",
      observationIds: [flowKey.obsId],
      wouldChangeIf: "A finer reserve history to size the change precisely",
    });
  }
  if (f.direction === "down" && f.removalPrecedesMove) {
    checks.push({
      id: "H-LIQ-2",
      description: f.removalPrecedesMove.value
        ? "A liquidity removal has a block timestamp strictly before the anomalous candle opened"
        : "No liquidity removal is strictly earlier than the anomalous candle",
      outcome: f.removalPrecedesMove.value ? "supports" : "contradicts",
      observationIds: [f.removalPrecedesMove.obsId],
      wouldChangeIf: "Ordering changes only with finer candles; block timestamps are exact to the second",
    });
  }
  if (f.lpAmplification) {
    const a = f.lpAmplification.value;
    checks.push({
      id: "H-LIQ-3",
      description:
        a >= T.lpAmplificationMaterial
          ? `Constant-product model: the same net flow moves price ${a.toFixed(2)}× further with the removed liquidity gone`
          : a < T.lpAmplificationNegligible
            ? `Constant-product model: the liquidity change barely alters the modelled move (${a.toFixed(2)}×)`
            : `Constant-product model: the liquidity change amplifies the modelled move ${a.toFixed(2)}×, below the ${T.lpAmplificationMaterial}× threshold`,
      outcome: a >= T.lpAmplificationMaterial ? "supports" : a < T.lpAmplificationNegligible ? "contradicts" : "missing",
      observationIds: [f.lpAmplification.obsId],
      wouldChangeIf: "The pool is not constant-product (e.g. concentrated liquidity), which the model assumes",
    });
  }
  return result(
    "H-LIQ",
    f.direction === "down" ? "Liquidity withdrawal" : "Liquidity injection",
    f.direction === "down"
      ? "Liquidity providers withdrew a material share of the pool around the drop, thinning the book and amplifying price impact."
      : "A material liquidity addition accompanied the rise.",
    checks,
  );
}

function concentratedFlow(f: Findings, T: Thresholds): HypothesisResult {
  const checks: HypothesisCheck[] = [];
  const side = f.direction === "down" ? "sell" : "buy";
  if (!f.tradeCount || f.tradeCount.value < T.minTradesForFlow || !f.top3DirectionalShare || !f.directionalHhi) {
    checks.push({
      id: "H-CON-1",
      description: `Wallet concentration of ${side} volume`,
      outcome: "missing",
      observationIds: f.tradeCount ? [f.tradeCount.obsId] : [],
      wouldChangeIf: `At least ${T.minTradesForFlow} trades are retrieved for the window`,
    });
  } else {
    const top = f.top3DirectionalShare.value;
    const h = f.directionalHhi.value;
    if (top >= T.concentratedTop3 && h >= T.concentratedHhi) {
      checks.push({
        id: "H-CON-1",
        description: `Top 3 wallets made ${pct(top)} of ${side} volume (HHI ${h.toFixed(2)})`,
        outcome: "supports",
        observationIds: [f.top3DirectionalShare.obsId, f.directionalHhi.obsId],
      });
    } else if (top < T.dispersedTop3) {
      checks.push({
        id: "H-CON-1",
        description: `Top 3 wallets made only ${pct(top)} of ${side} volume`,
        outcome: "contradicts",
        observationIds: [f.top3DirectionalShare.obsId],
        wouldChangeIf: "The wallets are shown to be controlled by one entity (not established here)",
      });
    } else {
      checks.push({
        id: "H-CON-1",
        description: `Top 3 wallets made ${pct(top)} of ${side} volume: between dispersed and concentrated thresholds`,
        outcome: "missing",
        observationIds: [f.top3DirectionalShare.obsId],
      });
    }
    if (f.directionalWallets && f.directionalWallets.value >= T.dispersedMinWallets && top < T.concentratedTop3) {
      checks.push({
        id: "H-CON-2",
        description: `${f.directionalWallets.value} distinct wallets traded on the ${side} side`,
        outcome: "contradicts",
        observationIds: [f.directionalWallets.obsId],
      });
    }
  }
  return result(
    "H-CON",
    "Concentrated wallet flow",
    `A small number of wallets supplied most of the ${side} volume that moved the price.`,
    checks,
  );
}

function marketWide(f: Findings, T: Thresholds): HypothesisResult {
  const checks: HypothesisCheck[] = [];
  if (!f.benchmarkReturn) {
    checks.push({ id: "H-MKT-1", description: "SOL benchmark move over the same window", outcome: "missing", observationIds: [], wouldChangeIf: "Benchmark pool data is retrieved" });
  } else {
    const b = f.benchmarkReturn.value;
    const sameSign = Math.sign(b) === Math.sign(f.primaryReturn.value);
    if (sameSign && Math.abs(b) >= T.benchmarkMaterial) {
      checks.push({ id: "H-MKT-1", description: `SOL moved ${retPct(b)} in the same direction over the window`, outcome: "supports", observationIds: [f.benchmarkReturn.obsId, f.primaryReturn.obsId] });
    } else if (Math.abs(b) < T.benchmarkFlat) {
      checks.push({ id: "H-MKT-1", description: `SOL moved only ${retPct(b)} while the pool moved ${retPct(f.primaryReturn.value)}`, outcome: "contradicts", observationIds: [f.benchmarkReturn.obsId, f.primaryReturn.obsId] });
    } else if (!sameSign) {
      checks.push({ id: "H-MKT-1", description: `SOL moved ${retPct(b)}, the opposite way to the pool (${retPct(f.primaryReturn.value)})`, outcome: "contradicts", observationIds: [f.benchmarkReturn.obsId, f.primaryReturn.obsId] });
    } else {
      checks.push({ id: "H-MKT-1", description: `SOL moved ${retPct(b)}: not flat, not large enough to explain the move`, outcome: "missing", observationIds: [f.benchmarkReturn.obsId] });
    }
  }
  return result("H-MKT", "Market-wide move", "The token moved with a broad Solana market move rather than for a token-specific reason.", checks);
}

function venueLocal(f: Findings, T: Thresholds): HypothesisResult {
  const checks: HypothesisCheck[] = [];
  if (!f.secondaryReturn) {
    checks.push({ id: "H-VEN-1", description: "Comparison with another pool of the same token", outcome: "missing", observationIds: [], wouldChangeIf: "Another pool of the token has trades and candles covering the window" });
  } else {
    const p = f.primaryReturn.value;
    const s = f.secondaryReturn.value;
    const ratio = p === 0 ? 0 : s / p;
    if (ratio < T.venueConfinedRatio) {
      checks.push({ id: "H-VEN-1", description: `The second pool moved ${retPct(s)} versus ${retPct(p)} in the primary pool`, outcome: "supports", observationIds: [f.secondaryReturn.obsId, f.primaryReturn.obsId] });
    } else if (ratio >= T.venueSharedRatio) {
      checks.push({ id: "H-VEN-1", description: `The second pool moved ${retPct(s)}, tracking the primary pool (${retPct(p)})`, outcome: "contradicts", observationIds: [f.secondaryReturn.obsId, f.primaryReturn.obsId] });
    } else {
      checks.push({ id: "H-VEN-1", description: `The second pool moved part of the way (${retPct(s)} vs ${retPct(p)})`, outcome: "missing", observationIds: [f.secondaryReturn.obsId] });
    }
  }
  return result("H-VEN", "Single-venue dislocation", "The move was confined to one pool and did not carry across the token's other venues.", checks);
}

function broadParticipation(f: Findings, T: Thresholds): HypothesisResult {
  const checks: HypothesisCheck[] = [];
  const side = f.direction === "down" ? "sellers" : "buyers";
  if (!f.directionalWallets || !f.top3DirectionalShare || !f.directionalEntropy || (f.tradeCount?.value ?? 0) < T.minTradesForFlow) {
    checks.push({ id: "H-BRD-1", description: `Breadth of ${side}`, outcome: "missing", observationIds: f.tradeCount ? [f.tradeCount.obsId] : [] });
  } else if (f.directionalWallets.value >= T.broadMinWallets && f.top3DirectionalShare.value < T.dispersedTop3 && f.directionalEntropy.value >= T.broadMinEntropy) {
    checks.push({
      id: "H-BRD-1",
      description: `${f.directionalWallets.value} ${side}, top 3 at ${pct(f.top3DirectionalShare.value)}, entropy ${f.directionalEntropy.value.toFixed(2)}`,
      outcome: "supports",
      observationIds: [f.directionalWallets.obsId, f.top3DirectionalShare.obsId, f.directionalEntropy.obsId],
    });
  } else if (f.top3DirectionalShare.value >= T.concentratedTop3) {
    checks.push({ id: "H-BRD-1", description: `Top 3 ${side} account for ${pct(f.top3DirectionalShare.value)} of volume`, outcome: "contradicts", observationIds: [f.top3DirectionalShare.obsId] });
  } else {
    checks.push({ id: "H-BRD-1", description: `${f.directionalWallets.value} ${side}: breadth is moderate`, outcome: "missing", observationIds: [f.directionalWallets.obsId] });
  }
  if (f.holderChange) {
    const expectUp = f.direction === "up";
    const hc = f.holderChange.value;
    if (Math.abs(hc) >= T.holderMaterial) {
      const consistent = expectUp ? hc > 0 : hc < 0;
      checks.push({
        id: "H-BRD-2",
        description: `Holder count changed ${pct(hc)} across the window`,
        outcome: consistent ? "supports" : "contradicts",
        observationIds: [f.holderChange.obsId],
      });
    }
  }
  return result(
    "H-BRD",
    "Broad participation",
    `Many independent ${side} acted at once, consistent with an organic shift in demand rather than a single actor.`,
    checks,
  );
}

function coordinated(f: Findings, T: Thresholds): HypothesisResult {
  const checks: HypothesisCheck[] = [];
  const side = f.direction === "down" ? "sell" : "buy";
  if (f.sameBlockShare) {
    const v = f.sameBlockShare.value;
    checks.push(
      v >= T.sameBlockMaterial
        ? { id: "H-CRD-1", description: `${pct(v)} of ${side} volume landed in blocks shared by different wallets`, outcome: "supports", observationIds: [f.sameBlockShare.obsId], wouldChangeIf: "Funding ancestry shows the wallets are unrelated (busy slots can mix independent traders)" }
        : v < T.sameBlockNegligible
          ? { id: "H-CRD-1", description: `Only ${pct(v)} of ${side} volume shared a block with another wallet`, outcome: "contradicts", observationIds: [f.sameBlockShare.obsId] }
          : { id: "H-CRD-1", description: `${pct(v)} of ${side} volume in shared blocks: weak on its own`, outcome: "missing", observationIds: [f.sameBlockShare.obsId] },
    );
  } else {
    checks.push({ id: "H-CRD-1", description: "Block-level synchronization", outcome: "missing", observationIds: [], wouldChangeIf: "Trades with block numbers are retrieved" });
  }
  if (f.commonFunderWallets && f.originsKnown && f.originsKnown.value >= 2) {
    const c = f.commonFunderWallets.value;
    checks.push(
      c >= T.commonFunderMin
        ? { id: "H-CRD-2", description: `${c} of the top ${side} wallets were first funded by the same address`, outcome: "supports", observationIds: [f.commonFunderWallets.obsId] }
        : { id: "H-CRD-2", description: `${f.originsKnown.value} top ${side} wallets traced; no shared first funder`, outcome: "contradicts", observationIds: [f.commonFunderWallets.obsId], wouldChangeIf: "Funding passes through intermediate wallets (only one hop is traced)" },
    );
  } else {
    checks.push({ id: "H-CRD-2", description: "Shared funding source", outcome: "missing", observationIds: f.originsKnown ? [f.originsKnown.obsId] : [], wouldChangeIf: "Wallet histories are short enough to trace (≤ 1000 signatures)" });
  }
  if (f.freshWalletShare) {
    const v = f.freshWalletShare.value;
    if (v >= T.freshMaterial) checks.push({ id: "H-CRD-3", description: `${pct(v)} of traced top ${side} wallets were created within 7 days of the event`, outcome: "supports", observationIds: [f.freshWalletShare.obsId] });
  }
  return result("H-CRD", "Coordinated actors", `Several wallets that look independent acted as one: synchronized ${side}s, shared funding or freshly created wallets.`, checks);
}

function insiderExit(f: Findings, T: Thresholds): HypothesisResult {
  const checks: HypothesisCheck[] = [];
  if (f.developerActed) {
    checks.push(
      f.developerActed.value
        ? { id: "H-INS-1", description: "The token's developer wallet sold or removed liquidity inside the window", outcome: "supports", observationIds: [f.developerActed.obsId] }
        : { id: "H-INS-1", description: "The developer wallet did not trade or move liquidity in the window", outcome: "contradicts", observationIds: [f.developerActed.obsId], wouldChangeIf: "The developer acts through other wallets (see Coordinated actors)" },
    );
  } else {
    checks.push({ id: "H-INS-1", description: "Developer wallet activity", outcome: "missing", observationIds: [], wouldChangeIf: "CoinGecko identifies a developer address for this token" });
  }
  if (f.insiderShare) {
    const v = f.insiderShare.value;
    checks.push(
      v >= T.insiderMaterial
        ? { id: "H-INS-2", description: `${pct(v)} of ${f.direction === "down" ? "sell" : "buy"} volume came from the token's lifetime top-profit traders`, outcome: "supports", observationIds: [f.insiderShare.obsId] }
        : { id: "H-INS-2", description: `Lifetime top-profit traders made only ${pct(v)} of the moving volume`, outcome: v < 0.05 ? "contradicts" : "missing", observationIds: [f.insiderShare.obsId] },
    );
  }
  if (f.topHolderShare) {
    const v = f.topHolderShare.value;
    const verb = f.direction === "down" ? "sell" : "buy";
    checks.push(
      v >= T.insiderMaterial
        ? { id: "H-INS-3", description: `${pct(v)} of ${verb} volume came from wallets that are among the token's largest current holders`, outcome: "supports", observationIds: [f.topHolderShare.obsId] }
        : {
            id: "H-INS-3",
            description: `The token's largest current holders made only ${pct(v)} of the ${verb} volume`,
            outcome: v < 0.05 ? "contradicts" : "missing",
            observationIds: [f.topHolderShare.obsId],
            wouldChangeIf: "Large holders sold their whole position, so they no longer appear among current top holders",
          },
    );
  }
  return result("H-INS", "Insider or early-holder exit", "People with an information or cost advantage (the developer, early profitable holders) were the ones moving the price.", checks);
}

function washActivity(f: Findings, T: Thresholds): HypothesisResult {
  const checks: HypothesisCheck[] = [];
  if (!f.roundTripShare || (f.tradeCount?.value ?? 0) < T.minTradesForFlow) {
    checks.push({ id: "H-WSH-1", description: "Same-wallet buy/sell round trips", outcome: "missing", observationIds: f.roundTripShare ? [f.roundTripShare.obsId] : [] });
  } else {
    const v = f.roundTripShare.value;
    checks.push(
      v >= T.washMaterial
        ? { id: "H-WSH-1", description: `${pct(v)} of window volume was wallets buying and selling the same amount`, outcome: "supports", observationIds: [f.roundTripShare.obsId], wouldChangeIf: "The wallets are disclosed market makers" }
        : v < T.washNegligible
          ? { id: "H-WSH-1", description: `Round trips were only ${pct(v)} of window volume`, outcome: "contradicts", observationIds: [f.roundTripShare.obsId] }
          : { id: "H-WSH-1", description: `Round trips were ${pct(v)} of window volume`, outcome: "missing", observationIds: [f.roundTripShare.obsId] },
    );
  }
  return result("H-WSH", "Inflated activity", "Part of the volume around the move was the same wallets trading back and forth, making activity look larger than real demand.", checks);
}

export function evaluateHypotheses(f: Findings, T: Thresholds = THRESHOLDS): HypothesisResult[] {
  return [liquidityHypothesis(f, T), concentratedFlow(f, T), coordinated(f, T), insiderExit(f, T), marketWide(f, T), venueLocal(f, T), broadParticipation(f, T), washActivity(f, T)];
}

/** Every threshold multiplied by k (counts rounded to whole numbers, minimum 1). */
export function scaledThresholds(k: number): Thresholds {
  const out = {} as Thresholds;
  for (const [key, v] of Object.entries(THRESHOLDS) as [keyof Thresholds, number][]) {
    out[key] = key === "minTradesForFlow" || key === "dispersedMinWallets" || key === "broadMinWallets" || key === "commonFunderMin" ? Math.max(1, Math.round(v * k)) : v * k;
  }
  return out;
}

export interface SensitivityResult {
  factors: number[];
  /** Per hypothesis: status at each factor (same order as `factors`) and whether all agree with the default. */
  byHypothesis: { id: string; statuses: HypothesisResult["status"][]; stable: boolean }[];
  stableCount: number;
}

/**
 * Robustness check: re-evaluates every explanation with all thresholds scaled by each factor
 * (default ×0.75 and ×1.25) on the same measured evidence. No new data is fetched.
 * An explanation is "stable" when its status is identical at the default and at every factor.
 */
export function sensitivity(f: Findings, base: HypothesisResult[], factors = [0.75, 1.25]): SensitivityResult {
  const runs = factors.map((k) => evaluateHypotheses(f, scaledThresholds(k)));
  const byHypothesis = base.map((h, i) => {
    const statuses = runs.map((r) => r[i]!.status);
    return { id: h.id, statuses, stable: statuses.every((s) => s === h.status) };
  });
  return { factors, byHypothesis, stableCount: byHypothesis.filter((b) => b.stable).length };
}
