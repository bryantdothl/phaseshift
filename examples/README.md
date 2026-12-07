# Using PHASESHIFT from other agents

## HTTP pre-trade guard

`GET /api/guard?address=<mint or pool>` returns:

```json
{ "verdict": "RED_FLAGS", "reasons": ["Liquidity withdrawal together with insider exit"], "evidence": ["H-LIQ", "H-INS"], "caseUrl": "https://…/case/PS-…", "rules": "…" }
```

`pre-trade-guard.ts` wraps any swap function so it only runs when no red flags are found.

## MCP

```bash
claude mcp add --transport http phaseshift https://<deployment>/api/mcp
```

Any MCP client (Claude, Cursor, Solana Agent Kit's MCP adapter) gets five tools:

| Tool | Use |
|---|---|
| `phaseshift_fill_check` | one call before a swap: is the quote worse than market price plus pool impact? |
| `phaseshift_trade_guard` | full investigation before buying, optionally with the quote; returns `action` allow / review / block |
| `phaseshift_investigate` | full forensic investigation with hypotheses and brief |
| `phaseshift_get_case` | fetch an archived case by id |
| `phaseshift_list_cases` | recent cases, including autonomous ones |

The verdict is deterministic and evidence-linked. It is not a price prediction or financial advice.
