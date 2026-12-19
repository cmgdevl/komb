# Komb: pitch deck (5 slides)

**Kwara AI Summit 2.0, Build track (Agentic AI & Local Models).** Export as a PDF of exactly 5 slides.

**The finished deck** is [`.github/submission/komb-slides.pdf`](.github/submission/komb-slides.pdf) (source [`komb-slides.html`](.github/submission/komb-slides.html), rebuilt with `npx tsx scripts/render-slides.ts`). It folds the agents slide and the proof slide into slide 5 and gives slide 4 to the database-backed radar. The notes below remain the speaker notes.

**Sample data, said up front.** Every medicine, company, registration number, batch and alert in Komb's demo is fictional, as the summit asks ("Use test or sample data"). Each sample alert copies the pattern of a real 2026 NAFDAC public alert and links to it. The NAFDAC reporting contacts, the MAS scratch-code SMS shortcodes and the Kwara LGAs are real. Put this line on slide 1 and say it in the first sentence of the talk.

**For whoever builds the slides**

- Brand: Komb Indigo `#2f3a8f` for titles and accents, ink `#15181c` for text, canvas `#f6f5f0` for backgrounds, IBM Plex Sans (IBM Plex Mono for numbers). Logo files are in `public/brand/svg/` (`komb-logo-on-light.svg`, `komb-logo-on-dark.svg`). Rules are in `docs/BRAND.md`.
- Green means only "No warning on file", red only "Stop: do not take", amber only "Pause: check closely". Don't use them as decoration.
- Screenshots come from the running app (`npm run dev`), taken after the interface redesign is merged into `main`. Find screens by the names quoted below (sample pack names, verdict labels, button names), not by where they sit on the page.
- No percentage scores, no "verified genuine", no tick marks next to a medicine. Komb never certifies a pack.

---

## Slide 1: Buying medicine at the counter is a guess (Impact, 25%)

**On the slide**

- Falsified medicines are sold in the same shops as genuine ones.
- The facts that could stop a purchase exist, but not at the counter:
  - safety alerts are one-off posts on nafdac.gov.ng
  - the Greenbook is a website search, and a fake often carries a real number stolen from another medicine
  - blacklisted companies sit in separate notices
  - scratch codes (MAS) cover only some products
- Today the buyer looks at the box and trusts the seller.
- Footer: *Demo uses fictional sample data. NAFDAC contacts, MAS shortcodes and Kwara LGAs are real.*

**Visual:** a medicine pack on a chemist's counter, with four small cards around it (Alerts, Greenbook, Blacklist, Scratch code) that don't connect to the pack.

**Speaker notes:** "Everything I show today runs on fictional sample data, copied from the patterns of real NAFDAC alerts this year. Here is the problem. A person in Ilorin buying medicine has a few seconds at the counter. NAFDAC publishes alerts, the Greenbook lists registered products, and blacklists name bad companies. But nobody opens four websites at a counter, and a counterfeit often prints a real registration number that belongs to a different medicine, so 'the number exists' proves nothing."

---

## Slide 2: Komb: two photos, one sentence, one next step (Impact 25%, Presentation 15%)

**On the slide**

- Photograph the front and back of the box.
- **The AI reads.** Gemini returns only what is printed on the pack, and which fields it was unsure of. It has no verdict field.
- **Code decides.** Five fixed checks: safety alerts, company blacklist, registry match (number, medicine, maker), label and expiry rules, the shared Kwara LGA radar.
- Four answers, every reason shown:
  - **Stop: do not take**
  - **Pause: check closely**
  - **Need back or side photo**
  - **No warning on file**
- Then: a pre-filled report to NAFDAC, or the scratch-code SMS for the pack.

**Visual:** the app showing the Proquinel result: "Stop: do not take", with the registry comparison side by side (what the pack says next to "Vitaferr B12 Capsules, Telmora Healthcare Ltd").

**Speaker notes:** "Komb informs a decision. It never says a medicine is genuine. The model only reads the label; plain code makes the call against records anyone can open. Here, a sample pack called Proquinel prints the number C7-3316. In the sample registry that number belongs to Vitaferr B12 Capsules by Telmora Healthcare Ltd. A different medicine on a registered number means the number is stolen, so the answer is Stop, with the real owner shown next to the pack and a report ready to send. The genuine Vitaferr pack with the same number passes."

---

## Slide 3: Built with AI agents, checked by a person (Building with AI agents, 25%)

**On the slide**

