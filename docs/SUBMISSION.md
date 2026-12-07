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
Monitoring, around the clock: /onchain/networks/solana/new_pools every 60 seconds (Just launched), the megafilter every 2 minutes on three boards (moving now, most volume, new pools), and 5-minute candles for 12 pools every 5 minutes to build the Ready to analyse list with the same detector the investigation uses; the autonomous scan investigates the strongest ready pool.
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
For agents: https://phaseshift-2wnj.onrender.com/mcp (MCP endpoint /api/mcp, 5 tools, setup for Claude Code, Cursor and stdio clients, and the allow / review / block contract)
It runs on its own: a newly ready pool is investigated within 5 minutes, a timer adds a scan every 15 minutes, with a live log at https://phaseshift-2wnj.onrender.com/cases and the state of every loop at https://phaseshift-2wnj.onrender.com/api/status
Runnable use cases (no key needed): https://github.com/bryantdothl/phaseshift/blob/main/examples/README.md
Tutorial: https://github.com/bryantdothl/phaseshift/blob/main/docs/TUTORIAL.md
Live case with its full report and call log: https://github.com/bryantdothl/phaseshift/blob/main/docs/CASES.md
Brief compliance matrix: https://github.com/bryantdothl/phaseshift/blob/main/docs/BRIEF_COMPLIANCE.md
Methodology and thresholds: https://github.com/bryantdothl/phaseshift/blob/main/docs/METHODOLOGY.md
```

### Confirmation checkbox
Tick only after every line in the checklist below is true.

## Demo video plan (≤ 3:00, real app footage only)

Built on live case PS-MXDF0MI4SV0 (CALLOOOR on PumpSwap, +57% candle on 2026-12-04). Every number said aloud is on screen in that case; nothing is staged. Record at 1440 px wide, browser zoom 100%, reduced motion off.

| Time | On screen | Narration |
|---|---|---|
| 0:00–0:15 | Home page: headline, the two start buttons and the links under them | "A chart shows that a Solana pool moved. It doesn't tell you why, or whether you should trade it. PHASESHIFT is an AI agent that works that out from CoinGecko on-chain data." |
| 0:15–0:35 | Home: Ready to analyse box with the green live-price dots; then Radar, Just launched tab | "Around the clock it screens Solana's top movers and new launches and keeps the ones it can actually explain. Prices move live, and new pools show up within a minute." |
| 0:35–0:55 | Press **Analyse** on the top ready row (or the **Try it on …, moving now** button); the stage rail fills | "Press Analyse. If the agent already investigated this pool in the last ten minutes the case opens at once; otherwise, in about ten to twenty seconds, it pulls trades, liquidity events, holders and top traders from CoinGecko and checks the mint on Solana." |
| 0:55–1:20 | Case header and the "Read a case in 30 seconds" guide; Trade Guard verdict | "Every case ends with one decision a bot can act on: allow, review or block, with the reasons." Read out the verdict on screen. |
| 1:20–1:45 | Guide step 3: Competing explanations; click an evidence chip; Provenance panel; open **Transaction on Solscan**; in the evidence graph click an explanation, then a source | "It tests eight explanations and keeps the ones the data cannot contradict. Every number opens the exact API call behind it, and the trade itself on Solscan." |
| 1:45–2:00 | Guide step 2: In plain words; What happened next; CoinGecko Coin Insights around the move | "The numbers are explained in plain language. CoinGecko's own Coin Insights from the days of the move sit next to the evidence as context, and it checks what the pool did after the case." |
| 2:00–2:30 | /blink: Check before trading, then Record verdict on Solana, approve in Phantom, Solscan link | "Traders can use it as a Solana Blink, and record the verdict on-chain with their own wallet as proof they checked before trading." |
| 2:30–2:45 | /mcp page, the Claude Code line | "Trading agents call the same check over MCP before they trade." |
| 2:45–3:00 | Case feed with AUTONOMOUS SCAN ON, repo URL | "Nobody presses anything here. When a pool starts moving, it is investigated within five minutes. Powered by CoinGecko API." |

Say only what the screen shows; do not reuse numbers from an earlier case for a live run.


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
- [x] docs/CASES.md committed with live case PS-MXDF0MI4SV0 and its full report; demo case = PS-MXDF0MI4SV0
- [x] 4 screenshots from a real run in the README (required by the listing)
- [ ] Demo video ≤ 3:00, plays signed out
- [ ] Launch post on X tagging @coingecko_api and @superteam
- [ ] Every form answer re-read against what the live app actually does
