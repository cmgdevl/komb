import seed from "../data/komb-seed-data.json";
import { entityMatches, normalizeText, productTokensOverlap } from "../lib/verification-engine";

// Checks every alert, blacklist entry and Greenbook row in data/komb-seed-data.json
// against the live NAFDAC pages it came from. Needs network; not part of `npm test`.
//
//   npm run verify:sources

const UA = "komb-source-check/1.0";
const results: Array<{ item: string; ok: boolean; note: string }> = [];
const pageCache = new Map<string, string>();

function record(item: string, ok: boolean, note: string) {
  results.push({ item, ok, note });
  console.log(`${ok ? "ok  " : "FAIL"} ${item}: ${note}`);
}

async function pageText(url: string): Promise<string> {
  const cached = pageCache.get(url);
  if (cached !== undefined) return cached;
  const res = await fetch(url, { headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const html = await res.text();
  const text = normalizeText(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&#0?39;|&rsquo;|&#8217;/g, "'")
      .replace(/&nbsp;/g, " ")
  );
  pageCache.set(url, text);
  return text;
}

function contains(text: string, needle: string) {
  return text.includes(normalizeText(needle));
}

function releasedOn(isoDate: string) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  const month = d.toLocaleString("en-US", { month: "long", timeZone: "UTC" });
  return `${month} ${d.getUTCDate()} ${d.getUTCFullYear()}`;
}

const NAME_FILLER = new Set(["ltd", "limited", "pharma", "pharm", "nig", "plc", "the", "uk"]);
function distinctiveWords(name: string) {
  return normalizeText(name)
    .split(" ")
    .filter((w) => w.length >= 3 && !NAME_FILLER.has(w));
}

interface GreenbookRow {
  NAFDAC: string;
  product_name: string;
  status: string;
  ingredient?: { ingredient_name?: string };
  applicant?: { name?: string };
}

async function greenbookSearch(query: string): Promise<GreenbookRow[]> {
  const params = new URLSearchParams({
    draw: "1",
    start: "0",
    length: "25",
    "search[value]": query,
    "columns[0][data]": "product_name",
    "columns[0][name]": "product_name",
    "columns[0][searchable]": "true",
    "columns[1][data]": "NAFDAC",
    "columns[1][name]": "NAFDAC",
    "columns[1][searchable]": "true",
  });
  const res = await fetch(`${seed.nafdac_contacts.greenbook_url}/?${params}`, {
    headers: { "User-Agent": UA, "X-Requested-With": "XMLHttpRequest", Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`Greenbook HTTP ${res.status}`);
  return ((await res.json()) as { data: GreenbookRow[] }).data;
}

async function checkAlerts() {
  for (const alert of seed.nafdac_alerts) {
    const item = `alert ${alert.alert_id}`;
    try {
      const text = await pageText(alert.source_url);
      const missing = [
        alert.alert_id,
        releasedOn(alert.date_issued),
        ...alert.fabricated_reg_numbers,
        ...alert.cloned_reg_numbers,
        ...alert.affected_batches.map((b) => b.replace(/-+$/, "")),
        ...alert.mimicked_brands,
        distinctiveWords(alert.product_name)[0],
      ].filter((needle) => needle && !contains(text, needle));
      record(item, missing.length === 0, missing.length ? `page lacks ${missing.join(", ")}` : alert.source_url);
    } catch (err) {
      record(item, false, String(err));
    }
  }
}

async function checkBlacklist() {
  for (const entry of seed.blacklisted_manufacturers) {
    const item = `blacklist ${entry.manufacturer_name}`;
    try {
      const text = await pageText(entry.source_url);
      const words = [...distinctiveWords(entry.manufacturer_name), ...distinctiveWords(entry.local_marketer)];
      const missing = words.filter((w) => !contains(text, w));
      const dated = contains(text, releasedOn(entry.date_listed)) || contains(text, entry.date_listed);
      if (!dated) missing.push(`date ${entry.date_listed}`);
      record(item, missing.length === 0, missing.length ? `page lacks ${missing.join(", ")}` : entry.source_url);
    } catch (err) {
      record(item, false, String(err));
    }
  }
}

async function checkGreenbook() {
  for (const entry of seed.greenbook_registry) {
    const item = `greenbook ${entry.nafdac_reg_no} ${entry.product_name}`;
    try {
      const rows = (await greenbookSearch(entry.nafdac_reg_no)).filter(
        (r) => r.NAFDAC?.trim().toUpperCase() === entry.nafdac_reg_no.toUpperCase()
      );
      if (rows.length === 0) {
        const alert = seed.nafdac_alerts.find((a) => (a.cloned_reg_numbers as string[]).includes(entry.nafdac_reg_no));
        if (!alert) {
          record(item, false, "not in the Greenbook and no NAFDAC alert names its owner");
          continue;
        }
        const text = await pageText(alert.source_url);
        const ok = contains(text, entry.nafdac_reg_no) && contains(text, distinctiveWords(entry.product_name)[0]);
        record(item, ok, ok ? `not in the Greenbook search; owner named by Alert ${alert.alert_id}` : `Alert ${alert.alert_id} does not name the owner`);
        continue;
      }
      const makers = [entry.manufacturer, ...(entry.aliases ?? [])];
      const match = rows.find((r) => {
        const name = r.product_name.replace(/[#*_]/g, " ");
        const productOk =
          productTokensOverlap(entry.product_name, name) ||
          productTokensOverlap(entry.active_ingredient, r.ingredient?.ingredient_name ?? "");
        const applicant = r.applicant?.name ?? "";
        const makerOk = makers.some((m) => entityMatches(applicant, m) || entityMatches(m, applicant));
        return productOk && makerOk;
      });
      record(
        item,
        Boolean(match),
        match
          ? `${match.product_name.replace(/[#*_]/g, "").trim()} by ${match.applicant?.name} (${match.status})`
          : `Greenbook has ${rows.map((r) => `${r.product_name} by ${r.applicant?.name}`).join("; ")}`
      );
    } catch (err) {
      record(item, false, String(err));
    }
  }
}

async function main() {
  await checkAlerts();
  await checkBlacklist();
  await checkGreenbook();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\nverify:sources: ${results.length - failed} confirmed, ${failed} failed`);
  console.log("not checked (no source URL in the dataset): nafdac_contacts, mas_vendors");
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error("verify:sources crashed:", err);
  process.exit(1);
});
