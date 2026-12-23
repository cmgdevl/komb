# Komb: pitch deck (5 slides)

**Kwara AI Summit 2.0, Build track (Agentic AI & Local Models).** Five slides for the finalist pitch, on real NAFDAC records.

**Submitted version.** The deck judges received on 2026-12-19 used fictional sample data, as the summit asked. It is kept unchanged at [`.github/submission/komb-slides.pdf`](.github/submission/komb-slides.pdf), and its notes are in this file at commit [`bc79185`](https://github.com/cmgdevl/komb/blob/bc79185/PITCH_DECK.md). Since 2026-12-22 Komb checks real NAFDAC records only ([ADR 0007](docs/adr/0007-production-cutover-and-human-review-console.md)). Say this once, early: "The entry you judged ran on sample data, as the summit asked. Since then we've moved it onto NAFDAC's real public records, so everything I show today is real."

**For whoever builds the slides**

- Brand: Komb Indigo `#2f3a8f` for titles and accents, ink `#15181c` for text, canvas `#f6f5f0` for backgrounds, IBM Plex Sans (IBM Plex Mono for numbers). Logo files are in `public/brand/svg/`. Rules are in `docs/BRAND.md`.
- Green means only "No warning on file", red only "Stop: do not take", amber only "Pause: check closely". Don't use them as decoration.
- Screenshots come from the running app on `main`. Find screens by the names quoted below (product names, verdict labels, button names), not by where they sit on the page.
- No percentage scores, no "verified genuine", no tick marks next to a medicine. Komb never certifies a pack.
- The products named here are the subjects of real NAFDAC public alerts. Name them as NAFDAC does, link the notice, and never suggest the genuine brand owner did anything wrong.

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
- Footer: *Checks real NAFDAC public alerts, its company warning list and the NAFDAC Greenbook.*

**Visual:** a medicine pack on a chemist's counter, with four small cards around it (Alerts, Greenbook, Blacklist, Scratch code) that don't connect to the pack.

**Speaker notes:** "A person in Ilorin buying medicine has a few seconds at the counter. NAFDAC publishes alerts, the Greenbook lists registered products, and blacklists name bad companies. But nobody opens four websites at a counter, and a counterfeit often prints a real registration number that belongs to a different medicine, so 'the number exists' proves nothing. This year NAFDAC warned about exactly that: fake Proguanil sold as Projeanil, printed with a number that belongs to Feroglobin B12."

---

## Slide 2: Komb: two photos, one sentence, one next step (Impact 25%, Presentation 15%)

**On the slide**

- Photograph the front and back of the box, or type the NAFDAC number.
- **The AI reads.** Gemini returns only what is printed on the pack, and which fields it was unsure of. It has no verdict field.
- **Code decides.** Five fixed checks: safety alerts, company blacklist, registry match (number, medicine, maker), label and expiry rules, the shared Kwara LGA radar.
- Four answers, every reason shown:
  - **Stop: do not take**
  - **Pause: check closely**
  - **Need back or side photo**
  - **No warning on file**
- Then: a pre-filled report to NAFDAC, or the scratch-code SMS for the pack.

**Visual:** the app showing the Projeanil result: "Stop: do not take", *"Do not take this pack: it matches an active safety alert"*, with the registry comparison side by side (the pack's Projeanil next to "Feroglobin B12 Capsules, Vitabiotics Nigeria Ltd", number 04-6433) and the link to NAFDAC Public Alert 023/2026.

**Speaker notes:** "Komb informs a decision. It never says a medicine is genuine. The model only reads the label; plain code makes the call against records anyone can open. Here is that real alert. A pack of Projeanil prints the number 04-6433. In the Greenbook, 04-6433 belongs to Feroglobin B12 Capsules by Vitabiotics. A different medicine on a registered number means the number was stolen, and NAFDAC Alert 023/2026 names that number and batch BN600. So the answer is Stop, with the real owner shown next to the pack and a report ready to send. A genuine Feroglobin pack with the same number passes."

---

## Slide 3: Built with AI agents, checked by a person (Building with AI agents, 25%)

**On the slide**

- **Gemini CLI** built the first prototype.
- **Claude Code** audited it against the live NAFDAC sources, fixed and tested what it found, built the redesign, moved Komb onto real records, and later audited the finished app and closed the holes it found.
- **Gemini 3.1 Flash Lite** works inside Komb: it reads pack photos, and the alert watcher agent uses it to turn new NAFDAC alert notices into records, checked against the registry and approved by a person.
- **Caught and fixed:**
  - a genuine iron supplement was stopped because a fake had stolen its number
  - a blurry photo of a fake once came back green; now an unsure read is never cleared
  - a reviewer's edit could have blocked a genuine product; reviewer edits now go through the same registry check
- **Decided by a person:** inform, never certify. No percentage scores. Every fix gets a test.

**Visual:** a two-column strip: left, "What the agent got wrong" (the three catches); right, "How it is checked now" (the test that pins each one). The three agents as text labels, no vendor logos needed.

**Speaker notes:** "We built Komb with coding agents, and we logged every time they were wrong. The record is AGENT_LOG.md in the repo. The first version blocked a genuine iron supplement because a counterfeit had copied its number; we split stolen numbers from fabricated ones and added a test. A live run showed a blurry fake coming back green; now any field the model is unsure of means Pause. And after the summit we had the agent audit its own finished app: it found that a reviewer approving an alert could have blocked a genuine product, and that a medicine filed as electronics skipped the medicine rules. Both are fixed, and each has a test."

---

## Slide 4: What is new here (Innovation, 20%)

**On the slide**

- **Stolen numbers, caught without blocking the real owner.** A real number on the wrong medicine is a Stop; the same number on its own medicine passes.
- **A radar one phone can't fake.** A batch becomes an LGA alert only when 3 different phones photograph a flagged pack within 48 hours. Repeats from one phone count once, typed-in entries never vote, and a resent photo never votes. A cluster says Pause, never Stop.
- **An agent that watches NAFDAC.** Every 6 hours it reads NAFDAC's alert page, has Gemini read each new notice, drops any number the notice doesn't contain, checks the rest against the registry, and queues the record. A person approves it before it reaches any check.
- **Works with no signal** for typed-in checks; any brand, no special codes or hardware.

**Visual:** the Kwara LGA radar from `/radar`, next to a one-line flow: NAFDAC alert page → watcher agent → registry check → person approves → every check.

**Speaker notes:** "Two ideas are new. First, Komb tells a stolen number from a fake one: the number is real, but the medicine isn't its owner, and Komb shows you the owner. Second, the LGA radar. When three different phones flag the same batch in an LGA within 48 hours, everyone checking that batch there sees a Pause. One phone repeating itself counts once, and typed entries and resent photos never count. Because someone with several phones could still push a batch to three, a cluster only ever says Pause, never Stop. And the data keeps itself current: an agent reads NAFDAC's alerts every six hours, and a person approves each one."

---

## Slide 5: It runs today (Feasibility 15%)

**On the slide**

- Runs on a low-cost model: 2 to 6 seconds per photo check, one free Gemini API key. Typed-in checks work offline.
- Real records: 4 NAFDAC 2026 alerts, 7 companies NAFDAC warned about, 21 Greenbook entries held locally, the live Greenbook for any other number, and alerts the watcher agent adds.
- Pharmacies can check a whole delivery at once and export their check log as CSV.
- **Proof, from a run on 2026-12-23:** 37 engine tests · 11 error-state tests · 1,031 rule-matrix cases · 25 Postgres tests · 13 agent tests · 23 browser end-to-end tests · CI on every pull request.
- **Limits:** checks what is printed, not the chemistry inside; the radar still trusts a phone's device id; not yet tested with buyers or pharmacists in Kwara.
- **Next 90 days:** pilot with community pharmacies in Ilorin South and Ilorin West, a full mirror of the Greenbook and alert feed, device checks for the radar, and Yoruba, Hausa and Pidgin.
- Live app: komb-production.up.railway.app · Repo: github.com/cmgdevl/komb

**Visual:** the proof numbers as a row of plain figures, the Komb logo, the live app and the repo address.

**Speaker notes:** "Komb is not a mock-up. It runs on NAFDAC's real public records, and every path you saw is driven end to end in a real browser by the test suite on every change. What it can't do: test what is inside a tablet, and it hasn't been in buyers' hands in Kwara yet. That is the next step. Buying medicine in Kwara shouldn't be a guess. Thank you."

---

## How the slides cover the judging criteria

| Criterion | Weight | Slide |
| :--- | :--- | :--- |
| Impact | 25% | 1, 2 |
| Building with AI agents | 25% | 3 |
| Innovation | 20% | 4 |
| Feasibility | 15% | 5 |
| Presentation | 15% | 2, and the live demo (`DEMO_SCRIPT.md`) |
