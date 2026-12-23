import type { NextRequest } from "next/server";

function trustedHops(): number {
  const raw = Number(process.env.TRUSTED_PROXY_HOPS ?? "1");
  return Number.isInteger(raw) && raw >= 0 ? raw : 1;
}

export function clientIpFrom(forwardedFor: string | null, realIp: string | null, hops = trustedHops()): string {
  if (hops === 0) return realIp?.trim() || "local";
  const chain = (forwardedFor ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (chain.length === 0) return realIp?.trim() || "local";
  return chain[Math.max(0, chain.length - hops)];
}

export function clientIp(req: NextRequest): string {
  return clientIpFrom(req.headers.get("x-forwarded-for"), req.headers.get("x-real-ip"));
}
