# Komb — 3-Minute Live Stage Demo Script (Kwara AI Summit 2.0)

**Target Audience:** Kwara AI Summit 2.0 Hackathon Judges  
**Rubric Fit:** Impact (25%) • Building with AI Agents (25%) • Innovation (20%) • Feasibility (15%) • Presentation (15%)

Every button name and on-screen line quoted below is the app's exact text, and `npm run test:e2e` drives the same flows in a browser.

---

## Pre-Stage Checklist (5 Minutes Before Pitch)
1. Open your live Vercel URL on your phone + laptop (mirror phone or desktop mobile viewport).
2. Confirm `GET /api/health` shows `status: "ok"`, `key_configured: true`, and `radar_backend: "upstash_redis"`. Without Upstash each server instance keeps its own radar, so phones may not see each other's sightings.
3. Have **2 friends/judges** open the same live Vercel URL on their phones (LGA `Ilorin South`, wards `Fate Road` and `Challenge`).
4. Bring **1 real physical medicine box** (e.g., Emzor Paracetamol `04-0411` or Lonart DS `04-9927`) as your physical prop.
5. Keep a terminal tab open ready to run `npm run ingest:alert` if asked about Loop 1.

---

## Timed 3-Minute Flow

### 0:00 – 0:30 | The Hook (Impact — 25%)
> "Every day in Ilorin, families walk into a roadside chemist and gamble with their lives. This year alone, NAFDAC issued public alerts for falsified malaria drugs (`042/2026`), counterfeit Augmentin (`024/2026`), misspelled *Forzigar* mimicking *Forxiga* (`036/2026`), and counterfeit Proguanil carrying a **stolen registration number** `04-6433` (`023/2026`). Nobody opens four separate portals at the counter. So we built **Komb**."

### 0:30 – 1:15 | Live Demo #1: Real 2-Photo Vision + Zero-Trust Separation (Feasibility — 15%)
* **Action (with live `GEMINI_API_KEY`):**
  1. Under *Try real 2026 NAFDAC and Emzor pack photos*, tap **"Projeanil 2-Side (023/2026)"**. It loads both seized-pack photos from the NAFDAC alert: the front shows `APPLE KING INDUSTRY PVC`, the back shows `Nafdac Reg. No: 04-6433` and `Batch No: BN600`.
  2. Tap **"Check both photos"**.
  3. Point to the result: **"Stop — do not take"** with *"Do not take this pack — it matches an active NAFDAC safety alert"*. It lists both `NAFDAC_ALERT_023/2026` and `CLONED_GREENBOOK_REG_NO`, and the Greenbook panel shows `04-6433` belongs to *Feroglobin B12 Capsules* by *Vitabiotics Nigeria Ltd*, not Proguanil. The report buttons open an email to `sf.alert@nafdac.gov.ng` and a call to `0800-1-623322`.
* **Contrast click (5 seconds):**
  * Tap the **"Real Feroglobin"** scenario: **"No NAFDAC warning on file"** with *"No NAFDAC warnings found — registration matches Greenbook"* (`GREENBOOK_RECORD_MATCHED`).
  * Say: *"Same number, `04-6433`, but this is the medicine it was registered to, so it isn't blocked. And Komb never claims a medicine is chemically genuine from a photo — it sends you to the MAS scratch-PIN SMS."*

### 1:15 – 2:00 | Live Demo #2: Cross-Phone 48h Kwara LGA Outbreak Radar (Innovation — 20%)
* **Action:**
  1. Set LGA to `Ilorin South`, ward `Tanke`. Tap **"Radar Batch Test"**.
  2. Point to the finding: **"1 of 3 sightings in Ilorin South (48h)"**.
  3. Tap **"Radar Batch Test"** again on the same phone: still **"1 of 3"**, with *"Your repeat scan was deduplicated so one phone cannot skew the count."*
  4. Cue your 2 friends/judges to tap **"Radar Batch Test"** in `Ilorin South`. The third phone gets **"Pause — check closely"** with *"Pause — multiple people in Ilorin South flagged this same batch"*.
  5. Hit **Refresh** on the *Kwara 48h LGA outbreak radar* card: batch `KW-8821` shows **`3/3`** in red, with the wards people entered (`Tanke, Fate Road, Challenge`).
  * Say: *"That's Waze for Fake Drugs in Kwara. Chekkit needs paid manufacturer codes. RxAll needs lab spectroscopy hardware. Komb turns every consumer and pharmacy phone into a brand-agnostic early-warning radar."*

### 2:00 – 2:40 | Engineering Honesty & Two-Loop AI Agents (Building with AI Agents — 25%)
* Show `AGENT_LOG.md`:
  1. **Loop 1 (`scripts/ingest-alert.ts`):** AI normalizes raw NAFDAC alert notices and **deterministically cross-checks Greenbook** to separate *fabricated* NRNs (`02-3457`) from *cloned* NRNs (`04-6433`) before any dataset update.
  2. **Loop 2 (`/api/scan`):** Gemini Vision (`gemini-3.1-flash-lite`, falling back to `gemini-3.5-flash-lite`) only transcribes visible text & panel visibility — **zero safety verdict authority**.
  3. **Real overrides we caught:** genuine Feroglobin B12 falsely alerted; corporate-suffix blacklist collisions (*Bliss Pharma Ltd* vs *Ocean Plus Pharma Ltd*); `A11-` Greenbook prefixes (*Emzor Dispersible `A11-0947`*); typed-in entries able to fake a radar cluster; and 3 bundled Greenbook numbers the live Greenbook couldn't confirm, now removed. `npm run verify:sources` re-checks every bundled alert, blacklist entry and Greenbook record against the live NAFDAC sites.

### 2:40 – 3:00 | Close & 90-Day Kwara Rollout (Presentation — 15%)
> "Typed-in checks of a cut strip work with no signal at all, and pharmacies can export their check log as a CSV today. Over the next 90 days, we're piloting Komb with 15 community pharmacies across Ilorin South and West and partnering to expand verified Greenbook coverage. Buying medicine in Kwara shouldn't be a gamble — thank you."

---

## Fast Judge Q&A Cheat Sheet

* **"Can a photo prove a pill has real active ingredient?"**  
  *No — and Komb explicitly refuses to claim that. It screens packaging rules, alerts, blacklists, cloned NRNs, and local clusters, then hands off to physical MAS scratch-PINs or NAFDAC.*
* **"What if venue/chemist internet drops?"**  
  *Typed-in entry still runs the alert, blacklist, Greenbook and label/expiry rules on the phone, and the app reloads with no signal once it has been opened before. Photo reading and the LGA radar need signal and come back when it returns.*
* **"Where does Greenbook data come from — does NAFDAC have an API?"**  
  *There's no documented public API. We bundled 21 Greenbook records, and `npm run verify:sources` re-checks each one against the Greenbook website's own search: 20 are found there, and `04-6433` (Feroglobin B12) is confirmed by NAFDAC Alert 023/2026. Loop 1 is built for audited snapshot updates while we pursue official NAFDAC data access.*
* **"How do you stop someone from faking an Outbreak Radar alert?"**  
  *Typed-in entries never count — only photo reads that already come back Stop or Pause do. Each phone counts once per batch in an LGA per 48 hours, and sightings are keyed by `(LGA, batch, product)`, never by NRN alone, so genuine products sharing a cloned NRN are untouched. Someone with several phones or browsers could still push a batch to 3, which is why a cluster only ever says "Pause — check closely", never "Stop".*
