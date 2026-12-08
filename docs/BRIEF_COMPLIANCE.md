# Brief compliance matrix

Maps every requirement of the PHASESHIFT execution brief to its state and the evidence in this repository. States: **TESTED** (implemented, covered by automated tests on synthetic inputs), **IMPLEMENTED** (code exists, no dedicated test), **VERIFIED** (confirmed on live CoinGecko/Solana data), **PLANNED**, **BLOCKED**, **DECIDED** (scope change approved by the owner).

Live verification ran on 2026-12-07 against https://phaseshift-2wnj.onrender.com with the hackathon Analyst key: `/api/verify` 13 of 13 OK at 21:07 UTC (11 of 11 at 15:03 UTC, 12 of 12 after top_holders was added at 18:24 UTC, 13 of 13 after Coin Insights was added), Fill Check against `token_price` OK, and live case PS-MXDF0MI4SV0 published with its full call log (`docs/CASES.md`). Re-checked 2026-12-08 00:19 UTC: `/api/verify` 13 of 13 OK; 11 of 11 pages and APIs answer 200; 10 autonomous scans in the first hour after the last deploy, with no error. Re-checked 2026-12-08 07:50 UTC after the last deploy: `/api/verify` 13 of 13 OK, every loop on `/judges` inside its interval (self-check now every 10 minutes), 57 internal links answer 200, 153 tests pass in CI; example calls on /mcp, /blink and /judges use the pools ready right now. Rows below are marked VERIFIED only where a live run exercised them.

## Official requirements (brief part 2, 23)

| Requirement | State | Evidence |
|---|---|---|
| Track: AI Agents with CoinGecko Data | DECIDED | README header |
| CoinGecko API as core dependency | VERIFIED | every CoinGecko endpoint in the README table, plus the price WebSocket, has answered on the live deployment; `/api/verify` 13 of 13 OK again on 2026-12-08 00:19 UTC; results in `docs/ENDPOINTS.md` |
| Meaningful Solana integration | VERIFIED | getAccountInfo, getTransaction and getSignaturesForAddress used in live case PS-MXDF0MI4SV0; block times agree with CoinGecko within 2 s. Trade Guard as a Solana Action/Blink (`/api/actions/guard`, `/blink`, `actions.json`) with an optional user-signed SPL Memo that records the verdict on-chain (`tests/memo.test.ts`, `tests/actions.test.ts`) |
| Public GitHub repo, MIT | VERIFIED | github.com/bryantdothl/phaseshift |
| README with setup, `.env.example` without keys, CoinGecko + Solana sections | IMPLEMENTED | `README.md`, `.env.example` |
| Attribution wherever data is shown | VERIFIED | On-chain wording from the attribution guide: "Powered by CoinGecko API" linked to coingecko.com/en/api, next to the call log of every case, plus footer, feed, share card, Markdown, alerts, API/MCP; `npm run smoke` checks the page |
| No committed keys | TESTED | CI secret scan over tree and full history |
| Live app link | VERIFIED | https://phaseshift-2wnj.onrender.com (Render, public, no login) |
| Demo video ≤ 3 min | DONE, posted on X | https://x.com/bryantheden/status/2130345427568668976; script with timestamps in `docs/SUBMISSION.md` |
| 2–4 screenshots | VERIFIED | 4 screenshots of live case PS-MXDF0MI4SV0 in the README |
| Built from 1 Dec, no reskin | IMPLEMENTED | fresh repo, all commits from 7 Dec; `docs/ORIGINALITY.md` |
| Regional eligibility, team handles | BLOCKED | owner to confirm |

## Track ideas from the official listing

The listing's five ideas are prompts, not requirements. How PHASESHIFT relates to each:

| Listing idea | PHASESHIFT |
|---|---|
| Token due-diligence agent | Not the product. PHASESHIFT investigates an event (a move) rather than profiling a token, but every figure links to its source call as the idea asks. |
| "Why did it move?" agent | Core of the product: anomaly detection, time reconstruction, eight competing explanations, a plain-words summary where every number opens its source, built on pool, trade, liquidity and holder data. CoinGecko Coin Insights (`/insights`) for Solana and the token's coin page, from the day before the move to the day it ended, notes written before or during the move first, appear on the case as context (`CoinContext` in `src/app/Workspace.tsx`, collected in `src/engine/agent.ts`); a test checks they never change an explanation or the verdict. |
| Treasury agent for Squads | Not covered. |
| New-pool scout with Telegram/Discord brief | Covered by the autonomous scan (megafilter discovery, mint authority and extension checks, Telegram/Discord alerts), aimed at sudden moves rather than new listings. |
| Price check for agent trades (MCP tool) | Covered by Fill Check (`/api/fill-check`, `phaseshift_fill_check`) using CoinGecko's on-chain token price, plus the pool-depth allowance. |

## Product identity and originality (parts 3, 13)

