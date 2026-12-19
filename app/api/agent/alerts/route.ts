import { NextResponse } from "next/server";
import { alertQueueStatus } from "@/lib/alert-watch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// What the alert watcher agent has found: alerts waiting for review, approved and
// rejected ones, and its last run. Everything here is public NAFDAC information.
export async function GET() {
  try {
    const status = await alertQueueStatus();
    if (!status) return NextResponse.json({ error: "DATABASE_URL is not set" }, { status: 503 });
    return NextResponse.json(status, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[agent/alerts] status failed", err);
    return NextResponse.json({ error: "Alert queue unavailable" }, { status: 503 });
  }
}
