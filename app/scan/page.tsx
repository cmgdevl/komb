import type { Metadata } from "next";
import { KombScanner } from "@/components/KombScanner";
import type { ProductCategory } from "@/lib/product-codes";
import { ProductCategorySchema } from "@/lib/schemas";
import { getCatalogSummary } from "@/lib/seed-store";

export const metadata: Metadata = {
  title: "Scanner",
  description:
    "Photograph any packaged product or enter its NAFDAC number, EAN/UPC barcode, SON mark, or QR link for deterministic verification.",
};

export default async function ScanPage({
  searchParams,
}: {
  searchParams: Promise<{ nrn?: string; name?: string; code?: string; category?: string }>;
}) {
  const catalog = getCatalogSummary();
  const params = await searchParams;
  const initialRegNo = typeof params.nrn === "string" ? params.nrn.trim().slice(0, 40) : "";
  const initialCode = typeof params.code === "string" ? params.code.trim().slice(0, 320) : "";
  const initialProductName = typeof params.name === "string" ? params.name.trim().slice(0, 160) : "";
  const parsedCategory = ProductCategorySchema.safeParse(params.category);
  const initialCategory: ProductCategory = parsedCategory.success ? parsedCategory.data : "medicine";

  return (
    <KombScanner
      catalog={catalog}
      initialRegNo={initialRegNo}
      initialCode={initialCode}
      initialProductName={initialProductName}
      initialCategory={initialCategory}
    />
  );
}
