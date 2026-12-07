import "server-only";
import { runInvestigation, NotConfigured } from "./run";
import { nextReadyPool } from "./watchlist";
import { VERDICT_RANK, nextTripwire, recentlyScanned, scanTick, summarize, updateTripwire, type CaseSummary } from "./store";
import { notifyCase } from "./notify";

export type ScanTrigger = "scheduler" | "cron" | "watchlist";

export interface ScanOutcome {
  mode: "tripwire" | "discovery" | "skipped";
  trigger: ScanTrigger;
  case?: CaseSummary;
  address?: string;
  before?: string | null;
  after?: string;
  fired?: boolean;
  alert?: unknown;
  reason?: string;
}

/** What the autonomous loop has done since this server started. Shown at /api/status and on the case feed. */
export interface ScanState {
  enabled: boolean;
  everyMin: number;
  startedAt: string | null;
  running: boolean;
  runs: number;
  lastRunAt: string | null;
  lastTrigger: ScanTrigger | null;
  lastMode: ScanOutcome["mode"] | null;
  lastCaseId: string | null;
  lastSymbol: string | null;
  lastError: string | null;
  nextRunAt: string | null;
}

const g = globalThis as unknown as { __psScan?: ScanState };
export const scanState: ScanState = (g.__psScan ??= {
  enabled: false,
  everyMin: 30,
  startedAt: null,
  running: false,
  runs: 0,
  lastRunAt: null,
  lastTrigger: null,
  lastMode: null,
  lastCaseId: null,
  lastSymbol: null,
  lastError: null,
  nextRunAt: null,
});

/** Two triggers (the in-process schedule and the external cron) must not investigate twice within this gap. */
/** Smallest gap between two autonomous investigations, whatever triggers them (protects the API budget). */
const MIN_GAP_MS = 4 * 60_000;

/**
 * One autonomous step. Odd ticks re-investigate the next tripwire and alert only if its Trade Guard verdict got worse;
 * even ticks (or when no tripwire is set) discover a new pool, skipping pools investigated in the last 6 hours.
 */
export async function runScan(trigger: ScanTrigger): Promise<ScanOutcome> {
  if (scanState.running) return { mode: "skipped", trigger, reason: "a scan is already running" };
  if (scanState.lastRunAt && Date.now() - Date.parse(scanState.lastRunAt) < MIN_GAP_MS) {
    return { mode: "skipped", trigger, reason: `last scan was less than ${MIN_GAP_MS / 60_000} minutes ago` };
  }
  scanState.running = true;
  scanState.lastRunAt = new Date().toISOString();
  scanState.lastTrigger = trigger;
  try {
    const tick = await scanTick();
    // A watchlist trigger means a newly ready pool is waiting: investigate it, do not spend the turn on a tripwire.
    const trip = trigger !== "watchlist" && tick % 2 === 1 ? await nextTripwire() : null;
    let out: ScanOutcome;
    if (trip) {
      const report = await runInvestigation({ address: trip.address }, { origin: "autonomous" });
      const s = summarize(report, "autonomous");
      const before = trip.lastVerdict;
      const now = report.guard.verdict;
      const worsened = before !== undefined && (VERDICT_RANK[now] ?? 0) > (VERDICT_RANK[before] ?? 0);
      const firstRed = before === undefined && now === "RED_FLAGS";
      await updateTripwire({ ...trip, lastVerdict: now, lastCaseId: report.id, lastCheckedAt: report.finishedAt });
      const alert = worsened || firstRed ? await notifyCase({ ...s, id: report.id }) : { telegram: "skipped", discord: "skipped" };
      out = { mode: "tripwire", trigger, address: trip.address, before: before ?? null, after: now, fired: worsened || firstRed, case: s, alert };
    } else {
      // Prefer the strongest pool the watchlist already screened as ready; otherwise let the agent discover one.
      const ready = await nextReadyPool((p) => recentlyScanned(p));
      const report = ready
        ? await runInvestigation({ address: ready }, { origin: "autonomous" })
        : await runInvestigation({}, { origin: "autonomous", skipPool: (p) => recentlyScanned(p) });
      const s = summarize(report, "autonomous");
      const alert = report.hypotheses.length ? await notifyCase(s) : { telegram: "skipped", discord: "skipped" };
      out = { mode: "discovery", trigger, case: s, alert };
    }
    scanState.runs += 1;
    scanState.lastMode = out.mode;
    scanState.lastCaseId = out.case?.id ?? null;
    scanState.lastSymbol = out.case?.symbol ?? null;
    scanState.lastError = null;
    return out;
  } catch (e) {
    scanState.lastError = e instanceof NotConfigured ? e.message : e instanceof Error ? e.message.slice(0, 200) : "unknown error";
    throw e;
  } finally {
    scanState.running = false;
  }
}

/**
 * Starts the in-process schedule. Render runs `next start` as one long-lived process, so a timer keeps scanning
 * around the clock while the server is awake; the keepalive workflow keeps the free instance awake.
 */
const FIRST_RUN_MS = 60_000;

export function startScheduler(): void {
  if (scanState.enabled) return;
  const everyMin = Math.min(Math.max(Number(process.env.PHASESHIFT_SCAN_EVERY_MIN) || 15, 10), 24 * 60);
  scanState.enabled = true;
  scanState.everyMin = everyMin;
  scanState.startedAt = new Date().toISOString();
  const tick = async () => {
    scanState.nextRunAt = new Date(Date.now() + everyMin * 60_000).toISOString();
    if (!process.env.COINGECKO_API_KEY) {
      scanState.lastError = "COINGECKO_API_KEY is not configured on the server";
      return;
    }
    try {
      const r = await runScan("scheduler");
      console.log(`[phaseshift] scheduled scan: ${r.mode}${r.case ? ` ${r.case.id} ${r.case.symbol ?? ""}` : ""}${r.reason ? ` (${r.reason})` : ""}`);
    } catch {
      console.error(`[phaseshift] scheduled scan failed: ${scanState.lastError}`);
    }
  };
  // First run one minute after boot, so a deploy or a wake-up is not slowed by an investigation.
  scanState.nextRunAt = new Date(Date.now() + FIRST_RUN_MS).toISOString();
  setTimeout(() => {
    void tick();
    setInterval(() => void tick(), everyMin * 60_000).unref?.();
  }, FIRST_RUN_MS).unref?.();
}
