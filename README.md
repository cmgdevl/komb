# Komb — Fake Drug Pre-Purchase Screener & Shared LGA Outbreak Radar

> **AI reads both sides of the box. Hard deterministic code checks verified NAFDAC rules. Shared radar warns your LGA.**

Built for **Kwara AI Summit 2.0** (Track: **Build — Agentic AI & Local Models**).

## Quick Start

```bash
npm install
cp .env.example .env.local
# Add your free-tier GEMINI_API_KEY from https://aistudio.google.com/apikey
# Optional (for cross-device Vercel LGA radar): add UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN
npm run test:engine   # Runs 12 fact-verified engine & shared radar tests (no API key needed)
npm run dev           # Starts Next.js at http://localhost:3000
```

In a second terminal while `npm run dev` is running:

```bash
npm run test:api      # Smoke tests /api/health, /api/radar, /api/scan, and all /demo-packs/*.jpg assets
npm run test:vision   # Validates official NAFDAC & Emzor pack photos (+ live Gemini Vision when GEMINI_API_KEY is set)
npm run ingest:alert  # Runs Loop-1 AI NAFDAC Alert Ingestion Agent (with Greenbook cloned-NRN guardrail)
```

## Architecture (Zero-Trust Split: AI Perception + Deterministic Safety + Shared Radar)

| File | Purpose |
| :--- | :--- |
| `data/komb-seed-data.json` | Verified 2026 NAFDAC Public Alerts (`042/2026`, `036/2026`, `024/2026`, `023/2026`), 6 blacklisted companies (including Nigerian local marketer `Mofus Nig. Ltd`), 22 **real verified** NAFDAC Greenbook NRNs (zero synthetic NRNs), official MAS shortcodes, Kwara LGAs, and 5 demo fixtures. |
| `lib/schemas.ts` | Zod v4 validation contracts + flat Gemini `EXTRACTION_JSON_SCHEMA` (observable fields + panel visibility only, zero verdicts). |
| `lib/verification-engine.ts` | Zero-dependency 5-layer deterministic engine (Alerts with fabricated-vs-cloned NRN split, stopword-stripped Blacklist, 3-Way Greenbook, Statutory Label & Expiry Audit + deterministic Levenshtein lookalike check, 48h LGA Radar). |
| `lib/radar-store.ts` | Real shared 48h LGA Outbreak Radar store backed by Upstash Redis REST API (with automatic local server fallback when env vars are unset). Deduplicates repeat scans per anonymous hashed device ID and keys strictly by `(lga, batch_no, product)` — never by `regNo` alone. |
| `lib/vision-extractor.ts` | Server-only `@google/genai` v3.11 wrapper accepting **1–2 photos** (front + back/side) via Interactions API (`gemini-3.1-flash-lite` ~1.4–2.5s live OCR with automatic fallback to `gemini-3.5-flash-lite` on 429/timeout). |
| `scripts/ingest-alert.ts` | Loop-1 Human-in-the-Loop AI Ingestion Agent: fetches/reads raw NAFDAC alert notices, normalizes via Gemini structured JSON, cross-checks Greenbook to separate `cloned_reg_numbers` from `fabricated_reg_numbers`, and outputs an auditable patch (`--apply` on human approval). |
| `components/KombScanner.tsx` | Mobile-first PWA with 2-photo capture (front + back/side), `INCOMPLETE_PHOTO` second-side prompt, 5 verified demo scenarios, offline manual entry fallback, live 48h LGA radar card, and Pharmacy CSV intake export. |
| `AGENT_LOG.md` | Full engineering audit, real bugs caught & overridden, and live test verification logs (25% rubric criterion). |

## Official NAFDAC Verification & Reporting Channels

* **MAS physical scratch-PIN verification:** PharmaSecure (`38351`), Sproxil (`38353`), Savante (`38120`), UBQ-t/Kezzler (`20966`), M-Pedigree (`1393`).
* **Substandard / falsified pack reports:** `sf.alert@nafdac.gov.ng`, toll-free `0800-1-623322`, `reforms@nafdac.gov.ng`, or `https://nafdac.medsafety.io`.
* **PRASCOR `20543` (free SMS):** Consumer reporting channel for adverse drug reactions (ADRs) and urgent medicine safety concerns.
* **Official Greenbook lookup:** `https://greenbook.nafdac.gov.ng`.

## Honesty Guardrails

* **Camera OCR requires internet** (server-side Gemini Vision); **Manual Entry & Deterministic NAFDAC Rules work 100% offline**.
* Komb **never** claims a medicine is chemically authentic from a photo, and **never** flags an unindexed valid-syntax NRN as fake.
