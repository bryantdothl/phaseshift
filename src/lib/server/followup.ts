import type { InvestigationReport } from "@/engine/types";
import { computeFollowUp, type FollowUp } from "@/engine/followup";
import { CoinGeckoSource, coingeckoConfigFromEnv } from "@/lib/coingecko/client";
import { Budget } from "@/lib/http";
import { NotConfigured } from "@/lib/server/run";

export interface FollowUpResponse extends FollowUp {
  caseId: string;
  pool: string | null;
  checkedAt: string;
  calls: { endpoint: string; httpStatus: number | null; ok: boolean }[];
  attribution: string;
}

const TTL_MS = 5 * 60_000;
const MAX_FOLLOWUPS = 500;
const MAX_WINDOW_CLOSES = 2000;
const g = globalThis as unknown as { __psFollow?: Map<string, { at: number; v: FollowUpResponse }>; __psWindowClose?: Map<string, { c: number; t: number } | null> };
const cache = (g.__psFollow ??= new Map());
// the close at the end of a past window never changes, so it is reused until the map is full
const windowClose = (g.__psWindowClose ??= new Map());

/** Insert, then drop the oldest entries (Map keeps insertion order) once the map is over its cap. */
function capped<K, V>(m: Map<K, V>, k: K, v: V, max: number): void {
  m.delete(k);
  m.set(k, v);
  for (const old of m.keys()) {
    if (m.size <= max) break;
    m.delete(old);
  }
}

export async function followUpFor(report: InvestigationReport, nowMs = Date.now()): Promise<FollowUpResponse> {
  const hit = cache.get(report.id);
  if (hit && nowMs - hit.at < TTL_MS) return hit.v;
  const pool = report.target.pool ?? null;
  const liquidityThen = report.observations.find((o) => o.kind === "pool_snapshot" && typeof o.value === "number")?.value as number | undefined;
  const calls: FollowUpResponse["calls"] = [];
  let priceAtWindowEnd: number | null = null, priceAtWindowEndTs: number | null = null, priceNow: number | null = null, priceNowTs: number | null = null, liquidityNow: number | null = null;

  if (pool && report.window) {
    const cfg = coingeckoConfigFromEnv();
    if (!cfg) throw new NotConfigured("COINGECKO_API_KEY is not configured on the server");
    let n = 0;
    const cg = new CoinGeckoSource(cfg, new Budget(3, 12_000), () => `N${++n}`, (c) => calls.push({ endpoint: c.endpoint, httpStatus: c.httpStatus, ok: c.ok }));
    const key = `${pool}:${report.window.end}`;
    const known = windowClose.get(key);
    const [then, now, details] = await Promise.all([
      known !== undefined ? Promise.resolve(null) : cg.poolOhlcv(pool, "minute", 5, 1, "Price at the end of the event window", report.window.end),
      cg.poolOhlcv(pool, "minute", 5, 1, "Latest 5-minute candle, to compare with the case"),
      cg.pool(pool, "Current pool liquidity, to compare with the case"),
    ]);
    if (known !== undefined) {
      if (known) ({ c: priceAtWindowEnd, t: priceAtWindowEndTs } = known);
    } else if (then?.call.ok) {
      const c = then.data?.at(-1);
      capped(windowClose, key, c ? { c: c.c, t: c.t } : null, MAX_WINDOW_CLOSES);
      if (c) { priceAtWindowEnd = c.c; priceAtWindowEndTs = c.t; }
    }
    const last = now.data?.at(-1);
    if (last) { priceNow = last.c; priceNowTs = last.t; }
    liquidityNow = details.data?.reserveUsd ?? null;
  }

  const v: FollowUpResponse = {
    ...computeFollowUp({ priceAtWindowEnd, priceAtWindowEndTs, priceNow, priceNowTs, liquidityThen: liquidityThen ?? null, liquidityNow, finishedAt: report.finishedAt, nowSec: Math.floor(nowMs / 1000) }),
    caseId: report.id,
    pool,
    checkedAt: new Date(nowMs).toISOString(),
    calls,
    attribution: "Powered by CoinGecko API",
  };
  for (const [id, e] of cache) if (nowMs - e.at >= TTL_MS) cache.delete(id);
  capped(cache, report.id, { at: nowMs, v }, MAX_FOLLOWUPS);
  return v;
}
