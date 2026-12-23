// Builds docs/pitch-deck/komb-pitch.pptx: the 5-slide, 8-minute stage pitch.
// Design follows the submitted deck (.github/submission/komb-slides.html); content is
// trimmed for speaking, with the talk track in each slide's speaker notes.
//
//   npm install --no-save pptxgenjs && node docs/pitch-deck/build-pptx.cjs
const path = require("node:path");
const fs = require("node:fs");
const pptxgen = require("pptxgenjs");

const ROOT = path.resolve(__dirname, "../..");
const OUT = path.join(__dirname, "komb-pitch.pptx");

const COLORS = {
  ink: "15181C",
  ink2: "4B525B",
  ink3: "5F6670",
  brand: "2F3A8F",
  brandDeep: "252E72",
  brandTint: "ECEEFA",
  brandSoft: "C9CEF0",
  canvas: "F6F5F0",
  card: "FFFFFF",
  raised: "FBFAF7",
  line: "E2DFD6",
  stop: "B42318",
  stopTint: "FEF3F2",
  stopLine: "FECDCA",
  caution: "B54708",
  cautionTint: "FFFAEB",
  cautionLine: "FEDF89",
  safe: "0F5D46",
  safeTint: "ECFDF5",
  safeLine: "A7F3D0",
  info: "475467",
};
const THEME = {
  name: "Komb",
  font: "Arial",
  colors: {
    dk1: COLORS.ink,
    lt1: "FFFFFF",
    dk2: COLORS.brand,
    lt2: COLORS.canvas,
    accent1: COLORS.brand,
    accent2: COLORS.stop,
    accent3: COLORS.caution,
    accent4: COLORS.safe,
    accent5: COLORS.ink2,
    accent6: COLORS.brandTint,
    hlink: COLORS.brand,
    folHlink: COLORS.brandDeep,
  },
};

const W = 13.333;
const M = 0.75;
const CW = W - 2 * M;

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE";
pres.author = "Komb";
pres.title = "Komb: check a medicine pack before you take it";
pres.theme = { headFontFace: THEME.font, bodyFontFace: THEME.font };

// The Komb mark, from its 44.5 x 48 SVG, 0.32" tall.
const k = 0.32 / 48;
const mark = [
  [0, 0, 9, 48],
  [12.75, 0, 3.5, 48],
  [20.5, 16, 6, 16],
  [29.5, 6, 6, 13],
  [29.5, 29, 6, 13],
  [38.5, 0, 6, 10],
  [38.5, 38, 6, 10],
].map(([x, y, w, h]) => ({
  rect: { x: M + x * k, y: 0.5 + y * k, w: w * k, h: h * k, fill: { color: COLORS.brand }, line: { type: "none" } },
}));

pres.defineSlideMaster({
  title: "KOMB_CONTENT",
  background: { color: COLORS.canvas },
  objects: [
    ...mark,
    {
      text: {
        text: "Komb",
        options: { x: M + 0.42, y: 0.44, w: 1.5, h: 0.44, fontSize: 17, bold: true, color: COLORS.ink, margin: 0, valign: "middle" },
      },
    },
    {
      placeholder: {
        options: { name: "label", type: "body", x: 7.6, y: 0.44, w: W - M - 7.6, h: 0.44, fontSize: 13, color: COLORS.ink3, align: "right", valign: "middle", margin: 0 },
        text: "",
      },
    },
    {
      placeholder: {
        options: { name: "kicker", type: "body", x: M, y: 1.2, w: CW, h: 0.42, fontSize: 17, bold: true, color: COLORS.brand, margin: 0, valign: "middle" },
        text: "",
      },
    },
    {
      placeholder: {
        options: { name: "title", type: "title", x: M, y: 1.62, w: CW, h: 0.95, fontSize: 40, bold: true, color: COLORS.ink, margin: 0, valign: "middle" },
        text: "",
      },
    },
  ],
});

const card = (slide, name, x, y, w, h, fill = COLORS.card, line = COLORS.line) =>
  slide.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    objectName: name,
    x,
    y,
    w,
    h,
    rectRadius: 0.14,
    fill: { color: fill },
    line: { color: line, width: 0.75 },
  });

const text = (slide, name, value, opts) =>
  slide.addText(value, { objectName: name, isTextBox: true, margin: 0, fontFace: THEME.font, color: COLORS.ink, valign: "top", ...opts });

