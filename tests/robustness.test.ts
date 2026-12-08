import { afterEach, describe, expect, it, vi } from "vitest";
import { evaluateHypotheses, scaledThresholds, sensitivity, THRESHOLDS, type Findings } from "@/engine/hypotheses";
import { notifyCase } from "@/lib/server/notify";

const m = (value: number, obsId = "O") => ({ value, obsId });

describe("threshold sensitivity", () => {
  it("scales every threshold and rounds counts", () => {
    const t = scaledThresholds(1.25);
    expect(t.liquidityMaterialFrac).toBeCloseTo(THRESHOLDS.liquidityMaterialFrac * 1.25);
    expect(t.minTradesForFlow).toBe(Math.round(THRESHOLDS.minTradesForFlow * 1.25));
    expect(scaledThresholds(0.01).commonFunderMin).toBe(1);
  });
  it("a clear-cut case is stable; a borderline one is flagged", () => {
    const clear: Findings = { direction: "down", primaryReturn: m(-0.7), liquidityRemovedFrac: m(0.9), liquidityAddedFrac: m(0), removalPrecedesMove: m(1) };
    const s1 = sensitivity(clear, evaluateHypotheses(clear));
    expect(s1.byHypothesis.find((b) => b.id === "H-LIQ")?.stable).toBe(true);
    // 0.22 removed: SUPPORTED at default (≥ 0.20) but not at ×1.25 (≥ 0.25)
    const edge: Findings = { direction: "down", primaryReturn: m(-0.3), liquidityRemovedFrac: m(0.22), liquidityAddedFrac: m(0) };
    const base = evaluateHypotheses(edge);
    expect(base.find((h) => h.id === "H-LIQ")?.status).toBe("SUPPORTED");
    const s2 = sensitivity(edge, base);
    expect(s2.byHypothesis.find((b) => b.id === "H-LIQ")?.stable).toBe(false);
    expect(s2.stableCount).toBeLessThan(base.length);
  });
});

describe("alerts", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.DISCORD_WEBHOOK_URL;
    delete process.env.TELEGRAM_BOT_TOKEN;
    delete process.env.TELEGRAM_CHAT_ID;
  });
  const c = { id: "PS-X", createdAt: "", origin: "autonomous" as const, symbol: "TST", move: "-50%", supported: ["Liquidity withdrawal"], contradicted: [], stopReason: "evidence_sufficient", guard: "RED_FLAGS" };
  it("skips channels that are not configured", async () => {
    expect(await notifyCase(c)).toEqual({ telegram: "skipped", discord: "skipped" });
  });
  it("posts to a Discord webhook without allowing mentions, and refuses non-Discord URLs", async () => {
    const f = vi.fn(async (_u: string, _i: RequestInit) => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", f);
    process.env.DISCORD_WEBHOOK_URL = "https://discord.com/api/webhooks/1/abc";
    expect((await notifyCase(c)).discord).toBe("sent");
    const body = JSON.parse(String(f.mock.calls[0]![1].body));
    expect(body.allowed_mentions).toEqual({ parse: [] });
    expect(body.content).toContain("RED FLAGS");
    expect(body.content).toContain("Powered by CoinGecko API");
    process.env.DISCORD_WEBHOOK_URL = "https://evil.example.com/hook";
    expect((await notifyCase(c)).discord).toBe("skipped");
  });
  it("gives every alert request a timeout and reports a timed-out send as failed", async () => {
    const f = vi.fn(async (_u: string, i: RequestInit) => {
      expect(i.signal).toBeInstanceOf(AbortSignal);
      throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    });
    vi.stubGlobal("fetch", f);
    process.env.DISCORD_WEBHOOK_URL = "https://discord.com/api/webhooks/1/abc";
    process.env.TELEGRAM_BOT_TOKEN = "t";
    process.env.TELEGRAM_CHAT_ID = "1";
    expect(await notifyCase(c)).toEqual({ telegram: "failed", discord: "failed" });
    expect(f).toHaveBeenCalledTimes(2);
  });
});
