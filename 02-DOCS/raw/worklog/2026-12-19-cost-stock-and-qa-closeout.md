---
type: worklog
title: Cost and stock usage closed; QA closeout; e2e reseed
description: Closed the cost-and-stock-usage SDD change, fixed the pre-commit worker timeout (WAX-1), published to production, reviewed internal screens in production read-only, and made the projection e2e test independent of the seed date.
timestamp: 2026-12-19T19:50:00Z
topic: harness
status: unprocessed
sources: []
---

# Worklog — cost-stock-and-qa-closeout, 2026-12-19

## What was done

- WAX-1: capped Vitest workers (`maxWorkers: 4` in `frontend/vite.config.ts`, commit `8e19f82`) after frontend tests timed out starting workers under full CPU load. Verified 239/239 idle and under 16 CPU spinners.
- Added regression e2e flows for customers, vehicle types, projection note and sign-out (`105082a`).
- Finished cost-and-stock-usage: groups A–C were already on `main` (`70143d5`, `d223ca7`, and group C commits). Ran the closer gate (T030) and recorded it in `02-DOCS/wiki/sdd/progress/cost-and-stock-usage.md` (`52466a5`).
- Published `main` to Firebase Hosting after explicit approval. Build hashes matched `105082a`.
- Read-only review of the eight internal screens in production at 375px, signed in by the owner in the browser pane. No writes.
- Projection e2e fix: `frontend/e2e/global-setup.ts` reseeds before every run, because the seeded upcoming appointment is dated "tomorrow" and expired after a day (`96fec0a`).

## Why

- Standing rule: changes go straight to `main`; commit and deploy only on explicit request.
- Production credentials were not shared in chat. The owner signed in directly in the browser pane.
- Test-DB credentials stay localhost-only.

## Files touched

- `frontend/vite.config.ts` — `maxWorkers: 4` for the test pool (WAX-1).
- `frontend/e2e/internal.spec.ts` — four regression flows.
- `frontend/e2e/seed.mjs` — product, vehicle type, recipe line, tomorrow appointment.
- `frontend/e2e/global-setup.ts` — reseeds before each e2e run.
- `frontend/playwright.config.ts` — registers `globalSetup`.
- `02-DOCS/wiki/sdd/progress/cost-and-stock-usage.md` — closer gate result.

## Outcome

- Backend: lint, typecheck, 301/301 tests green (pre-commit on `96fec0a` and `52466a5`).
- Frontend: lint, typecheck, 239/239 tests green. One run of the closer gate failed with Vitest worker start timeouts under machine load (other repos' Vitest processes were running). Passed on rerun. Same pattern as WAX-1; not reopened.
- Playwright: full suite 16/16 green, including the four internal-screen tests, after the reseed.
- Production: `https://waxline-mza.web.app/` returns 200; `/api/health` returns `{"status":"ok"}`. Internal screens reviewed read-only at 375px, no horizontal overflow, no visible errors. No write flows exercised in production.
- Not verified: write flows (create, edit, delete) on production screens; the "Eliminar" and availability-switch controls were not clicked.

## Open questions / next

- The WAX-1 timeout can still appear under heavy external load. Reopen WAX-1 if it recurs in pre-commit.
- Harness compile step for this raw worklog is pending: distill into `wiki/` articles and update `wiki/index.md`.
- Projection test now depends on the reseed. If the e2e setup is ever bypassed, the test returns to a date-dependent state.

## Commands

- `npx vitest run` (frontend) — 239/239 pass on isolated rerun; worker timeout on an earlier run under load.
- `npm --prefix backend test` — 301/301 pass.
- `npx playwright test` (frontend, with API on 8081 and Vite proxy to 8081) — 16/16 pass.
- `npm run build && npx firebase deploy --only hosting --project waxline-mza` — deploy complete; web and `/api/health` verified.
