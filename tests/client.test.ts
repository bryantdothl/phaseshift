// Exercises the real CoinGecko and RPC adapters against a stubbed fetch: paging, retries, provenance and key hygiene.
import { afterEach, describe, expect, it, vi } from "vitest";
import { CoinGeckoSource } from "@/lib/coingecko/client";
import { Budget, fetchJson } from "@/lib/http";
import { SolanaRpcSource } from "@/lib/solana/rpc";
import type { SourceCall } from "@/engine/types";

const KEY = "CG-TESTKEY-must-never-appear";
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
let n = 0;
const newId = () => `C${++n}`;

afterEach(() => vi.unstubAllGlobals());

describe("CoinGecko adapter", () => {
  it("follows cursors, records every page, never puts the key in provenance", async () => {
    const seen: { url: string; headers: Record<string, string> }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      seen.push({ url, headers: init.headers as Record<string, string> });
      const page2 = url.includes("cursor=abc");
      return json({ data: [{ attributes: { tx_hash: page2 ? "T2" : "T1", tx_from_address: "W", block_timestamp: "2026-12-01T00:00:00Z", kind: "sell", volume_in_usd: "10", block_number: 5 } }], meta: { next_cursor: page2 ? null : "abc" } });
    }));
    const calls: SourceCall[] = [];
    const cg = new CoinGeckoSource({ apiKey: KEY, baseUrl: "https://pro-api.coingecko.com/api/v3" }, new Budget(10, 10_000), newId, (c) => calls.push(c));
    const r = await cg.poolTradesRange("POOL", 1, 2, "test");
    expect(r.data?.map((t) => t.txHash)).toEqual(["T1", "T2"]);
    expect(r.data?.[0]?.block).toBe(5);
    expect(r.extraCalls).toHaveLength(1);
    expect(seen.every((s) => s.headers["x-cg-pro-api-key"] === KEY)).toBe(true);
    expect(seen.every((s) => !s.url.includes(KEY))).toBe(true);
    expect(JSON.stringify(calls)).not.toContain(KEY);
  });

  it("marks a 200 with an unexpected shape as failed instead of trusting it", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ nope: true })));
    const cg = new CoinGeckoSource({ apiKey: KEY, baseUrl: "https://x" }, new Budget(10, 10_000), newId, () => {});
    const r = await cg.tokenInfo("MINT", "t");
    expect(r.data).toBeNull();
    expect(r.call.ok).toBe(false);
    expect(r.call.error).toBe("unexpected response shape");
  });
});

describe("fetchJson", () => {
  it("retries a 429 then succeeds, and counts it as one source call, as the call log does", async () => {
    let i = 0;
    const f = vi.fn(async () => (++i === 1 ? json({}, 429, { "retry-after": "0" }) : json({ ok: 1 })));
    vi.stubGlobal("fetch", f);
    const b = new Budget(5, 10_000);
    const r = await fetchJson({ provider: "coingecko", url: "https://x", displayEndpoint: "/x", purpose: "t", budget: b, newId });
    expect(r.call.ok).toBe(true);
    expect(f).toHaveBeenCalledTimes(2);
    expect(b.callsUsed).toBe(1);
  });
  it("does not retry a timeout when the source asks it not to", async () => {
    const f = vi.fn((_u: string, init: RequestInit) => new Promise<Response>((_res, rej) => init.signal?.addEventListener("abort", () => rej(Object.assign(new Error("aborted"), { name: "AbortError" })))));
    vi.stubGlobal("fetch", f);
    const r = await fetchJson({ provider: "solana-rpc", url: "https://x", displayEndpoint: "/x", purpose: "t", budget: new Budget(5, 10_000), newId, timeoutMs: 50, retryOnTimeout: false });
    expect(f).toHaveBeenCalledTimes(1);
    expect(r.call).toMatchObject({ ok: false, error: "timeout after 50 ms" });
  });
  it("does not retry a 404 and records the failure", async () => {
    const f = vi.fn(async () => json({}, 404));
    vi.stubGlobal("fetch", f);
    const r = await fetchJson({ provider: "coingecko", url: "https://x", displayEndpoint: "/x", purpose: "t", budget: new Budget(5, 10_000), newId });
    expect(f).toHaveBeenCalledTimes(1);
    expect(r.call).toMatchObject({ ok: false, httpStatus: 404, error: "HTTP 404" });
  });
  it("throws when the call budget is exhausted", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({})));
    const b = new Budget(1, 10_000);
    await fetchJson({ provider: "coingecko", url: "https://x", displayEndpoint: "/x", purpose: "t", budget: b, newId });
    await expect(fetchJson({ provider: "coingecko", url: "https://x", displayEndpoint: "/x", purpose: "t", budget: b, newId })).rejects.toThrow("calls budget exhausted");
  });
});

describe("Solana RPC adapter", () => {
  it("walletOrigin reports the funder and both calls; RPC host only in provenance", async () => {
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      if (body.method === "getSignaturesForAddress") return json({ result: [{ signature: "NEW", blockTime: 200 }, { signature: "OLD", blockTime: 100 }] });
      return json({ result: { blockTime: 100, meta: { preBalances: [10, 0], postBalances: [5, 4] }, transaction: { message: { accountKeys: ["FUNDER", "W"] } } } });
    }));
    const calls: SourceCall[] = [];
    const rpc = new SolanaRpcSource("https://rpc.example.com/?api-key=SECRET", new Budget(10, 10_000), newId, (c) => calls.push(c));
    const r = await rpc.walletOrigin("W", "t");
    expect(r.data).toEqual({ wallet: "W", funder: "FUNDER", firstSeen: 100, complete: true });
    expect(r.extraCalls).toHaveLength(1);
    expect(JSON.stringify(calls)).not.toContain("SECRET");
  });
  it("marks wallets with ≥ 1000 signatures as incomplete without a second call", async () => {
    const f = vi.fn(async () => json({ result: Array.from({ length: 1000 }, (_, i) => ({ signature: `S${i}`, blockTime: i })) }));
    vi.stubGlobal("fetch", f);
    const r = await new SolanaRpcSource("https://rpc", new Budget(10, 10_000), newId, () => {}).walletOrigin("W", "t");
    expect(r.data?.complete).toBe(false);
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("sends a refused call once to the second RPC and logs both hosts", async () => {
    const MINT = { result: { value: { owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", data: { parsed: { type: "mint", info: { decimals: 6, supply: "1", mintAuthority: null, freezeAuthority: null } } } } } };
    const urls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      urls.push(u);
      return u.startsWith("https://main.example") ? json({ error: "Too many requests" }, 429) : json(MINT);
    }));
    const calls: SourceCall[] = [];
    const r = await new SolanaRpcSource("https://main.example", new Budget(10, 10_000), newId, (c) => calls.push(c), "https://second.example").mintAccount("M", "mint check");
    // the HTTP client's own 429 retries go to the main host first; the second host is asked exactly once, last
    expect(urls.at(-1)).toBe("https://second.example");
    expect(urls.filter((u) => u === "https://second.example")).toHaveLength(1);
    expect(r.call.ok).toBe(true);
    expect(calls.map((c) => c.endpoint.split(" ")[0])).toEqual(["main.example", "second.example"]);
  });
  it("leaves a call that failed for another reason alone", async () => {
    const f = vi.fn(async () => json({ error: "bad request" }, 400));
    vi.stubGlobal("fetch", f);
    await new SolanaRpcSource("https://main.example", new Budget(10, 10_000), newId, () => {}, "https://second.example").mintAccount("M", "t");
    expect(f).toHaveBeenCalledTimes(1);
  });
});
