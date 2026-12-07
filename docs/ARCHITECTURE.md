# Architecture and agent workflow

## Layers and trust boundaries

```
Browser (Workspace.tsx)            untrusted; never sees the API key
   │  POST /api/investigate[?stream=1]   GET /api/verify
Next.js route handlers (server)    input validation, per-IP rate limit, NDJSON streaming
   │
lib/server/run.ts                  builds Budget + adapters from env
   │
engine/agent.ts                    pure orchestration; talks only to engine/ports.ts interfaces
   ├── lib/coingecko/client.ts     REST with x-cg-pro-api-key header, zod/shape-checked parsing
   └── lib/solana/rpc.ts           JSON-RPC getAccountInfo / getTransaction; host-only in provenance
```

## Agent state machine

| Stage | Input | Output | On failure |
|---|---|---|---|
| DISCOVER | address or nothing | token, pool list | invalid input / no pools → stop |
| SCREEN | pools | primary pool (≥ $5k liquidity), entities | none usable → stop (insufficient data) |
| DETECT | 5m candles | anomaly, onset, window | < 26 candles → stop; no anomaly → stop (evidence sufficient) |
| RECONSTRUCT | window | interval model | – |
| INVESTIGATE | window, findings so far | trades, LP events, venue, benchmark, holders, authorities, RPC confirmations | each failed source → data_gap observation, continue |
| CONNECT | observations | precedes / overlaps / provenance edges | – |
| HYPOTHESIZE / FALSIFY | findings | 5 statuses + support/contradict edges | – |
| VALIDATE | calls, observations | quality table | – |
| REPORT / REMEMBER | all | report JSON | REMEMBER is skipped (no archive) |

Planner rules inside INVESTIGATE: second-venue comparison runs only if another pool has ≥ $5k liquidity; benchmark runs only if the token is not SOL; holders only if the window is within 7 days; RPC timestamp checks only for observations with exact block times.

## Reliability

- `Budget`: max calls (default 30) and runtime (default 55 s) shared by every request; exhaustion stops the run with `call_budget_exhausted` / `time_budget_exhausted` and a partial report.
- Timeouts (10 s CoinGecko, 8 s RPC), at most 2 retries on 429/5xx/network errors with backoff, honouring `Retry-After` up to 5 s.
- Pagination capped (trades 3 × 300, liquidity events 4 × 50).
- Parsers return null on unexpected shapes; the call is then marked failed, never silently trusted.

## Security

- The key is read from `process.env` inside `server-only` modules and sent only as a header; provenance records the path and query, never headers. The RPC URL is recorded as host only.
- No LLM is in the loop, so token names/descriptions cannot inject instructions. Token metadata is displayed as text only.
- Read-only: no wallet connection, signing or transactions.
- `.env*` is git-ignored; `.env.example` holds placeholders only.
