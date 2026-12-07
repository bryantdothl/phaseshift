// End-to-end agent runs against an in-memory fake source. The scenario is synthetic test input,
// built to exercise the pipeline; it is not market data and is never shown in the product.
import { describe, expect, it } from "vitest";
import { investigate, WSOL } from "@/engine/agent";
import { EvidenceStore } from "@/engine/evidence";
import type { ChainSource, MarketDataSource, PoolSummary, Sourced } from "@/engine/ports";
import type { Candle } from "@/engine/quant";
import type { SourceCall } from "@/engine/types";

const TOKEN = "Mint1111111111111111111111111111111111111111".slice(0, 44);
const POOL = "Poo11111111111111111111111111111111111111111".slice(0, 44);
const POOL2 = "Poo22222222222222222222222222222222222222222".slice(0, 44);
const SOLPOOL = "SoLPoo1111111111111111111111111111111111111".slice(0, 43);
const NOW = 2_000_000_000;
const CRASH = NOW - 3600 * 3; // crash candle open, 3h ago, aligned below

function candles(n: number, end: number, crashAt: number | null, drop: number): Candle[] {
  const out: Candle[] = [];
  let p = 1;
  for (let i = 0; i < n; i++) {
    const t = end - (n - 1 - i) * 300;
    p = p * (1 + 0.002 * Math.sin(i * 1.7));
    let v = 1000 * (1 + 0.2 * Math.cos(i));
    if (crashAt !== null && t === crashAt) { p = p * drop; v = 40_000; }
    out.push({ t, o: p, h: p, l: p, c: p, v });
  }
  return out;
}

