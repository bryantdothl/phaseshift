import { NextResponse } from "next/server";
import { handleMcp } from "@/lib/server/mcp";
import { clientKey } from "@/lib/server/ratelimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** MCP endpoint (Streamable HTTP, JSON responses). Add with: claude mcp add --transport http phaseshift <url>/api/mcp */
export async function POST(req: Request) {
  const caller = clientKey(req);
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }
  if (Array.isArray(body)) {
    if (body.length > 10) return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Batch too large" } }, { status: 400 });
    const out = (await Promise.all(body.map((m) => handleMcp(m, caller)))).filter(Boolean);
    return out.length ? NextResponse.json(out) : new Response(null, { status: 202 });
  }
  const res = await handleMcp(body as Parameters<typeof handleMcp>[0], caller);
  return res ? NextResponse.json(res) : new Response(null, { status: 202 });
}

export async function GET() {
  return new Response("PHASESHIFT MCP endpoint: POST JSON-RPC 2.0 messages here.", { status: 405, headers: { allow: "POST" } });
}
