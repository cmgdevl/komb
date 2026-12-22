import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import seed from "../data/komb-seed-data.json";

const ROOT = process.cwd();
const SCAN_TIMEOUT = 45_000;

const alertUrl = (id: string) => seed.nafdac_alerts.find((a) => a.alert_id === id)!.source_url;

const results: Array<{ name: string; ok: boolean; error?: string }> = [];

async function step(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`ok   ${name}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    results.push({ name, ok: false, error: message });
    console.log(`FAIL ${name}\n     ${message.split("\n").join("\n     ")}`);
  }
}

function expect(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function freePort(): Promise<number> {
  return new Promise((res, rej) => {
    const srv = createServer();
    srv.once("error", rej);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      srv.close(() => (addr && typeof addr === "object" ? res(addr.port) : rej(new Error("no port"))));
    });
  });
}

async function startServer() {
  expect(existsSync(join(ROOT, ".next", "BUILD_ID")), "No production build: run `npm run build` first");
  const port = await freePort();
  const radarDir = mkdtempSync(join(tmpdir(), "komb-e2e-"));
  const logs: string[] = [];
  const child = spawn(join(ROOT, "node_modules", ".bin", "next"), ["start", "-p", String(port)], {
    cwd: ROOT,
    env: {
      ...process.env,
      TMPDIR: radarDir,
      UPSTASH_REDIS_REST_URL: "",
      UPSTASH_REDIS_REST_TOKEN: "",
      DATABASE_URL: "",
      GREENBOOK_LIVE: "off",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (d) => logs.push(String(d)));
  child.stderr.on("data", (d) => logs.push(String(d)));

  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${base}/api/health`);
      if (res.ok) return { base, child, radarDir, logs };
    } catch {
      // waiting for server
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  child.kill();
  throw new Error(`Server did not start:\n${logs.join("")}`);
}

interface VerdictRead {
  scanId: string | null;
  verdict: string | null;
  mode: string | null;
  headline: string;
  codes: string[];
  titles: string[];
  details: string[];
}

async function readVerdict(page: Page): Promise<VerdictRead> {
  const slip = page.getByTestId("verdict-slip");
  const findings = page.getByTestId("finding");
  return {
    scanId: await slip.getAttribute("data-scan-id"),
    verdict: await slip.getAttribute("data-verdict"),
    mode: await slip.getAttribute("data-mode"),
    headline: (await page.getByTestId("verdict-headline").innerText()).trim(),
    codes: await findings.evaluateAll((els) => els.map((e) => e.getAttribute("data-code") ?? "")),
    titles: await findings.evaluateAll((els) => els.map((e) => e.querySelector("p")?.textContent ?? "")),
    details: await findings.evaluateAll((els) => els.map((e) => e.textContent ?? "")),
  };
}

async function scan(page: Page, action: () => Promise<void>, timeout = SCAN_TIMEOUT) {
  const slip = page.getByTestId("verdict-slip");
  const before = (await slip.count()) > 0 ? await slip.getAttribute("data-scan-id") : null;
  await action();
  await page.waitForFunction(
    (prev) => {
      const el = document.querySelector('[data-testid="verdict-slip"]');
      const err = document.querySelector('[data-testid="error-banner"]');
      return Boolean(err) || (el !== null && el.getAttribute("data-scan-id") !== prev);
    },
    before,
    { timeout }
  );
  const banner = page.getByTestId("error-banner");
  if ((await banner.count()) > 0) {
    throw new Error(`App showed an error: ${(await banner.innerText()).trim()}`);
  }
  return readVerdict(page);
}

async function newPage(browser: Browser, url: string): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(url, { waitUntil: "networkidle" });
  return { context, page };
}

async function ledgerCount(page: Page) {
  return Number((await page.getByTestId("ledger-count").innerText()).trim());
}

async function openManual(page: Page) {
  const input = page.getByPlaceholder("Product name", { exact: true });
  if ((await input.count()) === 0) {
    await page.getByRole("button", { name: /Enter pack details manually/ }).click();
  }
}

