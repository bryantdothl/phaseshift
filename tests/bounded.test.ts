import { describe, expect, it } from "vitest";
import { capMap } from "@/lib/server/bounded";

describe("capMap", () => {
  it("leaves a map under the cap alone", () => {
    const m = new Map([["a", 1], ["b", 2]]);
    capMap(m, 5);
    expect([...m.keys()]).toEqual(["a", "b"]);
  });
  it("drops the oldest entries first", () => {
    const m = new Map<string, number>();
    for (let i = 0; i < 10; i++) m.set(`k${i}`, i);
    capMap(m, 3);
    expect([...m.keys()]).toEqual(["k7", "k8", "k9"]);
  });
  it("treats a re-set key as new once it is deleted first", () => {
    const m = new Map([["a", 1], ["b", 2], ["c", 3]]);
    m.delete("a");
    m.set("a", 4);
    capMap(m, 2);
    expect([...m.keys()]).toEqual(["c", "a"]);
  });
});
