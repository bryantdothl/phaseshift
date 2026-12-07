import type { InvestigationReport, Observation, SourceCall } from "@/engine/types";

/** Where a link goes and the words on it. Every href is a public page that needs no account. */
export interface OutLink {
  label: string;
  href: string;
}

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const SIGNATURE = /^[1-9A-HJ-NP-Za-km-z]{64,90}$/;

export const solscanTx = (sig: string): OutLink => ({ label: "Transaction on Solscan", href: `https://solscan.io/tx/${sig}` });
export const solscanAccount = (addr: string, label = "Wallet on Solscan"): OutLink => ({ label, href: `https://solscan.io/account/${addr}` });
export const solscanToken = (mint: string): OutLink => ({ label: "Token on Solscan", href: `https://solscan.io/token/${mint}` });
export const geckoPool = (pool: string): OutLink => ({ label: "Pool on GeckoTerminal", href: `https://www.geckoterminal.com/solana/pools/${pool}` });

const CG_DOCS = "https://docs.coingecko.com/reference/";
const SOL_DOCS = "https://solana.com/docs/rpc/http/";

/**
 * Official reference page for the endpoint behind a call, matched on the path PHASESHIFT records in the call log.
 * Order matters: the more specific paths come first.
 */
const CG_ROUTES: [RegExp, string][] = [
  [/\/onchain\/pools\/megafilter/, "pools-megafilter"],
  [/\/pools\/[^/?\s]+\/trades\/range/, "pool-trades-contract-address-range"],
  [/\/pools\/[^/?\s]+\/liquidity_events/, "pool-liquidity-events-contract-address"],
  [/\/pools\/[^/?\s]+\/ohlcv\//, "pool-ohlcv-contract-address"],
  [/\/tokens\/[^/?\s]+\/holders_chart/, "token-holders-chart-token-address"],
  [/\/tokens\/[^/?\s]+\/top_traders/, "top-token-traders-token-address"],
  [/\/tokens\/[^/?\s]+\/top_holders/, "top-token-holders-token-address"],
  [/\/tokens\/[^/?\s]+\/info/, "token-info-contract-address"],
  [/\/tokens\/[^/?\s]+\/pools/, "top-pools-contract-address"],
  [/\/networks\/solana\/new_pools/, "latest-pools-network"],
  [/\/onchain\/simple\/networks\/solana\/token_price/, "onchain-simple-price"],
  [/\/insights/, "insights"],
  [/\/onchain\/networks\/solana\/pools\/[^/?\s]+(\?|$)/, "pool-address"],
  [/\/ping/, "ping-server"],
];
const RPC_METHODS = ["getAccountInfo", "getTransaction", "getSignaturesForAddress"];

export function docsForCall(c: Pick<SourceCall, "provider" | "endpoint">): OutLink | null {
  if (c.provider === "solana-rpc") {
    const m = RPC_METHODS.find((x) => c.endpoint.includes(`${x}(`));
    return m ? { label: `${m} reference (Solana docs)`, href: SOL_DOCS + m.toLowerCase() } : null;
  }
  const hit = CG_ROUTES.find(([re]) => re.test(c.endpoint));
  return hit ? { label: "Endpoint reference (CoinGecko docs)", href: CG_DOCS + hit[1] } : null;
}

/** Public pages that show the thing an observation is about: the transaction, the wallet, the pool or the token. */
export function linksForObservation(o: Observation, report: Pick<InvestigationReport, "target">): OutLink[] {
  const out: OutLink[] = [];
  const add = (l: OutLink) => {
    if (!out.some((x) => x.href === l.href)) out.push(l);
  };
  const d = (o.details ?? {}) as Record<string, unknown>;
  const tx = typeof d.txHash === "string" ? d.txHash : null;
  if (tx && SIGNATURE.test(tx)) add(solscanTx(tx));
  if (o.kind === "onchain_confirmation" && SIGNATURE.test(o.subject)) add(solscanTx(o.subject));
  const wallet = typeof d.wallet === "string" ? d.wallet : null;
  if (wallet && BASE58.test(wallet)) add(solscanAccount(wallet));
  if (typeof d.funder === "string" && BASE58.test(d.funder)) add(solscanAccount(d.funder, "Funder on Solscan"));
  const { pool, token } = report.target;
  if (o.subject === pool && pool) add(geckoPool(pool));
  else if (o.subject === token && token) add(solscanToken(token));
  else if (o.kind === "wallet_origin" && BASE58.test(o.subject)) add(solscanAccount(o.subject));
  else if ((o.kind === "cross_pool_divergence" || o.kind === "benchmark_move") && BASE58.test(o.subject)) {
    // The token's second pool (cross-venue check) or the SOL / USDC benchmark pool.
    add(geckoPool(o.subject));
  }
  return out;
}
