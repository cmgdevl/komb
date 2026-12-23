import seedData from "@/data/komb-seed-data.json";
import {
  auditVerificationUrl,
  classifyNafdacPrefix,
  getCategoryMeta,
  type ProductCategory,
  validateGtin,
  validateSonCode,
} from "@/lib/product-codes";
import type {
  FindingSourceKind,
  GreenbookComparison,
  LayerName,
  LayerStatus,
  RadarSummary,
  VerificationFinding,
  VerificationResult,
  VerdictLevel,
  VisionExtractedPack,
} from "@/lib/schemas";

export interface AlertEntry {
  alert_id: string;
  date_issued: string;
  severity: string;
  product_name: string;
  product_category?: ProductCategory;
  genuine_target?: string;
  active_ingredient: string;
  fabricated_reg_numbers: string[];
  cloned_reg_numbers: string[];
  affected_batches: string[];
  stated_manufacturer: string;
  mimicked_brands: string[];
  red_flags: string[];
  source_url: string;
  source?: string;
}

export interface ScanContext {
  lga: string;
  ward?: string;
  reference_date?: string;
  radar_summary?: RadarSummary;
  live_registry_record?: RegistryRecord;
  live_lookup?: "not_found" | "unavailable";
  extra_alerts?: AlertEntry[];
}

export type RegistryRecord = (typeof seedData.greenbook_registry)[number] | LiveRegistryRecord;

