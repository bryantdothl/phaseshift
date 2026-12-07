import type { CSSProperties } from "react";
import { listCases, listTripwires, storeKind } from "@/lib/server/store";
import { scanState } from "@/lib/server/scan";
import { ATTRIBUTION_TEXT, ATTRIBUTION_URL } from "@/lib/attribution";

export const dynamic = "force-dynamic";
export const metadata = { title: "PHASESHIFT case feed" };

export default async function Cases() {
  const [cases, kind, trips] = await Promise.all([listCases(50), Promise.resolve(storeKind()), listTripwires()]);
  return (
    <div className="shell">
      <div className="top">
        <div className="mark">
          <b>
            PHASE<i>/</i>SHIFT
          </b>
          <span>case feed</span>
        </div>
        <nav className="nav">
          <a href="/">Investigate</a>
          <a href="/cases">Case feed</a>
          <a href="/mcp">For agents (MCP)</a>
        </nav>
      </div>
      <p className="dim" style={{ marginTop: 16 }}>
        Investigations opened by people, by other agents over MCP, and by PHASESHIFT itself on its scheduled scan.{" "}
        {kind === "memory" ? "Live archive is in-memory on this deployment (resets on restart); published cases are stored in the repository and always load." : "Archive is persistent."}
      </p>
      <AutoScan />
      {trips.length > 0 && (
        <section className="panel" style={{ marginTop: 16 }}>
          <header>
            <h2>Tripwires</h2>
            <small>re-investigated by the autonomous scanner; alerts fire only when the Trade Guard verdict worsens</small>
          </header>
          <div className="body">
            <table className="table">
              <tbody>
                {trips.map((t) => (
                  <tr key={t.address}>
                    <td className="mono">{t.label ?? `${t.address.slice(0, 4)}…${t.address.slice(-4)}`}</td>
                    <td className="mono dim">{t.lastVerdict?.replaceAll("_", " ") ?? "not checked yet"}</td>
                    <td className="mono dim">{t.lastCheckedAt ? `${t.lastCheckedAt.replace("T", " ").slice(0, 16)} UTC` : `set ${t.setAt.replace("T", " ").slice(0, 16)} UTC`}</td>
                    <td className="mono">{t.lastCaseId ? <a href={`/case/${t.lastCaseId}`}>{t.lastCaseId}</a> : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {cases.length === 0 ? (
        <div className="notice">
          <h3>No cases yet</h3>
          <p>Run an investigation or wait for the next scheduled scan.</p>
        </div>
      ) : (
        <div className="feed">
          {cases.map((c, i) => (
            <a key={c.id} className="item" href={`/case/${c.id}`} style={{ "--i": i } as CSSProperties}>
              <div>
                <div className="mono" style={{ fontSize: 12 }}>
                  {c.id}
                </div>
                <div className="origin" data-o={c.published ? "published" : c.origin}>
                  {c.published ? "PUBLISHED" : c.origin.toUpperCase()}
                </div>
              </div>
              <div>
                <div>
                  <b>{c.symbol ?? "unknown"}</b> <span className="mono">{c.move ?? ""}</span> <span className="dim">{c.dex ?? ""}</span>
                </div>
                <div className="dim" style={{ fontSize: 12.5 }}>
                  {c.supported.length ? `Consistent with: ${c.supported.join(", ")}` : c.stopReason === "evidence_sufficient" ? "No explanation supported without contradiction" : `Stopped: ${c.stopReason.replaceAll("_", " ")}`}
                  {c.contradicted.length ? ` · ruled out: ${c.contradicted.join(", ")}` : ""}
                </div>
              </div>
              <div className="mono dim" style={{ fontSize: 11, textAlign: "right" }}>
                {c.createdAt.replace("T", " ").slice(0, 16)} UTC
              </div>
            </a>
          ))}
        </div>
      )}
      <footer className="attr">
        <span>
          On-chain market data:{" "}
          <a href={ATTRIBUTION_URL} target="_blank" rel="noreferrer">
            {ATTRIBUTION_TEXT}
          </a>
        </span>
        <span>Findings describe what the data supports. Not financial advice.</span>
      </footer>
    </div>
  );
}

const utc = (iso: string | null) => (iso ? `${iso.replace("T", " ").slice(0, 16)} UTC` : "n/a");

/** Live state of the in-process schedule, read from this server process. */
function AutoScan() {
  const st = scanState;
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
      every {st.everyMin} min · runs since start {st.runs}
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
