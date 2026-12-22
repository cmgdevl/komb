export type ProductCategory =
  | "medicine"
  | "food_beverage"
  | "cosmetics"
  | "electronics"
  | "agro_chemical"
  | "household_general";

export interface ProductCategoryMeta {
  id: ProductCategory;
  label: string;
  shortLabel: string;
  regulator: string;
  identifiers: string;
  examples: string;
  requiresNafdac: boolean;
  supportsMas: boolean;
  supportsSon: boolean;
  consumeVerb: string;
}

export const PRODUCT_CATEGORIES: readonly ProductCategoryMeta[] = [
  {
    id: "medicine",
    label: "Medicines & Vaccines",
    shortLabel: "Medicines",
    regulator: "NAFDAC + MAS",
    identifiers: "NAFDAC NRN, Batch, Expiry, MAS PIN",
    examples: "Antimalarials, antibiotics, syrups, tablets, injections",
    requiresNafdac: true,
    supportsMas: true,
    supportsSon: false,
    consumeVerb: "take",
  },
  {
    id: "food_beverage",
    label: "Packaged Foods & Drinks",
    shortLabel: "Food & Drink",
    regulator: "NAFDAC + GS1",
    identifiers: "NAFDAC Food No, EAN/UPC Barcode, Expiry, Batch",
    examples: "Infant formula, bottled water, cooking oil, canned food, drinks",
    requiresNafdac: true,
    supportsMas: false,
    supportsSon: false,
    consumeVerb: "consume",
  },
  {
    id: "cosmetics",
    label: "Cosmetics & Personal Care",
    shortLabel: "Cosmetics",
    regulator: "NAFDAC + GS1",
    identifiers: "NAFDAC Cosmetics No, EAN/UPC Barcode, Expiry, Batch",
    examples: "Creams, toothpaste, soaps, hair relaxers, serums, perfumes",
    requiresNafdac: true,
    supportsMas: false,
    supportsSon: false,
    consumeVerb: "use",
  },
  {
    id: "electronics",
    label: "Electronics, Cables & Parts",
    shortLabel: "Electronics",
    regulator: "SON MANCAP / SONCAP",
    identifiers: "SON Mark, Serial No, EAN/UPC Barcode, QR Link",
    examples: "Chargers, power banks, breakers, batteries, auto spare parts",
    requiresNafdac: false,
    supportsMas: false,
    supportsSon: true,
    consumeVerb: "use",
  },
  {
    id: "agro_chemical",
    label: "Agrochemicals & Seeds",
    shortLabel: "Agrochem",
    regulator: "NAFDAC + SON",
    identifiers: "NAFDAC/SON Reg No, Batch, Expiry, Seal",
    examples: "Herbicides, pesticides, fertilizers, veterinary packs",
    requiresNafdac: true,
    supportsMas: false,
    supportsSon: true,
    consumeVerb: "apply",
  },
  {
    id: "household_general",
    label: "Everyday Packaged Goods",
    shortLabel: "Any Product",
    regulator: "NAFDAC / SON / GS1",
    identifiers: "Barcode GTIN, QR Link, Batch, Serial, Seal",
    examples: "Lubricants, detergents, stationery, bottled goods, packaged retail",
    requiresNafdac: false,
    supportsMas: false,
    supportsSon: true,
    consumeVerb: "use",
  },
] as const;

export function getCategoryMeta(category?: ProductCategory | null): ProductCategoryMeta {
  return (
    PRODUCT_CATEGORIES.find((c) => c.id === category) ??
    PRODUCT_CATEGORIES[0]
  );
}

export interface GtinValidationResult {
  raw: string;
  normalized: string;
  format: "EAN-8" | "UPC-A" | "EAN-13" | "GTIN-14" | "INVALID_LENGTH";
  valid: boolean;
  expected_check_digit: number | null;
  actual_check_digit: number | null;
  gs1_origin: string | null;
}

const GS1_PREFIX_RANGES: Array<[number, number, string]> = [
  [0, 19, "United States & Canada"],
  [30, 39, "United States (Drugs / NDC)"],
  [60, 139, "United States & Canada"],
  [300, 379, "France & Monaco"],
  [400, 440, "Germany"],
  [450, 459, "Japan"],
  [460, 469, "Russia"],
  [471, 471, "Taiwan"],
  [489, 489, "Hong Kong"],
  [490, 499, "Japan"],
  [500, 509, "United Kingdom"],
  [520, 521, "Greece"],
  [528, 528, "Lebanon"],
  [539, 539, "Ireland"],
  [540, 549, "Belgium & Luxembourg"],
  [560, 560, "Portugal"],
  [570, 579, "Denmark"],
  [590, 590, "Poland"],
  [600, 601, "South Africa"],
  [603, 603, "Ghana"],
  [604, 604, "Senegal"],
  [609, 609, "Mauritius"],
  [611, 611, "Morocco"],
  [613, 613, "Algeria"],
  [615, 615, "Nigeria"],
  [616, 616, "Kenya"],
  [618, 618, "Cote d'Ivoire"],
  [619, 619, "Tunisia"],
  [620, 620, "Tanzania"],
  [622, 622, "Egypt"],
  [628, 628, "Saudi Arabia"],
  [629, 629, "United Arab Emirates"],
  [640, 649, "Finland"],
  [690, 699, "China"],
  [700, 709, "Norway"],
  [729, 729, "Israel"],
  [730, 739, "Sweden"],
  [750, 750, "Mexico"],
  [754, 755, "Canada"],
  [760, 769, "Switzerland"],
  [789, 790, "Brazil"],
  [800, 839, "Italy"],
  [840, 849, "Spain"],
  [868, 869, "Turkey"],
  [870, 879, "Netherlands"],
  [880, 880, "South Korea"],
  [885, 885, "Thailand"],
  [888, 888, "Singapore"],
  [890, 890, "India"],
  [893, 893, "Vietnam"],
  [899, 899, "Indonesia"],
  [900, 919, "Austria"],
  [930, 939, "Australia"],
  [940, 949, "New Zealand"],
  [955, 955, "Malaysia"],
];