export interface LiveRegistryRecord {
  nafdac_reg_no: string;
  product_name: string;
  active_ingredient: string;
  strength: string;
  manufacturer: string;
  aliases: string[];
  status: string;
  source: "greenbook_live";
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
  let cleaned = reg
    .toUpperCase()
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/^(?:(?:NAFDAC|REG(?:ISTRATION)?|NO\.?|NRN)[\s.:#-]+)+/gi, "")
    .replace(/[^A-Z0-9-]/g, "")
    .trim();

  const nrnParts = cleaned.match(/^([A-Z0-9]{2,3})-([A-Z0-9]{4,7})$/);
  if (nrnParts) {
    let prefix = nrnParts[1];
    let serial = nrnParts[2];
    if (/^O\d$/.test(prefix)) {
      prefix = `0${prefix[1]}`;
    }
    const trailingLetter = /[A-Z]$/.test(serial) && serial.length >= 5 ? serial.slice(-1) : "";
    const coreSerial = trailingLetter ? serial.slice(0, -1) : serial;
    if (/^[0-9OI]{4,6}$/.test(coreSerial)) {
      serial = `${coreSerial.replace(/O/g, "0").replace(/I/g, "1")}${trailingLetter}`;
      cleaned = `${prefix}-${serial}`;
    }
  }

  return cleaned;
}

export function normalizeText(str?: string | null): string {
  if (!str) return "";
  return str
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function getCoreEntityTokens(name?: string | null): string[] {
  return normalizeText(name)
    .split(" ")
    .filter((t) => t.length >= 2 && !CORPORATE_STOPWORDS.has(t));
}

const NAFDAC_SOURCE = seedData.nafdac_source_labels;

function kindOf(record?: { source?: string } | null): FindingSourceKind {
  return record?.source === "greenbook_live" ? "greenbook_live" : "nafdac";
}

function labelOf(kind: "alert" | "registry" | "blacklist", record?: { source?: string } | null): string {
  const k = kindOf(record);
  if (k === "greenbook_live") return kind === "registry" ? "live NAFDAC Greenbook" : NAFDAC_SOURCE[kind];
  return NAFDAC_SOURCE[kind];
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const UNCERTAIN_READ_FIELDS = [
  ["product_name", "product name"],
  ["nafdac_reg_no", "NAFDAC number"],
  ["batch_no", "batch number"],
  ["stated_manufacturer", "manufacturer"],
  ["barcode_gtin", "barcode"],
  ["son_cert_no", "SON mark"],
] as const;

function joinLabels(labels: string[]): string {
  return labels.length <= 1 ? labels.join("") : `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}

export function getProductTokens(text?: string | null): string[] {
  return normalizeText(text)
    .split(" ")
    .filter(
      (t) =>
        t.length >= 3 &&
        !DOSAGE_STOPWORDS.has(t) &&
        !/^\d+(mg|ml|mcg|g)?$/i.test(t)
    );
}

const KNOWN_GENUINE_TOKENS = new Set<string>([
  ...seedData.greenbook_registry.flatMap((e) => [
    ...getProductTokens(e.product_name),
    ...getProductTokens(e.active_ingredient),
  ]),
  ...seedData.nafdac_alerts.flatMap((a) => [
    ...getProductTokens(a.active_ingredient),
    ...getProductTokens(a.genuine_target),
    ...(a.mimicked_brands ?? []).flatMap((b) => getProductTokens(b)),
  ]),
]);

function counterfeitNameTokens(alert: (typeof seedData.nafdac_alerts)[number]): string[] {
  return getProductTokens(alert.product_name).filter((t) => t.length >= 5 && !KNOWN_GENUINE_TOKENS.has(t));
}

export function entityMatches(input?: string | null, target?: string | null): boolean {
  const head = input?.split(",")[0];
  if (head && head !== input && entityMatchesWhole(head, target)) return true;
  return entityMatchesWhole(input, target);
}

function entityMatchesWhole(input?: string | null, target?: string | null): boolean {
  const compactIn = normalizeText(input).replace(/\s+/g, "");
  const compactTarget = normalizeText(target).replace(/\s+/g, "");
  if (compactIn.length >= 2 && compactIn === compactTarget) {
    return true;
  }

  const inputTokens = [...new Set(getCoreEntityTokens(input))];
  const targetTokens = [...new Set(getCoreEntityTokens(target))];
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

export function isValidNafdacSyntax(regNo: string): boolean {
  return /^(?:0[1-9]|1[0-9]|[A-C](?:[1-9]|1[0-9]))-\d{4,6}[A-Z]?$/i.test(regNo);
}

export function parseExpiryYearMonth(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .replace(/^exp(?:iry)?\s*[:.\-]?\s*/i, "")
    .trim();

  const isoMatch = cleaned.match(/^(\d{4})[-/.](\d{1,2})(?:[-/.]\d{1,2})?$/);
  if (isoMatch) {
    const month = Number(isoMatch[2]);
    if (month >= 1 && month <= 12) {
      return `${isoMatch[1]}-${String(month).padStart(2, "0")}`;
    }
  }

  const dmyMatch = cleaned.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmyMatch) {
    const month = Number(dmyMatch[2]);
    if (month >= 1 && month <= 12) {
      return `${dmyMatch[3]}-${String(month).padStart(2, "0")}`;
    }
  }

  const myMatch = cleaned.match(/^(\d{1,2})[-/.](\d{4})$/);
  if (myMatch) {
    const month = Number(myMatch[1]);
    if (month >= 1 && month <= 12) {
      return `${myMatch[2]}-${String(month).padStart(2, "0")}`;
    }
  }

  const myShortMatch = cleaned.match(/^(\d{1,2})[-/.](\d{2})$/);
  if (myShortMatch) {
    const month = Number(myShortMatch[1]);
    if (month >= 1 && month <= 12) {
      return `20${myShortMatch[2]}-${String(month).padStart(2, "0")}`;
    }
  }

  const namedMatch = cleaned.match(/^([A-Za-z]{3,9})[\s\-/.,]+(\d{2,4})$/);
  if (namedMatch) {
    const monthStr = MONTH_MAP[namedMatch[1].toLowerCase()];
    if (monthStr) {
      const yearRaw = namedMatch[2];
      const year = yearRaw.length === 2 ? `20${yearRaw}` : yearRaw;
      return `${year}-${monthStr}`;
    }
  }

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

type RegistryComparison = "match" | "product" | "maker";

function compareWithGreenbookRecord(
  pack: VisionExtractedPack,
  gbRecord: RegistryRecord
): RegistryComparison {
  const productName = pack.product_name ?? "";
  const activeIngredient = pack.active_ingredient ?? "";
  const statedMaker = pack.stated_manufacturer ?? "";

  const ingredientMatches = activeIngredient
    ? productTokensOverlap(activeIngredient, gbRecord.active_ingredient, 0.5)
    : false;
  const nameMatches = productName ? productTokensOverlap(productName, gbRecord.product_name, 0.5) : false;

  if (!ingredientMatches && !nameMatches) return "product";

  const makerCandidates = [gbRecord.manufacturer, ...(gbRecord.aliases ?? [])];
  const makerMatches = Boolean(statedMaker) && makerCandidates.some((c) => entityMatches(statedMaker, c));

  if (!nameMatches && brandsClearlyDiffer(productName, gbRecord.product_name, [activeIngredient, gbRecord.active_ingredient])) {
    if (makerMatches) return "match";
    return (pack.low_confidence_fields ?? []).includes("product_name") ? "maker" : "product";
  }

  if (!statedMaker) return "match";
  return makerMatches ? "match" : "maker";
}

function brandTokens(name: string, ingredientTexts: string[]): string[] {
  const ingredientWords = new Set(ingredientTexts.flatMap((t) => getProductTokens(t)));
  return getProductTokens(name).filter((t) => !ingredientWords.has(t) && !/\d/.test(t));
}

function brandsClearlyDiffer(packName: string, registeredName: string, ingredientTexts: string[]): boolean {
  const packBrand = brandTokens(packName, ingredientTexts);
  const registeredBrand = brandTokens(registeredName, ingredientTexts);
  if (packBrand.length === 0 || registeredBrand.length === 0) return false;
  return !packBrand.some((a) =>
    registeredBrand.some((b) => {
      const allowed = Math.max(1, Math.floor(Math.min(a.length, b.length) / 4));
      return a === b || levenshteinDistance(a, b) <= allowed;
    })
  );
}

const MEDICINE_FORM_WORDS = new Set([
  "tablet",
  "tablets",
  "tab",
  "tabs",
  "capsule",
  "capsules",
  "caplet",
  "caplets",
  "syrup",
  "suspension",
  "injection",
  "injectable",
  "softgel",
  "dispersible",
  "infusion",
  "ampoule",
  "ampoules",
  "lozenge",
  "lozenges",
  "pessary",
  "suppository",
  "antibiotic",
  "antimalarial",
]);

const DOSE_PATTERN = /\b\d+(\.\d+)?\s?(mg|mcg|µg|iu)\b/i;

export function medicineSignals(pack: VisionExtractedPack): string[] {
  const signals: string[] = [];
  const prefixClass = classifyNafdacPrefix(pack.nafdac_reg_no);
  if (prefixClass && prefixClass.categories.length === 1 && prefixClass.categories[0] === "medicine") {
    signals.push("a NAFDAC medicine registration number");
  }
  const category = pack.product_category;
  if (pack.active_ingredient?.trim() && category !== "agro_chemical" && category !== "cosmetics") {
    signals.push("an active ingredient");
  }
  const text = `${pack.product_name ?? ""} ${pack.strength ?? ""}`;
  if (DOSE_PATTERN.test(text)) signals.push("a dose strength");
  const words = normalizeText(pack.product_name).split(" ");
  if (words.some((w) => MEDICINE_FORM_WORDS.has(w))) signals.push("a medicine dosage form");
  const regNo = normalizeRegNo(pack.nafdac_reg_no);
  if (regNo && seedData.greenbook_registry.some((g) => normalizeRegNo(g.nafdac_reg_no) === regNo)) {
    signals.push("a registered medicine number");
  }
  return signals;
}

export function verifyProductPack(
  pack: VisionExtractedPack,
  context: ScanContext
): VerificationResult {
  const explicitCategory = pack.product_category;
  const signals = explicitCategory && explicitCategory !== "medicine" ? medicineSignals(pack) : [];
  const reclassified = signals.length > 0;
  const category: ProductCategory = reclassified ? "medicine" : explicitCategory ?? "medicine";
  const categoryMeta = getCategoryMeta(category);
  const isMedicine = category === "medicine";

  const findings: VerificationFinding[] = [];
  let hasStopSignal = false;
  let hasCautionSignal = false;
  let needsSecondPhoto = false;
  let stopReason: "alert" | "clone" | "blacklist" | "expired" | "spoof_url" | null = null;
  let cautionReason:
    | "cluster"
    | "lookalike"
    | "label"
    | "unclear"
    | "maker"
    | "registry"
    | "barcode"
    | "qr_url"
    | "seal"
    | null = null;
  let greenbookComparison: GreenbookComparison | undefined;

  if (reclassified) {
    findings.push({
      layer: "STATUTORY_AUDIT",
      severity: "INFO",
      code: "CHECKED_AS_MEDICINE",
      title: "Checked as a medicine",
      detail: `This item was filed as ${getCategoryMeta(explicitCategory!).label.toLowerCase()}, but the label shows ${signals.join(", ")}. Medicines must carry a NAFDAC registration number, so the medicine rules were applied.`,
    });
  }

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
  const barcodeAnalysis = validateGtin(pack.barcode_gtin);
  const sonAnalysis = validateSonCode(pack.son_cert_no);
  const qrAudit = auditVerificationUrl(pack.qr_url);
  const serialNo = pack.serial_no?.trim() || "";

  const localRecord = regNo
    ? seedData.greenbook_registry.find(
        (entry) => normalizeRegNo(entry.nafdac_reg_no) === regNo
      )
    : undefined;
  const liveRecord =
    !localRecord && context.live_registry_record && normalizeRegNo(context.live_registry_record.nafdac_reg_no) === regNo
      ? context.live_registry_record
      : undefined;
  const gbRecord: RegistryRecord | undefined = localRecord ?? liveRecord;

  const agentAlertIds = new Set((context.extra_alerts ?? []).map((a) => a.alert_id));
  const alertsToCheck: AlertEntry[] = [
    ...seedData.nafdac_alerts,
    ...(context.extra_alerts ?? []).filter((a) => !seedData.nafdac_alerts.some((h) => h.alert_id === a.alert_id)),
  ];

  for (const alert of alertsToCheck) {
    const fromAgent = agentAlertIds.has(alert.alert_id);
    const fabricatedMatch =
      regNo !== "" &&
      alert.fabricated_reg_numbers.map(normalizeRegNo).includes(regNo);

    const normalizedBatches = alert.affected_batches.map(normalizeRegNo);
    const batchMatch =
      batchNo !== "" &&
      ((!fromAgent && normalizedBatches.includes("ALL")) || normalizedBatches.includes(batchNo)) &&
      (productTokensOverlap(productName, alert.product_name) ||
        (alert.genuine_target
          ? productTokensOverlap(productName, alert.genuine_target)
          : false) ||
        productTokensOverlap(activeIngredient, alert.active_ingredient));

    const isClonedRegInAlert =
      regNo !== "" &&
      alert.cloned_reg_numbers.map(normalizeRegNo).includes(regNo);
    const matchesGenuineOwner = gbRecord ? compareWithGreenbookRecord(pack, gbRecord) !== "product" : false;
    const clonedRegAlertMatch =
      isClonedRegInAlert && (!matchesGenuineOwner || batchMatch);

    const isBatchSpecificGenuineBrandAlert =
      Boolean(alert.genuine_target) &&
      alert.affected_batches.length > 0 &&
      productTokensOverlap(alert.product_name, alert.genuine_target);

    const counterfeitNameAndMakerMatch =
      !fromAgent &&
      !isBatchSpecificGenuineBrandAlert &&
      productTokensOverlap(productName, alert.product_name) &&
      entityMatches(statedMaker, alert.stated_manufacturer);

    if (fabricatedMatch || clonedRegAlertMatch || batchMatch || counterfeitNameAndMakerMatch) {
      hasStopSignal = true;
      stopReason = stopReason ?? "alert";
      layerStatus.ALERT_DB = "FAIL";
      findings.push({
        layer: "ALERT_DB",
        severity: "CRITICAL",
        code: `NAFDAC_ALERT_${alert.alert_id}`,
        title: `Matched ${labelOf("alert", alert)} ${alert.alert_id}`,
        detail: `${capitalize(labelOf("alert", alert))} ${alert.alert_id} (${alert.severity.toLowerCase()}, issued ${alert.date_issued}) covers this product: ${alert.red_flags.join(". ")}.`,
        source_url: alert.source_url,
        source_kind: kindOf(alert),
      });
    } else if (
      isBatchSpecificGenuineBrandAlert &&
      !batchNo &&
      productTokensOverlap(productName, alert.genuine_target)
    ) {
      layerStatus.ALERT_DB = upgradeStatus(layerStatus.ALERT_DB, "INFO");
      findings.push({
        layer: "ALERT_DB",
        severity: "INFO",
        code: `CHECK_BATCH_ALERT_${alert.alert_id}`,
        title: `Check batch number against Alert ${alert.alert_id}`,
        detail: `There is an active ${labelOf("alert", alert)} on counterfeit ${alert.product_name} Batch ${alert.affected_batches.join(", ")}. Because no batch number was read from your photo, please check the pack directly to confirm it is not ${alert.affected_batches.join(" or ")}.`,
        source_url: alert.source_url,
        source_kind: kindOf(alert),
      });
    }
  }

  if (statedMaker) {
    for (const banned of seedData.blacklisted_manufacturers) {
      if (
        entityMatches(statedMaker, banned.manufacturer_name) ||
        entityMatches(statedMaker, banned.local_marketer)
      ) {
        hasStopSignal = true;
        stopReason = stopReason ?? "blacklist";
        layerStatus.BLACKLIST = "FAIL";
        findings.push({
          layer: "BLACKLIST",
          severity: "CRITICAL",
          code: "BLACKLISTED_MANUFACTURER",
          title: `Manufacturer or marketer is on the ${labelOf("blacklist", banned)}`,
          detail: `"${statedMaker}" matches the ${labelOf("blacklist", banned)} (${banned.manufacturer_name} / ${banned.local_marketer}, listed ${banned.date_listed}): ${banned.reason}.`,
          source_url: banned.source_url,
          source_kind: kindOf(banned),
        });
      }
    }
  }

  let greenbookVerified = false;
  const hasAlternateCode = Boolean(barcodeAnalysis || sonAnalysis || qrAudit || serialNo);

  if (!regNo) {
    if (!categoryMeta.requiresNafdac) {
      if (!hasAlternateCode) {
        if (pack.nrn_panel_visible === false) {
          needsSecondPhoto = true;
          layerStatus.GREENBOOK_3WAY = upgradeStatus(layerStatus.GREENBOOK_3WAY, "INFO");
          findings.push({
            layer: "GREENBOOK_3WAY",
            severity: "INFO",
            code: "IDENTIFIER_PANEL_NOT_VISIBLE",
            title: "No barcode, SON mark, or serial panel visible on this side",
            detail:
              "Flip the box to show the EAN/UPC barcode, SON MANCAP/SONCAP certification mark, QR code, or serial plate, or type the code below.",
          });
        } else {
          hasCautionSignal = true;
          cautionReason = cautionReason ?? "label";
          layerStatus.GREENBOOK_3WAY = upgradeStatus(layerStatus.GREENBOOK_3WAY, "WARN");
          findings.push({
            layer: "GREENBOOK_3WAY",
            severity: "WARNING",
            code: "MISSING_PRODUCT_IDENTIFIER",
            title: "No barcode, SON mark, QR link, or registration number found",
            detail:
              "Genuine retail packaging usually carries an EAN/UPC barcode, SON MANCAP/SONCAP mark, serial number, or verification QR code. Inspect all sides before buying.",
          });
        }
      }
    } else if (pack.nrn_panel_visible === false) {
      needsSecondPhoto = true;
      layerStatus.GREENBOOK_3WAY = upgradeStatus(layerStatus.GREENBOOK_3WAY, "INFO");
      findings.push({
        layer: "GREENBOOK_3WAY",
        severity: "INFO",
        code: "NRN_PANEL_NOT_VISIBLE",
        title: "NAFDAC number not visible on this side",
        detail:
          "The registration number is usually printed on the back or side panel. Flip the box and take a second photo, or type the NAFDAC number below to finish checking.",
      });
    } else if (pack.is_small_blister_or_vial === true) {
      hasCautionSignal = true;
      cautionReason = cautionReason ?? "label";
      layerStatus.GREENBOOK_3WAY = upgradeStatus(layerStatus.GREENBOOK_3WAY, "WARN");
      findings.push({
        layer: "GREENBOOK_3WAY",
        severity: "WARNING",
        code: "CUT_STRIP_MISSING_NRN",
        title: "Cut strip has no visible NAFDAC number",
        detail:
          "Loose strips and small vials often omit the registration number. Ask the pharmacist or chemist to show you the outer carton before you pay.",
      });
    } else {
      hasCautionSignal = true;
      cautionReason = cautionReason ?? "label";
      layerStatus.GREENBOOK_3WAY = upgradeStatus(layerStatus.GREENBOOK_3WAY, "WARN");
      findings.push({
        layer: "GREENBOOK_3WAY",
        severity: "WARNING",
        code: "MISSING_NAFDAC_REG_NO",
        title: "No NAFDAC registration number found",
        detail: isMedicine
          ? "Every registered full medicine carton in Nigeria must carry a NAFDAC Registration Number. Please check all sides of the pack or choose a registered alternative."
          : `Regulated ${categoryMeta.label.toLowerCase()} sold in Nigeria should carry a NAFDAC Registration Number. Check all sides of the pack before buying.`,
      });
    }
  } else if (!isValidNafdacSyntax(regNo)) {
    hasCautionSignal = true;
    cautionReason = cautionReason ?? "label";
    layerStatus.GREENBOOK_3WAY = upgradeStatus(layerStatus.GREENBOOK_3WAY, "WARN");
    findings.push({
      layer: "GREENBOOK_3WAY",
      severity: "WARNING",
      code: "UNRECOGNIZED_NRN_FORMAT",
      title: `Unusual NAFDAC number format (${regNo})`,
      detail: `Standard Nigerian NAFDAC numbers look like 04-1234, A4-1234, 01-1234, 02-1234, or A11-1234. Check whether a digit was misread above. You can correct it inline and re-check immediately.`,
      source_url: seedData.nafdac_contacts.greenbook_url,
    });
  } else if (gbRecord) {
    const comparison = compareWithGreenbookRecord(pack, gbRecord);
    const matched = comparison === "match";
    greenbookComparison = {
      reg_no: regNo,
      match: matched,
      mismatch: comparison === "match" ? null : comparison,
      scanned_product: productName || activeIngredient || "Unreadable product",
      scanned_manufacturer: statedMaker || "Not printed on this side",
      official_product: gbRecord.product_name,
      official_ingredient: gbRecord.active_ingredient,
      official_manufacturer: gbRecord.manufacturer,
      source_url: seedData.nafdac_contacts.greenbook_url,
    };

    if (comparison === "maker") {
      hasCautionSignal = true;
      cautionReason = cautionReason ?? "maker";
      layerStatus.GREENBOOK_3WAY = "WARN";
      findings.push({
        layer: "GREENBOOK_3WAY",
        severity: "WARNING",
        code: "REGISTRY_MAKER_MISMATCH",
        source_kind: kindOf(gbRecord),
        title: `${regNo} matches ${gbRecord.product_name}, but the maker differs`,
        detail: `In the ${labelOf("registry", gbRecord)}, ${regNo} is ${gbRecord.product_name} by ${gbRecord.manufacturer}. This pack names ${statedMaker}. Genuine imports and contract-made packs can print a different factory, so this alone does not mean the pack is fake: check the pack also names ${gbRecord.manufacturer}, and scratch the MAS panel if there is one.`,
        source_url: seedData.nafdac_contacts.greenbook_url,
      });
    } else if (!matched && kindOf(gbRecord) === "greenbook_live") {
      hasCautionSignal = true;
      cautionReason = cautionReason ?? "registry";
      layerStatus.GREENBOOK_3WAY = "WARN";
      findings.push({
        layer: "GREENBOOK_3WAY",
        severity: "WARNING",
        code: "LIVE_GREENBOOK_PRODUCT_MISMATCH",
        title: `The live NAFDAC Greenbook lists ${regNo} for a different medicine`,
        detail: `The live NAFDAC Greenbook lists ${regNo} as ${gbRecord.product_name} (${gbRecord.active_ingredient}) by ${gbRecord.manufacturer}, not ${productName || "this product"}. A number printed on the wrong medicine is a sign of a cloned number: check the number was read correctly, and do not take the pack until a pharmacist confirms it.`,
        source_url: seedData.nafdac_contacts.greenbook_url,
        source_kind: "greenbook_live",
      });
    } else if (!matched) {
      hasStopSignal = true;
      stopReason = stopReason ?? "clone";
      layerStatus.GREENBOOK_3WAY = "FAIL";
      findings.push({
        layer: "GREENBOOK_3WAY",
        severity: "CRITICAL",
        code: "CLONED_GREENBOOK_REG_NO",
        source_kind: kindOf(gbRecord),
        title: `Registration number ${regNo} belongs to a different medicine`,
        detail: `In the ${labelOf("registry", gbRecord)}, ${regNo} is registered to ${gbRecord.product_name} (${gbRecord.active_ingredient}) by ${gbRecord.manufacturer}, not ${productName || "this product"} by ${statedMaker || "this manufacturer"}.`,
        source_url: seedData.nafdac_contacts.greenbook_url,
      });
    } else {
      greenbookVerified = true;
      layerStatus.GREENBOOK_3WAY = "PASS";
      findings.push({
        layer: "GREENBOOK_3WAY",
        severity: "INFO",
        code: "GREENBOOK_RECORD_MATCHED",
        source_kind: kindOf(gbRecord),
        title: `Registration ${regNo} matches the ${labelOf("registry", gbRecord)}`,
        detail: statedMaker
          ? `Confirmed ${gbRecord.product_name} by ${gbRecord.manufacturer}. Because counterfeiters can still imitate valid boxes, scratch the silver MAS panel if present to verify this exact unit.`
          : `${regNo} is registered to ${gbRecord.product_name}, which matches the name on this pack. The manufacturer wasn't readable in this photo, so check the pack names ${gbRecord.manufacturer}.`,
        source_url: seedData.nafdac_contacts.greenbook_url,
      });
    }
    if (gbRecord.status && /expired|suspend|cancel|revok|withdraw|inactive/i.test(gbRecord.status)) {
      hasCautionSignal = true;
      cautionReason = cautionReason ?? "registry";
      layerStatus.GREENBOOK_3WAY = upgradeStatus(layerStatus.GREENBOOK_3WAY, "WARN");
      findings.push({
        layer: "GREENBOOK_3WAY",
        severity: "WARNING",
        code: "REGISTRATION_NOT_ACTIVE",
        title: `Registration ${regNo} is not marked active`,
        detail: `The ${labelOf("registry", gbRecord)} marks ${regNo} (${gbRecord.product_name}) as "${gbRecord.status}". Ask the pharmacist why, and check for newer stock.`,
        source_url: seedData.nafdac_contacts.greenbook_url,
        source_kind: kindOf(gbRecord),
      });
    }
  } else {
    const prefixClass = classifyNafdacPrefix(regNo);
    if (
      explicitCategory &&
      prefixClass &&
      !prefixClass.categories.includes(explicitCategory) &&
      explicitCategory !== "household_general"
    ) {
      hasCautionSignal = true;
      cautionReason = cautionReason ?? "label";
      layerStatus.GREENBOOK_3WAY = upgradeStatus(layerStatus.GREENBOOK_3WAY, "WARN");
      findings.push({
        layer: "GREENBOOK_3WAY",
        severity: "WARNING",
        code: "NAFDAC_CATEGORY_MISMATCH",
        title: `NAFDAC prefix ${prefixClass.code}- belongs to ${prefixClass.label}, not ${categoryMeta.label}`,
        detail: `Number ${regNo} uses a ${prefixClass.code}- prefix issued for ${prefixClass.label.toLowerCase()}, but this item is categorised as ${categoryMeta.label.toLowerCase()}. Counterfeiters sometimes copy unrelated registration numbers onto the wrong product type.`,
        source_url: seedData.nafdac_contacts.greenbook_url,
      });
    } else {
      layerStatus.GREENBOOK_3WAY = upgradeStatus(layerStatus.GREENBOOK_3WAY, "INFO");
      const whereChecked =
        context.live_lookup === "not_found"
          ? "Komb's records, and the live NAFDAC Greenbook search did not return it either. The Greenbook does not list every registered product"
          : context.live_lookup === "unavailable"
            ? "Komb's records, and the live NAFDAC Greenbook could not be reached just now"
            : `Komb's ${seedData.greenbook_registry.length}-record offline index`;
      const prefixNote = prefixClass ? ` Prefix ${prefixClass.code}- matches ${prefixClass.label}.` : "";
      findings.push({
        layer: "GREENBOOK_3WAY",
        severity: "INFO",
        code: "REG_NO_NOT_IN_LOCAL_GREENBOOK",
        title: `Valid format (${regNo}), no registry record found`,
        detail: `This number uses valid NAFDAC syntax and has no active alert, but is not in ${whereChecked}.${prefixNote} That does not mean it is fake. Confirm on greenbook.nafdac.gov.ng${isMedicine ? " or scratch the MAS panel" : ""}.`,
        source_url: seedData.nafdac_contacts.greenbook_url,
      });
    }
  }

