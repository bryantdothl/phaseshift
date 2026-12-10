# Originality and comparison

Comparison is based only on public README text of other Long Tail AI Agents entries seen on GitHub on 2026-12-07. No code, layout or copy was taken from them. Capabilities they may have but do not describe publicly are unknown.

| Entry (public repo) | Publicly described focus |
|---|---|
| Gecko Analyst | research memo where each claim cites a CoinGecko call; "why it moved" tool-calling agent |
| LongTail Scout | token memo with traced figures; new-pool scout with rule-based verdict |
| TailScout Agent | explainable research agent, claims tied to endpoints |
| Token Watchdog | verifies new tokens with market data and on-chain checks |
| Long Tail Due-Diligence Agent | 0–100 risk score from CoinGecko, GeckoTerminal and mint data |
| Token Diligence Agent | memo with rubric: price history, liquidity, holder concentration, security flags |
| Mintseer (Solana Mobile track, Android app) | 19 rule-based pre-buy safety checks with a 4-level verdict and 0–100 score, watchlist alerts on price/liquidity/authority changes, wallet holdings view, Jupiter swap, dApp browser; states it is not an AI agent |

Mintseer was reviewed on 2026-12-07 for capability gaps only. Two gaps were closed in PHASESHIFT's own way, with its own naming and logic: Token-2022 extension decoding (from the existing mint read) and tripwires (re-investigation that alerts on a worsening Trade Guard verdict, not on price or liquidity thresholds). PHASESHIFT has no numeric score, no swap, no wallet view and no mobile app.

## Where PHASESHIFT differs (as implemented, verifiable in code)

| Capability | PHASESHIFT | Where |
|---|---|---|
| Unit of analysis is an **event**, not a token profile | detects the anomalous move first, then investigates that window | `agent.ts` DETECT |
| **Time uncertainty** modelled explicitly | interval ordering; candle vs block timestamp; equal rank when unorderable | `timeline.ts` |
| **Liquidity events and trades inside the event window** | LP removals and wallet flow measured only where the move happened | `agent.ts` INVESTIGATE |
| **Competing explanations with contradiction** | eight fixed hypotheses, each can be CONTRADICTED by data | `hypotheses.ts` |
| **Evidence graph with enforced provenance** | store rejects un-sourced observations and basis-less edges | `evidence.ts`, tests |
| **Cross-source check** | CoinGecko timestamps and authority flags compared with Solana RPC | `agent.ts` step 6–7 |
| **Replay** of a past moment | `at` parameter, reproducible windows, evidence fingerprint | `agent.ts`, `run.ts` |
| **Counterfactual on the pool curve** | net flow replayed through x·y=k with and without removed liquidity | `forensics.ts` |
| **Funding ancestry via plain RPC** | first-funder and wallet age for the movers, no paid indexer | `rpc.ts`, `forensics.ts` |
| **Insider test** | developer address and lifetime top-profit traders matched against window flow | `agent.ts` |
| **Autonomous scan + case archive** | scheduled discover → investigate → archive → alert | `api/cron/scan` |
| **Agent-callable (MCP)** | other agents can invoke the investigation as a tool | `api/mcp` |
| **Trade Guard** | evidence-linked pre-trade verdict bots can act on (HTTP + MCP) | `engine/guard.ts`, `api/guard` |
| **Token-2022 extension decoding** | holder impact of each extension, in the guard | `rpc.ts` `classifyExtensions` |
| **Tripwires** | autonomous re-investigation, alert only on a worse verdict | `api/tripwire`, `api/cron/scan` |
| **Threshold sensitivity** | every conclusion re-checked at ±25% thresholds and labelled STABLE / SENSITIVE | `hypotheses.ts` |
| **Reproducible validation** | one command recomputes false-positive rates on live calm vs volatile pools | `scripts/validate.ts` |

Shared ground (not claimed as unique): citing the source call behind numbers, token authority checks.


## Addendum — independent lifecycle and exit-surface modules (2026-12-11)

A review of Sellable and SHED Gecko identified two adjacent questions worth answering beside PHASESHIFT's event-forensics report: how a pool's known lifecycle lines up with an anomaly, and how a hypothetical sell size compares with a simplified pool-depth model.

PHASESHIFT's implementation is original and uses its own existing report observations:
- **Pool lifecycle trace** plots timestamps already available in the case: pool creation (when supplied), launchpad completion (when supplied), the anomaly window, and report retrieval. It does not claim launchpad survival rates or cohort statistics.
- **Exit pressure test** is a separately implemented, fee-less constant-product sensitivity model built from the case's reserve snapshot. It is not a transaction simulation, route quote, executable proceeds estimate, or sell recommendation. It explicitly excludes fees, concentrated liquidity, route aggregation, MEV, and reserve movement.

Originality boundaries:
- No SHED Gecko mascot, gecko-scale timeline metaphor, launchpad-survival chart, assets, source code, or copied copy.
- No Sellable UI, branding, copy, source code, wallet interface, wallet PnL, or live executable quote.
- No third-party layout or source files were reused. The visual language follows PHASESHIFT's existing graphite/amber instrument identity, with new SVG milestone geometry and a new independent calculation module.
