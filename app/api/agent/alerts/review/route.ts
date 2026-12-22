import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { agentAuthorized } from "@/lib/agent-auth";
import { reviewAlert } from "@/lib/alert-watch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const OverridesSchema = z
  .object({
    product_name: z.string().min(2).max(200).optional(),
    stated_manufacturer: z.string().min(2).max(200).optional(),
    fabricated_reg_numbers: z.array(z.string().max(40)).max(20).optional(),
    cloned_reg_numbers: z.array(z.string().max(40)).max(20).optional(),
    affected_batches: z.array(z.string().max(60)).max(40).optional(),
  })
  .optional();

const ReviewSchema = z.object({
  alert_id: z.string().regex(/^\d{3}\/\d{4}$/),
  decision: z.enum(["approve", "reject", "pending"]),
  overrides: OverridesSchema,
});

export async function POST(req: NextRequest) {
  if (!agentAuthorized(req)) {
    return NextResponse.json({ error: "Needs ALERT_AGENT_TOKEN as a bearer token" }, { status: 401 });
  }
  const parsed = ReviewSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Send { alert_id: \"NNN/YYYY\", decision: \"approve\" | \"reject\" | \"pending\", overrides?: {...} }" },
      { status: 400 }
    );
  }
  const found = await reviewAlert(parsed.data.alert_id, parsed.data.decision, parsed.data.overrides);
  if (!found) return NextResponse.json({ error: "No queued alert with that id" }, { status: 404 });
  const status =
    parsed.data.decision === "approve"
      ? "approved"
      : parsed.data.decision === "reject"
        ? "rejected"
        : "pending";
  return NextResponse.json({ alert_id: parsed.data.alert_id, status });
}
