/** Solana address: 32 to 44 base58 characters. Shared by every entry point so bad input is rejected before an investigation starts. */
export const SOLANA_ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export const ADDRESS_HINT = "Enter a Solana token mint or pool address (32 to 44 base58 characters).";

export function isSolanaAddress(s: unknown): s is string {
  return typeof s === "string" && SOLANA_ADDRESS_RE.test(s.trim());
}
