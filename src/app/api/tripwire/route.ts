import { NextResponse } from "next/server";
import { clientKey, limited } from "@/lib/server/ratelimit";
import { listTripwires, setTripwire, storeKind } from "@/lib/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** GET: active tripwires with their last verdict. */
export async function GET() {
  return NextResponse.json({ store: storeKind(), tripwires: await listTripwires() }, { headers: { "cache-control": "no-store" } });
}

/** POST { address, label? }: ask the autonomous scanner to keep re-investigating a token for 7 days. */
export async function POST(req: Request) {
  if (limited(`trip:${clientKey(req)}`, 5, 60_000)) return NextResponse.json({ error: "Too many requests; wait a minute." }, { status: 429 });
  let body: { address?: unknown; label?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Body must be JSON: { address, label? }" }, { status: 400 });
  }
  const address = typeof body.address === "string" ? body.address.trim() : "";
  if (!BASE58.test(address)) return NextResponse.json({ error: "address must be a Solana address" }, { status: 400 });
  const label = typeof body.label === "string" ? body.label.slice(0, 40) : undefined;
  const ok = await setTripwire(address, label);
  if (!ok) return NextResponse.json({ error: "Tripwire list is full (25)" }, { status: 409 });
  return NextResponse.json({ ok: true, address, expiresInDays: 7, store: storeKind() });
}
