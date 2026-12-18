// Generates every Komb logo, app icon, favicon and social image from one master drawing.
// Run with: npm run brand:assets
// Inputs: the Bold-bars Barcode K below, IBM Plex Sans (OFL) from @fontsource/ibm-plex-sans.
// Outputs: public/brand/** (downloadable logo kit), public/icons/*, public/icon.svg,
//          app/icon.svg, app/apple-icon.png, app/favicon.ico, public/og.jpg (social preview).

import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import opentype from "opentype.js";
import sharp from "sharp";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = (...p) => path.join(ROOT, ...p);

// ---- Brand tokens used by the artwork (keep in sync with app/globals.css) ----
const BRAND = "#2f3a8f"; // Komb Indigo
const INK = "#15181c"; // Ink
const WHITE = "#ffffff";
const BRAND_SOFT = "#c9cdee"; // secondary text on Indigo

// ---- Master mark: Barcode K, "Bold bars" (64-unit grid, bars span y 8..56) ----
const BARS = [
  [10.5, 8, 9, 48],
  [23.25, 8, 3.5, 48],
  [31, 24, 6, 16],
  [40, 14, 6, 13],
  [40, 37, 6, 13],
  [49, 8, 6, 10],
  [49, 46, 6, 10],
];
const MARK = { x: 10.5, y: 8, w: 44.5, h: 48 };
const rects = (fill, dx = 0, dy = 0, s = 1) =>
  BARS.map(
    ([x, y, w, h]) =>
      `<rect x="${r((x - MARK.x) * s + dx)}" y="${r((y - MARK.y) * s + dy)}" width="${r(w * s)}" height="${r(h * s)}" fill="${fill}"/>`
  ).join("");
const r = (n) => Math.round(n * 1000) / 1000;

// ---- Wordmark: "Komb" in IBM Plex Sans SemiBold, outlined ----
const fontDir = path.dirname(require.resolve("@fontsource/ibm-plex-sans/package.json"));
const loadFont = (weight) =>
  opentype.loadSync(path.join(fontDir, "files", `ibm-plex-sans-latin-${weight}-normal.woff`));
const plex600 = loadFont(600);
const plex400 = loadFont(400);

/** Lays out text glyph by glyph with kerning and tracking; returns path data and box. */
function textPath(font, text, x, baseline, size, trackingEm = 0) {
  const scale = size / font.unitsPerEm;
  let cursor = x;
  const parts = [];
  const glyphs = font.stringToGlyphs(text);
  glyphs.forEach((g, i) => {
    parts.push(g.getPath(cursor, baseline, size).toPathData(2));
    cursor += g.advanceWidth * scale + trackingEm * size;
    if (i < glyphs.length - 1) cursor += font.getKerningValue(g, glyphs[i + 1]) * scale;
  });
  const bbox = font.getPath(text, x, baseline, size).getBoundingBox();
  return { d: parts.join(""), width: cursor - x - trackingEm * size, bbox };
}

// Lockup geometry, in mark units: cap height 40 sits on the bars' baseline (y = 56).
const capRatio = plex600.tables.os2.sCapHeight / plex600.unitsPerEm;
const WORD_SIZE = 40 / capRatio;
const GAP = 15;
function lockupSvg(markFill, textFill) {
  const word = textPath(plex600, "Komb", 0, 0, WORD_SIZE, -0.02);
  const lsb = word.bbox.x1; // glyph side bearing of the K
  const textX = MARK.w + GAP - lsb;
  const placed = textPath(plex600, "Komb", textX, MARK.h, WORD_SIZE, -0.02);
  const width = r(placed.bbox.x2);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${MARK.h}" width="${width * 10}" height="${MARK.h * 10}" role="img" aria-label="Komb">${rects(markFill)}<path d="${placed.d}" fill="${textFill}"/></svg>`;
}

const markSvg = (fill) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${MARK.w} ${MARK.h}" width="${MARK.w * 10}" height="${MARK.h * 10}" role="img" aria-label="Komb">${rects(fill)}</svg>`;

