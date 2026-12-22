import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  computeImagesFingerprint,
  getCachedOcr,
  setCachedOcr,
} from "@/lib/ocr-cache";
import { approvedAlerts } from "@/lib/alert-watch";
import { liveRegistryContext } from "@/lib/greenbook-live";
import { recordLookup } from "@/lib/lookups";
import { checkAndRecordRadarSighting, hashDeviceId } from "@/lib/radar-store";
import { checkVisionBudget } from "@/lib/rate-limit";
import { buildScanResponse } from "@/lib/scan-record";
import {
  ScanRequestSchema,
  type ImagePayloadItem,
  type ScanResponse,
  type VisionExtractedPack,
} from "@/lib/schemas";
import { verifyProductPack } from "@/lib/verification-engine";
import {
  extractPackFromImages,
  VisionExtractorError,
} from "@/lib/vision-extractor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_RAW_BYTES = 3.5 * 1024 * 1024;

function makeScanId(): string {
  return `KMB-${randomBytes(3).toString("hex").toUpperCase()}`;
}

function clientIp(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "local"
  );
}

function deriveDeviceKey(req: NextRequest, clientDeviceId?: string): string {
  if (clientDeviceId && clientDeviceId.trim().length >= 4) {
    return `dev:${clientDeviceId.trim()}`;
  }
  const ua = req.headers.get("user-agent") || "unknown";
  return `req:${clientIp(req)}:${ua}`;
}

