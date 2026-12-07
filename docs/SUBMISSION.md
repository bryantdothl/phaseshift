# Submission pack (draft — owner reviews every answer)

Deadline: 15 Dec 2026, 23:59 UTC (16 Dec 06:59 WIB). Track: AI Agents with CoinGecko Data.

## Form answers

**Link to submission:** _deployment URL (pending)_

**Public GitHub repository:** https://github.com/bryantdothl/phaseshift

**Demo video:** _URL (pending, ≤ 3 min, public)_

**Project name and one-line pitch:**
PHASESHIFT — an agent that investigates sudden moves in Solana long-tail pools, rebuilds what happened from block-timestamped trades and liquidity events, and tests competing explanations against the evidence.

**What role does CoinGecko API play?**
It is the evidence base. The agent discovers candidate pools with the onchain megafilter, scores anomalies on 5-minute pool OHLCV, then pulls trades within the event window (trades/range) and liquidity add/remove events (liquidity_events) to measure who moved the price and whether LPs left first. Token pools give a cross-venue comparison and a SOL benchmark; holders_chart and token info add holder change and authority flags. Every number in a report links to the call that produced it. _(Add live verification results here once /api/verify has run.)_

**How does your project use Solana?**
It investigates Solana pools, wallets and transactions only. Beyond CoinGecko's Solana onchain data, it calls Solana JSON-RPC directly: getAccountInfo reads the mint's mint/freeze authorities from chain and compares them with CoinGecko's flags, and getTransaction confirms the key LP removal and largest trade, checking success and that the chain's block time matches CoinGecko's timestamp. It is read-only: no wallet connection or transactions.

**Team members' X handles:** _owner to confirm_

**Feedback on building with CoinGecko API:** _write after live integration, from real experience only_

## Demo video plan (≤ 3:00, real app footage only)

| Time | Scene | Narration (draft) |
|---|---|---|
| 0:00–0:15 | A pool chart with a sharp drop | "A chart shows that a long-tail token fell. It doesn't show why." |
| 0:15–0:30 | PHASESHIFT home | "PHASESHIFT is an agent that investigates the move and tells you what the evidence supports." |
| 0:30–0:55 | Paste a real PumpSwap token, press Investigate; stage rail fills live, call log ticks | "It picks the deepest pool, scores five-minute moves against that pool's own baseline, and chooses what to fetch next." |
| 0:55–1:25 | Event sequence | "Bars are time uncertainty. The LP removal has an exact block time; the drop is a five-minute candle. Same rank means the data can't order them." |
| 1:25–1:55 | Evidence graph, hover a hypothesis | "Every observation traces back to a CoinGecko or Solana call." |
| 1:55–2:25 | Hypothesis board: supported vs contradicted | "Five explanations compete. Here the market-wide story is contradicted: SOL barely moved." |
| 2:25–2:45 | Provenance panel, quality table, RPC agreement, export | "Timestamps are cross-checked on-chain. The whole case exports with its call log." |
| 2:45–3:00 | Repo + URL | "PHASESHIFT: from 'it moved' to what the evidence says." |

The demo token and time must be chosen from a real live run; the narration is adjusted to what that run actually shows.

## Checklist

- [x] Public repo, MIT license
- [x] README: setup, `.env.example` without keys, CoinGecko and Solana sections
- [x] Attribution "Data by CoinGecko API" in UI footer and reports
- [ ] Deployment live with key configured
- [ ] `/api/verify` results recorded in docs/ENDPOINTS.md
- [ ] At least one real investigation reviewed end to end
- [ ] 2–4 screenshots/GIFs from real runs
- [ ] Demo video ≤ 3 min, public link
- [ ] Post on X tagging @coingecko_api and @superteam
- [ ] Owner approves and submits on Superteam Earn
