import { describe, expect, it } from "vitest";
import { evaluateHypotheses, type Findings } from "@/engine/hypotheses";

const m = (value: number, obsId = "O") => ({ value, obsId });
const byId = (f: Findings) => Object.fromEntries(evaluateHypotheses(f).map((h) => [h.id, h.status]));

describe("hypothesis statuses", () => {
  it("everything missing -> INSUFFICIENT_DATA, never SUPPORTED", () => {
    const s = byId({ direction: "down", primaryReturn: m(-0.4) });
    expect(Object.values(s).every((x) => x === "INSUFFICIENT_DATA")).toBe(true);
  });
  it("rug-like pattern: liquidity pulled first, few sellers, flat SOL", () => {
    const s = byId({
      direction: "down", primaryReturn: m(-0.7), liquidityRemovedFrac: m(0.6), liquidityAddedFrac: m(0), removalPrecedesMove: m(1),
      top3DirectionalShare: m(0.8), directionalHhi: m(0.5), directionalEntropy: m(0.3), directionalWallets: m(6), tradeCount: m(80),
      benchmarkReturn: m(0.002), secondaryReturn: m(-0.65), holderChange: m(-0.02),
    });
    expect(s["H-LIQ"]).toBe("SUPPORTED");
    expect(s["H-CON"]).toBe("SUPPORTED");
    expect(s["H-MKT"]).toBe("CONTRADICTED");
    expect(s["H-VEN"]).toBe("CONTRADICTED");
    expect(s["H-BRD"]).toBe("INCONCLUSIVE"); // concentration contradicts, holder decline is consistent with selling
  });
  it("broad selloff with SOL down", () => {
    const s = byId({
      direction: "down", primaryReturn: m(-0.15), liquidityRemovedFrac: m(0.01), liquidityAddedFrac: m(0), removalPrecedesMove: m(0),
      top3DirectionalShare: m(0.12), directionalHhi: m(0.03), directionalEntropy: m(0.9), directionalWallets: m(140), tradeCount: m(600),
      benchmarkReturn: m(Math.log(0.95)),
    });
    expect(s["H-LIQ"]).toBe("CONTRADICTED");
    expect(s["H-CON"]).toBe("CONTRADICTED");
    expect(s["H-MKT"]).toBe("SUPPORTED");
    expect(s["H-BRD"]).toBe("SUPPORTED");
    expect(s["H-VEN"]).toBe("INSUFFICIENT_DATA");
  });
});

describe("market-wide move against the benchmark", () => {
  it("SOL moving the opposite way contradicts a market-wide explanation", () => {
    const s = byId({ direction: "up", primaryReturn: m(Math.log(1.355)), benchmarkReturn: m(Math.log(1 - 0.0744)) });
    expect(s["H-MKT"]).toBe("CONTRADICTED");
  });
  it("SOL moving the same way but only part of the distance stays undecided", () => {
    const s = byId({ direction: "up", primaryReturn: m(Math.log(1.355)), benchmarkReturn: m(Math.log(1.02)) });
    expect(s["H-MKT"]).toBe("INSUFFICIENT_DATA");
  });
});
