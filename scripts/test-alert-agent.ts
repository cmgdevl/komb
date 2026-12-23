import assert from "node:assert/strict";
import { classifyAlertWithLiveGuardrails, guardReviewedNumbers, parseOfflineFallback } from "../lib/alert-ingest";
import { db, closeDatabase, hasDatabase } from "../lib/db";
import { alertQueueStatus, approvedAlerts, keepNumbersInNotice, pageText, parseListing, reviewAlert, runAlertWatch } from "../lib/alert-watch";
import { verifyDrugPack } from "../lib/verification-engine";
import type { VisionExtractedPack } from "../lib/schemas";

let passed = 0;
const ok = (name: string) => {
  passed++;
  console.log(`ok   ${name}`);
};

const listingHtml = `
  <a href="https://nafdac.gov.ng/public-alert-no-044-2026-alert-on-falsified-zentamol-500mg/">044</a>
  <a href="https://nafdac.gov.ng/public-alert-no-044-2026-alert-on-falsified-zentamol-500mg/">again</a>
  <a href="https://nafdac.gov.ng/public-alert-no-042-2026-alert-on-bppl/">042</a>
  <a href="https://nafdac.gov.ng/public-alert-no-012-2025-old-alert/">old</a>`;
const listed = parseListing(listingHtml, 2026);
assert.deepEqual(listed.map((l) => l.alert_id), ["044/2026", "042/2026"]);
ok("listing: this year's alerts, newest first, no repeats");

const notice = pageText(`<html><nav>Menu</nav><article><h1>Public Alert No. 044/2026</h1><p>Falsified Zentamol 500mg, NAFDAC Reg. No. A4-9912, Batch ZT2207.</p><p>Was this helpful? Yes No</p><footer>Contact us 0800</footer></article></html>`);
assert.ok(notice.includes("A4-9912") && notice.includes("ZT2207") && !notice.includes("Contact us") && !notice.includes("Menu"), notice);
ok("notice text: alert body only, no menu or footer");

const { data: kept, dropped } = keepNumbersInNotice(
  { mentioned_reg_numbers: ["A4-9912", "A4-7777"], affected_batches: ["ZT 2207", "ZT9999"] },
  notice
);
assert.deepEqual(kept.mentioned_reg_numbers, ["A4-9912"]);
assert.deepEqual(kept.affected_batches, ["ZT 2207"]);
assert.deepEqual(dropped, ["A4-7777", "ZT9999"]);
ok("guardrail: numbers the model invented are dropped");

const agentAlert = {
  alert_id: "044/2026",
  date_issued: "2026-12-18",
  severity: "FALSIFIED",
  product_name: "Zentamol 500mg Tablets",
  active_ingredient: "Paracetamol",
  fabricated_reg_numbers: ["A4-9912"],
  cloned_reg_numbers: [] as string[],
  affected_batches: ["ZT2207", "ALL"],
  stated_manufacturer: "Emzor Pharmaceutical Industries Ltd",
  mimicked_brands: [] as string[],
  red_flags: ["Fabricated registration number"],
  source_url: "https://nafdac.gov.ng/public-alert-no-044-2026-alert-on-falsified-zentamol-500mg/",
  pattern_of: null,
  source: "nafdac",
} as unknown as NonNullable<Parameters<typeof verifyDrugPack>[1]["extra_alerts"]>[number];

const pack = (over: Partial<VisionExtractedPack>): VisionExtractedPack =>
  ({
    is_medicine_pack: true,
    image_quality: "good",
    product_name: "Zentamol 500",
    active_ingredient: "Paracetamol",
    strength: "500mg",
    nafdac_reg_no: "A4-1000",
    batch_no: "ZT1000",
    mfg_date: "2025-01",
    exp_date: "2028-01",
    stated_manufacturer: "Emzor Pharmaceutical Industries Ltd",
    nrn_panel_visible: true,
    manufacturer_panel_visible: true,
    is_small_blister_or_vial: false,
    has_mas_scratch_panel: false,
    mas_vendor: null,
    low_confidence_fields: [],
    ...over,
  }) as VisionExtractedPack;
const ctx = { lga: "Ilorin South", reference_date: "2026-12", extra_alerts: [agentAlert] };

const byNumber = verifyDrugPack(pack({ nafdac_reg_no: "A4-9912" }), ctx);
assert.equal(byNumber.verdict, "STOP_DO_NOT_TAKE");
const hit = byNumber.findings.find((f) => f.code === "NAFDAC_ALERT_044/2026");
assert.ok(hit && hit.source_kind === "nafdac" && hit.title === "Matched NAFDAC alert 044/2026", hit?.title);
ok("approved alert: its fabricated number stops the pack, named as a NAFDAC alert");

assert.equal(verifyDrugPack(pack({ batch_no: "ZT2207" }), ctx).verdict, "STOP_DO_NOT_TAKE");
ok("approved alert: its batch on the same product stops the pack");

const nameOnly = verifyDrugPack(pack({}), ctx);
assert.ok(!nameOnly.findings.some((f) => f.code === "NAFDAC_ALERT_044/2026"), "name and maker alone never match an agent alert");
ok("approved alert: name, maker and an \"ALL\" batch alone never stop a pack");

assert.ok(!verifyDrugPack(pack({ nafdac_reg_no: "A4-9912" }), { lga: "Ilorin South", reference_date: "2026-12" }).findings.some((f) => f.code === "NAFDAC_ALERT_044/2026"));
ok("without approval the alert is not used");

