import { NextRequest, NextResponse } from "next/server";
import { agentAuthorized } from "@/lib/agent-auth";
import { checkVisionRateLimit } from "@/lib/rate-limit";
import {
  CreateSubscriptionSchema,
  countActiveSubscriptions,
  deactivateLgaSubscription,
  listSubscriptions,
  upsertLgaSubscription,
} from "@/lib/subscriptions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function clientIp(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "local"
  );
}

export async function POST(req: NextRequest) {
  const limit = await checkVisionRateLimit(`sub:${clientIp(req)}`, Date.now(), 20);
  if (!limit.allowed) {
    return NextResponse.json(
      { error_code: "RATE_LIMITED", message: "Too many alert watchlist requests. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(limit.retry_after_seconds) } }
    );
  }
  const parsed = CreateSubscriptionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      {
        error_code: "INVALID_REQUEST",
        message: parsed.error.issues[0]?.message || "Invalid alert watchlist details.",
      },
      { status: 400 }
    );
  }
  try {
    const sub = await upsertLgaSubscription(parsed.data);
    return NextResponse.json(sub, { status: 201 });
  } catch (err) {
    console.error("[alerts/subscribe] failed", err);
    return NextResponse.json(
      { error_code: "SUBSCRIPTION_UNAVAILABLE", message: "Could not save alert watchlist right now." },
      { status: 503 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const parsed = CreateSubscriptionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error_code: "INVALID_REQUEST", message: "Invalid details." }, { status: 400 });
  }
  const removed = await deactivateLgaSubscription(parsed.data);
  return NextResponse.json({ removed });
}

export async function GET(req: NextRequest) {
  if (!agentAuthorized(req)) {
    const active_count = await countActiveSubscriptions();
    return NextResponse.json({ active_count }, { headers: { "Cache-Control": "no-store" } });
  }
  const subscriptions = await listSubscriptions(100);
  return NextResponse.json(
    { active_count: subscriptions.length, subscriptions },
    { headers: { "Cache-Control": "no-store" } }
  );
}
