# Komb — 3-Minute Live Stage Demo Script (Kwara AI Summit 2.0)

**Target Audience:** Kwara AI Summit 2.0 Hackathon Judges  
**Rubric Fit:** Impact (25%) • Building with AI Agents (25%) • Innovation (20%) • Feasibility (15%) • Presentation (15%)

---

## Pre-Stage Checklist (5 Minutes Before Pitch)
1. Open your live Vercel URL on your phone + laptop (mirror phone or desktop mobile viewport).
2. Confirm `GET /api/health` shows `status: "ok"`, `key_configured: true`, and `radar_backend: "upstash_redis"`.
3. Have **2 friends/judges** open the same live Vercel URL on their phones (set LGA to `Ilorin South`, wards `Fate Road` and `Challenge`).
4. Bring **1 real physical medicine box** (e.g., Emzor Paracetamol `04-0411` or Lonart DS `04-9927`) as your physical prop.
5. Keep a terminal tab open ready to run `npm run ingest:alert` (takes 1 second) if asked about Loop 1.

---

## Timed 3-Minute Flow

### 0:00 – 0:30 | The Hook (Impact — 25%)
> "Every day in Ilorin, families walk into a roadside chemist and gamble with their lives. This year alone, NAFDAC issued public alerts for falsified malaria drugs (`042/2026`), counterfeit Augmentin (`024/2026`), misspelled *Forzigar* mimicking *Forxiga* (`036/2026`), and counterfeit Proguanil carrying a **stolen registration number** `04-6433` (`023/2026`). Nobody opens four separate portals at the counter. So we built **Komb**."

### 0:30 – 1:15 | Live Demo #1: Real 2-Photo Vision + Zero-Trust Separation (Feasibility — 15%)
* **Action (with live `GEMINI_API_KEY`):**
  1. Tap **"Projeanil 2-Side (023/2026)"** under *Official 2026 NAFDAC Photos* (loads both real seized NAFDAC photos: Front showing `APPLE KING INDUSTRY PVC` + Back showing `Nafdac Reg. No: 04-6433` and `Batch No: BN600`).
  2. Hit **"Verify Both Photos"**.
  3. Point to the result: **`STOP: DO NOT TAKE`** — catches BOTH `NAFDAC_ALERT_023/2026` AND `CLONED_GREENBOOK_REG_NO` (*`04-6433` belongs to Feroglobin B12 by Vitabiotics, NOT Proguanil!*), and generates a 1-tap report to `sf.alert@nafdac.gov.ng` / `0800-1-623322`.
* **Contrast click (5 seconds):**
  * Tap **"Real Feroglobin"** (or **"Emzor Paracetamol 500mg"** photo `04-0411`): shows **`NO ALERT FOUND — VERIFY VIA MAS`** with `GREENBOOK_RECORD_MATCHED`.
  * Say: *"Notice two critical things: genuine Feroglobin B12 (`04-6433`) is NEVER falsely blocked, and Komb NEVER claims a medicine is 100% chemically genuine from a photo — it routes you straight to the official MAS scratch-PIN SMS."*

### 1:15 – 2:00 | Live Demo #2: Cross-Phone 48h Kwara LGA Outbreak Radar (Innovation — 20%)
* **Action:**
  1. Set LGA to `Ilorin South`, Ward `Tanke`. Tap **"Radar Batch Test"**.
  2. Show the live Radar card: **`1/3 unique devices`**.
  3. Tap **"Radar Batch Test" a second time on YOUR OWN phone** $\rightarrow$ point out: **`Still 1/3 — Repeat scan from this device deduplicated!`** (*One person can't spam or fake an outbreak.*)
  4. Cue your 2 friends/judges on their phones to tap **"Radar Batch Test"** in `Ilorin South` $\rightarrow$ hit **Refresh** on the **Live Kwara 48h LGA Outbreak Radar** feed.
  5. **BOOM:** **`3/3 CLUSTER`** lights up live across all devices showing `Tanke, Fate Road, Challenge`.
  * Say: *"That's Waze for Fake Drugs in Kwara. Chekkit needs paid manufacturer codes. RxAll needs lab spectroscopy hardware. Komb turns every consumer and pharmacy phone into a brand-agnostic early-warning radar."*

### 2:00 – 2:40 | Engineering Honesty & Two-Loop AI Agents (Building with AI Agents — 25%)
* Show `AGENT_LOG.md` (or mention the 3 real bugs caught during your audit):
  1. **Loop 1 (`scripts/ingest-alert.ts`):** AI normalizes raw NAFDAC alert notices and **deterministically cross-checks Greenbook** to separate *fabricated* NRNs (`02-3457`) from *cloned* NRNs (`04-6433`) before any dataset update.
  2. **Loop 2 (`/api/scan`):** Gemini Vision (`gemini-3.1-flash-lite` ~2s live OCR with automatic `gemini-3.5-flash-lite` fallback) only transcribes visible text & panel visibility — **zero safety verdict authority**.
  3. **Real overrides we caught:** Fixing genuine Feroglobin B12 false alerts, fixing corporate-suffix blacklist collisions (*Bliss Pharma Ltd* vs *Ocean Plus Pharma Ltd*), fixing `A11-` Greenbook prefixes (*Emzor Dispersible `A11-0947`*), and replacing synthetic demo NRNs with 22 verified real NAFDAC Greenbook records.

### 2:40 – 3:00 | Close & 90-Day Kwara Rollout (Presentation — 15%)
> "Manual cut-strip checks work 100% offline; pharmacies get 1-click CSV carton audit exports today. Over the next 90 days, we're piloting Komb with 15 community pharmacies across Ilorin South and West and partnering to expand verified Greenbook coverage. Buying medicine in Kwara shouldn't be a gamble — thank you."

---

## Fast Judge Q&A Cheat Sheet

* **"Can a photo prove a pill has real active ingredient?"**  
  *No — and Komb explicitly refuses to claim that. It screens packaging rules, alerts, blacklists, cloned NRNs, and local clusters in 2 seconds, then hands off to physical MAS scratch-PINs or NAFDAC.*
* **"What if venue/chemist internet drops?"**  
  *Manual Entry + all 5 deterministic NAFDAC layers work 100% offline in the browser PWA; camera OCR and cross-device LGA radar resume automatically when signal returns.*
* **"Where does Greenbook data come from — does NAFDAC have an API?"**  
  *NAFDAC Greenbook (`greenbook.nafdac.gov.ng`) has no official public REST API today. We bundled 22 verified real high-volume Nigerian NRNs for the prototype and designed Loop 1 for audited snapshot ingestion while pursuing official NAFDAC data collaboration.*
* **"How do you stop someone from faking an Outbreak Radar alert?"**  
  *Every sighting is hashed per anonymous device ID and keyed strictly by `(LGA, Batch, Product)` with a 48h Redis TTL — never by NRN alone — so repeat scans from one phone are suppressed and genuine products sharing a cloned NRN are untouched.*
