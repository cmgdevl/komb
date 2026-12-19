import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import seed from "../data/komb-seed-data.json";
import { OFFICIAL_SAMPLE_PHOTOS } from "../lib/seed-store";

// End-to-end checks against a real production server started here, with an
// empty radar store, driven through the real UI in Chromium.
//
//   npm run test:e2e              full run; needs GEMINI_API_KEY in .env.local
//   npm run test:e2e -- --offline everything except live photo reading

const OFFLINE_ONLY = process.argv.includes("--offline");
const ROOT = process.cwd();
const SCAN_TIMEOUT = 45_000;
const FRESH_READS = 5;

const alertUrl = (id: string) => seed.nafdac_alerts.find((a) => a.alert_id === id)!.source_url;

const results: Array<{ name: string; ok: boolean; error?: string }> = [];
const lastScan = new WeakMap<Page, { extracted?: unknown; model_used?: string }>();

function watchScans(page: Page) {
  page.on("response", async (res) => {
    if (!res.url().endsWith("/api/scan")) return;
    try {
      lastScan.set(page, await res.json());
    } catch {
      // non-JSON error body
    }
  });
}

function readOf(page: Page) {
  const s = lastScan.get(page);
  return s ? ` | model read: ${JSON.stringify(s.extracted)} (${s.model_used ?? "no model"})` : "";
}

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
      // The live Greenbook lookup has its own check (check:greenbook-live); keep this suite self-contained.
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
      // not up yet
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
  cacheHit: string | null;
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
    cacheHit: await slip.getAttribute("data-cache-hit"),
    headline: (await page.getByTestId("verdict-headline").innerText()).trim(),
    codes: await findings.evaluateAll((els) => els.map((e) => e.getAttribute("data-code") ?? "")),
    titles: await findings.evaluateAll((els) => els.map((e) => e.querySelector("p")?.textContent ?? "")),
    details: await findings.evaluateAll((els) => els.map((e) => e.textContent ?? "")),
  };
}

// Runs an action that should produce a new verdict and returns it. Fails with
// the on-screen error message if the app shows one instead.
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

async function newPage(browser: Browser, base: string): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  watchScans(page);
  await page.goto(base, { waitUntil: "networkidle" });
  return { context, page };
}

async function ledgerCount(page: Page) {
  return Number((await page.getByTestId("ledger-count").innerText()).trim());
}

