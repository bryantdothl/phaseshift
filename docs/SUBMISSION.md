# Submission pack

Form: Superteam Earn, "Long Tail: AI Agents with Coingecko Data" → Submit Now. Deadline 15 Dec 2026, 23:59 UTC (16 Dec, 06:59 WIB). Target: submit on 14 Dec.

Rules from the form itself:
- "Link to Your Submission" must be accessible by everyone, so the live app, not a login-protected page.
- Each track is a separate submission. PHASESHIFT goes only to AI Agents.
- Nothing below may claim more than has run. Lines marked FILL AFTER DEPLOY stay empty until the live check passes.

## Form fields, in form order

### 1. Link to Your Submission (required)
https://phaseshift-2wnj.onrender.com

Live since 2026-12-07 on Render (free plan), with the hackathon Analyst key. `/api/verify` returned 13 of 13 checks OK (2026-12-07 21:07 UTC), and live case PS-MXDF0MI4SV0 is published in the repo. The server pings itself every 5 minutes, so it does not sleep, and keeps itself current around the clock: new Solana pools every 60 seconds, radar boards every 2 minutes, the Ready to analyse list every 5 minutes, a newly ready pool investigated within 5 minutes (plus a 15-minute timer for tripwires), and live prices every second while a page is open.

### 2. Tweet Link (optional, recommended)
FILL AFTER POSTING: the launch post on X that tags @coingecko_api and @superteam and shows a real case.

### 3. Public GitHub repository (required)
```
https://github.com/bryantdothl/phaseshift
```

### 4. Demo video, up to 3 minutes (required)
FILL AFTER RECORDING: YouTube (unlisted is fine), Loom or X link. Check in a private window that it plays without signing in and is ≤ 3:00.

### 5. Project name and one-line pitch (required)
```
PHASESHIFT: an agent that investigates sudden moves in Solana long-tail pools, traces the wallets and liquidity behind them, tests eight competing explanations against CoinGecko and on-chain data, and gives trading bots an allow, review or block decision.
```

### 6. What role does Coingecko API play in your project? (required)
```
CoinGecko's on-chain API is the evidence base. Every investigation starts with it and every number in a report links to the CoinGecko or Solana call that produced it.

Discovery: /onchain/pools/megafilter (Solana, sorted by 1h trending) finds pools with unusual moves when no address is given.
Detection: /pools/{pool}/ohlcv/minute (5-minute candles) gives each pool its own baseline; anomalies are robust z-scores against that baseline, so a thin pool is judged against itself.
Reconstruction: /pools/{pool}/trades/range returns the trades in the event window (up to 900) with block timestamps and wallets, used for wallet concentration, same-block selling and round trips. /pools/{pool}/liquidity_events shows whether liquidity was added or removed before the move (PumpSwap and Meteora DAMM v2).
Comparison: /tokens/{token}/pools for the token's other venues and a SOL / USDC benchmark pool.
Context: /tokens/{token}/info (authorities, developer address, launchpad graduation), /tokens/{token}/holders_chart, /tokens/{token}/top_traders (did early profitable holders do the selling), /tokens/{token}/top_holders (how concentrated supply is, and whether the largest holders moved the price).
Narrative: /insights (Coin Insights) for Solana and, when the token has a CoinGecko coin page, for that coin, from the day before the move to the day it ended, notes written before or during the move first. Each note is marked before, during or after the move and shown next to the evidence; the tests and the verdict never read it.
Pre-trade: /onchain/simple/networks/solana/token_price checks a swap quote against the live market price and pool depth.
Monitoring, around the clock: /onchain/networks/solana/new_pools every 60 seconds (Just launched), the megafilter every 2 minutes on three boards (moving now, most volume, new pools), and 5-minute candles for 12 pools every 5 minutes to build the Ready to analyse list with the same detector the investigation uses; the autonomous scan investigates the strongest ready pool. The agent also checks every data source it depends on 20 seconds after start and every 10 minutes (12 CoinGecko calls and one Solana RPC call).
Live prices: the WebSocket channel OnchainSimpleTokenPrice streams prices (about every second) to the radar, the ready list and case pages, only while someone is watching.

All calls are server-side with the Analyst key; attribution follows the on-chain section of the guide ("Powered by CoinGecko API", linked to coingecko.com/en/api) and sits next to the data in every case. Verified live on 2026-12-07: /api/verify returned 13 of 13 checks OK, including every Analyst-only endpoint used (megafilter, trades/range, liquidity_events, holders_chart, top_traders, top_holders, insights).
```

