import "server-only";
import type { InvestigationReport } from "@/engine/types";
import { signatureOf, type Signature } from "@/engine/memory";

/**
 * Case archive. Uses Upstash Redis REST (also what Vercel's KV integration provides) when configured,
 * otherwise an in-memory map that lasts only as long as the server instance. The UI labels which one is active.
 */
export interface CaseSummary {
  id: string;
  createdAt: string;
  origin: "user" | "autonomous" | "mcp";
  symbol?: string;
  token?: string;
  pool?: string;
  dex?: string;
  move?: string;
  supported: string[];
  contradicted: string[];
  stopReason: string;
  guard?: string;
  signature?: Signature;
}

const TTL = 60 * 60 * 24 * 30;
const mem = { cases: new Map<string, string>(), list: [] as string[], seen: new Map<string, number>() };

function redisConfig(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

export function storeKind(): "redis" | "memory" {
  return redisConfig() ? "redis" : "memory";
}

async function redis(cmd: (string | number)[]): Promise<unknown> {
  const cfg = redisConfig()!;
  const res = await fetch(cfg.url, { method: "POST", headers: { authorization: `Bearer ${cfg.token}`, "content-type": "application/json" }, body: JSON.stringify(cmd), cache: "no-store" });
  if (!res.ok) throw new Error(`store HTTP ${res.status}`);
  return ((await res.json()) as { result: unknown }).result;
}

export function summarize(r: InvestigationReport, origin: CaseSummary["origin"]): CaseSummary {
  const move = r.observations.find((o) => o.kind === "price_return" && o.time.origin === "window");
  return {
    id: r.id,
    createdAt: r.finishedAt,
    origin,
    symbol: r.target.symbol,
    token: r.target.token,
    pool: r.target.pool,
    dex: r.target.dex,
    move: typeof move?.value === "number" ? `${((Math.exp(move.value) - 1) * 100).toFixed(1)}%` : undefined,
    supported: r.hypotheses.filter((h) => h.status === "SUPPORTED").map((h) => h.title),
    contradicted: r.hypotheses.filter((h) => h.status === "CONTRADICTED").map((h) => h.title),
    stopReason: r.stopReason,
    guard: r.guard?.verdict,
    signature: signatureOf(r.hypotheses, directionOf(r)),
  };
}

export function directionOf(r: InvestigationReport): "up" | "down" | null {
  const ret = r.observations.find((o) => o.kind === "price_return" && o.time.origin === "window");
  return typeof ret?.value === "number" ? (ret.value < 0 ? "down" : "up") : null;
}

export async function saveCase(r: InvestigationReport, origin: CaseSummary["origin"]): Promise<void> {
  const payload = JSON.stringify({ report: r, summary: summarize(r, origin) });
  if (storeKind() === "redis") {
    await redis(["SET", `case:${r.id}`, payload, "EX", TTL]);
    await redis(["LPUSH", "cases", r.id]);
    await redis(["LTRIM", "cases", 0, 199]);
  } else {
    mem.cases.set(r.id, payload);
    mem.list.unshift(r.id);
    mem.list = mem.list.slice(0, 200);
  }
}

export async function getCase(id: string): Promise<{ report: InvestigationReport; summary: CaseSummary } | null> {
  if (!/^PS-[A-Z0-9]{4,20}$/.test(id)) return null;
  const raw = storeKind() === "redis" ? ((await redis(["GET", `case:${id}`])) as string | null) : (mem.cases.get(id) ?? null);
  return raw ? JSON.parse(raw) : null;
}

export async function listCases(limit = 50): Promise<CaseSummary[]> {
  const ids = storeKind() === "redis" ? ((await redis(["LRANGE", "cases", 0, limit - 1])) as string[]) : mem.list.slice(0, limit);
  const out: CaseSummary[] = [];
  for (const id of ids) {
    const c = await getCase(id);
    if (c) out.push(c.summary);
  }
  return out;
}

/** Returns true if this pool was investigated autonomously within the cooldown, and marks it otherwise. */
export async function recentlyScanned(pool: string, cooldownSec = 6 * 3600): Promise<boolean> {
  if (storeKind() === "redis") {
    const r = await redis(["SET", `seen:${pool}`, "1", "EX", cooldownSec, "NX"]);
    return r === null;
  }
  const t = mem.seen.get(pool);
  if (t && Date.now() - t < cooldownSec * 1000) return true;
  mem.seen.set(pool, Date.now());
  return false;
}
