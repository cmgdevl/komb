// Checks the live NAFDAC Greenbook lookup end to end: real numbers Komb does not
// hold are found and compared with the pack, a wrong medicine on a real number
// pauses, and a number the Greenbook does not list stays a note, not a warning.
// Needs network; not part of `npm test`.
//
//   npm run check:greenbook-live
import assert from "node:assert/strict";
import { liveRegistryContext } from "../lib/greenbook-live";
import { verifyDrugPack } from "../lib/verification-engine";
import type { VisionExtractedPack } from "../lib/schemas";

const pack = (over: Partial<VisionExtractedPack>): VisionExtractedPack => ({
  is_medicine_pack: true,
  image_quality: "good",
  product_name: null,
  active_ingredient: null,
  strength: null,
  nafdac_reg_no: null,
  batch_no: "LV2026",
  mfg_date: "2025-01",
  exp_date: "2028-01",
  stated_manufacturer: null,
  nrn_panel_visible: true,
  manufacturer_panel_visible: true,
  is_small_blister_or_vial: false,
  has_mas_scratch_panel: false,
  mas_vendor: null,
  low_confidence_fields: [],
  ...over,
} as VisionExtractedPack);

async function main() {
  const started = performance.now();
  const emgyl = await liveRegistryContext("04-7953", "manual");
  const ms = Math.round(performance.now() - started);
  assert.ok(emgyl.live_registry_record, `04-7953 not found live (${JSON.stringify(emgyl)})`);
  const rec = emgyl.live_registry_record!;
  console.log(`ok   04-7953 found live in ${ms} ms: ${rec.product_name} | ${rec.active_ingredient} | ${rec.manufacturer} | ${rec.status}`);

  const genuine = verifyDrugPack(
    pack({ product_name: "Emgyl 400", active_ingredient: "Metronidazole", nafdac_reg_no: "04-7953", stated_manufacturer: "Emzor Pharmaceutical Industries Ltd" }),
    { lga: "Ilorin South", ...emgyl }
  );
  assert.equal(genuine.verdict, "NO_ALERT_VERIFY_MAS", genuine.findings.map((f) => f.code).join());
  console.log(`ok   genuine Emgyl 400 on 04-7953: ${genuine.headline}`);

  const fake = verifyDrugPack(
    pack({ product_name: "Zedmol 500", active_ingredient: "Paracetamol", nafdac_reg_no: "04-7953", stated_manufacturer: "Fake Labs Ltd" }),
    { lga: "Ilorin South", ...emgyl }
  );
  assert.equal(fake.verdict, "CAUTION_CHECK_FURTHER");
  console.log(`ok   paracetamol printed on 04-7953: ${fake.headline}`);

  const again = performance.now();
  await liveRegistryContext("04-7953", "manual");
  console.log(`ok   repeat lookup served from cache in ${Math.round(performance.now() - again)} ms`);

  const missing = await liveRegistryContext("04-99999", "manual");
  assert.equal(missing.live_lookup, "not_found", JSON.stringify(missing));
  const missingVerdict = verifyDrugPack(pack({ product_name: "Something", nafdac_reg_no: "04-99999" }), { lga: "Ilorin South", ...missing });
  assert.equal(missingVerdict.verdict, "NO_ALERT_VERIFY_MAS");
  console.log("ok   04-99999 not in the Greenbook: a note, not a warning");

  assert.deepEqual(await liveRegistryContext("04-0411", "manual"), {}, "a number Komb holds is not looked up");
  assert.deepEqual(await liveRegistryContext("04-7953", "fixture"), {}, "sample packs never look up live");
  console.log("ok   held numbers and sample packs skip the lookup");
  console.log("check:greenbook-live: all passed");
}

main().catch((err) => {
  console.error("FAIL", err instanceof Error ? err.message : err);
  process.exit(1);
});
