import { describe, expect, it } from "vitest";
import { evaluateGuard } from "@/engine/guard";
import type { HypothesisResult, Observation } from "@/engine/types";

const h = (id: string, status: HypothesisResult["status"]): HypothesisResult => ({ id, title: id, statement: "", status, checks: [], rationale: "" });
const all = (over: Record<string, HypothesisResult["status"]>) =>
  ["H-LIQ", "H-CON", "H-CRD", "H-INS", "H-MKT", "H-VEN", "H-BRD", "H-WSH"].map((id) => h(id, over[id] ?? "CONTRADICTED"));
const auth = (revoked: boolean): Observation => ({
  id: "O9", kind: "token_security", basis: "observed", subject: "m", label: `On-chain mint: mint authority ${revoked ? "revoked" : "set"}, freeze authority revoked`, value: revoked,
  time: { start: 0, end: 0, granularitySec: 0, origin: "snapshot" }, sourceCallIds: ["C1"], derivedFrom: [],
});

describe("trade guard", () => {
  it("RED_FLAGS for a liquidity pull with insider exit", () => {
    const g = evaluateGuard({ hypotheses: all({ "H-LIQ": "SUPPORTED", "H-INS": "SUPPORTED" }), observations: [auth(true)], stopReason: "evidence_sufficient" });
    expect(g.verdict).toBe("RED_FLAGS");
    expect(g.evidence).toEqual(["H-LIQ", "H-INS"]);
  });
  it("RED_FLAGS when mint authority is live on-chain, regardless of hypotheses", () => {
    expect(evaluateGuard({ hypotheses: all({}), observations: [auth(false)], stopReason: "evidence_sufficient" }).verdict).toBe("RED_FLAGS");
  });
  it("CAUTION for a single risk pattern", () => {
    const g = evaluateGuard({ hypotheses: all({ "H-WSH": "SUPPORTED" }), observations: [auth(true)], stopReason: "evidence_sufficient" });
    expect(g.verdict).toBe("CAUTION");
  });
  it("INCOMPLETE when it stopped early or could not test the risk patterns", () => {
    expect(evaluateGuard({ hypotheses: [], observations: [], stopReason: "call_budget_exhausted" }).verdict).toBe("INCOMPLETE");
    expect(evaluateGuard({ hypotheses: all({ "H-LIQ": "INSUFFICIENT_DATA", "H-CRD": "INSUFFICIENT_DATA", "H-INS": "INSUFFICIENT_DATA" }), observations: [], stopReason: "evidence_sufficient" }).verdict).toBe("INCOMPLETE");
  });
  it("NO_RED_FLAGS_FOUND when risk patterns were tested and contradicted", () => {
    expect(evaluateGuard({ hypotheses: all({ "H-MKT": "SUPPORTED" }), observations: [auth(true)], stopReason: "evidence_sufficient" }).verdict).toBe("NO_RED_FLAGS_FOUND");
  });
});

describe("trade guard: Token-2022 extensions", () => {
  const ext = (severity: string, effect: string): Observation => ({
    id: "O7", kind: "token_extensions", basis: "observed", subject: "m", label: effect, value: severity,
    time: { start: 0, end: 0, granularitySec: 0, origin: "snapshot" }, sourceCallIds: ["C1"], derivedFrom: [], details: { extensions: [{ name: "x", severity, effect }] },
  });
  it("a permanent delegate is a red flag even when every hypothesis is clean", () => {
    const g = evaluateGuard({ hypotheses: all({}), observations: [auth(true), ext("red", "Permanent delegate can transfer or burn tokens from any holder")], stopReason: "evidence_sufficient" });
    expect(g.verdict).toBe("RED_FLAGS");
    expect(g.evidence).toContain("O7");
  });
  it("a transfer fee is a caution", () => {
    expect(evaluateGuard({ hypotheses: all({}), observations: [auth(true), ext("caution", "Every transfer pays a 5.00% fee")], stopReason: "evidence_sufficient" }).verdict).toBe("CAUTION");
  });
  it("no unusual move: answers from the on-chain safety checks, never blind", () => {
    expect(evaluateGuard({ hypotheses: [], observations: [auth(true)], stopReason: "no_anomaly" }).verdict).toBe("NO_RED_FLAGS_FOUND");
    expect(evaluateGuard({ hypotheses: [], observations: [auth(false)], stopReason: "no_anomaly" }).verdict).toBe("RED_FLAGS");
    expect(evaluateGuard({ hypotheses: [], observations: [], stopReason: "no_anomaly" }).verdict).toBe("INCOMPLETE");
    expect(evaluateGuard({ hypotheses: [], observations: [auth(true), ext("caution", "Every transfer pays a 5.00% fee")], stopReason: "no_anomaly" }).verdict).toBe("CAUTION");
  });
});
