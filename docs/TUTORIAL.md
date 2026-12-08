# PHASESHIFT tutorial

A walk through everything PHASESHIFT does, in the order a first-time user meets it. Every step works on the live site, https://phaseshift-2wnj.onrender.com, with nothing to install. Only step 8 (recording a verdict on Solana) needs a wallet, and only step 10 needs a CoinGecko key.

PHASESHIFT is an entry in the CoinGecko × Superteam Long Tail Hackathon (December 2026), AI Agents track. It describes what the data supports; it is not financial advice.

## Contents

1. [Your first investigation](#1-your-first-investigation)
2. [Reading a case in 30 seconds](#2-reading-a-case-in-30-seconds)
3. [Every panel on a case page](#3-every-panel-on-a-case-page)
4. [Let the agent pick: Discover](#4-let-the-agent-pick-discover)
5. [Look back: Past time](#5-look-back-past-time)
6. [Watch the market: Ready to analyse and Radar](#6-watch-the-market-ready-to-analyse-and-radar)
7. [It runs on its own: case feed and scan status](#7-it-runs-on-its-own-case-feed-and-scan-status)
8. [Use it as a Solana Blink](#8-use-it-as-a-solana-blink)
9. [Connect a trading agent or bot](#9-connect-a-trading-agent-or-bot)
10. [Run it yourself](#10-run-it-yourself)
11. [For judges](#11-for-judges)
12. [When something looks wrong](#12-when-something-looks-wrong)

## 1. Your first investigation

1. Open the home page. The newest case the agent opened by itself on a pool that is moving now is already on screen, so you can read a real result before typing anything.
2. In the card **Investigate a token**, press the **Try it on …, moving now** button. It investigates the strongest pool on the Ready to analyse list at that moment, so the coin changes as the market moves (mihao on PumpSwap, the token of the demo case PS-MXDWJFPUSM0, only when no pool is ready yet, for example in the first minutes after the server starts). To use your own, paste a Solana token mint or pool address into the bar at the top and press **Investigate**.
3. Watch the stage rail fill in: DISCOVER, SCREEN, DETECT, RECONSTRUCT, INVESTIGATE, CONNECT, HYPOTHESIZE, FALSIFY, VALIDATE, REPORT, REMEMBER. The line under it shows each source call as it happens.
4. A full investigation takes about 10 to 20 seconds and uses at most 40 source calls. If the same token or pool was investigated in the last 10 minutes, by you, someone else or the agent on its own, that case opens at once with no new API call and a note saying how old it is; **Run a fresh investigation** starts a new one.

What the agent did in that time:

- found the pools of the token and picked the deepest one with at least $5,000 liquidity;
- scored every 5-minute candle against the pool's own history and picked the most unusual move (robust z-score of 4 or more);
- pulled the trades and liquidity events inside that move, the SOL price over the same window, the token's other pools, holder history, the 40 largest holders, lifetime top traders and token info from CoinGecko, plus CoinGecko's Coin Insights from the days of the move as context;
- read the mint account on Solana (mint and freeze authority, Token-2022 extensions), confirmed key transactions on-chain and traced who first funded the four wallets that traded most in the direction of the move;
- tested eight explanations against all of it and turned the result into a Trade Guard verdict.

## 2. Reading a case in 30 seconds

Above every case there is a row called **Read a case in 30 seconds**. Each numbered link jumps to one part:

| Step | What you learn |
|---|---|
| 1 Verdict | the Trade Guard result and what a bot would do |
| 2 In plain words | the answer, the move in three numbers, and every check as a question |
| 3 Explanations | the eight possible causes, each supported, ruled out or untestable |
| 4 Evidence | how each observation connects to its source call and to the explanations |
| 5 Sources | every CoinGecko and Solana call, in order, with its latency |

The verdict box has four possible values:

| Trade Guard | Meaning | A bot calling the guard gets |
|---|---|---|
| RED FLAGS | a live mint or freeze authority, a Token-2022 extension that lets the issuer take, freeze or block tokens, or a liquidity pull together with coordinated or insider selling | `block` |
| CAUTION | at least one risk pattern is supported by the evidence, or an extension changes transfers (fee, hook, pause) | `review` |
| INCOMPLETE | the run stopped early or could not test the risk patterns | `review` |
| NO RED FLAGS FOUND | none of the risk patterns is supported and the on-chain checks passed; not a safety guarantee | `allow` |

When a pool shows no unusual move, the case stops early with the reason "no anomaly", but the mint is still read on-chain first, so the verdict is never given without the authority check.

## 3. Every panel on a case page

| Panel | What it shows | What you can do |
|---|---|---|
| Case header | token, pool, live price, event window, the anomalous candle, the move over the window and the verdict | **copy case link**, **copy note for X** (the move, the verdict, what the data supports and rules out, and the case link, in one post), **reproduce** (re-run the same moment), **set tripwire** (re-check this token on every scan for 7 days and alert only if the verdict gets worse) |
| In plain words | what a bot gets (allow, review or block) and why; how many explanations are supported, ruled out or untestable; the biggest 5-minute candle, the whole-window move and SOL over the same window; then every check as a question ("Did a few wallets do most of the buying?"), what the data shows, and which explanation it pointed to or argued against | click a number or a finding to open its source, click an explanation to jump to it, open the glossary |
| What happened next | the pool's price now against the end of the event window, and liquidity now against when the case was opened | appears once the case is 30 minutes old; it reports movement and does not grade the verdict |
| CoinGecko Coin Insights around the move | CoinGecko's AI-written notes for Solana and, when the token has a coin page, for that coin, from the day before the move to the day it ended, notes written before or during the move first, each marked before, during or after the move | context only: the explanation tests and the verdict never read it |
| Counterfactual replay | the net flow replayed through the pool's constant-product curve with and without the liquidity that was removed or added (a model, labelled as such) | click to see the inputs |
| Event sequence | trades, liquidity events, candles and on-chain confirmations in time order; events whose order cannot be proven share a rank | click a row |
| Evidence relationships | source call → observation → explanation | hover to trace, click a node |
| Competing explanations | the eight explanations with the checks that support or contradict each, and whether the status holds with every threshold moved by ±25% | click an evidence chip |
| Provenance | opens on the detected move; for any selected item: its value, method, the source calls behind it, and event, retrieval and processing times. Stays in view while you scroll | select any number, node or chip |
| Actors | the wallets that moved the price, their role (large buyer or seller, developer) and, for the four with the most volume in the direction of the move, the first funder traced on-chain, with shared funders marked. An empty cell says why: older than the wallet's last 1,000 transactions, no SOL transfer in, or not traced | click a wallet |
| Data quality & limits | each check passed or warned (freshness, candle continuity, CoinGecko against on-chain agreement) and what the run could not see | |
| Agent call log | every call in order: source name, provider, latency, purpose and endpoint | |
| On this case | links to every section of the case and the two export buttons; it stays beside the report with the provenance panel while you scroll | click a section |
| Case memory | earlier cases with the same evidence pattern | open a related case |
| Export | **Export report (Markdown)** and **Export data (JSON + call log)** | download |

### Where each click goes

The same rules hold on every case, for any token.

| You click | What happens |
|---|---|
| A row in the event sequence, an observation in the evidence graph, an evidence chip (O…) | The provenance panel opens on it: value, method, event, retrieval and processing times, the calls behind it, and links to the thing itself |
| A source in the evidence graph (C…) | The page scrolls to that call in the agent call log and highlights it; the provenance panel shows the call |
| An explanation in the evidence graph (H-…) | The page scrolls to that explanation's card and highlights it |
| **Transaction on Solscan** | The trade, liquidity event or confirmed transaction on solscan.io |
| **Wallet on Solscan**, **Funder on Solscan**, a wallet or funder in the Actors table | The account on solscan.io |
| The token address in the case header | The token on solscan.io |
| The pool address in the case header, **Pool on GeckoTerminal**, a pool address on the radar, **chart** in the Ready list | The pool's chart on GeckoTerminal |
| **Endpoint reference (CoinGecko docs)** | The CoinGecko API reference page for the endpoint behind that call |
| **getTransaction reference** and the other Solana RPC links | The Solana RPC reference page for that method |
| **Show in the call log** | The call's row in the agent call log |
| A verdict on the radar or in the Ready list, a case in the case feed | That case page |

Graph nodes also work from the keyboard: Tab to a node, then Enter.

## 4. Let the agent pick: Discover

Press **Discover** (in the top bar or on the **Let the agent pick** card) with an empty address. The agent takes the top four Solana pools on CoinGecko's 1-hour trending list (on-chain megafilter), checks their 5-minute history in parallel, skips pools that are too new or show no move above the threshold (it names them and says why), and investigates the first one that qualifies. It takes about 8 to 15 seconds.

## 5. Look back: Past time

Press **Past time**, pick a UTC date and time, then **Investigate**. The agent uses only data up to that moment and investigates the unusual move nearest to it. **Latest** switches back to live data. Every case also has **reproduce**, which re-runs its own moment.

## 6. Watch the market: Ready to analyse and Radar

**Ready to analyse** sits on the home page and at the top of the radar. It is the agent's own shortlist: every 5 minutes, day and night, it screens the radar's 8 top movers and 4 newest pools against their 5-minute history and keeps the ones with a move in the last 24 hours that stands out (robust z-score of 4 or more). Each row shows that move (for example "5m +34.2% · z 7.1 · 40 min ago"), the live price and an **Analyse** button that starts a full investigation; a pool already investigated also links to its verdict. On the radar page, **Screened but not ready** lists the pools the agent left out and why: quiet, too new for a baseline, or no recent trades. The autonomous scan investigates the strongest ready pool it has not covered in the last 6 hours.


Open **Radar** from the top menu or the link under the start buttons on the home page. Every 2 minutes, around the clock, the server reads CoinGecko's on-chain megafilter for Solana and shows about 100 pools on three tabs:

- **Moving now**: CoinGecko's 1-hour trending rank, pools with at least $20k liquidity and $50k 24h volume;
- **Most volume**: highest 24h volume, at least $50k liquidity;
- **New pools**: created in the last 24 hours, at least $10k liquidity and $20k 24h volume;
- **Just launched**: the newest Solana pools from CoinGecko, read every 60 seconds, newest first, with each pool's age in minutes and when PHASESHIFT first saw it.

Each row shows the price and its change over 5 minutes, 1 hour and 24 hours; volume over 24 hours and 1 hour and how many times the pool turned over; liquidity and how far a $1,000 buy would move the price (constant-product model, before fees); and the last hour's buys against sells. Flags mark what is unusual; hover a flag to read why it is there:

| Flag | Raised when |
|---|---|
| ±X% in 5m | the price moved 10% or more in five minutes |
| Xh old | the pool is under a day old |
| $1k moves X% | a $1,000 buy would move the price 5% or more |
| X% buys 1h | at least 80% of the last hour's trades went one way (20 trades or more) |
| vol X× liquidity | 24h volume is ten times liquidity or more |
| X traders | at least $50k of 24h volume came from fewer than 100 wallets |

While the page is open, prices update live from CoinGecko's WebSocket (a green dot marks a live price and the status line shows the last tick); case pages show the same live price next to the token name. Use the search box, the sort menu and **only pools with flags** to narrow the list. The last column either starts a full investigation (**Investigate**) or shows the verdict of the pool's latest case. The radar shows activity, not quality.

## 7. It runs on its own: case feed and scan status

The server keeps itself current with no person and no outside scheduler: new pools every 60 seconds, radar boards every 2 minutes, the Ready to analyse list every 5 minutes, a self-check of every CoinGecko and Solana endpoint it uses every 10 minutes, and live prices every second while a page is open. Open pages keep up without a reload: the scan status strip rereads the server every 2 seconds, the case feed every 5 seconds, the Ready list and the radar every 5 seconds, and the live table on /judges every second. The strip **AUTONOMOUS SCAN ON** on the home page, the radar and the case feed shows the investigation schedule. A pool that turns ready is investigated within about 5 minutes; on top of that a timer runs every 15 minutes, alternating between discovery (investigate the most unusual new move) and tripwires (re-check tokens someone set a tripwire on). Two investigations are always at least 4 minutes apart, to stay inside the API quota. The **Case feed** lists every case with how it started: by a person, by another agent over MCP, by the schedule, or published in the repository. `GET /api/status` returns the same state as JSON, including the keep-warm pings that stop the free server from sleeping.

## 8. Use it as a Solana Blink

Open **Blink** from the top menu or the link under the start buttons on the home page.

1. Paste a token mint into the Blink card and press **Check before trading**. Nothing is signed; after about 10 to 20 seconds the card shows the token, the verdict, the bot action and the reasons.
2. **Open the evidence** opens the full case page.
3. **Record verdict on Solana** asks your wallet (Phantom, Solflare or Backpack) to sign one transaction with a single SPL Memo instruction: `PHASESHIFT <case> <verdict> <token> <case link>`. You pay the network fee only; no tokens move. After it confirms, the card links to the transaction on Solscan, a public record that you checked before trading.

The same Action works in any Blink client from `solana-action:https://phaseshift-2wnj.onrender.com/api/actions/guard`.

## 9. Connect a trading agent or bot

The **For agents (MCP)** page lists the tools, their arguments, setup lines and a real response, generated from the running server.

**Any MCP client** with remote server support takes the endpoint URL directly, for example Cursor (`.cursor/mcp.json`):

```json
{ "mcpServers": { "phaseshift": { "url": "https://phaseshift-2wnj.onrender.com/api/mcp" } } }
```

Then ask, for example: "Use phaseshift_trade_guard on 4CxjZyMNoF1p6eXHXHv1TWpS2X47CuUmLwtGe18spump and tell me whether a bot should trade it."

Clients that only speak stdio connect through the `mcp-remote` bridge, as shown on the **For agents (MCP)** page.

**Any HTTP client: the pre-trade gate**

```bash
curl -s 'https://phaseshift-2wnj.onrender.com/api/guard?address=<token mint>'
# with a swap quote, also checks the quote against the live market price
curl -s 'https://phaseshift-2wnj.onrender.com/api/guard?address=<token mint>&side=buy&quotePrice=<USD per token>&sizeUsd=250'
```

The answer carries `verdict`, `reasons`, `evidence` and one `action`: `allow`, `review` or `block`. A bot should trade only on `allow`. Three ready-to-run use cases (a bot that only buys on `allow`, a new-pool scout with a daily brief, an agent checking over MCP) are in [`examples/`](../examples/README.md); they run against the live site with no key.

Other endpoints: `POST /api/investigate` (full report, `?stream=1` for stage-by-stage progress), `GET /api/cases/<id>` (`?format=md` for Markdown), `GET /api/cases/<id>/followup`, `GET /api/radar`, `GET /api/fill-check`, `POST /api/tripwire`, `GET /api/status`, `GET /api/verify` (checks every data source the agent uses).

## 10. Run it yourself

Needs Node.js 20 or newer and a CoinGecko key on the Analyst plan or above.

```bash
git clone https://github.com/bryantdothl/phaseshift
cd phaseshift
npm install
cp .env.example .env.local      # put your key in COINGECKO_API_KEY
npm run dev                     # http://localhost:3000
npm test                        # full test suite, no network
curl -s localhost:3000/api/verify   # checks every CoinGecko and Solana endpoint the agent uses, with your key
```

Every other setting has a working default; see the environment section of the [README](../README.md#environment-variables). Deployment to Render or Vercel is in [`DEPLOY.md`](DEPLOY.md).

## 11. For judges

[/judges](https://phaseshift-2wnj.onrender.com/judges) maps every line of the hackathon brief and every judging criterion to the place it can be checked, and shows a table read from this server every second: when each loop last ran (new launches, radar, ready list, autonomous investigation, data-source self-check, keep-warm, live prices) and what it found.

## 12. When something looks wrong

| You see | Why | What to do |
|---|---|---|
| "Too many investigations; wait a minute." | the server allows 4 investigations per minute per connection | wait a minute |
| "COINGECKO_API_KEY is not configured" | the server has no key (only on a self-hosted copy) | set the key and restart |
| stopped: no anomaly | no 5-minute candle stood out against the pool's own history; often a very young or always-volatile pool | the verdict still reflects the on-chain mint check; try Discover or a pool with more history |
| stopped: insufficient data | the pool has too little candle history or no pool with $5,000 liquidity | pick an older or deeper pool |
| INCOMPLETE | the risk patterns could not be tested, or the run hit its time or call budget (usually a slow public Solana RPC) | press **reproduce**, or set `SOLANA_RPC_URL` to a faster provider on a self-hosted copy |
| No "What happened next" panel | the case is less than 30 minutes old, so a comparison would be noise | check back later |
| "Follow-up unavailable" | CoinGecko returned no recent candles or reserve for the pool | check back later |
| Blink: "No Solana wallet found" | the browser has no wallet extension | install Phantom, Solflare or Backpack, or use another Blink client |

Powered by [CoinGecko API](https://www.coingecko.com/en/api/). On-chain checks via Solana JSON-RPC.
