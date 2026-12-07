// Shapes below follow the examples in CoinGecko's reference docs (Dec 2026). They test parsing only;
// they are not market data and are never shown in the product.
import { describe, expect, it } from "vitest";
import { parseHolders, parseInsights, parseLiquidityEvents, parseOhlcv, parsePool, parseTokenInfo, parseTopTraders, parseTrades } from "@/lib/coingecko/client";
import { parseMintAccount, parseTransaction } from "@/lib/solana/rpc";

describe("CoinGecko parsers", () => {
  it("OHLCV rows sorted ascending", () => {
    const c = parseOhlcv({ data: { attributes: { ohlcv_list: [[600, 1, 2, 0.5, 1.5, 10], [300, 1, 1, 1, 1, 5]] } } });
    expect(c?.map((x) => x.t)).toEqual([300, 600]);
  });
  it("pool resource with relationships", () => {
    const p = parsePool({
      id: "solana_POOL",
      attributes: { address: "POOL", name: "AAA / SOL", reserve_in_usd: "12345.6", volume_usd: { h24: "999" }, price_change_percentage: { h1: "-12.5" }, transactions: { h24: { buys: 10, sells: 20, buyers: 5, sellers: 7 } } },
      relationships: { dex: { data: { id: "pumpswap", type: "dex" } }, base_token: { data: { id: "solana_MINT", type: "token" } } },
    });
    expect(p).toMatchObject({ address: "POOL", dexId: "pumpswap", baseTokenAddress: "MINT", reserveUsd: 12345.6 });
    expect(p?.priceChangePct.h1).toBe(-12.5);
  });
  it("trades and liquidity events with cursors; malformed rows skipped", () => {
    const t = parseTrades({ data: [{ attributes: { tx_hash: "T1", tx_from_address: "W", block_timestamp: "2026-10-16T10:53:26Z", kind: "sell", volume_in_usd: "12.5" } }, { attributes: { tx_hash: "bad" } }], meta: { next_cursor: "abc" } });
    expect(t?.items).toHaveLength(1);
    expect(t?.items[0]).toMatchObject({ kind: "sell", volumeUsd: 12.5, ts: 1792148006 });
    expect(t?.next).toBe("abc");
    const l = parseLiquidityEvents({ data: [{ attributes: { tx_hash: "L1", block_timestamp: "2026-10-16T10:53:26Z", kind: "remove", volume_in_usd: "500" } }], meta: { next_cursor: null } });
    expect(l?.items[0]?.kind).toBe("remove");
    expect(l?.next).toBeNull();
  });
  it("token info authorities and holders", () => {
    const i = parseTokenInfo({ data: { attributes: { address: "MINT", name: "A", symbol: "A", gt_score: 61.2, mint_authority: "no", freeze_authority: "no", holders: { count: 1200, distribution_percentage: { top_10: "35.1" } } } } });
    expect(i).toMatchObject({ gtScore: 61.2, mintAuthority: "no", holderCount: 1200 });
    expect(i?.holderDistribution?.top_10).toBe(35.1);
  });
  it("top traders and holder chart", () => {
    expect(parseTopTraders({ data: { attributes: { traders: [{ address: "W", total_buy_usd: "10", total_sell_usd: "20", realized_pnl_usd: "5" }] } } })?.[0]?.totalSellUsd).toBe(20);
    expect(parseHolders({ data: { attributes: { token_holders_list: [["2026-04-29T00:00:00.000Z", 52865], ["2026-04-28T00:00:00.000Z", 52790]] } } })?.[0]?.holders).toBe(52790);
  });
  it("returns null on wrong shapes instead of throwing", () => {
    expect(parseOhlcv({})).toBeNull();
    expect(parseTrades({ data: "x" })).toBeNull();
    expect(parseTokenInfo(null)).toBeNull();
  });
});

describe("Solana RPC parsers", () => {
  it("mint account from jsonParsed getAccountInfo", () => {
    const m = parseMintAccount({ result: { value: { owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", data: { parsed: { type: "mint", info: { mintAuthority: null, freezeAuthority: "F", supply: "100", decimals: 6 } } } } } });
    expect(m).toMatchObject({ mintAuthority: null, freezeAuthority: "F", decimals: 6 });
    expect(parseMintAccount({ result: { value: { owner: "11111111111111111111111111111111" } } })).toBeNull();
  });
  it("transaction block time and status", () => {
    expect(parseTransaction("S", { result: { slot: 5, blockTime: 100, meta: { err: null } } })).toEqual({ signature: "S", slot: 5, blockTime: 100, success: true });
    expect(parseTransaction("S", { result: null })).toBeNull();
  });
});

describe("Token-2022 extensions", () => {
  it("classifies holder-impacting extensions and keeps unknown ones", async () => {
    const { classifyExtensions, parseMintAccount } = await import("@/lib/solana/rpc");
    const ext = classifyExtensions([
      { extension: "permanentDelegate", state: { delegate: "DeLeGaTe1111111111111111111111111111111111" } },
      { extension: "transferFeeConfig", state: { newerTransferFee: { transferFeeBasisPoints: 250 } } },
      { extension: "transferHook", state: { programId: "HooK111111111111111111111111111111111111111" } },
      { extension: "defaultAccountState", state: { accountState: "frozen" } },
      { extension: "metadataPointer", state: {} },
      { extension: "permanentDelegate", state: { delegate: null } },
    ]);
    expect(ext.map((e) => [e.name, e.severity])).toEqual([
      ["permanentDelegate", "red"],
      ["transferFeeConfig", "caution"],
      ["transferHook", "caution"],
      ["defaultAccountState", "red"],
      ["metadataPointer", "info"],
    ]);
    expect(ext[1]!.effect).toContain("2.50%");
    const m = parseMintAccount({ result: { value: { owner: "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb", data: { parsed: { type: "mint", info: { mintAuthority: null, freezeAuthority: null, supply: "1", decimals: 9, extensions: [{ extension: "nonTransferable" }] } } } } } });
    expect(m?.extensions[0]).toMatchObject({ name: "nonTransferable", severity: "red" });
  });
});

describe("parseInsights", () => {
  it("reads title, description, related coins and date, and skips malformed items", () => {
    const r = parseInsights([
      { title: "Solana memecoin launches rise", description: "text", related_coin_ids: ["wrapped-solana"], posted_at: "2026-06-15T03:56:19Z" },
      { description: "no title" },
    ]);
    expect(r).toEqual([{ title: "Solana memecoin launches rise", description: "text", relatedCoinIds: ["wrapped-solana"], postedAt: "2026-06-15T03:56:19Z" }]);
    expect(parseInsights({ error: "x" })).toBeNull();
  });
});
