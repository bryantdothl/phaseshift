/**
 * Detection calibration on live data. Writes docs/VALIDATION.md with real numbers only.
 *   COINGECKO_API_KEY=... npm run validate
 * For N calm and N volatile Solana pools it fetches 1000 five-minute candles each and reports,
 * per robust-z threshold, how many return anomalies fire per pool-day, plus stability when the
 * baseline window changes. Nothing is written if no data could be fetched.
 */
import { writeFileSync } from "node:fs";
import { CoinGeckoSource, coingeckoConfigFromEnv } from "../src/lib/coingecko/client";
import { Budget } from "../src/lib/http";
import { scoreAnomalies, type Candle } from "../src/engine/quant";
import type { PoolSummary } from "../src/engine/ports";

const N = Number(process.env.VALIDATE_POOLS ?? 10);
const cfg = coingeckoConfigFromEnv();
if (!cfg) {
  console.error("COINGECKO_API_KEY is not set");
  process.exit(1);
}
let id = 0;
const budget = new Budget(4 * N + 10, 10 * 60_000);
const cg = new CoinGeckoSource(cfg, budget, () => `V${++id}`, () => {});

async function pools(sort: string): Promise<PoolSummary[]> {
  const qs = new URLSearchParams({ networks: "solana", sort, reserve_in_usd_min: "20000", h24_volume_usd_min: "20000" });
  const res = await fetch(`${cfg!.baseUrl}/onchain/pools/megafilter?${qs}`, { headers: { "x-cg-pro-api-key": cfg!.apiKey } });
  if (!res.ok) throw new Error(`megafilter HTTP ${res.status}`);
  const { parsePool } = await import("../src/lib/coingecko/client");
  return (((await res.json()) as { data: unknown[] }).data ?? []).map(parsePool).filter((p): p is PoolSummary => p !== null);
}

type Row = { pool: string; name: string; dex: string; group: string; days: number; counts: Record<number, number>; stab: string };

async function main() {
  const volatile = (await pools("h24_trending")).slice(0, N);
  const calm = (await pools("h24_volume_usd_desc")).filter((p) => Math.abs(p.priceChangePct.h24 ?? 99) < 5).slice(0, N);
  const rows: Row[] = [];
  for (const [group, list] of [["calm", calm], ["volatile", volatile]] as const) {
    for (const p of list) {
      const r = await cg.poolOhlcv(p.address, "minute", 5, 1000, "validation");
      const c: Candle[] = r.data ?? [];
      if (c.length < 200) continue;
      const days = (c.at(-1)!.t - c[0]!.t) / 86400;
      const counts: Record<number, number> = {};
      for (const z of [3, 4, 5]) counts[z] = scoreAnomalies(c, { baselineWindow: 96, minBaseline: 24, zThreshold: z }).filter((a) => a.metric === "return").length;
      const at = (w: number) => new Set(scoreAnomalies(c, { baselineWindow: w, minBaseline: 24, zThreshold: 4 }).filter((a) => a.metric === "return").map((a) => a.t));
      const a48 = at(48), a96 = at(96), a144 = at(144);
      const inter = [...a96].filter((t) => a48.has(t) && a144.has(t)).length;
      rows.push({ pool: p.address, name: p.name, dex: p.dexId ?? "?", group, days, counts, stab: a96.size ? `${inter}/${a96.size}` : "–" });
    }
  }
  if (!rows.length) throw new Error("no candle data fetched");
  const per = (g: string, z: number) => {
    const rs = rows.filter((r) => r.group === g);
    const d = rs.reduce((a, r) => a + r.days, 0);
    return d ? (rs.reduce((a, r) => a + r.counts[z]!, 0) / d).toFixed(2) : "–";
  };
  const md = [
    "# Detection validation (live data)",
    "",
    `Generated ${new Date().toISOString()} by \`npm run validate\` against CoinGecko onchain OHLCV (5m, 1000 candles per pool). Re-run to reproduce; values change as markets move.`,
    "",
    "## Anomalies per pool-day (return metric)",
    "",
    "| Group | Pools | z ≥ 3 | z ≥ 4 (default) | z ≥ 5 |",
    "|---|---|---|---|---|",
    ...["calm", "volatile"].map((g) => `| ${g} | ${rows.filter((r) => r.group === g).length} | ${per(g, 3)} | ${per(g, 4)} | ${per(g, 5)} |`),
    "",
    "Calm pools (|24h change| < 5%) approximate the false-positive rate; volatile pools show sensitivity.",
    "",
    "## Per pool",
    "",
    "| Group | Pool | DEX | Days | z≥3 | z≥4 | z≥5 | Stable across 48/96/144 baselines (z≥4) |",
    "|---|---|---|---|---|---|---|---|",
    ...rows.map((r) => `| ${r.group} | ${r.name} \`${r.pool.slice(0, 6)}…\` | ${r.dex} | ${r.days.toFixed(1)} | ${r.counts[3]} | ${r.counts[4]} | ${r.counts[5]} | ${r.stab} |`),
    "",
    `API calls used: ${budget.callsUsed}.`,
    "",
    "Data provided by CoinGecko.",
    "",
  ].join("\n");
  writeFileSync("docs/VALIDATION.md", md);
  console.log(md);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
