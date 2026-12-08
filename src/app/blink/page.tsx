import { headers } from "next/headers";
import CopyBlock from "../mcp/CopyBlock";
import BlinkClient from "./BlinkClient";
import { ATTRIBUTION_TEXT, ATTRIBUTION_URL } from "@/lib/attribution";
import { liveExamples } from "@/lib/server/examples";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "PHASESHIFT Trade Guard as a Solana Blink",
  description: "Check a Solana token from any Blink client before you trade, then record the verdict on Solana with your wallet. Powered by CoinGecko API.",
};


async function baseUrl(): Promise<string> {
  const fromEnv = process.env.PUBLIC_BASE_URL?.replace(/\/$/, "");
  if (fromEnv) return fromEnv;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export default async function BlinkPage() {
  const url = await baseUrl();
  const action = `${url}/api/actions/guard`;
  const preset = `${action}?address=${liveExamples(1)[0].token}`;
  return (
    <div className="shell">
      <div className="top">
        <div className="mark">
          <b>
            PHASE<i>/</i>SHIFT
          </b>
          <span>Solana Blink</span>
        </div>
        <nav className="nav">
          <a href="/">Investigate</a>
          <a href="/radar">Radar</a>
          <a href="/cases">Case feed</a>
          <a href="/mcp">For agents (MCP)</a>
          <a href="/blink" aria-current="page">
            Blink
          </a>
          <a href="/judges">For judges</a>
        </nav>
      </div>

      <section className="doc">
        <h1>Check a token from any Blink before you trade it.</h1>
        <p className="lede">
          The Trade Guard is also a Solana Action. In any Blink client (the card below, a wallet, or a wallet extension on X once the Action is registered) a trader pastes a token mint, presses one button and gets
          the verdict, the reasons and the bot action (<b>allow</b>, <b>review</b> or <b>block</b>) without leaving the post. The check itself asks for no signature. An optional second button
          writes the verdict to Solana as a memo signed by the trader&apos;s own wallet, so there is a public, timestamped record that the token was checked before the trade.
        </p>
        <BlinkClient actionUrl={action} />
        <p className="dim small">
          This card is a Blink client built into the page: it reads the Action&apos;s GET response and follows the spec&apos;s action chaining, so what you see here is exactly what a wallet or
          any other Blink client receives. The record step asks Phantom, Solflare or Backpack to sign.
        </p>
      </section>

      <section className="doc">
        <h2>How it works</h2>
        <ol className="steps">
          <li>
            <b>GET</b> <code>/api/actions/guard</code> describes the action: icon, title, one input for the token mint or pool address (validated as base58, 32 to 44 characters).
          </li>
          <li>
            <b>POST</b> runs the full investigation (CoinGecko on-chain trades, liquidity events, holders, top traders, mint and Token-2022 checks over Solana RPC, eight explanations) in about 10
            to 20 seconds and answers with type <code>post</code>, so nothing is signed. The verdict comes back as the next action with two buttons.
          </li>
          <li>
            <b>Open the evidence</b> is a link of type <code>external-link</code> that opens the case page, where every number links to the CoinGecko or Solana call it came from.
          </li>
          <li>
            <b>Record verdict on Solana</b> returns an unsigned transaction with one SPL Memo instruction: <code>PHASESHIFT &lt;case&gt; &lt;verdict&gt; &lt;token&gt; &lt;case link&gt;</code>.
            Your wallet is the fee payer and the only signer; no tokens move and PHASESHIFT never holds a key. The transaction format is checked in <code>tests/memo.test.ts</code> against the
            official <code>@solana/web3.js</code>.
          </li>
        </ol>
      </section>

      <section className="doc">
        <h2>URLs</h2>
        <div className="doc-grid">
          <CopyBlock label="Action URL" text={`solana-action:${action}`} />
          <CopyBlock label="Action URL for one token" text={`solana-action:${preset}`} />
          <CopyBlock label="actions.json" text={`${url}/actions.json`} />
          <CopyBlock label="Inspect the GET response" text={`curl -s ${action}`} />
        </div>
        <p className="dim small">
          Blinks unfold inside X only for Actions in Dialect&apos;s registry; this one is not registered yet, which is why the page carries its own client. Every response
          carries the CORS, <code>X-Action-Version</code> and <code>X-Blockchain-Ids</code> headers the spec asks for, and errors return an ActionError body.
        </p>
      </section>

      <footer className="attr">
        <span>
          On-chain market data:{" "}
          <a href={ATTRIBUTION_URL} target="_blank" rel="noreferrer">
            {ATTRIBUTION_TEXT}
          </a>{" "}
          · on-chain checks and memo via Solana JSON-RPC
        </span>
        <span>Findings describe what the data supports. Not financial advice.</span>
      </footer>
    </div>
  );
}
