import { NextResponse } from "next/server";
import { listCases, storeKind } from "@/lib/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ store: storeKind(), cases: await listCases(50) }, { headers: { "cache-control": "no-store" } });
}
