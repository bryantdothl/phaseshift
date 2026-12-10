"use client";

import { useMemo, useState } from "react";
import type { InvestigationReport } from "@/engine/types";
import { estimateExit, sellSizeAtImpact } from "@/engine/exitSurface";

const money = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: n < 1 ? 4 : 0 }).format(n);

function asUnix(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.floor(value > 1_000_000_000_000 ? value / 1000 : value);
  }
  if (typeof value === "string") {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
  }
  return null;
}

function stamp(ts: number) {
  return new Date(ts * 1000).toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

function duration(seconds: number) {
  const absolute = Math.abs(seconds);
  if (absolute >= 86400) return `${(absolute / 86400).toFixed(1)}d`;
  if (absolute >= 3600) return `${(absolute / 3600).toFixed(1)}h`;
  return `${Math.max(1, Math.round(absolute / 60))}m`;
}

function LifecycleTrace({ report }: { report: InvestigationReport }) {
  const snapshot = report.observations.find((o) => o.kind === "pool_snapshot");
  const createdAt = asUnix(snapshot?.details?.createdAt);
  const graduation = report.observations.find((o) => o.kind === "launch_context");
  const anomaly = report.observations.find((o) => o.kind === "price_anomaly");
  // report.window starts two hours before the anomaly; lifecycle age must use the actual anomalous candle.
  const eventAt = anomaly?.time.start ?? report.window?.start ?? null;
  const retrievedAt = asUnix(report.finishedAt);

  const milestones = useMemo(() => {
    const rows = [
      ...(createdAt !== null ? [{ label: "Pool created", at: createdAt }] : []),
      ...(graduation ? [{ label: "Launchpad complete", at: graduation.time.start }] : []),
      ...(eventAt !== null ? [{ label: "Anomalous move", at: eventAt }] : []),
      ...(retrievedAt !== null ? [{ label: "Case retrieved", at: retrievedAt }] : []),
    ];
    return rows.sort((a, b) => a.at - b.at);
  }, [createdAt, graduation, eventAt, retrievedAt]);

  const width = 680;
  const firstAt = milestones.length ? milestones[0]!.at : 0;
  const lastAt = milestones.length ? milestones[milestones.length - 1]!.at : firstAt;
  const span = Math.max(1, lastAt - firstAt);
  const points = milestones.map((item, index) => ({
    ...item,
    x: milestones.length <= 1 ? width / 2 : 28 + ((item.at - firstAt) / span) * (width - 56),
    y: index % 2 === 0 ? 34 : 52,
  }));
  const path = points.map((p, index) => `${index === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");

  const age = createdAt !== null && eventAt !== null ? eventAt - createdAt : null;
  const graduationDelta = graduation && eventAt !== null ? eventAt - graduation.time.start : null;

  return (
    <section className="panel market-panel lifecycle-panel">
      <header>
        <h2>Pool lifecycle trace</h2>
        <small>observed timestamps · no cohort assumptions</small>
      </header>
      <div className="body">
        <div className="life-metrics">
          <div>
            <span>Age at anomaly</span>
            <b className="mono">{age === null ? "n/a" : age >= 0 ? duration(age) : `${duration(age)} after anomaly`}</b>
          </div>
          <div>
            <span>Graduation to anomaly</span>
            <b className="mono">{graduationDelta === null ? "not reported" : graduationDelta >= 0 ? duration(graduationDelta) : `${duration(graduationDelta)} before graduation`}</b>
          </div>
        </div>
        {points.length >= 2 ? (
          <div className="life-visual">
            <svg viewBox="0 0 680 84" role="img" aria-label={milestones.map((m) => `${m.label}: ${stamp(m.at)}`).join("; ")}>
              <path className="life-track-bg" d={path} />
              <path className="life-track" d={path} />
              {points.map((p, index) => (
                <g className="life-point" key={p.label}>
                  <line x1={p.x} x2={p.x} y1={p.y + 8} y2="77" />
                  <circle cx={p.x} cy={p.y} r="5" />
                  <circle className="life-point-core" cx={p.x} cy={p.y} r="1.8" />
                  <text x={p.x} y={p.y - 13} textAnchor={index === 0 ? "start" : index === points.length - 1 ? "end" : "middle"}>{p.label}</text>
                  <text className="life-date" x={p.x} y="81" textAnchor="middle">{stamp(p.at).slice(5, 16)}</text>
                </g>
              ))}
            </svg>
          </div>
        ) : (
          <p className="dim">Not enough timestamped pool events to draw a lifecycle trace.</p>
        )}
        <p className="life-footnote">
          {createdAt === null ? "Pool creation time was not returned for this case. " : ""}
          {graduation ? "Graduation time comes from the token's launchpad metadata. " : "No launchpad graduation timestamp was reported. "}
          This is a case timeline, not a launchpad survival rate.
        </p>
      </div>
    </section>
  );
}

function ExitPressureTest({ report }: { report: InvestigationReport }) {
  const snapshot = report.observations.find((o) => o.kind === "pool_snapshot");
  const reserve = typeof snapshot?.value === "number" && Number.isFinite(snapshot.value) ? snapshot.value : null;
  const [sellSize, setSellSize] = useState("500");
  const amount = Number(sellSize);
  const estimate = reserve !== null && amount > 0 ? estimateExit(reserve, amount) : null;
  const bands = [1, 3, 5].map((impact) => ({ impact, size: reserve === null ? null : sellSizeAtImpact(reserve, impact) }));

  return (
    <section className="panel market-panel exit-panel">
      <header>
        <h2>Exit pressure test</h2>
        <small>modeled curve · not a route quote</small>
      </header>
      <div className="body">
        {reserve === null ? (
          <p className="dim">No pool-reserve snapshot is available for this case, so an exit estimate cannot be calculated.</p>
        ) : (
          <>
            <div className="exit-reserve">
              <span>Reported pool reserve</span>
              <b className="mono">{money(reserve)}</b>
              <small>{report.target.dex ?? "DEX not identified"} · captured {stamp(snapshot?.time.start ?? 0)}</small>
            </div>
            <label className="exit-size-label" htmlFor="exit-size">Hypothetical sell size (USD)</label>
            <div className="exit-size-input">
              <span>$</span>
              <input id="exit-size" type="number" inputMode="decimal" min="0.01" step="any" value={sellSize} onChange={(e) => setSellSize(e.target.value)} />
            </div>
            {estimate ? (
              <>
                <div className="exit-readout" aria-live="polite">
                  <div>
                    <span>Modelled average price impact</span>
                    <b className="mono">{estimate.modeledImpactPct.toFixed(2)}%</b>
                  </div>
                  <div>
                    <span>Modelled quote output</span>
                    <b className="mono">{money(estimate.estimatedProceedsUsd)}</b>
                  </div>
                  <div>
                    <span>Modelled gap vs spot mark</span>
                    <b className="mono">{money(amount - estimate.estimatedProceedsUsd)}</b>
                  </div>
                </div>
                <div className="exit-meter" aria-hidden="true">
                  <span style={{ width: `${Math.min(100, estimate.modeledImpactPct * 10)}%` }} />
                </div>
                <div className="exit-bands">
                  <p>Reference sell sizes at modelled average impact</p>
                  {bands.map((band) => (
                    <div className="exit-band" key={band.impact}>
                      <span>{band.impact}% impact</span>
                      <b className="mono">{band.size === null ? "n/a" : money(band.size)}</b>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="dim exit-empty">Enter a sell size greater than zero to calculate the model.</p>
            )}
            <p className="exit-caveat">
              Experimental, fee-less constant-product model. It assumes the reported total reserve is split evenly between both sides and uses half as quote-side depth. It excludes fees, concentrated liquidity, route aggregation, MEV, token transfer taxes and reserve movement. These values are not executable quotes, guaranteed proceeds or sell recommendations.
            </p>
          </>
        )}
      </div>
    </section>
  );
}

export function MarketContext({ report }: { report: InvestigationReport }) {
  return (
    <div className="market-context-grid">
      <LifecycleTrace report={report} />
      <ExitPressureTest report={report} />
    </div>
  );
}
