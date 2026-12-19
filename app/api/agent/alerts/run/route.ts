import { NextRequest, NextResponse } from "next/server";
import { agentAuthorized } from "@/lib/agent-auth";
import { runAlertWatch } from "@/lib/alert-watch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

// Runs the alert watcher once, now. It also runs by itself every 6 hours (instrumentation.ts).
export async function POST(req: NextRequest) {
  if (!agentAuthorized(req)) {
    return NextResponse.json({ error: "Needs ALERT_AGENT_TOKEN as a bearer token" }, { status: 401 });
  }
  try {
    return NextResponse.json(await runAlertWatch());
  } catch (err) {
    console.error("[agent/alerts/run] failed", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Run failed" }, { status: 502 });
  }
}
