import { ATTRIBUTION_TEXT, ATTRIBUTION_URL } from "@/lib/attribution";
import { NextResponse } from "next/server";
import { scanState } from "@/lib/server/scan";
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
      attribution: { text: ATTRIBUTION_TEXT, url: ATTRIBUTION_URL },
    },
    { headers: { "cache-control": "no-store" } },
  );
}
