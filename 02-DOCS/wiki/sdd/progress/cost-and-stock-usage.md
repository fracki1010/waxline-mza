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

- Result: **not run**. The walk needs the backend, a seeded database, a signed-in session, and a real browser at 375px width. Not performed in this session.
- Screens to walk when it runs: vehicle types, product cost and yield, recipe editor, projection, margin on the sales and service screens.

## Decisions taken while implementing group C

- **Offline rule (AC12):** a sale with a service line, and a vehicle created with a chosen vehicle type, are refused offline with `OFFLINE_BLOCKED` and not queued. Appointments still queue. Product-only sales still queue as before. Confirm this reading before the manual check.
- **Projection:** an upcoming appointment that cannot be computed (for example a vehicle-unit recipe on a product without yield) is left out of the projection. Shortcut, to be flagged in a later change.
- **Margin percent:** rounded half-up to a whole number; `—` when the price is 0.
