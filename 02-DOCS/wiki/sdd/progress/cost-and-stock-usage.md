# Progress: cost-and-stock-usage

Plan: [../plans/cost-and-stock-usage.md](../plans/cost-and-stock-usage.md) · Spec: [../specs/cost-and-stock-usage.md](../specs/cost-and-stock-usage.md)

## Status by group

- Group A (T001–T008): committed as `70143d5`.
- Group B (T009–T016): committed as `d223ca7` (vehicle types, recipes, sale consumption, cancel restore).
- Group C (T017–T038): implemented. Automated tests green; manual 375px check not run (see below).

## Automated gate (2026-12-07)

- Backend: lint, typecheck, 283 tests green (including projection, margin, weight change, yield refusal).
- Frontend: lint, typecheck, 211 tests green (vehicle types, product cost, recipe editor, vehicle type selects, projection, margin, offline refusals).
- One backend run failed transiently on an unrelated product test and passed on the next full run; not reproduced.

## Manual check at 375px (T029)

- Result (2026-12-07): **run**, viewport 375×812 in the built-in browser. API and Vite dev server ran locally against the test database `waxline_e2e`, signed in as the local test account.
- Passed: vehicle types list, weight button and add form; services margin line ("sin costo") and recipe editor with add-line and save buttons; product cost ($900) and yield (4) saved, projection list; sales row margin "$2100 · 70 %" for a sale of $3000 with cost $900; customer vehicle form with the "Tipo de vehículo" select defaulting to "auto". No horizontal scroll on any of these screens.
- Not covered: recipe editor with a vehicle-unit line (only the default vehicle type exists); projection with upcoming appointments (the seeded appointment is already past); the new-sale form and the agenda form at 375px.
- Test data created in `waxline_e2e`: product "Cera e2e", customer "Cliente e2e" with one vehicle, and one sale.

## Decisions taken while implementing group C

- **Offline rule (AC12):** a sale with a service line, and a vehicle created with a chosen vehicle type, are refused offline with `OFFLINE_BLOCKED` and not queued. Appointments still queue. Product-only sales still queue as before. Confirmed by the owner on 2026-12-07.
- **Projection:** an upcoming appointment that cannot be computed (for example a vehicle-unit recipe on a product without yield) is left out of the projection. Shortcut, to be flagged in a later change.
- **Margin percent:** rounded half-up to a whole number; `—` when the price is 0.

## Manual check at 375px, completion (2026-12-17)

- Re-seeded `waxline_e2e` before the run, so the earlier test data (product "Cera e2e", customer "Cliente e2e") was removed and recreated for this check.
- Passed, no horizontal scroll: new sale form, new appointment form (vehicle type select shows "auto"), recipe editor with a vehicle-unit line (1 auto → 0.250 lata, cost $225).
- Passed: projection with an upcoming appointment (tomorrow 10:00, Lavado completo): "Actual: 10.000 lata · Proyectado: 9.750".
- Finding 1 (fixed): the selected service card in the appointment form overflowed its container (343 px in a 311 px container). The card had `content-box` sizing; it now has `box-border`. Re-measured at 375px: 311 px, no overflow.
- Finding 2 (fixed): a service with a cost but no price showed "sin costo" as its margin. The service detail now shows "sin precio" when the price is missing and the margin is null. Re-verified in the browser and covered by `ServiceMargin.test.tsx`.
- Not covered: changing a vehicle weight and then reading the projection in the browser (covered by the automated projection test).

## Closer gate (2026-12-19, T030)

- Backend: lint, typecheck and tests green (301/301).
- Frontend: lint and typecheck green; tests 239/239 on an isolated rerun. The first run failed with Vitest worker start timeouts under machine load (same pattern as WAX-1, not an app failure).
- Groups A, B and C are on `main`; no code changed for the closer.
