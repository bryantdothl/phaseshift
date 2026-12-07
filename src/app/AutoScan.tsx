import { scanState } from "@/lib/server/scan";
import AutoScanView from "./AutoScanView";

/** Live state of the in-process schedule: rendered from this server process, then kept current in the browser. */
export default function AutoScan() {
  const st = scanState;
  return (
    <AutoScanView
      initial={{
        enabled: st.enabled,
        everyMin: st.everyMin,
        running: st.running,
        runs: st.runs,
        lastRunAt: st.lastRunAt,
        lastMode: st.lastMode ?? null,
        lastCaseId: st.lastCaseId ?? null,
        lastSymbol: st.lastSymbol ?? null,
        nextRunAt: st.nextRunAt ?? null,
        lastError: st.lastError ?? null,
      }}
    />
  );
}
