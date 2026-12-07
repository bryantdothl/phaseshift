import Workspace from "./Workspace";
import AutoScan from "./AutoScan";
import ReadyList, { type WatchPayload } from "./ReadyList";
import { watchState } from "@/lib/server/watchlist";
import { casesByPool } from "@/lib/server/radar";
import { getCase, listCases } from "@/lib/server/store";

export const dynamic = "force-dynamic";

/** The home page opens on the most recent finished case, so a first-time visitor sees a real result before typing anything. */
export default async function Home() {
  let featured;
  try {
    const latest = (await listCases(10)).find((c) => c.stopReason === "evidence_sufficient");
    featured = latest ? (await getCase(latest.id))?.report : undefined;
  } catch {
    featured = undefined;
  }
  const ready: WatchPayload = { updatedAt: watchState.updatedAt, everyMin: watchState.everyMin, runs: watchState.runs, lastError: watchState.lastError, items: watchState.items, cases: await casesByPool().catch(() => ({})) };
  return (
    <Workspace
      featured={featured}
      status={
        <>
          <ReadyList initial={ready} compact />
          <AutoScan />
        </>
      }
    />
  );
}
