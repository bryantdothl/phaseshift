import { describe, expect, it } from "vitest";
import { closestCases, signatureOf, similarity } from "@/engine/memory";
import { reportToMarkdown } from "@/engine/markdown";
import type { HypothesisResult, InvestigationReport } from "@/engine/types";

const h = (id: string, status: HypothesisResult["status"]): HypothesisResult => ({ id, title: id, statement: "", status, checks: [], rationale: "" });

describe("case memory", () => {
  const a = signatureOf([h("A", "SUPPORTED"), h("B", "CONTRADICTED"), h("C", "SUPPORTED"), h("D", "INSUFFICIENT_DATA")], "down");
  it("agreement over decisive explanations, same direction only", () => {
    expect(similarity(a, a)).toBe(1);
    const b = signatureOf([h("A", "SUPPORTED"), h("B", "CONTRADICTED"), h("C", "CONTRADICTED")], "down");
    expect(similarity(a, b)).toBeCloseTo(2 / 3);
    expect(similarity(a, { ...a, direction: "up" })).toBeNull();
  });
  it("needs at least three decisive explanations", () => {
    const thin = signatureOf([h("A", "SUPPORTED")], "down");
    expect(similarity(thin, thin)).toBeNull();
  });
  it("returns closest archived cases above the threshold, excluding itself", () => {
    const r = closestCases(a, [
      { id: "X", createdAt: "", signature: a },
      { id: "SELF", createdAt: "", signature: a },
      { id: "Y", createdAt: "", signature: signatureOf([h("A", "CONTRADICTED"), h("B", "SUPPORTED"), h("C", "CONTRADICTED")], "down") },
    ], "SELF");
    expect(r.map((c) => c.id)).toEqual(["X"]);
  });
});

describe("markdown export", () => {
  it("separates observations, calculations and interpretations and includes the call log", () => {
    const r = {
      id: "PS-TEST", version: 1, target: { input: "x", symbol: "TST" }, window: { start: 0, end: 600 }, startedAt: "s", finishedAt: "f", stopReason: "evidence_sufficient",
      stages: [], calls: [{ id: "C1", provider: "coingecko", endpoint: "/onchain/x", purpose: "p", requestedAt: "", retrievedAt: "r", httpStatus: 200, latencyMs: 1, ok: true }],
      observations: [
        { id: "O1", kind: "pool_snapshot", basis: "observed", subject: "p", label: "liq", value: 5, time: { start: 0, end: 0, granularitySec: 0, origin: "snapshot" }, sourceCallIds: ["C1"], derivedFrom: [] },
        { id: "O2", kind: "price_return", basis: "computed", subject: "p", label: "ret", value: -0.1, time: { start: 0, end: 600, granularitySec: 600, origin: "window" }, sourceCallIds: [], derivedFrom: ["O1"], method: "ln" },
      ],
      entities: [], edges: [], timeline: [], hypotheses: [h("H-LIQ", "SUPPORTED")], quality: [], limitations: ["l"], summary: [], brief: ["b"],
      guard: { verdict: "CAUTION", reasons: ["r"], evidence: [], rules: "rules" }, attribution: "Data provided by CoinGecko",
    } as unknown as InvestigationReport;
    const md = reportToMarkdown(r, "https://x.app");
    expect(md).toContain("## Observations (read from sources)");
    expect(md).toContain("- Data state: **LIVE**");
    expect(reportToMarkdown(r, "https://x.app", { archived: true })).toContain("| O1 | CACHED |");
    expect(md).toContain("## Calculations");
    expect(md).toContain("| C1 | coingecko | 200 |");
    expect(md).toContain("https://x.app/case/PS-TEST");
    expect(md.trim().endsWith("Powered by CoinGecko API (https://www.coingecko.com/en/api/)")).toBe(true);
  });
});
