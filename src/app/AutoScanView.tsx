"use client";

import { useEffect, useState } from "react";

export type ScanSnapshot = {
  enabled: boolean;
  everyMin: number;
  running: boolean;
  runs: number;
  lastRunAt: string | null;
  lastMode: string | null;
  lastCaseId: string | null;
  lastSymbol: string | null;
  nextRunAt: string | null;
  lastError: string | null;
};

const utc = (iso: string | null) => (iso ? `${iso.replace("T", " ").slice(0, 16)} UTC` : "");

/** Scan status line that rereads /api/status every 2 seconds, so a new autonomous case shows up without a reload. */
export default function AutoScanView({ initial }: { initial: ScanSnapshot }) {
  const [st, setSt] = useState(initial);
  useEffect(() => {
    const poll = setInterval(async () => {
      try {
        const r = await fetch("/api/status", { cache: "no-store" });
        if (!r.ok) return;
        const j = (await r.json()) as { autonomousScan?: ScanSnapshot };
        if (j.autonomousScan) setSt(j.autonomousScan);
      } catch {
        /* keep the last state */
      }
    }, 2000);
    return () => clearInterval(poll);
  }, []);
  if (!st.enabled) {
    return (
      <p className="autoscan mono">
        <span data-s="off">AUTONOMOUS SCAN OFF</span> on this server
      </p>
    );
  }
  return (
    <p className="autoscan mono">
      <span data-s={st.lastError ? "warn" : st.running ? "run" : "on"}>{st.running ? "SCANNING NOW" : "AUTONOMOUS SCAN ON"}</span>
      new ready pools within 5 min, timer every {st.everyMin} min · {st.runs === 1 ? "1 run" : `${st.runs} runs`} since start
      {st.lastRunAt ? ` · last ${utc(st.lastRunAt)}${st.lastMode ? ` (${st.lastMode})` : ""}` : ""}
      {st.lastCaseId ? (
        <>
          {" · "}
          <a href={`/case/${st.lastCaseId}`}>{st.lastCaseId}</a>
          {st.lastSymbol ? ` ${st.lastSymbol}` : ""}
        </>
      ) : null}
      {st.nextRunAt && !st.running ? ` · next ${utc(st.nextRunAt)}` : ""}
      {st.lastError ? ` · last error: ${st.lastError}` : ""}
    </p>
  );
}
