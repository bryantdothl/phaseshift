import { NextResponse } from "next/server";
import { watchState } from "@/lib/server/watchlist";
import { casesByPool } from "@/lib/server/radar";
import { ATTRIBUTION_TEXT, ATTRIBUTION_URL } from "@/lib/attribution";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/watchlist → pools screened in the last few minutes, ready-to-analyse first, with any existing case verdict. */
export async function GET() {
  return NextResponse.json(
    {
      updatedAt: watchState.updatedAt,
      everyMin: watchState.everyMin,
      runs: watchState.runs,
      lastError: watchState.lastError,
      items: watchState.items,
      cases: await casesByPool(),
      attribution: { text: ATTRIBUTION_TEXT, url: ATTRIBUTION_URL },
    },
    { headers: { "cache-control": "no-store" } },
  );
}