| Requirement | State | Evidence |
|---|---|---|
| Four engines in one process | TESTED | `src/engine/agent.ts` |
| Competitor matrix, gap analysis, differentiation with evidence | IMPLEMENTED | `docs/ORIGINALITY.md` (public README text only) |
| Own terminology, layout, visual system | IMPLEMENTED | `src/app/globals.css`, `Workspace.tsx` |

## Engine A: temporal reconstruction (part 4)

| Requirement | State | Evidence |
|---|---|---|
| Distinguish event time, source timestamp, retrieval time, processing time | TESTED | `TimeBound` (start/end/granularity/origin), `SourceCall.retrievedAt`, report `finishedAt`; all shown in the Provenance panel |
| Preserve source granularity; no false ordering from candles | TESTED | `src/engine/timeline.ts`, `tests/timeline.test.ts` |
| Missing observations, gaps, duplicates | TESTED | candle continuity check, `data_gap` observations, dedup in evidence store |
| No causation from precedence | IMPLEMENTED | limitations text; precedence is an edge only |

## Engine B: evidence relationships (part 4)

| Requirement | State | Evidence |
|---|---|---|
| Entities: tokens, pools, wallets, transactions, observations, hypotheses, sources | TESTED | `src/engine/types.ts` |
| Every edge has a traceable basis | TESTED | `src/engine/evidence.ts`, `tests/evidence.test.ts` |
| Observed vs computed vs inferred | TESTED | `Observation.basis`, store invariants |
| Judges can inspect nodes and sources | IMPLEMENTED | Evidence graph + Provenance panel |

## Engine C: hypotheses and falsification (part 4)

| Requirement | State | Evidence |
|---|---|---|
| Several materially distinct explanations | TESTED | 8 explanations, `src/engine/hypotheses.ts` |
| Support, contradiction, missing evidence, what would change it | TESTED | `HypothesisCheck.wouldChangeIf` |
| Statuses SUPPORTED / CONTRADICTED / INCONCLUSIVE / INSUFFICIENT DATA | TESTED | `tests/hypotheses.test.ts` |
| No invented probabilities | TESTED | rule-based; threshold sensitivity instead of confidence scores (`tests/robustness.test.ts`) |

## Engine D: autonomous investigation (parts 4, 5, 16)

| Requirement | State | Evidence |
|---|---|---|
| 11 stages with defined input/output/errors | TESTED | `docs/ARCHITECTURE.md`, `tests/agent.test.ts` (stage order) |
| Evidence-driven next calls, no call-everything | IMPLEMENTED | planner rules in `docs/ARCHITECTURE.md` |
| Safe stops: budget, time, source unavailable, insufficient data | TESTED | `Budget`, `tests/agent.test.ts`, `tests/client.test.ts` |
| Retries, timeouts, rate limits, response validation | TESTED | `src/lib/http.ts`, `tests/client.test.ts` |
| Prompt injection | IMPLEMENTED | no LLM in the loop; metadata rendered as text |
| REMEMBER stage | TESTED | case memory `src/engine/memory.ts`, `tests/memory.test.ts` |
| Runs without a person | VERIFIED | in-process loops started at boot (radar, new pools, screening, investigations, self-check, keep-warm), verified live on `/judges`; keepalive and auto-deploy workflows as optional backups; `docs/ARCHITECTURE.md` "Running without a person" |
| Response time | VERIFIED | independent calls in parallel, soft deadline for slow RPC (`tests/agent.test.ts`). Live on Render: full investigation of a known pool 10.8 to 12.1 s; Discover with no input 8.1 s (case PS-MXDHU2QI3SY, 26 source calls, passed over a pool with 15 candles) |
| Documentation for other agents | VERIFIED | public `/mcp` page generated from the live tool list: setup, arguments, decision contract, a real response, limits |

## Data access and security (parts 6, 7, 18)

