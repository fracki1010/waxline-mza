---
type: spec
title: Spec — Job cost and stock consumption
description: WHAT and WHY for the cost of each job, the stock each job uses, and the vehicle-weight settings the owner configures in the app. Draft for owner review.
tags: [sdd, spec]
timestamp: 2026-12-07T00:00:00Z
topic: sdd
slug: cost-and-stock-usage
branch: main
status: approved
---

# Spec — Job cost and stock consumption

> Slug: `cost-and-stock-usage` · Status: approved by owner 2026-12-07 (A1–A4 and O1–O3 resolved; no code written yet) · Created: 2026-12-07
> Inherits: [constitution](../constitution.md) · Depends on: [sales-and-stock](sales-and-stock.md), [appointments](appointments.md)

## Problem & why
The car wash does not know how much a job costs, nor how much stock each job uses. Staff estimate it by hand, so the owner cannot see the real cost of a service or when a product is about to run out.

## Owner decisions so far
- Each service has a recipe: the products it uses and how much of each (owner, 2026-12-07).
- Stock is lowered from the recipe when a job is done, and the cost of a job comes from the same recipe (owner, 2026-12-07).
- Consumption can also be entered in vehicle units. Example: one shampoo covers 5 autos; 5 autos plus 1 camioneta; 1 auto plus 2 camionetas (owner, 2026-12-07).
- The equivalence between vehicle types (how many autos a camioneta is) is set by the owner **in the app**, not in code (owner, 2026-12-07).

## Goals
- Staff set, for each service, which products it uses and how much.
- The app shows the cost of each service, from the unit cost of its products.
- The app lowers stock for each job done, and shows the stock projected from upcoming appointments.
- The owner enters how many vehicles one product covers, by vehicle type, and the app converts that into quantities.
- Changing a vehicle weight in settings updates the calculations; nobody recalculates by hand.

## Non-goals / out of scope
- Purchases from suppliers, purchase prices history and stock counts (already out of scope in [sales-and-stock](sales-and-stock.md), A6).
- Payments, invoices and profit reports (A5 in sales-and-stock).
- Automatic reorder or alerts by e-mail.
- Per-customer cost pricing; prices stay as they are.

## Users & context
Signed-in staff. Any staff member can view costs and record jobs. Only the owner should change the vehicle weights, but there are no roles yet (same rule as [sales-and-stock](sales-and-stock.md)).

## The four ASDD questions
1. **What can the user do?** Set vehicle types and their weights; set each product's unit cost and yield; set a service's recipe, either in product units or in vehicle units; see cost per service and projected stock.
2. **What result do they get?** A cost per service in pesos, stock lowered when a job is done, and a projected stock level that updates when a weight or a recipe changes.
3. **What must it respect?** Stock never goes below zero (the same rule as products); money in whole pesos; cancelling a sale gives back the stock it consumed; past sales keep the cost they had when recorded.
4. **How does it prove it?** Acceptance criteria below, each with an automated test or a manual check.

## Behaviour

### Vehicle types and weights (settings)
- The app keeps a list of vehicle types. Each has a name and a weight, in autos.
- The default list has one type: **auto**, weight 1. The owner adds **camioneta** (or any other type) and sets its weight. The weight can be a decimal (for example 1.5), greater than 0, at most 10.
- Changing a weight changes every calculation that uses it, including projections. Past recorded sales do not change (see Sales below).
- A vehicle type cannot be deleted while a service recipe or a vehicle in the customer list uses it; it can be deactivated.

### Products: unit cost and yield
- A product keeps its existing fields (name, unit, price, quantity; see [sales-and-stock](sales-and-stock.md)).
- New fields:
  - **Unit cost** in pesos: what the car wash pays for one unit of the product. Required to show costs; without it the cost of a service that uses the product is shown as "sin costo".
  - **Yield in autos** (optional): how many autos one unit of the product covers, for example shampoo = 5. Needed only for entries in vehicle units.
- Changing the unit cost does not change costs already recorded on past jobs.

