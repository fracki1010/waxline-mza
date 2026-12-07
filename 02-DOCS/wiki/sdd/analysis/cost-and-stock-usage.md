---
type: analysis
title: Analysis — Job cost and stock consumption
description: Pre-implementation consistency gate over the constitution, spec, plan and tasks of cost-and-stock-usage. Report only; nothing resolved here.
tags: [sdd, analysis]
timestamp: 2026-12-07T00:00:00Z
topic: sdd
slug: cost-and-stock-usage
---

# Analysis — Job cost and stock consumption

> Inputs: [constitution](../constitution.md) · [spec](../specs/cost-and-stock-usage.md) · [plan and tasks](../plans/cost-and-stock-usage.md) · related: [sales-and-stock plan](../plans/sales-and-stock.md)

**GATE: BLOCKED** — 2 HIGH, 4 MEDIUM, 1 LOW. CRITICAL: 0.

## Coverage map

```text
REQ-ID | Spec requirement (short)                          | Plan section     | Task(s)         | Status
------ | ------------------------------------------------- | ---------------- | --------------- | ----------
R1     | Default vehicle type auto, weight 1 (AC1)         | §4 Data          | T005, T006      | covered
R2     | Weight validation 0 < w <= 10 (AC2)               | §3 Contracts     | T005, T006      | covered
R3     | Conversion example 1.4 shampoo (AC3)              | §3 consumption   | T003, T004      | covered
R4     | Weight change reaches recipe on read (AC4)        | §5 row #4        | T012 (no test)  | AMBIGUOUS
R5     | "sin costo" when no unit cost (AC5)               | §3 recipe       | T011, T012, T022| covered
R6     | Sale lowers stock per recipe product (AC6)        | §4 flow          | T013, T014      | covered
R7     | Insufficient stock refuses, nothing changes (AC7) | §4 flow          | T013, T014      | covered
R8     | Cancel restores consumption (AC8)                 | §4 cancel        | T015, T016      | covered
R9     | Cost snapshot survives price change (AC9)         | §2 decision     | T014, T015      | covered
R10    | Projection after appointments and weights (AC10)  | §3 projection    | T017, T018, T028| covered
R11    | Margin = price − cost per sale and service        | —                | —               | GAP
R12    | Unit cost and yield on products                   | §4 Product       | T007, T008      | covered
R13    | Vehicle type on vehicles and appointments (D3)    | §4 Vehicle/Appt  | T009, T010      | covered
R14    | Quantities as exact decimals (O2)                 | §4 Product       | T001, T002      | covered (conflicts with sales-and-stock plan, finding 2)
R15    | One mode per recipe line (D1)                     | §3 recipe        | T011            | covered
R16    | Yield required only for vehicle entry (D2)        | §3 recipe        | —               | AMBIGUOUS (no refusal test)
R17    | Offline behaviour of new writes (constitution §6.20) | —             | —               | GAP
R18    | Cancel restore: service consumption too (D4)      | §4 cancel        | T015, T016      | covered
```

## Findings

| # | Severity | Type | Artifact A (location) | Artifact B (location) | Conflict | Resolve in |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | HIGH | Coverage GAP | Spec, Behaviour "Cost of a sale" (line 90): margin shown per sale and per service | Tasks: no row, no AC | The owner asked for margin; nothing builds or proves it | `clarify` (add an AC), then `tasks` |
| 2 | HIGH | Contradiction | Plan cost-and-stock §4 says D2/O2 decimals for `quantity` | Plan [sales-and-stock](../plans/sales-and-stock.md) §Data: `quantity` (integer ≥ 0) | Two approved-or-draft plans disagree on the same field; the sales-and-stock plan is stale after O2 | `plan` (amend sales-and-stock or record supersession in both) |
| 3 | MEDIUM | Ambiguity / Drift | Plan §7 risk row "Offline sale replayed from outbox": "Accepted" | Spec: no offline requirement for sales or the new screens; constitution §6.20 requires a clear error offline | The plan accepts a behaviour the spec never defined, and the new writes have no offline rule | `clarify` |
| 4 | MEDIUM | Coverage weakness | Plan §5 row #4: integration test "recipe amount goes 1.4 → 1.6" | Tasks T011/T012: no test asserts the weight change | AC4 is traced to T004/T012 but nothing proves it | `tasks` (add a row) |
| 5 | MEDIUM | Ambiguity | Spec D2: yield required only for vehicle entry | Tasks T007: yield validated as decimal > 0; no task refuses vehicle entry without yield | The rule has no test | `tasks` |
| 6 | MEDIUM | Carrier completeness | Tasks T024 (recipe editor) and T028 (projection view) consume the recipe and projection contracts | No Interfaces block on T024 or T028 | An isolated implementer cannot see the exact shapes | `tasks` |
| 7 | LOW | Ambiguity | Tasks T029 "record results in the plan's progress note" | No progress note path exists for this slug | The check has no place to write its result | `tasks` |

Note on the constitution: no principle is violated. §1 (stack canon), §2 (quality bar, coverage via T030), §3 (layout), §5 (validation at the boundary) and §6.19 (touch targets, in T020) are covered. §6.20 is covered only by finding 3.

## Why each HIGH matters

- **Finding 1:** the margin is a number the owner asked for. Without a task it will not appear, and nobody will notice until the owner looks for it.
- **Finding 2:** when `implement` reaches the products table, it will read two documents that disagree on the type of `quantity`. Whichever it picks, the other plan is wrong.

## Recommended routing

1. `clarify` — findings 1, 3 and 7 (margin AC, offline rule, progress note location).
2. `plan` — finding 2 (sales-and-stock plan amended or superseded).
3. `tasks` — findings 4, 5, 6 and 7 (add test rows, Interfaces blocks, and the margin task once clarified).
4. Re-run `analyze` once. The gate opens only on PASS.

Trade-off of leaving the HIGH items: implementing now would ship without margin and with two conflicting data types for stock.
