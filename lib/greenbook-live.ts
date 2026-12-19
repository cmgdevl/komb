import seedData from "@/data/komb-seed-data.json";
import type { LiveRegistryRecord, ScanContext } from "@/lib/verification-engine";
import { isValidNafdacSyntax, normalizeRegNo } from "@/lib/verification-engine";

// Looks up a registration number Komb does not hold in the live NAFDAC Greenbook
// (its public search, about 1.5 s), so a real pack is compared with its real record.
// The Greenbook does not list every registered medicine, so "not found" is never a
// warning on its own. GREENBOOK_LIVE=off turns the lookup off.

const TIMEOUT_MS = 3500;
const FOUND_TTL_MS = 24 * 60 * 60 * 1000;
const MISS_TTL_MS = 60 * 60 * 1000;
const MAX_ENTRIES = 2000;

type LookupResult = { record: LiveRegistryRecord } | { missing: true };
const cache = new Map<string, { at: number; result: LookupResult }>();

interface GreenbookRow {
  NAFDAC?: string;
  product_name?: string;
  strength?: string;
  status?: string;
  composition?: string;
  ingredient_name?: string;
  applicant_name?: string;
  ingredient?: { ingredient_name?: string } | null;
  applicant?: { name?: string } | null;
}

function cleanProductName(raw: string): string {
  // The Greenbook appends markers such as "##", "**", "(check description)" or "(smpc null)".
  return raw
    .split("##")[0]
    .replace(/\*+/g, "")
    .replace(/\((check description|smpc null)\)/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function rowToRecord(row: GreenbookRow, regNo: string): LiveRegistryRecord | null {
  const product = cleanProductName(row.product_name ?? "");
  const maker = (row.applicant?.name ?? row.applicant_name ?? "").trim();
  if (!product || !maker) return null;
  const ingredient = (row.ingredient?.ingredient_name ?? row.ingredient_name ?? row.composition ?? "").trim();
  return {
    nafdac_reg_no: regNo,
    product_name: product,
    active_ingredient: ingredient || product,
    strength: (row.strength ?? "").trim(),
    manufacturer: maker,
    aliases: [],
    status: (row.status ?? "").trim(),
    source: "greenbook_live",
  };
}

async function searchGreenbook(regNo: string): Promise<LookupResult> {
  const params = new URLSearchParams({
    draw: "1",
    start: "0",
    length: "10",
    "search[value]": regNo,
    "columns[0][data]": "product_name",
    "columns[0][searchable]": "true",
    "columns[1][data]": "NAFDAC",
    "columns[1][searchable]": "true",
  });
  const res = await fetch(`${seedData.nafdac_contacts.greenbook_url}/?${params}`, {
    headers: { "User-Agent": "komb/1.0", "X-Requested-With": "XMLHttpRequest", Accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Greenbook HTTP ${res.status}`);
  const page = (await res.json()) as { data?: GreenbookRow[] };
  const row = (page.data ?? []).find((r) => normalizeRegNo(r.NAFDAC) === regNo);
  const record = row ? rowToRecord(row, regNo) : null;
  return record ? { record } : { missing: true };
}

export async function liveRegistryContext(
  rawRegNo: string | null | undefined,
  mode: "fixture" | "manual" | "live_vision"
): Promise<Pick<ScanContext, "live_registry_record" | "live_lookup">> {
  if (mode === "fixture" || process.env.GREENBOOK_LIVE?.trim().toLowerCase() === "off") return {};
  const regNo = normalizeRegNo(rawRegNo);
  if (!regNo || !isValidNafdacSyntax(regNo)) return {};
  if (seedData.greenbook_registry.some((r) => normalizeRegNo(r.nafdac_reg_no) === regNo)) return {};

  const hit = cache.get(regNo);
  const now = Date.now();
  if (hit && now - hit.at < ("record" in hit.result ? FOUND_TTL_MS : MISS_TTL_MS)) {
    return "record" in hit.result ? { live_registry_record: hit.result.record } : { live_lookup: "not_found" };
  }

  try {
    const result = await searchGreenbook(regNo);
    if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
    cache.set(regNo, { at: now, result });
    return "record" in result ? { live_registry_record: result.record } : { live_lookup: "not_found" };
  } catch (err) {
    console.error("[greenbook-live] lookup failed", regNo, err instanceof Error ? err.message : err);
    return { live_lookup: "unavailable" };
  }
}