/** Square app icon. markRatio = mark height / tile size; radius as a share of the tile. */
function appIconSvg({ size = 1024, markRatio = 0.5, radius = 0.2225, bg = BRAND, fg = WHITE } = {}) {
  const s = (size * markRatio) / MARK.h;
  const dx = (size - MARK.w * s) / 2;
  const dy = (size - MARK.h * s) / 2;
  const rx = r(size * radius);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="Komb"><rect width="${size}" height="${size}" rx="${rx}" fill="${bg}"/>${rects(fg, dx, dy, s)}</svg>`;
}

function ogImageSvg() {
  const W = 1200;
  const H = 630;
  const logoScale = 1.5;
  const word = textPath(plex600, "Komb", 0, 0, WORD_SIZE, -0.02);
  const textX = MARK.w + GAP - word.bbox.x1;
  const logoWord = textPath(plex600, "Komb", textX, MARK.h, WORD_SIZE, -0.02);
  const head1 = textPath(plex600, "Check any medicine pack", 80, 330, 64, -0.01);
  const head2 = textPath(plex600, "before you take it.", 80, 410, 64, -0.01);
  const sub1 = textPath(plex400, "Reads both sides of the box and checks NAFDAC alerts,", 80, 486, 28);
  const sub2 = textPath(plex400, "blacklisted companies and the Greenbook.", 80, 526, 28);
  const foot = textPath(plex400, "Independent tool for Kwara State. Not affiliated with NAFDAC.", 80, 586, 20);
  const bigS = 9.5;
  const bigX = W - MARK.w * bigS + 40;
  const bigY = (H - MARK.h * bigS) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<rect width="${W}" height="${H}" fill="${BRAND}"/>
<g opacity="0.09">${rects(WHITE, bigX, bigY, bigS)}</g>
<g transform="translate(80 92) scale(${logoScale})">${rects(WHITE)}<path d="${logoWord.d}" fill="${WHITE}"/></g>
<path d="${head1.d}${head2.d}" fill="${WHITE}"/>
<path d="${sub1.d}${sub2.d}" fill="${BRAND_SOFT}"/>
<path d="${foot.d}" fill="${BRAND_SOFT}"/>
</svg>`;
}

// ---- Writers ----
function writeText(rel, text) {
  const file = out(rel);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text.endsWith("\n") ? text : `${text}\n`);
  return rel;
}
async function writePng(rel, svg, width, height) {
  const file = out(rel);
  mkdirSync(path.dirname(file), { recursive: true });
  await sharp(Buffer.from(svg), { density: 600 })
    .resize(width, height, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9 })
    .toFile(file);
  return rel;
}
async function writeJpeg(rel, svg, width, height, background, padding = 0) {
  const file = out(rel);
  mkdirSync(path.dirname(file), { recursive: true });
  const inner = await sharp(Buffer.from(svg), { density: 600 })
    .resize(width - padding * 2, height - padding * 2, { fit: "contain", background })
    .flatten({ background })
    .toBuffer();
  await sharp({ create: { width, height, channels: 3, background } })
    .composite([{ input: inner, left: padding, top: padding }])
    .jpeg({ quality: 92, mozjpeg: true })
    .toFile(file);
  return rel;
}
async function writeIco(rel, svg, sizes) {
  const pngs = await Promise.all(
    sizes.map((s) => sharp(Buffer.from(svg), { density: 600 }).resize(s, s).png().toBuffer())
  );
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(sizes.length, 4);
  const dir = Buffer.alloc(16 * sizes.length);
  let offset = 6 + dir.length;
  sizes.forEach((s, i) => {
    const o = i * 16;
    dir.writeUInt8(s >= 256 ? 0 : s, o);
    dir.writeUInt8(s >= 256 ? 0 : s, o + 1);
    dir.writeUInt16LE(1, o + 4);
    dir.writeUInt16LE(32, o + 6);
    dir.writeUInt32LE(pngs[i].length, o + 8);
    dir.writeUInt32LE(offset, o + 12);
    offset += pngs[i].length;
  });
  writeFileSync(out(rel), Buffer.concat([header, dir, ...pngs]));
  return rel;
}

const hex = (h) => ({
  r: parseInt(h.slice(1, 3), 16),
  g: parseInt(h.slice(3, 5), 16),
  b: parseInt(h.slice(5, 7), 16),
});

