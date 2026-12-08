import { afterEach, describe, expect, it } from "vitest";
import { FALLBACK_EXAMPLE, liveExamples, quoteFor } from "@/lib/server/examples";
import { watchState } from "@/lib/server/watchlist";

const row = (symbol: string, token: string | null, priceUsd: number | null) =>
  ({ pool: `pool-${symbol}`, name: symbol, symbol, token, priceUsd }) as unknown as (typeof watchState.items)[number]["row"];
const item = (symbol: string, token: string | null, state: string, priceUsd: number | null = 0.0123456) =>
  ({ row: row(symbol, token, priceUsd), board: "moving", screen: { state }, screenedAt: "2026-12-08T00:00:00Z" }) as unknown as (typeof watchState.items)[number];

describe("live examples", () => {
  afterEach(() => { watchState.items = []; });
  it("falls back to the demo case's token while nothing is screened", () => {
    watchState.items = [];
    expect(liveExamples(2)).toEqual([FALLBACK_EXAMPLE]);
  });
  it("puts ready pools first, skips pools without a token and repeats", () => {
    watchState.items = [item("QUIET", "t1", "quiet"), item("NOTOKEN", null, "ready"), item("HOT", "t2", "ready"), item("HOT2", "t2", "ready")];
    const ex = liveExamples(2);
    expect(ex.map((e) => e.symbol)).toEqual(["HOT", "QUIET"]);
    expect(ex.every((e) => e.live)).toBe(true);
  });
  it("quotes at the live price to 4 significant digits, or not at all", () => {
    expect(quoteFor({ ...FALLBACK_EXAMPLE, priceUsd: 0.0123456 })).toBe(0.01235);
    expect(quoteFor(FALLBACK_EXAMPLE)).toBeNull();
  });
});
