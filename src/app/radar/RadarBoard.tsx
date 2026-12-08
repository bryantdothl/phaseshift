"use client";

import { useEffect, useMemo, useState } from "react";
import type { Board, RadarRow } from "@/engine/radar";
import { ATTRIBUTION_TEXT, ATTRIBUTION_URL } from "@/lib/attribution";

type CaseMark = { id: string; guard?: string; createdAt: string };
export type RadarPayload = {
  updatedAt: string | null;
  everyMin: number;
  justUpdatedAt?: string | null;
  justEverySec?: number;
  refreshes: number;
  lastError: string | null;
  boards: Record<Board, { title: string; about: string; rows: RadarRow[] }>;
  cases: Record<string, CaseMark>;
};

type SortKey = "rank" | "m5" | "h1" | "h24" | "vol24" | "liq" | "flags";
const SORTS: { key: SortKey; label: string }[] = [
  { key: "rank", label: "CoinGecko rank" },
  { key: "m5", label: "Biggest 5m move" },
  { key: "h1", label: "Biggest 1h move" },
  { key: "h24", label: "Biggest 24h move" },
  { key: "vol24", label: "24h volume" },
  { key: "liq", label: "Liquidity" },
  { key: "flags", label: "Most flags" },
];

const money = (x: number | null) =>
  x === null ? "n/a" : x >= 1e9 ? `$${(x / 1e9).toFixed(2)}B` : x >= 1e6 ? `$${(x / 1e6).toFixed(2)}M` : x >= 1e3 ? `$${(x / 1e3).toFixed(1)}k` : `$${x.toFixed(0)}`;
