// Every click on a case leads somewhere real: each call to its reference page, each observation to the chain or the pool.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { InvestigationReport } from "@/engine/types";
import { docsForCall, linksForObservation } from "@/lib/links";

const report = JSON.parse(readFileSync("docs/cases/PS-MXDF0MI4SV0.json", "utf8")) as InvestigationReport;

describe("outbound links", () => {
  it("maps every call in a real case to the official reference page of its endpoint or RPC method", () => {
    for (const c of report.calls) {
      const d = docsForCall(c);
      expect(d, `${c.id} ${c.endpoint}`).not.toBeNull();
      expect(d!.href).toMatch(c.provider === "solana-rpc" ? /^https:\/\/solana\.com\/docs\/rpc\/http\/[a-z]+$/ : /^https:\/\/docs\.coingecko\.com\/reference\/[a-z-]+$/);
    }
  });

  it("picks the right page for each kind of endpoint", () => {
    const cg = (endpoint: string) => docsForCall({ provider: "coingecko", endpoint })?.href.split("/").pop();
    expect(cg("/onchain/networks/solana/pools/P/trades/range?from=1&to=2")).toBe("pool-trades-contract-address-range");
    expect(cg("/onchain/networks/solana/pools/P/ohlcv/minute?aggregate=5")).toBe("pool-ohlcv-contract-address");
    expect(cg("/onchain/networks/solana/pools/P")).toBe("pool-address");
    expect(cg("/onchain/networks/solana/tokens/T/pools?include=dex")).toBe("top-pools-contract-address");
    expect(cg("/onchain/networks/solana/tokens/T/info")).toBe("token-info-contract-address");
    expect(cg("/insights?coin_id=solana")).toBe("insights");
    expect(docsForCall({ provider: "solana-rpc", endpoint: "api.mainnet-beta.solana.com getTransaction(5abc…)" })?.href).toBe("https://solana.com/docs/rpc/http/gettransaction");
  });

  it("links trades and confirmations to Solscan, the pool to GeckoTerminal and funders to their wallet", () => {
    for (const o of report.observations) {
      const links = linksForObservation(o, report);
      for (const l of links) expect(l.href).toMatch(/^https:\/\/(solscan\.io\/(tx|account|token)|www\.geckoterminal\.com\/solana\/pools)\/[1-9A-HJ-NP-Za-km-z]+$/);
      if (o.kind === "trade_flow" && typeof o.details?.txHash === "string") expect(links.some((l) => l.href.includes("/tx/"))).toBe(true);
      if (o.kind === "onchain_confirmation") expect(links[0]?.href).toBe(`https://solscan.io/tx/${o.subject}`);
      if (o.subject === report.target.pool) expect(links.some((l) => l.href.endsWith(`/pools/${report.target.pool}`))).toBe(true);
      if (o.kind === "wallet_origin" && typeof o.details?.funder === "string") expect(links.some((l) => l.label === "Funder on Solscan")).toBe(true);
    }
  });
});
