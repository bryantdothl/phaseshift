import { NextResponse } from "next/server";
import { runInvestigation, NotConfigured } from "@/lib/server/run";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Per-instance limiter so a public demo cannot drain the API quota.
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
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (limited(ip)) return NextResponse.json({ error: "Too many investigations; wait a minute." }, { status: 429 });
  let body: Body | null;
  try {
    body = parseBody(await req.json());
  } catch {
    body = null;
  }
  if (!body) return NextResponse.json({ error: "Body must be JSON: { address?: string, at?: number }" }, { status: 400 });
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
