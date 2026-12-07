/**
 * Builds an unsigned legacy Solana transaction with one SPL Memo instruction, without a Solana SDK.
 * The user's wallet is the fee payer and the only signer; PHASESHIFT never holds a key or moves funds.
 * Wire format: https://solana.com/docs/core/transactions (compact-u16 lengths, legacy message).
 */
export const MEMO_PROGRAM_ID = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function base58Decode(s: string): Uint8Array {
  if (!s || /[^1-9A-HJ-NP-Za-km-z]/.test(s)) throw new Error("not base58");
  const bytes: number[] = [0];
  for (const ch of s) {
    let carry = ALPHABET.indexOf(ch);
    for (let i = 0; i < bytes.length; i++) {
      carry += bytes[i]! * 58;
      bytes[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  for (let k = 0; k < s.length && s[k] === "1"; k++) bytes.push(0);
  const out = bytes.reverse();
  // drop the leading zero produced by the initial [0] seed unless it is a real leading-'1' zero
  const leading = s.match(/^1*/)![0].length;
  const firstNonZero = out.findIndex((b) => b !== 0);
  const body = firstNonZero === -1 ? [] : out.slice(firstNonZero);
  return Uint8Array.from([...new Array(leading).fill(0), ...body]);
}

/** A 32-byte base58 public key, or null. */
export function publicKeyBytes(s: string): Uint8Array | null {
  try {
    const b = base58Decode(s.trim());
    return b.length === 32 ? b : null;
  } catch {
    return null;
  }
}

function compactU16(n: number): number[] {
  const out: number[] = [];
  let v = n;
  for (;;) {
    const elem = v & 0x7f;
    v >>= 7;
    if (v === 0) {
      out.push(elem);
      return out;
    }
    out.push(elem | 0x80);
  }
}

export const MAX_MEMO_BYTES = 500;

/** Base64 of an unsigned transaction: fee payer signs a memo that lists the payer as signer. */
export function buildMemoTransaction(feePayer: string, recentBlockhash: string, memo: string): string {
  const payer = publicKeyBytes(feePayer);
  if (!payer) throw new Error("account is not a valid Solana public key");
  const hash = publicKeyBytes(recentBlockhash);
  if (!hash) throw new Error("invalid blockhash");
  const data = new TextEncoder().encode(memo);
  if (data.length > MAX_MEMO_BYTES) throw new Error("memo too long");
  const program = publicKeyBytes(MEMO_PROGRAM_ID)!;
  const message = [
    1, 0, 1, // header: 1 signature, 0 read-only signed, 1 read-only unsigned (memo program)
    ...compactU16(2), ...payer, ...program,
    ...hash,
    ...compactU16(1), // one instruction
    1, // program id index (memo program)
    ...compactU16(1), 0, // accounts: fee payer, so the memo records it as signer
    ...compactU16(data.length), ...data,
  ];
  const tx = Uint8Array.from([...compactU16(1), ...new Array(64).fill(0), ...message]);
  return Buffer.from(tx).toString("base64");
}

/** Latest blockhash from the configured RPC (one call). */
export async function latestBlockhash(rpcUrl: string, fetcher: typeof fetch = fetch): Promise<string> {
  const r = await fetcher(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getLatestBlockhash", params: [{ commitment: "finalized" }] }),
    signal: AbortSignal.timeout(10_000),
  });
  const j = (await r.json()) as { result?: { value?: { blockhash?: string } }; error?: { message?: string } };
  const h = j.result?.value?.blockhash;
  if (!h) throw new Error(j.error?.message ?? `RPC HTTP ${r.status}`);
  return h;
}
