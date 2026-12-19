import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";

// The alert agent's write routes need ALERT_AGENT_TOKEN, sent as "Authorization: Bearer <token>".
export function agentTokenConfigured(): boolean {
  return Boolean(process.env.ALERT_AGENT_TOKEN?.trim());
}

export function agentAuthorized(req: NextRequest): boolean {
  const token = process.env.ALERT_AGENT_TOKEN?.trim();
  if (!token) return false;
  const sent = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() ?? "";
  const a = Buffer.from(sent);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}
