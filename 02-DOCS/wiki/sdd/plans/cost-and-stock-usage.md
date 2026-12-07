---
type: plan
title: Plan — Job cost and stock consumption
description: The structure-level implementation plan for job cost, stock consumption and vehicle-weight settings — contracts, shapes, flows.
tags: [sdd, plan]
timestamp: 2026-12-07T00:00:00Z
topic: sdd
slug: cost-and-stock-usage
status: approved
---

# Plan — Job cost and stock consumption

> Spec: [../specs/cost-and-stock-usage.md](../specs/cost-and-stock-usage.md) · Constitution: [../constitution.md](../constitution.md) · Status: approved by owner 2026-12-07 (D1–D5 resolved)
> Last updated: 2026-12-07

## 0. Global Constraints

- **Money:** whole pesos (integer) for prices, unit costs, line totals and sale costs. Quantities are exact decimals with up to 3 decimals (MongoDB `Decimal128`).
- **Decimal on the wire:** the API sends product quantities and recipe amounts as strings (for example `"1.400"`), never as JS numbers and never as `{ "$numberDecimal": ... }`.
- **Vehicle weights:** decimal, greater than 0 and at most 10. Default type `auto`, weight `1`, always present.
- **Stock rule:** a quantity never goes below zero; a refused sale changes no stock.
- **Snapshots:** a sale stores the consumed amount per product and the unit cost per line at the time it is recorded. Cancel and cost read from the snapshot, never from the current recipe or current costs.
- **Error envelope:** `{ "error": { "code", "message" } }`. New codes: `VEHICLE_TYPE_IN_USE`, `INVALID_WEIGHT`, `INSUFFICIENT_STOCK` (already exists, reused).
- **Auth:** every new route behind the existing staff session middleware; input validated at the route boundary.
- **Tests:** Vitest; new logic ships with a test; changed code line coverage ≥ 70%.
- **Commits:** Conventional Commits, no AI attribution lines.

## 1. Context & constraints

- Acceptance criteria that shape the design: spec §Acceptance #3 (conversion), #4 (weight change reaches recipes), #6–#8 (consumption, atomic refusal, cancel restore), #9 (cost snapshot), #10 (projection).
- Decisions already taken by the owner: spec §Owner decisions; conversion formula (A1); decimal quantities like SAP/Odoo/NetSuite (O2).
- Constitution in play: §1 stack canon (Express + MongoDB, React + Vite, TanStack Query for server data); §3 layout; §5 validation at the boundary and no raw user objects in Mongo queries.
- Existing code this design depends on (verified 2026-12-07):
  - `backend/src/models/product.ts` — `adjust` uses a conditional `$inc` on an integer `quantity`; the delta is validated as an integer in `backend/src/routes/products.ts`.
  - `backend/src/routes/sales.ts` — creates lines, calls `adjust` per product line, compensates on failure, and restores product lines on cancel (line ~232). It does **not** restore service consumption (no such thing exists yet).
  - `backend/src/models/appointment.ts` — stores `plate` and `model` as text, `serviceId`, `employeeId`. No vehicle type, no vehicle id.
  - `backend/src/models/service.ts` — no recipe or cost fields.
- Out of scope (must NOT creep in): supplier purchases, stock counts, payments, profit reports, reorder alerts, per-customer pricing, roles.

## 2. Architecture

```text
 [ Settings screen ] --HTTP--> [ vehicleTypes route ] ----------> [ vehicleTypes store ]
 [ Product form    ] --HTTP--> [ products route      ] --adjust--> [ products store (Decimal128) ]
 [ Service recipe  ] --HTTP--> [ services route      ] ----------> [ services store (recipe) ]
 [ Sales route     ] ------------> [ consumption engine ] ---reads--> recipe + weights + yields
        |                              |
        |                              +--adjust (compensating)--> [ products store ]
        |                              |
        +--snapshot lines------------> [ sales store ]
 [ Projection route ] --> [ consumption engine (pure read) ] --> appointments + services
```

- **Consumption engine** (internal) — pure functions: `autoEquivalents(counts, weights)`, `unitsFor(autoEq, yield)`, `recipeAmount(recipe, weights, products)`, `saleConsumption(sale lines)`. No I/O. This is where the spec's formula lives, so it is unit-tested without a database.
- **Vehicle types route** (internal) — list, add, change weight, deactivate. Refuses deletion while in use.
- **Products route** (internal, existing) — gains `unitCost`, `yieldAutos`; quantity moves to `Decimal128`.
- **Services route** (internal, existing) — gains the recipe and returns computed `cost` per service.
- **Sales route** (internal, existing) — computes and snapshots consumption and line costs; compensates on refusal; cancel restores the snapshot.
- **Projection route** (internal) — read-only; sums upcoming appointments' recipes per product.
- **Store** (external, MongoDB) — the only persistence.

