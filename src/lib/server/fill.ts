import "server-only";
import { fillCheck, type FillInput, type FillResult } from "@/engine/fillcheck";
import type { SourceCall } from "@/engine/types";
import { CoinGeckoSource, coingeckoConfigFromEnv } from "../coingecko/client";
import { Budget } from "../http";
import { NotConfigured } from "./run";

export interface FillResponse extends FillResult {
  token: string;
  side: "buy" | "sell";
  sizeUsd: number | null;
  reserveUsd: number | null;
  call: Pick<SourceCall, "endpoint" | "httpStatus" | "retrievedAt" | "ok">;
  attribution: string;
}

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function parseFillParams(q: URLSearchParams | Record<string, unknown>): { token: string; input: FillInput } | string {
  const get = (k: string) => (q instanceof URLSearchParams ? q.get(k) : q[k] === undefined ? null : String(q[k]));
  const token = (get("address") ?? "").trim();
  if (!BASE58.test(token)) return "address must be a Solana token mint";
  const side = get("side");
  if (side !== "buy" && side !== "sell") return "side must be buy or sell";
  const quote = Number(get("quotePrice"));
  if (!(quote > 0)) return "quotePrice must be the quote's effective USD price per token (> 0)";
  const sizeRaw = get("sizeUsd");
  const size = sizeRaw === null ? undefined : Number(sizeRaw);
  if (size !== undefined && !(size > 0)) return "sizeUsd must be > 0 when given";
  const maxRaw = get("maxExcessPct");
  const max = maxRaw === null ? undefined : Number(maxRaw);
  if (max !== undefined && !(max > 0 && max <= 50)) return "maxExcessPct must be between 0 and 50";
  return { token, input: { side, quotePriceUsd: quote, sizeUsd: size, maxExcessPct: max } };
}

/** One CoinGecko call, cacheless on paid plans: fast enough to run before every swap. */
export async function runFillCheck(token: string, input: FillInput): Promise<FillResponse> {
  const cfg = coingeckoConfigFromEnv();
  if (!cfg) throw new NotConfigured("COINGECKO_API_KEY is not configured on the server");
  let n = 0;
  const cg = new CoinGeckoSource(cfg, new Budget(3, 10_000), () => `F${++n}`, () => {});
  const r = await cg.tokenPrice(token, "Current on-chain market price for a swap quote check");
  const market = r.data ?? { priceUsd: null, reserveUsd: null, lastTradeTs: null };
  const res = fillCheck(input, market, Math.floor(Date.now() / 1000));
  return {
    ...res,
    token,
    side: input.side,
    sizeUsd: input.sizeUsd ?? null,
    reserveUsd: market.reserveUsd,
    call: { endpoint: r.call.endpoint, httpStatus: r.call.httpStatus, retrievedAt: r.call.retrievedAt, ok: r.call.ok },
    attribution: "Data provided by CoinGecko",
  };
}
