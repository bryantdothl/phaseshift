import "server-only";
import { z } from "zod";
import type { Candle } from "@/engine/quant";
import type {
  CoinInsight,
  LiquidityEvent,
  MarketDataSource,
  OhlcvTimeframe,
  PoolSummary,
  Sourced,
  TokenInfo,
  TopHolder,
  TopTrader,
  Trade,
} from "@/engine/ports";
import type { SourceCall } from "@/engine/types";
import { Budget, fetchJson, num } from "../http";

const NETWORK = "solana";
const WINDOWS = ["m5", "m15", "m30", "h1", "h6", "h24"] as const;

const PoolResource = z.object({
  id: z.string(),
  attributes: z.record(z.string(), z.unknown()),
  relationships: z.record(z.string(), z.unknown()).optional(),
});

function relId(rel: unknown, key: string): string | null {
  const r = (rel as Record<string, { data?: { id?: string } }> | undefined)?.[key]?.data?.id;
  return typeof r === "string" ? r : null;
}

/** GeckoTerminal ids look like "solana_<address>"; strip the network prefix. */
function stripNetwork(id: string | null): string | null {
  if (!id) return null;
  return id.startsWith(`${NETWORK}_`) ? id.slice(NETWORK.length + 1) : id;
}

export function parsePool(raw: unknown): PoolSummary | null {
  const p = PoolResource.safeParse(raw);
  if (!p.success) return null;
  const a = p.data.attributes;
  const vol = (a.volume_usd ?? {}) as Record<string, unknown>;
  const chg = (a.price_change_percentage ?? {}) as Record<string, unknown>;
  const txs = (a.transactions ?? {}) as Record<string, Record<string, unknown>>;
  const tx = txs.h24;
  const t1 = txs.h1;
  const volumeUsd: PoolSummary["volumeUsd"] = {};
  const priceChangePct: PoolSummary["priceChangePct"] = {};
  for (const w of WINDOWS) {
    const v = num(vol[w]);
    if (v !== null) volumeUsd[w] = v;
    const c = num(chg[w]);
    if (c !== null) priceChangePct[w] = c;
  }
  return {
    address: String(a.address ?? stripNetwork(p.data.id)),
    name: String(a.name ?? ""),
    dexId: relId(p.data.relationships, "dex"),
    baseTokenAddress: stripNetwork(relId(p.data.relationships, "base_token")),
    quoteTokenAddress: stripNetwork(relId(p.data.relationships, "quote_token")),
    createdAt: typeof a.pool_created_at === "string" ? a.pool_created_at : null,
    reserveUsd: num(a.reserve_in_usd),
    fdvUsd: num(a.fdv_usd),
    volumeUsd,
    priceChangePct,
    tx24h: tx
      ? { buys: num(tx.buys) ?? 0, sells: num(tx.sells) ?? 0, buyers: num(tx.buyers) ?? 0, sellers: num(tx.sellers) ?? 0 }
      : null,
    priceUsd: num(a.base_token_price_usd),
    tx1h: t1 ? { buys: num(t1.buys) ?? 0, sells: num(t1.sells) ?? 0, buyers: num(t1.buyers) ?? 0, sellers: num(t1.sellers) ?? 0 } : null,
  };
}

