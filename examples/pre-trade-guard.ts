/**
 * Example: gate an automated swap on PHASESHIFT's Trade Guard.
 * Works with any bot (Solana Agent Kit, Jupiter scripts, custom). Run against your deployment:
 *   PHASESHIFT_URL=https://<deployment> npx tsx examples/pre-trade-guard.ts <token-mint>
 */
type Guard = {
  verdict: "RED_FLAGS" | "CAUTION" | "NO_RED_FLAGS_FOUND" | "INCOMPLETE";
  reasons: string[];
  caseUrl: string;
  action: "allow" | "review" | "block";
  fill: { verdict: string; reason: string } | null;
};

export interface Quote {
  side: "buy" | "sell";
  /** Effective USD price per token in the quote. */
  quotePrice: number;
  sizeUsd?: number;
}

export async function checkGuard(baseUrl: string, mint: string, quote?: Quote): Promise<Guard> {
  const q = new URLSearchParams({ address: mint });
  if (quote) {
    q.set("side", quote.side);
    q.set("quotePrice", String(quote.quotePrice));
    if (quote.sizeUsd) q.set("sizeUsd", String(quote.sizeUsd));
  }
  const res = await fetch(`${baseUrl.replace(/\/$/, "")}/api/guard?${q}`);
  if (!res.ok) throw new Error(`guard HTTP ${res.status}`);
  return (await res.json()) as Guard;
}

/** Calls `swap` only when the combined action is "allow"; "review" needs an explicit opt-in. */
export async function guardedSwap(baseUrl: string, mint: string, quote: Quote, swap: () => Promise<string>, opts: { allowReview?: boolean } = {}) {
  const g = await checkGuard(baseUrl, mint, quote);
  const allowed = g.action === "allow" || (g.action === "review" && opts.allowReview === true);
  if (!allowed) return { executed: false as const, action: g.action, verdict: g.verdict, fill: g.fill, reasons: g.reasons, caseUrl: g.caseUrl };
  return { executed: true as const, action: g.action, tx: await swap(), caseUrl: g.caseUrl };
}

async function main() {
  const base = process.env.PHASESHIFT_URL;
  const mint = process.argv[2];
  if (!base || !mint) {
    console.error("usage: PHASESHIFT_URL=https://<deployment> npx tsx examples/pre-trade-guard.ts <token-mint>");
    process.exit(1);
  }
  const quotePrice = Number(process.argv[3]);
  if (!(quotePrice > 0)) {
    console.error("usage: PHASESHIFT_URL=https://<deployment> npx tsx examples/pre-trade-guard.ts <token-mint> <quote USD per token> [sizeUsd]");
    process.exit(1);
  }
  const r = await guardedSwap(base, mint, { side: "buy", quotePrice, sizeUsd: Number(process.argv[4]) || undefined }, async () => "dry-run: swap would be sent here");
  console.log(JSON.stringify(r, null, 2));
}

if (process.argv[1]?.endsWith("pre-trade-guard.ts")) void main();
