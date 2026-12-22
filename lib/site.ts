function resolveSiteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return `https://${vercel}`;
  return "http://localhost:3000";
}

export const SITE = {
  name: "Komb",
  url: resolveSiteUrl(),
  title: "Komb: Verify any product before you trust it",
  shortDescription:
    "Scan medicines, packaged foods, cosmetics, electronics, barcodes, or QR codes. Komb checks official alerts, GS1 checksums, SON marks, and the live Greenbook.",
  description:
    "Photograph any packaged product or scan its barcode and QR code. Komb reads the label with AI and runs deterministic checks against NAFDAC public alerts, blacklisted companies, the live NAFDAC Greenbook, SON MANCAP/SONCAP syntax, GS1 GTIN check-digit math, QR domain spoofing, and a 48-hour Kwara LGA outbreak radar.",
  locale: "en_NG",
  keywords: [
    "counterfeit product check Nigeria",
    "fake drugs Nigeria",
    "verify NAFDAC number",
    "NAFDAC Greenbook",
    "SON MANCAP check",
    "EAN barcode checksum",
    "QR counterfeit check",
    "MAS scratch code",
    "Kwara",
    "Ilorin",
  ],
} as const;
