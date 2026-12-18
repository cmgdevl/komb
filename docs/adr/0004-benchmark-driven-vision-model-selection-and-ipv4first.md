# 0004. Enforce `ipv4first` DNS and use benchmarked `gemini-3.1-flash-lite` primary OCR

- **Status:** Accepted
- **Date:** 2026-12-18
- **Applies to:** `lib/vision-extractor.ts` (`extractPackFromImages`), `scripts/ingest-alert.ts` (`extractWithGemini`), `.env.example`

## Context

Live end-to-end benchmarks against `generativelanguage.googleapis.com` on Dec 18, 2026 measured:

| Configuration | Result | Measured Time |
| :--- | :--- | :--- |
| Node 22 default DNS (IPv6 first) | Timeout | `> 12,000 ms` |
| Node 22 `dns.setDefaultResultOrder("ipv4first")` | HTTP 200 | `596 ms` |
| `gemini-2.5-flash` / `gemini-2.5-flash-lite` | HTTP 404 (deprecated for new users) | Rejected |
| `gemini-4-hydrogen` (multimodal OCR) | Timeout at 12s | Rejected as primary |
| `gemini-3.5-flash-lite` (multimodal OCR) | Accurate (`BPPL`, `Projeanil`), variable latency (`4s–15s+`) | Kept as fallback |
| `gemini-3.1-flash-lite` (multimodal OCR) | 4/4 official NAFDAC & Emzor packs verbatim | `1,414 ms – 2,514 ms` |

## Decision

Call `setDefaultResultOrder("ipv4first")` on server initialization, default `GEMINI_MODEL` to `gemini-3.1-flash-lite`, default `GEMINI_FALLBACK_MODEL` to `gemini-3.5-flash-lite`, and set a `15,000 ms` per-attempt timeout.

## Consequences

- Live 1-photo and 2-photo scans complete in ~1.4–2.5 seconds instead of timing out at 12s.
- Pinned by `scripts/test-vision-packs.ts` (live 4-pack official evidence benchmark).
