import WebSocket from "ws";
import { publicError } from "./redact";

/**
 * Live prices from CoinGecko's WebSocket (channel OnchainSimpleTokenPrice, updates as fast as about 1 s).
 * Each streamed response costs 0.1 API credit, so the socket is open only while someone is watching:
 * pages ask for the tokens on screen, unwatched tokens drop after 90 s, the socket closes when nothing is
 * watched, at most 40 tokens are streamed, and a daily response ceiling switches streaming off.
 */
export interface Tick {
  token: string;
  priceUsd: number | null;
  change24hPct: number | null;
  volume24hUsd: number | null;
  reserveUsd: number | null;
  topPool: string | null;
  t: number;
  receivedAt: number;
}

export interface StreamState {
  connected: boolean;
  subscribedChannel: boolean;
  tokens: number;
  ticks: number;
  responsesToday: number;
  dayKey: string;
  lastTickAt: string | null;
  lastError: string | null;
  reason: string | null;
}

const URL = "wss://stream.coingecko.com/v1";
const CHANNEL = JSON.stringify({ channel: "OnchainSimpleTokenPrice" });
export const MAX_TOKENS = 40;
export const WATCH_TTL_MS = 90_000;
const dailyMax = () => {
  const n = Number(process.env.PHASESHIFT_STREAM_DAILY_MAX);
  return Number.isFinite(n) && n >= 0 ? n : 30_000;
};

type Shared = {
  state: StreamState;
  wanted: Map<string, number>;
  subscribed: Set<string>;
  ticks: Map<string, Tick>;
  ws: WebSocket | null;
  backoff: number;
  timer: ReturnType<typeof setInterval> | null;
};
const g = globalThis as unknown as { __psStream?: Shared };
const S: Shared = (g.__psStream ??= {
  state: { connected: false, subscribedChannel: false, tokens: 0, ticks: 0, responsesToday: 0, dayKey: "", lastTickAt: null, lastError: null, reason: null },
  wanted: new Map(),
  subscribed: new Set(),
  ticks: new Map(),
  ws: null,
  backoff: 1000,
  timer: null,
});

export const streamState = (): StreamState => ({ ...S.state, tokens: S.subscribed.size });
export const latestTicks = (tokens: string[]): Tick[] => tokens.map((t) => S.ticks.get(t)).filter((x): x is Tick => !!x);

/** Tokens watched within the TTL, most recent first, capped. Pure, for tests. */
export function desiredTokens(wanted: Map<string, number>, now: number, max = MAX_TOKENS, ttl = WATCH_TTL_MS): string[] {
  return [...wanted.entries()]
    .filter(([, at]) => now - at < ttl)
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([t]) => t);
}

/** Parse one socket message into a tick, or null. Accepts the documented bare form and a wrapped form. */
export function parseTick(raw: string, now: number): Tick | null {
  let j: unknown;
  try {
    j = JSON.parse(raw);
  } catch {
    return null;
  }
  const m = ((j as { message?: unknown })?.message ?? j) as Record<string, unknown>;
  if (!m || m.c !== "G1" || typeof m.ta !== "string") return null;
  const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : typeof x === "string" && x.trim() !== "" && Number.isFinite(Number(x)) ? Number(x) : null);
  return { token: m.ta, priceUsd: n(m.p), change24hPct: n(m.pp), volume24hUsd: n(m.v), reserveUsd: n(m.r), topPool: typeof m.pa === "string" ? m.pa : null, t: n(m.t) ?? Math.floor(now / 1000), receivedAt: now };
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function send(data: unknown) {
  if (S.ws && S.ws.readyState === WebSocket.OPEN) S.ws.send(JSON.stringify(data));
}

function setTokens(tokens: string[], action: "set_tokens" | "unset_tokens") {
  if (!tokens.length) return;
  send({ command: "message", identifier: CHANNEL, data: JSON.stringify({ "network_id:token_addresses": tokens.map((t) => `solana:${t}`), action }) });
}

function sync() {
  if (!S.state.subscribedChannel) return;
  const want = new Set(desiredTokens(S.wanted, Date.now()));
  const drop = [...S.subscribed].filter((t) => !want.has(t));
  const add = [...want].filter((t) => !S.subscribed.has(t));
  setTokens(drop, "unset_tokens");
  for (const t of drop) S.subscribed.delete(t);
  setTokens(add, "set_tokens");
  for (const t of add) S.subscribed.add(t);
}

function close(reason: string | null) {
  S.state.reason = reason;
  if (S.ws) {
    S.ws.removeAllListeners();
    try {
      S.ws.close();
    } catch {
      /* already closed */
    }
  }
  S.ws = null;
  S.subscribed.clear();
  S.state.connected = false;
  S.state.subscribedChannel = false;
}

function connect() {
  const key = process.env.COINGECKO_API_KEY;
  if (!key) {
    S.state.reason = "COINGECKO_API_KEY is not configured on the server";
    return;
  }
  if (S.ws) return;
  const ws = new WebSocket(URL, { headers: { "x-cg-pro-api-key": key } });
  S.ws = ws;
  ws.on("open", () => {
    S.state.connected = true;
    S.state.reason = null;
    S.backoff = 1000;
    send({ command: "subscribe", identifier: CHANNEL });
  });
  ws.on("message", (buf) => {
    const raw = buf.toString();
    if (!S.state.subscribedChannel && raw.includes("confirm_subscription")) {
      S.state.subscribedChannel = true;
      sync();
      return;
    }
    const tick = parseTick(raw, Date.now());
    if (!tick) return;
    if (S.state.dayKey !== today()) {
      S.state.dayKey = today();
      S.state.responsesToday = 0;
    }
    S.state.responsesToday += 1;
    S.state.ticks += 1;
    S.state.lastTickAt = new Date(tick.receivedAt).toISOString();
    S.ticks.set(tick.token, tick);
    if (S.state.responsesToday >= dailyMax()) close("Daily live-price ceiling reached; prices refresh from the REST snapshot until tomorrow (UTC)");
  });
  ws.on("error", (e) => {
    S.state.lastError = publicError(e, "socket error");
  });
  ws.on("close", () => {
    S.ws = null;
    S.subscribed.clear();
    S.state.connected = false;
    S.state.subscribedChannel = false;
    if (desiredTokens(S.wanted, Date.now()).length && S.state.responsesToday < dailyMax()) {
      const wait = S.backoff;
      S.backoff = Math.min(S.backoff * 2, 60_000);
      setTimeout(connect, wait).unref?.();
    }
  });
}

/** A page is showing these tokens: keep them streaming for the next 90 s. */
export function watch(tokens: string[]): void {
  const now = Date.now();
  if (S.state.dayKey === today() && S.state.responsesToday >= dailyMax()) {
    S.state.reason = "Daily live-price ceiling reached; prices refresh from the REST snapshot until tomorrow (UTC)";
    return;
  }
  for (const t of tokens.slice(0, MAX_TOKENS)) S.wanted.set(t, now);
  if (!S.timer) {
    S.timer = setInterval(() => {
      const now2 = Date.now();
      for (const [t, at] of S.wanted) if (now2 - at >= WATCH_TTL_MS) S.wanted.delete(t);
      if (!desiredTokens(S.wanted, now2).length) close(null);
      else sync();
    }, 15_000);
    S.timer.unref?.();
  }
  if (!S.ws) connect();
  else sync();
}
