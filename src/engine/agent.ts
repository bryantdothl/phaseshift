import { EvidenceStore } from "./evidence";
import { evaluateGuard } from "./guard";
import { evaluateHypotheses, METHOD_VERSION, sensitivity, type Findings, type Measured, type SensitivityResult } from "./hypotheses";
import type { ChainSource, LiquidityEvent, MarketDataSource, PoolSummary, Trade } from "./ports";
import {
  cumulativeReturn,
  cusum,
  DEFAULT_ANOMALY,
  hhi,
  logReturns,
  mad,
  median,
  normalizedEntropy,
  scoreAnomalies,
  topShare,
  type AnomalyPoint,
  type Candle,
} from "./quant";
import {
  atomicExits,
  burstiness,
  commonFunders,
  constantProductCounterfactual,
  followOn,
  freshWalletShare,
  netDirectionalFlow,
  roundTripShare,
  sameBlockClusters,
  type WalletOrigin,
} from "./forensics";
import { buildTimeline, candleBound, exactBound, strictlyPrecedes, windowBound } from "./timeline";
import type {
  DataQualityItem,
  InvestigationReport,
  Observation,
  SourceCall,
  StageName,
  StageRecord,
  StopReason,
} from "./types";

export const WSOL = "So11111111111111111111111111111111111111112";
export const ATTRIBUTION = "Powered by CoinGecko API";
const CANDLE_SEC = 300; // 5-minute candles
const LEAD_SEC = 2 * 3600; // look back before the anomaly
const TRAIL_SEC = 3600; // look after it
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export interface AgentDeps {
  market: MarketDataSource;
  chain: ChainSource | null;
  store: EvidenceStore;
  now: () => number; // unix seconds
  /** Called whenever a stage finishes, for streaming progress to the UI. */
  onStage?: (s: StageRecord) => void;
  /** Discovery only: return true to skip a candidate pool (e.g. investigated recently). */
  skipPool?: (pool: string) => Promise<boolean>;
  /** Milliseconds left in the run's time budget. Optional on-chain enrichment stops early so the explanation tests always run. */
  remainingMs?: () => number;
}

/** Time kept back for CONNECT through REPORT, which make no network calls but must always run. */
const RESERVE_FOR_TESTS_MS = 15_000;

/** Discovery checks this many top-ranked pools against their own history before choosing one. */
const DISCOVERY_SHORTLIST = 4;

export interface InvestigateInput {
  /** Token mint or pool address. Empty = autonomous discovery. */
  address?: string;
  /**
   * Replay mode: unix seconds of a past moment to investigate. Candles are fetched up to this time
   * (plus the trailing window) and the anomaly nearest to it is chosen. Requires an address.
   */
  at?: number;
}

class StopInvestigation extends Error {
  constructor(readonly reason: StopReason, msg: string) {
    super(msg);
  }
}

const iso = (s: number) => new Date(s * 1000).toISOString();

