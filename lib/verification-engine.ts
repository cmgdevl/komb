import seedData from "@/data/komb-seed-data.json";
import type {
  LayerName,
  LayerStatus,
  RadarSummary,
  VerificationFinding,
  VerificationResult,
  VerdictLevel,
  VisionExtractedPack,
} from "@/lib/schemas";

export interface ScanContext {
  lga: string;
  ward?: string;
  reference_date?: string; // YYYY-MM format
  radar_summary?: RadarSummary;
}

const CORPORATE_STOPWORDS = new Set([
  "ltd",
  "limited",
  "plc",
  "nig",
  "nigeria",
  "pvt",
  "private",
  "inc",
  "llc",
  "corp",
  "co",
  "company",
  "pharma",
  "pharm",
  "pharmaceutical",
  "pharmaceuticals",
  "laboratories",
  "laboratory",
  "lab",
  "labs",
  "healthcare",
  "health",
  "industries",
  "industry",
  "industrial",
  "international",
  "intl",
  "exports",
  "export",
  "consumer",
  "uk",
  "india",
  "ag",
  "gmbh",
  "sa",
  "the",
  "and",
  "of",
  "for",
]);

const DOSAGE_STOPWORDS = new Set([
  "tablet",
  "tablets",
  "tab",
  "tabs",
  "capsule",
  "capsules",
  "cap",
  "caps",
  "caplet",
  "caplets",
  "syrup",
  "suspension",
  "powder",
  "injection",
  "softgel",
  "soflets",
  "dispersible",
  "oral",
  "bp",
  "usp",
  "mg",
  "ml",
  "mcg",
  "pack",
  "strip",
  "blister",
  "standard",
  "ds",
  "forte",
  "extra",
]);

const MONTH_MAP: Record<string, string> = {
  jan: "01",
  january: "01",
  feb: "02",
  february: "02",
  mar: "03",
  march: "03",
  apr: "04",
  april: "04",
  may: "05",
  jun: "06",
  june: "06",
  jul: "07",
  july: "07",
  aug: "08",
  august: "08",
  sep: "09",
  sept: "09",
  september: "09",
  oct: "10",
  october: "10",
  nov: "11",
  november: "11",
  dec: "12",
  december: "12",
};

export function normalizeRegNo(reg?: string | null): string {
  if (!reg) return "";
  return reg
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, "")
    .trim();
}

export function normalizeText(str?: string | null): string {
  if (!str) return "";
  return str
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getCoreEntityTokens(name?: string | null): string[] {
  return normalizeText(name)
    .split(" ")
    .filter((t) => t.length >= 2 && !CORPORATE_STOPWORDS.has(t));
}

function getProductTokens(text?: string | null): string[] {
  return normalizeText(text)
    .split(" ")
    .filter(
      (t) =>
        t.length >= 3 &&
        !DOSAGE_STOPWORDS.has(t) &&
        !/^\d+(mg|ml|mcg|g)?$/i.test(t)
    );
}

/**
 * Stopword-stripped corporate entity matcher.
 * Prevents "Bliss Pharma Ltd" from falsely colliding with "Ocean Plus Pharma Ltd".
 */
export function entityMatches(input?: string | null, target?: string | null): boolean {
  const compactIn = normalizeText(input).replace(/\s+/g, "");
  const compactTarget = normalizeText(target).replace(/\s+/g, "");
  if (compactIn.length >= 2 && compactIn === compactTarget) {
    return true;
  }

  const inputTokens = getCoreEntityTokens(input);
  const targetTokens = getCoreEntityTokens(target);
  if (inputTokens.length === 0 || targetTokens.length === 0) return false;

  const targetSet = new Set(targetTokens);
  const matches = inputTokens.filter((t) => targetSet.has(t));
  if (matches.length === 0) return false;

  const minLen = Math.min(inputTokens.length, targetTokens.length);
  if (minLen === 1) {
    return matches.length === 1 && matches[0].length >= 3;
  }
  return matches.length / minLen >= 0.75;
}

/**
 * Dosage-stopword-stripped product/ingredient matcher.
 */
export function productTokensOverlap(
  a?: string | null,
  b?: string | null,
  threshold = 0.5
): boolean {
  const tokensA = getProductTokens(a);
  const tokensB = getProductTokens(b);
  if (tokensA.length === 0 || tokensB.length === 0) return false;
  const setB = new Set(tokensB);
  const matches = tokensA.filter((t) => setB.has(t));
  return matches.length / Math.min(tokensA.length, tokensB.length) >= threshold;
}

/**
 * Standard Levenshtein edit distance for deterministic mimicked-brand checks
 * (e.g. "Forzigar" / "Foziga" mimicking "Forxiga").
 */
export function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }
  return dp[m][n];
}

