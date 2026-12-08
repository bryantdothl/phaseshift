"use client";

import { useEffect, useState } from "react";
import type { WatchItem } from "@/lib/server/watchlist";

type CaseMark = { id: string; guard?: string; createdAt: string };
export type WatchPayload = { updatedAt: string | null; everyMin: number; runs: number; lastError: string | null; items: WatchItem[]; cases: Record<string, CaseMark> };
type LiveTick = { token: string; priceUsd: number | null; change24hPct: number | null; receivedAt: number };

const VERDICT: Record<string, string> = { RED_FLAGS: "red flags", CAUTION: "caution", INCOMPLETE: "incomplete", NO_RED_FLAGS_FOUND: "no red flags" };
const STATE: Record<string, string> = { ready: "READY", quiet: "QUIET", too_new: "TOO NEW", stale: "NO TRADES", no_data: "NO DATA" };
const money = (x: number | null) => (x === null ? "n/a" : x >= 1e6 ? `$${(x / 1e6).toFixed(2)}M` : `$${(x / 1e3).toFixed(1)}k`);
const price = (x: number | null) => {
  if (x === null) return "n/a";
  if (x >= 1) return `$${x.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  return `$${x.toFixed(Math.min(10, Math.max(2, -Math.floor(Math.log10(x)) + 2)))}`;
};

/** The agent's live shortlist: pools it screened in the last few minutes and can analyse right now. */
export default function ReadyList({ initial, compact = false }: { initial: WatchPayload; compact?: boolean }) {
  const [data, setData] = useState(initial);
  const [live, setLive] = useState<Record<string, LiveTick>>({});
  // The first render uses the snapshot's own time, the same on the server and in the browser, so hydration
  // matches; the real clock takes over as soon as the page is live.
  const [now, setNow] = useState(() => Date.parse(initial.updatedAt ?? "") || 0);

  useEffect(() => {
    setNow(Date.now());
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const poll = setInterval(async () => {
      try {
        const r = await fetch("/api/watchlist", { cache: "no-store" });
        if (r.ok) setData(await r.json());
      } catch {
        /* keep the last list */
      }
    }, 5_000);
    return () => {
      clearInterval(tick);
      clearInterval(poll);
    };
  }, []);

  const ready = data.items.filter((i) => i.screen.state === "ready");
  const others = data.items.filter((i) => i.screen.state !== "ready");
  const tokenKey = ready
    .map((i) => i.row.token)
    .filter((t): t is string => !!t)
    .slice(0, 12)
    .join(",");
  useEffect(() => {
    if (!tokenKey || typeof EventSource === "undefined") return;
    const es = new EventSource(`/api/stream?tokens=${tokenKey}`);
    es.addEventListener("tick", (e) => {
      const t = JSON.parse((e as MessageEvent).data) as LiveTick;
      setLive((m) => ({ ...m, [t.token]: t }));
    });
    return () => es.close();
  }, [tokenKey]);

  const age = data.updatedAt ? Math.max(0, Math.round((now - Date.parse(data.updatedAt)) / 1000)) : null;
  const shown = compact ? ready.slice(0, 6) : ready;

  return (
    <section className="ready panel" aria-labelledby="ready-h">
      <header>
        <h2 id="ready-h">Ready to analyse now</h2>
        <small className="mono">
          {data.updatedAt ? `screened ${age! < 90 ? `${age}s` : `${Math.round(age! / 60)} min`} ago · every ${data.everyMin} min, 24/7` : "first screening starts a few seconds after the server boots"}
        </small>
      </header>
      <p className="ready-lede">
        Every {data.everyMin} minutes the agent takes the radar&apos;s top movers and newest pools, pulls their 5-minute candles from CoinGecko and keeps the ones with enough history and a move in
        the last 24 hours that stands out against the pool&apos;s own past. These are the pools a full investigation can explain. Prices update live while this page is open.
      </p>
      {shown.length === 0 ? (
        <p className="dim small">{data.items.length ? "No screened pool has an unusual move right now; the list refills on the next screening." : data.lastError ?? "Waiting for the first screening."}</p>
      ) : (
        <div className="ready-list">
          {shown.map((it) => {
            const r = it.row;
            const lt = r.token ? live[r.token] : undefined;
            const p = lt && lt.priceUsd !== null ? lt.priceUsd : r.priceUsd;
            const c = data.cases[r.pool];
            const s = it.screen.strongest!;
            return (
              <article key={r.pool} className="ready-item">
                <div className="ready-main">
                  <span className="ready-state mono">{STATE[it.screen.state]}</span>
                  <b>{r.symbol}</b>
                  <span className="dim small">
                    {r.dex ?? "dex n/a"} · {it.board === "new" ? "new pool" : "top mover"} · liquidity {money(r.liquidityUsd)} ·{" "}
                    <a href={`https://www.geckoterminal.com/solana/pools/${r.pool}`} target="_blank" rel="noreferrer" title="Pool chart on GeckoTerminal">
                      chart
                    </a>
                  </span>
                </div>
                <div className="ready-move mono">
                  <span data-dir={s.returnPct >= 0 ? "up" : "down"}>
                    5m {s.returnPct >= 0 ? "+" : ""}
                    {s.returnPct.toFixed(1)}%
                  </span>{" "}
                  <span className="dim">z {s.z.toFixed(1)} · {s.agoMin < 60 ? `${s.agoMin} min` : `${Math.round(s.agoMin / 60)} h`} ago{it.screen.anomalies24h > 1 ? ` · ${it.screen.anomalies24h} unusual moves in 24h` : ""}</span>
                </div>
                <div className="ready-price mono">
                  <span key={lt?.receivedAt ?? "rest"} className={lt ? "rd-live" : undefined}>
                    {price(p)}
                  </span>
                  {lt && <i className="rd-dot" title={`live tick ${Math.max(0, Math.round((now - lt.receivedAt) / 1000))}s ago`}>●</i>}
                </div>
                <div className="ready-act">
                  {c ? (
                    <a className="rd-verdict mono" data-v={c.guard ?? "NONE"} href={`/case/${c.id}`}>
                      {VERDICT[c.guard ?? ""] ?? "case"} →
                    </a>
                  ) : null}
                  <a className="btn primary" href={`/?address=${r.pool}&run=1`}>
                    Analyse
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {!compact && others.length > 0 && (
        <details className="ready-others">
          <summary>
            Screened but not ready ({others.length}): why the agent left them out
          </summary>
          <ul>
            {others.map((it) => (
              <li key={it.row.pool}>
                <span className="mono">{STATE[it.screen.state]}</span> <b>{it.row.symbol}</b> <span className="dim">{it.screen.reason}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {compact && (
        <p className="small">
          <a href="/radar#ready-h">Full list with the pools left out and why →</a>
        </p>
      )}
    </section>
  );
}