const pill = (slide, name, label, x, y, w, color, fill, lineColor) => {
  slide.addShape(pres.shapes.ROUNDED_RECTANGLE, { objectName: `${name} pill`, x, y, w, h: 0.4, rectRadius: 0.1, fill: { color: fill }, line: { color: lineColor, width: 0.75 } });
  slide.addShape(pres.shapes.OVAL, { objectName: `${name} dot`, x: x + 0.2, y: y + 0.14, w: 0.12, h: 0.12, fill: { color }, line: { type: "none" } });
  text(slide, `${name} text`, label, { x: x + 0.42, y, w: w - 0.5, h: 0.4, fontSize: 14, bold: true, color, valign: "middle" });
};

const newSlide = (label, kicker, title) => {
  const s = pres.addSlide({ masterName: "KOMB_CONTENT" });
  s.addText(label, { placeholder: "label" });
  s.addText(kicker, { placeholder: "kicker" });
  s.addText(title, { placeholder: "title" });
  return s;
};

// ---------------------------------------------------------------- 1. Problem
{
  const s = newSlide("The problem · 1 / 5", "At a Kwara chemist's counter", "Buying medicine is a guess");
  text(s, "Problem body", "A parent buying an antimalarial has seconds before paying. The facts that could stop a fake exist, but nobody checks them at the counter.", {
    x: M,
    y: 2.95,
    w: 5.6,
    h: 1.6,
    fontSize: 20,
    color: COLORS.ink2,
    lineSpacingMultiple: 1.15,
  });
  card(s, "Problem callout", M, 5.55, 5.6, 1.2, COLORS.brandTint, COLORS.brandSoft);
  text(s, "Problem callout text", [
    { text: "Today the buyer trusts the seller.", options: { breakLine: true } },
    { text: "Komb checks the box first.", options: { bold: true, color: COLORS.brand } },
  ], { x: M + 0.35, y: 5.55, w: 5.0, h: 1.2, fontSize: 19, valign: "middle" });

  const gx = 6.85;
  const gw = W - M - gx;
  text(s, "Sources label", "Four sources, none checked at the counter", { x: gx, y: 2.95, w: gw, h: 0.4, fontSize: 14, bold: true, color: COLORS.ink3 });
  const sources = [
    ["NAFDAC alerts", "One web post at a time"],
    ["Greenbook registry", "Shows a number exists, not whose it is"],
    ["Warning lists", "Spread over separate notices"],
    ["Scratch codes", "Printed on only some packs"],
  ];
  const ch = 0.78;
  sources.forEach(([name, line], i) => {
    const y = 3.45 + i * (ch + 0.13);
    card(s, `Source ${i + 1}`, gx, y, gw, ch);
    s.addShape(pres.shapes.OVAL, { objectName: `Source ${i + 1} badge`, x: gx + 0.25, y: y + 0.18, w: 0.42, h: 0.42, fill: { color: COLORS.brandTint }, line: { type: "none" } });
    text(s, `Source ${i + 1} number`, String(i + 1), { x: gx + 0.25, y: y + 0.18, w: 0.42, h: 0.42, fontSize: 14, bold: true, color: COLORS.brand, align: "center", valign: "middle" });
    text(s, `Source ${i + 1} text`, [
      { text: name, options: { bold: true, color: COLORS.ink, fontSize: 17, breakLine: true } },
      { text: line, options: { color: COLORS.ink2, fontSize: 14 } },
    ], { x: gx + 0.85, y: y + 0.07, w: gw - 1.1, h: ch - 0.14, valign: "middle" });
  });
  s.addNotes(
    "About 1 minute.\n\nOpen with the person: a parent at a chemist's counter in Ilorin, buying an antimalarial for a child. They have seconds and they trust the seller.\n\nThe information that would catch a fake already exists: NAFDAC posts alerts, the Greenbook lists registered numbers, NAFDAC names companies to avoid, and some packs carry scratch codes. But it is scattered over four places, and nobody opens them at the counter.\n\nThe registry only tells you a number exists. Counterfeiters print real numbers stolen from other medicines, so 'the number is real' proves nothing.\n\nLine to land: Komb checks the box first."
  );
}

