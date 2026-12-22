import { NextResponse } from "next/server";
import { alertQueueStatus } from "@/lib/alert-watch";
import { db, hasDatabase } from "@/lib/db";
import { getRadarBackendName } from "@/lib/radar-store";
import { countSafetyReports } from "@/lib/reports";
import { getCatalogSummary } from "@/lib/seed-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function databaseStatus(): Promise<"connected" | "unreachable" | "not_configured"> {
  if (!hasDatabase()) return "not_configured";
  try {
    const pool = await db();
    await pool.query("SELECT 1");
    return "connected";
  } catch (err) {
    console.error("[health] database unreachable", err);
    return "unreachable";
  }
}

export async function GET() {
  const catalog = getCatalogSummary();
  const database = await databaseStatus();
  const [agent, reports] =
    database === "connected"
      ? await Promise.all([
          alertQueueStatus().catch(() => null),
          countSafetyReports().catch(() => ({ total: 0, open: 0 })),
        ])
      : [null, { total: 0, open: 0 }];
  return NextResponse.json({
    status: "ok",
    service: "komb-api",
    dataset_version: catalog.dataset_version,
    model: process.env.GEMINI_MODEL?.trim() || "gemini-3.1-flash-lite",
    fallback_model: process.env.GEMINI_FALLBACK_MODEL?.trim() || "gemini-3.5-flash-lite",
    key_configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    radar_backend: getRadarBackendName(),
    greenbook_live: process.env.GREENBOOK_LIVE?.trim().toLowerCase() !== "off",
    database,
    alert_agent: agent
      ? { pending: agent.pending, approved: agent.approved, last_run: agent.last_run?.ran_at ?? null }
      : null,
    safety_reports: reports,
    counts: {
      ...catalog.counts,
      approved_agent_alerts: agent?.approved ?? 0,
    },
    timestamp: new Date().toISOString(),
  });
}
