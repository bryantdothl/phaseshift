import { headers } from "next/headers";
import CopyBlock from "./CopyBlock";
import { MCP_PROTOCOL_VERSIONS, MCP_TOOLS, handleMcp } from "@/lib/server/mcp";
import { scanState } from "@/lib/server/scan";
import { GUARD_RULES } from "@/engine/guard";
import { ATTRIBUTION_TEXT, ATTRIBUTION_URL } from "@/lib/attribution";
import { EXAMPLE_CASE, latestStrongCase, liveExamples, quoteFor, type ExampleToken } from "@/lib/server/examples";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "PHASESHIFT for agents: MCP server and API",
  description: "Connect an AI agent or trading bot to PHASESHIFT over MCP or HTTP. Tools, setup, limits and the allow / review / block contract. Powered by CoinGecko API.",
};


type Schema = { properties?: Record<string, { type?: string; enum?: string[]; description?: string }>; required?: string[] };

async function baseUrl(): Promise<string> {
  const fromEnv = process.env.PUBLIC_BASE_URL?.replace(/\/$/, "");
  if (fromEnv) return fromEnv;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

function exampleArgs(name: string, ex: [ExampleToken, ...ExampleToken[]], caseId: string): Record<string, unknown> {
  const a = ex[0], b = ex[1] ?? ex[0];
  const withQuote = (e: ExampleToken) => (quoteFor(e) === null ? { address: e.token } : { address: e.token, side: "buy", quotePrice: quoteFor(e), sizeUsd: 250 });
  switch (name) {
    case "phaseshift_investigate":
      return { address: a.pool };
    case "phaseshift_fill_check":
      return quoteFor(a) === null ? { address: a.token, side: "buy", quotePrice: 0.003243, sizeUsd: 250 } : withQuote(a);
    case "phaseshift_trade_guard":
      return withQuote(b);
    case "phaseshift_get_case":
      return { id: caseId };
    default:
      return {};
  }
}

export default async function McpPage() {
  const url = await baseUrl();
  const endpoint = `${url}/api/mcp`;
  const keyOk = Boolean(process.env.COINGECKO_API_KEY);
  const ex = liveExamples(2);
  const shown = await latestStrongCase();

  // A real call to this server's own MCP handler, so the example on the page is what an agent receives.
  const sample = (await handleMcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "phaseshift_get_case", arguments: { id: shown.id } } })) as
    | { result?: { structuredContent?: Record<string, unknown> } }
    | null;
  const sc = sample?.result?.structuredContent;
  const sampleText = sc
    ? JSON.stringify(
        {
          id: sc.id,
          dataState: sc.dataState,
          retrievedAt: sc.retrievedAt,
          target: sc.target,
          stopReason: sc.stopReason,
          guard: sc.guard ? { verdict: (sc.guard as { verdict: string }).verdict, reasons: (sc.guard as { reasons: string[] }).reasons } : undefined,
          hypotheses: Array.isArray(sc.hypotheses) ? (sc.hypotheses as { id: string; title: string; status: string }[]).map((h) => `${h.id} ${h.status} · ${h.title}`) : undefined,
          calls: sc.calls,
          attribution: sc.attribution,
        },
        null,
        2,
      )
    : "Case not available on this server.";

  return (
    <div className="shell">
      <div className="top">
        <div className="mark">
          <b>
            PHASE<i>/</i>SHIFT
          </b>
          <span>MCP server</span>
        </div>
        <nav className="nav">
          <a href="/">Investigate</a>
          <a href="/radar">Radar</a>
          <a href="/cases">Case feed</a>
          <a href="/mcp" aria-current="page">
            For agents (MCP)
          </a>
          <a href="/blink">Blink</a>
          <a href="/judges">For judges</a>
        </nav>
      </div>

      <section className="doc">
        <h1>Let your agent ask why a Solana pool moved, before it trades.</h1>
        <p className="lede">
          PHASESHIFT is a Model Context Protocol server. A trading agent sends a token mint or pool address and gets back what the evidence supports, what it rules out, the source call behind every
          number, and one decision it can act on: <b>allow</b>, <b>review</b> or <b>block</b>. No account, no key, read-only. The agent never signs or moves anything.
        </p>

        <p className="server-state" role="status">
          <span data-s="on">Server up</span> · <span data-s={keyOk ? "on" : "warn"}>{keyOk ? "CoinGecko connected" : "CoinGecko key missing"}</span> ·{" "}
          {scanState.enabled ? "new moves investigated within 5 minutes" : "autonomous scan off"} · MCP {MCP_PROTOCOL_VERSIONS[0]} over Streamable HTTP · {MCP_TOOLS.length} tools
        </p>

        <CopyBlock label="Endpoint" text={endpoint} />
      </section>

      <section className="doc">
        <h2>Connect</h2>
        <div className="doc-grid">
          <CopyBlock label="VS Code · .vscode/mcp.json" text={JSON.stringify({ servers: { phaseshift: { type: "http", url: endpoint } } }, null, 2)} />
          <CopyBlock label="Cursor · .cursor/mcp.json" text={JSON.stringify({ mcpServers: { phaseshift: { url: endpoint } } }, null, 2)} />
          <CopyBlock label="Stdio-only clients · via mcp-remote" text={JSON.stringify({ mcpServers: { phaseshift: { command: "npx", args: ["-y", "mcp-remote", endpoint] } } }, null, 2)} />
          <CopyBlock
            label="Any HTTP client · list the tools"
            text={`curl -s -X POST ${endpoint} \\\n  -H 'content-type: application/json' \\\n  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`}
          />
        </div>
        <p className="dim small">
          The server answers JSON-RPC 2.0 on <code>POST /api/mcp</code>, one message or a batch of up to 10. It supports protocol versions {MCP_PROTOCOL_VERSIONS.join(", ")}.
        </p>
      </section>

      <section className="doc">
        <h2>Tools</h2>
        <p className="dim small">This list is read from the running server, so it always matches what an agent receives from tools/list.</p>
        <p className="dim small">
          {ex[0].live
            ? `The example calls use ${ex.map((e) => e.symbol).join(" and ")}, taken from the pools the agent screened as ready in the last few minutes, with quotes at their live price, so they work as written right now.`
            : `The example calls use ${ex[0].symbol}, the token of case ${EXAMPLE_CASE}; once the next screening finds ready pools, they switch to tokens moving now.`}
        </p>
        <div className="tools">
          {MCP_TOOLS.map((t) => {
            const schema = t.inputSchema as unknown as Schema;
            const props = Object.entries(schema.properties ?? {});
            const req = new Set(schema.required ?? []);
            return (
              <article key={t.name} className="tool panel">
                <header>
                  <h3 className="mono">{t.name}</h3>
                  <small>{t.title}</small>
                </header>
                <div className="body">
                  <p>{t.description}</p>
                  {props.length > 0 ? (
                    <div className="scroll-x">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Argument</th>
                          <th>Type</th>
                          <th>Required</th>
                          <th>Meaning</th>
                        </tr>
                      </thead>
                      <tbody>
                        {props.map(([k, v]) => (
                          <tr key={k}>
                            <td className="mono">{k}</td>
                            <td className="mono dim">{v.enum ? v.enum.join(" | ") : v.type}</td>
                            <td className="mono">{req.has(k) ? "yes" : "no"}</td>
                            <td>{v.description ?? ""}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    </div>
                  ) : (
                    <p className="dim small">No arguments.</p>
                  )}
                  <CopyBlock
                    label="Call"
                    text={JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: t.name, arguments: exampleArgs(t.name, ex, shown.id) } }, null, 2)}
                  />
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="doc">
        <h2>The decision contract</h2>
        <p>
          <code>phaseshift_trade_guard</code> and <code>GET /api/guard</code> return an <code>action</code> a bot can branch on. The rules are fixed in code; no language model decides them.
        </p>
        <table className="table contract">
          <thead>
            <tr>
              <th>action</th>
              <th>When</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="mono" data-a="block">
                block
              </td>
              <td>Trade Guard is RED_FLAGS, or the Fill Check returns BLOCK.</td>
            </tr>
            <tr>
              <td className="mono" data-a="review">
                review
              </td>
              <td>Trade Guard is CAUTION or INCOMPLETE, or the Fill Check returns FLAG, NO_MARKET or STALE_MARKET.</td>
            </tr>
            <tr>
              <td className="mono" data-a="allow">
                allow
              </td>
              <td>Trade Guard is NO_RED_FLAGS_FOUND and the Fill Check, if a quote was given, returns PASS.</td>
            </tr>
          </tbody>
        </table>
        <p className="dim small">{GUARD_RULES}</p>
      </section>

      <section className="doc">
        <h2>A real response</h2>
        <p className="dim small">
          <code>phaseshift_get_case</code> on case <a href={`/case/${shown.id}`}>{shown.id}</a>,{" "}
          {shown.createdAt
            ? `the newest complete case on this server (opened ${shown.createdAt.slice(0, 16).replace("T", " ")} UTC ${shown.origin === "autonomous" ? "by the agent on its own" : shown.origin === "mcp" ? "by an agent over MCP" : "by a user"}), produced on live CoinGecko and Solana data${shown.published ? " and archived in the repository" : ""}.`
            : "produced by this server on live CoinGecko and Solana data and archived in the repository."} Shortened here;
          the tool also returns the brief, every check, data quality and limitations.
        </p>
        <CopyBlock label="structuredContent (shortened)" text={sampleText} />
      </section>

      <section className="doc">
        <h2>Plain HTTP, for bots without MCP</h2>
        <div className="scroll-x">
        <table className="table">
          <thead>
            <tr>
              <th>Request</th>
              <th>Returns</th>
              <th>Typical time</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="mono">GET /api/guard?address=&lt;mint&gt;</td>
              <td>Trade Guard verdict, reasons, evidence ids, action. Add side, quotePrice and sizeUsd to include the Fill Check.</td>
              <td className="mono">under 1 s if the same token or pool was investigated in the last 10 min (add fresh=1 to rerun); otherwise 8 to 15 s, 55 s at most</td>
            </tr>
            <tr>
              <td className="mono">GET /api/fill-check?address=&amp;side=&amp;quotePrice=&amp;sizeUsd=</td>
              <td>Quote versus CoinGecko on-chain price with a pool-depth allowance: PASS, FLAG, BLOCK, NO_MARKET, STALE_MARKET.</td>
              <td className="mono">under 1 s</td>
            </tr>
            <tr>
              <td className="mono">POST /api/investigate</td>
              <td>The full report as JSON. Body {"{"}&quot;address&quot;{"}"}, or empty to let the agent pick a pool. Add ?stream=1 for stage-by-stage NDJSON.</td>
              <td className="mono">under 1 s if the same token or pool was investigated in the last 10 min (add fresh=1 to rerun); otherwise 8 to 15 s, 55 s at most</td>
            </tr>
            <tr>
              <td className="mono">GET /api/cases, /api/cases/&lt;id&gt;</td>
              <td>Archived cases; add ?format=md for Markdown.</td>
              <td className="mono">instant</td>
            </tr>
            <tr>
              <td className="mono">GET /api/stream?tokens=&lt;mint&gt;,…</td>
              <td>Live prices for up to 40 tokens as Server-Sent Events, from CoinGecko&apos;s WebSocket, pushed every second while connected.</td>
              <td className="mono">live</td>
            </tr>
            <tr>
              <td className="mono">GET /api/watchlist</td>
              <td>Ready to analyse: the top movers and newest pools screened every 5 minutes for enough history and an unusual move in the last 24 hours, strongest first, with the reason for each pool left out.</td>
              <td className="mono">instant</td>
            </tr>
            <tr>
              <td className="mono">GET /api/radar</td>
              <td>Market radar: Solana pools on three boards (moving now, most volume, new) with flags, price impact of a $1k buy and the verdict of any existing case. Refreshed every 2 minutes in the background.</td>
              <td className="mono">instant</td>
            </tr>
            <tr>
              <td className="mono">GET /api/cases/&lt;id&gt;/followup</td>
              <td>What happened next: the pool's price and liquidity now against the values in the case. Up to 3 CoinGecko calls, cached 5 minutes.</td>
              <td className="mono">under 2 s</td>
            </tr>
            <tr>
              <td className="mono">GET /api/status</td>
              <td>Server health and the autonomous scan state. Makes no data-source calls.</td>
              <td className="mono">instant</td>
            </tr>
            <tr>
              <td className="mono">GET /api/verify</td>
              <td>Live check of every CoinGecko endpoint and the Solana RPC used, statuses only.</td>
              <td className="mono">a few seconds</td>
            </tr>
          </tbody>
        </table>
        </div>
      </section>

      <section className="doc">
        <h2>Limits and guarantees</h2>
        <ul className="plain">
          <li>Investigations (investigate, trade guard): 4 per minute per caller. Fill Check: 60 per minute. A busy caller gets HTTP 429 or a tool error saying so.</li>
          <li>Each investigation is capped at 40 source calls and about 55 seconds. If the Solana RPC is slow, wallet tracing stops early and the eight explanations are still tested.</li>
          <li>This deployment runs on a free plan. After a quiet spell the first request can take about a minute while the server wakes.</li>
          <li>Read-only: no wallet connection, no signing, no fund movement. Statuses describe what the data supports, not proven causes, and are not financial advice.</li>
          <li>Every response carries its data state (LIVE, HISTORICAL or CACHED), retrieval time and attribution.</li>
        </ul>
      </section>

      <footer className="attr">
        <span>
          On-chain market data:{" "}
          <a href={ATTRIBUTION_URL} target="_blank" rel="noreferrer">
            {ATTRIBUTION_TEXT}
          </a>{" "}
          · on-chain checks via Solana JSON-RPC
        </span>
        <span>
          Source:{" "}
          <a href="https://github.com/bryantdothl/phaseshift" target="_blank" rel="noreferrer">
            github.com/bryantdothl/phaseshift
          </a>
        </span>
      </footer>
    </div>
  );
}
