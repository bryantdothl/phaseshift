import "server-only";

// Per-instance sliding-window limiter shared by every route that spends CoinGecko quota.
const hits = new Map<string, number[]>();

export function limited(key: string, max = 4, windowMs = 60_000): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (now - (v.at(-1) ?? 0) > windowMs) hits.delete(k);
  return recent.length > max;
}

// Render sits behind Cloudflare, which sets True-Client-IP / CF-Connecting-IP itself. X-Forwarded-For is only
// appended to, so its first entry is whatever the caller sent; if it is the only header, take the last hop.
export function clientKey(req: Request): string {
  const h = req.headers;
  const trusted = h.get("true-client-ip") || h.get("cf-connecting-ip");
  if (trusted?.trim()) return trusted.trim();
  const hops = h.get("x-forwarded-for")?.split(",").map((s) => s.trim()).filter(Boolean);
  return hops?.at(-1) || h.get("x-real-ip") || "local";
}
