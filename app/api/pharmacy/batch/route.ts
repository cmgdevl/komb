import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { approvedAlerts } from "@/lib/alert-watch";
import {
  ProductCategorySchema,
  type VerdictLevel,
  type VisionExtractedPack,
} from "@/lib/schemas";
import { verifyProductPack } from "@/lib/verification-engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BatchPackItemSchema = z.object({
  product_category: ProductCategorySchema.optional(),
  product_name: z.string().max(160).optional().nullable(),
  active_ingredient: z.string().max(160).optional().nullable(),
  nafdac_reg_no: z.string().max(40).optional().nullable(),
  son_cert_no: z.string().max(40).optional().nullable(),
  barcode_gtin: z.string().max(32).optional().nullable(),
  qr_url: z.string().max(320).optional().nullable(),
  batch_no: z.string().max(60).optional().nullable(),
  exp_date: z.string().max(30).optional().nullable(),
  stated_manufacturer: z.string().max(160).optional().nullable(),
  quantity: z.number().int().min(1).max(100_000).optional(),
});

const PharmacyBatchSchema = z.object({
  lga: z.string().min(1).max(80).default("Ilorin South"),
  supplier: z.string().max(160).optional(),
  items: z.array(BatchPackItemSchema).min(1).max(100),
});

export async function POST(req: NextRequest) {
  const startedAt = performance.now();
  const parsed = PharmacyBatchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      {
        error_code: "INVALID_REQUEST",
        message: "Provide lga and 1 to 100 product carton entries.",
        issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
      { status: 400 }
    );
  }

  const extraAlerts = await approvedAlerts();
  const { lga, supplier, items } = parsed.data;
  const counts: Record<VerdictLevel, number> = {
    STOP_DO_NOT_TAKE: 0,
    CAUTION_CHECK_FURTHER: 0,
    INCOMPLETE_PHOTO: 0,
    NO_ALERT_VERIFY_MAS: 0,
  };

  const results = items.map((item, index) => {
    const category = item.product_category;
    const pack: VisionExtractedPack = {
      is_medicine_pack: !category || category === "medicine",
      is_scannable_product: true,
      ...(category ? { product_category: category } : {}),
      image_quality: "good",
      nrn_panel_visible: true,
      manufacturer_panel_visible: true,
      is_small_blister_or_vial: false,
      product_name: item.product_name?.trim() || null,
      active_ingredient: item.active_ingredient?.trim() || null,
      strength: null,
      nafdac_reg_no: item.nafdac_reg_no?.trim() || null,
      son_cert_no: item.son_cert_no?.trim() || null,
      barcode_gtin: item.barcode_gtin?.trim() || null,
      qr_url: item.qr_url?.trim() || null,
      serial_no: null,
      seal_intact: null,
      batch_no: item.batch_no?.trim() || null,
      mfg_date: null,
      exp_date: item.exp_date?.trim() || null,
      stated_manufacturer: item.stated_manufacturer?.trim() || null,
      has_physical_factory_address: null,
      has_mas_scratch_panel: null,
      mas_vendor_hint: null,
      unreadable_fields: [],
      low_confidence_fields: [],
    };
    const verification = verifyProductPack(pack, { lga, extra_alerts: extraAlerts });
    counts[verification.verdict] += 1;
    const topFinding =
      verification.findings.find((f) => f.severity === "CRITICAL") ??
      verification.findings.find((f) => f.severity === "WARNING") ??
      verification.findings[0] ??
      null;

    return {
      row_index: index + 1,
      quantity: item.quantity ?? 1,
      product_category: verification.product_category ?? "medicine",
      product_name: pack.product_name || "Unnamed product",
      nafdac_reg_no: pack.nafdac_reg_no,
      barcode_gtin: pack.barcode_gtin,
      son_cert_no: pack.son_cert_no,
      batch_no: pack.batch_no,
      exp_date: pack.exp_date,
      stated_manufacturer: pack.stated_manufacturer,
      verdict: verification.verdict,
      headline: verification.headline,
      top_finding_code: topFinding?.code ?? null,
      top_finding_title: topFinding?.title ?? null,
      greenbook_match: verification.greenbook_comparison?.match ?? null,
      official_owner: verification.greenbook_comparison
        ? `${verification.greenbook_comparison.official_product} (${verification.greenbook_comparison.official_manufacturer})`
        : null,
    };
  });

  const elapsedMs = Math.max(1, Math.round(performance.now() - startedAt));
  return NextResponse.json({
    batch_id: `KMB-STK-${randomBytes(3).toString("hex").toUpperCase()}`,
    checked_at: new Date().toISOString(),
    lga,
    supplier: supplier?.trim() || null,
    elapsed_ms: elapsedMs,
    summary: {
      total: results.length,
      quarantine: counts.STOP_DO_NOT_TAKE,
      inspect: counts.CAUTION_CHECK_FURTHER,
      clear: counts.NO_ALERT_VERIFY_MAS,
      incomplete: counts.INCOMPLETE_PHOTO,
    },
    results,
  });
}
