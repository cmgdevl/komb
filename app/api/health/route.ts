import { NextResponse } from "next/server";
import { getRadarBackendName } from "@/lib/radar-store";
import { getCatalogSummary } from "@/lib/seed-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const catalog = getCatalogSummary();
  return NextResponse.json({
    status: "ok",
    service: "komb-api",
    dataset_version: catalog.dataset_version,
    model: process.env.GEMINI_MODEL?.trim() || "gemini-3.1-flash-lite",
    fallback_model:
      process.env.GEMINI_FALLBACK_MODEL?.trim() || "gemini-3.5-flash-lite",
    key_configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    radar_backend: getRadarBackendName(),
    counts: catalog.counts,
    timestamp: new Date().toISOString(),
  });
}
