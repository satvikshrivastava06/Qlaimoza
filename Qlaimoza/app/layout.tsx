import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Qlaimoza — Autonomous Legal, Liquidity & Crowd Intelligence Platform",
  description:
    "An autonomous multi-agent legal defense swarm that fights insurance claim denials using AI against AI.",
  icons: {
    icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🛡️</text></svg>",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-slate-950 text-slate-100 antialiased">
        {children}
      </body>
    </html>
  );
}
