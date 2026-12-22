import assert from "node:assert/strict";
import seedData from "../data/komb-seed-data.json";
import {
  checkAndRecordRadarSighting,
  listActiveRadarItems,
  resetLocalRadarStore,
} from "../lib/radar-store";
import {
  checkVisionRateLimit,
  resetLocalRateLimit,
} from "../lib/rate-limit";
import { buildScanResponse } from "../lib/scan-record";
import {
  ExtractionSchema,
  ScanRequestSchema,
  type VisionExtractedPack,
} from "../lib/schemas";
import {
  entityMatches,
  isValidNafdacSyntax,
  levenshteinDistance,
  normalizeRegNo,
  parseExpiryYearMonth,
  verifyDrugPack,
} from "../lib/verification-engine";

const REF_DATE = "2026-12";
let totalCases = 0;
const suiteCounts: Record<string, number> = {};

function runCase(suite: string, label: string, fn: () => void) {
  try {
    fn();
    totalCases++;
    suiteCounts[suite] = (suiteCounts[suite] || 0) + 1;
  } catch (err) {
    console.error(`FAILED [${suite}] ${label}`);
    throw err;
  }
}

async function runCaseAsync(suite: string, label: string, fn: () => Promise<void>) {
  try {
    await fn();
    totalCases++;
    suiteCounts[suite] = (suiteCounts[suite] || 0) + 1;
  } catch (err) {
    console.error(`FAILED [${suite}] ${label}`);
    throw err;
  }
}

function makeCleanPack(overrides: Partial<VisionExtractedPack> = {}): VisionExtractedPack {
  return {
    is_medicine_pack: true,
    image_quality: "good",
    nrn_panel_visible: true,
    manufacturer_panel_visible: true,
    is_small_blister_or_vial: false,
    product_name: "Emzor Paracetamol 500mg Tablets",
    active_ingredient: "Paracetamol",
    strength: "500mg",
    nafdac_reg_no: "04-0411",
    batch_no: "EMZ-2026A",
    mfg_date: "2026-01",
    exp_date: "2028-12",
    stated_manufacturer: "Emzor Pharmaceutical Industries Ltd",
    has_physical_factory_address: true,
    has_mas_scratch_panel: true,
    mas_vendor_hint: "Sproxil",
    unreadable_fields: [],
    low_confidence_fields: [],
    ...overrides,
  };
}

