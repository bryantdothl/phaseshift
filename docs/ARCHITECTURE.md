# Architecture and agent workflow

## Layers and trust boundaries

```
Browser (Workspace.tsx)              untrusted; never sees any key
   │  POST /api/investigate[?stream=1]   GET /api/cases, /api/cases/{id}[/followup], /api/radar, /api/watchlist, /api/verify
   │  GET /api/stream (SSE live prices)  GET /api/guard, /api/fill-check, /api/status
   │  POST /api/mcp (other agents)       GET|POST /api/actions/* (Solana Actions / Blink), /actions.json
   │  GET /api/cron/scan (optional external trigger, Bearer CRON_SECRET)
Next.js route handlers (server)      input validation, per-client rate limits, NDJSON streaming
   │
lib/server/run.ts                    Budget + adapters from env, SHA-256 fingerprint, case archive
   │
engine/agent.ts                      pure orchestration; talks only to engine/ports.ts interfaces
   ├── engine/quant.ts               robust z, CUSUM, HHI, entropy, returns
   ├── engine/forensics.ts           block sync, round trips, burstiness, follow-on, CP counterfactual, funders
   ├── engine/hypotheses.ts          8 rule-based explanations
   ├── engine/timeline.ts            interval ordering
   ├── engine/evidence.ts            provenance-enforcing store
   ├── engine/guard.ts               Trade Guard verdict (never answers without the on-chain mint read)
   ├── engine/radar.ts               radar rows and flags from a megafilter snapshot
   ├── engine/watchlist.ts           "ready to analyse" screening with the investigation's own detector
   ├── engine/followup.ts            what happened next: price and liquidity now against the case
   ├── lib/coingecko/client.ts       REST, x-cg-pro-api-key header, cursor paging, shape-checked parsing
   ├── lib/solana/rpc.ts             getAccountInfo, getTransaction, getSignaturesForAddress; host-only provenance
   └── lib/solana/memo.ts            unsigned SPL Memo transaction for the Blink, built without an SDK
lib/server/store.ts                  Upstash/Vercel KV REST or in-memory archive
lib/server/mcp.ts                    MCP JSON-RPC (initialize, tools/list, tools/call)
lib/server/notify.ts                 optional Telegram and Discord alerts
lib/server/radar.ts                  megafilter boards every 2 min, new_pools (Just launched) every 60 s
lib/server/watchlist.ts              screens 12 pools every 5 min; feeds the autonomous scan
lib/server/stream.ts                 CoinGecko WebSocket (OnchainSimpleTokenPrice) opened only while a page watches
lib/server/keepwarm.ts               self-ping every 5 min so a free host never sleeps
lib/server/actions.ts                Solana Actions headers and verdict wording
api/cron/scan                        odd ticks: next tripwire (alert on worse verdict); even ticks: discovery
api/tripwire                         set / list tripwires (25 max, 7-day expiry)
```

## Agent state machine

| Stage | Input | Output | On failure |
|---|---|---|---|
| DISCOVER | address, or nothing (autonomous) | token, pool list; with no input a shortlist of 4 movers screened in parallel for candle history and a real anomaly | invalid input / no pools / all recently scanned → stop |
| SCREEN | pools | primary pool (≥ $5k liquidity) | none usable → stop (insufficient data) |
| DETECT | 5m candles (up to `at` in replay) | anomaly, CUSUM onset, window | < 26 candles → stop; no anomaly → stop (evidence sufficient) |
| RECONSTRUCT | window | interval model | n/a |
| INVESTIGATE | window + findings so far | trades, LP events, counterfactual, other venue, SOL benchmark, holders, token info, insider test, funding ancestry, RPC confirmations | each failed source → `data_gap` observation, continue |
| CONNECT | observations | precedes / overlaps / funded_by / provenance edges | n/a |
| HYPOTHESIZE / FALSIFY | findings | 8 statuses + supports/contradicts edges | n/a |
| VALIDATE | calls, observations | quality table | n/a |
| REPORT / REMEMBER | all | report + brief + guard; the server runner compares the case with the archive (evidence-pattern agreement ≥ 75% on decisive explanations, same direction) and archives it | archive unavailable → noted, report still returned |

Planner rules inside INVESTIGATE: counterfactual only when liquidity events and trades exist; second-venue check only if another pool has ≥ $5k liquidity; benchmark only if the token is not SOL; holders only if the window is within 7 days; insider test only when CoinGecko gives a developer address or top traders; funding ancestry for the top 4 wallets on the moving side; RPC timestamp checks for the 2 largest exact-time events.

## Reliability

