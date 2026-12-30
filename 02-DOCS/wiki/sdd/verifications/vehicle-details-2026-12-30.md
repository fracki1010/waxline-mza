---
type: verification
title: Verification — vehicle-details — 2026-12-30
description: Evidence for the vehicle name, description and photos, before a local commit without release.
tags: [sdd, verification]
timestamp: 2026-12-30T22:45:00Z
topic: sdd
slug: vehicle-details
source_state: 6009654 (dirty; the tree committed right after this record)
---

# Verification — vehicle-details — 2026-12-30

## Stack gate
One run after the last code change, on the tree that also holds the header logo: lint, types and build exit 0; backend 808/808 (93.96% lines); frontend 562/562 (96.06% lines); e2e 32/32; `npm audit` 0; backend `npm ci --dry-run` in sync.

## Task done-checks
- [x] T001 to T008: their named test files are in the green run; captures at 320, 375 and 1280 px were looked at.
- [x] T009: gate green. The container was built and started earlier the same day, after the last code edit, and not again in this run.

## Acceptance criteria
- [x] AC1, AC4, AC5, AC6 — `customers.test.ts`, `VehicleForm.test.tsx`, `VehicleEditor.test.tsx`
- [x] AC2, AC3 — `customer-detail.test.ts`, `CustomerList.test.tsx`, `SaleDetail.test.tsx`
- [x] AC8, AC9, AC11, AC12, AC18 — `vehicle-photos.test.ts`, `clean-photo.test.ts`
- [x] AC10, AC14 — `VehicleForm.test.tsx`, `VehicleEditor.test.tsx`
- [x] AC15 — `AppointmentVehicleName.test.tsx`
- [x] AC16 — photos are served `no-store` and stay out of the app's fetch and cache (`vehicle-photos.test.ts`, `VehiclePhotos.test.tsx`). No test signs out and inspects the device.
- [x] AC19 — `vehicle-details.spec.ts` at 320 px, keyboard and axe
- [ ] AC7, AC13, AC17 — green against the stand-in; not checked against the real Cloudinary account, which the spec asks for before the release

## Rollback plan
Nothing is released. Revert the commit of this change. Stored vehicles without the new fields stay valid, so no data step is needed.

## Capas no ejecutadas
- **SUSTITUIDA** — real Cloudinary: a stand-in ran instead; it cannot detect plan limits or differences in the real service.
- **SUSTITUIDA** — real phone: Chromium at phone width ran instead; it cannot detect problems with the camera, the gallery, HEIC photos or Safari.
- **HERRAMIENTA-AUSENTE** — slow connection: not simulated.

## Hallazgos descartados
- L71 (untracked `.firebase/` and `frontend/.impeccable/`): left as is; commits name their paths.

## Verdict: FAIL for release — AC7, AC13 and AC17 are open against the real account. The gate is green for a local commit.