### Services: recipe
- A service has a recipe: a list of lines, each with a product and an amount per job, in the product's unit.
- A recipe line can be entered in two ways:
  1. **Direct**: the amount in product units (for example 0.1 litre per job).
  2. **By vehicle**: a combination of vehicle counts, for example "5 autos + 1 camioneta". The app converts it into autos using the weights, then divides by the product's yield (see Conversion below). The recipe keeps the vehicle counts and the weights are applied on read, so a weight change reaches the recipe (AC4). A sale takes a snapshot of the amount in product units when it is recorded.
- A product can appear once per recipe.
- The cost of a service is the sum over its recipe lines of: amount × unit cost of the product. A line with no unit cost makes the cost "sin costo", not zero.

### Conversion from vehicle units (assumption A1)
- Given a vehicle combination `{type: count}` and the weights `w(type)`:
  `auto_equivalents = Σ count(type) × w(type)`
- For a product with yield `Y` autos per unit: `units = auto_equivalents / Y`.
- Examples with the owner's numbers (camioneta = 2 autos, shampoo yield = 5):
  - 5 autos → 5 / 5 = 1 shampoo.
  - 5 autos + 1 camioneta → (5 + 2) / 5 = 1.4 shampoo.
  - 1 auto + 2 camionetas → (1 + 4) / 5 = 1 shampoo.
- The amount is computed on read and rounded to 3 decimals; shown with the product's unit.

### Job done: stock consumption
- When a sale line for a service is recorded (see [sales-and-stock](sales-and-stock.md)), the app lowers the stock of each product in the service's recipe by the recipe amount × the number of jobs.
- The same check as products applies: if any product would go below zero, the sale is refused with a clear message naming the product. Nothing is partially lowered.
- Cancelling the sale gives back the stock consumed by its service lines, in the same way it already gives back product lines.
- Stock quantities for products are stored as exact decimals (MongoDB `Decimal128`) with up to 3 decimals, so "1.4 shampoo" is represented exactly. Trade-off: the driver returns `Decimal128` values, which the API must convert to numbers for display; see O2.

