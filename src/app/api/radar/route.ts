import { NextResponse } from "next/server";
import { BOARDS, casesByPool, radarFresh } from "@/lib/server/radar";
import { ATTRIBUTION_TEXT, ATTRIBUTION_URL } from "@/lib/attribution";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/radar → the latest market snapshot on all boards (refreshed in the background every few minutes). */
export async function GET() {
  const st = await radarFresh();
  return NextResponse.json(
    {
      updatedAt: st.updatedAt,
      everyMin: st.everyMin,
      justUpdatedAt: st.justUpdatedAt,
      justEverySec: st.justEverySec,
      refreshes: st.refreshes,
      lastError: st.lastError,
      boards: Object.fromEntries(Object.entries(BOARDS).map(([k, b]) => [k, { title: b.title, about: b.about, rows: st.boards[k as keyof typeof BOARDS] }])),
      cases: await casesByPool(),
      calls: st.calls,
      attribution: { text: ATTRIBUTION_TEXT, url: ATTRIBUTION_URL },
    },
    { headers: { "cache-control": "no-store" } },
  );
}
