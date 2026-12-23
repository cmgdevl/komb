import { liveRegistryContexts } from "../lib/greenbook-live";
import { clientIpFrom } from "../lib/client-ip";
import { countsAsRadarVote } from "../lib/radar-store";
import { packFromTypedEntry } from "../lib/typed-pack";
import assert from "node:assert/strict";
import { classifyAlertWithGuardrails, parseOfflineFallback } from "../lib/alert-ingest";
import {
  checkAndRecordRadarSighting,
  resetLocalRadarStore,
} from "../lib/radar-store";
import { checkVisionBudget, resetLocalRateLimit } from "../lib/rate-limit";
import type { VisionExtractedPack } from "../lib/schemas";
import {
  auditVerificationUrl,
  classifyNafdacPrefix,
  detectQuickCodeKind,
  validateGtin,
  validateSonCode,
} from "../lib/product-codes";
import {
  isValidNafdacSyntax,
  parseExpiryYearMonth,
  verifyDrugPack,
  verifyProductPack,
} from "../lib/verification-engine";
import seedData from "../data/komb-seed-data.json";

function makePack(overrides: Partial<VisionExtractedPack> = {}): VisionExtractedPack {
  return {
    is_medicine_pack: true,
    image_quality: "good",
    nrn_panel_visible: true,
    manufacturer_panel_visible: true,
    is_small_blister_or_vial: false,
    product_name: "Lonart DS Tablets",
    active_ingredient: "Artemether/Lumefantrine",
    strength: "80mg/480mg",
    nafdac_reg_no: "04-9927",
    batch_no: "LN-2026A",
    mfg_date: "2026-01",
    exp_date: "2028-12",
    stated_manufacturer: "Bliss GVS Pharma Ltd",
    has_physical_factory_address: true,
    has_mas_scratch_panel: true,
    mas_vendor_hint: "Sproxil",
    unreadable_fields: [],
    low_confidence_fields: [],
    ...overrides,
  };
}

