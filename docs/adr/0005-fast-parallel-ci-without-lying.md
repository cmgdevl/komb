# 0005. Run parallel fast CI gates with composite setup and zero skipped checks

- **Status:** Accepted
- **Date:** 2026-12-18
- **Applies to:** `.github/workflows/ci.yml`, `.github/actions/setup/action.yml`

## Context

A single sequential CI job running install $\rightarrow$ typecheck $\rightarrow$ unit tests $\rightarrow$ exhaustive 1,000+ tests $\rightarrow$ Next.js production build $\rightarrow$ live API smoke tests sums every step into one slow verdict. Meanwhile, skipping tests or adding retries hides real safety regressions.

## Decision

- Extract shared Node 22 + `npm ci` + npm cache setup into `.github/actions/setup/action.yml`.
- Split `.github/workflows/ci.yml` into three **parallel** jobs with no `needs:` chain:
  1. `typecheck-and-assets`: `tsc --noEmit` + official pack asset integrity (`npm run test:vision` without API key) + Loop-1 offline ingestion guardrail check (`npm run ingest:alert`).
  2. `deterministic-tests`: `npm run test:engine` + `npm run test:exhaustive` (1,000+ multi-angle logic, fuzz, and shared radar tests).
  3. `build-and-smoke`: `npm run build` followed by production `next start` + `npm run test:api`.
- Cancel in-progress runs only on `pull_request` (`cancel-in-progress: ${{ github.event_name == 'pull_request' }}`) so every push on `main` keeps its full verdict.
- Set tight `timeout-minutes` (`5` to `8` min) per job and zero retries.

## Consequences

- Verdict time equals the slowest single job (`build-and-smoke`), not the sum of all checks.
- Live Gemini API vision calls (`GEMINI_API_KEY`) remain opt-in locally or via repository secrets so CI stays deterministic and never flakes on third-party rate limits.
