import { getCase } from "@/lib/server/store";
import { buildMemoTransaction, latestBlockhash, publicKeyBytes } from "@/lib/solana/memo";
import { rpcUrlFromEnv } from "@/lib/solana/rpc";
import { VERDICT_WORDS, actionError, actionJson, actionOptions, publicBase } from "@/lib/server/actions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const OPTIONS = actionOptions;

/**
 * transaction step of the Trade Guard Blink: an unsigned SPL Memo transaction that records the case id
 * and verdict on Solana, signed by the user's wallet. Network fee only; nothing is transferred.
 */
export async function POST(req: Request) {
  const id = new URL(req.url).searchParams.get("case") ?? "";
  let account = "";
  try {
    account = String(((await req.json()) as { account?: unknown }).account ?? "");
  } catch {
    return actionError("Request body must be JSON with an account");
  }
  if (!publicKeyBytes(account)) return actionError("account is not a valid Solana public key");
  const c = await getCase(id);
  if (!c) return actionError("case not found", 404);
  const base = publicBase(req);
  const verdict = c.report.guard.verdict;
  const memo = `PHASESHIFT ${id} ${verdict} ${c.report.target.token ?? c.report.target.pool ?? ""} ${base}/case/${id}`;
  try {
    const transaction = buildMemoTransaction(account, await latestBlockhash(rpcUrlFromEnv()), memo);
    return actionJson({
      type: "transaction",
      transaction,
      message: `Writes "${(VERDICT_WORDS[verdict]?.title ?? verdict)}" for case ${id} to Solana as a memo signed by your wallet. Network fee only; no tokens move.`,
      links: {
        next: {
          type: "inline",
          action: {
            type: "completed",
            icon: `${base}/blink-icon.png`,
            title: "Verdict recorded on Solana",
            description: `The memo names case ${id}, its verdict and the case link, so anyone can see you checked before trading.`,
            label: "Recorded",
          },
        },
      },
    });
  } catch (e) {
    console.error("record memo failed", e instanceof Error ? e.message : "unknown");
    return actionError("Could not build the transaction (Solana RPC unavailable). Try again in a minute.", 502);
  }
}
