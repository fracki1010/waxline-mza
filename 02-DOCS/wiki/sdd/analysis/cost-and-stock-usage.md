---
type: analysis
title: Analysis — Job cost and stock consumption
description: Pre-implementation consistency gate over the constitution, spec, plan and tasks of cost-and-stock-usage. Run 3 (2026-12-07) after all findings were resolved. Report only; nothing resolved here.
tags: [sdd, analysis]
timestamp: 2026-12-07T18:00:00Z
topic: sdd
slug: cost-and-stock-usage
---

# Analysis — Job cost and stock consumption

> Inputs: [constitution](../constitution.md) · [spec](../specs/cost-and-stock-usage.md) · [plan and tasks](../plans/cost-and-stock-usage.md) · related: [sales-and-stock plan](../plans/sales-and-stock.md)
> Run 3 (2026-12-07). Run 1: 2 HIGH, 4 MEDIUM, 1 LOW. Run 2: 1 HIGH, 1 MEDIUM. Run 3: all findings closed.

**GATE: PASS** — 0 CRITICAL, 0 HIGH, 0 MEDIUM, 0 LOW open.

## Coverage map

```text
REQ-ID | Spec requirement (short)                              | Plan section     | Task(s)          | Status
------ | ----------------------------------------------------- | ---------------- | ---------------- | ------
R1     | Default vehicle type auto, weight 1 (AC1)             | §4 Data          | T005, T006       | covered
R2     | Weight validation 0 < w <= 10 (AC2)                   | §3 Contracts     | T005, T006       | covered
R3     | Conversion example 1.4 shampoo (AC3)                  | §3 consumption   | T003, T004       | covered
R4     | Weight change reaches recipe on read (AC4)            | §5 row #4        | T034, T036       | covered
R5     | "sin costo" when no unit cost (AC5)                   | §3 recipe        | T011, T012, T022 | covered
R6     | Sale lowers stock per recipe product (AC6)            | §4 flow          | T013, T014       | covered
R7     | Insufficient stock refuses, nothing changes (AC7)     | §4 flow          | T013, T014       | covered
R8     | Cancel restores consumption (AC8)                     | §4 cancel        | T015, T016       | covered
R9     | Cost snapshot survives price change (AC9)             | §2 decision      | T014, T015       | covered
R10    | Projection after appointments and weights (AC10)      | §3 projection    | T017, T018, T028 | covered
R11    | Margin per sale and service, pesos and percent (AC11) | §5 row #11       | T031, T032, T033 | covered
R12    | Offline: new writes refused, nothing queued (AC12)    | §5 row #12       | T037, T038       | covered
R13    | Unit cost and yield on products                       | §4 Product       | T007, T008       | covered
R14    | Vehicle type on vehicles and appointments (D3)        | §4 Vehicle/Appt  | T009, T010       | covered
R15    | Quantities as exact decimals (O2)                     | §4 Product       | T001, T002       | covered; sales-and-stock plan updated
R16    | One mode per recipe line (D1)                         | §3 recipe        | T011             | covered
R17    | Yield required only for vehicle entry (D2)            | §3 recipe        | T035, T036       | covered
R18    | Cancel restore: service consumption too (D4)          | §4 cancel        | T015, T016       | covered
```

## Findings

None open.

Closed in this cycle:
- **Margin** (run 1, HIGH): now R11, with T031 to T033 and AC11.
- **Quantity type conflict** (run 2, HIGH): the sales-and-stock plan now says exact decimal, with a pointer to O2.
- **Offline behaviour** (run 1, MEDIUM): spec section "Offline" and AC12; tasks T037 and T038.
- **Weight-change test, yield refusal, interfaces for T024 and T028, progress note path** (run 1): covered by T034 to T036, interface blocks, and the T029 path.

Constitution: no principle is violated (§1 stack canon, §2 quality bar via T030, §3 layout, §5 validation at the boundary, §6.19 touch targets in T020, §6.20 offline via AC12 and T037 to T038).

## Recommended routing

`implement`, in the three commit groups already agreed: (A) T001 to T008, (B) T009 to T016, (C) T017 to T038. Closer: T030.

Note for implementation: T037 is the first test to write for the offline rule. The rule is in the spec, so it must not be dropped in the group C commit.
