---
type: worklog
title: Product, service and customer tests; deploy of an identical build
description: Added backend unit and composed flow tests for product, service and customer creation, plus UI validation tests for the new product form. Pushed both to main and deployed to production, which served an identical bundle. Docs commit reverted; WAX-1 stays open.
timestamp: 2026-12-20T12:00:00Z
topic: harness
status: raw
sources: []
---

# Worklog — product-service-tests-and-deploy, 2026-12-20

## What was done

- Backend: added `backend/test/flows.test.ts` (14 tests, `b2bfce6`). Unit: product creation validation (negative price, empty unit, decimal unit cost, yield 0 refused, null unit cost when absent), service creation validation (negative price refused, null price and margin when absent), customer read-back by id, 404 when adding a vehicle to an unknown customer. Composed: product + service with recipe + customer + appointment, projection with 0 unprojected appointments, mixed sale decrementing stock, cancellation restoring it, 409 when a sale exceeds stock with no side effects, deactivating a service keeps consumed stock.
- Frontend: added 5 tests (8 cases with the `it.each` blocks) to `frontend/src/features/products/NewProduct.test.tsx` (`5f1a14f`). They cover the submit validations that block the POST, sending unit cost and yield only when filled, and keeping the input with a `role="alert"` message when the server refuses.
- Pushed `main` to `origin`: `105082a..5f1a14f`.
- Production deploy after explicit yes. `npm run build` produced `index-DcHezYcv.js` and `index-CXF668OI.css`, the same hashes already served. `/api/health` returned 200.
- Docs for this cycle were committed as `48cbd85` and reverted as `4c6aad9`, both pushed. The worklog and wiki changes were rewritten afterwards and are not committed.

## Why

- Standing rule: work goes straight on `main`; commit, push and deploy only on explicit request.
- The deploy was held until the owner confirmed, because the bundle matched production. The owner confirmed it anyway.

## Files touched

- `backend/test/flows.test.ts` — new.
- `frontend/src/features/products/NewProduct.test.tsx` — 5 new tests.
- `02-DOCS/raw/worklog/2026-12-20-product-service-tests-and-deploy.md` — this file.
- `02-DOCS/wiki/harness/decisions.md`, `release-and-production-checks.md`, `log.md` — compiled from this worklog.

## Outcome

- Backend: lint, typecheck and tests green, 315/315 (was 301). Pre-commit gate passed on `b2bfce6`.
- Frontend: lint, typecheck and tests green, 247/247 (was 239). Pre-commit gate passed on `5f1a14f`.
- Production: `https://waxline-mza.web.app/api/health` returns 200; the page serves the same two bundles as before the deploy.
- Not verified: write flows on production screens. Not exercised in this session.

## Open questions / next

- WAX-1 (Jira, En curso) stays open. The worker-start timeout is still listed as reproduced in the pre-commit hook with `maxWorkers: 4`; this session did not reproduce it. No Jira comment or transition was made.
- Frontend e2e coverage for product and service creation is not written. Only unit and composed tests were added in this cycle.
- Harness files (`.atl/*`, `.claude/rsc-bootstrap.mjs`, `.rsc.json`, `.firebase/`, `frontend/.impeccable/`) remain uncommitted, as before.

## Commands

- `npm --prefix backend test` — 315/315 pass.
- `npx vitest run` (frontend) — 247/247 pass.
- `npm run build` (frontend) and `npx firebase deploy --only hosting --project waxline-mza` — deploy complete.
- `curl https://waxline-mza.web.app/api/health` — 200.