  if (sonAnalysis) {
    if (sonAnalysis.valid) {
      if (layerStatus.GREENBOOK_3WAY === "INFO") {
        layerStatus.GREENBOOK_3WAY = "PASS";
      }
      findings.push({
        layer: "GREENBOOK_3WAY",
        severity: "INFO",
        code: "SON_CODE_SYNTAX_VALID",
        title: `Valid SON ${sonAnalysis.scheme} format (${sonAnalysis.normalized})`,
        detail: `Code ${sonAnalysis.normalized} matches Standards Organisation of Nigeria ${sonAnalysis.scheme} syntax. Confirm the physical SON hologram and certificate owner on son.gov.ng.`,
        source_url: "https://son.gov.ng/",
      });
    } else {
      hasCautionSignal = true;
      cautionReason = cautionReason ?? "label";
      layerStatus.GREENBOOK_3WAY = upgradeStatus(layerStatus.GREENBOOK_3WAY, "WARN");
      findings.push({
        layer: "GREENBOOK_3WAY",
        severity: "WARNING",
        code: "UNRECOGNIZED_SON_FORMAT",
        title: `Unusual SON certification code (${sonAnalysis.normalized})`,
        detail:
          "Genuine Nigerian SON MANCAP/SONCAP marks typically follow FT-XXXX, NIS-XXXX, MANCAP-XXXX, or SC-XXXXXX formats. Check if a character was misread or inspect the seal.",
        source_url: "https://son.gov.ng/",
      });
    }
  }

