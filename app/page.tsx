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

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ nrn?: string; name?: string }>;
}) {
  const catalog = getCatalogSummary();
  const params = await searchParams;
  const initialRegNo = typeof params.nrn === "string" ? params.nrn.trim().slice(0, 40) : "";
  const initialProductName = typeof params.name === "string" ? params.name.trim().slice(0, 160) : "";

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, "\\u003c"),
        }}
      />
      <KombScanner
        catalog={catalog}
        initialRegNo={initialRegNo}
        initialProductName={initialProductName}
      />
    </>
  );
}
