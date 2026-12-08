import type { ReactNode } from "react";
import "./globals.css";

const SITE_DESCRIPTION =
  "An AI agent that works out why a Solana long-tail pool moved: it rebuilds the move from CoinGecko on-chain trades and liquidity events, tests eight explanations and answers allow, review or block. Powered by CoinGecko API.";

export const metadata = {
  metadataBase: new URL(process.env.PUBLIC_BASE_URL || process.env.RENDER_EXTERNAL_URL || "https://phaseshift-2wnj.onrender.com"),
  title: "PHASESHIFT: market forensics for Solana long-tail pools",
  description: SITE_DESCRIPTION,
  openGraph: {
    type: "website",
    siteName: "PHASESHIFT",
    title: "PHASESHIFT: why did this Solana pool move?",
    description: SITE_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: "PHASESHIFT: why did this Solana pool move?",
    description: SITE_DESCRIPTION,
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <p className="site-note">
          Built for the CoinGecko × Superteam Long Tail Hackathon 2026, AI Agents track ·{" "}
          <a href="https://github.com/bryantdothl/phaseshift" target="_blank" rel="noreferrer">
            source on GitHub
          </a>{" "}
          ·{" "}
          <a href="https://github.com/bryantdothl/phaseshift/blob/main/docs/TUTORIAL.md" target="_blank" rel="noreferrer">
            tutorial
          </a>{" "}
          · not affiliated with CoinGecko or Superteam
        </p>
      </body>
    </html>
  );
}
