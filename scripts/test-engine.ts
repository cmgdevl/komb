import assert from "node:assert/strict";
import {
  checkAndRecordRadarSighting,
  resetLocalRadarStore,
} from "../lib/radar-store";
import { classifyAlertWithGuardrails, parseOfflineFallback } from "../lib/alert-ingest";
import { checkVisionBudget, resetLocalRateLimit } from "../lib/rate-limit";
import { getFixtureById } from "../lib/seed-store";
import {
  isValidNafdacSyntax,
  parseExpiryYearMonth,
  verifyDrugPack,
} from "../lib/verification-engine";

async function runTests() {
  let passed = 0;

  // 1. Alert 042/2026 fabricated NRN fake antimalarial
  const f1 = getFixtureById("alert_042")!;
  const r1 = verifyDrugPack(f1.pack, { lga: "Ilorin South", reference_date: "2026-12" });
  assert.equal(r1.verdict, "STOP_DO_NOT_TAKE");
  assert.ok(r1.findings.some((f) => f.code === "NAFDAC_ALERT_042/2026"));
  assert.equal(r1.next_actions.nafdac_report_packet?.email_to, "sf.alert@nafdac.gov.ng");
  passed++;

  // 2. Real Alert 023/2026 + Cloned Feroglobin B12 Reg No 04-6433 on Projeanil
  const f2 = getFixtureById("cloned_04_6433")!;
  const r2 = verifyDrugPack(f2.pack, { lga: "Ilorin South", reference_date: "2026-12" });
  assert.equal(r2.verdict, "STOP_DO_NOT_TAKE");
  assert.ok(r2.findings.some((f) => f.code === "NAFDAC_ALERT_023/2026"));
  assert.ok(r2.findings.some((f) => f.code === "CLONED_GREENBOOK_REG_NO"));
  passed++;

  // 3. CRITICAL REGRESSION FIX: Genuine Feroglobin B12 (true owner of 04-6433) MUST NOT be flagged!
  const f3 = getFixtureById("genuine_feroglobin")!;
  const r3 = verifyDrugPack(f3.pack, { lga: "Ilorin South", reference_date: "2026-12" });
  assert.equal(r3.verdict, "NO_ALERT_VERIFY_MAS");
  assert.ok(!r3.findings.some((f) => f.code === "NAFDAC_ALERT_023/2026"));
  assert.ok(r3.findings.some((f) => f.code === "GREENBOOK_RECORD_MATCHED"));
  passed++;

  // 4. Genuine Augmentin 625mg (04-1928) with NON-AC3N batch MUST NOT falsely trigger Alert 024/2026
  const r4 = verifyDrugPack(
    {
      is_medicine_pack: true,
      image_quality: "good",
      nrn_panel_visible: true,
      manufacturer_panel_visible: true,
      is_small_blister_or_vial: false,
      product_name: "Augmentin 625mg Tablets",
      active_ingredient: "Amoxicillin/Clavulanic Acid",
      strength: "625mg",
      nafdac_reg_no: "04-1928",
      batch_no: "GK9921",
      mfg_date: "2026-01",
      exp_date: "2028-01",
      stated_manufacturer: "GlaxoSmithKline",
      has_physical_factory_address: true,
      has_mas_scratch_panel: true,
      mas_vendor_hint: "Sproxil",
      unreadable_fields: [],
      low_confidence_fields: [],
    },
    { lga: "Ilorin South", reference_date: "2026-12" }
  );
  assert.equal(r4.verdict, "NO_ALERT_VERIFY_MAS");
  assert.ok(r4.findings.some((f) => f.code === "GREENBOOK_RECORD_MATCHED"));
  passed++;

  // 5. Real Counterfeit Augmentin 625mg Batch AC3N MUST trigger Alert 024/2026
  const r5 = verifyDrugPack(
    {
      is_medicine_pack: true,
      image_quality: "good",
      nrn_panel_visible: true,
      manufacturer_panel_visible: true,
      is_small_blister_or_vial: false,
      product_name: "Augmentin 625mg Tablets",
      active_ingredient: "Amoxicillin/Clavulanic Acid",
      strength: "625mg",
      nafdac_reg_no: "04-1928",
      batch_no: "AC3N",
      mfg_date: "2025-02",
      exp_date: "2027-02",
      stated_manufacturer: "GlaxoSmithKline",
      has_physical_factory_address: true,
      has_mas_scratch_panel: false,
      mas_vendor_hint: null,
      unreadable_fields: [],
      low_confidence_fields: [],
    },
    { lga: "Ilorin West", reference_date: "2026-12" }
  );
  assert.equal(r5.verdict, "STOP_DO_NOT_TAKE");
  assert.ok(r5.findings.some((f) => f.code === "NAFDAC_ALERT_024/2026"));
  passed++;

  // 6. CRITICAL REGRESSION FIX: "Bliss Pharma Ltd" & "Fidson Healthcare Limited" MUST NOT falsely hit blacklist!
  for (const safeMaker of ["Bliss Pharma Ltd", "Fidson Healthcare Limited", "Emzor Pharmaceutical Ltd"]) {
    const rSafe = verifyDrugPack(
      {
        is_medicine_pack: true,
        image_quality: "good",
        nrn_panel_visible: true,
        manufacturer_panel_visible: true,
        is_small_blister_or_vial: false,
        product_name: "Verified Generic Vitamin C",
        active_ingredient: "Ascorbic Acid",
        strength: "100mg",
        nafdac_reg_no: "04-4053",
        batch_no: "VC-100",
        mfg_date: "2026-01",
        exp_date: "2028-01",
        stated_manufacturer: safeMaker,
        has_physical_factory_address: true,
        has_mas_scratch_panel: true,
        mas_vendor_hint: null,
        unreadable_fields: [],
      low_confidence_fields: [],
      },
      { lga: "Offa", reference_date: "2026-12" }
    );
    assert.equal(rSafe.verdict, "NO_ALERT_VERIFY_MAS", `${safeMaker} should NOT be blacklisted`);
    assert.ok(!rSafe.findings.some((f) => f.code === "BLACKLISTED_MANUFACTURER"));
  }
  passed++;

  // 7. Blacklisted local marketer "Mofus Nig. Ltd" (Ayrtons Saunders UK) MUST trigger STOP
  const r7 = verifyDrugPack(
    {
      is_medicine_pack: true,
      image_quality: "good",
      nrn_panel_visible: true,
      manufacturer_panel_visible: true,
      is_small_blister_or_vial: false,
      product_name: "Imported Cough Mixture",
      active_ingredient: "Diphenhydramine",
      strength: null,
      nafdac_reg_no: "A4-7777",
      batch_no: "MOF-1",
      mfg_date: "2026-01",
      exp_date: "2027-12",
      stated_manufacturer: "Mofus Nig. Ltd",
      has_physical_factory_address: true,
      has_mas_scratch_panel: false,
      mas_vendor_hint: null,
      unreadable_fields: [],
      low_confidence_fields: [],
    },
    { lga: "Ilorin South", reference_date: "2026-12" }
  );
  assert.equal(r7.verdict, "STOP_DO_NOT_TAKE");
  assert.ok(r7.findings.some((f) => f.code === "BLACKLISTED_MANUFACTURER"));
  passed++;

  // 8. Real Greenbook NRN A11-0947 (Emzor Paracetamol Dispersible) & 04-9927 (Lonart DS)
  assert.equal(isValidNafdacSyntax("A11-0947"), true);
  assert.equal(isValidNafdacSyntax("04-9927"), true);
  const fLonart = getFixtureById("clean_lonart_mas")!;
  const r8 = verifyDrugPack(fLonart.pack, { lga: "Ilorin South", reference_date: "2026-12" });
  assert.equal(r8.verdict, "NO_ALERT_VERIFY_MAS");
  assert.equal(r8.next_actions.mas_sms_route?.shortcode, "38353");
  assert.ok(r8.findings.some((f) => f.code === "GREENBOOK_RECORD_MATCHED"));
  assert.ok(!/100%|guaranteed safe/i.test(r8.headline));
  passed++;

  // 9. Front-only photo (nrn_panel_visible: false) MUST prompt for back/side photo, NOT scream HIGH RISK
  const r9 = verifyDrugPack(
    {
      is_medicine_pack: true,
      image_quality: "good",
      nrn_panel_visible: false,
      manufacturer_panel_visible: false,
      is_small_blister_or_vial: false,
      product_name: "Emzor Paracetamol 500mg",
      active_ingredient: "Paracetamol",
      strength: "500mg",
      nafdac_reg_no: null,
      batch_no: null,
      mfg_date: null,
      exp_date: null,
      stated_manufacturer: "Emzor Pharmaceutical Industries Ltd",
      has_physical_factory_address: null,
      has_mas_scratch_panel: null,
      mas_vendor_hint: null,
      unreadable_fields: ["nafdac_reg_no", "batch_no", "exp_date"],
      low_confidence_fields: [],
    },
    { lga: "Ilorin South", reference_date: "2026-12" }
  );
  assert.equal(r9.verdict, "INCOMPLETE_PHOTO");
  assert.ok(r9.findings.some((f) => f.code === "NRN_PANEL_NOT_VISIBLE"));
  passed++;

  // 10. Real Nigerian expiry formats (AUG 2025, 08/25, 2025.08, 31/08/2025)
  assert.equal(parseExpiryYearMonth("AUG 2025"), "2025-08");
  assert.equal(parseExpiryYearMonth("08/25"), "2025-08");
  assert.equal(parseExpiryYearMonth("2025.08"), "2025-08");
  assert.equal(parseExpiryYearMonth("31/08/2025"), "2025-08");
  const r10 = verifyDrugPack(
    { ...fLonart.pack, exp_date: "AUG 2025" },
    { lga: "Ilorin East", reference_date: "2026-12" }
  );
  assert.equal(r10.verdict, "STOP_DO_NOT_TAKE");
  assert.ok(r10.findings.some((f) => f.code === "EXPIRED_PRODUCT"));
  passed++;

  // 11. Deterministic lookalike brand check (Forzigar mimicking Forxiga, zero LLM typo field)
  const r11 = verifyDrugPack(
    {
      is_medicine_pack: true,
      image_quality: "good",
      nrn_panel_visible: true,
      manufacturer_panel_visible: true,
      is_small_blister_or_vial: false,
      product_name: "Forzigar 10mg",
      active_ingredient: "Dapagliflozin",
      strength: "10mg",
      nafdac_reg_no: "A4-9999",
      batch_no: "NEW-999",
      mfg_date: "2026-01",
      exp_date: "2028-01",
      stated_manufacturer: "Unknown Maker",
      has_physical_factory_address: true,
      has_mas_scratch_panel: false,
      mas_vendor_hint: null,
      unreadable_fields: [],
      low_confidence_fields: [],
    },
    { lga: "Ilorin West", reference_date: "2026-12" }
  );
  assert.equal(r11.verdict, "CAUTION_CHECK_FURTHER");
  assert.ok(r11.findings.some((f) => f.code === "LOOKALIKE_BRAND_NAME"));
  passed++;

  // 12. Real Shared LGA Radar: 1 device x3 MUST stay 1/3 (deduped); 3 unique devices -> CLUSTER ACTIVE!
  resetLocalRadarStore();
  const s1 = await checkAndRecordRadarSighting({
    lga: "Ilorin South",
    ward: "Tanke",
    productName: "Unlabeled Amoxicillin 500mg",
    activeIngredient: "Amoxicillin",
    batchNo: "KW-8821",
    hasAnomaly: true,
    deviceId: "phone-alpha",
  });
  assert.equal(s1.unique_sightings_48h, 1);
  assert.equal(s1.cluster_active, false);

  const s1Dup = await checkAndRecordRadarSighting({
    lga: "Ilorin South",
    ward: "Tanke",
    productName: "Unlabeled Amoxicillin 500mg",
    activeIngredient: "Amoxicillin",
    batchNo: "KW-8821",
    hasAnomaly: true,
    deviceId: "phone-alpha",
  });
  assert.equal(s1Dup.unique_sightings_48h, 1);
  assert.equal(s1Dup.duplicate_suppressed, true);
  assert.equal(s1Dup.cluster_active, false);

  await checkAndRecordRadarSighting({
    lga: "Ilorin South",
    ward: "Fate Road",
    productName: "Unlabeled Amoxicillin 500mg",
    activeIngredient: "Amoxicillin",
    batchNo: "KW-8821",
    hasAnomaly: true,
    deviceId: "phone-beta",
  });
  const s3 = await checkAndRecordRadarSighting({
    lga: "Ilorin South",
    ward: "Challenge",
    productName: "Unlabeled Amoxicillin 500mg",
    activeIngredient: "Amoxicillin",
    batchNo: "KW-8821",
    hasAnomaly: true,
    deviceId: "phone-gamma",
  });
  assert.equal(s3.unique_sightings_48h, 3);
  assert.equal(s3.cluster_active, true);

  const r12 = verifyDrugPack(getFixtureById("radar_suspect_batch")!.pack, {
    lga: "Ilorin South",
    reference_date: "2026-12",
    radar_summary: s3,
  });
  assert.equal(r12.verdict, "CAUTION_CHECK_FURTHER");
  assert.ok(r12.findings.some((f) => f.code === "LOCAL_OUTBREAK_CLUSTER"));
  resetLocalRadarStore();
  passed++;

  // 13. A Greenbook match with no readable manufacturer must not claim the manufacturer matched
  const r13 = verifyDrugPack(
    { ...getFixtureById("clean_lonart_mas")!.pack, stated_manufacturer: null },
    { lga: "Ilorin South", reference_date: "2026-12" }
  );
  assert.equal(r13.verdict, "NO_ALERT_VERIFY_MAS");
  assert.ok(!r13.next_step_summary.includes("manufacturer all match"));
  assert.ok(r13.next_step_summary.includes("Greenlife") || r13.next_step_summary.includes("Bliss GVS"));
  const gb13 = r13.findings.find((f) => f.code === "GREENBOOK_RECORD_MATCHED");
  assert.ok(gb13 && !gb13.detail.startsWith("Confirmed"));
  passed++;

  // 14. NITIN Lifesciences is blacklisted in its own right, not as ACME's marketer
  const nitin = verifyDrugPack(
    { ...getFixtureById("clean_lonart_mas")!.pack, stated_manufacturer: "Nitin Lifesciences Ltd, India" },
    { lga: "Ilorin South", reference_date: "2026-12" }
  );
  const nitinHit = nitin.findings.find((f) => f.code === "BLACKLISTED_MANUFACTURER");
  assert.ok(nitinHit);
  assert.ok(!nitinHit.detail.includes("ACME"));
  passed++;

  // 15. A past expiry read with low confidence asks for a check instead of a hard STOP
  const blurryExpired = {
    ...getFixtureById("clean_lonart_mas")!.pack,
    exp_date: "2025-06",
    low_confidence_fields: ["exp_date"],
  };
  const r15 = verifyDrugPack(blurryExpired, { lga: "Ilorin South", reference_date: "2026-12" });
  assert.equal(r15.verdict, "CAUTION_CHECK_FURTHER");
  assert.ok(r15.findings.some((f) => f.code === "EXPIRY_POSSIBLY_PASSED"));
  assert.ok(!r15.findings.some((f) => f.code === "EXPIRED_PRODUCT"));
  const r15Clear = verifyDrugPack(
    { ...blurryExpired, low_confidence_fields: [] },
    { lga: "Ilorin South", reference_date: "2026-12" }
  );
  assert.equal(r15Clear.verdict, "STOP_DO_NOT_TAKE");
  passed++;

  // 16. Rotating device ids from one IP cannot get past the per-IP vision budget
  resetLocalRateLimit();
  const t0 = 1_800_000_000_000;
  const decisions = [];
  for (let i = 0; i < 5; i++) {
    decisions.push(
      await checkVisionBudget({
        ip: "203.0.113.7",
        deviceKey: `dev:rotated-${i}`,
        nowMs: t0 + i,
        perDeviceLimit: 20,
        perIpLimit: 3,
      })
    );
  }
  assert.deepEqual(decisions.map((d) => d.allowed), [true, true, true, false, false]);
  const otherIp = await checkVisionBudget({
    ip: "198.51.100.9",
    deviceKey: "dev:rotated-0",
    nowMs: t0 + 10,
    perDeviceLimit: 20,
    perIpLimit: 3,
  });
  assert.equal(otherIp.allowed, true);
  resetLocalRateLimit();
  passed++;

  // 17. Loop-1 guardrail: a stolen real NRN is cloned, an unknown NRN is fabricated,
  //     and an alert about the genuine product itself blocks neither
  const notice = (product: string, ingredient: string, nrn: string, batch: string) =>
    [
      "Public Alert No. 099/2026 - test notice",
      "Released: 2026-12-01",
      `Product Name: ${product}`,
      `Active Ingredient: ${ingredient}`,
      "Purported Manufacturer: Example Exports PVT LTD",
      `NAFDAC Registration Number: ${nrn}`,
      `Batch Number: ${batch}`,
    ].join("\n");
  const src = "file://test";
  const cloned = classifyAlertWithGuardrails(
    parseOfflineFallback(notice("Projeanil (Proguanil 100mg)", "Proguanil", "04-6433", "BN600")),
    src
  ).normalizedRecord;
  assert.deepEqual(cloned.cloned_reg_numbers, ["04-6433"]);
  assert.deepEqual(cloned.fabricated_reg_numbers, []);
  assert.deepEqual(cloned.affected_batches, ["BN600"]);
  const fabricated = classifyAlertWithGuardrails(
    parseOfflineFallback(notice("BPPL Artemether/Lumefantrine", "Artemether/Lumefantrine", "02-3457", "BP5203")),
    src
  ).normalizedRecord;
  assert.deepEqual(fabricated.fabricated_reg_numbers, ["02-3457"]);
  assert.deepEqual(fabricated.cloned_reg_numbers, []);
  const genuineTarget = classifyAlertWithGuardrails(
    parseOfflineFallback(notice("Augmentin 625mg Tablets", "Amoxicillin/Clavulanic Acid", "04-1928", "AC3N")),
    src
  ).normalizedRecord;
  assert.deepEqual(genuineTarget.fabricated_reg_numbers, []);
  assert.deepEqual(genuineTarget.cloned_reg_numbers, []);
  assert.deepEqual(genuineTarget.affected_batches, ["AC3N"]);
  passed++;

  // 18. A green result needs a confident read: an unsure NRN, name, batch or
  // maker turns "no warning" into CAUTION, and a typed correction clears it
  const lonart = getFixtureById("clean_lonart_mas")!.pack;
  assert.equal(verifyDrugPack(lonart, { lga: "Ilorin South" }).verdict, "NO_ALERT_VERIFY_MAS");
  for (const field of ["product_name", "nafdac_reg_no", "batch_no", "stated_manufacturer"]) {
    const r18 = verifyDrugPack({ ...lonart, low_confidence_fields: [field] }, { lga: "Ilorin South" });
    assert.equal(r18.verdict, "CAUTION_CHECK_FURTHER", field);
    assert.ok(r18.findings.some((f) => f.code === "UNCLEAR_READ"), field);
  }
  const unsureDateOnly = verifyDrugPack({ ...lonart, low_confidence_fields: ["mfg_date"] }, { lga: "Ilorin South" });
  assert.equal(unsureDateOnly.verdict, "NO_ALERT_VERIFY_MAS");
  passed++;

  // 19. Misreads of a counterfeit's own name are still caught (the blurry
  // Forzigar photo can come back "orzigar", 3 edits from Forxiga), while
  // genuine products sharing the generic name are not flagged
  const lookalike = (name: string) =>
    verifyDrugPack(
      { ...lonart, product_name: name, nafdac_reg_no: null, stated_manufacturer: null, low_confidence_fields: [] },
      { lga: "Ilorin South" }
    ).findings.some((f) => f.code === "LOOKALIKE_BRAND_NAME");
  for (const fake of ["orzigar 10 mg", "Forzigar", "foziga", "Projeanil 100mg"]) {
    assert.ok(lookalike(fake), fake);
  }
  for (const genuine of ["Forxiga 10mg", "Paludrine Proguanil 100mg", "Augmentin 625mg", "Coartem 80/480"]) {
    assert.ok(!lookalike(genuine), genuine);
  }
  passed++;

  console.log(`engine: ${passed} passed`);
}

runTests().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
