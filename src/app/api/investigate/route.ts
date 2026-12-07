import { NextResponse } from "next/server";
import { runInvestigation, NotConfigured } from "@/lib/server/run";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Simple per-instance limiter so a public demo cannot drain the API quota.
const hits = new Map<string, number[]>();
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 4;

function limited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > MAX_PER_WINDOW;
}

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (limited(ip)) return NextResponse.json({ error: "Too many investigations; wait a minute." }, { status: 429 });
  let address: string | undefined;
  try {
    const body = (await req.json()) as { address?: unknown };
    if (body.address !== undefined && typeof body.address !== "string") throw new Error();
    address = (body.address as string | undefined)?.trim() || undefined;
    if (address && address.length > 64) throw new Error();
  } catch {
    return NextResponse.json({ error: "Body must be JSON: { address?: string }" }, { status: 400 });
  }
  try {
    const report = await runInvestigation(address);
    return NextResponse.json(report, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    if (e instanceof NotConfigured) return NextResponse.json({ error: e.message }, { status: 503 });
    console.error("investigation failed", e instanceof Error ? e.message : "unknown");
    return NextResponse.json({ error: "Investigation failed unexpectedly" }, { status: 500 });
  }
}
