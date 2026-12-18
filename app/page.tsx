import { KombScanner } from "@/components/KombScanner";
import { getCatalogSummary } from "@/lib/seed-store";

export default function HomePage() {
  const catalog = getCatalogSummary();
  return <KombScanner catalog={catalog} />;
}
