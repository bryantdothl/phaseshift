#!/usr/bin/env bash
# Use case 3: an AI agent checks a token over MCP before it trades. Plain curl, no install, no key.
#   bash examples/mcp-check.sh <token-mint> [quote USD per token]
# Uses the live deployment unless PHASESHIFT_URL is set.
set -euo pipefail
URL="${PHASESHIFT_URL:-https://phaseshift-2wnj.onrender.com}/api/mcp"
MINT="${1:-A48KeWUuiDSdRQBqAFssgyYATDuBv7cer54V2JSDpump}"
PRICE="${2:-}"
call() { curl -sS -X POST "$URL" -H 'content-type: application/json' -d "$1"; echo; }

echo "== tools the agent can use"
call '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | grep -o '"name":"phaseshift_[a-z_]*"'

if [ -n "$PRICE" ]; then
  echo "== quote check (one CoinGecko call, about a second)"
  call "{\"jsonrpc\":\"2.0\",\"id\":2,\"method\":\"tools/call\",\"params\":{\"name\":\"phaseshift_fill_check\",\"arguments\":{\"address\":\"$MINT\",\"side\":\"buy\",\"quotePrice\":$PRICE,\"sizeUsd\":100}}}" | grep -o '"verdict": *"[A-Z_]*"\|"action": *"[a-z]*"' | head -2
fi

echo "== trade guard (full investigation, about 10 to 20 seconds)"
call "{\"jsonrpc\":\"2.0\",\"id\":3,\"method\":\"tools/call\",\"params\":{\"name\":\"phaseshift_trade_guard\",\"arguments\":{\"address\":\"$MINT\"}}}" | grep -o '"verdict": *"[A-Z_]*"\|"action": *"[a-z]*"\|"caseUrl": *"[^"]*"' | head -3