export function parseTokenInfo(raw: unknown): TokenInfo | null {
  const a = (raw as { data?: { attributes?: Record<string, unknown> } })?.data?.attributes;
  if (!a || typeof a.address !== "string") return null;
  const holders = (a.holders ?? null) as { count?: unknown; distribution_percentage?: Record<string, unknown>; last_updated?: unknown } | null;
  const dist: Record<string, number> = {};
  for (const [k, v] of Object.entries(holders?.distribution_percentage ?? {})) {
    const n = num(v);
    if (n !== null) dist[k] = n;
  }
  const lp = (a.launchpad_details ?? null) as Record<string, unknown> | null;
  const auth = (x: unknown) => (typeof x === "string" && x !== "" ? x : null);
  return {
    coingeckoCoinId: typeof a.coingecko_coin_id === "string" && a.coingecko_coin_id ? a.coingecko_coin_id : null,
    address: a.address,
    name: String(a.name ?? ""),
    symbol: String(a.symbol ?? ""),
    gtScore: num(a.gt_score),
    mintAuthority: auth(a.mint_authority),
    freezeAuthority: auth(a.freeze_authority),
    holderCount: num(holders?.count),
    holderDistribution: Object.keys(dist).length ? dist : null,
    holdersUpdatedAt: typeof holders?.last_updated === "string" ? holders.last_updated : null,
    developerAddress: typeof a.developer_address === "string" && a.developer_address ? a.developer_address : null,
    developerHoldingPct: num(a.developer_holding_percentage),
    launchpadCompleted: lp ? Boolean(lp.completed) : null,
    launchpadCompletedAt: lp && typeof lp.completed_at === "string" ? lp.completed_at : null,
    migratedPool: lp && typeof lp.migrated_destination_pool_address === "string" ? lp.migrated_destination_pool_address : null,
  };
}

export function parseInsights(raw: unknown): CoinInsight[] | null {
  const list = Array.isArray(raw) ? raw : Array.isArray((raw as { data?: unknown })?.data) ? (raw as { data: unknown[] }).data : null;
  if (!list) return null;
  return list
    .map((x) => x as Record<string, unknown>)
    .filter((x) => typeof x.title === "string" && typeof x.posted_at === "string")
    .map((x) => ({
      title: String(x.title).slice(0, 200),
      description: typeof x.description === "string" ? x.description.slice(0, 1200) : "",
      relatedCoinIds: Array.isArray(x.related_coin_ids) ? x.related_coin_ids.filter((c): c is string => typeof c === "string").slice(0, 10) : [],
      postedAt: String(x.posted_at),
    }));
}

export function parseOhlcv(raw: unknown): Candle[] | null {
  const list = (raw as { data?: { attributes?: { ohlcv_list?: unknown } } })?.data?.attributes?.ohlcv_list;
  if (!Array.isArray(list)) return null;
  const out: Candle[] = [];
  for (const row of list) {
    if (!Array.isArray(row) || row.length < 6) continue;
    const [t, o, h, l, c, v] = row.map((x) => num(x));
    if (t === null || o === null || h === null || l === null || c === null || v === null) continue;
    out.push({ t: t!, o: o!, h: h!, l: l!, c: c!, v: v! });
  }
  return out.sort((a, b) => a.t - b.t);
}

function parseTs(x: unknown): number | null {
  if (typeof x !== "string") return null;
  const t = Date.parse(x);
  return Number.isNaN(t) ? null : Math.floor(t / 1000);
}

export function parseTrades(raw: unknown): { items: Trade[]; next: string | null } | null {
  const r = raw as { data?: unknown; meta?: { next_cursor?: unknown } };
  if (!Array.isArray(r?.data)) return null;
  const items: Trade[] = [];
  for (const d of r.data as { attributes?: Record<string, unknown> }[]) {
    const a = d.attributes ?? {};
    const ts = parseTs(a.block_timestamp);
    const vol = num(a.volume_in_usd);
    if (ts === null || vol === null || typeof a.tx_hash !== "string") continue;
    items.push({ txHash: a.tx_hash, wallet: String(a.tx_from_address ?? ""), ts, kind: a.kind === "sell" ? "sell" : "buy", volumeUsd: vol, block: num(a.block_number) });
  }
  return { items, next: typeof r.meta?.next_cursor === "string" ? r.meta.next_cursor : null };
}

