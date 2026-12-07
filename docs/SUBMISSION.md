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
Context: /tokens/{token}/info (authorities, developer address, launchpad graduation), /tokens/{token}/holders_chart, /tokens/{token}/top_traders (did early profitable holders do the selling).
Pre-trade: /onchain/simple/networks/solana/token_price checks a swap quote against the live market price and pool depth.

All calls are server-side with the Analyst key; attribution "Data provided by CoinGecko" is shown wherever data appears. Verified live on 2026-12-07: /api/verify returned 11 of 11 checks OK, including every Analyst-only endpoint used.
```

### 7. How does your project use Solana? (required)
```
Everything PHASESHIFT investigates is Solana activity: Solana pools, wallets and transactions. On top of CoinGecko's Solana data it reads the chain directly through Solana JSON-RPC:

getAccountInfo on the token mint reads mint and freeze authority and decodes Token-2022 extensions (permanent delegate, frozen default state, pause, transfer fee, transfer hook). A permanent delegate or a live mint authority turns the trade decision to block.
getTransaction confirms the key liquidity removal and the largest trade on-chain and checks that the chain's block time matches CoinGecko's timestamp.
getSignaturesForAddress plus getTransaction trace who first funded the wallets that moved the price and when those wallets were created, which exposes sellers that look independent but share a funder.

It is read-only: no wallet connection, signing or fund movement.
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
```
After deploy, add anything observed live (latency, missing fields, rate limits).

### 10. Anything Else? (optional)
```
Brief compliance matrix: https://github.com/bryantdothl/phaseshift/blob/main/docs/BRIEF_COMPLIANCE.md
Methodology and thresholds: https://github.com/bryantdothl/phaseshift/blob/main/docs/METHODOLOGY.md
MCP endpoint for other agents: <url>/api/mcp (5 tools, including phaseshift_fill_check and phaseshift_trade_guard)
Real cases with replay links: https://github.com/bryantdothl/phaseshift/blob/main/docs/CASES.md (after npm run cases)
```

### Confirmation checkbox
Tick only after every line in the checklist below is true.

## Demo video plan (≤ 3:00, real app footage only)

| Time | Scene | Narration (draft) |
|---|---|---|
| 0:00–0:15 | A pool chart with a sharp drop | "A chart shows that a long-tail token fell. It doesn't show why." |
| 0:15–0:30 | PHASESHIFT home | "PHASESHIFT is an agent that investigates the move and tells you what the evidence supports." |
| 0:30–0:55 | Paste a real PumpSwap token, press Investigate; stage rail fills live, call log ticks | "It picks the deepest pool, scores five-minute moves against that pool's own baseline, and chooses what to fetch next." |
| 0:55–1:25 | Event sequence | "Bars are time uncertainty. The LP removal has an exact block time; the drop is a five-minute candle. Same rank means the data can't order them." |
| 1:25–1:55 | Evidence graph, hover a hypothesis; Actors table | "Every observation traces back to a CoinGecko or Solana call. Two of the sellers were funded by the same wallet." |
| 1:55–2:25 | Counterfactual + hypothesis board with STABLE/SENSITIVE | "Replayed through the pool's curve, the same selling would have moved price far less if the liquidity had stayed. Eight explanations compete; here the market-wide story is ruled out." |
| 2:25–2:45 | Terminal: MCP `phaseshift_trade_guard` with a quote → action block | "Other agents call it before they trade and get allow, review or block." |
| 2:45–3:00 | Case feed with autonomous cases, repo URL | "It also runs on a schedule and re-checks tokens with tripwires." |

The demo token and time come from a real run in `docs/CASES.md`; the narration is changed to match what that run shows, including any explanation that turned out INSUFFICIENT DATA.

## Checklist before ticking the box

- [x] Public repo, MIT license, all commits by the owner
- [x] README: setup, `.env.example` without keys, "How CoinGecko API is used", "How Solana is used"
- [x] Attribution "Data provided by CoinGecko" linked to coingecko.com in UI, feed, share cards, reports, API/MCP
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