// ---------------------------------------------------------------- 2. How it works
{
  const s = newSlide("How it works · 2 / 5", "Two photos, one answer, one next step", "The AI reads, code decides");
  const y = 2.85;
  const h = 3.55;
  const gap = 0.55;
  const w = (CW - 2 * gap) / 3;
  const cols = [0, 1, 2].map((i) => M + i * (w + gap));
  const heads = [
    ["1 · Read", "Gemini reads the label"],
    ["2 · Check", "Five fixed checks"],
    ["3 · Decide", "Four answers"],
  ];
  heads.forEach(([step, head], i) => {
    card(s, `Step ${i + 1}`, cols[i], y, w, h);
    text(s, `Step ${i + 1} label`, step, { x: cols[i] + 0.35, y: y + 0.3, w: w - 0.7, h: 0.35, fontSize: 14, bold: true, color: COLORS.brand });
    text(s, `Step ${i + 1} head`, head, { x: cols[i] + 0.35, y: y + 0.66, w: w - 0.7, h: 0.8, fontSize: 21, bold: true });
    if (i < 2) {
      text(s, `Arrow ${i + 1}`, "→", { x: cols[i] + w, y: y + h / 2 - 0.3, w: gap, h: 0.6, fontSize: 24, color: COLORS.ink3, align: "center", valign: "middle" });
    }
  });
  text(s, "Read body", [
    { text: "Front and back photos. It returns only what is printed.", options: { breakLine: true } },
    { text: " ", options: { breakLine: true, fontSize: 8 } },
    { text: "It has no verdict field.", options: { bold: true, color: COLORS.ink } },
  ], { x: cols[0] + 0.35, y: y + 1.6, w: w - 0.7, h: 1.7, fontSize: 16, color: COLORS.ink2, lineSpacingMultiple: 1.1 });
  const checks = ["Safety alerts", "Warning list", "Registry: number, medicine, maker", "Label and expiry", "Kwara LGA radar"];
  text(
    s,
    "Check list",
    checks.map((c, i) => ({ text: c, options: { bullet: { indent: 16 }, breakLine: i < checks.length - 1 } })),
    { x: cols[1] + 0.35, y: y + 1.6, w: w - 0.6, h: 1.8, fontSize: 16, color: COLORS.ink, paraSpaceAfter: 5 }
  );
  const verdicts = [
    ["Stop: do not take", COLORS.stop, COLORS.stopTint, COLORS.stopLine],
    ["Pause: check closely", COLORS.caution, COLORS.cautionTint, COLORS.cautionLine],
    ["Need another photo", COLORS.info, COLORS.raised, COLORS.line],
    ["No warning on file", COLORS.safe, COLORS.safeTint, COLORS.safeLine],
  ];
  verdicts.forEach(([label, c, f, l], i) => pill(s, `Verdict ${i + 1}`, label, cols[2] + 0.35, y + 1.55 + i * 0.48, w - 0.7, c, f, l));
  text(s, "How footer", [
    { text: "Every reason shown, with a pre-filled NAFDAC report. " },
    { text: "Komb informs; it never certifies a pack.", options: { bold: true, color: COLORS.ink } },
  ], { x: M, y: 6.55, w: CW, h: 0.45, fontSize: 16, color: COLORS.ink2, valign: "middle" });
  s.addNotes(
    "About 1 minute 15.\n\nThree steps. One: you photograph the front and back. Gemini reads the label, and only the label: name, registration number, batch, dates, maker, and which fields it was unsure of. It has no verdict field; it cannot say 'safe'.\n\nTwo: plain code runs five fixed checks: NAFDAC alerts, the warning list, a three-way registry match of number, medicine and maker, the label and expiry rules, and the shared LGA radar.\n\nThree: one of four answers in plain words. Stop, Pause, take another photo, or no warning on file. Never a percentage. An unsure read is never cleared green.\n\nEvery reason is shown, and the NAFDAC report is pre-filled."
  );
}

