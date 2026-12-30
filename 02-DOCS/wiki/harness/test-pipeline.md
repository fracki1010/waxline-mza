---
type: article
title: Test pipeline: pre-commit gate, worker pool and e2e data
description: How the pre-commit gate and the Playwright e2e run stay green, and why the frontend test pool is capped and the e2e database is reseeded before every run.
tags: [testing, e2e, pre-commit]
timestamp: 2026-12-19T19:55:00Z
topic: harness
status: draft
sources: [Waxline team, 2026-12-19]
score: 0.0
aliases: []
---

# Test pipeline: pre-commit gate, worker pool and e2e data

> Sources: Waxline team, 2026-12-19
> Raw: [2026-12-19 closeout worklog](../../raw/worklog/2026-12-19-cost-stock-and-qa-closeout.md)

## Overview

The pre-commit hook runs lint, typecheck and tests for backend and frontend. Two things made it flaky and one made the e2e suite date-dependent. This page records the fixes so they are not undone by accident.

## Frontend worker pool is capped (WAX-1)

- Vitest starts forked workers with a hard-coded timeout. Under full CPU load, the default worker count (cores − 1) made workers miss that timeout, and files failed with "Timeout waiting for worker to respond".
- Fix: `maxWorkers: 4` in `frontend/vite.config.ts`. Verified at 239/239 idle and under 16 CPU spinners.
- Rejected: `isolate: false` broke 19–20 tests even at idle.
- If the timeout returns, reopen WAX-1 before changing the cap again.

## Backend test database

- The backend `pretest` step starts a Docker Mongo on port 27018 (`scripts/test-db.sh up`).
- The e2e databases are `waxline_e2e` (first company, code `e2e-uno`), `waxline_e2e_b` (second company, `e2e-dos`) and `waxline_e2e_control`, on the same instance.

## E2E data is reseeded before each run

- `frontend/e2e/global-setup.ts` runs `frontend/e2e/seed.mjs` before every Playwright run.
- Reason: the seeded upcoming appointment is dated "tomorrow". The projection test needs it in the future, so a seed older than a day made the test fail.
- The seed drops the three e2e databases and those of the companies the panel tests created in earlier runs. It refuses any URI that is not a local database whose name ends in `_e2e`.

## Running the e2e against a local API

- Build the backend first: the seed and the API use `backend/dist`. Start the API with `MONGODB_URI=mongodb://127.0.0.1:27018/waxline_e2e`, `CONTROL_DB_NAME=waxline_e2e_control` and `ALLOWED_ORIGINS=http://localhost:5173`; without the control database no company is found and every sign-in fails.
- The vehicle photo spec needs a stand-in for the photo service: start the API also with `CLOUDINARY_URL=cloudinary://fake-key:fake-secret@fake-cloud` and `CLOUDINARY_API_BASE=http://127.0.0.1:9099`. Playwright starts the stand-in (`frontend/e2e/photo-stand-in.mjs`, port 9099) next to Vite.
- Playwright runs 4 workers: the API verifies 4 passwords at once and answers "busy" to the rest.
- The Vite dev proxy targets port 8080. On the owner's machine 8080 can be held by an unrelated process, so the API is started on 8081 and Vite is pointed there with a temporary config that merges the base config and overrides only the proxy. Delete the temporary config and stop both servers afterwards.

## Related

- [Production release and checks](release-and-production-checks.md)
- [Harness decisions](decisions.md)
