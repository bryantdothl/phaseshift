import type { ReactNode } from "react";
import "./globals.css";

export const metadata = {
  title: "PHASESHIFT: market forensics for Solana long-tail pools",
  description: "Reconstructs unusual Solana pool moves from timestamped evidence and tests competing explanations. Powered by CoinGecko API.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
