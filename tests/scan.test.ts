// The autonomous loop: one scan at a time, no double scans from two triggers, scheduler starts once.
import { afterEach, describe, expect, it, vi } from "vitest";
import { runScan, scanState, startScheduler } from "@/lib/server/scan";

describe("autonomous scan guards", () => {
  afterEach(() => {
    scanState.running = false;
    scanState.lastRunAt = null;
    vi.useRealTimers();
  });
  it("skips while another scan is running", async () => {
    scanState.running = true;
    const r = await runScan("cron");
    expect(r.mode).toBe("skipped");
    expect(r.reason).toMatch(/already running/);
  });
  it("keeps at least four minutes between investigations, whatever triggers them", async () => {
    scanState.lastRunAt = new Date(Date.now() - 2 * 60_000).toISOString();
    for (const trigger of ["scheduler", "cron", "watchlist"] as const) {
      const r = await runScan(trigger);
      expect(r.mode).toBe("skipped");
      expect(r.reason).toMatch(/less than 4 minutes/);
    }
  });
  it("starts the schedule once and records it without a key", async () => {
    vi.useFakeTimers();
    delete process.env.COINGECKO_API_KEY;
    process.env.PHASESHIFT_SCAN_EVERY_MIN = "30";
    startScheduler();
    startScheduler();
    expect(scanState.enabled).toBe(true);
    expect(scanState.everyMin).toBe(30);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(scanState.lastError).toMatch(/COINGECKO_API_KEY/);
    expect(scanState.runs).toBe(0);
  });
});
