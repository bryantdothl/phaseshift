import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("publicError", () => {
  it("never shows a bearer token or a long secret", async () => {
    const { publicError } = await import("@/lib/server/redact");
    const leaked = new Error('Headers.append: "Bearer UPSTASH_REDIS_REST_TOKEN="gQAAAAAAAexampleexampleexampleexample1234"" is an invalid header value');
    const out = publicError(leaked, "x");
    expect(out).not.toContain("gQAAAAAAAexample");
    expect(out).toContain("[redacted]");
    expect(publicError(new Error("api_key=abc123def456&x=1"), "x")).not.toContain("abc123def456");
    expect(publicError("plain message", "x")).toBe("plain message");
  });
});

describe("envValue", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("reads a value pasted with quotes or as a whole .env block", async () => {
    const { envValue } = await import("@/lib/server/store");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", '"https://example.upstash.io"');
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", 'UPSTASH_REDIS_REST_URL="https://example.upstash.io"\nUPSTASH_REDIS_REST_TOKEN="tok_123"');
    expect(envValue("UPSTASH_REDIS_REST_URL")).toBe("https://example.upstash.io");
    expect(envValue("UPSTASH_REDIS_REST_TOKEN")).toBe("tok_123");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "plain_token");
    expect(envValue("UPSTASH_REDIS_REST_TOKEN")).toBe("plain_token");
  });
});
