# Methodology

Status: IMPLEMENTED and TESTED on synthetic inputs (`tests/`). Not yet validated on live data; see "Validation plan".

## 1. Anomaly detection (`src/engine/quant.ts`)

| | |
|---|---|
| Input | 5-minute OHLCV for the primary pool, up to 1,000 candles (~3.5 days), CoinGecko `ohlcv/minute?aggregate=5` |
| Returns | r_t = ln(close_t / close_{t-1}) |
| Score | robust z = (x − median(B)) / (1.4826 · MAD(B)), B = the 96 preceding candles (8h), excluding the candle scored |
| Volume | same score on ln(1 + volume_usd) |
| Threshold | abs(z) ≥ 4 for returns, z ≥ 4 for volume; at least 24 baseline candles |
| Missing data | gaps are not filled; continuity is reported as a quality check |
| Why robust z | long-tail pools have heavy tails and extreme spikes; mean/std baselines get dragged by the spike itself and by earlier spikes. Median/MAD per pool avoids a universal threshold across pools of very different depth. |
| Limits | 5-minute resolution; a move split over several candles may score lower than its total size |

**Onset (CUSUM).** Two-sided tabular CUSUM on returns standardized by the earlier baseline: S⁺ = max(0, S⁺ + z − k), S⁻ = max(0, S⁻ − z − k), k = 0.5, h = 5. The index where the alarming sum last left zero estimates the onset. Used only to extend the window backwards.

## 2. Time model (`src/engine/timeline.ts`)

Each observation carries an interval [start, end] and its origin: `block_timestamp` (exact), `candle_open` (5-minute interval), `window`, `snapshot`. A strictly precedes B only if A.end < B.start. Rank(i) = 1 + max rank of everything strictly before i. Equal rank means the data cannot order the two events. Precedence is never treated as causation.

## 3. Flow concentration (window trades)

Over sells on a drop (buys on a rise), aggregated by `tx_from_address`:
- top-3 share = sum of three largest wallet volumes / total
- HHI = Σ sᵢ², sᵢ = wallet share
- normalized entropy = −Σ sᵢ ln sᵢ / ln n

## 4. Liquidity

From `liquidity_events` in [onset − 30 min, window end]:
removed fraction = Σ remove volume_in_usd / (current reserve + removed − added).
This is an approximation: it ignores price-driven changes to the reserve's USD value. A separate inferred observation records whether any removal's block time is strictly before the anomalous candle opened.

## 4b. Forensic measures (`src/engine/forensics.ts`)

| Measure | Definition | Caveat |
|---|---|---|
| Same-block share | Σ directional volume in blocks with ≥ 2 distinct wallets on the same side / directional volume | busy slots mix unrelated traders; never used alone |
| Funding ancestry | oldest signature (≤ 1000) → that tx's account with the largest lamport decrease while the wallet's balance rose | one hop only; exchange-funded wallets share a funder legitimately |
| Fresh wallets | first seen ≤ 7 days before the anomalous candle | n/a |
| Round-trip share | Σ 2·min(bought, sold) per wallet / window volume | market makers also round-trip |
| Burstiness | B = (σ − μ)/(σ + μ) of inter-arrival seconds (Goh & Barabási) | small samples are noisy |
| Follow-on share | directional volume after the first ≥ p90 trade from wallets not seen before it | n/a |
| CP counterfactual | price ratio (H/(H+V))² for net sell V into quote reserve H = reserve/2; amplification = ln(ratio after LP change) / ln(ratio with LP kept) | fee-less; constant-product pools only (PumpSwap) |

## 4b-2. Token-2022 extensions (`classifyExtensions` in `src/lib/solana/rpc.ts`)

Read from `getAccountInfo` (jsonParsed) on the mint, the same call as the authority check.

| Extension | Classified as | Why |
|---|---|---|
| `permanentDelegate` (delegate set) | red | delegate can transfer or burn tokens from any holder |
| `defaultAccountState` = frozen | red | new holders start frozen |
| `pausableConfig` paused | red | transfers blocked |
| `nonTransferable` | red | tokens cannot be sold |
| `pausableConfig` not paused | caution | issuer can pause transfers |
| `transferFeeConfig` > 0 bps | caution | each transfer pays a fee to the issuer |
| `transferHook` with a program | caution | an external program can reject transfers |
| `mintCloseAuthority` set | caution | mint can be closed |
| anything else | info | listed by name |

## 4c. Launch context

If CoinGecko's token info reports that the token completed a launchpad bonding curve (`launchpad_details.completed_at`), the agent records the time from graduation to the anomalous candle. Post-graduation dumps are a common long-tail pattern; this is context only and feeds no hypothesis.

## 5. Hypotheses (`src/engine/hypotheses.ts`, version `hypotheses-v3`)

Each check returns supports / contradicts / missing and lists the observation ids it used.
Status: no evaluable check → INSUFFICIENT DATA; supports only → SUPPORTED; contradicts only → CONTRADICTED; both → INCONCLUSIVE.

| Explanation | Supports when | Contradicts when |
|---|---|---|
| Liquidity withdrawal | ≥ 20% of est. pre-event liquidity removed; a removal strictly precedes the move; CP amplification ≥ 1.5× | < 2% removed; no removal precedes the move; amplification < 1.1× |
| Concentrated wallet flow | top-3 ≥ 50% and HHI ≥ 0.25 of directional volume (≥ 10 trades) | top-3 < 25%; or ≥ 30 directional wallets with top-3 < 50% |
| Market-wide move | SOL benchmark moved ≥ 3% the same way | SOL moved < 1%, or moved the opposite way |
| Single-venue dislocation | second pool moved < ⅓ of the primary move | second pool moved ≥ ⅔ of it |
| Coordinated actors | ≥ 30% of directional volume in shared blocks; ≥ 2 top wallets with the same first funder; ≥ 50% of traced top wallets created within 7 days | < 5% in shared blocks; ≥ 2 wallets traced and no shared funder |
| Insider or early-holder exit | developer wallet sold or removed liquidity in the window; ≥ 30% of directional volume from lifetime top-profit traders | developer inactive in the window; top-profit traders < 5% |
| Inflated activity | round trips ≥ 30% of window volume | round trips < 5% |
| Broad participation | ≥ 50 directional wallets, top-3 < 25%, entropy ≥ 0.7; holder change ≥ 1% in the consistent direction | top-3 ≥ 50%; holder change ≥ 1% in the opposite direction |

Values between thresholds return "missing" rather than forcing a verdict. No probabilities or confidence scores are produced.

### Threshold sensitivity

The thresholds above are judgement calls. After evaluating, the agent re-evaluates all eight explanations on the **same measured evidence** with every threshold multiplied by 0.75 and by 1.25 (counts rounded, minimum 1). An explanation whose status is identical in all three runs is marked **STABLE**; otherwise **SENSITIVE**, its rationale lists the status at each factor, and the report adds a limitation. No extra data is fetched. This shows which conclusions depend on where a line was drawn.

## 6. Validation plan (pending live access)

Run on a fixed list of Solana PumpSwap/Meteora pools with replay times, and record in `docs/VALIDATION.md`:
- detection stability when the baseline window changes (48/96/144 candles)
- how many anomalies are flagged per pool-day on calm pools (false-positive rate proxy)
- agreement of CoinGecko and RPC block times
- calls and runtime per investigation
No result will be claimed before it is run.
