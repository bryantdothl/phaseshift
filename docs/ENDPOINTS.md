# CoinGecko endpoint matrix

Facts below are from CoinGecko's reference docs (read 2026-12-07). Live status below comes from `GET /api/verify` on the production deployment with the hackathon Analyst key, 2026-12-07 15:03 UTC, and from the source call logs of live cases.

Deployment check, 2026-12-07, https://phaseshift-2wnj.onrender.com (run from a browser against the live server):

| Route | Result |
|---|---|
| `/`, `/cases` | 200, pages render |
| `GET /api/cases` | 200, `{"store":"memory","cases":[]}` |
| `POST /api/mcp` `initialize`, `tools/list` | 200, protocol 2025-06-18, five tools listed |
| `GET /api/cron/scan` without the secret | 401 `unauthorized`, as intended |
| `GET /api/verify`, `POST /api/investigate` | 503 before the key was set; after it was set (15:03 UTC) `/api/verify` returned 11 of 11 checks OK and a Discover run produced case PS-MXDEHXQUH0O in about 25 s |

| Endpoint | Plan (docs) | Params used | Pagination / limits | Cache (docs) | Module | Live status |
|---|---|---|---|---|---|---|
| `/onchain/pools/megafilter` | Analyst+ | networks=solana, sort=h1_trending, reserve_in_usd_min=20000, h24_volume_usd_min=50000 | 20/page, page 1 only | not stated | DISCOVER | OK 200, 458 ms, 20 pools |
| `/onchain/networks/solana/tokens/{t}/pools` | all (pages > 10 need Analyst) | include=dex | 20/page | not stated | DISCOVER, venue, benchmark | OK 200, 238 ms, 20 pools |
| `/onchain/networks/solana/pools/{p}` | all | n/a | n/a | not stated | DISCOVER | OK 200, 152 ms |
| `/onchain/networks/solana/pools/{p}/ohlcv/minute` | all; history from Sep 2021 on Analyst+ | aggregate=5, limit=1000/300, before_timestamp (replay) | ≤ 1000 candles, ≤ 6 months per call | not stated | DETECT, venue, benchmark | OK 200, 228 ms; before_timestamp used in live cases |
| `/onchain/networks/solana/pools/{p}/trades/range` | Analyst+ | from, to (unix), per_page=300, cursor | cursor; window ≤ 30 days | 60 s | INVESTIGATE | OK 200, 590 ms, 300 trades/page; 3 pages paged by cursor in case PS-MXDEHXQUH0O |
| `/onchain/networks/solana/pools/{p}/liquidity_events` | Analyst+ | per_page=50, cursor | cursor; no time filter; PumpSwap + Meteora DAMM v2 only; from May 2026 | not stated | INVESTIGATE | OK 200, 156 ms (PumpSwap pool) |
| `/onchain/networks/solana/tokens/{t}/holders_chart` | Analyst+ (beta) | days=7 | n/a | 60 s | INVESTIGATE | OK 200, 340 ms, 231 points |
| `/onchain/networks/solana/tokens/{t}/info` | not stated | n/a | n/a | not stated | INVESTIGATE | OK 200, 193 ms |
| `/onchain/simple/networks/solana/token_price/{t}` | all (batches > 1 address need Analyst+) | include_total_reserve_in_usd, include_24hr_vol, include_inactive_source | n/a | cacheless on paid plans | Fill Check | OK 200 via `/api/fill-check` on the live deployment, 2026-12-07 15:29 UTC |
| `/insights` | Analyst+ (since 2026-10-06) | coin_id, from, to, per_page=10 | n/a | 60 s | REPORT context (Coin Insights around the move; not an input to any test) | OK 200, 143 ms, 10 insights in the last 7 days (21:07 UTC); live case on CALLOOOR read `the-callooor` and `solana` |
| `/onchain/networks/solana/tokens/{t}/top_holders` | Analyst+ (beta) | holders=40 (Solana maximum), include_pnl_details=true | n/a | not stated | INVESTIGATE (supply concentration, insider test H-INS-3) | OK 200, 195 ms, 40 holders (18:24 UTC) |
| `/onchain/networks/solana/new_pools` | all | page 1 | 20/page | not stated | Radar, Just launched board (every 60 s) | OK: 20 newest pools on the live radar, refreshed every 60 s (2026-12-08 00:19 UTC) |
| WebSocket `OnchainSimpleTokenPrice` | used with the Analyst key | token addresses on screen, at most 40 | 0.1 credit per response; daily cap `PHASESHIFT_STREAM_DAILY_MAX` | n/a | Live prices on the radar and case pages | OK: connected within seconds of a page opening, 6 tokens subscribed (2026-12-08 00:19 UTC); closes when no page is open |
| `/onchain/networks/solana/tokens/{t}/top_traders` | Analyst+ (beta) | traders=50, sort=total_sell_usd_desc, include_address_label=true | n/a | not stated | INVESTIGATE (insider test) | OK 200, 1098 ms, 50 traders |

Solana JSON-RPC (any provider via `SOLANA_RPC_URL`):

| Method | Params | Module | Live status |
|---|---|---|---|
| `getAccountInfo` | jsonParsed, finalized | mint/freeze authority check | OK, 283 ms |
| `getTransaction` | json / jsonParsed, finalized, maxSupportedTransactionVersion 1 (mainnet now carries version 1 transactions) | block-time cross-check; first-funder lookup | funding lookups OK; block-time lookups failed with error -32015 on version 1 transactions until 5d466cf |
| `getSignaturesForAddress` | limit 1000, finalized | wallet age and oldest transaction | OK in live cases |
