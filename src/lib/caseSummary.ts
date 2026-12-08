import type { HypothesisResult, InvestigationReport, Observation } from "@/engine/types";

/**
 * Pure builders behind the "In plain words" panel: the move as three numbers and every check as a question.
 * Built only from the report's own observations and hypothesis checks, so archived cases read the same as live ones.
 */

export type SummaryRow = {
  key: string;
  question: string;
  found: string;
  obsId: string;
  link: { hypId: string; title: string; outcome: "supports" | "contradicts" | "missing" } | null;
};

export type MoveTile = { label: string; value: string; note: string; obsId: string; dir: "up" | "down" | "flat" };

export const ACTION: Record<string, string> = { NO_RED_FLAGS_FOUND: "allow", CAUTION: "review", INCOMPLETE: "review", RED_FLAGS: "block" };

export const HEADLINE: Record<string, string> = {
  NO_RED_FLAGS_FOUND: "No red flags in this move",
  CAUTION: "Look closer before trading this move",
  INCOMPLETE: "Not enough data for a clean answer",
  RED_FLAGS: "Red flags in this move",
};

const pctOf = (f: number, digits = 1) => `${(f * 100).toFixed(digits)}%`;
const signed = (s: string) => (s.startsWith("-") ? s.replace("-", "−") : `+${s}`);
const logPct = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? (Math.exp(v) - 1) * 100 : null);
const dirOf = (p: number | null): MoveTile["dir"] => (p === null || Math.abs(p) < 0.05 ? "flat" : p > 0 ? "up" : "down");
const hhmm = (s: number) => new Date(s * 1000).toISOString().slice(11, 16);
const day = (s: number) => new Date(s * 1000).toISOString().slice(0, 10);

/** The explanation whose check used this observation, with how that check came out. */
function linkFor(obsId: string, hyps: HypothesisResult[]): SummaryRow["link"] {
  let fallback: SummaryRow["link"] = null;
  for (const h of hyps) {
    for (const c of h.checks) {
      if (!c.observationIds.includes(obsId)) continue;
      const outcome = c.outcome === "supports" || c.outcome === "contradicts" ? c.outcome : "missing";
      const l = { hypId: h.id, title: h.title, outcome } as const;
      if (outcome !== "missing") return l;
      fallback ??= l;
    }
  }
  return fallback;
}

export function moveTiles(r: InvestigationReport): MoveTile[] {
  const tiles: MoveTile[] = [];
  const anom = r.observations.find((o) => o.kind === "price_anomaly");
  const ret = r.observations.find((o) => o.kind === "price_return" && o.time.origin === "window");
  const bench = r.observations.find((o) => o.kind === "benchmark_move");
  if (anom) {
    const move = /return (-?[\d.]+%)/.exec(anom.label)?.[1];
    const z = Number(/robust z (-?[\d.]+)/.exec(anom.label)?.[1]);
    if (move) {
      tiles.push({
        label: `Biggest 5-minute candle · ${hhmm(anom.time.start)} UTC`,
        value: signed(move),
        note: Number.isFinite(z) ? `${Math.abs(z).toFixed(1)} times the pool's usual 5-minute swing. 4 or more is flagged.` : "flagged as unusual for this pool",
        obsId: anom.id,
        dir: move.startsWith("-") ? "down" : "up",
      });
    }
  }
  if (ret) {
    const p = logPct(ret.value);
    if (p !== null) {
      tiles.push({
        label: "Whole investigation window",
        value: signed(p.toFixed(1)) + "%",
        note: r.window ? `${day(r.window.start)}, ${hhmm(r.window.start)} to ${hhmm(r.window.end)} UTC` : "",
        obsId: ret.id,
        dir: dirOf(p),
      });
    }
  }
  if (bench) {
    const p = logPct(bench.value);
    const pair = /benchmark \(([^)]+)\)/.exec(bench.label)?.[1] ?? "SOL";
    if (p !== null) {
      tiles.push({
        label: "SOL over the same window",
        value: signed(p.toFixed(2)) + "%",
        note: `${pair}, the market this pool trades against`,
        obsId: bench.id,
        dir: dirOf(p),
      });
    }
  }
  return tiles;
}