export async function investigate(input: InvestigateInput, deps: AgentDeps): Promise<InvestigationReport> {
  const { market, chain, store } = deps;
  const startedAt = new Date().toISOString();
  const stages: StageRecord[] = [];
  const quality: DataQualityItem[] = [];
  let context: InvestigationReport["context"];
  const limitations: string[] = [
    "Hypothesis statuses describe consistency with observed data, not proven causes.",
    "Wallet addresses are treated as independent; common control between wallets is not established.",
    "OHLCV candles bound when something happened to a 5-minute interval; only block timestamps are exact.",
  ];
  const summary: string[] = [];
  const target: InvestigationReport["target"] = { input: input.address?.trim() ?? "" };
  let window: InvestigationReport["window"] = null;
  let stopReason: StopReason = "evidence_sufficient";
  let hypotheses: InvestigationReport["hypotheses"] = [];
  let robustness: SensitivityResult | undefined;

  let current: StageRecord | null = null;
  const begin = (stage: StageName) => {
    current = { stage, status: "done", startedAt: new Date().toISOString(), finishedAt: "", notes: [] };
  };
  const note = (s: string) => (current as StageRecord | null)?.notes.push(s);
  const end = (status: StageRecord["status"] = "done") => {
    const c = current as StageRecord | null;
    if (!c) return;
    if (c.status === "done") c.status = status;
    c.finishedAt = new Date().toISOString();
    stages.push(c);
    deps.onStage?.(c);
    current = null;
  };
  const gap = (subject: string, label: string, reason: string, callId?: string): Observation =>
    store.addObservation({
      kind: "data_gap",
      basis: "inferred",
      subject,
      label,
      value: reason,
      time: { start: deps.now(), end: deps.now(), granularitySec: 0, origin: "retrieval" },
      sourceCallIds: [],
      derivedFrom: [],
      method: "source-unavailable",
      details: callId ? { callId } : undefined,
    });
  const measured = (o: Observation): Measured => ({ value: Number(o.value), obsId: o.id });
  /** Records every call behind a result, including later pages and follow-up lookups. */
  const track = (r: { call: import("./types").SourceCall; extraCalls?: import("./types").SourceCall[] }) => {
    store.addCall(r.call);
    for (const c of r.extraCalls ?? []) store.addCall(c);
  };
  /** Successful call ids behind a result, for an observation's sourceCallIds. */
  const okIds = (r: { call: import("./types").SourceCall; extraCalls?: import("./types").SourceCall[] }) =>
    [r.call, ...(r.extraCalls ?? [])].filter((c) => c.ok).map((c) => c.id);
  const realNow = deps.now();
  const replay = typeof input.at === "number" && Number.isFinite(input.at);
  // Reference time: the moment being investigated. Live runs use the current time.
  const refNow = replay ? Math.min(Math.floor(input.at!) + TRAIL_SEC + CANDLE_SEC, realNow) : realNow;

  try {
    // ---------------- DISCOVER ----------------
    begin("DISCOVER");
    let pools: PoolSummary[] = [];
    let token = "";
    let primary: PoolSummary | undefined;
    let screened: Awaited<ReturnType<typeof market.poolOhlcv>> | undefined;
    const addr = target.input;
    if (addr && !BASE58.test(addr)) throw new StopInvestigation("invalid_input", "Input is not a valid Solana address");
    if (replay && !addr) throw new StopInvestigation("invalid_input", "Replay needs a token or pool address");
    if (replay && (input.at! > realNow || input.at! < realNow - 365 * 86400)) throw new StopInvestigation("invalid_input", "Replay time must be within the last 12 months");
    if (replay) {
      target.replayAt = Math.floor(input.at!);
      note(`Replay mode: investigating up to ${iso(refNow)}`);
    }
    if (!addr) {
      const d = await market.discoverPools("Find Solana pools with unusual short-term activity to investigate");
      track(d);
      if (!d.data?.length) throw new StopInvestigation("source_unavailable", "Discovery returned no pools");
      const ranked = [...d.data].sort((a, b) => Math.abs(b.priceChangePct.h1 ?? 0) - Math.abs(a.priceChangePct.h1 ?? 0));
      const fresh: typeof ranked = [];
      for (const c of ranked) {
        if (fresh.length >= DISCOVERY_SHORTLIST) break;
        if (deps.skipPool && (await deps.skipPool(c.address))) continue;
        fresh.push(c);
      }
      if (!fresh.length) throw new StopInvestigation("evidence_sufficient", "Every discovered pool was investigated recently");
      // Screen the shortlist in parallel and keep the highest-ranked pool that has enough history and a real anomaly,
      // so Discover does not stop on a brand-new pool or one whose 1h move is ordinary for it.
      const screens = await Promise.all(
        fresh.map((c) => market.poolOhlcv(c.address, "minute", 5, 1000, `Screen ${c.name}: 5-minute candles to check for an anomaly against its own baseline`)),
      );
      for (const [i, c] of fresh.entries()) {
        const r = screens[i]!;
        track(r);
        const cs = r.data ?? [];
        const enough = cs.length >= DEFAULT_ANOMALY.minBaseline + 2;
        const anomalous = enough && scoreAnomalies(cs).some((a) => a.metric === "return");
        if (!primary && anomalous) {
          primary = c;
          screened = r;
        } else if (!primary) {
          note(`Skipped ${c.name}: ${enough ? "no 5m move above the robust z threshold" : `only ${cs.length} candles of history`}`);
        }
      }
      if (!primary) {
        primary = fresh[0]!;
        screened = screens[0]!;
        note(`None of the ${fresh.length} shortlisted pools showed an anomaly; reporting on the top-ranked one`);
      }
      token = primary.baseTokenAddress ?? "";
      note(`Autonomous discovery picked ${primary.name} (ranked by 1h move among ${d.data.length} screened pools; ${fresh.length} checked against their own history)`);
    } else {
      const tp = await market.tokenPools(addr, "Resolve input as a token and list its pools");
      track(tp);
      if (tp.data && tp.data.length) {
        token = addr;
        pools = tp.data;
        note(`Input is a token with ${pools.length} pool(s)`);
      } else {
        const p = await market.pool(addr, "Resolve input as a pool address");
        track(p);
        if (!p.data) throw new StopInvestigation("invalid_input", "Address is neither a tracked Solana token nor a pool");
        primary = p.data;
        token = p.data.baseTokenAddress ?? "";
        note("Input is a pool address");
      }
    }
    if (token && pools.length === 0) {
      const tp = await market.tokenPools(token, "List all pools of the token for cross-venue comparison");
      track(tp);
      pools = tp.data ?? [];
    }
    if (primary && !pools.some((p) => p.address === primary!.address)) pools.unshift(primary);
    target.token = token || undefined;
    end();

    // ---------------- SCREEN ----------------
    begin("SCREEN");
    const usable = pools.filter((p) => (p.reserveUsd ?? 0) >= 5_000);
    primary ??= [...usable].sort((a, b) => (b.reserveUsd ?? 0) - (a.reserveUsd ?? 0))[0];
    if (!primary) throw new StopInvestigation("insufficient_data", "No pool with at least $5,000 liquidity");
    target.pool = primary.address;
    target.dex = primary.dexId ?? undefined;
    store.addEntity({ id: primary.address, type: "pool", label: primary.name });
    if (token) {
      store.addEntity({ id: token, type: "token", label: primary.name.split("/")[0]?.trim() || token.slice(0, 6) });
      target.symbol = primary.name.split("/")[0]?.trim();
    }
    const firstCall = [...store.calls.values()].filter((c) => c.ok).at(-1)!;
    const snap = store.addObservation({
      kind: "pool_snapshot",
      basis: "observed",
      subject: primary.address,
      label: `${primary.name} liquidity`,
      value: primary.reserveUsd,
      unit: "USD",
      time: { start: deps.now(), end: deps.now(), granularitySec: 0, origin: "snapshot" },
      sourceCallIds: [firstCall.id],
      derivedFrom: [],
      details: { volume24h: primary.volumeUsd.h24, dex: primary.dexId, createdAt: primary.createdAt },
    });
    if (token) store.addEdge("token_in_pool", token, primary.address, [snap.id]);
    note(`Primary pool ${primary.name} on ${primary.dexId ?? "unknown DEX"}, liquidity $${Math.round(primary.reserveUsd ?? 0).toLocaleString("en-US")}`);
    end();

    // ---------------- DETECT ----------------
    begin("DETECT");
    const oh =
      screened && screened.call.ok
        ? screened
        : await market.poolOhlcv(
            primary.address,
            "minute",
            5,
            1000,
            replay ? "5-minute candles up to the replay time to build a baseline and score anomalies" : "5-minute candles to build a baseline and score anomalies",
            replay ? refNow : undefined,
          );
    if (oh !== screened) track(oh);
    const candles = oh.data ?? [];
    if (candles.length < DEFAULT_ANOMALY.minBaseline + 2) {
      gap(primary.address, "Price history too short", `${candles.length} candles returned`, oh.call.id);
      throw new StopInvestigation("insufficient_data", "Not enough candle history to form a baseline");
    }
    const lastTs = candles.at(-1)!.t;
    const ageMin = Math.round((refNow - lastTs) / 60);
    quality.push({
      check: replay ? "Coverage at replay time" : "Freshness of latest candle",
      status: ageMin <= 30 ? "pass" : "warn",
      detail: replay ? `Latest 5m candle opened ${ageMin} min before the replay reference time` : `Latest 5m candle opened ${ageMin} min before retrieval`,
    });
    const expected = Math.floor((lastTs - candles[0]!.t) / CANDLE_SEC) + 1;
    const missingFrac = 1 - candles.length / expected;
    quality.push({
      check: "Candle continuity",
      status: missingFrac < 0.1 ? "pass" : "warn",
      detail: `${candles.length} of ${expected} expected 5m intervals present (${(missingFrac * 100).toFixed(1)}% missing; empty intervals usually mean no trades)`,
    });

    const anomalies = scoreAnomalies(candles);
    const priceAnoms = anomalies.filter((a) => a.metric === "return");
    if (priceAnoms.length === 0) {
      note("No 5m return exceeded the robust z threshold against its trailing baseline");
      const hours = Math.max(1, Math.round((lastTs - candles[0]!.t) / 3600));
      summary.push(`No unusual price move detected in the last ${hours}h of 5-minute data (|robust z| ≥ ${DEFAULT_ANOMALY.zThreshold}).`);
      if (candles.length < 100)
        summary.push(`The pool has only ${candles.length} five-minute candles of history, so its own baseline is short and already volatile; a move has to be extreme against that baseline to stand out.`);
      end("partial");
      // A pre-trade gate must not answer without the token's safety checks, so read the mint on-chain before stopping.
      if (token && chain) {
        const mint = await chain.mintAccount(token, "Read mint account on-chain: authorities and Token-2022 extensions");
        track(mint);
        if (mint.data) {
          store.addObservation({
            kind: "token_security",
            basis: "observed",
            subject: token,
            label: `On-chain mint: mint authority ${mint.data.mintAuthority ? "set" : "revoked"}, freeze authority ${mint.data.freezeAuthority ? "set" : "revoked"}`,
            value: mint.data.mintAuthority === null && mint.data.freezeAuthority === null,
            time: { start: deps.now(), end: deps.now(), granularitySec: 0, origin: "snapshot" },
            sourceCallIds: [mint.call.id],
            derivedFrom: [],
            details: { ...mint.data },
          });
          if (mint.data.extensions.length) {
            const worst = mint.data.extensions.some((e) => e.severity === "red") ? "red" : mint.data.extensions.some((e) => e.severity === "caution") ? "caution" : "info";
            store.addObservation({
              kind: "token_extensions",
              basis: "observed",
              subject: token,
              label: `Token-2022 extensions: ${mint.data.extensions.map((e) => e.effect).join("; ")}`,
              value: worst,
              time: { start: deps.now(), end: deps.now(), granularitySec: 0, origin: "snapshot" },
              sourceCallIds: [mint.call.id],
              derivedFrom: [],
              details: { extensions: mint.data.extensions },
            });
          }
        } else gap(token, "Mint account not readable", mint.call.error ?? "no data", mint.call.id);
      }
      throw new StopInvestigation("no_anomaly", "No unusual move to investigate");
    }
    // Live: strongest absolute move, ties toward the most recent.
    // Replay: strongest move within 6h of the requested time, else nearest to it.
    let candidates = priceAnoms;
    if (replay) {
      const near = priceAnoms.filter((a) => Math.abs(a.t - input.at!) <= 6 * 3600);
      candidates = near.length ? near : [...priceAnoms].sort((a, b) => Math.abs(a.t - input.at!) - Math.abs(b.t - input.at!)).slice(0, 1);
      if (!near.length) note("No anomaly within 6h of the replay time; using the nearest one found");
    }
    const event = [...candidates].sort((a, b) => Math.abs(b.z) - Math.abs(a.z) || b.t - a.t)[0]!;
    const direction: "up" | "down" = event.value >= 0 ? "up" : "down";
    const evCandle = candles.find((c) => c.t === event.t)!;
    const candleObs = store.addObservation({
      kind: "price_candle",
      basis: "observed",
      subject: primary.address,
      label: `Anomalous 5m candle (${direction})`,
      value: evCandle.c,
      unit: "USD",
      time: candleBound(evCandle.t, CANDLE_SEC),
      sourceCallIds: [oh.call.id],
      derivedFrom: [],
      details: { open: evCandle.o, high: evCandle.h, low: evCandle.l, close: evCandle.c, volumeUsd: evCandle.v },
    });
    const anomObs = store.addObservation({
      kind: "price_anomaly",
      basis: "computed",
      subject: primary.address,
      label: `5m return ${((Math.exp(event.value) - 1) * 100).toFixed(1)}% (robust z ${event.z.toFixed(1)})`,
      value: event.z,
      unit: "robust z",
      time: candleBound(evCandle.t, CANDLE_SEC),
      sourceCallIds: [],
      derivedFrom: [candleObs.id],
      method: `robust z of log return vs trailing ${event.baselineSize} candles (median/MAD×1.4826), threshold ${DEFAULT_ANOMALY.zThreshold}`,
    });
    const volAnom = anomalies.find((a) => a.metric === "volume" && Math.abs(a.t - event.t) <= CANDLE_SEC);
    if (volAnom) {
      store.addObservation({
        kind: "volume_anomaly",
        basis: "computed",
        subject: primary.address,
        label: `5m volume $${Math.round(volAnom.value).toLocaleString("en-US")} (robust z ${volAnom.z.toFixed(1)})`,
        value: volAnom.z,
        unit: "robust z",
        time: candleBound(volAnom.t, CANDLE_SEC),
        sourceCallIds: [],
        derivedFrom: [candleObs.id],
        method: "robust z of log(1+volume) vs trailing baseline",
      });
    }
    // CUSUM on standardized returns leading into the event to estimate where the shift began.
    const rets = logReturns(candles);
    const idx = rets.findIndex((r) => r.t === event.t);
    const lookback = rets.slice(Math.max(0, idx - 24), idx + 1);
    const base = rets.slice(Math.max(0, idx - 24 - DEFAULT_ANOMALY.baselineWindow), Math.max(0, idx - 24)).map((r) => r.r);
    let onsetTs = event.t;
    const s = mad(base);
    if (base.length >= DEFAULT_ANOMALY.minBaseline && s > 0) {
      const m = median(base);
      const cs = cusum(lookback.map((r) => (r.r - m) / s));
      if (cs.alarmIndex >= 0) {
        onsetTs = lookback[cs.onsetIndex]!.t;
        if (onsetTs < event.t) {
          store.addObservation({
            kind: "price_return",
            basis: "computed",
            subject: primary.address,
            label: `CUSUM places the ${cs.direction === "down" ? "downward" : "upward"} shift onset at ${iso(onsetTs).slice(11, 16)} UTC`,
            value: onsetTs,
            unit: "unix",
            time: candleBound(onsetTs, CANDLE_SEC),
            sourceCallIds: [],
            derivedFrom: [candleObs.id],
            method: "two-sided tabular CUSUM, k=0.5, h=5, on returns standardized by trailing median/MAD",
          });
        }
      }
    }
    const wStart = Math.min(onsetTs, event.t) - LEAD_SEC;
    const wEnd = Math.min(event.t + CANDLE_SEC + TRAIL_SEC, realNow);
    window = { start: wStart, end: wEnd };
    const pr = cumulativeReturn(candles, wStart, wEnd);
    const primaryRet = store.addObservation({
      kind: "price_return",
      basis: "computed",
      subject: primary.address,
      label: `Primary pool return over window ${pr === null ? "n/a" : ((Math.exp(pr) - 1) * 100).toFixed(1) + "%"}`,
      value: pr ?? event.value,
      unit: "log return",
      time: windowBound(wStart, wEnd),
      sourceCallIds: [],
      derivedFrom: [candleObs.id],
      method: "ln(close at window end / close at window start) on 5m candles",
    });
    note(`Event: ${direction} move at ${iso(event.t)} (z ${event.z.toFixed(1)}); window ${iso(wStart)} → ${iso(wEnd)}`);
    end();

    // ---------------- RECONSTRUCT (first pass) ----------------
    begin("RECONSTRUCT");
    note("Window anchored on the anomalous candle with 2h lead and 1h trail; events are ordered by time intervals, not point estimates");
    end();

    // ---------------- INVESTIGATE ----------------
    begin("INVESTIGATE");
    const findings: Findings = { direction, primaryReturn: measured(primaryRet) };
    const side: "buy" | "sell" = direction === "down" ? "sell" : "buy";
    let flowObsId: string | null = null;
    const pre = candles.filter((c) => c.t < wStart);

    // Every call below that does not depend on another one starts now and runs in parallel; each step awaits its own
    // result where it used to make the call. The evidence and the order of reasoning are unchanged, only the waiting is.
    // A rejected prefetch is observed here so it never surfaces as an unhandled rejection; the await below rethrows it.
    const early = <T,>(p: Promise<T>): Promise<T> => {
      p.catch(() => undefined);
      return p;
    };
    const STABLES = new Set(["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"]);
    const venueCandidates = pools
      .filter((p) => p.address !== primary!.address && (p.reserveUsd ?? 0) >= 5_000 && (p.volumeUsd.h24 ?? 0) > 0)
      .sort((a, b) => (b.volumeUsd.h24 ?? 0) - (a.volumeUsd.h24 ?? 0))
      .slice(0, 2);
    const preLiq = early(market.poolLiquidityEvents(primary.address, "Liquidity adds/removes to test whether LPs moved around the event", 4));
    const preVenue = venueCandidates.map((cand) =>
      early(market.poolOhlcv(cand.address, "minute", 5, 300, `Compare the same window on ${cand.name} (${cand.dexId ?? "other DEX"})`, wEnd)),
    );
    const preSolPools = token !== WSOL ? early(market.tokenPools(WSOL, "Find the deepest SOL pool as a market benchmark")) : null;
    const benchPick = (sp: Awaited<NonNullable<typeof preSolPools>>) =>
      (sp.data ?? [])
        .filter((p) => STABLES.has(p.baseTokenAddress ?? "") || STABLES.has(p.quoteTokenAddress ?? ""))
        .sort((a, b) => (b.volumeUsd.h24 ?? 0) - (a.volumeUsd.h24 ?? 0))
        .slice(0, 2);
    const preBench0 = preSolPools
      ? early(
          preSolPools.then((sp) => {
            const b0 = benchPick(sp)[0];
            return b0 ? market.poolOhlcv(b0.address, "minute", 5, 300, `SOL benchmark over the same window (${b0.name})`, wEnd) : null;
          }),
        )
      : null;
    const preHolders = token && realNow - wStart <= 7 * 86400 ? early(market.holdersChart(token, "Holder count around the window")) : null;
    const preInfo = token ? early(market.tokenInfo(token, "Token metadata and authority flags")) : null;
    const preMint = token && chain ? early(chain.mintAccount(token, "Read mint account on-chain to verify authorities independently")) : null;
    const preTop = token ? early(market.topTraders(token, "Lifetime top traders, to see whether profitable early holders were the ones moving the price")) : null;
    const preTopHolders = token && market.topHolders ? early(market.topHolders(token, "Largest current holders, to see whether they moved the price and how concentrated supply is")) : null;
    // Context only: CoinGecko's AI-written Coin Insights for Solana in the days around the move. Never an input to the tests.
    const dayOf = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
    const insightRange = { from: dayOf(wStart - 86400), to: dayOf(wEnd) };
    const preSolInsights = market.insights
      ? early(market.insights({ coinId: "solana", ...insightRange }, "CoinGecko Coin Insights on Solana around the move (context, not evidence)"))
      : null;
    let preTokenInsights: ReturnType<NonNullable<typeof market.insights>> | null = null;
    let tokenCoinId: string | null = null;

    // 1. Trades in window: who was on the moving side?
    const tr = await market.poolTradesRange(primary.address, wStart, wEnd, "Trades inside the event window to measure who moved the price");
    track(tr);
    let trades: Trade[] = [];
    if (!tr.data) {
      gap(primary.address, "Trades unavailable", tr.call.error ?? "no data", tr.call.id);
    } else {
      trades = tr.data.filter((t) => t.ts >= wStart && t.ts <= wEnd);
      const sideKind = direction === "down" ? "sell" : "buy";
      const byWallet = new Map<string, number>();
      for (const t of trades) if (t.kind === sideKind) byWallet.set(t.wallet, (byWallet.get(t.wallet) ?? 0) + t.volumeUsd);
      const w = [...byWallet.values()];
      const flowObs = store.addObservation({
        kind: "trade_flow",
        basis: "observed",
        subject: primary.address,
        label: `${trades.length} trades in window, ${byWallet.size} distinct ${sideKind}ers`,
        value: trades.length,
        unit: "trades",
        time: windowBound(wStart, wEnd),
        sourceCallIds: [tr.call.id],
        derivedFrom: [],
        details: {
          buyUsd: trades.filter((t) => t.kind === "buy").reduce((a, t) => a + t.volumeUsd, 0),
          sellUsd: trades.filter((t) => t.kind === "sell").reduce((a, t) => a + t.volumeUsd, 0),
        },
      });
      findings.tradeCount = measured(flowObs);
      flowObsId = flowObs.id;
      const fromTrades = (kind: Observation["kind"], label: string, value: number, unit: string, method: string, details?: Record<string, unknown>) =>
        store.addObservation({ kind, basis: "computed", subject: primary!.address, label, value, unit, time: windowBound(wStart, wEnd), sourceCallIds: [tr.call.id], derivedFrom: [flowObs.id], method, details });
      // Block-level synchronization
      const sb = sameBlockClusters(trades, side);
      if (trades.some((t) => t.block != null)) {
        const o = fromTrades(
          "coordination",
          `${(sb.clusteredShare * 100).toFixed(1)}% of ${side} volume in blocks shared by 2+ wallets (${sb.clusters.length} block${sb.clusters.length === 1 ? "" : "s"})`,
          sb.clusteredShare,
          "fraction",
          "Σ directional volume in blocks with ≥ 2 distinct wallets on the same side / total directional volume",
          { topClusters: sb.clusters.slice(0, 5).map((c) => ({ block: c.block, wallets: c.wallets.length, volumeUsd: Math.round(c.volumeUsd) })) },
        );
        findings.sameBlockShare = measured(o);
      } else {
        quality.push({ check: "Block numbers on trades", status: "warn", detail: "Trades carried no block numbers; block-level synchronization not measured" });
      }
      // Wash-like round trips
      const rt = roundTripShare(trades);
      findings.roundTripShare = measured(
        fromTrades("wash_activity", `Round-trip volume ${(rt.share * 100).toFixed(1)}% (${rt.wallets} wallets bought and sold)`, rt.share, "fraction", "Σ 2·min(bought, sold) per wallet / total window volume"),
      );
      // Arrival dynamics
      const b = burstiness(trades.filter((t) => t.kind === side).map((t) => t.ts));
      if (b !== null) fromTrades("arrival_dynamics", `Burstiness of ${side} arrivals ${b.toFixed(2)} (0 = random, 1 = clustered)`, b, "B", "Goh–Barabási B = (σ − μ)/(σ + μ) of inter-arrival seconds");
      const fo = followOn(trades, side);
      if (fo.newWalletShare !== null && fo.firstShockTs !== null) {
        fromTrades(
          "arrival_dynamics",
          `After the first large ${side} (${iso(fo.firstShockTs).slice(11, 16)} UTC), ${(fo.newWalletShare * 100).toFixed(0)}% of ${side} volume came from ${fo.newWallets} wallets not seen before it`,
          fo.newWalletShare,
          "fraction",
          "directional volume after the first ≥ p90 trade from wallets with no earlier trade in the window / all directional volume after it",
        );
      }
      if (trades.length >= 900) {
        quality.push({ check: "Trade coverage", status: "warn", detail: `Trade retrieval capped at ${trades.length}; window may contain more trades` });
      } else {
        quality.push({ check: "Trade coverage", status: "pass", detail: `${trades.length} trades retrieved for the window` });
      }
      if (w.length > 0) {
        const mk = (label: string, value: number, unit: string, method: string) =>
          store.addObservation({ kind: "flow_concentration", basis: "computed", subject: primary!.address, label, value, unit, time: windowBound(wStart, wEnd), sourceCallIds: [], derivedFrom: [flowObs.id], method });
        findings.top3DirectionalShare = measured(mk(`Top-3 wallet share of ${sideKind} volume ${(topShare(w, 3) * 100).toFixed(1)}%`, topShare(w, 3), "fraction", "sum of 3 largest wallet volumes / total"));
        findings.directionalHhi = measured(mk(`HHI of ${sideKind} volume ${hhi(w).toFixed(3)}`, hhi(w), "index", "Σ s_i², s_i = wallet share of volume"));
        findings.directionalEntropy = measured(mk(`Entropy of ${sideKind} volume ${normalizedEntropy(w).toFixed(2)}`, normalizedEntropy(w), "0-1", "−Σ s_i ln s_i / ln n"));
        findings.directionalWallets = measured(mk(`${byWallet.size} distinct ${sideKind}ers`, byWallet.size, "wallets", "count of distinct tx_from_address on the moving side"));
      }
      // Largest trades become timeline entries with exact block timestamps.
      for (const t of [...trades].filter((x) => x.kind === sideKind).sort((a, b) => b.volumeUsd - a.volumeUsd).slice(0, 3)) {
        store.addEntity({ id: t.wallet, type: "wallet", label: `${t.wallet.slice(0, 4)}…${t.wallet.slice(-4)}` });
        store.addEntity({ id: t.txHash, type: "transaction", label: `${t.kind} $${Math.round(t.volumeUsd).toLocaleString("en-US")}` });
        const o = store.addObservation({
          kind: "trade_flow",
          basis: "observed",
          subject: t.txHash,
          label: `Large ${t.kind}: $${Math.round(t.volumeUsd).toLocaleString("en-US")}`,
          value: t.volumeUsd,
          unit: "USD",
          time: exactBound(t.ts),
          sourceCallIds: [tr.call.id],
          derivedFrom: [],
          details: { wallet: t.wallet, txHash: t.txHash },
        });
        store.addEdge("wallet_executed", t.wallet, t.txHash, [o.id]);
        store.addEdge("tx_in_pool", t.txHash, primary.address, [o.id]);
      }
    }

    // 2. Liquidity events: did LPs leave before or during the move?
    const le = await preLiq;
    track(le);
    let lpEvents: LiquidityEvent[] = [];
    if (!le.data) {
      const g = gap(primary.address, "Liquidity events unavailable", le.call.httpStatus === 400 ? "Not supported for this DEX (CoinGecko supports PumpSwap and Meteora DAMM v2 on Solana)" : le.call.error ?? "no data", le.call.id);
      findings.liquidityGapObsId = g.id;
    } else {
      const leadTs = Math.min(onsetTs, event.t) - 1800;
      lpEvents = le.data.filter((e) => e.ts >= Math.min(wStart, leadTs) && e.ts <= wEnd);
      const oldest = le.data.length ? Math.min(...le.data.map((e) => e.ts)) : null;
      if (oldest !== null && oldest > Math.min(wStart, leadTs) && le.data.length >= 150) {
        quality.push({ check: "Liquidity event coverage", status: "warn", detail: "Retrieved liquidity history does not reach back to the window start" });
      }
      const removed = lpEvents.filter((e) => e.kind === "remove").reduce((a, e) => a + e.volumeUsd, 0);
      const added = lpEvents.filter((e) => e.kind === "add").reduce((a, e) => a + e.volumeUsd, 0);
      const reserveNow = primary.reserveUsd ?? 0;
      // Pre-event reserve estimate: current reserve plus net removals since window start. An approximation; price moves also change reserve USD value.
      const preReserve = Math.max(1, reserveNow + removed - added);
      const lc = store.addObservation({
        kind: "liquidity_change",
        basis: "computed",
        subject: primary.address,
        label: `Liquidity removed $${Math.round(removed).toLocaleString("en-US")} / added $${Math.round(added).toLocaleString("en-US")} in window`,
        value: removed / preReserve,
        unit: "fraction of est. pre-event reserve",
        time: windowBound(Math.min(wStart, leadTs), wEnd),
        sourceCallIds: [le.call.id],
        derivedFrom: [snap.id],
        method: "Σ remove volume_in_usd / (current reserve + removed − added); approximation that ignores price-driven reserve revaluation",
        details: { removedUsd: removed, addedUsd: added, events: lpEvents.length },
      });
      const la = store.addObservation({
        kind: "liquidity_change",
        basis: "computed",
        subject: primary.address,
        label: `Liquidity added as share of est. pre-event reserve ${((added / preReserve) * 100).toFixed(1)}%`,
        value: added / preReserve,
        unit: "fraction",
        time: windowBound(Math.min(wStart, leadTs), wEnd),
        sourceCallIds: [le.call.id],
        derivedFrom: [snap.id],
        method: "Σ add volume_in_usd / estimated pre-event reserve",
      });
      findings.liquidityRemovedFrac = measured(lc);
      findings.liquidityAddedFrac = measured(la);
      if (flowObsId && trades.length) {
        const net = netDirectionalFlow(trades, side);
        const cf = constantProductCounterfactual(preReserve, removed, added, net, side, Number(primaryRet.value));
        if (cf && cf.amplification !== null) {
          const pctOf = (lr: number) => ((Math.exp(lr) - 1) * 100).toFixed(1);
          const o = store.addObservation({
            kind: "counterfactual",
            basis: "computed",
            subject: primary.address,
            label: `Model: net ${side}s of $${Math.round(net).toLocaleString("en-US")} move price ${pctOf(cf.modelReturnActual)}% after LP changes vs ${pctOf(cf.modelReturnWithLp)}% if liquidity had stayed`,
            value: cf.amplification,
            unit: "× amplification",
            time: windowBound(wStart, wEnd),
            sourceCallIds: [le.call.id, tr.call.id],
            derivedFrom: [lc.id, flowObsId],
            method: "fee-less constant-product: price ratio = (H/(H+V))² for a net sell V into quote-side reserve H = reserve/2; run with est. pre-event reserve and with reserve − removed + added. MODEL VALUE, not an observation.",
            details: { ...cf, explainedSharePct: cf.explainedShare === null ? null : Math.round(cf.explainedShare * 100) },
          });
          findings.lpAmplification = measured(o);
          if (!/pump/i.test(primary.dexId ?? "")) limitations.push("Counterfactual assumes a constant-product pool; this pool's DEX may use concentrated liquidity, so the model is indicative only.");
        }
        const ax = atomicExits(lpEvents, trades);
        if (ax.sameBlock.length || ax.sameWallet.length) {
          store.addObservation({
            kind: "liquidity_change",
            basis: "computed",
            subject: primary.address,
            label: `${ax.sameWallet.length} LP removal(s) by wallets that also sold; ${ax.sameBlock.length} in the same block as a sell`,
            value: ax.sameWallet.length + ax.sameBlock.length,
            unit: "events",
            time: windowBound(Math.min(wStart, leadTs), wEnd),
            sourceCallIds: [le.call.id, tr.call.id],
            derivedFrom: [lc.id, flowObsId],
            method: "LP remove events matched to window sells by wallet address and by block number",
            details: { sameWallet: ax.sameWallet.map((e) => e.txHash), sameBlock: ax.sameBlock.map((e) => e.txHash) },
          });
        }
      }
      const evBound = candleBound(event.t, CANDLE_SEC);
      const removes = lpEvents.filter((e) => e.kind === "remove").sort((a, b) => b.volumeUsd - a.volumeUsd);
      const lpObsIds: string[] = [];
      for (const e of removes.slice(0, 3)) {
        store.addEntity({ id: e.wallet, type: "wallet", label: `${e.wallet.slice(0, 4)}…${e.wallet.slice(-4)}` });
        store.addEntity({ id: e.txHash, type: "transaction", label: `LP remove $${Math.round(e.volumeUsd).toLocaleString("en-US")}` });
        const o = store.addObservation({
          kind: "liquidity_event",
          basis: "observed",
          subject: e.txHash,
          label: `LP removal $${Math.round(e.volumeUsd).toLocaleString("en-US")}`,
          value: e.volumeUsd,
          unit: "USD",
          time: exactBound(e.ts),
          sourceCallIds: [le.call.id],
          derivedFrom: [],
          details: { wallet: e.wallet, txHash: e.txHash },
        });
        lpObsIds.push(o.id);
        store.addEdge("wallet_executed", e.wallet, e.txHash, [o.id]);
        store.addEdge("tx_in_pool", e.txHash, primary.address, [o.id]);
      }
      if (direction === "down") {
        const precedes = removes.some((e) => strictlyPrecedes(exactBound(e.ts), evBound));
        const po = store.addObservation({
          kind: "liquidity_change",
          basis: "inferred",
          subject: primary.address,
          label: precedes ? "A liquidity removal precedes the anomalous candle" : "No liquidity removal precedes the anomalous candle",
          value: precedes,
          time: windowBound(Math.min(wStart, leadTs), evBound.end),
          sourceCallIds: [],
          derivedFrom: lpObsIds.length ? [...lpObsIds, anomObs.id] : [lc.id, anomObs.id],
          method: "strict interval ordering: removal block time < candle open",
        });
        findings.removalPrecedesMove = measured(po);
      }
    }

    // 3. Cross-venue: did other pools of the token move too?
    // Candidates need liquidity and recent trading: a graduated launchpad curve keeps a reserve figure but no candles.
    // Both candidates were requested in parallel above.
    let secondary: (typeof pools)[number] | undefined;
    let so: Awaited<ReturnType<typeof market.poolOhlcv>> | undefined;
    let sr: number | null = null;
    for (const [ci, cand] of venueCandidates.entries()) {
      const r = await preVenue[ci]!;
      track(r);
      const ret = r.data ? cumulativeReturn(r.data, wStart, wEnd) : null;
      secondary = cand;
      so = r;
      sr = ret;
      if (ret !== null) break;
      gap(cand.address, `No candles covering the window on ${cand.name}`, r.call.error ?? `${r.data?.length ?? 0} candles returned, none bracketing the window`, r.call.id);
    }
    if (secondary && so) {
      if (sr === null) {
        note("No other pool of the token has candles covering the window; cross-venue check skipped");
      } else {
        store.addEntity({ id: secondary.address, type: "pool", label: secondary.name });
        const o = store.addObservation({
          kind: "cross_pool_divergence",
          basis: "computed",
          subject: secondary.address,
          label: `${secondary.name} return over window ${((Math.exp(sr) - 1) * 100).toFixed(1)}%`,
          value: sr,
          unit: "log return",
          time: windowBound(wStart, wEnd),
          sourceCallIds: [so.call.id],
          derivedFrom: [],
          method: "ln(close end / close start) on the second pool's 5m candles",
        });
        // computed from an observed response: record the call directly
        if (token) store.addEdge("token_in_pool", token, secondary.address, [so.call.id]);
        findings.secondaryReturn = measured(o);
      }
    } else {
      note("No second pool with ≥ $5,000 liquidity and recent trading; cross-venue check skipped");
    }

    // 4. Benchmark: was this the whole market?
    if (token !== WSOL) {
      const sp = await preSolPools!;
      track(sp);
      // SOL priced against a USD stablecoin, most traded first. Reserve alone can point at a pool that barely trades.
      const benchCandidates = benchPick(sp);
      if (!benchCandidates.length) note("No SOL / USD stablecoin pool found; market benchmark skipped");
      for (const [bi, bench] of benchCandidates.entries()) {
        const first = bi === 0 ? await preBench0 : null;
        const bo = first ?? (await market.poolOhlcv(bench.address, "minute", 5, 300, `SOL benchmark over the same window (${bench.name})`, wEnd));
        track(bo);
        const br = bo.data ? cumulativeReturn(bo.data, wStart, wEnd) : null;
        if (br === null) {
          gap(bench.address, `Benchmark candles do not cover the window on ${bench.name}`, bo.call.error ?? `${bo.data?.length ?? 0} candles returned, none bracketing the window`, bo.call.id);
          continue;
        }
        {
          const o = store.addObservation({
            kind: "benchmark_move",
            basis: "computed",
            subject: bench.address,
            label: `SOL benchmark (${bench.name}) over window ${((Math.exp(br) - 1) * 100).toFixed(2)}%`,
            value: br,
            unit: "log return",
            time: windowBound(wStart, wEnd),
            sourceCallIds: [bo.call.id],
            derivedFrom: [],
            method: "ln(close end / close start) on the benchmark pool's 5m candles",
          });
          findings.benchmarkReturn = measured(o);
        }
        break;
      }
    }

    // 5. Holders: did the holder base change across the window? (Only meaningful if the window is recent.)
    if (token && realNow - wStart <= 7 * 86400) {
      const hc = await preHolders!;
      track(hc);
      const pts = hc.data ?? [];
      const before = [...pts].filter((p) => p.ts <= wStart).at(-1);
      const after = [...pts].filter((p) => p.ts >= wEnd)[0] ?? pts.at(-1);
      if (before && after && after.ts > before.ts && before.holders > 0) {
        const o = store.addObservation({
          kind: "holder_change",
          basis: "computed",
          subject: token,
          label: `Holders ${before.holders.toLocaleString("en-US")} → ${after.holders.toLocaleString("en-US")}`,
          value: (after.holders - before.holders) / before.holders,
          unit: "fraction",
          time: windowBound(before.ts, after.ts),
          sourceCallIds: [hc.call.id],
          derivedFrom: [],
          method: "(holders after − holders before) / holders before, nearest snapshots bracketing the window",
        });
        findings.holderChange = measured(o);
        if (after.ts - before.ts > 6 * 3600) quality.push({ check: "Holder snapshot spacing", status: "warn", detail: "Holder snapshots bracket the window loosely; change may include activity outside it" });
      } else if (!hc.data) {
        gap(token, "Holder history unavailable", hc.call.error ?? "no data", hc.call.id);
      }
    }

    // 6. Token security context: CoinGecko view, independently checked on-chain.
    if (token) {
      const ti = await preInfo!;
      track(ti);
      if (ti.data?.coingeckoCoinId && market.insights) {
        tokenCoinId = ti.data.coingeckoCoinId;
        preTokenInsights = early(
          market.insights({ coinId: ti.data.coingeckoCoinId, ...insightRange }, `CoinGecko Coin Insights on ${ti.data.coingeckoCoinId} around the move (context, not evidence)`),
        );
      }
      if (ti.data) {
        target.symbol = ti.data.symbol || target.symbol;
        store.addObservation({
          kind: "token_security",
          basis: "observed",
          subject: token,
          label: `CoinGecko: mint authority ${ti.data.mintAuthority ?? "n/a"}, freeze authority ${ti.data.freezeAuthority ?? "n/a"}, GT score ${ti.data.gtScore ?? "n/a"}`,
          value: ti.data.gtScore,
          time: { start: deps.now(), end: deps.now(), granularitySec: 0, origin: "snapshot" },
          sourceCallIds: [ti.call.id],
          derivedFrom: [],
          details: {
            holders: ti.data.holderCount,
            distribution: ti.data.holderDistribution,
            launchpadCompletedAt: ti.data.launchpadCompletedAt,
            developerAddress: ti.data.developerAddress,
            developerHoldingPct: ti.data.developerHoldingPct,
          },
        });
        // Launch context: how long after leaving the launchpad bonding curve did the move happen?
        if (ti.data.launchpadCompleted && ti.data.launchpadCompletedAt) {
          const grad = Date.parse(ti.data.launchpadCompletedAt);
          if (Number.isFinite(grad)) {
            const g = Math.floor(grad / 1000);
            const mins = Math.round((event.t - g) / 60);
            const tokenObs = [...store.observations.values()].filter((o) => o.kind === "token_security" && o.sourceCallIds.includes(ti.call.id)).at(-1)!;
            store.addObservation({
              kind: "launch_context",
              basis: "computed",
              subject: token,
              label:
                mins >= 0
                  ? `Token graduated from its launchpad ${mins < 120 ? `${mins} min` : mins < 2880 ? `${(mins / 60).toFixed(1)} h` : `${(mins / 1440).toFixed(1)} days`} before the anomalous candle`
                  : `Anomalous candle came ${Math.abs(mins)} min before the token graduated from its launchpad`,
              value: mins,
              unit: "minutes",
              time: exactBound(g),
              sourceCallIds: [ti.call.id],
              derivedFrom: [tokenObs.id],
              method: "anomalous candle open − launchpad_details.completed_at",
              details: { migratedPool: ti.data.migratedPool, migratedToPrimary: ti.data.migratedPool === primary.address },
            });
          }
        }
      }
      if (chain) {
        const mint = await preMint!;
        track(mint);
        if (mint.data) {
          const o = store.addObservation({
            kind: "token_security",
            basis: "observed",
            subject: token,
            label: `On-chain mint: mint authority ${mint.data.mintAuthority ? "set" : "revoked"}, freeze authority ${mint.data.freezeAuthority ? "set" : "revoked"}`,
            value: mint.data.mintAuthority === null && mint.data.freezeAuthority === null,
            time: { start: deps.now(), end: deps.now(), granularitySec: 0, origin: "snapshot" },
            sourceCallIds: [mint.call.id],
            derivedFrom: [],
            details: { ...mint.data },
          });
          if (mint.data.extensions.length) {
            const worst = mint.data.extensions.some((e) => e.severity === "red") ? "red" : mint.data.extensions.some((e) => e.severity === "caution") ? "caution" : "info";
            store.addObservation({
              kind: "token_extensions",
              basis: "observed",
              subject: token,
              label: `Token-2022 extensions: ${mint.data.extensions.map((e) => e.effect).join("; ")}`,
              value: worst,
              time: { start: deps.now(), end: deps.now(), granularitySec: 0, origin: "snapshot" },
              sourceCallIds: [mint.call.id],
              derivedFrom: [],
              details: { extensions: mint.data.extensions },
            });
          }
          if (ti.data) {
            const cgRevoked = (x: string | null) => x === null || x.toLowerCase() === "no";
            const agree = cgRevoked(ti.data.mintAuthority) === (mint.data.mintAuthority === null) && cgRevoked(ti.data.freezeAuthority) === (mint.data.freezeAuthority === null);
            quality.push({ check: "Authority flags: CoinGecko vs on-chain", status: agree ? "pass" : "warn", detail: agree ? "Both sources agree" : `Sources disagree; on-chain value (${o.label}) is authoritative` });
          }
        } else gap(token, "Mint account not readable", mint.call.error ?? "no data", mint.call.id);
      }
    }

    // 6b. Insider exit: developer wallet and lifetime top-profit traders among the movers.
    if (token && flowObsId && trades.length) {
      const devObsSource = [...store.observations.values()].find((o) => o.kind === "token_security" && o.sourceCallIds.some((c) => store.calls.get(c)?.provider === "coingecko"));
      const dev = (devObsSource?.details?.developerAddress as string | undefined) ?? null;
      if (dev && devObsSource) {
        const devTrades = trades.filter((t) => t.wallet === dev && t.kind === "sell");
        const devLp = lpEvents.filter((e) => e.wallet === dev && e.kind === "remove");
        const acted = devTrades.length + devLp.length > 0;
        store.addEntity({ id: dev, type: "wallet", label: `developer ${dev.slice(0, 4)}…${dev.slice(-4)}` });
        const o = store.addObservation({
          kind: "insider_activity",
          basis: "inferred",
          subject: dev,
          label: acted
            ? `Developer wallet ${[
                devTrades.length ? `sold ${devTrades.length}× ($${Math.round(devTrades.reduce((a, t) => a + t.volumeUsd, 0)).toLocaleString("en-US")})` : "",
                devLp.length ? `removed liquidity ${devLp.length}× ($${Math.round(devLp.reduce((a, e) => a + e.volumeUsd, 0)).toLocaleString("en-US")})` : "",
              ]
                .filter(Boolean)
                .join(" and ")} inside the window`
            : "Developer wallet made no sells or LP removals in the window",
          value: acted,
          time: windowBound(wStart, wEnd),
          sourceCallIds: [],
          derivedFrom: [devObsSource.id, flowObsId],
          method: "match CoinGecko developer_address against window trades and liquidity events",
        });
        findings.developerActed = { value: acted ? 1 : 0, obsId: o.id };
      }
      const tt = await preTop!;
      track(tt);
      if (tt.data && tt.data.length) {
        const profitable = new Set(tt.data.filter((t) => (t.realizedPnlUsd ?? 0) > 0).map((t) => t.address));
        const dirTot = trades.filter((t) => t.kind === side).reduce((a, t) => a + t.volumeUsd, 0);
        const ins = trades.filter((t) => t.kind === side && profitable.has(t.wallet)).reduce((a, t) => a + t.volumeUsd, 0);
        if (dirTot > 0) {
          const o = store.addObservation({
            kind: "insider_activity",
            basis: "computed",
            subject: token,
            label: `${((ins / dirTot) * 100).toFixed(1)}% of ${side} volume from lifetime top-profit traders (${profitable.size} in list)`,
            value: ins / dirTot,
            unit: "fraction",
            time: windowBound(wStart, wEnd),
            sourceCallIds: [tt.call.id],
            derivedFrom: [flowObsId],
            method: "directional window volume from wallets in top_traders with realized_pnl_usd > 0 / total directional volume",
          });
          findings.insiderShare = measured(o);
        }
      } else if (!tt.call.ok) {
        gap(token, "Top traders unavailable", tt.call.error ?? "no data", tt.call.id);
      }
      if (preTopHolders) {
        const th = await preTopHolders;
        track(th);
        const poolAccounts = new Set([primary.address, ...(pools ?? []).map((p) => p.address)]);
        const isPool = (h: { address: string; label: string | null }) => poolAccounts.has(h.address) || /pool|amm|liquidity|vault|bonding|curve/i.test(h.label ?? "");
        const holders = (th.data ?? []).filter((h) => !isPool(h));
        if (holders.length) {
          const top10 = holders.slice(0, 10).reduce((a, h) => a + (h.percentage ?? 0), 0);
          const conc = store.addObservation({
            kind: "holder_concentration",
            basis: "observed",
            subject: token,
            label: `Top 10 holders own ${top10.toFixed(1)}% of supply (pool accounts excluded)`,
            value: top10 / 100,
            unit: "fraction",
            time: { start: deps.now(), end: deps.now(), granularitySec: 0, origin: "snapshot" },
            sourceCallIds: [th.call.id],
            derivedFrom: [],
            details: { holders: holders.slice(0, 10).map((h) => ({ address: h.address, label: h.label, percentage: h.percentage, valueUsd: h.valueUsd })) },
          });
          const big = new Set(holders.map((h) => h.address));
          const dirTot = trades.filter((t) => t.kind === side).reduce((a, t) => a + t.volumeUsd, 0);
          const movers = new Set(trades.filter((t) => t.kind === side && big.has(t.wallet)).map((t) => t.wallet));
          const vol = trades.filter((t) => t.kind === side && big.has(t.wallet)).reduce((a, t) => a + t.volumeUsd, 0);
          if (dirTot > 0) {
            const o = store.addObservation({
              kind: "insider_activity",
              basis: "computed",
              subject: token,
              label: `${((vol / dirTot) * 100).toFixed(1)}% of ${side} volume from ${movers.size} of the ${holders.length} largest current holders`,
              value: vol / dirTot,
              unit: "fraction",
              time: windowBound(wStart, wEnd),
              sourceCallIds: [th.call.id],
              derivedFrom: [flowObsId, conc.id],
              method: "directional window volume from wallets in top_holders (pool accounts excluded) / total directional volume; holders who sold out entirely no longer appear",
            });
            findings.topHolderShare = measured(o);
          }
        } else if (!th.call.ok) {
          gap(token, "Top holders unavailable", th.call.error ?? "no data", th.call.id);
        }
      }
    }

    // Coin Insights: started with the other prefetches, collected here. Recorded in the call log and shown as context.
    for (const [scope, pending, coinId] of [
      ["token", preTokenInsights, tokenCoinId],
      ["solana", preSolInsights, "solana"],
    ] as [ "token" | "solana", typeof preSolInsights, string | null ][]) {
      if (!pending) continue;
      const r = await pending;
      track(r);
      const id = coinId ?? "";
      context ??= { insights: [], checked: [] };
      context.checked.push({ scope, coinId: id, callId: r.call.id, ok: r.call.ok });
      // Notes from before or during the move come first: a note written after it cannot be why it happened.
      const late = (iso: string) => Date.parse(iso) / 1000 > wEnd;
      const ranked = [...(r.data ?? [])].sort((a, b) => Number(late(a.postedAt)) - Number(late(b.postedAt)) || b.postedAt.localeCompare(a.postedAt));
      for (const it of ranked.slice(0, scope === "token" ? 5 : 3)) {
        context.insights.push({ scope, coinId: id, callId: r.call.id, ...it });
      }
    }

    // 7 (started early). The on-chain timestamp checks only need the trades and liquidity events already read,
    // so they run alongside the funding trace instead of after it.
    const confirmKey = chain
      ? [...store.observations.values()]
          .filter((o) => (o.kind === "liquidity_event" || o.kind === "trade_flow") && o.time.origin === "block_timestamp")
          .sort((a, b) => Number(b.value) - Number(a.value))
          .slice(0, 2)
      : [];
    const confirmLookups = confirmKey.map((k) => {
      const sig = String(k.details?.txHash ?? "");
      if (!chain || !sig || (deps.remainingMs && deps.remainingMs() < RESERVE_FOR_TESTS_MS + 4_000)) return null;
      return early(chain.confirmTx(sig, `Confirm ${k.label} on-chain and compare timestamps`));
    });

    // 6c. Funding ancestry of the wallets that moved the price (Solana RPC, one hop, bounded).
    if (chain && flowObsId && trades.length) {
      const vol = new Map<string, number>();
      for (const t of trades) if (t.kind === side) vol.set(t.wallet, (vol.get(t.wallet) ?? 0) + t.volumeUsd);
      const top = [...vol.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([w]) => w);
      const origins: WalletOrigin[] = [];
      const originObs: string[] = [];
      // All wallets are traced at once; results are read back in volume order so the report is deterministic.
      const canTrace = !deps.remainingMs || deps.remainingMs() >= RESERVE_FOR_TESTS_MS + 8_000;
      if (!canTrace) {
        note(`Funding trace skipped to keep time for the explanation tests (slow data sources)`);
        limitations.push(`Funding ancestry traced for 0 of ${top.length} top wallets; earlier calls used the time budget.`);
      }
      const traces = canTrace ? top.map((w) => early(chain.walletOrigin(w, `Trace who first funded top ${side} wallet ${w.slice(0, 4)}…`))) : [];
      for (const [wi, w] of top.entries()) {
        if (!traces[wi]) break;
        const r = await traces[wi]!;
        track(r);
        if (!r.data) continue;
        origins.push(r.data);
        store.addEntity({ id: w, type: "wallet", label: `${w.slice(0, 4)}…${w.slice(-4)}` });
        const o = store.addObservation({
          kind: "wallet_origin",
          basis: "observed",
          subject: w,
          label: r.data.complete
            ? `Wallet ${w.slice(0, 4)}… first seen ${r.data.firstSeen ? iso(r.data.firstSeen).slice(0, 10) : "unknown"}, first funded by ${r.data.funder ? r.data.funder.slice(0, 4) + "…" + r.data.funder.slice(-4) : "unknown"}`
            : `Wallet ${w.slice(0, 4)}… has > 1000 transactions; origin not traced`,
          value: r.data.funder,
          time: r.data.firstSeen ? exactBound(r.data.firstSeen) : { start: deps.now(), end: deps.now(), granularitySec: 0, origin: "retrieval" },
          sourceCallIds: okIds(r),
          derivedFrom: [],
          details: { ...r.data },
        });
        originObs.push(o.id);
        if (r.data.funder) {
          store.addEntity({ id: r.data.funder, type: "wallet", label: `funder ${r.data.funder.slice(0, 4)}…${r.data.funder.slice(-4)}` });
          store.addEdge("funded_by", w, r.data.funder, [o.id]);
        }
      }
      const known = origins.filter((o) => o.complete);
      if (originObs.length) {
        const groups = commonFunders(origins);
        const largest = groups.reduce((m, g) => Math.max(m, g.wallets.length), 0);
        const cf = store.addObservation({
          kind: "coordination",
          basis: "computed",
          subject: primary.address,
          label: groups.length
            ? `${largest} of ${known.length} traced top ${side} wallets share a first funder (${groups[0]!.funder.slice(0, 4)}…)`
            : `${known.length} of ${top.length} top ${side} wallets traced; no shared first funder`,
          value: largest,
          unit: "wallets",
          time: windowBound(wStart, wEnd),
          sourceCallIds: [],
          derivedFrom: originObs,
          method: "group traced wallets by the account that sent their first SOL (one hop, wallets with ≤ 1000 signatures)",
          details: { groups },
        });
        findings.commonFunderWallets = measured(cf);
        findings.originsKnown = { value: known.length, obsId: cf.id };
        const fr = freshWalletShare(origins, event.t);
        if (fr.share !== null) {
          findings.freshWalletShare = measured(
            store.addObservation({
              kind: "coordination",
              basis: "computed",
              subject: primary.address,
              label: `${Math.round(fr.share * 100)}% of ${fr.known} traced top ${side} wallets were created within 7 days of the move`,
              value: fr.share,
              unit: "fraction",
              time: windowBound(wStart, wEnd),
              sourceCallIds: [],
              derivedFrom: originObs,
              method: "first-seen time within 7 days before the anomalous candle",
            }),
          );
        }
      }
    }

    // 7. Independent timestamp check: does the chain agree with CoinGecko on the key transactions?
    if (chain) {
      const key = confirmKey;
      let agreeCount = 0;
      let checked = 0;
      const lookupErrors: string[] = [];
      const lookups = confirmLookups;
      for (const [ki, k] of key.entries()) {
        const sig = String(k.details?.txHash ?? "");
        if (!sig) continue;
        if (!lookups[ki]) {
          lookupErrors.push("skipped to keep time for the explanation tests");
          continue;
        }
        const cf = await lookups[ki]!;
        track(cf);
        if (!cf.data || cf.data.blockTime === null) lookupErrors.push(cf.call.error ?? "no block time returned");
        if (cf.data && cf.data.blockTime !== null) {
          checked++;
          const diff = Math.abs(cf.data.blockTime - k.time.start);
          if (diff <= 2) agreeCount++;
          const o = store.addObservation({
            kind: "onchain_confirmation",
            basis: "observed",
            subject: sig,
            label: `Chain confirms tx at slot ${cf.data.slot}${cf.data.success ? "" : " (failed tx)"}; block time differs by ${diff}s from CoinGecko`,
            value: diff,
            unit: "seconds",
            time: exactBound(cf.data.blockTime),
            sourceCallIds: [cf.call.id],
            derivedFrom: [],
            details: { slot: cf.data.slot, success: cf.data.success },
          });
          store.addEdge("observation_about", o.id, sig, [o.id, k.id], "independent confirmation");
        }
      }
      if (key.length) {
        const failed = lookupErrors.length;
        const why = failed ? ` (${[...new Set(lookupErrors)].join("; ")})` : "";
        quality.push(
          checked === 0
            ? { check: "Block timestamps: CoinGecko vs Solana RPC", status: "warn", detail: `Not checked: ${failed} of ${key.length} on-chain lookups failed${why}` }
            : {
                check: "Block timestamps: CoinGecko vs Solana RPC",
                status: agreeCount === checked && failed === 0 ? "pass" : "warn",
                detail: `${agreeCount} of ${checked} checked transactions agree within 2s${failed ? `; ${failed} lookup(s) failed${why}` : ""}`,
              },
        );
      }
    } else {
      limitations.push("Solana RPC not configured: on-chain confirmation of authorities and transactions was skipped.");
    }
    end();

    // ---------------- CONNECT ----------------
    begin("CONNECT");
    const timed = [...store.observations.values()].filter((o) => o.time.origin === "block_timestamp" || o.time.origin === "candle_open");
    const tl = buildTimeline(timed);
    for (let i = 1; i < tl.length; i++) {
      const a = tl[i - 1]!;
      const b = tl[i]!;
      if (b.rank > a.rank) store.addEdge("precedes", a.observationId, b.observationId, [a.observationId, b.observationId]);
      else store.addEdge("overlaps", a.observationId, b.observationId, [a.observationId, b.observationId], "cannot be ordered at available resolution");
    }
    note(`${store.edges.length} evidence relationships, each with a recorded basis`);
    end();

    // ---------------- HYPOTHESIZE + FALSIFY ----------------
    begin("HYPOTHESIZE");
    hypotheses = evaluateHypotheses(findings);
    note(`${hypotheses.length} competing explanations generated from a fixed catalogue (${METHOD_VERSION})`);
    robustness = sensitivity(findings, hypotheses);
    note(`Threshold sensitivity: ${robustness.stableCount} of ${hypotheses.length} statuses unchanged with every threshold ×0.75 and ×1.25`);
    for (const b of robustness.byHypothesis.filter((x) => !x.stable)) {
      const h = hypotheses.find((x) => x.id === b.id)!;
      h.rationale += ` Sensitive to thresholds: ${b.statuses.map((s, i) => `×${robustness!.factors[i]} → ${s.replace("_", " ")}`).join(", ")}.`;
    }
    if (robustness.stableCount < hypotheses.length) {
      {
        const n = hypotheses.length - robustness.stableCount;
        limitations.push(`${n} explanation ${n === 1 ? "status changes" : "statuses change"} when thresholds move ±25%; treat ${n === 1 ? "it" : "those"} as borderline.`);
      }
    }
    end();
    begin("FALSIFY");
    for (const h of hypotheses) {
      for (const c of h.checks) {
        for (const oid of c.observationIds) {
          if (c.outcome === "supports") store.addEdge("supports", oid, h.id, [oid]);
          if (c.outcome === "contradicts") store.addEdge("contradicts", oid, h.id, [oid]);
        }
      }
    }
    const contradicted = hypotheses.filter((h) => h.status === "CONTRADICTED").length;
    note(`${contradicted} explanation(s) contradicted by the data`);
    end();
  } catch (e) {
    if (e instanceof StopInvestigation) {
      stopReason = e.reason;
      if (e.reason !== "evidence_sufficient") limitations.push(e.message);
      end("partial");
    } else if (e instanceof Error && /^(calls|time) budget exhausted$/.test(e.message)) {
      stopReason = e.message.startsWith("calls") ? "call_budget_exhausted" : "time_budget_exhausted";
      limitations.push(`Stopped early: ${e.message}. Results cover only the steps completed.`);
      end("partial");
    } else {
      throw e;
    }
  }

  // ---------------- VALIDATE ----------------
  begin("VALIDATE");
  const calls = [...store.calls.values()];
  // A 404 on the token lookup only means the address is a pool; the pool lookup that follows decides. Not a data failure.
  const probe = (c: SourceCall) => !c.ok && c.httpStatus === 404 && c.purpose.startsWith("Resolve input as a token");
  const failed = calls.filter((c) => !c.ok && !probe(c));
  const probes = calls.filter(probe).length;
  quality.push({
    check: "Source calls",
    status: failed.length === 0 ? "pass" : "warn",
    detail: `${calls.length - failed.length - probes} of ${calls.length - probes} data calls succeeded${probes ? "; the token lookup returned 404 because the input is a pool address" : ""}`,
  });
  for (const o of store.observations.values()) {
    if (typeof o.value === "number" && !Number.isFinite(o.value)) {
      quality.push({ check: "Numeric integrity", status: "fail", detail: `${o.label} is not finite` });
    }
  }
  end();

  // ---------------- REPORT ----------------
  begin("REPORT");
  const brief = buildBrief([...store.observations.values()], hypotheses, target);
  const supported = hypotheses.filter((h) => h.status === "SUPPORTED");
  if (hypotheses.length) {
    summary.push(
      supported.length
        ? `Consistent with the data: ${supported.map((h) => h.title).join(", ")}.`
        : "No single explanation is supported without contradiction.",
    );
    const contra = hypotheses.filter((h) => h.status === "CONTRADICTED");
    if (contra.length) summary.push(`Ruled out by the data: ${contra.map((h) => h.title).join(", ")}.`);
    const insuf = hypotheses.filter((h) => h.status === "INSUFFICIENT_DATA");
    if (insuf.length) summary.push(`Could not be tested: ${insuf.map((h) => h.title).join(", ")}.`);
  }
  end();
  begin("REMEMBER");
  note("Report is self-contained and reproducible from its call log; persistent archive not configured in this deployment");
  end("skipped");

  // The event sequence covers the investigation window; wallet creation dates are context, not part of the sequence.
  const timeline = buildTimeline(
    [...store.observations.values()].filter(
      (o) =>
        o.kind !== "data_gap" &&
        o.kind !== "wallet_origin" &&
        o.time.origin !== "snapshot" &&
        o.time.origin !== "retrieval" &&
        (!window || (o.time.end >= window.start - 3600 && o.time.start <= window.end + 3600)),
    ),
  );
  if (context && window) {
    const late = (iso: string) => Date.parse(iso) / 1000 > window.end;
    context.insights.sort((x, y) => Number(late(x.postedAt)) - Number(late(y.postedAt)) || y.postedAt.localeCompare(x.postedAt));
  }
  return {
    context,
    id: `PS-${Date.now().toString(36).toUpperCase()}${Math.floor(Math.random() * 36 ** 3).toString(36).toUpperCase().padStart(3, "0")}`,
    version: 1,
    target,
    window,
    startedAt,
    finishedAt: new Date().toISOString(),
    stopReason,
    stages,
    calls: [...store.calls.values()],
    observations: [...store.observations.values()],
    entities: [...store.entities.values()],
    edges: store.edges,
    timeline,
    hypotheses,
    quality,
    limitations,
    summary,
    brief,
    guard: evaluateGuard({ hypotheses, observations: [...store.observations.values()], stopReason }),
    robustness,
    attribution: ATTRIBUTION,
  };
}