async function submitManual(
  page: Page,
  fields: { name?: string; ingredient?: string; regNo?: string; batch?: string; maker?: string; exp?: string }
) {
  await openManual(page);
  await page.getByPlaceholder("Product name", { exact: true }).fill(fields.name ?? "");
  await page.getByPlaceholder("Active ingredient", { exact: true }).fill(fields.ingredient ?? "");
  await page.getByPlaceholder("NAFDAC reg no (e.g. 04-0411)").fill(fields.regNo ?? "");
  await page.getByPlaceholder("Batch no (e.g. BN600)").fill(fields.batch ?? "");
  await page.getByPlaceholder("Manufacturer or marketer").fill(fields.maker ?? "");
  await page.getByPlaceholder("Expiry (AUG 2027, 08/27, 2027-08)").fill(fields.exp ?? "");
  return scan(page, () => page.getByRole("button", { name: "Check against NAFDAC & product rules" }).click());
}

async function main() {
  const server = await startServer();
  const { base } = server;
  let launched: Browser | undefined;

  try {
    const browser = await chromium.launch({ executablePath: process.env.KOMB_CHROMIUM_PATH || undefined });
    launched = browser;
    const health = await (await fetch(`${base}/api/health`)).json();

    await step("API health reports real NAFDAC records only", async () => {
      expect(health.status === "ok", `status ${health.status}`);
      expect(health.radar_backend === "local_file", `radar backend ${health.radar_backend}`);
      expect(health.counts.nafdac_alerts === seed.nafdac_alerts.length, "alert count");
      expect(health.counts.blacklisted_manufacturers === seed.blacklisted_manufacturers.length, "blacklist count");
      expect(health.counts.greenbook_records === seed.greenbook_registry.length, "greenbook count");
      expect(health.counts.demo_fixtures === undefined, "no demo fixtures");
    });

    await step("API rejects bad requests: unknown mode 400, removed fixture 400, oversized 413", async () => {
      const post = (body: unknown) =>
        fetch(`${base}/api/scan`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
      expect((await post({ mode: "bogus" })).status === 400, "unknown mode");
      expect((await post({ mode: "fixture", fixture_id: "alert_sa01", lga: "Asa" })).status === 400, "fixture mode rejected");
      const huge = "A".repeat(3.6 * 1024 * 1024);
      const big = await post({ mode: "image", images: [{ base64: huge, mime_type: "image/jpeg" }], lga: "Asa" });
      expect(big.status === 413, `oversized got ${big.status}`);
    });

    await step("API: typed manual scans from 3 device ids never raise a radar sighting", async () => {
      const batch = `TYPED-${Date.now().toString(36).toUpperCase()}`;
      for (const deviceId of ["typed-a", "typed-b", "typed-c"]) {
        const res = await fetch(`${base}/api/scan`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "manual",
            lga: "Offa",
            device_id: deviceId,
            manual_pack: { product_name: "Unlabeled Amoxicillin 500mg", batch_no: batch, has_physical_factory_address: false },
          }),
        });
        const data = await res.json();
        expect(res.ok, `HTTP ${res.status}`);
        expect(data.verification.verdict === "CAUTION_CHECK_FURTHER", `verdict ${data.verification.verdict}`);
        expect(data.verification.radar.unique_sightings_48h === 0, "typed scan was counted");
      }
      const feed = await (await fetch(`${base}/api/radar`)).json();
      expect(!feed.items.some((i: { batch: string }) => i.batch === batch), "typed batch appears in radar feed");
    });

    await step("API: /api/records returns real NAFDAC alerts, blacklist, and Greenbook index", async () => {
      const res = await fetch(`${base}/api/records?q=04-6433`);
      expect(res.ok, `HTTP ${res.status}`);
      const data = await res.json();
      expect(data.alerts.some((a: { alert_id: string }) => a.alert_id === "023/2026"), "alert 023/2026 returned");
      expect(
        data.local_registry.some((g: { nafdac_reg_no: string }) => g.nafdac_reg_no === "04-6433"),
        "Feroglobin 04-6433 returned"
      );
    });

    await step("API: /api/reports logs a safety report and protects GET with token", async () => {
      const post = await fetch(`${base}/api/reports`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scan_id: "KMB-E2E001",
          lga: "Ilorin South",
          ward: "Tanke",
          product_name: "BPPL Artemether/Lumefantrine",
          nafdac_reg_no: "02-3457",
          batch_no: "BP5203",
          verdict: "STOP_DO_NOT_TAKE",
          findings: ["NAFDAC_ALERT_042/2026"],
          reporter_note: "E2E verification check",
        }),
      });
      expect(post.status === 201, `POST /api/reports got ${post.status}`);
      const created = await post.json();
      expect(typeof created.report_id === "string" && created.report_id.startsWith("KMB-RPT-"), "report_id format");
      const unauthGet = await fetch(`${base}/api/reports`);
      expect(unauthGet.status === 401, `unauthenticated GET got ${unauthGet.status}`);
    });

    await step("API: /api/pharmacy/batch screens mixed delivery manifest accurately", async () => {
      const res = await fetch(`${base}/api/pharmacy/batch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lga: "Ilorin South",
          supplier: "Kwara Central Distributors",
          items: [
            {
              product_name: "Emzor Paracetamol 500mg Tablets",
              nafdac_reg_no: "04-0411",
              batch_no: "EM2026",
              exp_date: "2028-06",
              stated_manufacturer: "Emzor Pharmaceutical Industries Ltd",
              quantity: 24,
            },
            {
              product_name: "BPPL Artemether/Lumefantrine",
              nafdac_reg_no: "02-3457",
              batch_no: "BP5203",
              exp_date: "2027-09",
              stated_manufacturer: "Bandaram Pharma Packteh Ltd",
              quantity: 12,
            },
          ],
        }),
      });
      expect(res.ok, `HTTP ${res.status}`);
      const data = await res.json();
      expect(data.summary.total === 2, `total ${data.summary.total}`);
      expect(data.summary.quarantine === 1, `quarantine ${data.summary.quarantine}`);
      expect(data.summary.clear === 1, `clear ${data.summary.clear}`);
    });

    await step("API: /api/alerts/subscribe validates input and accepts Kwara LGA subscription", async () => {
      const bad = await fetch(`${base}/api/alerts/subscribe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lga: "Ilorin South", channel: "email", destination: "not-an-email" }),
      });
      expect(bad.status === 400, `invalid email got ${bad.status}`);
      const ok = await fetch(`${base}/api/alerts/subscribe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lga: "Ilorin South", channel: "whatsapp", destination: "+2348012345678" }),
      });
      expect(ok.status === 201, `valid subscribe got ${ok.status}`);
    });

    await step("Landing page (/) renders all 6 categories and routes instant verify to /scan", async () => {
      const context = await browser.newContext();
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(base, { waitUntil: "networkidle" });
      for (const catId of ["medicine", "food_beverage", "cosmetics", "electronics", "agro_chemical", "household_general"]) {
        expect((await page.getByTestId(`category-card-${catId}`).count()) === 1, `missing category ${catId}`);
      }
      await page.getByTestId("landing-quick-input").fill("6151100040015");
      await page.getByTestId("landing-quick-submit").click();
      await page.waitForURL(/\/scan\?code=6151100040015/, { timeout: 10_000 });
      await page.getByTestId("barcode-card").waitFor({ timeout: 10_000 });
      const slip = await readVerdict(page);
      expect(slip.verdict === "NO_ALERT_VERIFY_MAS", `EAN verdict ${slip.verdict}`);
      expect(slip.codes.includes("BARCODE_CHECKSUM_VALID"), `barcode finding ${slip.codes}`);
      expect(errors.length === 0, `console errors:\n${errors.join("\n")}`);
      await context.close();
    });

    await step("Scanner (/scan) catches invalid EAN-13 checksum and spoofed verification QR URL", async () => {
      const { context, page: sp } = await newPage(browser, `${base}/scan`);
      await sp.getByTestId("quick-nrn-input").fill("6151100040019");
      const badEan = await scan(sp, () => sp.getByTestId("quick-nrn-submit").click());
      expect(badEan.verdict === "CAUTION_CHECK_FURTHER", `bad EAN verdict ${badEan.verdict}`);
      expect(badEan.codes.includes("INVALID_BARCODE_CHECKSUM"), `bad EAN codes ${badEan.codes}`);

      await sp.goto(`${base}/scan`, { waitUntil: "networkidle" });
      await sp.getByTestId("quick-nrn-input").fill("https://nafdac-verify-ng.xyz/check?id=7");
      const spoof = await scan(sp, () => sp.getByTestId("quick-nrn-submit").click());
      expect(spoof.verdict === "STOP_DO_NOT_TAKE", `spoof QR verdict ${spoof.verdict}`);
      expect(spoof.codes.includes("SPOOFED_VERIFICATION_URL"), `spoof QR codes ${spoof.codes}`);
      await sp.getByTestId("qr-audit-card").waitFor({ timeout: 5_000 });
      await context.close();
    });

    await step("Scanner page (/scan) loads with no console errors, Online badge, empty ledger", async () => {
      const context = await browser.newContext();
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(`${base}/scan`, { waitUntil: "networkidle" });
      expect((await page.getByTestId("online-status").innerText()).trim() === "Online", "online badge");
      expect((await page.getByTestId("sample-data-notice").count()) === 0, "sample-data banner removed");
      expect((await ledgerCount(page)) === 0, "ledger not empty");
      expect((await page.getByTestId("radar-active-clusters").innerText()).trim() === "0", "radar not empty");
      expect(errors.length === 0, `console errors:\n${errors.join("\n")}`);
      await context.close();
    });

    await step("Service worker registers in production", async () => {
      const { context, page } = await newPage(browser, `${base}/scan`);
      const registered = await page.evaluate(async () => {
        for (let i = 0; i < 50; i++) {
          if (await navigator.serviceWorker.getRegistration()) return true;
          await new Promise((r) => setTimeout(r, 100));
        }
        return false;
      });
      expect(registered, "no service worker registration after 5s");
      await context.close();
    });

    await step("Quick NAFDAC check: 02-3457 stops, shows evidence sheet, and logs a safety report", async () => {
      const { context, page: qp } = await newPage(browser, `${base}/scan`);
      await qp.getByTestId("quick-nrn-input").fill("02-3457");
      const v = await scan(qp, () => qp.getByTestId("quick-nrn-submit").click());
      expect(v.verdict === "STOP_DO_NOT_TAKE", `verdict ${v.verdict}`);
      expect(v.codes.includes("NAFDAC_ALERT_042/2026"), `findings ${v.codes}`);
      expect((await qp.getByTestId("evidence-sheet").count()) === 1, "evidence sheet visible");
      await qp.getByTestId("open-report-drawer").click();
      await qp.getByTestId("report-drawer").waitFor({ timeout: 5_000 });
      await qp.getByRole("button", { name: "Submit report" }).click();
      const refId = (await qp.getByTestId("report-ref-id").innerText()).trim();
      expect(refId.startsWith("KMB-RPT-"), `report ref ${refId}`);
      await context.close();
    });

    await step("NAFDAC Records (/alerts), Kwara Radar (/radar), and Review (/review) render cleanly", async () => {
      const context = await browser.newContext();
      const p = await context.newPage();
      const errors: string[] = [];
      p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      p.on("pageerror", (e) => errors.push(e.message));

      await p.goto(`${base}/alerts`, { waitUntil: "networkidle" });
      expect((await p.getByTestId("alert-card").count()) === seed.nafdac_alerts.length, "all alerts shown");
      await p.getByTestId("tab-blacklist").click();
      expect((await p.getByTestId("blacklist-card").count()) === seed.blacklisted_manufacturers.length, "all blacklisted shown");
      await p.getByTestId("tab-registry").click();
      expect((await p.getByTestId("registry-card").count()) === seed.greenbook_registry.length, "all registry shown");
      await p.getByTestId("tab-mas").click();
      await p.getByText("PharmaSecure").waitFor({ timeout: 5_000 });

      await p.goto(`${base}/radar`, { waitUntil: "networkidle" });
      expect((await p.getByTestId("lga-grid").locator("button").count()) === 16, "all 16 Kwara LGAs shown");
      await p.getByTestId("lga-subscribe-input").fill("+2348012345678");
      await p.getByTestId("lga-subscribe-btn").click();
      await p.getByTestId("lga-subscribe-status").waitFor({ timeout: 5_000 });

      await p.goto(`${base}/pharmacy`, { waitUntil: "networkidle" });
      await p.getByRole("button", { name: "Import CSV manifest" }).click();
      await p
        .getByTestId("csv-manifest-input")
        .fill(
          "Emzor Paracetamol 500mg, 04-0411, EM2601, 2028-06, Emzor Pharmaceutical Industries Ltd, 20\nAugmentin 625mg Tablets, 04-1928, AC3N, 2027-04, GlaxoSmithKline, 10"
        );
      await p.getByTestId("load-csv-rows-btn").click();
      await p.getByTestId("run-batch-screen-btn").click();
      await p.getByTestId("batch-report").waitFor({ timeout: 10_000 });
      expect((await p.getByTestId("batch-quarantine-count").innerText()).trim() === "1", "1 quarantine carton");
      expect((await p.getByTestId("batch-clear-count").innerText()).trim() === "1", "1 clear carton");

      await p.goto(`${base}/review`, { waitUntil: "networkidle" });
      await p.getByRole("heading", { name: /Alert & safety review console/ }).waitFor({ timeout: 5_000 });

      expect(errors.length === 0, `console errors on multi-page nav:\n${errors.join("\n")}`);
      await context.close();
    });

    await step("Branded 404 page renders cleanly for unknown routes", async () => {
      const { context, page: p } = await newPage(browser, base);
      const res = await p.goto(`${base}/nonexistent-komb-route`, { waitUntil: "networkidle" });
      expect(res?.status() === 404, `status ${res?.status()}`);
      await p.getByRole("heading", { name: "Page not found" }).waitFor({ timeout: 5_000 });
      await context.close();
    });

    await step("Live camera modal opens cleanly and supports closing without errors", async () => {
      const { context, page: cp } = await newPage(browser, `${base}/scan`);
      await cp.getByRole("button", { name: "Open live camera viewfinder" }).click();
      await cp.getByTestId("camera-modal").waitFor({ timeout: 5_000 });
      await cp.getByRole("button", { name: "Close camera" }).click();
      expect((await cp.getByTestId("camera-modal").count()) === 0, "camera modal closed");
      await context.close();
    });

    const { context: mainCtx, page } = await newPage(browser, `${base}/scan`);

    await step("NAFDAC Alert 042/2026: fabricated 02-3457 stops and links official NAFDAC notice", async () => {
      const v = await submitManual(page, {
        name: "BPPL Artemether/Lumefantrine 80mg/480mg",
        ingredient: "Artemether/Lumefantrine",
        regNo: "02-3457",
        batch: "BP5203",
        maker: "Bandaram Pharma Packteh Ltd",
      });
      expect(v.verdict === "STOP_DO_NOT_TAKE", `verdict ${v.verdict}`);
      expect(v.codes.includes("NAFDAC_ALERT_042/2026"), `findings ${v.codes}`);
      const link = page.locator('[data-testid="finding"][data-code="NAFDAC_ALERT_042/2026"] a');
      expect((await link.getAttribute("href")) === alertUrl("042/2026"), "official link");
      expect((await link.innerText()).trim() === "NAFDAC alert notice", "link text");
    });

    await step("NAFDAC Alert 023/2026: Projeanil on cloned 04-6433 stops and names Feroglobin B12", async () => {
      const v = await submitManual(page, {
        name: "Projeanil 100mg",
        ingredient: "Proguanil",
        regNo: "04-6433",
        batch: "BN600",
        maker: "Apple King Industry PVC",
      });
      expect(v.verdict === "STOP_DO_NOT_TAKE", `verdict ${v.verdict}`);
      expect(v.codes.includes("NAFDAC_ALERT_023/2026"), `findings ${v.codes}`);
      expect(v.codes.includes("CLONED_GREENBOOK_REG_NO"), `findings ${v.codes}`);
      const cmp = page.getByTestId("greenbook-comparison");
      expect((await cmp.getAttribute("data-match")) === "false", "comparator says match");
      const text = await cmp.innerText();
      expect(text.includes("Feroglobin B12 Capsules") && text.includes("Vitabiotics Nigeria Ltd"), text);
    });

    await step("Genuine Feroglobin B12 (true owner of 04-6433): passes with Greenbook match", async () => {
      const v = await submitManual(page, {
        name: "Feroglobin B12 Capsules",
        ingredient: "Iron / Vitamin B12",
        regNo: "04-6433",
        batch: "FG2026",
        maker: "Vitabiotics Nigeria Ltd",
      });
      expect(v.verdict === "NO_ALERT_VERIFY_MAS", `verdict ${v.verdict}`);
      expect(!v.codes.includes("NAFDAC_ALERT_023/2026"), "genuine owner hit alert");
      expect((await page.getByTestId("greenbook-comparison").getAttribute("data-match")) === "true", "no match");
    });

    await step("Inline correction: changing Emzor 04-0411 to 04-6433 stops as cloned number", async () => {
      const ok = await submitManual(page, {
        name: "Emzor Paracetamol 500mg Tablets",
        ingredient: "Paracetamol",
        regNo: "04-0411",
        batch: "EM2026",
        maker: "Emzor Pharmaceutical Industries Ltd",
      });
      expect(ok.verdict === "NO_ALERT_VERIFY_MAS", `verdict ${ok.verdict}`);
      await page.getByRole("button", { name: "Correct a misread digit" }).first().click();
      await page.getByPlaceholder("NAFDAC reg no", { exact: true }).fill("04-6433");
      const v = await scan(page, () =>
        page.getByRole("button", { name: "Re-check rules instantly (no extra AI call)" }).click()
      );
      expect(v.verdict === "STOP_DO_NOT_TAKE", `verdict ${v.verdict}`);
      expect(v.codes.includes("CLONED_GREENBOOK_REG_NO"), `findings ${v.codes}`);
    });

    await step("NAFDAC Alert 024/2026: genuine Augmentin passes; batch AC3N stops", async () => {
      const ok = await submitManual(page, {
        name: "Augmentin 625mg Tablets",
        ingredient: "Amoxicillin/Clavulanic Acid",
        regNo: "04-1928",
        batch: "GK9921",
        maker: "GlaxoSmithKline Consumer Nigeria PLC",
      });
      expect(ok.verdict === "NO_ALERT_VERIFY_MAS", `genuine batch verdict ${ok.verdict}`);
      const bad = await submitManual(page, {
        name: "Augmentin 625mg Tablets",
        ingredient: "Amoxicillin/Clavulanic Acid",
        regNo: "04-1928",
        batch: "AC3N",
        maker: "GlaxoSmithKline",
      });
      expect(bad.verdict === "STOP_DO_NOT_TAKE", `AC3N verdict ${bad.verdict}`);
      expect(bad.codes.includes("NAFDAC_ALERT_024/2026"), `AC3N findings ${bad.codes}`);
    });

    await mainCtx.close();

    await step("Saved-checks ledger counts scans, survives reload, and clears", async () => {
      const { context, page: p } = await newPage(browser, `${base}/scan`);
      await submitManual(p, { name: "Emzor Paracetamol 500mg", regNo: "04-0411", maker: "Emzor Pharmaceutical Industries Ltd" });
      await submitManual(p, { name: "BPPL Artemether/Lumefantrine", regNo: "02-3457" });
      expect((await ledgerCount(p)) === 2, `count ${await ledgerCount(p)}`);
      await p.reload({ waitUntil: "networkidle" });
      expect((await ledgerCount(p)) === 2, `after reload ${await ledgerCount(p)}`);
      await p.getByRole("button", { name: "Clear scan log" }).click();
      expect((await ledgerCount(p)) === 0, "not cleared");
      await p.reload({ waitUntil: "networkidle" });
      expect((await ledgerCount(p)) === 0, `after clear+reload ${await ledgerCount(p)}`);
      await context.close();
    });

    await step("Offline: badge switches, camera disabled, typed entries are checked locally", async () => {
      const { context, page: p } = await newPage(browser, `${base}/scan`);
      await context.setOffline(true);
      await p.getByText("Offline manual mode").waitFor({ timeout: 5_000 });
      expect(await p.getByRole("button", { name: /Front panel/ }).isDisabled(), "camera button enabled offline");
      const typed = await submitManual(p, {
        name: "Augmentin 625mg Tablets",
        regNo: "04-1928",
        batch: "AC3N",
        maker: "GlaxoSmithKline",
      });
      expect(typed.mode === "offline_local", `typed mode ${typed.mode}`);
      expect(typed.codes.includes("NAFDAC_ALERT_024/2026"), `typed findings ${typed.codes}`);

      const radarRefetch = p.waitForRequest((r) => r.url().endsWith("/api/radar"), { timeout: 10_000 });
      await context.setOffline(false);
      await radarRefetch;
      await p.getByTestId("online-status").getByText("Online", { exact: true }).waitFor({ timeout: 5_000 });
      await context.close();
    });

    await step("Offline PWA: a returning visitor can reload offline and still check a pack", async () => {
      const { context, page: p } = await newPage(browser, `${base}/scan`);
      await p.evaluate(async () => {
        await navigator.serviceWorker.ready;
      });
      await p.reload({ waitUntil: "networkidle" });
      await context.setOffline(true);
      await p.reload({ waitUntil: "load" });
      const v = await submitManual(p, {
        name: "BPPL Artemether/Lumefantrine",
        regNo: "02-3457",
      });
      expect(v.mode === "offline_local", `mode ${v.mode}`);
      expect(v.verdict === "STOP_DO_NOT_TAKE", `verdict ${v.verdict}`);
      await context.close();
    });
  } finally {
    await launched?.close();
    server.child.kill();
    rmSync(server.radarDir, { recursive: true, force: true });
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\ne2e: ${results.length - failed.length} passed, ${failed.length} failed`);
  if (failed.length > 0) {
    console.log(`\nserver log:\n${server.logs.join("").slice(-4000)}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("e2e runner crashed:", err);
  process.exit(1);
});
