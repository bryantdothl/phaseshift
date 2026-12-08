import "server-only";
import { WSOL } from "@/engine/agent";
import type { SourceCall } from "@/engine/types";
import { CoinGeckoSource, coingeckoConfigFromEnv } from "../coingecko/client";
import { Budget, fetchJson } from "../http";
import { SolanaRpcSource, rpcUrlFromEnv, rpcFallbackUrlFromEnv } from "../solana/rpc";
import { NotConfigured } from "./run";

export interface ProbeResult {
  endpoint: string;
  purpose: string;
  ok: boolean;
  httpStatus: number | null;
  latencyMs: number | null;
  detail: string;
}

/**
 * Exercises every endpoint PHASESHIFT depends on, against live data, and reports access status.
 * Output contains endpoint templates, statuses and record counts only, never the credential.
 */
export async function verifyAccess(): Promise<{ checkedAt: string; results: ProbeResult[] }> {
  const cfg = coingeckoConfigFromEnv();
  if (!cfg) throw new NotConfigured("COINGECKO_API_KEY is not configured on the server");
  let n = 0;
  const budget = new Budget(25, 50_000);
  const newId = () => `V${++n}`;
  const results: ProbeResult[] = [];
  const record = (template: string, c: SourceCall, detail: string) =>
    results.push({ endpoint: template, purpose: c.purpose, ok: c.ok, httpStatus: c.httpStatus, latencyMs: c.latencyMs, detail: c.ok ? detail : c.error ?? "failed" });
  const cg = new CoinGeckoSource(cfg, budget, newId, () => {});
  const rpc = new SolanaRpcSource(rpcUrlFromEnv(), budget, newId, () => {}, rpcFallbackUrlFromEnv());

  const ping = await fetchJson({ provider: "coingecko", url: `${cfg.baseUrl}/ping`, displayEndpoint: "/ping", purpose: "Authentication", headers: { "x-cg-pro-api-key": cfg.apiKey }, budget, newId });
  record("/ping", ping.call, "authenticated");

  const mf = await cg.discoverPools("Megafilter (Analyst-plan endpoint)");
  record("/onchain/pools/megafilter?networks=solana", mf.call, `${mf.data?.length ?? 0} pools`);
  const pools = mf.data ?? [];
  // liquidity_events only answers for PumpSwap and Meteora DAMM v2 pools; probing another DEX would report a false failure.
  const liqDex = (p: { dexId?: string | null }) => p.dexId === "pumpswap" || /damm/i.test(p.dexId ?? "");
  const pool = pools[0];

  const today = new Date().toISOString().slice(0, 10);
  const weekAgo = new Date(Date.now() - 7 * 86400_000).toISOString().slice(0, 10);
  const ins = await cg.insights({ coinId: "solana", from: weekAgo, to: today }, "Coin Insights (Analyst-plan endpoint)");
  record("/insights?coin_id=solana", ins.call, `${ins.data?.length ?? 0} insights in the last 7 days`);

  const tp = await cg.tokenPools(WSOL, "Top pools by token");
  record("/onchain/networks/solana/tokens/{token}/pools", tp.call, `${tp.data?.length ?? 0} pools`);
  const pump = pools.find(liqDex) ?? (tp.data ?? []).find(liqDex) ?? null;
  if (pool) {
    const p = await cg.pool(pool.address, "Pool by address");
    record("/onchain/networks/solana/pools/{pool}", p.call, p.data ? `reserve ${Math.round(p.data.reserveUsd ?? 0)} USD` : "");
    const oh = await cg.poolOhlcv(pool.address, "minute", 5, 100, "Pool OHLCV 5m");
    record("/onchain/networks/solana/pools/{pool}/ohlcv/minute", oh.call, `${oh.data?.length ?? 0} candles, last ${oh.data?.at(-1) ? new Date(oh.data.at(-1)!.t * 1000).toISOString() : "n/a"}`);
    const now = Math.floor(Date.now() / 1000);
    const tr = await cg.poolTradesRange(pool.address, now - 3600, now, "Trades within time range (Analyst-plan endpoint)", 1);
    record("/onchain/networks/solana/pools/{pool}/trades/range", tr.call, `${tr.data?.length ?? 0} trades in last hour`);
  }
  if (pump) {
    const le = await cg.poolLiquidityEvents(pump.address, `Liquidity events on ${pump.dexId ?? "unknown"} pool (Analyst-plan endpoint)`, 1);
    record("/onchain/networks/solana/pools/{pool}/liquidity_events", le.call, `${le.data?.length ?? 0} events (dex ${pump.dexId ?? "?"})`);
  }
  {
    const token = [pump, ...pools].map((p) => p?.baseTokenAddress).find((t) => t && t !== WSOL) ?? null;
    if (token) {
      const ti = await cg.tokenInfo(token, "Token info");
      record("/onchain/networks/solana/tokens/{token}/info", ti.call, ti.data ? `gt_score ${ti.data.gtScore ?? "n/a"}, holders ${ti.data.holderCount ?? "n/a"}` : "");
      const hc = await cg.holdersChart(token, "Holders chart (Analyst-plan endpoint)");
      record("/onchain/networks/solana/tokens/{token}/holders_chart", hc.call, `${hc.data?.length ?? 0} points`);
      const tt = await cg.topTraders(token, "Top traders (Analyst-plan endpoint)");
      record("/onchain/networks/solana/tokens/{token}/top_traders", tt.call, `${tt.data?.length ?? 0} traders`);
      const th = await cg.topHolders(token, "Top holders (Analyst-plan endpoint, beta)");
      record("/onchain/networks/solana/tokens/{token}/top_holders", th.call, `${th.data?.length ?? 0} holders`);
      const mint = await rpc.mintAccount(token, "Solana RPC getAccountInfo (mint)");
      record("rpc getAccountInfo(mint)", mint.call, mint.data ? `program ${mint.data.programOwner.slice(0, 6)}…` : "");
    }
  }
  return { checkedAt: new Date().toISOString(), results };
}

/** Last endpoint check, kept for the judges page and /api/status. */
const gv = globalThis as unknown as { __psVerify?: { last: { checkedAt: string; results: ProbeResult[] } | null; runs: number; trigger: string | null } };
export const verifyState = (gv.__psVerify ??= { last: null, runs: 0, trigger: null });

export async function runAndStoreVerify(trigger: "self-check" | "request") {
  const r = await verifyAccess();
  verifyState.last = r;
  verifyState.runs += 1;
  verifyState.trigger = trigger;
  return r;
}

/** Delay before the first self-check after boot. */
export const SELFCHECK_FIRST_MS = 20_000;

/** Minutes between self-checks: 12 CoinGecko calls a run, about 52k a month, well inside the Analyst plan's 500k next to the other loops. */
export const SELFCHECK_EVERY_MIN = 10;

/** The agent checks its own data sources 20 s after boot and every 10 minutes (12 CoinGecko calls and one Solana RPC call each time). */
export function startSelfCheck(): void {
  if (!process.env.COINGECKO_API_KEY || (globalThis as unknown as { __psSelfCheck?: boolean }).__psSelfCheck) return;
  (globalThis as unknown as { __psSelfCheck?: boolean }).__psSelfCheck = true;
  const run = () => void runAndStoreVerify("self-check").catch(() => {});
  setTimeout(run, SELFCHECK_FIRST_MS).unref?.();
  setInterval(run, SELFCHECK_EVERY_MIN * 60_000).unref?.();
}
