// Renders .github/submission/komb-slides.html to komb-slides.pdf (1920x1080, one slide per page)
// and, with --png <dir>, one PNG per slide for checking by eye.
import { existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const root = resolve(__dirname, "..");
const html = join(root, ".github/submission/komb-slides.html");
const pdf = join(root, ".github/submission/komb-slides.pdf");
const pngFlag = process.argv.indexOf("--png");
const pngDir = pngFlag > -1 ? resolve(process.argv[pngFlag + 1] ?? "slides-png") : null;

async function main() {
  if (!existsSync(join(root, "node_modules/@fontsource/ibm-plex-sans"))) {
    throw new Error("Run npm install first: the slides load IBM Plex Sans from node_modules.");
  }
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await page.goto(pathToFileURL(html).href, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  const fonts = await page.evaluate(() => document.fonts.check('600 40px "Plex"'));
  if (!fonts) throw new Error("IBM Plex Sans did not load");

  const slides = page.locator("section.slide");
  const count = await slides.count();
  if (count > 5) throw new Error(`The summit allows 5 slides; found ${count}`);

  const overflow = await page.evaluate(() =>
    Array.from(document.querySelectorAll("section.slide")).flatMap((s, i) =>
      Array.from(s.querySelectorAll("*"))
        .filter((el) => {
          const r = el.getBoundingClientRect();
          const b = s.getBoundingClientRect();
          return r.width > 0 && (r.right > b.right + 1 || r.bottom > b.bottom + 1);
        })
        .map((el) => `slide ${i + 1}: <${el.tagName.toLowerCase()} class="${el.className}">`)
    )
  );
  if (overflow.length > 0) throw new Error(`Content runs off the slide:\n${overflow.join("\n")}`);

  if (pngDir) {
    mkdirSync(pngDir, { recursive: true });
    for (let i = 0; i < count; i++) {
      await slides.nth(i).screenshot({ path: join(pngDir, `slide-${i + 1}.png`) });
    }
  }

  await page.pdf({ path: pdf, width: "1920px", height: "1080px", printBackground: true, preferCSSPageSize: true });
  await browser.close();
  console.log(`Wrote ${pdf} (${count} slides)${pngDir ? ` and PNGs in ${pngDir}` : ""}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
