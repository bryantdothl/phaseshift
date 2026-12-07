# CoinGecko endpoint matrix

Facts below are from CoinGecko's reference docs (read 2026-12-07). **Live access status is PENDING** until `GET /api/verify` runs on a deployment with an Analyst key; results will be pasted here.

Deployment check, 2026-12-07, https://phaseshift-2wnj.onrender.com (run from a browser against the live server):

| Route | Result |
|---|---|
| `/`, `/cases` | 200, pages render |
| `GET /api/cases` | 200, `{"store":"memory","cases":[]}` |
| `POST /api/mcp` `initialize`, `tools/list` | 200, protocol 2025-06-18, five tools listed |
| `GET /api/cron/scan` without the secret | 401 `unauthorized`, as intended |
| `GET /api/verify`, `POST /api/investigate` | 503 `COINGECKO_API_KEY is not configured on the server`: expected until the key is set; the CoinGecko columns stay pending until then |

| Endpoint | Plan (docs) | Params used | Pagination / limits | Cache (docs) | Module | Live status |
|---|---|---|---|---|---|---|
| `/onchain/pools/megafilter` | Analyst+ | networks=solana, sort=h1_trending, reserve_in_usd_min=20000, h24_volume_usd_min=50000 | 20/page, page 1 only | not stated | DISCOVER | pending |
| `/onchain/networks/solana/tokens/{t}/pools` | all (pages > 10 need Analyst) | include=dex | 20/page | not stated | DISCOVER, venue, benchmark | pending |
| `/onchain/networks/solana/pools/{p}` | all | n/a | n/a | not stated | DISCOVER | pending |
| `/onchain/networks/solana/pools/{p}/ohlcv/minute` | all; history from Sep 2021 on Analyst+ | aggregate=5, limit=1000/300, before_timestamp (replay) | ≤ 1000 candles, ≤ 6 months per call | not stated | DETECT, venue, benchmark | pending |
| `/onchain/networks/solana/pools/{p}/trades/range` | Analyst+ | from, to (unix), per_page=300, cursor | cursor; window ≤ 30 days | 60 s | INVESTIGATE | pending |
| `/onchain/networks/solana/pools/{p}/liquidity_events` | Analyst+ | per_page=50, cursor | cursor; no time filter; PumpSwap + Meteora DAMM v2 only; from May 2026 | not stated | INVESTIGATE | pending |
| `/onchain/networks/solana/tokens/{t}/holders_chart` | Analyst+ (beta) | days=7 | n/a | 60 s | INVESTIGATE | pending |
| `/onchain/networks/solana/tokens/{t}/info` | not stated | n/a | n/a | not stated | INVESTIGATE | pending |
| `/onchain/simple/networks/solana/token_price/{t}` | all (batches > 1 address need Analyst+) | include_total_reserve_in_usd, include_24hr_vol, include_inactive_source | n/a | cacheless on paid plans | Fill Check | pending |
| `/onchain/networks/solana/tokens/{t}/top_traders` | Analyst+ (beta) | traders=50, sort=total_sell_usd_desc, include_address_label=true | n/a | not stated | INVESTIGATE (insider test) | pending |

Solana JSON-RPC (any provider via `SOLANA_RPC_URL`):

| Method | Params | Module | Live status |
|---|---|---|---|
| `getAccountInfo` | jsonParsed, finalized | mint/freeze authority check | pending |
| `getTransaction` | json / jsonParsed, finalized, maxSupportedTransactionVersion 1 (mainnet now carries version 1 transactions) | block-time cross-check; first-funder lookup | pending |
| `getSignaturesForAddress` | limit 1000, finalized | wallet age and oldest transaction | pending |
