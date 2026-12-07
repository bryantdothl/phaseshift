import { toRadarRow, type Board, type RadarRow } from "@/engine/radar";
import { CoinGeckoSource, coingeckoConfigFromEnv } from "@/lib/coingecko/client";
import { Budget } from "@/lib/http";
import { listCases } from "@/lib/server/store";

/** What each board asks CoinGecko's on-chain megafilter for (Solana only, 20 pools per page). */
export const BOARDS: Record<Board, { title: string; about: string; params: Record<string, string | number>; pages: number }> = {
  moving: {
    title: "Moving now",
    about: "CoinGecko's 1-hour trending rank for Solana pools with at least $20k liquidity and $50k 24h volume.",
    params: { sort: "h1_trending", reserve_in_usd_min: 20_000, h24_volume_usd_min: 50_000 },
    pages: 2,
  },
  volume: {
    title: "Most volume",
    about: "Solana pools with the highest 24h volume and at least $50k liquidity.",
    params: { sort: "h24_volume_usd_desc", reserve_in_usd_min: 50_000 },
    pages: 2,
  },
  new: {
    title: "New pools",
    about: "Pools created in the last 24 hours with at least $10k liquidity and $20k 24h volume, by 1-hour trending rank.",
    params: { sort: "h1_trending", pool_created_hour_max: 24, reserve_in_usd_min: 10_000, h24_volume_usd_min: 20_000 },
    pages: 1,
  },
};

export interface RadarState {
  enabled: boolean;
  everyMin: number;
  refreshing: boolean;
  refreshes: number;
  updatedAt: string | null;
  lastError: string | null;
  boards: Record<Board, RadarRow[]>;
  calls: { endpoint: string; httpStatus: number | null; ok: boolean; latencyMs: number | null }[];
}

const g = globalThis as unknown as { __psRadar?: RadarState };
export const radarState: RadarState = (g.__psRadar ??= {
  enabled: false,
  everyMin: 2,
  refreshing: false,
  refreshes: 0,
  updatedAt: null,
  lastError: null,
  boards: { moving: [], volume: [], new: [] },
  calls: [],
});

export async function refreshRadar(nowMs = Date.now()): Promise<RadarState> {
  if (radarState.refreshing) return radarState;
  const cfg = coingeckoConfigFromEnv();
  if (!cfg) {
    radarState.lastError = "COINGECKO_API_KEY is not configured on the server";
    return radarState;
  }
  radarState.refreshing = true;
  const calls: RadarState["calls"] = [];
  let n = 0;
  const cg = new CoinGeckoSource(cfg, new Budget(8, 25_000), () => `R${++n}`, (c) => calls.push({ endpoint: c.endpoint, httpStatus: c.httpStatus, ok: c.ok, latencyMs: c.latencyMs ?? null }));
  try {
    const jobs = (Object.keys(BOARDS) as Board[]).flatMap((b) =>
      Array.from({ length: BOARDS[b].pages }, (_, i) => cg.megafilter({ ...BOARDS[b].params, page: i + 1 }, `Radar: ${BOARDS[b].title}, page ${i + 1}`).then((r) => ({ b, r }))),
    );
    const results = await Promise.all(jobs);
    const next: Record<Board, RadarRow[]> = { moving: [], volume: [], new: [] };
    let anyOk = false;
    for (const { b, r } of results) {
      if (!r.data) continue;
      anyOk = true;
      for (const p of r.data) if (!next[b].some((x) => x.pool === p.address)) next[b].push(toRadarRow(p, nowMs));
    }
    if (anyOk) {
      radarState.boards = next;
      radarState.updatedAt = new Date(nowMs).toISOString();
      radarState.lastError = results.every(({ r }) => r.call.ok) ? null : "Some board pages did not load; showing what did.";
    } else {
      radarState.lastError = "CoinGecko did not return pools; keeping the previous snapshot.";
    }
    radarState.refreshes += 1;
    radarState.calls = calls;
  } catch (e) {
    radarState.lastError = e instanceof Error ? e.message : "radar refresh failed";
  } finally {
    radarState.refreshing = false;
  }
  return radarState;
}

/** Refreshes now if the snapshot is older than the interval. */
export async function radarFresh(): Promise<RadarState> {
  const age = radarState.updatedAt ? Date.now() - Date.parse(radarState.updatedAt) : Infinity;
  if (age > radarState.everyMin * 60_000) await refreshRadar();
  return radarState;
}

export function startRadar(): void {
  if (radarState.enabled || !process.env.COINGECKO_API_KEY) return;
  const raw = Number(process.env.PHASESHIFT_RADAR_EVERY_MIN);
  radarState.everyMin = Number.isFinite(raw) && raw > 0 ? Math.min(Math.max(raw, 1), 60) : 2;
  radarState.enabled = true;
  setTimeout(() => void refreshRadar(), 5_000).unref?.();
  setInterval(() => void refreshRadar(), radarState.everyMin * 60_000).unref?.();
}

export type CaseMark = { id: string; guard?: string; createdAt: string };

/** Latest case per pool, so the radar can show which pools PHASESHIFT already investigated. */
export async function casesByPool(): Promise<Record<string, CaseMark>> {
  const out: Record<string, CaseMark> = {};
  for (const c of await listCases(100)) if (c.pool && !out[c.pool]) out[c.pool] = { id: c.id, guard: c.guard, createdAt: c.createdAt };
  return out;
}
