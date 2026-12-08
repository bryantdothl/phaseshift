import { ImageResponse } from "next/og";

export const runtime = "nodejs";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "PHASESHIFT: why did this Solana pool move? An AI agent that answers allow, review or block, built on CoinGecko on-chain data";

const AMBER = "#f2b33d";
const INK = "#e8e6df";
const DIM = "#8c887e";

/** Share card for the site itself (home page links on X, Telegram, Discord). Static text only. */
export default function Image() {
  const chip = (label: string, color: string) => (
    <div style={{ display: "flex", fontSize: 30, color, border: `2px solid ${color}`, padding: "8px 22px", marginRight: 18 }}>{label}</div>
  );
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#0e0f0e", color: INK, padding: 64, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", fontSize: 30, letterSpacing: 12, fontFamily: "monospace" }}>
          PHASE<span style={{ color: AMBER }}>/</span>SHIFT
          <span style={{ marginLeft: 26, fontSize: 22, letterSpacing: 2, color: DIM }}>market forensics · solana long tail</span>
        </div>
        <div style={{ display: "flex", marginTop: 64, fontSize: 72, fontWeight: 700, lineHeight: 1.08 }}>Why did this Solana pool move?</div>
        <div style={{ display: "flex", marginTop: 26, fontSize: 32, color: "#b4b1a7", lineHeight: 1.35 }}>
          An AI agent rebuilds the move from trades and liquidity events, tests eight explanations and gives a bot one answer
        </div>
        <div style={{ display: "flex", marginTop: 40 }}>
          {chip("ALLOW", "#7fc49a")}
          {chip("REVIEW", AMBER)}
          {chip("BLOCK", "#e0705c")}
        </div>
        <div style={{ display: "flex", marginTop: "auto", fontSize: 22, color: DIM }}>
          Powered by CoinGecko API · on-chain checks via Solana RPC · Long Tail Hackathon 2026, AI Agents track
        </div>
      </div>
    ),
    size,
  );
}
