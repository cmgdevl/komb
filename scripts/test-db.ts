// Runs the radar and the lookup log against a real Postgres (DATABASE_URL), then deletes its rows.
// Skips when DATABASE_URL is not set, so `npm test` and CI do not need a database.
import { randomBytes } from "node:crypto";
import { closeDatabase, db, hasDatabase } from "../lib/db";
import { getLookupByScanId, lookupInsights, recordLookup } from "../lib/lookups";
import { checkAndRecordRadarSighting, listActiveRadarItems } from "../lib/radar-store";
import {
  countSafetyReports,
  listSafetyReports,
  submitSafetyReport,
  updateSafetyReportStatus,
} from "../lib/reports";
import {
  countActiveSubscriptions,
  deactivateLgaSubscription,
  upsertLgaSubscription,
} from "../lib/subscriptions";
import type { ScanResponse } from "../lib/schemas";

let failures = 0;
function check(ok: boolean, label: string) {
  console.log(`${ok ? "PASS" : "FAIL"} ${label}`);
  if (!ok) failures++;
}

async function main() {
  if (!hasDatabase()) {
    console.log("test:db skipped: DATABASE_URL is not set");
    return;
  }
  const tag = randomBytes(3).toString("hex");
  const lga = `Komb Test ${tag}`;
  const batch = `TST${tag.toUpperCase()}`;
  const base = { lga, productName: "Testamol 500", batchNo: batch, hasAnomaly: true };

  try {
    const first = await checkAndRecordRadarSighting({ ...base, ward: "Ward A", deviceId: `phone-1-${tag}` });
    check(first.backend === "postgres", `backend is postgres (got ${first.backend})`);
    check(first.unique_sightings_48h === 1 && first.counted_this_device, "first phone counts 1/3");

    const repeat = await checkAndRecordRadarSighting({ ...base, deviceId: `phone-1-${tag}` });
    check(repeat.unique_sightings_48h === 1 && repeat.duplicate_suppressed, "same phone again stays 1/3");

    const clean = await checkAndRecordRadarSighting({ ...base, hasAnomaly: false, deviceId: `phone-9-${tag}` });
    check(clean.unique_sightings_48h === 1 && !clean.counted_this_device, "a clean read does not vote");

    await checkAndRecordRadarSighting({ ...base, ward: "Ward B", deviceId: `phone-2-${tag}` });
    const third = await checkAndRecordRadarSighting({ ...base, deviceId: `phone-3-${tag}` });
    check(third.unique_sightings_48h === 3 && third.cluster_active, "three phones raise a cluster");

    const old = Date.now() - 49 * 60 * 60 * 1000;
    const stale = await checkAndRecordRadarSighting({
      ...base,
      lga: `${lga} old`,
      deviceId: `phone-1-${tag}`,
      nowMs: old,
    });
    check(stale.counted_this_device, "a sighting recorded 49h ago");
    const fresh = await checkAndRecordRadarSighting({ ...base, lga: `${lga} old`, deviceId: `phone-1-${tag}` });
    check(fresh.counted_this_device && fresh.unique_sightings_48h === 1, "after 48h the same phone counts again");

    const feed = await listActiveRadarItems();
    const item = feed.items.find((i) => i.batch === batch && i.lga === lga);
    check(feed.backend === "postgres" && Boolean(item), "feed lists the batch");
    check(Boolean(item?.cluster_active) && item?.unique_sightings_48h === 3, "feed shows 3/3 and cluster");
    check(JSON.stringify(item?.wards.sort()) === JSON.stringify(["Ward A", "Ward B"]), "feed keeps wards");

    const response = {
      scan_id: `TEST-${tag}`,
      mode_used: "manual",
      vision_cache_hit: false,
      extracted: {
        product_name: "Testamol 500",
        nafdac_reg_no: "04-0000",
        batch_no: batch,
        stated_manufacturer: "Test Pharma",
      },
      verification: {
        verdict: "CAUTION_CHECK_FURTHER",
        findings: [
          { severity: "WARNING", code: "TEST_WARNING" },
          { severity: "INFO", code: "TEST_INFO" },
        ],
        radar: { counted_this_device: false },
      },
    } as unknown as ScanResponse;
    const before = (await lookupInsights(7))?.total_checks ?? 0;
    const stored = await recordLookup(response, { lga, ward: " ", deviceHash: `hash-${tag}` });
    check(stored, "lookup recorded");
    const pool = await db();
    const row = await pool.query("SELECT * FROM scan_lookups WHERE scan_id = $1", [`TEST-${tag}`]);
    check(row.rowCount === 1, "lookup row exists");
    check(row.rows[0]?.ward === null, "blank ward stored as null");
    check(JSON.stringify(row.rows[0]?.reasons) === JSON.stringify(["TEST_WARNING"]), "reasons skip INFO notes");
    const after = await lookupInsights(7);
    check((after?.total_checks ?? 0) === before + 1, "insights count the new lookup");
    check(Boolean(after?.by_lga.find((l) => l.lga === lga && l.flagged === 1)), "insights group by LGA with flags");

    const beforeReports = await countSafetyReports();
    const submitted = await submitSafetyReport(
      {
        scan_id: `TEST-${tag}`,
        lga,
        ward: "Tanke",
        product_name: "BPPL Artemether/Lumefantrine",
        nafdac_reg_no: "02-3457",
        batch_no: "BP5203",
        exp_date: "2027-09",
        stated_manufacturer: "Bandaram Pharma Packteh Ltd",
        verdict: "STOP_DO_NOT_TAKE",
        findings: ["NAFDAC_ALERT_042/2026"],
        reporter_note: "Bought at roadside chemist",
      },
      `hash-${tag}`
    );
    check(submitted.persisted && submitted.report_id.startsWith("KMB-RPT-"), "safety report saved");
    const afterReports = await countSafetyReports();
    check(afterReports.total === beforeReports.total + 1 && afterReports.open === beforeReports.open + 1, "report counts incremented");
    const listedReports = await listSafetyReports(20);
    check(listedReports.some((r) => r.report_id === submitted.report_id && r.status === "submitted"), "safety report appears in list");
    const updatedStatus = await updateSafetyReportStatus(submitted.report_id, "forwarded_to_nafdac");
    check(updatedStatus, "safety report status updated");
    const afterForward = await countSafetyReports();
    check(afterForward.open === beforeReports.open, "forwarded report leaves open count");

    const receipt = await getLookupByScanId(`TEST-${tag}`);
    check(receipt === null, "invalid prefix scan_id rejected safely");
    const validScanId = `KMB-${tag.toUpperCase()}`;
    await recordLookup({ ...response, scan_id: validScanId } as unknown as ScanResponse, {
      lga,
      ward: "Tanke",
      deviceHash: `hash-${tag}`,
    });
    const loadedReceipt = await getLookupByScanId(validScanId);
    check(Boolean(loadedReceipt && loadedReceipt.scan_id === validScanId && loadedReceipt.lga === lga), "shareable lookup receipt loads by scan_id");

    const subEmail = `komb-test-${tag}@example.ng`;
    const beforeSubs = await countActiveSubscriptions();
    const createdSub = await upsertLgaSubscription({ lga: "Ilorin South", channel: "email", destination: subEmail });
    check(createdSub.persisted && createdSub.active, "LGA alert subscription saved");
    check((await countActiveSubscriptions()) === beforeSubs + 1, "active subscription count incremented");
    const removedSub = await deactivateLgaSubscription({ lga: "Ilorin South", channel: "email", destination: subEmail });
    check(removedSub && (await countActiveSubscriptions()) === beforeSubs, "LGA alert subscription deactivated");

    await pool.query(
      `INSERT INTO greenbook_cache (reg_no, found, record, checked_at)
       VALUES ($1, true, $2, now())
       ON CONFLICT (reg_no) DO UPDATE SET found = true, record = $2, checked_at = now()`,
      [`T9-${tag}`, JSON.stringify({ nafdac_reg_no: `T9-${tag}`, product_name: "CacheTest" })]
    );
    const cacheRow = await pool.query("SELECT found, record FROM greenbook_cache WHERE reg_no = $1", [`T9-${tag}`]);
    check(cacheRow.rowCount === 1 && cacheRow.rows[0]?.found === true, "greenbook_cache persists records");
  } finally {
    const pool = await db();
    await pool.query("DELETE FROM radar_sightings WHERE lga LIKE $1", [`${lga}%`]);
    await pool.query("DELETE FROM scan_lookups WHERE scan_id IN ($1, $2)", [`TEST-${tag}`, `KMB-${tag.toUpperCase()}`]);
    await pool.query("DELETE FROM safety_reports WHERE lga = $1", [lga]);
    await pool.query("DELETE FROM lga_subscriptions WHERE destination = $1", [`komb-test-${tag}@example.ng`]);
    await pool.query("DELETE FROM greenbook_cache WHERE reg_no = $1", [`T9-${tag}`]);
    await closeDatabase();
  }

  if (failures > 0) {
    console.error(`test:db: ${failures} failed`);
    process.exit(1);
  }
  console.log("test:db: all passed");
}

main().catch(async (err) => {
  console.error(err);
  await closeDatabase().catch(() => undefined);
  process.exit(1);
});
