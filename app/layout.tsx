import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SitePulse AI · Website intelligence",
  description:
    "Audit page performance, compare releases and prioritize improvements.",
  icons: { icon: "/favicon.svg" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