  if (barcodeAnalysis) {
    if (barcodeAnalysis.valid) {
      const originText = barcodeAnalysis.gs1_origin
        ? ` GS1 prefix registered in ${barcodeAnalysis.gs1_origin}.`
        : "";
      findings.push({
        layer: "STATUTORY_AUDIT",
        severity: "INFO",
        code: "BARCODE_CHECKSUM_VALID",
        title: `Valid ${barcodeAnalysis.format} barcode (${barcodeAnalysis.normalized})`,
        detail: `GS1 check digit (${barcodeAnalysis.actual_check_digit}) is arithmetically correct.${originText} A correct check digit is easy to print on a fake, so it only rules out a misprint or misread; it does not show the item is genuine. GS1 prefixes show where the barcode was registered, not where the item was made.`,
      });
    } else {
      hasCautionSignal = true;
      cautionReason = cautionReason ?? "barcode";
      layerStatus.STATUTORY_AUDIT = upgradeStatus(layerStatus.STATUTORY_AUDIT, "WARN");
      const reasonDetail =
        barcodeAnalysis.format === "INVALID_LENGTH"
          ? `Barcode "${barcodeAnalysis.normalized}" has ${barcodeAnalysis.normalized.length} digits instead of a standard 8, 12, 13, or 14-digit GS1 GTIN.`
          : `${barcodeAnalysis.format} barcode "${barcodeAnalysis.normalized}" failed its GS1 Mod-10 check digit (ends in ${barcodeAnalysis.actual_check_digit}, mathematically expects ${barcodeAnalysis.expected_check_digit}).`;
      findings.push({
        layer: "STATUTORY_AUDIT",
        severity: "WARNING",
        code: "INVALID_BARCODE_CHECKSUM",
        title: "Barcode failed GS1 check-digit verification",
        detail: `${reasonDetail} Counterfeit cartons frequently print invented or altered barcodes. Check whether a digit was misread, or reject the item if the printed digits match.`,
      });
    }
  }

