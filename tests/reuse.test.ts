// Recent cases are served at once instead of investigating the same pool again.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import type { InvestigationReport } from "@/engine/types";
import { recentCase } from "@/lib/server/run";
import { saveCase } from "@/lib/server/store";

const base = JSON.parse(readFileSync("docs/cases/PS-MXDF0MI4SV0.json", "utf8")) as InvestigationReport;

function freshCopy(id: string, finishedAgoSec: number): InvestigationReport {
  const finishedAt = new Date(Date.now() - finishedAgoSec * 1000).toISOString();
  return { ...base, id, finishedAt };
}

describe("recent case reuse", () => {
  afterEach(() => {
    delete process.env.PHASESHIFT_REUSE_MIN;
  });

  it("returns a case for the same pool or token finished inside the window, with its age", async () => {
    await saveCase(freshCopy("PS-REUSE0001", 120), "autonomous");
    const byPool = await recentCase(base.target.pool!);
    expect(byPool?.id).toBe("PS-REUSE0001");
    expect(byPool?.reuse?.ageSec).toBeGreaterThanOrEqual(119);
    const byToken = await recentCase(base.target.token!);
    expect(byToken?.id).toBe("PS-REUSE0001");
  });

  it("ignores cases older than the window and can be turned off", async () => {
    process.env.PHASESHIFT_REUSE_MIN = "1";
    expect(await recentCase("So11111111111111111111111111111111111111112")).toBeNull();
    await saveCase(freshCopy("PS-REUSE0002", 600), "user");
    const r = await recentCase(base.target.pool!);
    expect(r === null || r.id !== "PS-REUSE0002").toBe(true);
    process.env.PHASESHIFT_REUSE_MIN = "0";
    expect(await recentCase(base.target.pool!)).toBeNull();
  });
});
