import { describe, expect, it, vi } from "vitest";
import { keepWarmState, keepWarmUrl, pingOnce } from "@/lib/server/keepwarm";

describe("keep warm", () => {
  it("uses the public https URL and ignores anything else", () => {
    expect(keepWarmUrl({ RENDER_EXTERNAL_URL: "https://x.onrender.com/" })).toBe("https://x.onrender.com/api/status?from=keepwarm");
    expect(keepWarmUrl({ PUBLIC_BASE_URL: "https://a.example", RENDER_EXTERNAL_URL: "https://b.example" })).toBe("https://a.example/api/status?from=keepwarm");
    expect(keepWarmUrl({ PUBLIC_BASE_URL: "http://localhost:3000" })).toBeNull();
    expect(keepWarmUrl({})).toBeNull();
  });
  it("records each ping", async () => {
    const before = keepWarmState.pings;
    await pingOnce("https://x/api/status", vi.fn(async () => new Response("{}", { status: 200 })) as unknown as typeof fetch);
    expect(keepWarmState.pings).toBe(before + 1);
    expect(keepWarmState.lastStatus).toBe(200);
    await pingOnce("https://x/api/status", vi.fn(async () => { throw new Error("down"); }) as unknown as typeof fetch);
    expect(keepWarmState.lastError).toBe("down");
  });
});