- `Budget`: 40 calls and 55 s per investigation by default; exhaustion stops the run with a partial report and the reason.
- Timeouts (10 s CoinGecko, 8 s RPC); at most 2 retries on 429/5xx/network errors with backoff, honouring `Retry-After` up to 5 s; 4xx other than 429 is not retried.
- Paging caps: trades 3 × 300, liquidity events 4 × 50. Every page is recorded in the call log.
- Parsers return null on unexpected shapes; the call is then marked failed.
- Parallel calls: once the event window is known, every call that does not depend on another one starts at the same time (liquidity events, the other pool's candles, SOL / USD candles, holders, token info, mint account, top traders), and the four wallet traces and two transaction checks run together. Each step still reads its own result in the original order, so the report is the same as a sequential run, only faster (`tests/agent.test.ts` asserts the run takes under 60% of the sequential time).
- Soft deadline: 15 s of the budget is kept for the explanation tests. If the Solana RPC is slow, wallet tracing and block-time checks are skipped and the report says so; the eight explanations always run.

## Running without a person

- `src/instrumentation.ts` starts every loop when the server boots, with no person and no outside scheduler:

  | Loop | Interval | CoinGecko calls | What it keeps current |
  |---|---|---|---|
  | Just launched | 60 s (`PHASESHIFT_NEWPOOLS_EVERY_SEC`) | 1 (`new_pools`) | newest Solana pools, with first-seen time |
  | Radar boards | 2 min (`PHASESHIFT_RADAR_EVERY_MIN`) | 5 (`megafilter`) | moving now, most volume, new pools |
  | Ready to analyse | 5 min (`PHASESHIFT_WATCHLIST_EVERY_MIN`) | 12 (5-minute OHLCV) | pools the agent can explain now |
  | Event-driven investigation | after each screening, when a ready pool is not yet covered | up to 40 | investigates the strongest uncovered ready pool within about 5 minutes of it turning ready |
  | Timer scan | 15 min, first one 1 min after boot (`PHASESHIFT_SCAN_EVERY_MIN`) | up to 40 | the strongest ready pool or a discovered one, alternating with tripwires |
  | Keep-warm | 30 s after boot, then 5 min (`PHASESHIFT_KEEPWARM_MIN`) | 0 | the free host never sleeps |
  | Self-check | 20 s after boot, then every 10 min | 12 CoinGecko + 1 Solana RPC | every data source the agent depends on, shown on `/judges` and in `/api/status` |
  | Live prices | per tick (about 1 s) while a page is open | WebSocket, 0.1 credit per response | prices on the radar, the ready list and case pages; the socket closes 90 s after the last viewer and stops at `PHASESHIFT_STREAM_DAILY_MAX` |
 `runScan` refuses to start a second scan while one runs or within four minutes of the last, so the in-process schedule and the optional `/api/cron/scan` trigger never double up.
- The in-memory archive and scan state live on `globalThis`, because Next.js bundles the startup hook separately from the routes; both see the same cases.
- `/api/status` reports health and the scan state without calling any data source. The server pings it itself (keep-warm) so a free host does not sleep; the `keepalive` workflow is a best-effort backup on GitHub's schedule. The `deploy` workflow redeploys after CI passes when the `RENDER_DEPLOY_HOOK_URL` secret is set, and waits for it to answer.
- Published cases in `docs/cases/` load when the live archive does not hold them, so case links survive restarts.

## Security

- Keys are read from `process.env` inside `server-only` modules and sent only as headers. Provenance records path and query, never headers; RPC URLs are recorded as host only (a provider key in the URL is never logged).
- Rate limits: 4 investigations per minute per client on `/api/investigate` and on the MCP investigate tool; `/api/verify` once per 30 s; `/api/cron/scan` requires `CRON_SECRET`.
- No LLM in the loop, so token names/descriptions cannot inject instructions; metadata is rendered as text.
- Read-only on Solana: no wallet connection, signing or transactions.
- Security headers (nosniff, frame deny, referrer policy). CI scans the tree and git history for key patterns.

## Interface motion

The UI uses one motion idea, taken from the name: a signal is acquired, then locks. It is CSS only, with no animation library.

- Page to page (`/`, `/cases`, `/case/<id>`): cross-document View Transitions. The old page drifts out of phase and the new one locks in, while the brand mark stays in place. Browsers without View Transitions navigate normally.
- A finished report: panels enter in reading order with a short horizontal offset. One amber scan line sweeps the case header when the data lands. Hypotheses and their status badges settle one after another.
- A RED FLAGS Trade Guard verdict pulses once. Nothing loops except the bar of the stage that is running right now.
- Stage rail: a completed stage fills from the left. Selecting an item in the provenance inspector replays its readout.
- `prefers-reduced-motion: reduce` turns all of this off, view transitions included, and content renders in its final state immediately.

Motion never carries data. Every value is already in the DOM before its animation starts, so screenshots, screen readers and exports read the same content.

