"use client";

import { useMemo, useState } from "react";
import type { HypothesisResult, InvestigationReport, Observation, SourceCall, StageName } from "@/engine/types";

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

export default function Workspace() {
  const [address, setAddress] = useState("");
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [selected, setSelected] = useState<string | null>(null);
  const [replayAt, setReplayAt] = useState("");
  const [live, setLive] = useState<LiveStage[]>([]);
  const [lastCall, setLastCall] = useState<string>("");
  const [callCount, setCallCount] = useState(0);

  async function run(addr: string | undefined) {
    setPhase({ kind: "running", startedAt: Date.now() });
    setSelected(null);
    setLive([]);
    setLastCall("");
    setCallCount(0);
    const at = replayAt ? Math.floor(Date.parse(replayAt + ":00Z") / 1000) : undefined;
    try {
      const res = await fetch("/api/investigate?stream=1", {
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
          <label htmlFor="at" className="when-label">
            replay
            <br />
            UTC
          </label>
          <input
            id="at"
            type="datetime-local"
            className="when"
            value={replayAt}
            onChange={(e) => setReplayAt(e.target.value)}
            title="Optional replay: investigate the move nearest to this UTC time"
          />
          <button className="btn" type="button" disabled={busy || !!replayAt} onClick={() => run(undefined)} title="Let the agent find an unusual Solana pool on its own">
            Discover
          </button>
        </form>
      </div>

      <StageRail report={report} running={busy} live={live} />
      <div className="status-line" aria-live="polite">
        {busy && (lastCall ? `call ${callCount} · ${lastCall}` : "Starting investigation on the server…")}
        {report && `${report.id} · ${report.calls.length} source calls · stopped: ${report.stopReason.replaceAll("_", " ")}`}
      </div>

      {phase.kind === "idle" && <Intro />}
      {phase.kind === "error" && (
        <div className="notice err" role="alert">
          <h3>{phase.status === 503 ? "Data source not configured" : "Investigation could not run"}</h3>
          <p>{phase.message}</p>
        </div>
      )}
      {report && <Report report={report} selected={selected} onSelect={setSelected} />}

      <footer className="attr">
        <span>
          <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
            Data by CoinGecko API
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
  );
}

function Intro() {
  return (
    <section className="intro">
      <h1>A chart shows that something moved. PHASESHIFT works out what the evidence says about why.</h1>
      <p>
        Give it a Solana token or pool address, or press Discover and let the agent pick an unusual pool. It finds the anomalous move, rebuilds the sequence from block-timestamped trades
        and liquidity events, tests five competing explanations, and shows the source call behind every number.
      </p>
      <div className="chain">
        {["observation", "→", "time reconstruction", "→", "evidence links", "→", "competing explanations", "→", "contradiction search", "→", "audit trail"].map((x, i) => (
          <span key={i}>{x}</span>
        ))}
      </div>
    </section>
  );
}

function Report({ report, selected, onSelect }: { report: InvestigationReport; selected: string | null; onSelect: (id: string | null) => void }) {
  const obs = useMemo(() => new Map(report.observations.map((o) => [o.id, o])), [report]);
  const calls = useMemo(() => new Map(report.calls.map((c) => [c.id, c])), [report]);
  const anomaly = report.observations.find((o) => o.kind === "price_anomaly");
  const ret = report.observations.find((o) => o.kind === "price_return" && o.time.origin === "window");

  return (
    <>
      <section className="panel case" style={{ marginTop: 16 }}>
        <div>
          <div className="dim mono" style={{ fontSize: 11, letterSpacing: "0.12em" }}>
            CASE {report.id}
          </div>
          <h1>{report.target.symbol ?? "Unknown token"}</h1>
          <div className="addr">token {report.target.token ?? "—"}</div>
          <div className="addr">pool {report.target.pool ?? "—"} {report.target.dex ? `· ${report.target.dex}` : ""}</div>
          <ul className="summary">
            {report.summary.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </div>
        <dl className="facts">
          <div>
            <dt>Event window</dt>
            <dd>{report.window ? `${fmtDate(report.window.start)} → ${fmtTime(report.window.end)}` : "—"}</dd>
          </div>
          <div>
            <dt>Anomaly</dt>
            <dd>{anomaly ? anomaly.label : "none above threshold"}</dd>
          </div>
          <div>
            <dt>Move over window</dt>
            <dd>{ret ? ret.label.replace("Primary pool return over window ", "") : "—"}</dd>
          </div>
          <div>
            <dt>Evidence</dt>
            <dd>
              {report.observations.length} observations · {report.edges.length} links
            </dd>
          </div>
        </dl>
      </section>

      <div className="grid">
        <div className="col">
          <Timeline report={report} obs={obs} selected={selected} onSelect={onSelect} />
          <EvidenceGraph report={report} obs={obs} selected={selected} onSelect={onSelect} />
          <Quality report={report} />
        </div>
        <div className="col">
          <Hypotheses hyps={report.hypotheses} obs={obs} onSelect={onSelect} />
          <Inspector id={selected} obs={obs} calls={calls} />
          <CallLog calls={report.calls} />
          <Export report={report} />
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
      <section className="panel">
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
    <section className="panel tl">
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

function EvidenceGraph({ report, obs, selected, onSelect }: { report: InvestigationReport; obs: Map<string, Observation>; selected: string | null; onSelect: (id: string) => void }) {
  const [hover, setHover] = useState<string | null>(null);
  const hypIds = report.hypotheses.map((h) => h.id);
  const linked = report.edges.filter((e) => e.type === "supports" || e.type === "contradicts");
  const obsIds = [...new Set(linked.map((e) => e.from))].filter((id) => obs.has(id));
  const callIds = [...new Set(obsIds.flatMap((id) => obs.get(id)!.sourceCallIds))];
  if (obsIds.length === 0) {
    return (
      <section className="panel graph">
        <header>
          <h2>Evidence relationships</h2>
        </header>
        <div className="body dim">No observation was strong enough to support or contradict an explanation.</div>
      </section>
    );
  }
  const W = 820;
  const nodeH = 34;
  const gap = 8;
  const cols = [20, 300, 600];
  const colW = [200, 230, 200];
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
      <g key={id} className="node" data-active={focus === id ? 1 : 0} onMouseEnter={() => setHover(id)} onMouseLeave={() => setHover(null)} onClick={() => onSelect(id)}>
        <rect x={p.x} y={p.y} width={p.w} height={nodeH} rx={4} />
        <text className="k" x={p.x + 8} y={p.y + 13}>
          {kind}
        </text>
        <text x={p.x + 8} y={p.y + 27}>
          {label.length > 32 ? label.slice(0, 31) + "…" : label}
        </text>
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
          return node(id, c.provider === "coingecko" ? "COINGECKO" : "SOLANA RPC", c.endpoint.split("?")[0]!.split("/").slice(-2).join("/"), id);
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

function Hypotheses({ hyps, obs, onSelect }: { hyps: HypothesisResult[]; obs: Map<string, Observation>; onSelect: (id: string) => void }) {
  return (
    <section className="panel">
      <header>
        <h2>Competing explanations</h2>
        <small>tested against the evidence, not ranked by preference</small>
      </header>
      {hyps.length === 0 ? (
        <div className="body dim">No explanations were tested because no anomalous event was established.</div>
      ) : (
        <div className="hyps">
          {hyps.map((h) => (
            <article key={h.id} className="hyp">
              <div className="hyp-head">
                <h3>{h.title}</h3>
                <span className="badge" data-s={h.status}>
                  {STATUS_LABEL[h.status]}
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

function Inspector({ id, obs, calls }: { id: string | null; obs: Map<string, Observation>; calls: Map<string, SourceCall> }) {
  const o = id ? obs.get(id) : undefined;
  const c = id && !o ? calls.get(id) : undefined;
  return (
    <section className="panel inspector">
      <header>
        <h2>Provenance</h2>
        <small>{id ?? "select any item"}</small>
      </header>
      <div className="body">
        {!o && !c && <div className="empty">Select a row, node or evidence chip to see where the value came from.</div>}
        {o && (
          <>
            <h3>{o.label}</h3>
            <span className="basis" data-b={o.basis}>
              {o.basis.toUpperCase()}
            </span>
            <dl className="kv">
              <dt>value</dt>
              <dd>{fmtValue(o)}</dd>
              <dt>time</dt>
              <dd>
                {fmtDate(o.time.start)}
                {o.time.end !== o.time.start ? ` → ${fmtTime(o.time.end)}` : ""} ({o.time.origin.replace("_", " ")})
              </dd>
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

function CallItem({ c }: { c: SourceCall }) {
  return (
    <li data-ok={c.ok ? 1 : 0}>
      <div>
        {c.id} · {c.provider} · HTTP {c.httpStatus ?? "—"} · {c.latencyMs ?? "—"}ms
      </div>
      <div>{c.endpoint}</div>
      <div className="dim">{c.purpose}</div>
      <div className="dim">retrieved {c.retrievedAt ?? `failed (${c.error})`}</div>
    </li>
  );
}

function Quality({ report }: { report: InvestigationReport }) {
  return (
    <section className="panel">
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
    <section className="panel">
      <header>
        <h2>Agent call log</h2>
        <small>{calls.length} calls, in order</small>
      </header>
      <div className="body" style={{ maxHeight: 340, overflow: "auto" }}>
        <table className="table">
          <tbody>
            {calls.map((c) => (
              <tr key={c.id}>
                <td className="mono">{c.id}</td>
                <td className="q mono" data-s={c.ok ? "pass" : "fail"}>
                  {c.httpStatus ?? "ERR"}
                </td>
                <td>
                  <div>{c.purpose}</div>
                  <div className="mono dim" style={{ fontSize: 10.5 }}>
                    {c.endpoint}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Export({ report }: { report: InvestigationReport }) {
  function download() {
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${report.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <button className="btn" onClick={download}>
      Export full report (JSON with call log)
    </button>
  );
}
