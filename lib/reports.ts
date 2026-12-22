import { randomBytes } from "node:crypto";
import { z } from "zod";
import { db, hasDatabase } from "@/lib/db";

export const REPORT_STATUSES = [
  "submitted",
  "forwarded_to_nafdac",
  "resolved",
  "dismissed",
] as const;

export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const CreateReportSchema = z.object({
  scan_id: z.string().max(40).optional(),
  lga: z.string().min(1).max(80),
  ward: z.string().max(80).optional(),
  product_name: z.string().max(160).nullable().optional(),
  nafdac_reg_no: z.string().max(40).nullable().optional(),
  batch_no: z.string().max(60).nullable().optional(),
  exp_date: z.string().max(30).nullable().optional(),
  stated_manufacturer: z.string().max(160).nullable().optional(),
  verdict: z.enum([
    "STOP_DO_NOT_TAKE",
    "CAUTION_CHECK_FURTHER",
    "INCOMPLETE_PHOTO",
    "NO_ALERT_VERIFY_MAS",
  ]),
  findings: z.array(z.string().max(80)).max(20).default([]),
  reporter_note: z.string().max(600).optional(),
  contact_optional: z.string().max(120).optional(),
  device_id: z.string().min(4).max(120).optional(),
});

export type CreateReportInput = z.infer<typeof CreateReportSchema>;

export const UpdateReportStatusSchema = z.object({
  report_id: z.string().regex(/^KMB-RPT-[A-F0-9]{6}$/),
  status: z.enum(REPORT_STATUSES),
});

export interface SafetyReportRow {
  report_id: string;
  created_at: string;
  scan_id: string | null;
  lga: string;
  ward: string | null;
  product_name: string | null;
  nafdac_reg_no: string | null;
  batch_no: string | null;
  exp_date: string | null;
  stated_manufacturer: string | null;
  verdict: string;
  findings: string[];
  reporter_note: string | null;
  contact_optional: string | null;
  status: ReportStatus;
  reviewed_at: string | null;
}

function makeReportId(): string {
  return `KMB-RPT-${randomBytes(3).toString("hex").toUpperCase()}`;
}

export async function submitSafetyReport(
  input: CreateReportInput,
  deviceHash: string
): Promise<{ report_id: string; created_at: string; status: ReportStatus; persisted: boolean }> {
  const reportId = makeReportId();
  const createdAt = new Date().toISOString();
  if (!hasDatabase()) {
    return { report_id: reportId, created_at: createdAt, status: "submitted", persisted: false };
  }
  const pool = await db();
  await pool.query(
    `INSERT INTO safety_reports
       (report_id, scan_id, lga, ward, product_name, nafdac_reg_no, batch_no, exp_date,
        stated_manufacturer, verdict, findings, reporter_note, contact_optional, device_hash, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'submitted')`,
    [
      reportId,
      input.scan_id?.trim() || null,
      input.lga.trim(),
      input.ward?.trim() || null,
      input.product_name?.trim() || null,
      input.nafdac_reg_no?.trim() || null,
      input.batch_no?.trim() || null,
      input.exp_date?.trim() || null,
      input.stated_manufacturer?.trim() || null,
      input.verdict,
      input.findings,
      input.reporter_note?.trim() || null,
      input.contact_optional?.trim() || null,
      deviceHash,
    ]
  );
  return { report_id: reportId, created_at: createdAt, status: "submitted", persisted: true };
}

export async function listSafetyReports(limit = 50): Promise<SafetyReportRow[]> {
  if (!hasDatabase()) return [];
  const pool = await db();
  const res = await pool.query<
    Omit<SafetyReportRow, "created_at" | "reviewed_at"> & { created_at: Date; reviewed_at: Date | null }
  >(
    `SELECT report_id, created_at, scan_id, lga, ward, product_name, nafdac_reg_no, batch_no,
            exp_date, stated_manufacturer, verdict, findings, reporter_note, contact_optional,
            status, reviewed_at
       FROM safety_reports
      ORDER BY created_at DESC
      LIMIT $1`,
    [Math.min(100, Math.max(1, limit))]
  );
  return res.rows.map((r) => ({
    ...r,
    created_at: new Date(r.created_at).toISOString(),
    reviewed_at: r.reviewed_at ? new Date(r.reviewed_at).toISOString() : null,
  }));
}

export async function countSafetyReports(): Promise<{ total: number; open: number }> {
  if (!hasDatabase()) return { total: 0, open: 0 };
  try {
    const pool = await db();
    const res = await pool.query<{ total: number; open: number }>(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE status = 'submitted')::int AS open
         FROM safety_reports`
    );
    return res.rows[0] ?? { total: 0, open: 0 };
  } catch {
    return { total: 0, open: 0 };
  }
}

export async function updateSafetyReportStatus(
  reportId: string,
  status: ReportStatus
): Promise<boolean> {
  if (!hasDatabase()) return false;
  const pool = await db();
  const res = await pool.query(
    "UPDATE safety_reports SET status = $2, reviewed_at = now() WHERE report_id = $1",
    [reportId, status]
  );
  return (res.rowCount ?? 0) > 0;
}
