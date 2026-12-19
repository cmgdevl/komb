import { NextResponse } from "next/server";
import { alertQueueStatus } from "@/lib/alert-watch";
import { hasDatabase } from "@/lib/db";
import { lookupInsights } from "@/lib/lookups";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// What the alert watcher agent has found (alerts waiting for review, approved and set
// aside, and its last run) plus this week's check totals, for the "Agents at work"
// panel. Everything here is public NAFDAC information or an aggregate count. Always
// answers 200, with available: false when the server has no database.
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
  if (!hasDatabase()) return NextResponse.json({ available: false }, { headers });
  try {
    const [status, checks] = await Promise.all([alertQueueStatus(), weeklyChecks()]);
    return NextResponse.json({ available: true, ...status, checks }, { headers });
  } catch (err) {
    console.error("[agent/alerts] status failed", err);
    return NextResponse.json({ available: false }, { headers });
  }
}
