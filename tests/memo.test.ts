import { describe, expect, it } from "vitest";
import { Keypair, PublicKey, Transaction } from "@solana/web3.js";
import { base58Decode, buildMemoTransaction, MEMO_PROGRAM_ID, publicKeyBytes } from "@/lib/solana/memo";

describe("memo transaction", () => {
  it("decodes base58 like web3.js", () => {
    for (let i = 0; i < 20; i++) {
      const k = Keypair.generate().publicKey;
      expect(Buffer.from(base58Decode(k.toBase58())).equals(k.toBuffer())).toBe(true);
    }
    expect(publicKeyBytes("11111111111111111111111111111111")?.length).toBe(32);
    expect(publicKeyBytes("not-a-key")).toBeNull();
  });
  it("is a valid unsigned transaction with one memo signed by the user only", () => {
    const payer = Keypair.generate();
    const hash = Keypair.generate().publicKey.toBase58();
    const memo = "PHASESHIFT PS-TEST CAUTION https://example.com/case/PS-TEST";
    const tx = Transaction.from(Buffer.from(buildMemoTransaction(payer.publicKey.toBase58(), hash, memo), "base64"));
    expect(tx.feePayer?.toBase58()).toBe(payer.publicKey.toBase58());
    expect(tx.recentBlockhash).toBe(hash);
    expect(tx.instructions).toHaveLength(1);
    const ix = tx.instructions[0]!;
    expect(ix.programId.equals(new PublicKey(MEMO_PROGRAM_ID))).toBe(true);
    expect(ix.keys.map((k) => [k.pubkey.toBase58(), k.isSigner])).toEqual([[payer.publicKey.toBase58(), true]]);
    expect(Buffer.from(ix.data).toString("utf8")).toBe(memo);
    tx.sign(payer);
    expect(tx.verifySignatures()).toBe(true);
  });
  it("rejects bad input", () => {
    expect(() => buildMemoTransaction("bad", Keypair.generate().publicKey.toBase58(), "x")).toThrow();
    expect(() => buildMemoTransaction(Keypair.generate().publicKey.toBase58(), Keypair.generate().publicKey.toBase58(), "x".repeat(600))).toThrow();
  });
});
