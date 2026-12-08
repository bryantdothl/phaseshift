import type { HypothesisResult } from "./types";

/**
 * Case memory: compares a new case with archived ones by their evidence pattern.
 * Signature = status of each hypothesis (+1 supported, −1 contradicted, 0 otherwise) plus move direction.
 * Similarity = share of hypotheses where both cases reached the same decisive status (±1),
 * among hypotheses that were decisive in at least one of the two. No learned weights.
 */
export type Signature = { direction: "up" | "down" | null; h: Record<string, -1 | 0 | 1> };

export function signatureOf(hyps: HypothesisResult[], direction: "up" | "down" | null): Signature {
  const h: Signature["h"] = {};
  for (const x of hyps) h[x.id] = x.status === "SUPPORTED" ? 1 : x.status === "CONTRADICTED" ? -1 : 0;
  return { direction, h };
}

export function similarity(a: Signature, b: Signature): number | null {
  if (!a.direction || a.direction !== b.direction) return null;
  const ids = new Set([...Object.keys(a.h), ...Object.keys(b.h)]);
  let decisive = 0;
  let agree = 0;
  for (const id of ids) {
    const x = a.h[id] ?? 0;
    const y = b.h[id] ?? 0;
    if (x === 0 && y === 0) continue;
    decisive++;
    if (x === y) agree++;
  }
  return decisive >= 3 ? agree / decisive : null;
}

export interface RelatedCase {
  id: string;
  symbol?: string;
  similarity: number;
  guard?: string;
  createdAt: string;
  /** Set when a case page is served: false once the archive no longer holds this case. */
  stored?: boolean;
}

export function closestCases(
  sig: Signature,
  archive: { id: string; symbol?: string; guard?: string; createdAt: string; signature?: Signature }[],
  selfId: string,
  min = 0.75,
  k = 3,
): RelatedCase[] {
  const out: RelatedCase[] = [];
  for (const c of archive) {
    if (c.id === selfId || !c.signature) continue;
    const s = similarity(sig, c.signature);
    if (s !== null && s >= min) out.push({ id: c.id, symbol: c.symbol, guard: c.guard, createdAt: c.createdAt, similarity: s });
  }
  return out.sort((a, b) => b.similarity - a.similarity).slice(0, k);
}
