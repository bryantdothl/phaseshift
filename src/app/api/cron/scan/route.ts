import { NextResponse } from "next/server";
import { runInvestigation, NotConfigured } from "@/lib/server/run";
import { recentlyScanned, summarize } from "@/lib/server/store";
import { notifyCase } from "@/lib/server/notify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Autonomous scan: discover → investigate → archive → alert. Called by Vercel Cron or the GitHub Actions
 * schedule with `Authorization: Bearer $CRON_SECRET`. Pools investigated in the last 6 hours are skipped.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const report = await runInvestigation({}, { origin: "autonomous", skipPool: (p) => recentlyScanned(p) });
    const s = summarize(report, "autonomous");
    const alert = report.hypotheses.length ? await notifyCase(s) : { telegram: "skipped", discord: "skipped" };
    return NextResponse.json({ case: s, alert });
  } catch (e) {
    if (e instanceof NotConfigured) return NextResponse.json({ error: e.message }, { status: 503 });
    console.error("scan failed", e instanceof Error ? e.message : "unknown");
    return NextResponse.json({ error: "scan failed" }, { status: 500 });
  }
}
