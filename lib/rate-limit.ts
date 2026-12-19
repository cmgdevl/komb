import { createHash } from "node:crypto";

const WINDOW_SECONDS = 600; // 10 minutes
const WINDOW_MS = WINDOW_SECONDS * 1000;
const MAX_UNCACHED_VISION_PER_WINDOW = 20;
export const MAX_UNCACHED_VISION_PER_IP = 120;

const localWindows = new Map<string, { count: number; resetAt: number }>();

function getUpstashConfig() {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (url && token) {
    return { url: url.replace(/\/+$/, ""), token };
  }
  return null;
}

function hashKey(raw: string): string {
  return createHash("sha256").update(raw).digest("hex").slice(0, 16);
}

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  retry_after_seconds: number;
}

/**
 * Protects server-side Gemini Vision quota from public endpoint abuse on Vercel.
 * Only applies to uncached live vision calls (cached OCR hits, fixtures, and manual checks are free).
 */
export async function checkVisionRateLimit(
  clientKey: string,
  nowMs = Date.now(),
  limit = MAX_UNCACHED_VISION_PER_WINDOW
): Promise<RateLimitDecision> {
  const hashed = hashKey(clientKey);
  const upstash = getUpstashConfig();

  if (upstash) {
    try {
      const redisKey = `komb:rl:vision:v1:${hashed}`;
      const res = await fetch(`${upstash.url}/pipeline`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${upstash.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify([
          ["INCR", redisKey],
          ["TTL", redisKey],
        ]),
        cache: "no-store",
      });
      if (res.ok) {
        const data = (await res.json()) as Array<{ result?: number }>;
        const count = Number(data[0]?.result ?? 1);
        let ttl = Number(data[1]?.result ?? -1);
        if (ttl < 0) {
          ttl = WINDOW_SECONDS;
          await fetch(`${upstash.url}/expire/${encodeURIComponent(redisKey)}/${WINDOW_SECONDS}`, {
            method: "POST",
            headers: { Authorization: `Bearer ${upstash.token}` },
            cache: "no-store",
          });
        }
        return {
          allowed: count <= limit,
          remaining: Math.max(0, limit - count),
          retry_after_seconds: count <= limit ? 0 : Math.max(1, ttl),
        };
      }
    } catch {
      // Fall through cleanly to local memory limiter
    }
  }

  const existing = localWindows.get(hashed);
  if (!existing || nowMs >= existing.resetAt) {
    localWindows.set(hashed, { count: 1, resetAt: nowMs + WINDOW_MS });
    return { allowed: true, remaining: Math.max(0, limit - 1), retry_after_seconds: 0 };
  }

  existing.count += 1;
  const allowed = existing.count <= limit;
  const retryAfter = allowed
    ? 0
    : Math.max(1, Math.ceil((existing.resetAt - nowMs) / 1000));
  return {
    allowed,
    remaining: Math.max(0, limit - existing.count),
    retry_after_seconds: retryAfter,
  };
}

export async function checkVisionBudget(params: {
  ip: string;
  deviceKey: string;
  nowMs?: number;
  perDeviceLimit?: number;
  perIpLimit?: number;
}): Promise<RateLimitDecision> {
  const nowMs = params.nowMs ?? Date.now();
  const perDevice = await checkVisionRateLimit(
    `${params.ip}|${params.deviceKey}`,
    nowMs,
    params.perDeviceLimit ?? MAX_UNCACHED_VISION_PER_WINDOW
  );
  const perIp = await checkVisionRateLimit(
    `ip:${params.ip}`,
    nowMs,
    params.perIpLimit ?? MAX_UNCACHED_VISION_PER_IP
  );
  return perDevice.allowed ? perIp : perDevice;
}

export function resetLocalRateLimit(): void {
  localWindows.clear();
}