const price = (x: number | null) => {
  if (x === null) return "n/a";
  if (x >= 1) return `$${x.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  const digits = Math.min(10, Math.max(2, -Math.floor(Math.log10(x)) + 2));
  return `$${x.toFixed(digits)}`;
};
const pct = (x: number | null) => (x === null ? "n/a" : `${x > 0 ? "+" : ""}${Math.abs(x) >= 100 ? x.toFixed(0) : x.toFixed(1)}%`);
const age = (h: number | null) => (h === null ? "age n/a" : h < 1 ? `${Math.max(1, Math.round(h * 60))}m old` : h < 48 ? `${Math.floor(h)}h old` : `${Math.floor(h / 24)}d old`);
const VERDICT: Record<string, string> = { RED_FLAGS: "red flags", CAUTION: "caution", INCOMPLETE: "incomplete", NO_RED_FLAGS_FOUND: "no red flags" };

function Change({ v, k }: { v: number | null; k: string }) {
  return (
    <span className="rd-chg" data-dir={v === null ? "na" : v >= 0 ? "up" : "down"}>
      <i>{k}</i> {pct(v)}
    </span>
  );
}

type LiveTick = { token: string; priceUsd: number | null; change24hPct: number | null; receivedAt: number };

export default function RadarBoard({ initial }: { initial: RadarPayload }) {
  const [data, setData] = useState(initial);
  const [board, setBoard] = useState<Board>("moving");
  const [sort, setSort] = useState<SortKey>("rank");
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [q, setQ] = useState("");
  // Snapshot time first (identical on server and client, so hydration matches), then the real clock.
  const [now, setNow] = useState(() => Date.parse(initial.updatedAt ?? "") || 0);
  const [live, setLive] = useState<Record<string, LiveTick>>({});
  const [liveStatus, setLiveStatus] = useState<{ connected: boolean; reason: string | null; lastTickAt: string | null } | null>(null);

  useEffect(() => {
    setNow(Date.now());
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const poll = setInterval(async () => {
      try {
        const r = await fetch("/api/radar", { cache: "no-store" });
        if (r.ok) setData(await r.json());
      } catch {
        /* keep the last snapshot */
      }
    }, 5_000);
    return () => {
      clearInterval(tick);
      clearInterval(poll);
    };
  }, []);

  const rows = useMemo(() => {
    let list = [...(data.boards[board]?.rows ?? [])];
    const needle = q.trim().toLowerCase();
    if (needle) list = list.filter((r) => r.name.toLowerCase().includes(needle) || r.pool.toLowerCase().includes(needle) || (r.token ?? "").toLowerCase().includes(needle));
    if (flaggedOnly) list = list.filter((r) => r.flags.length > 0);
    const abs = (x: number | null) => (x === null ? -1 : Math.abs(x));
    const by: Record<SortKey, (r: RadarRow) => number> = {
      rank: () => 0,
      m5: (r) => abs(r.change.m5),
      h1: (r) => abs(r.change.h1),
      h24: (r) => abs(r.change.h24),
      vol24: (r) => r.volume.h24 ?? -1,
      liq: (r) => r.liquidityUsd ?? -1,
      flags: (r) => r.flags.length,
    };
    if (sort !== "rank") list.sort((a, b) => by[sort](b) - by[sort](a));
    return list;
  }, [data, board, sort, flaggedOnly, q]);

  const tokenKey = (data.boards[board]?.rows ?? [])
    .map((r) => r.token)
    .filter((t): t is string => !!t)
    // the top 20 rows on screen stream live; the rest keep the 2-minute snapshot (each live tick costs API credit)
    .slice(0, 20)
    .join(",");
  useEffect(() => {
    if (!tokenKey || typeof EventSource === "undefined") return;
    const es = new EventSource(`/api/stream?tokens=${tokenKey}`);
    es.addEventListener("tick", (e) => {
      const t = JSON.parse((e as MessageEvent).data) as LiveTick;
      setLive((m) => ({ ...m, [t.token]: t }));
    });
    es.addEventListener("status", (e) => setLiveStatus(JSON.parse((e as MessageEvent).data)));
    return () => es.close();
  }, [tokenKey]);
  const lastLive = Object.values(live).reduce((a, t) => Math.max(a, t.receivedAt), 0);

  const ageSec = data.updatedAt ? Math.max(0, Math.round((now - Date.parse(data.updatedAt)) / 1000)) : null;
  const all = data.boards[board]?.rows ?? [];

  return (
    <section className="radar">
      <div className="rd-status mono" role="status">
        <span data-s={data.updatedAt ? "on" : "warn"}>{data.updatedAt ? "RADAR LIVE" : "WAITING FOR FIRST SNAPSHOT"}</span>
        {ageSec !== null && <span>updated {ageSec < 90 ? `${ageSec}s` : `${Math.round(ageSec / 60)} min`} ago</span>}
        <span>boards refresh every {data.everyMin} min, new launches every {data.justEverySec ?? 60}s, around the clock</span>
        <span data-s={liveStatus?.connected && lastLive ? "on" : "warn"} title="Prices stream from CoinGecko's WebSocket while this page is open">
          {liveStatus?.connected
            ? lastLive
              ? `LIVE PRICES · last tick ${Math.max(0, Math.round((now - lastLive) / 1000))}s ago`
              : "LIVE PRICES · connecting to ticks"
            : liveStatus?.reason
              ? `live prices paused: ${liveStatus.reason}`
              : "LIVE PRICES · starting"}
        </span>
        <span>{Object.values(data.boards).reduce((n, b) => n + b.rows.length, 0)} pools tracked</span>
        {data.lastError && <span data-s="warn">{data.lastError}</span>}
        <a href={ATTRIBUTION_URL} target="_blank" rel="noreferrer">
          {ATTRIBUTION_TEXT}
        </a>
      </div>

      <div className="rd-tabs" role="tablist">
        {(Object.keys(data.boards) as Board[]).map((b) => (
          <button key={b} role="tab" aria-selected={board === b} className="rd-tab" onClick={() => setBoard(b)}>
            {data.boards[b].title} <span className="mono">{data.boards[b].rows.length}</span>
          </button>
        ))}
      </div>
      <p className="dim small rd-about">{data.boards[board]?.about}</p>

      <div className="rd-controls">
        <input className="mono" placeholder="Filter by name or address" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter pools" />
        <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="Sort">
          {SORTS.map((s) => (
            <option key={s.key} value={s.key}>
              {`Sort: ${s.label}`}
            </option>
          ))}
        </select>
        <label className="rd-check">
          <input type="checkbox" checked={flaggedOnly} onChange={(e) => setFlaggedOnly(e.target.checked)} /> only pools with flags ({all.filter((r) => r.flags.length).length})
        </label>
      </div>

      {rows.length === 0 ? (
        <p className="dim">{all.length === 0 ? "The first snapshot loads a few seconds after the server starts." : "No pool matches this filter."}</p>
      ) : (
        <div className="rd-table" role="table" aria-label={`${data.boards[board].title} pools`}>
          <div className="rd-head" role="row">
            <span role="columnheader">Pool</span>
            <span role="columnheader">Price and change</span>
            <span role="columnheader">Volume</span>
            <span role="columnheader">Liquidity</span>
            <span role="columnheader">Last hour flow</span>
            <span role="columnheader">PHASESHIFT</span>
          </div>
          {rows.map((r, i) => {
            const c = data.cases[r.pool];
            const t = r.trades1h;
            const total = t ? t.buys + t.sells : 0;
            return (
              <div key={r.pool} className="rd-row" role="row">
                <div role="cell" className="rd-pool">
                  <span className="rd-rank mono">{sort === "rank" ? i + 1 : ""}</span>
                  <div>
                    <b>{r.symbol}</b>{r.name.includes("/") && <span className="dim small"> / {r.name.split("/").slice(1).join("/").trim()}</span>}
                    <div className="dim small mono">
                      {r.dex ?? "dex n/a"} · {age(r.ageHours)} ·{" "}
                      <a href={`https://www.geckoterminal.com/solana/pools/${r.pool}`} target="_blank" rel="noreferrer" title="Pool chart on GeckoTerminal">
                        {r.pool.slice(0, 4)}…{r.pool.slice(-4)}
                      </a>
                      {r.firstSeenAt && (
                        <span className={now - Date.parse(r.firstSeenAt) < 5 * 60_000 ? "rd-fresh" : undefined}>
                          {" "}
                          · seen {Math.round((now - Date.parse(r.firstSeenAt)) / 60_000) < 1 ? "just now" : `${Math.round((now - Date.parse(r.firstSeenAt)) / 60_000)} min ago`}
                        </span>
                      )}
                    </div>
                    {r.flags.length > 0 && (
                      <div className="rd-flags">
                        {r.flags.map((f) => (
                          <span key={f.code} className="rd-flag mono" data-f={f.code} title={f.why}>
                            {f.label}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <div role="cell">
                  {(() => {
                    const lt = r.token ? live[r.token] : undefined;
                    const fresh = lt && lt.priceUsd !== null;
                    return (
                      <div className="mono rd-price">
                        <span key={fresh ? lt!.receivedAt : "rest"} className={fresh ? "rd-live" : undefined}>
                          {price(fresh ? lt!.priceUsd : r.priceUsd)}
                        </span>
                        {fresh && (
                          <i className="rd-dot" title={`live tick ${Math.max(0, Math.round((now - lt!.receivedAt) / 1000))}s ago`}>
                            ●
                          </i>
                        )}
                      </div>
                    );
                  })()}
                  <div className="rd-chgs">
                    <Change k="5m" v={r.change.m5} />
                    <Change k="1h" v={r.change.h1} />
                    <Change k="24h" v={r.change.h24} />
                  </div>
                </div>
                <div role="cell" className="mono">
                  <div>{money(r.volume.h24)} <span className="dim small">24h</span></div>
                  <div className="dim small">{money(r.volume.h1)} 1h{r.turnover !== null ? ` · ${r.turnover.toFixed(1)}× liq` : ""}</div>
                </div>
                <div role="cell" className="mono">
                  <div>{money(r.liquidityUsd)}</div>
                  <div className="dim small">$1k buy ≈ {r.impact1kPct === null ? "n/a" : r.impact1kPct > 1000 ? ">1000%" : `${r.impact1kPct < 1 ? r.impact1kPct.toFixed(2) : r.impact1kPct.toFixed(1)}%`}</div>
                </div>
                <div role="cell">
                  {t && total > 0 ? (
                    <>
                      <div className="rd-flow" aria-label={`${t.buys} buys and ${t.sells} sells in the last hour`}>
                        <span style={{ width: `${(t.buys / total) * 100}%` }} />
                      </div>
                      <div className="dim small mono">
                        {t.buys} buys · {t.sells} sells
                      </div>
                    </>
                  ) : (
                    <span className="dim small">no trades in the last hour</span>
                  )}
                </div>
                <div role="cell" className="rd-act">
                  {c ? (
                    <a className="rd-verdict mono" data-v={c.guard ?? "NONE"} href={`/case/${c.id}`} title={`Case ${c.id}, ${c.createdAt.slice(0, 16).replace("T", " ")} UTC`}>
                      {VERDICT[c.guard ?? ""] ?? "case"} →
                    </a>
                  ) : (
                    <a className="btn" href={`/?address=${r.pool}&run=1`}>
                      Investigate
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