- **Gemini CLI** built the first prototype.
- **Claude Code** audited it against the live NAFDAC sources, fixed and tested what it found, moved the demo to sample data and built the redesign.
- **Gemini 3.1 Flash Lite** works inside Komb: it reads pack photos, and an ingestion agent uses it to turn NAFDAC alert notices into records, checking every number against the registry first.
- **Caught and fixed:**
  - a genuine iron supplement was stopped because a fake had stolen its number
  - a blurry photo of a fake once came back green; now an unsure read is never cleared
  - a tilted photo of a genuine pack was stopped on 2 of 3 reads; fixed and pinned as engine test 21
- **Decided by a person:** inform, never certify. No percentage scores. Sample data only. Every fix gets a test.

**Visual:** a two-column strip: left, "What the agent got wrong" (the three catches); right, "How it is checked now" (the test that pins each one). Small logo row of the three agents as text labels, no vendor logos needed.

**Speaker notes:** "We built Komb with coding agents, and we logged every time they were wrong. The full record is in AGENT_LOG.md in the repo. Three examples. The first version blocked a genuine iron supplement because a counterfeit had copied its number; we split stolen numbers from fabricated ones and added a test. A live run showed a blurry fake coming back green; now any field the model is unsure of means Pause. And when we photographed our own genuine sample pack at an angle, the model read the factory address into the maker field and Komb said Stop twice out of three; we fixed the matcher and the exact read is now engine test 21. After the fix the same photo came back green five times out of five."

---

## Slide 4: What is new here (Innovation, 20%)

**On the slide**

- **Stolen numbers, caught without blocking the real owner.** A real number on the wrong medicine is a Stop; the same number on its own medicine passes.
- **A radar one phone can't fake.** A batch becomes an LGA alert only when 3 different phones flag it within 48 hours. Repeats from one phone count once. Typed-in entries never vote. A cluster says Pause, never Stop.
- **Data that stays honest.** The alert ingestion agent files a number as *stolen* or *fabricated* only after checking it against the registry, and a person reads the patch before it is applied.
- **Works with no signal** for typed-in checks; any brand, no special codes or hardware.

**Visual:** the Kwara LGA radar card from the app with batch `KW-8821` in Ilorin East at 3 of 3, next to a one-line flow: alert notice → ingestion agent → registry check → record.

**Speaker notes:** "Two ideas are new. First, Komb tells a stolen number from a fake one: the number is real, but the medicine isn't its owner, and Komb shows you the owner. Second, the LGA radar. When three different phones flag the same batch in an LGA within 48 hours, everyone checking that batch there sees a Pause. One phone repeating itself counts once, typed-in entries never count, and because someone with several phones could still push a batch to three, a cluster only ever says Pause, never Stop."

---

## Slide 5: It runs today (Feasibility 15%)

**On the slide**

- Runs on a low-cost model: 2 to 6 seconds per photo check, one free Gemini API key.
- Installable web app; typed-in checks work offline; pharmacies can export their check log as CSV.
- **Proof, from a run on 2026-12-19:** 21 engine tests · 11 error-state tests · 972 rule-matrix cases · 25 browser end-to-end tests including live photo reads · 84 sample-data collision checks against the live Greenbook · CI on every pull request.
- **Limits:** fictional sample data for now; Komb checks what is printed, not the chemistry inside; not yet tested with buyers or pharmacists in Kwara.
- **Next 90 days:** pilot with community pharmacies in Ilorin South and Ilorin West, and connect the live alert feed and Greenbook records, which the ingestion agent and registry format are built for.
- Repo: github.com/cmgdevl/komb

**Visual:** the proof numbers as a row of plain figures, the Komb logo, and the repo address.

**Speaker notes:** "Komb is not a mock-up. It runs from a fresh clone, and every path you saw is driven end to end in a real browser by the test suite, including live photo reads. The sample data is checked against the live Greenbook so no fictional name or number collides with a real product. What it can't do: test what is inside a tablet, and it hasn't been in buyers' hands in Kwara yet. That is the next step. Buying medicine in Kwara shouldn't be a guess. Thank you."

---

## How the slides cover the judging criteria

| Criterion | Weight | Slide |
| :--- | :--- | :--- |
| Impact | 25% | 1, 2 |
| Building with AI agents | 25% | 3 |
| Innovation | 20% | 4 |
| Feasibility | 15% | 5 |
| Presentation | 15% | 2, and the demo video (`DEMO_SCRIPT.md`) |
