import type { InvestigationReport } from "./types";

/**
 * A short note for X or Telegram, built only from the case: the move, the verdict, what the data supports
 * and rules out, and the case link as the source. Fits one post (X counts any link as 23 characters).
 */
const WORDS: Record<string, string> = {
  RED_FLAGS: "red flags (block)",
  CAUTION: "caution (review)",
  INCOMPLETE: "incomplete (review)",
  NO_RED_FLAGS_FOUND: "no red flags found (allow)",
};
const X_LINK = 23;
export const X_LIMIT = 280;

export function xLength(text: string): number {
  return text.replace(/https?:\/\/\S+/g, "x".repeat(X_LINK)).length;
}

export function shareNote(r: Pick<InvestigationReport, "target" | "observations" | "hypotheses" | "guard">, caseUrl: string): string {
  const name = r.target.symbol ? `$${r.target.symbol}` : "This Solana token";
  const anom = r.observations.find((o) => o.kind === "price_anomaly");
  const move = anom ? /return (-?[\d.]+%)/.exec(anom.label)?.[1] : undefined;
  const sup = r.hypotheses.filter((h) => h.status === "SUPPORTED").map((h) => h.title.toLowerCase());
  const con = r.hypotheses.filter((h) => h.status === "CONTRADICTED").map((h) => h.title.toLowerCase());
  const head = move ? `${name} moved ${move.startsWith("-") ? "" : "+"}${move} in 5 minutes${r.target.dex ? ` on ${r.target.dex}` : ""}.` : `${name}${r.target.dex ? ` on ${r.target.dex}` : ""}: no unusual 5-minute move right now.`;
  const verdict = `PHASESHIFT verdict: ${WORDS[r.guard.verdict] ?? r.guard.verdict}.`;
  const tail = `Evidence: ${caseUrl}\nData: CoinGecko API`;
  const lines = [head, verdict];
  const add = (label: string, items: string[]) => {
    for (let k = items.length; k > 0; k--) {
      const line = `${label}: ${items.slice(0, k).join(", ")}${k < items.length ? "…" : ""}.`;
      if (xLength([...lines, line, tail].join("\n")) <= X_LIMIT) {
        lines.push(line);
        return;
      }
    }
  };
  if (sup.length) add("Data supports", sup);
  if (con.length) add("Ruled out", con);
  return [...lines, tail].join("\n");
}