**Top architectural decision:** the consumption is computed on the server at the moment of the sale and stored in the sale as a snapshot. The client never converts units and never decides an amount. Reason: spec AC4 and AC8 require that a weight change never changes what a past sale consumed, and that cancel gives back exactly what was taken. A client-side calculation would drift from the server when the outbox replays an offline sale. Alternative considered: recompute consumption from the current recipe at cancel. Rejected: after a weight change the restored stock would not match what was consumed.

## 3. Interfaces & contracts

```text
consumption.autoEquivalents(counts: Record<TypeId, number>, weights: Record<TypeId, Decimal>) -> Decimal | UnknownType
  - invariant: pure; result = Σ count × weight, exact decimal arithmetic
  - precondition: every key in counts exists in weights; counts are integers ≥ 0

consumption.unitsFor(autoEq: Decimal, yieldAutos: Decimal) -> Decimal | NoYield
  - precondition: yieldAutos > 0
  - postcondition: rounded half-up to 3 decimals

recipe.amountFor(line: RecipeLine, weights, products) -> Decimal | NoYield | UnknownType
  - RecipeLine = { productId, mode: "direct", amount } | { productId, mode: "vehicles", counts }
  - direct: amount ≥ 0, 3 decimals max
  - vehicles: amount = unitsFor(autoEquivalents(counts, weights), product.yieldAutos)

sales.create(input: SaleInput, now) -> Sale | VALIDATION_ERROR | NOT_FOUND | INACTIVE_PRODUCT | INSUFFICIENT_STOCK
  - invariant: all product decrements are applied or none; on failure every applied decrement is reversed
  - invariant: each service line stores consumption[] = [{ productId, amount }] and lineCost
  - postcondition: sale.total = Σ lineTotal; sale.cost = Σ lineCost (null-safe: a line with no unit cost sets costKnown=false)

sales.cancel(id, by, now) -> Sale | ALREADY_CANCELLED | NOT_FOUND
  - invariant: status change happens once (conditional update, as today)
  - postcondition: stock increased by the sum of the stored snapshot (product lines and service consumption)

vehicleTypes.setWeight(id, weight: Decimal) -> VehicleType | INVALID_WEIGHT | NOT_FOUND
  - invariant: changes only future reads of recipes and projections; never edits a sale

projection.upcoming(now) -> Array<{ productId, currentQty, projectedQty }>
  - invariant: read-only; counts appointments with status active and start ≥ now
  - each appointment uses its vehicleTypeId (default auto)
```

## 4. Data model & flow

**Entities**

- **VehicleType** — `name`, `weight` (Decimal128), `active`, audit fields. Seeded with `auto` / `1` on first start.
- **Product** — existing fields, plus `unitCost` (integer pesos, optional), `yieldAutos` (Decimal128, optional). `quantity` becomes `Decimal128`, ≥ 0.
- **Service** — existing fields, plus `recipe: RecipeLine[]` (default `[]`).
- **Vehicle** — existing fields (`customerId`, `plate`, `model`), plus `vehicleTypeId` (default `auto`).
- **Appointment** — existing fields, plus `vehicleTypeId` (default `auto`), copied from the chosen vehicle or chosen in the form.
- **Sale** — existing fields; each service line gains `consumption[]` (`{ productId, amount }`) and `lineCost` (integer or null); the sale gains `cost` and `costKnown`.

**Primary flow** (sale with one service and one product, spec AC6–AC8)

1. Sales route validates the body and loads the service, its recipe, the vehicle's type, and the weights.
2. Consumption engine computes `amount` per recipe line from the vehicle type weight and product yield.
3. Route checks product `active` and unit costs; computes `lineCost`.
4. For each product with a consumption, route runs the conditional decrement. If any fails, reverse the decrements already applied and return `INSUFFICIENT_STOCK` naming the product.
5. Route stores the sale with the snapshot. Response returns the sale with `total`, `cost`, `costKnown`.

**Cancel flow:** conditional status update (once) → increment every product in the snapshot (product lines and service consumption). If the increment fails midway, the sale stays cancelled and the failure is logged with the sale id so it can be reconciled; this is the one non-atomic point and it is listed in §7.

**Consistency boundaries:** stock decrements are atomic per product, and the sale is all-or-nothing through compensation. Recipes, weights and costs are read-then-use; they are eventually consistent with a sale that is already recorded (by design: the snapshot).

**Migration impact (required, not optional):**
- `products.quantity` changes from integer to `Decimal128`. No production data exists (D5), so the one-off conversion script only runs on development databases; it is idempotent (skips values already `Decimal128`).
- New fields are optional or defaulted on read; no backfill needed for `vehicleTypeId` beyond the default `auto`.
- `vehicle_types` collection is created with the `auto` row on first start.

## 5. Testing strategy

