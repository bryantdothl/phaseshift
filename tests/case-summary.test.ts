import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { moveTiles, summaryRows } from "@/lib/caseSummary";
import type { InvestigationReport } from "@/engine/types";

const load = (id: string) => JSON.parse(readFileSync(`docs/cases/${id}.json`, "utf8")) as InvestigationReport;

describe("case summary", () => {
  const r = load("PS-MXDF0MI4SV0");
  it("shows the move as three numbers taken from the report", () => {
    const t = moveTiles(r);
    expect(t.map((x) => x.value)).toEqual(["+57.0%", "+35.5%", "−7.44%"]);
    expect(t[0]!.note).toContain("26.8 times");
  });
  it("turns every check into a question with the explanation it fed", () => {
    const rows = summaryRows(r);
    const wash = rows.find((x) => x.key === "wash")!;
    expect(wash.found).toBe("81.5% of the volume came from wallets that bought and also sold (125 wallets did both)");
    expect(wash.link).toMatchObject({ hypId: "H-WSH", outcome: "supports" });
    const funder = rows.find((x) => x.key === "funder")!;
    expect(funder.found).toContain("Only 1 of the 4 top wallets");
    for (const row of rows) {
      expect(r.observations.some((o) => o.id === row.obsId)).toBe(true);
      expect(row.found).not.toMatch(/undefined|NaN/);
    }
  });
  it("works on the other published case too", () => {
    const other = load("PS-MXDWJFPUSM0");
    expect(summaryRows(other).length).toBeGreaterThan(3);
    expect(moveTiles(other).length).toBeGreaterThan(0);
  });
});
