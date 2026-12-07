import { describe, expect, it } from "vitest";
import { dataLabel, reportLabel, retrievalTime } from "@/engine/labels";
import type { InvestigationReport, Observation, SourceCall } from "@/engine/types";

const call = (id: string, retrievedAt: string): SourceCall => ({ id, provider: "coingecko", endpoint: "/x", purpose: "", requestedAt: "", retrievedAt, httpStatus: 200, latencyMs: 1, ok: true });
const obs = (id: string, end: number, extra: Partial<Observation> = {}): Observation => ({
  id, kind: "price_candle", basis: "observed", subject: "p", label: id, value: 1, time: { start: end - 299, end, granularitySec: 299, origin: "candle_open" }, sourceCallIds: ["C1"], derivedFrom: [], ...extra,
});
const NOW_ISO = "2026-12-07T12:00:00Z";
const NOW = Date.parse(NOW_ISO) / 1000;

describe("data-state labels", () => {
  const base = { calls: [call("C1", NOW_ISO)], target: { input: "x" } } as Pick<InvestigationReport, "calls" | "observations" | "target">;
  it("LIVE for recent data retrieved in this run, HISTORICAL for data older than an hour", () => {
    const recent = obs("O1", NOW - 600);
    const old = obs("O2", NOW - 5 * 3600);
    const r = { ...base, observations: [recent, old] };
    expect(dataLabel(recent, r)).toBe("LIVE");
    expect(dataLabel(old, r)).toBe("HISTORICAL");
  });
  it("computed values inherit retrieval time through their derivation", () => {
    const src = obs("O1", NOW - 600);
    const comp = obs("O2", NOW - 600, { basis: "computed", sourceCallIds: [], derivedFrom: ["O1"], method: "m" });
    expect(retrievalTime(comp, { ...base, observations: [src, comp] })).toBe(NOW);
  });
  it("UNAVAILABLE for data gaps, CACHED for archived cases, HISTORICAL for replays", () => {
    const gap = obs("G", NOW, { kind: "data_gap", basis: "inferred", sourceCallIds: [], method: "x" });
    const r = { ...base, observations: [gap] };
    expect(dataLabel(gap, r)).toBe("UNAVAILABLE");
    expect(dataLabel(obs("O1", NOW), { ...r, observations: [obs("O1", NOW)] }, { archived: true })).toBe("CACHED");
    expect(reportLabel({ target: { input: "x", replayAt: NOW - 86400 } })).toBe("HISTORICAL");
    expect(reportLabel({ target: { input: "x" } }, { archived: true })).toBe("CACHED");
    expect(reportLabel({ target: { input: "x" } })).toBe("LIVE");
  });
});
