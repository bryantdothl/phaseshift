import { ADDRESS_HINT, isSolanaAddress } from "@/lib/address";
import { NextResponse } from "next/server";
import { investigateOrReuse, recentCase, NotConfigured } from "@/lib/server/run";
import { clientKey, limited } from "@/lib/server/ratelimit";
import { reportLabel } from "@/engine/labels";
import { tradeAction } from "@/engine/fillcheck";
import { parseFillParams, runFillCheck } from "@/lib/server/fill";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET /api/guard?address=<mint or pool>[&side=buy|sell&quotePrice=<USD>&sizeUsd=<USD>]
 * Pre-trade gate for bots: { verdict, reasons, evidence, rules, caseId, caseUrl, action }.
 * With a quote, also runs the Fill Check and folds both into action = allow | review | block.
 * Deterministic and evidence-linked; not a price prediction or financial advice.
 */
export async function GET(req: Request) {
  const address = new URL(req.url).searchParams.get("address")?.trim();
  if (!address) return NextResponse.json({ error: "address query parameter is required" }, { status: 400 });
  if (!isSolanaAddress(address)) return NextResponse.json({ error: ADDRESS_HINT }, { status: 400 });
  const q = new URL(req.url).searchParams;
  const wantsFill = q.has("quotePrice");
  const fp = wantsFill ? parseFillParams(q) : null;
  if (typeof fp === "string") return NextResponse.json({ error: fp }, { status: 400 });
  const fresh = q.get("fresh") === "1";
  const cached = fresh ? null : await recentCase(address);
  if (!cached && limited(`inv:${clientKey(req)}`)) return NextResponse.json({ error: "Too many investigations; wait a minute." }, { status: 429 });
  try {
    const r = cached ?? (await investigateOrReuse({ address }, {}, { fresh: true }));
    const fill = fp ? await runFillCheck(fp.token, fp.input) : null;
    const base = process.env.PUBLIC_BASE_URL?.replace(/\/$/, "") ?? new URL(req.url).origin;
    return NextResponse.json(
      {
        caseId: r.id,
        caseUrl: `${base}/case/${r.id}`,
        dataState: reportLabel(r),
        retrievedAt: r.finishedAt,
        ...(r.reuse ? { reusedCaseAgeSec: r.reuse.ageSec } : {}),
        target: r.target,
        ...r.guard,
        fill,
        action: tradeAction(r.guard.verdict, fill?.verdict ?? null),
        attribution: r.attribution,
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (e) {
    if (e instanceof NotConfigured) return NextResponse.json({ error: e.message }, { status: 503 });
    console.error("guard failed", e instanceof Error ? e.message : "unknown");
    return NextResponse.json({ error: "Guard failed unexpectedly" }, { status: 500 });
  }
}
