# Komb: Fake Drug Pre-Purchase Screener & Shared LGA Outbreak Radar

> **AI reads both sides of the box. Deterministic code checks it against alerts, a blacklist and a registry. Shared radar warns your LGA.**

> **The demo runs on fictional sample data.** Every medicine, company, registration number, batch and alert in `data/komb-seed-data.json` is made up, copying the patterns of real 2026 NAFDAC alerts. The NAFDAC reporting contacts, MAS shortcodes and Kwara LGAs are real.

Built for **Kwara AI Summit 2.0** (Track: **Build: Agentic AI & Local Models**).

## Quick Start

```bash
npm install
cp .env.example .env.local
# Add your free-tier GEMINI_API_KEY from https://aistudio.google.com/apikey
# Optional (for cross-device Vercel LGA radar): add UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN
npm run dev           # Starts Next.js at http://localhost:3000
```

## Tests

Everything runs locally; CI runs the same scripts.

```bash
npm test                         # all of the below, in order
npm run typecheck                # tsc --noEmit
npm run check:effects            # fails on any useEffect/useLayoutEffect/useInsertionEffect (ADR-0006)
npm run check:em-dash            # fails on any em dash in code, copy, data or docs
npm run test:engine              # 21 engine, radar, rate-limit, Loop-1 guardrail and sample-honesty tests
npm run test:errors              # 11 plain-language error-state tests
npm run test:exhaustive          # rule matrix: every alert, blacklist entry and registry record, expiry formats, lookalikes
npm run test:e2e                 # production build + server + Chromium, including live photo reading
npm run test:e2e -- --offline    # same, without live photo reading (what CI runs; no API key)
```

`test:e2e` starts its own `next start` on a free port with an empty radar store and drives the real UI: verdicts for every demo scenario, typed-in and inline-corrected entries, the saved-checks ledger, a three-phone radar cluster with deduplication, offline checks, and an offline reload through the service worker. Without `--offline` it also reads the four rendered sample pack photos with Gemini, reads a blurry phone photo of the fake 5 more times uncached and fails if any read is cleared, reads a tilted phone photo of the genuine pack 5 times and fails if any read says Stop, checks the OCR cache, and uploads a photo through the file picker; a missing `GEMINI_API_KEY` fails the run rather than skipping. Set `KOMB_CHROMIUM_PATH` to use a Chromium other than Playwright's (`npx playwright install chromium`).

```bash
npm run check:sample-data        # needs network: proves no sample number, brand or company collides with a live Greenbook record
npm run ingest:alert             # Loop-1 AI NAFDAC Alert Ingestion Agent (with Greenbook cloned-NRN guardrail)
npx tsx scripts/render-sample-packs.ts   # redraws the fictional pack photos and their phone-style versions
node --env-file=.env.local node_modules/.bin/tsx scripts/read-sample-photos.ts 3   # reads each phone-style photo 3 times live and tallies verdicts
```

## Architecture (Zero-Trust Split: AI Perception + Deterministic Safety + Shared Radar)

| File | Purpose |
| :--- | :--- |
| `data/komb-seed-data.json` | Fictional sample dataset (`sample_data: true`). 4 sample alerts, each copying one real 2026 NAFDAC alert and linking to it: SA-01 a fabricated number (pattern of 042/2026), SA-02 a number stolen from a genuine product (023/2026), SA-03 a batch-specific fake of a genuine brand (024/2026), SA-04 misspelled lookalikes (036/2026). 7 sample blacklist entries (one foreign maker with a local marketer), 14 sample registry records, 5 demo fixtures, plus the real MAS shortcodes, NAFDAC reporting contacts and Kwara LGAs. `source_labels` tells the engine to call these "sample alert" and "sample registry", never NAFDAC records. |
| `lib/schemas.ts` | Zod v4 validation contracts + flat Gemini `EXTRACTION_JSON_SCHEMA` (observable fields + panel visibility only, zero verdicts). |
| `lib/verification-engine.ts` | Zero-dependency 5-layer deterministic engine (Alerts with fabricated-vs-cloned NRN split, stopword-stripped Blacklist, 3-Way Greenbook, Statutory Label & Expiry Audit + deterministic Levenshtein lookalike check, 48h LGA Radar). |
| `lib/radar-store.ts` | Real shared 48h LGA Outbreak Radar store backed by Upstash Redis REST API (with automatic local server fallback when env vars are unset). Deduplicates repeat scans per anonymous hashed device ID and keys strictly by `(lga, batch_no, product)`, never by `regNo` alone. |
| `lib/vision-extractor.ts` | Server-only `@google/genai` v3.11 wrapper accepting **1–2 photos** (front + back/side) via Interactions API (`gemini-3.1-flash-lite`, with automatic fallback to `gemini-3.5-flash-lite` on 429/timeout; single-photo model calls measured 1.9–4.7 s on 2026-12-18, and `npm run test:e2e` prints click-to-verdict time for each official photo). |
| `scripts/ingest-alert.ts` | Loop-1 Human-in-the-Loop AI Ingestion Agent: fetches/reads raw NAFDAC alert notices, normalizes via Gemini structured JSON, cross-checks Greenbook to separate `cloned_reg_numbers` from `fabricated_reg_numbers`, and outputs an auditable patch (`--apply` on human approval). |
| `components/KombScanner.tsx` | Mobile-first PWA with 2-photo capture (front + back/side), `INCOMPLETE_PHOTO` second-side prompt, 5 sample demo scenarios, offline manual entry fallback, live 48h LGA radar card, and Pharmacy CSV intake export. |
| `AGENT_LOG.md` | Full engineering audit, real bugs caught & overridden, and live test verification logs (25% rubric criterion). |

## Official NAFDAC Verification & Reporting Channels

* **MAS physical scratch-PIN verification:** PharmaSecure (`38351`), Sproxil (`38353`), Savante (`38120`), UBQ-t/Kezzler (`20966`), M-Pedigree (`1393`).
* **Substandard / falsified pack reports:** `sf.alert@nafdac.gov.ng`, toll-free `0800-1-623322`, `reforms@nafdac.gov.ng`, or `https://nafdac.medsafety.io`.
* **PRASCOR `20543` (free SMS):** Consumer reporting channel for adverse drug reactions (ADRs) and urgent medicine safety concerns.
* **Official Greenbook lookup:** `https://greenbook.nafdac.gov.ng`.

## Honesty Guardrails

* **Camera OCR requires internet** (server-side Gemini Vision); **typed-in entry and the alert, blacklist, Greenbook and label/expiry rules work offline**. The LGA radar needs signal.
* Komb **never** claims a medicine is chemically authentic from a photo, and **never** flags an unindexed valid-syntax NRN as fake.
* With sample data, no verdict says NAFDAC issued anything: findings name a "sample alert" or "sample registry", alert links are labelled as the real alert the sample copies, and the report packet is marked as a sample test (`scripts/test-engine.ts` test 20).
