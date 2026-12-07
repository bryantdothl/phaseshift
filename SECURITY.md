# Security

## Reporting

Please report a security problem privately, not in a public issue: use GitHub's private vulnerability reporting on this repository if it is offered (Security tab), or send a direct message to the maintainer on X, @bryantheden. GitHub secret scanning and push protection are on for this repository.

## What PHASESHIFT does and does not hold

- **API keys** are read on the server from the environment only. They are sent to CoinGecko as a request header and never stored in reports, logs, call records, the browser or the repository. `.env.example` contains no values for secrets.
- **Solana RPC URLs** may contain a provider key; reports show only the host name.
- **No private keys, no custody.** PHASESHIFT never holds a wallet key, never signs and never moves funds. The only transaction it builds is the optional SPL Memo of the Blink, unsigned, with the user's own wallet as fee payer and only signer.
- **Outbound alerts** go only to the configured Telegram bot or to discord.com webhook URLs; any other webhook host is refused.
- **Rate limits** protect the paid data budget: 4 investigations and 60 fill checks per minute per client, plus per-investigation caps of 40 source calls and about 55 seconds.

## If a key leaks

Revoke it in the CoinGecko developer dashboard, create a new one, and replace `COINGECKO_API_KEY` in the host's environment. Nothing in the repository needs to change.
