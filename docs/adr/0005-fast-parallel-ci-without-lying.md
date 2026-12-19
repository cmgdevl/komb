# 0005. Run parallel fast CI gates with composite setup and zero skipped checks

- **Status:** Accepted
- **Date:** 2026-12-18
- **Applies to:** `.github/workflows/ci.yml`, `.github/actions/setup/action.yml`, `scripts/test-e2e.ts`

## Context

A single sequential CI job running install $\rightarrow$ typecheck $\rightarrow$ unit tests $\rightarrow$ exhaustive 1,000+ tests $\rightarrow$ Next.js production build $\rightarrow$ live API smoke tests sums every step into one slow verdict. Meanwhile, skipping tests or adding retries hides real safety regressions.

## Decision

- Extract shared Node 22 + `npm ci` + npm cache setup into `.github/actions/setup/action.yml`.
- CI runs only npm scripts that also run locally (`npm test` runs all of them), so a local pass and a CI pass mean the same thing. No CI step depends on git tooling.
- Split `.github/workflows/ci.yml` into three **parallel** jobs with no `needs:` chain:
  1. `static-checks`: `npm run typecheck` + `npm run check:effects` + `npm run check:em-dash`.
  2. `rule-tests`: `npm run test:engine` + `npm run test:exhaustive`.
  3. `e2e`: installs Chromium, then `npm run test:e2e -- --offline` (production build, its own `next start`, the real UI in a browser).
- Cancel in-progress runs only on `pull_request` (`cancel-in-progress: ${{ github.event_name == 'pull_request' }}`) so every push on `main` keeps its full verdict.
- Set tight `timeout-minutes` (`5` to `10` min) per job and zero retries.
- A check that cannot run fails or says so: `test:e2e` without `--offline` fails when `GEMINI_API_KEY` is missing, and with `--offline` it prints that live photo reading was NOT run. No step exits 0 having tested nothing.

## Consequences

- Verdict time equals the slowest single job (`e2e`), not the sum of all checks.
- Live photo reading is not checked in CI: it needs a paid key and the model's output varies between runs. Run `npm run test:e2e` locally before a demo or a release.
- `npm run check:sample-data` needs the NAFDAC Greenbook to be up, so it is a manual check, not a CI gate.
