import RadarBoard, { type RadarPayload } from "./RadarBoard";
import ReadyList from "../ReadyList";
import { watchState } from "@/lib/server/watchlist";
import AutoScan from "../AutoScan";
import { BOARDS, casesByPool, radarFresh } from "@/lib/server/radar";
import { ATTRIBUTION_TEXT, ATTRIBUTION_URL } from "@/lib/attribution";
import { IMPACT_SIZE_USD } from "@/engine/radar";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "PHASESHIFT Radar: Solana pools moving right now",
  description: "A live board of Solana pools by 1-hour trend, 24h volume and age, refreshed every few minutes with plain-language flags. Powered by CoinGecko API.",
};

const FLAGS: { label: string; text: string }[] = [
  { label: "±X% in 5m", text: "The price moved 10% or more in the last five minutes." },
  { label: "Xh old", text: "The pool is less than a day old, so there is little history to judge a move against." },
  { label: "$1k moves X%", text: `Thin liquidity: a $${IMPACT_SIZE_USD.toLocaleString("en-US")} buy would move the price 5% or more. This is a constant-product model before fees, not a quote.` },
  { label: "X% buys 1h", text: "In the last hour at least 80% of trades went one way (20 trades or more)." },
  { label: "vol X× liquidity", text: "24h volume is ten times the pool's liquidity or more: real demand, or the same money going back and forth. An investigation measures round-trip volume." },
  { label: "X traders", text: "At least $50k of 24h volume came from fewer than 100 distinct wallets." },
];

export default async function RadarPage() {
  const st = await radarFresh();
  const initial: RadarPayload = {
    updatedAt: st.updatedAt,
    everyMin: st.everyMin,
    justUpdatedAt: st.justUpdatedAt,
    justEverySec: st.justEverySec,
    refreshes: st.refreshes,
    lastError: st.lastError,
    boards: Object.fromEntries(Object.entries(BOARDS).map(([k, b]) => [k, { title: b.title, about: b.about, rows: st.boards[k as keyof typeof BOARDS] }])) as RadarPayload["boards"],
    cases: await casesByPool(),
  };
  return (
    <div className="shell">
      <div className="top">
        <div className="mark">
          <b>
            PHASE<i>/</i>SHIFT
          </b>
          <span>Radar</span>
        </div>
        <nav className="nav">
          <a href="/">Investigate</a>
          <a href="/radar" aria-current="page">
            Radar
          </a>
          <a href="/cases">Case feed</a>
          <a href="/mcp">For agents (MCP)</a>
          <a href="/blink">Blink</a>
          <a href="/judges">For judges</a>
        </nav>
      </div>

      <section className="doc">
        <h1>Which Solana pools are moving right now, and which ones deserve a closer look.</h1>
        <p className="lede">
          The radar reads CoinGecko&apos;s on-chain megafilter for Solana every 2 minutes and its newest pools every minute, day and night, and turns each pool into one line: price change over 5 minutes, 1 hour and 24 hours,
          volume, liquidity, how far a $1,000 buy would push the price, and which way the last hour&apos;s trades went. Plain flags mark what is unusual. Press <b>Investigate</b> on any row to
          find out why it moved; pools PHASESHIFT already investigated show their Trade Guard verdict instead.
        </p>
        <AutoScan />
      </section>

      <ReadyList initial={{ updatedAt: watchState.updatedAt, everyMin: watchState.everyMin, runs: watchState.runs, lastError: watchState.lastError, items: watchState.items, cases: initial.cases }} />
      <RadarBoard initial={initial} />

      <section className="doc">
        <h2>How to read a row</h2>
        <div className="glossary-grid">
          <div>
            <b>Price and change</b>
            <p>Last traded price in USD and its change over 5 minutes, 1 hour and 24 hours, from CoinGecko&apos;s pool data.</p>
          </div>
          <div>
            <b>Volume</b>
            <p>USD traded in the pool over 24 hours and 1 hour. &quot;× liq&quot; is 24h volume divided by liquidity: how many times the pool turned over in a day.</p>
          </div>
          <div>
            <b>Liquidity</b>
            <p>USD value held in the pool. Below it, the estimated price move of a $1,000 buy on a constant-product pool (model, before fees). Smaller pools move more on the same trade.</p>
          </div>
          <div>
            <b>Last hour flow</b>
            <p>Buy trades against sell trades in the last hour. The amber part of the bar is the buy share.</p>
          </div>
          <div>
            <b>PHASESHIFT</b>
            <p>Either a button that starts a full investigation (about 10 to 20 seconds), or the verdict of the latest case for that pool: no red flags, caution, red flags or incomplete.</p>
          </div>
          <div>
            <b>Rank</b>
            <p>The order CoinGecko returns for the board you picked. Use the sort menu to reorder by move, volume, liquidity or number of flags.</p>
          </div>
        </div>
        <h2>Flags</h2>
        <ul className="flag-list">
          {FLAGS.map((f) => (
            <li key={f.label}>
              <span className="rd-flag mono">{f.label}</span> {f.text}
            </li>
          ))}
        </ul>
        <p className="dim small">
          The radar shows activity, not quality: a pool with no flags is not a recommendation and a flagged one is not proven bad. The full investigation tests eight explanations against
          trades, liquidity events, wallets and on-chain checks before saying anything about a move. Not financial advice.
        </p>
      </section>

      <footer className="attr">
        <span>
          On-chain market data:{" "}
          <a href={ATTRIBUTION_URL} target="_blank" rel="noreferrer">
            {ATTRIBUTION_TEXT}
          </a>{" "}
          · megafilter, refreshed every {st.everyMin} min
        </span>
        <span>Findings describe what the data supports. Not financial advice.</span>
      </footer>
    </div>
  );
}
