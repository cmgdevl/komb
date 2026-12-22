import { z } from "zod";
import type {
  GtinValidationResult,
  ProductCategory,
  QrUrlAuditResult,
  SonValidationResult,
} from "@/lib/product-codes";

export const ALLOWED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
] as const;

export const ImageMimeSchema = z.enum(ALLOWED_IMAGE_MIME_TYPES);

export const ProductCategorySchema = z.enum([
  "medicine",
  "food_beverage",
  "cosmetics",
  "electronics",
  "agro_chemical",
  "household_general",
]);

export const ExtractionSchema = z.object({
  is_medicine_pack: z.boolean(),
  is_scannable_product: z.boolean().optional(),
  product_category: ProductCategorySchema.optional(),
  image_quality: z.enum(["good", "blurry", "glare", "partial"]),
  nrn_panel_visible: z.boolean().nullable(),
  manufacturer_panel_visible: z.boolean().nullable(),
  is_small_blister_or_vial: z.boolean().nullable(),
  product_name: z.string().nullable(),
  active_ingredient: z.string().nullable(),
  strength: z.string().nullable(),
  nafdac_reg_no: z.string().nullable(),
  son_cert_no: z.string().nullable().optional(),
  barcode_gtin: z.string().nullable().optional(),
  qr_url: z.string().nullable().optional(),
  serial_no: z.string().nullable().optional(),
  seal_intact: z.boolean().nullable().optional(),
  batch_no: z.string().nullable(),
  mfg_date: z.string().nullable(),
  exp_date: z.string().nullable(),
  stated_manufacturer: z.string().nullable(),
  has_physical_factory_address: z.boolean().nullable(),
  has_mas_scratch_panel: z.boolean().nullable(),
  mas_vendor_hint: z.string().nullable(),
  unreadable_fields: z.array(z.string()),
  low_confidence_fields: z.array(z.string()).default([]),
});

export type VisionExtractedPack = z.infer<typeof ExtractionSchema>;

export const EXTRACTION_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    is_medicine_pack: { type: "boolean" },
    is_scannable_product: { type: "boolean" },
    product_category: {
      type: "string",
      enum: [
        "medicine",
        "food_beverage",
        "cosmetics",
        "electronics",
        "agro_chemical",
        "household_general",
      ],
    },
    image_quality: {
      type: "string",
      enum: ["good", "blurry", "glare", "partial"],
    },
    nrn_panel_visible: { type: ["boolean", "null"] },
    manufacturer_panel_visible: { type: ["boolean", "null"] },
    is_small_blister_or_vial: { type: ["boolean", "null"] },
    product_name: { type: ["string", "null"] },
    active_ingredient: { type: ["string", "null"] },
    strength: { type: ["string", "null"] },
    nafdac_reg_no: { type: ["string", "null"] },
    son_cert_no: { type: ["string", "null"] },
    barcode_gtin: { type: ["string", "null"] },
    qr_url: { type: ["string", "null"] },
    serial_no: { type: ["string", "null"] },
    seal_intact: { type: ["boolean", "null"] },
    batch_no: { type: ["string", "null"] },
    mfg_date: { type: ["string", "null"] },
    exp_date: { type: ["string", "null"] },
    stated_manufacturer: { type: ["string", "null"] },
    has_physical_factory_address: { type: ["boolean", "null"] },
    has_mas_scratch_panel: { type: ["boolean", "null"] },
    mas_vendor_hint: { type: ["string", "null"] },
    unreadable_fields: {
      type: "array",
      items: { type: "string" },
    },
    low_confidence_fields: {
      type: "array",
      items: { type: "string" },
    },
  },
  required: [
    "is_medicine_pack",
    "is_scannable_product",
    "product_category",
    "image_quality",
    "nrn_panel_visible",
    "manufacturer_panel_visible",
    "is_small_blister_or_vial",
    "product_name",
    "active_ingredient",
    "strength",
    "nafdac_reg_no",
    "son_cert_no",
    "barcode_gtin",
    "qr_url",
    "serial_no",
    "seal_intact",
    "batch_no",
    "mfg_date",
    "exp_date",
    "stated_manufacturer",
    "has_physical_factory_address",
    "has_mas_scratch_panel",
    "mas_vendor_hint",
    "unreadable_fields",
    "low_confidence_fields",
  ],
} as const;

export const ImagePayloadItemSchema = z.object({
  base64: z.string().min(64),
  mime_type: ImageMimeSchema,
});

export type ImagePayloadItem = z.infer<typeof ImagePayloadItemSchema>;