async function main() {
  const startedAt = performance.now();

  // =========================================================================
  // 1. VERIFIED GREENBOOK FULL MATRIX (All 22 Real NRNs x Genuine/Alias/Clone/Noise)
  // =========================================================================
  for (const record of seedData.greenbook_registry) {
    // 1a. Canonical genuine pack
    runCase("greenbook_matrix", `genuine canonical ${record.nafdac_reg_no}`, () => {
      const res = verifyDrugPack(
        makeCleanPack({
          product_name: record.product_name,
          active_ingredient: record.active_ingredient,
          strength: record.strength,
          nafdac_reg_no: record.nafdac_reg_no,
          batch_no: "SAFE-2026-01",
          stated_manufacturer: record.manufacturer,
        }),
        { lga: "Ilorin South", reference_date: REF_DATE }
      );
      assert.equal(res.verdict, "NO_ALERT_VERIFY_MAS");
      assert.ok(res.findings.some((f) => f.code === "GREENBOOK_RECORD_MATCHED"));
      assert.ok(!res.findings.some((f) => f.code === "CLONED_GREENBOOK_REG_NO"));
    });

    // 1b. Every manufacturer alias
    for (const alias of record.aliases ?? []) {
      runCase("greenbook_matrix", `genuine alias ${record.nafdac_reg_no} (${alias})`, () => {
        const res = verifyDrugPack(
          makeCleanPack({
            product_name: record.product_name,
            active_ingredient: record.active_ingredient,
            nafdac_reg_no: record.nafdac_reg_no,
            batch_no: "SAFE-ALIAS-02",
            stated_manufacturer: alias,
          }),
          { lga: "Ilorin West", reference_date: REF_DATE }
        );
        assert.equal(res.verdict, "NO_ALERT_VERIFY_MAS");
        assert.ok(res.findings.some((f) => f.code === "GREENBOOK_RECORD_MATCHED"));
      });
    }

    // 1c. Cut strip (manufacturer omitted)
    runCase("greenbook_matrix", `cut-strip ${record.nafdac_reg_no}`, () => {
      const res = verifyDrugPack(
        makeCleanPack({
          product_name: record.product_name,
          active_ingredient: record.active_ingredient,
          nafdac_reg_no: record.nafdac_reg_no,
          batch_no: "CUT-01",
          stated_manufacturer: null,
        }),
        { lga: "Offa", reference_date: REF_DATE }
      );
      assert.equal(res.verdict, "NO_ALERT_VERIFY_MAS");
      assert.ok(res.findings.some((f) => f.code === "GREENBOOK_RECORD_MATCHED"));
    });

    // 1d. Lowercase/whitespace formatted NRN normalization
    runCase("greenbook_matrix", `normalized NRN ${record.nafdac_reg_no}`, () => {
      const res = verifyDrugPack(
        makeCleanPack({
          product_name: record.product_name,
          active_ingredient: record.active_ingredient,
          nafdac_reg_no: `  ${record.nafdac_reg_no.toLowerCase()}  `,
          batch_no: "NORM-01",
          stated_manufacturer: record.manufacturer,
        }),
        { lga: "Ilorin East", reference_date: REF_DATE }
      );
      assert.equal(res.verdict, "NO_ALERT_VERIFY_MAS");
      assert.ok(res.findings.some((f) => f.code === "GREENBOOK_RECORD_MATCHED"));
    });

    // 1e. Cloned NRN with unrelated product & active ingredient
    for (const [fakeProd, fakeIng] of [
      ["Suspicious Quinine 300mg", "Quinine Sulfate"],
      ["Rogue Metformin 500mg", "Metformin Hydrochloride"],
    ] as const) {
      runCase("greenbook_matrix", `cloned product on ${record.nafdac_reg_no} (${fakeProd})`, () => {
        const res = verifyDrugPack(
          makeCleanPack({
            product_name: fakeProd,
            active_ingredient: fakeIng,
            nafdac_reg_no: record.nafdac_reg_no,
            batch_no: "CLONE-99",
            stated_manufacturer: record.manufacturer,
          }),
          { lga: "Ilorin South", reference_date: REF_DATE }
        );
        assert.equal(res.verdict, "STOP_DO_NOT_TAKE");
        assert.ok(res.findings.some((f) => f.code === "CLONED_GREENBOOK_REG_NO"));
      });
    }

    // 1f. Right medicine and number, different maker: a Pause, not a STOP.
    // Genuine imports print the foreign factory while the registry lists the
    // local importer, so a maker-only difference is a reason to check.
    runCase("greenbook_matrix", `maker-only mismatch on ${record.nafdac_reg_no}`, () => {
      const res = verifyDrugPack(
        makeCleanPack({
          product_name: record.product_name,
          active_ingredient: record.active_ingredient,
          nafdac_reg_no: record.nafdac_reg_no,
          batch_no: "CLONE-MK",
          stated_manufacturer: "Shadow Unregistered Exports Pvt",
        }),
        { lga: "Ilorin South", reference_date: REF_DATE }
      );
      assert.equal(res.verdict, "CAUTION_CHECK_FURTHER");
      assert.ok(res.findings.some((f) => f.code === "REGISTRY_MAKER_MISMATCH"));
      assert.ok(!res.findings.some((f) => f.code === "CLONED_GREENBOOK_REG_NO"));
      assert.equal(res.greenbook_comparison?.mismatch, "maker");
    });

    // 1g. The maker read together with its factory address still matches
    runCase("greenbook_matrix", `maker with address on ${record.nafdac_reg_no}`, () => {
      const res = verifyDrugPack(
        makeCleanPack({
          product_name: record.product_name,
          active_ingredient: record.active_ingredient,
          nafdac_reg_no: record.nafdac_reg_no,
          batch_no: "ADDR-1",
          stated_manufacturer: `${record.manufacturer}, Plot 7, ${record.manufacturer.split(" ")[0]} Industrial Layout, Ilorin, Kwara State, Nigeria.`,
        }),
        { lga: "Ilorin South", reference_date: REF_DATE }
      );
      assert.ok(res.findings.some((f) => f.code === "GREENBOOK_RECORD_MATCHED"), res.findings.map((f) => f.code).join());
      assert.equal(res.greenbook_comparison?.mismatch, null);
    });
  }

  // =========================================================================
  // 2. BLACKLIST & CORPORATE-STOPWORD NON-COLLISION MATRIX
  // =========================================================================
  for (const banned of seedData.blacklisted_manufacturers) {
    const variants = [
      banned.manufacturer_name,
      banned.manufacturer_name.toUpperCase(),
      banned.manufacturer_name.toLowerCase(),
      banned.local_marketer,
      banned.local_marketer.toUpperCase(),
      `  ${banned.local_marketer}  `,
    ];
    for (const v of variants) {
      runCase("blacklist_matrix", `banned hit: ${v}`, () => {
        const res = verifyDrugPack(
          makeCleanPack({
            nafdac_reg_no: "A4-8123",
            product_name: "Unindexed Tonic",
            active_ingredient: "Multivitamin",
            stated_manufacturer: v,
          }),
          { lga: "Ilorin South", reference_date: REF_DATE }
        );
        assert.equal(res.verdict, "STOP_DO_NOT_TAKE");
        assert.ok(res.findings.some((f) => f.code === "BLACKLISTED_MANUFACTURER"));
      });
    }
  }

  const safeRoots = [
    "Bliss", "Fidson", "Emzor", "Juhel", "Swipha", "Neimeth", "Evans", "Greenlife",
    "Afrab", "Mekophar", "Cipla", "Novartis", "Sanofi", "Pfizer", "AstraZeneca",
    "Roche", "Bayer", "Sandoz", "Teva", "Sun", "Lupin", "Dr Reddy", "Ranbaxy",
    "GlaxoSmithKline", "Vitabiotics", "Elbe", "Phillips", "May Baker", "Tuyil",
    "Peace Standard", "Dana", "Biomedical", "Bond", "Drugfield", "Clarion",
  ];
  const corpSuffixes = [
    "Pharma Ltd",
    "Healthcare Limited",
    "Pharmaceutical Ltd",
    "Laboratories Ltd",
    "Industries PLC",
  ];

  for (const root of safeRoots) {
    for (const suffix of corpSuffixes) {
      const company = `${root} ${suffix}`;
      runCase("blacklist_non_collision", `safe company: ${company}`, () => {
        for (const banned of seedData.blacklisted_manufacturers) {
          assert.equal(entityMatches(company, banned.manufacturer_name), false);
          assert.equal(entityMatches(company, banned.local_marketer), false);
        }
        const res = verifyDrugPack(
          makeCleanPack({
            nafdac_reg_no: "A4-8999",
            product_name: "Safe Generic Vitamin",
            active_ingredient: "Ascorbic Acid",
            stated_manufacturer: company,
          }),
          { lga: "Ilorin South", reference_date: REF_DATE }
        );
        assert.equal(res.verdict, "NO_ALERT_VERIFY_MAS");
        assert.ok(!res.findings.some((f) => f.code === "BLACKLISTED_MANUFACTURER"));
      });
    }
  }

  for (const nrn of ["02-3457", " 02-3457 ", "O2-3457"]) {
    runCase("alerts_matrix", `042/2026 fabricated NRN ${nrn}`, () => {
      const res = verifyDrugPack(
        makeCleanPack({
          product_name: "Unknown Antimalarial",
          active_ingredient: "Unknown",
          nafdac_reg_no: nrn,
          batch_no: "OTHER",
          stated_manufacturer: "Other Maker",
        }),
        { lga: "Ilorin South", reference_date: REF_DATE }
      );
      assert.equal(res.verdict, "STOP_DO_NOT_TAKE");
      assert.ok(res.findings.some((f) => f.code === "NAFDAC_ALERT_042/2026"));
    });
  }

  for (let i = 1; i <= 12; i++) {
    runCase("alerts_matrix", `023/2026 genuine Feroglobin batch FG-${i}`, () => {
      const res = verifyDrugPack(
        makeCleanPack({
          product_name: "Feroglobin B12 Capsules",
          active_ingredient: "Iron / Vitamin B12",
          nafdac_reg_no: "04-6433",
          batch_no: `FG-2026-${i}`,
          stated_manufacturer: i % 2 === 0 ? "Vitabiotics Nigeria Ltd" : "Vitabiotics Ltd",
        }),
        { lga: "Ilorin South", reference_date: REF_DATE }
      );
      assert.equal(res.verdict, "NO_ALERT_VERIFY_MAS");
      assert.ok(!res.findings.some((f) => f.code === "NAFDAC_ALERT_023/2026"));
    });
  }

  for (const fakeBrand of ["Projeanil", "Re-Granil", "Proguanil 100mg", "PROJEANIL"]) {
    for (const batch of ["BN600", "bn600", "OTHER-BATCH"]) {
      runCase("alerts_matrix", `023/2026 counterfeit ${fakeBrand} batch ${batch}`, () => {
        const res = verifyDrugPack(
          makeCleanPack({
            product_name: fakeBrand,
            active_ingredient: "Proguanil",
            nafdac_reg_no: "04-6433",
            batch_no: batch,
            stated_manufacturer: "Apple King Industry PVC",
          }),
          { lga: "Ilorin South", reference_date: REF_DATE }
        );
        assert.equal(res.verdict, "STOP_DO_NOT_TAKE");
        assert.ok(res.findings.some((f) => f.code === "NAFDAC_ALERT_023/2026"));
        assert.ok(res.findings.some((f) => f.code === "CLONED_GREENBOOK_REG_NO"));
      });
    }
  }

  for (let i = 1; i <= 15; i++) {
    runCase("alerts_matrix", `024/2026 genuine Augmentin batch GK${1000 + i}`, () => {
      const res = verifyDrugPack(
        makeCleanPack({
          product_name: "Augmentin 625mg Tablets",
          active_ingredient: "Amoxicillin / Clavulanic Acid",
          nafdac_reg_no: "04-1928",
          batch_no: `GK${1000 + i}`,
          stated_manufacturer: "GlaxoSmithKline Consumer Nigeria PLC",
        }),
        { lga: "Ilorin South", reference_date: REF_DATE }
      );
      assert.equal(res.verdict, "NO_ALERT_VERIFY_MAS");
      assert.ok(!res.findings.some((f) => f.code === "NAFDAC_ALERT_024/2026"));
    });
  }

  for (const ac3n of ["AC3N", "ac3n", " AC3N "]) {
    runCase("alerts_matrix", `024/2026 counterfeit Augmentin batch ${ac3n}`, () => {
      const res = verifyDrugPack(
        makeCleanPack({
          product_name: "Augmentin 625mg Tablets",
          active_ingredient: "Amoxicillin / Clavulanic Acid",
          nafdac_reg_no: "04-1928",
          batch_no: ac3n,
          stated_manufacturer: "GlaxoSmithKline",
        }),
        { lga: "Ilorin South", reference_date: REF_DATE }
      );
      assert.equal(res.verdict, "STOP_DO_NOT_TAKE");
      assert.ok(res.findings.some((f) => f.code === "NAFDAC_ALERT_024/2026"));
    });
  }

  runCase("alerts_matrix", "024/2026 Augmentin missing batch shows INFO reminder", () => {
    const res = verifyDrugPack(
      makeCleanPack({
        product_name: "Augmentin 625mg Tablets",
        active_ingredient: "Amoxicillin / Clavulanic Acid",
        nafdac_reg_no: "04-1928",
        batch_no: null,
        stated_manufacturer: "GlaxoSmithKline Consumer Nigeria PLC",
      }),
      { lga: "Ilorin South", reference_date: REF_DATE }
    );
    assert.equal(res.verdict, "NO_ALERT_VERIFY_MAS");
    assert.ok(res.findings.some((f) => f.code === "CHECK_BATCH_ALERT_024/2026"));
  });

  const lookalikes = [
    "Forzigar", "Foziga", "Forxigaa", "Forxig", "Forxxiga", "Forxaga", "Forxida",
    "Forziga", "Forxigga", "Froxiga", "Forxiag", "Forixga", "Forxige", "Forxiga1",
    "Forrxiga", "Foxiga", "Forxigaz", "Forxigo", "Porxiga", "Farxiga",
  ];
  for (const typo of lookalikes) {
    runCase("lookalike_fuzz", `catch lookalike ${typo} -> Forxiga`, () => {
      const dist = levenshteinDistance(typo.toLowerCase(), "forxiga");
      assert.ok(dist >= 1 && dist <= 2, `${typo} expected edit distance 1..2, got ${dist}`);
      const res = verifyDrugPack(
        makeCleanPack({
          product_name: `${typo} 10mg`,
          active_ingredient: "Dapagliflozin",
          nafdac_reg_no: "A4-9111",
          batch_no: "NEW-1",
          stated_manufacturer: "Unknown Lab",
        }),
        { lga: "Ilorin South", reference_date: REF_DATE }
      );
      assert.equal(res.verdict, "CAUTION_CHECK_FURTHER");
      assert.ok(res.findings.some((f) => f.code === "LOOKALIKE_BRAND_NAME"));
    });
  }

  const nonLookalikes = [
    "Forxiga", "Coartem", "Lonart", "Amoxil", "Panadol", "Flagyl", "Feroglobin",
    "Ciprotab", "Augmentin", "Piriton", "Lumartem", "Amatem", "Emzor", "Paracetamol",
    "Ibuprofen", "Omeprazole", "Metformin", "Amlodipine", "Losartan", "Lisinopril",
  ];
  for (const brand of nonLookalikes) {
    runCase("lookalike_fuzz", `no false lookalike on ${brand}`, () => {
      const res = verifyDrugPack(
        makeCleanPack({
          product_name: `${brand} 500mg`,
          active_ingredient: "Generic",
          nafdac_reg_no: "A4-9112",
          batch_no: "SAFE-1",
          stated_manufacturer: "AstraZeneca",
        }),
        { lga: "Ilorin South", reference_date: REF_DATE }
      );
      assert.ok(!res.findings.some((f) => f.code === "LOOKALIKE_BRAND_NAME"));
    });
  }

  // =========================================================================
  // 5. NAFDAC NRN SYNTAX REGEX EXHAUSTIVE MATRIX
  // =========================================================================
  const validPrefixes: string[] = [];
  for (let i = 1; i <= 19; i++) {
    validPrefixes.push(String(i).padStart(2, "0"));
    validPrefixes.push(`A${i}`);
    validPrefixes.push(`B${i}`);
    validPrefixes.push(`C${i}`);
  }
  for (const prefix of validPrefixes) {
    for (const serial of ["0411", "12345", "123456L"]) {
      const nrn = `${prefix}-${serial}`;
      runCase("nrn_syntax", `valid NRN ${nrn}`, () => {
        assert.equal(isValidNafdacSyntax(nrn), true);
      });
    }
  }

  const invalidNrns = [
    "D4-1234", "E4-1234", "F4-1234", "Z9-1234", "00-1234", "20-1234",
    "A0-1234", "A20-1234", "B0-1234", "C25-1234", "04-123", "04-1234567",
    "041234", "04--1234", "04-12AB", "XYZ-04-1234", "", "-", "04-", "-1234",
    "'; DROP TABLE--", "<script>alert(1)</script>", "04-1234LL", "100-1234",
  ];
  for (const bad of invalidNrns) {
    runCase("nrn_syntax", `invalid NRN "${bad}"`, () => {
      assert.equal(isValidNafdacSyntax(bad), false);
      if (bad.replace(/[^A-Z0-9-]/gi, "").length > 0) {
        const res = verifyDrugPack(
          makeCleanPack({ nafdac_reg_no: bad, batch_no: "SYN-1" }),
          { lga: "Ilorin South", reference_date: REF_DATE }
        );
        // Must downgrade to CAUTION, never STOP on unrecognized syntax alone
        if (!res.findings.some((f) => f.severity === "CRITICAL")) {
          assert.equal(res.verdict, "CAUTION_CHECK_FURTHER");
        }
      }
    });
  }

  // =========================================================================
  // 6. EXPIRY DATE PARSER STRESS MATRIX (All Months x Real Formats + Boundaries)
  // =========================================================================
  const monthNames = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  for (let m = 1; m <= 12; m++) {
    const mm = String(m).padStart(2, "0");
    const mmm = monthNames[m - 1];
    const formats = [
      `2025-${mm}`,
      `2025/${mm}`,
      `2025.${mm}`,
      `${mm}/2025`,
      `${mm}-2025`,
      `15/${mm}/2025`,
      `${mm}/25`,
      `${mmm} 2025`,
      `${mmm}-25`,
      `EXP: ${mmm} 2025`,
      `2025 ${mmm}`,
    ];
    for (const fmt of formats) {
      runCase("expiry_parser", `parse "${fmt}" -> 2025-${mm}`, () => {
        assert.equal(parseExpiryYearMonth(fmt), `2025-${mm}`);
      });
    }
  }

  // Boundary checks against reference_date = 2026-12
  for (const [exp, shouldStop] of [
    ["2026-11", true],
    ["NOV 2026", true],
    ["11/26", true],
    ["30/11/2026", true],
    ["2026-12", false], // Valid through end of expiry month (standard pharma convention)
    ["DEC 2026", false],
    ["12/26", false],
    ["2027-01", false],
    ["JAN 2027", false],
  ] as const) {
    runCase("expiry_boundary", `expiry "${exp}" vs 2026-12 -> stop=${shouldStop}`, () => {
      const res = verifyDrugPack(makeCleanPack({ exp_date: exp }), {
        lga: "Ilorin South",
        reference_date: REF_DATE,
      });
      if (shouldStop) {
        assert.equal(res.verdict, "STOP_DO_NOT_TAKE");
        assert.ok(res.findings.some((f) => f.code === "EXPIRED_PRODUCT"));
      } else {
        assert.equal(res.verdict, "NO_ALERT_VERIFY_MAS");
        assert.ok(!res.findings.some((f) => f.code === "EXPIRED_PRODUCT"));
      }
    });
  }

  const badDates = [
    "", " ", "N/A", "UNREADABLE", "13/2026", "00/2026", "2026-13", "2026-00",
    "FOO 2026", "99-99", "2026", "123456", "31/15/2026", "00/26",
  ];
  for (const bd of badDates) {
    runCase("expiry_invalid", `invalid date "${bd}" -> null`, () => {
      assert.equal(parseExpiryYearMonth(bd), null);
    });
  }

  // =========================================================================
  // 7. FULL 2^6 = 64 STATUTORY & PANEL VISIBILITY TRUTH TABLE
  // =========================================================================
  const bools = [false, true] as const;
  for (const hasNrn of bools) {
    for (const nrnVisible of bools) {
      for (const mfgVisible of bools) {
        for (const hasAddr of bools) {
          for (const isVial of bools) {
            for (const isExpired of bools) {
              runCase(
                "panel_truth_table",
                `nrn=${hasNrn},nrnVis=${nrnVisible},mfgVis=${mfgVisible},addr=${hasAddr},vial=${isVial},exp=${isExpired}`,
                () => {
                  const res = verifyDrugPack(
                    makeCleanPack({
                      nafdac_reg_no: hasNrn ? "04-0411" : null,
                      nrn_panel_visible: nrnVisible,
                      manufacturer_panel_visible: mfgVisible,
                      has_physical_factory_address: hasAddr,
                      is_small_blister_or_vial: isVial,
                      exp_date: isExpired ? "2025-06" : "2028-06",
                    }),
                    { lga: "Ilorin South", reference_date: REF_DATE }
                  );

                  const expectMissingAddr = !hasAddr && mfgVisible && !isVial;
                  assert.equal(
                    res.findings.some((f) => f.code === "MISSING_PHYSICAL_ADDRESS"),
                    expectMissingAddr
                  );

                  if (isExpired) {
                    assert.equal(res.verdict, "STOP_DO_NOT_TAKE");
                  } else if (expectMissingAddr || (!hasNrn && nrnVisible)) {
                    assert.equal(res.verdict, "CAUTION_CHECK_FURTHER");
                  } else if (!hasNrn && !nrnVisible) {
                    assert.equal(res.verdict, "INCOMPLETE_PHOTO");
                  } else {
                    assert.equal(res.verdict, "NO_ALERT_VERIFY_MAS");
                  }
                }
              );
            }
          }
        }
      }
    }
  }

  // =========================================================================
  // 8. MAS VENDOR ROUTING MATRIX
  // =========================================================================
  for (const vendor of seedData.mas_vendors) {
    for (const hint of [
      vendor.vendor,
      vendor.vendor.toUpperCase(),
      vendor.vendor.toLowerCase(),
      `Verify with ${vendor.vendor} SMS`,
    ]) {
      runCase("mas_routing", `route ${hint} -> ${vendor.shortcode}`, () => {
        const res = verifyDrugPack(
          makeCleanPack({ has_mas_scratch_panel: true, mas_vendor_hint: hint }),
          { lga: "Ilorin South", reference_date: REF_DATE }
        );
        assert.equal(res.next_actions.mas_sms_route?.shortcode, vendor.shortcode);
        assert.equal(res.next_actions.mas_sms_route?.sms_uri, `sms:${vendor.shortcode}`);
      });
    }
  }

  for (const unknownHint of [null, "", "Unknown Vendor", "Scratch Here"]) {
    runCase("mas_routing", `unknown hint "${unknownHint}" never guesses Sproxil`, () => {
      const res = verifyDrugPack(
        makeCleanPack({ has_mas_scratch_panel: true, mas_vendor_hint: unknownHint }),
        { lga: "Ilorin South", reference_date: REF_DATE }
      );
      assert.equal(res.next_actions.mas_sms_route?.shortcode, null);
      assert.equal(res.next_actions.mas_sms_route?.all_providers.length, 5);
    });
  }

  runCase("mas_routing", "no scratch panel suppresses MAS route", () => {
    const res = verifyDrugPack(
      makeCleanPack({ has_mas_scratch_panel: false, mas_vendor_hint: "Sproxil" }),
      { lga: "Ilorin South", reference_date: REF_DATE }
    );
    assert.equal(res.next_actions.mas_sms_route, undefined);
  });

  // =========================================================================
  // 9. SHARED 48H LGA OUTBREAK RADAR STRESS & ISOLATION SUITE (All 16 Kwara LGAs)
  // =========================================================================
  resetLocalRadarStore();
  const baseNow = Date.now();

  // 9a. Every Kwara LGA tracks independently
  for (const lga of seedData.kwara_lgas) {
    await runCaseAsync("lga_radar", `isolated 3-device cluster in ${lga}`, async () => {
      const batch = `ISO-${lga.slice(0, 3).toUpperCase()}-01`;
      const s1 = await checkAndRecordRadarSighting({
        lga,
        ward: "Central",
        productName: "Suspect Amoxicillin",
        activeIngredient: "Amoxicillin",
        batchNo: batch,
        hasAnomaly: true,
        deviceId: `dev-1-${lga}`,
        nowMs: baseNow,
      });
      assert.equal(s1.unique_sightings_48h, 1);
      assert.equal(s1.cluster_active, false);

      // Clean scan must NOT increment count
      const sClean = await checkAndRecordRadarSighting({
        lga,
        ward: "Central",
        productName: "Suspect Amoxicillin",
        activeIngredient: "Amoxicillin",
        batchNo: batch,
        hasAnomaly: false,
        deviceId: `dev-clean-${lga}`,
        nowMs: baseNow,
      });
      assert.equal(sClean.unique_sightings_48h, 1);

      // Same device repeating 3 times stays 1/3
      for (let rep = 0; rep < 3; rep++) {
        const sDup = await checkAndRecordRadarSighting({
          lga,
          ward: "Central",
          productName: "Suspect Amoxicillin",
          activeIngredient: "Amoxicillin",
          batchNo: batch,
          hasAnomaly: true,
          deviceId: `dev-1-${lga}`,
          nowMs: baseNow + rep * 1000,
        });
        assert.equal(sDup.unique_sightings_48h, 1);
        assert.equal(sDup.duplicate_suppressed, true);
      }

      await checkAndRecordRadarSighting({
        lga,
        ward: "Market",
        productName: "Suspect Amoxicillin",
        activeIngredient: "Amoxicillin",
        batchNo: batch,
        hasAnomaly: true,
        deviceId: `dev-2-${lga}`,
        nowMs: baseNow + 60_000,
      });

      const s3 = await checkAndRecordRadarSighting({
        lga,
        ward: "Station",
        productName: "Suspect Amoxicillin",
        activeIngredient: "Amoxicillin",
        batchNo: batch,
        hasAnomaly: true,
        deviceId: `dev-3-${lga}`,
        nowMs: baseNow + 120_000,
      });
      assert.equal(s3.unique_sightings_48h, 3);
      assert.equal(s3.cluster_active, true);
      assert.equal(s3.wards.length, 3);
    });
  }

  // 9b. 48-hour rolling TTL expiration boundary (47h59m kept vs 48h01m pruned)
  await runCaseAsync("lga_radar", "48h window expiry boundary pruning", async () => {
    resetLocalRadarStore();
    const t0 = 1_800_000_000_000;
    const h47m59 = 47 * 3600 * 1000 + 59 * 60 * 1000;
    const h48m01 = 48 * 3600 * 1000 + 60 * 1000;

    await checkAndRecordRadarSighting({
      lga: "Ilorin South",
      productName: "Batch Expiry Test",
      activeIngredient: "Paracetamol",
      batchNo: "TTL-01",
      hasAnomaly: true,
      deviceId: "ttl-dev-1",
      nowMs: t0,
    });
    await checkAndRecordRadarSighting({
      lga: "Ilorin South",
      productName: "Batch Expiry Test",
      activeIngredient: "Paracetamol",
      batchNo: "TTL-01",
      hasAnomaly: true,
      deviceId: "ttl-dev-2",
      nowMs: t0 + 10_000,
    });

    // At 47h59m later: 2 old + 1 new = 3 -> CLUSTER ACTIVE
    const at4759 = await checkAndRecordRadarSighting({
      lga: "Ilorin South",
      productName: "Batch Expiry Test",
      activeIngredient: "Paracetamol",
      batchNo: "TTL-01",
      hasAnomaly: true,
      deviceId: "ttl-dev-3",
      nowMs: t0 + h47m59,
    });
    assert.equal(at4759.unique_sightings_48h, 3);
    assert.equal(at4759.cluster_active, true);

    // At 48h01m after t0: ttl-dev-1 & ttl-dev-2 expired; only ttl-dev-3 + new ttl-dev-4 remain = 2
    const at4801 = await checkAndRecordRadarSighting({
      lga: "Ilorin South",
      productName: "Batch Expiry Test",
      activeIngredient: "Paracetamol",
      batchNo: "TTL-01",
      hasAnomaly: true,
      deviceId: "ttl-dev-4",
      nowMs: t0 + h48m01,
    });
    assert.equal(at4801.unique_sightings_48h, 2);
    assert.equal(at4801.cluster_active, false);

    const feed = await listActiveRadarItems(t0 + h48m01);
    assert.equal(feed.items.length, 1);
    assert.equal(feed.items[0].unique_sightings_48h, 2);
  });
  resetLocalRadarStore();

  // =========================================================================
  // 10. ZOD SCHEMA & ADVERSARIAL API CONTRACT FUZZING
  // =========================================================================
  const validB64 = "A".repeat(100);
  for (const mime of ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"] as const) {
    runCase("schema_fuzz", `accepts 1-photo & 2-photo ${mime}`, () => {
      assert.equal(
        ScanRequestSchema.safeParse({
          mode: "image",
          lga: "Ilorin South",
          images: [{ base64: validB64, mime_type: mime }],
        }).success,
        true
      );
      assert.equal(
        ScanRequestSchema.safeParse({
          mode: "image",
          lga: "Ilorin South",
          images: [
            { base64: validB64, mime_type: mime },
            { base64: validB64, mime_type: mime },
          ],
        }).success,
        true
      );
      assert.equal(
        ScanRequestSchema.safeParse({
          mode: "image",
          lga: "Ilorin South",
          image_base64: validB64,
          image_mime_type: mime,
        }).success,
        true
      );
    });
  }

  const badRequests: Array<[string, unknown]> = [
    ["null body", null],
    ["empty object", {}],
    ["unknown mode", { mode: "magic" }],
    ["removed fixture mode", { mode: "fixture", fixture_id: "alert_sa01" }],
    ["3 photos exceeds max(2)", { mode: "image", images: [1, 2, 3].map(() => ({ base64: validB64, mime_type: "image/jpeg" })) }],
    ["0 photos", { mode: "image", images: [] }],
    ["svg mime rejected", { mode: "image", images: [{ base64: validB64, mime_type: "image/svg+xml" }] }],
    ["pdf mime rejected", { mode: "image", images: [{ base64: validB64, mime_type: "application/pdf" }] }],
    ["short base64", { mode: "image", images: [{ base64: "abc", mime_type: "image/jpeg" }] }],
    ["huge lga", { mode: "manual", manual_pack: {}, lga: "X".repeat(120) }],
    ["short device_id", { mode: "manual", manual_pack: {}, device_id: "12" }],
  ];
  for (const [label, payload] of badRequests) {
    runCase("schema_fuzz", `rejects ${label}`, () => {
      assert.equal(ScanRequestSchema.safeParse(payload).success, false);
    });
  }

  runCase("schema_fuzz", "ExtractionSchema rejects missing required field", () => {
    const partial = { is_medicine_pack: true, image_quality: "good" };
    assert.equal(ExtractionSchema.safeParse(partial).success, false);
  });

  // =========================================================================
  // 11. HONESTY, WARM ANSWER CONSISTENCY, OCR NORMALIZATION & GREENBOOK COMPARATOR
  // =========================================================================
  for (const [raw, expected] of [
    ["O4-0411", "04-0411"],
    ["04\u20140411", "04-0411"],
    ["NAFDAC REG NO: 04-0411", "04-0411"],
    ["NAFDAC-04-1234", "04-1234"],
    ["04-643O", "04-6430"],
    ["A11 – 0947", "A11-0947"],
    ["O4-643I", "04-6431"],
  ] as const) {
    runCase("ocr_normalization", `normalize "${raw}" -> "${expected}"`, () => {
      assert.equal(normalizeRegNo(raw), expected);
    });
  }

  runCase("greenbook_comparison", "cloned 04-6433 emits mismatch comparison object", () => {
    const res = verifyDrugPack(
      makeCleanPack({
        product_name: "PROJEANIL",
        active_ingredient: "Proguanil",
        nafdac_reg_no: "04-6433",
        batch_no: "BN600",
        stated_manufacturer: "APPLE KING INDUSTRY PVC",
      }),
      { lga: "Ilorin South", reference_date: REF_DATE }
    );
    assert.equal(res.greenbook_comparison?.reg_no, "04-6433");
    assert.equal(res.greenbook_comparison?.match, false);
    assert.equal(res.greenbook_comparison?.official_product, "Feroglobin B12 Capsules");
  });

  runCase("greenbook_comparison", "genuine 04-0411 emits matched comparison object", () => {
    const res = verifyDrugPack(makeCleanPack(), {
      lga: "Ilorin South",
      reference_date: REF_DATE,
    });
    assert.equal(res.greenbook_comparison?.reg_no, "04-0411");
    assert.equal(res.greenbook_comparison?.match, true);
  });

  await runCaseAsync("rate_limiter", "blocks after limit and resets after window", async () => {
    resetLocalRateLimit();
    const t0 = 1_800_000_000_000;
    for (let i = 1; i <= 5; i++) {
      const dec = await checkVisionRateLimit("rl-client-1", t0 + i * 1000, 5);
      assert.equal(dec.allowed, true);
      assert.equal(dec.remaining, 5 - i);
    }
    const blocked = await checkVisionRateLimit("rl-client-1", t0 + 10_000, 5);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retry_after_seconds > 0);
    // Different client remains unaffected
    const other = await checkVisionRateLimit("rl-client-2", t0 + 10_000, 5);
    assert.equal(other.allowed, true);
    // Original client allowed again after 10m window expires
    const reset = await checkVisionRateLimit("rl-client-1", t0 + 601_000, 5);
    assert.equal(reset.allowed, true);
    resetLocalRateLimit();
  });

  const honestyScenarios: Array<{ id: string; pack: VisionExtractedPack }> = [
    {
      id: "alert_042_bppl",
      pack: makeCleanPack({
        product_name: "BPPL Artemether/Lumefantrine 80mg/480mg",
        active_ingredient: "Artemether/Lumefantrine",
        nafdac_reg_no: "02-3457",
        batch_no: "BP5203",
        stated_manufacturer: "Bandaram Pharma Packteh Ltd",
        has_mas_scratch_panel: false,
      }),
    },
    {
      id: "cloned_04_6433_projeanil",
      pack: makeCleanPack({
        product_name: "Projeanil (Proguanil 100mg)",
        active_ingredient: "Proguanil",
        nafdac_reg_no: "04-6433",
        batch_no: "BN600",
        stated_manufacturer: "Apple King Industry PVC",
        has_mas_scratch_panel: false,
      }),
    },
    {
      id: "genuine_feroglobin",
      pack: makeCleanPack({
        product_name: "Feroglobin B12 Capsules",
        active_ingredient: "Iron / Vitamin B12",
        nafdac_reg_no: "04-6433",
        batch_no: "FG-2026B",
        stated_manufacturer: "Vitabiotics Nigeria Ltd",
        has_mas_scratch_panel: false,
      }),
    },
    {
      id: "genuine_lonart_mas",
      pack: makeCleanPack({
        product_name: "Lonart DS Tablets",
        active_ingredient: "Artemether/Lumefantrine",
        nafdac_reg_no: "04-9927",
        batch_no: "LN-2026A",
        stated_manufacturer: "Bliss GVS Pharma Ltd",
        has_mas_scratch_panel: true,
        mas_vendor_hint: "Sproxil",
      }),
    },
    {
      id: "unlabeled_amoxicillin",
      pack: makeCleanPack({
        product_name: "Unlabeled Amoxicillin 500mg",
        active_ingredient: "Amoxicillin",
        nafdac_reg_no: null,
        batch_no: "KW-8821",
        stated_manufacturer: "Unknown Wholesale Carton",
        has_physical_factory_address: false,
        has_mas_scratch_panel: false,
      }),
    },
  ];

  for (const scenario of honestyScenarios) {
    runCase("honesty_invariants", `${scenario.id} warm, honest, consistent answer`, () => {
      const res = verifyDrugPack(scenario.pack, { lga: "Ilorin South", reference_date: REF_DATE });
      assert.ok(!/100%|guaranteed safe|chemically genuine/i.test(res.headline));
      assert.ok(!/100%|guaranteed safe|chemically genuine/i.test(res.next_step_summary));
      assert.ok(!/!/.test(res.headline), "Headlines must remain calm with zero exclamation marks");
      for (const f of res.findings) {
        assert.ok(f.title && f.title.length >= 8, `Finding ${f.code} missing plain-English title`);
      }
      assert.equal(res.next_actions.adr_sms_route.shortcode, "20543");
      if (res.verdict === "STOP_DO_NOT_TAKE" || res.verdict === "CAUTION_CHECK_FURTHER") {
        assert.equal(res.next_actions.nafdac_report_packet?.email_to, "sf.alert@nafdac.gov.ng");
        assert.equal(res.next_actions.nafdac_report_packet?.phone_complaints, "0800-1-623322");
      }
      const wrapped = buildScanResponse({
        scanId: "TST-001",
        modeUsed: "manual",
        lga: "Ilorin South",
        visionMs: 0,
        rulesMs: 1,
        totalMs: 1,
        extracted: scenario.pack,
        verification: res,
      });
      assert.equal(wrapped.record_for_client_log.verdict, res.verdict);
    });
  }

  const elapsedMs = Math.round(performance.now() - startedAt);
  console.log(`\nexhaustive (${elapsedMs}ms):`);
  for (const [suite, count] of Object.entries(suiteCounts)) {
    console.log(`  - ${suite}: ${count} passed`);
  }
  console.log(`exhaustive: ${totalCases} passed`);
}

main().catch((err) => {
  console.error("EXHAUSTIVE SUITE FAILED:", err);
  process.exit(1);
});
