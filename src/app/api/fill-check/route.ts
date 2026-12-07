import { NextResponse } from "next/server";
import { NotConfigured } from "@/lib/server/run";
import { parseFillParams, runFillCheck } from "@/lib/server/fill";
import { clientKey, limited } from "@/lib/server/ratelimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/fill-check?address=<mint>&side=buy|sell&quotePrice=<USD per token>[&sizeUsd=][&maxExcessPct=3]
 * Compares a swap quote with CoinGecko's live on-chain price and the pool depth. One API call.
 */
export async function GET(req: Request) {
  if (limited(`fill:${clientKey(req)}`, 60, 60_000)) return NextResponse.json({ error: "Too many requests; wait a minute." }, { status: 429 });
  const p = parseFillParams(new URL(req.url).searchParams);
  if (typeof p === "string") return NextResponse.json({ error: p }, { status: 400 });
  try {
    return NextResponse.json(await runFillCheck(p.token, p.input), { headers: { "cache-control": "no-store" } });
  } catch (e) {
    if (e instanceof NotConfigured) return NextResponse.json({ error: e.message }, { status: 503 });
    console.error("fill check failed", e instanceof Error ? e.message : "unknown");
    return NextResponse.json({ error: "Fill check failed unexpectedly" }, { status: 500 });
  }
}
