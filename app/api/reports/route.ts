import { NextRequest, NextResponse } from "next/server";
import { agentAuthorized } from "@/lib/agent-auth";
import { hashDeviceId } from "@/lib/radar-store";
import { checkVisionRateLimit } from "@/lib/rate-limit";
import {
  CreateReportSchema,
  UpdateReportStatusSchema,
  countSafetyReports,
  listSafetyReports,
  submitSafetyReport,
  updateSafetyReportStatus,
} from "@/lib/reports";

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
  const ip = clientIp(req);
  const limit = await checkVisionRateLimit(`report:${ip}`, Date.now(), 15);
  if (!limit.allowed) {
    return NextResponse.json(
      { error_code: "RATE_LIMITED", message: "Too many report submissions. Please wait a few minutes." },
      { status: 429, headers: { "Retry-After": String(limit.retry_after_seconds) } }
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = CreateReportSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error_code: "INVALID_REQUEST",
        message: "Report details were incomplete or invalid.",
        issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
      { status: 400 }
    );
  }

  try {
    const deviceKey = parsed.data.device_id ? `dev:${parsed.data.device_id}` : `ip:${ip}`;
    const created = await submitSafetyReport(parsed.data, hashDeviceId(deviceKey));
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    console.error("[reports] submit failed", err);
    return NextResponse.json(
      { error_code: "REPORT_UNAVAILABLE", message: "Could not save safety report right now." },
      { status: 503 }
    );
  }
}

export async function GET(req: NextRequest) {
  if (!agentAuthorized(req)) {
    return NextResponse.json(
      { error: "Needs ALERT_AGENT_TOKEN as a bearer token" },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }
  try {
    const [reports, counts] = await Promise.all([listSafetyReports(100), countSafetyReports()]);
    return NextResponse.json({ counts, reports }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[reports] list failed", err);
    return NextResponse.json({ error: "Could not load safety reports" }, { status: 503 });
  }
}

export async function PATCH(req: NextRequest) {
  if (!agentAuthorized(req)) {
    return NextResponse.json(
      { error: "Needs ALERT_AGENT_TOKEN as a bearer token" },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }
  const body = await req.json().catch(() => null);
  const parsed = UpdateReportStatusSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Send { report_id: \"KMB-RPT-XXXXXX\", status: \"submitted\" | \"forwarded_to_nafdac\" | \"resolved\" | \"dismissed\" }" },
      { status: 400 }
    );
  }
  const updated = await updateSafetyReportStatus(parsed.data.report_id, parsed.data.status);
  if (!updated) {
    return NextResponse.json({ error: "No safety report found with that id" }, { status: 404 });
  }
  return NextResponse.json({ report_id: parsed.data.report_id, status: parsed.data.status });
}
