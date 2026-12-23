import { GoogleGenAI } from "@google/genai";
import seedData from "@/data/komb-seed-data.json";
import { z } from "zod";
import { IngestedAlertSchema, classifyAlertWithLiveGuardrails, guardReviewedNumbers } from "@/lib/alert-ingest";
import { db, hasDatabase } from "@/lib/db";
import { lookupLiveGreenbookRecord } from "@/lib/greenbook-live";
import type { ProductCategory } from "@/lib/product-codes";

const LISTING_URL = "https://nafdac.gov.ng/category/recalls-and-alerts/";
const UA = "Mozilla/5.0 (compatible; komb-alert-watch/1.0)";
const MAX_NEW_PER_RUN = 5;

const AlertCategorySchema = z.enum([
  "medicine",
  "food_beverage",
  "cosmetics",
  "electronics",
  "agro_chemical",
  "household_general",
  "non_product",
]);

const AgentAlertSchema = IngestedAlertSchema.extend({
  is_medicine_alert: z.boolean(),
  product_category: AlertCategorySchema.default("medicine"),
});
type AgentAlert = z.infer<typeof AgentAlertSchema>;

export interface AlertRecord {
  alert_id: string;
  date_issued: string;
  severity: string;
  product_name: string;
  product_category?: ProductCategory;
  genuine_target?: string;
  active_ingredient: string;
  fabricated_reg_numbers: string[];
  cloned_reg_numbers: string[];
  affected_batches: string[];
  stated_manufacturer: string;
  mimicked_brands: string[];
  red_flags: string[];
  source_url: string;
  source?: string;
}

export interface QueuedAlert {
  alert_id: string;
  title: string;
  source_url: string;
  status: "pending" | "approved" | "rejected" | "not_medicine";
  model: string;
  record: AlertRecord;
  audit_notes: string[];
  found_at: string;
  reviewed_at: string | null;
}

export interface AgentRunRecord {
  id: number;
  ran_at: string;
  listed: number;
  new_found: number;
  queued: string[];
  errors: string[];
}

export interface AlertReviewOverrides {
  product_name?: string;
  stated_manufacturer?: string;
  fabricated_reg_numbers?: string[];
  cloned_reg_numbers?: string[];
  affected_batches?: string[];
}

const QUEUE_SCHEMA = `
CREATE TABLE IF NOT EXISTS alert_queue (
  alert_id    text        PRIMARY KEY,
  title       text        NOT NULL,
  source_url  text        NOT NULL,
  status      text        NOT NULL DEFAULT 'pending',
  model       text        NOT NULL,
  record      jsonb       NOT NULL,
  audit_notes text[]      NOT NULL DEFAULT '{}',
  found_at    timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);
CREATE TABLE IF NOT EXISTS agent_runs (
  id         bigserial   PRIMARY KEY,
  ran_at     timestamptz NOT NULL DEFAULT now(),
  listed     int         NOT NULL,
  new_found  int         NOT NULL,
  queued     text[]      NOT NULL DEFAULT '{}',
  errors     text[]      NOT NULL DEFAULT '{}'
);
`;

let queueReady: Promise<void> | null = null;
async function pool() {
  const p = await db();
  if (!queueReady) {
    queueReady = p.query(QUEUE_SCHEMA).then(() => undefined).catch((err) => {
      queueReady = null;
      throw err;
    });
  }
  await queueReady;
  return p;
}

const INGEST_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    is_medicine_alert: { type: "boolean" },
    product_category: {
      type: "string",
      enum: [
        "medicine",
        "food_beverage",
        "cosmetics",
        "electronics",
        "agro_chemical",
        "household_general",
        "non_product",
      ],
    },
    alert_id: { type: "string" },
    date_issued: { type: "string" },
    severity: { type: "string", enum: ["FALSIFIED", "COUNTERFEIT", "SUBSTANDARD", "RECALL"] },
    product_name: { type: "string" },
    genuine_target: { type: ["string", "null"] },
    active_ingredient: { type: "string" },
    mentioned_reg_numbers: { type: "array", items: { type: "string" } },
    affected_batches: { type: "array", items: { type: "string" } },
    stated_manufacturer: { type: "string" },
    mimicked_brands: { type: "array", items: { type: "string" } },
    red_flags: { type: "array", items: { type: "string" } },
  },
  required: [
    "is_medicine_alert",
    "product_category",
    "alert_id",
    "date_issued",
    "severity",
    "product_name",
    "genuine_target",
    "active_ingredient",
    "mentioned_reg_numbers",
    "affected_batches",
    "stated_manufacturer",
    "mimicked_brands",
    "red_flags",
  ],
};

