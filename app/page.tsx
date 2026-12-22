import { redirect } from "next/navigation";
import { KombLanding } from "@/components/KombLanding";
import { getCatalogSummary } from "@/lib/seed-store";
import { SITE } from "@/lib/site";

const structuredData = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: SITE.name,
  url: `${SITE.url}/`,
  description: SITE.description,
  applicationCategory: "UtilitiesApplication",
  operatingSystem: "Any (web browser)",
  inLanguage: "en-NG",
  image: `${SITE.url}/brand/png/komb-app-icon-512.png`,
  areaServed: { "@type": "State", name: "Kwara State, Nigeria" },
};

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ nrn?: string; name?: string; code?: string; category?: string }>;
}) {
  const params = await searchParams;
  if (params.nrn || params.name || params.code || params.category) {
    const query = new URLSearchParams();
    if (params.nrn) query.set("nrn", params.nrn);
    if (params.name) query.set("name", params.name);
    if (params.code) query.set("code", params.code);
    if (params.category) query.set("category", params.category);
    redirect(`/scan?${query.toString()}`);
  }

  const catalog = getCatalogSummary();

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, "\\u003c"),
        }}
      />
      <KombLanding catalog={catalog} />
    </>
  );
}
