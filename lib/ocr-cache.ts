import { createHash } from "node:crypto";
import type { ImagePayloadItem, VisionExtractedPack } from "@/lib/schemas";

const CACHE_TTL_SECONDS = 600; // 10 minutes
const CACHE_TTL_MS = CACHE_TTL_SECONDS * 1000;
const MAX_LOCAL_ENTRIES = 100;

interface CachedOcrEntry {
  pack: VisionExtractedPack;
  model_used: string;
  cached_at: number;
}

const localOcrCache = new Map<string, CachedOcrEntry>();

function getUpstashConfig() {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (url && token) {
    return { url: url.replace(/\/+$/, ""), token };
  }
  return null;
}

export function computeImagesFingerprint(images: ImagePayloadItem[]): string {
  const hash = createHash("sha256");
  for (const img of images) {
    hash.update(img.mime_type);
    hash.update(":");
    hash.update(img.base64);
    hash.update("|");
  }
  return hash.digest("hex").slice(0, 24);
}

export async function getCachedOcr(
  fingerprint: string
): Promise<{ pack: VisionExtractedPack; model_used: string } | null> {
  const now = Date.now();
  const local = localOcrCache.get(fingerprint);
  if (local) {
    if (now - local.cached_at <= CACHE_TTL_MS) {
      return { pack: local.pack, model_used: local.model_used };
    }
    localOcrCache.delete(fingerprint);
  }

  const upstash = getUpstashConfig();
  if (!upstash) return null;

  try {
    const key = `komb:ocr:v1:${fingerprint}`;
    const res = await fetch(`${upstash.url}/get/${encodeURIComponent(key)}`, {
      headers: { Authorization: `Bearer ${upstash.token}` },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { result?: string | null };
    if (!data.result) return null;
    const parsed = JSON.parse(data.result) as CachedOcrEntry;
    if (parsed?.pack && parsed?.model_used) {
      localOcrCache.set(fingerprint, parsed);
      return { pack: parsed.pack, model_used: parsed.model_used };
    }
  } catch {
    // Non-fatal cache miss
  }
  return null;
}

export async function setCachedOcr(
  fingerprint: string,
  pack: VisionExtractedPack,
  modelUsed: string
): Promise<void> {
  const entry: CachedOcrEntry = {
    pack,
    model_used: modelUsed,
    cached_at: Date.now(),
  };

  if (localOcrCache.size >= MAX_LOCAL_ENTRIES) {
    const oldestKey = localOcrCache.keys().next().value;
    if (oldestKey) localOcrCache.delete(oldestKey);
  }
  localOcrCache.set(fingerprint, entry);

  const upstash = getUpstashConfig();
  if (!upstash) return;

  try {
    const key = `komb:ocr:v1:${fingerprint}`;
    await fetch(`${upstash.url}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${upstash.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([["SETEX", key, CACHE_TTL_SECONDS, JSON.stringify(entry)]]),
      cache: "no-store",
    });
  } catch {
    // Non-fatal cache write error
  }
}
