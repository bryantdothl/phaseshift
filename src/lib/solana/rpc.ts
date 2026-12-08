import "server-only";
import type { ChainSource, MintAccount, MintExtension, Sourced, TxConfirmation } from "@/engine/ports";
import type { SourceCall } from "@/engine/types";
import type { WalletOrigin } from "@/engine/forensics";
import { Budget, fetchJson } from "../http";

const TOKEN_PROGRAMS = new Set([
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", // SPL Token
  "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb", // Token-2022
]);

/** Per-call Solana RPC timeout (PHASESHIFT_RPC_TIMEOUT_MS, default 5000, 2000 to 15000). A slow call is recorded as failed instead of holding up the report. */
export function rpcTimeoutMs(): number {
  const n = Number(process.env.PHASESHIFT_RPC_TIMEOUT_MS);
  return Number.isFinite(n) && n > 0 ? Math.min(15_000, Math.max(2_000, Math.round(n))) : 5_000;
}

export function rpcUrlFromEnv(): string {
  return process.env.SOLANA_RPC_URL?.trim() || "https://api.mainnet-beta.solana.com";
}

/**
 * Second public endpoint, used only when the main one refuses a call (rate limit, 403 or 5xx).
 * SOLANA_RPC_FALLBACK_URL overrides it; "off" disables it.
 */
export function rpcFallbackUrlFromEnv(): string | null {
  const v = process.env.SOLANA_RPC_FALLBACK_URL?.trim();
  if (v === "off") return null;
  return v || "https://solana-rpc.publicnode.com";
}

/** Host only, so a provider key embedded in the RPC URL never reaches provenance. */
function safeHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "rpc";
  }
}

/**
 * Reads Token-2022 extensions from a jsonParsed mint. Classifies only what the extension can do to a
 * holder; unknown extensions are listed as "info" with their raw name, never dropped.
 */
