import LiveProof from "./LiveProof";
import { ATTRIBUTION_TEXT, ATTRIBUTION_URL } from "@/lib/attribution";
import { EXAMPLE_CASE, liveExamples } from "@/lib/server/examples";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "PHASESHIFT for judges: the brief, line by line, with live proof",
  description: "How PHASESHIFT meets the CoinGecko × Superteam Long Tail AI Agents brief, with links to check every line and the live state of every loop. Powered by CoinGecko API.",
};

const GH = "https://github.com/bryantdothl/phaseshift";
const CASE = `/case/${EXAMPLE_CASE}`;

const SUBMIT: [string, string, string, string][] = [
  ["Live app or demo link", "Done", "this site, kept awake by a self-ping every 5 minutes", "/"],
  ["Public GitHub repo", "Done", "MIT licence, CONTRIBUTING and SECURITY guides", GH],
  ["Demo video up to 3 minutes", "Done", "on X, recorded from this site", "https://x.com/bryantheden/status/2130345427568668976"],
  ["README with setup and .env.example without keys", "Done", "one key needed; every other setting has a working default", `${GH}#setup`],
  ["README: How CoinGecko API is used", "Done", "every endpoint and what it is for", `${GH}#how-coingecko-api-is-used`],
  ["README: How Solana is used", "Done", "RPC checks, Solana Action / Blink, SPL Memo", `${GH}#how-solana-is-used`],
  ["Two to four screenshots or GIFs", "Done", "four: the live home page and three from published case PS-MXDF0MI4SV0", `${GH}#what-it-looks-like-on-live-data`],
  ["CoinGecko attribution wherever data is shown", "Done", "\"Powered by CoinGecko API\" next to the data on every page, per the on-chain section of the guide", "/radar"],
  ["Other docs in the repo", "Done", "tutorial, architecture, methodology, endpoint checks, published cases, compliance matrix", `${GH}/tree/main/docs`],
];

const RULES: [string, string, string][] = [
  ["Built during the hackathon", "all code written from 1 December 2026; no earlier project", `${GH}#built-during-the-hackathon`],
  ["CoinGecko data is core", "12 CoinGecko on-chain endpoints, Coin Insights and the price WebSocket; nothing works without them", `${GH}#how-coingecko-api-is-used`],
  ["Uses Solana", "on-chain reads of mint, transactions and wallets; a Blink; a user-signed memo", "/blink"],
  ["Never commit API keys", "full git history scanned; GitHub secret scanning and push protection on", `${GH}/blob/main/SECURITY.md`],
  ["No fabricated results", "every number links to the API call that produced it", CASE],
  ["Not a template or Builder Kit recipe", "own agent, own detector, own explanations and guard", `${GH}/blob/main/docs/ORIGINALITY.md`],
  ["One project, one track", "PHASESHIFT is entered in AI Agents only", GH],
];

/** The five criteria as the organisers word them, what PHASESHIFT does for each, and where to check it. */
const CRITERIA: [string, string, string, string, string][] = [
  [
    "Usefulness",
    "A real problem for a specific user. Would someone use it next week?",
    "A small Solana coin jumps 50% in minutes and the chart cannot say why. Before buying, a trader or a trading bot asks PHASESHIFT and gets allow, review or block with the reason: did the liquidity providers leave, did a few linked wallets do the buying, did insiders sell. It is the check to run every time a coin you hold or want suddenly moves.",
    "Try it on a moving token",
    "/",
  ],
  [
    "CoinGecko data at work",
    "The data drives the product, and it's used well.",
    "Every step runs on CoinGecko on-chain data. The megafilter and new pools find the movers, 5-minute candles detect the move, trades and liquidity events rebuild it, holders and top traders show who was behind it, and the token price checks a swap quote. About 25 calls per case, each listed with its status and latency.",
    "See the calls of a case",
    `${CASE}#read-sources`,
  ],
  [
    "Execution",
    "It works end to end, and a judge can run it from the README.",
    "It runs around the clock with nobody at the controls: new pools every minute, the radar every 2 minutes, screening every 5 minutes, investigations on its own and a self-check of every data source every 10 minutes (live table above). The README runs it with one key, and the tests run in CI on every push.",
    "README setup",
    `${GH}#setup`,
  ],
  [
    "Solana integration",
    "Meaningful use of Solana: onchain data, wallets, payments, programs, Actions or Blinks.",
    "PHASESHIFT reads the mint account for mint and freeze authority and Token-2022 extensions, confirms trades by transaction and traces the biggest wallets to whoever funded them. The Trade Guard is also a Solana Action, and a trader can record the verdict on-chain as an SPL Memo signed with their own wallet.",
    "Open the Blink",
    "/blink",
  ],
  [
    "Design and demo",
    "Clear UX and a clear 3-minute story.",
    "The home page says in one line what it does and shows three steps. Every case opens with the answer, then the move in three numbers, then each check as a plain question, and every number opens its source. The 3-minute demo follows one real case from the spike to the decision.",
    "Watch the 3-minute demo",
    "https://x.com/bryantheden/status/2130345427568668976",
  ],
  [
    "AI Agents track",
    "This track's lens: does it act reliably on its own, and are its answers grounded in data?",
    "The live table above is this server's own state: it finds, screens and investigates moves without being asked. Each explanation is tested against the data and can be ruled out, and the guard never answers without reading the mint on-chain.",
    "Browse the case feed",
    "/cases",
  ],
];

