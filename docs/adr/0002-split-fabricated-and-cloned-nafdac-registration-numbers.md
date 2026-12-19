# 0002. Split fabricated vs cloned NAFDAC registration numbers and strip corporate stopwords

- **Status:** Accepted
- **Date:** 2026-12-18
- **Applies to:** `data/komb-seed-data.json` (`nafdac_alerts`, `greenbook_registry`, `blacklisted_manufacturers`), `lib/verification-engine.ts` (`entityMatches`, `isValidNafdacSyntax`, `parseExpiryYearMonth`, `verifyDrugPack`), `scripts/ingest-alert.ts` (`classifyAlertWithGuardrails`)

## Context

Four production-breaking failures surfaced during audit of the initial rule engine:

1. Alert `023/2026` listed `04-6433` in a flat `fake_reg_numbers` array, causing genuine *Vitabiotics Feroglobin B12* (`04-6433`) to trigger `STOP_DO_NOT_TAKE`.
2. Alert `024/2026` (*Augmentin 625mg* Batch `AC3N`) matched on brand + manufacturer (`GlaxoSmithKline`), falsely blocking genuine non-`AC3N` Augmentin packs.
3. Unfiltered token overlap (`>= 0.65`) against `"Ocean Plus Pharma Ltd"` and `"ACME Healthcare Limited"` falsely blacklisted legitimate 3-word firms like `"Bliss Pharma Ltd"` and `"Fidson Healthcare Limited"` via `"pharma"` + `"ltd"` (`2/3 = 0.667`).
4. The NRN regex rejected real Greenbook prefixes like `A11-` (*Emzor Paracetamol Dispersible `A11-0947`*), and `parseYearMonth` missed real Nigerian prints (`AUG 2025`, `08/25`, `31/08/2025`, `2025.08`).

## Decision

- Split alert registration numbers into `fabricated_reg_numbers` (non-existent NRNs, like `02-3457` in NAFDAC Alert 042/2026 and sample `02-9175`) and `cloned_reg_numbers` (NRNs that belong to a registered product, like `04-6433` in Alert 023/2026 and sample `C7-3316`). Cloned NRNs trigger an alert only when the pack mismatches the genuine Greenbook owner or matches an affected counterfeit batch.
- Require batch match on batch-specific genuine-brand alerts (the pattern of `024/2026`, sample `SA-03`), emitting an `INFO` batch reminder when batch is unreadable.
- Strip corporate/legal stopwords (`ltd`, `pharma`, `healthcare`, `laboratories`, etc.) before blacklist comparison and include local marketers listed with a foreign maker (sample `Dafus Nig. Ltd` for `Crestwood Saunders Ltd`, copying a real NAFDAC listing).
- The demo ships a fictional sample dataset, because the summit rules ask for test or sample data. `npm run check:sample-data` proves no sample registration number, brand word or company collides with a live Greenbook record. Support `A11-`/`B11-` prefixes plus all standard Nigerian expiry date formats.

## Consequences

- Loop-1 ingestion (`scripts/ingest-alert.ts`) must cross-check every NRN against `greenbook_registry` before classifying it as fabricated.
- Pinned by `scripts/test-engine.ts` and `scripts/test-exhaustive.ts` (greenbook matrix, blacklist non-collision matrix, expiry parser stress tests).
