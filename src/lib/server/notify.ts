import "server-only";
import type { CaseSummary } from "./store";

/** Optional Telegram alert for autonomous cases. Needs TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID. */
export async function notifyCase(c: CaseSummary): Promise<"sent" | "skipped" | "failed"> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chat = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chat) return "skipped";
  const base = process.env.PUBLIC_BASE_URL?.replace(/\/$/, "");
  const lines = [
    `PHASESHIFT case ${c.id}`,
    `${c.symbol ?? "token"} ${c.move ?? ""} on ${c.dex ?? "Solana"}`,
    c.supported.length ? `Consistent with: ${c.supported.join(", ")}` : "No explanation supported without contradiction",
    c.contradicted.length ? `Ruled out: ${c.contradicted.join(", ")}` : "",
    base ? `${base}/case/${c.id}` : "",
    "Data provided by CoinGecko",
  ].filter(Boolean);
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text: lines.join("\n"), disable_web_page_preview: true }),
    });
    return res.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}
