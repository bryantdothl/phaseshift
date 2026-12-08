import "server-only";
import type { CaseSummary } from "./store";

type Outcome = "sent" | "skipped" | "failed";

// Alerts are best effort: a slow webhook must not hold up the case that triggered it.
const NOTIFY_TIMEOUT_MS = 8_000;

/** Optional alerts for autonomous cases: Telegram (TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID) and/or Discord (DISCORD_WEBHOOK_URL). */
export async function notifyCase(c: CaseSummary): Promise<{ telegram: Outcome; discord: Outcome }> {
  const text = caseText(c);
  return { telegram: await telegram(text), discord: await discord(text) };
}

function caseText(c: CaseSummary): string {
  const base = process.env.PUBLIC_BASE_URL?.replace(/\/$/, "");
  const lines = [
    `PHASESHIFT case ${c.id}${c.guard ? ` · ${c.guard.replaceAll("_", " ")}` : ""}`,
    `${c.symbol ?? "token"} ${c.move ?? ""} on ${c.dex ?? "Solana"}`,
    c.supported.length ? `Consistent with: ${c.supported.join(", ")}` : "No explanation supported without contradiction",
    c.contradicted.length ? `Ruled out: ${c.contradicted.join(", ")}` : "",
    base ? `${base}/case/${c.id}` : "",
    "Powered by CoinGecko API (coingecko.com/en/api)",
  ].filter(Boolean);
  return lines.join("\n");
}

async function discord(text: string): Promise<Outcome> {
  const url = process.env.DISCORD_WEBHOOK_URL;
  if (!url || !/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//.test(url)) return "skipped";
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ content: text.slice(0, 1900), allowed_mentions: { parse: [] } }), signal: AbortSignal.timeout(NOTIFY_TIMEOUT_MS) });
    return res.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}

async function telegram(text: string): Promise<Outcome> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chat = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chat) return "skipped";
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(NOTIFY_TIMEOUT_MS),
    });
    return res.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}
