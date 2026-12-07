import { NextResponse } from "next/server";
import { getCase } from "@/lib/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const c = await getCase(id);
  return c ? NextResponse.json(c.report) : NextResponse.json({ error: "case not found" }, { status: 404 });
}