export function summaryRows(r: InvestigationReport): SummaryRow[] {
  const obs = r.observations;
  const rows: SummaryRow[] = [];
  const add = (key: string, question: string, o: Observation | undefined, found: (o: Observation) => string | null) => {
    if (!o) return;
    const f = found(o);
    if (f) rows.push({ key, question, found: f, obsId: o.id, link: linkFor(o.id, r.hypotheses) });
  };
  const num = (o: Observation) => (typeof o.value === "number" && Number.isFinite(o.value) ? o.value : null);

  add("conc", "Did a few wallets do most of the buying?", obs.find((o) => o.kind === "flow_concentration" && o.label.startsWith("Top-3")), (o) => {
    const v = num(o);
    const side = /of (buy|sell) volume/.exec(o.label)?.[1] ?? "buy";
    const n = obs.find((x) => x.kind === "flow_concentration" && /distinct (buyers|sellers)/.test(x.label));
    const who = n ? ` · ${n.label.replace(/^(\d+) distinct (\w+)$/, "$1 different $2 in total")}` : "";
    return v === null ? null : `The top 3 wallets made ${pctOf(v)} of the ${side} volume${who}`;
  });
  add("blocks", "Did wallets trade in the same blocks?", obs.find((o) => o.kind === "coordination" && o.label.includes("blocks shared")), (o) => {
    const m = /^([\d.]+%) of (buy|sell) volume in blocks shared by 2\+ wallets \((\d+) blocks?\)/.exec(o.label);
    return m ? `${m[1]} of the ${m[2]} volume landed in blocks where 2 or more wallets traded (${m[3]} blocks)` : o.label;
  });
  add("wash", "Was volume traded back and forth?", obs.find((o) => o.kind === "wash_activity"), (o) => {
    const m = /Round-trip volume ([\d.]+%) \((\d+) wallets/.exec(o.label);
    return m ? `${m[1]} of the volume came from wallets that bought and also sold (${m[2]} wallets did both)` : o.label;
  });
  add("funder", "Were the top buyers funded by the same wallet?", obs.find((o) => o.kind === "coordination" && o.label.includes("first funder")), (o) => {
    const share = /^(\d+) of (\d+) traced top (buy|sell) wallets share a first funder \(([^)]+)\)/.exec(o.label);
    if (share) return `${share[1]} of the ${share[2]} traced top wallets were first funded by the same wallet (${share[4]})`;
    const m = /^(\d+) of (\d+) top (buy|sell) wallets traced; (no shared first funder|.*)$/.exec(o.label);
    if (!m) return o.label;
    if (m[4] !== "no shared first funder") return `${m[1]} of ${m[2]} top wallets traced: ${m[4]}`;
    if (m[1] === "0") return `None of the ${m[2]} top wallets could be traced back to the wallets that first funded them`;
    if (m[1] === "1") return `Only 1 of the ${m[2]} top wallets could be traced back to its first funder, so a shared funder could not be checked`;
    return `The ${m[1]} traced top wallets (of ${m[2]}) were each first funded by a different wallet`;
  });
  add("fresh", "Were the top buyers brand-new wallets?", obs.find((o) => o.kind === "coordination" && o.label.includes("created within")), (o) => {
    const m = /^([\d.]+%) of (\d+) traced top (buy|sell) wallets were created within (\d+) days of the move/.exec(o.label);
    if (!m) return o.label;
    return m[2] === "1"
      ? `The 1 top wallet that could be traced was ${m[1] === "0%" ? "not " : ""}created within ${m[4]} days of the move`
      : `${m[1]} of the ${m[2]} traced top wallets were created within ${m[4]} days of the move`;
  });
  add("dev", "Did the developer sell or pull liquidity?", obs.find((o) => o.kind === "insider_activity" && o.label.startsWith("Developer")), (o) => o.label);
  add("pros", "Were seasoned traders buying?", obs.find((o) => o.kind === "insider_activity" && o.label.includes("top-profit")), (o) => {
    const m = /^([\d.]+%) of (buy|sell) volume from lifetime top-profit traders \((\d+) in list\)/.exec(o.label);
    return m ? `${m[1]} of the ${m[2]} volume came from the pool's list of ${m[3]} most profitable traders` : o.label;
  });
  add("liq", "Did liquidity change during the move?", obs.find((o) => o.kind === "liquidity_change" && o.label.startsWith("Liquidity removed")), (o) => {
    const m = /^Liquidity removed (\$[\d,.]+[KMB]?) \/ added (\$[\d,.]+[KMB]?) in window/.exec(o.label);
    if (!m) return o.label;
    return m[1] === "$0" && m[2] === "$0" ? "No liquidity was added or removed inside the window" : `${m[1]} removed and ${m[2]} added inside the window`;
  });
  add("cf", "Did liquidity changes make the move bigger?", obs.find((o) => o.kind === "counterfactual"), (o) => {
    const m = /net (buys|sells) of (\$[\d,.]+) move price (-?[\d.]+%) after LP changes vs (-?[\d.]+%) if liquidity had stayed/.exec(o.label);
    if (!m) return o.label;
    const same = m[3] === m[4];
    return same
      ? `Net ${m[1] === "buys" ? "buying" : "selling"} of ${m[2]} moves the price ${m[3]} on the pool's curve with or without the liquidity changes`
      : `Net ${m[1] === "buys" ? "buying" : "selling"} of ${m[2]} moves the price ${m[3]} with the liquidity changes and ${m[4]} without them`;
  });
  add("auth", "Can the issuer mint or freeze tokens?", obs.find((o) => o.kind === "token_security" && o.label.startsWith("On-chain mint")), (o) => {
    const t = o.label.replace(/^On-chain mint: /, "");
    if (/^mint authority revoked, freeze authority revoked$/i.test(t)) return "No. Mint and freeze authority are both revoked on-chain";
    return t.charAt(0).toUpperCase() + t.slice(1) + " on-chain";
  });
  add("launch", "How new is the token?", obs.find((o) => o.kind === "launch_context"), (o) => o.label);
  return rows;
}

/** Rewrites wording from cases archived before the engine's plural and reason fixes, so old and new cases read the same. */
export function tidyText(t: string): string {
  return t
    .replace(/^No risk-pattern explanation is supported by the evidence$/, "The evidence supports none of the risk patterns")
    .replace(/^(.+) is supported by the evidence$/, (_, x: string) => `The evidence supports ${x.toLowerCase()}`)
    .replace(/\b1 check\(s\) are consistent/g, "1 check is consistent")
    .replace(/\b1 check\(s\) contradict\b/g, "1 check contradicts")
    .replace(/\b1 check\(s\)/g, "1 check")
    .replace(/check\(s\)/g, "checks")
    .replace(/\b1 explanation status\(es\) change when thresholds move ±25%; treat those/, "1 explanation status changes when thresholds move ±25%; treat it")
    .replace(/status\(es\)/g, "statuses");
}
