import { describe, expect, it } from "vitest";
import { EvidenceStore } from "@/engine/evidence";
import type { SourceCall } from "@/engine/types";

const call = (id: string, ok = true): SourceCall => ({
  id, provider: "coingecko", endpoint: "/x", purpose: "test", requestedAt: "", retrievedAt: ok ? "" : null, httpStatus: ok ? 200 : 500, latencyMs: 1, ok,
});
const t = { start: 0, end: 0, granularitySec: 0, origin: "snapshot" as const };

describe("evidence invariants", () => {
  it("rejects observed values without a successful call", () => {
    const s = new EvidenceStore();
    s.addCall(call("C1", false));
    expect(() => s.addObservation({ kind: "pool_snapshot", basis: "observed", subject: "p", label: "x", value: 1, time: t, sourceCallIds: ["C1"], derivedFrom: [] })).toThrow();
    expect(() => s.addObservation({ kind: "pool_snapshot", basis: "observed", subject: "p", label: "x", value: 1, time: t, sourceCallIds: [], derivedFrom: [] })).toThrow();
  });
  it("rejects computed values without a method or derivation", () => {
    const s = new EvidenceStore();
    expect(() => s.addObservation({ kind: "price_return", basis: "computed", subject: "p", label: "x", value: 1, time: t, sourceCallIds: [], derivedFrom: [], method: "m" })).toThrow();
  });
  it("refuses edges with no traceable basis", () => {
    const s = new EvidenceStore();
    s.addCall(call("C1"));
    const o = s.addObservation({ kind: "pool_snapshot", basis: "observed", subject: "p", label: "x", value: 1, time: t, sourceCallIds: ["C1"], derivedFrom: [] });
    expect(s.addEdge("supports", "a", "b", [])).toBeNull();
    expect(s.addEdge("supports", "a", "b", ["made-up"])).toBeNull();
    expect(s.addEdge("supports", o.id, "H", [o.id])).not.toBeNull();
  });
});
