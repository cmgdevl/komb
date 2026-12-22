import { z } from "zod";
import seedData from "@/data/komb-seed-data.json";
import { normalizeRegNo, productTokensOverlap } from "@/lib/verification-engine";

export const IngestedAlertSchema = z.object({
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

export type IngestedAlert = z.infer<typeof IngestedAlertSchema>;

export function parseOfflineFallback(raw: string): IngestedAlert {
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
export function classifyAlertWithGuardrails(extracted: IngestedAlert, sourceUrl: string) {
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
          `SAFETY GUARDRAIL: ${nrn} belongs to "${owner.product_name}" (${owner.manufacturer}) in the ${seedData.nafdac_source_labels.registry}, so it is classified as cloned_reg_numbers and genuine ${owner.product_name} is never falsely blocked.`
        );
      } else {
        auditNotes.push(
          `INFO: ${nrn} matches genuine "${owner.product_name}", so the alert will rely on affected_batches (${extracted.affected_batches.join(", ") || "none"}) instead of blocking the entire NRN.`
        );
      }
    } else {
      fabricatedRegNumbers.push(nrn);
      auditNotes.push(
        `NRN ${nrn} not found in the ${seedData.nafdac_source_labels.registry}, so it is placed in fabricated_reg_numbers (verify manually against greenbook.nafdac.gov.ng before applying).`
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
    source: "nafdac" as const,
  };

  return { normalizedRecord, auditNotes, alreadyExists };
}
