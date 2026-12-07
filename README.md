# PHASESHIFT

**A market forensics agent for Solana long-tail pools.** Give it a token or pool address (or let it find one). It locates the unusual move, rebuilds the sequence from block-timestamped trades and liquidity events, tests five competing explanations against that evidence, and shows the source call behind every number.

Built for the CoinGecko × Superteam **Long Tail** hackathon, **AI Agents** track. Data by CoinGecko API.

---

## The problem

A chart tells you a token dropped 55% in five minutes. It does not tell you whether liquidity providers left first, whether three wallets did all the selling, whether SOL fell at the same time, or whether the move happened on only one venue. Traders and researchers piece that together by hand across explorers and dashboards, and usually stop at the first story that fits.

PHASESHIFT does the investigation and, just as important, says what the data **does not** establish.

## What the agent does

```
DISCOVER → SCREEN → DETECT → RECONSTRUCT → INVESTIGATE → CONNECT → HYPOTHESIZE → FALSIFY → VALIDATE → REPORT
```

1. **Discover / screen** – resolves the input as a token or pool (or picks the pool with the largest 1h move from CoinGecko's megafilter), then selects the deepest pool with at least $5k liquidity.
2. **Detect** – scores 5-minute log returns and volume against each pool's own trailing baseline with robust z-scores (median/MAD), so a thin pool is judged against itself. CUSUM estimates when the shift began.
3. **Reconstruct** – anchors an event window (2h before, 1h after) and orders everything by **time intervals**: a candle covers 5 minutes, a block timestamp is exact. Two events that the data cannot order are shown at the same rank instead of being forced into a sequence.
4. **Investigate** – chooses its next calls from what it has found: trades inside the window, liquidity adds/removes, the token's other pools, a SOL benchmark, holder history, token authorities. It works within a fixed call and time budget and stops early if a source is unavailable.
5. **Connect** – every observation is stored with its basis (`observed` from a source call, `computed` with a recorded formula, or `inferred` by a named rule). Every relationship has an evidence basis; an edge with no basis is refused.
6. **Hypothesize / falsify** – five explanations are tested against the evidence with deterministic rules: *liquidity withdrawal*, *concentrated wallet flow*, *market-wide move*, *single-venue dislocation*, *broad participation*. Each one is marked SUPPORTED, CONTRADICTED, INCONCLUSIVE or INSUFFICIENT DATA, with the checks behind the status and what would change it.
7. **Validate / report** – data-quality checks (freshness, candle continuity, trade coverage, CoinGecko vs on-chain agreement) and a full call log, exportable as JSON.

No language model decides a status. The rules and thresholds are in [`src/engine/hypotheses.ts`](src/engine/hypotheses.ts) and documented in [`docs/METHODOLOGY.md`](docs/METHODOLOGY.md).

### Replay mode

Pass a past UTC time to investigate the move nearest to it (within the last 12 months). Candles are fetched up to that moment, so a past event can be reproduced and checked.

## How CoinGecko API is used

CoinGecko's onchain (GeckoTerminal) data is the investigation's primary evidence. All calls go from the server with the `x-cg-pro-api-key` header; the key never reaches the browser.

| Endpoint | Role in the investigation |
|---|---|
| `/onchain/pools/megafilter?networks=solana` | Autonomous discovery of pools with unusual short-term moves |
| `/onchain/networks/solana/tokens/{token}/pools` | Resolve a token, choose the primary pool, find other venues, find the SOL benchmark pool |
| `/onchain/networks/solana/pools/{pool}` | Resolve a pool address |
| `/onchain/networks/solana/pools/{pool}/ohlcv/minute?aggregate=5` | Baseline, anomaly scoring, CUSUM onset, window returns, cross-pool and benchmark comparison |
| `/onchain/networks/solana/pools/{pool}/trades/range` | Who traded inside the window: wallet concentration (HHI, top-3 share, entropy), exact timestamps of the largest trades |
| `/onchain/networks/solana/pools/{pool}/liquidity_events` | LP adds/removes with block timestamps; whether a removal came before the move (PumpSwap and Meteora DAMM v2) |
| `/onchain/networks/solana/tokens/{token}/holders_chart` | Holder count before and after the window |
| `/onchain/networks/solana/tokens/{token}/info` | GT score, mint/freeze authority flags, holder distribution |

Every value in a report links to the call that produced it (endpoint, HTTP status, retrieval time). The full matrix with plan requirements is in [`docs/ENDPOINTS.md`](docs/ENDPOINTS.md).

## How Solana is used

- **Everything investigated is Solana on-chain activity**: Solana pools, Solana wallets, Solana transactions.
- **Independent on-chain checks via Solana JSON-RPC**:
  - `getAccountInfo` on the token mint reads the mint and freeze authorities directly from the chain and compares them with CoinGecko's flags.
  - `getTransaction` on the key liquidity removal and largest trade confirms they exist, whether they succeeded, and whether the chain's block time agrees with CoinGecko's timestamp (within 2 s).
- No wallet connection, signing or fund movement. PHASESHIFT is read-only.

## Setup

Requirements: Node.js 20+ and a CoinGecko API key on the **Analyst plan or above** (several endpoints above are not available on Demo/Basic).

```bash
git clone https://github.com/bryantdothl/phaseshift
cd phaseshift
npm install
cp .env.example .env      # then put your key in .env — never commit it
npm test                  # 32 unit and end-to-end tests, no network needed
npm run dev               # http://localhost:3000
```

### Environment variables

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `COINGECKO_API_KEY` | yes | – | CoinGecko Pro/Analyst key, server-side only |
| `COINGECKO_API_BASE_URL` | no | `https://pro-api.coingecko.com/api/v3` | API base URL |
| `SOLANA_RPC_URL` | no | `https://api.mainnet-beta.solana.com` | Any Solana JSON-RPC endpoint (e.g. Helius) |
| `PHASESHIFT_MAX_API_CALLS` | no | `30` | Per-investigation call budget (5–60) |
| `PHASESHIFT_MAX_RUNTIME_MS` | no | `55000` | Per-investigation time budget |

### API

```bash
# full report as JSON
curl -X POST localhost:3000/api/investigate -H 'content-type: application/json' \
  -d '{"address":"<token mint or pool>"}'

# replay a past moment (unix seconds)
curl -X POST localhost:3000/api/investigate -H 'content-type: application/json' \
  -d '{"address":"<token or pool>","at":1796000000}'

# stream stage and call progress as NDJSON, then the report
curl -N -X POST 'localhost:3000/api/investigate?stream=1' -H 'content-type: application/json' -d '{}'

# check live access to every endpoint used (statuses only, no secrets)
curl localhost:3000/api/verify
```

## Architecture

```
src/engine/      pure TypeScript, no I/O — agent, quant methods, timeline, evidence store, hypotheses
src/lib/         server-only adapters — CoinGecko client, Solana RPC client, budgeted fetch
src/app/         Next.js app — investigation workspace UI and API routes
tests/           vitest: quant, timeline, evidence invariants, hypotheses, parsers, end-to-end agent runs
```

The engine talks to data sources only through interfaces (`src/engine/ports.ts`), so the whole investigation runs in tests against in-memory fakes. Details: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Limitations

- A SUPPORTED status means the evidence is consistent with an explanation, not that it caused the move.
- Wallets are treated as independent. Common control between addresses is not established.
- Liquidity events are available only for PumpSwap and Meteora DAMM v2 pools on Solana, from May 2026 onward. For other pools the liquidity explanation is reported as INSUFFICIENT DATA.
- Candle-based timing is accurate to 5 minutes; only block timestamps are exact.
- The pre-event reserve is estimated from the current reserve plus net removals and ignores price-driven revaluation.
- Trade retrieval is capped per window; the report flags when the cap is reached.
- Investigation archive (cross-case memory) is not implemented; each report is self-contained and exportable.

## Built during the hackathon

All code in this repository was written from 1 December 2026 onward for this hackathon. No earlier project code is reused. Third-party code is limited to the npm dependencies in `package.json`.

## Attribution

Market and onchain data by [CoinGecko API](https://www.coingecko.com/en/api). On-chain checks via Solana JSON-RPC. PHASESHIFT is not affiliated with or endorsed by CoinGecko or Superteam.

## License

MIT
