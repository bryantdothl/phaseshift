import { investigateOrReuse, NotConfigured } from "@/lib/server/run";
import { clientKey, limited } from "@/lib/server/ratelimit";
import { tradeAction } from "@/engine/fillcheck";
import { ACTION_TITLE, ADDRESS_RE, VERDICT_WORDS, actionError, actionJson, actionOptions, publicBase } from "@/lib/server/actions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const OPTIONS = actionOptions;

/**
 * Solana Action (Blink): GET describes the Trade Guard, POST investigates the token and answers
 * with the verdict as the next action. Nothing to sign for the check itself.
 */
export async function GET(req: Request) {
  const base = publicBase(req);
  const address = new URL(req.url).searchParams.get("address")?.trim() ?? "";
  const preset = ADDRESS_RE.test(address);
  return actionJson({
    type: "action",
    icon: `${base}/blink-icon.png`,
    title: ACTION_TITLE,
    description: preset
      ? `Before you trade ${address.slice(0, 4)}…${address.slice(-4)}: PHASESHIFT reconstructs its latest unusual move from CoinGecko on-chain trades, liquidity events and Solana RPC checks, tests eight explanations and returns allow, review or block with the evidence. About 10 to 20 seconds. Powered by CoinGecko API.`
      : "Paste a Solana token mint or pool address. PHASESHIFT reconstructs its latest unusual move from CoinGecko on-chain trades, liquidity events and Solana RPC checks, tests eight explanations and returns allow, review or block with the evidence. About 10 to 20 seconds. Powered by CoinGecko API.",
    label: "Check token",
    links: {
      actions: preset
        ? [{ type: "post", label: "Check before trading", href: `${base}/api/actions/guard?address=${address}` }]
        : [
            {
              type: "post",
              label: "Check before trading",
              href: `${base}/api/actions/guard?address={address}`,
              parameters: [
                {
                  name: "address",
                  label: "Token mint or pool address",
                  required: true,
                  pattern: "^[1-9A-HJ-NP-Za-km-z]{32,44}$",
                  patternDescription: "A Solana address: 32 to 44 base58 characters",
                },
              ],
            },
          ],
    },
  });
}

export async function POST(req: Request) {
  const address = new URL(req.url).searchParams.get("address")?.trim() ?? "";
  if (!ADDRESS_RE.test(address)) return actionError("Enter a Solana token mint or pool address (32 to 44 base58 characters).");
  if (limited(`inv:${clientKey(req)}`)) return actionError("Too many checks from this connection; wait a minute.", 429);
  const base = publicBase(req);
  try {
    const r = await investigateOrReuse({ address });
    const g = r.guard;
    const words = VERDICT_WORDS[g.verdict] ?? { title: g.verdict, line: "" };
    const act = tradeAction(g.verdict, null);
    const name = r.target.symbol ?? `${address.slice(0, 4)}…${address.slice(-4)}`;
    const reasons = g.reasons.length ? ` Why: ${g.reasons.slice(0, 3).join("; ")}.` : "";
    return actionJson({
      type: "post",
      message: `${name}: ${words.title} (${act})`,
      links: {
        next: {
          type: "inline",
          action: {
            type: "action",
            icon: `${base}/blink-icon.png`,
            title: `${name} · ${words.title} · bot action: ${act}`,
            description: `${words.line}${reasons} Case ${r.id}, data as of ${r.finishedAt.slice(0, 16).replace("T", " ")} UTC. Powered by CoinGecko API.`,
            label: words.title,
            links: {
              actions: [
                { type: "external-link", label: "Open the evidence", href: `${base}/api/actions/open?case=${r.id}` },
                { type: "transaction", label: "Record verdict on Solana", href: `${base}/api/actions/record?case=${r.id}` },
              ],
            },
          },
        },
      },
    });
  } catch (e) {
    if (e instanceof NotConfigured) return actionError(e.message, 503);
    console.error("action guard failed", e instanceof Error ? e.message : "unknown");
    return actionError("The check failed unexpectedly. Try again in a minute.", 500);
  }
}
