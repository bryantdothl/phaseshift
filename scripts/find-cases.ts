/**
 * Finds real demo cases: runs full investigations on Solana pools with sharp recent moves and
 * writes docs/CASES.md (address, replay time, statuses, guard, fingerprint). Live data only.
 *   COINGECKO_API_KEY=... npm run cases
 */
import { writeFileSync } from "node:fs";
import { investigate } from "../src/engine/agent";
import { EvidenceStore } from "../src/engine/evidence";
import { CoinGeckoSource, coingeckoConfigFromEnv, parsePool } from "../src/lib/coingecko/client";
import { Budget } from "../src/lib/http";
import { SolanaRpcSource, rpcUrlFromEnv } from "../src/lib/solana/rpc";
import { fingerprint } from "../src/lib/server/run";
import type { PoolSummary } from "../src/engine/ports";

const cfg = coingeckoConfigFromEnv();
if (!cfg) {
  console.error("COINGECKO_API_KEY is not set");
  process.exit(1);
}
const N = Number(process.env.CASES ?? 5);

async function candidates(): Promise<PoolSummary[]> {
  const qs = new URLSearchParams({ networks: "solana", sort: "h24_price_change_percentage_asc", reserve_in_usd_min: "15000", h24_volume_usd_min: "30000", include: "dex" });
  const res = await fetch(`${cfg!.baseUrl}/onchain/pools/megafilter?${qs}`, { headers: { "x-cg-pro-api-key": cfg!.apiKey } });
  if (!res.ok) throw new Error(`megafilter HTTP ${res.status}`);
  const all = (((await res.json()) as { data: unknown[] }).data ?? []).map(parsePool).filter((p): p is PoolSummary => p !== null);
  // Prefer DEXes with liquidity-event coverage so the full pipeline is exercised.
  return [...all.filter((p) => /pump|meteora/i.test(p.dexId ?? "")), ...all.filter((p) => !/pump|meteora/i.test(p.dexId ?? ""))];
}

async function main() {
  const out: string[] = ["# Real cases", "", `Generated ${new Date().toISOString()} by \`npm run cases\`. Each row can be reproduced with replay (\`address\` + \`at\`).`, ""];
  out.push("| Case | Token / pool | DEX | Move | Guard | Supported | Contradicted | Replay at (unix) | Fingerprint |", "|---|---|---|---|---|---|---|---|---|");
  let done = 0;
  for (const p of await candidates()) {
    if (done >= N) break;
    const store = new EvidenceStore();
    const budget = new Budget(40, 55_000);
    const newId = () => store.nextId("C");
    const r = await investigate(
      { address: p.address },
      { market: new CoinGeckoSource(cfg!, budget, newId, () => {}), chain: new SolanaRpcSource(rpcUrlFromEnv(), budget, newId, () => {}), store, now: () => Math.floor(Date.now() / 1000) },
    );
    if (!r.hypotheses.length) continue;
    r.fingerprint = fingerprint(r);
    writeFileSync(`docs/cases/${r.id}.json`, JSON.stringify(r, null, 2));
    const anomaly = r.observations.find((o) => o.kind === "price_anomaly");
    const move = r.observations.find((o) => o.kind === "price_return" && o.time.origin === "window");
    const pct = typeof move?.value === "number" ? `${((Math.exp(move.value) - 1) * 100).toFixed(1)}%` : "";
    out.push(
      `| ${r.id} | ${r.target.symbol ?? ""} \`${p.address}\` | ${r.target.dex ?? ""} | ${pct} | ${r.guard.verdict} | ${r.hypotheses.filter((h) => h.status === "SUPPORTED").map((h) => h.id).join(", ")} | ${r.hypotheses.filter((h) => h.status === "CONTRADICTED").map((h) => h.id).join(", ")} | ${anomaly?.time.start ?? ""} | \`${r.fingerprint.slice(0, 12)}\` |`,
    );
    console.log(r.id, r.target.symbol, r.guard.verdict, `${r.calls.length} calls`);
    done++;
  }
  out.push("", "Full reports with call logs: `docs/cases/*.json`.", "", "Data provided by CoinGecko.", "");
  writeFileSync("docs/CASES.md", out.join("\n"));
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
