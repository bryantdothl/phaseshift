import { scanState } from "@/lib/server/scan";

const utc = (iso: string | null) => (iso ? `${iso.replace("T", " ").slice(0, 16)} UTC` : "n/a");

/** Live state of the in-process schedule, read from this server process. */
export default function AutoScan() {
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
      new ready pools within 5 min, timer every {st.everyMin} min · runs since start {st.runs}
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
