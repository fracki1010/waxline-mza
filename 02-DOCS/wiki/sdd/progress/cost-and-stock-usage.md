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

- **Offline rule (AC12):** a sale with a service line, and a vehicle created with a chosen vehicle type, are refused offline with `OFFLINE_BLOCKED` and not queued. Appointments still queue. Product-only sales still queue as before. Confirm this reading before the manual check.
- **Projection:** an upcoming appointment that cannot be computed (for example a vehicle-unit recipe on a product without yield) is left out of the projection. Shortcut, to be flagged in a later change.
- **Margin percent:** rounded half-up to a whole number; `—` when the price is 0.