export function lookupGs1Origin(normalizedDigits: string): string | null {
  if (normalizedDigits.length === 12) {
    return "United States & Canada";
  }
  const code13 =
    normalizedDigits.length === 14
      ? normalizedDigits.slice(1)
      : normalizedDigits;
  if (code13.length < 8) return null;
  const prefix = Number(code13.slice(0, 3));
  if (Number.isNaN(prefix)) return null;
  for (const [min, max, country] of GS1_PREFIX_RANGES) {
    if (prefix >= min && prefix <= max) return country;
  }
  return null;
}

export function validateGtin(raw?: string | null): GtinValidationResult | null {
  if (!raw || !raw.trim()) return null;
  const normalized = raw.replace(/[^0-9]/g, "");
  if (!normalized) return null;

  const formatMap: Record<number, GtinValidationResult["format"]> = {
    8: "EAN-8",
    12: "UPC-A",
    13: "EAN-13",
    14: "GTIN-14",
  };
  const format = formatMap[normalized.length] ?? "INVALID_LENGTH";
  if (format === "INVALID_LENGTH") {
    return {
      raw: raw.trim(),
      normalized,
      format,
      valid: false,
      expected_check_digit: null,
      actual_check_digit: null,
      gs1_origin: null,
    };
  }

  const digits = normalized.split("").map(Number);
  const actualCheck = digits[digits.length - 1];
  const payload = digits.slice(0, -1);
  let sum = 0;
  for (let i = 0; i < payload.length; i++) {
    const posFromRight = payload.length - i;
    const weight = posFromRight % 2 === 1 ? 3 : 1;
    sum += payload[i] * weight;
  }
  const expectedCheck = (10 - (sum % 10)) % 10;

  return {
    raw: raw.trim(),
    normalized,
    format,
    valid: actualCheck === expectedCheck,
    expected_check_digit: expectedCheck,
    actual_check_digit: actualCheck,
    gs1_origin: lookupGs1Origin(normalized),
  };
}

export interface NafdacPrefixClass {
  code: string;
  label: string;
  categories: ProductCategory[];
}

export function classifyNafdacPrefix(regNo?: string | null): NafdacPrefixClass | null {
  if (!regNo) return null;
  const match = regNo.trim().toUpperCase().match(/^([0-9A-F]{2,3})-/);
  if (!match) return null;
  const prefix = match[1];

  if (/^(?:04|A4|B4|C4|D4|A11|B11)$/.test(prefix)) {
    return { code: prefix, label: "Medicines & Drugs", categories: ["medicine"] };
  }
  if (/^(?:01|08|A1|B1|C1|D1|E1|A8|B8|C8)$/.test(prefix)) {
    return { code: prefix, label: "Packaged Foods & Beverages", categories: ["food_beverage"] };
  }
  if (/^(?:02|A2|B2|C2|D2)$/.test(prefix)) {
    return { code: prefix, label: "Cosmetics & Chemicals", categories: ["cosmetics", "household_general"] };
  }
  if (/^(?:03|A3|B3|C3)$/.test(prefix)) {
    return { code: prefix, label: "Medical Devices", categories: ["medicine", "electronics"] };
  }
  if (/^(?:05|A5|B5|06|A6)$/.test(prefix)) {
    return { code: prefix, label: "Agrochemicals & Veterinary", categories: ["agro_chemical", "medicine"] };
  }
  if (/^(?:07|A7|B7)$/.test(prefix)) {
    return { code: prefix, label: "Herbal & Nutraceutical", categories: ["medicine", "food_beverage"] };
  }
  return null;
}

export interface SonValidationResult {
  normalized: string;
  scheme: "MANCAP" | "SONCAP" | "NIS" | "UNKNOWN";
  valid: boolean;
}

