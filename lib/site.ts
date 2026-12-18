/** Public site facts shared by metadata, robots.txt, the sitemap and structured data. */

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
  title: "Komb — Check any medicine pack before you take it",
  shortDescription:
    "Photograph both sides of a medicine pack. Komb checks it against NAFDAC alerts, blacklisted companies and the Greenbook.",
  description:
    "Photograph the front and back of a medicine pack and Komb reads the label, then checks it against NAFDAC public alerts, blacklisted companies and NAFDAC Greenbook records. A shared 48-hour radar warns your Kwara LGA when a suspect batch keeps turning up. Manual checks work offline.",
  locale: "en_NG",
  keywords: [
    "fake drugs Nigeria",
    "counterfeit medicine check",
    "NAFDAC alert",
    "NAFDAC Greenbook",
    "NAFDAC registration number check",
    "MAS scratch code",
    "falsified medicine",
    "Kwara",
    "Ilorin",
    "medicine safety",
  ],
} as const;
