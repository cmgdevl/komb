# 0008. Expand deterministic verification to all counterfeit-prone consumer products and separate the landing page from the scanner workspace

- **Status:** Accepted
- **Date:** 2026-12-22
- **Applies to:** `lib/product-codes.ts`, `lib/verification-engine.ts`, `lib/vision-extractor.ts`, `lib/alert-watch.ts`, `components/CameraCaptureModal.tsx`, `components/KombLanding.tsx`, `app/page.tsx`, `app/scan/page.tsx`

## Context

Counterfeiting in Nigeria extends far beyond pharmaceuticals to packaged foods, infant formula, beverages, cosmetics, personal care, electronics, chargers, auto spare parts, and agrochemicals. The NAFDAC public alert stream itself publishes frequent alerts for non-medicine consumer goods (for example toothpaste, cosmetics, and packaged drinks), which were previously set aside as `not_medicine`. Meanwhile, crowding a product marketing overview and a three-column verification workspace onto the same `/` route weakens clarity for first-time visitors.

## Decision

1. **Universal deterministic verification (`lib/product-codes.ts`, `lib/verification-engine.ts`):** Support six product categories (`medicine`, `food_beverage`, `cosmetics`, `electronics`, `agro_chemical`, `household_general`) without inventing any synthetic regulatory registry data. Verification relies solely on real NAFDAC alerts/Greenbook records plus deterministic offline checks:
   - GS1 Mod-10 check-digit math and country-prefix decoding for EAN-8, UPC-A, EAN-13, and GTIN-14 barcodes (`validateGtin`).
   - NAFDAC product-class prefix checking (`classifyNafdacPrefix`) to catch cross-category prefix abuse.
   - Standards Organisation of Nigeria (SON) MANCAP and SONCAP syntax validation (`validateSonCode`).
   - QR verification URL domain spoofing and raw-IP/HTTP checks (`auditVerificationUrl`).
   - Physical tamper-seal observation (`seal_intact`) and live browser `BarcodeDetector` integration inside `CameraCaptureModal` using React 19 ref callbacks with cleanup (zero React effects per ADR-0006).
2. **Multi-category alert watcher (`lib/alert-watch.ts`):** Queue NAFDAC public alerts for all regulated product categories for human review, reserving `not_medicine` only for non-product policy notices.
3. **Route split (`/` and `/scan`):** Serve the full-bleed editorial landing page with an instant universal code-verify bar at `/`, redirect legacy `/?nrn=...` query links cleanly to `/scan`, and host the full interactive scanner workspace at `/scan`.

## Consequences

- `verifyDrugPack` stays exported as a backward-compatible wrapper around `verifyProductPack`, preserving all 1,031 existing exhaustive medicine invariants while adding universal product test coverage in `scripts/test-engine.ts` and `scripts/test-e2e.ts`.
- Any video or camera lifecycle on `/` or `/scan` must remain effect-free (React 19 ref callbacks with cleanup) so `npm run check:effects` stays at zero.
