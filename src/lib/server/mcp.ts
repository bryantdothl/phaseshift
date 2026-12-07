import "server-only";
import { ADDRESS_HINT, isSolanaAddress } from "@/lib/address";
import type { InvestigationReport } from "@/engine/types";
import { reportLabel } from "@/engine/labels";
import { NotConfigured, investigateOrReuse } from "./run";
import { getCase, listCases } from "./store";
import { limited } from "./ratelimit";
import { tradeAction } from "@/engine/fillcheck";

/** Absolute case link when the public URL is known (PUBLIC_BASE_URL, or RENDER_EXTERNAL_URL on Render). */
function caseLink(id: string): string | undefined {
  const base = (process.env.PUBLIC_BASE_URL || process.env.RENDER_EXTERNAL_URL || "").replace(/\/$/, "");
  return base ? `${base}/case/${id}` : undefined;
}
import { parseFillParams, runFillCheck } from "./fill";

// Minimal Model Context Protocol server (JSON-RPC 2.0 over Streamable HTTP, JSON responses).
// Lets other agents call PHASESHIFT as a tool before acting on a Solana token.

export const MCP_PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const SUPPORTED = MCP_PROTOCOL_VERSIONS;

export const MCP_TOOLS = [
  {
    name: "phaseshift_investigate",
    title: "Investigate a Solana token or pool move",
    description:
      "Runs a PHASESHIFT forensic investigation on a Solana token mint or pool address: detects the most unusual recent price move, reconstructs it from trades and liquidity events, and tests eight competing explanations (liquidity withdrawal or injection, concentrated wallet flow, coordinated actors, insider or early-holder exit, market-wide move, single-venue dislocation, broad participation, inflated activity). Returns statuses with evidence. Powered by CoinGecko API.",
    inputSchema: {
      type: "object",
      properties: {
        address: { type: "string", description: "Solana token mint or pool address" },
        at: { type: "number", description: "Optional unix seconds: investigate the move nearest to this past time" },
      },
      required: ["address"],
      additionalProperties: false,
    },
  },
  {
    name: "phaseshift_fill_check",
    title: "Check a swap quote against the market",
    description:
      "Fast (one CoinGecko call) pre-swap check. Compares the quote's effective USD price per token with CoinGecko's live on-chain price for the token, subtracts the price impact a constant-product pool of that depth would charge for the trade size, and returns PASS, FLAG, BLOCK, NO_MARKET or STALE_MARKET with the numbers. Default block threshold: 3% excess.",
    inputSchema: {
      type: "object",
      properties: {
        address: { type: "string", description: "Solana token mint" },
        side: { type: "string", enum: ["buy", "sell"] },
        quotePrice: { type: "number", description: "Effective USD price per token in the quote (USD in ÷ tokens out for a buy; USD out ÷ tokens in for a sell)" },
        sizeUsd: { type: "number", description: "Trade size in USD (enables the pool-depth allowance)" },
        maxExcessPct: { type: "number", description: "Excess deviation that blocks, in percent (default 3)" },
      },
      required: ["address", "side", "quotePrice"],
      additionalProperties: false,
    },
  },
  {
    name: "phaseshift_trade_guard",
    title: "Pre-trade guard for a Solana token",
    description:
      "Call before buying a Solana long-tail token. Investigates its latest unusual move and returns RED_FLAGS, CAUTION, NO_RED_FLAGS_FOUND or INCOMPLETE with the exact reasons and evidence ids. RED_FLAGS = live mint or freeze authority on-chain, a high-risk Token-2022 extension (for example a permanent delegate), or a liquidity move together with coordinated or insider activity. Deterministic rules; not a price prediction or financial advice.",
    inputSchema: {
      type: "object",
      properties: {
        address: { type: "string", description: "Solana token mint or pool address" },
        side: { type: "string", enum: ["buy", "sell"], description: "Optional: with quotePrice, also run the Fill Check" },
        quotePrice: { type: "number", description: "Optional: the quote's effective USD price per token" },
        sizeUsd: { type: "number", description: "Optional: trade size in USD" },
      },
      required: ["address"],
      additionalProperties: false,
    },
  },
  {
    name: "phaseshift_get_case",
    title: "Fetch an archived investigation",
    description: "Returns a stored PHASESHIFT case by id (e.g. PS-ABC123), with hypotheses, brief and call log.",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"], additionalProperties: false },
  },
  {
    name: "phaseshift_list_cases",
    title: "List recent investigations",
    description: "Lists recent PHASESHIFT cases, including ones the agent opened autonomously.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
];

function compact(r: InvestigationReport, archived = false) {
  return {
    id: r.id,
    dataState: reportLabel(r, { archived }),
    retrievedAt: r.finishedAt,
    ...(r.reuse ? { reusedCaseAgeSec: r.reuse.ageSec } : {}),
    target: r.target,
    window: r.window,
    stopReason: r.stopReason,
    brief: r.brief,
    hypotheses: r.hypotheses.map((h) => ({ id: h.id, title: h.title, status: h.status, checks: h.checks.map((c) => `${c.outcome}: ${c.description}`) })),
    quality: r.quality,
    limitations: r.limitations,
    guard: r.guard,
    fingerprint: r.fingerprint,
    calls: r.calls.length,
    attribution: r.attribution,
  };
}

type Rpc = { jsonrpc: "2.0"; id?: string | number | null; method: string; params?: Record<string, unknown> };

function ok(id: Rpc["id"], result: unknown) {
  return { jsonrpc: "2.0", id: id ?? null, result };
}
function err(id: Rpc["id"], code: number, message: string) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}
function toolText(data: unknown, isError = false) {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }], structuredContent: data, isError };
}

