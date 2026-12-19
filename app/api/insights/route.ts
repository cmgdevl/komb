import { NextResponse } from "next/server";
import { lookupInsights } from "@/lib/lookups";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Totals only: what is being checked, where, and how often it is flagged. No device ids.
export async function GET() {
  try {
    const insights = await lookupInsights(7);
    if (!insights) {
      return NextResponse.json(
        { error_code: "DATABASE_NOT_CONFIGURED", message: "Lookups are only stored when a database is set." },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }
    return NextResponse.json(
      { ...insights, timestamp: new Date().toISOString() },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[insights] unavailable", err);
    return NextResponse.json(
      { error_code: "INSIGHTS_UNAVAILABLE", message: "Lookup totals could not be read." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
