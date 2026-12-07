import type { ReactNode } from "react";

export const metadata = { title: "PHASESHIFT", description: "Market forensics agent for Solana long-tail pools" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
