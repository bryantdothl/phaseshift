import { NextResponse } from "next/server";
import { runInvestigation, NotConfigured } from "@/lib/server/run";
import { VERDICT_RANK, nextTripwire, recentlyScanned, scanTick, summarize, updateTripwire } from "@/lib/server/store";
import { notifyCase } from "@/lib/server/notify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Autonomous scan, called by Vercel Cron or the GitHub Actions schedule with `Authorization: Bearer $CRON_SECRET`.
 * Odd ticks re-investigate the next tripwire and alert only if its Trade Guard verdict got worse.
 * Even ticks (or when no tripwire is set) discover a new pool, skipping pools investigated in the last 6 hours.
 * One investigation per call keeps each run inside the function time limit.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const tick = await scanTick();
    const trip = tick % 2 === 1 ? await nextTripwire() : null;
    if (trip) {
      const report = await runInvestigation({ address: trip.address }, { origin: "autonomous" });
      const s = summarize(report, "autonomous");
      const before = trip.lastVerdict;
      const now = report.guard.verdict;
      const worsened = before !== undefined && (VERDICT_RANK[now] ?? 0) > (VERDICT_RANK[before] ?? 0);
      const firstRed = before === undefined && now === "RED_FLAGS";
      await updateTripwire({ ...trip, lastVerdict: now, lastCaseId: report.id, lastCheckedAt: report.finishedAt });
      const alert = worsened || firstRed ? await notifyCase({ ...s, id: report.id }) : { telegram: "skipped", discord: "skipped" };
      return NextResponse.json({ mode: "tripwire", address: trip.address, before: before ?? null, after: now, fired: worsened || firstRed, case: s, alert });
    }
    const report = await runInvestigation({}, { origin: "autonomous", skipPool: (p) => recentlyScanned(p) });
    const s = summarize(report, "autonomous");
    const alert = report.hypotheses.length ? await notifyCase(s) : { telegram: "skipped", discord: "skipped" };
    return NextResponse.json({ mode: "discovery", case: s, alert });
  } catch (e) {
    if (e instanceof NotConfigured) return NextResponse.json({ error: e.message }, { status: 503 });
    console.error("scan failed", e instanceof Error ? e.message : "unknown");
    return NextResponse.json({ error: "scan failed" }, { status: 500 });
  }
}
