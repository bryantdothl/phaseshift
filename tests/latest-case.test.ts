import { describe, expect, it, vi } from "vitest";

const cases = vi.hoisted(() => ({ list: [] as Record<string, unknown>[] }));
vi.mock("@/lib/server/store", () => ({ listCases: async () => cases.list }));
import { EXAMPLE_CASE, latestStrongCase } from "@/lib/server/examples";

const c = (id: string, over: Record<string, unknown> = {}) => ({ id, createdAt: "2026-12-08T08:00:00Z", origin: "autonomous", supported: ["Coordinated actors"], stopReason: "evidence_sufficient", guard: "CAUTION", ...over });

describe("case shown on the MCP page", () => {
  it("takes the newest case that finished with a supported explanation and a verdict", async () => {
    cases.list = [c("PS-NOANOM", { supported: [], guard: "NO_RED_FLAGS_FOUND" }), c("PS-STOPPED", { stopReason: "budget_exhausted" }), c("PS-INCOMPLETE", { guard: "INCOMPLETE" }), c("PS-GOOD")];
    expect((await latestStrongCase()).id).toBe("PS-GOOD");
  });
  it("falls back to the published demo case when no case qualifies", async () => {
    cases.list = [c("PS-NOANOM", { supported: [] })];
    expect(await latestStrongCase()).toEqual({ id: EXAMPLE_CASE, createdAt: null, origin: null, published: true });
  });
});
