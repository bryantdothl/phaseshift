import { NextResponse } from "next/server";
import { NotConfigured } from "@/lib/server/run";
import { runScan } from "@/lib/server/scan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * External trigger for the autonomous scan (Vercel Cron or the GitHub Actions schedule), with
 * `Authorization: Bearer $CRON_SECRET`. The server also scans on its own schedule; runScan skips a call that
 * comes within four minutes of the previous investigation, so both triggers can be active without double work.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    return NextResponse.json(await runScan("cron"));
  } catch (e) {
    if (e instanceof NotConfigured) return NextResponse.json({ error: e.message }, { status: 503 });
    console.error("scan failed", e instanceof Error ? e.message : "unknown");
    return NextResponse.json({ error: "scan failed" }, { status: 500 });
  }
}
