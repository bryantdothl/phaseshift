import { describe, expect, it } from "vitest";
import { GET as guardGet, POST as guardPost, OPTIONS as guardOptions } from "@/app/api/actions/guard/route";
import { POST as recordPost } from "@/app/api/actions/record/route";
import { GET as actionsJson } from "@/app/actions.json/route";

const MINT = "A48KeWUuiDSdRQBqAFssgyYATDuBv7cer54V2JSDpump";

describe("Solana Action (Blink) endpoints", () => {
  it("GET describes the action with an input, absolute icon and spec headers", async () => {
    const r = await guardGet(new Request("https://ps.example/api/actions/guard"));
    expect(r.status).toBe(200);
    expect(r.headers.get("access-control-allow-origin")).toBe("*");
    expect(r.headers.get("x-blockchain-ids")).toContain("solana:");
    const j = await r.json();
    expect(j.type).toBe("action");
    expect(j.icon).toMatch(/^https?:\/\/.+\.png$/);
    expect(j.links.actions[0].type).toBe("post");
    expect(j.links.actions[0].href).toContain("{address}");
    expect(j.links.actions[0].parameters[0].patternDescription).toBeTruthy();
    expect(j.description).toContain("Powered by CoinGecko API");
  });
  it("GET with an address presets a single button", async () => {
    const j = await (await guardGet(new Request(`https://ps.example/api/actions/guard?address=${MINT}`))).json();
    expect(j.links.actions).toHaveLength(1);
    expect(j.links.actions[0].href).toContain(MINT);
    expect(j.links.actions[0].parameters).toBeUndefined();
  });
  it("answers OPTIONS and rejects a bad address with an ActionError", async () => {
    expect((await guardOptions()).status).toBe(204);
    const r = await guardPost(new Request("https://ps.example/api/actions/guard?address=nope", { method: "POST", body: "{}" }));
    expect(r.status).toBe(400);
    expect((await r.json()).message).toBeTruthy();
  });
  it("record rejects an invalid account", async () => {
    const r = await recordPost(new Request("https://ps.example/api/actions/record?case=X", { method: "POST", body: JSON.stringify({ account: "bad" }) }));
    expect(r.status).toBe(400);
  });
  it("actions.json maps the action paths", async () => {
    const j = await (await actionsJson()).json();
    expect(j.rules.some((x: { apiPath: string }) => x.apiPath === "/api/actions/**")).toBe(true);
  });
});
