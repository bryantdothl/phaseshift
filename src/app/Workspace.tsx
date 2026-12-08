"use client";

import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import type { HypothesisResult, InvestigationReport, Observation, SourceCall, StageName } from "@/engine/types";
import { reportToMarkdown } from "@/engine/markdown";
import { shareNote } from "@/engine/sharenote";
import { dataLabel, reportLabel, retrievalTime, type DataLabel } from "@/engine/labels";
import { ATTRIBUTION_TEXT, ATTRIBUTION_URL } from "@/lib/attribution";
import { docsForCall, geckoPool, linksForObservation, solscanAccount, solscanToken, type OutLink } from "@/lib/links";

const STAGES: StageName[] = ["DISCOVER", "SCREEN", "DETECT", "RECONSTRUCT", "INVESTIGATE", "CONNECT", "HYPOTHESIZE", "FALSIFY", "VALIDATE", "REPORT", "REMEMBER"];
const STATUS_LABEL: Record<HypothesisResult["status"], string> = {
  SUPPORTED: "SUPPORTED",
  CONTRADICTED: "CONTRADICTED",
  INCONCLUSIVE: "INCONCLUSIVE",
  INSUFFICIENT_DATA: "INSUFFICIENT DATA",
};
const OUTCOME_GLYPH = { supports: "+", contradicts: "−", missing: "?" } as const;

const fmtTime = (s: number) => new Date(s * 1000).toISOString().slice(11, 19) + "Z";
const fmtDate = (s: number) => new Date(s * 1000).toISOString().replace("T", " ").slice(0, 16) + " UTC";
function fmtValue(o: Observation): string {
  const v = o.value;
  if (typeof v !== "number") return String(v);
  const u = o.unit ?? "";
  if (u.startsWith("fraction")) return `${(v * 100).toFixed(2)}%${u.length > 8 ? ` (${u.slice(9)})` : ""}`;
  if (u === "log return") return `${((Math.exp(v) - 1) * 100).toFixed(2)}% (log ${v.toFixed(4)})`;
  if (u === "USD") return `$${v.toLocaleString("en-US", { maximumFractionDigits: v < 1 ? 8 : 2 })}`;
  if (u === "unix") return fmtDate(v);
  return `${Number(v.toPrecision(6))} ${u}`;
}

type LiveStage = { stage: StageName; status: string };
type Phase = { kind: "idle" } | { kind: "running"; startedAt: number } | { kind: "error"; message: string; status?: number } | { kind: "done"; report: InvestigationReport };

