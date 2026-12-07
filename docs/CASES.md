# Cases from live data

Every case here was produced by the production deployment with the hackathon CoinGecko Analyst key and the public Solana RPC. The full report, with every source call and its retrieval time, is committed under [`docs/cases/`](cases/). The numbers below are copied from that file. Nothing was re-run or edited after the fact.

## PS-MXDF0MI4SV0 · CALLOOOR on PumpSwap

| | |
|---|---|
| Live case page | https://phaseshift-2wnj.onrender.com/case/PS-MXDF0MI4SV0 |
| Report file | [`docs/cases/PS-MXDF0MI4SV0.json`](cases/PS-MXDF0MI4SV0.json), SHA-256 `b319c72cacc6c293dd0e5ea34a4d0e90e760cbfcb129748d1052841fad073c62` |
| Pool | `GoqQzeAvbNJgNskyxZi15GfR26xGce6dCSjXZxKYqJsJ` (PumpSwap, about $19,000 liquidity) |
| Token | `A48KeWUuiDSdRQBqAFssgyYATDuBv7cer54V2JSDpump` |
| Run | 2026-12-07 15:18:07 to 15:18:30 UTC, 23 source calls, stopped because the evidence was sufficient |
| Event window | 2026-12-04 02:35 to 19:20 UTC |

**What moved.** One 5-minute candle on 2026-12-04 returned +57.0%, a robust z-score of 26.8 against the pool's previous 96 candles. Over the whole window the pool rose 35.5%.

**What the evidence says.**

| Explanation | Status | Why | Under thresholds ×0.75 / ×1.25 |
|---|---|---|---|
| Inflated activity | SUPPORTED | 81.5% of window volume came from 125 wallets that bought and sold the same amount | stable |
| Broad participation | SUPPORTED | 159 distinct buyers; holders 919 → 946 (+2.9%) | borderline (INCONCLUSIVE at ×0.75) |
| Liquidity injection | CONTRADICTED | 0.0% of pre-event liquidity was added; the pool-curve replay gives the same move with or without the LP changes (1.00×) | stable |
| Concentrated wallet flow | CONTRADICTED | top 3 buyers made 37.8% of buy volume, spread over 159 wallets | borderline |
| Insider or early-holder exit | CONTRADICTED | the developer wallet did not trade or move liquidity in the window | borderline |
| Market-wide move | CONTRADICTED | SOL / USDC fell 7.44% over the same window while the pool rose 35.5% | stable |
| Coordinated actors | INSUFFICIENT DATA | 24.8% of buy volume landed in blocks shared by 2+ wallets (41 blocks), weak on its own; only 1 of the 4 largest buyers could be traced to a first funder | borderline (SUPPORTED at ×0.75) |
| Single-venue dislocation | INSUFFICIENT DATA | the token's other pools are launchpad curves with no candles in the window | stable |

**Trade Guard: CAUTION**, because inflated activity is supported. A bot calling `/api/guard` or the MCP tool `phaseshift_trade_guard` for this token would get `review`, not `allow`.

**How to read it.** The rise was not driven by new liquidity or by SOL, and most of the volume in the window was wallets trading back and forth. Volume and buyer counts for this pool overstate real demand. That is what the data supports. It does not establish who controlled those wallets.

**Checks on the data itself.**
- Block timestamps of the two largest buys, read independently from Solana RPC, agree with CoinGecko within 2 seconds.
- Mint and freeze authority flags agree between CoinGecko token info and the on-chain mint account.
- 79% of 5-minute intervals in the lookback are empty. For a pool this small that usually means no trades, and the report says so instead of filling the gaps.
- One call returned 404: the token lookup on an address that is a pool. The pool lookup that followed resolved it.

## Bugs this case found

The first live runs of this pool exposed four problems that synthetic tests had not. Each is fixed, covered by a test, and visible in the commit history.

1. The SOL benchmark was the SOL pool with the largest reserve, which had no candles in the window. It is now SOL priced in USDC or USDT, chosen by 24-hour volume, with a fallback.
2. The second venue for the cross-pool check was a graduated launchpad curve with no trading. Candidates now need recent volume, and up to two are tried.
3. Mainnet now carries version 1 transactions. Requests asked for version 0 at most, so block-time checks failed with RPC error -32015. The report also said "0 of 2 agree" when it should have said the lookups failed. Both are fixed.
4. A slow public RPC (14 s for one wallet history) used up the time budget before the explanations were tested. Wallet tracing now stops early and records how far it got, so the eight tests always run.
