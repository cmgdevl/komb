import { KombScanner } from "@/components/KombScanner";
import { getCatalogSummary } from "@/lib/seed-store";
import { SITE } from "@/lib/site";

const structuredData = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: SITE.name,
  url: `${SITE.url}/`,
  description: SITE.description,
  applicationCategory: "HealthApplication",
  operatingSystem: "Any (web browser)",
  inLanguage: "en-NG",
  image: `${SITE.url}/brand/png/komb-app-icon-512.png`,
  areaServed: { "@type": "State", name: "Kwara State, Nigeria" },
};

export default function HomePage() {
  const catalog = getCatalogSummary();
  return (
    <>
      <script
        type="application/ld+json"
        // Static, server-built JSON; "<" is escaped so the data cannot close the script tag.
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, "\\u003c"),
        }}
      />
      <KombScanner catalog={catalog} />
    </>
  );
}
