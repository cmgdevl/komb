import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Komb — Fake Drug Scanner & Outbreak Radar",
  description:
    "AI reads the label. Hard deterministic rules check NAFDAC alerts, blacklists, cloned Greenbook numbers, and local LGA clusters offline.",
  manifest: "/manifest.json",
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
  },
};

export const viewport: Viewport = {
  themeColor: "#0a0a0b",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#0a0a0b] text-[#e4e4e7]">
        {children}
      </body>
    </html>
  );
}
