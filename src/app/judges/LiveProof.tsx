"use client";

import { useEffect, useState } from "react";

type Status = {
  now: string;
  uptimeSec: number;
  autonomousScan: { enabled: boolean; everyMin: number; runs: number; lastRunAt: string | null; lastCaseId: string | null; lastSymbol: string | null; nextRunAt: string | null; running: boolean; lastError: string | null };
  radar: { enabled: boolean; everyMin: number; refreshes: number; updatedAt: string | null; justLaunchedEverySec: number; justLaunchedUpdatedAt: string | null; justLaunched: number; lastError: string | null };
  watchlist: { enabled: boolean; everyMin: number; runs: number; updatedAt: string | null; ready: number; screened: number; lastError: string | null };
  keepWarm: { enabled: boolean; everyMin: number; pings: number; lastPingAt: string | null; lastStatus: number | null };
  selfCheck: { checkedAt: string; ok: number; total: number; trigger: string | null } | null;
  livePrices: { connected: boolean; tokens: number; responsesToday: number; lastTickAt: string | null; reason: string | null };
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const ago = (iso: string | null, now: number) => {
  if (!iso) return "starting now";
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  return s < 90 ? `${s}s ago` : s < 5400 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`;
};

/** Live state of every loop on this server, refreshed every 10 seconds from /api/status. */
export default function LiveProof() {
  const [st, setSt] = useState<Status | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const load = async () => {
      try {
        const r = await fetch("/api/status", { cache: "no-store" });
        setSt(await r.json());
        setErr(null);
      } catch {
        setErr("could not reach /api/status");
      }
    };
    void load();
    const a = setInterval(load, 10_000);
    const b = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(a);
      clearInterval(b);
    };
  }, []);
  if (!st) return <p className="dim">{err ?? "Reading this server's live state…"}</p>;
  // Boot time from the server's own clock, so a loop that has not run yet shows a countdown to its first run.
  const bootAt = Date.parse(st.now) - st.uptimeSec * 1000;
  const firstIn = (delaySec: number) => {
    const left = Math.round((bootAt + delaySec * 1000 - now) / 1000);
    return left > 0 ? `first run in ${left}s` : "running now";
  };
  const rows: [string, string, string, string][] = [
    ["Just launched", `every ${st.radar.justLaunchedEverySec} s`, ago(st.radar.justLaunchedUpdatedAt, now), `${st.radar.justLaunched} newest Solana pools`],
    ["Radar boards", `every ${st.radar.everyMin} min`, ago(st.radar.updatedAt, now), `${plural(st.radar.refreshes, "refresh", "refreshes")} since start${st.radar.lastError ? ` · ${st.radar.lastError}` : ""}`],
    ["Ready to analyse", `every ${st.watchlist.everyMin} min`, ago(st.watchlist.updatedAt, now), st.watchlist.updatedAt ? `${st.watchlist.ready} ready of ${st.watchlist.screened} screened` : "first screening is running"],
    [
      "Autonomous investigation",
      `within 5 min of a pool turning ready; timer every ${st.autonomousScan.everyMin} min`,
      st.autonomousScan.running ? "running now" : ago(st.autonomousScan.lastRunAt, now),
      st.autonomousScan.lastCaseId
        ? `${st.autonomousScan.lastSymbol ?? ""} → case ${st.autonomousScan.lastCaseId}`
        : st.autonomousScan.nextRunAt
          ? `first run at ${st.autonomousScan.nextRunAt.slice(11, 16)} UTC`
          : "waiting for the first run",
    ],
    ["Data-source self-check", "20 s after start, then every 6 h", st.selfCheck ? ago(st.selfCheck.checkedAt, now) : firstIn(20), st.selfCheck ? `${st.selfCheck.ok} of ${st.selfCheck.total} CoinGecko and Solana endpoints OK` : "checks every CoinGecko endpoint and the Solana RPC"],
    [
      "Keep-warm",
      st.keepWarm.enabled ? `30 s after start, then every ${st.keepWarm.everyMin} min` : "off on this host",
      st.keepWarm.lastPingAt ? ago(st.keepWarm.lastPingAt, now) : st.keepWarm.enabled ? firstIn(30) : "off on this host",
      st.keepWarm.lastStatus ? `last ping HTTP ${st.keepWarm.lastStatus} · ${plural(st.keepWarm.pings, "ping", "pings")} since start` : "pings the public URL so the free host stays awake",
    ],
    [
      "Live prices",
      "about 1 s, while a page is open",
      st.livePrices.lastTickAt ? ago(st.livePrices.lastTickAt, now) : "no viewer yet",
      st.livePrices.connected ? `streaming ${plural(st.livePrices.tokens, "token", "tokens")} · ${plural(st.livePrices.responsesToday, "update", "updates")} today` : st.livePrices.reason ?? "socket closed while nobody is watching (saves API credit)",
    ],
  ];
  return (
    <>
      <p className="mono small dim">
        server up {Math.round(st.uptimeSec / 60)} min · read {ago(st.now, now)} · this table refreshes every 10 s
      </p>
      <div className="scroll-x">
        <table className="table judges-table">
          <thead>
            <tr>
              <th>Loop</th>
              <th>Interval</th>
              <th>Last run</th>
              <th>Result</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r[0]}>
                <td>
                  <b>{r[0]}</b>
                </td>
                <td className="mono">{r[1]}</td>
                <td className="mono">{r[2]}</td>
                <td>{r[3]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
