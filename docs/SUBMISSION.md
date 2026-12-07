# Submission pack

Form: Superteam Earn, "Long Tail: AI Agents with Coingecko Data" → Submit Now. Deadline 15 Dec 2026, 23:59 UTC (16 Dec, 06:59 WIB). Target: submit on 14 Dec.

Rules from the form itself:
- "Link to Your Submission" must be accessible by everyone, so the live app, not a login-protected page.
- Each track is a separate submission. PHASESHIFT goes only to AI Agents.
- Nothing below may claim more than has run. Lines marked FILL AFTER DEPLOY stay empty until the live check passes.

## Form fields, in form order

### 1. Link to Your Submission (required)
https://phaseshift-2wnj.onrender.com

Live since 2026-12-07 on Render (free plan), with the hackathon Analyst key. `/api/verify` returned 11 of 11 checks OK, and live case PS-MXDF0MI4SV0 is published in the repo. The first visit after 15 idle minutes can take about a minute while the free server wakes.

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
Reconstruction: /pools/{pool}/trades/range returns the trades in the event window (up to 900) with block timestamps and wallets, used for wallet concentration, same-block selling and round trips. /pools/{pool}/liquidity_events shows whether liquidity providers left before the drop (PumpSwap and Meteora DAMM v2).
Comparison: /tokens/{token}/pools for the token's other venues and a SOL / USDC benchmark pool.
Context: /tokens/{token}/info (authorities, developer address, launchpad graduation), /tokens/{token}/holders_chart, /tokens/{token}/top_traders (did early profitable holders do the selling), /tokens/{token}/top_holders (how concentrated supply is, and whether the largest holders moved the price).
Pre-trade: /onchain/simple/networks/solana/token_price checks a swap quote against the live market price and pool depth.

All calls are server-side with the Analyst key; attribution follows the on-chain section of the guide ("Powered by CoinGecko API", linked to coingecko.com/en/api) and sits next to the data in every case. Verified live on 2026-12-07: /api/verify returned 11 of 11 checks OK, including every Analyst-only endpoint used.
```

### 7. How does your project use Solana? (required)
```
Everything PHASESHIFT investigates is Solana activity: Solana pools, wallets and transactions. On top of CoinGecko's Solana data it reads the chain directly through Solana JSON-RPC:

getAccountInfo on the token mint reads mint and freeze authority and decodes Token-2022 extensions (permanent delegate, frozen default state, pause, transfer fee, transfer hook). A permanent delegate or a live mint authority turns the trade decision to block.
getTransaction confirms the key liquidity removal and the largest trade on-chain and checks that the chain's block time matches CoinGecko's timestamp.
getSignaturesForAddress plus getTransaction trace who first funded the wallets that moved the price and when those wallets were created, which exposes sellers that look independent but share a funder.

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
```

### 10. Anything Else? (optional)
```
For agents: https://phaseshift-2wnj.onrender.com/mcp (MCP endpoint /api/mcp, 5 tools, setup for Claude Code, Cursor and stdio clients, and the allow / review / block contract)
It runs on its own: the server scans every 15 minutes and keeps itself awake and keeps a live log at https://phaseshift-2wnj.onrender.com/cases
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
| 0:00–0:12 | The home page, which opens on the latest case | "A chart shows that a Solana pool moved. It doesn't tell you why, or whether you should trade it." |
| 0:12–0:30 | Case header: +57% candle, Trade Guard CAUTION, the supported and ruled-out lists | "PHASESHIFT is an agent that investigates the move. Here a PumpSwap pool jumped fifty-seven percent in five minutes." |
| 0:30–0:50 | "In plain words" panel | "It measures every pool against its own history. This candle sat almost twenty-seven typical deviations from normal." |
| 0:50–1:15 | Competing explanations: Inflated activity SUPPORTED, Market-wide move CONTRADICTED | "It tests eight explanations against CoinGecko and on-chain data. Eighty-one percent of the volume was wallets trading back and forth. SOL fell seven percent over the same window, so this was not the market." |
| 1:15–1:35 | Click the 81.5% chip: provenance panel with the trades/range call | "Every number opens the exact call behind it, with its retrieval time." |
| 1:35–1:55 | Evidence graph, hover Inflated activity; counterfactual bars | "Sources, observations and explanations in one graph. Replaying the flow through the pool's curve shows liquidity changes did not amplify this move." |
| 1:55–2:20 | Paste a fresh token, press Investigate, stage rail fills | "Paste any token or pool and it runs live, in seconds, calls in parallel." |
| 2:20–2:45 | /mcp page, then the curl tools/list call returning five tools | "Other agents call it over MCP before they trade and get allow, review or block." |
| 2:45–3:00 | /cases with the autonomous scan line, repo URL | "It also runs on its own every fifteen minutes. Powered by CoinGecko API." |

If a live run in the 1:55 scene shows a different verdict, say what it shows; do not reuse the case numbers for it.

## Checklist before ticking the box

- [x] Public repo, MIT license, all commits by the owner
- [x] README: setup, `.env.example` without keys, "How CoinGecko API is used", "How Solana is used"
- [x] Attribution "Powered by CoinGecko API" linked to coingecko.com/en/api next to each case's data and in UI, feed, share cards, reports, alerts, API/MCP
- [x] CI green: typecheck, tests, build, dependency audit, secret scan
- [x] Deployment live, production URL public (no login): https://phaseshift-2wnj.onrender.com
- [x] `COINGECKO_API_KEY` set in Render (owner pasted it in the Environment tab, 2026-12-07)
- [ ] `npm run smoke -- <url>` all PASS
- [x] `/api/verify` results recorded in docs/ENDPOINTS.md (11 of 11 OK)
- [ ] `npm run validate` → docs/VALIDATION.md committed
- [x] docs/CASES.md committed with live case PS-MXDF0MI4SV0 and its full report; demo case = PS-MXDF0MI4SV0
- [x] 4 screenshots from a real run in the README (required by the listing)
- [ ] Demo video ≤ 3:00, plays signed out
- [ ] Launch post on X tagging @coingecko_api and @superteam
- [ ] Every form answer re-read against what the live app actually does
