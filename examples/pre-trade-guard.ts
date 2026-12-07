/**
 * Use case 1: a trading bot asks PHASESHIFT before every buy, and only swaps on "allow".
 *
 * Runs against the live deployment by default, no key needed:
 *   npx tsx examples/pre-trade-guard.ts <token-mint>
 *   npx tsx examples/pre-trade-guard.ts <token-mint> <quote USD per token> [sizeUsd]
 * Point it at your own server with PHASESHIFT_URL=https://...
 *
 * The swap here is a dry run. Wire `guardedSwap` to your real swap (Jupiter, Solana Agent Kit, ...).
 */
export const DEFAULT_URL = "https://phaseshift-2wnj.onrender.com";

export type Guard = {
  caseId: string;
  caseUrl: string;
  verdict: "RED_FLAGS" | "CAUTION" | "NO_RED_FLAGS_FOUND" | "INCOMPLETE";
  reasons: string[];
  action: "allow" | "review" | "block";
  target: { symbol?: string; pool?: string };
  fill: { verdict: string; reason: string; marketPriceUsd: number | null } | null;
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
  const res = await fetch(`${baseUrl.replace(/\/$/, "")}/api/guard?${q}`, { signal: AbortSignal.timeout(90_000) });
  const body = (await res.json().catch(() => ({}))) as Guard & { error?: string };
  if (!res.ok) throw new Error(`guard HTTP ${res.status}: ${body.error ?? "no body"}`);
  return body;
}

/** Calls `swap` only when the action is "allow"; "review" needs an explicit opt-in; "block" never trades. */
export async function guardedSwap(baseUrl: string, mint: string, quote: Quote | undefined, swap: () => Promise<string>, opts: { allowReview?: boolean } = {}) {
  const g = await checkGuard(baseUrl, mint, quote);
  const allowed = g.action === "allow" || (g.action === "review" && opts.allowReview === true);
  if (!allowed) return { executed: false as const, guard: g };
  return { executed: true as const, guard: g, tx: await swap() };
}

async function main() {
  const base = process.env.PHASESHIFT_URL || DEFAULT_URL;
  const mint = process.argv[2];
  if (!mint) {
    console.error("usage: npx tsx examples/pre-trade-guard.ts <token-mint> [quote USD per token] [sizeUsd]");
    process.exit(1);
  }
  const price = Number(process.argv[3]);
  const quote = price > 0 ? { side: "buy" as const, quotePrice: price, sizeUsd: Number(process.argv[4]) || undefined } : undefined;
  console.log(`Asking ${base} about ${mint}${quote ? ` with a buy quote of $${price}` : ""}. This takes about 10 to 20 seconds.`);
  const r = await guardedSwap(base, mint, quote, async () => "dry-run: the swap would be sent here");
  const g = r.guard;
  console.log(`\n${g.target.symbol ?? mint}: ${g.verdict} → action ${g.action.toUpperCase()}`);
  for (const reason of g.reasons) console.log(`  - ${reason}`);
  if (g.fill) console.log(`  quote check: ${g.fill.verdict}, ${g.fill.reason}`);
  console.log(r.executed ? `\nSwap executed (${r.tx}).` : "\nSwap NOT executed.");
  console.log(`Evidence: ${g.caseUrl}`);
}

if (process.argv[1]?.endsWith("pre-trade-guard.ts")) main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