/**
 * Covers real NAFDAC drug numbering prefixes verified against Greenbook:
 * 04-0411, A4-4845, B4-7310, C1-1234L, A11-0947, B11-1234, etc.
 */
export function isValidNafdacSyntax(regNo: string): boolean {
  return /^(?:0[1-9]|1[0-9]|[A-C](?:[1-9]|1[0-9]))-\d{4,6}[A-Z]?$/i.test(regNo);
}

/**
 * Parses real-world Nigerian medicine expiry formats into YYYY-MM:
 * YYYY-MM, YYYY/MM, YYYY.MM, MM/YYYY, DD/MM/YYYY, MM/YY, AUG 2025, DEC 26, etc.
 */
export function parseExpiryYearMonth(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .replace(/^exp(?:iry)?\s*[:.\-]?\s*/i, "")
    .trim();

  // YYYY-MM, YYYY/MM, YYYY.MM (optional -DD)
  const isoMatch = cleaned.match(/^(\d{4})[-/.](\d{1,2})(?:[-/.]\d{1,2})?$/);
  if (isoMatch) {
    const month = Number(isoMatch[2]);
    if (month >= 1 && month <= 12) {
      return `${isoMatch[1]}-${String(month).padStart(2, "0")}`;
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = cleaned.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmyMatch) {
    const month = Number(dmyMatch[2]);
    if (month >= 1 && month <= 12) {
      return `${dmyMatch[3]}-${String(month).padStart(2, "0")}`;
    }
  }

  // MM/YYYY or MM-YYYY or MM.YYYY
  const myMatch = cleaned.match(/^(\d{1,2})[-/.](\d{4})$/);
  if (myMatch) {
    const month = Number(myMatch[1]);
    if (month >= 1 && month <= 12) {
      return `${myMatch[2]}-${String(month).padStart(2, "0")}`;
    }
  }

  // MM/YY or MM-YY
  const myShortMatch = cleaned.match(/^(\d{1,2})[-/.](\d{2})$/);
  if (myShortMatch) {
    const month = Number(myShortMatch[1]);
    if (month >= 1 && month <= 12) {
      return `20${myShortMatch[2]}-${String(month).padStart(2, "0")}`;
    }
  }

  // MMM YYYY or MMM-YY or MMM/YYYY (e.g. "AUG 2025", "DEC 26", "SEPT-2026")
  const namedMatch = cleaned.match(/^([A-Za-z]{3,9})[\s\-/.,]+(\d{2,4})$/);
  if (namedMatch) {
    const monthStr = MONTH_MAP[namedMatch[1].toLowerCase()];
    if (monthStr) {
      const yearRaw = namedMatch[2];
      const year = yearRaw.length === 2 ? `20${yearRaw}` : yearRaw;
      return `${year}-${monthStr}`;
    }
  }

  // YYYY MMM (e.g. "2026 AUG")
  const revNamedMatch = cleaned.match(/^(\d{4})[\s\-/.,]+([A-Za-z]{3,9})$/);
  if (revNamedMatch) {
    const monthStr = MONTH_MAP[revNamedMatch[2].toLowerCase()];
    if (monthStr) {
      return `${revNamedMatch[1]}-${monthStr}`;
    }
  }

  return null;
}

function upgradeStatus(current: LayerStatus, next: LayerStatus): LayerStatus {
  const rank: Record<LayerStatus, number> = { PASS: 0, INFO: 1, WARN: 2, FAIL: 3 };
  return rank[next] > rank[current] ? next : current;
}

function matchesGreenbookRecord(
  pack: VisionExtractedPack,
  gbRecord: (typeof seedData.greenbook_registry)[number]
): boolean {
  const productName = pack.product_name ?? "";
  const activeIngredient = pack.active_ingredient ?? "";
  const statedMaker = pack.stated_manufacturer ?? "";

  const productOrIngredientMatches =
    (activeIngredient ? productTokensOverlap(activeIngredient, gbRecord.active_ingredient, 0.5) : false) ||
    (productName ? productTokensOverlap(productName, gbRecord.product_name, 0.5) : false);

  if (!productOrIngredientMatches) return false;

  if (!statedMaker) return true; // Cut strip / partial read without manufacturer

  const makerCandidates = [gbRecord.manufacturer, ...(gbRecord.aliases ?? [])];
  return makerCandidates.some((candidate) => entityMatches(statedMaker, candidate));
}

/**
 * Pure, offline-capable 5-layer deterministic verification engine.
 * Zero network calls, zero LLM inference.
 */
export function verifyDrugPack(
  pack: VisionExtractedPack,
  context: ScanContext
): VerificationResult {
  const findings: VerificationFinding[] = [];
  let hasStopSignal = false;
  let hasCautionSignal = false;
  let needsSecondPhoto = false;

  const layerStatus: Record<LayerName, LayerStatus> = {
    ALERT_DB: "PASS",
    BLACKLIST: "PASS",
    GREENBOOK_3WAY: "INFO",
    STATUTORY_AUDIT: "PASS",
    LGA_RADAR: context.radar_summary?.backend === "offline_unavailable" ? "INFO" : "PASS",
  };

  const regNo = normalizeRegNo(pack.nafdac_reg_no);
  const batchNo = normalizeRegNo(pack.batch_no);
  const productName = pack.product_name ?? "";
  const activeIngredient = pack.active_ingredient ?? "";
  const statedMaker = pack.stated_manufacturer ?? "";

  const gbRecord = regNo
    ? seedData.greenbook_registry.find(
        (entry) => normalizeRegNo(entry.nafdac_reg_no) === regNo
      )
    : undefined;

  // =========================================================================
  // LAYER 1: NAFDAC Public Alerts & Recalls Cross-Check
  // =========================================================================
  for (const alert of seedData.nafdac_alerts) {
    const fabricatedMatch =
      regNo !== "" &&
      alert.fabricated_reg_numbers.map(normalizeRegNo).includes(regNo);

    const normalizedBatches = alert.affected_batches.map(normalizeRegNo);
    const batchMatch =
      batchNo !== "" &&
      (normalizedBatches.includes("ALL") || normalizedBatches.includes(batchNo)) &&
      (productTokensOverlap(productName, alert.product_name) ||
        (alert.genuine_target
          ? productTokensOverlap(productName, alert.genuine_target)
          : false) ||
        productTokensOverlap(activeIngredient, alert.active_ingredient));

    // Cloned NRN (e.g. 04-6433 belongs to Feroglobin B12):
    // ONLY fire alert if scanned pack does NOT match genuine Greenbook owner OR hits counterfeit batch.
    const isClonedRegInAlert =
      regNo !== "" &&
      alert.cloned_reg_numbers.map(normalizeRegNo).includes(regNo);
    const matchesGenuineOwner = gbRecord ? matchesGreenbookRecord(pack, gbRecord) : false;
    const clonedRegAlertMatch =
      isClonedRegInAlert && (!matchesGenuineOwner || batchMatch);

    // Purported maker + counterfeit brand name match ONLY for non-genuine-brand alerts
    // (Never falsely flag genuine Augmentin 625mg by GSK when batch != AC3N!)
    const isBatchSpecificGenuineBrandAlert =
      Boolean(alert.genuine_target) &&
      alert.affected_batches.length > 0 &&
      productTokensOverlap(alert.product_name, alert.genuine_target);

    const counterfeitNameAndMakerMatch =
      !isBatchSpecificGenuineBrandAlert &&
      productTokensOverlap(productName, alert.product_name) &&
      entityMatches(statedMaker, alert.stated_manufacturer);

    if (fabricatedMatch || clonedRegAlertMatch || batchMatch || counterfeitNameAndMakerMatch) {
      hasStopSignal = true;
      layerStatus.ALERT_DB = "FAIL";
      findings.push({
        layer: "ALERT_DB",
        severity: "CRITICAL",
        code: `NAFDAC_ALERT_${alert.alert_id}`,
        detail: `Matched NAFDAC Public Alert ${alert.alert_id} (${alert.severity}, ${alert.date_issued}): ${alert.red_flags.join("; ")}.`,
        source_url: alert.source_url,
      });
    } else if (
      isBatchSpecificGenuineBrandAlert &&
      !batchNo &&
      productTokensOverlap(productName, alert.genuine_target)
    ) {
      // Helpful advisory when scanning Augmentin 625mg without a readable batch number
      layerStatus.ALERT_DB = upgradeStatus(layerStatus.ALERT_DB, "INFO");
      findings.push({
        layer: "ALERT_DB",
        severity: "INFO",
        code: `CHECK_BATCH_ALERT_${alert.alert_id}`,
        detail: `Active NAFDAC Alert ${alert.alert_id} targets ${alert.product_name} Batch ${alert.affected_batches.join(", ")}. Confirm your pack's batch number is NOT listed.`,
        source_url: alert.source_url,
      });
    }
  }

  // =========================================================================
  // LAYER 2: NAFDAC Blacklisted Manufacturers & Local Marketers Check
  // =========================================================================
  if (statedMaker) {
    for (const banned of seedData.blacklisted_manufacturers) {
      if (
        entityMatches(statedMaker, banned.manufacturer_name) ||
        entityMatches(statedMaker, banned.local_marketer)
      ) {
        hasStopSignal = true;
        layerStatus.BLACKLIST = "FAIL";
        findings.push({
          layer: "BLACKLIST",
          severity: "CRITICAL",
          code: "BLACKLISTED_MANUFACTURER",
          detail: `Manufacturer/marketer "${statedMaker}" matches NAFDAC Blacklist entry (${banned.manufacturer_name} / ${banned.local_marketer}, listed ${banned.date_listed}): ${banned.reason}.`,
          source_url: banned.source_url,
        });
      }
    }
  }

  // =========================================================================
  // LAYER 3: 3-Way Greenbook Cross-Check (Verified Real NRNs Only)
  // =========================================================================
  let greenbookVerified = false;

  if (!regNo) {
    if (pack.nrn_panel_visible === false) {
      needsSecondPhoto = true;
      layerStatus.GREENBOOK_3WAY = upgradeStatus(layerStatus.GREENBOOK_3WAY, "INFO");
      findings.push({
        layer: "GREENBOOK_3WAY",
        severity: "INFO",
        code: "NRN_PANEL_NOT_VISIBLE",
        detail:
          "NAFDAC Registration Number panel was not visible in this photo. Flip the box and snap the side/back panel (or type the NRN manually).",
      });
    } else if (pack.is_small_blister_or_vial === true) {
      hasCautionSignal = true;
      layerStatus.GREENBOOK_3WAY = upgradeStatus(layerStatus.GREENBOOK_3WAY, "WARN");
      findings.push({
        layer: "GREENBOOK_3WAY",
        severity: "WARNING",
        code: "CUT_STRIP_MISSING_NRN",
        detail:
          "No NAFDAC Registration Number visible on this cut strip/vial. Ask the chemist to show the outer carton before buying.",
      });
    } else {
      hasCautionSignal = true;
      layerStatus.GREENBOOK_3WAY = upgradeStatus(layerStatus.GREENBOOK_3WAY, "WARN");
      findings.push({
        layer: "GREENBOOK_3WAY",
        severity: "WARNING",
        code: "MISSING_NAFDAC_REG_NO",
        detail:
          "No NAFDAC Registration Number (NRN) was detected on the visible packaging. Do not consume without verifying registration.",
      });
    }
  } else if (!isValidNafdacSyntax(regNo)) {
    hasCautionSignal = true;
    layerStatus.GREENBOOK_3WAY = upgradeStatus(layerStatus.GREENBOOK_3WAY, "WARN");
    findings.push({
      layer: "GREENBOOK_3WAY",
      severity: "WARNING",
      code: "UNRECOGNIZED_NRN_FORMAT",
      detail: `Registration number "${regNo}" does not match standard NAFDAC drug formats (e.g., 04-0411, A4-4845, B4-7310, A11-0947). Double-check the printed digits or verify on greenbook.nafdac.gov.ng.`,
      source_url: seedData.nafdac_contacts.greenbook_url,
    });
  } else if (gbRecord) {
    if (!matchesGreenbookRecord(pack, gbRecord)) {
      hasStopSignal = true;
      layerStatus.GREENBOOK_3WAY = "FAIL";
      findings.push({
        layer: "GREENBOOK_3WAY",
        severity: "CRITICAL",
        code: "CLONED_GREENBOOK_REG_NO",
        detail: `CLONED NUMBER: Reg. No. ${regNo} belongs to "${gbRecord.product_name}" (${gbRecord.active_ingredient}) by ${gbRecord.manufacturer}, NOT "${productName || "unknown product"}" by ${statedMaker || "unknown maker"}.`,
        source_url: seedData.nafdac_contacts.greenbook_url,
      });
    } else {
      greenbookVerified = true;
      layerStatus.GREENBOOK_3WAY = "PASS";
      findings.push({
        layer: "GREENBOOK_3WAY",
        severity: "INFO",
        code: "GREENBOOK_RECORD_MATCHED",
        detail: `Reg. No. ${regNo} matches verified NAFDAC Greenbook entry for ${gbRecord.product_name} (${gbRecord.manufacturer}). Physical pack & MAS verification is still required.`,
        source_url: seedData.nafdac_contacts.greenbook_url,
      });
    }
  } else {
    // Never falsely accuse an unindexed drug of being fake.
    layerStatus.GREENBOOK_3WAY = "INFO";
    findings.push({
      layer: "GREENBOOK_3WAY",
      severity: "INFO",
      code: "REG_NO_NOT_IN_LOCAL_GREENBOOK",
      detail: `Reg. No. ${regNo} has valid NAFDAC syntax and is not in Komb's offline verified subset (${seedData.greenbook_registry.length} common medicines). This does NOT mean it is fake — verify on greenbook.nafdac.gov.ng or scratch the MAS panel.`,
      source_url: seedData.nafdac_contacts.greenbook_url,
    });
  }

  // =========================================================================
  // LAYER 4: Statutory Label Forensics, Expiry & Deterministic Lookalike Audit
  // =========================================================================
  if (
    pack.has_physical_factory_address === false &&
    pack.manufacturer_panel_visible !== false &&
    pack.is_small_blister_or_vial !== true
  ) {
    hasCautionSignal = true;
    layerStatus.STATUTORY_AUDIT = upgradeStatus(layerStatus.STATUTORY_AUDIT, "WARN");
    findings.push({
      layer: "STATUTORY_AUDIT",
      severity: "WARNING",
      code: "MISSING_PHYSICAL_ADDRESS",
      detail:
        "NAFDAC Drug Labelling Regulations require a complete physical factory location address on full cartons — an email or website alone is non-compliant.",
    });
  }

  const parsedExp = parseExpiryYearMonth(pack.exp_date);
  if (parsedExp) {
    const refMonth = context.reference_date || new Date().toISOString().slice(0, 7);
    if (parsedExp < refMonth) {
      hasStopSignal = true;
      layerStatus.STATUTORY_AUDIT = upgradeStatus(layerStatus.STATUTORY_AUDIT, "FAIL");
      findings.push({
        layer: "STATUTORY_AUDIT",
        severity: "CRITICAL",
        code: "EXPIRED_PRODUCT",
        detail: `Product expired (${parsedExp}) prior to ${refMonth}. Do not dispense or consume.`,
      });
    }
  }

  // Deterministic lookalike brand detection against actively mimicked NAFDAC alert targets
  if (productName) {
    const scannedBrandTokens = getProductTokens(productName);
    for (const alert of seedData.nafdac_alerts) {
      for (const targetBrand of alert.mimicked_brands ?? []) {
        const targetNorm = normalizeText(targetBrand);
        for (const token of scannedBrandTokens) {
          if (token.length < 5) continue;
          const dist = levenshteinDistance(token, targetNorm);
          if (dist >= 1 && dist <= 2) {
            hasCautionSignal = true;
            layerStatus.STATUTORY_AUDIT = upgradeStatus(layerStatus.STATUTORY_AUDIT, "WARN");
            findings.push({
              layer: "STATUTORY_AUDIT",
              severity: "WARNING",
              code: "LOOKALIKE_BRAND_NAME",
              detail: `Brand spelling "${token}" closely mimics "${targetBrand}" (linked to NAFDAC Alert ${alert.alert_id}). Inspect carefully and verify authenticity before use.`,
              source_url: alert.source_url,
            });
          }
        }
      }
    }
  }

  // =========================================================================
  // LAYER 5: Shared 48h LGA Outbreak Cluster Radar (Server-Deduplicated)
  // =========================================================================
  const radar = context.radar_summary;
  if (radar) {
    if (radar.cluster_active) {
      hasCautionSignal = true;
      layerStatus.LGA_RADAR = "FAIL";
      const wardText = radar.wards.length > 0 ? ` (${radar.wards.join(", ")})` : "";
      findings.push({
        layer: "LGA_RADAR",
        severity: "CRITICAL",
        code: "LOCAL_OUTBREAK_CLUSTER",
        detail: `COMMUNITY CLUSTER ALERT: ${radar.unique_sightings_48h} unique devices flagged Batch ${batchNo || "unknown"} in ${radar.lga} LGA${wardText} within 48 hours.`,
      });
    } else if (radar.unique_sightings_48h > 0) {
      layerStatus.LGA_RADAR = "INFO";
      const dupNote = radar.duplicate_suppressed
        ? " (repeat scan from this device deduplicated)"
        : "";
      findings.push({
        layer: "LGA_RADAR",
        severity: "INFO",
        code: "LOCAL_MONITORING_NOTE",
        detail: `${radar.unique_sightings_48h}/${radar.threshold} unique flagged sighting(s) for Batch ${batchNo || "unknown"} in ${radar.lga} LGA over 48h${dupNote}.`,
      });
    }
  }

  // =========================================================================
  // Final 3-Tier (+ Incomplete Photo) Deterministic Verdict
  // =========================================================================
  let verdict: VerdictLevel = "NO_ALERT_VERIFY_MAS";
  let headline = "NO ACTIVE ALERT FOUND — Verify Physical Pack Before Taking";
  let nextStepSummary =
    "No NAFDAC alert, blacklist hit, or Greenbook mismatch found. Scratch the MAS panel or verify on greenbook.nafdac.gov.ng before taking.";

  if (hasStopSignal) {
    verdict = "STOP_DO_NOT_TAKE";
    headline = "STOP: DO NOT TAKE — Confirmed Alert, Clone, Blacklist, or Expiry";
    nextStepSummary =
      "Do not buy or consume this pack. Report it directly to NAFDAC using the pre-filled alert packet below.";
  } else if (hasCautionSignal) {
    verdict = "CAUTION_CHECK_FURTHER";
    headline = radar?.cluster_active
      ? `CAUTION: Local Outbreak Cluster in ${context.lga} LGA`
      : "CAUTION: Suspicious or Non-Compliant Label Details";
    nextStepSummary =
      "Hold off before taking. Verify the outer carton, check NAFDAC Greenbook, scratch the MAS panel if present, or report suspect stock to NAFDAC.";
  } else if (needsSecondPhoto) {
    verdict = "INCOMPLETE_PHOTO";
    headline = "ADD BACK / SIDE PHOTO — NAFDAC No. Panel Not Visible";
    nextStepSummary =
      "No alert triggered on the front panel, but the NAFDAC Registration Number wasn't visible. Snap the back/side panel or enter the NRN manually.";
  } else if (greenbookVerified) {
    headline = "GREENBOOK MATCHED — Scratch MAS Panel to Confirm Physical Unit";
    nextStepSummary =
      "Registration number matches verified NAFDAC Greenbook records. Scratch the silver MAS panel to confirm this exact unit is genuine.";
  }

  // MAS routing — never falsely defaults to Sproxil when vendor is unknown
  let masSmsRoute: VerificationResult["next_actions"]["mas_sms_route"];
  if (pack.has_mas_scratch_panel !== false) {
    const hintNorm = normalizeText(pack.mas_vendor_hint);
    const hintCompact = hintNorm.replace(/\s+/g, "");
    const matchedVendor = hintNorm
      ? seedData.mas_vendors.find((v) => {
          const tokens = normalizeText(v.vendor)
            .split(" ")
            .filter((t) => t.length >= 3);
          const vendorCompact = normalizeText(v.vendor).replace(/\s+/g, "");
          return (
            hintNorm.includes(v.shortcode) ||
            hintCompact.includes(vendorCompact) ||
            tokens.some((t) => hintNorm.includes(t))
          );
        })
      : undefined;

    if (matchedVendor) {
      masSmsRoute = {
        vendor: matchedVendor.vendor,
        shortcode: matchedVendor.shortcode,
        sms_uri: `sms:${matchedVendor.shortcode}`,
        instruction: `Scratch the silver panel gently and send the PIN free via SMS to ${matchedVendor.shortcode} (${matchedVendor.vendor}).`,
        all_providers: seedData.mas_vendors,
      };
    } else if (pack.has_mas_scratch_panel === true || verdict === "NO_ALERT_VERIFY_MAS") {
      masSmsRoute = {
        vendor: "Check vendor name on scratch panel",
        shortcode: null,
        sms_uri: null,
        instruction:
          "If the pack carries a silver MAS scratch panel, scratch gently and send the PIN free to the matching NAFDAC MAS shortcode printed beside it.",
        all_providers: seedData.mas_vendors,
      };
    }
  }

  // NAFDAC substandard/falsified report packet
  const nafdacReportPacket =
    verdict === "STOP_DO_NOT_TAKE" || verdict === "CAUTION_CHECK_FURTHER"
      ? {
          email_to: seedData.nafdac_contacts.sf_alert_email,
          phone_complaints: seedData.nafdac_contacts.complaints_toll_free,
          phone_enquiries: seedData.nafdac_contacts.enquiries_line,
          reforms_email: seedData.nafdac_contacts.reforms_email,
          med_safety_url: seedData.nafdac_contacts.med_safety_url,
          subject: `[Komb Alert] Suspected Falsified/Substandard Pack: ${productName || "Unknown"} (Batch: ${batchNo || "N/A"})`,
          body: [
            "Suspected substandard/falsified medicine flagged via Komb.",
            `Verdict: ${verdict}`,
            `Product: ${productName || "Unreadable"}`,
            `Active Ingredient: ${activeIngredient || "Unreadable"}`,
            `NAFDAC Reg No: ${regNo || "MISSING"}`,
            `Batch No: ${batchNo || "MISSING"}`,
            `Expiry Date: ${pack.exp_date || "Unreadable"}`,
            `Stated Manufacturer: ${statedMaker || "Unreadable"}`,
            `Location: ${context.ward ? `${context.ward}, ` : ""}${context.lga} LGA, Kwara State`,
            `Triggered Rules: ${findings
              .filter((f) => f.severity !== "INFO")
              .map((f) => f.code)
              .join(", ")}`,
          ].join("\n"),
        }
      : undefined;

  return {
    verdict,
    headline,
    next_step_summary: nextStepSummary,
    layers_checked: [
      { layer: "ALERT_DB", label: "NAFDAC Alerts", status: layerStatus.ALERT_DB },
      { layer: "BLACKLIST", label: "Blacklist", status: layerStatus.BLACKLIST },
      { layer: "GREENBOOK_3WAY", label: "Greenbook 3-Way", status: layerStatus.GREENBOOK_3WAY },
      { layer: "STATUTORY_AUDIT", label: "Label Audit", status: layerStatus.STATUTORY_AUDIT },
      { layer: "LGA_RADAR", label: "LGA Radar", status: layerStatus.LGA_RADAR },
    ],
    findings,
    radar,
    next_actions: {
      mas_sms_route: masSmsRoute,
      nafdac_report_packet: nafdacReportPacket,
      adr_sms_route: {
        shortcode: seedData.nafdac_contacts.adr_sms_shortcode,
        instruction: seedData.nafdac_contacts.adr_sms_note,
      },
    },
  };
}
