import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { lookupInsights, type LookupInsights } from "@/lib/lookups";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Totals only: what is being checked, where, and how often it is flagged. No device ids.
// One database read per 30 seconds however often it is called, and an optional
// INSIGHTS_TOKEN (sent as "Authorization: Bearer <token>") to keep it private.
const CACHE_MS = 30_000;
let cached: { at: number; data: LookupInsights | null } | null = null;
let inFlight: Promise<LookupInsights | null> | null = null;

function authorized(req: NextRequest): boolean {
  const token = process.env.INSIGHTS_TOKEN?.trim();
  if (!token) return true;
  const sent = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() ?? "";
  const a = Buffer.from(sent);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function readInsights(): Promise<LookupInsights | null> {
  const now = Date.now();
  if (cached && now - cached.at < CACHE_MS) return cached.data;
  if (!inFlight) {
    inFlight = lookupInsights(7)
      .then((data) => {
        cached = { at: Date.now(), data };
        return data;
      })
      .finally(() => {
        inFlight = null;
      });
  }
  return inFlight;
}

export async function GET(req: NextRequest) {
  if (!authorized(req)) {
    return NextResponse.json(
      { error_code: "UNAUTHORIZED", message: "A valid insights token is required." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }
  try {
    const insights = await readInsights();
    if (!insights) {
      return NextResponse.json(
        { error_code: "DATABASE_NOT_CONFIGURED", message: "Lookups are only stored when a database is set." },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }
    return NextResponse.json(
      { ...insights, cached_for_seconds: CACHE_MS / 1000, timestamp: new Date().toISOString() },
      { headers: { "Cache-Control": "private, max-age=30" } }
    );
  } catch (err) {
    console.error("[insights] unavailable", err);
    return NextResponse.json(
      { error_code: "INSIGHTS_UNAVAILABLE", message: "Lookup totals could not be read." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