  if (qrAudit) {
    if (qrAudit.status === "SPOOFED") {
      hasStopSignal = true;
      stopReason = stopReason ?? "spoof_url";
      layerStatus.STATUTORY_AUDIT = "FAIL";
      findings.push({
        layer: "STATUTORY_AUDIT",
        severity: "CRITICAL",
        code: "SPOOFED_VERIFICATION_URL",
        title: `QR verification link looks spoofed (${qrAudit.hostname ?? "invalid host"})`,
        detail: `${qrAudit.reason} Counterfeiters print fake QR pages that always return "Genuine". Do not trust this code or enter personal details on that page.`,
      });
    } else if (qrAudit.status === "SUSPICIOUS") {
      hasCautionSignal = true;
      cautionReason = cautionReason ?? "qr_url";
      layerStatus.STATUTORY_AUDIT = upgradeStatus(layerStatus.STATUTORY_AUDIT, "WARN");
      findings.push({
        layer: "STATUTORY_AUDIT",
        severity: "WARNING",
        code: "SUSPICIOUS_QR_URL",
        title: `Verification QR link needs caution (${qrAudit.hostname ?? "unverified"})`,
        detail: qrAudit.reason,
      });
    } else if (qrAudit.status === "OFFICIAL") {
      findings.push({
        layer: "STATUTORY_AUDIT",
        severity: "INFO",
        code: "OFFICIAL_QR_DOMAIN",
        title: `QR points to official domain (${qrAudit.hostname})`,
        detail: qrAudit.reason,
      });
    } else {
      findings.push({
        layer: "STATUTORY_AUDIT",
        severity: "INFO",
        code: "QR_DOMAIN_HTTPS",
        title: `QR link uses HTTPS (${qrAudit.hostname})`,
        detail: qrAudit.reason,
      });
    }
  }

