# Architecture Decision Records (ADRs)

Non-obvious engineering constraints, measured trade-offs, and safety invariants live here instead of scattered inline code excuses.

## Index

| ID | Decision | Status | Applies to |
| :--- | :--- | :--- | :--- |
| [0001](0001-separate-vision-perception-from-safety-verdicts.md) | Separate multimodal vision perception from deterministic safety verdicts | Accepted | `lib/schemas.ts`, `lib/vision-extractor.ts`, `lib/verification-engine.ts` |
| [0002](0002-split-fabricated-and-cloned-nafdac-registration-numbers.md) | Split fabricated vs cloned NAFDAC registration numbers and strip corporate stopwords | Accepted | `data/komb-seed-data.json`, `lib/verification-engine.ts`, `scripts/ingest-alert.ts` |
| [0003](0003-server-deduplicated-lga-radar-keyed-by-batch-and-product.md) | Key shared 48h LGA Outbreak Radar by `(lga, batch, product)` with hashed device deduplication | Accepted | `lib/radar-store.ts`, `app/api/scan/route.ts`, `app/api/radar/route.ts` |
| [0004](0004-benchmark-driven-vision-model-selection-and-ipv4first.md) | Enforce `ipv4first` DNS and use benchmarked `gemini-3.1-flash-lite` primary OCR | Accepted | `lib/vision-extractor.ts`, `scripts/ingest-alert.ts`, `.env.example` |
| [0005](0005-fast-parallel-ci-without-lying.md) | Run parallel fast CI gates with composite setup and zero skipped checks | Accepted | `.github/workflows/ci.yml`, `.github/actions/setup/action.yml`, `scripts/test-e2e.ts` |
| [0006](0006-ban-react-effects.md) | Ban React effects in favour of derived values, handlers and external stores | Accepted | `components/KombScanner.tsx`, `lib/client-stores.ts`, `instrumentation-client.ts` |
| [0007](0007-production-cutover-and-human-review-console.md) | Production cutover to verified NAFDAC records and human review console | Accepted | `data/komb-seed-data.json`, `lib/reports.ts`, `lib/greenbook-live.ts`, `app/alerts/`, `app/radar/`, `app/review/` |
| [0008](0008-universal-product-verification-and-landing-architecture.md) | Expand deterministic verification to all counterfeit-prone consumer products and separate `/` landing from `/scan` | Accepted | `lib/product-codes.ts`, `lib/verification-engine.ts`, `components/KombLanding.tsx`, `app/scan/page.tsx` |
| [0009](0009-audit-fixes-trust-boundaries-and-no-comments.md) | Close the audit holes: product category, trust boundaries, reviewer edits and code comments | Accepted | `lib/verification-engine.ts`, `lib/client-ip.ts`, `lib/typed-pack.ts`, `lib/alert-watch.ts`, `scripts/check-no-comments.ts` |

## Template

```markdown
# NNNN. The decision, stated as a decision

- **Status:** Accepted
- **Date:** YYYY-MM-DD
- **Applies to:** `path/to/file.ts` (`symbol`), ...

## Context

What forces the decision: the constraint, the failure it prevents, the fact
that makes the obvious approach wrong.

## Decision

What the code does, and the alternative it deliberately does not take.

## Consequences

What a change to this code must keep true, and which tests pin it.
```
