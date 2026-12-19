import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { db, hasDatabase } from "@/lib/db";
import type { RadarSummary } from "@/lib/schemas";
import { normalizeRegNo, normalizeText } from "@/lib/verification-engine";

const WINDOW_MS = 48 * 60 * 60 * 1000;
const WINDOW_SECONDS = 48 * 60 * 60;
const CLUSTER_THRESHOLD = 3;
const UPSTASH_INDEX_KEY = "komb:radar:v1:index";

interface SightingEntry {
  ts: number;
  ward?: string;
  lga?: string;
  batch?: string;
  product?: string;
}

type LocalStoreShape = Record<string, Record<string, SightingEntry>>;

export interface ActiveRadarItem {
  key: string;
  lga: string;
  batch: string;
  product: string;
  unique_sightings_48h: number;
  threshold: number;
  cluster_active: boolean;
  wards: string[];
  last_seen_iso: string;
}

let memoryStore: LocalStoreShape = {};
const LOCAL_CACHE_PATH = join(tmpdir(), "komb-lga-radar-v1.json");

function hashDevice(rawId: string): string {
  return createHash("sha256").update(rawId).digest("hex").slice(0, 16);
}

function buildProductKey(productName?: string | null, activeIngredient?: string | null): string {
  const base = normalizeText(activeIngredient || productName || "unknown");
  return base.split(" ").slice(0, 2).join("_") || "unknown";
}

function buildRadarKey(lga: string, batchNo: string, productKey: string): string {
  const lgaSlug = normalizeText(lga).replace(/\s+/g, "_");
  const batchSlug = normalizeRegNo(batchNo);
  return `komb:radar:v1:${lgaSlug}:${batchSlug}:${productKey}`;
}

function parseMetaFromKey(redisKey: string): { lga: string; batch: string; product: string } {
  const parts = redisKey.split(":");
  const lga = (parts[3] || "Unknown").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  const batch = parts[4] || "N/A";
  const product = (parts[5] || "Unknown").replace(/_/g, " ");
  return { lga, batch, product };
}

function getUpstashConfig() {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (url && token) {
    return { url: url.replace(/\/+$/, ""), token };
  }
  return null;
}

function loadLocalStore(): LocalStoreShape {
  try {
    if (existsSync(LOCAL_CACHE_PATH)) {
      const raw = readFileSync(LOCAL_CACHE_PATH, "utf8");
      const parsed = JSON.parse(raw) as LocalStoreShape;
      if (parsed && typeof parsed === "object") {
        memoryStore = parsed;
      }
    }
  } catch {
    // Fallback cleanly to in-memory store
  }
  return memoryStore;
}

function persistLocalStore(store: LocalStoreShape): void {
  memoryStore = store;
  try {
    writeFileSync(LOCAL_CACHE_PATH, JSON.stringify(store), "utf8");
  } catch {
    // Ignore read-only filesystem errors; memoryStore still holds state
  }
}

function pruneExpired(
  bucket: Record<string, SightingEntry>,
  nowMs: number
): Record<string, SightingEntry> {
  const fresh: Record<string, SightingEntry> = {};
  for (const [deviceHash, entry] of Object.entries(bucket)) {
    if (
      entry &&
      typeof entry.ts === "number" &&
      nowMs - entry.ts <= WINDOW_MS &&
      nowMs - entry.ts >= -60_000
    ) {
      fresh[deviceHash] = entry;
    }
  }
  return fresh;
}

function summarizeBucket(params: {
  backend: RadarSummary["backend"];
  lga: string;
  batchKey: string;
  bucket: Record<string, SightingEntry>;
  countedThisDevice: boolean;
  duplicateSuppressed: boolean;
}): RadarSummary {
  const entries = Object.values(params.bucket);
  const count = entries.length;
  const wards = Array.from(
    new Set(entries.map((e) => e.ward).filter((w): w is string => Boolean(w && w.trim())))
  );

  return {
    backend: params.backend,
    lga: params.lga,
    batch_key: params.batchKey,
    unique_sightings_48h: count,
    threshold: CLUSTER_THRESHOLD,
    wards,
    cluster_active: count >= CLUSTER_THRESHOLD,
    counted_this_device: params.countedThisDevice,
    duplicate_suppressed: params.duplicateSuppressed,
  };
}

