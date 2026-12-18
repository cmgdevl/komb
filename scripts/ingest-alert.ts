import { setDefaultResultOrder } from "node:dns";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { GoogleGenAI } from "@google/genai";

try {
  setDefaultResultOrder("ipv4first");
} catch {
  // ignore
}

// Auto-load .env.local when run via CLI
const localEnvPath = resolve(process.cwd(), ".env.local");
if (existsSync(localEnvPath)) {
  for (const line of readFileSync(localEnvPath, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq > 0) {
      const k = t.slice(0, eq).trim();
      const v = t.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
      if (!process.env[k] && v) process.env[k] = v;
    }
  }
}
import { z } from "zod";
import {
  classifyAlertWithGuardrails,
  IngestedAlertSchema,
  parseOfflineFallback,
  type IngestedAlert,
} from "../lib/alert-ingest";

/**
 * Loop-1 Human-in-the-Loop AI Regulatory Ingestion Agent.
 *
 * Parses raw NAFDAC Public Alert notices (from file, URL, or built-in sample) into
 * Komb's normalized schema, then runs deterministic Greenbook conflict checks to
 * separate FABRICATED NRNs from CLONED NRNs (so legitimate owners are never blocked).
 *
 * Usage:
 *   npm run ingest:alert                         # Built-in Alert 023/2026 demo
 *   npm run ingest:alert -- path/to/alert.txt    # Parse local notice file
 *   npm run ingest:alert -- --url https://...    # Fetch & parse live NAFDAC notice
 *   npm run ingest:alert -- alert.txt --apply    # Append validated entry to seed JSON
 */



const INGEST_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    alert_id: { type: "string" },
    date_issued: { type: "string" },
    severity: {
      type: "string",
      enum: ["FALSIFIED", "COUNTERFEIT", "SUBSTANDARD", "RECALL"],
    },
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
} as const;

async function extractWithGemini(rawText: string): Promise<{ data: IngestedAlert; model: string }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("NO_API_KEY");
  }
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.1-flash-lite";
  const ai = new GoogleGenAI({ apiKey });

  const interaction = await ai.interactions.create({
    model,
    system_instruction:
      "You are a NAFDAC regulatory alert normalizer. Extract exact structured facts from raw NAFDAC Public Alert notices into the JSON schema. Use ISO YYYY-MM-DD for date_issued when possible. Put a brand name in mimicked_brands ONLY when the counterfeit's brand name spelling visually imitates a genuine brand (e.g. Forzigar mimicking Forxiga); leave mimicked_brands empty when an alert is only about a cloned registration number.",
    input: `Normalize this NAFDAC Public Alert notice into JSON:\n\n${rawText.slice(0, 12000)}`,
    generation_config: {
      thinking_level: "low",
      max_output_tokens: 1024,
    },
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: INGEST_JSON_SCHEMA as unknown as Record<string, unknown>,
    },
    store: false,
  });

  const text = (interaction as { output_text?: string }).output_text;
  if (!text) throw new Error("Empty model response");
  const parsed = IngestedAlertSchema.parse(JSON.parse(text));
  return { data: parsed, model };
}

// A fictional notice in the shape of a real NAFDAC public alert (it copies the
// pattern of Alert 023/2026). The product, number and batch are sample data.
const SAMPLE_ALERT = `
Sample Alert SA-02 - Alert on Counterfeit Brands of Proguanil (Proquinel and Re-Quanil Tablet B.P. 100mg) with a Registration Number Belonging to Another Product
Released: 2026-03-25
Product Name: Proquinel / Re-Quanil (Proguanil 100mg)
Active Ingredient: Proguanil
Purported Manufacturer: Sunking Industry PVC
Registration Number: C7-3316 (belongs to Vitaferr B12 Capsules by Telmora Healthcare)
Batch Number: PQ600
`;

async function main() {
  const args = process.argv.slice(2);
  const applyFlag = args.includes("--apply");
  const urlIdx = args.indexOf("--url");

  let rawText = SAMPLE_ALERT;
  let sourceUrl = "https://nafdac.gov.ng/category/recalls-and-alerts/";

  if (urlIdx !== -1 && args[urlIdx + 1]) {
    sourceUrl = args[urlIdx + 1];
    const res = await fetch(sourceUrl);
    if (!res.ok) throw new Error(`Failed to fetch URL (${res.status})`);
    const html = await res.text();
    rawText = html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  } else {
    const fileArg = args.find((a) => !a.startsWith("--"));
    if (fileArg) {
      rawText = readFileSync(fileArg, "utf8");
      sourceUrl = `file://${resolve(fileArg)}`;
    }
  }

  let extracted: IngestedAlert;
  let mode: string;
  try {
    const aiRes = await extractWithGemini(rawText);
    extracted = aiRes.data;
    mode = `ai_agent (${aiRes.model})`;
  } catch {
    extracted = parseOfflineFallback(rawText);
    mode = "offline_heuristic_fallback (set GEMINI_API_KEY for full AI extraction)";
  }

  const { normalizedRecord, auditNotes, alreadyExists } = classifyAlertWithGuardrails(
    extracted,
    sourceUrl
  );

  console.log(
    JSON.stringify(
      {
        ingestion_mode: mode,
        audit_notes: auditNotes,
        normalized_alert: normalizedRecord,
      },
      null,
      2
    )
  );

  if (applyFlag) {
    if (alreadyExists) {
      console.error(`\nSkipped --apply: Alert ${normalizedRecord.alert_id} already exists.`);
      process.exit(1);
    }
    const seedPath = resolve(process.cwd(), "data/komb-seed-data.json");
    const current = JSON.parse(readFileSync(seedPath, "utf8"));
    current.nafdac_alerts.unshift(normalizedRecord);
    writeFileSync(seedPath, `${JSON.stringify(current, null, 2)}\n`, "utf8");
    console.log(`\nApplied Alert ${normalizedRecord.alert_id} to data/komb-seed-data.json.`);
  }
}

main().catch((err) => {
  console.error("Loop-1 ingestion failed:", err);
  process.exit(1);
});