const LIMITS = [
  "The live site stores its cases in Upstash Redis, so they survive restarts and redeploys. A self-hosted copy without Redis keeps them in memory until it restarts; the published cases in the repository always load.",
  "Live prices stream only while a page is open and stop for the day at a response ceiling, because each WebSocket update costs API credit.",
  "CoinGecko's top_holders and top_traders are beta endpoints; a holder who sold everything no longer appears among top holders.",
  "The Blink works in any Blink client and on /blink; it unfolds inside X only after registration in Dialect's registry.",
  "PHASESHIFT does not trade, hold keys or move funds. Findings describe what the data supports; they are not financial advice.",
];

const ext = (href: string) => (href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {});

export default function JudgesPage() {
  const exToken = liveExamples(1)[0].token;
  return (
    <div className="shell">
      <div className="top">
        <div className="mark">
          <b>
            PHASE<i>/</i>SHIFT
          </b>
          <span>For judges</span>
        </div>
        <nav className="nav">
          <a href="/">Investigate</a>
          <a href="/radar">Radar</a>
          <a href="/cases">Case feed</a>
          <a href="/mcp">For agents (MCP)</a>
          <a href="/blink">Blink</a>
          <a href="/judges" aria-current="page">
            For judges
          </a>
        </nav>
      </div>

      <section className="doc">
        <h1>The brief, line by line, and live proof that the agent runs on its own.</h1>
        <p className="lede">
          PHASESHIFT is an entry to the CoinGecko × Superteam Long Tail Hackathon 2026, AI Agents track: an agent for traders and trading bots on Solana. When a long-tail pool moves sharply it works out what the evidence says about why: it rebuilds the move from
          block-timestamped trades and liquidity events, traces who funded the biggest wallets behind it, tests eight competing explanations and ends with one decision a bot can act on, allow,
          review or block. Around the clock it also watches new launches, screens movers and investigates the strongest one on its own.
        </p>
      </section>

      <section className="doc">
        <h2>Live proof from this server</h2>
        <LiveProof />
      </section>

      <section className="doc">
        <h2>Three minutes on the site</h2>
        <ol className="steps">
          <li>
            <a href="/">Home</a>: the <b>Ready to analyse</b> box lists the pools the agent screened in the last few minutes, with live prices. Press <b>Analyse</b> on the top one, or{" "}
            the <b>Try it on …, moving now</b> button, which takes the strongest ready pool at that moment.
          </li>
          <li>Watch the stage rail fill in about 10 to 20 seconds, then follow <b>Read a case in 30 seconds</b>: verdict, plain words, explanations, evidence, sources.</li>
          <li>Click any number: the provenance panel shows the exact CoinGecko or Solana call behind it.</li>
          <li>
            <a href="/radar">Radar</a> → <b>Just launched</b>: pools minutes old, checked every minute.
          </li>
          <li>
            <a href="/blink">Blink</a>: check a token with nothing to sign, then optionally record the verdict on Solana with your own wallet.
          </li>
          <li>
            <a href="/mcp">For agents</a>: one URL connects Cursor or any other MCP client; the same check returns allow, review or block.
          </li>
        </ol>
      </section>

      <section className="doc">
        <h2>Judging criteria</h2>
        <p className="dim">Each card quotes the organisers' question, then says what PHASESHIFT does about it and where to check.</p>
        <div className="crit-grid">
          {CRITERIA.map(([c, ask, d, l, h]) => (
            <article className="crit" key={c}>
              <h3>{c}</h3>
              <p className="crit-ask">{ask}</p>
              <p>{d}</p>
              <a className="crit-link" href={h} {...ext(h)}>
                {l} →
              </a>
            </article>
          ))}
        </div>
      </section>

      <section className="doc">
        <h2>What the brief asks to submit</h2>
        <div className="scroll-x">
          <table className="table judges-table">
            <thead>
              <tr>
                <th>Item</th>
                <th>State</th>
                <th>Where</th>
              </tr>
            </thead>
            <tbody>
              {SUBMIT.map(([item, state, note, h]) => (
                <tr key={item}>
                  <td>
                    <b>{item}</b>
                  </td>
                  <td className="mono">{state}</td>
                  <td>
                    <a href={h} {...ext(h)}>
                      {note}
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <h2>Eligibility and prize rules</h2>
        <div className="scroll-x">
          <table className="table judges-table">
            <tbody>
              {RULES.map(([rule, how, h]) => (
                <tr key={rule}>
                  <td>
                    <b>{rule}</b>
                  </td>
                  <td>
                    <a href={h} {...ext(h)}>
                      {how}
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="doc">
        <h2>Run it yourself</h2>
        <p className="dim small">Against this live site, no key needed (Node.js 20):</p>
        <div className="copyblock">
          <pre>
            <code>{`npx tsx examples/pre-trade-guard.ts ${exToken}
npx tsx examples/new-pool-scout.ts
bash examples/mcp-check.sh ${exToken}`}</code>
          </pre>
        </div>
        <p className="dim small">
          Your own copy: clone the repository, put a CoinGecko key on the Analyst plan in <code>.env</code> (copied from <code>.env.example</code>), <code>npm install</code>, <code>npm run dev</code>. Details in the{" "}
          <a href={`${GH}#setup`} target="_blank" rel="noreferrer">
            README
          </a>
          .
        </p>
      </section>

      <section className="doc">
        <h2>Known limits</h2>
        <ul className="flag-list">
          {LIMITS.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </section>

      <footer className="attr">
        <span>
          On-chain market data:{" "}
          <a href={ATTRIBUTION_URL} target="_blank" rel="noreferrer">
            {ATTRIBUTION_TEXT}
          </a>{" "}
          · on-chain checks via Solana JSON-RPC
        </span>
        <span>Findings describe what the data supports. Not financial advice.</span>
      </footer>
    </div>
  );
}
