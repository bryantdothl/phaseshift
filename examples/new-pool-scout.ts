/**
 * Use case 2: new-pool scout. Reads PHASESHIFT's radar, drops obvious risks, runs the Trade Guard on
 * the rest and writes a short brief with its reasons. Optionally posts it to Telegram or Discord.
 *
 * Runs against the live deployment by default, no key needed:
 *   npx tsx examples/new-pool-scout.ts            # brief for up to 3 new pools, printed
 *   SCOUT_MAX=5 npx tsx examples/new-pool-scout.ts
 * To post the brief, set your own TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID, or DISCORD_WEBHOOK_URL.
 * Run it once a day from cron or any scheduler for a daily brief.
 */
import { checkGuard, DEFAULT_URL, type Guard } from "./pre-trade-guard";

export type RadarRow = {
  pool: string;
  symbol: string;
  name: string;
  dex: string | null;
  ageHours: number | null;
  liquidityUsd: number | null;
  volume: { h24: number | null };
  change: { h1: number | null };
  flags: { code: string; label: string; why: string }[];
};

/** Rules applied before spending an investigation: thin liquidity is dropped straight away. */
export function prefilter(rows: RadarRow[], max: number): { keep: RadarRow[]; dropped: { row: RadarRow; why: string }[] } {
  const keep: RadarRow[] = [];
  const dropped: { row: RadarRow; why: string }[] = [];
  for (const row of rows) {
    const thin = row.flags.find((f) => f.code === "THIN");
    if (thin) dropped.push({ row, why: thin.why });
    else if (keep.length < max) keep.push(row);
  }
  return { keep, dropped };
}

const usd = (x: number | null) => (x === null ? "n/a" : x >= 1e6 ? `$${(x / 1e6).toFixed(2)}M` : `$${(x / 1e3).toFixed(1)}k`);

export function brief(base: string, checked: { row: RadarRow; guard?: Guard; error?: string }[], dropped: { row: RadarRow; why: string }[], at: Date): string {
  const lines = [`PHASESHIFT new-pool brief, ${at.toISOString().slice(0, 16).replace("T", " ")} UTC`, ""];
  for (const c of checked) {
    const head = `${c.row.symbol} (${c.row.dex ?? "dex n/a"}, ${c.row.ageHours === null ? "age n/a" : `${Math.floor(c.row.ageHours)}h old`}, liquidity ${usd(c.row.liquidityUsd)}, 24h volume ${usd(c.row.volume.h24)})`;
    if (!c.guard) {
      lines.push(`? ${head}: not checked (${c.error})`);
      continue;
    }
    const mark = c.guard.action === "allow" ? "OK" : c.guard.action === "review" ? "REVIEW" : "DROP";
    lines.push(`${mark} ${head}: ${c.guard.verdict}`);
    for (const r of c.guard.reasons.slice(0, 2)) lines.push(`   ${r}`);
    lines.push(`   ${c.guard.caseUrl}`);
  }
  if (dropped.length) {
    lines.push("", "Dropped before investigating:");
    for (const d of dropped.slice(0, 5)) lines.push(`- ${d.row.symbol}: ${d.why}`);
  }
  lines.push("", `Radar: ${base}/radar · Powered by CoinGecko API (https://www.coingecko.com/en/api/) · not financial advice`);
  return lines.join("\n");
}

async function post(text: string): Promise<string[]> {
  const sent: string[] = [];
  const { TELEGRAM_BOT_TOKEN: tg, TELEGRAM_CHAT_ID: chat, DISCORD_WEBHOOK_URL: dc } = process.env;
  if (tg && chat) {
    const r = await fetch(`https://api.telegram.org/bot${tg}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }) });
    sent.push(`telegram ${r.status}`);
  }
  if (dc && /^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//.test(dc)) {
    const r = await fetch(dc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ content: text.slice(0, 1900), allowed_mentions: { parse: [] } }) });
    sent.push(`discord ${r.status}`);
  }
  return sent;
}

async function main() {
  const base = (process.env.PHASESHIFT_URL || DEFAULT_URL).replace(/\/$/, "");
  const max = Math.min(Math.max(Number(process.env.SCOUT_MAX) || 3, 1), 10);
  const radar = (await (await fetch(`${base}/api/radar`, { signal: AbortSignal.timeout(30_000) })).json()) as { updatedAt: string | null; boards: { new: { rows: RadarRow[] } } };
  const { keep, dropped } = prefilter(radar.boards.new.rows, max);
  console.log(`Radar snapshot ${radar.updatedAt}: ${radar.boards.new.rows.length} new pools, ${dropped.length} dropped for thin liquidity, checking ${keep.length}.`);
  const checked: { row: RadarRow; guard?: Guard; error?: string }[] = [];
  for (const [i, row] of keep.entries()) {
    // the server allows 4 investigations per minute per client
    if (i > 0) await new Promise((r) => setTimeout(r, 16_000));
    try {
      console.log(`  checking ${row.symbol}…`);
      checked.push({ row, guard: await checkGuard(base, row.pool) });
    } catch (e) {
      checked.push({ row, error: e instanceof Error ? e.message : "failed" });
    }
  }
  const text = brief(base, checked, dropped, new Date());
  console.log(`\n${text}`);
  const sent = await post(text);
  if (sent.length) console.log(`\nPosted: ${sent.join(", ")}`);
}

if (process.argv[1]?.endsWith("new-pool-scout.ts")) main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
