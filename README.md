<p align="center">
  <img src="public/brand/png/komb-logo-on-light-1200.png" alt="Komb" width="360">
</p>

# Komb: check a medicine pack before you take it

Photograph a medicine box. Komb reads the label with AI, then plain code checks it against safety alerts, a company blacklist and the drug registry, and gives a clear Stop, Pause or No warning, with every reason shown.

**[Live demo](https://komb-three.vercel.app)** · [Run it locally](#run-it-locally) · Built in two days at Kwara AI Summit 2.0 (Dec 2026)

- **Stack:** Next.js, TypeScript, Gemini vision, Postgres, Playwright, installable PWA
- **Surfaces:** Landing page and quick code check (`/`), pack scanner (`/scan`), pharmacy stock intake (`/pharmacy`), NAFDAC records and live Greenbook (`/alerts`), Kwara 16-LGA radar and insights (`/radar`), human review console (`/review`), shareable receipts (`/check/<scan id>`)
- **Proof:** 37 engine tests, 11 error tests, 1,031 rule-matrix cases, 25 Postgres tests, 13 agent tests and the Chromium end-to-end suite; CI checks every pull request ([Proof](#proof))

<p><b><a href="#the-journey-a-pack-with-a-stolen-number">The journey</a> · <a href="#how-komb-meets-the-summit">Summit fit</a> · <a href="#built-with-ai-agents">Built with AI agents</a> · <a href="AGENT_LOG.md">Agent log</a></b></p>

Komb gives a person standing at a chemist's counter a decision in a few seconds: **Stop**, **Pause** or **No warning on file**, with every reason shown. An AI model only *reads* the pack. Plain code makes the *decision*, against records a person can open and check. Komb never says a medicine is genuine. It says what it checked, what it found, and what to do next.

Built for **Kwara AI Summit 2.0**, Build track (Agentic AI & Local Models). See [how it meets the summit](#how-komb-meets-the-summit).

> **Submitted 2026-12-19 at 14:20 WAT, at commit [`bc79185`](https://github.com/cmgdevl/komb/tree/bc79185).** Anything marked *(after submission)* was merged later, in PR #11 at 14:26 WAT, and is listed in [After submission](#after-submission).

> **Real NAFDAC records only since 2026-12-22.** The fictional summit sample data, rendered sample packs, sample-photo reads and `fixture` mode were removed. Every check now runs against public NAFDAC alerts, the NAFDAC company warning list, Greenbook entries held locally, alerts approved from the watcher agent, and the live NAFDAC Greenbook. The submitted version used sample data, as the summit asked; see [ADR 0007](docs/adr/0007-production-cutover-and-human-review-console.md). The holes found in the 2026-12-23 audit and how each was closed are in [ADR 0009](docs/adr/0009-audit-fixes-trust-boundaries-and-no-comments.md).

## At a glance

| | |
| :--- | :--- |
| **What it is** | A phone web app (installable, works offline for typed entries) that screens a medicine pack before purchase, plus an AI agent that turns raw NAFDAC alert notices into checkable records |
| **Who it's for** | People buying medicine at patent medicine stores and pharmacies in Kwara State, and the pharmacists who receive stock |
| **How you use it** | Take a photo of the front and back, or type the details, or enter just the NAFDAC number. Read the verdict and its reasons. Report the pack or check its scratch code from the same screen |
| **The AI reads, code decides** | The model returns only what is printed on the pack; it has no verdict field ([`lib/schemas.ts`](lib/schemas.ts), [`lib/vision-extractor.ts`](lib/vision-extractor.ts)). The verdict comes from five deterministic checks in [`verifyProductPack`](lib/verification-engine.ts) |
| **Catches a stolen number** | A real registration number printed on the wrong medicine is a **Stop**, with the registered owner shown side by side ([`lib/verification-engine.ts`](lib/verification-engine.ts)) |
| **A medicine can't hide in another category** | Komb also checks foods, cosmetics, electronics, agro-chemicals and household goods. A pack that shows a registered medicine number, or a dose with a dosage form such as "500mg Tablets", is checked as a medicine whatever category it was filed under; a cream or food carrying a medicine-only number gets a Pause for the mismatch. A valid barcode check digit never counts in a pack's favour ([`medicineSignals`](lib/verification-engine.ts), [ADR 0009](docs/adr/0009-audit-fixes-trust-boundaries-and-no-comments.md)) |
| **Never clears an unsure read** | If the model is unsure of the name, number, batch or maker, the answer is **Pause**, never green ([`UNCLEAR_READ`](lib/verification-engine.ts), [engine tests](scripts/test-engine.ts)) |
| **Doesn't stop a genuine pack over its maker line** | Right medicine and number with a different printed maker is a **Pause**, not a Stop, because genuine imports print the foreign factory ([`REGISTRY_MAKER_MISMATCH`](lib/verification-engine.ts)) |
| **A radar one phone can't fake** | A batch becomes an LGA alert only after 3 different phones flag it within 48 hours. Repeats from one phone count once, typed-in entries never vote, and a resubmitted photo answered from the cache never votes ([`countsAsRadarVote`](lib/radar-store.ts), [`app/api/scan/route.ts`](app/api/scan/route.ts)) |
| **An agent that keeps the data honest** | The alert ingestion agent reads a NAFDAC notice with Gemini, then checks each number against the registry before filing it as fabricated or stolen, so a genuine product is never blocked. A reviewer's edits go through the same check ([`lib/alert-ingest.ts`](lib/alert-ingest.ts)) |
| **An agent that watches NAFDAC by itself** *(after submission)* | Every 6 hours the alert watcher reads NAFDAC's alert page, has Gemini read each new notice and decide whether it is about a medicine, drops any number the model returns that the notice does not contain, runs the registry guardrail, and queues the record. A person approves it; approved alerts reach every check at once and match on registration and batch numbers only ([`lib/alert-watch.ts`](lib/alert-watch.ts), [`instrumentation.ts`](instrumentation.ts), `npm run test:agent`) |
| **Real NAFDAC records** | Packs are checked against 4 real 2026 alerts, 21 registry entries, 7 companies NAFDAC warned about, alerts a person approved from the watcher agent and, for any other number, the live NAFDAC Greenbook, on the scanner and in the pharmacy batch check alike ([`lib/greenbook-live.ts`](lib/greenbook-live.ts)) |
| **Proof** | See [Proof](#proof) for each suite, its count and its command; CI runs all but the live photo reads on every pull request ([workflow](.github/workflows/ci.yml)) |
| **Size** | About 16,100 lines of TypeScript, CSS and scripts, including 2,660 lines of tests. First commit 2026-12-18 13:51 WAT, at the summit |
| **Try it** | `npm install && npm run dev`, then open `/scan` and type `04-6433` with the name Projeanil ([Run it locally](#run-it-locally)) |

**Reviewing with an AI assistant?** Give it this README and [AGENT_LOG.md](AGENT_LOG.md). Every claim above links to the code that does it. [Everything Komb does](#everything-komb-does) and [Under the hood](#under-the-hood) are the full reference, and the [code map](#code-map) says where each piece lives.

## The problem

Falsified and substandard medicines reach buyers in Nigeria through the same shops that sell genuine ones. The information that could stop a purchase already exists, but not at the counter:

- **Safety alerts** are published one by one as posts on nafdac.gov.ng. A buyer would have to know the alert exists and read it.
- **The NAFDAC Greenbook** lists registered products, but a buyer has to search it on a website, and a counterfeit often carries a *real* registration number stolen from another product, so "the number exists" proves nothing.
- **Blacklisted companies** are named in separate notices.
- **Scratch codes (MAS)** confirm one pack, but only for the minority of products that have one.

Today a buyer looks at the box and trusts the seller. Nothing puts these sources together, reads the box for them, and explains the result in plain words.

## The idea

Komb puts those sources behind one camera button. The person's job becomes: take two photos, read one sentence, follow one next step.

1. **Read.** Gemini reads the front and back photos and returns only printed fields (name, ingredient, registration number, batch, dates, maker) and which fields it was unsure of.
2. **Check.** Five deterministic checks run on that read: safety alerts, the company blacklist, a three-way registry match (number, medicine, maker), statutory label and expiry rules, and the shared LGA radar.
3. **Decide and act.** One of four verdicts, each finding with its reason and source, the registry comparison side by side, a pre-filled report to NAFDAC, and the SMS route for the pack's scratch code.

| Verdict | When | What Komb says to do |
| :--- | :--- | :--- |
| **Stop: do not take** | The pack matches an alert, a blacklisted company, a stolen number, or is past expiry | Set it aside, send the pre-filled report |
| **Pause: check closely** | An unsure read, a lookalike brand name, a maker that differs from the record, missing label details, or a local cluster | Correct any misread field in place (rules re-run instantly, no new AI call), ask for the full carton, scratch the MAS panel |
| **Need back or side photo** | The registration number wasn't in view | Add the other side, or type the number |
| **No warning on file** | Nothing matched, and the read was confident | Confirm with the scratch code if the pack has one |

### The journey: a pack with a stolen number

A worked example with a real NAFDAC alert, as it runs in the app (open `/scan`, choose typed entry, and enter the details below, or photograph such a pack):

1. The pack says **Projeanil**, Proguanil Tablets B.P. 100mg, **NAFDAC Reg. No.: 04-6433**, **Batch No.: BN600**.
2. Gemini reads both photos in one call and returns those fields; typed entry skips this step.
3. The registry says **04-6433 belongs to Feroglobin B12 Capsules by Vitabiotics Nigeria Ltd**. The medicine on the pack is not the registered one, so the number is stolen: `CLONED_GREENBOOK_REG_NO`.
4. [NAFDAC Public Alert 023/2026](https://nafdac.gov.ng/public-alert-no-023-2026-alert-on-counterfeit-brands-of-proguanil-projeanil-and-re-granil-tablet-b-p-100mg-with-fake-nafdac-registration-number-04-6433-found-in-nigeria/) lists 04-6433 and batch BN600: `NAFDAC_ALERT_023/2026`.
5. Verdict: **Stop: do not take**. The screen shows the pack's details next to the registered owner's, links the NAFDAC notice, and offers the report.

The same number on a genuine **Feroglobin B12** pack by Vitabiotics passes: the alert only fires when the pack is not the number's real owner. That rule came from a real false alarm the audit caught ([AGENT_LOG.md](AGENT_LOG.md), Override #2). Both cases run in the browser tests.

## How it works

```mermaid
flowchart LR
  P["Front + back photos"] --> V["Gemini 3.1 Flash Lite<br/>reads printed fields only"]
  T["Typed entry<br/>(works offline)"] --> E
  V --> E["Deterministic engine<br/>verifyDrugPack"]
  E --> A["Safety alerts"]
  E --> B["Company blacklist"]
  E --> G["Registry 3-way match"]
  E --> S["Label and expiry rules"]
  E --> R["48 h LGA radar<br/>3 phones, deduplicated"]
  A & B & G & S & R --> D["Stop / Pause / Need photo / No warning<br/>+ reasons, report, scratch-code SMS"]
  W["Alert watcher agent<br/>every 6 h<br/>(after submission)"] --> N["New NAFDAC alert notices"]
  N --> I["Gemini reads + triages<br/>number and registry guardrails"] --> Q["Review queue<br/>(Postgres)"]
  Q -- "a person approves" --> DS["Alert records"]
  DS --> A
  E -. "number not held" .-> GB["Live NAFDAC Greenbook"]
```

### Built on

| Piece | What it does | Where |
| :--- | :--- | :--- |
| Gemini `gemini-3.1-flash-lite` (fallback `gemini-3.5-flash-lite`) via `@google/genai` | Reads pack photos into a fixed JSON schema; reads alert notices for the ingestion agent | [`lib/vision-extractor.ts`](lib/vision-extractor.ts), [`scripts/ingest-alert.ts`](scripts/ingest-alert.ts) |
| Next.js 16 App Router, React 19 | The app and its API routes (scan, radar, records, reports, pharmacy batch, insights, agent, health) | [`app/`](app) |
| Postgres (`pg`) | The shared radar, the check log, safety reports, the Greenbook cache and the alert review queue | [`lib/db.ts`](lib/db.ts) |
| zod 4 | Validates every model response and request | [`lib/schemas.ts`](lib/schemas.ts) |
| Upstash Redis REST (optional) | Shares the radar, OCR cache and rate limits across devices; falls back to a local store without it | [`lib/radar-store.ts`](lib/radar-store.ts), [`lib/ocr-cache.ts`](lib/ocr-cache.ts), [`lib/rate-limit.ts`](lib/rate-limit.ts) |
| Service worker | Lets a returning visitor reload with no network and still check a typed-in pack | [`public/sw.js`](public/sw.js), [`instrumentation-client.ts`](instrumentation-client.ts) |

## Everything Komb does

<details>
<summary><b>The scanner screen</b>: photos, typed entry, verdict, correction, report</summary>

[`components/KombScanner.tsx`](components/KombScanner.tsx), with the side panels in [`components/scanner/`](components/scanner). Desktops get a light assistant panel; phones (under 768px) get a dark layout with a large photo card and a bottom navigation, from the same tokens ([`docs/BRAND.md`](docs/BRAND.md)).

| Part | What it does |
| :--- | :--- |
| Two photo slots | Front and back or side; each photo is resized to at most 1280 px, with a slight contrast boost, on the phone before upload |
| Live camera | A viewfinder that reads barcodes with the browser's `BarcodeDetector` where available |
| Quick code check | A NAFDAC number, barcode, SON mark or QR link on its own, with the evidence sheet of what was and wasn't checked |
| Typed entry | Category, name, ingredient, registration number, barcode, SON mark, batch, maker, expiry, address and scratch-panel answers; checked on the phone when offline |
| Verdict slip | The verdict, a one-sentence next step, the read-then-rules timing, every finding with its reason and source link |
| Registry comparator | What the pack says next to what the registry says for that number: green match, amber maker-only difference, red stolen number |
| Inline correction | Fix a misread field and re-run the rules with no new AI call |
| Report and scratch code | Pre-filled report text and NAFDAC contacts; the SMS shortcode of the pack's MAS provider (PharmaSecure 38351, Sproxil 38353, Savante 38120, UBQ-t/Kezzler 20966, M-Pedigree 1393) |
| Kwara LGA radar | Active clusters and tracked batches across all 16 Kwara LGAs, marked as community sightings rather than confirmed alerts, with a stale-data warning when it couldn't refresh |
| Recent checks | The last 50 checks on this device with date, verdict and flag, exportable as CSV |
| Pharmacy stock intake (`/pharmacy`) | Up to 100 cartons from a delivery, typed or pasted as CSV, checked together with the same rules as the scanner; live Greenbook lookups cover up to 24 distinct numbers within 20 seconds, and the rest are marked as not looked up |
| Shareable receipt (`/check/<scan id>`) | A server-logged check, by a 12-character random scan id |
| What the answers mean | The four verdicts in plain words, that no verdict certifies a pack, and the MAS scratch-code shortcodes |
| Error states | Plain-language notices that never leave an old verdict on screen, with a retry countdown when photo reading is rate limited ([`lib/scan-errors.ts`](lib/scan-errors.ts)) |

</details>

<details>
<summary><b>The alert ingestion agent</b>: from a NAFDAC notice to a checkable record</summary>

[`scripts/ingest-alert.ts`](scripts/ingest-alert.ts) fetches a notice (or reads the built-in Alert 023/2026 notice), has Gemini extract the product, numbers, batches and makers into a schema, then [`classifyAlertWithGuardrails`](lib/alert-ingest.ts#L65) checks every registration number against the registry. A number that belongs to a registered product is filed as *stolen* (it only fires when a pack isn't that product); an unknown number is filed as *fabricated*. It prints an auditable patch and writes it only with `--apply`, after a person has read it.

</details>

## Under the hood

<details>
<summary><b>The model never decides</b>: perception and verdicts are separate</summary>

The extraction schema has printed fields, panel visibility and `low_confidence_fields`, and no verdict or risk score ([`lib/schemas.ts`](lib/schemas.ts)). Typos and lookalike names are judged by edit distance in code, not by the model. Decision recorded in [ADR 0001](docs/adr/0001-separate-vision-perception-from-safety-verdicts.md).

</details>

<details>
<summary><b>Fabricated and stolen numbers are different rules</b></summary>

A fabricated number (one no product holds) is a Stop on sight. A stolen number (a real one printed on the wrong medicine) is a Stop only when the pack isn't the registered product, or carries an alert's batch, so the genuine owner is never blocked. Corporate words like *Ltd* or *Pharma* are ignored when matching company names, so "Bliss Pharma Ltd" never matches a blacklisted "Marlowe Pharma Ltd". [ADR 0002](docs/adr/0002-split-fabricated-and-cloned-nafdac-registration-numbers.md).

</details>

<details>
<summary><b>The radar can't be faked by one person</b></summary>

Sightings are keyed by LGA, batch and product (never by registration number alone, which would poison a stolen number's real owner), stored per hashed device id, and count toward an alert only from 3 different devices within 48 hours. Typed-in entries never vote. A photo answered from the cache never votes, because a second phone cannot produce a byte-identical photo. Photo reading is rate limited per device (20 uncached reads per 10 minutes) and per network address (120 in the same window); the address is the one the platform proxy appended to `X-Forwarded-For`, not the client-written first entry ([`lib/client-ip.ts`](lib/client-ip.ts)). [ADR 0003](docs/adr/0003-server-deduplicated-lga-radar-keyed-by-batch-and-product.md), [`lib/rate-limit.ts`](lib/rate-limit.ts).

</details>

<details>
<summary><b>Unsure reads, poor photos and repeat photos</b></summary>

Any uncertain name, number, batch or maker gives Pause. A past expiry read with low confidence gives Pause, not Stop. A misread of a counterfeit's own name is still caught by edit distance. Identical photos are answered from a SHA-256-keyed OCR cache for 10 minutes ([`lib/ocr-cache.ts`](lib/ocr-cache.ts)). The photo-quality study run at the summit (tilted, glared, blurred, low-resolution and dim photos of the sample packs) is recorded in [AGENT_LOG.md](AGENT_LOG.md); its script was removed with the sample packs.

</details>

<details>
<summary><b>No React effects, no code comments</b></summary>

The UI uses no `useEffect`: browser state comes from external stores, reveals and cleanups from ref callbacks, start-up work from `instrumentation-client.ts`. `npm run check:effects` fails on any effect. [ADR 0006](docs/adr/0006-ban-react-effects.md), [`lib/client-stores.ts`](lib/client-stores.ts). Source files carry no comments; rationale lives in the ADRs, and `npm run check:comments` fails on any comment ([ADR 0009](docs/adr/0009-audit-fixes-trust-boundaries-and-no-comments.md)).

</details>

## How Komb meets the summit

| Summit asks for | How Komb meets it | Where to check |
| :--- | :--- | :--- |
| A working prototype | Runs locally from a fresh clone; every path is driven end to end in a real browser by the test suite | [`scripts/test-e2e.ts`](scripts/test-e2e.ts), [Run it locally](#run-it-locally) |
| Built with an AI agent, naming the agents and tools | Built with Gemini CLI and Claude Code as coding agents; Gemini 3.1 Flash Lite is also the agent inside the product | [Built with AI agents](#built-with-ai-agents) |
| Show what you asked the agent, how you tested its work, and what you fixed or decided yourself | Every override, false alarm and correction is logged with its fix and its test | [AGENT_LOG.md](AGENT_LOG.md) |
| "Use test or sample data. Keep personal details out of public demos, videos, slides and code repositories." | The submitted version (commit `bc79185`) used a fictional sample dataset and rendered sample packs, checked for collisions against the live Greenbook. Since 2026-12-22 Komb uses public NAFDAC records only. No personal data is stored on a server: the ledger stays on the device, the radar and check log keep a hashed device id, and a safety report's contact field is optional | [`bc79185`](https://github.com/cmgdevl/komb/tree/bc79185), [`data/komb-seed-data.json`](data/komb-seed-data.json) |
| "Check that you have permission to show any material created by someone else" | No outside photos; outside material is listed with its licence | [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) |
| Built during the hackathon | First commit 2026-12-18 13:51 WAT | `git log --reverse` |

| Judging criterion | Weight | Where Komb shows it |
| :--- | :--- | :--- |
| Impact | 25% | A Stop at the counter, before money changes hands; a radar that warns a whole LGA; one-tap reports to NAFDAC |
| Building with AI agents | 25% | Two AI agents in the product (photo reader, alert ingestion agent with a guardrail); coding agents audited and corrected, every correction tested ([AGENT_LOG.md](AGENT_LOG.md)) |
| Innovation | 20% | Stolen-number detection with the owner side by side; verdicts that inform rather than certify; a radar one phone can't fake |
| Feasibility | 15% | Runs on a cheap model (2 to 6 s per check), works offline for typed entries, needs one free API key |
| Presentation | 15% | Four verdicts in plain words, every reason shown, the [journey](#the-journey-a-pack-with-a-stolen-number) above |

## Built with AI agents

| Agent | Role |
| :--- | :--- |
| **Gemini CLI** (coding agent) | Built the first prototype: the Next.js app, the engine, the seed data and the first tests |
| **Claude Code** (coding agent) | Audited Gemini's work against the live NAFDAC sources, fixed what it found, wrote the end-to-end and collision tests, moved the demo to sample data, and built the Indigo redesign |
| **Gemini 3.1 Flash Lite** (in the product) | Reads pack photos; reads alert notices for the ingestion agent |

What the agents were asked, what they got wrong, how each fix was tested, and what was decided by a person is in [AGENT_LOG.md](AGENT_LOG.md). A few examples:

- The first version stopped a **genuine** iron supplement because a counterfeit had stolen its number. The fix split stolen from fabricated numbers, with a regression test.
- A live test showed a blurry photo of a counterfeit coming back **green**. Komb now never clears an unsure read, and the live tests read poor photos five times each.
- A tilted photo of a **genuine** sample pack was stopped on 2 of 3 reads because the model read the factory address into the maker field. Fixed, and replayed as engine test 21.
- Decided by a person: verdicts inform a decision and never certify a pack; no percentage scores; sample data for the summit, real public records afterwards; no React effects; no code comments; every fix gets a test.

## Proof

| Check | Count (run 2026-12-23) | Command |
| :--- | :--- | :--- |
| Typecheck, React effect ban, code comment ban, em dash ban | pass | `npm run typecheck`, `npm run check:effects`, `npm run check:comments`, `npm run check:em-dash` |
| Engine: verdict rules, product categories, radar, rate limits, ingestion, client IP, typed entries, bounded live lookups | 37 passed | `npm run test:engine` |
| Plain-language error states | 11 passed | `npm run test:errors` |
| Exhaustive rule matrix (every alert, blacklist entry and registry record, expiry formats, lookalikes, schema fuzzing) | 1,031 passed | `npm run test:exhaustive` |
| Alert agent: listing, guardrails, reviewer edits, approved-alert matching, review queue, review log and run lock on Postgres | 13 passed (8 without a database) | `npm run test:agent` |
| Radar, check log, reports, Greenbook cache and the dropped subscriptions table on Postgres | 25 passed | `DATABASE_URL=... npm run test:db` |
| Browser end-to-end on a production build (offline tier) | 23 passed | `npm run test:e2e -- --offline` |
| Live NAFDAC Greenbook lookup against the real site | needs network | `npm run check:greenbook-live` |

CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs the static checks, the engine, error and rule tests, the Postgres and agent tests, and the end-to-end suite without live photo reads (it has no API key) on every pull request. The summit-day live run, with sample packs, is recorded in [AGENT_LOG.md](AGENT_LOG.md): a blurry phone photo of a fake came back Stop or Pause on 5 of 5 fresh reads, never green.

## Code map

```
app/                     App Router pages, SEO files, API routes
  page.tsx               Landing page with the quick code check
  scan/page.tsx          Pack scanner (camera, photos, quick code check, typed entry, offline)
  pharmacy/page.tsx      Pharmacy stock intake: a delivery checked as one batch
  check/[id]/page.tsx    Shareable receipt for a server-logged check
  alerts/page.tsx        NAFDAC alerts, blacklisted companies, and live Greenbook search
  radar/page.tsx         Kwara 16-LGA 48h surveillance radar and 7-day insights
  review/page.tsx        Human-in-the-loop alert watcher review & safety report triage
  api/scan/route.ts      Photo or manual check: OCR cache, Gemini read, engine, radar
  api/radar/route.ts     Shared 48h LGA radar feed
  api/records/route.ts   Combined NAFDAC alerts, blacklist, local + live Greenbook search
  api/reports/route.ts   Community safety report submission & reviewer triage
  api/insights/route.ts  7-day check totals by verdict, LGA, and product
  api/pharmacy/batch/    Up to 100 typed cartons checked together, with live Greenbook lookups
  api/agent/alerts/      Alert watcher queue status, manual run, and approve/reject/edit
  api/health/route.ts    Dataset counts, DB health, and watcher status
components/
  AppHeader.tsx          Shared navigation header, theme toggle, online/offline indicator
  KombLanding.tsx        Landing page
  KombScanner.tsx        Scanner workspace, quick code check, inline digit correction
  scanner/               Radar, recent checks and guide panels; chat bubbles
  PharmacyIntake.tsx     Stock intake table and CSV import
  CameraCaptureModal.tsx Live viewfinder with barcode detection
  EvidenceSheet.tsx      Checked vs not-checked-yet transparency checklist
  ReportDrawer.tsx       Trackable KMB-RPT-* report submission & WhatsApp sharing
  RecordsDirectory.tsx   Searchable NAFDAC alerts, blacklist & live Greenbook UI
  RadarDashboard.tsx     16-LGA Kwara surveillance grid and weekly insights charts
  ReviewConsole.tsx      Token-protected watcher trigger, edit/approve queue, report triage
  AgentActivity.tsx      Sidebar live watcher summary
  ErrorNotice.tsx, KombMark.tsx, KombLens.tsx, ThemeToggle.tsx
lib/
  verification-engine.ts Five deterministic checks and plain-language verdicts
  vision-extractor.ts    Gemini photo reading, model fallback
  alert-ingest.ts        Alert normalization with local + live Greenbook ownership guardrails
  alert-watch.ts         6-hourly NAFDAC alert watcher agent and Postgres queue
  greenbook-live.ts      Live NAFDAC Greenbook lookup & search with Postgres L2 cache
  reports.ts             Postgres-backed community safety reports
  product-codes.ts       Product categories, GS1 barcodes, NAFDAC prefixes, SON marks, QR link audit
  typed-pack.ts          The one way a typed entry becomes a pack (scanner and batch)
  client-ip.ts           The client address from the trusted proxy hop
  db.ts, lookups.ts, radar-store.ts, rate-limit.ts, ocr-cache.ts, client-stores.ts, scan-errors.ts, schemas.ts
data/komb-seed-data.json Verified NAFDAC alerts, warning list, Greenbook entries, MAS vendors, Kwara LGAs
scripts/                 Unit, exhaustive, DB, agent, live Greenbook, and Playwright E2E suites
docs/adr/                Nine architecture decisions; docs/BRAND.md
public/                  Service worker (komb-pwa-v4), manifest, brand files
```

Files to read first: [`lib/verification-engine.ts`](lib/verification-engine.ts), [`lib/vision-extractor.ts`](lib/vision-extractor.ts), [`app/api/scan/route.ts`](app/api/scan/route.ts), [`lib/alert-ingest.ts`](lib/alert-ingest.ts), [`lib/radar-store.ts`](lib/radar-store.ts), [`scripts/test-e2e.ts`](scripts/test-e2e.ts).

## Run it locally

Needs Node 22 or later. Without any account, the rule engine, typed entry, the quick code check and the offline tests all work:

```bash
npm install
npm run dev                         # http://localhost:3000
npm run typecheck && npm run check:comments && npm run test:engine && npm run test:errors && npm run test:exhaustive
npx playwright install chromium     # once, for the browser tests
npm run test:e2e -- --offline       # production build + browser tests, no live photo reads
```

Photo reading needs a Gemini API key (free from Google AI Studio). Put it in `.env.local` as `GEMINI_API_KEY`, then `npm run dev` reads photos and `npm run test:e2e` runs the live tier too.

```bash
npm run check:greenbook-live        # needs network: real numbers looked up live and compared
npm run ingest:alert                # the ingestion agent on the built-in Alert 023/2026 notice
npm run ingest:alert -- notice.txt  # a notice saved as a file; add --url <link> to fetch one
npm run ingest:alert -- notice.txt --apply   # write the checked record to data/komb-seed-data.json
DATABASE_URL=postgres://... npm run test:db  # the Postgres tests; also runs the agent queue tests
```

| Setting | Turns on |
| :--- | :--- |
| `GEMINI_API_KEY` | Photo reading and the ingestion agent |
| `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL` | Override the reading models |
| `DATABASE_URL` | Postgres for the shared 48h radar and a log of every check (product, number, batch, LGA, verdict, reasons, a hashed device id; no photos or IP addresses). Tables are created on first use. Used in production on Railway |
| `INSIGHTS_TOKEN` | Makes `GET /api/insights` (7-day totals by verdict, LGA and product, cached 30 s) require `Authorization: Bearer <token>` |
| `ALERT_AGENT_TOKEN` *(after submission)* | Bearer token for `POST /api/agent/alerts/run` (run the alert watcher now) and `POST /api/agent/alerts/review` (`{"alert_id":"044/2026","decision":"approve"}`). `GET /api/agent/alerts` shows the queue |
| `ALERT_WATCH=off` *(after submission)* | Stops the alert watcher's 6-hourly runs |
| `GREENBOOK_LIVE=off` | Stops live Greenbook lookups for numbers Komb does not hold |
| `TRUSTED_PROXY_HOPS` | How many proxies sit in front of the app (default 1). The client address is read that many entries from the right of `X-Forwarded-For`; set 0 to use `X-Real-IP` only |
| `KOMB_API_ORIGIN` | At build time, forwards every `/api` call to that backend, so a Vercel frontend uses the Railway key and database |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Shared radar, OCR cache and rate limits across devices when there is no `DATABASE_URL` |
| `NEXT_PUBLIC_SITE_URL` | The public URL used in metadata and the sitemap |
| `KOMB_CHROMIUM_PATH` | A Chromium for the browser tests other than Playwright's |

## Honest limits

- Real records are a starting set: 4 alerts and 21 registry entries held locally, plus the live Greenbook. The Greenbook search does not list every registered medicine, so a number it does not return is a note, never a warning, and a mismatch against a live record gives Pause, not Stop. New NAFDAC alerts still have to be added through the ingestion agent; there is no automatic daily sync yet.
- Komb checks what is printed on a pack against records. It can't test what is inside, and a perfect copy of a genuine pack with a genuine number and batch passes; that is what the scratch code is for.
- Photo reading needs a signal and varies between reads on poor photos; Komb answers Pause rather than green when the model is unsure.
- Without `DATABASE_URL` or Upstash the radar lives on one server instance; the OCR cache and rate limits are per instance unless Upstash is set.
- The radar trusts the device id a phone sends. Cached photos no longer vote and the network-address limit can no longer be dodged by rewriting `X-Forwarded-For`, but a script with three real network addresses and three different photos could still raise a cluster. A pilot needs device attestation (a per-network cap would also stop three phones on one shop's Wi-Fi).
- 21 registry entries are held locally; any other number goes to the live Greenbook. At scale the plan is a server-side mirror of the full Greenbook and alert feed in the same Postgres, with a compact offline subset on the phone.
- LGA alert subscriptions were removed on 2026-12-23 because nothing delivered the alerts; the schema setup drops the old `lga_subscriptions` table and the contact details in it.
- `components/KombScanner.tsx` is still about 1,700 lines. Its side panels are split out, but the verdict card shares about 40 pieces of state with the scanner, so splitting it further needs the scanner's state moved into a reducer first.
- Not yet tested with buyers or pharmacists in Kwara.

## After submission

Submissions closed on 2026-12-19 at 14:20 WAT, when `main` was [`bc79185`](https://github.com/cmgdevl/komb/tree/bc79185) (PR #10, real NAFDAC records and the live Greenbook lookup, merged 13:38 WAT and live on Railway from 13:40). Everything below reached `main` afterwards and was **not** part of the submission. Most of it was written on a branch from 13:48 WAT, but it was merged later, so it is counted as after submission.

| Time (WAT) | What | Where |
| :--- | :--- | :--- |
| 14:23 | Fix found by the browser tests: the new panel's requests failed on a server with no database, which left the page waiting | PR #11, commit `04ef07b` |
| 14:26 | **Alert watcher agent.** Reads NAFDAC's alert page every 6 hours, has Gemini read each new notice and set aside non-medicine ones, drops any number the notice does not contain, runs the registry guardrail and queues the record for a person to approve. Approved alerts reach every check, matching on registration and batch numbers only. Run, review and status routes; 9 agent tests | PR #11 merged: [`lib/alert-watch.ts`](lib/alert-watch.ts), [`instrumentation.ts`](instrumentation.ts), [`app/api/agent/alerts`](app/api/agent/alerts), [`scripts/test-alert-agent.ts`](scripts/test-alert-agent.ts) |
| 14:26 | **"Agents at work" panel** in the sidebar: the agent's last run, the review queue and this week's checks | PR #11: [`components/AgentActivity.tsx`](components/AgentActivity.tsx) |
| 14:26 | README rows for the agent; updated slides and description, kept apart from the submitted ones | PR #11; [`.github/submission/after-submission/`](.github/submission/after-submission/README.md) |
| 14:28 | PR #11 deployed to Railway | komb-production.up.railway.app |
| 14:30 | The agent's first run on its own: 31 alerts listed for 2026, 5 read, 1 set aside (toothpaste), 4 queued | Production database |
| About 14:33 | A person approved alert 037/2026 (counterfeit Pulmicort sold as "Ulmicort", batch 25770416E). A typed check of that pack then gave Stop, and genuine Pulmicort was not touched | Production database |

## Licence

MIT, see [LICENSE](LICENSE). Libraries, fonts and outside material are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
