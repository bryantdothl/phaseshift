"use client";

import type { CSSProperties, ReactNode } from "react";
import type { HypothesisResult, InvestigationReport } from "@/engine/types";
import { ACTION, HEADLINE, moveTiles, summaryRows, tidyText } from "@/lib/caseSummary";

/**
 * The first thing a reader sees under the case header: the answer, the move in three numbers, and every check
 * as a question with what was found and which explanation it fed. Built only from the report's own observations
 * and hypothesis checks, so an archived case renders the same way as a live one.
 */

const OUTCOME_TEXT: Record<"supports" | "contradicts" | "missing", string> = {
  supports: "points to",
  contradicts: "argues against",
  missing: "no call on",
};

export function CaseSummary({ report, onSelect, children }: { report: InvestigationReport; onSelect: (id: string) => void; children?: ReactNode }) {
  const tiles = moveTiles(report);
  const rows = summaryRows(report);
  const v = report.guard?.verdict ?? "INCOMPLETE";
  const names = (st: HypothesisResult["status"]) => report.hypotheses.filter((h) => h.status === st);
  const sup = names("SUPPORTED");
  const con = names("CONTRADICTED");
  const inc = names("INCONCLUSIVE");
  const ins = names("INSUFFICIENT_DATA");
  const list = (hs: HypothesisResult[]) => hs.map((h, i) => (
    <span key={h.id}>
      {i > 0 && ", "}
      <button type="button" className="cs-hyp" onClick={() => onSelect(h.id)}>
        {h.title.toLowerCase()}
      </button>
    </span>
  ));
  return (
    <section id="read-plain" className="panel cs">
      <header>
        <h2>In plain words</h2>
        <small>built only from this case's own measurements · click any row to see where it came from</small>
      </header>
      <div className="cs-answer" data-v={v}>
        <div className="cs-action">
          <span>a bot gets</span>
          <b>{ACTION[v] ?? "review"}</b>
        </div>
        <div className="cs-why">
          <p className="cs-head">{HEADLINE[v] ?? "Result"}</p>
          {v === "NO_RED_FLAGS_FOUND" ? (
            <p>None of the risk patterns PHASESHIFT tests for is supported by the data. That is not a safety guarantee, and a live quote check before the trade can still turn it into review or block.</p>
          ) : (
            report.guard?.reasons.length ? <p>{report.guard.reasons.map(tidyText).join(". ")}.</p> : null
          )}
          {report.hypotheses.length > 0 && (
            <ul className="cs-tally">
              <li data-s="sup">
                <b className="mono">{sup.length}</b> supported{sup.length > 0 && <>: {list(sup)}</>}
              </li>
              <li data-s="con">
                <b className="mono">{con.length}</b> ruled out{con.length > 0 && <>: {list(con)}</>}
              </li>
              {inc.length > 0 && (
                <li data-s="inc">
                  <b className="mono">{inc.length}</b> evidence both ways: {list(inc)}
                </li>
              )}
              <li data-s="ins">
                <b className="mono">{ins.length}</b> could not be tested{ins.length > 0 && <>: {list(ins)}</>}
              </li>
            </ul>
          )}
        </div>
      </div>

      {tiles.length > 0 && (
        <div className="cs-tiles">
          {tiles.map((t) => (
            <button type="button" key={t.obsId} className="cs-tile" onClick={() => onSelect(t.obsId)} title={`Open ${t.obsId}`}>
              <span className="cs-tile-l">{t.label}</span>
              <b className="mono" data-dir={t.dir}>{t.value}</b>
              <span className="cs-tile-n">{t.note}</span>
            </button>
          ))}
        </div>
      )}

      {rows.length > 0 && (
        <div className="cs-checks" role="table" aria-label="What PHASESHIFT checked">
          <div className="cs-row cs-row-h" role="row">
            <span role="columnheader">Question</span>
            <span role="columnheader">What the data shows</span>
            <span role="columnheader">Effect on the explanations</span>
          </div>
          {rows.map((r, i) => (
            <div className="cs-row" role="row" key={r.key} style={{ "--i": i } as CSSProperties}>
              <span role="cell" className="cs-q">{r.question}</span>
              <button type="button" role="cell" className="cs-f" onClick={() => onSelect(r.obsId)} title={`Open ${r.obsId}`}>
                {r.found}
                <i className="mono">{r.obsId}</i>
              </button>
              <span role="cell">
                {r.link ? (
                  <button type="button" className="cs-link" data-o={r.link.outcome} onClick={() => onSelect(r.link!.hypId)}>
                    {OUTCOME_TEXT[r.link.outcome]} {r.link.title.toLowerCase()}
                  </button>
                ) : (
                  <span className="dim">context only</span>
                )}
              </span>
            </div>
          ))}
        </div>
      )}
      <div className="body cs-foot">
        <p className="dim">
          “Points to” means the check agrees with that explanation; it is not proof of cause. “No call” means the value sat
          between the thresholds or the data was missing.
        </p>
        {children}
      </div>
    </section>
  );
}
