import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { verifyDrugPack } from "../lib/verification-engine";
import { extractPackFromImages } from "../lib/vision-extractor";

// Load .env.local automatically if present
const envPath = resolve(process.cwd(), ".env.local");
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq > 0) {
      const k = trimmed.slice(0, eq).trim();
      const v = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
      if (!process.env[k] && v) process.env[k] = v;
    }
  }
}

interface PackTestCase {
  name: string;
  files: string[];
  expectedVerdicts: string[];
  expectedFindingHint?: string;
}

const CASES: PackTestCase[] = [
  {
    name: "Official NAFDAC Alert 042/2026 (BPPL Artemether/Lumefantrine)",
    files: ["public/demo-packs/alert-042-bppl.jpg"],
    expectedVerdicts: ["STOP_DO_NOT_TAKE"],
    expectedFindingHint: "NAFDAC_ALERT_042/2026",
  },
  {
    name: "Official NAFDAC Alert 023/2026 (Projeanil 2-Side Front+Back)",
    files: [
      "public/demo-packs/alert-023-projeanil-front.jpg",
      "public/demo-packs/alert-023-projeanil-back.jpg",
    ],
    expectedVerdicts: ["STOP_DO_NOT_TAKE"],
    expectedFindingHint: "NAFDAC_ALERT_023/2026",
  },
  {
    name: "Official NAFDAC Alert 036/2026 (Counterfeit Forzigar 10mg)",
    files: ["public/demo-packs/alert-036-forzigar-pack.jpg"],
    expectedVerdicts: ["STOP_DO_NOT_TAKE", "CAUTION_CHECK_FURTHER"],
  },
  {
    name: "Genuine Emzor Paracetamol 500mg (Real Greenbook 04-0411)",
    files: ["public/demo-packs/genuine-emzor-paracetamol.jpg"],
    expectedVerdicts: ["NO_ALERT_VERIFY_MAS"],
    expectedFindingHint: "GREENBOOK_RECORD_MATCHED",
  },
];

async function main() {
  // Step 1: Verify all official pack images exist, are valid JPEGs, and fit Vercel limits
  for (const tc of CASES) {
    let totalBytes = 0;
    for (const rel of tc.files) {
      const abs = resolve(process.cwd(), rel);
      assert.ok(existsSync(abs), `Missing demo pack image: ${rel}`);
      const buf = readFileSync(abs);
      assert.equal(buf[0], 0xff, `${rel} is not a valid JPEG`);
      assert.equal(buf[1], 0xd8, `${rel} is not a valid JPEG`);
      totalBytes += statSync(abs).size;
    }
    assert.ok(totalBytes < 2 * 1024 * 1024, `${tc.name} exceeds 2MB total`);
    console.log(`ASSET OK: ${tc.name} (${Math.round(totalBytes / 1024)} KB across ${tc.files.length} photo(s))`);
  }

  if (!process.env.GEMINI_API_KEY?.trim()) {
    console.log(
      "\nSKIPPED LIVE GEMINI VISION CALLS: GEMINI_API_KEY is not set in .env.local or environment."
    );
    console.log("Add GEMINI_API_KEY to .env.local and re-run `npm run test:vision` to verify live OCR extraction on all 4 official packs.");
    return;
  }

  console.log("\nRunning LIVE Gemini Vision + 5-Layer Engine on all 4 official pack photos...\n");

  for (const tc of CASES) {
    const images = tc.files.map((rel) => ({
      base64: readFileSync(resolve(process.cwd(), rel)).toString("base64"),
      mime_type: "image/jpeg" as const,
    }));

    const start = performance.now();
    const { pack, model_used } = await extractPackFromImages(images);
    const result = verifyDrugPack(pack, { lga: "Ilorin South", reference_date: "2026-12" });
    const ms = Math.round(performance.now() - start);

    console.log(`=== ${tc.name} (${model_used}, ${ms}ms) ===`);
    console.log("  Extracted:", JSON.stringify({
      product_name: pack.product_name,
      nafdac_reg_no: pack.nafdac_reg_no,
      batch_no: pack.batch_no,
      exp_date: pack.exp_date,
      stated_manufacturer: pack.stated_manufacturer,
      low_confidence_fields: pack.low_confidence_fields,
    }));
    console.log("  Verdict:", result.verdict, "| Findings:", result.findings.map((f) => f.code).join(", "));

    assert.ok(
      tc.expectedVerdicts.includes(result.verdict),
      `Expected one of ${tc.expectedVerdicts.join("|")}, got ${result.verdict}`
    );
    if (tc.expectedFindingHint) {
      assert.ok(
        result.findings.some((f) => f.code === tc.expectedFindingHint),
        `Expected finding ${tc.expectedFindingHint}`
      );
    }
  }

  console.log("\nALL 4/4 LIVE OFFICIAL PACK PHOTO VISION TESTS PASSED.");
}

main().catch((err) => {
  console.error("VISION TEST FAILED:", err);
  process.exit(1);
});