export default function Workspace({
  initial,
  featured,
  featuredBy = null,
  trySample,
  status,
}: {
  initial?: InvestigationReport;
  featured?: InvestigationReport;
  featuredBy?: "agent" | "person" | null;
  trySample?: { address: string; symbol: string };
  status?: ReactNode;
}) {
  const [address, setAddress] = useState(initial?.target.input ?? "");
  const [phase, setPhase] = useState<Phase>(initial ? { kind: "done", report: initial } : { kind: "idle" });
  const [selected, setSelected] = useState<string | null>(null);
  const [replayAt, setReplayAt] = useState("");
  const [showReplay, setShowReplay] = useState(false);
  const [live, setLive] = useState<LiveStage[]>([]);
  const [lastCall, setLastCall] = useState<string>("");
  const [callCount, setCallCount] = useState(0);

  useEffect(() => {
    if (initial) return;
    const q = new URLSearchParams(window.location.search);
    const a = q.get("address");
    const at = Number(q.get("at"));
    if (a) setAddress(a);
    if (a && q.get("run") === "1") void run(a);
    if (Number.isFinite(at) && at > 0) {
      setReplayAt(new Date(at * 1000).toISOString().slice(0, 16));
      setShowReplay(true);
    }
  }, [initial]);

  async function run(addr: string | undefined, fresh = false) {
    setPhase({ kind: "running", startedAt: Date.now() });
    setSelected(null);
    setLive([]);
    setLastCall("");
    setCallCount(0);
    const at = replayAt ? Math.floor(Date.parse(replayAt + ":00Z") / 1000) : undefined;
    try {
      const res = await fetch(`/api/investigate?stream=1${fresh ? "&fresh=1" : ""}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...(addr ? { address: addr } : {}), ...(at ? { at } : {}) }),
      });
      if (!res.ok || !res.body) {
        const json = await res.json().catch(() => null);
        setPhase({ kind: "error", message: json?.error ?? `Request failed (${res.status})`, status: res.status });
        return;
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let finished = false;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const msg = JSON.parse(line);
          if (msg.type === "stage") setLive((l) => [...l, { stage: msg.stage, status: msg.status }]);
          else if (msg.type === "call") {
            setCallCount((n) => n + 1);
            setLastCall(`${msg.ok ? "✓" : "✗"} ${msg.purpose}`);
          } else if (msg.type === "report") {
            finished = true;
            setPhase({ kind: "done", report: msg.report as InvestigationReport });
          } else if (msg.type === "error") {
            finished = true;
            setPhase({ kind: "error", message: msg.error, status: msg.status });
          }
        }
      }
      if (!finished) setPhase({ kind: "error", message: "The investigation stream ended before a report arrived." });
    } catch {
      setPhase({ kind: "error", message: "Could not reach the PHASESHIFT server." });
    }
  }

  const report = phase.kind === "done" ? phase.report : null;
  const busy = phase.kind === "running";

  return (
    <div className="shell">
      <div className="top">
        <div className="mark">
          <b>
            PHASE<i>/</i>SHIFT
          </b>
          <span>market forensics · solana long tail</span>
        </div>
        <nav className="nav">
          <a href="/">Investigate</a>
          <a href="/radar">Radar</a>
          <a href="/cases">Case feed</a>
          <a href="/mcp">For agents (MCP)</a>
          <a href="/blink">Blink</a>
          <a href="/judges">For judges</a>
        </nav>
        <form
          className="query"
          onSubmit={(e) => {
            e.preventDefault();
            if (address.trim()) run(address.trim());
          }}
        >
          <label htmlFor="addr" className="sr">
            Solana token or pool address
          </label>
          <input id="addr" placeholder="Solana token mint or pool address" value={address} onChange={(e) => setAddress(e.target.value)} spellCheck={false} autoComplete="off" />
          <button className="btn primary" type="submit" disabled={busy || !address.trim()}>
            Investigate
          </button>
          {showReplay ? (
            <>
              <label htmlFor="at" className="when-label">
                past time
                <br />
                UTC
              </label>
              <input
                id="at"
                type="datetime-local"
                className="when"
                value={replayAt}
                onChange={(e) => setReplayAt(e.target.value)}
                title="Investigate the move nearest to this UTC time, using only data up to then"
              />
              <button
                className="btn ghost"
                type="button"
                onClick={() => {
                  setShowReplay(false);
                  setReplayAt("");
                }}
                title="Back to the latest data"
              >
                Latest
              </button>
            </>
          ) : (
            <button className="btn ghost" type="button" onClick={() => setShowReplay(true)} title="Investigate a past moment instead of the latest data">
              Past time
            </button>
          )}
          <button className="btn" type="button" disabled={busy || !!replayAt} onClick={() => run(undefined)} title="Let the agent find an unusual Solana pool on its own">
            Discover
          </button>
        </form>
      </div>

      {phase.kind === "idle" && (
        <p className="query-help">
          <b>Investigate</b> a token mint or pool address (instant if it was investigated in the last 10 minutes, otherwise about 10 to 20 seconds) · <b>Discover</b> lets the agent pick the most unusual pool itself · <b>Past time</b> replays an earlier
          moment with only the data that existed then
        </p>
      )}
      <StageRail report={report ?? (phase.kind === "idle" ? featured ?? null : null)} running={busy} live={live} />
      <div className="status-line" aria-live="polite">
        {busy && (lastCall ? `call ${callCount} · ${lastCall}` : "Starting investigation on the server…")}
        {report && `${report.id} · ${report.calls.length} source calls · stopped: ${report.stopReason.replaceAll("_", " ")}`}
      </div>

      {phase.kind === "idle" && (
        <Intro
          busy={busy}
          trySymbol={trySample?.symbol}
          onTry={() => {
            const target = trySample?.address ?? EXAMPLE_MINT;
            setAddress(target);
            run(target);
          }}
          onDiscover={() => run(undefined)}
        />
      )}
      {phase.kind === "idle" && status}
      {phase.kind === "idle" && featured && (
        <>
          <div className="featured" role="note">
            <span className="mono">{featuredBy === "agent" ? "LATEST CASE OPENED BY THE AGENT" : "LATEST CASE"} · {featured.id}</span>
            <span>
              {featured.target.symbol ?? "Unknown token"}
              {featured.target.dex ? ` on ${featured.target.dex}` : ""}, retrieved {featured.finishedAt.replace("T", " ").slice(0, 16)} UTC. Values are as they were then.
            </span>
            <span className="featured-actions">
              {featured.target.pool && (
                <button
                  className="chip"
                  type="button"
                  onClick={() => {
                    setAddress(featured.target.pool!);
                    run(featured.target.pool!);
                  }}
                >
                  run it again on live data
                </button>
              )}
              <a className="chip" href={`/case/${featured.id}`}>
                case page
              </a>
            </span>
          </div>
          <div className="phase-in" key={featured.id}>
            <ReadGuide />
            <Report report={featured} selected={selected} onSelect={setSelected} archived />
          </div>
        </>
      )}
      {phase.kind === "error" && (
        <div className="notice err" role="alert">
          <h3>{phase.status === 503 ? "Data source not configured" : "Investigation could not run"}</h3>
          <p>{phase.message}</p>
        </div>
      )}
      {report && (
        <div key={report.id} className="phase-in">
          {report.reuse && (
            <div className="reuse-note" role="status">
              <span>
                Investigated {agoText(report.reuse.ageSec)} ({report.id}), so the result opened at once with no new API calls. Prices since then are in <b>What happened next</b>.
              </span>
              <button className="btn" type="button" disabled={busy} onClick={() => void run(report.target.input, true)}>
                Run a fresh investigation
              </button>
            </div>
          )}
          <ReadGuide />
          <Report report={report} selected={selected} onSelect={setSelected} archived={!!initial && report === initial} />
        </div>
      )}

      <footer className="attr">
        <span>
          On-chain market data:{" "}
          <a href={ATTRIBUTION_URL} target="_blank" rel="noreferrer">
            {ATTRIBUTION_TEXT}
          </a>{" "}
          · on-chain checks via Solana JSON-RPC
        </span>
        <span>Findings describe what the data supports. Not financial advice.</span>
      </footer>
    </div>
  );
}

function StageRail({ report, running, live }: { report: InvestigationReport | null; running: boolean; live: LiveStage[] }) {
  const byStage = new Map(report?.stages.map((s) => [s.stage, s]) ?? []);
  const liveBy = new Map(live.map((l) => [l.stage, l.status]));
  const nextIdx = STAGES.findIndex((s) => !liveBy.has(s));
  return (
    <>
    <div className="rail" role="list" aria-label="Investigation stages">
      {STAGES.map((s, i) => {
        const rec = byStage.get(s);
        const state = running ? (liveBy.get(s) ?? (i === nextIdx ? "running" : "pending")) : rec ? rec.status : "pending";
        return (
          <div key={s} className="stage" data-s={state} role="listitem" title={rec?.notes.join("\n") || s}>
            {s}
          </div>
        );
      })}
    </div>
    <p className="rail-cap mono dim">
      {running
        ? "investigating: each stage lights up as it finishes"
        : report
          ? `the 11 stages of case ${report.id}; hover a stage to see what it found`
          : "the 11 stages of an investigation light up here while it runs"}
    </p>
    </>
  );
}

function agoText(sec: number): string {
  if (sec < 60) return `${sec} s ago`;
  const m = Math.round(sec / 60);
  return `${m} min ago`;
}

/** mihao, the token of the published demo case PS-MXDWJFPUSM0; used only when no pool is ready to analyse. */
const EXAMPLE_MINT = "4CxjZyMNoF1p6eXHXHv1TWpS2X47CuUmLwtGe18spump";

function Intro({ onTry, onDiscover, busy, trySymbol }: { onTry: () => void; onDiscover: () => void; busy: boolean; trySymbol?: string }) {
  return (
    <section className="intro">
      <h1>A chart shows that something moved. PHASESHIFT works out what the evidence says about why.</h1>
      <p className="intro-lede">
        An AI agent for traders and trading bots on Solana, built on CoinGecko on-chain data. It rebuilds the move from block-timestamped trades and liquidity events, traces who funded the biggest
        wallets behind it, tests eight competing explanations and ends with one decision a bot can act on: <b>allow</b>, <b>review</b> or <b>block</b>. Every number links to the API
        call it came from.
      </p>
      <ol className="how" aria-label="How it works">
        <li>
          <b>Pick a pool</b>
          <span>Paste a token or pool address, press the button below, or let the agent choose the most unusual move.</span>
        </li>
        <li>
          <b>It checks the data</b>
          <span>About 25 calls to CoinGecko on-chain data and the Solana chain: trades, liquidity, holders and who funded the buyers. 10 to 20 seconds.</span>
        </li>
        <li>
          <b>You get one answer</b>
          <span>
            <b className="g-allow">allow</b>, <b className="g-review">review</b> or <b className="g-block">block</b>, with the reason and the source of every number.
          </span>
        </li>
      </ol>
      <p className="who">
        <b>Who uses it:</b> a trader before buying a coin that just pumped · a trading bot before it swaps, over MCP or HTTP · a community moderator checking a sudden move.
      </p>
      <div className="start-grid">
        <article className="start-card primary">
          <h2>Investigate a token</h2>
          <p>Paste a mint or pool address in the bar above. You get the verdict, what the data supports and rules out, and the evidence behind it: at once if the token was investigated in the last 10 minutes, otherwise in about 10 to 20 seconds.</p>
          <button className="btn primary" type="button" disabled={busy} onClick={onTry}>
            {trySymbol ? `Try it on ${trySymbol}, moving now` : "Try it on a real token"}
          </button>
        </article>
        <article className="start-card">
          <h2>Let the agent pick</h2>
          <p>No address needed. The agent screens Solana&apos;s top movers, skips pools without enough history and investigates the most unusual move it finds.</p>
          <button className="btn" type="button" disabled={busy} onClick={onDiscover}>
            Discover
          </button>
        </article>
      </div>
      <ul className="start-more">
        <li>
          <a href="/radar">Radar</a> About 100 Solana pools refreshed every 2 minutes, new launches every minute, live prices while you watch.
        </li>
        <li>
          <a href="/mcp">For agents</a> Call the same check over MCP or HTTP before a bot trades.
        </li>
        <li>
          <a href="/blink">Blink</a> Run it as a Solana Action and record the verdict on-chain with your own wallet.
        </li>
      </ul>
    </section>
  );
}

/** Numbered guide above the featured case: each step scrolls to the part of the report it explains. */
function ReadGuide() {
  const steps: [string, string, string][] = [
    ["read-verdict", "Verdict", "Trade Guard result and what a bot would do"],
    ["read-plain", "In plain words", "the key numbers explained without jargon"],
    ["read-explanations", "Explanations", "eight causes, each supported, ruled out or untestable"],
    ["read-evidence", "Evidence", "how each observation connects to its source and cause"],
    ["read-sources", "Sources", "every CoinGecko and Solana call, in order, with latency"],
  ];
  return (
    <nav className="read-guide" aria-label="How to read this case">
      <span className="mono dim">Read a case in 30 seconds</span>
      {steps.map(([id, t, d], i) => (
        <a key={id} href={`#${id}`} onClick={(e) => {
          const el = document.getElementById(id);
          if (el) {
            e.preventDefault();
            el.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        }}>
          <b className="mono">{i + 1}</b> {t}
          <span>{d}</span>
        </a>
      ))}
    </nav>
  );
}

