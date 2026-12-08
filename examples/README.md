# Use cases you can run now

All three run against the live deployment (https://phaseshift-2wnj.onrender.com) with no key and no install beyond Node.js 20 and `npx`. Set `PHASESHIFT_URL` to use your own server.

## 1. A trading bot that only buys on "allow"

```bash
npx tsx examples/pre-trade-guard.ts A48KeWUuiDSdRQBqAFssgyYATDuBv7cer54V2JSDpump
# with the swap quote your router returned (USD per token) and the trade size:
npx tsx examples/pre-trade-guard.ts <token-mint> 0.000026 250
```

It calls `GET /api/guard`, prints the verdict, the reasons, the quote check and the case link, and runs the (dry-run) swap only when the action is `allow`. `review` needs an explicit opt-in and `block` never trades. Replace the dry-run in `guardedSwap` with your Jupiter or Solana Agent Kit swap.

## 2. New-pool scout with a daily brief

```bash
npx tsx examples/new-pool-scout.ts
SCOUT_MAX=5 npx tsx examples/new-pool-scout.ts
```

It reads the radar's **New pools** board, drops pools where a $1,000 buy would move the price 5% or more, runs the Trade Guard on the rest (16 seconds apart, inside the server's limit of 4 investigations a minute) and prints a brief: OK, REVIEW or DROP per pool, with the reasons and the case link. With your own `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`, or `DISCORD_WEBHOOK_URL`, it also posts the brief. Schedule it once a day for a daily brief.

## 3. An AI agent checking a token over MCP

```bash
bash examples/mcp-check.sh <token-mint> [quote USD per token]
```

Plain `curl` against `/api/mcp`: lists the tools, runs the one-call quote check if you give a price, then the full Trade Guard. To give the tools to an MCP client instead, add the endpoint, for example in Cursor (`.cursor/mcp.json`):

```json
{ "mcpServers": { "phaseshift": { "url": "https://phaseshift-2wnj.onrender.com/api/mcp" } } }
```

| MCP tool | Use |
|---|---|
| `phaseshift_fill_check` | one call before a swap: is the quote worse than market price plus pool impact? |
| `phaseshift_trade_guard` | full investigation before buying, optionally with the quote; returns `action` allow, review or block and the case link |
| `phaseshift_investigate` | full forensic investigation with explanations and brief |
| `phaseshift_get_case` | fetch an archived case by id |
| `phaseshift_list_cases` | recent cases, including autonomous ones |

## Tested on the live site

Run on 2026-12-07 at about 18:40 UTC with the same requests these scripts send:

| Use case | Result |
|---|---|
| 1. Bot gate, CALLOOOR with a buy quote of $0.000026 for $250 | CAUTION → `review`, so no swap; reason: inflated activity supported; quote check PASS (the quote was 4.67% better than market); 15.7 s; case PS-MXDM5XIGPY3 |
| 2. New-pool scout | 20 new pools on the radar, 10 dropped for thin liquidity; first checked pool SATINU → CAUTION (`review`): coordinated actors and inflated activity supported; 14.4 s; case PS-MXDM691O4BD |
| 3. MCP `phaseshift_trade_guard`, CALLOOOR | CAUTION → `review`, with the case link; 13.5 s; case PS-MXDM6JFWNYB |

Live results change with the market; the case links show the evidence as it was at that moment, while the server keeps its in-memory archive.

## What the guard returns

```json
{
  "caseId": "PS-…",
  "caseUrl": "https://phaseshift-2wnj.onrender.com/case/PS-…",
  "verdict": "CAUTION",
  "reasons": ["Inflated activity is supported by the evidence"],
  "evidence": ["H-WSH"],
  "action": "review",
  "fill": null,
  "attribution": "Powered by CoinGecko API"
}
```

The verdict is deterministic and evidence-linked. It is not a price prediction or financial advice.
