# PHASESHIFT

Market forensics agent for Solana long-tail pools. Give it a token or pool address and it reconstructs an unusual price move from timestamped evidence, tests competing explanations against that evidence, and reports what the data does and does not support.

> Work in progress for the CoinGecko × Superteam Long Tail hackathon (AI Agents track). Full README, setup and demo land before submission.

## Quick start

```bash
npm install
cp .env.example .env   # add your CoinGecko Pro/Analyst key in .env (never commit it)
npm test
npm run dev            # POST /api/investigate { "address": "<token or pool>" }
```

Data by CoinGecko API.