| Requirement | State | Evidence |
|---|---|---|
| Key server-side only, never logged | TESTED | `tests/client.test.ts` (key absent from URLs, provenance) |
| Access verification procedure | VERIFIED | `GET /api/verify` returned 13 of 13 OK on 2026-12-07 (21:07 UTC), including `/insights` and `liquidity_events` on a PumpSwap pool; recorded in `docs/ENDPOINTS.md` |
| Endpoint matrix | VERIFIED | `docs/ENDPOINTS.md`, every endpoint answered on the live deployment |
| Rate limits, input validation, security headers | TESTED | `src/lib/server/ratelimit.ts`, route tests via `npm run smoke` |
| No transaction signing or fund movement | IMPLEMENTED | read-only RPC methods only |
| Security-related token observations with limits | TESTED | authorities + Token-2022 extensions, `tests/parsers.test.ts`, `tests/guard.test.ts` |
| Judge-facing proof | IMPLEMENTED | `/judges`: brief and criteria mapped to links, live table of every loop from `/api/status`; data-source self-check every 10 min (`src/lib/server/verify.ts`) |
| Share note | IMPLEMENTED | "copy note for X" on every case: move, verdict, supported and ruled-out causes, case link, attribution, within one post (`src/engine/sharenote.ts`, `tests/sharenote.test.ts`) |
| Ready to analyse | VERIFIED | every 5 min the radar's top movers and new pools are screened with the investigation's own detector; the scan investigates the strongest ready pool (`src/engine/watchlist.ts`, `src/lib/server/watchlist.ts`, `tests/watchlist.test.ts`) |
| Live prices | VERIFIED | CoinGecko WebSocket `OnchainSimpleTokenPrice` streamed to radar and case pages over SSE while viewed; credit guard (40 tokens, 90 s TTL, daily ceiling) (`src/lib/server/stream.ts`, `tests/stream.test.ts`) |
| Market radar | VERIFIED | `/radar` and `GET /api/radar`: megafilter on three boards every 2 min plus Just launched from `new_pools` every 60 s (verified updating with no page open, 2026-12-07 19:28 UTC), flags computed from the snapshot (`src/engine/radar.ts`, `tests/radar.test.ts`) |
| Monitoring | VERIFIED | event-driven investigation within 5 min of a pool turning ready, plus a 15-min timer, with an in-process keep-warm ping every 5 min (`src/lib/server/keepwarm.ts`, `tests/keepwarm.test.ts`) (`src/lib/server/scan.ts`, `tests/scan.test.ts`); first unattended scan on the live server at 2026-12-07 15:45 UTC opened case PS-MXDFZRZI8SQ; state visible at `/api/status` and on `/cases` |
| Decisions and actions an agent can take | VERIFIED | Trade Guard + Fill Check → `action` allow / review / block, `tests/fillcheck.test.ts`; Fill Check and MCP tools answered on the live deployment; contract documented on `/mcp` |

## Quantitative methods and validation (part 9)

| Requirement | State | Evidence |
|---|---|---|
| Each method: formula, inputs, baseline, thresholds, limits, tests | TESTED | `docs/METHODOLOGY.md`, `tests/quant.test.ts`, `tests/forensics.test.ts` |
| Per-asset baselines, no universal raw thresholds | TESTED | robust z on each pool's own trailing window |
| Historical validation, false-positive behaviour | PLANNED | `npm run validate` → `docs/VALIDATION.md` (needs key) |

## UX, labels and visual quality (parts 14, 15)

| Requirement | State | Evidence |
|---|---|---|
| Investigation-centred workspace | IMPLEMENTED | `src/app/Workspace.tsx` |
| Data labels LIVE / CACHED / HISTORICAL / SIMULATED / UNAVAILABLE / INSUFFICIENT DATA | TESTED | `src/engine/labels.ts`, `tests/labels.test.ts`; shown in case header, Provenance, Markdown, API/MCP (`dataState`). SIMULATED never appears in the product: synthetic data exists only in tests |
| Report contents (id, target, times, sources, chronology, quant, relationships, hypotheses, missing info, quality, limitations, reproducibility) | TESTED | `src/engine/markdown.ts`, `tests/memory.test.ts` |
| Motion reflects real state only | IMPLEMENTED | stage rail driven by streamed server events |
| Reduced motion | IMPLEMENTED | `prefers-reduced-motion` in `globals.css` |
| Responsive desktop + mobile | IMPLEMENTED | checked at 1440 px and 390 px with a synthetic report |
| Contrast | TESTED | WCAG contrast ratios below |

### Visual quality checklist (2026-12-07)

| Check | Result |
|---|---|
| Body text contrast (ink on panel) | 14.5 : 1 |
| Secondary text (ink-2 on panel) | 8.5 : 1 |
| Tertiary text (ink-3 on darkest panel) | 4.84 : 1, raised from 3.99 to pass WCAG AA |
| Status colours on panels | support 8.4, contradict 5.4, inconclusive 8.0, signal 9.2 : 1 |
| Console errors on report render, desktop and mobile | 0 |
| Keyboard focus visible | `:focus-visible` outline on inputs, buttons, chips |

## Scope changes approved by the owner

| Brief item | Decision |
|---|---|
| 28 separate documents | consolidated into README and the documents in `docs/`, plus CASES.md; VALIDATION.md is written by `npm run validate` when it is run with a key |
| Quantum research, singularity, market criticality (P2) | deferred; not started, so no claims are made |
| HMM, GMM, topological data analysis | not implemented: no testable benefit identified for 5-minute long-tail data |
| `/onchain/wallets/{address}/pnl` | not used; lifetime `top_traders` covers the insider test with one call |

## Open items

1. Deploy, `npm run smoke` all PASS, live `/api/verify` into `docs/ENDPOINTS.md`.
2. `npm run validate` and `npm run cases` with the key; commit outputs.
3. Real screenshots, demo video, X posts, form answers reviewed by the owner.
4. The original V4 specification was never provided to this workspace; this matrix follows the execution brief.