// ---------------------------------------------------------------- 3. The moment
{
  const s = newSlide("Live demo · 3 / 5", "A real number on the wrong medicine", "A stolen registration number is a Stop");
  const imgW = 4.3;
  const imgH = imgW * (760 / 1200);
  card(s, "Pack frame", M, 2.95, imgW + 0.3, imgH + 0.95);
  s.addImage({
    objectName: "Sample pack front",
    path: path.join(ROOT, "public/demo-packs/sample-sa02-proquinel-front.jpg"),
    x: M + 0.15,
    y: 3.1,
    w: imgW,
    h: imgH,
    altText: "Fictional sample pack: Proquinel 100mg tablets, front",
  });
  text(s, "Pack caption", "Sample pack: Proquinel, printing number C7-3316", { x: M + 0.3, y: 3.1 + imgH + 0.18, w: imgW - 0.3, h: 0.45, fontSize: 14, color: COLORS.ink2, valign: "middle" });

  const px = M + imgW + 0.7;
  const pw = W - M - px;
  card(s, "Stop panel", px, 2.95, pw, 3.95, COLORS.stopTint, COLORS.stopLine);
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { objectName: "Stop badge", x: px + 0.4, y: 3.25, w: 2.55, h: 0.55, rectRadius: 0.27, fill: { color: COLORS.stop }, line: { type: "none" } });
  text(s, "Stop badge text", "Stop: do not take", { x: px + 0.4, y: 3.25, w: 2.55, h: 0.55, fontSize: 17, bold: true, color: "FFFFFF", align: "center", valign: "middle" });

  const cy = 4.1;
  const colW = (pw - 0.8 - 0.3) / 2;
  [
    ["What the pack says", "Proquinel", "Sunking Industry PVC", COLORS.stop],
    ["Registry: C7-3316 is", "Vitaferr B12", "Telmora Healthcare", COLORS.ink],
  ].forEach(([label, product, maker, color], i) => {
    const x = px + 0.4 + i * (colW + 0.3);
    card(s, `Compare ${i + 1}`, x, cy, colW, 1.6);
    text(s, `Compare ${i + 1} label`, label, { x: x + 0.3, y: cy + 0.22, w: colW - 0.6, h: 0.35, fontSize: 13, color: COLORS.ink3 });
    text(s, `Compare ${i + 1} product`, product, { x: x + 0.3, y: cy + 0.6, w: colW - 0.6, h: 0.45, fontSize: 20, bold: true, color });
    text(s, `Compare ${i + 1} maker`, maker, { x: x + 0.3, y: cy + 1.05, w: colW - 0.6, h: 0.45, fontSize: 14, color: COLORS.ink2 });
  });
  card(s, "Genuine line", px + 0.4, 5.95, pw - 0.8, 0.65, COLORS.safeTint, COLORS.safeLine);
  s.addShape(pres.shapes.OVAL, { objectName: "Genuine dot", x: px + 0.65, y: 6.205, w: 0.14, h: 0.14, fill: { color: COLORS.safe }, line: { type: "none" } });
  text(s, "Genuine text", [
    { text: "Genuine Vitaferr B12, same number: " },
    { text: "No warning on file", options: { bold: true, color: COLORS.safe } },
  ], { x: px + 0.95, y: 5.95, w: pw - 1.5, h: 0.65, fontSize: 15, color: COLORS.ink, valign: "middle" });
  s.addNotes(
    "About 2 minutes 30, including the live demo.\n\nThis is the case most checkers miss. Proquinel is a fake antimalarial that prints C7-3316. The number is real, but it belongs to Vitaferr B12 by Telmora. Komb shows both side by side and says Stop. The genuine Vitaferr pack with the same number passes, so the real owner is never blocked.\n\n(The packs here are fictional, patterned on NAFDAC alert 023/2026.)\n\nLIVE DEMO on komb-production.up.railway.app:\n1. Tap the Proquinel front + back sample: Stop, with the owner side by side.\n2. Type in a real pack: Emgyl 400, number 04-7953, Emzor. Komb asks the live NAFDAC Greenbook: 'matches the live NAFDAC Greenbook'.\n3. Optional, after submission: type Ulmicort 0.5mg/ml, batch 25770416E, Legency Remedies. Stop: NAFDAC alert 037/2026, an alert the watcher agent found and a person approved.\n\nIf the network fails, the sample packs still run on the phone."
  );
}

