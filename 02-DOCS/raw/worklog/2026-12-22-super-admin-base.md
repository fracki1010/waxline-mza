---
type: worklog
title: Super admin spec, plan and first twelve tasks
description: Specified and planned the super admin section, then built T001 to T012: one database per company, sign-in by company code, the isolation test, the sign-in screen, company ownership on the device and the suspended screen. Not committed.
timestamp: 2026-12-22T23:00:00Z
topic: harness
status: raw
sources: []
---

# Worklog — super-admin-base, 2026-12-22

## What was done

- Spec, plan (30 tasks), analysis and constitution v1.2.0 for the super admin section. The owner approved the spec and the plan.
- Built T001 to T005: shared test setup, control database models, account disable and password change, generic sessions and lockout, one process-wide limit on password checks, company registry.
- Built T006: staff sign-in with company code and the gate that binds each request to one company.
- Built T007: a test that runs every operational route between two companies, in both directions.
- Built T008: the sign-in screen asks for the company code and remembers the last one.
- Built T009: the device keeps each company's cached data and pending changes apart.
- Built T010 (2026-12-23): the screen staff see when their company is suspended.
- Built T011 (2026-12-23): disabled people are not offered for new appointments and keep their name on old ones.
- Built T012 (2026-12-23): browser tests with two companies, 20/20. They found that a sign-out made offline comes undone on reconnect (also in the deployed version, not fixed).
- Three independent reviews for each of the five batches up to T010 and for T012, one for T011. Details and evidence: `02-DOCS/wiki/sdd/progress/super-admin.md`.

## Why

- The owner wants to control all companies from one place, each with its own database.

## Outcome

- Backend 391/391 after T006 (350/350 after T005). After T005, browser tests 19/19 on the second run; the first run after an API start is flaky because 7 Playwright workers sign in at once against a limit of 4. That was so before this work.
- After T008: backend 466/466, frontend 263/263. After T009: frontend 307/307. After T010: frontend 331/331. After T011: backend 467/467, frontend 335/335. Browser tests: 20/20 at T012.

## Next

- T010 accepted on 2026-12-23. T012 done and accepted by the owner (2026-12-23). Next: T013, once the owner approves it. Until T030 `main` must not be deployed.