export function parseListing(html: string, year = new Date().getFullYear()): Array<{ alert_id: string; url: string }> {
  const re = new RegExp(`https://nafdac\\.gov\\.ng/public-alert-no-(\\d{3})-${year}[a-z0-9-]*/`, "g");
  const seen = new Map<string, string>();
  for (const m of html.matchAll(re)) {
    const id = `${m[1]}/${year}`;
    if (!seen.has(id)) seen.set(id, m[0]);
  }
  return [...seen.entries()]
    .map(([alert_id, url]) => ({ alert_id, url }))
    .sort((a, b) => b.alert_id.localeCompare(a.alert_id));
}

export function pageText(html: string): string {
  const body = (html.split(/<article|<main/i)[1] ?? html).split(/Was this helpful\?/i)[0];
  return body
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#8211;|&#8212;/g, "-")
    .replace(/&amp;/g, "&")
    .replace(/&#\d+;|&[a-z]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 12000);
}

async function extract(text: string, alertId: string, apiKey: string): Promise<{ data: AgentAlert; model: string }> {
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.1-flash-lite";
  const ai = new GoogleGenAI({ apiKey });
  const interaction = await ai.interactions.create({
    model,
    system_instruction:
      "You are a NAFDAC regulatory alert normalizer. Classify product_category as medicine, food_beverage, cosmetics, electronics, agro_chemical, household_general, or non_product (only for general policy press releases without a specific recalled or counterfeit product). Set is_medicine_alert to true if product_category is medicine. Extract exact structured facts from the NAFDAC Public Alert notice into the JSON schema. Use ISO YYYY-MM-DD for date_issued when possible. Put a brand name in mimicked_brands ONLY when the counterfeit's brand spelling imitates a genuine brand; leave it empty otherwise. Never invent registration or batch numbers that are not in the notice.",
    input: `Normalize this NAFDAC Public Alert notice (No. ${alertId}) into JSON:\n\n${text}`,
    generation_config: { thinking_level: "low", max_output_tokens: 1024 },
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: INGEST_JSON_SCHEMA as unknown as Record<string, unknown>,
    },
    store: false,
  });
  const out = (interaction as { output_text?: string }).output_text;
  if (!out) throw new Error("empty model response");
  const data = AgentAlertSchema.parse(JSON.parse(out));
  return { data: { ...data, alert_id: alertId }, model };
}

export function keepNumbersInNotice<T extends { mentioned_reg_numbers: string[]; affected_batches: string[] }>(
  data: T,
  noticeText: string
): { data: T; dropped: string[] } {
  const squash = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const notice = squash(noticeText);
  const dropped: string[] = [];
  const keep = (v: string) => {
    const ok = squash(v).length >= 3 && notice.includes(squash(v));
    if (!ok) dropped.push(v);
    return ok;
  };
  return {
    data: { ...data, mentioned_reg_numbers: data.mentioned_reg_numbers.filter(keep), affected_batches: data.affected_batches.filter(keep) },
    dropped,
  };
}

const ALERT_WATCH_LOCK = 70_442_026;

type AlertWatchRun = {
  listed: number;
  new_found: number;
  queued: Array<{ alert_id: string; product: string; model: string; medicine: boolean; category: string }>;
  errors: string[];
  skipped?: "another_run_in_progress";
};

