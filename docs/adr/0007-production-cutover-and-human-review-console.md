# 0007. Production cutover to verified NAFDAC records and human review console

- **Status:** Accepted
- **Date:** 2026-12-22
- **Applies to:** `data/komb-seed-data.json`, `lib/schemas.ts`, `lib/greenbook-live.ts`, `lib/reports.ts`, `lib/alert-watch.ts`, `app/alerts/page.tsx`, `app/radar/page.tsx`, `app/review/page.tsx`

## Context

The summit prototype mixed fictional sample records (`SA-01` through `SA-04`, synthetic brands and registration numbers, rendered sample photos, and a `fixture` API mode) alongside real NAFDAC records. It also exposed write endpoints for the alert watcher agent (`/api/agent/alerts/run`, `/api/agent/alerts/review`) and weekly insights (`/api/insights`) without any web UI, and left report filing dependent on `mailto:` links that fail on many Nigerian mobile devices.

## Decision

1. Remove all fictional sample records, rendered demo photos, and `mode: "fixture"` from the live codebase and API contract so every check runs strictly against verified NAFDAC alerts, NAFDAC blacklisted companies, verified Greenbook entries, approved watcher alerts, and the live NAFDAC Greenbook.
2. Persist live NAFDAC Greenbook lookups in a Postgres `greenbook_cache` table behind the in-memory L1 cache, and consult live Greenbook ownership during alert watcher ingestion so non-seed stolen numbers are classified as `cloned_reg_numbers` rather than `fabricated_reg_numbers`.
3. Add a Postgres-backed `safety_reports` table and `/api/reports` endpoint so flagged packs generate a trackable `KMB-RPT-*` reference ID alongside copy, WhatsApp share, email, and toll-free NAFDAC actions.
4. Ship complete web surfaces for `/alerts` (NAFDAC alerts, blacklist, and live Greenbook directory), `/radar` (all 16 Kwara LGAs and 7-day insights), and `/review` (token-protected human approval, inline field editing, watcher trigger, and safety report triage), keeping zero React effects across all new components.

## Consequences

- `ScanRequestSchema` accepts only `"image"` and `"manual"` modes; automated tests exercise real verified NAFDAC alerts and Greenbook records instead of fictional fixtures.
- Reviewer write endpoints (`/api/agent/alerts/run`, `/api/agent/alerts/review`, `GET`/`PATCH` `/api/reports`) require `ALERT_AGENT_TOKEN` via `Authorization: Bearer <token>`.
- Pinned by `npm run test:engine`, `npm run test:exhaustive`, `npm run test:agent`, `npm run test:db`, and `npm run test:e2e`.
