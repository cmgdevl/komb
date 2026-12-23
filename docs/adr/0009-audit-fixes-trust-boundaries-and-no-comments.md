# 0009. Close the 2026-12-23 audit holes: product category, trust boundaries, reviewer edits and code comments

- **Status:** Accepted
- **Date:** 2026-12-23
- **Applies to:** `lib/verification-engine.ts` (`medicineSignals`), `lib/typed-pack.ts`, `app/api/pharmacy/batch/route.ts`, `lib/client-ip.ts`, `lib/radar-store.ts` (`countsAsRadarVote`), `lib/alert-ingest.ts` (`guardReviewedNumbers`), `lib/alert-watch.ts` (`reviewAlert`, `runAlertWatch`), `components/KombLanding.tsx`, `scripts/check-no-comments.ts`

## Context

An audit of `main` at `bb461b9` found ways to get a wrong or misleading answer and ways to abuse the public endpoints:

1. A medicine filed as electronics or household goods, by the model or the user, skipped the NAFDAC number rule, and a valid GS1 check digit then produced "No warnings found: EAN-13 barcode checksum passed". A check digit is arithmetic anyone can print on a fake.
2. `/api/pharmacy/batch` built its own pack and never looked numbers up in the live Greenbook, so a number stolen from a product outside Komb's stored records passed there but was caught on `/scan`.
3. A reviewer's edits to a queued alert skipped the registry guardrail, so a genuine product's number filed as "fabricated" would stop every genuine pack.
4. Every route took the first `X-Forwarded-For` entry, which the client writes, so rotating that header bypassed the per-IP photo limit. A photo answered from the OCR cache skipped the limit and still voted in the radar, so one photo and three made-up device ids raised an LGA alert.
5. LGA alert subscriptions stored email addresses, WhatsApp numbers and webhook URLs, but nothing ever sent an alert, and the unauthenticated unsubscribe route revealed whether an address was subscribed.
6. Scan ids had 24 random bits, so shared receipts could be enumerated.
7. The landing page hotlinked two videos from a third-party CloudFront bucket with no licence on record.
8. The alert watcher ran on every server instance.

## Decision

1. `medicineSignals` treats a pack as a medicine when it carries a number in Komb's medicine registry, or a dose (mg, mcg or IU) together with a dosage-form word such as "tablets". It never refiles a pack whose NAFDAC prefix belongs to the category it was filed under. A medicine-only prefix on its own does not refile a pack: a cream or food carrying a medicine number keeps its category and gets the `NAFDAC_CATEGORY_MISMATCH` Pause, which is compared against the category the pack is actually checked as. A refiled pack gets the medicine rules and `CHECKED_AS_MEDICINE`. A valid check digit is never a headline reason and never upgrades a layer to PASS; its finding says it only rules out a misread.
2. `packFromTypedEntry` is the one way a typed entry becomes a pack, for `/api/scan` manual mode and the batch route. The batch route runs the live Greenbook lookup for at most 24 distinct numbers (8 at a time) within 20 seconds; any number over the cap or past the deadline is checked with the lookup marked unavailable, so a slow Greenbook can't time the request out and one request can't fan out into hundreds of Greenbook calls. It is rate limited per IP.
3. `reviewAlert` passes every reviewed record through `guardReviewedNumbers`, which re-runs the registry guardrail on the reviewer's fabricated numbers, and appends a dated `REVIEW` line with the fields edited to `audit_notes`.
4. `clientIp` takes the address `TRUSTED_PROXY_HOPS` entries from the right of `X-Forwarded-For` (default 1, the address the platform proxy appended). `countsAsRadarVote` only counts a flagged, freshly read photo: a cached answer comes from a byte-identical photo, which a second phone cannot produce.
5. Subscriptions are removed until a real sender exists. The schema setup drops any existing `lga_subscriptions` table, so the contact details collected before are deleted on the next start.
6. Scan ids carry 48 random bits.
7. The landing background is a CSS gradient with no network request; it stops moving under `prefers-reduced-motion`.
8. `runAlertWatch` takes a Postgres advisory lock and returns `skipped: "another_run_in_progress"` when another instance holds it.

Code comments are banned (`npm run check:comments` in CI). The rationale they held is recorded here:

- Error notices are neutral grey: red and amber mean Stop and Pause, and a failed check is neither. The server's `message` is written for developers, so the UI shows copy chosen by `error_code` (`lib/scan-errors.ts`); a missing server key offers no retry.
- `THEME_SCRIPT` runs in the document head before first paint so a dark-mode reader never sees a white flash (`lib/theme.ts`).
- `KombMark` uses the same geometry as `scripts/generate-brand-assets.mjs` and takes its colour from `currentColor`.
- `/api/insights` returns totals only, with no device ids, cached for 30 seconds, behind an optional `INSIGHTS_TOKEN`.

## Consequences

- A medicine filed under another category is checked as a medicine when it shows a registered medicine number or a dose with a dosage form. Products that merely use words like "Tab" (a tablet computer, dishwasher tabs) or state an amount in mg (a vitamin drink) keep their category.
- Three phones on one shop's Wi-Fi still count as three; a script now needs three real network addresses and three distinct photos. Device attestation remains the next step for a pilot.
- If Komb runs behind more than one proxy, `TRUSTED_PROXY_HOPS` must be set to the number of proxies.
- Tests: `scripts/test-engine.ts` (misfiled medicines, checksum headline, radar vote rule, client IP, typed entries), `scripts/test-alert-agent.ts` (review guardrail, review log, watcher lock on Postgres), `scripts/test-e2e.ts` (subscribe route gone).
