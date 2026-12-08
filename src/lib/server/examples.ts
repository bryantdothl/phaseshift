import { watchState } from "./watchlist";
import { listCases } from "./store";

/** The case shown in the demo video and published in docs/cases, used wherever a page needs one real case. */
export const EXAMPLE_CASE = "PS-MXDWJFPUSM0";

export interface ExampleToken {
  symbol: string;
  token: string;
  pool: string;
  priceUsd: number | null;
  /** true when taken from the agent's current Ready to analyse list */
  live: boolean;
}

/** mihao on PumpSwap, the token of EXAMPLE_CASE; used only while the screening has nothing to offer. */
export const FALLBACK_EXAMPLE: ExampleToken = {
  symbol: "mihao",
  token: "4CxjZyMNoF1p6eXHXHv1TWpS2X47CuUmLwtGe18spump",
  pool: "Ho1aSG6WGH1FfXdEHrK2f4Ggt1Hoxo9s5jcLMDqeyeBz",
  priceUsd: null,
  live: false,
};

/**
 * Example tokens for copyable calls, taken from the pools the agent screened as ready in the last few
 * minutes, strongest move first, so an example a reader runs is a pool that is moving now and its quote
 * sits at the live price. Falls back to the published demo case's token.
 */
export function liveExamples(n = 2): [ExampleToken, ...ExampleToken[]] {
  const seen = new Set<string>();
  const out: ExampleToken[] = [];
  const items = [...watchState.items].sort((a, b) => Number(b.screen.state === "ready") - Number(a.screen.state === "ready"));
  for (const it of items) {
    const r = it.row;
    if (!r.token || seen.has(r.token)) continue;
    seen.add(r.token);
    out.push({ symbol: r.symbol || r.name, token: r.token, pool: r.pool, priceUsd: r.priceUsd, live: true });
    if (out.length >= n) break;
  }
  const [first, ...rest] = out;
  return first ? [first, ...rest] : [FALLBACK_EXAMPLE];
}

/** A quote at the live price, to 4 significant digits, so a Fill Check example passes at the time it is shown. */
export function quoteFor(e: ExampleToken): number | null {
  if (e.priceUsd === null || !(e.priceUsd > 0)) return null;
  return Number(e.priceUsd.toPrecision(4));
}

/**
 * The newest case that makes a good example of a full answer: the investigation finished on enough
 * evidence, at least one explanation is supported, and Trade Guard reached a verdict. While the archive
 * holds no such case (for example right after a restart), the published demo case is used.
 */
export async function latestStrongCase(): Promise<{ id: string; createdAt: string | null; origin: string | null; published: boolean }> {
  const demo = { id: EXAMPLE_CASE, createdAt: null, origin: null, published: true };
  try {
    const cases = await listCases(30);
    const strong = cases.find((c) => c.stopReason === "evidence_sufficient" && c.supported.length > 0 && !!c.guard && c.guard !== "INCOMPLETE");
    return strong ? { id: strong.id, createdAt: strong.createdAt, origin: strong.origin, published: !!strong.published } : demo;
  } catch {
    return demo;
  }
}