export function parseLiquidityEvents(raw: unknown): { items: LiquidityEvent[]; next: string | null } | null {
  const r = raw as { data?: unknown; meta?: { next_cursor?: unknown } };
  if (!Array.isArray(r?.data)) return null;
  const items: LiquidityEvent[] = [];
  for (const d of r.data as { attributes?: Record<string, unknown> }[]) {
    const a = d.attributes ?? {};
    const ts = parseTs(a.block_timestamp);
    const vol = num(a.volume_in_usd);
    if (ts === null || vol === null || typeof a.tx_hash !== "string") continue;
    if (a.kind !== "add" && a.kind !== "remove") continue;
    items.push({ txHash: a.tx_hash, wallet: String(a.tx_from_address ?? ""), ts, kind: a.kind, volumeUsd: vol, block: num(a.block_number) });
  }
  return { items, next: typeof r.meta?.next_cursor === "string" ? r.meta.next_cursor : null };
}

export function parseTopTraders(raw: unknown): TopTrader[] | null {
  const list = (raw as { data?: { attributes?: { traders?: unknown } } })?.data?.attributes?.traders;
  if (!Array.isArray(list)) return null;
  return (list as Record<string, unknown>[])
    .filter((t) => typeof t.address === "string")
    .map((t) => ({
      address: t.address as string,
      label: typeof t.label === "string" ? t.label : null,
      totalBuyUsd: num(t.total_buy_usd) ?? 0,
      totalSellUsd: num(t.total_sell_usd) ?? 0,
      realizedPnlUsd: num(t.realized_pnl_usd),
    }));
}

export function parseTopHolders(raw: unknown): TopHolder[] | null {
  const attrs = (raw as { data?: { attributes?: Record<string, unknown> } })?.data?.attributes;
  const list = attrs?.holders ?? attrs?.top_holders;
  if (!Array.isArray(list)) return null;
  return (list as Record<string, unknown>[])
    .filter((h) => typeof h.address === "string")
    .map((h) => ({
      address: h.address as string,
      label: typeof h.label === "string" ? h.label : null,
      percentage: num(h.percentage),
      valueUsd: num(h.value),
      buyCount: num(h.total_buy_count),
      sellCount: num(h.total_sell_count),
    }));
}

export function parseHolders(raw: unknown): { ts: number; holders: number }[] | null {
  const list = (raw as { data?: { attributes?: { token_holders_list?: unknown } } })?.data?.attributes?.token_holders_list;
  if (!Array.isArray(list)) return null;
  const out: { ts: number; holders: number }[] = [];
  for (const row of list) {
    if (!Array.isArray(row)) continue;
    const ts = parseTs(row[0]);
    const h = num(row[1]);
    if (ts !== null && h !== null) out.push({ ts, holders: h });
  }
  return out.sort((a, b) => a.ts - b.ts);
}

/** /onchain/simple/networks/solana/token_price/{address} response for one address. */
export function parseTokenPrice(raw: unknown, address: string): { priceUsd: number | null; reserveUsd: number | null; volume24hUsd: number | null; lastTradeTs: number | null } | null {
  const a = (raw as { data?: { attributes?: Record<string, Record<string, unknown> | undefined> } })?.data?.attributes;
  if (!a || typeof a.token_prices !== "object" || a.token_prices === null) return null;
  const pick = (m: Record<string, unknown> | undefined) => {
    if (!m) return undefined;
    const k = Object.keys(m).find((x) => x.toLowerCase() === address.toLowerCase());
    return k ? m[k] : undefined;
  };
  const ts = pick(a.last_trade_timestamp);
  const tsNum = num(ts);
  return {
    priceUsd: num(pick(a.token_prices)),
    reserveUsd: num(pick(a.total_reserve_in_usd)),
    volume24hUsd: num(pick(a.h24_volume_usd)),
    lastTradeTs: tsNum !== null ? (tsNum > 1e12 ? Math.floor(tsNum / 1000) : tsNum) : typeof ts === "string" && !Number.isNaN(Date.parse(ts)) ? Math.floor(Date.parse(ts) / 1000) : null,
  };
}

export interface CoinGeckoConfig {
  apiKey: string;
  baseUrl: string;
}

