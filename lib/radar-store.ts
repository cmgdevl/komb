import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RadarSummary } from "@/lib/schemas";
import { normalizeRegNo, normalizeText } from "@/lib/verification-engine";

const WINDOW_MS = 48 * 60 * 60 * 1000;
const WINDOW_SECONDS = 48 * 60 * 60;
const CLUSTER_THRESHOLD = 3;

interface SightingEntry {
  ts: number;
  ward?: string;
}

type LocalStoreShape = Record<string, Record<string, SightingEntry>>;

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
    // Fallback cleanly to in-memory store if tmp file unreadable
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

function pruneExpired(bucket: Record<string, SightingEntry>, nowMs: number): Record<string, SightingEntry> {
  const fresh: Record<string, SightingEntry> = {};
  for (const [deviceHash, entry] of Object.entries(bucket)) {
    if (entry && typeof entry.ts === "number" && nowMs - entry.ts <= WINDOW_MS && nowMs - entry.ts >= -60_000) {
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
        out[k] = typeof v === "string" ? (JSON.parse(v) as SightingEntry) : (v as SightingEntry);
      } catch {
        // skip malformed
      }
    }
  }
  return out;
}

export function getRadarBackendName(): RadarSummary["backend"] {
  return getUpstashConfig() ? "upstash_redis" : "local_file";
}

/**
 * Checks active 48h sightings for (lga, batch_no, product_key) and, if the current scan
 * is flagged anomalous, records this unique device once (anti-spam deduplication).
 * NEVER keys on NAFDAC Reg No alone so cloned NRNs cannot poison genuine owners.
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
  const backend: RadarSummary["backend"] = upstash ? "upstash_redis" : "local_file";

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
  const redisKey = buildRadarKey(params.lga, batchClean, productKey);
  const deviceHash = hashDevice(params.deviceId);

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
          const entry: SightingEntry = { ts: nowMs, ward: params.ward?.trim() || undefined };
          bucket[deviceHash] = entry;
          countedThisDevice = true;
          await upstashPipeline(upstash, [
            ["HSET", redisKey, deviceHash, JSON.stringify(entry)],
            ["EXPIRE", redisKey, WINDOW_SECONDS],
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
      // Fall through gracefully to local store so demo never crashes on transient Redis error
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
      bucket[deviceHash] = { ts: nowMs, ward: params.ward?.trim() || undefined };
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
 * Used by automated tests to reset local radar state cleanly.
 */
export function resetLocalRadarStore(): void {
  memoryStore = {};
  try {
    writeFileSync(LOCAL_CACHE_PATH, "{}", "utf8");
  } catch {
    // ignore
  }
}
