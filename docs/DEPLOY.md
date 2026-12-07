# Deploying PHASESHIFT

About 15 minutes. Everything below is done in web dashboards; no local setup is needed.

## 1. CoinGecko key

1. Use a key on the **Analyst plan or above** (trades/range, liquidity_events, megafilter, holders_chart and top_traders are not on Demo/Basic).
2. If a key was ever shown in a screenshot, chat or commit, **revoke it and create a new one** in the CoinGecko developer dashboard.
3. Keep it out of git. It goes only into the host's environment variables.

## 2. Case archive (recommended)

Without it, case links and the case feed live in server memory and break when Vercel starts a new instance.

1. Create a free Redis database at upstash.com (or add the Upstash/KV integration from the Vercel Marketplace, which sets the variables for you).
2. Copy its **REST URL** and **REST token**.

## 3. Vercel

1. vercel.com → Add New → Project → Import `bryantdothl/phaseshift`. Framework is detected as Next.js; keep the default build settings.
2. Before the first deploy, open **Environment Variables** and add (Production and Preview):

| Name | Value |
|---|---|
| `COINGECKO_API_KEY` | the new key |
| `COINGECKO_API_BASE_URL` | `https://pro-api.coingecko.com/api/v3` |
| `SOLANA_RPC_URL` | `https://api.mainnet-beta.solana.com` (or a Helius/QuickNode URL for higher limits) |
| `CRON_SECRET` | a long random string (e.g. 40 characters from a password manager) |
| `PUBLIC_BASE_URL` | the deployment URL, e.g. `https://phaseshift.vercel.app` (add after the first deploy, then redeploy) |
| `UPSTASH_REDIS_REST_URL` | from step 2 |
| `UPSTASH_REDIS_REST_TOKEN` | from step 2 |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | optional, Telegram alerts |
| `DISCORD_WEBHOOK_URL` | optional, Discord alerts (channel → Integrations → Webhooks) |

3. Deploy. Vercel Cron (from `vercel.json`) calls `/api/cron/scan` once a day and sends `CRON_SECRET` automatically.
4. Settings → Deployment Protection: make sure the **Production** URL is public (Vercel Authentication off for production), otherwise judges get a login page.

## 4. Faster autonomous scans (optional)

GitHub repo → Settings → Secrets and variables → Actions → New repository secret:

- `PHASESHIFT_URL` = the production URL
- `CRON_SECRET` = the same value as in Vercel

The `autonomous-scan` workflow then triggers a scan every 30 minutes. Run it once by hand from the Actions tab to confirm.

## 5. Check it

One command checks everything below and prints PASS/FAIL per item (add `SMOKE_TOKEN=<mint>` to also run one live investigation, case link, share card and Markdown export):

```bash
npm install
npm run smoke -- https://<deployment>
SMOKE_TOKEN=<a PumpSwap token mint> npm run smoke -- https://<deployment>
```

Manual equivalents:

| Check | Expected |
|---|---|
| `GET /api/verify` | every endpoint `ok: true`; copy the output into `docs/ENDPOINTS.md` |
| Home page → Discover | stage rail fills live; a case opens |
| Copy case link → open in a private window | same case loads (needs step 2) |
| `/cases` | the case is listed; "Archive is persistent" |
| `curl -X POST <url>/api/mcp -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'` | three tools |
| `curl <url>/api/cron/scan` without the header | `401` |

## Troubleshooting

| Symptom | Cause |
|---|---|
| "COINGECKO_API_KEY is not configured" | variable missing or added after the deploy; redeploy |
| `/api/verify` shows 401/403 on some endpoints | key is not on an Analyst-level plan |
| liquidity events 400 | the pool is not PumpSwap or Meteora DAMM v2 (expected; reported as a data gap) |
| funder lookups failing | public RPC rate limit; set `SOLANA_RPC_URL` to a provider URL |
| case link 404 in a new tab | archive not configured (step 2) |
