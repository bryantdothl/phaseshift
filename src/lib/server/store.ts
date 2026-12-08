import "server-only";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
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
  /** Committed to the repository under docs/cases, not only in the live archive. */
  published?: boolean;
}

const TTL = 60 * 60 * 24 * 30;
// One in-memory archive per process. Next.js bundles the startup hook (instrumentation) separately from the routes,
// so module-level state would give the scheduler and the website two different archives; globalThis is shared.
const shared = globalThis as unknown as {
  __psMem?: { cases: Map<string, string>; list: string[]; seen: Map<string, number> };
  __psTrip?: { trip: Map<string, Tripwire>; rot: string[]; counter: number };
};
const mem = (shared.__psMem ??= { cases: new Map<string, string>(), list: [] as string[], seen: new Map<string, number>() });

/**
 * Reads one Redis setting, tolerating the ways a value is commonly pasted: wrapped in quotes, or as a whole
 * .env block (`UPSTASH_REDIS_REST_URL="…"` and `UPSTASH_REDIS_REST_TOKEN="…"` on two lines) in one field.
 */
export function envValue(name: string, ...alt: string[]): string | undefined {
  for (const key of [name, ...alt]) {
    const raw = process.env[key];
    if (!raw) continue;
    const block = new RegExp(`(?:^|\\n)\\s*${key}\\s*=\\s*(.+)`).exec(raw);
    const v = (block ? block[1]! : raw).split("\n")[0]!.trim().replace(/^["']|["']$/g, "").trim();
    if (v) return v;
  }
  return undefined;
}

function redisConfig(): { url: string; token: string } | null {
  const url = envValue("UPSTASH_REDIS_REST_URL", "KV_REST_API_URL");
  const token = envValue("UPSTASH_REDIS_REST_TOKEN", "KV_REST_API_TOKEN");
  if (!url || !token || !/^https:\/\//.test(url) || /\s/.test(token)) return null;
  return { url: url.replace(/\/$/, ""), token };
}

export function storeKind(): "redis" | "memory" {
  return redisConfig() ? "redis" : "memory";
}

async function redis(cmd: (string | number)[]): Promise<unknown> {
  const cfg = redisConfig()!;
  let res: Response;
  try {
    res = await fetch(cfg.url, { method: "POST", headers: { authorization: `Bearer ${cfg.token}`, "content-type": "application/json" }, body: JSON.stringify(cmd), cache: "no-store", signal: AbortSignal.timeout(8_000) });
  } catch {
    throw new Error("case archive (Redis) request failed; check UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN");
  }
  if (!res.ok) throw new Error(`case archive (Redis) answered HTTP ${res.status}`);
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

/**
 * Published cases: reports committed to the repository under docs/cases/<id>.json.
 * They survive restarts and redeploys, so case links in the README and the submission keep working
 * on a host without a persistent store, and anyone can audit them from git history.
 */
const CASE_DIR = join(process.cwd(), "docs", "cases");

async function publishedCase(id: string): Promise<{ report: InvestigationReport; summary: CaseSummary } | null> {
  try {
    const report = JSON.parse(await readFile(join(CASE_DIR, `${id}.json`), "utf8")) as InvestigationReport;
    if (report?.id !== id) return null;
    return { report, summary: summarize(report, "user") };
  } catch {
    return null;
  }
}

export async function publishedIds(): Promise<string[]> {
  try {
    return (await readdir(CASE_DIR)).filter((f) => /^PS-[A-Z0-9]{4,20}\.json$/.test(f)).map((f) => f.slice(0, -5));
  } catch {
    return [];
  }
}

export async function getCase(id: string): Promise<{ report: InvestigationReport; summary: CaseSummary } | null> {
  if (!/^PS-[A-Z0-9]{4,20}$/.test(id)) return null;
  const raw = storeKind() === "redis" ? ((await redis(["GET", `case:${id}`])) as string | null) : (mem.cases.get(id) ?? null);
  return raw ? JSON.parse(raw) : publishedCase(id);
}

export async function listCases(limit = 50): Promise<CaseSummary[]> {
  const ids = storeKind() === "redis" ? ((await redis(["LRANGE", "cases", 0, limit - 1])) as string[]) : mem.list.slice(0, limit);
  const out: CaseSummary[] = [];
  const seen = new Set<string>();
  for (const id of [...ids, ...(await publishedIds())]) {
    if (seen.has(id) || out.length >= limit) continue;
    seen.add(id);
    const c = await getCase(id);
    if (c) out.push({ ...c.summary, published: !ids.includes(id) || undefined });
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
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

/** True when at least one of these pools has not been investigated autonomously within the cooldown. Read-only. */
export async function hasUncoveredReady(pools: string[], cooldownSec = 6 * 3600): Promise<boolean> {
  for (const pool of pools) {
    if (storeKind() === "redis") {
      if ((await redis(["EXISTS", `seen:${pool}`])) === 0) return true;
    } else {
      const t = mem.seen.get(pool);
      if (!t || Date.now() - t >= cooldownSec * 1000) return true;
    }
  }
  return false;
}

/* ---------------------------------------------------------------- tripwires */

export interface Tripwire {
  address: string;
  label?: string;
  setAt: string;
  lastVerdict?: string;
  lastCaseId?: string;
  lastCheckedAt?: string;
}

const TRIPWIRE_MAX = 25;
const TRIPWIRE_TTL = 7 * 24 * 3600;
const tripState = (shared.__psTrip ??= { trip: new Map<string, Tripwire>(), rot: [] as string[], counter: 0 });
const memTrip = tripState.trip;
const memRot: string[] = tripState.rot;

/** Verdict severity used to decide whether a change is a worsening. */
export const VERDICT_RANK: Record<string, number> = { NO_RED_FLAGS_FOUND: 0, INCOMPLETE: 0, CAUTION: 1, RED_FLAGS: 2 };

export async function listTripwires(): Promise<Tripwire[]> {
  if (storeKind() === "redis") {
    const ids = ((await redis(["LRANGE", "trip:list", 0, TRIPWIRE_MAX - 1])) as string[]) ?? [];
    const out: Tripwire[] = [];
    for (const id of ids) {
      const raw = (await redis(["GET", `trip:${id}`])) as string | null;
      if (raw) out.push(JSON.parse(raw));
    }
    return out;
  }
  return [...memTrip.values()];
}

/** Adds a tripwire (expires after 7 days). Returns false when the list is full. */
export async function setTripwire(address: string, label?: string): Promise<boolean> {
  const existing = (await listTripwires()).find((t) => t.address === address);
  if (!existing && (await listTripwires()).length >= TRIPWIRE_MAX) return false;
  const t: Tripwire = existing ?? { address, label, setAt: new Date().toISOString() };
  if (storeKind() === "redis") {
    await redis(["SET", `trip:${address}`, JSON.stringify(t), "EX", TRIPWIRE_TTL]);
    if (!existing) await redis(["RPUSH", "trip:list", address]);
  } else {
    memTrip.set(address, t);
    if (!existing) memRot.push(address);
  }
  return true;
}

export async function updateTripwire(t: Tripwire): Promise<void> {
  if (storeKind() === "redis") await redis(["SET", `trip:${t.address}`, JSON.stringify(t), "KEEPTTL"]);
  else memTrip.set(t.address, t);
}

/** Next tripwire in round-robin order; drops expired entries from the rotation. */
export async function nextTripwire(): Promise<Tripwire | null> {
  for (let i = 0; i < TRIPWIRE_MAX; i++) {
    let id: string | null;
    if (storeKind() === "redis") id = (await redis(["LMOVE", "trip:list", "trip:list", "LEFT", "RIGHT"])) as string | null;
    else {
      id = memRot.shift() ?? null;
      if (id) memRot.push(id);
    }
    if (!id) return null;
    const t = storeKind() === "redis" ? ((await redis(["GET", `trip:${id}`])) as string | null) : memTrip.has(id) ? JSON.stringify(memTrip.get(id)) : null;
    if (t) return JSON.parse(t);
    if (storeKind() === "redis") await redis(["LREM", "trip:list", 0, id]);
  }
  return null;
}

/** Alternates scheduled scans between discovery (even) and tripwires (odd). */
export async function scanTick(): Promise<number> {
  if (storeKind() === "redis") return Number(await redis(["INCR", "scan:count"]));
  return ++tripState.counter;
}
