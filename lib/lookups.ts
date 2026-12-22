import { db, hasDatabase } from "@/lib/db";
import type { ScanResponse } from "@/lib/schemas";

// Every check is logged with what was read and what Komb answered, so the team can see
// which packs people are checking and where. No photos, no IP addresses: only a hashed device id.

export async function recordLookup(
  response: ScanResponse,
  where: { lga: string; ward?: string; deviceHash: string }
): Promise<boolean> {
  if (!hasDatabase()) return false;
  try {
    const pool = await db();
    const v = response.verification;
    await pool.query(
      `INSERT INTO scan_lookups
         (scan_id, mode, lga, ward, product, reg_no, batch, manufacturer, verdict, reasons,
          radar_counted, vision_cache_hit, device_hash)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [
        response.scan_id,
        response.mode_used,
        where.lga,
        where.ward?.trim() || null,
        response.extracted.product_name,
        response.extracted.nafdac_reg_no,
        response.extracted.batch_no,
        response.extracted.stated_manufacturer,
        v.verdict,
        v.findings.filter((f) => f.severity !== "INFO").map((f) => f.code),
        Boolean(v.radar?.counted_this_device),
        Boolean(response.vision_cache_hit),
        where.deviceHash,
      ]
    );
    return true;
  } catch (err) {
    console.error("[lookups] could not record scan", err);
    return false;
  }
}

export interface LookupReceipt {
  scan_id: string;
  created_at: string;
  mode: string;
  lga: string;
  ward: string | null;
  product: string | null;
  reg_no: string | null;
  batch: string | null;
  manufacturer: string | null;
  verdict: string;
  reasons: string[];
  radar_counted: boolean;
}

export async function getLookupByScanId(scanId: string): Promise<LookupReceipt | null> {
  if (!hasDatabase()) return null;
  const clean = scanId.trim().toUpperCase();
  if (!/^(?:KMB|LOC)-[A-Z0-9]{4,16}$/.test(clean)) return null;
  try {
    const pool = await db();
    const res = await pool.query<Omit<LookupReceipt, "created_at"> & { created_at: Date }>(
      `SELECT scan_id, created_at, mode, lga, ward, product, reg_no, batch, manufacturer,
              verdict, reasons, radar_counted
         FROM scan_lookups
        WHERE scan_id = $1
        ORDER BY created_at DESC
        LIMIT 1`,
      [clean]
    );
    const row = res.rows[0];
    if (!row) return null;
    return { ...row, created_at: new Date(row.created_at).toISOString() };
  } catch (err) {
    console.error("[lookups] could not load receipt", clean, err);
    return null;
  }
}

export interface LookupInsights {
  window_days: number;
  total_checks: number;
  real_checks: number;
  unique_devices: number;
  by_verdict: Array<{ verdict: string; checks: number }>;
  by_lga: Array<{ lga: string; checks: number; flagged: number }>;
  top_products: Array<{ product: string; checks: number; flagged: number }>;
}

export async function lookupInsights(windowDays = 7): Promise<LookupInsights | null> {
  if (!hasDatabase()) return null;
  const pool = await db();
  const since = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000);
  const flagged = `count(*) FILTER (WHERE verdict IN ('STOP_DO_NOT_TAKE', 'CAUTION_CHECK_FURTHER'))::int`;
  const [totals, verdicts, lgas, products] = await Promise.all([
    pool.query<{ total: number; real: number; devices: number }>(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE mode <> 'fixture')::int AS real,
              count(DISTINCT device_hash)::int AS devices
         FROM scan_lookups WHERE created_at >= $1`,
      [since]
    ),
    pool.query<{ verdict: string; checks: number }>(
      `SELECT verdict, count(*)::int AS checks FROM scan_lookups
        WHERE created_at >= $1 GROUP BY verdict ORDER BY checks DESC`,
      [since]
    ),
    pool.query<{ lga: string; checks: number; flagged: number }>(
      `SELECT lga, count(*)::int AS checks, ${flagged} AS flagged FROM scan_lookups
        WHERE created_at >= $1 GROUP BY lga ORDER BY checks DESC LIMIT 16`,
      [since]
    ),
    pool.query<{ product: string; checks: number; flagged: number }>(
      `SELECT initcap(lower(trim(product))) AS product, count(*)::int AS checks, ${flagged} AS flagged
         FROM scan_lookups
        WHERE created_at >= $1 AND product IS NOT NULL AND trim(product) <> ''
        GROUP BY initcap(lower(trim(product))) ORDER BY checks DESC LIMIT 10`,
      [since]
    ),
  ]);
  return {
    window_days: windowDays,
    total_checks: totals.rows[0]?.total ?? 0,
    real_checks: totals.rows[0]?.real ?? 0,
    unique_devices: totals.rows[0]?.devices ?? 0,
    by_verdict: verdicts.rows,
    by_lga: lgas.rows,
    top_products: products.rows,
  };
}
