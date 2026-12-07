// Published cases are read from docs/cases when the live archive does not hold them.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { getCase, listCases } from "@/lib/server/store";

const ID = "PS-TESTPUBLISHED1";
const file = join(process.cwd(), "docs", "cases", `${ID}.json`);

describe("published cases", () => {
  afterAll(() => rmSync(file, { force: true }));
  it("loads a committed report by id and lists it as published", async () => {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.KV_REST_API_URL;
    mkdirSync(join(process.cwd(), "docs", "cases"), { recursive: true });
    const report = { id: ID, finishedAt: "2026-12-07T15:03:00.000Z", target: { input: "x", symbol: "TST" }, observations: [], hypotheses: [], stopReason: "evidence_sufficient" };
    writeFileSync(file, JSON.stringify(report));
    expect((await getCase(ID))?.report.id).toBe(ID);
    expect(await getCase("PS-NOTTHERE1")).toBeNull();
    const listed = (await listCases()).find((c) => c.id === ID);
    expect(listed?.published).toBe(true);
  });
  it("ignores a file whose id does not match its name", async () => {
    writeFileSync(file, JSON.stringify({ id: "PS-OTHER1", observations: [], hypotheses: [] }));
    expect(await getCase(ID)).toBeNull();
  });
});
