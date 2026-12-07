import "server-only";
import { investigate } from "@/engine/agent";
import { EvidenceStore } from "@/engine/evidence";
import type { InvestigationReport } from "@/engine/types";
import { CoinGeckoSource, coingeckoConfigFromEnv } from "../coingecko/client";
import { Budget } from "../http";
import { SolanaRpcSource, rpcUrlFromEnv } from "../solana/rpc";

export class NotConfigured extends Error {}

function intEnv(name: string, fallback: number, min: number, max: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.floor(n))) : fallback;
}

/** Wires real data sources to the agent. Runs only on the server. */
export async function runInvestigation(address: string | undefined): Promise<InvestigationReport> {
  const cfg = coingeckoConfigFromEnv();
  if (!cfg) throw new NotConfigured("COINGECKO_API_KEY is not configured on the server");
  const store = new EvidenceStore();
  const budget = new Budget(intEnv("PHASESHIFT_MAX_API_CALLS", 30, 5, 60), intEnv("PHASESHIFT_MAX_RUNTIME_MS", 60_000, 10_000, 120_000));
  const newId = () => store.nextId("C");
  const market = new CoinGeckoSource(cfg, budget, newId, () => {});
  const chain = new SolanaRpcSource(rpcUrlFromEnv(), budget, newId, () => {});
  return investigate({ address }, { market, chain, store, now: () => Math.floor(Date.now() / 1000) });
}