export function classifyExtensions(raw: unknown): MintExtension[] {
  if (!Array.isArray(raw)) return [];
  const out: MintExtension[] = [];
  for (const e of raw as { extension?: string; state?: Record<string, unknown> }[]) {
    const name = typeof e?.extension === "string" ? e.extension : "unknown";
    const st = (e?.state ?? {}) as Record<string, unknown>;
    switch (name) {
      case "permanentDelegate":
        if (typeof st.delegate === "string" && st.delegate)
          out.push({ name, severity: "red", effect: `Permanent delegate ${st.delegate.slice(0, 4)}…${st.delegate.slice(-4)} can transfer or burn tokens from any holder` });
        break;
      case "defaultAccountState":
        out.push(
          st.accountState === "frozen"
            ? { name, severity: "red", effect: "New token accounts start frozen; holders need the freeze authority to unfreeze them" }
            : { name, severity: "info", effect: `Default account state: ${String(st.accountState ?? "initialized")}` },
        );
        break;
      case "pausableConfig":
        out.push(
          st.paused === true
            ? { name, severity: "red", effect: "Token is paused: transfers are blocked" }
            : { name, severity: "caution", effect: "Issuer can pause all transfers" },
        );
        break;
      case "nonTransferable":
        out.push({ name, severity: "red", effect: "Tokens cannot be transferred, so they cannot be sold" });
        break;
      case "transferFeeConfig": {
        const fee = (st.newerTransferFee ?? st.olderTransferFee) as { transferFeeBasisPoints?: number } | undefined;
        const bps = Number(fee?.transferFeeBasisPoints ?? 0);
        out.push(bps > 0 ? { name, severity: "caution", effect: `Every transfer pays a ${(bps / 100).toFixed(2)}% fee to the issuer` } : { name, severity: "info", effect: "Transfer fee configured at 0%" });
        break;
      }
      case "transferHook":
        out.push(
          typeof st.programId === "string" && st.programId
            ? { name, severity: "caution", effect: `Every transfer calls program ${st.programId.slice(0, 4)}…${st.programId.slice(-4)}, which can reject it` }
            : { name, severity: "info", effect: "Transfer hook slot present, no program set" },
        );
        break;
      case "mintCloseAuthority":
        if (typeof st.closeAuthority === "string" && st.closeAuthority) out.push({ name, severity: "caution", effect: "Mint can be closed by its close authority" });
        break;
      default:
        out.push({ name, severity: "info", effect: `Extension ${name}` });
    }
  }
  return out;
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
    extensions: classifyExtensions(i.extensions),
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
    private readonly fallbackUrl: string | null = null,
  ) {}

  private async rpc(method: string, params: unknown[], display: string, purpose: string) {
    const first = await this.rpcOnce(this.url, method, params, display, purpose);
    if (first.call.ok) return first;
    const s = first.call.httpStatus;
    const refused = first.rateLimited || s === 403 || (s !== null && s >= 500);
    if (!refused) return first;
    // Shared public nodes refuse bursts; the same call goes once to the second endpoint, which is named in the call log.
    if (this.fallbackUrl && this.fallbackUrl !== this.url) return this.rpcOnce(this.fallbackUrl, method, params, display, `${purpose} (second RPC after ${s === 403 ? "403" : "rate limit"})`);
    await new Promise((res) => setTimeout(res, 600));
    return this.rpcOnce(this.url, method, params, display, `${purpose} (retry after rate limit)`);
  }

  private async rpcOnce(url: string, method: string, params: unknown[], display: string, purpose: string) {
    const r = await fetchJson({
      provider: "solana-rpc",
      url,
      method: "POST",
      body: { jsonrpc: "2.0", id: 1, method, params },
      displayEndpoint: `${safeHost(url)} ${display}`,
      purpose,
      budget: this.budget,
      newId: this.newId,
      timeoutMs: rpcTimeoutMs(),
      retryOnTimeout: false,
    });
    let rateLimited = r.call.httpStatus === 429;
    const err = (r.json as { error?: { code?: unknown; message?: unknown } } | null)?.error;
    if (r.call.ok && err) {
      const code = typeof err.code === "number" ? err.code : null;
      const message = typeof err.message === "string" ? err.message.slice(0, 140) : "";
      rateLimited = code === 429 || code === -32429 || /rate|too many/i.test(message);
      r.call.ok = false;
      r.call.error = `rpc error${code !== null ? ` ${code}` : ""}${message ? `: ${message}` : ""}`;
    }
    this.onCall(r.call);
    return Object.assign(r, { rateLimited });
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

  async walletOrigin(wallet: string, purpose: string): Promise<Sourced<WalletOrigin>> {
    const LIMIT = 1000;
    const sigs = await this.rpc("getSignaturesForAddress", [wallet, { limit: LIMIT, commitment: "finalized" }], `getSignaturesForAddress(${wallet.slice(0, 8)}…)`, purpose);
    const list = (sigs.json as { result?: { signature: string; blockTime?: number | null }[] } | null)?.result;
    if (!sigs.call.ok || !Array.isArray(list)) {
      if (sigs.call.ok) {
        sigs.call.ok = false;
        sigs.call.error = "unexpected response";
      }
      return { call: sigs.call, data: null };
    }
    if (list.length === 0) return { call: sigs.call, data: { wallet, funder: null, firstSeen: null, complete: true } };
    if (list.length >= LIMIT) return { call: sigs.call, data: { wallet, funder: null, firstSeen: null, complete: false } };
    const oldest = list[list.length - 1]!;
    const tx = await this.rpc(
      "getTransaction",
      [oldest.signature, { encoding: "jsonParsed", commitment: "finalized", maxSupportedTransactionVersion: 1 }],
      `getTransaction(${oldest.signature.slice(0, 12)}…)`,
      `${purpose}: first transaction`,
    );
    const f = tx.call.ok ? parseFunder(wallet, tx.json) : null;
    return {
      call: sigs.call,
      extraCalls: [tx.call],
      data: { wallet, funder: f?.funder ?? null, firstSeen: f?.blockTime ?? (typeof oldest.blockTime === "number" ? oldest.blockTime : null), complete: true },
    };
  }

  async confirmTx(signature: string, purpose: string): Promise<Sourced<TxConfirmation>> {
    const r = await this.rpc(
      "getTransaction",
      [signature, { encoding: "json", commitment: "finalized", maxSupportedTransactionVersion: 1 }],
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

/** Finds who sent `wallet` SOL in a parsed transaction: the account with the largest lamport decrease while wallet's balance rose. */
export function parseFunder(wallet: string, raw: unknown): { funder: string | null; blockTime: number | null } | null {
  const r = (raw as {
    result?: {
      blockTime?: number | null;
      meta?: { preBalances?: number[]; postBalances?: number[] } | null;
      transaction?: { message?: { accountKeys?: ({ pubkey: string } | string)[] } };
    } | null;
  })?.result;
  if (!r) return null;
  const keys = (r.transaction?.message?.accountKeys ?? []).map((k) => (typeof k === "string" ? k : k.pubkey));
  const pre = r.meta?.preBalances ?? [];
  const post = r.meta?.postBalances ?? [];
  const wi = keys.indexOf(wallet);
  const blockTime = typeof r.blockTime === "number" ? r.blockTime : null;
  if (wi < 0 || (post[wi] ?? 0) <= (pre[wi] ?? 0)) return { funder: null, blockTime };
  let best: string | null = null;
  let drop = 0;
  keys.forEach((k, i) => {
    if (i === wi) return;
    const d = (pre[i] ?? 0) - (post[i] ?? 0);
    if (d > drop) {
      drop = d;
      best = k;
    }
  });
  return { funder: best, blockTime };
}
