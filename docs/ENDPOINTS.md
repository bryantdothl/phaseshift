# CoinGecko endpoint matrix

Facts below are from CoinGecko's reference docs (read 2026-12-07). **Live access status is PENDING** until `GET /api/verify` runs on a deployment with an Analyst key; results will be pasted here.

| Endpoint | Plan (docs) | Params used | Pagination / limits | Cache (docs) | Module | Live status |
|---|---|---|---|---|---|---|
| `/onchain/pools/megafilter` | Analyst+ | networks=solana, sort=h1_trending, reserve_in_usd_min=20000, h24_volume_usd_min=50000 | 20/page, page 1 only | not stated | DISCOVER | pending |
| `/onchain/networks/solana/tokens/{t}/pools` | all (pages > 10 need Analyst) | include=dex | 20/page | not stated | DISCOVER, venue, benchmark | pending |
| `/onchain/networks/solana/pools/{p}` | all | – | – | not stated | DISCOVER | pending |
| `/onchain/networks/solana/pools/{p}/ohlcv/minute` | all; history from Sep 2021 on Analyst+ | aggregate=5, limit=1000/300, before_timestamp (replay) | ≤ 1000 candles, ≤ 6 months per call | not stated | DETECT, venue, benchmark | pending |
| `/onchain/networks/solana/pools/{p}/trades/range` | Analyst+ | from, to (unix), per_page=300, cursor | cursor; window ≤ 30 days | 60 s | INVESTIGATE | pending |
| `/onchain/networks/solana/pools/{p}/liquidity_events` | Analyst+ | per_page=50, cursor | cursor; no time filter; PumpSwap + Meteora DAMM v2 only; from May 2026 | not stated | INVESTIGATE | pending |
| `/onchain/networks/solana/tokens/{t}/holders_chart` | Analyst+ (beta) | days=7 | – | 60 s | INVESTIGATE | pending |
| `/onchain/networks/solana/tokens/{t}/info` | not stated | – | – | not stated | INVESTIGATE | pending |
| `/onchain/networks/solana/tokens/{t}/top_traders` | Analyst+ (beta) | traders=50, sort=total_sell_usd_desc, include_address_label=true | – | not stated | INVESTIGATE (insider test) | pending |

Solana JSON-RPC (any provider via `SOLANA_RPC_URL`):

| Method | Params | Module | Live status |
|---|---|---|---|
| `getAccountInfo` | jsonParsed, finalized | mint/freeze authority check | pending |
| `getTransaction` | json / jsonParsed, finalized, maxSupportedTransactionVersion 0 | block-time cross-check; first-funder lookup | pending |
| `getSignaturesForAddress` | limit 1000, finalized | wallet age and oldest transaction | pending |
