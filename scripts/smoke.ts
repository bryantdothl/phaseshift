/**
 * Post-deploy smoke test: checks every public surface of a PHASESHIFT deployment and prints a pass/fail table.
 *   npm run smoke -- https://<deployment>
 * Optional: SMOKE_TOKEN=<token mint> to run one live investigation (uses CoinGecko quota).
 */
const base = (process.argv[2] ?? process.env.PHASESHIFT_URL ?? "").replace(/\/$/, "");
if (!/^https?:\/\//.test(base)) {
  console.error("usage: npm run smoke -- https://<deployment>");
  process.exit(1);
}

type Row = { check: string; ok: boolean; detail: string };
const rows: Row[] = [];
const add = (check: string, ok: boolean, detail: string) => rows.push({ check, ok, detail });

async function get(path: string, init?: RequestInit) {
  const t = Date.now();
  const res = await fetch(base + path, { ...init, redirect: "manual" });
  return { res, ms: Date.now() - t };
}

async function main() {
  const home = await get("/");
  const html = await home.res.text();
  add("Home page public", home.res.status === 200 && html.includes("PHASE"), `HTTP ${home.res.status}${home.res.status === 401 || home.res.status === 302 ? " (deployment protection is on)" : ""}`);
  add("CoinGecko attribution on page", /Data provided by(<!-- -->)?\s*(<!-- -->)?\s*<a[^>]*coingecko\.com[^>]*>CoinGecko<\/a>/.test(html), "\"Data provided by CoinGecko\" linked to coingecko.com");
  add("Security headers", home.res.headers.get("x-content-type-options") === "nosniff", home.res.headers.get("x-frame-options") ?? "missing");

  const v = await get("/api/verify");
  if (v.res.status === 200) {
    const j = (await v.res.json()) as { results: { endpoint: string; ok: boolean; httpStatus: number | null; detail: string }[] };
    for (const r of j.results) add(`verify ${r.endpoint}`, r.ok, `HTTP ${r.httpStatus ?? "ERR"} · ${r.detail}`);
  } else {
    add("/api/verify", false, `HTTP ${v.res.status} ${(await v.res.text()).slice(0, 120)}`);
  }

  const cases = await get("/api/cases");
  const cj = cases.res.status === 200 ? ((await cases.res.json()) as { store: string; cases: unknown[] }) : null;
  add("Case archive", cj?.store === "redis", cj ? `store=${cj.store}, ${cj.cases.length} cases${cj.store !== "redis" ? " (set UPSTASH_* for persistent links)" : ""}` : `HTTP ${cases.res.status}`);
  add("Case feed page", (await get("/cases")).res.status === 200, "/cases");
  add("Tripwire list", (await get("/api/tripwire")).res.status === 200, "/api/tripwire");

  const mcp = await get("/api/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
  const mj = mcp.res.status === 200 ? ((await mcp.res.json()) as { result?: { tools?: unknown[] } }) : null;
  add("MCP tools/list", (mj?.result?.tools?.length ?? 0) === 5, `${mj?.result?.tools?.length ?? 0} tools`);
  const fc = await get("/api/fill-check?address=So11111111111111111111111111111111111111112&side=buy&quotePrice=0");
  add("Fill check input validation", fc.res.status === 400, `HTTP ${fc.res.status}`);

  const cron = await get("/api/cron/scan");
  add("Cron endpoint protected", cron.res.status === 401, `HTTP ${cron.res.status} without secret${cron.res.status === 503 ? "" : ""}`);

  const bad = await get("/api/investigate", { method: "POST", headers: { "content-type": "application/json" }, body: "{\"address\":5}" });
  add("Input validation", bad.res.status === 400, `HTTP ${bad.res.status}`);

  const token = process.env.SMOKE_TOKEN;
  if (token) {
    const g = await get(`/api/guard?address=${encodeURIComponent(token)}`);
    const gj = g.res.status === 200 ? ((await g.res.json()) as { verdict: string; caseId: string; reasons: string[] }) : null;
    add("Live guard + investigation", !!gj?.verdict, gj ? `${gj.verdict} · ${gj.caseId} · ${(g.ms / 1000).toFixed(1)}s · ${gj.reasons[0] ?? ""}` : `HTTP ${g.res.status}`);
    if (gj?.caseId) {
      add("Case permalink", (await get(`/case/${gj.caseId}`)).res.status === 200, `/case/${gj.caseId}`);
      add("Share card", (await get(`/case/${gj.caseId}/opengraph-image`)).res.headers.get("content-type")?.includes("image/png") ?? false, "opengraph-image");
      add("Markdown export", (await get(`/api/cases/${gj.caseId}?format=md`)).res.status === 200, "?format=md");
    }
  }

  const w = Math.max(...rows.map((r) => r.check.length));
  for (const r of rows) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.check.padEnd(w)}  ${r.detail}`);
  const failed = rows.filter((r) => !r.ok).length;
  console.log(`\n${rows.length - failed}/${rows.length} passed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error("smoke failed:", e instanceof Error ? e.message : e);
  process.exit(1);
});
