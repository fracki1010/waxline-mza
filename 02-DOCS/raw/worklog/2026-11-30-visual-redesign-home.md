# 2026-11-30 · Visual redesign: home screen

## What was done
- Picked the "Orden de trabajo" visual world on the impeccable decision page and built it on `feat/visual-redesign` (worktree `.worktrees/visual-redesign`).
- Shipped the current-order band on the agenda (`currentAppointment.ts`, tested; `DayView` marks the row).
- Documented the shipped design in `DESIGN.md` and `.impeccable/`.
- Used Stitch (user-scope plugins) for the home layout. Kept Stitch's structure, dropped its invented text ("LAVADERO CENTRAL", "Turno tarde"), and labelled the primary button "Nueva cita" to match the app's vocabulary.
- Home commit `2555720`: Spanish date above the greeting (capitalised in code, not CSS, so "de" stays lowercase), primary "Nueva cita" button.

## Verification
- Frontend: prettier, tsc, eslint, vitest 194/194 passed.
- Backend: `routes.test.ts` failed once in the full pre-commit run ("keeps the carried session when the sign-in fails", 401 vs 200), then passed 2/2 when run alone. Backend untouched; treated as flaky, not fixed. Needs a look if it recurs.
- Visual check at 375px: date, ticket stub, rows, red queue row and primary button render as intended.

## Not done
- Stitch design system (square corners, 700/800 weights) conflicts with DESIGN.md. Not decided.
- Typography (Roboto Flex) not decided.
- Finish review not run (needs authenticated captures).
- Nothing pushed. `feat/visual-redesign` stays local.