  if (pack.seal_intact === false) {
    hasCautionSignal = true;
    cautionReason = cautionReason ?? "seal";
    layerStatus.STATUTORY_AUDIT = upgradeStatus(layerStatus.STATUTORY_AUDIT, "WARN");
    findings.push({
      layer: "STATUTORY_AUDIT",
      severity: "WARNING",
      code: "BROKEN_TAMPER_SEAL",
      title: "Tamper-evident seal appears broken or missing",
      detail:
        "Refilled bottles, swapped electronics, and tampered cartons often show broken seals, glue residue, or missing holograms. Inspect the contents carefully before paying.",
    });
  }

  if (
    pack.has_physical_factory_address === false &&
    pack.manufacturer_panel_visible !== false &&
    pack.is_small_blister_or_vial !== true
  ) {
    hasCautionSignal = true;
    cautionReason = cautionReason ?? "label";
    layerStatus.STATUTORY_AUDIT = upgradeStatus(layerStatus.STATUTORY_AUDIT, "WARN");
    findings.push({
      layer: "STATUTORY_AUDIT",
      severity: "WARNING",
      code: "MISSING_PHYSICAL_ADDRESS",
      title: "No physical factory address visible",
      detail: isMedicine
        ? "NAFDAC Drug Labelling Regulations require a complete physical manufacturing site address on full cartons. A website or email alone is not enough."
        : "Genuine regulated packaging must display a traceable manufacturer or importer street address. A website or phone number alone is a red flag.",
    });
  }

  const parsedExp = parseExpiryYearMonth(pack.exp_date);
  if (parsedExp) {
    const refMonth = context.reference_date || new Date().toISOString().slice(0, 7);
    const expiryReadUncertain = (pack.low_confidence_fields ?? []).includes("exp_date");
    if (parsedExp < refMonth && expiryReadUncertain) {
      hasCautionSignal = true;
      cautionReason = cautionReason ?? "label";
      layerStatus.STATUTORY_AUDIT = upgradeStatus(layerStatus.STATUTORY_AUDIT, "WARN");
      findings.push({
        layer: "STATUTORY_AUDIT",
        severity: "WARNING",
        code: "EXPIRY_POSSIBLY_PASSED",
        title: `Check the expiry date: it may read ${parsedExp}`,
        detail: `The expiry print was unclear in this photo and may say ${parsedExp}, which is before ${refMonth}. Read the date on the pack yourself, or correct it below to re-check.`,
      });
    } else if (parsedExp < refMonth) {
      hasStopSignal = true;
      stopReason = stopReason ?? "expired";
      layerStatus.STATUTORY_AUDIT = upgradeStatus(layerStatus.STATUTORY_AUDIT, "FAIL");
      findings.push({
        layer: "STATUTORY_AUDIT",
        severity: "CRITICAL",
        code: "EXPIRED_PRODUCT",
        title: `Expired in ${parsedExp}`,
        detail: `This pack passed its expiry date (${parsedExp}) before ${refMonth}. Please return it to the seller and do not ${categoryMeta.consumeVerb} it.`,
      });
    }
  }

