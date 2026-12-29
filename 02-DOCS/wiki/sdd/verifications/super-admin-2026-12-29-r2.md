---
type: verification
title: Verification — super-admin T035 — 2026-12-29
description: Evidence for the one sign-in shared by staff and super admin, before its release.
tags: [sdd, verification]
timestamp: 2026-12-29T14:00:00Z
topic: sdd
slug: super-admin
source_state: 13d8238 (dirty; the tree committed as T035)
---

# Verification — super-admin T035 — 2026-12-29

## Stack gate
One run after the last code change: lint, types and build exit 0; backend 742/742 (93.43% lines); frontend 486/486 (94.74% lines); e2e 25/25 at phone width; `npm audit` 0.

## Task done-check
- [x] T035: tests seen failing, full gate green, three independent reviews and a second round on the fixes, no blocker.

## Acceptance criteria touched
- [x] AC11, AC16 — `admin-auth.test.ts`: lockout with the right password, own counter, same answer and one hash check for a wrong password and an unknown name.
- [x] AC19 — same file (shared username, disabled account), `auth.test.tsx`, `AdminApp.test.tsx`, `admin.spec.ts`.
- [x] AC20 — `access-matrix.test.ts`, `AdminApp.test.tsx`, `admin.spec.ts`.
- [x] AC21 — `create-company.test.ts`, `admin-staff.test.ts`.
- The other criteria were not walked again; their tests are in the same green run.

## Rollback plan
Hosting first, then the API revision `waxline-api-00014-ncf`. No data changes.

## Capas no ejecutadas
- **SUSTITUIDA** — real iPhone: Chromium at phone width ran instead; it cannot detect Safari differences.
- **SUSTITUIDA** — network timing between account types: equal hash work was checked instead; it cannot detect small differences in database time.

## Hallazgos descartados
- L58, L59, L60: accepted, with reasons in the [decisions](../decisions.md) and the progress entry.

## Verdict: PASS for release
