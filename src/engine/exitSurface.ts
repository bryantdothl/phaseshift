/**
 * A fee-less, constant-product approximation of a hypothetical exit.
 *
 * The pool snapshot is total USD reserve. We approximate the quote-side reserve as half
 * of that value, then calculate average execution impact for a sell at the current mid price.
 * This is a sensitivity model, not a route quote: it omits fees, concentrated liquidity,
 * multi-pool routing, MEV, and reserve changes between the snapshot and execution.
 */
export interface ExitEstimate {
  quoteReserveUsd: number;
  estimatedProceedsUsd: number;
  modeledImpactPct: number;
}

export function estimateExit(totalReserveUsd: number, sellNotionalUsd: number): ExitEstimate | null {
  if (!Number.isFinite(totalReserveUsd) || totalReserveUsd <= 0) return null;
  if (!Number.isFinite(sellNotionalUsd) || sellNotionalUsd <= 0) return null;

  const quoteReserveUsd = totalReserveUsd / 2;
  const estimatedProceedsUsd = (quoteReserveUsd * sellNotionalUsd) / (quoteReserveUsd + sellNotionalUsd);
  const modeledImpactPct = (sellNotionalUsd / (quoteReserveUsd + sellNotionalUsd)) * 100;

  if (![quoteReserveUsd, estimatedProceedsUsd, modeledImpactPct].every(Number.isFinite)) return null;
  return { quoteReserveUsd, estimatedProceedsUsd, modeledImpactPct };
}

/** Maximum notional that reaches a chosen average-impact percentage in the same model. */
export function sellSizeAtImpact(totalReserveUsd: number, targetImpactPct: number): number | null {
  if (!Number.isFinite(totalReserveUsd) || totalReserveUsd <= 0) return null;
  if (!Number.isFinite(targetImpactPct) || targetImpactPct <= 0 || targetImpactPct >= 100) return null;

  const quoteReserveUsd = totalReserveUsd / 2;
  return (quoteReserveUsd * targetImpactPct) / (100 - targetImpactPct);
}
