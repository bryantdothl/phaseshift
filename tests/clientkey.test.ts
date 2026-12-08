import { describe, expect, it } from "vitest";
import { clientKey } from "@/lib/server/ratelimit";

const req = (h: Record<string, string>) => new Request("https://x.test/api", { headers: h });

describe("clientKey", () => {
  it("prefers the address Cloudflare sets over anything in X-Forwarded-For", () => {
    expect(clientKey(req({ "true-client-ip": "203.0.113.7", "x-forwarded-for": "1.2.3.4, 203.0.113.7" }))).toBe("203.0.113.7");
    expect(clientKey(req({ "cf-connecting-ip": "203.0.113.8", "x-forwarded-for": "9.9.9.9" }))).toBe("203.0.113.8");
  });
  it("ignores a spoofed first X-Forwarded-For entry and keys on the last hop", () => {
    expect(clientKey(req({ "x-forwarded-for": "6.6.6.6, 198.51.100.4" }))).toBe("198.51.100.4");
    expect(clientKey(req({ "x-forwarded-for": "7.7.7.7, 198.51.100.4" }))).toBe("198.51.100.4");
  });
  it("falls back to X-Real-IP, then a fixed local key", () => {
    expect(clientKey(req({ "x-real-ip": "192.0.2.1" }))).toBe("192.0.2.1");
    expect(clientKey(req({}))).toBe("local");
  });
});
