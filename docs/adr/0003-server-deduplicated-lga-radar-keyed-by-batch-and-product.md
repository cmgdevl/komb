# 0003. Key shared 48h LGA Outbreak Radar by `(lga, batch, product)` with hashed device deduplication

- **Status:** Accepted
- **Date:** 2026-12-18
- **Applies to:** `lib/radar-store.ts` (`checkAndRecordRadarSighting`, `listActiveRadarItems`), `app/api/scan/route.ts` (`POST`), `app/api/radar/route.ts` (`GET`)

## Context

The initial prototype echoed a single browser's `localStorage` back to `/api/scan`, which meant:
- One user scanning the same pack three times hallucinated a "community outbreak" while other users in the same LGA saw nothing.
- Matching radar sightings on `nafdac_reg_no` alone caused cloned-NRN outbreaks to poison genuine products sharing that NRN.

## Decision

Persist anonymized flagged sightings server-side in Upstash Redis REST API (native 48h TTL, zero native drivers, Vercel-ready) with an automatic local file/memory fallback when Redis env vars are unset. Key every bucket strictly by `(lga, batch_no, product_key)` and deduplicate per SHA-256 hashed anonymous `device_id`. Never key on `nafdac_reg_no` alone.

## Consequences

- Only scans whose fields came from a photo (live vision) or a demo fixture vote. Manual entries still read the radar but never add a sighting: the device id is chosen by the client, so typed-in batches from rotated ids would otherwise let one person raise a cluster warning against any real batch. Fixtures only reach demo batches such as `KW-8821`.
- Live vision is rate-limited per device and per client IP (`MAX_UNCACHED_VISION_PER_IP` in `lib/rate-limit.ts`), so rotating device ids can't burn unlimited Gemini quota.
- Three unique devices in the same LGA within 48 hours are required to activate `LOCAL_OUTBREAK_CLUSTER`.
- Repeat scans from the same device return `duplicate_suppressed: true` without incrementing counts.
- Pinned by `scripts/test-exhaustive.ts` (16-LGA isolation, 48h window boundary, repeat-device dedup) and `scripts/test-api.ts` (live `/api/scan` + `/api/radar`).
