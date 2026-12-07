import { rankScreens, screenCandles, type Screen } from "@/engine/watchlist";
import type { RadarRow } from "@/engine/radar";
import { CoinGeckoSource, coingeckoConfigFromEnv } from "@/lib/coingecko/client";
import { Budget } from "@/lib/http";
import { radarState } from "./radar";

/**
 * Every few minutes, around the clock: take the radar's top movers and newest pools, pull each pool's
 * 5-minute candles from CoinGecko and keep the ones the agent can actually analyse right now.
 */
export interface WatchItem {
  row: RadarRow;
  board: "moving" | "new";
  screen: Screen;
  screenedAt: string;
}

export interface WatchState {
  enabled: boolean;
  everyMin: number;
  running: boolean;
  runs: number;
  updatedAt: string | null;
  lastError: string | null;
  items: WatchItem[];
  calls: number;
}

const g = globalThis as unknown as { __psWatch?: WatchState };
export const watchState: WatchState = (g.__psWatch ??= { enabled: false, everyMin: 5, running: false, runs: 0, updatedAt: null, lastError: null, items: [], calls: 0 });

export const SCREEN_MOVING = 8;
export const SCREEN_NEW = 4;

/** Pools to screen: the top movers and the newest pools from the radar snapshot, without duplicates. */
export function pickCandidates(moving: RadarRow[], fresh: RadarRow[]): { row: RadarRow; board: "moving" | "new" }[] {
  const out: { row: RadarRow; board: "moving" | "new" }[] = [];
  const seen = new Set<string>();
  for (const [rows, board, n] of [[moving, "moving", SCREEN_MOVING], [fresh, "new", SCREEN_NEW]] as const) {
    let k = 0;
    for (const row of rows) {
      if (k >= n) break;
      if (seen.has(row.pool)) continue;
      seen.add(row.pool);
      out.push({ row, board });
      k++;
    }
  }
  return out;
}

export async function refreshWatchlist(nowMs = Date.now()): Promise<WatchState> {
  if (watchState.running) return watchState;
  const cfg = coingeckoConfigFromEnv();
  if (!cfg) {
    watchState.lastError = "COINGECKO_API_KEY is not configured on the server";
    return watchState;
  }
  const cands = pickCandidates(radarState.boards.moving, radarState.boards.new);
  if (!cands.length) {
    watchState.lastError = "Waiting for the first radar snapshot";
    return watchState;
  }
  watchState.running = true;
  let n = 0;
  const cg = new CoinGeckoSource(cfg, new Budget(cands.length + 2, 30_000), () => `W${++n}`, () => {
    watchState.calls += 1;
  });
  try {
    const nowSec = Math.floor(nowMs / 1000);
    const screened = await Promise.all(
      cands.map(async ({ row, board }) => {
        const oh = await cg.poolOhlcv(row.pool, "minute", 5, 300, `Watchlist screen: ${row.name}`);
        return { row, board, screen: screenCandles(oh.call.ok ? oh.data : null, nowSec), screenedAt: new Date(nowMs).toISOString() };
      }),
    );
    watchState.items = rankScreens(screened);
    watchState.updatedAt = new Date(nowMs).toISOString();
    watchState.runs += 1;
    watchState.lastError = screened.every((s) => s.screen.state === "no_data") ? "CoinGecko returned no candles this round" : null;
  } catch (e) {
    watchState.lastError = e instanceof Error ? e.message : "watchlist refresh failed";
  } finally {
    watchState.running = false;
  }
  return watchState;
}

export function startWatchlist(): void {
  if (watchState.enabled || !process.env.COINGECKO_API_KEY) return;
  const raw = Number(process.env.PHASESHIFT_WATCHLIST_EVERY_MIN);
  watchState.everyMin = Number.isFinite(raw) && raw > 0 ? Math.min(Math.max(raw, 2), 60) : 5;
  watchState.enabled = true;
  // first run shortly after the first radar snapshot
  setTimeout(() => void refreshWatchlist(), 20_000).unref?.();
  setInterval(() => void refreshWatchlist(), watchState.everyMin * 60_000).unref?.();
}

/** The strongest analysable pool that the autonomous scan has not investigated recently, if any. */
export async function nextReadyPool(skip: (pool: string) => Promise<boolean>): Promise<string | null> {
  for (const it of watchState.items) {
    if (it.screen.state !== "ready") break;
    if (!(await skip(it.row.pool))) return it.row.pool;
  }
  return null;
}
