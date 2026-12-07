// Core data model for a PHASESHIFT investigation.
// Every number shown to a user must resolve to an Observation, and every
// Observation must resolve to a SourceCall (or to the Observations it was computed from).

export type Provider = "coingecko" | "solana-rpc" | "phaseshift";

/** One outbound request. The credential is never part of this record. */
export interface SourceCall {
  id: string;
  provider: Provider;
  /** Path with query string, e.g. /onchain/networks/solana/pools/X/ohlcv/minute?aggregate=5 */
  endpoint: string;
  /** Why the agent made this call, in one line. */
  purpose: string;
  requestedAt: string; // ISO
  retrievedAt: string | null; // ISO, null when the call failed
  httpStatus: number | null;
  latencyMs: number | null;
  ok: boolean;
  error?: string;
  /** Upstream cache interval if documented, in seconds. */
  cacheSeconds?: number;
}

/**
 * How a value came to exist.
 * observed  - read directly from a source response
 * computed  - deterministic calculation over observed values (formula recorded)
 * inferred  - rule-based interpretation of computed/observed values
 */
export type Basis = "observed" | "computed" | "inferred";

export type ObservationKind =
  | "price_candle"
  | "volume_candle"
  | "price_return"
  | "volume_anomaly"
  | "price_anomaly"
  | "liquidity_event"
  | "liquidity_change"
  | "trade_flow"
  | "flow_concentration"
  | "pool_snapshot"
  | "cross_pool_divergence"
  | "benchmark_move"
  | "holder_count"
  | "holder_change"
  | "holder_concentration"
  | "token_security"
  | "onchain_confirmation"
  | "coordination"
  | "wash_activity"
  | "arrival_dynamics"
  | "counterfactual"
  | "insider_activity"
  | "wallet_origin"
  | "launch_context"
  | "token_extensions"
  | "data_gap";

export interface TimeBound {
  /** Earliest instant the observed thing could have happened (unix seconds). */
  start: number;
  /** Latest instant (unix seconds). For an exact block timestamp start === end. */
  end: number;
  /** Granularity of the source in seconds (0 = exact block time). */
  granularitySec: number;
  /** Where the timestamp came from. */
  origin: "block_timestamp" | "candle_open" | "snapshot" | "window" | "retrieval";
}

export interface Observation {
  id: string;
  kind: ObservationKind;
  basis: Basis;
  /** Token, pool or wallet address the observation is about. */
  subject: string;
  label: string;
  value: number | string | boolean | null;
  unit?: string;
  time: TimeBound;
  /** SourceCall ids for observed values. */
  sourceCallIds: string[];
  /** Observation ids this one was derived from (computed / inferred). */
  derivedFrom: string[];
  /** Formula or rule name for computed / inferred values. */
  method?: string;
  details?: Record<string, unknown>;
}

export type EntityType = "token" | "pool" | "wallet" | "transaction" | "dex";

export interface Entity {
  id: string; // address or tx hash
  type: EntityType;
  label: string;
}

export type EdgeType =
  | "token_in_pool"
  | "observation_about"
  | "wallet_executed"
  | "tx_in_pool"
  | "precedes"
  | "overlaps"
  | "funded_by"
  | "supports"
  | "contradicts";

export interface Edge {
  id: string;
  type: EdgeType;
  from: string; // entity id, observation id or hypothesis id
  to: string;
  /** Observation ids or SourceCall ids that justify this edge. Never empty. */
  basis: string[];
  note?: string;
}

export type HypothesisStatus = "SUPPORTED" | "CONTRADICTED" | "INCONCLUSIVE" | "INSUFFICIENT_DATA";

export interface HypothesisCheck {
  id: string;
  description: string;
  outcome: "supports" | "contradicts" | "missing";
  observationIds: string[];
  /** What would have to be observed to change this check. */
  wouldChangeIf?: string;
}

export interface HypothesisResult {
  id: string;
  title: string;
  statement: string;
  status: HypothesisStatus;
  checks: HypothesisCheck[];
  /** Plain-language reason for the status, generated from the checks. */
  rationale: string;
}

export type StageName =
  | "DISCOVER"
  | "SCREEN"
  | "DETECT"
  | "RECONSTRUCT"
  | "INVESTIGATE"
  | "CONNECT"
  | "HYPOTHESIZE"
  | "FALSIFY"
  | "VALIDATE"
  | "REPORT"
  | "REMEMBER";

export interface StageRecord {
  stage: StageName;
  status: "done" | "skipped" | "failed" | "partial";
  startedAt: string;
  finishedAt: string;
  notes: string[];
}

export interface TimelineEntry {
  observationId: string;
  label: string;
  time: TimeBound;
  /** Index in the ordering; entries with the same rank cannot be ordered given the data. */
  rank: number;
}

export interface DataQualityItem {
  check: string;
  status: "pass" | "warn" | "fail";
  detail: string;
}

export type StopReason =
  | "evidence_sufficient"
  | "no_anomaly"
  | "call_budget_exhausted"
  | "time_budget_exhausted"
  | "source_unavailable"
  | "insufficient_data"
  | "invalid_input";

export interface InvestigationReport {
  id: string;
  version: 1;
  target: { input: string; token?: string; pool?: string; symbol?: string; dex?: string; replayAt?: number };
  window: { start: number; end: number } | null;
  startedAt: string;
  finishedAt: string;
  stopReason: StopReason;
  /** Set when a recent archived case was returned instead of running again: its age in seconds at the time it was served. */
  reuse?: { ageSec: number };
  /**
   * CoinGecko Coin Insights (AI-written notes) published around the move, for the token's listed coin and for Solana.
   * Context for the reader only: the explanation tests and the Trade Guard never read it.
   */
  context?: {
    insights: { scope: "token" | "solana"; coinId: string; title: string; description: string; postedAt: string; relatedCoinIds: string[]; callId: string }[];
    checked: { scope: "token" | "solana"; coinId: string; callId: string; ok: boolean }[];
  };
  stages: StageRecord[];
  calls: SourceCall[];
  observations: Observation[];
  entities: Entity[];
  edges: Edge[];
  timeline: TimelineEntry[];
  hypotheses: HypothesisResult[];
  quality: DataQualityItem[];
  limitations: string[];
  summary: string[];
  /** Plain-language narrative built only from observation labels. */
  brief: string[];
  /** Pre-trade gate derived deterministically from the hypotheses and on-chain authorities. */
  guard: import("./guard").GuardResult;
  /** Re-evaluation of every explanation with thresholds ×0.75 and ×1.25 on the same evidence. */
  robustness?: import("./hypotheses").SensitivityResult;
  /** Archived cases with the same evidence pattern (set by the server's REMEMBER step). */
  related?: import("./memory").RelatedCase[];
  /** SHA-256 over the call log and observation values, set by the server. */
  fingerprint?: string;
  attribution: string;
}