// ---------------------------------------------------------------- 4. Radar
{
  const s = newSlide("The radar · 4 / 5", "The shared Kwara LGA radar", "A radar one phone can't fake");
  const lw = 7.0;
  card(s, "Radar card", M, 2.95, lw, 3.95);
  text(s, "Radar batch", "Batch KW-8821 · Ilorin East", { x: M + 0.4, y: 3.2, w: 4.6, h: 0.45, fontSize: 20, bold: true });
  text(s, "Radar window", "last 48 hours", { x: M + lw - 2.4, y: 3.2, w: 2.0, h: 0.45, fontSize: 14, color: COLORS.ink3, align: "right", valign: "middle" });
  const phones = [
    ["Phone 1", "1 of 3", COLORS.ink, COLORS.raised, COLORS.line],
    ["Same phone", "Still 1", COLORS.ink, COLORS.raised, COLORS.line],
    ["Phone 2", "2 of 3", COLORS.ink, COLORS.raised, COLORS.line],
    ["Phone 3", "Pause", COLORS.caution, COLORS.cautionTint, COLORS.cautionLine],
  ];
  const pg = 0.2;
  const pw = (lw - 0.8 - 3 * pg) / 4;
  phones.forEach(([who, count, color, fill, line], i) => {
    const x = M + 0.4 + i * (pw + pg);
    card(s, `Phone ${i + 1}`, x, 3.9, pw, 1.15, fill, line);
    text(s, `Phone ${i + 1} who`, who, { x: x + 0.2, y: 4.02, w: pw - 0.3, h: 0.35, fontSize: 13, color: COLORS.ink3 });
    text(s, `Phone ${i + 1} count`, count, { x: x + 0.2, y: 4.42, w: pw - 0.3, h: 0.45, fontSize: 20, bold: true, color });
  });
  const rules = [
    ["3 different phones in 48 hours", " warn everyone checking in that LGA"],
    ["Repeats count once,", " and typed-in entries never vote"],
  ];
  text(
    s,
    "Radar rules",
    rules.map(([b, r], i) => [
      { text: b, options: { bold: true, color: COLORS.ink, bullet: { indent: 16 } } },
      { text: r, options: { color: COLORS.ink2, breakLine: i < rules.length - 1 } },
    ]).flat(),
    { x: M + 0.4, y: 5.35, w: lw - 0.8, h: 1.3, fontSize: 17, paraSpaceAfter: 8 }
  );

  const rx = M + lw + 0.4;
  const rw = W - M - rx;
  card(s, "Live card", rx, 2.95, rw, 3.95, COLORS.brand, COLORS.brand);
  text(s, "Live label", "Live on Railway", { x: rx + 0.4, y: 3.25, w: rw - 0.8, h: 0.35, fontSize: 14, bold: true, color: COLORS.brandSoft });
  text(s, "Live head", "One shared radar", { x: rx + 0.4, y: 3.65, w: rw - 0.8, h: 0.55, fontSize: 22, bold: true, color: "FFFFFF" });
  text(s, "Live body", "Every check is logged in Postgres, so the radar survives restarts and shows where fakes are being found.", {
    x: rx + 0.4,
    y: 4.35,
    w: rw - 0.8,
    h: 1.2,
    fontSize: 16,
    color: "FFFFFF",
    lineSpacingMultiple: 1.1,
  });
  text(s, "Live privacy", "No photos, no IP addresses: each phone is an anonymous hash.", { x: rx + 0.4, y: 5.75, w: rw - 0.8, h: 0.85, fontSize: 15, color: COLORS.brandSoft });
  s.addNotes(
    "About 1 minute 30.\n\nOne person catching a fake helps one family. The radar makes it help a whole LGA.\n\nWhen three different phones flag the same batch in the same LGA within 48 hours, everyone checking a pack there sees a warning. One phone repeating itself counts once, and typed-in entries never vote, so one person cannot raise an alarm alone. A cluster gives Pause, never Stop.\n\nIt runs on a shared Postgres database on Railway. We store no photos and no IP addresses; each phone is an anonymous hash.\n\nIf time allows, show the radar on three phones in the room."
  );
}

