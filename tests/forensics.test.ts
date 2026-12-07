import { describe, expect, it } from "vitest";
import { atomicExits, burstiness, commonFunders, constantProductCounterfactual, cpPriceRatio, followOn, freshWalletShare, netDirectionalFlow, roundTripShare, sameBlockClusters } from "@/engine/forensics";
import type { Trade } from "@/engine/ports";
import { parseFunder } from "@/lib/solana/rpc";

const t = (wallet: string, kind: "buy" | "sell", usd: number, ts: number, block: number | null = null, tx = `${wallet}-${ts}`): Trade => ({ txHash: tx, wallet, ts, kind, volumeUsd: usd, block });

describe("same-block clusters", () => {
  it("counts only blocks with 2+ distinct wallets on the same side", () => {
    const r = sameBlockClusters([t("a", "sell", 100, 1, 10), t("b", "sell", 100, 1, 10), t("a", "sell", 100, 2, 11, "x"), t("a", "sell", 100, 3, 12, "y"), t("c", "buy", 500, 1, 10)], "sell");
    expect(r.clusters).toHaveLength(1);
    expect(r.clusteredShare).toBeCloseTo(0.5);
  });
});

describe("round trips", () => {
  it("matched buy/sell volume per wallet", () => {
    expect(roundTripShare([t("a", "buy", 100, 1), t("a", "sell", 100, 2), t("b", "sell", 200, 3)]).share).toBeCloseTo(0.5);
    expect(roundTripShare([t("a", "buy", 100, 1), t("b", "sell", 100, 2)]).share).toBe(0);
  });
});

describe("burstiness", () => {
  it("≈ −1 for regular, > 0 for clustered arrivals, null for too few", () => {
    expect(burstiness([0, 10, 20, 30, 40])).toBeCloseTo(-1);
    expect(burstiness([0, 1, 2, 3, 1000, 1001, 1002])!).toBeGreaterThan(0.3);
    expect(burstiness([1, 2])).toBeNull();
  });
});

describe("follow-on", () => {
  it("measures volume from wallets new after the first large trade", () => {
    const tr = [t("w0", "sell", 10, 1), t("w1", "sell", 10, 2), t("big", "sell", 1000, 3), t("n1", "sell", 50, 4), t("n2", "sell", 50, 5), t("w0", "sell", 100, 6, null, "z")];
    const r = followOn(tr, "sell");
    expect(r.firstShockTs).toBe(3);
    expect(r.newWalletShare).toBeCloseTo(0.5);
    expect(r.newWallets).toBe(2);
  });
});

describe("constant-product counterfactual", () => {
  it("price ratio matches x·y=k", () => {
    expect(cpPriceRatio(100, 100, "sell")).toBeCloseTo(0.25);
    expect(cpPriceRatio(100, 100, "buy")).toBeCloseTo(4);
    expect(cpPriceRatio(0, 1, "sell")).toBeNull();
  });
  it("removing half the pool makes the same sell move price further", () => {
    const c = constantProductCounterfactual(100_000, 50_000, 0, 10_000, "sell", Math.log(0.5))!;
    expect(c.modelReturnActual).toBeLessThan(c.modelReturnWithLp);
    expect(c.amplification!).toBeGreaterThan(1.7);
    expect(c.explainedShare!).toBeGreaterThan(0);
  });
  it("no net flow, no counterfactual", () => {
    expect(constantProductCounterfactual(1000, 0, 0, 0, "sell", -0.1)).toBeNull();
    expect(netDirectionalFlow([t("a", "buy", 300, 1), t("b", "sell", 100, 2)], "sell")).toBe(0);
  });
});

describe("atomic exits", () => {
  it("matches LP removals to sells by block and by wallet", () => {
    const r = atomicExits(
      [{ txHash: "L1", wallet: "x", ts: 1, kind: "remove", volumeUsd: 10, block: 7 }, { txHash: "L2", wallet: "seller", ts: 1, kind: "remove", volumeUsd: 10, block: 9 }],
      [t("seller", "sell", 5, 2, 7)],
    );
    expect(r.sameBlock.map((e) => e.txHash)).toEqual(["L1"]);
    expect(r.sameWallet.map((e) => e.txHash)).toEqual(["L2"]);
  });
});

describe("funding ancestry", () => {
  it("groups complete origins by funder and ignores incomplete ones", () => {
    const g = commonFunders([
      { wallet: "a", funder: "F", firstSeen: 1, complete: true },
      { wallet: "b", funder: "F", firstSeen: 1, complete: true },
      { wallet: "c", funder: "F", firstSeen: 1, complete: false },
      { wallet: "d", funder: "G", firstSeen: 1, complete: true },
    ]);
    expect(g).toEqual([{ funder: "F", wallets: ["a", "b"] }]);
    expect(freshWalletShare([{ wallet: "a", funder: "F", firstSeen: 100, complete: true }, { wallet: "b", funder: "F", firstSeen: 0, complete: true }], 100 + 86400, 7).share).toBe(1);
  });
  it("parses the funder from balance changes", () => {
    const raw = { result: { blockTime: 50, meta: { preBalances: [5_000_000, 0, 1], postBalances: [3_000_000, 1_999_000, 1] }, transaction: { message: { accountKeys: [{ pubkey: "FUNDER" }, { pubkey: "W" }, { pubkey: "SYS" }] } } } };
    expect(parseFunder("W", raw)).toEqual({ funder: "FUNDER", blockTime: 50 });
    expect(parseFunder("Z", raw)).toEqual({ funder: null, blockTime: 50 });
  });
});
