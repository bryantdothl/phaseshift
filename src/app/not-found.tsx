export const metadata = { title: "PHASESHIFT: page not found" };

export default function NotFound() {
  return (
    <div className="shell">
      <div className="top">
        <div className="mark">
          <b>
            PHASE<i>/</i>SHIFT
          </b>
          <span>not found</span>
        </div>
        <nav className="nav">
          <a href="/">Investigate</a>
          <a href="/radar">Radar</a>
          <a href="/cases">Case feed</a>
          <a href="/mcp">For agents (MCP)</a>
          <a href="/blink">Blink</a>
          <a href="/judges">For judges</a>
        </nav>
      </div>

      <section className="doc">
        <h1>This page does not exist.</h1>
        <p className="lede">
          If you followed a case link, the case may have been opened on an earlier run of the server and not published. Published cases always load from the{" "}
          <a href="/cases">case feed</a>. To investigate a token now, paste its mint or pool address on the <a href="/">home page</a>.
        </p>
      </section>
    </div>
  );
}
