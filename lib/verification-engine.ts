import seedData from "@/data/komb-seed-data.json";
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

export interface ScanContext {
  lga: string;
  ward?: string;
  reference_date?: string; // YYYY-MM format
  radar_summary?: RadarSummary;
  // A record found in the live NAFDAC Greenbook for a number Komb does not hold,
  // or why none was found. Set by the server; the offline engine leaves both out.
  live_registry_record?: RegistryRecord;
  live_lookup?: "not_found" | "unavailable";
  // NAFDAC alerts the alert watcher agent found and a person approved. They match on
  // registration and batch numbers only, never on a name alone.
  extra_alerts?: Array<(typeof seedData.nafdac_alerts)[number]>;
  // True for the fictional demo packs, so their reports are always marked as tests.
  sample_pack?: boolean;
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

/**
 * Normalizes NAFDAC registration numbers and batch codes, correcting common
 * camera OCR confusions (unicode dashes, leading "NAFDAC REG NO:", O->0, I->1 in serials).
 */
export function normalizeRegNo(reg?: string | null): string {
  if (!reg) return "";
  let cleaned = reg
    .toUpperCase()
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/^(?:(?:NAFDAC|REG(?:ISTRATION)?|NO\.?|NRN)[\s.:#-]+)+/gi, "")
    .replace(/[^A-Z0-9-]/g, "")
    .trim();

  // Correct classic OCR confusion on NAFDAC prefix (e.g. O4-1234 -> 04-1234) and numeric serial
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

// Where each record came from, worded by the dataset itself: "sample alert" in
// the demo's fictional data, "NAFDAC public alert" in a real NAFDAC dataset.
const SOURCE = seedData.source_labels;
const NAFDAC_SOURCE = seedData.nafdac_source_labels;

// Each record says where it came from: "sample" (fictional demo record),
// "nafdac" (a real NAFDAC record) or "greenbook_live" (looked up live).
function kindOf(record?: { source?: string } | null): FindingSourceKind {
  return record?.source === "nafdac" || record?.source === "greenbook_live" ? record.source : "sample";
}

function labelOf(kind: "alert" | "registry" | "blacklist", record?: { source?: string } | null): string {
  const k = kindOf(record);
  if (k === "greenbook_live") return kind === "registry" ? "live NAFDAC Greenbook" : NAFDAC_SOURCE[kind];
  return k === "nafdac" ? NAFDAC_SOURCE[kind] : SOURCE[kind];
}
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const UNCERTAIN_READ_FIELDS = [
  ["product_name", "medicine name"],
  ["nafdac_reg_no", "NAFDAC number"],
  ["batch_no", "batch number"],
  ["stated_manufacturer", "manufacturer"],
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

// Words that belong to genuine medicines: registered product names, active
// ingredients and the brands counterfeiters imitate. A scanned word in this set
// is never treated as a counterfeit spelling.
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

// Names an alert printed for the counterfeit itself, e.g. "Glucorax" and
// "Glukora" in sample alert SA-04 (copying the pattern of NAFDAC Alert 036/2026).
function counterfeitNameTokens(alert: (typeof seedData.nafdac_alerts)[number]): string[] {
  return getProductTokens(alert.product_name).filter((t) => t.length >= 5 && !KNOWN_GENUINE_TOKENS.has(t));
}

// A maker is often read together with its address ("T & K Pharma Nigeria PLC,
// Plot 7, ..."), so the part before the first comma is compared too.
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

  // Unique words, so a maker read together with its address ("Kovira
  // Pharmaceuticals Ltd, Plot 7, Kovira Industrial Layout") still matches.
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

// "product": the medicine on the pack is not the one registered to this number,
// so the number is cloned. "maker": the medicine matches but the printed maker
// is not the registered company, which also happens on genuine imports (the
// registry lists the local importer, the pack the foreign factory) and on
// contract-made packs, so it calls for a check rather than a stop.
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

  // Same molecule, different brand: counterfeiters often borrow the number of a
  // same-ingredient competitor ("Zedmol" paracetamol on Kovipara's number). The
  // ingredient alone does not clear it; the brand or the registered maker must match.
  if (!nameMatches && brandsClearlyDiffer(productName, gbRecord.product_name, [activeIngredient, gbRecord.active_ingredient])) {
    if (makerMatches) return "match";
    // An unsure read of the name calls for a check, not a stop.
    return (pack.low_confidence_fields ?? []).includes("product_name") ? "maker" : "product";
  }

  if (!statedMaker) return "match";
  return makerMatches ? "match" : "maker";
}

// Brand words: product-name words that are not ingredient words.
function brandTokens(name: string, ingredientTexts: string[]): string[] {
  const ingredientWords = new Set(ingredientTexts.flatMap((t) => getProductTokens(t)));
  return getProductTokens(name).filter((t) => !ingredientWords.has(t) && !/\d/.test(t));
}

// True only when both names carry brand words and none of them is the same word
// or a small misread of it (one edit in 4 letters, at least one).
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
  let stopReason: "alert" | "clone" | "blacklist" | "expired" | null = null;
  let cautionReason: "cluster" | "lookalike" | "label" | "unclear" | "maker" | "registry" | null = null;
  let greenbookComparison: GreenbookComparison | undefined;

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

  // =========================================================================
  // LAYER 1: Safety alerts and recalls cross-check
  // =========================================================================
  const agentAlertIds = new Set((context.extra_alerts ?? []).map((a) => a.alert_id));
  const alertsToCheck = [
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
        detail:
          "Every registered full medicine carton in Nigeria must carry a NAFDAC Registration Number. Please check all sides of the pack or choose a registered alternative.",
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
      detail: `Standard Nigerian drug numbers look like 04-1234, A4-1234, B4-1234, or A11-1234. Check whether a digit was misread above. You can correct it inline and re-check immediately.`,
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
      // Parsed from the public Greenbook site, so a mismatch calls for a check, not a stop.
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
    // Renewal in progress is still lawful to sell; only a clearly lapsed registration is flagged.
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
    layerStatus.GREENBOOK_3WAY = "INFO";
    const whereChecked =
      context.live_lookup === "not_found"
        ? "Komb's records, and the live NAFDAC Greenbook search did not return it either. The Greenbook does not list every registered medicine"
        : context.live_lookup === "unavailable"
          ? "Komb's records, and the live NAFDAC Greenbook could not be reached just now"
          : `Komb's ${seedData.greenbook_registry.length}-record offline index`;
    findings.push({
      layer: "GREENBOOK_3WAY",
      severity: "INFO",
      code: "REG_NO_NOT_IN_LOCAL_GREENBOOK",
      title: `Valid format (${regNo}), no registry record found`,
      detail: `This number uses valid NAFDAC syntax and has no active alert, but is not in ${whereChecked}. That does not mean it is fake. Confirm on greenbook.nafdac.gov.ng or scratch the MAS panel.`,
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
    cautionReason = cautionReason ?? "label";
    layerStatus.STATUTORY_AUDIT = upgradeStatus(layerStatus.STATUTORY_AUDIT, "WARN");
    findings.push({
      layer: "STATUTORY_AUDIT",
      severity: "WARNING",
      code: "MISSING_PHYSICAL_ADDRESS",
      title: "No physical factory address visible",
      detail:
        "NAFDAC Drug Labelling Regulations require a complete physical manufacturing site address on full cartons. A website or email alone is not enough.",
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
        detail: `This pack passed its expiry date (${parsedExp}) before ${refMonth}. Please return it to the pharmacy and do not take it.`,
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
          ? `${capitalize(labelOf("alert", alert))} ${alert.alert_id} names ${alert.product_name} as counterfeit${imitated ? `, imitating genuine ${imitated}` : ""}. Inspect the batch number and ask a licensed pharmacist before taking.`
          : `Counterfeiters flagged in ${labelOf("alert", alert)} ${alert.alert_id} used near-identical spellings to imitate genuine ${hit.target}. Inspect the batch number and ask a licensed pharmacist before taking.`,
        source_url: alert.source_url,
        source_kind: kindOf(alert),
      });
    }
  }

  // A green result must rest on a confident read. If the model was unsure of a
  // field the checks above depend on, a misread could have hidden a match.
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

  // =========================================================================
  // LAYER 5: Shared 48h LGA Outbreak Cluster Radar (Server-Deduplicated)
  // =========================================================================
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
        detail: `${radar.unique_sightings_48h} separate devices flagged Batch ${batchNo || "unknown"} across ${radar.lga} LGA${wardText} in the last 48 hours. Avoid this batch and share the report with NAFDAC.`,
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

  // =========================================================================
  // Warm, Calm, Consistent Verdict & Next-Step Copy
  // =========================================================================
  let verdict: VerdictLevel = "NO_ALERT_VERIFY_MAS";
  let headline = "No warnings found: confirm the physical pack before taking";
  let nextStepSummary =
    "Nothing on this label matched an alert, the blacklist, or a cloned registration number. Because a photo cannot test the medicine inside, scratch the silver MAS panel if present or confirm on Greenbook before taking.";

  if (hasStopSignal) {
    verdict = "STOP_DO_NOT_TAKE";
    if (stopReason === "alert") {
      headline = "Do not take this pack: it matches an active safety alert";
    } else if (stopReason === "clone") {
      headline = "Do not take this pack: its NAFDAC number belongs to another medicine";
    } else if (stopReason === "blacklist") {
      headline = "Do not take this pack: the listed company is blacklisted";
    } else {
      headline = "Do not take this pack: it is past its expiry date";
    }
    nextStepSummary =
      "Set this pack aside and do not pay for or swallow it. You can copy or send the pre-filled report below straight to NAFDAC so they can protect other families nearby.";
  } else if (hasCautionSignal) {
    verdict = "CAUTION_CHECK_FURTHER";
    if (cautionReason === "cluster") {
      headline = `Pause: multiple people in ${context.lga} flagged this same batch`;
    } else if (cautionReason === "unclear") {
      headline = "Pause: this photo was too unclear to clear the pack";
    } else if (cautionReason === "lookalike") {
      headline = "Pause: this brand name closely mimics a counterfeited medicine";
    } else if (cautionReason === "maker") {
      headline = "Pause: the maker on this pack differs from the registry record";
    } else if (cautionReason === "registry") {
      headline = "Pause: the NAFDAC registry record for this number needs a closer check";
    } else {
      headline = "Pause: important safety details on this pack need a closer check";
    }
    nextStepSummary =
      "Hold off before taking this medicine. Double-check any misread fields below, ask the pharmacist to show the full outer carton, scratch the MAS panel if present, or report suspect stock to NAFDAC.";
  } else if (needsSecondPhoto) {
    verdict = "INCOMPLETE_PHOTO";
    headline = "Turn the box over so we can check its NAFDAC number";
    nextStepSummary =
      "No alert appeared on the front label, but the NAFDAC Registration Number wasn't in view. Add a quick photo of the back or side panel, or type the NRN inline below, to complete your check.";
  } else if (greenbookVerified) {
    headline = `No warnings found: registration matches the ${labelOf("registry", gbRecord)}`;
    nextStepSummary = statedMaker
      ? `The registration number, medicine name, and manufacturer all match the ${labelOf("registry", gbRecord)}. Scratch the silver MAS panel if present to confirm this exact physical pack.`
      : `The registration number and medicine name match the ${labelOf("registry", gbRecord)}. The manufacturer wasn't readable, so check the pack names ${gbRecord?.manufacturer ?? "the registered company"}, then scratch the silver MAS panel if present.`;
  }

  // MAS routing supports all 5 official vendors, including M-Pedigree (1393) and Kezzler (20966)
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
        vendor: "Check vendor printed beside panel",
        shortcode: null,
        sms_uri: null,
        instruction:
          "If the pack carries a silver MAS scratch panel, scratch gently and send the PIN free to the matching NAFDAC MAS shortcode printed beside it.",
        all_providers: seedData.mas_vendors,
      };
    }
  }

  // A report is only marked as a sample test when a fictional record shaped the answer.
  const usedSampleRecord = Boolean(context.sample_pack) || findings.some((f) => f.source_kind === "sample");
  const nafdacReportPacket =
    verdict === "STOP_DO_NOT_TAKE" || verdict === "CAUTION_CHECK_FURTHER"
      ? {
          email_to: seedData.nafdac_contacts.sf_alert_email,
          phone_complaints: seedData.nafdac_contacts.complaints_toll_free,
          phone_enquiries: seedData.nafdac_contacts.enquiries_line,
          reforms_email: seedData.nafdac_contacts.reforms_email,
          med_safety_url: seedData.nafdac_contacts.med_safety_url,
          subject: `${usedSampleRecord ? "[SAMPLE DATA TEST, NOT A REAL REPORT] " : ""}[Komb Alert] Suspected Falsified/Substandard Pack: ${productName || "Unknown"} (Batch: ${batchNo || "N/A"})`,
          body: [
            usedSampleRecord
              ? "SAMPLE DATA TEST: this pack and its details are fictional. Do not action this report."
              : "Suspected substandard/falsified medicine flagged via Komb.",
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
      { layer: "ALERT_DB", label: "Safety alerts", status: layerStatus.ALERT_DB },
      { layer: "BLACKLIST", label: "Blacklisted companies", status: layerStatus.BLACKLIST },
      { layer: "GREENBOOK_3WAY", label: "Registry 3-way check", status: layerStatus.GREENBOOK_3WAY },
      { layer: "STATUTORY_AUDIT", label: "Expiry & label compliance", status: layerStatus.STATUTORY_AUDIT },
      { layer: "LGA_RADAR", label: "48h Kwara LGA radar", status: layerStatus.LGA_RADAR },
    ],
    findings,
    greenbook_comparison: greenbookComparison,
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