export const ManualPackSchema = z.object({
  product_category: ProductCategorySchema.optional(),
  product_name: z.string().max(160).nullable().optional(),
  active_ingredient: z.string().max(160).nullable().optional(),
  strength: z.string().max(60).nullable().optional(),
  nafdac_reg_no: z.string().max(40).nullable().optional(),
  son_cert_no: z.string().max(40).nullable().optional(),
  barcode_gtin: z.string().max(32).nullable().optional(),
  qr_url: z.string().max(320).nullable().optional(),
  serial_no: z.string().max(80).nullable().optional(),
  seal_intact: z.boolean().nullable().optional(),
  batch_no: z.string().max(60).nullable().optional(),
  exp_date: z.string().max(30).nullable().optional(),
  stated_manufacturer: z.string().max(160).nullable().optional(),
  has_physical_factory_address: z.boolean().nullable().optional(),
  has_mas_scratch_panel: z.boolean().nullable().optional(),
  mas_vendor_hint: z.string().max(60).nullable().optional(),
  is_small_blister_or_vial: z.boolean().nullable().optional(),
});

const BaseScanSchema = z.object({
  lga: z.string().min(1).max(80).default("Ilorin South"),
  ward: z.string().max(80).optional(),
  device_id: z.string().min(4).max(120).optional(),
});

export const ScanRequestSchema = z.discriminatedUnion("mode", [
  BaseScanSchema.extend({
    mode: z.literal("image"),
    product_category: ProductCategorySchema.optional(),
    images: z.array(ImagePayloadItemSchema).min(1).max(2).optional(),
    image_base64: z.string().min(64).optional(),
    image_mime_type: ImageMimeSchema.optional(),
  }).refine(
    (val) =>
      (Array.isArray(val.images) && val.images.length > 0) ||
      (Boolean(val.image_base64) && Boolean(val.image_mime_type)),
    {
      message: "Provide either images[] (1-2 photos) or image_base64 + image_mime_type.",
    }
  ),
  BaseScanSchema.extend({
    mode: z.literal("manual"),
    manual_pack: ManualPackSchema,
  }),
]);

export type ScanRequest = z.infer<typeof ScanRequestSchema>;

export type VerdictLevel =
  | "STOP_DO_NOT_TAKE"
  | "CAUTION_CHECK_FURTHER"
  | "INCOMPLETE_PHOTO"
  | "NO_ALERT_VERIFY_MAS";

export type LayerName =
  | "ALERT_DB"
  | "BLACKLIST"
  | "GREENBOOK_3WAY"
  | "STATUTORY_AUDIT"
  | "LGA_RADAR";

export type LayerStatus = "PASS" | "WARN" | "FAIL" | "INFO";

export type FindingSourceKind = "nafdac" | "greenbook_live";

export interface VerificationFinding {
  layer: LayerName;
  severity: "CRITICAL" | "WARNING" | "INFO";
  code: string;
  title: string;
  detail: string;
  source_url?: string;
  source_kind?: FindingSourceKind;
}

export interface GreenbookComparison {
  reg_no: string;
  match: boolean;
  mismatch: "product" | "maker" | null;
  scanned_product: string;
  scanned_manufacturer: string;
  official_product: string;
  official_ingredient: string;
  official_manufacturer: string;
  source_url: string;
}

export interface MasProvider {
  vendor: string;
  shortcode: string;
}

export interface RadarSummary {
  backend: "postgres" | "upstash_redis" | "local_file" | "offline_unavailable";
  lga: string;
  batch_key: string | null;
  unique_sightings_48h: number;
  threshold: number;
  wards: string[];
  cluster_active: boolean;
  counted_this_device: boolean;
  duplicate_suppressed: boolean;
}

export interface VerificationResult {
  verdict: VerdictLevel;
  product_category?: ProductCategory;
  headline: string;
  next_step_summary: string;
  layers_checked: Array<{
    layer: LayerName;
    label: string;
    status: LayerStatus;
  }>;
  findings: VerificationFinding[];
  greenbook_comparison?: GreenbookComparison;
  barcode_analysis?: GtinValidationResult;
  son_analysis?: SonValidationResult;
  qr_audit?: QrUrlAuditResult;
  radar?: RadarSummary;
  next_actions: {
    mas_sms_route?: {
      vendor: string;
      shortcode: string | null;
      sms_uri: string | null;
      instruction: string;
      all_providers: MasProvider[];
    };
    nafdac_report_packet?: {
      email_to: string;
      phone_complaints: string;
      phone_enquiries: string;
      reforms_email: string;
      med_safety_url: string;
      subject: string;
      body: string;
    };
    adr_sms_route: {
      shortcode: string;
      instruction: string;
    };
  };
}

export interface ClientLogRecord {
  scan_id: string;
  scanned_at: string;
  mode_used: "live_vision" | "manual" | "offline_local";
  model_used?: string;
  product_category?: ProductCategory;
  lga: string;
  ward?: string;
  product_name: string;
  nafdac_reg_no: string | null;
  batch_no: string | null;
  verdict: VerdictLevel;
  has_anomaly: boolean;
  top_flag: string | null;
}

export interface ScanResponse {
  scan_id: string;
  scanned_at: string;
  mode_used: "live_vision" | "manual" | "offline_local";
  model_used?: string;
  vision_cache_hit?: boolean;
  timings_ms: {
    vision_ms: number;
    rules_ms: number;
    total_ms: number;
  };
  extracted: VisionExtractedPack;
  verification: VerificationResult;
  record_for_client_log: ClientLogRecord;
}
