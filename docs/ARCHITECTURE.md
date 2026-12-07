# Architecture and agent workflow

## Layers and trust boundaries

```
Browser (Workspace.tsx)              untrusted; never sees any key
   │  POST /api/investigate[?stream=1]   GET /api/cases, /api/cases/{id}, /api/verify
   │  POST /api/mcp (other agents)       GET /api/cron/scan (scheduler, Bearer CRON_SECRET)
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
   ├── lib/coingecko/client.ts       REST, x-cg-pro-api-key header, cursor paging, shape-checked parsing
   └── lib/solana/rpc.ts             getAccountInfo, getTransaction, getSignaturesForAddress; host-only provenance
lib/server/store.ts                  Upstash/Vercel KV REST or in-memory archive
lib/server/mcp.ts                    MCP JSON-RPC (initialize, tools/list, tools/call)
lib/server/notify.ts                 optional Telegram and Discord alerts
api/cron/scan                        odd ticks: next tripwire (alert on worse verdict); even ticks: discovery
api/tripwire                         set / list tripwires (25 max, 7-day expiry)
```

## Agent state machine

| Stage | Input | Output | On failure |
|---|---|---|---|
| DISCOVER | address, or nothing (autonomous) | token, pool list | invalid input / no pools / all recently scanned → stop |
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

