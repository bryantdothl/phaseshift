import { NextResponse } from "next/server";
import { runInvestigation, NotConfigured } from "@/lib/server/run";
import { clientKey, limited } from "@/lib/server/ratelimit";
import { ADDRESS_HINT, isSolanaAddress } from "@/lib/address";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;


interface Body {
  address?: string;
  at?: number;
}

function parseBody(raw: unknown): Body | null {
  if (typeof raw !== "object" || raw === null) return null;
  const b = raw as Record<string, unknown>;
  if (b.address !== undefined && typeof b.address !== "string") return null;
  if (b.at !== undefined && (typeof b.at !== "number" || !Number.isFinite(b.at))) return null;
  const address = (b.address as string | undefined)?.trim() || undefined;
  if (address && address.length > 64) return null;
  return { address, at: b.at as number | undefined };
}

/**
 * POST /api/investigate  { address?: string, at?: unix seconds }
 * ?stream=1 returns NDJSON: {"type":"stage",...} and {"type":"call",...} as they happen, then {"type":"report",...}.
 */
export async function POST(req: Request) {
  if (limited(`inv:${clientKey(req)}`)) return NextResponse.json({ error: "Too many investigations; wait a minute." }, { status: 429 });
  let body: Body | null;
  try {
    body = parseBody(await req.json());
  } catch {
    body = null;
  }
  if (!body) return NextResponse.json({ error: "Body must be JSON: { address?: string, at?: number }" }, { status: 400 });
  if (body.address && !isSolanaAddress(body.address)) return NextResponse.json({ error: ADDRESS_HINT }, { status: 400 });
  const stream = new URL(req.url).searchParams.get("stream") === "1";

  if (!stream) {
    try {
      return NextResponse.json(await runInvestigation(body), { headers: { "cache-control": "no-store" } });
    } catch (e) {
      if (e instanceof NotConfigured) return NextResponse.json({ error: e.message }, { status: 503 });
      console.error("investigation failed", e instanceof Error ? e.message : "unknown");
      return NextResponse.json({ error: "Investigation failed unexpectedly" }, { status: 500 });
    }
  }

  const enc = new TextEncoder();
  const out = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      const send = (o: unknown) => ctrl.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      try {
        const report = await runInvestigation(body!, {
          onStage: (s) => send({ type: "stage", stage: s.stage, status: s.status, notes: s.notes }),
          onCall: (c) => send({ type: "call", id: c.id, provider: c.provider, purpose: c.purpose, ok: c.ok, httpStatus: c.httpStatus }),
        });
        send({ type: "report", report });
      } catch (e) {
        if (e instanceof NotConfigured) send({ type: "error", status: 503, error: e.message });
        else {
          console.error("investigation failed", e instanceof Error ? e.message : "unknown");
          send({ type: "error", status: 500, error: "Investigation failed unexpectedly" });
        }
      } finally {
        ctrl.close();
      }
    },
  });
  return new Response(out, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
}