export async function runAlertWatch(): Promise<AlertWatchRun> {
  if (!hasDatabase()) throw new Error("DATABASE_URL is not set");
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set: the agent only queues alerts a model has read");
  const p = await pool();
  const lockClient = await p.connect();
  try {
    const lock = await lockClient.query<{ locked: boolean }>("SELECT pg_try_advisory_lock($1) AS locked", [ALERT_WATCH_LOCK]);
    if (!lock.rows[0]?.locked) {
      return { listed: 0, new_found: 0, queued: [], errors: [], skipped: "another_run_in_progress" };
    }
    try {
      return await watchOnce(p, apiKey);
    } finally {
      await lockClient.query("SELECT pg_advisory_unlock($1)", [ALERT_WATCH_LOCK]);
    }
  } finally {
    lockClient.release();
  }
}

async function watchOnce(p: Awaited<ReturnType<typeof pool>>, apiKey: string): Promise<AlertWatchRun> {
  const res = await fetch(LISTING_URL, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20_000), cache: "no-store" });
  if (!res.ok) throw new Error(`NAFDAC listing HTTP ${res.status}`);
  const listing = parseListing(await res.text());

  const held = new Set(seedData.nafdac_alerts.map((a) => a.alert_id));
  const queuedRows = await p.query<{ alert_id: string }>("SELECT alert_id FROM alert_queue");
  for (const r of queuedRows.rows) held.add(r.alert_id);
  const fresh = listing.filter((a) => !held.has(a.alert_id));

  const queued: Array<{ alert_id: string; product: string; model: string; medicine: boolean; category: string }> = [];
  const errors: string[] = [];
  for (const alert of fresh.slice(0, MAX_NEW_PER_RUN)) {
    try {
      const page = await fetch(alert.url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20_000), cache: "no-store" });
      if (!page.ok) throw new Error(`HTTP ${page.status}`);
      const html = await page.text();
      const title = (html.match(/<title>([^<]+)<\/title>/i)?.[1] ?? alert.alert_id).replace(/&#8211;|&#8212;/g, "-").trim();
      const text = pageText(html);
      const { data: read, model } = await extract(text, alert.alert_id, apiKey);
      const { data, dropped } = keepNumbersInNotice(read, text);
      const { normalizedRecord, auditNotes } = await classifyAlertWithLiveGuardrails(
        data,
        alert.url,
        lookupLiveGreenbookRecord
      );
      for (const d of dropped) auditNotes.push(`GUARDRAIL: dropped "${d}", which the model returned but the notice does not contain.`);
      const record: AlertRecord = {
        ...normalizedRecord,
        ...(data.product_category !== "non_product" ? { product_category: data.product_category } : {}),
        source: "nafdac" as const,
      };
      const status = data.product_category === "non_product" ? "not_medicine" : "pending";
      await p.query(
        `INSERT INTO alert_queue (alert_id, title, source_url, status, model, record, audit_notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (alert_id) DO NOTHING`,
        [alert.alert_id, title, alert.url, status, model, JSON.stringify(record), auditNotes]
      );
      queued.push({
        alert_id: alert.alert_id,
        product: data.product_name,
        model,
        medicine: data.is_medicine_alert,
        category: data.product_category,
      });
    } catch (err) {
      errors.push(`${alert.alert_id}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  await p.query("INSERT INTO agent_runs (listed, new_found, queued, errors) VALUES ($1, $2, $3, $4)", [
    listing.length,
    fresh.length,
    queued.map((q) => q.alert_id),
    errors,
  ]);
  return { listed: listing.length, new_found: fresh.length, queued, errors };
}

export async function alertQueueStatus() {
  if (!hasDatabase()) return null;
  const p = await pool();
  const [rows, runs] = await Promise.all([
    p.query<QueuedAlert & { found_at: Date; reviewed_at: Date | null }>(
      "SELECT alert_id, title, source_url, status, model, record, audit_notes, found_at, reviewed_at FROM alert_queue ORDER BY alert_id DESC LIMIT 100"
    ),
    p.query<{ id: string; ran_at: Date; listed: number; new_found: number; queued: string[]; errors: string[] }>(
      "SELECT id, ran_at, listed, new_found, queued, errors FROM agent_runs ORDER BY id DESC LIMIT 10"
    ),
  ]);
  const items: QueuedAlert[] = rows.rows.map((r) => ({
    ...r,
    found_at: new Date(r.found_at).toISOString(),
    reviewed_at: r.reviewed_at ? new Date(r.reviewed_at).toISOString() : null,
  }));
  const runItems: AgentRunRecord[] = runs.rows.map((r) => ({
    id: Number(r.id),
    ran_at: new Date(r.ran_at).toISOString(),
    listed: r.listed,
    new_found: r.new_found,
    queued: r.queued,
    errors: r.errors,
  }));
  return {
    pending: items.filter((i) => i.status === "pending").length,
    approved: items.filter((i) => i.status === "approved").length,
    rejected: items.filter((i) => i.status === "rejected").length,
    not_medicine: items.filter((i) => i.status === "not_medicine").length,
    last_run: runItems[0] ?? null,
    runs: runItems,
    items,
  };
}

export async function reviewAlert(
  alertId: string,
  decision: "approve" | "reject" | "pending",
  overrides?: AlertReviewOverrides
): Promise<boolean> {
  const p = await pool();
  const nextStatus = decision === "approve" ? "approved" : decision === "reject" ? "rejected" : "pending";
  const existing = await p.query<{ record: AlertRecord }>("SELECT record FROM alert_queue WHERE alert_id = $1", [alertId]);
  const current = existing.rows[0]?.record;
  if (!current) return false;
  const changed = overrides ? Object.keys(overrides).filter((k) => overrides[k as keyof AlertReviewOverrides] !== undefined) : [];
  const edited: AlertRecord = overrides
    ? {
        ...current,
        ...(overrides.product_name !== undefined ? { product_name: overrides.product_name.trim() || current.product_name } : {}),
        ...(overrides.stated_manufacturer !== undefined
          ? { stated_manufacturer: overrides.stated_manufacturer.trim() || current.stated_manufacturer }
          : {}),
        ...(overrides.fabricated_reg_numbers !== undefined
          ? { fabricated_reg_numbers: overrides.fabricated_reg_numbers.map((v) => v.trim()).filter(Boolean) }
          : {}),
        ...(overrides.cloned_reg_numbers !== undefined
          ? { cloned_reg_numbers: overrides.cloned_reg_numbers.map((v) => v.trim()).filter(Boolean) }
          : {}),
        ...(overrides.affected_batches !== undefined
          ? { affected_batches: overrides.affected_batches.map((v) => v.trim()).filter(Boolean) }
          : {}),
      }
    : current;
  const guarded = await guardReviewedNumbers(edited, lookupLiveGreenbookRecord);
  const logLine = `REVIEW ${new Date().toISOString()}: ${nextStatus}${changed.length ? `, edited ${changed.join(", ")}` : ""}`;
  const res = await p.query(
    `UPDATE alert_queue
        SET status = $2, record = $3, reviewed_at = now(), audit_notes = audit_notes || $4::text[]
      WHERE alert_id = $1`,
    [alertId, nextStatus, JSON.stringify(guarded.record), [...guarded.notes, logLine]]
  );
  approvedCache = null;
  return (res.rowCount ?? 0) > 0;
}

let approvedCache: { at: number; alerts: AlertRecord[] } | null = null;
export async function approvedAlerts(): Promise<AlertRecord[]> {
  if (!hasDatabase()) return [];
  if (approvedCache && Date.now() - approvedCache.at < 60_000) return approvedCache.alerts;
  try {
    const p = await db();
    const rows = await p.query<{ record: AlertRecord }>("SELECT record FROM alert_queue WHERE status = 'approved'");
    const held = new Set(seedData.nafdac_alerts.map((a) => a.alert_id));
    const alerts = rows.rows.map((r) => r.record).filter((a) => a && !held.has(a.alert_id));
    approvedCache = { at: Date.now(), alerts };
    return alerts;
  } catch (err) {
    console.error("[alert-watch] approved alerts unavailable", err);
    return approvedCache?.alerts ?? [];
  }
}
