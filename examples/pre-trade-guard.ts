/**
 * Example: gate an automated swap on PHASESHIFT's Trade Guard.
 * Works with any bot (Solana Agent Kit, Jupiter scripts, custom). Run against your deployment:
 *   PHASESHIFT_URL=https://<deployment> npx tsx examples/pre-trade-guard.ts <token-mint>
 */
type Guard = { verdict: "RED_FLAGS" | "CAUTION" | "NO_RED_FLAGS_FOUND" | "INCOMPLETE"; reasons: string[]; caseUrl: string };

export async function checkGuard(baseUrl: string, mint: string): Promise<Guard> {
  const res = await fetch(`${baseUrl.replace(/\/$/, "")}/api/guard?address=${encodeURIComponent(mint)}`);
  if (!res.ok) throw new Error(`guard HTTP ${res.status}`);
  return (await res.json()) as Guard;
}

/** Calls `swap` only when the guard finds no red flags; CAUTION requires an explicit opt-in. */
export async function guardedSwap(baseUrl: string, mint: string, swap: () => Promise<string>, opts: { allowCaution?: boolean } = {}) {
  const g = await checkGuard(baseUrl, mint);
  const allowed = g.verdict === "NO_RED_FLAGS_FOUND" || (g.verdict === "CAUTION" && opts.allowCaution === true);
  if (!allowed) return { executed: false as const, verdict: g.verdict, reasons: g.reasons, caseUrl: g.caseUrl };
  return { executed: true as const, verdict: g.verdict, tx: await swap(), caseUrl: g.caseUrl };
}

async function main() {
  const base = process.env.PHASESHIFT_URL;
  const mint = process.argv[2];
  if (!base || !mint) {
    console.error("usage: PHASESHIFT_URL=https://<deployment> npx tsx examples/pre-trade-guard.ts <token-mint>");
    process.exit(1);
  }
  const r = await guardedSwap(base, mint, async () => "dry-run: swap would be sent here");
  console.log(JSON.stringify(r, null, 2));
}

if (process.argv[1]?.endsWith("pre-trade-guard.ts")) void main();
