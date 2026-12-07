import type { ReactNode } from "react";
import "./globals.css";

export const metadata = {
  title: "PHASESHIFT: market forensics for Solana long-tail pools",
  description: "Reconstructs unusual Solana pool moves from timestamped evidence and tests competing explanations. Powered by CoinGecko API.",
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
