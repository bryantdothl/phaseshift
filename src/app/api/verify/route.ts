import { NextResponse } from "next/server";
import { NotConfigured } from "@/lib/server/run";
import { runAndStoreVerify, verifyState } from "@/lib/server/verify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

let last = 0;

/** GET /api/verify: live access check of every endpoint PHASESHIFT uses. Throttled to once per 30s. */
export async function GET() {
  if (Date.now() - last < 30_000) return NextResponse.json({ error: "Verification ran recently; retry in 30s.", last: verifyState.last }, { status: 429 });
  last = Date.now();
  try {
    return NextResponse.json(await runAndStoreVerify("request"), { headers: { "cache-control": "no-store" } });
  } catch (e) {
    if (e instanceof NotConfigured) return NextResponse.json({ error: e.message }, { status: 503 });
    console.error("verify failed", e instanceof Error ? e.message : "unknown");
    return NextResponse.json({ error: "Verification failed unexpectedly" }, { status: 500 });
  }
}
