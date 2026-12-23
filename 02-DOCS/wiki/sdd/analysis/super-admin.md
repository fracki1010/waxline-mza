---
type: analysis
title: Analysis — Super admin panel for companies
description: Pre-implementation consistency gate over the constitution, spec, plan and tasks of super-admin. Run 2 (2026-12-22), after the findings of run 1 were fixed in the plan.
tags: [sdd, analysis, multi-company, super-admin]
timestamp: 2026-12-22T00:00:00Z
topic: sdd
slug: super-admin
---

# Analysis — Super admin panel for companies

> Inputs: [constitution v1.2.0](../constitution.md) · [spec](../specs/super-admin.md) · [plan and tasks](../plans/super-admin.md)
> Run 2 (2026-12-22). Run 1: 2 HIGH, 4 MEDIUM. Run 2: 1 LOW open.
> Done by the author of the plan, not by an independent reviewer.

**GATE: PASS** — 0 CRITICAL, 0 HIGH, 0 MEDIUM, 1 LOW open.

## Coverage map

```text
REQ-ID | Spec requirement (short)                          | Plan section | Task(s)                | Status
------ | ------------------------------------------------- | ------------ | ---------------------- | -------
AC1    | Companies isolated                                | §2, §3 gate  | T005, T007             | covered
AC2    | Staff refused in the panel                        | §2 admin gate| T004, T020             | covered
AC3    | Super admin refused operational data              | §2 admin gate| T004, T020             | covered
AC4    | Visitor refused                                   | §3 HTTP      | T015, T020, T022       | covered
AC5    | Create company, first account signs in            | §4 flow      | T002, T017, T023, T026 | covered
AC6    | Failed creation and retry                         | §3 create    | T002, T017, T023       | covered
AC7    | Suspend ends access, and says so                  | §3 gate      | T006, T010, T018, T024 | covered
AC8    | Reactivate, counts equal                          | §3 gate      | T006, T018, T024       | covered
AC9    | Disable and reset end sessions                    | §3 staff     | T003, T006, T019, T024 | covered
AC10   | Activity entry, no password                       | §3 activity  | T016 to T019, T025     | covered
AC11   | Super admin lockout                               | §3 lockout   | T004, T014, T015       | covered
AC12   | Current car wash becomes the first company        | §4 migration | T013, T029, T030       | covered
AC13   | Offline queue stays with its company              | §3 front end | T006, T009, T012       | covered
AC14   | Panel accessible at phone width                   | §5           | T021 to T026           | covered
AC15   | Two "juan"                                        | §3 lockout   | T006                   | covered
AC16   | Unknown code indistinguishable                    | §3 HTTP      | T006                   | covered
AC17   | Independent lockouts                              | §3 lockout   | T004, T006             | covered
AC18   | Code prefilled                                    | §3 front end | T008, T012             | covered
B1     | One company's failure leaves the others working   | §3 registry  | T005, T018             | covered
B2     | Confirm suspension; warn on last active account   | —            | T024                   | covered by task
B3     | Refused form keeps input except the password      | —            | T023                   | covered by task
B4     | Screens approved by the owner before being built  | §6 step 7    | T021                   | covered
```

No task lacks a spec requirement. T011 (disabled people not offered for new appointments) follows from disabling accounts.

## Findings

| # | Severity | Type | Where | Conflict | State |
| --- | --- | --- | --- | --- | --- |
| 1 | HIGH | Contradiction | tasks T005 / T006 | The gate needed sessions with a company before sign-in could create them, so T005 could not end with the suite green | fixed: T005 only moves the services, T006 brings gate and sign-in together |
| 2 | HIGH | Gap | spec §Behaviour / plan §5 | No test for one company's data being unavailable | fixed: row in plan §5, checks in T005 and T018 |
| 3 | MEDIUM | Contradiction | tasks T013 / T014 | Marked parallel, but both edit `package.json` | fixed: T013 is no longer parallel |
| 4 | MEDIUM | Contradiction | task T027 / repo | It asked to create `.env.example`, which already exists at the root | fixed |
| 5 | MEDIUM | Gap | spec §What the user can do / plan §3 | Finding a company by name was not designed | fixed: searched in the browser |
| 6 | MEDIUM | Contradiction | task T004 | Forecast as tier 1 although it must edit `routes/auth.ts` | fixed: tier 2 |
| 7 | LOW | Contradiction | [staff sign-in spec](../specs/staff-auth.md) / spec | The older spec still says that accounts are created outside the app and names no company code | open until T027, when the new behaviour exists |