### 7. How does your project use Solana? (required)
```
Everything PHASESHIFT investigates is Solana activity: Solana pools, wallets and transactions. On top of CoinGecko's Solana data it reads the chain directly through Solana JSON-RPC:

getAccountInfo on the token mint reads mint and freeze authority and decodes Token-2022 extensions (permanent delegate, frozen default state, pause, transfer fee, transfer hook). A permanent delegate or a live mint authority turns the trade decision to block.
getTransaction confirms the key liquidity removal and the largest trade on-chain and checks that the chain's block time matches CoinGecko's timestamp.
getSignaturesForAddress plus getTransaction trace who first funded the four wallets that traded most in the direction of the move and when those wallets were created, which exposes sellers that look independent but share a funder.

The Trade Guard is also a Solana Action (Blink): in any Blink client (one is built into /blink) a trader pastes a mint and gets the verdict, reasons and allow, review or block with nothing to sign. A second button returns an SPL Memo transaction, signed and paid for by the trader's own wallet, that writes the case id, verdict and case link to Solana as a public record that the token was checked before the trade. PHASESHIFT never holds a key and never moves funds.
```

### 8. Team members' X handles (required)
```
@bryantheden
```
Owner: add any teammates; do not leave other names in.

### 9. Any feedback on building with Coingecko API? (optional)
Write only from real experience. Notes collected so far (keep, cut or extend after the live run):
```
trades/range with block timestamps and cursors made exact event reconstruction possible; the 30-day window is plenty.
liquidity_events is the most useful endpoint for rug forensics, but it covers only PumpSwap and Meteora DAMM v2 on Solana and has no time filter, so reaching an older event means paging back from the newest. A from/to filter would help.
The attribution wording lives on the brand site, not in the API docs; a link from the docs would save a step.
Live, every endpoint answered on the Analyst key. Most on-chain calls came back in 100 to 600 ms; top_traders was the slowest at about 1.1 s. That made it practical to fire the independent calls in parallel and finish an investigation in seconds, with the public Solana RPC, not CoinGecko, being the slow part.
Mainnet now carries version 1 transactions; worth a note in any guide that pairs CoinGecko trade data with getTransaction checks.
The WebSocket is fast: on the live site 32 actively traded tokens produced 245 price updates in about 25 seconds. At 0.1 credit per response that adds up quickly, so PHASESHIFT streams only the tokens on screen and closes the socket when nobody is watching; a per-subscription rate or a throttle option would make always-on streaming affordable.
The new_pools docs do not state the sort order, so PHASESHIFT sorts by pool_created_at itself.
```

### 10. Anything Else? (optional)
```
For judges, the brief line by line with the live state of every loop: https://phaseshift-2wnj.onrender.com/judges
Radar, Just launched and Ready to analyse, live 24/7: https://phaseshift-2wnj.onrender.com/radar
Solana Blink with an optional on-chain memo of the verdict: https://phaseshift-2wnj.onrender.com/blink
For agents: https://phaseshift-2wnj.onrender.com/mcp (MCP endpoint /api/mcp, 5 tools, setup for remote MCP clients such as Cursor, stdio clients and plain HTTP, and the allow / review / block contract)
It runs on its own: a newly ready pool is investigated within 5 minutes, a timer adds a scan every 15 minutes, with a live log at https://phaseshift-2wnj.onrender.com/cases and the state of every loop at https://phaseshift-2wnj.onrender.com/api/status
Runnable use cases (no key needed): https://github.com/bryantdothl/phaseshift/blob/main/examples/README.md
Tutorial: https://github.com/bryantdothl/phaseshift/blob/main/docs/TUTORIAL.md
Live case with its full report and call log: https://github.com/bryantdothl/phaseshift/blob/main/docs/CASES.md
Brief compliance matrix: https://github.com/bryantdothl/phaseshift/blob/main/docs/BRIEF_COMPLIANCE.md
Methodology and thresholds: https://github.com/bryantdothl/phaseshift/blob/main/docs/METHODOLOGY.md
```

### Confirmation checkbox
Tick only after every line in the checklist below is true.

## Demo video (3:00, real app footage only)

Made from screenshots of the live site and the GitHub repository taken on 2026-12-07 (23:28 to 23:35 UTC), including one live investigation run for the video: case PS-MXDWJFPUSM0 (24 source calls, stopped: evidence sufficient, Trade Guard CAUTION). Every number said aloud is on screen in that case or on the page shown. English voiceover with captions, 1920 x 1080, exactly 180 seconds. The full report is published at `docs/cases/PS-MXDWJFPUSM0.json` (see `docs/CASES.md`), so `/case/PS-MXDWJFPUSM0` keeps loading after restarts.

