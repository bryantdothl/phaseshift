import type { Provider, SourceCall } from "@/engine/types";

export class BudgetExceeded extends Error {
  constructor(readonly kind: "calls" | "time") {
    super(`${kind} budget exhausted`);
  }
}

/** Shared per-investigation limits. Every outbound request goes through one Budget. */
export class Budget {
  private used = 0;
  readonly startedAt = Date.now();
  constructor(
    readonly maxCalls: number,
    readonly maxRuntimeMs: number,
  ) {}
  get callsUsed(): number {
    return this.used;
  }
  remainingMs(): number {
    return this.maxRuntimeMs - (Date.now() - this.startedAt);
  }
  take(): void {
    if (this.remainingMs() <= 0) throw new BudgetExceeded("time");
    if (this.used >= this.maxCalls) throw new BudgetExceeded("calls");
    this.used += 1;
  }
}

export interface FetchJsonOptions {
  provider: Provider;
  url: string;
  /** Path shown in provenance, without host or credentials. */
  displayEndpoint: string;
  purpose: string;
  headers?: Record<string, string>;
  method?: "GET" | "POST";
  body?: unknown;
  timeoutMs?: number;
  maxRetries?: number;
  /** Retry after a timeout. Off for sources where a slow answer will not get faster (public Solana RPC). Default true. */
  retryOnTimeout?: boolean;
  cacheSeconds?: number;
  budget: Budget;
  newId: () => string;
}

export interface FetchJsonResult {
  call: SourceCall;
  json: unknown | null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * GET/POST JSON with timeout, bounded retries on 429/5xx/network errors, and a provenance record.
 * Never throws for HTTP errors: the failure is recorded in the SourceCall so the agent can reason about it.
 * Throws BudgetExceeded when the investigation budget is gone.
 */
export async function fetchJson(o: FetchJsonOptions): Promise<FetchJsonResult> {
  const maxRetries = o.maxRetries ?? 2;
  const requestedAt = new Date().toISOString();
  let lastStatus: number | null = null;
  let lastError = "";
  const started = Date.now();
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    // The call budget counts source calls, not attempts: a retry of the same call stays inside the time budget only.
    if (attempt === 0) o.budget.take();
    else if (o.budget.remainingMs() <= 0) break;
    const ctrl = new AbortController();
    const timeout = Math.min(o.timeoutMs ?? 10_000, Math.max(1, o.budget.remainingMs()));
    const timer = setTimeout(() => ctrl.abort(), timeout);
    try {
      const res = await fetch(o.url, {
        method: o.method ?? "GET",
        headers: { accept: "application/json", ...(o.body ? { "content-type": "application/json" } : {}), ...o.headers },
        body: o.body ? JSON.stringify(o.body) : undefined,
        signal: ctrl.signal,
        cache: "no-store",
      });
      lastStatus = res.status;
      if (res.ok) {
        const json = await res.json();
        return {
          call: {
            id: o.newId(),
            provider: o.provider,
            endpoint: o.displayEndpoint,
            purpose: o.purpose,
            requestedAt,
            retrievedAt: new Date().toISOString(),
            httpStatus: res.status,
            latencyMs: Date.now() - started,
            ok: true,
            cacheSeconds: o.cacheSeconds,
          },
          json,
        };
      }
      lastError = `HTTP ${res.status}`;
      const retryable = res.status === 429 || res.status >= 500;
      if (!retryable || attempt === maxRetries) break;
      const ra = Number(res.headers.get("retry-after"));
      await sleep(Number.isFinite(ra) && ra > 0 ? Math.min(ra * 1000, 5000) : 500 * 2 ** attempt);
    } catch (e) {
      if (e instanceof BudgetExceeded) throw e;
      const timedOut = e instanceof Error && e.name === "AbortError";
      lastError = timedOut ? `timeout after ${timeout} ms` : "network error";
      if (attempt === maxRetries || (timedOut && o.retryOnTimeout === false)) break;
      await sleep(500 * 2 ** attempt);
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    call: {
      id: o.newId(),
      provider: o.provider,
      endpoint: o.displayEndpoint,
      purpose: o.purpose,
      requestedAt,
      retrievedAt: null,
      httpStatus: lastStatus,
      latencyMs: Date.now() - started,
      ok: false,
      error: lastError,
      cacheSeconds: o.cacheSeconds,
    },
    json: null,
  };
}

/** Parse numeric strings from APIs; returns null for missing or non-finite values. */
export function num(x: unknown): number | null {
  if (x === null || x === undefined || x === "") return null;
  const n = typeof x === "number" ? x : Number(x);
  return Number.isFinite(n) ? n : null;
}
