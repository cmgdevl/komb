import assert from "node:assert/strict";
import {
  checkAndRecordRadarSighting,
  resetLocalRadarStore,
} from "../lib/radar-store";
import { classifyAlertWithGuardrails, parseOfflineFallback } from "../lib/alert-ingest";
import { checkVisionBudget, resetLocalRateLimit } from "../lib/rate-limit";
import seedData from "../data/komb-seed-data.json";
import { getFixtureById } from "../lib/seed-store";
import {
  isValidNafdacSyntax,
  parseExpiryYearMonth,
  verifyDrugPack,
} from "../lib/verification-engine";

async function runTests() {
  let passed = 0;

  // 1. Alert SA-01 fabricated NRN fake antimalarial
  const f1 = getFixtureById("alert_sa01")!;
  const r1 = verifyDrugPack(f1.pack, { lga: "Ilorin South", reference_date: "2026-12" });
  assert.equal(r1.verdict, "STOP_DO_NOT_TAKE");
  assert.ok(r1.findings.some((f) => f.code === "NAFDAC_ALERT_SA-01"));
  assert.equal(r1.next_actions.nafdac_report_packet?.email_to, "sf.alert@nafdac.gov.ng");
  passed++;

  // 2. Real Alert SA-02 + Cloned Vitaferr B12 Reg No C7-3316 on Proquinel
  const f2 = getFixtureById("cloned_c7_3316")!;
  const r2 = verifyDrugPack(f2.pack, { lga: "Ilorin South", reference_date: "2026-12" });
  assert.equal(r2.verdict, "STOP_DO_NOT_TAKE");
  assert.ok(r2.findings.some((f) => f.code === "NAFDAC_ALERT_SA-02"));
  assert.ok(r2.findings.some((f) => f.code === "CLONED_GREENBOOK_REG_NO"));
  passed++;

  // 3. CRITICAL REGRESSION FIX: Genuine Vitaferr B12 (true owner of C7-3316) MUST NOT be flagged!
  const f3 = getFixtureById("genuine_vitaferr")!;
  const r3 = verifyDrugPack(f3.pack, { lga: "Ilorin South", reference_date: "2026-12" });
  assert.equal(r3.verdict, "NO_ALERT_VERIFY_MAS");
  assert.ok(!r3.findings.some((f) => f.code === "NAFDAC_ALERT_SA-02"));
  assert.ok(r3.findings.some((f) => f.code === "GREENBOOK_RECORD_MATCHED"));
  passed++;

  // 4. Genuine Amoxiclan 625mg (C7-5630) with NON-OK3N batch MUST NOT falsely trigger Alert SA-03
  const r4 = verifyDrugPack(
    {
      is_medicine_pack: true,
      image_quality: "good",
      nrn_panel_visible: true,
      manufacturer_panel_visible: true,
      is_small_blister_or_vial: false,
      product_name: "Amoxiclan 625mg Tablets",
      active_ingredient: "Amoxicillin/Clavulanic Acid",
      strength: "625mg",
      nafdac_reg_no: "C7-5630",
      batch_no: "GK9921",
      mfg_date: "2026-01",
      exp_date: "2028-01",
      stated_manufacturer: "Ourika Laboratories Ltd",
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

  // 5. Real Counterfeit Amoxiclan 625mg Batch OK3N MUST trigger Alert SA-03
  const r5 = verifyDrugPack(
    {
      is_medicine_pack: true,
      image_quality: "good",
      nrn_panel_visible: true,
      manufacturer_panel_visible: true,
      is_small_blister_or_vial: false,
      product_name: "Amoxiclan 625mg Tablets",
      active_ingredient: "Amoxicillin/Clavulanic Acid",
      strength: "625mg",
      nafdac_reg_no: "C7-5630",
      batch_no: "OK3N",
      mfg_date: "2025-02",
      exp_date: "2027-02",
      stated_manufacturer: "Ourika Laboratories Ltd",
      has_physical_factory_address: true,
      has_mas_scratch_panel: false,
      mas_vendor_hint: null,
      unreadable_fields: [],
      low_confidence_fields: [],
    },
    { lga: "Ilorin West", reference_date: "2026-12" }
  );
  assert.equal(r5.verdict, "STOP_DO_NOT_TAKE");
  assert.ok(r5.findings.some((f) => f.code === "NAFDAC_ALERT_SA-03"));
  passed++;

  // 6. CRITICAL REGRESSION FIX: "Bliss Pharma Ltd" & "Fidson Healthcare Limited" MUST NOT falsely hit blacklist!
  for (const safeMaker of ["Bliss Pharma Ltd", "Fidson Healthcare Limited", "Kovira Pharmaceutical Ltd"]) {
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

  // 7. Blacklisted local marketer "Dafus Nig. Ltd" (Crestwood Saunders UK) MUST trigger STOP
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
      stated_manufacturer: "Dafus Nig. Ltd",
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

  // 8. Real Greenbook NRN A11-7083 (Kovipara Dispersible) & C7-4520 (Lumetra DS)
  assert.equal(isValidNafdacSyntax("A11-7083"), true);
  assert.equal(isValidNafdacSyntax("C7-4520"), true);
  const fLumetra = getFixtureById("clean_lumetra_mas")!;
  const r8 = verifyDrugPack(fLumetra.pack, { lga: "Ilorin South", reference_date: "2026-12" });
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
      product_name: "Kovipara 500mg",
      active_ingredient: "Paracetamol",
      strength: "500mg",
      nafdac_reg_no: null,
      batch_no: null,
      mfg_date: null,
      exp_date: null,
      stated_manufacturer: "Kovira Pharmaceuticals Ltd",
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
    { ...fLumetra.pack, exp_date: "AUG 2025" },
    { lga: "Ilorin East", reference_date: "2026-12" }
  );
  assert.equal(r10.verdict, "STOP_DO_NOT_TAKE");
  assert.ok(r10.findings.some((f) => f.code === "EXPIRED_PRODUCT"));
  passed++;

  // 11. Deterministic lookalike brand check (Glucorax mimicking Glucora, zero LLM typo field)
  const r11 = verifyDrugPack(
    {
      is_medicine_pack: true,
      image_quality: "good",
      nrn_panel_visible: true,
      manufacturer_panel_visible: true,
      is_small_blister_or_vial: false,
      product_name: "Glucorax 10mg",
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
    { ...getFixtureById("clean_lumetra_mas")!.pack, stated_manufacturer: null },
    { lga: "Ilorin South", reference_date: "2026-12" }
  );
  assert.equal(r13.verdict, "NO_ALERT_VERIFY_MAS");
  assert.ok(!r13.next_step_summary.includes("manufacturer all match"));
  assert.ok(r13.next_step_summary.includes("Ilemed Laboratories Ltd"));
  const gb13 = r13.findings.find((f) => f.code === "GREENBOOK_RECORD_MATCHED");
  assert.ok(gb13 && !gb13.detail.startsWith("Confirmed"));
  passed++;

  // 14. Nitara Lifesciences is blacklisted in its own right, not as Arkon's marketer
  const nitin = verifyDrugPack(
    { ...getFixtureById("clean_lumetra_mas")!.pack, stated_manufacturer: "Nitara Lifesciences Ltd, India" },
    { lga: "Ilorin South", reference_date: "2026-12" }
  );
  const nitinHit = nitin.findings.find((f) => f.code === "BLACKLISTED_MANUFACTURER");
  assert.ok(nitinHit);
  assert.ok(!nitinHit.detail.includes("Arkon"));
  passed++;

  // 15. A past expiry read with low confidence asks for a check instead of a hard STOP
  const blurryExpired = {
    ...getFixtureById("clean_lumetra_mas")!.pack,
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
    parseOfflineFallback(notice("Proquinel (Proguanil 100mg)", "Proguanil", "C7-3316", "PQ600")),
    src
  ).normalizedRecord;
  assert.deepEqual(cloned.cloned_reg_numbers, ["C7-3316"]);
  assert.deepEqual(cloned.fabricated_reg_numbers, []);
  assert.deepEqual(cloned.affected_batches, ["PQ600"]);
  const fabricated = classifyAlertWithGuardrails(
    parseOfflineFallback(notice("Rendamal Artemether/Lumefantrine", "Artemether/Lumefantrine", "02-9175", "RD5203")),
    src
  ).normalizedRecord;
  assert.deepEqual(fabricated.fabricated_reg_numbers, ["02-9175"]);
  assert.deepEqual(fabricated.cloned_reg_numbers, []);
  const genuineTarget = classifyAlertWithGuardrails(
    parseOfflineFallback(notice("Amoxiclan 625mg Tablets", "Amoxicillin/Clavulanic Acid", "C7-5630", "OK3N")),
    src
  ).normalizedRecord;
  assert.deepEqual(genuineTarget.fabricated_reg_numbers, []);
  assert.deepEqual(genuineTarget.cloned_reg_numbers, []);
  assert.deepEqual(genuineTarget.affected_batches, ["OK3N"]);
  passed++;

  // 18. A green result needs a confident read: an unsure NRN, name, batch or
  // maker turns "no warning" into CAUTION, and a typed correction clears it
  const lonart = getFixtureById("clean_lumetra_mas")!.pack;
  assert.equal(verifyDrugPack(lonart, { lga: "Ilorin South" }).verdict, "NO_ALERT_VERIFY_MAS");
  for (const field of ["product_name", "nafdac_reg_no", "batch_no", "stated_manufacturer"]) {
    const r18 = verifyDrugPack({ ...lonart, low_confidence_fields: [field] }, { lga: "Ilorin South" });
    assert.equal(r18.verdict, "CAUTION_CHECK_FURTHER", field);
    assert.ok(r18.findings.some((f) => f.code === "UNCLEAR_READ"), field);
  }
  const unsureDateOnly = verifyDrugPack({ ...lonart, low_confidence_fields: ["mfg_date"] }, { lga: "Ilorin South" });
  assert.equal(unsureDateOnly.verdict, "NO_ALERT_VERIFY_MAS");
  passed++;

  // 19. Misreads of a counterfeit's own name are still caught. A blurry photo
  // can drop faint letters ("ucorax" for Glucorax): 3 edits from the genuine
  // Glucora, beyond the lookalike rule, but 2 from the counterfeit name.
  // Genuine products and generic names (Proguanil) are not flagged.
  const lookalike = (name: string) =>
    verifyDrugPack(
      { ...lonart, product_name: name, nafdac_reg_no: null, stated_manufacturer: null, low_confidence_fields: [] },
      { lga: "Ilorin South" }
    ).findings.some((f) => f.code === "LOOKALIKE_BRAND_NAME");
  for (const fake of ["ucorax 10 mg", "Glucorax", "glukora", "Proquinel 100mg", "Re-Quanil"]) {
    assert.ok(lookalike(fake), fake);
  }
  for (const genuine of ["Glucora 10mg", "Paludrine Proguanil 100mg", "Amoxiclan 625mg", "Lumetra DS Tablets", "Kovipara 500mg"]) {
    assert.ok(!lookalike(genuine), genuine);
  }
  passed++;

  // 20. Sample data never claims to be a NAFDAC record. Every verdict built from
  // the fictional dataset names its source as a sample, each sample alert links
  // to the real alert it copies, and the report packet is marked as a test.
  assert.equal(seedData.sample_data, true);
  for (const a of seedData.nafdac_alerts.filter((x) => x.source === "sample")) {
    assert.match(a.pattern_of ?? "", /^NAFDAC Public Alert \d{3}\/2026$/, a.alert_id);
    assert.ok(a.source_url.startsWith("https://nafdac.gov.ng/"), a.alert_id);
  }
  for (const b of seedData.blacklisted_manufacturers.filter((x) => x.source === "sample")) {
    assert.equal(b.source_url, "", b.manufacturer_name);
  }
  const NAFDAC_CLAIM = /NAFDAC (issued|has|public alert|alert|greenbook|blacklist)|blacklisted by NAFDAC|NAFDAC's/i;
  const sampleRuns = [
    ...seedData.demo_fixtures.map((f) =>
      verifyDrugPack(getFixtureById(f.id)!.pack, { lga: f.default_lga, reference_date: "2026-12", sample_pack: true })
    ),
    verifyDrugPack({ ...lonart, stated_manufacturer: "Crestwood Saunders Ltd" }, { lga: "Ilorin South", reference_date: "2026-12" }),
    verifyDrugPack({ ...lonart, product_name: "Amoxiclan 625mg", nafdac_reg_no: "C7-5630", batch_no: "OK3N", stated_manufacturer: "Ourika Laboratories Ltd" }, { lga: "Ilorin South", reference_date: "2026-12" }),
  ];
  const verdictsSeen = new Set(sampleRuns.map((r) => r.verdict));
  for (const v of ["STOP_DO_NOT_TAKE", "NO_ALERT_VERIFY_MAS", "CAUTION_CHECK_FURTHER"]) assert.ok(verdictsSeen.has(v as never), v);
  for (const r of sampleRuns) {
    const texts = [r.headline, r.next_step_summary, ...r.findings.flatMap((f) => [f.title, f.detail])];
    for (const t of texts) assert.ok(!NAFDAC_CLAIM.test(t), `claims a NAFDAC record: ${t}`);
    const packet = r.next_actions.nafdac_report_packet;
    if (packet) {
      assert.ok(packet.subject.startsWith("[SAMPLE DATA TEST, NOT A REAL REPORT]"), packet.subject);
      assert.ok(packet.body.startsWith("SAMPLE DATA TEST"), packet.body.slice(0, 60));
    }
  }
  passed++;

  // 21. A live read of the genuine sample pack, photographed at an angle, came
  // back with the factory address inside the maker field and was wrongly
  // stopped as a cloned number. The exact read must now clear.
  const tiltedGenuine = verifyDrugPack(
    {
      ...lonart,
      product_name: "Kovipara",
      active_ingredient: "Paracetamol",
      strength: "500mg",
      nafdac_reg_no: "C7-2041",
      batch_no: "KP2611",
      stated_manufacturer: "Kovira Pharmaceuticals Ltd, Plot 7, Kovira Industrial Layout, Ilorin, Kwara State, Nigeria.",
      low_confidence_fields: [],
    },
    { lga: "Ilorin South", reference_date: "2026-12" }
  );
  assert.equal(tiltedGenuine.verdict, "NO_ALERT_VERIFY_MAS", tiltedGenuine.findings.map((f) => f.code).join());
  assert.ok(tiltedGenuine.findings.some((f) => f.code === "GREENBOOK_RECORD_MATCHED"));
  passed++;

  // 22. A stolen number from a same-ingredient competitor: a fake "Zedmol"
  // paracetamol by an unknown maker printing Kovipara's C7-2041. The shared
  // ingredient must not clear it. Misreads of the real brand, a generic name
  // and the registered maker still clear; an unsure name read pauses.
  const sameMolecule = (over: Partial<typeof lonart>) =>
    verifyDrugPack(
      {
        ...lonart,
        product_name: "Zedmol 500mg Tablets",
        active_ingredient: "Paracetamol",
        strength: "500mg",
        nafdac_reg_no: "C7-2041",
        batch_no: "ZD0001",
        stated_manufacturer: "Fake Labs Ltd",
        low_confidence_fields: [],
        ...over,
      },
      { lga: "Ilorin South", reference_date: "2026-12" }
    );
  const zedmol = sameMolecule({});
  assert.equal(zedmol.verdict, "STOP_DO_NOT_TAKE", zedmol.findings.map((f) => f.code).join());
  assert.ok(zedmol.findings.some((f) => f.code === "CLONED_GREENBOOK_REG_NO"));
  const zedmolNoMaker = sameMolecule({ stated_manufacturer: null });
  assert.equal(zedmolNoMaker.verdict, "STOP_DO_NOT_TAKE", "brand mismatch with no maker read");
  const zedmolUnsure = sameMolecule({ low_confidence_fields: ["product_name"] });
  assert.equal(zedmolUnsure.verdict, "CAUTION_CHECK_FURTHER", "unsure name read pauses");
  const misread = sameMolecule({ product_name: "Kovlpara 500mg Tablets", stated_manufacturer: "Kovira Pharmaceuticals Ltd" });
  assert.equal(misread.verdict, "NO_ALERT_VERIFY_MAS", misread.findings.map((f) => f.code).join());
  const misreadNoMaker = sameMolecule({ product_name: "Kovipra", stated_manufacturer: null });
  assert.equal(misreadNoMaker.verdict, "NO_ALERT_VERIFY_MAS", misreadNoMaker.findings.map((f) => f.code).join());
  const generic = sameMolecule({ product_name: "Paracetamol 500mg Tablets", stated_manufacturer: null });
  assert.equal(generic.verdict, "NO_ALERT_VERIFY_MAS", generic.findings.map((f) => f.code).join());
  const ownMaker = sameMolecule({ stated_manufacturer: "Kovira Pharmaceuticals Ltd" });
  assert.notEqual(ownMaker.verdict, "STOP_DO_NOT_TAKE", "registered maker on a renamed pack is not stopped");
  passed++;

  // 23. Real NAFDAC records sit beside the sample ones and are named as NAFDAC's.
  const real = (over: Partial<typeof lonart>, ctx: Partial<Parameters<typeof verifyDrugPack>[1]> = {}) =>
    verifyDrugPack(
      { ...lonart, low_confidence_fields: [], exp_date: "2028-09", ...over },
      { lga: "Ilorin South", reference_date: "2026-12", ...ctx }
    );
  // Alert 042/2026: fabricated number 02-3457 on BPPL artemether/lumefantrine.
  const bppl = real({
    product_name: "BPPL Artemether/Lumefantrine 80mg/480mg",
    active_ingredient: "Artemether/Lumefantrine",
    nafdac_reg_no: "02-3457",
    batch_no: "BP5203",
    stated_manufacturer: "Bandaram Pharma Packteh Ltd",
  });
  assert.equal(bppl.verdict, "STOP_DO_NOT_TAKE");
  const bpplAlert = bppl.findings.find((f) => f.code === "NAFDAC_ALERT_042/2026");
  assert.ok(bpplAlert && bpplAlert.title === "Matched NAFDAC alert 042/2026" && bpplAlert.source_kind === "nafdac", bpplAlert?.title);
  const packet = bppl.next_actions.nafdac_report_packet;
  assert.ok(packet && !packet.subject.includes("SAMPLE DATA TEST"), "a real alert gives a real report");
  // Alert 023/2026: Projeanil printing genuine Feroglobin's 04-6433 is stopped; genuine Feroglobin is not.
  const projeanil = real({
    product_name: "Projeanil",
    active_ingredient: "Proguanil",
    nafdac_reg_no: "04-6433",
    batch_no: "BN600",
    stated_manufacturer: "Apple King Industry PVC",
  });
  assert.equal(projeanil.verdict, "STOP_DO_NOT_TAKE");
  const feroglobin = real({
    product_name: "Feroglobin B12 Capsules",
    active_ingredient: "Iron / Vitamin B12 / Folic Acid",
    nafdac_reg_no: "04-6433",
    batch_no: "VB1234",
    stated_manufacturer: "Vitabiotics Nigeria Ltd",
  });
  assert.equal(feroglobin.verdict, "NO_ALERT_VERIFY_MAS", feroglobin.findings.map((f) => f.code).join());
  assert.ok(feroglobin.headline.includes("NAFDAC Greenbook"), feroglobin.headline);
  // Alert 024/2026 is batch-specific: only Augmentin batch AC3N is stopped.
  const augmentin = (batch: string) =>
    real({ product_name: "Augmentin 625mg Tablets", active_ingredient: "Amoxicillin/Clavulanic Acid", nafdac_reg_no: "04-1928", batch_no: batch, stated_manufacturer: "GlaxoSmithKline Pharmaceuticals Nigeria Ltd" });
  assert.equal(augmentin("AC3N").verdict, "STOP_DO_NOT_TAKE");
  assert.notEqual(augmentin("GS7781").verdict, "STOP_DO_NOT_TAKE");
  // A company on NAFDAC's warning list.
  const mofus = real({ stated_manufacturer: "Mofus Nig. Ltd" });
  const mofusHit = mofus.findings.find((f) => f.code === "BLACKLISTED_MANUFACTURER");
  assert.ok(mofus.verdict === "STOP_DO_NOT_TAKE" && mofusHit?.source_kind === "nafdac" && mofusHit.title.includes("NAFDAC warning list"));
  passed++;

  // 24. A number Komb does not hold, looked up live in the NAFDAC Greenbook.
  const liveEmzor = {
    nafdac_reg_no: "04-0412",
    product_name: "Emzor Paracetamol Tablet",
    active_ingredient: "Paracetamol",
    strength: "500 mg",
    manufacturer: "Emzor Pharmaceutical Industries Limited",
    aliases: [],
    status: "Active",
    source: "greenbook_live" as const,
  };
  const emzorPack = { product_name: "Emzor Paracetamol", active_ingredient: "Paracetamol", nafdac_reg_no: "04-0412", batch_no: "EZ1001", stated_manufacturer: "Emzor Pharmaceutical Industries Ltd" };
  const liveMatch = real(emzorPack, { live_registry_record: liveEmzor });
  assert.equal(liveMatch.verdict, "NO_ALERT_VERIFY_MAS", liveMatch.findings.map((f) => f.code).join());
  assert.ok(liveMatch.headline.includes("live NAFDAC Greenbook"), liveMatch.headline);
  const liveClone = real({ ...emzorPack, product_name: "Zedmol 500", stated_manufacturer: "Fake Labs Ltd" }, { live_registry_record: liveEmzor });
  assert.equal(liveClone.verdict, "CAUTION_CHECK_FURTHER", "a live mismatch pauses, it does not stop");
  assert.ok(liveClone.findings.some((f) => f.code === "LIVE_GREENBOOK_PRODUCT_MISMATCH"));
  const lapsed = real(emzorPack, { live_registry_record: { ...liveEmzor, status: "Expired" } });
  assert.ok(lapsed.verdict === "CAUTION_CHECK_FURTHER" && lapsed.findings.some((f) => f.code === "REGISTRATION_NOT_ACTIVE"));
  const renewing = real(emzorPack, { live_registry_record: { ...liveEmzor, status: "ONGOING_RENEWAL" } });
  assert.equal(renewing.verdict, "NO_ALERT_VERIFY_MAS", "renewal in progress is not flagged");
  const notFound = real(emzorPack, { live_lookup: "not_found" });
  assert.equal(notFound.verdict, "NO_ALERT_VERIFY_MAS", "a Greenbook miss is never a warning on its own");
  assert.ok(notFound.findings.some((f) => f.code === "REG_NO_NOT_IN_LOCAL_GREENBOOK" && f.detail.includes("does not list every")));
  const wrongNumber = real(emzorPack, { live_registry_record: { ...liveEmzor, nafdac_reg_no: "04-9999" } });
  assert.ok(!wrongNumber.findings.some((f) => f.code === "GREENBOOK_RECORD_MATCHED"), "a live record for another number is ignored");
  passed++;

  console.log(`engine: ${passed} passed`);
}

runTests().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
