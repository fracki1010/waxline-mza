---
type: verification
title: Verification — super-admin — 2026-12-24
description: Closing check of the super admin panel (T028) - full gate, task done-checks and AC1 to AC18 linked to their evidence. AC12 stays open until the rehearsal and the move.
tags: [sdd, verification]
timestamp: 2026-12-24T23:30:00Z
topic: sdd
slug: super-admin
source_state: 1bbe70d (dirty)
---

# Verification — super-admin — 2026-12-24

Measured on the working folder of `main`, on top of `1bbe70d`, which is also `origin/main`. **Nothing of this change is committed**, so no commit holds what was measured. All figures come from one run made after the last change to the code.

## Full gate

| Check | Backend | Frontend |
| --- | --- | --- |
| lint, typecheck, build | pass | pass |
| tests | 699/699, 45 files | 467/467, 43 files |
| line coverage (floor 70) | 93.28% | 94.76% |
| `npm audit --omit=dev` | 0 | 0 |

End-to-end, real browser at phone width, default database and ports: 23/23. No skipped test in either package. No secret found in the change by pattern search.

## Acceptance criteria

Backend tests are in `backend/test/`, front-end ones in `frontend/src/`, e2e in `frontend/e2e/`.

| | Evidence | State |
| --- | --- | --- |
| AC1 isolation | `isolation.test.ts`: every operational route, listed from the router, acted on by each company against the other; `companies.spec.ts` | verified |
| AC2 staff in the panel | `access-matrix.test.ts` "refuses staff and leaves them signed in", every panel route | verified |
| AC3 super admin in a company | `access-matrix.test.ts` "refuses the super admin", every company route | verified |
| AC4 visitor in the panel | `access-matrix.test.ts` "refuses a visitor", every panel route; `AdminApp.test.tsx` | verified |
| AC5 create a company | `create-company.test.ts` "creating a company"; `admin.spec.ts` | verified |
| AC6 creation that fails | `create-company.test.ts`: a failure at each of six steps, then the retry; two at once | verified |
| AC7 suspend | `admin-companies.test.ts` "suspending and reactivating"; `Suspended.test.tsx`; `admin.spec.ts` | verified |
| AC8 reactivate | same test of `admin-companies.test.ts`. It compares the counts of `customers` and `staff`; another test suspends with the company's database down, so suspending does not depend on it | verified |
| AC9 disable, reset | `admin-staff.test.ts`, a sign-in that overlaps the change included; `company-gate.test.ts` | verified |
| AC10 activity | one entry with author and target for each of the eight actions: `create-company`, `admin-companies` and `admin-staff` tests; no password in the whole control database | verified |
| AC11 panel lockout | `admin-auth.test.ts`: refused until one millisecond before 15 minutes, accepted at 15 | verified |
| AC12 current car wash | `register-company.test.ts`, and the steps of `deploy/move-to-companies.md` run on made-up data loaded by the version in production (T027). **Not on the real data** | **open: T029, T030** |
| AC13 offline queue | `syncWorker.test.ts`, `companyOwnership.test.tsx`; `companies.spec.ts` | verified |
| AC14 accessibility | `admin.spec.ts`: five screens, three dialogs and four more states with axe, 44 px, Tab and width | verified |
| AC15 two "juan" | `company-sign-in.test.ts` "two companies with the same username" | verified |
| AC16 unknown code | `company-sign-in.test.ts`: equal status, body and headers for attempts 1 to 6 | verified |
| AC17 separate lockouts | `company-sign-in.test.ts` "counts failures per company" | verified |
| AC18 remembered code | `auth.test.tsx` "company code"; `companies.spec.ts` | verified |

### Do these tests still notice a failure?

Thirteen controls were broken on purpose, one at a time, in a copy outside the repository, and every one was caught: the company's own database (AC1), the panel gate (AC2, AC4), a staff session taken as super admin (AC2) and the reverse (AC3), suspension (AC7), account version (AC9), activity mark (AC10), panel lockout (AC11), company header and queue filter (AC13), unknown code (AC16), shared lockout (AC17), remembered code (AC18). A fourteenth went unnoticed because it opened nothing: the panel also accepted staff session ids, but then found no super admin for them and refused anyway. This shows that those breakages are noticed, not that every possible one is.

## Task done-checks

- [x] T001 to T020 and T022 to T027: their test files pass in the run above. Also checked by hand: nothing reads services from `app.locals` (T005); no `create-staff` in `package.json`, the READMEs, the harness pages or the specs (T014); the panel is a file of its own that the staff app does not load at start (T022).
- [x] T021: sketches approved by the owner on 2026-12-23.
- T001: more test files call `createApp(` directly than its check allowed. They are the ones written later for the new sign-in, gate and panel, which need two companies or the panel.

## Rollback plan

- Today: production runs `a5e30c8` and is not touched by this change.
- After the move: "Going back" in `deploy/move-to-companies.md`. No data migration to undo.
- In the code, once committed: revert its commits.

## Not executed

- **HERRAMIENTA-AUSENTE** — real phone and screen reader: nobody has used the panel with either.
- **HERRAMIENTA-AUSENTE** — Google Cloud, Firebase and Atlas steps of the move: only their options were checked in the documentation. The Atlas tier and the permission of its user are still unknown.
- **SUSTITUIDA** — AC12 on real data: made-up data instead. It cannot show a surprise in the real records, such as an old field or an unusual username.
- **SUSTITUIDA** — review of the whole change: each task was reviewed on its own. That cannot show a defect between tasks, and the fixes made after each review had no second one.
- **NO-APLICA** — data migration: the move copies and rewrites nothing.

## Left for the owner

- `review-after`: whether a password reset should lift the 15-minute lockout; whether the server should refuse a disabled person on a new appointment.
- Known limits: no command to change a super admin password; the server does not refuse disabling the last account of a company (the panel warns).

## Verdict

T028 is met: the gate is green and every criterion is linked to its evidence. **17 of 18 criteria are verified. The change is not ready for production: AC12 is open** until the rehearsal (T029) and the move (T030).
