---
type: worklog
title: Super admin tasks T013 to T028, and the offline sign-out fix
description: Built the server side of the super admin panel and its first screens (sign-in, companies, new company, company detail, activity), all local. The offline sign-out fix was published apart.
timestamp: 2026-12-24T23:00:00Z
topic: harness
status: raw
sources: []
---

# Worklog — super-admin-panel, 2026-12-23 and 2026-12-24

## What was done

- Published apart from the panel: quick interface fixes and the offline sign-out fix (production hosting is `a5e30c8`).
- Super admin T013 to T020: server side of the panel. T021: sketches, approved by the owner. T022: panel entry at `/admin`, accepted by the owner.
- T023: Empresas and Nueva empresa. T024: company detail, with rename, suspend, reactivate and staff accounts. T025: activity and the menu. T026: permanent end-to-end and accessibility tests.
- T027: settings, commands, and the steps of the move and the way back (`deploy/move-to-companies.md`), tried on a throwaway database.
- T028: closing check, 17 of 18 criteria verified (`02-DOCS/wiki/sdd/verifications/super-admin.md`).
- Evidence, reviews and known limits of each task: `02-DOCS/wiki/sdd/progress/super-admin.md`.

## Outcome

- After T028: backend 699/699, frontend 467/467, browser tests 23/23. Nothing of the panel is committed or deployed.

## Next

- The five findings of the closing review were fixed on 2026-12-28 (`02-DOCS/wiki/sdd/reviews/super-admin.md`). The code was committed on 2026-12-28 as `08289a7`, on the owner's yes, without a deploy. The owner decided on 2026-12-28 that no screen to create other super admins is needed; the command stays. After that, T029: rehearsal by the owner on a copy of production. Until T030 `main` must not be deployed from this folder.