/**
 * Plain-language case brief assembled from measured observations only. Each sentence is built from
 * a specific observation's label; nothing is generated that is not in the evidence store.
 */
function buildBrief(obs: Observation[], hyps: InvestigationReport["hypotheses"], target: InvestigationReport["target"]): string[] {
  const first = (k: Observation["kind"], pred: (o: Observation) => boolean = () => true) => obs.find((o) => o.kind === k && pred(o));
  const out: string[] = [];
  const anom = first("price_anomaly");
  const ret = first("price_return", (o) => o.time.origin === "window");
  if (anom) out.push(`${target.symbol ?? "The token"} had a ${anom.label}${ret ? `; over the investigation window the pool moved ${ret.label.replace("Primary pool return over window ", "")}` : ""}.`);
  const lp = first("liquidity_change", (o) => o.basis === "inferred");
  if (lp) out.push(`${lp.label}.`);
  const cf = first("counterfactual");
  if (cf) out.push(`${cf.label}.`);
  const conc = first("flow_concentration", (o) => o.label.startsWith("Top-3"));
  if (conc) out.push(`${conc.label}.`);
  const coord = obs.filter((o) => o.kind === "coordination");
  for (const c of coord.slice(0, 2)) out.push(`${c.label}.`);
  const ins = obs.filter((o) => o.kind === "insider_activity");
  for (const i of ins.slice(0, 2)) out.push(`${i.label}.`);
  const launch = first("launch_context");
  if (launch && Number(launch.value) >= 0 && Number(launch.value) <= 7 * 1440) out.push(`${launch.label}.`);
  const bench = first("benchmark_move");
  if (bench) out.push(`${bench.label}.`);
  const sup = hyps.filter((h) => h.status === "SUPPORTED").map((h) => h.title.toLowerCase());
  const con = hyps.filter((h) => h.status === "CONTRADICTED").map((h) => h.title.toLowerCase());
  if (sup.length || con.length) {
    out.push(
      `${sup.length ? `The evidence is consistent with ${sup.join(", ")}.` : "No explanation is supported by the data."}${con.length ? ` It rules out ${con.join(", ")}.` : ""} This describes what the data supports, not a proven cause.`,
    );
  }
  return out;
}

export type { AnomalyPoint, Candle };