const GUARD_PLAIN: Record<string, string> = {
  RED_FLAGS: "Red flags: an on-chain control or a liquidity move together with coordinated or insider activity. A bot calling the guard gets action = block.",
  CAUTION: "Caution: at least one risk pattern is supported by the evidence. A bot gets action = review.",
  INCOMPLETE: "Incomplete: the run stopped early or could not test the risk patterns, so no clean result. A bot gets action = review.",
  NO_RED_FLAGS_FOUND: "No red flags found in this move. That is not a safety guarantee. A bot gets action = allow, unless a quote check says otherwise.",
};

/** Plain-language reading of the key numbers, built only from this report's own observations. */
type FollowUpView = {
  state: "ok" | "too_soon" | "no_data";
  priceChangePct: number | null;
  liquidityChangePct: number | null;
  read: string[];
  checkedAt: string;
};

/** Price and liquidity now against the values in the case, fetched from /api/cases/{id}/followup. */
function WhatHappenedNext({ report }: { report: InvestigationReport }) {
  const [f, setF] = useState<FollowUpView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const eligible = !!report.target.pool && !!report.window && report.hypotheses.length > 0;
  useEffect(() => {
    if (!eligible) return;
    let live = true;
    setF(null);
    setErr(null);
    fetch(`/api/cases/${encodeURIComponent(report.id)}/followup`)
      .then(async (r) => {
        const j = await r.json();
        if (!live) return;
        if (!r.ok) setErr(j?.error ?? `HTTP ${r.status}`);
        else setF(j as FollowUpView);
      })
      .catch(() => live && setErr("could not reach the server"));
    return () => {
      live = false;
    };
  }, [report.id, eligible]);
  if (!eligible) return null;
  if (f?.state === "too_soon") return null;
  const chip = (label: string, v: number | null) =>
    v === null ? null : (
      <span className="fu-chip" data-dir={v >= 0 ? "up" : "down"}>
        {label} <b>{`${v >= 0 ? "+" : ""}${v.toFixed(Math.abs(v) < 10 ? 1 : 0)}%`}</b>
      </span>
    );
  return (
    <section className="panel followup">
      <header>
        <h2>What happened next</h2>
        <small>
          {f ? `checked ${f.checkedAt.slice(11, 16)} UTC · ` : ""}
          <a href={ATTRIBUTION_URL} target="_blank" rel="noreferrer">
            {ATTRIBUTION_TEXT}
          </a>
        </small>
      </header>
      <div className="body">
        {!f && !err && <p className="dim">Fetching the pool's current price and liquidity…</p>}
        {err && <p className="dim">Follow-up unavailable: {err}</p>}
        {f && (
          <>
            <div className="fu-chips">
              {chip("price since window", f.priceChangePct)}
              {chip("liquidity since case", f.liquidityChangePct)}
            </div>
            {f.read.map((t, i) => (
              <p key={i}>{t}</p>
            ))}
          </>
        )}
      </div>
    </section>
  );
}

function PlainReading({ report }: { report: InvestigationReport }) {
  const anom = report.observations.find((o) => o.kind === "price_anomaly");
  const ret = report.observations.find((o) => o.kind === "price_return" && o.time.origin === "window");
  const z = anom ? Number(/robust z (-?[\d.]+)/.exec(anom.label)?.[1]) : NaN;
  const base = anom ? Number(/trailing (\d+) candles/.exec(anom.method ?? "")?.[1]) : NaN;
  const pct = (v: unknown) => (typeof v === "number" ? `${((Math.exp(v) - 1) * 100).toFixed(1)}%` : "n/a");
  const count = (st: HypothesisResult["status"]) => report.hypotheses.filter((h) => h.status === st).length;
  const lines: string[] = [];
  if (anom && Number.isFinite(z)) {
    lines.push(
      `The most unusual 5-minute candle moved ${/return (-?[\d.]+%)/.exec(anom.label)?.[1] ?? "an unusual amount"}. Its robust z-score of ${z.toFixed(1)} means it sat ${Math.abs(z).toFixed(1)} typical deviations away from this pool's usual 5-minute change${Number.isFinite(base) ? ` over its previous ${base} candles` : ""}; PHASESHIFT treats 4 or more as unusual.`,
    );
  } else if (report.hypotheses.length === 0) {
    lines.push("No 5-minute candle in the recent history was unusual enough (robust z-score of 4 or more) to investigate.");
  }
  if (ret && report.window) lines.push(`Across the event window, ${fmtDate(report.window.start)} to ${fmtDate(report.window.end)}, the pool moved ${pct(ret.value)} in total.`);
  if (report.hypotheses.length) {
    lines.push(
      `Of the eight explanations, ${count("SUPPORTED")} are supported by the data, ${count("CONTRADICTED")} are ruled out, ${count("INCONCLUSIVE")} have evidence both ways and ${count("INSUFFICIENT_DATA")} could not be tested with the data available.`,
    );
  }
  if (report.guard) lines.push(GUARD_PLAIN[report.guard.verdict] ?? "");
  return (
    <section id="read-plain" className="panel plain-reading">
      <header>
        <h2>In plain words</h2>
        <small>what the numbers above mean</small>
      </header>
      <div className="body">
        {lines.filter(Boolean).map((l, i) => (
          <p key={i}>{l}</p>
        ))}
        <details className="glossary">
          <summary>How to read every label in this report</summary>
          <dl>
            <dt>Robust z-score</dt>
            <dd>How far a 5-minute price change sits from the pool's own normal, measured with the median and the median absolute deviation so one earlier spike cannot hide the next. 4 or more is flagged.</dd>
            <dt>Event window</dt>
            <dd>From two hours before the move started (or before the unusual candle) to one hour after it. Trades, liquidity and wallets are examined only inside it.</dd>
            <dt>C016, O023, H-WSH</dt>
            <dd>C = a source call to CoinGecko or Solana RPC. O = an observation built from calls. H = one of the eight explanations. Click any of them to see where it came from.</dd>
            <dt>Observed, computed, inferred</dt>
            <dd>Observed values are read straight from a response. Computed values are arithmetic on observed ones, with the method shown. Inferred values are interpretations and list the observations they rest on.</dd>
            <dt>Supported, contradicted, inconclusive, insufficient data</dt>
            <dd>Supported: at least one check agrees and none disagrees. Contradicted: at least one check disagrees and none agrees. Inconclusive: checks point both ways. Insufficient data: no check could give an answer with the data available. None of these is proof of cause.</dd>
            <dt>Stable, sensitive</dt>
            <dd>Every explanation is re-tested with all thresholds 25% stricter and 25% looser. Stable means the status did not change; sensitive means it did, so treat it as borderline.</dd>
            <dt>Live, historical, cached</dt>
            <dd>Live: retrieved just now. Historical: a replay of a past moment. Cached: an archived case, with the values as they were when retrieved.</dd>
            <dt>Counterfactual replay</dt>
            <dd>The window's net buying or selling is pushed through the pool's constant-product curve twice, with and without the liquidity changes. The ratio shows how much liquidity changes amplified the move. It is a model, not an observation.</dd>
            <dt>Round-trip volume</dt>
            <dd>The share of window volume that wallets traded back: for each wallet, twice the smaller of what it bought and what it sold, summed and divided by all volume. High values mean activity looks bigger than real demand.</dd>
            <dt>Shared blocks</dt>
            <dd>The share of the moving side's volume that landed in Solana blocks where two or more different wallets traded. Weak on its own; stronger together with a shared funder or fresh wallets.</dd>
            <dt>Top-3 share, HHI</dt>
            <dd>How concentrated the moving side was: the share of volume from the three largest wallets, and the Herfindahl index (0 = spread out, 1 = one wallet).</dd>
            <dt>Data quality: pass, warn</dt>
            <dd>Checks on the data itself, such as candle gaps, trade coverage and whether CoinGecko and the chain agree. A warning limits what a result can claim; it is never hidden.</dd>
          </dl>
        </details>
      </div>
    </section>
  );
}

/** Live price of the case's token from CoinGecko's WebSocket, via /api/stream, while the page is open. */
function LivePrice({ token }: { token: string }) {
  const [t, setT] = useState<{ priceUsd: number | null; change24hPct: number | null; receivedAt: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    const es = new EventSource(`/api/stream?tokens=${token}`);
    es.addEventListener("tick", (e) => setT(JSON.parse((e as MessageEvent).data)));
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      es.close();
      clearInterval(id);
    };
  }, [token]);
  if (!t || t.priceUsd === null) return null;
  const p = t.priceUsd;
  const digits = p >= 1 ? 2 : Math.min(10, Math.max(2, -Math.floor(Math.log10(p)) + 2));
  return (
    <span className="live-price mono" title="Live price from CoinGecko's WebSocket; the case below keeps the values as they were when it was retrieved">
      <i>●</i> live ${p.toFixed(digits)}
      {t.change24hPct !== null && <b data-dir={t.change24hPct >= 0 ? "up" : "down"}> {t.change24hPct >= 0 ? "+" : ""}{t.change24hPct.toFixed(1)}% 24h</b>}
      <small> · {Math.max(0, Math.round((now - t.receivedAt) / 1000))}s ago</small>
    </span>
  );
}

