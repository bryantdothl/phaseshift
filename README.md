# PHASESHIFT

[![ci](https://github.com/bryantdothl/phaseshift/actions/workflows/ci.yml/badge.svg)](https://github.com/bryantdothl/phaseshift/actions/workflows/ci.yml)

**A market forensics agent for Solana long-tail pools.** Give it a token or pool address, or let it scan on its own. It locates the unusual move, rebuilds the sequence from block-timestamped trades and liquidity events, traces who first funded the four wallets that traded most in the direction of the move, replays the flow through the pool's own curve to ask "what if the liquidity had stayed", and tests eight competing explanations against that evidence. Every number links to the call that produced it.

**In plain words:** when a small Solana coin suddenly pumps or dumps, PHASESHIFT looks at who bought and who sold, whether the people who supplied the trading pool took their money out first, whether a handful of connected wallets did most of the trading, and whether the whole market moved at the same time. It then says which of these the data supports and which it rules out, with a link to the data behind every number, and gives a trading bot one answer: allow (go ahead), review (look closer first) or block (stay away).

**Who it is for:** a trader or community moderator looking at a sudden pump or dump in a Solana pool, such as a PumpSwap or Meteora pool, who needs to know, before acting, whether liquidity providers left first, whether a few linked wallets did the selling, whether insiders exited, or whether the whole market moved.

![Home page: what PHASESHIFT does in one line, the three steps, who uses it, and the two ways to start (investigate a token or let the agent pick)](docs/assets/home-latest-case.png)

**Live:** https://phaseshift-2wnj.onrender.com · **Demo video (3 min):** [on X](https://x.com/bryantheden/status/2130345427568668976) · **For judges:** [/judges](https://phaseshift-2wnj.onrender.com/judges) (the brief line by line, with the live state of every loop) · **Radar:** [/radar](https://phaseshift-2wnj.onrender.com/radar) · **Blink:** [/blink](https://phaseshift-2wnj.onrender.com/blink) · **MCP endpoint:** `https://phaseshift-2wnj.onrender.com/api/mcp` · **Tutorial:** [docs/TUTORIAL.md](docs/TUTORIAL.md)

### Hackathon entry

PHASESHIFT is an entry in **[Long Tail](https://superteam.fun/earn/hackathon/long-tail)**, a two-week Solana hackathon by CoinGecko API and Superteam (build window 1 to 15 December 2026, results on 22 December; five tracks, five winners each), in the track **[AI Agents with CoinGecko Data](https://superteam.fun/earn/listing/long-tail-ai-agents-with-coingecko-data/)**. Built from 1 December 2026 for this hackathon, with the complimentary CoinGecko Analyst API access given to registered builders. It is new code, not an existing project and not a Builder Kit recipe with a new skin (see [Built during the hackathon](#built-during-the-hackathon) and [`docs/ORIGINALITY.md`](docs/ORIGINALITY.md)). The submission deadline is 15 December 2026, 23:59 UTC, as given on the Builder Kit start page. Open source under the [MIT license](LICENSE); see [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

The track listing suggests five starting ideas. PHASESHIFT covers three of them in one agent:

| Suggested idea | In PHASESHIFT |
|---|---|
| "Why did it move?" agent | the core: detects the move, rebuilds it from trades and liquidity events, tests eight explanations, writes a short brief with every figure linked to its source, and shows CoinGecko's AI Coin Insights for Solana and the token from the days around the move next to the evidence |
| Price check for agent trades | Fill Check and the Trade Guard: a swap quote compared with CoinGecko's on-chain token price, then allow, review or block, as an MCP tool and an HTTP endpoint |
| New-pool scout | the radar's **New pools** board with flags for thin liquidity and one-sided flow, the mint-authority check on every investigation, and Telegram or Discord alerts for autonomous cases when a channel is configured |

How it answers each judging criterion of the track, with where to check it:

| Criterion | What PHASESHIFT does | Check it |
|---|---|---|
| Usefulness for a specific user | a trader or trading bot asks "why did this Solana pool move, and should I trade it?" and gets allow, review or block with the evidence | home page → **Try it on …, moving now** (the strongest pool on the Ready list at that moment); three runnable use cases in [`examples/`](examples/README.md) |
| CoinGecko data at work | every investigation is built from CoinGecko on-chain endpoints (pools, OHLCV, trades, liquidity events, token info, holders chart, top traders, top holders), with Coin Insights shown as context; the radar and the Ready list run on the megafilter, new pools and the price WebSocket; Fill Check uses the on-chain token price; every number links to the call that produced it | [How CoinGecko API is used](#how-coingecko-api-is-used); the **Agent call log** on any case |
| Execution | live 24/7: new pools every minute, a newly ready pool investigated within 5 minutes, a 2-minute market radar, an automated test suite with CI; runs from this README with one key | [`/api/status`](https://phaseshift-2wnj.onrender.com/api/status); [Setup](#setup) |
| Solana integration | mint and Token-2022 checks, transaction confirmations and wallet funding traced over Solana RPC; a Solana Action/Blink with an optional user-signed SPL Memo that records the verdict on-chain | [How Solana is used](#how-solana-is-used); [/blink](https://phaseshift-2wnj.onrender.com/blink) |
| Design and demo | a home page that says in one line what it does and shows the three steps; every case opens with the answer (allow, review or block), the move in three numbers and each check as a plain question, and every number opens its source | [live home page](https://phaseshift-2wnj.onrender.com); [Tutorial](docs/TUTORIAL.md) |
| Track lens: acts on its own, grounded in data | screens pools and opens investigations without a person, and posts alerts when a Telegram or Discord channel is configured; marks an explanation INSUFFICIENT DATA instead of stating a cause the data cannot support | [case feed](https://phaseshift-2wnj.onrender.com/cases); [`docs/BRIEF_COMPLIANCE.md`](docs/BRIEF_COMPLIANCE.md) |

The same mapping is on the live site at [/judges](https://phaseshift-2wnj.onrender.com/judges), next to a table that reads this server's own state every second: when each loop last ran and what it found. Submission answers are kept in [`docs/SUBMISSION.md`](docs/SUBMISSION.md). PHASESHIFT is not affiliated with or endorsed by CoinGecko or Superteam.

### Review it in six steps

1. Open the [live app](https://phaseshift-2wnj.onrender.com): two buttons start the work (investigate a token, or let the agent pick one) and the **Ready to analyse** box lists the pools the agent screened in the last few minutes. Then open the [Radar](https://phaseshift-2wnj.onrender.com/radar): Solana pools moving right now, refreshed every 2 minutes, with plain flags. Press **Investigate** on any row, or go to the [live app](https://phaseshift-2wnj.onrender.com) and press **Discover**, and watch the eleven stages run. The server keeps itself awake, so it answers right away; a fresh investigation takes about 10 to 20 seconds, and a token investigated in the last 10 minutes opens at once.
2. Click a row in the event sequence, a node in the evidence graph or an evidence chip. The provenance panel shows the CoinGecko or Solana call behind it, with event, retrieval and processing times.
3. Read the competing explanations. Each one lists the checks that support it, the checks that contradict it, and whether its status survives thresholds moved ±25%.
4. Call it as another agent would. No install needed:
   ```bash
   curl -s -X POST https://phaseshift-2wnj.onrender.com/api/mcp -H 'content-type: application/json' \
     -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
   ```
5. Use it as a Solana Blink: open [/blink](https://phaseshift-2wnj.onrender.com/blink), paste a mint into the Blink card and press **Check before trading**. Optionally press **Record verdict on Solana** to sign a memo with your own wallet.
6. Check the claims against the code: [`docs/BRIEF_COMPLIANCE.md`](docs/BRIEF_COMPLIANCE.md) maps each requirement of the brief to the file that implements it and the test that covers it.

Built for the CoinGecko × Superteam **Long Tail** hackathon, **AI Agents** track. Powered by [CoinGecko API](https://www.coingecko.com/en/api/).

---

## What it looks like on live data

The screenshot at the top is the live home page. The three below are from case [PS-MXDF0MI4SV0](docs/CASES.md), a +57% candle in a PumpSwap pool, investigated by the production deployment on 2026-12-07. The full report, with all 23 source calls, is committed at [`docs/cases/PS-MXDF0MI4SV0.json`](docs/cases/PS-MXDF0MI4SV0.json).

The eight explanations, each with the checks for and against it and whether the status holds when thresholds move ±25%:

![Competing explanations for case PS-MXDF0MI4SV0](docs/assets/competing-explanations.png)

Clicking an evidence chip, a timeline row or a graph node opens its provenance: the CoinGecko call that produced it, the event time, the retrieval time and the method:

![Provenance of the round-trip volume figure](docs/assets/provenance.png)

Source calls, observations and explanations as one graph:

![Evidence graph for case PS-MXDF0MI4SV0](docs/assets/evidence-graph.png)

## The problem

A chart tells you a token dropped 55% in five minutes. It does not tell you whether liquidity providers left first, whether three wallets did all the selling, whether SOL fell at the same time, or whether the move happened on only one venue. Traders and researchers piece that together by hand across explorers and dashboards, and usually stop at the first story that fits.

PHASESHIFT does the investigation and, just as important, says what the data **does not** establish.

## What the agent does

```
DISCOVER → SCREEN → DETECT → RECONSTRUCT → INVESTIGATE → CONNECT → HYPOTHESIZE → FALSIFY → VALIDATE → REPORT
```

1. **Discover / screen**: resolves the input as a token or pool (or, with no input, shortlists the four pools with the largest 1h move from CoinGecko's megafilter, pulls their 5-minute candles in parallel and takes the first one that has enough history and a move above the robust z threshold; pools it passes over are named in the report with the reason), then selects the deepest pool with at least $5k liquidity.
2. **Detect**: scores 5-minute log returns and volume against each pool's own trailing baseline with robust z-scores (median/MAD), so a thin pool is judged against itself. CUSUM estimates when the shift began.
3. **Reconstruct**: anchors an event window (2h before, 1h after) and orders everything by **time intervals**: a candle covers 5 minutes, a block timestamp is exact. Two events that the data cannot order are shown at the same rank instead of being forced into a sequence.
4. **Investigate**: chooses its next calls from what it has found: trades inside the window, liquidity adds/removes, the token's other pools, a SOL benchmark, holder history, token authorities. It works within a fixed call and time budget and stops early if a source is unavailable.
5. **Connect**: every observation is stored with its basis (`observed` from a source call, `computed` with a recorded formula, or `inferred` by a named rule). Every relationship has an evidence basis; an edge with no basis is refused.
6. **Forensics**: inside the window the agent measures:
   - **block-level synchronization**: share of selling done in blocks shared by several different wallets;
   - **funding ancestry**: for the top wallets on the moving side, Solana RPC finds the account that sent each wallet its first SOL and when it was created; shared funders and freshly created wallets are flagged;
   - **insider exit**: whether CoinGecko's developer address sold or pulled liquidity, and how much of the selling came from the token's lifetime top-profit traders;
   - **atomic exits**: LP removals by wallets that also sold, or in the same block as a sell;
   - **constant-product counterfactual**: the window's net flow replayed through x·y=k twice, with and without the removed liquidity, giving an amplification factor (a labelled model value);
   - **wash-like round trips**, **arrival burstiness** and **follow-on selling** by new wallets after the first large trade.
7. **Hypothesize / falsify / stress-test**: eight explanations are tested with deterministic rules: *liquidity withdrawal*, *concentrated wallet flow*, *coordinated actors*, *insider or early-holder exit*, *market-wide move*, *single-venue dislocation*, *broad participation*, *inflated activity*. Each is SUPPORTED, CONTRADICTED, INCONCLUSIVE or INSUFFICIENT DATA, with the checks behind it and what would change it. Every status is then re-checked with all thresholds moved ±25% on the same evidence and marked STABLE or SENSITIVE, so borderline conclusions are visible. Launch context (minutes since the token left its launchpad bonding curve) is added when CoinGecko reports it.
8. **Validate / report / remember**: data-quality checks, a plain-words panel built only from the case's own measurements (what a bot gets and why, the move in three numbers, every check as a question with the explanation it fed), a SHA-256 fingerprint of the evidence, a permanent case link, Markdown and JSON export, and case memory: each new case is compared with archived ones by its evidence pattern (which explanations were supported or ruled out), so a repeat of a known rug pattern is surfaced with links to the earlier cases.

### Trade Guard: from investigation to decision

Every report ends with a deterministic verdict that a bot can act on: **RED_FLAGS** (on-chain mint/freeze authority live, or a liquidity pull together with coordinated or insider selling), **CAUTION** (one risk pattern supported), **INCOMPLETE** (the risk patterns could not be tested) or **NO_RED_FLAGS_FOUND**. When a pool shows no unusual move, the investigation stops there but still reads the mint on-chain, so the verdict is never given blind: a live authority or a risky Token-2022 extension is still RED_FLAGS, and an unreadable mint is INCOMPLETE. Each verdict lists its reasons and the hypothesis/observation ids behind them. Bots call `GET /api/guard?address=…` or the `phaseshift_trade_guard` MCP tool before swapping; see [`examples/`](examples/). It is not a price prediction or financial advice.

### Fill Check: is this swap quote worse than the market explains?

A trading agent sends the quote it is about to take (side, effective USD price per token, optional size). PHASESHIFT makes one cacheless call to CoinGecko's on-chain token price, which also returns the token's total pool reserve, and computes:

- **adverse**: how much worse the quote is than the market price (paying more on a buy, receiving less on a sell);
- **expected impact**: the average-price impact a constant-product pool of that depth charges for that size (buy V/H, sell V/(H+V), with H = reserve/2);
- **excess** = adverse − expected impact.

Only the excess is judged: BLOCK at 3% or more (configurable), FLAG from half of that, PASS below. NO_MARKET and STALE_MARKET (last trade older than 30 minutes) are reported instead of guessing. Ordinary slippage on a thin pool is not mistaken for a bad quote, and a bad quote on a deep pool is not excused by the pool's size.

```bash
curl 'https://<deployment>/api/fill-check?address=<mint>&side=buy&quotePrice=0.0123&sizeUsd=500'
curl 'https://<deployment>/api/guard?address=<mint>&side=buy&quotePrice=0.0123&sizeUsd=500'   # + full investigation
```

`/api/guard` with a quote combines both checks into `action`: **block** if the Trade Guard finds red flags or the Fill Check blocks, **review** if either is uncertain, otherwise **allow**. The same is available to agents as the `phaseshift_fill_check` and `phaseshift_trade_guard` MCP tools.

### Token-2022 extension forensics

The same on-chain mint read that checks authorities also decodes Token-2022 extensions and says what each can do to a holder: a **permanent delegate** can move or burn anyone's tokens, a **frozen default state**, **paused** or **non-transferable** token blocks selling (all RED_FLAGS); a **transfer fee**, **transfer hook**, pausable config or closable mint changes how transfers behave (CAUTION). Unknown extensions are listed, never dropped. No extra RPC call is needed.

### Autonomous mode and tripwires

**Radar** (`/radar`, `GET /api/radar`): every 2 minutes the server reads CoinGecko's on-chain megafilter for Solana on three boards (1-hour trending, 24h volume, pools under a day old; 5 calls, about 100 pools), and every 60 seconds it reads CoinGecko's `new_pools` for a fourth board, **Just launched**: the newest Solana pools, newest first, with how many minutes old each is and when PHASESHIFT first saw it (1 call a minute). Each pool becomes one line: price change over 5 minutes, 1 hour and 24 hours, volume and turnover, liquidity and the modelled price move of a $1,000 buy, and the last hour's buy and sell count. Flags mark what is unusual (a 10% move in 5 minutes, a pool under a day old, thin liquidity, one-sided flow, volume above ten times liquidity, few distinct traders); each comes with its reason. Rows link to a full investigation or show the verdict of the pool's latest case. The radar shows activity, not quality.

**Ready to analyse** (home page, top of `/radar`, `GET /api/watchlist`): every 5 minutes, around the clock, the agent takes the radar's 8 top movers and 4 newest pools, pulls each pool's 5-minute candles from CoinGecko (12 calls) and screens them with the same detector the investigation uses: enough history for a baseline, and a move in the last 24 hours with a robust z-score of 4 or more against the pool's own past. Ready pools are listed strongest move first, with the move, its z-score and age, live price and an **Analyse** button; the others are listed with the reason they were left out (quiet, too new, no trades). The autonomous scan investigates the strongest ready pool it has not covered in the last 6 hours, so the list and the case feed stay in step.

**Live prices** (`GET /api/stream?tokens=…`, Server-Sent Events): while a radar or case page is open, prices stream from CoinGecko's WebSocket (channel `OnchainSimpleTokenPrice`, updates as fast as about one second for actively traded tokens) and update on screen as they arrive. Every WebSocket response costs 0.1 API credit, so the server streams only the tokens someone is looking at (the top 20 rows of the radar tab on screen, or the case's token; at most 40), drops them 90 seconds after the page closes, closes the socket when nobody is watching and stops for the day at `PHASESHIFT_STREAM_DAILY_MAX` responses (default 30,000). Measured on the live site: about 10 responses a second for 32 actively traded tokens. Without a viewer the radar still refreshes every 2 minutes and the scan still runs every 15.

**Speed.** A token or pool investigated in the last 10 minutes, by anyone or by the agent on its own, opens in under a second from the archive with no new API call, and the page says how old the case is; **Run a fresh investigation** (or `fresh=1` on the API) starts a new one. Because the agent keeps investigating the pools on the Ready list, the pools a visitor is most likely to open are usually already done. A fresh investigation takes about 10 to 20 seconds (measured live on 2026-12-07: 8.6 s for a 23-call case on CALLOOOR; the same token served from the archive took 0.26 s): the CoinGecko calls answer in 0.2 to 1 s each and run in parallel where the data allows, and most of the remaining time is the public Solana RPC tracing wallet funding (up to about 5 s per call). The on-chain timestamp checks run alongside that trace, every RPC call is capped at 5 s (`PHASESHIFT_RPC_TIMEOUT_MS`), and pointing `SOLANA_RPC_URL` at a dedicated provider shortens it further.

PHASESHIFT runs around the clock with no human input. It also checks its own data sources: 20 seconds after start and every 10 minutes it calls every CoinGecko and Solana endpoint it depends on and records the result (`/api/status` → `selfCheck`, and the judges page). Investigations are triggered two ways. When the 5-minute screening finds a ready pool that has not been investigated in the last 6 hours, the agent investigates it straight away. Independently, a timer starts a scan every 15 minutes (`PHASESHIFT_SCAN_EVERY_MIN`), the first a minute after boot, so tripwires are rechecked even when the market is quiet. At least 4 minutes pass between two investigations whatever the trigger, because one investigation uses up to 40 API calls; an investigation every minute would spend the month's Analyst quota in about nine days. Each timer scan alternates between two jobs:
- **discovery**: find the pool with the largest short-term move (skipping pools investigated in the last 6 hours), investigate, archive, and alert when a Telegram or Discord channel is configured;
- **tripwires**: re-investigate the next token someone set a tripwire on (case page → "set tripwire", or `POST /api/tripwire`). The alert fires only when its Trade Guard verdict gets **worse** (or is RED_FLAGS the first time), so quiet tokens stay quiet. Tripwires expire after 7 days; at most 25 at once.

Alerts go to Telegram and/or Discord when configured. All cases, including autonomous ones, appear in the **case feed** at `/cases`, which also shows the scan state: when it last ran, what it found and when it runs next. `GET /api/status` returns the same state as JSON.

How it stays up and current on a free host: Render's free plan sleeps after 15 idle minutes, which would pause the schedule and make the next visitor wait about a minute. The server prevents that itself: 30 seconds after start and then every 5 minutes it requests its own public `/api/status` (`src/lib/server/keepwarm.ts`, `PHASESHIFT_KEEPWARM_MIN`), which reaches it through Render's edge like any visitor; ping count and last result are in `/api/status` under `keepWarm`. A `keepalive` workflow is also scheduled to call `/api/status` every 10 minutes as a backup (no data-source calls, no CoinGecko credits); GitHub runs scheduled workflows on a best-effort basis, so its runs can be late or skipped; the in-process ping is what keeps the server awake. `/api/cron/scan` remains as an optional external trigger with `CRON_SECRET`; a trigger that arrives within four minutes of the last investigation is ignored, so the two never investigate twice. The `deploy` workflow redeploys the server after every push to `main` that passes CI once the `RENDER_DEPLOY_HOOK_URL` repository secret is set (without it the job says so and stops; deploys are then started from the Render dashboard), and waits until `/api/status` answers.

<a id="mcp"></a>

### MCP server: other agents can call PHASESHIFT

`/api/mcp` is a Model Context Protocol endpoint (Streamable HTTP). A trading agent can investigate a token before acting on it:

Any client that supports remote MCP servers takes the endpoint URL directly. Cursor (`.cursor/mcp.json`):

```json
{ "mcpServers": { "phaseshift": { "url": "https://phaseshift-2wnj.onrender.com/api/mcp" } } }
```

Clients that only speak stdio, through the `mcp-remote` bridge:

```json
{ "mcpServers": { "phaseshift": { "command": "npx", "args": ["-y", "mcp-remote", "https://phaseshift-2wnj.onrender.com/api/mcp"] } } }
```

A self-hosted copy works the same way with its own URL.

Tools: `phaseshift_fill_check { address, side, quotePrice, sizeUsd? }`, `phaseshift_trade_guard { address, side?, quotePrice?, sizeUsd? }`, `phaseshift_investigate { address, at? }`, `phaseshift_get_case { id }`, `phaseshift_list_cases`.

### Share cards

Every case link (`/case/PS-…`) has a generated preview image with the token, the move, the guard verdict and the supported explanations, so a case posted on X shows its finding at a glance.

No language model decides a status. The rules and thresholds are in [`src/engine/hypotheses.ts`](src/engine/hypotheses.ts) and documented in [`docs/METHODOLOGY.md`](docs/METHODOLOGY.md).

### Replay mode

Pass a past UTC time to investigate the move nearest to it (within the last 12 months). Candles are fetched up to that moment, so a past event can be reproduced and checked.

## How CoinGecko API is used

CoinGecko's onchain (GeckoTerminal) data is the investigation's primary evidence. All calls go from the server with the `x-cg-pro-api-key` header; the key never reaches the browser.

| Endpoint | Role in the investigation |
|---|---|
| `/onchain/pools/megafilter?networks=solana` | Autonomous discovery of pools with unusual short-term moves |
| `/onchain/networks/solana/tokens/{token}/pools` | Resolve a token, choose the primary pool, find other venues, find the SOL benchmark pool |
| `/onchain/networks/solana/pools/{pool}` | Resolve a pool address |
| `/onchain/networks/solana/pools/{pool}/ohlcv/minute?aggregate=5` | Baseline, anomaly scoring, CUSUM onset, window returns, cross-pool and benchmark comparison |
| `/onchain/networks/solana/pools/{pool}/trades/range` | Who traded inside the window: wallet concentration (HHI, top-3 share, entropy), exact timestamps of the largest trades |
| `/onchain/networks/solana/pools/{pool}/liquidity_events` | LP adds/removes with block timestamps; whether a removal came before the move (PumpSwap and Meteora DAMM v2) |
| `/onchain/networks/solana/tokens/{token}/holders_chart` | Holder count before and after the window |
| `/onchain/networks/solana/tokens/{token}/info` | GT score, mint/freeze authority flags, holder distribution, developer address |
| `/onchain/networks/solana/tokens/{token}/top_traders` | Lifetime top-profit traders, to test whether early holders did the selling |
| `/onchain/networks/solana/new_pools` | Radar **Just launched** board: the newest Solana pools, read every 60 seconds |
| `/onchain/networks/solana/tokens/{token}/top_holders` | The 40 largest current holders: supply concentration (pool accounts excluded) and whether large holders moved the price |
| `/onchain/simple/networks/solana/token_price/{token}` | Fill Check: live market price, total reserve and last trade time for a swap quote |
| `/insights?coin_id=…&from=…&to=…` | CoinGecko's AI-written Coin Insights for Solana, and for the token's own coin page when it has one, in the days around the move. Shown on the case as context for the reader; the explanation tests and the Trade Guard never read it, so the verdict stays deterministic |

Every value in a report links to the call that produced it (endpoint, HTTP status, retrieval time). The full matrix with plan requirements is in [`docs/ENDPOINTS.md`](docs/ENDPOINTS.md).

## How Solana is used

- **Everything investigated is Solana on-chain activity**: Solana pools, Solana wallets, Solana transactions.
- **Independent on-chain checks via Solana JSON-RPC**:
  - `getAccountInfo` on the token mint reads the mint and freeze authorities directly from the chain and compares them with CoinGecko's flags.
  - `getTransaction` on the key liquidity removal and largest trade confirms they exist, whether they succeeded, and whether the chain's block time agrees with CoinGecko's timestamp (within 2 s).
  - `getSignaturesForAddress` + `getTransaction` on the top wallets that moved the price trace their first SOL funder and creation date (one hop, wallets with ≤ 1000 signatures), so linked wallets that look independent can be grouped.
- **Solana Action / Blink** (`/api/actions/guard`, page at [`/blink`](https://phaseshift-2wnj.onrender.com/blink), `actions.json` at the root): a trader pastes a token mint in any Blink client and gets the Trade Guard verdict, the reasons and allow / review / block, with nothing to sign. A second button returns an unsigned **SPL Memo transaction** (`PHASESHIFT <case> <verdict> <token> <case link>`) that the trader's own wallet signs and pays the network fee for, leaving a public, timestamped record that the token was checked before the trade. The transaction is built without an SDK (`src/lib/solana/memo.ts`) and checked against `@solana/web3.js` in `tests/memo.test.ts`: it deserializes, has the wallet as fee payer and only signer, and its signature verifies. Responses follow the Actions spec (CORS, `X-Action-Version`, `X-Blockchain-Ids`, ActionError bodies, action chaining with inline next actions). Try it on [/blink](https://phaseshift-2wnj.onrender.com/blink), which carries its own Blink client (Phantom, Solflare or Backpack for the signing step).
- PHASESHIFT never holds a key, never signs and never moves funds. The only transaction it ever builds is the optional memo above, signed by the user.

## Setup

Requirements: Node.js 20+ and a CoinGecko API key on the **Analyst plan or above** (several endpoints above are not available on Demo/Basic).

```bash
git clone https://github.com/bryantdothl/phaseshift
cd phaseshift
npm install
cp .env.example .env      # then put your key in .env and never commit it
npm test                  # 153 tests in 33 files (unit, adapter, end-to-end), no network needed
npm run validate          # live: calibration on calm vs volatile pools → docs/VALIDATION.md
npm run cases             # live: real investigations for the demo → docs/CASES.md + docs/cases/*.json
npm run smoke -- <url>    # post-deploy check of every public surface (PASS/FAIL table)
npm run dev               # http://localhost:3000
```

### Environment variables

Only one variable is needed: the CoinGecko key. Everything else already has a working default, so leaving it empty does not switch a feature off; set it only to change the behaviour or to add an alert channel.

**Required**

| Variable | What it does |
|---|---|
| `COINGECKO_API_KEY` | CoinGecko key on the Analyst plan or above. Read on the server only; never sent to the browser, logs or reports. |

**Built in, with defaults that already work**

| Variable | Default | What it does |
|---|---|---|
| `COINGECKO_API_BASE_URL` | `https://pro-api.coingecko.com/api/v3` | CoinGecko API base URL |
| `SOLANA_RPC_URL` | `https://api.mainnet-beta.solana.com` | Solana JSON-RPC for mint, transaction and wallet checks and the Blink memo; any provider works (for example Helius) |
| `SOLANA_RPC_FALLBACK_URL` | `https://solana-rpc.publicnode.com` | Second public RPC, asked once when the main one refuses a call (rate limit, 403 or 5xx); the call log names the host that answered. `off` disables it |
| `PHASESHIFT_MAX_API_CALLS` | `40` | Source calls allowed per investigation (5 to 60) |
| `PHASESHIFT_MAX_RUNTIME_MS` | `55000` | Time allowed per investigation |
| `PHASESHIFT_REUSE_MIN` | `10` | A case for the same token or pool younger than this is served at once instead of investigating again (`0` turns it off; `fresh=1` on a request forces a new run) |
| `PHASESHIFT_RPC_TIMEOUT_MS` | `5000` | Per-call Solana RPC timeout; a slow call is recorded as failed instead of holding up the report |
| `PHASESHIFT_SCAN_EVERY_MIN` | `15` | Autonomous scan interval in minutes (10 to 1440) |
| `PHASESHIFT_AUTOSCAN` | `1` | `0` turns the autonomous scan off |
| `PHASESHIFT_RADAR_EVERY_MIN` | `2` | Radar refresh interval in minutes (1 to 60) |
| `PHASESHIFT_NEWPOOLS_EVERY_SEC` | `60` | How often the Just launched board reads CoinGecko's new pools, in seconds (30 to 600) |
| `PHASESHIFT_WATCHLIST_EVERY_MIN` | `5` | How often the Ready to analyse list is re-screened, in minutes (2 to 60; 12 CoinGecko calls each time) |
| `PHASESHIFT_STREAM_DAILY_MAX` | `30000` | Live-price WebSocket responses allowed per UTC day (0.1 credit each); `0` turns live prices off |
| `PHASESHIFT_KEEPWARM_MIN` | `5` | Self-ping interval that keeps a free host awake (0 to 14, `0` = off) |
| `PUBLIC_BASE_URL` | the host's own URL (`RENDER_EXTERNAL_URL` on Render) | Base for case links in alerts, Blinks and the keep-warm ping |

**Add-ons, used when you set them**

| Variable | What it adds |
|---|---|
| `UPSTASH_REDIS_REST_URL` / `_TOKEN` (or Vercel `KV_REST_API_URL` / `_TOKEN`) | Keeps the case archive across restarts. Without it the archive lives in memory and published cases in `docs/cases` always load. |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` | Telegram alert for each autonomous case |
| `DISCORD_WEBHOOK_URL` | Discord alert for each autonomous case (discord.com webhook URLs only) |
| `CRON_SECRET` | Lets an outside scheduler call `/api/cron/scan`; not needed, the server schedules itself |

### API

Examples use a local server. For the live one, replace `localhost:3000` with `phaseshift-2wnj.onrender.com` and `http` with `https`.

```bash
# full report as JSON
curl -X POST localhost:3000/api/investigate -H 'content-type: application/json' \
  -d '{"address":"<token mint or pool>"}'

# replay a past moment (unix seconds)
curl -X POST localhost:3000/api/investigate -H 'content-type: application/json' \
  -d '{"address":"<token or pool>","at":1796000000}'

# stream stage and call progress as NDJSON, then the report
curl -N -X POST 'localhost:3000/api/investigate?stream=1' -H 'content-type: application/json' -d '{}'

# archived case as Markdown
curl 'localhost:3000/api/cases/<case id>?format=md'

# ready to analyse: pools screened in the last few minutes, ready first, with the move behind each
curl 'localhost:3000/api/watchlist'

# radar: the latest market snapshot (moving now, most volume, new pools) with flags and case verdicts
curl 'localhost:3000/api/radar'

# live prices for up to 40 tokens, pushed every second while connected (Server-Sent Events)
curl -N 'localhost:3000/api/stream?tokens=<mint>,<mint>'

# what happened next: price and liquidity now against the values in the case
curl 'localhost:3000/api/cases/<case id>/followup'

# pre-trade guard verdict for bots
curl 'localhost:3000/api/guard?address=<token mint>'

# check live access to every endpoint used (statuses only, no secrets)
curl localhost:3000/api/verify

# server health and autonomous scan state (no data-source calls)
curl localhost:3000/api/status
```

## Deploy

Step-by-step guide: [`docs/DEPLOY.md`](docs/DEPLOY.md).

## Status against the brief

[`docs/BRIEF_COMPLIANCE.md`](docs/BRIEF_COMPLIANCE.md) maps every requirement to VERIFIED / TESTED / IMPLEMENTED / PLANNED / BLOCKED with the file that proves it. VERIFIED means it ran on live data on the production deployment.

## Architecture

How data moves through PHASESHIFT. GitHub draws this diagram from the text below.

```mermaid
flowchart LR
  subgraph Sources
    CG["CoinGecko on-chain API<br/>pools, candles, trades,<br/>liquidity events, holders,<br/>top traders, token info"]
    CI["CoinGecko Coin Insights<br/>(context only)"]
    WS["CoinGecko WebSocket<br/>live prices"]
    RPC["Solana RPC<br/>mint, transactions,<br/>wallet history"]
  end
  subgraph Loops["Running on its own"]
    NP["New pools<br/>every 60 s"]
    RD["Radar<br/>every 2 min"]
    RL["Ready list<br/>every 5 min"]
  end
  subgraph Agent["Investigation"]
    ST["Detect the move<br/>rebuild the timeline<br/>trace funders"]
    HY["Test 8 explanations"]
    TG["Trade Guard<br/>allow / review / block"]
  end
  subgraph Out["Where the answer goes"]
    WEB["Web app and case pages"]
    API["HTTP API and MCP<br/>for bots and agents"]
    BL["Solana Blink<br/>and user-signed memo"]
    AL["Telegram or Discord<br/>alerts, when configured"]
  end
  CG --> NP & RD & RL
  RL -->|"pool turns ready"| ST
  CG --> ST
  RPC --> ST
  CI -.-> WEB
  WS --> WEB
  ST --> HY --> TG
  TG --> WEB & API & BL & AL
```

```
src/engine/      pure TypeScript, no I/O: agent, quant methods, timeline, evidence store, hypotheses
src/lib/         server-only adapters: CoinGecko client, Solana RPC client, budgeted fetch
src/app/         Next.js app: investigation workspace UI and API routes
tests/           vitest: quant, timeline, evidence invariants, hypotheses, parsers, end-to-end agent runs
```

The engine talks to data sources only through interfaces (`src/engine/ports.ts`), so the whole investigation runs in tests against in-memory fakes. Details: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Limitations

- A SUPPORTED status means the evidence is consistent with an explanation, not that it caused the move.
- Funding ancestry is one hop and only for wallets with ≤ 1000 signatures; funding routed through intermediaries or exchanges is not linked. Shared funders and same-block trading suggest, but do not prove, common control.
- The counterfactual is a fee-less constant-product model; for concentrated-liquidity pools it is indicative only.
- "Top-profit traders" come from CoinGecko's beta top_traders endpoint (tokens created after Sep 2023).
- "Largest holders" come from CoinGecko's beta top_holders endpoint and are current holders: a wallet that sold its whole position no longer appears, so that check can miss a full exit.
- Liquidity events are available only for PumpSwap and Meteora DAMM v2 pools on Solana, from May 2026 onward. For other pools the liquidity explanation is reported as INSUFFICIENT DATA.
- Candle-based timing is accurate to 5 minutes; only block timestamps are exact.
- The pre-event reserve is estimated from the current reserve plus net removals and ignores price-driven revaluation.
- Trade retrieval is capped per window; the report flags when the cap is reached.
- Without Redis configured, the case archive lives in server memory and resets on redeploy.

## Built during the hackathon

All code in this repository was written from 1 December 2026 onward for this hackathon. No earlier project code is reused. Third-party code is limited to the npm dependencies in `package.json`.

## Attribution

Every market number PHASESHIFT shows comes from CoinGecko API (the on-chain endpoints, plus Coin Insights as context), so it follows the on-chain section of CoinGecko's [attribution guide](https://brand.coingecko.com/resources/attribution-guide): "Powered by [CoinGecko API](https://www.coingecko.com/en/api/)", placed next to the data (the agent call log of every case) and repeated in the footer, case feed, share cards, Markdown reports, alerts and every API/MCP response. On-chain checks via Solana JSON-RPC. PHASESHIFT is not affiliated with or endorsed by CoinGecko or Superteam.

## Author

Built by Bryant ([github.com/bryantdothl](https://github.com/bryantdothl)) for this hackathon. Bryant is a full-stack developer (TypeScript, Solidity) and the founder of [Flutch](https://flutch.fun), a multichain token launchpad, so new token launches and the thin pools behind them are the market he already builds for. Questions and case disputes: open an issue in this repository.

## License

MIT
