import { NextResponse } from "next/server";
import { getCase } from "@/lib/server/store";
import { followUpFor } from "@/lib/server/followup";
import { NotConfigured } from "@/lib/server/run";
import { clientKey, limited } from "@/lib/server/ratelimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/cases/{id}/followup → price and liquidity now against the values in the case (cached 5 minutes). */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (limited(`follow:${clientKey(req)}`, 30, 60_000)) return NextResponse.json({ error: "Too many requests; wait a minute." }, { status: 429 });
  const { id } = await ctx.params;
  const c = await getCase(id);
  if (!c) return NextResponse.json({ error: "case not found" }, { status: 404 });
  try {
    return NextResponse.json(await followUpFor(c.report), { headers: { "cache-control": "no-store" } });
  } catch (e) {
    if (e instanceof NotConfigured) return NextResponse.json({ error: e.message }, { status: 503 });
    console.error("follow-up failed", e instanceof Error ? e.message : "unknown");
    return NextResponse.json({ error: "Follow-up check failed" }, { status: 500 });
  }
}