// ---------------------------------------------------------------- 5. Agents, proof, next
{
  const s = newSlide("Built with agents · 5 / 5", "Built with AI agents, checked by a person", "It runs today, on real NAFDAC data");
  const lw = 6.0;
  card(s, "Agents card", M, 2.95, lw, 3.95);
  text(s, "Agents head", "The agents", { x: M + 0.4, y: 3.2, w: lw - 0.8, h: 0.45, fontSize: 20, bold: true });
  const agents = [
    ["Gemini CLI", "built the first prototype"],
    ["Claude Code", "audited, fixed and tested it"],
    ["Gemini 3.1 Flash Lite", "reads every pack photo"],
    ["Alert watcher agent", "reads NAFDAC every 6 hours; a person approves"],
  ];
  agents.forEach(([name, role], i) => {
    const y = 3.75 + i * 0.75;
    s.addShape(pres.shapes.OVAL, { objectName: `Agent ${i + 1} dot`, x: M + 0.42, y: y + 0.11, w: 0.14, h: 0.14, fill: { color: COLORS.brand }, line: { type: "none" } });
    text(s, `Agent ${i + 1}`, [
      { text: name, options: { bold: true, color: COLORS.ink, fontSize: 16, breakLine: true } },
      { text: role, options: { color: COLORS.ink2, fontSize: 14 } },
    ], { x: M + 0.75, y, w: lw - 1.15, h: 0.62 });
  });
  const tagY = 3.75 + 3 * 0.75 + 0.02;
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { objectName: "After submission tag", x: M + 3.35, y: tagY, w: 1.95, h: 0.3, rectRadius: 0.15, fill: { color: COLORS.cautionTint }, line: { color: COLORS.cautionLine, width: 0.75 } });
  text(s, "After submission tag text", "Added after submission", { x: M + 3.35, y: tagY, w: 1.95, h: 0.3, fontSize: 11, bold: true, color: COLORS.caution, align: "center", valign: "middle" });

  const rx = M + lw + 0.4;
  const rw = W - M - rx;
  const stats = [
    ["1,197", "rule-matrix cases"],
    ["24", "engine tests"],
    ["25", "browser tests"],
  ];
  const sw = (rw - 2 * 0.25) / 3;
  stats.forEach(([n, label], i) => {
    const x = rx + i * (sw + 0.25);
    card(s, `Stat ${i + 1}`, x, 2.95, sw, 1.65);
    text(s, `Stat ${i + 1} number`, n, { x: x + 0.22, y: 3.1, w: sw - 0.32, h: 0.7, fontSize: 30, bold: true, color: COLORS.brand, valign: "middle" });
    text(s, `Stat ${i + 1} label`, label, { x: x + 0.22, y: 3.85, w: sw - 0.32, h: 0.6, fontSize: 14, color: COLORS.ink2 });
  });
  card(s, "Next card", rx, 4.85, rw, 2.05);
  text(s, "Next text", [
    { text: "Real packs: ", options: { bold: true, color: COLORS.ink } },
    { text: "real NAFDAC alerts and the live Greenbook", options: { color: COLORS.ink2, breakLine: true } },
    { text: "Next: ", options: { bold: true, color: COLORS.ink } },
    { text: "a pilot with community pharmacies in Ilorin", options: { color: COLORS.ink2, breakLine: true } },
    { text: "komb-production.up.railway.app", options: { bold: true, color: COLORS.brand } },
  ], { x: rx + 0.35, y: 5.05, w: rw - 0.7, h: 1.7, fontSize: 16, paraSpaceAfter: 6, valign: "middle" });
  s.addNotes(
    "About 1 minute 30, then questions.\n\nWe built Komb with AI agents and checked every step ourselves. Gemini CLI built the first prototype. Claude Code audited it, and every mistake it found has a fix and a test, written up in AGENT_LOG.md. Inside the product, Gemini 3.1 Flash Lite reads each pack.\n\nAfter the submission we added an alert watcher agent: every 6 hours it reads NAFDAC's alert page, has Gemini turn new medicine alerts into records, drops any number the notice does not contain, and queues them. A person approves each one before it reaches a check. Say clearly that this was added after submission.\n\nIt runs today on real NAFDAC data, with 1,197 rule cases, 24 engine tests and 25 browser tests.\n\nLimits, said plainly: a starting set of real records plus the live Greenbook, which does not list every medicine; Komb checks what is printed, not the chemistry inside; not yet tested with buyers.\n\nAsk: help us run a pilot with community pharmacies in Ilorin.\n\nIf asked about local models: the decision engine runs entirely on the phone and works offline for typed entries; only reading the photo uses the cloud model."
  );
}

async function writeThemeColors(file) {
  const JSZip = require(require.resolve("jszip", { paths: [require.resolve("pptxgenjs")] }));
  const zip = await JSZip.loadAsync(fs.readFileSync(file));
  const themes = Object.keys(zip.files).filter((f) => /^ppt\/theme\/theme\d+\.xml$/.test(f));
  const slots = Object.entries(THEME.colors)
    .map(([slot, hex]) => `<a:${slot}><a:srgbClr val="${hex}"/></a:${slot}>`)
    .join("");
  for (const t of themes) {
    let xml = await zip.file(t).async("string");
    xml = xml.replace(/<a:clrScheme name="[^"]*">[\s\S]*?<\/a:clrScheme>/, `<a:clrScheme name="${THEME.name}">${slots}</a:clrScheme>`);
    zip.file(t, xml);
  }
  // Repack without folder entries, which cloud previewers refuse.
  const out = new JSZip();
  for (const name of Object.keys(zip.files)) {
    if (zip.files[name].dir) continue;
    out.file(name, await zip.file(name).async("nodebuffer"), { createFolders: false });
  }
  fs.writeFileSync(file, await out.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
}

pres
  .writeFile({ fileName: OUT })
  .then(() => writeThemeColors(OUT))
  .then(() => console.log(`Wrote ${path.relative(ROOT, OUT)}`));
