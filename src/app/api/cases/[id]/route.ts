import { NextResponse } from "next/server";
import { reportToMarkdown } from "@/engine/markdown";
import { getCase } from "@/lib/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/cases/{id} → report JSON; ?format=md → Markdown report. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const c = await getCase(id);
  if (!c) return NextResponse.json({ error: "case not found" }, { status: 404 });
  if (new URL(req.url).searchParams.get("format") === "md") {
    const base = process.env.PUBLIC_BASE_URL ?? new URL(req.url).origin;
    return new Response(reportToMarkdown(c.report, base, { archived: true }), { headers: { "content-type": "text/markdown; charset=utf-8", "content-disposition": `attachment; filename="${id}.md"` } });
  }
  return NextResponse.json(c.report);
}
