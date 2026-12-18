# 0001. Separate multimodal vision perception from deterministic safety verdicts

- **Status:** Accepted
- **Date:** 2026-12-18
- **Applies to:** `lib/schemas.ts` (`ExtractionSchema`, `EXTRACTION_JSON_SCHEMA`), `lib/vision-extractor.ts` (`extractPackFromImages`), `lib/verification-engine.ts` (`verifyDrugPack`)

## Context

Counterfeit Nigerian medicines routinely copy valid NAFDAC registration numbers from unrelated products (e.g., NAFDAC Public Alert `023/2026`, where counterfeit *Projeanil* prints `04-6433`, which belongs to *Feroglobin B12*). Allowing an LLM to output safety recommendations or subjective `spelling_anomalies` causes both false reassurance on cloned numbers and false alarms on unfamiliar legitimate Nigerian/Indian brand names (*Lumartem*, *Juhel*, *Swipha*, *Afrab-Chem*).

## Decision

Gemini Vision outputs only observable packaging text and physical panel visibility (`nrn_panel_visible`, `manufacturer_panel_visible`, `is_small_blister_or_vial`). All safety verdicts (`STOP_DO_NOT_TAKE`, `CAUTION_CHECK_FURTHER`, `INCOMPLETE_PHOTO`, `NO_ALERT_VERIFY_MAS`), lookalike-brand edit-distance checks (`levenshteinDistance`), and NAFDAC/MAS action routes are computed deterministically in TypeScript.

We deliberately reject LLM verdict fields, LLM typo lists, and arbitrary 0–100 risk scores.

## Consequences

- Any new safety rule must live in `lib/verification-engine.ts`, never in the system prompt.
- Pinned by `scripts/test-exhaustive.ts` (deterministic rule matrix) and the live tier of `scripts/test-e2e.ts` (the 4 official pack photos read by Gemini through the real UI).
