import { describe, expect, it } from "vitest";
import { brief, prefilter, type RadarRow } from "../examples/new-pool-scout";

const row = (symbol: string, flags: string[] = []): RadarRow => ({
  pool: `${symbol}POOL`, symbol, name: `${symbol} / SOL`, dex: "pumpswap", ageHours: 5, liquidityUsd: 50_000,
  volume: { h24: 200_000 }, change: { h1: 12 }, flags: flags.map((code) => ({ code, label: code, why: `${code} reason` })),
});

describe("new-pool scout example", () => {
  it("drops thin pools before spending an investigation and caps the rest", () => {
    const { keep, dropped } = prefilter([row("A", ["THIN"]), row("B"), row("C", ["NEW"]), row("D")], 2);
    expect(keep.map((r) => r.symbol)).toEqual(["B", "C"]);
    expect(dropped.map((d) => d.row.symbol)).toEqual(["A"]);
  });
  it("writes a brief with the verdict, reasons, case link, drops and attribution", () => {
    const text = brief(
      "https://ps.example",
      [
        { row: row("B"), guard: { caseId: "PS-1", caseUrl: "https://ps.example/case/PS-1", verdict: "CAUTION", reasons: ["Inflated activity is supported by the evidence"], action: "review", target: {}, fill: null } },
        { row: row("C"), error: "guard HTTP 429" },
      ],
      [{ row: row("A"), why: "thin" }],
      new Date("2026-12-08T09:00:00Z"),
    );
    expect(text).toContain("REVIEW B (pumpswap, 5h old, liquidity $50.0k, 24h volume $200.0k): CAUTION");
    expect(text).toContain("https://ps.example/case/PS-1");
    expect(text).toContain("? C");
    expect(text).toContain("- A: thin");
    expect(text).toContain("Powered by CoinGecko API");
  });
});
