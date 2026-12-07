---
type: analysis
title: Analysis — Job cost and stock consumption
description: Pre-implementation consistency gate over the constitution, spec, plan and tasks of cost-and-stock-usage. Re-run 2026-12-07 after margin clarification and task update. Report only; nothing resolved here.
tags: [sdd, analysis]
timestamp: 2026-12-07T12:00:00Z
topic: sdd
slug: cost-and-stock-usage
---

# Analysis — Job cost and stock consumption

> Inputs: [constitution](../constitution.md) · [spec](../specs/cost-and-stock-usage.md) · [plan and tasks](../plans/cost-and-stock-usage.md) · related: [sales-and-stock plan](../plans/sales-and-stock.md)
> Run 2 (2026-12-07), after margin clarification and tasks T031–T036 were added. Run 1 found 2 HIGH, 4 MEDIUM, 1 LOW.

**GATE: PASS** (after finding 1 was resolved on 2026-12-07; 0 CRITICAL, 0 HIGH, 1 MEDIUM). Gate was BLOCKED before that edit.

## Coverage map

```text
REQ-ID | Spec requirement (short)                            | Plan section     | Task(s)          | Status
------ | --------------------------------------------------- | ---------------- | ---------------- | ----------
R1     | Default vehicle type auto, weight 1 (AC1)           | §4 Data          | T005, T006       | covered
R2     | Weight validation 0 < w <= 10 (AC2)                 | §3 Contracts     | T005, T006       | covered
R3     | Conversion example 1.4 shampoo (AC3)                | §3 consumption   | T003, T004       | covered
R4     | Weight change reaches recipe on read (AC4)          | §5 row #4        | T034, T036       | covered
R5     | "sin costo" when no unit cost (AC5)                 | §3 recipe        | T011, T012, T022 | covered
R6     | Sale lowers stock per recipe product (AC6)          | §4 flow          | T013, T014       | covered
R7     | Insufficient stock refuses, nothing changes (AC7)   | §4 flow          | T013, T014       | covered
R8     | Cancel restores consumption (AC8)                   | §4 cancel        | T015, T016       | covered
R9     | Cost snapshot survives price change (AC9)           | §2 decision      | T014, T015       | covered
R10    | Projection after appointments and weights (AC10)    | §3 projection    | T017, T018, T028 | covered
R11    | Margin per sale and service, pesos and percent (AC11) | §5 row #11     | T031, T032, T033 | covered
R12    | Unit cost and yield on products                     | §4 Product       | T007, T008       | covered
R13    | Vehicle type on vehicles and appointments (D3)      | §4 Vehicle/Appt  | T009, T010       | covered
R14    | Quantities as exact decimals (O2)                   | §4 Product       | T001, T002       | covered (conflicts with sales-and-stock plan, finding 1)
R15    | One mode per recipe line (D1)                       | §3 recipe        | T011             | covered
R16    | Yield required only for vehicle entry (D2)          | §3 recipe        | T035, T036       | covered
R17    | Offline behaviour of new writes (constitution §6.20) | —               | —                | GAP
R18    | Cancel restore: service consumption too (D4)        | §4 cancel        | T015, T016       | covered
```

## Findings

| # | Severity | Type | Artifact A (location) | Artifact B (location) | Conflict | Resolve in |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | HIGH (resolved) | Contradiction | Plan cost-and-stock §4: `quantity` is `Decimal128` (decision O2) | Plan [sales-and-stock](../plans/sales-and-stock.md) §Data | Resolved 2026-12-07: the sales-and-stock data row now says exact decimal, with a pointer to O2 | — |
| 2 | MEDIUM (resolved in spec 2026-12-07: new writes are refused offline with `OFFLINE_BLOCKED`, not queued; tasks must add offline checks to the new screens) | Ambiguity / Drift | Plan §7 risk row "Offline sale replayed from outbox": "Accepted" | Spec: no offline requirement for sales or the new screens; constitution §6.20 requires a clear error offline | The plan accepts a behaviour the spec never defined, and the new writes have no offline rule | `clarify` |

Resolved since run 1: margin (was finding 1, now R11 with T031–T033), weight-change test (was 4, now T034), yield refusal (was 5, now T035–T036), interfaces for T024 and T028 (was 6), progress note path (was 7).

Note on the constitution: no principle is violated. §6.20 is covered only by finding 2.

## Why the HIGH matters

- **Finding 1:** when `implement` reaches the products table, it will read two documents that disagree on the type of `quantity`. Whichever it picks, the other plan is wrong.

## Recommended routing

1. `plan` — finding 1 (amend or supersede the sales-and-stock plan on `quantity`).
2. `clarify` — finding 2 (offline rule for sales and the new screens; or accept it explicitly as out of scope).
3. Re-run `analyze`. The gate opens only on PASS.

Trade-off of leaving finding 1: implementing now would ship with two conflicting data types for stock.