| Time | On screen | Narration |
|---|---|---|
| 0:00 | A 5-minute candle chart; one candle jumps, tagged +28.0% in 5 min | "A small Solana pool jumps 28% in 5 minutes. The chart shows it moved. It can't tell you why." |
| 0:08 | Home page: headline, then "allow, review or block" underlined | "PhaseShift is an AI agent built on CoinGecko on-chain data. It works out what the evidence says, and gives a trader or a trading bot one decision: allow, review or block." |
| 0:21 | Ready to analyse: "every 5 min, 24/7", the z-score column, Autonomous scan on | "Every 5 minutes, around the clock, it screens Solana's top movers and newest pools, and keeps the moves that stand out against each pool's own history." |
| 0:32 | Cursor presses "Try it on …, moving now"; the 11-stage rail fills | "One click starts a live investigation. 11 stages run in order, each calling CoinGecko or the Solana chain directly." |
| 0:42 | "24 source calls", Trade Guard CAUTION, ruled out, could not be tested | "Seconds later, after 24 source calls: caution. Coordinated actors is supported by the evidence. 5 explanations are ruled out, and 2 couldn't be tested." |
| 0:54 | In plain words: robust z-score 22.0 explained | "Every number comes in plain words. A robust z score of 22 means this candle sat 22 typical deviations from the pool's usual 5-minute change." |
| 1:05 | CoinGecko Coin Insights (context only), counterfactual replay bars | "CoinGecko Coin Insights add context. A counterfactual replay pushes the same net buying through the pool's curve, and finds it explains only about 10% of the move." |
| 1:17 | Evidence graph and the competing explanations board | "8 competing explanations are tested against the evidence. Each one lists the checks for and against it, and what would change the answer." |
| 1:27 | Actors table, Data quality and limits | "It traces the wallets behind the move on Solana, then reports its own limits: freshness, coverage, and which results sit close to a threshold." |
| 1:37 | Agent call log and the Provenance panel | "Every call is logged in order, with status, latency, the exact endpoint and a docs link. Select any number to see the call behind it." |
| 1:47 | Diagram: CoinGecko on-chain endpoints and Solana JSON-RPC calls feeding the agent and its four outputs | "Under the hood, CoinGecko's on-chain API finds the pool, scores its 5-minute candles, and rebuilds the trades and liquidity events. Solana RPC then confirms the blocks and the mint, and traces who funded the wallets." |
| 2:02 | /radar with LIVE PRICES | "The radar follows about 100 Solana pools. Boards refresh every 2 minutes, new launches every minute, and prices stream live." |
| 2:12 | /cases: USER and AUTONOMOUS cases | "Cases opened by people, by other agents and by PhaseShift on its own land in one feed." |
| 2:19 | /mcp, then /blink: Check before trading, record step | "Other agents call the same check over MCP before they trade. As a Solana Blink, a trader checks a token with nothing to sign, and can record the verdict with their own wallet." |
| 2:31 | /judges: live proof table | "The judges page walks the brief line by line, with live proof that every loop is running right now." |
| 2:39 | GitHub repository, MIT license, README with CI badge | "It's all open source on GitHub under the MIT licence, with tests in CI and a readme covering every CoinGecko and Solana call." |
| 2:49 | End card: live URL, repo, credit, Powered by CoinGecko API | "PhaseShift. Market forensics for the Solana long tail. Built by Bryant for the CoinGecko and Superteam Long Tail Hackathon." |

## Checklist before ticking the box

- [x] Public repo, MIT license, all commits by the owner; About has the live URL and topics (solana, coingecko, ai-agent, mcp, solana-actions, blinks, onchain-analytics, defi, nextjs, typescript)
- [x] README: setup, `.env.example` without keys, "How CoinGecko API is used", "How Solana is used"
- [x] Attribution "Powered by CoinGecko API" linked to coingecko.com/en/api next to each case's data and in UI, feed, share cards, reports, alerts, API/MCP
- [x] CI green: typecheck, tests, build, dependency audit, secret scan
- [x] Deployment live, production URL public (no login): https://phaseshift-2wnj.onrender.com
- [x] `COINGECKO_API_KEY` set in Render (owner pasted it in the Environment tab, 2026-12-07)
- [x] Smoke checks from `scripts/smoke.ts` run against the live URL on 2026-12-07 (22:03 UTC), including one live Trade Guard investigation (CAUTION, 14.7 s): 26 of 27 PASS. The one FAIL is "case archive persistent", which passes once `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are set on Render
- [x] `/api/verify` results recorded in docs/ENDPOINTS.md (13 of 13 OK)
- [ ] Optional: `npm run validate` → docs/VALIDATION.md (detector calibration; needs `COINGECKO_API_KEY` on the owner's own machine, so it is not run from this repository's automation)
- [x] docs/CASES.md committed with live cases PS-MXDF0MI4SV0 (CALLOOOR, used for the README screenshots) and PS-MXDWJFPUSM0 (mihao, the case shown in the demo video), each with its full report in docs/cases/
- [x] 4 screenshots in the README: the live home page and three from case PS-MXDF0MI4SV0 (the listing asks for 2 to 4)
- [ ] Demo video ≤ 3:00, plays signed out (video made, 3:00; upload and paste the link in the form and README)
- [ ] Launch post on X tagging @coingecko_api and @superteam
- [ ] Every form answer re-read against what the live app actually does