  if (productName) {
    const scannedBrandTokens = getProductTokens(productName).filter(
      (t) => t.length >= 5 && !KNOWN_GENUINE_TOKENS.has(t)
    );
    for (const alert of seedData.nafdac_alerts) {
      const counterfeitNames = counterfeitNameTokens(alert);
      let hit: { token: string; target: string; isCounterfeitName: boolean } | null = null;
      for (const token of scannedBrandTokens) {
        const name = counterfeitNames.find(
          (n) => levenshteinDistance(token, n) <= (n.length >= 7 ? 2 : 1)
        );
        if (name) {
          hit = { token, target: name, isCounterfeitName: true };
          break;
        }
        const brand = (alert.mimicked_brands ?? []).find((b) => {
          const dist = levenshteinDistance(token, normalizeText(b));
          return dist >= 1 && dist <= 2;
        });
        if (brand) {
          hit = { token, target: brand, isCounterfeitName: false };
          break;
        }
      }
      if (!hit) continue;
      hasCautionSignal = true;
      cautionReason = cautionReason ?? "lookalike";
      layerStatus.STATUTORY_AUDIT = upgradeStatus(layerStatus.STATUTORY_AUDIT, "WARN");
      const imitated = alert.mimicked_brands?.[0] ?? alert.genuine_target;
      findings.push({
        layer: "STATUTORY_AUDIT",
        severity: "WARNING",
        code: "LOOKALIKE_BRAND_NAME",
        title: hit.isCounterfeitName
          ? `Brand spelling "${hit.token}" matches a counterfeit named in ${labelOf("alert", alert)} ${alert.alert_id}`
          : `Brand spelling "${hit.token}" closely mimics "${hit.target}"`,
        detail: hit.isCounterfeitName
          ? `${capitalize(labelOf("alert", alert))} ${alert.alert_id} names ${alert.product_name} as counterfeit${imitated ? `, imitating genuine ${imitated}` : ""}. Inspect the batch number and verify before paying.`
          : `Counterfeiters flagged in ${labelOf("alert", alert)} ${alert.alert_id} used near-identical spellings to imitate genuine ${hit.target}. Inspect the batch number and verify before paying.`,
        source_url: alert.source_url,
        source_kind: kindOf(alert),
      });
    }
  }

  const uncertainFields = UNCERTAIN_READ_FIELDS.filter(
    ([field]) => (pack.low_confidence_fields ?? []).includes(field) && Boolean(pack[field])
  ).map(([, label]) => label);
  if (!hasStopSignal && !hasCautionSignal && !needsSecondPhoto && uncertainFields.length > 0) {
    hasCautionSignal = true;
    cautionReason = "unclear";
    layerStatus.STATUTORY_AUDIT = upgradeStatus(layerStatus.STATUTORY_AUDIT, "WARN");
    findings.push({
      layer: "STATUTORY_AUDIT",
      severity: "WARNING",
      code: "UNCLEAR_READ",
      title: "This photo was too unclear to clear the pack",
      detail: `The ${joinLabels(uncertainFields)} could not be read with confidence, so a misread could hide a match. Retake the photo in good light, or tap "Correct a misread digit" and type what the pack says.`,
    });
  }

  const radar = context.radar_summary;
  if (radar) {
    if (radar.cluster_active) {
      hasCautionSignal = true;
      cautionReason = "cluster";
      layerStatus.LGA_RADAR = "FAIL";
      const wardText = radar.wards.length > 0 ? ` (${radar.wards.join(", ")})` : "";
      findings.push({
        layer: "LGA_RADAR",
        severity: "CRITICAL",
        code: "LOCAL_OUTBREAK_CLUSTER",
        title: `${radar.unique_sightings_48h} people flagged this batch in ${radar.lga}`,
        detail: `${radar.unique_sightings_48h} separate devices flagged Batch ${batchNo || "unknown"} across ${radar.lga} LGA${wardText} in the last 48 hours. Avoid this batch and share the report with regulators.`,
      });
    } else if (radar.unique_sightings_48h > 0) {
      layerStatus.LGA_RADAR = "INFO";
      const dupNote = radar.duplicate_suppressed
        ? " Your repeat scan was deduplicated so one phone cannot skew the count."
        : "";
      findings.push({
        layer: "LGA_RADAR",
        severity: "INFO",
        code: "LOCAL_MONITORING_NOTE",
        title: `${radar.unique_sightings_48h} of ${radar.threshold} sightings in ${radar.lga} (48h)`,
        detail: `Batch ${batchNo || "unknown"} is being monitored in ${radar.lga} LGA; ${radar.threshold} unique devices within 48 hours trigger a community cluster warning.${dupNote}`,
      });
    }
  }

  let verdict: VerdictLevel = "NO_ALERT_VERIFY_MAS";
  let headline = isMedicine
    ? "No warnings found: confirm the physical pack before taking"
    : `No warnings found: inspect physical seals before you ${categoryMeta.consumeVerb} this item`;
  let nextStepSummary = isMedicine
    ? "Nothing on this label matched an alert, the blacklist, or a cloned registration number. Because a photo cannot test the medicine inside, scratch the silver MAS panel if present or confirm on Greenbook before taking."
    : "No active recall, blacklist hit, barcode checksum error, or spoofed QR domain appeared. Because counterfeiters can still copy packaging, verify the tamper seal, print quality, and manufacturer channel before paying.";

