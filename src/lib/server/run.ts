import "server-only";
import { createHash } from "node:crypto";
import { investigate } from "@/engine/agent";
import { EvidenceStore } from "@/engine/evidence";
import type { InvestigationReport, SourceCall, StageRecord } from "@/engine/types";
import { CoinGeckoSource, coingeckoConfigFromEnv } from "../coingecko/client";
import { Budget } from "../http";
import { SolanaRpcSource, rpcUrlFromEnv, rpcFallbackUrlFromEnv } from "../solana/rpc";
import { closestCases, signatureOf } from "@/engine/memory";
import { directionOf, getCase, listCases, saveCase, type CaseSummary } from "./store";

export class NotConfigured extends Error {}

export function intEnv(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  const n = Number(raw);
  return raw !== undefined && raw !== "" && Number.isFinite(n) ? Math.min(max, Math.max(min, Math.floor(n))) : fallback;
}

export interface RunHooks {
  onStage?: (s: StageRecord) => void;
  onCall?: (c: SourceCall) => void;
  skipPool?: (pool: string) => Promise<boolean>;
  origin?: CaseSummary["origin"];
}

/**
 * Integrity fingerprint: SHA-256 over endpoints + statuses of every call and the id/kind/value/time of every
 * observation, in order. Two runs on the same replay inputs that saw the same data produce the same hash.
 */
export function fingerprint(r: InvestigationReport): string {
  const canon = JSON.stringify({
    calls: r.calls.map((c) => [c.provider, c.endpoint, c.httpStatus, c.ok]),
    obs: r.observations.map((o) => [o.id, o.kind, o.basis, o.value, o.time.start, o.time.end]),
    hyps: r.hypotheses.map((h) => [h.id, h.status]),
    guard: r.guard.verdict,
  });
  return createHash("sha256").update(canon).digest("hex");
}

/** Wires real data sources to the agent, fingerprints and archives the case. Server only. */
export async function runInvestigation(input: { address?: string; at?: number }, hooks: RunHooks = {}): Promise<InvestigationReport> {
  const cfg = coingeckoConfigFromEnv();
  if (!cfg) throw new NotConfigured("COINGECKO_API_KEY is not configured on the server");
  const store = new EvidenceStore();
  const budget = new Budget(intEnv("PHASESHIFT_MAX_API_CALLS", 40, 5, 60), intEnv("PHASESHIFT_MAX_RUNTIME_MS", 55_000, 10_000, 120_000));
  const newId = () => store.nextId("C");
  const onCall = hooks.onCall ?? (() => {});
  const market = new CoinGeckoSource(cfg, budget, newId, onCall);
  const chain = new SolanaRpcSource(rpcUrlFromEnv(), budget, newId, onCall, rpcFallbackUrlFromEnv());
  const report = await investigate(input, {
    market,
    chain,
    store,
    now: () => Math.floor(Date.now() / 1000),
    onStage: hooks.onStage,
    skipPool: hooks.skipPool,
    remainingMs: () => budget.remainingMs(),
  });
  report.fingerprint = fingerprint(report);
  if (report.stopReason !== "invalid_input") {
    // REMEMBER: compare with archived cases by evidence pattern, then archive this one.
    const remember = report.stages.find((s) => s.stage === "REMEMBER");
    try {
      if (report.hypotheses.length) {
        report.related = closestCases(signatureOf(report.hypotheses, directionOf(report)), await listCases(100), report.id);
        if (remember) remember.notes = [`Compared with archived cases: ${report.related.length} with the same evidence pattern (≥ 75% agreement on decisive explanations)`];
      }
      if (remember) remember.status = "done";
    } catch {
      if (remember) remember.notes = ["Archive unavailable for comparison"];
    }
    try {
      await saveCase(report, hooks.origin ?? "user");
    } catch (e) {
      report.limitations.push("Case could not be archived; the report is still complete.");
      console.error("archive failed", e instanceof Error ? e.message : "unknown");
    }
  }
  return report;
}

/** Stop reasons that still produce a full, reusable investigation. */
const REUSABLE = new Set(["evidence_sufficient", "no_anomaly", "insufficient_data"]);

/**
 * The newest archived case for this token or pool, if it finished within the reuse window
 * (PHASESHIFT_REUSE_MIN, default 10 minutes, 0 turns reuse off). Costs no data-source call.
 */
export async function recentCase(address: string): Promise<InvestigationReport | null> {
  const maxAgeSec = intEnv("PHASESHIFT_REUSE_MIN", 10, 0, 60) * 60;
  if (!maxAgeSec) return null;
  try {
    const now = Date.now();
    const hit = (await listCases(100)).find(
      (c) => (c.token === address || c.pool === address) && REUSABLE.has(c.stopReason) && now - Date.parse(c.createdAt) <= maxAgeSec * 1000,
    );
    if (!hit) return null;
    const got = await getCase(hit.id);
    if (!got || got.report.target.replayAt) return null;
    return { ...got.report, reuse: { ageSec: Math.max(0, Math.round((now - Date.parse(got.report.finishedAt)) / 1000)) } };
  } catch {
    return null;
  }
}

/** Serve a recent case for the same token or pool when there is one; otherwise investigate. Replays and fresh requests always run. */
export async function investigateOrReuse(
  input: { address?: string; at?: number },
  hooks: RunHooks = {},
  opts: { fresh?: boolean } = {},
): Promise<InvestigationReport> {
  if (input.address && !input.at && !opts.fresh) {
    const r = await recentCase(input.address);
    if (r) return r;
  }
  return runInvestigation(input, hooks);
}