async function reviewGuardrail() {
  const reviewed = {
    alert_id: "950/2026",
    date_issued: "2026-12-20",
    severity: "COUNTERFEIT",
    product_name: "Projeanil Capsules",
    active_ingredient: "Ferrous fumarate",
    fabricated_reg_numbers: ["04-6433", "A4-0001"],
    cloned_reg_numbers: [],
    affected_batches: ["PJ01"],
    stated_manufacturer: "Unknown Lab",
    mimicked_brands: [],
    red_flags: ["Reviewer edit"],
    source_url: "https://nafdac.gov.ng/test-950",
  };
  const { record, notes } = await guardReviewedNumbers(reviewed);
  assert.deepEqual(record.fabricated_reg_numbers, ["A4-0001"]);
  assert.deepEqual(record.cloned_reg_numbers, ["04-6433"]);
  assert.ok(notes.some((n) => n.includes("04-6433") && n.includes("moved from fabricated to cloned")));
  const genuine = verifyDrugPack(
    pack({ product_name: "Feroglobin B12 Capsules", active_ingredient: "Iron, Vitamin B12", nafdac_reg_no: "04-6433", stated_manufacturer: "Vitabiotics Nigeria Ltd" }),
    { lga: "Ilorin South", reference_date: "2026-12", extra_alerts: [{ ...record, source: "nafdac" }] }
  );
  assert.ok(!genuine.findings.some((f) => f.code === "NAFDAC_ALERT_950/2026"), "a reviewer edit never blocks the genuine owner of a number");
  ok("review guardrail: a genuine product's number filed as fabricated is moved to cloned");
}

async function queue() {
  if (!hasDatabase()) {
    console.log("skip queue tests: DATABASE_URL is not set");
    return;
  }
  await alertQueueStatus();
  const p = await db();
  await p.query("DELETE FROM alert_queue WHERE alert_id IN ('944/2026', '945/2026')");
  await p.query(
    `INSERT INTO alert_queue (alert_id, title, source_url, model, record, audit_notes)
     VALUES ($1, 'test', $2, 'test', $3, '{}'), ($4, 'test', $2, 'test', $5, '{}')`,
    [
      "944/2026",
      agentAlert.source_url,
      JSON.stringify({ ...agentAlert, alert_id: "944/2026" }),
      "945/2026",
      JSON.stringify({ ...agentAlert, alert_id: "945/2026" }),
    ]
  );
  let status = await alertQueueStatus();
  assert.ok(status && status.items.some((i) => i.alert_id === "944/2026" && i.status === "pending"));
  assert.ok(!(await approvedAlerts()).some((a) => a.alert_id === "944/2026"), "pending alerts are not used");
  ok("queue: a found alert waits as pending and is not used");

  assert.equal(await reviewAlert("944/2026", "approve", { affected_batches: ["ZT2207", "ZT9900"] }), true);
  assert.equal(await reviewAlert("945/2026", "reject"), true);
  assert.equal(await reviewAlert("999/2026", "approve"), false);
  const approved = await approvedAlerts();
  const approved944 = approved.find((a) => a.alert_id === "944/2026");
  assert.ok(approved944 && approved944.affected_batches.includes("ZT9900") && !approved.some((a) => a.alert_id === "945/2026"));
  status = await alertQueueStatus();
  assert.ok(status!.approved >= 1 && status!.rejected >= 1 && Array.isArray(status!.runs));
  ok("queue: approved alerts accept reviewer overrides and go live; rejected ones stay excluded");

  const notes944 = await p.query<{ audit_notes: string[] }>("SELECT audit_notes FROM alert_queue WHERE alert_id = '944/2026'");
  assert.ok(
    notes944.rows[0].audit_notes.some((n) => /^REVIEW \d{4}-\d{2}-\d{2}T.*approved, edited affected_batches$/.test(n)),
    "each review decision is logged with its time and the fields edited"
  );
  ok("queue: every review decision is logged with its time and edits");

  const holder = await p.connect();
  const savedKey = process.env.GEMINI_API_KEY;
  try {
    await holder.query("SELECT pg_advisory_lock(70442026)");
    process.env.GEMINI_API_KEY = "test-key-not-used";
    const skipped = await runAlertWatch();
    assert.equal(skipped.skipped, "another_run_in_progress");
    assert.equal(skipped.queued.length, 0);
  } finally {
    await holder.query("SELECT pg_advisory_unlock(70442026)");
    holder.release();
    if (savedKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = savedKey;
  }
  ok("watcher lock: a second instance skips while one run is in progress");

  const liveGuardrail = await classifyAlertWithLiveGuardrails(
    parseOfflineFallback(
      [
        "Public Alert No. 088/2026 - Counterfeit Syrup",
        "Released: 2026-12-20",
        "Product Name: FakeCough Syrup",
        "Active Ingredient: Dextromethorphan",
        "Purported Manufacturer: Unknown Lab",
        "NAFDAC Registration Number: 04-7953",
        "Batch Number: FC01",
      ].join("\n")
    ),
    "https://nafdac.gov.ng/test-088",
    async (nrn) =>
      nrn === "04-7953"
        ? { product_name: "Emgyl 400 Tablets", active_ingredient: "Metronidazole", manufacturer: "Emzor Pharmaceutical Industries Ltd" }
        : null
  );
  assert.deepEqual(liveGuardrail.normalizedRecord.cloned_reg_numbers, ["04-7953"]);
  assert.deepEqual(liveGuardrail.normalizedRecord.fabricated_reg_numbers, []);
  ok("live guardrail: non-seed Greenbook owner routes NRN to cloned_reg_numbers");

  await p.query("DELETE FROM alert_queue WHERE alert_id IN ('944/2026', '945/2026')");
  await closeDatabase();
}

reviewGuardrail()
  .then(queue)
  .then(() => console.log(`test:agent: ${passed} passed`))
  .catch((err) => {
    console.error("FAIL", err);
    process.exit(1);
  });
