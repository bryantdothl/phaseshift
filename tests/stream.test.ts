import { describe, expect, it } from "vitest";
import { desiredTokens, parseTick } from "@/lib/server/stream";

describe("live price stream", () => {
  it("parses a documented OnchainSimpleTokenPrice update and ignores everything else", () => {
    const t = parseTick(JSON.stringify({ c: "G1", n: "solana", ta: "Mint1", p: 0.0012, pp: -4.5, m: 1e6, v: 25000, r: 40000, tr: 41000, pa: "Pool1", t: 1780840630 }), 5);
    expect(t).toEqual({ token: "Mint1", priceUsd: 0.0012, change24hPct: -4.5, volume24hUsd: 25000, reserveUsd: 40000, topPool: "Pool1", t: 1780840630, receivedAt: 5 });
    expect(parseTick(JSON.stringify({ message: { c: "G1", ta: "Mint2", p: "1.5", t: 1 } }), 9)?.priceUsd).toBe(1.5);
    expect(parseTick(JSON.stringify({ type: "ping" }), 1)).toBeNull();
    expect(parseTick("not json", 1)).toBeNull();
  });
  it("streams only recently watched tokens, newest first, capped", () => {
    const w = new Map<string, number>([["old", 0], ["a", 100_000], ["b", 110_000], ["c", 120_000]]);
    expect(desiredTokens(w, 125_000, 2)).toEqual(["c", "b"]);
    expect(desiredTokens(w, 125_000)).not.toContain("old");
    expect(desiredTokens(new Map(), 1)).toEqual([]);
  });
});
