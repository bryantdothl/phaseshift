import { dataLabel, reportLabel } from "./labels";
import type { InvestigationReport } from "./types";

const t = (s: number) => new Date(s * 1000).toISOString().replace("T", " ").slice(0, 19) + " UTC";

/** Human-readable report that keeps observations, calculations and interpretations separate. */
export function reportToMarkdown(r: InvestigationReport, baseUrl?: string, opts: { archived?: boolean } = {}): string {
  const L: string[] = [];
  L.push(`# PHASESHIFT case ${r.id}`, "");
  L.push(`- Data state: **${reportLabel(r, opts)}**${r.target.replayAt !== undefined ? ` (replay of ${t(r.target.replayAt)})` : ""}${opts.archived ? ": archived values as retrieved at the time below" : ""}`);
  L.push(`- Target: ${r.target.symbol ?? "unknown"} · token \`${r.target.token ?? "n/a"}\` · pool \`${r.target.pool ?? "n/a"}\`${r.target.dex ? ` (${r.target.dex})` : ""}`);
  if (r.window) L.push(`- Event window: ${t(r.window.start)} → ${t(r.window.end)}`);
  L.push(`- Investigated: ${r.startedAt} → ${r.finishedAt} · stopped: ${r.stopReason.replaceAll("_", " ")}`);
  if (r.fingerprint) L.push(`- Evidence fingerprint (SHA-256): \`${r.fingerprint}\``);
  if (baseUrl) L.push(`- Case link: ${baseUrl.replace(/\/$/, "")}/case/${r.id}`);
  L.push("", `## Trade Guard: ${r.guard.verdict.replaceAll("_", " ")}`, "", ...r.guard.reasons.map((x) => `- ${x}`), "", `_Rules: ${r.guard.rules}_`, "");
  if (r.brief.length) L.push("## Brief", "", ...r.brief, "");
  const stab = new Map(r.robustness?.byHypothesis.map((b) => [b.id, b.stable]) ?? []);
  L.push("## Explanations tested", "", r.robustness ? `Threshold sensitivity: ${r.robustness.stableCount} of ${r.hypotheses.length} statuses unchanged with every threshold ×${r.robustness.factors.join(" and ×")}.` : "", "", "| Explanation | Status | Robust to ±25% thresholds | Checks |", "|---|---|---|---|");
  for (const h of r.hypotheses) L.push(`| ${h.title} | ${h.status.replace("_", " ")} | ${stab.has(h.id) ? (stab.get(h.id) ? "yes" : "no") : "–"} | ${h.checks.map((c) => `${c.outcome === "supports" ? "+" : c.outcome === "contradicts" ? "−" : "?"} ${c.description} [${c.observationIds.join(", ")}]`).join("<br>")} |`);
  const sec = (title: string, basis: string) => {
    const rows = r.observations.filter((o) => o.basis === basis);
    if (!rows.length) return;
    L.push("", `## ${title}`, "", "| Id | Data | Observation | Value | Event time | Source / method |", "|---|---|---|---|---|---|");
    for (const o of rows) {
      const time = o.time.start === o.time.end ? t(o.time.start) : `${t(o.time.start)} → ${t(o.time.end)}`;
      const src = basis === "observed" ? o.sourceCallIds.join(", ") : `${o.method ?? ""} (from ${[...o.derivedFrom, ...o.sourceCallIds].join(", ")})`;
      L.push(`| ${o.id} | ${dataLabel(o, r, opts).replace("_", " ")} | ${o.label.replaceAll("|", "/")} | ${String(o.value)} ${o.unit ?? ""} | ${time} | ${src.replaceAll("|", "/")} |`);
    }
  };
  sec("Observations (read from sources)", "observed");
  sec("Calculations", "computed");
  sec("Interpretations (rule-based)", "inferred");
  if (r.context) {
    L.push("", "## CoinGecko Coin Insights around the move", "", "AI-written notes published by CoinGecko. Context only: the explanation tests and the Trade Guard do not use them.", "");
    if (!r.context.insights.length) L.push(`- None published for ${r.context.checked.map((c) => c.coinId).join(" or ")} in that period.`);
    for (const it of r.context.insights) {
      const t = Date.parse(it.postedAt) / 1000;
      const when = !r.window || !Number.isFinite(t) ? "" : t < r.window.start ? " · before the move" : t <= r.window.end ? " · during the move" : " · after the move";
      L.push(`- ${it.postedAt.slice(0, 16).replace("T", " ")} UTC${when} · ${it.coinId} · ${it.title} (${it.callId})`);
    }
  }
  L.push("", "## Data quality", "", ...r.quality.map((q) => `- **${q.status.toUpperCase()}** ${q.check}: ${q.detail}`));
  L.push("", "## Limitations", "", ...r.limitations.map((x) => `- ${x}`));
  L.push("", "## Call log", "", "| Id | Provider | Status | Endpoint | Purpose | Retrieved |", "|---|---|---|---|---|---|");
  for (const c of r.calls) L.push(`| ${c.id} | ${c.provider} | ${c.httpStatus ?? "ERR"} | \`${c.endpoint}\` | ${c.purpose} | ${c.retrievedAt ?? `failed: ${c.error}`} |`);
  L.push("", "Powered by CoinGecko API (https://www.coingecko.com/en/api/)", "");
  return L.join("\n");
}