async function main() {
  const written = [];
  const add = (p) => written.push(p);

  const markOnLight = markSvg(BRAND);
  const markOnDark = markSvg(WHITE);
  const logoOnLight = lockupSvg(BRAND, INK);
  const logoOnDark = lockupSvg(WHITE, WHITE);
  const appIcon = appIconSvg();
  const appIconMaskable = appIconSvg({ markRatio: 0.4, radius: 0 });
  const smallIcon = appIconSvg({ size: 64, markRatio: 0.66, radius: 0.2 });
  const og = ogImageSvg();
  const logoAspect = (svg) => {
    const [, , w, h] = svg.match(/viewBox="([^"]+)"/)[1].split(" ").map(Number);
    return w / h;
  };

  // Vector masters
  add(writeText("public/brand/svg/komb-mark-on-light.svg", markOnLight));
  add(writeText("public/brand/svg/komb-mark-on-dark.svg", markOnDark));
  add(writeText("public/brand/svg/komb-logo-on-light.svg", logoOnLight));
  add(writeText("public/brand/svg/komb-logo-on-dark.svg", logoOnDark));
  add(writeText("public/brand/svg/komb-app-icon.svg", appIcon));
  add(writeText("public/brand/svg/komb-app-icon-maskable.svg", appIconMaskable));

  // Transparent PNGs
  for (const s of [512, 1024]) {
    add(await writePng(`public/brand/png/komb-mark-on-light-${s}.png`, markOnLight, Math.round((s * MARK.w) / MARK.h), s));
    add(await writePng(`public/brand/png/komb-mark-on-dark-${s}.png`, markOnDark, Math.round((s * MARK.w) / MARK.h), s));
  }
  for (const w of [600, 1200, 2400]) {
    const h = Math.round(w / logoAspect(logoOnLight));
    add(await writePng(`public/brand/png/komb-logo-on-light-${w}.png`, logoOnLight, w, h));
    add(await writePng(`public/brand/png/komb-logo-on-dark-${w}.png`, logoOnDark, w, h));
  }
  for (const s of [1024, 512, 192, 180, 48, 32, 16]) {
    add(await writePng(`public/brand/png/komb-app-icon-${s}.png`, s <= 48 ? smallIcon : appIcon, s, s));
  }
  add(await writePng("public/brand/png/komb-app-icon-maskable-512.png", appIconMaskable, 512, 512));

  // JPEGs (no transparency, so each sits on its mode's background)
  const lightBg = hex(WHITE);
  const darkBg = hex(INK);
  add(await writeJpeg("public/brand/jpg/komb-logo-on-light-1200.jpg", logoOnLight, 1200, 400, lightBg, 80));
  add(await writeJpeg("public/brand/jpg/komb-logo-on-dark-1200.jpg", logoOnDark, 1200, 400, darkBg, 80));
  add(await writeJpeg("public/brand/jpg/komb-mark-on-light-1024.jpg", markOnLight, 1024, 1024, lightBg, 200));
  add(await writeJpeg("public/brand/jpg/komb-mark-on-dark-1024.jpg", markOnDark, 1024, 1024, darkBg, 200));
  add(await writeJpeg("public/brand/jpg/komb-app-icon-1024.jpg", appIconMaskable, 1024, 1024, hex(BRAND)));
  add(await writeJpeg("public/brand/jpg/komb-social-1200x630.jpg", og, 1200, 630, hex(BRAND)));
  add(await writePng("public/brand/png/komb-social-1200x630.png", og, 1200, 630));

  // Files the running app uses
  add(writeText("public/icon.svg", appIcon));
  add(writeText("app/icon.svg", smallIcon));
  add(await writePng("app/apple-icon.png", appIconSvg({ radius: 0 }), 180, 180));
  add(await writeIco("app/favicon.ico", smallIcon, [16, 32, 48]));
  add(await writePng("public/icons/icon-192.png", appIcon, 192, 192));
  add(await writePng("public/icons/icon-512.png", appIcon, 512, 512));
  add(await writePng("public/icons/icon-maskable-512.png", appIconMaskable, 512, 512));
  // Social preview: declared in app/layout.tsx metadata (with alt text), served from public/.
  add(await writeJpeg("public/og.jpg", og, 1200, 630, hex(BRAND)));

  console.log(`Wrote ${written.length} files:`);
  for (const f of written) console.log(`  ${f}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
