# Komb — 5-Slide Finalist Pitch Deck Copy

**Subtitle:** Fake Drug Pre-Purchase Screener & Shared LGA Outbreak Radar  
**Track:** Build (Agentic AI & Local Models)

---

## Slide 1: Problem — Buying Medicine Shouldn't Be a Gamble (Impact: 25%)
* Substandard and falsified medicines drain Nigerian households and cause silent treatment failure.
* NAFDAC alerts, company blacklists, and Greenbook records sit across separate notices and portals nobody checks at a roadside chemist.
* Real 2026 NAFDAC alerts prove the threat: falsified antimalarials (*BPPL Artemether/Lumefantrine*, Alert `042/2026`), counterfeit *Augmentin 625mg* (`AC3N`, Alert `024/2026`), misspelled *Forzigar/Foziga* mimicking *Forxiga* (`036/2026`), and cloned `04-6433` Proguanil packs (`023/2026`).

## Slide 2: Solution — Komb (Impact & Feasibility)
* **Three honest steps:** AI reads front + back of the box $\rightarrow$ Hard deterministic rules check verified NAFDAC data $\rightarrow$ One button tells you what to do next.
* **3 clear outcomes** (no fake confidence scores): `STOP — DO NOT TAKE`, `CAUTION — CHECK FURTHER`, or `NO ALERT FOUND — VERIFY VIA MAS` (plus `ADD BACK PHOTO` if the NRN panel wasn't in frame).
* Manual cut-strip verification works 100% offline; 2-photo camera OCR works over mobile data with automatic model fallback (`gemini-4-hydrogen` $\rightarrow$ `gemini-3.5-flash-lite`).

## Slide 3: True 2-Loop Agentic Architecture & Real Overrides (Building with AI Agents: 25%)
* **Loop 1 (`scripts/ingest-alert.ts`):** Human-in-the-loop AI Ingestion Agent fetches/reads raw NAFDAC alerts, extracts structured JSON, and **deterministically cross-checks Greenbook** to separate *fabricated* NRNs (`02-3457`) from *cloned* NRNs (`04-6433`) before any dataset update.
* **Loop 2 (`/api/scan`):** Gemini multimodal vision reads observable text + panel visibility only (`EXTRACTION_JSON_SCHEMA`). Deterministic TypeScript executes all 5 safety layers.
* **Real Overrides Logged in `AGENT_LOG.md`:** Caught and fixed genuine *Feroglobin B12 (`04-6433`)* false-positive alerts, corporate-suffix blacklist collisions (*Bliss Pharma Ltd* vs *Ocean Plus Pharma Ltd*), missing `A11-` Greenbook prefixes (*Emzor Dispersible `A11-0947`*), and single-device radar self-triggering.

## Slide 4: Innovation — Beyond Enrolled Codes & Lab Hardware (Innovation: 20%)
* **Chekkit** requires manufacturer-paid serialization; **RxAll** requires handheld NIR spectroscopy hardware; **NAFDAC Greenbook** has no public API or local cluster alerts.
* **Komb** is the brand-agnostic pre-purchase front door + **"Waze for Fake Drugs in Kwara"**:
  * Catches cloned NRNs (*Projeanil* using *Feroglobin B12*'s `04-6433`) without falsely blocking the genuine drug.
  * Tracks **real cross-device 48h LGA batch clusters** (Upstash Redis REST, deduplicated per unique device so 1 phone cannot spoof an outbreak).
  * Honest handoff: routes unflagged packs to all 5 official MAS shortcodes (`38351`, `38353`, `38120`, `20966`, `1393`) and flagged packs straight to `sf.alert@nafdac.gov.ng` / `0800-1-623322` / `nafdac.medsafety.io`.

## Slide 5: Feasibility & Scale (Feasibility: 15%)
* **Zero synthetic shortcuts:** All 22 bundled Greenbook NRNs (`04-0411`, `04-9927`, `04-3275`, `04-2481`, `04-1928`, `A11-0947`, etc.) and all alerts/blacklists are verified against `nafdac.gov.ng`.
* **Free Consumer PWA:** Zero login wall; every scan strengthens the anonymous 48h Kwara LGA Outbreak Radar.
* **Community Pharmacy Intake Workflow:** Built-in CSV intake export for pharmacies and PPMVs auditing wholesale deliveries.
* **90-Day Post-Summit Goal:** Pilot with 15 community pharmacies across Ilorin South & West and expand verified Greenbook coverage via official NAFDAC data collaboration.
