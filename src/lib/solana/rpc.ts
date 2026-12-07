import "server-only";
import type { ChainSource, MintAccount, Sourced, TxConfirmation } from "@/engine/ports";
import type { SourceCall } from "@/engine/types";
import { Budget, fetchJson } from "../http";

const TOKEN_PROGRAMS = new Set([
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", // SPL Token
  "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb", // Token-2022
]);

export function rpcUrlFromEnv(): string {
  return process.env.SOLANA_RPC_URL?.trim() || "https://api.mainnet-beta.solana.com";
}

/** Host only, so a provider key embedded in the RPC URL never reaches provenance. */
function safeHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "rpc";
  }
}

export function parseMintAccount(raw: unknown): MintAccount | null {
  const v = (raw as { result?: { value?: { owner?: string; data?: { parsed?: { type?: string; info?: Record<string, unknown> } } } } })
    ?.result?.value;
  if (!v || !v.owner || !TOKEN_PROGRAMS.has(v.owner)) return null;
  const parsed = v.data?.parsed;
  if (parsed?.type !== "mint" || !parsed.info) return null;
  const i = parsed.info;
  return {
    mintAuthority: typeof i.mintAuthority === "string" ? i.mintAuthority : null,
    freezeAuthority: typeof i.freezeAuthority === "string" ? i.freezeAuthority : null,
    supply: String(i.supply ?? ""),
    decimals: Number(i.decimals ?? 0),
    programOwner: v.owner,
  };
}

export function parseTransaction(signature: string, raw: unknown): TxConfirmation | null {
  const r = (raw as { result?: { slot?: number; blockTime?: number | null; meta?: { err?: unknown } } | null })?.result;
  if (!r || typeof r.slot !== "number") return null;
  return { signature, slot: r.slot, blockTime: typeof r.blockTime === "number" ? r.blockTime : null, success: r.meta?.err == null };
}

export class SolanaRpcSource implements ChainSource {
  constructor(
    private readonly url: string,
    private readonly budget: Budget,
    private readonly newId: () => string,
    private readonly onCall: (c: SourceCall) => void,
  ) {}

  private async rpc(method: string, params: unknown[], display: string, purpose: string) {
    const r = await fetchJson({
      provider: "solana-rpc",
      url: this.url,
      method: "POST",
      body: { jsonrpc: "2.0", id: 1, method, params },
      displayEndpoint: `${safeHost(this.url)} ${display}`,
      purpose,
      budget: this.budget,
      newId: this.newId,
      timeoutMs: 8000,
    });
    if (r.call.ok && (r.json as { error?: unknown })?.error) {
      r.call.ok = false;
      r.call.error = "rpc error";
    }
    this.onCall(r.call);
    return r;
  }

  async mintAccount(mint: string, purpose: string): Promise<Sourced<MintAccount>> {
    const r = await this.rpc("getAccountInfo", [mint, { encoding: "jsonParsed", commitment: "finalized" }], `getAccountInfo(${mint})`, purpose);
    const data = r.call.ok ? parseMintAccount(r.json) : null;
    if (r.call.ok && !data) {
      r.call.ok = false;
      r.call.error = "not a token mint";
    }
    return { call: r.call, data };
  }

  async confirmTx(signature: string, purpose: string): Promise<Sourced<TxConfirmation>> {
    const r = await this.rpc(
      "getTransaction",
      [signature, { encoding: "json", commitment: "finalized", maxSupportedTransactionVersion: 0 }],
      `getTransaction(${signature.slice(0, 12)}…)`,
      purpose,
    );
    const data = r.call.ok ? parseTransaction(signature, r.json) : null;
    if (r.call.ok && !data) {
      r.call.ok = false;
      r.call.error = "transaction not found";
    }
    return { call: r.call, data };
  }
}
