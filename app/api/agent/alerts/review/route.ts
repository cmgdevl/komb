import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { agentAuthorized } from "@/lib/agent-auth";
import { reviewAlert } from "@/lib/alert-watch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ReviewSchema = z.object({
  alert_id: z.string().regex(/^\d{3}\/\d{4}$/),
  decision: z.enum(["approve", "reject"]),
});

// A person approves or rejects an alert the agent queued. Only approved alerts reach the checks.
export async function POST(req: NextRequest) {
  if (!agentAuthorized(req)) {
    return NextResponse.json({ error: "Needs ALERT_AGENT_TOKEN as a bearer token" }, { status: 401 });
  }
  const parsed = ReviewSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Send { alert_id: \"NNN/YYYY\", decision: \"approve\" | \"reject\" }" }, { status: 400 });
  }
  const found = await reviewAlert(parsed.data.alert_id, parsed.data.decision);
  if (!found) return NextResponse.json({ error: "No queued alert with that id" }, { status: 404 });
  return NextResponse.json({ alert_id: parsed.data.alert_id, status: parsed.data.decision === "approve" ? "approved" : "rejected" });
}
