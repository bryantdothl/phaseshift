import { ImageResponse } from "next/og";
import { getCase } from "@/lib/server/store";

export const runtime = "nodejs";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "PHASESHIFT case card";

const COLORS: Record<string, string> = { RED_FLAGS: "#e0705c", CAUTION: "#f2b33d", NO_RED_FLAGS_FOUND: "#7fc49a", INCOMPLETE: "#8c887e" };

/** Share card for a case link: built only from the stored report. */
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await getCase(id);
  const s = c?.summary;
  const verdict = c?.report.guard?.verdict ?? "INCOMPLETE";
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#0e0f0e", color: "#e8e6df", padding: 64, fontFamily: "monospace" }}>
        <div style={{ display: "flex", fontSize: 28, letterSpacing: 10 }}>
          PHASE<span style={{ color: "#f2b33d" }}>/</span>SHIFT
          <span style={{ marginLeft: 24, fontSize: 22, letterSpacing: 2, color: "#8c887e" }}>{id}</span>
        </div>
        {s ? (
          <div style={{ display: "flex", flexDirection: "column", marginTop: 56 }}>
            <div style={{ display: "flex", fontSize: 76, fontWeight: 700 }}>
              {s.symbol ?? "token"} <span style={{ marginLeft: 28, color: s.move?.startsWith("-") ? "#e0705c" : "#7fc49a" }}>{s.move ?? ""}</span>
            </div>
            <div style={{ display: "flex", marginTop: 28, fontSize: 30, color: COLORS[verdict], border: `2px solid ${COLORS[verdict]}`, padding: "8px 18px", alignSelf: "flex-start" }}>
              TRADE GUARD · {verdict.replaceAll("_", " ")}
            </div>
            <div style={{ display: "flex", marginTop: 36, fontSize: 28, color: "#b4b1a7", fontFamily: "sans-serif" }}>
              {s.supported.length ? `Consistent with: ${s.supported.join(", ")}` : "No explanation supported without contradiction"}
            </div>
            {s.contradicted.length > 0 && (
              <div style={{ display: "flex", marginTop: 12, fontSize: 24, color: "#8c887e", fontFamily: "sans-serif" }}>Ruled out: {s.contradicted.join(", ")}</div>
            )}
          </div>
        ) : (
          <div style={{ display: "flex", marginTop: 80, fontSize: 48 }}>Case not found</div>
        )}
        <div style={{ display: "flex", marginTop: "auto", fontSize: 22, color: "#8c887e" }}>Powered by CoinGecko API (coingecko.com/en/api) · on-chain checks via Solana RPC</div>
      </div>
    ),
    size,
  );
}