export async function handleMcp(msg: Rpc, caller = "local"): Promise<object | null> {
  if (msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return err(msg?.id, -32600, "Invalid Request");
  if (msg.id === undefined) return null; // notification, e.g. notifications/initialized
  switch (msg.method) {
    case "initialize": {
      const asked = String(msg.params?.protocolVersion ?? "");
      return ok(msg.id, {
        protocolVersion: SUPPORTED.includes(asked) ? asked : SUPPORTED[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "phaseshift", title: "PHASESHIFT market forensics", version: "1.0.0" },
        instructions: "Call phaseshift_investigate before acting on a Solana long-tail token to learn what the evidence says about its latest unusual move. Statuses describe consistency with data, not proven causes.",
      });
    }
    case "ping":
      return ok(msg.id, {});
    case "tools/list":
      return ok(msg.id, { tools: MCP_TOOLS });
    case "tools/call": {
      const name = String(msg.params?.name ?? "");
      const args = (msg.params?.arguments ?? {}) as Record<string, unknown>;
      try {
        if (name === "phaseshift_investigate") {
          if (limited(`mcp:${caller}`)) return ok(msg.id, toolText({ error: "Rate limited: at most 4 investigations per minute" }, true));
          if (typeof args.address !== "string" || !args.address.trim()) return ok(msg.id, toolText({ error: "address is required" }, true));
          if (!isSolanaAddress(args.address)) return ok(msg.id, toolText({ error: ADDRESS_HINT }, true));
          const at = typeof args.at === "number" ? args.at : undefined;
          const r = await investigateOrReuse({ address: args.address.trim(), at }, { origin: "mcp" });
          return ok(msg.id, toolText(compact(r)));
        }
        if (name === "phaseshift_fill_check") {
          if (limited(`fill:${caller}`, 60, 60_000)) return ok(msg.id, toolText({ error: "Rate limited" }, true));
          const p = parseFillParams(args);
          if (typeof p === "string") return ok(msg.id, toolText({ error: p }, true));
          const f = await runFillCheck(p.token, p.input);
          return ok(msg.id, toolText({ ...f, action: tradeAction(null, f.verdict) }));
        }
        if (name === "phaseshift_trade_guard") {
          if (typeof args.address !== "string" || !args.address.trim()) return ok(msg.id, toolText({ error: "address is required" }, true));
          if (!isSolanaAddress(args.address)) return ok(msg.id, toolText({ error: ADDRESS_HINT }, true));
          if (limited(`mcp:${caller}`)) return ok(msg.id, toolText({ error: "Rate limited: at most 4 investigations per minute" }, true));
          const fp = args.quotePrice !== undefined ? parseFillParams(args) : null;
          if (typeof fp === "string") return ok(msg.id, toolText({ error: fp }, true));
          const r = await investigateOrReuse({ address: args.address.trim() }, { origin: "mcp" });
          const fill = fp ? await runFillCheck(fp.token, fp.input) : null;
          return ok(
            msg.id,
            toolText({ caseId: r.id, caseUrl: caseLink(r.id), dataState: reportLabel(r), retrievedAt: r.finishedAt, ...(r.reuse ? { reusedCaseAgeSec: r.reuse.ageSec } : {}), target: r.target, ...r.guard, fill, action: tradeAction(r.guard.verdict, fill?.verdict ?? null), attribution: r.attribution }),
          );
        }
        if (name === "phaseshift_get_case") {
          const c = await getCase(String(args.id ?? ""));
          return ok(msg.id, c ? toolText(compact(c.report, true)) : toolText({ error: "case not found" }, true));
        }
        if (name === "phaseshift_list_cases") return ok(msg.id, toolText({ cases: await listCases(20) }));
        return err(msg.id, -32602, `Unknown tool: ${name}`);
      } catch (e) {
        if (e instanceof NotConfigured) return ok(msg.id, toolText({ error: e.message }, true));
        return ok(msg.id, toolText({ error: "tool failed" }, true));
      }
    }
    default:
      return err(msg.id, -32601, `Method not found: ${msg.method}`);
  }
}