export async function POST(req: NextRequest) {
  const startedAt = performance.now();
  const contentLength = Number(req.headers.get("content-length") || "0");
  if (contentLength > MAX_RAW_BYTES) {
    return NextResponse.json(
      {
        error_code: "IMAGE_TOO_LARGE",
        message: "Payload exceeds 3.5 MB limit. Compress photo(s) client-side (<= 1280px JPEG).",
      },
      { status: 413 }
    );
  }

  let rawBody: string;
  try {
    rawBody = await req.text();
  } catch {
    return NextResponse.json(
      { error_code: "INVALID_REQUEST", message: "Could not read request body." },
      { status: 400 }
    );
  }

  if (Buffer.byteLength(rawBody, "utf8") > MAX_RAW_BYTES) {
    return NextResponse.json(
      {
        error_code: "IMAGE_TOO_LARGE",
        message: "Payload exceeds 3.5 MB limit. Compress photo(s) client-side (<= 1280px JPEG).",
      },
      { status: 413 }
    );
  }

  let jsonBody: unknown;
  try {
    jsonBody = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      { error_code: "INVALID_REQUEST", message: "Request body must be valid JSON." },
      { status: 400 }
    );
  }

  const parsed = ScanRequestSchema.safeParse(jsonBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error_code: "INVALID_REQUEST",
        message: "Request validation failed.",
        issues: parsed.error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      },
      { status: 400 }
    );
  }

  const reqData = parsed.data;
  let extracted: VisionExtractedPack;
  let modeUsed: ScanResponse["mode_used"];
  let modelUsed: string | undefined;
  let visionCacheHit = false;
  let visionMs = 0;

  if (reqData.mode === "manual") {
    const m = reqData.manual_pack;
    const category = m.product_category;
    extracted = {
      is_medicine_pack: !category || category === "medicine",
      is_scannable_product: true,
      ...(category ? { product_category: category } : {}),
      image_quality: "good",
      nrn_panel_visible: true,
      manufacturer_panel_visible: true,
      is_small_blister_or_vial: m.is_small_blister_or_vial ?? null,
      product_name: m.product_name ?? null,
      active_ingredient: m.active_ingredient ?? null,
      strength: m.strength ?? null,
      nafdac_reg_no: m.nafdac_reg_no ?? null,
      son_cert_no: m.son_cert_no ?? null,
      barcode_gtin: m.barcode_gtin ?? null,
      qr_url: m.qr_url ?? null,
      serial_no: m.serial_no ?? null,
      seal_intact: m.seal_intact ?? null,
      batch_no: m.batch_no ?? null,
      mfg_date: null,
      exp_date: m.exp_date ?? null,
      stated_manufacturer: m.stated_manufacturer ?? null,
      has_physical_factory_address: m.has_physical_factory_address ?? null,
      has_mas_scratch_panel: m.has_mas_scratch_panel ?? null,
      mas_vendor_hint: m.mas_vendor_hint ?? null,
      unreadable_fields: [],
      low_confidence_fields: [],
    };
    modeUsed = "manual";
  } else {
    const images: ImagePayloadItem[] =
      reqData.images && reqData.images.length > 0
        ? reqData.images
        : [
            {
              base64: reqData.image_base64!,
              mime_type: reqData.image_mime_type!,
            },
          ];

    const visionStart = performance.now();
    const fingerprint = computeImagesFingerprint(images);
    const cached = await getCachedOcr(fingerprint);

    if (cached) {
      extracted = cached.pack;
      modelUsed = cached.model_used;
      visionCacheHit = true;
    } else {
      const rl = await checkVisionBudget({
        ip: clientIp(req),
        deviceKey: deriveDeviceKey(req, reqData.device_id),
      });
      if (!rl.allowed) {
        return NextResponse.json(
          {
            error_code: "VISION_RATE_LIMITED",
            message: `Too many live photo scans from this device. Try again in ${rl.retry_after_seconds}s or use Manual entry (unlimited & instant).`,
          },
          {
            status: 429,
            headers: { "Retry-After": String(rl.retry_after_seconds) },
          }
        );
      }
      try {
        const visionRes = await extractPackFromImages(images);
        extracted = visionRes.pack;
        modelUsed = visionRes.model_used;
        await setCachedOcr(fingerprint, extracted, modelUsed);
      } catch (err) {
        if (err instanceof VisionExtractorError) {
          const status =
            err.code === "RATE_LIMITED"
              ? 429
              : err.code === "TIMEOUT"
                ? 504
                : 502;
          return NextResponse.json(
            { error_code: err.code, message: err.message },
            { status }
          );
        }
        return NextResponse.json(
          {
            error_code: "VISION_UNAVAILABLE",
            message: "Unexpected error during image extraction.",
          },
          { status: 502 }
        );
      }
    }

    if (reqData.product_category && !extracted.product_category) {
      extracted = { ...extracted, product_category: reqData.product_category };
    }

    visionMs = Math.max(0, Math.round(performance.now() - visionStart));
    modeUsed = "live_vision";

    const isScannable = extracted.is_scannable_product ?? extracted.is_medicine_pack;
    if (!isScannable) {
      return NextResponse.json(
        {
          error_code: "NOT_MEDICINE_PACK",
          message:
            "This photo does not look like a scannable product label, box, bottle, or barcode. Retake clearly facing the packaging.",
        },
        { status: 422 }
      );
    }

    const unreadableCore =
      !extracted.nafdac_reg_no &&
      !extracted.son_cert_no &&
      !extracted.barcode_gtin &&
      !extracted.qr_url &&
      !extracted.product_name &&
      !extracted.batch_no;
    if (extracted.image_quality !== "good" && unreadableCore) {
      return NextResponse.json(
        {
          error_code: "IMAGE_UNREADABLE",
          message:
            "Photo is too blurry or glared to read key fields. Retake in better lighting or enter the details manually.",
        },
        { status: 422 }
      );
    }
  }

  const rulesStart = performance.now();

  const engineContext = {
    lga: reqData.lga,
    ward: reqData.ward,
    ...(await liveRegistryContext(extracted.nafdac_reg_no, modeUsed)),
    extra_alerts: await approvedAlerts(),
  };
  const baseCheck = verifyProductPack(extracted, engineContext);

  const baseHasAnomaly =
    baseCheck.verdict === "STOP_DO_NOT_TAKE" ||
    baseCheck.verdict === "CAUTION_CHECK_FURTHER";

  const radarSummary = await checkAndRecordRadarSighting({
    lga: reqData.lga,
    ward: reqData.ward,
    productName: extracted.product_name,
    activeIngredient: extracted.active_ingredient,
    batchNo: extracted.batch_no || extracted.serial_no || null,
    hasAnomaly: baseHasAnomaly && modeUsed !== "manual",
    deviceId: deriveDeviceKey(req, reqData.device_id),
  });

  const verification = verifyProductPack(extracted, {
    ...engineContext,
    radar_summary: radarSummary,
  });

  const rulesMs = Math.max(0, Math.round((performance.now() - rulesStart) * 100) / 100);
  const totalMs = Math.round(performance.now() - startedAt);

  const response = buildScanResponse({
    scanId: makeScanId(),
    modeUsed,
    modelUsed,
    visionCacheHit,
    lga: reqData.lga,
    ward: reqData.ward,
    visionMs,
    rulesMs,
    totalMs,
    extracted,
    verification,
  });

  await recordLookup(response, {
    lga: reqData.lga,
    ward: reqData.ward,
    deviceHash: hashDeviceId(deriveDeviceKey(req, reqData.device_id)),
  });

  return NextResponse.json(response, { status: 200 });
}
