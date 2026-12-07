import "server-only";
import { investigate } from "@/engine/agent";
import { EvidenceStore } from "@/engine/evidence";
import type { InvestigationReport, SourceCall, StageRecord } from "@/engine/types";
import { CoinGeckoSource, coingeckoConfigFromEnv } from "../coingecko/client";
import { Budget } from "../http";
import { SolanaRpcSource, rpcUrlFromEnv } from "../solana/rpc";

export class NotConfigured extends Error {}

export function intEnv(name: string, fallback: number, min: number, max: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && process.env[name] !== undefined && process.env[name] !== "" ? Math.min(max, Math.max(min, Math.floor(n))) : fallback;
}

export interface RunHooks {
  onStage?: (s: StageRecord) => void;
  onCall?: (c: SourceCall) => void;
}

/** Wires real data sources to the agent. Runs only on the server. */
export async function runInvestigation(input: { address?: string; at?: number }, hooks: RunHooks = {}): Promise<InvestigationReport> {
  const cfg = coingeckoConfigFromEnv();
  if (!cfg) throw new NotConfigured("COINGECKO_API_KEY is not configured on the server");
  const store = new EvidenceStore();
  const budget = new Budget(intEnv("PHASESHIFT_MAX_API_CALLS", 30, 5, 60), intEnv("PHASESHIFT_MAX_RUNTIME_MS", 55_000, 10_000, 120_000));
  const newId = () => store.nextId("C");
  const onCall = hooks.onCall ?? (() => {});
  const market = new CoinGeckoSource(cfg, budget, newId, onCall);
  const chain = new SolanaRpcSource(rpcUrlFromEnv(), budget, newId, onCall);
  return investigate(input, { market, chain, store, now: () => Math.floor(Date.now() / 1000), onStage: hooks.onStage });
}
