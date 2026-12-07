import { describe, expect, it } from "vitest";
import { VERDICT_RANK, listTripwires, nextTripwire, scanTick, setTripwire, updateTripwire } from "@/lib/server/store";

describe("tripwires (in-memory store)", () => {
  it("adds, rotates round-robin, records verdicts and caps the list", async () => {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.KV_REST_API_URL;
    expect(await setTripwire("AAAA", "A")).toBe(true);
    expect(await setTripwire("BBBB")).toBe(true);
    expect(await setTripwire("AAAA")).toBe(true); // idempotent
    expect((await listTripwires()).map((t) => t.address)).toEqual(["AAAA", "BBBB"]);
    const first = await nextTripwire();
    const second = await nextTripwire();
    expect([first?.address, second?.address]).toEqual(["AAAA", "BBBB"]);
    await updateTripwire({ ...first!, lastVerdict: "CAUTION" });
    expect((await listTripwires()).find((t) => t.address === "AAAA")?.lastVerdict).toBe("CAUTION");
    for (let i = 0; i < 23; i++) await setTripwire(`W${i}`);
    expect(await setTripwire("FULL")).toBe(false);
    expect((await scanTick()) + 1).toBe(await scanTick());
  });
  it("ranks verdicts so only a worsening fires", () => {
    expect(VERDICT_RANK.RED_FLAGS).toBeGreaterThan(VERDICT_RANK.CAUTION!);
    expect(VERDICT_RANK.CAUTION).toBeGreaterThan(VERDICT_RANK.NO_RED_FLAGS_FOUND!);
    expect(VERDICT_RANK.INCOMPLETE).toBe(VERDICT_RANK.NO_RED_FLAGS_FOUND);
  });
});
