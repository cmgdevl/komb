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
import seedData from "../data/komb-seed-data.json";
import { normalizeRegNo, productTokensOverlap } from "../lib/verification-engine";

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

const IngestedAlertSchema = z.object({
  alert_id: z.string().min(3),
  date_issued: z.string().min(4),
  severity: z.enum(["FALSIFIED", "COUNTERFEIT", "SUBSTANDARD", "RECALL"]),
  product_name: z.string().min(2),
  genuine_target: z.string().nullable(),
  active_ingredient: z.string().min(2),
  mentioned_reg_numbers: z.array(z.string()),
  affected_batches: z.array(z.string()),
  stated_manufacturer: z.string().min(2),
  mimicked_brands: z.array(z.string()),
  red_flags: z.array(z.string()).min(1),
});

type IngestedAlert = z.infer<typeof IngestedAlertSchema>;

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

function parseOfflineFallback(raw: string): IngestedAlert {
  const alertIdMatch = raw.match(/Public\s+Alert\s+No\.?\s*(\d{3}\/\d{4})/i);
  const dateMatch = raw.match(/Released:\s*([A-Za-z]+\s+\d{1,2},\s*\d{4}|\d{4}-\d{2}-\d{2})/i);
  const regMatches = Array.from(
    new Set(
      (raw.match(/\b(?:0[1-9]|1[0-9]|[A-C](?:[1-9]|1[0-9]))-\d{4,6}[A-Z]?\b/gi) || []).map((r) =>
        r.toUpperCase()
      )
    )
  );
  const batchMatch = raw.match(/Batch\s+(?:Number|No\.?)\s*[:\-]?\s*([A-Z0-9-]{3,16})/i);
  const makerMatch = raw.match(/(?:Purported\s+)?Manufacturer\s*[:\-]?\s*([^\n\r]+)/i);
  const productMatch = raw.match(/Product\s+Name\s*[:\-]?\s*([^\n\r]+)/i);
  const ingredientMatch = raw.match(/Active\s+Ingredient\s*[:\-]?\s*([^\n\r]+)/i);

  const severity = /falsified/i.test(raw)
    ? "FALSIFIED"
    : /substandard/i.test(raw)
      ? "SUBSTANDARD"
      : "COUNTERFEIT";

  return {
    alert_id: alertIdMatch?.[1] ?? "UNKNOWN",
    date_issued: dateMatch?.[1] ?? new Date().toISOString().slice(0, 10),
    severity,
    product_name: productMatch?.[1]?.trim() ?? "Unknown Product",
    genuine_target: null,
    active_ingredient: ingredientMatch?.[1]?.trim() ?? productMatch?.[1]?.trim() ?? "Unknown",
    mentioned_reg_numbers: regMatches,
    affected_batches: batchMatch?.[1] ? [batchMatch[1].toUpperCase()] : [],
    stated_manufacturer: makerMatch?.[1]?.trim() ?? "Unknown",
    mimicked_brands: [],
    red_flags: [
      `Parsed from raw NAFDAC notice (${severity})`,
      ...(regMatches.length > 0 ? [`Flagged NRN(s): ${regMatches.join(", ")}`] : []),
    ],
  };
}

/**
 * Deterministic Safety Verification Layer on Loop-1 Output:
 * Automatically splits mentioned NRNs into fabricated vs cloned by cross-checking
 * komb-seed-data.json Greenbook records so genuine owners are NEVER falsely blocked.
 */
function classifyAlertWithGuardrails(extracted: IngestedAlert, sourceUrl: string) {
  const fabricatedRegNumbers: string[] = [];
  const clonedRegNumbers: string[] = [];
  const auditNotes: string[] = [];

  for (const rawNrn of extracted.mentioned_reg_numbers) {
    const nrn = normalizeRegNo(rawNrn);
    if (!nrn) continue;

    const owner = seedData.greenbook_registry.find(
      (g) => normalizeRegNo(g.nafdac_reg_no) === nrn
    );

    if (owner) {
      const sameProduct =
        productTokensOverlap(extracted.product_name, owner.product_name) ||
        productTokensOverlap(extracted.active_ingredient, owner.active_ingredient);

      if (!sameProduct) {
        clonedRegNumbers.push(nrn);
        auditNotes.push(
          `SAFETY GUARDRAIL: ${nrn} belongs to "${owner.product_name}" (${owner.manufacturer}) in verified Greenbook — classified as cloned_reg_numbers so genuine ${owner.product_name} is never falsely blocked.`
        );
      } else {
        auditNotes.push(
          `INFO: ${nrn} matches genuine "${owner.product_name}" — alert will rely on affected_batches (${extracted.affected_batches.join(", ") || "none"}) instead of blocking the entire NRN.`
        );
      }
    } else {
      fabricatedRegNumbers.push(nrn);
      auditNotes.push(
        `NRN ${nrn} not found in local Greenbook — placed in fabricated_reg_numbers (verify manually against greenbook.nafdac.gov.ng before applying).`
      );
    }
  }

  const alreadyExists = seedData.nafdac_alerts.some((a) => a.alert_id === extracted.alert_id);
  if (alreadyExists) {
    auditNotes.push(`DUPLICATE CHECK: Alert ${extracted.alert_id} already exists in data/komb-seed-data.json.`);
  }

  const normalizedRecord = {
    alert_id: extracted.alert_id,
    date_issued: extracted.date_issued,
    severity: extracted.severity,
    product_name: extracted.product_name,
    ...(extracted.genuine_target ? { genuine_target: extracted.genuine_target } : {}),
    active_ingredient: extracted.active_ingredient,
    fabricated_reg_numbers: fabricatedRegNumbers,
    cloned_reg_numbers: clonedRegNumbers,
    affected_batches: extracted.affected_batches,
    stated_manufacturer: extracted.stated_manufacturer,
    mimicked_brands: extracted.mimicked_brands,
    red_flags: extracted.red_flags,
    source_url: sourceUrl,
  };

  return { normalizedRecord, auditNotes, alreadyExists };
}

const SAMPLE_ALERT = `
Public Alert No. 023/2026 - Alert on Counterfeit Brands of Proguanil (Projeanil and Re-Granil Tablet B.P. 100mg) with Fake NAFDAC Registration Number 04-6433 Found in Nigeria
Released: 2026-03-25
Product Name: Projeanil / Re-Granil (Proguanil 100mg)
Active Ingredient: Proguanil
Purported Manufacturer: Apple King Industry PVT / Jamila Export LAB PVT LTD
NAFDAC Registration Number: 04-6433 (belongs to Feroglobin B12 Capsules by Vitabiotics)
Batch Number: BN600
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
