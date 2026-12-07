import type { HypothesisResult, InvestigationReport } from "./types";

/**
 * Trade Guard: a deterministic pre-trade gate other agents can act on.
 * It does not predict price and is not advice. It turns the investigation's evidence into one of four
 * states with the exact reasons, so an automated trader can refuse to act on a token whose latest move
 * looks like a liquidity pull, insider exit or coordinated dump, or whose authorities are still live.
 */
export type GuardVerdict = "RED_FLAGS" | "CAUTION" | "NO_RED_FLAGS_FOUND" | "INCOMPLETE";

export interface GuardResult {
  verdict: GuardVerdict;
  reasons: string[];
  /** Hypothesis ids and observation ids behind each reason, for traceability. */
  evidence: string[];
  rules: string;
}

export const GUARD_RULES =
  "RED_FLAGS if on-chain mint or freeze authority is live, a Token-2022 extension lets the issuer take, freeze or block holders' tokens (permanent delegate, frozen default state, paused, non-transferable), or the liquidity explanation (H-LIQ: withdrawal on a drop, injection on a rise) is SUPPORTED together with Coordinated actors or Insider exit. " +
  "CAUTION if any of the liquidity explanation, Coordinated actors, Insider exit, Concentrated wallet flow or Inflated activity is SUPPORTED, or a Token-2022 extension changes transfers (fee, hook, pausable, closable mint). " +
  "INCOMPLETE if the investigation stopped early or could not test those explanations. When no unusual move is found, only the on-chain authority and extension checks run: NO_RED_FLAGS_FOUND then means they passed, INCOMPLETE that they could not be read. Otherwise NO_RED_FLAGS_FOUND.";

const RISKY = ["H-LIQ", "H-CRD", "H-INS", "H-CON", "H-WSH"] as const;

export function evaluateGuard(r: Pick<InvestigationReport, "hypotheses" | "observations" | "stopReason">): GuardResult {
  const h = new Map<string, HypothesisResult>(r.hypotheses.map((x) => [x.id, x]));
  const sup = (id: string) => h.get(id)?.status === "SUPPORTED";
  const reasons: string[] = [];
  const evidence: string[] = [];

  const chainAuth = r.observations.find((o) => o.kind === "token_security" && typeof o.value === "boolean");
  const authLive = chainAuth ? chainAuth.value === false : false;
  if (authLive && chainAuth) {
    reasons.push(`On-chain: ${chainAuth.label.replace("On-chain mint: ", "")}`);
    evidence.push(chainAuth.id);
  }
  const ext = r.observations.find((o) => o.kind === "token_extensions");
  const extList = ((ext?.details?.extensions as { severity: string; effect: string }[] | undefined) ?? []);
  const extRed = extList.filter((e) => e.severity === "red");
  if (ext && extRed.length) {
    for (const e of extRed) reasons.push(`On-chain: ${e.effect}`);
    evidence.push(ext.id);
  }
  const pull = sup("H-LIQ") && (sup("H-CRD") || sup("H-INS"));
  if (pull) {
    reasons.push(`${h.get("H-LIQ")?.title ?? "Liquidity change"} together with ${[sup("H-CRD") ? "coordinated actors" : "", sup("H-INS") ? "insider exit" : ""].filter(Boolean).join(" and ")}`);
    evidence.push("H-LIQ", ...(sup("H-CRD") ? ["H-CRD"] : []), ...(sup("H-INS") ? ["H-INS"] : []));
  }
  if (authLive || pull || extRed.length) return { verdict: "RED_FLAGS", reasons, evidence, rules: GUARD_RULES };

  const risky = RISKY.filter(sup);
  const extCaution = extList.filter((e) => e.severity === "caution");
  if (risky.length || extCaution.length) {
    for (const id of risky) {
      reasons.push(`${h.get(id)!.title} is supported by the evidence`);
      evidence.push(id);
    }
    if (ext && extCaution.length) {
      for (const e of extCaution) reasons.push(`On-chain: ${e.effect}`);
      evidence.push(ext.id);
    }
    return { verdict: "CAUTION", reasons, evidence, rules: GUARD_RULES };
  }

  if (r.stopReason === "no_anomaly") {
    const mintChecked = r.observations.some((o) => o.kind === "token_security" && typeof o.value === "boolean");
    if (!mintChecked) {
      reasons.push("No unusual move was detected, and the on-chain authority check could not be read");
      return { verdict: "INCOMPLETE", reasons, evidence, rules: GUARD_RULES };
    }
    reasons.push("No unusual move in the recent 5-minute history; on-chain mint and freeze authority are revoked and no risky Token-2022 extension is present");
    return { verdict: "NO_RED_FLAGS_FOUND", reasons, evidence, rules: GUARD_RULES };
  }
  const stoppedEarly = r.stopReason !== "evidence_sufficient";
  const untested = r.hypotheses.length > 0 && ["H-LIQ", "H-CRD", "H-INS"].every((id) => h.get(id)?.status === "INSUFFICIENT_DATA");
  if (stoppedEarly || untested) {
    reasons.push(stoppedEarly ? `Investigation stopped early (${r.stopReason.replaceAll("_", " ")})` : "Liquidity, coordination and insider explanations could not be tested with the available data");
    return { verdict: "INCOMPLETE", reasons, evidence, rules: GUARD_RULES };
  }
  reasons.push(r.hypotheses.length ? "No risk-pattern explanation is supported by the evidence" : "No unusual move was detected in the recent 5-minute history");
  return { verdict: "NO_RED_FLAGS_FOUND", reasons, evidence, rules: GUARD_RULES };
}
