import type { z } from "zod";
import type { ManualPackSchema, VisionExtractedPack } from "@/lib/schemas";

export type TypedEntry = z.infer<typeof ManualPackSchema>;

function clean(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export function packFromTypedEntry(entry: TypedEntry): VisionExtractedPack {
  const category = entry.product_category;
  return {
    is_medicine_pack: !category || category === "medicine",
    is_scannable_product: true,
    ...(category ? { product_category: category } : {}),
    image_quality: "good",
    nrn_panel_visible: true,
    manufacturer_panel_visible: true,
    is_small_blister_or_vial: entry.is_small_blister_or_vial ?? null,
    product_name: clean(entry.product_name),
    active_ingredient: clean(entry.active_ingredient),
    strength: clean(entry.strength),
    nafdac_reg_no: clean(entry.nafdac_reg_no),
    son_cert_no: clean(entry.son_cert_no),
    barcode_gtin: clean(entry.barcode_gtin),
    qr_url: clean(entry.qr_url),
    serial_no: clean(entry.serial_no),
    seal_intact: entry.seal_intact ?? null,
    batch_no: clean(entry.batch_no),
    mfg_date: null,
    exp_date: clean(entry.exp_date),
    stated_manufacturer: clean(entry.stated_manufacturer),
    has_physical_factory_address: entry.has_physical_factory_address ?? null,
    has_mas_scratch_panel: entry.has_mas_scratch_panel ?? null,
    mas_vendor_hint: clean(entry.mas_vendor_hint),
    unreadable_fields: [],
    low_confidence_fields: [],
  };
}
