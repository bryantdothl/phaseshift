import { ATTRIBUTION_TEXT, ATTRIBUTION_URL } from "@/lib/attribution";
import { NextResponse } from "next/server";
import { scanState } from "@/lib/server/scan";
import { keepWarmState } from "@/lib/server/keepwarm";
import { streamState } from "@/lib/server/stream";
import { radarState } from "@/lib/server/radar";
import { watchState } from "@/lib/server/watchlist";
import { verifyState } from "@/lib/server/verify";
import { storeKind } from "@/lib/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Health and autonomy status. Cheap: no data-source calls. Used by the keepalive workflow and the case feed. */
export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      now: new Date().toISOString(),
      uptimeSec: Math.round(process.uptime()),
      dataSource: process.env.COINGECKO_API_KEY ? "configured" : "missing COINGECKO_API_KEY",
      archive: storeKind(),
      autonomousScan: scanState,
      radar: { enabled: radarState.enabled, everyMin: radarState.everyMin, justLaunchedEverySec: radarState.justEverySec, justLaunchedUpdatedAt: radarState.justUpdatedAt, justLaunched: radarState.boards.just.length, refreshes: radarState.refreshes, updatedAt: radarState.updatedAt, lastError: radarState.lastError },
      watchlist: { enabled: watchState.enabled, everyMin: watchState.everyMin, runs: watchState.runs, updatedAt: watchState.updatedAt, ready: watchState.items.filter((i) => i.screen.state === "ready").length, screened: watchState.items.length, lastError: watchState.lastError },
      selfCheck: verifyState.last ? { checkedAt: verifyState.last.checkedAt, ok: verifyState.last.results.filter((r) => r.ok).length, total: verifyState.last.results.length, trigger: verifyState.trigger } : null,
      livePrices: streamState(),
      keepWarm: { enabled: keepWarmState.enabled, everyMin: keepWarmState.everyMin, pings: keepWarmState.pings, lastPingAt: keepWarmState.lastPingAt, lastStatus: keepWarmState.lastStatus, lastError: keepWarmState.lastError },
      attribution: { text: ATTRIBUTION_TEXT, url: ATTRIBUTION_URL },
    },
    { headers: { "cache-control": "no-store" } },
  );
}