function bucketToActiveItem(
  redisKey: string,
  bucket: Record<string, SightingEntry>
): ActiveRadarItem | null {
  const entries = Object.values(bucket);
  if (entries.length === 0) return null;
  const fallbackMeta = parseMetaFromKey(redisKey);
  const sample = entries[entries.length - 1];
  const lastTs = Math.max(...entries.map((e) => e.ts));
  const wards = Array.from(
    new Set(entries.map((e) => e.ward).filter((w): w is string => Boolean(w && w.trim())))
  );

  return {
    key: redisKey,
    lga: sample.lga || fallbackMeta.lga,
    batch: sample.batch || fallbackMeta.batch,
    product: sample.product || fallbackMeta.product,
    unique_sightings_48h: entries.length,
    threshold: CLUSTER_THRESHOLD,
    cluster_active: entries.length >= CLUSTER_THRESHOLD,
    wards,
    last_seen_iso: new Date(lastTs).toISOString(),
  };
}

async function upstashPipeline(
  cfg: { url: string; token: string },
  commands: Array<Array<string | number>>
): Promise<Array<{ result?: unknown; error?: string }>> {
  const res = await fetch(`${cfg.url}/pipeline`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(commands),
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Upstash REST error HTTP ${res.status}`);
  }
  return (await res.json()) as Array<{ result?: unknown; error?: string }>;
}

function parseRedisHgetall(raw: unknown): Record<string, SightingEntry> {
  const out: Record<string, SightingEntry> = {};
  if (Array.isArray(raw)) {
    for (let i = 0; i + 1 < raw.length; i += 2) {
      const k = String(raw[i]);
      try {
        out[k] = JSON.parse(String(raw[i + 1])) as SightingEntry;
      } catch {
        // skip malformed
      }
    }
  } else if (raw && typeof raw === "object") {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      try {
        out[k] =
          typeof v === "string" ? (JSON.parse(v) as SightingEntry) : (v as SightingEntry);
      } catch {
        // skip malformed
      }
    }
  }
  return out;
}

export function getRadarBackendName(): RadarSummary["backend"] {
  if (hasDatabase()) return "postgres";
  return getUpstashConfig() ? "upstash_redis" : "local_file";
}

export function hashDeviceId(rawId: string): string {
  return hashDevice(rawId);
}

function sortItems(items: ActiveRadarItem[]): ActiveRadarItem[] {
  return items.sort(
    (a, b) =>
      Number(b.cluster_active) - Number(a.cluster_active) ||
      b.unique_sightings_48h - a.unique_sightings_48h ||
      b.last_seen_iso.localeCompare(a.last_seen_iso)
  );
}

async function postgresCheckAndRecord(params: {
  radarKey: string;
  deviceHash: string;
  lga: string;
  ward?: string;
  batch: string;
  product: string;
  hasAnomaly: boolean;
  nowMs: number;
}): Promise<{ bucket: Record<string, SightingEntry>; counted: boolean; duplicate: boolean }> {
  const pool = await db();
  const now = new Date(params.nowMs);
  const windowStart = new Date(params.nowMs - WINDOW_MS);
  let counted = false;
  let duplicate = false;

  if (params.hasAnomaly) {
    // A device counts once per batch per 48h; an older sighting from the same device is refreshed.
    const res = await pool.query(
      `INSERT INTO radar_sightings (radar_key, device_hash, lga, ward, batch, product, seen_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (radar_key, device_hash) DO UPDATE
         SET seen_at = EXCLUDED.seen_at, ward = EXCLUDED.ward, lga = EXCLUDED.lga,
             batch = EXCLUDED.batch, product = EXCLUDED.product
         WHERE radar_sightings.seen_at < $8
       RETURNING device_hash`,
      [
        params.radarKey,
        params.deviceHash,
        params.lga,
        params.ward ?? null,
        params.batch,
        params.product,
        now,
        windowStart,
      ]
    );
    counted = (res.rowCount ?? 0) > 0;
    duplicate = !counted;
  }

  const rows = await pool.query<{
    device_hash: string;
    lga: string;
    ward: string | null;
    batch: string;
    product: string;
    seen_at: Date;
  }>(
    `SELECT device_hash, lga, ward, batch, product, seen_at
       FROM radar_sightings
      WHERE radar_key = $1 AND seen_at >= $2 AND seen_at <= $3`,
    [params.radarKey, windowStart, new Date(params.nowMs + 60_000)]
  );
  const bucket: Record<string, SightingEntry> = {};
  for (const r of rows.rows) {
    bucket[r.device_hash] = {
      ts: r.seen_at.getTime(),
      ward: r.ward ?? undefined,
      lga: r.lga,
      batch: r.batch,
      product: r.product,
    };
  }
  return { bucket, counted, duplicate };
}

/**
 * Checks active 48h sightings for (lga, batch_no, product_key) and, if the current scan
 * is flagged anomalous, records this unique device once (anti-spam deduplication).
 */
export async function checkAndRecordRadarSighting(params: {
  lga: string;
  ward?: string;
  productName?: string | null;
  activeIngredient?: string | null;
  batchNo?: string | null;
  hasAnomaly: boolean;
  deviceId: string;
  nowMs?: number;
}): Promise<RadarSummary> {
  const batchClean = normalizeRegNo(params.batchNo);
  const upstash = getUpstashConfig();
  const backend = getRadarBackendName();

  if (!batchClean) {
    return {
      backend,
      lga: params.lga,
      batch_key: null,
      unique_sightings_48h: 0,
      threshold: CLUSTER_THRESHOLD,
      wards: [],
      cluster_active: false,
      counted_this_device: false,
      duplicate_suppressed: false,
    };
  }

  const nowMs = params.nowMs ?? Date.now();
  const productKey = buildProductKey(params.productName, params.activeIngredient);
  const productDisplay = params.productName?.trim() || productKey.replace(/_/g, " ");
  const redisKey = buildRadarKey(params.lga, batchClean, productKey);
  const deviceHash = hashDevice(params.deviceId);

  if (hasDatabase()) {
    try {
      const { bucket, counted, duplicate } = await postgresCheckAndRecord({
        radarKey: redisKey,
        deviceHash,
        lga: params.lga,
        ward: params.ward?.trim() || undefined,
        batch: batchClean,
        product: productDisplay,
        hasAnomaly: params.hasAnomaly,
        nowMs,
      });
      return summarizeBucket({
        backend: "postgres",
        lga: params.lga,
        batchKey: `${batchClean} (${productKey.replace(/_/g, " ")})`,
        bucket,
        countedThisDevice: counted,
        duplicateSuppressed: duplicate,
      });
    } catch (err) {
      console.error("[radar] postgres unavailable, using fallback", err);
    }
  }

  if (upstash) {
    try {
      const readRes = await upstashPipeline(upstash, [["HGETALL", redisKey]]);
      const existingRaw = parseRedisHgetall(readRes[0]?.result);
      const bucket = pruneExpired(existingRaw, nowMs);

      let countedThisDevice = false;
      let duplicateSuppressed = false;

      if (params.hasAnomaly) {
        if (bucket[deviceHash]) {
          duplicateSuppressed = true;
        } else {
          const entry: SightingEntry = {
            ts: nowMs,
            ward: params.ward?.trim() || undefined,
            lga: params.lga,
            batch: batchClean,
            product: productDisplay,
          };
          bucket[deviceHash] = entry;
          countedThisDevice = true;
          await upstashPipeline(upstash, [
            ["HSET", redisKey, deviceHash, JSON.stringify(entry)],
            ["EXPIRE", redisKey, WINDOW_SECONDS],
            ["SADD", UPSTASH_INDEX_KEY, redisKey],
            ["EXPIRE", UPSTASH_INDEX_KEY, WINDOW_SECONDS],
          ]);
        }
      }

      return summarizeBucket({
        backend: "upstash_redis",
        lga: params.lga,
        batchKey: `${batchClean} (${productKey.replace(/_/g, " ")})`,
        bucket,
        countedThisDevice,
        duplicateSuppressed,
      });
    } catch {
      // Fall through gracefully to local store so demo never crashes
    }
  }

  const store = loadLocalStore();
  const bucket = pruneExpired(store[redisKey] ?? {}, nowMs);

  let countedThisDevice = false;
  let duplicateSuppressed = false;

  if (params.hasAnomaly) {
    if (bucket[deviceHash]) {
      duplicateSuppressed = true;
    } else {
      bucket[deviceHash] = {
        ts: nowMs,
        ward: params.ward?.trim() || undefined,
        lga: params.lga,
        batch: batchClean,
        product: productDisplay,
      };
      countedThisDevice = true;
    }
  }

  if (Object.keys(bucket).length > 0) {
    store[redisKey] = bucket;
  } else {
    delete store[redisKey];
  }
  persistLocalStore(store);

  return summarizeBucket({
    backend: "local_file",
    lga: params.lga,
    batchKey: `${batchClean} (${productKey.replace(/_/g, " ")})`,
    bucket,
    countedThisDevice,
    duplicateSuppressed,
  });
}

/**
 * Lists all live 48h flagged batch sightings across Kwara LGAs for the live Radar feed.
 */
export async function listActiveRadarItems(nowMs = Date.now()): Promise<{
  backend: RadarSummary["backend"];
  items: ActiveRadarItem[];
}> {
  const upstash = getUpstashConfig();

  if (hasDatabase()) {
    try {
      const pool = await db();
      const res = await pool.query<{
        radar_key: string;
        lga: string;
        batch: string;
        product: string;
        sightings: number;
        wards: string[];
        last_seen: Date;
      }>(
        `SELECT radar_key,
                (array_agg(lga ORDER BY seen_at DESC))[1]     AS lga,
                (array_agg(batch ORDER BY seen_at DESC))[1]   AS batch,
                (array_agg(product ORDER BY seen_at DESC))[1] AS product,
                count(*)::int                                  AS sightings,
                coalesce(array_agg(DISTINCT ward) FILTER (WHERE ward IS NOT NULL AND ward <> ''), '{}') AS wards,
                max(seen_at)                                   AS last_seen
           FROM radar_sightings
          WHERE seen_at >= $1 AND seen_at <= $2
          GROUP BY radar_key
          ORDER BY count(*) DESC, max(seen_at) DESC
          LIMIT 50`,
        [new Date(nowMs - WINDOW_MS), new Date(nowMs + 60_000)]
      );
      const items: ActiveRadarItem[] = res.rows.map((r) => ({
        key: r.radar_key,
        lga: r.lga,
        batch: r.batch,
        product: r.product,
        unique_sightings_48h: r.sightings,
        threshold: CLUSTER_THRESHOLD,
        cluster_active: r.sightings >= CLUSTER_THRESHOLD,
        wards: r.wards,
        last_seen_iso: r.last_seen.toISOString(),
      }));
      return { backend: "postgres", items: sortItems(items) };
    } catch (err) {
      console.error("[radar] postgres feed unavailable, using fallback", err);
    }
  }

  if (upstash) {
    try {
      const idxRes = await upstashPipeline(upstash, [["SMEMBERS", UPSTASH_INDEX_KEY]]);
      const keys = Array.isArray(idxRes[0]?.result)
        ? (idxRes[0].result as string[]).slice(0, 50)
        : [];
      if (keys.length === 0) {
        return { backend: "upstash_redis", items: [] };
      }
      const reads = await upstashPipeline(
        upstash,
        keys.map((k) => ["HGETALL", k])
      );
      const items: ActiveRadarItem[] = [];
      for (let i = 0; i < keys.length; i++) {
        const bucket = pruneExpired(parseRedisHgetall(reads[i]?.result), nowMs);
        const item = bucketToActiveItem(keys[i], bucket);
        if (item) items.push(item);
      }
      items.sort(
        (a, b) =>
          Number(b.cluster_active) - Number(a.cluster_active) ||
          b.unique_sightings_48h - a.unique_sightings_48h ||
          b.last_seen_iso.localeCompare(a.last_seen_iso)
      );
      return { backend: "upstash_redis", items };
    } catch {
      // Fallback cleanly
    }
  }

  const store = loadLocalStore();
  const items: ActiveRadarItem[] = [];
  for (const [k, rawBucket] of Object.entries(store)) {
    const fresh = pruneExpired(rawBucket, nowMs);
    const item = bucketToActiveItem(k, fresh);
    if (item) items.push(item);
  }
  items.sort(
    (a, b) =>
      Number(b.cluster_active) - Number(a.cluster_active) ||
      b.unique_sightings_48h - a.unique_sightings_48h ||
      b.last_seen_iso.localeCompare(a.last_seen_iso)
  );
  return { backend: "local_file", items };
}

export function resetLocalRadarStore(): void {
  memoryStore = {};
  try {
    writeFileSync(LOCAL_CACHE_PATH, "{}", "utf8");
  } catch {
    // ignore
  }
}
