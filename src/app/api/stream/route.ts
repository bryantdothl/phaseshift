import { latestTicks, streamState, watch } from "@/lib/server/stream";
import { clientKey, limited } from "@/lib/server/ratelimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/**
 * GET /api/stream?tokens=<mint>,<mint>…  → text/event-stream
 * Live prices from CoinGecko's WebSocket, pushed every second while the page is open.
 * Events: "tick" (token, priceUsd, change24hPct, volume24hUsd, reserveUsd, t) and "status".
 */
export async function GET(req: Request) {
  if (limited(`stream:${clientKey(req)}`, 20, 60_000)) return new Response("Too many stream requests; wait a minute.", { status: 429 });
  const tokens = [...new Set((new URL(req.url).searchParams.get("tokens") ?? "").split(",").map((t) => t.trim()).filter((t) => ADDRESS.test(t)))].slice(0, 40);
  const enc = new TextEncoder();
  let stop = () => {};
  const body = new ReadableStream({
    start(controller) {
      const sent = new Map<string, number>();
      const write = (event: string, data: unknown) => {
        try {
          controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          stop();
        }
      };
      watch(tokens);
      write("status", streamState());
      let n = 0;
      const timer = setInterval(() => {
        n += 1;
        if (n % 20 === 0) watch(tokens);
        for (const t of latestTicks(tokens)) {
          if (sent.get(t.token) === t.receivedAt) continue;
          sent.set(t.token, t.receivedAt);
          write("tick", t);
        }
        if (n % 5 === 0) write("status", streamState());
        // close after 10 minutes; the browser reconnects on its own
        if (n >= 600) stop();
      }, 1000);
      stop = () => {
        clearInterval(timer);
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };
      req.signal.addEventListener("abort", () => stop());
    },
    cancel() {
      stop();
    },
  });
  return new Response(body, {
    headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", connection: "keep-alive", "x-accel-buffering": "no" },
  });
}
