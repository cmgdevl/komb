import seedData from "@/data/komb-seed-data.json";
import { db, hasDatabase } from "@/lib/db";
import type { LiveRegistryRecord, ScanContext } from "@/lib/verification-engine";
import { isValidNafdacSyntax, normalizeRegNo } from "@/lib/verification-engine";

const TIMEOUT_MS = 4000;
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

async function readDbCache(regNo: string): Promise<LookupResult | null> {
  if (!hasDatabase()) return null;
  try {
    const p = await db();
    const res = await p.query<{ found: boolean; record: LiveRegistryRecord | null; checked_at: Date }>(
      "SELECT found, record, checked_at FROM greenbook_cache WHERE reg_no = $1",
      [regNo]
    );
    const row = res.rows[0];
    if (!row) return null;
    const age = Date.now() - new Date(row.checked_at).getTime();
    const ttl = row.found ? FOUND_TTL_MS : MISS_TTL_MS;
    if (age > ttl) return null;
    if (row.found && row.record) return { record: row.record };
    return { missing: true };
  } catch {
    return null;
  }
}

async function writeDbCache(regNo: string, result: LookupResult): Promise<void> {
  if (!hasDatabase()) return;
  try {
    const p = await db();
    const found = "record" in result;
    await p.query(
      `INSERT INTO greenbook_cache (reg_no, found, record, checked_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (reg_no) DO UPDATE
         SET found = EXCLUDED.found, record = EXCLUDED.record, checked_at = now()`,
      [regNo, found, found ? JSON.stringify(result.record) : null]
    );
  } catch {
    return;
  }
}

async function fetchGreenbookPage(query: string, length = 10): Promise<{ rows: GreenbookRow[]; total: number }> {
  const params = new URLSearchParams({
    draw: "1",
    start: "0",
    length: String(length),
    "search[value]": query,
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
  const page = (await res.json()) as { data?: GreenbookRow[]; recordsFiltered?: number };
  return {
    rows: page.data ?? [],
    total: Number(page.recordsFiltered ?? page.data?.length ?? 0),
  };
}

async function searchGreenbook(regNo: string): Promise<LookupResult> {
  const { rows } = await fetchGreenbookPage(regNo, 10);
  const row = rows.find((r) => normalizeRegNo(r.NAFDAC) === regNo);
  const record = row ? rowToRecord(row, regNo) : null;
  return record ? { record } : { missing: true };
}

export async function lookupLiveGreenbookRecord(rawRegNo: string): Promise<LiveRegistryRecord | null> {
  if (process.env.GREENBOOK_LIVE?.trim().toLowerCase() === "off") return null;
  const regNo = normalizeRegNo(rawRegNo);
  if (!regNo || !isValidNafdacSyntax(regNo)) return null;

  const hit = cache.get(regNo);
  const now = Date.now();
  if (hit && now - hit.at < ("record" in hit.result ? FOUND_TTL_MS : MISS_TTL_MS)) {
    return "record" in hit.result ? hit.result.record : null;
  }

  const dbHit = await readDbCache(regNo);
  if (dbHit) {
    cache.set(regNo, { at: now, result: dbHit });
    return "record" in dbHit ? dbHit.record : null;
  }

  try {
    const result = await searchGreenbook(regNo);
    if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
    cache.set(regNo, { at: now, result });
    await writeDbCache(regNo, result);
    return "record" in result ? result.record : null;
  } catch {
    return null;
  }
}

export async function searchGreenbookLive(
  rawQuery: string,
  limit = 15
): Promise<{ rows: LiveRegistryRecord[]; total: number; available: boolean }> {
  const query = rawQuery.trim();
  if (query.length < 2 || process.env.GREENBOOK_LIVE?.trim().toLowerCase() === "off") {
    return { rows: [], total: 0, available: false };
  }
  try {
    const { rows, total } = await fetchGreenbookPage(query, Math.min(25, Math.max(1, limit)));
    const parsed: LiveRegistryRecord[] = [];
    for (const row of rows) {
      const nrn = normalizeRegNo(row.NAFDAC);
      if (!nrn) continue;
      const rec = rowToRecord(row, nrn);
      if (rec) parsed.push(rec);
    }
    return { rows: parsed, total, available: true };
  } catch (err) {
    console.error("[greenbook-live] directory search failed", query, err instanceof Error ? err.message : err);
    return { rows: [], total: 0, available: false };
  }
}

export async function liveRegistryContext(
  rawRegNo: string | null | undefined
): Promise<Pick<ScanContext, "live_registry_record" | "live_lookup">> {
  if (process.env.GREENBOOK_LIVE?.trim().toLowerCase() === "off") return {};
  const regNo = normalizeRegNo(rawRegNo);
  if (!regNo || !isValidNafdacSyntax(regNo)) return {};
  if (seedData.greenbook_registry.some((r) => normalizeRegNo(r.nafdac_reg_no) === regNo)) return {};

  const hit = cache.get(regNo);
  const now = Date.now();
  if (hit && now - hit.at < ("record" in hit.result ? FOUND_TTL_MS : MISS_TTL_MS)) {
    return "record" in hit.result ? { live_registry_record: hit.result.record } : { live_lookup: "not_found" };
  }

  const dbHit = await readDbCache(regNo);
  if (dbHit) {
    cache.set(regNo, { at: now, result: dbHit });
    return "record" in dbHit ? { live_registry_record: dbHit.record } : { live_lookup: "not_found" };
  }

  try {
    const result = await searchGreenbook(regNo);
    if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
    cache.set(regNo, { at: now, result });
    await writeDbCache(regNo, result);
    return "record" in result ? { live_registry_record: result.record } : { live_lookup: "not_found" };
  } catch (err) {
    console.error("[greenbook-live] lookup failed", regNo, err instanceof Error ? err.message : err);
    return { live_lookup: "unavailable" };
  }
}

export type LiveRegistryContext = Awaited<ReturnType<typeof liveRegistryContext>>;

export async function liveRegistryContexts(
  regNos: Array<string | null | undefined>,
  {
    concurrency = 8,
    maxLookups = 24,
    deadlineMs = 20_000,
    lookup = liveRegistryContext,
  }: {
    concurrency?: number;
    maxLookups?: number;
    deadlineMs?: number;
    lookup?: (regNo: string) => Promise<LiveRegistryContext>;
  } = {}
): Promise<Map<string, LiveRegistryContext>> {
  const unique = [...new Set(regNos.filter((r): r is string => Boolean(r)))];
  const contexts = new Map<string, LiveRegistryContext>();
  const unavailable: LiveRegistryContext = { live_lookup: "unavailable" };
  const deadline = Date.now() + deadlineMs;
  const queue = unique.slice(0, maxLookups);
  for (const regNo of unique.slice(maxLookups)) contexts.set(regNo, unavailable);

  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<"expired">((resolve) => {
    timer = setTimeout(() => resolve("expired"), deadlineMs);
  });
  const worker = async () => {
    while (queue.length > 0 && Date.now() < deadline) {
      const regNo = queue.shift()!;
      const result = await Promise.race([lookup(regNo), expired]);
      contexts.set(regNo, result === "expired" ? unavailable : result);
    }
  };
  await Promise.race([Promise.all(Array.from({ length: concurrency }, worker)), expired]);
  clearTimeout(timer);
  for (const regNo of unique) if (!contexts.has(regNo)) contexts.set(regNo, unavailable);
  return contexts;
}
