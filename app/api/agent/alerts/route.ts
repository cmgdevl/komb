import { NextResponse } from "next/server";
import { agentTokenConfigured } from "@/lib/agent-auth";
import { alertQueueStatus } from "@/lib/alert-watch";
import { hasDatabase } from "@/lib/db";
import { lookupInsights } from "@/lib/lookups";
import { countSafetyReports } from "@/lib/reports";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

let checksCache: { at: number; data: { total_checks: number; real_checks: number; top_lga: { lga: string; checks: number } | null } } | null = null;

async function weeklyChecks() {
  if (checksCache && Date.now() - checksCache.at < 30_000) return checksCache.data;
  const i = await lookupInsights(7);
  const data = {
    total_checks: i?.total_checks ?? 0,
    real_checks: i?.real_checks ?? 0,
    top_lga: i?.by_lga[0] ? { lga: i.by_lga[0].lga, checks: i.by_lga[0].checks } : null,
  };
  checksCache = { at: Date.now(), data };
  return data;
}

export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  const authConfigured = agentTokenConfigured();
  if (!hasDatabase()) {
    return NextResponse.json({ available: false, auth_configured: authConfigured }, { headers });
  }
  try {
    const [status, checks, reportsSummary] = await Promise.all([
      alertQueueStatus(),
      weeklyChecks(),
      countSafetyReports(),
    ]);
    return NextResponse.json(
      { available: true, auth_configured: authConfigured, ...status, checks, reports_summary: reportsSummary },
      { headers }
    );
  } catch (err) {
    console.error("[agent/alerts] status failed", err);
    return NextResponse.json({ available: false, auth_configured: authConfigured }, { headers });
  }
}
