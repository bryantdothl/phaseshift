import { describe, expect, it } from "vitest";
import { shareNote, xLength, X_LIMIT } from "@/engine/sharenote";
import type { HypothesisResult, Observation } from "@/engine/types";

const h = (title: string, status: HypothesisResult["status"]) => ({ id: title, title, statement: "", status, checks: [], rationale: "" }) as HypothesisResult;
const anom = { kind: "price_anomaly", label: "5m return 57.0% (robust z 26.8)" } as Observation;

describe("share note", () => {
  it("states the move, the verdict, supported and ruled-out causes, the case link and attribution within one X post", () => {
    const text = shareNote(
      {
        target: { input: "x", symbol: "CALLOOOR", dex: "pumpswap" },
        observations: [anom],
        hypotheses: [h("Inflated activity", "SUPPORTED"), h("Broad participation", "SUPPORTED"), h("Liquidity injection", "CONTRADICTED"), h("Market-wide move", "CONTRADICTED"), h("Insider or early-holder exit", "CONTRADICTED"), h("Concentrated wallet flow", "CONTRADICTED")],
        guard: { verdict: "CAUTION", reasons: [], evidence: [], rules: "" },
      },
      "https://phaseshift-2wnj.onrender.com/case/PS-MXDF0MI4SV0",
    );
    expect(text).toContain("$CALLOOOR moved +57.0% in 5 minutes on pumpswap.");
    expect(text).toContain("PHASESHIFT verdict: caution (review).");
    expect(text).toContain("Data supports: inflated activity, broad participation.");
    expect(text).toContain("Ruled out: liquidity injection");
    expect(text).toContain("Evidence: https://phaseshift-2wnj.onrender.com/case/PS-MXDF0MI4SV0");
    expect(text.endsWith("Data: CoinGecko API")).toBe(true);
    expect(xLength(text)).toBeLessThanOrEqual(X_LIMIT);
  });
  it("handles a case with no unusual move", () => {
    const text = shareNote({ target: { input: "x", symbol: "ABC" }, observations: [], hypotheses: [], guard: { verdict: "NO_RED_FLAGS_FOUND", reasons: [], evidence: [], rules: "" } }, "https://e.x/case/1");
    expect(text).toContain("no unusual 5-minute move right now");
    expect(text).toContain("no red flags found (allow)");
  });
});
