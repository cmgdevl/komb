import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium, type Page } from "playwright";

// Renders the fictional sample pack photos the demo loads, from HTML, so no
// photo of a real product or of someone else's work ships in the repo. Each
// pack prints only sample-dataset details and a "fictional sample pack" line.
// It also writes phone-style versions (tilted, glare, blur, low resolution,
// dim light) that scripts/read-sample-photos.ts reads repeatedly with the
// live model.
//
//   npx tsx scripts/render-sample-packs.ts

const ROOT = resolve(__dirname, "..");
const PACK_DIR = resolve(ROOT, "public/demo-packs");
const PHONE_DIR = resolve(ROOT, "scripts/sample-photos");

const CSS = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: #fff; font-family: "Nimbus Sans", "DejaVu Sans", sans-serif; color: #1b1b1b; }
  .face { position: relative; overflow: hidden; display: flex; }
  .brand { font-family: "URW Gothic", "Nimbus Sans", sans-serif; font-weight: 700; letter-spacing: -1px; line-height: 1; }
  .panel { background: #fff; padding: 34px 38px; display: flex; flex-direction: column; gap: 10px; font-size: 21px; line-height: 1.32; }
  .panel b { font-weight: 700; }
  .codes { margin-top: 6px; border: 2px solid #1b1b1b; padding: 12px 16px; font-family: "Nimbus Mono PS", "DejaVu Sans Mono", monospace; font-size: 24px; line-height: 1.45; font-weight: 700; }
  .small { font-size: 16px; color: #444; }
  .sample { position: absolute; left: 0; right: 0; bottom: 0; padding: 6px 0; text-align: center; font-size: 13px; letter-spacing: 0.5px; color: #555; background: rgba(255,255,255,0.85); }
`;

interface Face {
  file: string;
  width: number;
  height: number;
  body: string;
}

const SAMPLE_LINE = `<div class="sample">Fictional sample pack for the Komb demo. Not a real medicine.</div>`;

const FACES: Face[] = [
  {
    // Sample alert SA-01: fabricated registration number, no marketing
    // authorisation holder or factory address (pattern of NAFDAC Alert 042/2026).
    file: "sample-sa01-rendamal.jpg",
    width: 1240,
    height: 760,
    body: `
      <div class="face" style="width:1240px;height:760px">
        <div style="width:640px;background:linear-gradient(160deg,#f4c430 0%,#f4c430 55%,#1f7a3a 55%,#1f7a3a 100%);padding:54px 48px;color:#1b1b1b">
          <div class="brand" style="font-size:112px;color:#123d22">Rendamal</div>
          <div style="margin-top:22px;font-size:34px;font-weight:700">Artemether 80mg /<br>Lumefantrine 480mg</div>
          <div style="margin-top:8px;font-size:28px">Tablets</div>
          <div style="position:absolute;left:48px;top:520px;color:#fff;font-size:40px;font-weight:700">6 Tablets</div>
          <div style="position:absolute;left:48px;top:580px;color:#e8f5e9;font-size:24px">Antimalarial</div>
        </div>
        <div class="panel" style="width:600px">
          <div><b>Each tablet contains:</b><br>Artemether 80mg, Lumefantrine 480mg</div>
          <div><b>Dosage:</b> As directed by the physician.</div>
          <div class="small">Store below 30°C in a dry place. Keep out of reach of children.</div>
          <div class="codes">NAFDAC REG. NO: 02-9175<br>BATCH NO: RD5203<br>MFG. DATE: 01/2026<br>EXP. DATE: 12/2027</div>
          <div style="margin-top:8px"><b>Packed by:</b> Rendam Pharma Packing Ltd</div>
        </div>
        ${SAMPLE_LINE}
      </div>`,
  },
  {
    // Sample alert SA-02, front: counterfeit proguanil (pattern of Alert 023/2026).
    file: "sample-sa02-proquinel-front.jpg",
    width: 1200,
    height: 760,
    body: `
      <div class="face" style="width:1200px;height:760px;background:#fff">
        <div style="position:absolute;left:0;top:0;width:1200px;height:150px;background:#1d4f91"></div>
        <div style="position:absolute;left:0;top:150px;width:1200px;height:18px;background:#e23b3b"></div>
        <div style="position:absolute;left:70px;top:230px">
          <div class="brand" style="font-size:136px;color:#1d4f91">PROQUINEL</div>
          <div style="margin-top:26px;font-size:40px;font-weight:700">Proguanil Hydrochloride</div>
          <div style="margin-top:6px;font-size:36px">Tablets B.P. 100mg</div>
          <div style="margin-top:40px;font-size:30px;color:#444">Antimalarial · 10 x 10 Tablets</div>
        </div>
        <div style="position:absolute;right:70px;top:46px;color:#fff;font-size:30px;font-weight:700">Rx only</div>
        ${SAMPLE_LINE}
      </div>`,
  },
  {
    // Sample alert SA-02, back: carries C7-3316, the registration number of the
    // genuine Vitaferr B12 Capsules, and batch PQ600.
    file: "sample-sa02-proquinel-back.jpg",
    width: 1200,
    height: 760,
    body: `
      <div class="face" style="width:1200px;height:760px;background:#fff">
        <div style="position:absolute;left:0;top:0;width:1200px;height:40px;background:#1d4f91"></div>
        <div class="panel" style="position:absolute;left:40px;top:70px;width:1120px">
          <div><b>Composition:</b> Each uncoated tablet contains Proguanil Hydrochloride B.P. 100mg.</div>
          <div><b>Indications:</b> Prevention of malaria. <b>Dosage:</b> As directed by the physician.</div>
          <div class="small">Store below 30°C. Protect from light and moisture. Keep out of reach of children.</div>
          <div class="codes" style="width:560px">NAFDAC Reg. No.: C7-3316<br>Batch No.: PQ600<br>Mfg. Date: 02/2026<br>Exp. Date: 01/2029</div>
          <div style="margin-top:6px"><b>Manufactured by:</b> Sunking Industry PVC</div>
        </div>
        ${SAMPLE_LINE}
      </div>`,
  },
  {
    // Sample alert SA-04: misspelled lookalike of the genuine Glucora, batch
    // GTE-262, misspelled maker (pattern of Alert 036/2026).
    file: "sample-sa04-glucorax.jpg",
    width: 1200,
    height: 760,
    body: `
      <div class="face" style="width:1200px;height:760px;background:#f7f3fb">
        <div style="position:absolute;left:0;top:0;width:430px;height:760px;background:linear-gradient(180deg,#6b2c91,#9c4fc4)"></div>
        <div style="position:absolute;left:50px;top:70px;color:#fff">
          <div class="brand" style="font-size:80px">Glucorax</div>
          <div style="margin-top:16px;font-size:46px;font-weight:700">10 mg</div>
          <div style="margin-top:220px;font-size:26px">28 film-coated tablets</div>
        </div>
        <div class="panel" style="position:absolute;left:470px;top:60px;width:690px;background:transparent">
          <div style="font-size:34px;font-weight:700;color:#6b2c91">Dapagliflozin Tablets 10 mg</div>
          <div>For adults with type 2 diabetes. Use only as prescribed.</div>
          <div class="small">Store below 30°C. Keep out of reach of children.</div>
          <div class="codes" style="background:#fff">Batch: GTE-262<br>Mfg: 03/2026<br>Exp: 02/2028</div>
          <div style="margin-top:6px"><b>Manufactured by:</b> Allianze Biotek</div>
        </div>
        ${SAMPLE_LINE}
      </div>`,
  },
  {
    // Genuine sample product: matches the sample registry record C7-2041 by
    // number, name and maker, with a factory address and a MAS scratch panel.
    file: "sample-genuine-kovipara.jpg",
    width: 1240,
    height: 760,
    body: `
      <div class="face" style="width:1240px;height:760px">
        <div style="width:600px;background:#fff;border-right:3px solid #d4202a;padding:56px 50px">
          <div style="width:500px;height:22px;background:#d4202a"></div>
          <div class="brand" style="margin-top:44px;font-size:112px;color:#d4202a">Kovipara</div>
          <div style="margin-top:14px;font-size:58px;font-weight:700">500mg</div>
          <div style="margin-top:20px;font-size:32px">Paracetamol Tablets B.P.</div>
          <div style="margin-top:14px;font-size:26px;color:#444">Relief of pain and fever</div>
          <div style="margin-top:70px;font-size:30px;font-weight:700">96 Tablets</div>
        </div>
        <div class="panel" style="width:640px">
          <div><b>Each tablet contains:</b> Paracetamol B.P. 500mg.</div>
          <div class="small">Do not exceed 8 tablets in 24 hours. Store below 30°C.</div>
          <div class="codes">NAFDAC Reg. No.: C7-2041<br>Batch No.: KP2611<br>Mfg. Date: 05/2026<br>Exp. Date: 04/2029</div>
          <div><b>Manufactured by:</b> Kovira Pharmaceuticals Ltd,<br>Plot 7, Kovira Industrial Layout, Ilorin, Kwara State, Nigeria.</div>
          <div style="display:flex;align-items:center;gap:16px;margin-top:4px">
            <div style="width:190px;height:54px;border-radius:6px;background:repeating-linear-gradient(45deg,#b9b9b9,#b9b9b9 6px,#cfcfcf 6px,#cfcfcf 12px);display:flex;align-items:center;justify-content:center;font-size:15px;font-weight:700;color:#555">SCRATCH HERE</div>
            <div class="small">Scratch for your PIN and text it to <b>38353</b> to confirm this pack.</div>
          </div>
        </div>
        ${SAMPLE_LINE}
      </div>`,
  },
];

// Phone-style versions of the packs a live read must stay safe on.
const PHONE_VARIANTS: Array<{ name: string; css: string; width: number; quality: number; glare?: string }> = [
  { name: "tilted", css: "transform: perspective(1400px) rotateX(16deg) rotateY(-14deg) rotateZ(-5deg) scale(0.84);", width: 1280, quality: 80 },
  { name: "glare", css: "", width: 1280, quality: 80, glare: "radial-gradient(ellipse 260px 170px at 72% 31%, rgba(255,255,255,0.95), rgba(255,255,255,0.55) 45%, rgba(255,255,255,0) 75%)" },
  { name: "blur", css: "filter: blur(2.2px);", width: 1000, quality: 75 },
  { name: "lowres", css: "", width: 460, quality: 38 },
  { name: "dim", css: "filter: brightness(0.55) contrast(0.85) sepia(0.3) blur(0.7px);", width: 1100, quality: 70 },
];
const PHONE_SOURCES = ["sample-sa01-rendamal.jpg", "sample-genuine-kovipara.jpg", "sample-sa04-glucorax.jpg"];

async function renderFace(page: Page, face: Face) {
  await page.setViewportSize({ width: face.width, height: face.height });
  await page.setContent(`<!doctype html><html><head><style>${CSS}</style></head><body>${face.body}</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  const jpg = await page.screenshot({ type: "jpeg", quality: 88, clip: { x: 0, y: 0, width: face.width, height: face.height } });
  writeFileSync(resolve(PACK_DIR, face.file), jpg);
  console.log(`pack  public/demo-packs/${face.file} (${Math.round(jpg.length / 1024)} KB)`);
}

async function renderPhone(page: Page, source: string, variant: (typeof PHONE_VARIANTS)[number]) {
  const data = readFileSync(resolve(PACK_DIR, source)).toString("base64");
  const height = Math.round(variant.width * 0.75);
  await page.setViewportSize({ width: variant.width, height });
  await page.setContent(`<!doctype html><html><head><style>
    * { margin: 0; padding: 0; }
    body { width: ${variant.width}px; height: ${height}px; overflow: hidden; display: flex; align-items: center; justify-content: center;
      background: radial-gradient(ellipse at 30% 20%, #8a6a4a, #5b4330 70%); }
    .wrap { position: relative; width: 92%; ${variant.css} box-shadow: 0 18px 40px rgba(0,0,0,0.45); }
    .wrap img { display: block; width: 100%; }
    .glare { position: absolute; inset: 0; background: ${variant.glare ?? "none"}; }
  </style></head><body><div class="wrap"><img src="data:image/jpeg;base64,${data}"><div class="glare"></div></div></body></html>`);
  await page.waitForFunction(() => Array.from(document.images).every((i) => i.complete));
  const jpg = await page.screenshot({ type: "jpeg", quality: variant.quality });
  const out = `${source.replace(/\.jpg$/, "")}-${variant.name}.jpg`;
  writeFileSync(resolve(PHONE_DIR, out), jpg);
  console.log(`phone scripts/sample-photos/${out} (${Math.round(jpg.length / 1024)} KB)`);
}

async function main() {
  mkdirSync(PACK_DIR, { recursive: true });
  mkdirSync(PHONE_DIR, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.KOMB_CHROMIUM_PATH || undefined });
  try {
    const page = await browser.newPage();
    for (const face of FACES) await renderFace(page, face);
    for (const source of PHONE_SOURCES) for (const variant of PHONE_VARIANTS) await renderPhone(page, source, variant);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error("render-sample-packs failed:", err);
  process.exit(1);
});