function makeFake(opts: { liquidity400?: boolean } = {}) {
  const calls: SourceCall[] = [];
  let n = 0;
  const mk = (endpoint: string, ok = true, status = 200): SourceCall => {
    const c: SourceCall = { id: `C${++n}`, provider: "coingecko", endpoint, purpose: "", requestedAt: "", retrievedAt: ok ? "x" : null, httpStatus: status, latencyMs: 1, ok };
    calls.push(c);
    return c;
  };
  const end = Math.floor((NOW - 300) / 300) * 300;
  const crash = Math.floor(CRASH / 300) * 300;
  const pool = (address: string, name: string, reserve: number): PoolSummary => ({
    address, name, dexId: "pumpswap", baseTokenAddress: TOKEN, quoteTokenAddress: WSOL, createdAt: null, reserveUsd: reserve, fdvUsd: null, volumeUsd: {}, priceChangePct: {}, tx24h: null,
  });
  const ok = <T,>(endpoint: string, data: T): Sourced<T> => ({ call: mk(endpoint), data });
  const market: MarketDataSource = {
    tokenInfo: async () => ok("/info", { address: TOKEN, name: "Test", symbol: "TST", gtScore: 40, mintAuthority: "no", freezeAuthority: "no", holderCount: 900, holderDistribution: null, holdersUpdatedAt: null, developerAddress: "lpwallet", developerHoldingPct: 3, launchpadCompleted: true, launchpadCompletedAt: new Date((Math.floor(CRASH / 300) * 300 - 90 * 60) * 1000).toISOString(), migratedPool: POOL }),
    tokenPools: async (t) => t === WSOL ? ok("/sol-pools", [{ ...pool(SOLPOOL, "SOL / USDC", 9e7), baseTokenAddress: WSOL, quoteTokenAddress: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", volumeUsd: { h24: 5e7 } }]) : t === TOKEN ? ok("/pools", [pool(POOL, "TST / SOL", 40_000), { ...pool(POOL2, "TST / USDC", 8_000), volumeUsd: { h24: 12_000 } }]) : ok("/pools", []),
    pool: async () => ({ call: mk("/pool", false, 404), data: null }),
    poolOhlcv: async (p) => ok(`/ohlcv/${p}`, p === POOL ? candles(400, end, crash, 0.45) : p === POOL2 ? candles(300, end, crash, 0.5) : candles(300, end, null, 1)),
    poolTradesRange: async (_p, from, to) => ok("/trades", [
      ...Array.from({ length: 30 }, (_, i) => ({ txHash: `B${i}`, wallet: `buyer${i}`, ts: from + 60 * i, kind: "buy" as const, volumeUsd: 50, block: 1000 + i })),
      { txHash: "S1", wallet: "whale1", ts: crash + 10, kind: "sell" as const, volumeUsd: 20_000, block: 5000 },
      { txHash: "S2", wallet: "whale2", ts: crash + 10, kind: "sell" as const, volumeUsd: 9_000, block: 5000 },
      ...Array.from({ length: 8 }, (_, i) => ({ txHash: `s${i}`, wallet: `small${i}`, ts: Math.min(to, crash + 100 + i), kind: "sell" as const, volumeUsd: 100, block: 6000 + i })),
    ]),
    poolLiquidityEvents: async () => opts.liquidity400 ? { call: mk("/liq", false, 400), data: null } : ok("/liq", [{ txHash: "LP1", wallet: "lpwallet", ts: crash - 120, kind: "remove" as const, volumeUsd: 30_000, block: 4990 }]),
    topTraders: async () => ok("/top", [{ address: "whale1", label: null, totalBuyUsd: 1000, totalSellUsd: 30000, realizedPnlUsd: 25000 }]),
    holdersChart: async () => ok("/holders", [{ ts: crash - 7200 - 600, holders: 1000 }, { ts: NOW - 60, holders: 950 }]),
    discoverPools: async () => ok("/mega", [pool(POOL, "TST / SOL", 40_000)]),
    topHolders: async () => ok("/top_holders", [
      { address: POOL, label: "PumpSwap pool", percentage: 30, valueUsd: 12_000, buyCount: null, sellCount: null },
      { address: "whale1", label: null, percentage: 9, valueUsd: 4_000, buyCount: 3, sellCount: 5 },
      { address: "holder2", label: null, percentage: 4, valueUsd: 1_500, buyCount: 1, sellCount: 0 },
    ]),
  };
  const chain: ChainSource = {
    mintAccount: async () => ({ call: mk("rpc getAccountInfo"), data: { mintAuthority: null, freezeAuthority: null, supply: "1", decimals: 6, programOwner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", extensions: [] } }),
    walletOrigin: async (w) => ({ call: mk("rpc getSignaturesForAddress"), extraCalls: [mk("rpc getTransaction")], data: { wallet: w, funder: w.startsWith("whale") ? "FunderX" : `f-${w}`, firstSeen: NOW - 2 * 86400, complete: true } }),
    confirmTx: async (sig) => ({ call: mk("rpc getTransaction"), data: { signature: sig, slot: 1, blockTime: sig === "LP1" ? crash - 120 : crash + 10, success: true } }),
  };
  return { market, chain, calls };
}

describe("investigate()", () => {
  it("reconstructs a liquidity-pull-then-dump event end to end", async () => {
    const { market, chain } = makeFake();
    const store = new EvidenceStore();
    const r = await investigate({ address: TOKEN }, { market, chain, store, now: () => NOW });
    expect(r.stopReason).toBe("evidence_sufficient");
    expect(r.stages.map((s) => s.stage)).toEqual(["DISCOVER", "SCREEN", "DETECT", "RECONSTRUCT", "INVESTIGATE", "CONNECT", "HYPOTHESIZE", "FALSIFY", "VALIDATE", "REPORT", "REMEMBER"]);
    const h = Object.fromEntries(r.hypotheses.map((x) => [x.id, x.status]));
    expect(h["H-LIQ"]).toBe("SUPPORTED");
    expect(h["H-CON"]).toBe("SUPPORTED");
    expect(h["H-MKT"]).toBe("CONTRADICTED");
    expect(h["H-VEN"]).toBe("CONTRADICTED");
    expect(h["H-CRD"]).toBe("SUPPORTED"); // same block + shared funder + fresh wallets
    expect(h["H-INS"]).toBe("SUPPORTED"); // developer removed liquidity; top-profit trader sold
    expect(h["H-WSH"]).toBe("CONTRADICTED");
    expect(r.guard.verdict).toBe("RED_FLAGS");
    const launch = r.observations.find((o) => o.kind === "launch_context");
    expect(launch?.value).toBe(90);
    expect(r.brief.some((b) => b.includes("graduated from its launchpad 90 min"))).toBe(true);
    expect(r.robustness?.byHypothesis).toHaveLength(8);
    const cf = r.observations.find((o) => o.kind === "counterfactual");
    expect(Number(cf?.value)).toBeGreaterThan(1);
    expect(r.edges.some((e) => e.type === "funded_by" && e.to === "FunderX")).toBe(true);
    // follow-up calls are in the call log and cited by the observation that used them
    const origin = r.observations.find((o) => o.kind === "wallet_origin")!;
    expect(origin.sourceCallIds).toHaveLength(2);
    expect(origin.sourceCallIds.every((id) => r.calls.some((c) => c.id === id))).toBe(true);
    // LP removal (exact time) ranks strictly before the crash candle in the timeline
    const lp = r.observations.find((o) => o.kind === "liquidity_event")!;
    const candle = r.observations.find((o) => o.kind === "price_candle")!;
    const rank = (id: string) => r.timeline.find((t) => t.observationId === id)!.rank;
    expect(rank(lp.id)).toBeLessThan(rank(candle.id));
    // provenance: every observed value points at a successful call; every edge has a basis
    const callIds = new Set(r.calls.filter((c) => c.ok).map((c) => c.id));
    for (const o of r.observations.filter((x) => x.basis === "observed")) expect(o.sourceCallIds.every((c) => callIds.has(c))).toBe(true);
    for (const e of r.edges) expect(e.basis.length).toBeGreaterThan(0);
    expect(r.quality.find((q) => q.check.startsWith("Block timestamps"))?.status).toBe("pass");
    expect(r.attribution).toBe("Powered by CoinGecko API");
    expect(r.calls.some((c) => /key/i.test(c.endpoint))).toBe(false);
  });

  it("records a data gap and keeps going when liquidity events are unsupported", async () => {
    const { market, chain } = makeFake({ liquidity400: true });
    const r = await investigate({ address: TOKEN }, { market, chain, store: new EvidenceStore(), now: () => NOW });
    expect(r.observations.some((o) => o.kind === "data_gap" && /Liquidity events/.test(o.label))).toBe(true);
    expect(r.hypotheses.find((x) => x.id === "H-LIQ")?.status).toBe("INSUFFICIENT_DATA");
    expect(r.hypotheses.find((x) => x.id === "H-CON")?.status).toBe("SUPPORTED");
  });

  it("replay mode anchors the investigation on a past time and passes it to the candle request", async () => {
    const { market, chain } = makeFake();
    let before: number | undefined;
    const spy: MarketDataSource = { ...market, poolOhlcv: (p, tf, a, l, purpose, b) => { if (b !== undefined && before === undefined) before = b; return market.poolOhlcv(p, tf, a, l, purpose, b); } };
    const at = Math.floor(CRASH / 300) * 300 + 60;
    const r = await investigate({ address: TOKEN, at }, { market: spy, chain, store: new EvidenceStore(), now: () => NOW });
    expect(before).toBeGreaterThan(at);
    expect(r.stages[0]!.notes.some((n) => /Replay mode/.test(n))).toBe(true);
    expect(r.hypotheses.find((h) => h.id === "H-LIQ")?.status).toBe("SUPPORTED");
    expect(r.quality.some((q) => q.check === "Coverage at replay time")).toBe(true);
    expect(r.target.replayAt).toBe(at);
  });

  it("replay without an address is rejected", async () => {
    const { market, chain, calls } = makeFake();
    const r = await investigate({ at: NOW - 3600 }, { market, chain, store: new EvidenceStore(), now: () => NOW });
    expect(r.stopReason).toBe("invalid_input");
    expect(calls).toHaveLength(0);
  });

  it("rejects invalid input without calling any source", async () => {
    const { market, chain, calls } = makeFake();
    const r = await investigate({ address: "not-an-address!" }, { market, chain, store: new EvidenceStore(), now: () => NOW });
    expect(r.stopReason).toBe("invalid_input");
    expect(calls).toHaveLength(0);
  });

  it("stops cleanly when the call budget runs out", async () => {
    const { market, chain } = makeFake();
    let used = 0;
    const limited: MarketDataSource = new Proxy(market, {
      get(target, prop) {
        const f = (target as unknown as Record<string, unknown>)[prop as string];
        if (typeof f !== "function") return f;
        return async (...args: unknown[]) => {
          if (++used > 4) throw new Error("calls budget exhausted");
          return (f as (...a: unknown[]) => unknown).apply(target, args);
        };
      },
    });
    const r = await investigate({ address: TOKEN }, { market: limited, chain, store: new EvidenceStore(), now: () => NOW });
    expect(r.stopReason).toBe("call_budget_exhausted");
    expect(r.limitations.some((l) => /Stopped early/.test(l))).toBe(true);
  });
});

describe("investigate() venue and benchmark selection", () => {
  it("skips a second pool with no recent volume and a SOL pool that is not priced in a stablecoin", async () => {
    const { market, chain } = makeFake();
    const base = market.tokenPools;
    const asked: string[] = [];
    const ohlcv = market.poolOhlcv;
    market.tokenPools = async (t, purpose) => {
      const r = await base(t, purpose);
      if (t === WSOL && r.data) r.data = [{ ...r.data[0]!, address: "DeadSo1Poo1", quoteTokenAddress: WSOL, reserveUsd: 5e8, volumeUsd: {} }, ...r.data];
      if (t === TOKEN && r.data) r.data = r.data.map((p) => (p.address === POOL2 ? { ...p, volumeUsd: {} } : p));
      return r;
    };
    market.poolOhlcv = async (p, ...rest) => {
      asked.push(p);
      return ohlcv(p, ...rest);
    };
    const r = await investigate({ address: TOKEN }, { market, chain, store: new EvidenceStore(), now: () => NOW });
    expect(asked).not.toContain("DeadSo1Poo1");
    expect(asked).not.toContain(POOL2);
    expect(r.observations.some((o) => o.kind === "benchmark_move")).toBe(true);
    expect(r.stages.find((s) => s.stage === "INVESTIGATE")?.notes.join(" ")).toMatch(/recent trading/);
  });
});

describe("investigate() under a slow chain source", () => {
  it("stops optional wallet tracing and still tests every explanation", async () => {
    const { market, chain } = makeFake();
    const left = 15_000; // less than the time kept back for the tests plus one RPC round
    const slowChain = { ...chain! };
    const r = await investigate({ address: TOKEN }, { market, chain: slowChain, store: new EvidenceStore(), now: () => NOW, remainingMs: () => left });
    expect(r.hypotheses).toHaveLength(8);
    expect(r.limitations.join(" ")).toMatch(/Funding ancestry traced for 0 of \d/);
    expect(r.quality.find((q) => q.check.startsWith("Block timestamps"))?.detail ?? "").toMatch(/skipped to keep time|Not checked/);
  });
});

describe("investigate() runs independent calls in parallel", () => {
  it("finishes in about the time of the slowest chain of calls, not their sum", async () => {
    const { market, chain } = makeFake();
    const slow = <A extends unknown[], R>(f: (...a: A) => Promise<R>) => async (...a: A) => {
      await new Promise((r) => setTimeout(r, 150));
      return f(...a);
    };
    const m = { ...market };
    for (const k of ["poolLiquidityEvents", "tokenInfo", "holdersChart", "topTraders", "tokenPools", "poolOhlcv"] as const) {
      (m as Record<string, unknown>)[k] = slow((market as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>)[k]!.bind(market));
    }
    const c = { ...chain!, walletOrigin: slow(chain!.walletOrigin.bind(chain)), confirmTx: slow(chain!.confirmTx.bind(chain)), mintAccount: slow(chain!.mintAccount.bind(chain)) };
    const t0 = Date.now();
    const r = await investigate({ address: TOKEN }, { market: m, chain: c, store: new EvidenceStore(), now: () => NOW });
    const ms = Date.now() - t0;
    const delayed = r.calls.length; // upper bound on how many 150 ms waits a sequential run would add up
    expect(r.hypotheses).toHaveLength(8);
    expect(ms).toBeLessThan(delayed * 150 * 0.6);
  });
});

describe("investigate() discovery shortlist", () => {
  it("passes over a new pool with too little history and investigates the next one with an anomaly", async () => {
    const { market, chain } = makeFake();
    const NEWPOOL = "NewPoo1111111111111111111111111111111111111".slice(0, 43);
    market.discoverPools = async () =>
      ({ call: { id: "C900", provider: "coingecko", endpoint: "/mega", purpose: "discover", requestedAt: "", ok: true, httpStatus: 200, latencyMs: 1, cacheHint: null }, data: [
        { address: NEWPOOL, name: "NEW / SOL", dexId: "pumpswap", baseTokenAddress: "NewMint", quoteTokenAddress: WSOL, createdAt: null, reserveUsd: 30_000, fdvUsd: null, volumeUsd: { h24: 9e4 }, priceChangePct: { h1: 300 }, tx24h: null },
        { address: POOL, name: "TST / SOL", dexId: "pumpswap", baseTokenAddress: TOKEN, quoteTokenAddress: WSOL, createdAt: null, reserveUsd: 40_000, fdvUsd: null, volumeUsd: { h24: 5e4 }, priceChangePct: { h1: -40 }, tx24h: null },
      ] }) as never;
    const ohlcv = market.poolOhlcv;
    market.poolOhlcv = async (p, ...rest) => (p === NEWPOOL ? { ...(await ohlcv(p, ...rest)), data: [] } : ohlcv(p, ...rest));
    const r = await investigate({}, { market, chain, store: new EvidenceStore(), now: () => NOW });
    expect(r.target.pool).toBe(POOL);
    expect(r.stages.find((s) => s.stage === "DISCOVER")?.notes.join(" ")).toMatch(/Skipped NEW \/ SOL: only 0 candles/);
    expect(r.hypotheses).toHaveLength(8);
  });
});

describe("investigate() with no unusual move", () => {
  const flat = () => {
    const { market, chain } = makeFake();
    const end = Math.floor((NOW - 300) / 300) * 300;
    market.poolOhlcv = async (p) => ({ call: { id: "CF", provider: "coingecko", endpoint: `/ohlcv/${p}`, purpose: "", requestedAt: "", retrievedAt: "x", httpStatus: 200, latencyMs: 1, ok: true }, data: candles(300, end, null, 1) });
    return { market, chain };
  };
  it("stops with no_anomaly but still reads the mint, so the guard is never blind", async () => {
    const { market, chain } = flat();
    const r = await investigate({ address: TOKEN }, { market, chain, store: new EvidenceStore(), now: () => NOW });
    expect(r.stopReason).toBe("no_anomaly");
    expect(r.calls.some((c) => c.endpoint.includes("getAccountInfo"))).toBe(true);
    expect(r.guard.verdict).toBe("NO_RED_FLAGS_FOUND");
    expect(r.guard.reasons.join(" ")).toContain("mint and freeze authority are revoked");
  });
  it("a live mint authority is still RED_FLAGS when nothing moved", async () => {
    const { market, chain } = flat();
    chain.mintAccount = async () => ({ call: { id: "CM", provider: "solana-rpc", endpoint: "rpc getAccountInfo", purpose: "", requestedAt: "", retrievedAt: "x", httpStatus: 200, latencyMs: 1, ok: true }, data: { mintAuthority: "Issuer1111", freezeAuthority: null, supply: "1", decimals: 6, programOwner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", extensions: [] } });
    const r = await investigate({ address: TOKEN }, { market, chain, store: new EvidenceStore(), now: () => NOW });
    expect(r.guard.verdict).toBe("RED_FLAGS");
  });
});

describe("investigate() top holders", () => {
  it("measures supply concentration without pool accounts and tests whether large holders moved the price", async () => {
    const { market, chain } = makeFake();
    const r = await investigate({ address: TOKEN }, { market, chain, store: new EvidenceStore(), now: () => NOW });
    const conc = r.observations.find((o) => o.kind === "holder_concentration")!;
    expect(conc.label).toBe("Top 10 holders own 13.0% of supply (pool accounts excluded)");
    const ins = r.hypotheses.find((h) => h.id === "H-INS")!;
    const c3 = ins.checks.find((c) => c.id === "H-INS-3")!;
    expect(c3.outcome).toBe("supports");
    expect(r.calls.some((c) => c.endpoint === "/top_holders")).toBe(true);
  });
  it("adds CoinGecko Coin Insights as context without changing any explanation or the verdict", async () => {
    const { market, chain } = makeFake();
    const base = await investigate({ address: TOKEN }, { market, chain, store: new EvidenceStore(), now: () => NOW });
    const asked: string[] = [];
    const withInsights: MarketDataSource = {
      ...market,
      tokenInfo: async (t, p) => {
        const r = await market.tokenInfo(t, p);
        return { ...r, data: r.data ? { ...r.data, coingeckoCoinId: "test-coin" } : null };
      },
      insights: async (q) => {
        asked.push(q.coinId);
        return {
          call: { id: `X-${q.coinId}`, provider: "coingecko", endpoint: "/insights", purpose: "insights", ok: true, httpStatus: 200, latencyMs: 5, retrievedAt: new Date().toISOString() } as SourceCall,
          data: [{ title: `${q.coinId} note`, description: "d", relatedCoinIds: [q.coinId], postedAt: "2026-12-01T00:00:00Z" }],
        };
      },
    };
    const r = await investigate({ address: TOKEN }, { market: withInsights, chain, store: new EvidenceStore(), now: () => NOW });
    expect(asked.sort()).toEqual(["solana", "test-coin"]);
    expect(r.context?.checked.map((c) => c.scope).sort()).toEqual(["solana", "token"]);
    expect(r.context?.insights.map((i) => i.title).sort()).toEqual(["solana note", "test-coin note"]);
    expect(r.hypotheses.map((h) => [h.id, h.status])).toEqual(base.hypotheses.map((h) => [h.id, h.status]));
    expect(r.guard.verdict).toBe(base.guard.verdict);
  });
});