function LabelBadge({ l }: { l: DataLabel }) {
  return (
    <span className="dlabel" data-l={l}>
      {l.replace("_", " ")}
    </span>
  );
}

function Report({ report, selected, onSelect, archived }: { report: InvestigationReport; selected: string | null; onSelect: (id: string | null) => void; archived: boolean }) {
  const obs = useMemo(() => new Map(report.observations.map((o) => [o.id, o])), [report]);
  const calls = useMemo(() => new Map(report.calls.map((c) => [c.id, c])), [report]);
  const anomaly = report.observations.find((o) => o.kind === "price_anomaly");
  const ret = report.observations.find((o) => o.kind === "price_return" && o.time.origin === "window");

  /**
   * One place that decides where a click goes. An explanation (H-…) scrolls to its card, a source call (C…) to its row in
   * the call log, an observation (O…) opens in the provenance panel; the target flashes so the eye lands on it.
   */
  const go = useCallback(
    (id: string) => {
      const flash = (el: HTMLElement | null) => {
        if (!el) return;
        el.classList.remove("flash");
        void el.offsetWidth;
        el.classList.add("flash");
        window.setTimeout(() => el.classList.remove("flash"), 1800);
      };
      if (id.startsWith("H-")) {
        const card = document.getElementById(`hyp-${id}`);
        card?.scrollIntoView({ behavior: "smooth", block: "center" });
        flash(card);
        return;
      }
      onSelect(id);
      if (calls.has(id)) {
        const row = document.getElementById(`call-${id}`);
        row?.scrollIntoView({ behavior: "smooth", block: "center" });
        flash(row);
      }
      window.requestAnimationFrame(() => {
        const panel = document.getElementById("provenance");
        if (!panel) return;
        const r = panel.getBoundingClientRect();
        if (!calls.has(id) && (r.top > window.innerHeight - 80 || r.bottom < 80)) panel.scrollIntoView({ behavior: "smooth", block: "start" });
        flash(panel);
      });
    },
    [onSelect, calls],
  );

  return (
    <>
      <section id="read-verdict" className="panel case" style={{ marginTop: 16 }}>
        <div>
          <div className="dim mono" style={{ fontSize: 11, letterSpacing: "0.12em", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            CASE {report.id} <LabelBadge l={reportLabel(report, { archived })} />
            <span style={{ letterSpacing: 0 }}>
              {archived
                ? `archived case · values as retrieved ${report.finishedAt.replace("T", " ").slice(0, 16)} UTC`
                : report.target.replayAt !== undefined
                  ? `replay of ${fmtDate(report.target.replayAt)} · retrieved ${report.finishedAt.replace("T", " ").slice(0, 16)} UTC`
                  : `retrieved ${report.finishedAt.replace("T", " ").slice(0, 16)} UTC`}
            </span>
          </div>
          <h1>
            {report.target.symbol ?? "Unknown token"} {report.target.token && <LivePrice token={report.target.token} />}
          </h1>
          <div className="addr">
            token{" "}
            {report.target.token ? (
              <a href={solscanToken(report.target.token).href} target="_blank" rel="noreferrer" title="Token on Solscan">
                {report.target.token}
              </a>
            ) : (
              "not resolved"
            )}
          </div>
          <div className="addr">
            pool{" "}
            {report.target.pool ? (
              <a href={geckoPool(report.target.pool).href} target="_blank" rel="noreferrer" title="Pool chart on GeckoTerminal">
                {report.target.pool}
              </a>
            ) : (
              "not resolved"
            )}{" "}
            {report.target.dex ? `· ${report.target.dex}` : ""}
          </div>
          {report.guard && (
            <div className="guard" data-v={report.guard.verdict} title={report.guard.rules}>
              <span className="guard-v">TRADE GUARD · {report.guard.verdict.replaceAll("_", " ")}</span>
              <span>{report.guard.reasons.join(" · ")}</span>
            </div>
          )}
          <ul className="summary">
            {report.summary.map((s, i) => (
              <li key={i} style={{ "--i": i } as CSSProperties}>
                {s}
              </li>
            ))}
          </ul>
          <CaseLinks report={report} />
        </div>
        <dl className="facts">
          <div>
            <dt>Event window</dt>
            <dd>{report.window ? `${fmtDate(report.window.start)} → ${fmtTime(report.window.end)}` : "n/a"}</dd>
          </div>
          <div>
            <dt>Anomaly</dt>
            <dd>{anomaly ? anomaly.label : "none above threshold"}</dd>
          </div>
          <div>
            <dt>Move over window</dt>
            <dd>{ret ? ret.label.replace("Primary pool return over window ", "") : "n/a"}</dd>
          </div>
          <div>
            <dt>Evidence</dt>
            <dd>
              {report.observations.length} observations · {report.edges.length} links
            </dd>
          </div>
        </dl>
      </section>

      {report.brief.length > 0 && (
        <section className="panel brief">
          <header>
            <h2>Case brief</h2>
            <small>every sentence is an observation label; select to inspect</small>
          </header>
          <div className="body">
            {report.brief.map((b, i) => (
              <p key={i}>{b}</p>
            ))}
          </div>
        </section>
      )}

      <PlainReading report={report} />
      <WhatHappenedNext report={report} />
      <CoinContext report={report} />

      <div className="grid">
        <div className="col col-main">
          <Counterfactual report={report} onSelect={go} />
          <Timeline report={report} obs={obs} selected={selected} onSelect={go} />
          <EvidenceGraph report={report} obs={obs} selected={selected} onSelect={go} />
          <Actors report={report} obs={obs} onSelect={go} />
          <Quality report={report} />
          <Related report={report} />
        </div>
        <div className="col col-side">
          <Hypotheses hyps={report.hypotheses} obs={obs} onSelect={go} robustness={report.robustness} />
          <div className="col-sticky">
            <Inspector id={selected} obs={obs} calls={calls} report={report} archived={archived} />
            <CaseNav report={report} archived={archived} />
          </div>
        </div>
        {/* The call log sits under the left column so that column is always the longer one; the right column's
            provenance panel stays in view beside it, so neither side shows an empty stretch, whatever the case. */}
        <div className="col col-log">
          <CallLog calls={report.calls} />
        </div>
      </div>
    </>
  );
}

function Timeline({ report, obs, selected, onSelect }: { report: InvestigationReport; obs: Map<string, Observation>; selected: string | null; onSelect: (id: string) => void }) {
  const rows = report.timeline.filter((t) => {
    const o = obs.get(t.observationId);
    return o && o.time.origin !== "window";
  });
  if (!report.window || rows.length === 0) {
    return (
      <section id="case-sequence" className="panel">
        <header>
          <h2>Event sequence</h2>
        </header>
        <div className="body dim">No timestamped events in this investigation.</div>
      </section>
    );
  }
  const t0 = Math.min(report.window.start, ...rows.map((r) => r.time.start));
  const t1 = Math.max(report.window.end, ...rows.map((r) => r.time.end));
  const W = 820;
  const L = 260;
  const R = 20;
  const rowH = 26;
  const top = 28;
  const H = top + rows.length * rowH + 10;
  const x = (t: number) => L + ((t - t0) / Math.max(1, t1 - t0)) * (W - L - R);
  const ticks = Array.from({ length: 5 }, (_, i) => t0 + ((t1 - t0) * i) / 4);
  return (
    <section id="case-sequence" className="panel tl">
      <header>
        <h2>Event sequence</h2>
        <small>bars = time uncertainty · same rank = cannot be ordered</small>
      </header>
      <div className="scroll-x"><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Chronological reconstruction of the event">
        <g className="axis">
          {ticks.map((t, i) => (
            <g key={i}>
              <line x1={x(t)} x2={x(t)} y1={top - 6} y2={H} stroke="var(--line)" />
              <text x={x(t)} y={14} textAnchor="middle">
                {fmtTime(t).slice(0, 5)}
              </text>
            </g>
          ))}
        </g>
        {rows.map((r, i) => {
          const o = obs.get(r.observationId)!;
          const y = top + i * rowH;
          const exact = r.time.granularitySec === 0;
          const isEvent = o.kind === "price_candle" || o.kind === "price_anomaly";
          const color = o.kind === "liquidity_event" ? "var(--contra)" : isEvent ? "var(--signal)" : o.kind === "onchain_confirmation" ? "var(--support)" : "var(--ink-2)";
          return (
            <g key={r.observationId} className="row" data-active={selected === o.id ? 1 : 0} onClick={() => onSelect(o.id)}>
              <rect className="row-bg" x={0} y={y} width={W} height={rowH - 2} fill="transparent" rx={3} />
              <text className="mono" x={8} y={y + 16} fill="var(--ink-3)">
                {r.rank}
              </text>
              <text className="rowlabel" x={26} y={y + 16}>
                {o.label.length > 34 ? o.label.slice(0, 33) + "…" : o.label}
              </text>
              {exact ? (
                <g className="mark-in" style={{ animationDelay: `${i * 60}ms` }}>
                  <line x1={x(r.time.start)} x2={x(r.time.start)} y1={y + 4} y2={y + 20} stroke={color} strokeWidth={2} />
                  <circle cx={x(r.time.start)} cy={y + 12} r={3.5} fill={color} />
                </g>
              ) : (
                <rect className="mark-in" style={{ animationDelay: `${i * 60}ms` }} x={x(r.time.start)} y={y + 7} width={Math.max(3, x(r.time.end) - x(r.time.start))} height={10} rx={2} fill={color} opacity={0.75} />
              )}
              <title>{`${o.label}\n${fmtDate(r.time.start)} → ${fmtTime(r.time.end)} (${exact ? "block timestamp" : `${r.time.granularitySec + 1}s interval`})`}</title>
            </g>
          );
        })}
      </svg></div>
    </section>
  );
}

/** A short, human name for a source call: what was asked, not the raw URL. */
function sourceName(c: SourceCall): string {
  const e = c.endpoint.split("?")[0]!;
  if (c.provider !== "coingecko") {
    if (e.includes("getAccountInfo")) return "Mint account";
    if (e.includes("getSignaturesForAddress")) return "Wallet history";
    if (e.includes("getTransaction")) return "Transaction";
    return "Solana RPC";
  }
  if (e.includes("/megafilter")) return "Pool discovery";
  if (e.includes("/trades/range")) return "Trades in window";
  if (e.includes("/liquidity_events")) return "Liquidity events";
  if (e.includes("/holders_chart")) return "Holder history";
  if (e.includes("/top_traders")) return "Top traders";
  if (e.includes("/token_price")) return "Live token price";
  if (e.endsWith("/info")) return "Token info";
  if (e.includes("/ohlcv/")) return /SOL benchmark/.test(c.purpose) ? "SOL / USD candles" : /Compare the same window/.test(c.purpose) ? "Other pool candles" : "5-minute candles";
  if (/\/tokens\/[^/]+\/pools$/.test(e)) return /benchmark/.test(c.purpose) ? "SOL pools" : "Token pools";
  if (/\/pools\/[^/]+$/.test(e)) return "Pool details";
  return e.split("/").slice(-2).join("/");
}

function EvidenceGraph({ report, obs, selected, onSelect }: { report: InvestigationReport; obs: Map<string, Observation>; selected: string | null; onSelect: (id: string) => void }) {
  const [hover, setHover] = useState<string | null>(null);
  const hypIds = report.hypotheses.map((h) => h.id);
  const linked = report.edges.filter((e) => e.type === "supports" || e.type === "contradicts");
  const obsIds = [...new Set(linked.map((e) => e.from))].filter((id) => obs.has(id));
  const callIds = [...new Set(obsIds.flatMap((id) => obs.get(id)!.sourceCallIds))];
  if (obsIds.length === 0) {
    return (
      <section id="read-evidence" className="panel graph">
        <header>
          <h2>Evidence relationships</h2>
        </header>
        <div className="body dim">No observation was strong enough to support or contradict an explanation.</div>
      </section>
    );
  }
  const W = 900;
  const nodeH = 34;
  const gap = 8;
  const cols = [16, 236, 672];
  const colW = [176, 372, 212];
  const top = 30;
  const pos = new Map<string, { x: number; y: number; w: number }>();
  callIds.forEach((id, i) => pos.set(id, { x: cols[0]!, y: top + i * (nodeH + gap), w: colW[0]! }));
  obsIds.forEach((id, i) => pos.set(id, { x: cols[1]!, y: top + i * (nodeH + gap), w: colW[1]! }));
  hypIds.forEach((id, i) => pos.set(id, { x: cols[2]!, y: top + i * (nodeH + gap), w: colW[2]! }));
  const H = top + Math.max(callIds.length, obsIds.length, hypIds.length) * (nodeH + gap) + 6;
  const focus = hover ?? selected;
  const isHot = (a: string, b: string) => focus !== null && (a === focus || b === focus);
  const path = (a: string, b: string) => {
    const p = pos.get(a)!;
    const q = pos.get(b)!;
    const x1 = p.x + p.w;
    const y1 = p.y + nodeH / 2;
    const x2 = q.x;
    const y2 = q.y + nodeH / 2;
    const mx = (x1 + x2) / 2;
    return `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
  };
  const provEdges = obsIds.flatMap((o) => obs.get(o)!.sourceCallIds.map((c) => ({ from: c, to: o })));
  const callById = new Map(report.calls.map((c) => [c.id, c]));
  const hypById = new Map(report.hypotheses.map((h) => [h.id, h]));
  const node = (id: string, kind: string, label: string, sub?: string) => {
    const p = pos.get(id)!;
    return (
      <g
        key={id}
        className="node"
        data-active={focus === id ? 1 : 0}
        role="button"
        tabIndex={0}
        aria-label={`${kind} ${label}: ${id.startsWith("H-") ? "go to this explanation" : id.startsWith("C") ? "go to this call in the log" : "show where this value came from"}`}
        onMouseEnter={() => setHover(id)}
        onMouseLeave={() => setHover(null)}
        onFocus={() => setHover(id)}
        onBlur={() => setHover(null)}
        onClick={() => onSelect(id)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelect(id);
          }
        }}
      >
        <rect x={p.x} y={p.y} width={p.w} height={nodeH} rx={4} />
        <text className="k" x={p.x + 8} y={p.y + 13}>
          {kind}
        </text>
        <text x={p.x + 8} y={p.y + 27}>
          {label.length > Math.floor((p.w - 16) / 6.1) ? label.slice(0, Math.floor((p.w - 16) / 6.1) - 1) + "…" : label}
        </text>
        <title>{`${kind} ${sub ?? ""}\n${label}`}</title>
        {sub && (
          <text className="k" x={p.x + p.w - 8} y={p.y + 13} textAnchor="end">
            {sub}
          </text>
        )}
      </g>
    );
  };
  return (
    <section className="panel graph">
      <header>
        <h2>Evidence relationships</h2>
        <small>source call → observation → explanation · hover to trace</small>
      </header>
      <div className="scroll-x"><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Evidence graph linking sources, observations and explanations">
        <text className="col-title" x={cols[0]} y={16}>SOURCES</text>
        <text className="col-title" x={cols[1]} y={16}>OBSERVATIONS</text>
        <text className="col-title" x={cols[2]} y={16}>EXPLANATIONS</text>
        {provEdges.map((e, i) => (
          <path key={`p${i}`} d={path(e.from, e.to)} className={`edge draw ${focus ? (isHot(e.from, e.to) ? "hot" : "dim") : ""}`} stroke="var(--ink-3)" />
        ))}
        {linked
          .filter((e) => pos.has(e.from) && pos.has(e.to))
          .map((e) => (
            <path key={e.id} d={path(e.from, e.to)} className={`edge draw ${focus ? (isHot(e.from, e.to) ? "hot" : "dim") : ""}`} stroke={e.type === "supports" ? "var(--support)" : "var(--contra)"} style={{ animationDelay: "0.3s" }} />
          ))}
        {callIds.map((id) => {
          const c = callById.get(id)!;
          return node(id, c.provider === "coingecko" ? "COINGECKO" : "SOLANA RPC", sourceName(c), id);
        })}
        {obsIds.map((id) => {
          const o = obs.get(id)!;
          return node(id, o.basis.toUpperCase(), o.label, id);
        })}
        {hypIds.map((id) => {
          const h = hypById.get(id)!;
          return node(id, STATUS_LABEL[h.status], h.title, id);
        })}
      </svg></div>
    </section>
  );
}

function Hypotheses({ hyps, obs, onSelect, robustness }: { hyps: HypothesisResult[]; obs: Map<string, Observation>; onSelect: (id: string) => void; robustness?: InvestigationReport["robustness"] }) {
  const stable = new Map(robustness?.byHypothesis.map((b) => [b.id, b.stable]) ?? []);
  return (
    <section id="read-explanations" className="panel">
      <header>
        <h2>Competing explanations</h2>
        <small>
          tested against the evidence, not ranked by preference
          {robustness ? ` · ${robustness.stableCount}/${hyps.length} stable under ±25% thresholds` : ""}
        </small>
      </header>
      {hyps.length === 0 ? (
        <div className="body dim">No explanations were tested because no anomalous event was established.</div>
      ) : (
        <div className="hyps">
          {hyps.map((h, i) => (
            <article key={h.id} id={`hyp-${h.id}`} className="hyp" style={{ "--i": i } as CSSProperties}>
              <div className="hyp-head">
                <h3>{h.title}</h3>
                <span style={{ display: "inline-flex", gap: 6 }}>
                  {stable.has(h.id) && (
                    <span className="badge robust" data-r={stable.get(h.id) ? "stable" : "sensitive"} title="Status re-checked with every threshold ×0.75 and ×1.25">
                      {stable.get(h.id) ? "STABLE" : "SENSITIVE"}
                    </span>
                  )}
                  <span className="badge" data-s={h.status}>
                    {STATUS_LABEL[h.status]}
                  </span>
                </span>
              </div>
              <p>{h.statement}</p>
              <ul className="checks">
                {h.checks.map((c) => (
                  <li key={c.id} className="check" data-o={c.outcome}>
                    <span className="o" aria-label={c.outcome}>
                      {OUTCOME_GLYPH[c.outcome]}
                    </span>
                    <span>
                      {c.description}
                      <span className="chips">
                        {c.observationIds
                          .filter((id) => obs.has(id))
                          .map((id) => (
                            <button key={id} className="chip" onClick={() => onSelect(id)} title={obs.get(id)!.label}>
                              {id}
                            </button>
                          ))}
                      </span>
                      {c.wouldChangeIf && <div className="would">would change if: {c.wouldChangeIf}</div>}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="rationale">{h.rationale}</div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function Inspector({ id, obs, calls, report, archived }: { id: string | null; obs: Map<string, Observation>; calls: Map<string, SourceCall>; report: InvestigationReport; archived: boolean }) {
  const fallback = !id ? report.observations.find((x) => x.kind === "price_anomaly") ?? report.observations.find((x) => x.sourceCallIds.length > 0) : undefined;
  const o = id ? obs.get(id) : fallback;
  const c = id && !o ? calls.get(id) : undefined;
  return (
    <section id="provenance" className="panel inspector">
      <header>
        <h2>Provenance</h2>
        <small>{id ?? (fallback ? `${fallback.id} · the detected move` : "select any item")}</small>
      </header>
      <div className="body readout" key={id ?? "none"}>
        {!id && fallback && <p className="inspector-hint">Showing where the detected move comes from. Select any row, node or evidence chip to trace that value instead.</p>}
        {!o && !c && <div className="empty">Select a row, node or evidence chip to see where the value came from.</div>}
        {o && (
          <>
            <h3>{o.label}</h3>
            <span style={{ display: "inline-flex", gap: 6 }}>
              <span className="basis" data-b={o.basis}>
                {o.basis.toUpperCase()}
              </span>
              <LabelBadge l={dataLabel(o, report, { archived })} />
            </span>
            <dl className="kv">
              <dt>value</dt>
              <dd>{fmtValue(o)}</dd>
              <dt>event time</dt>
              <dd>
                {fmtDate(o.time.start)}
                {o.time.end !== o.time.start ? ` → ${fmtTime(o.time.end)}` : ""} ({o.time.origin.replace("_", " ")}
                {o.time.granularitySec ? `, ${o.time.granularitySec + 1}s resolution` : ""})
              </dd>
              <dt>retrieved</dt>
              <dd>{(() => {
                const t = retrievalTime(o, report);
                return t ? fmtDate(t) : "derived in this run";
              })()}</dd>
              <dt>processed</dt>
              <dd>{report.finishedAt.replace("T", " ").slice(0, 19)} UTC</dd>
              <dt>subject</dt>
              <dd>{o.subject}</dd>
              {o.method && (
                <>
                  <dt>method</dt>
                  <dd>{o.method}</dd>
                </>
              )}
              {o.derivedFrom.length > 0 && (
                <>
                  <dt>derived from</dt>
                  <dd>{o.derivedFrom.map((d) => `${d} (${obs.get(d)?.label ?? "?"})`).join(", ")}</dd>
                </>
              )}
            </dl>
            <OutLinks links={linksForObservation(o, report)} />
            {o.sourceCallIds.length > 0 && (
              <ul className="calls">
                {o.sourceCallIds.map((cid) => {
                  const call = calls.get(cid);
                  return call ? <CallItem key={cid} c={call} /> : null;
                })}
              </ul>
            )}
          </>
        )}
        {c && (
          <ul className="calls">
            <CallItem c={c} />
          </ul>
        )}
      </div>
    </section>
  );
}

/** Links that leave PHASESHIFT: Solscan for transactions, wallets and tokens, GeckoTerminal for pools. */
function OutLinks({ links }: { links: OutLink[] }) {
  if (!links.length) return null;
  return (
    <div className="out-links">
      {links.map((l) => (
        <a key={l.href} href={l.href} target="_blank" rel="noreferrer">
          {l.label}
        </a>
      ))}
    </div>
  );
}

/** The official reference page for the endpoint or RPC method behind a call. */
function CallLinks({ c }: { c: SourceCall }) {
  const d = docsForCall(c);
  if (!d) return null;
  return (
    <div className="out-links">
      <a href={d.href} target="_blank" rel="noreferrer">
        {d.label}
      </a>
    </div>
  );
}

function CallItem({ c }: { c: SourceCall }) {
  return (
    <li data-ok={c.ok ? 1 : 0}>
      <div>
        {c.id} · {c.provider === "coingecko" ? "CoinGecko" : "Solana RPC"} · {c.httpStatus ? `HTTP ${c.httpStatus}` : "no response"}
        {typeof c.latencyMs === "number" ? ` · ${c.latencyMs} ms` : ""}
      </div>
      <div>{c.endpoint}</div>
      <div className="dim">{c.purpose}</div>
      <div className="dim">retrieved {c.retrievedAt ?? `failed (${c.error})`}</div>
      <div className="out-links">
        <a href={`#call-${c.id}`}>Show in the call log</a>
        {(() => {
          const d = docsForCall(c);
          return d ? (
            <a href={d.href} target="_blank" rel="noreferrer">
              {d.label}
            </a>
          ) : null;
        })()}
      </div>
    </li>
  );
}

function Quality({ report }: { report: InvestigationReport }) {
  return (
    <section id="case-quality" className="panel">
      <header>
        <h2>Data quality & limits</h2>
      </header>
      <div className="body">
        <table className="table">
          <thead>
            <tr>
              <th>Check</th>
              <th>Result</th>
              <th>Detail</th>
            </tr>
          </thead>
          <tbody>
            {report.quality.map((q, i) => (
              <tr key={i}>
                <td>{q.check}</td>
                <td className="q mono" data-s={q.status}>
                  {q.status.toUpperCase()}
                </td>
                <td>{q.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="summary" style={{ marginTop: 14 }}>
          {report.limitations.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function CallLog({ calls }: { calls: SourceCall[] }) {
  return (
    <section id="read-sources" className="panel">
      <header>
        <h2>Agent call log</h2>
        <small>
          {calls.length} calls, in order ·{" "}
          <a href={ATTRIBUTION_URL} target="_blank" rel="noreferrer">
            {ATTRIBUTION_TEXT}
          </a>
        </small>
      </header>
      <div className="body call-log-body">
        <table className="table">
          <tbody>
            {calls.map((c) => (
              <tr key={c.id} id={`call-${c.id}`}>
                <td className="mono">{c.id}</td>
                <td className="q mono" data-s={c.ok ? "pass" : "fail"}>
                  {c.httpStatus ?? "ERR"}
                </td>
                <td>
                  <div>
                    <b>{sourceName(c)}</b>
                    <span className="dim mono" style={{ fontSize: 10.5 }}>
                      {" "}
                      · {c.provider === "coingecko" ? "CoinGecko" : "Solana RPC"}
                      {typeof c.latencyMs === "number" ? ` · ${c.latencyMs} ms` : ""}
                    </span>
                  </div>
                  <div className="dim">{c.purpose}</div>
                  <div className="mono dim" style={{ fontSize: 10.5 }}>
                    {c.endpoint}
                  </div>
                  <CallLinks c={c} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Short list of the case's sections, kept beside the report so any part is one click away; export sits here too. */
function CaseNav({ report, archived }: { report: InvestigationReport; archived: boolean }) {
  const items: [string, string][] = [
    ["read-verdict", "Verdict and Trade Guard"],
    ["read-plain", "In plain words"],
    ...(report.context ? ([["case-insights", "CoinGecko Coin Insights"]] as [string, string][]) : []),
    ["read-explanations", "Competing explanations"],
    ["case-sequence", "Event sequence"],
    ["read-evidence", "Evidence relationships"],
    ["case-actors", "Actors"],
    ["case-quality", "Data quality and limits"],
    ["case-memory", "Case memory"],
    ["read-sources", `Agent call log (${report.calls.length} calls)`],
  ];
  return (
    <section className="panel case-nav">
      <header>
        <h2>On this case</h2>
        <small>{report.id}</small>
      </header>
      <div className="body">
        <nav aria-label="Sections of this case">
          {items.map(([id, label]) => (
            <a
              key={id}
              href={`#${id}`}
              onClick={(e) => {
                const el = document.getElementById(id);
                if (!el) return;
                e.preventDefault();
                el.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
            >
              {label}
            </a>
          ))}
        </nav>
        <Export report={report} archived={archived} />
      </div>
    </section>
  );
}

function Export({ report, archived }: { report: InvestigationReport; archived: boolean }) {
  function download(kind: "json" | "md") {
    const body = kind === "json" ? JSON.stringify(report, null, 2) : reportToMarkdown(report, window.location.origin, { archived });
    const blob = new Blob([body], { type: kind === "json" ? "application/json" : "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${report.id}.${kind}`;
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      <button className="btn" style={{ flex: "1 1 200px", whiteSpace: "normal" }} onClick={() => download("md")}>
        Export report (Markdown)
      </button>
      <button className="btn" style={{ flex: "1 1 200px", whiteSpace: "normal" }} onClick={() => download("json")}>
        Export data (JSON + call log)
      </button>
    </div>
  );
}

/** CoinGecko Coin Insights published around the move. Context for the reader; the tests and the Trade Guard never read it. */
function CoinContext({ report }: { report: InvestigationReport }) {
  const ctx = report.context;
  if (!ctx) return null;
  const day = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
  const range = report.window ? `${day(report.window.start - 86400)} to ${day(report.window.end)}` : "the days around the move";
  const tokenChecked = ctx.checked.find((c) => c.scope === "token");
  /** Where the note sits against the event window: only notes from before or during the move could bear on why it happened. */
  const timing = (iso: string) => {
    const t = Date.parse(iso) / 1000;
    if (!report.window || !Number.isFinite(t)) return "date only";
    return t < report.window.start ? "before the move" : t <= report.window.end ? "during the move" : "after the move";
  };
  const failed = ctx.checked.filter((c) => !c.ok);
  return (
    <section id="case-insights" className="panel coin-context">
      <header>
        <h2>CoinGecko Coin Insights around the move</h2>
        <small>
          AI-written notes published by CoinGecko · context only, not used by the explanation tests ·{" "}
          <a href={ATTRIBUTION_URL} target="_blank" rel="noreferrer">
            {ATTRIBUTION_TEXT}
          </a>
        </small>
      </header>
      <div className="body">
        <p className="dim ctx-scope">
          {tokenChecked
            ? `Checked ${tokenChecked.coinId} and Solana from ${range}.`
            : `This token has no CoinGecko coin page yet, so the Solana-wide insights from ${range} are shown.`}
          {failed.length ? ` ${failed.length} insight request${failed.length > 1 ? "s" : ""} failed; see ${failed.map((f) => f.callId).join(", ")} in the call log.` : ""}
        </p>
        {ctx.insights.length === 0 ? (
          <p className="dim">CoinGecko published no Coin Insights for these coins in that period.</p>
        ) : (
          <ul className="ctx-list">
            {ctx.insights.map((it, i) => (
              <li key={`${it.callId}-${i}`}>
                <div className="ctx-meta mono">
                  {it.postedAt.slice(0, 16).replace("T", " ")} UTC · {timing(it.postedAt)} · {it.coinId} · {it.callId}
                </div>
                <b>{it.title}</b>
                {it.description && <p>{it.description}</p>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function Related({ report }: { report: InvestigationReport }) {
  if (!report.related) return null;
  return (
    <section id="case-memory" className="panel">
      <header>
        <h2>Case memory</h2>
        <small>archived cases with the same evidence pattern</small>
      </header>
      <div className="body">
        {report.related.length === 0 ? (
          <div className="dim" style={{ fontSize: 12.5 }}>This is the first archived case with this evidence pattern. Later cases that share it, opened by you or by the agent on its own, are listed here with their verdict.</div>
        ) : (
          <table className="table">
            <tbody>
              {report.related.map((c) => (
                <tr key={c.id}>
                  <td className="mono">
                    {c.stored === false ? (
                      <span className="dim" title="This case was not kept after a server restart, so it has no page">
                        {c.id}
                      </span>
                    ) : (
                      <a href={`/case/${c.id}`}>{c.id}</a>
                    )}
                  </td>
                  <td>{c.symbol ?? "n/a"}</td>
                  <td className="mono">{Math.round(c.similarity * 100)}% match</td>
                  <td className="mono dim">{c.guard?.replaceAll("_", " ") ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {report.related.some((c) => c.stored === false) && (
          <div className="dim" style={{ fontSize: 12, marginTop: 8 }}>
            Cases without a link were not kept after a server restart, so only their pattern match remains.
          </div>
        )}
      </div>
    </section>
  );
}


function CaseLinks({ report }: { report: InvestigationReport }) {
  const [copied, setCopied] = useState(false);
  const [trip, setTrip] = useState<"idle" | "set" | "error">("idle");
  const [noted, setNoted] = useState(false);
  const watchAddr = report.target.token ?? report.target.input;
  const anomaly = report.observations.find((o) => o.kind === "price_anomaly");
  const replay = report.target.input && anomaly ? `/?address=${encodeURIComponent(report.target.input)}&at=${anomaly.time.start}` : null;
  return (
    <div className="links">
      <button
        className="chip"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(`${window.location.origin}/case/${report.id}`);
            setCopied(true);
          } catch {
            setCopied(false);
          }
        }}
      >
        {copied ? "link copied" : "copy case link"}
      </button>
      <button
        className="chip"
        title="A short note with the move, the verdict, what the data supports and rules out, and the case link as the source; fits one post on X"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(shareNote(report, `${window.location.origin}/case/${report.id}`));
            setNoted(true);
          } catch {
            setNoted(false);
          }
        }}
      >
        {noted ? "note copied" : "copy note for X"}
      </button>
      {replay && (
        <a className="chip" href={replay} title="Re-run this investigation on the same moment">
          reproduce
        </a>
      )}
      {watchAddr && (
        <button
          className="chip"
          disabled={trip === "set"}
          title="The autonomous scanner re-investigates this token for 7 days and alerts only if its Trade Guard verdict gets worse"
          onClick={async () => {
            try {
              const res = await fetch("/api/tripwire", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ address: watchAddr, label: report.target.symbol }),
              });
              setTrip(res.ok ? "set" : "error");
            } catch {
              setTrip("error");
            }
          }}
        >
          {trip === "set" ? "tripwire set (7 days)" : trip === "error" ? "tripwire failed" : "set tripwire"}
        </button>
      )}
      {report.fingerprint && (
        <span className="mono dim fp" title="SHA-256 of call log, observation values and statuses">
          fingerprint {report.fingerprint.slice(0, 16)}…
        </span>
      )}
    </div>
  );
}

function Counterfactual({ report, onSelect }: { report: InvestigationReport; onSelect: (id: string) => void }) {
  const cf = report.observations.find((o) => o.kind === "counterfactual");
  const ret = report.observations.find((o) => o.kind === "price_return" && o.time.origin === "window");
  if (!cf || !ret) return null;
  const d = cf.details as { modelReturnWithLp: number; modelReturnActual: number; netFlowUsd: number; explainedSharePct: number | null };
  const pctOf = (lr: number) => (Math.exp(lr) - 1) * 100;
  const rows = [
    { label: "Model: liquidity had stayed", v: pctOf(d.modelReturnWithLp), tone: "var(--ink-3)" },
    { label: "Model: after LP changes", v: pctOf(d.modelReturnActual), tone: "var(--contra)" },
    { label: "Observed in the pool", v: pctOf(Number(ret.value)), tone: "var(--signal)" },
  ];
  const max = Math.max(...rows.map((r) => Math.abs(r.v)), 1);
  return (
    <section className="panel cf">
      <header>
        <h2>Counterfactual replay</h2>
        <small>same net flow, replayed through the pool curve twice · model values</small>
      </header>
      <div className="body">
        {rows.map((r) => (
          <div key={r.label} className="cf-row">
            <span>{r.label}</span>
            <div className="cf-track">
              <div className="cf-bar" style={{ width: `${(Math.abs(r.v) / max) * 100}%`, background: r.tone }} />
            </div>
            <span className="mono">{r.v.toFixed(1)}%</span>
          </div>
        ))}
        <p className="dim" style={{ margin: "10px 0 0", fontSize: 12 }}>
          Net {Number(ret.value) < 0 ? "sell" : "buy"} flow ${Math.round(d.netFlowUsd).toLocaleString("en-US")}. Liquidity
          changes amplify the modelled move {Number(cf.value).toFixed(2)}×
          {d.explainedSharePct === null
            ? ""
            : d.explainedSharePct > 100
              ? "; the fee-less model predicts a larger move than observed (fees, arbitrage and mid-window buys absorb part of it)"
              : `; the model accounts for ${d.explainedSharePct}% of the observed move, the rest is not explained by this flow`}
          .{" "}
          <button className="chip" onClick={() => onSelect(cf.id)}>
            {cf.id}
          </button>
        </p>
      </div>
    </section>
  );
}

function Actors({ report, obs, onSelect }: { report: InvestigationReport; obs: Map<string, Observation>; onSelect: (id: string) => void }) {
  const wallets = report.entities.filter((e) => e.type === "wallet");
  if (wallets.length === 0) return null;
  const funders = new Set(report.edges.filter((e) => e.type === "funded_by").map((e) => e.to));
  const fundedBy = new Map(report.edges.filter((e) => e.type === "funded_by").map((e) => [e.from, e.to]));
  const sharedFunders = new Set([...fundedBy.values()].filter((f, i, a) => a.indexOf(f) !== i));
  const rows = wallets
    .filter((w) => !funders.has(w.id) || fundedBy.has(w.id))
    .map((w) => {
      const related = report.observations.filter((o) => o.subject === w.id || o.details?.wallet === w.id);
      const roles = new Set<string>();
      if (w.label.startsWith("developer")) roles.add("developer");
      for (const o of related) {
        if (o.kind === "insider_activity" && o.basis === "inferred") roles.add("developer");
        if (o.kind === "liquidity_event") roles.add("LP remover");
        if (o.kind === "trade_flow" && o.time.origin === "block_timestamp") roles.add(o.label.includes("sell") ? "large seller" : "large buyer");
      }
      const origin = related.find((o) => o.kind === "wallet_origin");
      const od = origin?.details as { funder?: string | null; firstSeen?: number | null; complete?: boolean } | undefined;
      const f = fundedBy.get(w.id);
      return { w, roles: [...roles], origin, od, shared: f ? sharedFunders.has(f) : false, f, first: related[0] };
    })
    .filter((r) => r.roles.length || r.origin);
  if (!rows.length) return null;
  return (
    <section id="case-actors" className="panel">
      <header>
        <h2>Actors</h2>
        <small>wallets behind the move · one-hop funding traced on Solana</small>
      </header>
      <div className="body scroll-x">
        <table className="table">
          <thead>
            <tr>
              <th>Wallet</th>
              <th>Role</th>
              <th>First seen</th>
              <th>First funded by</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.w.id}>
                <td className="mono">
                  <a href={`https://solscan.io/account/${r.w.id}`} target="_blank" rel="noreferrer">
                    {r.w.id.slice(0, 4)}…{r.w.id.slice(-4)}
                  </a>
                </td>
                <td>{r.roles.join(", ") || "top trader"}</td>
                <td className="mono">{r.od?.firstSeen ? new Date(r.od.firstSeen * 1000).toISOString().slice(0, 10) : r.od && !r.od.complete ? "before its last 1,000 txs" : "not traced"}</td>
                <td className="mono">
                  {r.f ? (
                    <a
                      className={r.shared ? "shared" : ""}
                      href={solscanAccount(r.f).href}
                      target="_blank"
                      rel="noreferrer"
                      title={r.shared ? "Funder on Solscan · shared with another wallet in this case" : "Funder on Solscan"}
                    >
                      {r.f.slice(0, 4)}…{r.f.slice(-4)}
                      {r.shared ? " ◆ shared" : ""}
                    </a>
                  ) : (
                    <span className="dim">{!r.od ? "not traced" : !r.od.complete ? "older than its last 1,000 txs" : "no SOL transfer in"}</span>
                  )}
                  {r.origin && (
                    <button className="chip" style={{ marginLeft: 6 }} onClick={() => onSelect(r.origin!.id)}>
                      {r.origin.id}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="dim" style={{ fontSize: 12, margin: "10px 0 0" }}>
          The four wallets with the most volume in the direction of the move are traced one hop back through their oldest Solana transactions. A wallet with more than 1,000
          transactions is reported as older than that window instead of guessed. &quot;Not traced&quot; marks the developer and other wallets outside those four.
        </p>
      </div>
    </section>
  );
}
