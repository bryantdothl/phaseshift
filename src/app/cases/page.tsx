import type { CSSProperties } from "react";
import { listCases, listTripwires, storeKind } from "@/lib/server/store";
import AutoScan from "../AutoScan";
import LiveRefresh from "../LiveRefresh";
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
          <a href="/radar">Radar</a>
          <a href="/cases">Case feed</a>
          <a href="/mcp">For agents (MCP)</a>
          <a href="/blink">Blink</a>
          <a href="/judges">For judges</a>
        </nav>
      </div>
      <p className="dim" style={{ marginTop: 16 }}>
        Investigations opened by people, by other agents over MCP, and by PHASESHIFT itself on its scheduled scan.{" "}
        {kind === "memory" ? "Live archive is in-memory on this deployment (resets on restart); published cases are stored in the repository and always load." : "Cases are stored in Upstash Redis and survive restarts; published cases are also kept in the repository."}
      </p>
      <AutoScan />
      <LiveRefresh everyMs={5000} />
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
                  <b>{c.symbol ?? "unknown"}</b>{" "}
                  {c.move && <span className="mono" title="price change over the investigation window">{c.move.startsWith("-") ? c.move : `+${c.move}`} in window</span>}{" "}
                  <span className="dim">{c.dex ?? ""}</span>{" "}
                  {c.guard && (
                    <span className="vchip" data-v={c.guard} title="Trade Guard verdict and the action a bot takes">
                      {c.guard.replaceAll("_", " ")} · {c.guard === "RED_FLAGS" ? "block" : c.guard === "NO_RED_FLAGS_FOUND" ? "allow" : "review"}
                    </span>
                  )}
                </div>
                <div className="dim" style={{ fontSize: 12.5 }}>
                  {c.supported.length ? `Consistent with: ${c.supported.join(", ")}` : c.stopReason === "evidence_sufficient" ? "No explanation supported without contradiction" : c.stopReason === "no_anomaly" ? "No unusual move to investigate; on-chain safety checks only" : `Stopped: ${c.stopReason.replaceAll("_", " ")}`}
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