export function validateSonCode(raw?: string | null): SonValidationResult | null {
  if (!raw || !raw.trim()) return null;
  const normalized = raw
    .toUpperCase()
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/\s+/g, "-")
    .replace(/[^A-Z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  if (!normalized) return null;

  if (/^(?:FT|MANCAP)-?\d{3,7}[A-Z]?$/.test(normalized)) {
    return { normalized, scheme: "MANCAP", valid: true };
  }
  if (/^(?:SONCAP|SC|PC)-?[A-Z0-9]{4,12}$/.test(normalized)) {
    return { normalized, scheme: "SONCAP", valid: true };
  }
  if (/^(?:NIS|SON)-?\d{3,7}[A-Z]?$/.test(normalized)) {
    return { normalized, scheme: "NIS", valid: true };
  }
  return { normalized, scheme: "UNKNOWN", valid: false };
}

export interface QrUrlAuditResult {
  raw: string;
  hostname: string | null;
  status: "OFFICIAL" | "STANDARD_HTTPS" | "SUSPICIOUS" | "SPOOFED";
  reason: string;
}

const OFFICIAL_VERIFICATION_HOSTS = [
  "nafdac.gov.ng",
  "son.gov.ng",
  "sproxil.com",
  "mpedigree.net",
  "mpedigree.com",
  "chekit.app",
  "chekit.ng",
  "gs1.org",
  "gs1ng.org",
  "pharmasecure.com",
  "kezzler.com",
];

const REGULATOR_KEYWORDS = [
  "nafdac",
  "greenbook",
  "soncap",
  "mancap",
  "sproxil",
  "mpedigree",
  "chekit",
  "pharmasecure",
];

const SUSPICIOUS_TLDS = new Set([
  "xyz",
  "top",
  "click",
  "gq",
  "tk",
  "ml",
  "cf",
  "ga",
  "buzz",
  "icu",
  "work",
]);

function hostMatchesOfficial(hostname: string): boolean {
  return OFFICIAL_VERIFICATION_HOSTS.some(
    (official) => hostname === official || hostname.endsWith(`.${official}`)
  );
}

export function auditVerificationUrl(raw?: string | null): QrUrlAuditResult | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed) && !/^[a-z0-9.-]+\.[a-z]{2,}\//i.test(trimmed)) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return {
      raw: trimmed,
      hostname: null,
      status: "SUSPICIOUS",
      reason: "The QR code contains a malformed web link.",
    };
  }

  const host = parsed.hostname.toLowerCase();
  const isIp = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(":");
  if (isIp) {
    return {
      raw: trimmed,
      hostname: host,
      status: "SPOOFED",
      reason: `Verification QR points directly to a raw IP address (${host}) instead of a registered manufacturer or regulator domain.`,
    };
  }

  if (hostMatchesOfficial(host)) {
    if (parsed.protocol !== "https:") {
      return {
        raw: trimmed,
        hostname: host,
        status: "SUSPICIOUS",
        reason: `Verification link uses unencrypted HTTP instead of HTTPS (${host}).`,
      };
    }
    return {
      raw: trimmed,
      hostname: host,
      status: "OFFICIAL",
      reason: `Points to official verification domain ${host}.`,
    };
  }

  const imitatesRegulator = REGULATOR_KEYWORDS.some((kw) => host.includes(kw));
  if (imitatesRegulator) {
    return {
      raw: trimmed,
      hostname: host,
      status: "SPOOFED",
      reason: `Lookalike domain "${host}" uses an official regulator or anti-counterfeit name outside its real domain.`,
    };
  }

  const tld = host.split(".").pop() ?? "";
  if (parsed.protocol !== "https:" || host.startsWith("xn--") || SUSPICIOUS_TLDS.has(tld)) {
    return {
      raw: trimmed,
      hostname: host,
      status: "SUSPICIOUS",
      reason:
        parsed.protocol !== "https:"
          ? `Verification link (${host}) uses unencrypted HTTP.`
          : `Verification link uses an uncommon or punycode domain (${host}). Confirm on the manufacturer's official website instead of trusting the QR page blindly.`,
    };
  }

  return {
    raw: trimmed,
    hostname: host,
    status: "STANDARD_HTTPS",
    reason: `Uses HTTPS on ${host}. Confirm this domain belongs to the genuine brand before trusting any badge shown on it.`,
  };
}

export function detectQuickCodeKind(
  raw: string
):
  | { kind: "qr_url"; value: string }
  | { kind: "barcode_gtin"; value: string }
  | { kind: "son_cert_no"; value: string }
  | { kind: "nafdac_reg_no"; value: string } {
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed) || /^[a-z0-9.-]+\.[a-z]{2,}\//i.test(trimmed)) {
    return { kind: "qr_url", value: trimmed };
  }
  const digitsOnly = trimmed.replace(/[\s-]/g, "");
  if (/^\d{8}$|^\d{12,14}$/.test(digitsOnly)) {
    return { kind: "barcode_gtin", value: digitsOnly };
  }
  if (/^(?:FT|NIS|MANCAP|SONCAP|SON|SC|PC)[\s-]?[A-Z0-9]{3,12}$/i.test(trimmed)) {
    return { kind: "son_cert_no", value: trimmed.toUpperCase() };
  }
  return { kind: "nafdac_reg_no", value: trimmed };
}