### Cost of a sale
- The cost of a sale is the sum of its lines' costs at the unit cost in force when the sale was recorded. It is stored with the sale, so later changes do not change it.
- Margin = price − cost is shown per sale and per service. No profit report is in scope.
- Who sees it: every signed-in staff member (owner decision, 2026-12-07). Owner-only visibility needs roles and is out of scope.
- Format: margin in pesos and as a percentage of the price (owner decision, 2026-12-07). Percentage = margin ÷ price × 100, rounded half-up to a whole number (suposición tomada). If the price is 0, the percentage shows "—".
- Per sale: margin = sale total − stored sale cost (the snapshot from the sale).
- Per service: margin = current service price − current recipe cost (suposición tomada: no stored cost exists on the service; basis: the service screen shows today's situation).
- If any cost is unknown (`costKnown: false`), the margin shows "sin costo", never a number.

### Projected stock (assumption A2)
- The app shows, per product, the stock now and the stock projected after the upcoming appointments (appointments not yet done or cancelled).
- Each upcoming appointment counts the recipe of its service, using the vehicle type of its vehicle when the recipe is in vehicle units, and the default weight 1 otherwise.
- The projection is read-only; it does not lower stock until the job is done.
- The projection updates as soon as a weight, a recipe or an appointment changes.

## Offline
- Every new write (sales with consumption, service recipes, vehicle types and weights, product unit cost and yield, vehicle type on vehicles and appointments) is refused without connection with the `OFFLINE_BLOCKED` message, the same as sales and product changes today (owner decision, 2026-12-07). They are not queued.
- Appointments keep their current behaviour (queued through the outbox); this spec does not change it.
- Reads show the last loaded data and say so when offline; nothing is computed from stale data for a write.

## Acceptance criteria
1. A new install has one vehicle type, auto, weight 1. [Test: settings read on empty database.]
2. Adding camioneta with weight 2 is accepted; weight 0, negative or above 10 is refused. [Test on the vehicle-type endpoint.]
3. Entering "5 autos + 1 camioneta" on a shampoo with yield 5 and camioneta weight 2 stores a recipe amount of 1.4. [Unit test on the conversion.]
4. Changing camioneta weight from 2 to 3 changes the stored recipe amount of that service to 1.6 on the next read, if the recipe was entered in vehicle units. [Unit test.]
5. A service with a product that has no unit cost shows "sin costo", not 0. [Test on cost calculation.]
6. Recording a sale of a service lowers each recipe product's stock. [Test on the sales route.]
7. If one recipe product has not enough stock, the sale is refused and no stock changes. [Test: atomic refusal.]
8. Cancelling that sale restores the stock consumed. [Test on the cancel route.]
9. Changing a unit cost does not change the cost stored on an earlier sale. [Test.]
10. The projection lists the stock after upcoming appointments and updates after a weight change. [Test plus manual check at 375px width.]
11. Every signed-in staff member sees the margin in pesos and as a whole-number percentage, per sale and per service; a sale or service with unknown cost shows "sin costo" instead of a margin. [Integration test with a staff session, plus a sale with a product that has no unit cost.]
12. Offline, every new write is refused with `OFFLINE_BLOCKED` and nothing is queued; the appointment queue behaves as before. [Frontend test with the connection off for each new write screen.]

## Assumptions to confirm
- **A1** Decided (2026-12-07, owner delegated the answer): the conversion divides auto-equivalents by yield (formula above). The camioneta weight is set in the app, so the example value 2 is not fixed.
- **A2** Corrected 2026-12-07 after reading the code: appointments store `plate` and `model` as free text and have no vehicle type or vehicle id. The projection therefore needs a vehicle type on each appointment. Confirmed by owner 2026-12-07: the appointment form asks for it (default auto), and the appointment copies it from the vehicle when one is chosen. Detailed in the plan.
- **A3** Vehicle weights are changed only by the owner, but any signed-in staff member can technically change them until roles exist.
- **A4** Cancelling a sale restores stock for service lines too, not only product lines. Current code (verified in `backend/src/routes/sales.ts`) restores product lines only; this is a change.

## Open points (owner decides)
- **O1** Should a recipe line be allowed to be entered in both ways at once (for example, a base amount plus a per-camioneta extra)? Proposed answer: no; one way per line.
- **O2** Decided (2026-12-07, owner: "como hacen las demás empresas"): product quantities are exact decimals with a fixed precision per unit (up to 3 decimals), not floats. This is how inventory systems such as SAP, Odoo and NetSuite store quantities. The same never-below-zero rule applies. Changes [sales-and-stock](sales-and-stock.md) (quantity is no longer integer-only).
- **O3** Should the vehicle-unit entry also be allowed on products without a yield? Proposed answer: no; the yield is required for that entry only.

## Dependencies on existing code
- `backend/src/models/product.ts` — `adjust` with a conditional `$inc`; quantity is integer-only today (O2).
- `backend/src/models/service.ts` — no recipe or cost fields yet.
- `backend/src/routes/sales.ts` — creates sale lines and calls `adjust`; cancel restores product lines only (A4).
- `backend/src/models/sale.ts` — the cost must be stored per line when the sale is created.
- Appointments model — link to vehicle to be checked (A2).

## Next step
Owner reviews this spec, answers A1–A4 and O1–O3, and says whether the change may go to the plan phase. Nothing is implemented before that.

## Clarifications
- 2026-12-07 — Margin visibility → every signed-in staff member → no roles exist yet; owner-only needs roles (out of scope). Owner decided.
- 2026-12-07 — Per-service margin basis → current price − current recipe cost → no stored cost on services; suposición tomada, to be vetoed at approval.
- 2026-12-07 — Margin format → pesos and percentage of the price → comparable across services of different prices. Owner decided. Percentage rounding and zero price are suposiciones tomadas.
- 2026-12-07 — Offline behaviour of new writes → refused with OFFLINE_BLOCKED, not queued → sales and products already block offline, and consumption and cost need current server stock and prices. Owner decided. Analysis finding 2 closed in the spec; tasks must carry the rule.
