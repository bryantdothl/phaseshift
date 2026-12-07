# Contributing to PHASESHIFT

PHASESHIFT is open source under the MIT license. It was built for the CoinGecko × Superteam Long Tail Hackathon (December 2026, AI Agents track); issues and pull requests are welcome during and after judging.

## Ground rules

1. **No invented data.** Every number the agent shows must come from a recorded source call (CoinGecko or Solana RPC) or be computed from one, with the method written down. The evidence store rejects observations without a source; keep it that way.
2. **No keys in the repository.** Keys live in `.env.local` or the host's environment only. `.env.example` keeps every secret empty.
3. **Say what the data supports, not more.** A finding that cannot be tested is reported as "could not be tested", not guessed.
4. **Attribution.** Anything that displays CoinGecko data keeps the "Powered by CoinGecko API" link next to it (on-chain section of CoinGecko's attribution guide).

## Development

```bash
npm install
cp .env.example .env.local   # COINGECKO_API_KEY on the Analyst plan or above
npm run dev                  # http://localhost:3000
npm test                     # unit and integration tests, no network
npm run typecheck
npm run build
```

Tests run against fake data sources (`tests/agent.test.ts` shows the pattern), so they need no key and no network. A change to detection, hypotheses or the Trade Guard needs a test that shows the new behaviour, including the case where the data is missing.

## Where things live

| Path | What it is |
|---|---|
| `src/engine/` | the agent: detection, timeline, forensics, hypotheses, Trade Guard, radar rows, follow-up; no network code |
| `src/lib/coingecko/`, `src/lib/solana/` | data sources; every call is recorded with endpoint, status and latency |
| `src/lib/server/` | runs, archive, scheduler, radar refresh, MCP, Solana Actions |
| `src/app/` | pages and API routes |
| `docs/` | methodology, architecture, tutorial, endpoint checks, published cases |

## Reporting a wrong case

If a case states something the data does not support, open an issue with the **Dispute a case** form and include the case link. The case's call log and fingerprint let anyone re-run it.
