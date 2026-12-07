import { headers } from "next/headers";
import CopyBlock from "../mcp/CopyBlock";
import { ATTRIBUTION_TEXT, ATTRIBUTION_URL } from "@/lib/attribution";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "PHASESHIFT Trade Guard as a Solana Blink",
  description: "Check a Solana token from any Blink client before you trade, then record the verdict on Solana with your wallet. Powered by CoinGecko API.",
};

const EXAMPLE_MINT = "A48KeWUuiDSdRQBqAFssgyYATDuBv7cer54V2JSDpump";

async function baseUrl(): Promise<string> {
  const fromEnv = process.env.PUBLIC_BASE_URL?.replace(/\/$/, "");
  if (fromEnv) return fromEnv;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

const dial = (actionUrl: string) => `https://dial.to/?action=${encodeURIComponent(`solana-action:${actionUrl}`)}`;

export default async function BlinkPage() {
  const url = await baseUrl();
  const action = `${url}/api/actions/guard`;
  const preset = `${action}?address=${EXAMPLE_MINT}`;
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
          <a href="/cases">Case feed</a>
          <a href="/mcp">For agents (MCP)</a>
          <a href="/blink" aria-current="page">
            Blink
          </a>
        </nav>
      </div>

      <section className="doc">
        <h1>Check a token from any Blink before you trade it.</h1>
        <p className="lede">
          The Trade Guard is also a Solana Action. In a Blink client (dial.to, or a wallet extension on X once the Action is registered) a trader pastes a token mint, presses one button and gets
          the verdict, the reasons and the bot action (<b>allow</b>, <b>review</b> or <b>block</b>) without leaving the post. The check itself asks for no signature. An optional second button
          writes the verdict to Solana as a memo signed by the trader&apos;s own wallet, so there is a public, timestamped record that the token was checked before the trade.
        </p>
        <p>
          <a className="btn primary" href={dial(action)} target="_blank" rel="noreferrer">
            Open the Blink on dial.to
          </a>{" "}
          <a className="btn" href={dial(preset)} target="_blank" rel="noreferrer">
            Try it on case token CALLOOOR
          </a>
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
            <b>Open the evidence</b> is an <code>external-link</code> to the case page, where every number links to the CoinGecko or Solana call it came from.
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
          Blinks unfold inside X only for Actions in Dialect&apos;s registry; until this one is registered, dial.to and the Blinks Inspector render it in full and let a wallet sign. Every response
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
