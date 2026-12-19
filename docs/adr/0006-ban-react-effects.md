# 0006. Ban React effects in favour of derived values, handlers and external stores

- **Status:** Accepted
- **Date:** 2026-12-18
- **Applies to:** `components/KombScanner.tsx`, `lib/client-stores.ts` (`useOnline`, `useScanLogs`, `useRadarFeed`, `getOrCreateDeviceId`), `instrumentation-client.ts`, `.github/workflows/ci.yml` (`no-effects`)

## Context

The scanner had one mount effect doing five unrelated jobs: reading online
status, creating the anonymous device id, loading saved scan logs from
`localStorage`, fetching the radar feed (and again on reconnect), and
registering the service worker. Effects run after paint, run twice under Strict
Mode, and hide why state changed. Each of those jobs has a purpose-built API.

## Decision

`useEffect`, `useLayoutEffect` and `useInsertionEffect` are not used anywhere in
app code.

- Online status, saved scan logs and the radar feed are module-level stores read
  with `useSyncExternalStore` (`lib/client-stores.ts`). The radar store fetches
  on its first subscriber and again on the browser's `online` event.
  `refreshRadarFeed()` is called from the scan handler and the refresh button.
- The device id is created when a scan is sent, in the handler.
- The service worker registers in `instrumentation-client.ts`, before hydration.

Replacements for every other case are in the `no-use-effect` skill. An effect
that fits none of them needs a new ADR before it lands.

## Consequences

- CI's `no-effects` step fails on any effect in `.ts`/`.tsx` outside `scripts/`.
- `getSnapshot` functions must keep returning the same value while nothing has
  changed (`readLogs` caches by raw string), or React re-renders forever.
- No automated test covers the client stores yet; check the radar card, the
  online badge and the saved-checks ledger by hand after changing them.
