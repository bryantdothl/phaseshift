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
} as const;

export const METHOD_VERSION = "hypotheses-v1";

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

function rationale(status: HypothesisStatus, checks: HypothesisCheck[]): string {
  const s = checks.filter((c) => c.outcome === "supports").length;
  const k = checks.filter((c) => c.outcome === "contradicts").length;
  const m = checks.filter((c) => c.outcome === "missing").length;
  const tail = m ? ` ${m} check(s) could not run for lack of data.` : "";
  switch (status) {
    case "SUPPORTED":
      return `${s} check(s) are consistent with this explanation and none contradict it. Consistency is not proof of cause.${tail}`;
    case "CONTRADICTED":
      return `${k} check(s) contradict this explanation and none support it.${tail}`;
    case "INCONCLUSIVE":
      return `Evidence points both ways: ${s} supporting and ${k} contradicting check(s).${tail}`;
    default:
      return `No check could be evaluated with the data available.${tail}`;
  }
}

function result(id: string, title: string, statement: string, checks: HypothesisCheck[]): HypothesisResult {
  const status = decide(checks);
  return { id, title, statement, status, checks, rationale: rationale(status, checks) };
}

function liquidityHypothesis(f: Findings): HypothesisResult {
  const checks: HypothesisCheck[] = [];
  const T = THRESHOLDS;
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
  return result(
    "H-LIQ",
    f.direction === "down" ? "Liquidity withdrawal" : "Liquidity injection",
    f.direction === "down"
      ? "Liquidity providers withdrew a material share of the pool around the drop, thinning the book and amplifying price impact."
      : "A material liquidity addition accompanied the rise.",
    checks,
  );
}

function concentratedFlow(f: Findings): HypothesisResult {
  const T = THRESHOLDS;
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

function marketWide(f: Findings): HypothesisResult {
  const T = THRESHOLDS;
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
    } else {
      checks.push({ id: "H-MKT-1", description: `SOL moved ${retPct(b)}: not flat, not large enough to explain the move`, outcome: "missing", observationIds: [f.benchmarkReturn.obsId] });
    }
  }
  return result("H-MKT", "Market-wide move", "The token moved with a broad Solana market move rather than for a token-specific reason.", checks);
}

function venueLocal(f: Findings): HypothesisResult {
  const T = THRESHOLDS;
  const checks: HypothesisCheck[] = [];
  if (!f.secondaryReturn) {
    checks.push({ id: "H-VEN-1", description: "Comparison with another pool of the same token", outcome: "missing", observationIds: [], wouldChangeIf: "A second pool with usable liquidity exists" });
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

function broadParticipation(f: Findings): HypothesisResult {
  const T = THRESHOLDS;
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

export function evaluateHypotheses(f: Findings): HypothesisResult[] {
  return [liquidityHypothesis(f), concentratedFlow(f), marketWide(f), venueLocal(f), broadParticipation(f)];
}
