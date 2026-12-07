import type { InvestigationReport, Observation } from "./types";

/**
 * Data-state labels required by the product brief. Every displayed value gets exactly one.
 *  LIVE              retrieved during this run, and the data describes the last hour
 *  HISTORICAL        retrieved during this run, but describes an earlier time (replay, or older than 1 h)
 *  CACHED            shown from an archived case; the values are as retrieved at the time stated
 *  UNAVAILABLE       a source could not provide this item (a recorded data gap)
 *  INSUFFICIENT_DATA used for explanations that could not be tested (hypothesis status)
 *  SIMULATED         never produced by the product; only synthetic test fixtures carry it
 */
export type DataLabel = "LIVE" | "HISTORICAL" | "CACHED" | "UNAVAILABLE" | "INSUFFICIENT_DATA" | "SIMULATED";

const HOUR = 3600;

/** Unix seconds of the latest successful retrieval behind an observation (following derivations). */
export function retrievalTime(o: Observation, r: Pick<InvestigationReport, "calls" | "observations">, seen = new Set<string>()): number | null {
  if (seen.has(o.id)) return null;
  seen.add(o.id);
  const calls = new Map(r.calls.map((c) => [c.id, c]));
  const obs = new Map(r.observations.map((x) => [x.id, x]));
  let best: number | null = null;
  for (const id of o.sourceCallIds) {
    const t = calls.get(id)?.retrievedAt;
    if (t) best = Math.max(best ?? 0, Math.floor(Date.parse(t) / 1000));
  }
  for (const d of o.derivedFrom) {
    const x = obs.get(d);
    const t = x ? retrievalTime(x, r, seen) : null;
    if (t !== null) best = Math.max(best ?? 0, t);
  }
  return best;
}

export function dataLabel(o: Observation, r: Pick<InvestigationReport, "calls" | "observations" | "target">, opts: { archived?: boolean } = {}): DataLabel {
  if (o.kind === "data_gap") return "UNAVAILABLE";
  if (opts.archived) return "CACHED";
  if (r.target.replayAt !== undefined) return "HISTORICAL";
  const t = retrievalTime(o, r);
  if (t === null) return "LIVE"; // inferred purely from this run's other values
  return t - o.time.end > HOUR ? "HISTORICAL" : "LIVE";
}

/** One label for the whole report header. */
export function reportLabel(r: Pick<InvestigationReport, "target">, opts: { archived?: boolean } = {}): DataLabel {
  if (opts.archived) return "CACHED";
  return r.target.replayAt !== undefined ? "HISTORICAL" : "LIVE";
}
