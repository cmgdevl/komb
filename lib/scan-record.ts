import type {
  ClientLogRecord,
  ScanResponse,
  VerificationResult,
  VisionExtractedPack,
} from "@/lib/schemas";

export function buildScanResponse(params: {
  scanId: string;
  modeUsed: ScanResponse["mode_used"];
  modelUsed?: string;
  visionCacheHit?: boolean;
  lga: string;
  ward?: string;
  visionMs: number;
  rulesMs: number;
  totalMs: number;
  extracted: VisionExtractedPack;
  verification: VerificationResult;
}): ScanResponse {
  const scannedAt = new Date().toISOString();
  const topFlag =
    params.verification.findings.find((f) => f.severity === "CRITICAL")?.title ??
    params.verification.findings.find((f) => f.severity === "WARNING")?.title ??
    null;

  const hasAnomaly =
    params.verification.verdict === "STOP_DO_NOT_TAKE" ||
    params.verification.verdict === "CAUTION_CHECK_FURTHER";

  const record: ClientLogRecord = {
    scan_id: params.scanId,
    scanned_at: scannedAt,
    mode_used: params.modeUsed,
    model_used: params.modelUsed,
    product_category: params.verification.product_category ?? params.extracted.product_category,
    lga: params.lga,
    ward: params.ward,
    product_name: params.extracted.product_name || "Unknown Product",
    nafdac_reg_no: params.extracted.nafdac_reg_no || params.extracted.son_cert_no || params.extracted.barcode_gtin || null,
    batch_no: params.extracted.batch_no || params.extracted.serial_no || null,
    verdict: params.verification.verdict,
    has_anomaly: hasAnomaly,
    top_flag: topFlag,
  };

  return {
    scan_id: params.scanId,
    scanned_at: scannedAt,
    mode_used: params.modeUsed,
    model_used: params.modelUsed,
    vision_cache_hit: params.visionCacheHit,
    timings_ms: {
      vision_ms: params.visionMs,
      rules_ms: params.rulesMs,
      total_ms: params.totalMs,
    },
    extracted: params.extracted,
    verification: params.verification,
    record_for_client_log: record,
  };
}