export function coingeckoConfigFromEnv(): CoinGeckoConfig | null {
  const apiKey = process.env.COINGECKO_API_KEY?.trim();
  if (!apiKey) return null;
  const baseUrl = (process.env.COINGECKO_API_BASE_URL?.trim() || "https://pro-api.coingecko.com/api/v3").replace(/\/$/, "");
  return { apiKey, baseUrl };
}

/** Server-side CoinGecko adapter. The key is sent only as a request header and never stored in provenance. */
export class CoinGeckoSource implements MarketDataSource {
  constructor(
    private readonly cfg: CoinGeckoConfig,
    private readonly budget: Budget,
    private readonly newId: () => string,
    private readonly onCall: (c: SourceCall) => void,
  ) {}

  private async get(path: string, params: Record<string, string | number | undefined>, purpose: string, cacheSeconds?: number) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined) qs.set(k, String(v));
    const q = qs.toString();
    const display = q ? `${path}?${q}` : path;
    const r = await fetchJson({
      provider: "coingecko",
      url: `${this.cfg.baseUrl}${display}`,
      displayEndpoint: display,
      purpose,
      headers: { "x-cg-pro-api-key": this.cfg.apiKey },
      budget: this.budget,
      newId: this.newId,
      cacheSeconds,
    });
    this.onCall(r.call);
    return r;
  }

  private wrap<T>(call: SourceCall, data: T | null): Sourced<T> {
    if (call.ok && data === null) {
      call.ok = false;
      call.error = "unexpected response shape";
    }
    return { call, data };
  }

  async tokenInfo(token: string, purpose: string) {
    const r = await this.get(`/onchain/networks/${NETWORK}/tokens/${token}/info`, {}, purpose);
    return this.wrap(r.call, r.json ? parseTokenInfo(r.json) : null);
  }

  async insights(q: { coinId: string; from: string; to: string }, purpose: string) {
    const r = await this.get(`/insights`, { coin_id: q.coinId, from: q.from, to: q.to, per_page: 10 }, purpose);
    return this.wrap(r.call, r.json ? parseInsights(r.json) : null);
  }

  async tokenPools(token: string, purpose: string) {
    const r = await this.get(`/onchain/networks/${NETWORK}/tokens/${token}/pools`, { include: "dex" }, purpose);
    const data = (r.json as { data?: unknown[] } | null)?.data;
    return this.wrap(r.call, Array.isArray(data) ? data.map(parsePool).filter((p): p is PoolSummary => p !== null) : null);
  }

  async pool(pool: string, purpose: string) {
    const r = await this.get(`/onchain/networks/${NETWORK}/pools/${pool}`, {}, purpose);
    return this.wrap(r.call, r.json ? parsePool((r.json as { data?: unknown }).data) : null);
  }

  async poolOhlcv(pool: string, tf: OhlcvTimeframe, aggregate: number, limit: number, purpose: string, beforeTs?: number) {
    const r = await this.get(
      `/onchain/networks/${NETWORK}/pools/${pool}/ohlcv/${tf}`,
      { aggregate, limit, currency: "usd", before_timestamp: beforeTs },
      purpose,
    );
    return this.wrap(r.call, r.json ? parseOhlcv(r.json) : null);
  }

  async poolTradesRange(pool: string, from: number, to: number, purpose: string, maxPages = 3) {
    const all: Trade[] = [];
    let cursor: string | undefined;
    let first: SourceCall | null = null;
    const extra: SourceCall[] = [];
    for (let page = 0; page < maxPages; page++) {
      const r = await this.get(
        `/onchain/networks/${NETWORK}/pools/${pool}/trades/range`,
        { from, to, per_page: 300, cursor },
        page === 0 ? purpose : `${purpose} (page ${page + 1})`,
        60,
      );
      if (first) extra.push(r.call);
      else first = r.call;
      const parsed = r.json ? parseTrades(r.json) : null;
      if (!parsed) return page === 0 ? this.wrap<Trade[]>(r.call, null) : { call: first!, data: all, extraCalls: extra };
      all.push(...parsed.items);
      if (!parsed.next) break;
      cursor = parsed.next;
    }
    return { call: first!, data: all, extraCalls: extra };
  }

  async poolLiquidityEvents(pool: string, purpose: string, maxPages = 3) {
    const all: LiquidityEvent[] = [];
    let cursor: string | undefined;
    let first: SourceCall | null = null;
    const extra: SourceCall[] = [];
    for (let page = 0; page < maxPages; page++) {
      const r = await this.get(
        `/onchain/networks/${NETWORK}/pools/${pool}/liquidity_events`,
        { per_page: 50, cursor },
        page === 0 ? purpose : `${purpose} (page ${page + 1})`,
      );
      if (first) extra.push(r.call);
      else first = r.call;
      const parsed = r.json ? parseLiquidityEvents(r.json) : null;
      if (!parsed) return page === 0 ? this.wrap<LiquidityEvent[]>(r.call, null) : { call: first!, data: all, extraCalls: extra };
      all.push(...parsed.items);
      if (!parsed.next) break;
      cursor = parsed.next;
    }
    return { call: first!, data: all, extraCalls: extra };
  }

  async topHolders(token: string, purpose: string) {
    const r = await this.get(`/onchain/networks/${NETWORK}/tokens/${token}/top_holders`, { holders: 40, include_pnl_details: "true" }, purpose, 60);
    return this.wrap(r.call, r.json ? parseTopHolders(r.json) : null);
  }

  async topTraders(token: string, purpose: string) {
    const r = await this.get(
      `/onchain/networks/${NETWORK}/tokens/${token}/top_traders`,
      { traders: 50, sort: "total_sell_usd_desc", include_address_label: "true" },
      purpose,
    );
    return this.wrap(r.call, r.json ? parseTopTraders(r.json) : null);
  }

  async holdersChart(token: string, purpose: string) {
    const r = await this.get(`/onchain/networks/${NETWORK}/tokens/${token}/holders_chart`, { days: 7 }, purpose, 60);
    return this.wrap(r.call, r.json ? parseHolders(r.json) : null);
  }

  async tokenPrice(address: string, purpose: string) {
    const r = await this.get(
      `/onchain/simple/networks/${NETWORK}/token_price/${address}`,
      { include_total_reserve_in_usd: "true", include_24hr_vol: "true", include_inactive_source: "true" },
      purpose,
      0,
    );
    return this.wrap(r.call, r.json ? parseTokenPrice(r.json, address) : null);
  }

  /** One page (up to 20 pools) of the on-chain megafilter for Solana. Analyst plan or above. */
  async megafilter(params: Record<string, string | number>, purpose: string) {
    const r = await this.get(`/onchain/pools/megafilter`, { networks: NETWORK, include: "base_token,dex", ...params }, purpose, 60);
    const data = (r.json as { data?: unknown[] } | null)?.data;
    return this.wrap(r.call, Array.isArray(data) ? data.map(parsePool).filter((p): p is PoolSummary => p !== null) : null);
  }

  /** Pools created in the last 48 hours on Solana (CoinGecko new_pools), up to 20 per page. */
  async newPools(purpose: string) {
    const r = await this.get(`/onchain/networks/${NETWORK}/new_pools`, { include: "base_token,dex", page: 1 }, purpose);
    const data = (r.json as { data?: unknown[] } | null)?.data;
    return this.wrap(r.call, Array.isArray(data) ? data.map(parsePool).filter((p): p is PoolSummary => p !== null) : null);
  }

  async discoverPools(purpose: string) {
    const r = await this.get(
      `/onchain/pools/megafilter`,
      {
        networks: NETWORK,
        sort: "h1_trending",
        reserve_in_usd_min: 20000,
        h24_volume_usd_min: 50000,
        include: "base_token,dex",
      },
      purpose,
    );
    const data = (r.json as { data?: unknown[] } | null)?.data;
    return this.wrap(r.call, Array.isArray(data) ? data.map(parsePool).filter((p): p is PoolSummary => p !== null) : null);
  }
}
