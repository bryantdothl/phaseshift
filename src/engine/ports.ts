import type { Candle } from "./quant";
import type { SourceCall } from "./types";

// The agent only talks to these interfaces. Production wires them to CoinGecko and Solana RPC;
// tests wire them to in-memory fakes. Each result carries the SourceCall that produced it.

export interface Sourced<T> {
  call: SourceCall;
  data: T | null;
  /** Further calls made for the same result (later pages, follow-up lookups). Recorded for provenance. */
  extraCalls?: SourceCall[];
}

export interface PoolSummary {
  address: string;
  name: string;
  dexId: string | null;
  baseTokenAddress: string | null;
  quoteTokenAddress: string | null;
  createdAt: string | null;
  reserveUsd: number | null;
  fdvUsd: number | null;
  volumeUsd: Partial<Record<"m5" | "m15" | "m30" | "h1" | "h6" | "h24", number>>;
  priceChangePct: Partial<Record<"m5" | "m15" | "m30" | "h1" | "h6" | "h24", number>>;
  tx24h: { buys: number; sells: number; buyers: number; sellers: number } | null;
  /** optional extras used by the radar */
  priceUsd?: number | null;
  tx1h?: { buys: number; sells: number; buyers: number; sellers: number } | null;
}

export interface TokenInfo {
  /** CoinGecko coin id when the token is also listed as a coin (e.g. "bonk"), else null. */
  coingeckoCoinId?: string | null;
  address: string;
  name: string;
  symbol: string;
  gtScore: number | null;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  holderCount: number | null;
  holderDistribution: Record<string, number> | null;
  holdersUpdatedAt: string | null;
  developerAddress: string | null;
  developerHoldingPct: number | null;
  launchpadCompleted: boolean | null;
  launchpadCompletedAt: string | null;
  migratedPool: string | null;
}

export interface Trade {
  txHash: string;
  wallet: string;
  ts: number; // block timestamp, unix seconds
  kind: "buy" | "sell";
  volumeUsd: number;
  block: number | null;
}

export interface LiquidityEvent {
  txHash: string;
  wallet: string;
  ts: number;
  kind: "add" | "remove";
  volumeUsd: number;
  block: number | null;
}

export interface TopTrader {
  address: string;
  label: string | null;
  totalBuyUsd: number;
  totalSellUsd: number;
  realizedPnlUsd: number | null;
}

export interface TopHolder {
  address: string;
  label: string | null;
  /** share of supply, percent (0 to 100) */
  percentage: number | null;
  valueUsd: number | null;
  buyCount: number | null;
  sellCount: number | null;
}

export type OhlcvTimeframe = "minute" | "hour" | "day";

export interface MarketDataSource {
  tokenInfo(token: string, purpose: string): Promise<Sourced<TokenInfo>>;
  tokenPools(token: string, purpose: string): Promise<Sourced<PoolSummary[]>>;
  pool(pool: string, purpose: string): Promise<Sourced<PoolSummary>>;
  poolOhlcv(
    pool: string,
    tf: OhlcvTimeframe,
    aggregate: number,
    limit: number,
    purpose: string,
    beforeTs?: number,
  ): Promise<Sourced<Candle[]>>;
  poolTradesRange(pool: string, from: number, to: number, purpose: string, maxPages?: number): Promise<Sourced<Trade[]>>;
  poolLiquidityEvents(pool: string, purpose: string, maxPages?: number): Promise<Sourced<LiquidityEvent[]>>;
  topTraders(token: string, purpose: string): Promise<Sourced<TopTrader[]>>;
  /** Current largest holders (CoinGecko top_holders, Analyst plan; beta). Optional so other sources can omit it. */
  topHolders?(token: string, purpose: string): Promise<Sourced<TopHolder[]>>;
  holdersChart(token: string, purpose: string): Promise<Sourced<{ ts: number; holders: number }[]>>;
  /** Discovery: pools on Solana ranked by a trending/volatility sort. */
  discoverPools(purpose: string): Promise<Sourced<PoolSummary[]>>;
  /** CoinGecko's AI-written Coin Insights (/insights, Analyst plan) for a coin id between two dates. Optional. */
  insights?(q: { coinId: string; from: string; to: string }, purpose: string): Promise<Sourced<CoinInsight[]>>;
}

export interface CoinInsight {
  title: string;
  description: string;
  relatedCoinIds: string[];
  postedAt: string;
}

export interface MintExtension {
  /** Extension name as reported by the RPC's jsonParsed encoding, e.g. "permanentDelegate". */
  name: string;
  /** Plain-language effect for a holder. */
  effect: string;
  /** "red" = issuer can take, freeze or block holders' tokens; "caution" = changes how transfers behave; "info" = no holder impact. */
  severity: "red" | "caution" | "info";
}

export interface MintAccount {
  mintAuthority: string | null;
  freezeAuthority: string | null;
  supply: string;
  decimals: number;
  programOwner: string;
  /** Token-2022 extensions (empty for classic SPL tokens). */
  extensions: MintExtension[];
}

export interface TxConfirmation {
  signature: string;
  slot: number;
  blockTime: number | null;
  success: boolean;
}

export interface ChainSource {
  mintAccount(mint: string, purpose: string): Promise<Sourced<MintAccount>>;
  /**
   * Bounded funding-ancestry lookup: oldest signature within one page (≤ 1000) and the account that
   * sent the wallet its first SOL in that transaction. complete=false if the wallet has more history.
   */
  walletOrigin(wallet: string, purpose: string): Promise<Sourced<import("./forensics").WalletOrigin>>;
  /** Independent check that a transaction exists and when the chain says it happened. */
  confirmTx(signature: string, purpose: string): Promise<Sourced<TxConfirmation>>;
}
