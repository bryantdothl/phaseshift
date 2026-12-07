import Workspace from "./Workspace";
import AutoScan from "./AutoScan";
import ReadyList, { type WatchPayload } from "./ReadyList";
import { watchState } from "@/lib/server/watchlist";
import { casesByPool } from "@/lib/server/radar";
import { getCase, listCases } from "@/lib/server/store";

export const dynamic = "force-dynamic";

/**
 * The home page opens on the newest case the agent opened by itself on a pool that is moving now, so a visitor sees
 * current work rather than a fixed example; a person's latest case, then the published example, are the fallbacks.
 */
export default async function Home() {
  let featured;
  let featuredBy: "agent" | "person" | null = null;
  try {
    const recent = (await listCases(30)).filter((c) => c.stopReason === "evidence_sufficient");
    const pick = recent.find((c) => c.origin === "autonomous") ?? recent[0];
    featured = pick ? (await getCase(pick.id))?.report : undefined;
    featuredBy = pick ? (pick.origin === "autonomous" ? "agent" : "person") : null;
  } catch {
    featured = undefined;
  }
  // "Try it" uses the strongest pool on the Ready list right now; the published example only when nothing is ready yet.
  const top = watchState.items.find((i) => i.screen?.state === "ready");
  const trySample = top ? { address: top.row.pool, symbol: top.row.symbol } : undefined;
  const ready: WatchPayload = { updatedAt: watchState.updatedAt, everyMin: watchState.everyMin, runs: watchState.runs, lastError: watchState.lastError, items: watchState.items, cases: await casesByPool().catch(() => ({})) };
  return (
    <Workspace
      featured={featured}
      featuredBy={featuredBy}
      trySample={trySample}
      status={
        <>
          <ReadyList initial={ready} compact />
          <AutoScan />
        </>
      }
    />
  );
}