| Acceptance criterion (spec) | Level | Asserts | Fakes / mocks |
| --- | --- | --- | --- |
| #1 default auto weight 1 | integration | empty database returns one `auto` type with weight 1 | none (real Mongo test DB) |
| #2 weight validation | unit + contract | 0, negative, >10 refused with `INVALID_WEIGHT`; 1.5 accepted | none |
| #3 "5 autos + 1 camioneta" on shampoo yield 5, weight 2 → 1.4 | unit | `unitsFor(7, 5) = 1.4`; rounding to 3 decimals | none (pure function) |
| #4 weight 2 → 3 changes recipe amount on read | unit + integration | recipe amount goes 1.4 → 1.6 for 5 autos + 1 camioneta | none |
| #5 no unit cost → "sin costo" | unit | `costKnown = false`, not 0 | none |
| #6 sale lowers stock of each recipe product | integration | stock before/after equals snapshot | none |
| #7 insufficient stock refuses, nothing changes | integration | forced second-product failure reverses the first decrement | a product forced to fail via stock = 0 |
| #8 cancel restores consumption | integration | stock after cancel equals stock before sale | none |
| #9 unit cost change keeps old sale cost | integration | stored `lineCost` unchanged after product cost edit | none |
| #10 projection after appointments and weight change | integration + manual | projected numbers match; updates after weight change | fixed clock for `now` |

- Decimal serialization has its own test: the API returns quantities as strings and never as `$numberDecimal` objects.
- The e2e line: one manual check at 375px for the projection screen and the settings screen. No automated e2e in this change; the project has no e2e runner wired for these screens yet.
- Real dependencies: MongoDB for every integration test, because `Decimal128` arithmetic and conditional `$inc` are database behaviour, not JS behaviour.

## 6. Sequencing & dependencies

1. **Decimal quantity migration** (script + `Decimal128` in `product.ts` and products route) — depends on: none — serial, first, because everything else reads quantities.
2. **Consumption engine** (pure functions + unit tests for #2, #3) — depends on: none — parallelizable with #1.
3. **Vehicle types** (model, route, seed `auto`, `setWeight`, deletion guard) — depends on: none — parallelizable with #1 and #2.
4. **Products: `unitCost`, `yieldAutos`** (model, route validation, form fields) — depends on: #1 — parallelizable with #3.
5. **Vehicles and appointments get `vehicleTypeId`** (model defaults, forms, copy from vehicle) — depends on: #3 — parallelizable with #4.
6. **Service recipe + computed cost** (model, route validation, `cost` in responses) — depends on: #2, #4 — serial after both.
7. **Sales: consumption snapshot, line cost, compensation** — depends on: #2, #3, #6 — serial, the riskiest backend step.
8. **Cancel restores snapshot** — depends on: #7 — serial.
9. **Projection route** — depends on: #5, #6 — parallelizable with #8.
10. **Frontend: settings (vehicle types), product cost fields, recipe editor, projection view** — depends on: #3, #4, #6, #9 — the four screens are parallelizable with each other once their APIs exist.

- Parallel candidates (disjoint files): #2 and #3; #4 and #5; #8 and #9; the four frontend screens in #10.
- Hard ordering: #1 before anything that reads quantity; #7 before #8 (cancel must match what sales write).

## 7. Risks & open decisions

**Risks** (ranked)

| Risk | Trigger | Impact | Mitigation / spike to retire it |
| --- | --- | --- | --- |
| `Decimal128` leaks to JSON as an object | Express `res.json` on a raw document | Frontend shows garbage or NaN | Route mapper converts to string; test in §5 |
| Migration of `quantity` on a development database with old data | Dev data created before the change | Stock wrong if the script stops halfway | Idempotent script; run it once on each dev database and check counts |
| Cancel is not atomic across products | Crash between increments | Stock lower than it should be | Log the sale id; reconciliation note; spike: check whether a Mongo transaction is available on Atlas tier |
| Appointments booked without a vehicle type | Staff keeps default `auto` on a camioneta | Projection too low for vehicles | Form asks for the type; default only when no vehicle is chosen; show the type in the list |
| Offline sale replayed from outbox after a weight change | Outbox replays later | Consumption uses the weight at replay time | Server computes at replay; the snapshot then records the weight in force at replay. Accepted; add a note in the sale |
| Recipe changed after sales | Owner edits a recipe | Past sales must not change | Snapshot in the sale (§2) |

**Open decisions** (proposed answers, owner to confirm)

- **D1 (spec O1)** — one way per recipe line: direct or vehicles. Closes when the owner confirms.
- **D2 (spec O3)** — yield is required only for vehicle-unit entry; direct entry works without it. Closes when the owner confirms.
- **D1 (spec O1)** — confirmed by owner 2026-12-07: one way per recipe line (direct or vehicles).
- **D2 (spec O3)** — confirmed by owner 2026-12-07: yield is required only for vehicle-unit entry.
- **D3 (spec A2)** — confirmed by owner 2026-12-07: appointments get `vehicleTypeId`, default `auto`, copied from the vehicle.
- **D4 (spec A4)** — confirmed by owner 2026-12-07: cancel restores service consumption too.
- **D5** — resolved 2026-12-07: no production product data exists. The `quantity` change is a plain schema change; no backup step is required.

Significant decisions (§2 top architectural decision) go to `02-DOCS/wiki/sdd/decisions.md` once the owner approves the plan.