async function runTests() {
  let passed = 0;

  const r1 = verifyDrugPack(
    makePack({
      product_name: "BPPL Artemether/Lumefantrine 80mg/480mg",
      active_ingredient: "Artemether/Lumefantrine",
      nafdac_reg_no: "02-3457",
      batch_no: "BP5203",
      stated_manufacturer: "Bandaram Pharma Packteh Ltd",
      has_mas_scratch_panel: false,
      mas_vendor_hint: null,
    }),
    { lga: "Ilorin South", reference_date: "2026-12" }
  );
  assert.equal(r1.verdict, "STOP_DO_NOT_TAKE");
  assert.ok(r1.findings.some((f) => f.code === "NAFDAC_ALERT_042/2026"));
  assert.equal(r1.next_actions.nafdac_report_packet?.email_to, "sf.alert@nafdac.gov.ng");
  assert.ok(!r1.next_actions.nafdac_report_packet?.subject.includes("SAMPLE DATA TEST"));
  passed++;

  const r2 = verifyDrugPack(
    makePack({
      product_name: "Projeanil (Proguanil Tablet B.P 100mg)",
      active_ingredient: "Proguanil",
      strength: "100mg",
      nafdac_reg_no: "04-6433",
      batch_no: "BN600",
      stated_manufacturer: "Apple King Industry PVC",
      has_mas_scratch_panel: false,
      mas_vendor_hint: null,
    }),
    { lga: "Ilorin South", reference_date: "2026-12" }
  );
  assert.equal(r2.verdict, "STOP_DO_NOT_TAKE");
  assert.ok(r2.findings.some((f) => f.code === "NAFDAC_ALERT_023/2026"));
  assert.ok(r2.findings.some((f) => f.code === "CLONED_GREENBOOK_REG_NO"));
  passed++;

  const r3 = verifyDrugPack(
    makePack({
      product_name: "Feroglobin B12 Capsules",
      active_ingredient: "Iron / Vitamin B12",
      strength: "Standard",
      nafdac_reg_no: "04-6433",
      batch_no: "FG-2026B",
      stated_manufacturer: "Vitabiotics Nigeria Ltd",
      has_mas_scratch_panel: false,
      mas_vendor_hint: null,
    }),
    { lga: "Ilorin South", reference_date: "2026-12" }
  );
  assert.equal(r3.verdict, "NO_ALERT_VERIFY_MAS");
  assert.ok(!r3.findings.some((f) => f.code === "NAFDAC_ALERT_023/2026"));
  assert.ok(r3.findings.some((f) => f.code === "GREENBOOK_RECORD_MATCHED"));
  assert.ok(r3.headline.includes("NAFDAC Greenbook"));
  passed++;

  const r4 = verifyDrugPack(
    makePack({
      product_name: "Augmentin 625mg Tablets",
      active_ingredient: "Amoxicillin/Clavulanic Acid",
      strength: "625mg",
      nafdac_reg_no: "04-1928",
      batch_no: "GK9921",
      stated_manufacturer: "GlaxoSmithKline Consumer Nigeria PLC",
    }),
    { lga: "Ilorin South", reference_date: "2026-12" }
  );
  assert.equal(r4.verdict, "NO_ALERT_VERIFY_MAS");
  assert.ok(r4.findings.some((f) => f.code === "GREENBOOK_RECORD_MATCHED"));
  passed++;

  const r5 = verifyDrugPack(
    makePack({
      product_name: "Augmentin 625mg Tablets",
      active_ingredient: "Amoxicillin/Clavulanic Acid",
      strength: "625mg",
      nafdac_reg_no: "04-1928",
      batch_no: "AC3N",
      stated_manufacturer: "GlaxoSmithKline",
      has_mas_scratch_panel: false,
      mas_vendor_hint: null,
    }),
    { lga: "Ilorin West", reference_date: "2026-12" }
  );
  assert.equal(r5.verdict, "STOP_DO_NOT_TAKE");
  assert.ok(r5.findings.some((f) => f.code === "NAFDAC_ALERT_024/2026"));
  passed++;

  for (const safeMaker of ["Bliss Pharma Ltd", "Fidson Healthcare Limited", "Emzor Pharmaceutical Ltd"]) {
    const rSafe = verifyDrugPack(
      makePack({
        product_name: "Verified Generic Vitamin C",
        active_ingredient: "Ascorbic Acid",
        strength: "100mg",
        nafdac_reg_no: "04-4053",
        batch_no: "VC-100",
        stated_manufacturer: safeMaker,
        mas_vendor_hint: null,
      }),
      { lga: "Offa", reference_date: "2026-12" }
    );
    assert.equal(rSafe.verdict, "NO_ALERT_VERIFY_MAS", `${safeMaker} should NOT be blacklisted`);
    assert.ok(!rSafe.findings.some((f) => f.code === "BLACKLISTED_MANUFACTURER"));
  }
  passed++;

  const r7 = verifyDrugPack(
    makePack({
      product_name: "Imported Cough Mixture",
      active_ingredient: "Diphenhydramine",
      strength: null,
      nafdac_reg_no: "A4-7777",
      batch_no: "MOF-1",
      stated_manufacturer: "Mofus Nig. Ltd",
      has_mas_scratch_panel: false,
      mas_vendor_hint: null,
    }),
    { lga: "Ilorin South", reference_date: "2026-12" }
  );
  assert.equal(r7.verdict, "STOP_DO_NOT_TAKE");
  const mofusHit = r7.findings.find((f) => f.code === "BLACKLISTED_MANUFACTURER");
  assert.ok(mofusHit && mofusHit.source_kind === "nafdac" && mofusHit.title.includes("NAFDAC warning list"));
  passed++;

  assert.equal(isValidNafdacSyntax("A11-0947"), true);
  assert.equal(isValidNafdacSyntax("04-9927"), true);
  const r8 = verifyDrugPack(makePack(), { lga: "Ilorin South", reference_date: "2026-12" });
  assert.equal(r8.verdict, "NO_ALERT_VERIFY_MAS");
  assert.equal(r8.next_actions.mas_sms_route?.shortcode, "38353");
  assert.ok(r8.findings.some((f) => f.code === "GREENBOOK_RECORD_MATCHED"));
  assert.ok(!/100%|guaranteed safe/i.test(r8.headline));
  passed++;

  const r9 = verifyDrugPack(
    makePack({
      nrn_panel_visible: false,
      manufacturer_panel_visible: false,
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
    }),
    { lga: "Ilorin South", reference_date: "2026-12" }
  );
  assert.equal(r9.verdict, "INCOMPLETE_PHOTO");
  assert.ok(r9.findings.some((f) => f.code === "NRN_PANEL_NOT_VISIBLE"));
  passed++;

  assert.equal(parseExpiryYearMonth("AUG 2025"), "2025-08");
  assert.equal(parseExpiryYearMonth("08/25"), "2025-08");
  assert.equal(parseExpiryYearMonth("2025.08"), "2025-08");
  assert.equal(parseExpiryYearMonth("31/08/2025"), "2025-08");
  const r10 = verifyDrugPack(
    makePack({ exp_date: "AUG 2025" }),
    { lga: "Ilorin East", reference_date: "2026-12" }
  );
  assert.equal(r10.verdict, "STOP_DO_NOT_TAKE");
  assert.ok(r10.findings.some((f) => f.code === "EXPIRED_PRODUCT"));
  passed++;

  const r11 = verifyDrugPack(
    makePack({
      product_name: "Forzigar 10mg",
      active_ingredient: "Dapagliflozin",
      strength: "10mg",
      nafdac_reg_no: "A4-9999",
      batch_no: "NEW-999",
      stated_manufacturer: "Unknown Maker",
      has_mas_scratch_panel: false,
      mas_vendor_hint: null,
    }),
    { lga: "Ilorin West", reference_date: "2026-12" }
  );
  assert.equal(r11.verdict, "CAUTION_CHECK_FURTHER");
  assert.ok(r11.findings.some((f) => f.code === "LOOKALIKE_BRAND_NAME"));
  passed++;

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

  const r12 = verifyDrugPack(
    makePack({
      product_name: "Unlabeled Amoxicillin 500mg",
      active_ingredient: "Amoxicillin",
      nafdac_reg_no: null,
      batch_no: "KW-8821",
      stated_manufacturer: "Unknown Wholesale Carton",
      has_physical_factory_address: false,
      has_mas_scratch_panel: false,
      mas_vendor_hint: null,
    }),
    {
      lga: "Ilorin South",
      reference_date: "2026-12",
      radar_summary: s3,
    }
  );
  assert.equal(r12.verdict, "CAUTION_CHECK_FURTHER");
  assert.ok(r12.findings.some((f) => f.code === "LOCAL_OUTBREAK_CLUSTER"));
  resetLocalRadarStore();
  passed++;

  const r13 = verifyDrugPack(
    makePack({ stated_manufacturer: null }),
    { lga: "Ilorin South", reference_date: "2026-12" }
  );
  assert.equal(r13.verdict, "NO_ALERT_VERIFY_MAS");
  assert.ok(!r13.next_step_summary.includes("manufacturer all match"));
  assert.ok(r13.next_step_summary.includes("Bliss GVS Pharma Ltd"));
  const gb13 = r13.findings.find((f) => f.code === "GREENBOOK_RECORD_MATCHED");
  assert.ok(gb13 && !gb13.detail.startsWith("Confirmed"));
  passed++;

  const nitin = verifyDrugPack(
    makePack({ stated_manufacturer: "NITIN Lifesciences Ltd, India" }),
    { lga: "Ilorin South", reference_date: "2026-12" }
  );
  const nitinHit = nitin.findings.find((f) => f.code === "BLACKLISTED_MANUFACTURER");
  assert.ok(nitinHit);
  assert.ok(!nitinHit.detail.includes("ACME"));
  passed++;

  const blurryExpired = makePack({
    exp_date: "2025-06",
    low_confidence_fields: ["exp_date"],
  });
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
  const src = "https://nafdac.gov.ng/test";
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

  const lonart = makePack();
  assert.equal(verifyDrugPack(lonart, { lga: "Ilorin South" }).verdict, "NO_ALERT_VERIFY_MAS");
  for (const field of ["product_name", "nafdac_reg_no", "batch_no", "stated_manufacturer"]) {
    const r18 = verifyDrugPack({ ...lonart, low_confidence_fields: [field] }, { lga: "Ilorin South" });
    assert.equal(r18.verdict, "CAUTION_CHECK_FURTHER", field);
    assert.ok(r18.findings.some((f) => f.code === "UNCLEAR_READ"), field);
  }
  const unsureDateOnly = verifyDrugPack({ ...lonart, low_confidence_fields: ["mfg_date"] }, { lga: "Ilorin South" });
  assert.equal(unsureDateOnly.verdict, "NO_ALERT_VERIFY_MAS");
  passed++;

  const lookalike = (name: string) =>
    verifyDrugPack(
      makePack({ product_name: name, nafdac_reg_no: null, stated_manufacturer: null, low_confidence_fields: [] }),
      { lga: "Ilorin South" }
    ).findings.some((f) => f.code === "LOOKALIKE_BRAND_NAME");
  for (const fake of ["rzigar 10 mg", "Forzigar", "foziga", "Projeanil 100mg", "Re-Granil"]) {
    assert.ok(lookalike(fake), fake);
  }
  for (const genuine of ["Forxiga 10mg", "Paludrine Proguanil 100mg", "Augmentin 625mg", "Lonart DS Tablets", "Emzor Paracetamol 500mg"]) {
    assert.ok(!lookalike(genuine), genuine);
  }
  passed++;

  assert.ok(seedData.nafdac_alerts.every((a) => a.source === "nafdac" && a.source_url.startsWith("https://nafdac.gov.ng/")));
  assert.ok(seedData.blacklisted_manufacturers.every((b) => b.source === "nafdac" && b.source_url.startsWith("https://nafdac.gov.ng/")));
  assert.ok(seedData.greenbook_registry.every((g) => g.source === "nafdac"));
  passed++;

  const tiltedGenuine = verifyDrugPack(
    makePack({
      product_name: "Emzor Paracetamol",
      active_ingredient: "Paracetamol",
      strength: "500mg",
      nafdac_reg_no: "04-0411",
      batch_no: "EM2611",
      stated_manufacturer: "Emzor Pharmaceutical Industries Ltd, Plot 3C Block A, Aswani Market Road, Isolo, Lagos, Nigeria.",
      low_confidence_fields: [],
    }),
    { lga: "Ilorin South", reference_date: "2026-12" }
  );
  assert.equal(tiltedGenuine.verdict, "NO_ALERT_VERIFY_MAS", tiltedGenuine.findings.map((f) => f.code).join());
  assert.ok(tiltedGenuine.findings.some((f) => f.code === "GREENBOOK_RECORD_MATCHED"));
  passed++;

  const sameMolecule = (over: Partial<VisionExtractedPack>) =>
    verifyDrugPack(
      makePack({
        product_name: "Zedmol 500mg Tablets",
        active_ingredient: "Paracetamol",
        strength: "500mg",
        nafdac_reg_no: "04-0411",
        batch_no: "ZD0001",
        stated_manufacturer: "Fake Labs Ltd",
        low_confidence_fields: [],
        ...over,
      }),
      { lga: "Ilorin South", reference_date: "2026-12" }
    );
  assert.equal(sameMolecule({}).verdict, "STOP_DO_NOT_TAKE");
  assert.ok(sameMolecule({}).findings.some((f) => f.code === "CLONED_GREENBOOK_REG_NO"));
  assert.equal(sameMolecule({ stated_manufacturer: null }).verdict, "STOP_DO_NOT_TAKE");
  assert.equal(sameMolecule({ low_confidence_fields: ["product_name"] }).verdict, "CAUTION_CHECK_FURTHER");
  assert.equal(
    sameMolecule({ product_name: "Emz0r Paracetamol 500mg", stated_manufacturer: "Emzor Pharmaceutical Industries Ltd" }).verdict,
    "NO_ALERT_VERIFY_MAS"
  );
  assert.equal(sameMolecule({ product_name: "Paracetamol 500mg Tablets", stated_manufacturer: null }).verdict, "NO_ALERT_VERIFY_MAS");
  assert.notEqual(sameMolecule({ stated_manufacturer: "Emzor Pharmaceutical Industries Ltd" }).verdict, "STOP_DO_NOT_TAKE");
  passed++;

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
  const emzorPack = makePack({
    product_name: "Emzor Paracetamol",
    active_ingredient: "Paracetamol",
    nafdac_reg_no: "04-0412",
    batch_no: "EZ1001",
    stated_manufacturer: "Emzor Pharmaceutical Industries Ltd",
  });
  const liveMatch = verifyDrugPack(emzorPack, { lga: "Ilorin South", reference_date: "2026-12", live_registry_record: liveEmzor });
  assert.equal(liveMatch.verdict, "NO_ALERT_VERIFY_MAS");
  assert.ok(liveMatch.headline.includes("live NAFDAC Greenbook"));
  const liveClone = verifyDrugPack(
    { ...emzorPack, product_name: "Zedmol 500", stated_manufacturer: "Fake Labs Ltd" },
    { lga: "Ilorin South", reference_date: "2026-12", live_registry_record: liveEmzor }
  );
  assert.equal(liveClone.verdict, "CAUTION_CHECK_FURTHER");
  assert.ok(liveClone.findings.some((f) => f.code === "LIVE_GREENBOOK_PRODUCT_MISMATCH"));
  const lapsed = verifyDrugPack(emzorPack, {
    lga: "Ilorin South",
    reference_date: "2026-12",
    live_registry_record: { ...liveEmzor, status: "Expired" },
  });
  assert.ok(lapsed.verdict === "CAUTION_CHECK_FURTHER" && lapsed.findings.some((f) => f.code === "REGISTRATION_NOT_ACTIVE"));
  const notFound = verifyDrugPack(emzorPack, { lga: "Ilorin South", reference_date: "2026-12", live_lookup: "not_found" });
  assert.equal(notFound.verdict, "NO_ALERT_VERIFY_MAS");
  assert.ok(notFound.findings.some((f) => f.code === "REG_NO_NOT_IN_LOCAL_GREENBOOK"));
  const wrongNumber = verifyDrugPack(emzorPack, {
    lga: "Ilorin South",
    reference_date: "2026-12",
    live_registry_record: { ...liveEmzor, nafdac_reg_no: "04-9999" },
  });
  assert.ok(!wrongNumber.findings.some((f) => f.code === "GREENBOOK_RECORD_MATCHED"));
  passed++;

  const validNigeriaEan = validateGtin("6151100040015");
  assert.ok(validNigeriaEan?.valid);
  assert.equal(validNigeriaEan?.format, "EAN-13");
  assert.equal(validNigeriaEan?.gs1_origin, "Nigeria");
  const badEan = validateGtin("6151100040019");
  assert.equal(badEan?.valid, false);
  assert.equal(badEan?.expected_check_digit, 5);
  const validUpc = validateGtin("036000291452");
  assert.ok(validUpc?.valid && validUpc.format === "UPC-A");
  const validEan8 = validateGtin("96385074");
  assert.ok(validEan8?.valid && validEan8.format === "EAN-8");
  passed++;

  assert.equal(classifyNafdacPrefix("01-4421")?.label, "Packaged Foods & Beverages");
  assert.equal(classifyNafdacPrefix("02-3457")?.label, "Cosmetics & Chemicals");
  assert.equal(classifyNafdacPrefix("04-0411")?.label, "Medicines & Drugs");
  assert.equal(validateSonCode("FT-4421")?.scheme, "MANCAP");
  assert.equal(validateSonCode("SONCAP-98211")?.scheme, "SONCAP");
  assert.equal(validateSonCode("INVALID!!")?.valid, false);
  assert.equal(auditVerificationUrl("https://nafdac-verify-ng.xyz/check?id=1")?.status, "SPOOFED");
  assert.equal(auditVerificationUrl("https://greenbook.nafdac.gov.ng/")?.status, "OFFICIAL");
  assert.equal(auditVerificationUrl("http://192.168.1.50/verify")?.status, "SPOOFED");
  assert.equal(detectQuickCodeKind("6151100040015").kind, "barcode_gtin");
  assert.equal(detectQuickCodeKind("FT-4421").kind, "son_cert_no");
  assert.equal(detectQuickCodeKind("https://nafdac-check.xyz/x").kind, "qr_url");
  passed++;

  const electronicsPass = verifyProductPack(
    makePack({
      is_medicine_pack: false,
      is_scannable_product: true,
      strength: null,
      product_category: "electronics",
      product_name: "Anker 65W USB-C Power Adapter",
      active_ingredient: null,
      nafdac_reg_no: null,
      son_cert_no: "FT-4421",
      barcode_gtin: "6151100040015",
      serial_no: "SN-ANK-88219",
      seal_intact: true,
      exp_date: null,
      has_mas_scratch_panel: false,
    }),
    { lga: "Ilorin South", reference_date: "2026-12" }
  );
  assert.equal(electronicsPass.verdict, "NO_ALERT_VERIFY_MAS");
  assert.equal(electronicsPass.barcode_analysis?.valid, true);
  assert.equal(electronicsPass.son_analysis?.valid, true);
  assert.ok(!electronicsPass.findings.some((f) => f.code === "MISSING_NAFDAC_REG_NO"));
  passed++;

  const electronicsBadBarcode = verifyProductPack(
    makePack({
      is_medicine_pack: false,
      is_scannable_product: true,
      strength: null,
      product_category: "electronics",
      product_name: "Counterfeit Fast Charger 65W",
      active_ingredient: null,
      nafdac_reg_no: null,
      barcode_gtin: "6151100040019",
      seal_intact: false,
      exp_date: null,
    }),
    { lga: "Ilorin South", reference_date: "2026-12" }
  );
  assert.equal(electronicsBadBarcode.verdict, "CAUTION_CHECK_FURTHER");
  assert.ok(electronicsBadBarcode.findings.some((f) => f.code === "INVALID_BARCODE_CHECKSUM"));
  assert.ok(electronicsBadBarcode.findings.some((f) => f.code === "BROKEN_TAMPER_SEAL"));
  passed++;

  const spoofedQr = verifyProductPack(
    makePack({
      is_medicine_pack: false,
      is_scannable_product: true,
      strength: null,
      product_category: "cosmetics",
      product_name: "Counterfeit Skin Serum",
      active_ingredient: null,
      nafdac_reg_no: "02-8891",
      qr_url: "https://nafdac-verify-ng.xyz/authentic?id=991",
    }),
    { lga: "Offa", reference_date: "2026-12" }
  );
  assert.equal(spoofedQr.verdict, "STOP_DO_NOT_TAKE");
  assert.ok(spoofedQr.findings.some((f) => f.code === "SPOOFED_VERIFICATION_URL"));
  passed++;

  const foodPrefixMismatch = verifyProductPack(
    makePack({
      is_medicine_pack: false,
      is_scannable_product: true,
      strength: null,
      product_category: "food_beverage",
      product_name: "Packaged Infant Cereal",
      active_ingredient: null,
      nafdac_reg_no: "04-9898",
      batch_no: "FD2026",
      exp_date: "2028-05",
    }),
    { lga: "Ilorin West", reference_date: "2026-12" }
  );
  assert.equal(foodPrefixMismatch.verdict, "CAUTION_CHECK_FURTHER");
  assert.ok(foodPrefixMismatch.findings.some((f) => f.code === "NAFDAC_CATEGORY_MISMATCH"));
  passed++;

  for (const category of ["electronics", "household_general", "cosmetics"] as const) {
    const misfiled = verifyProductPack(
      makePack({
        is_medicine_pack: false,
        is_scannable_product: true,
        product_category: category,
        product_name: "Ciprofloxacin 500mg Tablets",
        active_ingredient: null,
        strength: null,
        nafdac_reg_no: null,
        barcode_gtin: "6151234567891",
        batch_no: "CP2026",
        exp_date: "2028-01",
      }),
      { lga: "Ilorin South", reference_date: "2026-12" }
    );
    assert.equal(misfiled.product_category, "medicine", `${category} misfile is checked as a medicine`);
    assert.notEqual(misfiled.verdict, "NO_ALERT_VERIFY_MAS", `${category} misfile never gets No warning`);
    assert.ok(misfiled.findings.some((f) => f.code === "CHECKED_AS_MEDICINE"));
    assert.ok(misfiled.findings.some((f) => f.code === "MISSING_NAFDAC_REG_NO"));
  }
  passed++;

  const notMedicines = [
    { product_category: "electronics", product_name: "Samsung Galaxy Tab A9", nafdac_reg_no: null },
    { product_category: "household_general", product_name: "Finish Dishwasher Tabs", nafdac_reg_no: null },
    { product_category: "household_general", product_name: "Fuel Injection Cleaner", nafdac_reg_no: null },
    { product_category: "food_beverage", product_name: "Vitamin C Drink 100mg", nafdac_reg_no: "01-1234" },
  ] as const;
  for (const item of notMedicines) {
    const r = verifyProductPack(
      makePack({
        is_medicine_pack: false,
        is_scannable_product: true,
        product_category: item.product_category,
        product_name: item.product_name,
        active_ingredient: item.product_category === "food_beverage" ? "Ascorbic acid" : null,
        strength: null,
        nafdac_reg_no: item.nafdac_reg_no,
        exp_date: "2028-01",
      }),
      { lga: "Ilorin South", reference_date: "2026-12" }
    );
    assert.equal(r.product_category, item.product_category, `${item.product_name} stays ${item.product_category}`);
    assert.ok(!r.findings.some((f) => f.code === "CHECKED_AS_MEDICINE"), `${item.product_name} is not checked as a medicine`);
  }
  passed++;

  const creamOnMedicineNumber = verifyProductPack(
    makePack({
      is_medicine_pack: false,
      is_scannable_product: true,
      product_category: "cosmetics",
      product_name: "Glow Cream",
      active_ingredient: null,
      strength: null,
      nafdac_reg_no: "04-9876",
      exp_date: "2028-01",
    }),
    { lga: "Ilorin South", reference_date: "2026-12" }
  );
  assert.equal(creamOnMedicineNumber.product_category, "cosmetics", "a medicine number alone does not refile a pack");
  assert.equal(creamOnMedicineNumber.verdict, "CAUTION_CHECK_FURTHER");
  const creamMismatch = creamOnMedicineNumber.findings.find((f) => f.code === "NAFDAC_CATEGORY_MISMATCH");
  assert.ok(creamMismatch && /not Cosmetics/i.test(creamMismatch.title), "the mismatch names the filed category");

  const tabletsOnMedicineNumber = verifyProductPack(
    makePack({
      is_medicine_pack: false,
      is_scannable_product: true,
      product_category: "cosmetics",
      product_name: "Ciprofloxacin 500mg Tablets",
      active_ingredient: null,
      strength: null,
      nafdac_reg_no: "04-9876",
      exp_date: "2028-01",
    }),
    { lga: "Ilorin South", reference_date: "2026-12" }
  );
  assert.equal(tabletsOnMedicineNumber.product_category, "medicine");
  assert.ok(tabletsOnMedicineNumber.findings.some((f) => f.code === "CHECKED_AS_MEDICINE"));
  assert.ok(
    !tabletsOnMedicineNumber.findings.some((f) => f.code === "NAFDAC_CATEGORY_MISMATCH"),
    "a pack checked as a medicine is never cautioned for not being one"
  );
  passed++;

  const charger = verifyProductPack(
    makePack({
      is_medicine_pack: false,
      is_scannable_product: true,
      product_category: "electronics",
      product_name: "Anker 65W USB-C Power Adapter",
      active_ingredient: null,
      strength: null,
      nafdac_reg_no: null,
      barcode_gtin: "6151100040015",
      seal_intact: true,
      exp_date: null,
    }),
    { lga: "Ilorin South", reference_date: "2026-12" }
  );
  assert.ok(!/checksum|barcode/i.test(charger.headline), "a valid check digit is never the headline reason");
  assert.equal(charger.product_category, "electronics");
  passed++;

  {
    const looked: string[] = [];
    const slow = await liveRegistryContexts(
      ["04-1001", "04-1002", "04-1003", "04-1004", null],
      {
        concurrency: 2,
        maxLookups: 3,
        deadlineMs: 150,
        lookup: async (r) => {
          looked.push(r);
          await new Promise((res) => setTimeout(res, r === "04-1001" ? 10 : 1000));
          return { live_lookup: "not_found" };
        },
      }
    );
    assert.deepEqual(slow.get("04-1001"), { live_lookup: "not_found" }, "a fast lookup keeps its answer");
    assert.deepEqual(slow.get("04-1002"), { live_lookup: "unavailable" }, "a lookup past the deadline is unavailable");
    assert.deepEqual(slow.get("04-1004"), { live_lookup: "unavailable" }, "numbers over the cap are never looked up");
    assert.ok(!looked.includes("04-1004"), "the cap limits calls to the Greenbook");
    assert.equal(slow.size, 4);
  }
  passed++;

  assert.equal(countsAsRadarVote({ flagged: true, mode: "live_vision", photoFromCache: false }), true);
  assert.equal(countsAsRadarVote({ flagged: true, mode: "live_vision", photoFromCache: true }), false, "a resubmitted photo never votes");
  assert.equal(countsAsRadarVote({ flagged: true, mode: "manual", photoFromCache: false }), false, "typed entries never vote");
  assert.equal(countsAsRadarVote({ flagged: false, mode: "live_vision", photoFromCache: false }), false);
  passed++;

  assert.equal(clientIpFrom("6.6.6.6, 203.0.113.7", null), "203.0.113.7", "a spoofed first hop is ignored");
  assert.equal(clientIpFrom("6.6.6.6, 198.51.100.1, 203.0.113.7", null, 2), "198.51.100.1");
  assert.equal(clientIpFrom("203.0.113.7", null), "203.0.113.7");
  assert.equal(clientIpFrom(null, "203.0.113.8"), "203.0.113.8");
  assert.equal(clientIpFrom("6.6.6.6", "203.0.113.8", 0), "203.0.113.8");
  assert.equal(clientIpFrom(null, null), "local");
  passed++;

  const typed = packFromTypedEntry({ product_name: "  Emzor Paracetamol  ", nafdac_reg_no: " 04-0411 ", batch_no: "" });
  assert.equal(typed.product_name, "Emzor Paracetamol");
  assert.equal(typed.nafdac_reg_no, "04-0411");
  assert.equal(typed.batch_no, null);
  passed++;

  console.log(`engine: ${passed} passed`);
}

runTests().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