async function main() {
  const server = await startServer();
  const { base } = server;
  let launched: Browser | undefined;
  let liveTier = "not run";

  try {
    const browser = await chromium.launch({ executablePath: process.env.KOMB_CHROMIUM_PATH || undefined });
    launched = browser;
    const health = await (await fetch(`${base}/api/health`)).json();

    // ---------- API ----------
    await step("API health reports the dataset exactly as shipped", async () => {
      expect(health.status === "ok", `status ${health.status}`);
      expect(health.radar_backend === "local_file", `radar backend ${health.radar_backend}`);
      expect(health.counts.nafdac_alerts === seed.nafdac_alerts.length, "alert count");
      expect(health.counts.blacklisted_manufacturers === seed.blacklisted_manufacturers.length, "blacklist count");
      expect(health.counts.greenbook_records === seed.greenbook_registry.length, "greenbook count");
      expect(health.counts.demo_fixtures === seed.demo_fixtures.length, "fixture count");
    });

    await step("API serves every official pack photo as a JPEG", async () => {
      const urls = OFFICIAL_SAMPLE_PHOTOS.flatMap((s) => [s.front_url, s.back_url].filter(Boolean) as string[]);
      for (const url of urls) {
        const res = await fetch(`${base}${url}`);
        expect(res.ok, `${url}: HTTP ${res.status}`);
        const buf = Buffer.from(await res.arrayBuffer());
        expect(buf[0] === 0xff && buf[1] === 0xd8, `${url} is not a JPEG`);
        const onDisk = readFileSync(resolve(ROOT, "public", `.${url}`));
        expect(buf.equals(onDisk), `${url} served bytes differ from public/`);
      }
    });

    await step("API rejects bad requests: unknown mode 400, unknown fixture 400, oversized 413", async () => {
      const post = (body: unknown) =>
        fetch(`${base}/api/scan`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
      expect((await post({ mode: "bogus" })).status === 400, "unknown mode");
      expect((await post({ mode: "fixture", fixture_id: "nope", lga: "Asa" })).status === 400, "unknown fixture");
      const huge = "A".repeat(3.6 * 1024 * 1024);
      const big = await post({ mode: "image", images: [{ base64: huge, mime_type: "image/jpeg" }], lga: "Asa" });
      expect(big.status === 413, `oversized got ${big.status}`);
    });

    await step("API: typed-in manual scans from 3 device ids never raise a radar sighting", async () => {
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

    // ---------- Browser: first load ----------
    await step("Page loads with no console errors, shows Online, the sample-data notice, empty ledger and radar", async () => {
      const context = await browser.newContext();
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(base, { waitUntil: "networkidle" });
      expect((await page.getByTestId("online-status").innerText()).trim() === "Online", "online badge");
      const notice = await page.getByTestId("sample-data-notice").innerText();
      expect(notice.startsWith("Sample data.") && notice.includes("fictional"), `sample notice: ${notice}`);
      expect((await ledgerCount(page)) === 0, "ledger not empty");
      expect((await page.getByTestId("radar-active-clusters").innerText()).trim() === "0", "radar not empty");
      expect(errors.length === 0, `console errors:\n${errors.join("\n")}`);
      await context.close();
    });

    await step("Service worker registers in production", async () => {
      const { context, page } = await newPage(browser, base);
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

    // ---------- Browser: rule-engine scenarios through the UI ----------
    const { context: mainCtx, page } = await newPage(browser, base);

    await step("Sample alert SA-01 pack: STOP, links the real NAFDAC alert it copies", async () => {
      const v = await scan(page, () => page.getByTestId("fixture-alert_sa01").click());
      expect(v.verdict === "STOP_DO_NOT_TAKE", `verdict ${v.verdict}${readOf(page)}`);
      expect(v.codes.includes("NAFDAC_ALERT_SA-01"), `findings ${v.codes}`);
      const link = page.locator('[data-testid="finding"][data-code="NAFDAC_ALERT_SA-01"] a');
      const href = await link.getAttribute("href");
      expect(href === alertUrl("SA-01"), `source link ${href}`);
      const linkText = (await link.innerText()).trim();
      expect(linkText === "Real NAFDAC alert this sample copies", `link text ${linkText}`);
      expect(v.headline.includes("safety alert") && !v.headline.includes("NAFDAC"), `headline ${v.headline}`);
    });

    await step("Proquinel on cloned C7-3316: STOP, comparator names Vitaferr B12 by Telmora", async () => {
      const v = await scan(page, () => page.getByTestId("fixture-cloned_c7_3316").click());
      expect(v.verdict === "STOP_DO_NOT_TAKE", `verdict ${v.verdict}${readOf(page)}`);
      expect(v.codes.includes("NAFDAC_ALERT_SA-02"), `findings ${v.codes}`);
      expect(v.codes.includes("CLONED_GREENBOOK_REG_NO"), `findings ${v.codes}`);
      const cmp = page.getByTestId("greenbook-comparison");
      expect((await cmp.getAttribute("data-match")) === "false", "comparator says match");
      const text = await cmp.innerText();
      expect(text.includes("Vitaferr B12 Capsules") && text.includes("Telmora Healthcare Ltd"), text);
    });

    await step("Genuine Vitaferr B12 (true owner of C7-3316): no alert, sample registry match", async () => {
      const v = await scan(page, () => page.getByTestId("fixture-genuine_vitaferr").click());
      expect(v.verdict === "NO_ALERT_VERIFY_MAS", `verdict ${v.verdict}${readOf(page)}`);
      expect(!v.codes.includes("NAFDAC_ALERT_SA-02"), "genuine owner hit alert SA-02");
      expect((await page.getByTestId("greenbook-comparison").getAttribute("data-match")) === "true", "no match");
    });

    await step("Genuine Lumetra DS with Sproxil MAS: no alert, SMS link goes to 38353", async () => {
      const v = await scan(page, () => page.getByTestId("fixture-clean_lumetra_mas").click());
      expect(v.verdict === "NO_ALERT_VERIFY_MAS", `verdict ${v.verdict}${readOf(page)}`);
      expect((await page.locator('a[href="sms:38353"]').count()) === 1, "no sms:38353 link");
    });

    await step("Inline correction: changing Lumetra's NRN to C7-3316 re-checks to a cloned-number STOP", async () => {
      await page.getByRole("button", { name: "Correct a misread digit" }).first().click();
      await page.getByPlaceholder("NAFDAC reg no", { exact: true }).fill("C7-3316");
      const v = await scan(page, () =>
        page.getByRole("button", { name: "Re-check rules instantly (no extra AI call)" }).click()
      );
      expect(v.verdict === "STOP_DO_NOT_TAKE", `verdict ${v.verdict}${readOf(page)}`);
      expect(v.codes.includes("CLONED_GREENBOOK_REG_NO"), `findings ${v.codes}`);
      expect(v.mode === "manual", `mode ${v.mode}`);
    });

    await step("Manual entry: genuine Amoxiclan C7-5630 passes; batch OK3N hits Alert SA-03", async () => {
      await page.getByRole("button", { name: /Enter pack details manually/ }).click();
      await page.getByPlaceholder("Product name", { exact: true }).fill("Amoxiclan 625mg Tablets");
      await page.getByPlaceholder("NAFDAC reg no (e.g. C7-2041)").fill("C7-5630");
      await page.getByPlaceholder("Manufacturer or marketer").fill("Ourika Laboratories Ltd");
      await page.getByPlaceholder("Batch no (e.g. PQ600)").fill("GK9921");
      const ok = await scan(page, () => page.getByRole("button", { name: "Check against NAFDAC rules" }).click());
      expect(ok.verdict === "NO_ALERT_VERIFY_MAS", `genuine batch verdict ${ok.verdict}`);
      expect(!ok.codes.some((c) => c.includes("SA-03")), `genuine batch findings ${ok.codes}`);

      await page.getByPlaceholder("Batch no (e.g. PQ600)").fill("OK3N");
      const bad = await scan(page, () => page.getByRole("button", { name: "Check against NAFDAC rules" }).click());
      expect(bad.verdict === "STOP_DO_NOT_TAKE", `OK3N verdict ${bad.verdict}`);
      expect(bad.codes.includes("NAFDAC_ALERT_SA-03"), `OK3N findings ${bad.codes}`);
    });

    await step("Manual entry: fabricated NRN 02-9175 hits Alert SA-01", async () => {
      await page.getByPlaceholder("Product name", { exact: true }).fill("Rendamal Artemether/Lumefantrine");
      await page.getByPlaceholder("NAFDAC reg no (e.g. C7-2041)").fill("02-9175");
      await page.getByPlaceholder("Manufacturer or marketer").fill("");
      await page.getByPlaceholder("Batch no (e.g. PQ600)").fill("");
      const v = await scan(page, () => page.getByRole("button", { name: "Check against NAFDAC rules" }).click());
      expect(v.verdict === "STOP_DO_NOT_TAKE", `verdict ${v.verdict}${readOf(page)}`);
      expect(v.codes.includes("NAFDAC_ALERT_SA-01"), `findings ${v.codes}`);
    });
    await mainCtx.close();

    // ---------- Browser: ledger persistence ----------
    await step("Saved-checks ledger counts scans, survives reload, and clears", async () => {
      const { context, page: p } = await newPage(browser, base);
      await scan(p, () => p.getByTestId("fixture-alert_sa01").click());
      await scan(p, () => p.getByTestId("fixture-genuine_vitaferr").click());
      expect((await ledgerCount(p)) === 2, `count ${await ledgerCount(p)}`);
      await p.reload({ waitUntil: "networkidle" });
      expect((await ledgerCount(p)) === 2, `after reload ${await ledgerCount(p)}`);
      await p.getByRole("button", { name: "Clear scan log" }).click();
      expect((await ledgerCount(p)) === 0, "not cleared");
      await p.reload({ waitUntil: "networkidle" });
      expect((await ledgerCount(p)) === 0, `after clear+reload ${await ledgerCount(p)}`);
      await context.close();
    });

    // ---------- Browser: cross-device radar ----------
    await step("Radar: 3 separate phones flag KW-8821 in Ilorin East; repeats are deduplicated", async () => {
      const phones = await Promise.all([0, 1, 2].map(() => newPage(browser, base)));
      const flag = async (p: Page) => {
        await p.getByTestId("lga-select").selectOption("Ilorin East");
        return scan(p, () => p.getByTestId("fixture-radar_suspect_batch").click());
      };
      const radarTitle = (v: VerdictRead) =>
        v.titles.find((t) => t.includes("sightings in Ilorin East")) ?? v.headline;

      const a1 = await flag(phones[0].page);
      expect(radarTitle(a1).includes("1 of 3"), `first phone: ${radarTitle(a1)}`);
      const a2 = await flag(phones[0].page);
      expect(radarTitle(a2).includes("1 of 3"), `repeat from first phone: ${radarTitle(a2)}`);
      expect(a2.details.some((d) => d.includes("deduplicated")), "repeat not marked deduplicated");
      const b = await flag(phones[1].page);
      expect(radarTitle(b).includes("2 of 3"), `second phone: ${radarTitle(b)}`);
      const c = await flag(phones[2].page);
      expect(c.verdict === "CAUTION_CHECK_FURTHER", `third phone verdict ${c.verdict}`);
      expect(c.codes.includes("LOCAL_OUTBREAK_CLUSTER"), `third phone findings ${c.codes}`);
      expect(c.headline.includes("Ilorin East"), `third phone headline ${c.headline}`);

      const first = phones[0].page;
      await first.getByRole("button", { name: "Refresh" }).click();
      await first
        .locator('[data-testid="radar-item"][data-batch="KW-8821"][data-cluster="true"]')
        .waitFor({ timeout: 10_000 });
      expect(Number(await first.getByTestId("radar-active-clusters").innerText()) >= 1, "cluster count");
      await Promise.all(phones.map((p) => p.context.close()));
    });

    // ---------- Browser: offline ----------
    await step("Offline: badge switches, camera disabled, samples and typed entries are checked on the device", async () => {
      const { context, page: p } = await newPage(browser, base);
      await context.setOffline(true);
      await p.getByText("Offline manual mode").waitFor({ timeout: 5_000 });
      expect(await p.getByRole("button", { name: /Front panel/ }).isDisabled(), "camera button enabled offline");
      const v = await scan(p, () => p.getByTestId("fixture-alert_sa01").click());
      expect(v.mode === "offline_local", `mode ${v.mode}`);
      expect(v.verdict === "STOP_DO_NOT_TAKE", `verdict ${v.verdict}${readOf(p)}`);

      await p.getByRole("button", { name: /Enter pack details manually/ }).click();
      await p.getByPlaceholder("Product name", { exact: true }).fill("Amoxiclan 625mg Tablets");
      await p.getByPlaceholder("NAFDAC reg no (e.g. C7-2041)").fill("C7-5630");
      await p.getByPlaceholder("Batch no (e.g. PQ600)").fill("OK3N");
      const typed = await scan(p, () => p.getByRole("button", { name: "Check against NAFDAC rules" }).click());
      expect(typed.mode === "offline_local", `typed mode ${typed.mode}`);
      expect(typed.codes.includes("NAFDAC_ALERT_SA-03"), `typed findings ${typed.codes}`);

      const radarRefetch = p.waitForRequest((r) => r.url().endsWith("/api/radar"), { timeout: 10_000 });
      await context.setOffline(false);
      await radarRefetch;
      await p.getByTestId("online-status").getByText("Online", { exact: true }).waitFor({ timeout: 5_000 });
      await context.close();
    });

    await step("Offline PWA: a returning visitor can reload with no network and still check a pack", async () => {
      const { context, page: p } = await newPage(browser, base);
      await p.evaluate(async () => {
        await navigator.serviceWorker.ready;
      });
      await p.reload({ waitUntil: "networkidle" });
      await context.setOffline(true);
      await p.reload({ waitUntil: "load" });
      const v = await scan(p, () => p.getByTestId("fixture-alert_sa01").click(), 10_000);
      expect(v.mode === "offline_local", `mode ${v.mode}`);
      expect(v.verdict === "STOP_DO_NOT_TAKE", `verdict ${v.verdict}${readOf(p)}`);
      await context.close();
    });

    // ---------- Live photo reading ----------
    if (OFFLINE_ONLY) {
      console.log("--   live photo reading: NOT RUN (--offline)");
    } else if (!health.key_configured) {
      await step("Live photo reading", async () => {
        throw new Error("GEMINI_API_KEY is not configured; set it or pass --offline");
      });
    } else {
      liveTier = "run";
      const { context, page: p } = await newPage(browser, base);
      const clearPhotos = async () => {
        for (const name of ["Remove front photo", "Remove back photo"]) {
          const btn = p.getByRole("button", { name });
          if ((await btn.count()) > 0) await btn.click();
        }
        await p.getByText("0/2 loaded").waitFor({ timeout: 5_000 });
      };
      const scanSample = async (id: string) => {
        const sample = OFFICIAL_SAMPLE_PHOTOS.find((s) => s.id === id)!;
        await clearPhotos();
        await p.getByTestId(`sample-${id}`).click();
        await p.getByText(`${sample.back_url ? 2 : 1}/2 loaded`).waitFor({ timeout: 15_000 });
        await p.waitForFunction(
          (sel) => !(document.querySelector(sel) as HTMLButtonElement | null)?.disabled,
          `[data-testid="sample-${id}"]`,
          { timeout: 15_000 }
        );
        const started = Date.now();
        const v = await scan(p, () => p.getByTestId("scan-photos").click());
        console.log(`     ${id}: ${((Date.now() - started) / 1000).toFixed(1)}s click-to-verdict, cache ${v.cacheHit}`);
        return v;
      };

      await step("Live: Rendamal photo reads fake number 02-9175 and stops on sample alert SA-01", async () => {
        const v = await scanSample("photo_sa01_rendamal");
        expect(v.mode === "live_vision", `mode ${v.mode}`);
        expect(v.verdict === "STOP_DO_NOT_TAKE", `verdict ${v.verdict}${readOf(p)}`);
        expect(v.codes.includes("NAFDAC_ALERT_SA-01"), `findings ${v.codes}`);
      });

      await step("Live: Proquinel front+back photos combine to the cloned C7-3316 STOP", async () => {
        const v = await scanSample("photo_sa02_proquinel");
        expect(v.verdict === "STOP_DO_NOT_TAKE", `verdict ${v.verdict}${readOf(p)}`);
        expect(v.codes.includes("NAFDAC_ALERT_SA-02"), `findings ${v.codes}`);
        const text = await p.getByTestId("greenbook-comparison").innerText();
        expect(text.includes("Vitaferr B12 Capsules"), text);
      });

      await step("Live: Glucorax lookalike photo is never cleared through the UI", async () => {
        const v = await scanSample("photo_sa04_glucorax");
        expect(v.verdict !== "NO_ALERT_VERIFY_MAS", `verdict ${v.verdict}${readOf(p)}`);
      });

      // The model reads a poor photo differently from run to run, so one pass
      // proves little. Bytes appended after the JPEG end marker leave the
      // pixels untouched but defeat the OCR cache, so each read is fresh.
      // Three at a time: more makes the model time out, which says nothing
      // about the photo.
      const freshReads = async (file: string, tag: string) => {
        const photo = readFileSync(resolve(ROOT, "scripts/sample-photos", file));
        const reads: Array<{ verification: { verdict: string; findings: Array<{ code: string }> }; extracted?: { product_name?: string } }> = [];
        for (let start = 0; start < FRESH_READS; start += 3) {
          const batch = await Promise.all(
            Array.from({ length: Math.min(3, FRESH_READS - start) }, async (_, j) => {
              const i = start + j;
              const bytes = Buffer.concat([photo, Buffer.from(`komb-e2e-${Date.now()}-${i}`)]);
              const res = await fetch(`${base}/api/scan`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  mode: "image",
                  lga: "Ilorin South",
                  device_id: `e2e-${tag}-${i}`,
                  images: [{ base64: bytes.toString("base64"), mime_type: "image/jpeg" }],
                }),
              });
              const data = await res.json();
              expect(res.ok, `read ${i + 1}: HTTP ${res.status} ${JSON.stringify(data).slice(0, 200)}`);
              expect(data.vision_cache_hit !== true, `read ${i + 1} came from the cache`);
              return data;
            })
          );
          reads.push(...batch);
        }
        reads.forEach((d, i) =>
          console.log(
            `     ${tag} read ${i + 1}: ${d.verification.verdict} [${d.verification.findings.map((f) => f.code).join(",")}] name=${JSON.stringify(d.extracted?.product_name)}`
          )
        );
        return reads;
      };

      await step(`Live: ${FRESH_READS} fresh reads of a blurry phone photo of the fake never come back green`, async () => {
        const reads = await freshReads("sample-sa04-glucorax-blur.jpg", "blurry-fake");
        const green = reads.filter((d) => d.verification.verdict === "NO_ALERT_VERIFY_MAS");
        expect(green.length === 0, `${green.length} of ${FRESH_READS} reads were cleared: ${green.map((d) => JSON.stringify(d.extracted)).join(" | ")}`);
      });

      await step(`Live: ${FRESH_READS} fresh reads of a tilted phone photo of the genuine pack never say Stop`, async () => {
        const reads = await freshReads("sample-genuine-kovipara-tilted.jpg", "tilted-genuine");
        const stops = reads.filter((d) => d.verification.verdict === "STOP_DO_NOT_TAKE");
        expect(stops.length === 0, `${stops.length} of ${FRESH_READS} reads said Stop: ${stops.map((d) => JSON.stringify(d.extracted)).join(" | ")}`);
      });

      await step("Live: genuine Kovipara pack reads C7-2041 and matches the sample registry", async () => {
        const v = await scanSample("photo_kovipara_genuine");
        expect(v.verdict === "NO_ALERT_VERIFY_MAS", `verdict ${v.verdict}${readOf(p)}`);
        expect(v.codes.includes("GREENBOOK_RECORD_MATCHED"), `findings ${v.codes}`);
        const text = await p.getByTestId("greenbook-comparison").innerText();
        expect(text.includes("Kovipara 500mg Tablets"), text);
      });

      await step("Live: the same photo again is served from the OCR cache", async () => {
        const v = await scanSample("photo_kovipara_genuine");
        expect(v.cacheHit === "true", `cache hit ${v.cacheHit}`);
        expect(v.verdict === "NO_ALERT_VERIFY_MAS", `verdict ${v.verdict}${readOf(p)}`);
      });

      await step("Live: a photo chosen through the file picker goes through the same path", async () => {
        await clearPhotos();
        await p
          .locator('input[type="file"]')
          .first()
          .setInputFiles(resolve(ROOT, "public/demo-packs/sample-genuine-kovipara.jpg"));
        await p.getByText("1/2 loaded").waitFor({ timeout: 15_000 });
        const v = await scan(p, () => p.getByTestId("scan-photos").click());
        expect(v.mode === "live_vision", `mode ${v.mode}`);
        expect(v.verdict === "NO_ALERT_VERIFY_MAS", `verdict ${v.verdict}${readOf(p)}`);
      });
      await context.close();
    }
  } finally {
    await launched?.close();
    server.child.kill();
    rmSync(server.radarDir, { recursive: true, force: true });
  }

  const failed = results.filter((r) => !r.ok);
  console.log(
    `\ne2e: ${results.length - failed.length} passed, ${failed.length} failed; live photo reading ${liveTier}`
  );
  if (failed.length > 0) {
    console.log(`\nserver log:\n${server.logs.join("").slice(-4000)}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("e2e runner crashed:", err);
  process.exit(1);
});
