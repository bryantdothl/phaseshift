import { publicError } from "./redact";
/**
 * Keeps a free Render instance awake from the inside. Render stops a free web service after
 * 15 minutes without inbound requests; a request to the service's own public URL passes through
 * Render's edge like any visitor, so pinging it every few minutes keeps the scan loop alive
 * without depending on an outside scheduler. Off when no public URL is known or the interval is 0.
 */
export interface KeepWarmState {
  enabled: boolean;
  url: string | null;
  everyMin: number;
  pings: number;
  lastPingAt: string | null;
  lastStatus: number | null;
  lastError: string | null;
}

const g = globalThis as unknown as { __psWarm?: KeepWarmState };
export const keepWarmState: KeepWarmState = (g.__psWarm ??= {
  enabled: false,
  url: null,
  everyMin: 0,
  pings: 0,
  lastPingAt: null,
  lastStatus: null,
  lastError: null,
});

export function keepWarmUrl(env: Record<string, string | undefined> = process.env): string | null {
  const base = (env.PUBLIC_BASE_URL || env.RENDER_EXTERNAL_URL || "").trim().replace(/\/$/, "");
  return /^https:\/\//.test(base) ? `${base}/api/status?from=keepwarm` : null;
}

export async function pingOnce(url: string, fetcher: typeof fetch = fetch): Promise<void> {
  try {
    const r = await fetcher(url, { cache: "no-store", signal: AbortSignal.timeout(20_000) });
    keepWarmState.lastStatus = r.status;
    keepWarmState.lastError = r.ok ? null : `HTTP ${r.status}`;
  } catch (e) {
    keepWarmState.lastStatus = null;
    keepWarmState.lastError = publicError(e, "ping failed");
  }
  keepWarmState.pings += 1;
  keepWarmState.lastPingAt = new Date().toISOString();
}

/** Delay before the first ping after boot. */
export const KEEPWARM_FIRST_MS = 30_000;

export function startKeepWarm(): void {
  if (keepWarmState.enabled) return;
  const raw = process.env.PHASESHIFT_KEEPWARM_MIN;
  const everyMin = raw === undefined || raw === "" ? 5 : Math.min(Math.max(Number(raw) || 0, 0), 14);
  const url = keepWarmUrl();
  if (!url || everyMin === 0) return;
  Object.assign(keepWarmState, { enabled: true, url, everyMin });
  // First ping 30 s after boot, so the state page shows a real result right away, then every few minutes.
  setTimeout(() => void pingOnce(url), KEEPWARM_FIRST_MS).unref?.();
  setInterval(() => void pingOnce(url), everyMin * 60_000).unref?.();
}
