import { describe, expect, it } from "vitest";
import { handleMcp } from "@/lib/server/mcp";

describe("MCP server", () => {
  it("initializes and negotiates protocol version", async () => {
    const r = (await handleMcp({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } })) as { result: { protocolVersion: string; capabilities: object } };
    expect(r.result.protocolVersion).toBe("2025-03-26");
    expect(r.result.capabilities).toHaveProperty("tools");
  });
  it("lists five tools with schemas", async () => {
    const r = (await handleMcp({ jsonrpc: "2.0", id: 2, method: "tools/list" })) as { result: { tools: { name: string; inputSchema: object }[] } };
    expect(r.result.tools.map((t) => t.name)).toEqual(["phaseshift_investigate", "phaseshift_fill_check", "phaseshift_trade_guard", "phaseshift_get_case", "phaseshift_list_cases"]);
  });
  it("ignores notifications and rejects unknown methods", async () => {
    expect(await handleMcp({ jsonrpc: "2.0", method: "notifications/initialized" })).toBeNull();
    const r = (await handleMcp({ jsonrpc: "2.0", id: 3, method: "nope" })) as { error: { code: number } };
    expect(r.error.code).toBe(-32601);
  });
  it("returns a tool error, not a crash, when the key is missing", async () => {
    delete process.env.COINGECKO_API_KEY;
    const r = (await handleMcp({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "phaseshift_investigate", arguments: { address: "So11111111111111111111111111111111111111112" } } })) as { result: { isError: boolean } };
    expect(r.result.isError).toBe(true);
  });
  it("rejects an address that is not a Solana address before any data call", async () => {
    for (const name of ["phaseshift_investigate", "phaseshift_trade_guard"]) {
      const r = (await handleMcp({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name, arguments: { address: "notamint" } } })) as {
        result: { isError: boolean; content: { text: string }[] };
      };
      expect(r.result.isError).toBe(true);
      expect(r.result.content[0]?.text).toContain("32 to 44 base58");
    }
  });
});

describe("address validation", async () => {
  const { isSolanaAddress } = await import("@/lib/address");
  it("accepts mints and pools, rejects everything else", () => {
    expect(isSolanaAddress("A48KeWUuiDSdRQBqAFssgyYATDuBv7cer54V2JSDpump")).toBe(true);
    expect(isSolanaAddress(" GoqQzeAvbNJgNskyxZi15GfR26xGce6dCSjXZxKYqJsJ ")).toBe(true);
    for (const bad of ["notamint", "", "0x1234567890abcdef1234567890abcdef12345678", "O0Il" + "1".repeat(40), 42, null]) expect(isSolanaAddress(bad)).toBe(false);
  });
});
