import seed from "../data/komb-seed-data.json";
import { entityMatches, getCoreEntityTokens, getProductTokens, normalizeText } from "../lib/verification-engine";

// Proves the fictional sample dataset cannot be mistaken for a real NAFDAC
// record, or harm one. It searches the live NAFDAC Greenbook (its search covers
// product names, registration numbers and company names) and checks that:
//   1. no real record carries a sample registration number;
//   2. no real product name contains a sample brand word;
//   3. no real company matches a sample company by the engine's own matcher,
//      so the sample blacklist can never flag a real company;
//   4. each sample alert links to the real NAFDAC alert whose pattern it copies.
// Needs network; not part of `npm test`.
//
//   npm run check:sample-data

const UA = "komb-sample-check/1.0";
// Only the fictional records are checked here; the real NAFDAC records sit beside them.
const SAMPLE = {
  greenbook_registry: seed.greenbook_registry.filter((r) => r.source === "sample"),
  nafdac_alerts: seed.nafdac_alerts.filter((a) => a.source === "sample"),
  blacklisted_manufacturers: seed.blacklisted_manufacturers.filter((b) => b.source === "sample"),
};
const PAGE = 1000;
const MAX_ROWS = 5000;
const results: Array<{ item: string; ok: boolean; note: string }> = [];

function record(item: string, ok: boolean, note: string) {
  results.push({ item, ok, note });
  console.log(`${ok ? "ok  " : "FAIL"} ${item}: ${note}`);
}

interface GreenbookRow {
  NAFDAC: string;
  product_name: string;
  applicant?: { name?: string };
}

async function greenbookSearch(query: string): Promise<{ rows: GreenbookRow[]; total: number }> {
  const rows: GreenbookRow[] = [];
  let total = 0;
  for (let start = 0; start < MAX_ROWS; start += PAGE) {
    const params = new URLSearchParams({
      draw: "1",
      start: String(start),
      length: String(PAGE),
      "search[value]": query,
      "columns[0][data]": "product_name",
      "columns[0][searchable]": "true",
      "columns[1][data]": "NAFDAC",
      "columns[1][searchable]": "true",
    });
    const res = await fetch(`${seed.nafdac_contacts.greenbook_url}/?${params}`, {
      headers: { "User-Agent": UA, "X-Requested-With": "XMLHttpRequest", Accept: "application/json" },
    });
    if (!res.ok) throw new Error(`Greenbook HTTP ${res.status}`);
    const page = (await res.json()) as { data: GreenbookRow[]; recordsFiltered: number };
    total = page.recordsFiltered;
    rows.push(...page.data);
    if (rows.length >= total || page.data.length === 0) break;
  }
  return { rows, total };
}

async function search(item: string, query: string, judge: (rows: GreenbookRow[]) => string[]) {
  try {
    const { rows, total } = await greenbookSearch(query);
    if (rows.length < total) {
      record(item, false, `${total} Greenbook rows for "${query}", only ${rows.length} checked`);
      return;
    }
    const clashes = judge(rows);
    record(item, clashes.length === 0, clashes.length === 0 ? `${total} Greenbook rows, no clash` : clashes.slice(0, 3).join("; "));
  } catch (err) {
    record(item, false, String(err));
  }
}

const unique = (values: string[]) => [...new Set(values.filter(Boolean))];

const sampleNrns = unique([
  ...SAMPLE.greenbook_registry.map((e) => e.nafdac_reg_no),
  ...SAMPLE.nafdac_alerts.flatMap((a) => [...a.fabricated_reg_numbers, ...a.cloned_reg_numbers]),
]);

const ingredientWords = new Set([
  ...SAMPLE.greenbook_registry.flatMap((e) => getProductTokens(e.active_ingredient)),
  ...SAMPLE.nafdac_alerts.flatMap((a) => getProductTokens(a.active_ingredient)),
]);
const sampleBrandWords = unique(
  [
    ...SAMPLE.greenbook_registry.map((e) => e.product_name),
    ...SAMPLE.nafdac_alerts.flatMap((a) => [a.product_name, a.genuine_target ?? "", ...a.mimicked_brands]),
    ...seed.demo_fixtures.map((f) => f.pack.product_name ?? ""),
  ]
    .flatMap((name) => getProductTokens(name))
    .filter((t) => t.length >= 4 && !/\d/.test(t) && !ingredientWords.has(t))
);

const sampleCompanies = unique([
  ...SAMPLE.greenbook_registry.flatMap((e) => [e.manufacturer, ...e.aliases]),
  ...SAMPLE.nafdac_alerts.flatMap((a) => a.stated_manufacturer.split("/").map((s) => s.trim())),
  ...SAMPLE.blacklisted_manufacturers.flatMap((b) => [b.manufacturer_name, b.local_marketer]),
]);

async function checkNrns() {
  for (const nrn of sampleNrns) {
    await search(`registration number ${nrn}`, nrn, (rows) =>
      rows.filter((r) => r.NAFDAC.toUpperCase() === nrn.toUpperCase()).map((r) => `${r.NAFDAC} is ${r.product_name}`)
    );
  }
}

async function checkBrandWords() {
  for (const word of sampleBrandWords) {
    await search(`brand word "${word}"`, word, (rows) =>
      rows.filter((r) => getProductTokens(r.product_name).includes(word)).map((r) => `${r.NAFDAC} ${r.product_name}`)
    );
  }
}

async function checkCompanies() {
  const companyRows = new Map<string, GreenbookRow[]>();
  for (const company of sampleCompanies) {
    const queries = unique([company, ...getCoreEntityTokens(company).filter((t) => t.length >= 3)]);
    for (const query of queries) {
      const key = normalizeText(query);
      if (companyRows.has(key)) continue;
      await search(`company search "${query}"`, query, (rows) => {
        companyRows.set(key, rows);
        return [];
      });
    }
  }
  const realCompanies = unique([...companyRows.values()].flat().map((r) => r.applicant?.name ?? ""));
  const clashes = sampleCompanies.flatMap((sample) =>
    realCompanies.filter((real) => entityMatches(real, sample) || entityMatches(sample, real)).map((real) => `"${real}" matches "${sample}"`)
  );
  record(
    "company matcher",
    clashes.length === 0,
    clashes.length === 0
      ? `${realCompanies.length} real companies found by those searches, none matches any of ${sampleCompanies.length} sample names`
      : clashes.slice(0, 5).join("; ")
  );
}

async function checkPatternLinks() {
  for (const alert of SAMPLE.nafdac_alerts) {
    const item = `${alert.alert_id} pattern link`;
    const number = (alert.pattern_of ?? "").match(/\d{3}\/\d{4}/)?.[0];
    try {
      if (!number) throw new Error(`no alert number in "${alert.pattern_of}"`);
      const res = await fetch(alert.source_url, { headers: { "User-Agent": UA } });
      const text = normalizeText(await res.text());
      const ok = res.ok && text.includes(normalizeText(number));
      record(item, ok, ok ? `${alert.source_url} is ${alert.pattern_of}` : `HTTP ${res.status}, page does not mention ${number}`);
    } catch (err) {
      record(item, false, String(err));
    }
  }
}

async function main() {
  if (!seed.sample_data) throw new Error("dataset is not marked sample_data; this check is for the sample dataset");
  await checkNrns();
  await checkBrandWords();
  await checkCompanies();
  await checkPatternLinks();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\ncheck:sample-data: ${results.length - failed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error("check:sample-data crashed:", err);
  process.exit(1);
});