  if (hasStopSignal) {
    verdict = "STOP_DO_NOT_TAKE";
    const actionPhrase = isMedicine ? "Do not take this pack" : `Do not ${categoryMeta.consumeVerb} or buy this product`;
    if (stopReason === "alert") {
      headline = `${actionPhrase}: it matches an active safety alert`;
    } else if (stopReason === "clone") {
      headline = `${actionPhrase}: its NAFDAC number belongs to another medicine`;
    } else if (stopReason === "blacklist") {
      headline = `${actionPhrase}: the listed company is blacklisted`;
    } else if (stopReason === "spoof_url") {
      headline = `${actionPhrase}: its verification QR points to a spoofed domain`;
    } else {
      headline = `${actionPhrase}: it is past its expiry date`;
    }
    nextStepSummary = isMedicine
      ? "Set this pack aside and do not pay for or swallow it. You can copy or send the pre-filled report below straight to NAFDAC so they can protect other families nearby."
      : "Set this item aside and do not pay for it. You can submit the pre-filled report below so regulators and local buyers in your LGA are warned.";
  } else if (hasCautionSignal) {
    verdict = "CAUTION_CHECK_FURTHER";
    if (cautionReason === "cluster") {
      headline = `Pause: multiple people in ${context.lga} flagged this same batch`;
    } else if (cautionReason === "unclear") {
      headline = "Pause: this photo was too unclear to clear the pack";
    } else if (cautionReason === "lookalike") {
      headline = "Pause: this brand name closely mimics a counterfeited product";
    } else if (cautionReason === "barcode") {
      headline = "Pause: the barcode failed GS1 check-digit verification";
    } else if (cautionReason === "qr_url") {
      headline = "Pause: the verification QR link looks suspicious";
    } else if (cautionReason === "seal") {
      headline = "Pause: the tamper-evident seal appears broken or missing";
    } else if (cautionReason === "maker") {
      headline = "Pause: the maker on this pack differs from the registry record";
    } else if (cautionReason === "registry") {
      headline = "Pause: the NAFDAC registry record for this number needs a closer check";
    } else {
      headline = "Pause: important safety details on this pack need a closer check";
    }
    nextStepSummary = isMedicine
      ? "Hold off before taking this medicine. Double-check any misread fields below, ask the pharmacist to show the full outer carton, scratch the MAS panel if present, or report suspect stock to NAFDAC."
      : "Hold off before buying. Double-check any misread barcode or code below, inspect the seal and packaging print, or report suspect stock.";
  } else if (needsSecondPhoto) {
    verdict = "INCOMPLETE_PHOTO";
    headline = categoryMeta.requiresNafdac
      ? "Turn the box over so we can check its NAFDAC number"
      : "Turn the box over so we can scan its barcode, SON mark, or serial";
    nextStepSummary = categoryMeta.requiresNafdac
      ? "No alert appeared on the front label, but the NAFDAC Registration Number wasn't in view. Add a quick photo of the back or side panel, or type the NRN inline below, to complete your check."
      : "No alert appeared on the front face, but the barcode, SON mark, QR code, or serial plate wasn't in view. Add a back photo or type the code below.";
  } else if (greenbookVerified) {
    headline = `No warnings found: registration matches the ${labelOf("registry", gbRecord)}`;
    nextStepSummary = statedMaker
      ? `The registration number, medicine name, and manufacturer all match the ${labelOf("registry", gbRecord)}. Scratch the silver MAS panel if present to confirm this exact physical pack.`
      : `The registration number and medicine name match the ${labelOf("registry", gbRecord)}. The manufacturer wasn't readable, so check the pack names ${gbRecord?.manufacturer ?? "the registered company"}, then scratch the silver MAS panel if present.`;
  }

  let masSmsRoute: VerificationResult["next_actions"]["mas_sms_route"];
  if (categoryMeta.supportsMas && pack.has_mas_scratch_panel !== false) {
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
        vendor: "Check vendor printed beside panel",
        shortcode: null,
        sms_uri: null,
        instruction:
          "If the pack carries a silver MAS scratch panel, scratch gently and send the PIN free to the matching NAFDAC MAS shortcode printed beside it.",
        all_providers: seedData.mas_vendors,
      };
    }
  }

  const nafdacReportPacket =
    verdict === "STOP_DO_NOT_TAKE" || verdict === "CAUTION_CHECK_FURTHER"
      ? {
          email_to: seedData.nafdac_contacts.sf_alert_email,
          phone_complaints: seedData.nafdac_contacts.complaints_toll_free,
          phone_enquiries: seedData.nafdac_contacts.enquiries_line,
          reforms_email: seedData.nafdac_contacts.reforms_email,
          med_safety_url: seedData.nafdac_contacts.med_safety_url,
          subject: `[Komb Alert] Suspected Counterfeit/Substandard Product: ${productName || "Unknown"} (Batch: ${batchNo || serialNo || "N/A"})`,
          body: [
            `Suspected counterfeit/substandard product flagged via Komb (${categoryMeta.label}).`,
            `Verdict: ${verdict}`,
            `Category: ${categoryMeta.label}`,
            `Product: ${productName || "Unreadable"}`,
            ...(activeIngredient ? [`Active Ingredient / Model: ${activeIngredient}`] : []),
            `NAFDAC Reg No: ${regNo || "N/A"}`,
            ...(sonAnalysis ? [`SON Cert No: ${sonAnalysis.normalized}`] : []),
            ...(barcodeAnalysis ? [`Barcode GTIN: ${barcodeAnalysis.normalized} (${barcodeAnalysis.valid ? "Valid" : "Invalid checksum"})`] : []),
            ...(qrAudit ? [`QR URL: ${qrAudit.raw} (${qrAudit.status})`] : []),
            `Batch / Serial No: ${batchNo || serialNo || "MISSING"}`,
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
    product_category: category,
    headline,
    next_step_summary: nextStepSummary,
    layers_checked: [
      { layer: "ALERT_DB", label: "Safety alerts", status: layerStatus.ALERT_DB },
      { layer: "BLACKLIST", label: "Blacklisted companies", status: layerStatus.BLACKLIST },
      {
        layer: "GREENBOOK_3WAY",
        label: isMedicine ? "Registry 3-way check" : "Registry & SON codes",
        status: layerStatus.GREENBOOK_3WAY,
      },
      {
        layer: "STATUTORY_AUDIT",
        label: isMedicine ? "Expiry & label compliance" : "Barcode, QR & label audit",
        status: layerStatus.STATUTORY_AUDIT,
      },
      { layer: "LGA_RADAR", label: "48h Kwara LGA radar", status: layerStatus.LGA_RADAR },
    ],
    findings,
    greenbook_comparison: greenbookComparison,
    barcode_analysis: barcodeAnalysis ?? undefined,
    son_analysis: sonAnalysis ?? undefined,
    qr_audit: qrAudit ?? undefined,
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

export function verifyDrugPack(
  pack: VisionExtractedPack,
  context: ScanContext
): VerificationResult {
  return verifyProductPack(pack, context);
}
