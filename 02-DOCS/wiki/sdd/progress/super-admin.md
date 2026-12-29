---
type: progress
title: "Progress: super-admin"
timestamp: 2026-12-22T23:00:00Z
---

# Progress: super-admin

Plan: [../plans/super-admin.md](../plans/super-admin.md) · Spec: [../specs/super-admin.md](../specs/super-admin.md)

## T001 to T005 (2026-12-22)

- status: built, reviewed and green. Not committed, not deployed. Accepted by the owner (see the decision queue).
- T001: 20 test files share `signedInApp` in `backend/test/helpers.ts`; 315 tests before and after.
- T002: control database models `company` and `admin`, their unique indexes, `CONTROL_DB_NAME`. Red 22 (with T003), then green.
- T003: staff `authVersion`, `disabledAt`, `setPassword`, `disable`, `enable`, `findForGate`.
- T004: sessions and lockout generic by subject, key and collection; `withHashSlot` limits the process to 4 password checks at once. Red 18, then green. The stored shape of staff sessions did not change.
- T005: `company-registry.ts`; every route reads `res.locals.services`. Red 5, then green. `grep -rn "app.locals.services" backend/src` finds nothing. Still bound to the single current database.
- risk: tier 2 (`routes/auth.ts`), three fresh reviewers (correctness, security, tests), one round. No blocker.
- review, fixed test-first: system database names refused; session subjects may not use the session's own field names; route test for a disabled account; mocks restored after each test; the 38-character limit and simultaneous creation covered.
- review, rejected with evidence: "both spellings of the accented name are the same bytes". They were not; they are now written as escapes so the difference is visible.
- review, left as is: the per-request binding also runs for sign-out and unknown paths, so those answer 500 when the database is unavailable. T006 moves the binding.
- controls: lint, typecheck and build clean; backend 350/350 in 35 files; `npm audit --omit=dev` 0 vulnerabilities; traceability to plan rows T001 to T005.
- not run: frontend unit tests (no frontend change); no check against production.

### End-to-end run

- Final code: first run 18/19, second run 19/19.
- The first run after starting the API is flaky, and was before this work: the API built from `a786e98` gave 17/19, 19/19, 19/19 on the same machine; the new one 17/19, 19/19, 19/19 before the review fixes.
- Cause, read from the failed run's trace: `POST /api/auth/sign-in` answered 429. Playwright starts 7 workers here and the API checks at most 4 passwords at once. Not fixed.

## T006 (2026-12-22)

- status: built, reviewed and green. Not committed, not deployed. Accepted by the owner (see the decision queue).
- what: staff sign in with `companyCode`; the gate resolves session, company and account and binds that company's services; sessions and failed attempts live in the control database (`staffSessions`, `staffAttempts`); `server.ts` starts on the control database; `app.locals` holds no data access.
- red: 61 failing after renaming the `createApp` dependency only (before that the tests could not start). Then green.
- risk: tier 2 (`routes/auth.ts`), three fresh reviewers, one round, no blocker. No second review of the small fixes made after it.
- review, fixed: a company can no longer be registered on the control database (red, then green); tests added for the cookie on 409, 401 before 403 and 409, an empty company header, sign-in after a password reset, a very long code.
- review, left as is: an existing company whose database is down answers 500 at sign-in, while an unknown code answers 401. A generic 401 would tell people their correct password is wrong, and the plan treats the code as an identifier, not a secret.
- review, left as is: a suspended company whose database is down answers 500, not 403. The approved order checks the account first, and that needs the database.
- rules broken on purpose in a temporary copy: 11 valid changes. Two were missed at first and are now caught. One, letting a disabled account through the gate, is still missed by the gate tests: disabling also raises the version, which already refuses the session.
- controls: lint, typecheck and build clean; backend 391/391 in 37 files; coverage 88.21 % statements; audit 0 vulnerabilities.
- real server: started locally on disposable databases; sign-in with the code 200, `/me` and `/services` answer, another company header 409, unknown code 401.
- not run: frontend tests and e2e. The app cannot sign in against this API until T008, and the e2e seed changes in T012.
- effect on the move: sessions open today are not carried over. Everyone signs in again, with the company code.

## T007 (2026-12-22)

- status: built, reviewed and green. Not committed, not deployed. Tests only, no source change.
- what: `backend/test/isolation.test.ts` loads two companies and runs one case for each of the 24 operational routes, once with each company acting. The other company's database (documents and indexes) must be identical after every request. Routes are read from the router, so a new one without a case fails.
- red on purpose, in a temporary copy: each of the 8 route groups pointed at the other company; an extra route and an extra router; the first company served to everybody; a router mounted outside the gate; the gate removed. All caught.
- review: three fresh reviewers (correctness, security, tests), one round, no blocker, no way found for one company to read or change another. Fixed: both directions, a 401 per route without a session, an allowlist of what sits outside the gate, indexes in the comparison, no third database written. No second review of these fixes.
- the check that `app.locals` exposes no company services is in `smoke.test.ts` and `company-registry.test.ts`.
- found, not changed: `POST /api/sales` stores any well-formed `appointmentId` without checking that it exists. It was so before this work. Nothing of another company is read or returned.

## T008 (2026-12-22)

- status: built, reviewed and green. Not committed, not deployed. Accepted by the owner (see the decision queue).
- what: "Código de empresa" is the first field of the sign-in screen. The last code that worked is kept in local storage (`companyCode.ts`), survives sign-out and can be changed. The session holds the company. `CACHE_BUSTER` went to 2 because the cached session changed shape.
- red: 51 failing, then green.
- risk: tier 2 (sign-in), three fresh reviewers, one round, no blocker and nothing to fix in the source. One test made stricter.
- seen in the browser at 375x812 against a local API with disposable data: a wrong code keeps the code and the username and focuses the password; " PRUEBA " signs in; the code is filled in after sign-out and after a reload; only the code is stored.
- review, left as is: until T010 a suspended company sees the generic error; the code is saved only at sign-in.
- left for T009: the cached data carries no company yet.
- not run: e2e. The browser tests and their seed do not use the company code until T012, so they cannot pass before it.

## T009 (2026-12-22)

- status: built, reviewed and green. Not committed, not deployed. Accepted by the owner (see the decision queue).
- what: every request except sign-in and session says which company it is for (`X-Company-Id`). Each queued change carries its company; only the signed-in company's changes are listed, counted and sent. Cached data is dropped when the company changes. A mismatch re-reads the session. A suspended company or a mismatch leaves the change pending.
- red: 22 failing, then green; 5 more failing before the review fixes, then green.
- risk: tier 2 (`RequireStaff.tsx`; the plan forecast tier 1), three fresh reviewers, one round, no blocker.
- fixed after the review: repeated mismatches could keep restarting a slow session read; a mismatch met only by the queue now re-reads the session too; cached data of a company other than the last one that signed in here is discarded at start-up. Missing tests added. The fixes had no second review.
- controls: lint, typecheck and build clean, 307/307 tests, 89.37 % statements, 0 known vulnerabilities. No backend change.
- seen in the browser at 375x812 with two disposable companies: a change queued by the first is not listed or sent under the second and goes out when the first returns; a session changed underneath moves the app to the new company without looping, from a screen and from the queue; the first company's saved data is not shown on reload under the second.
- known limits: changes queued before this version have no company, so they are kept but never shown or sent (the plan empties the queues before the move). A change being saved at the moment the session turns out to belong to another company is refused, not queued.
- not run: e2e (until T012), a real phone.

## T010 (2026-12-23)

- status: complete, accepted by the owner on 2026-12-23. Not committed, not deployed.
- what: when the company is suspended, staff see "Acceso suspendido" with "Salir", at sign-in (only with the correct password) and in mid-session. Company data leaves the screen and the cache, queued changes stay. The screen stays while offline and the app returns by itself when the company is reactivated.
- red: 15 of 17 failing, then green.
- risk: tier 2 (sign-in), three fresh reviewers, one round, no blocker.
- fixed after the review: a session answer arriving after sign-out could leave a suspension mark that a later offline moment would show in an active company. Tests stricter about repeated requests and the queue. The fixes had no second review.
- controls: lint, typecheck and build clean, 331/331 tests, 89.68 % statements. No backend change, no dependency change.
- seen in the browser at 375x812 with a disposable company: mid-session, offline, sign-out, sign-in while suspended, wrong password (generic message), reload, reactivation, and the queued change sent after it. White on the button and the body text pass contrast by a wide margin.
- known limits: on reopening the app, saved data can show until the first answer, and stays visible while offline. A change being saved at the moment of the suspension is refused, not queued.
- not run: e2e (until T012), a real phone, a screen reader.

## T011 (2026-12-23)

- status: complete. Not committed, not deployed.
- what: the staff list says who is active. The appointment form offers active people, plus the one the edited appointment already has. Old appointments keep the names of disabled people. An entry without the field (older API, saved cache) reads as active.
- red: 2 backend and 2 frontend tests failing on their assertions, then green.
- risk: tier 1, one fresh reviewer, one round, nothing to fix.
- controls: lint, typecheck and build clean; backend 467/467, frontend 335/335. `npm audit`: new advisories in development tools only (`cross-spawn` critical on Windows, `minimatch` low), 0 in production dependencies. Not updated here.
- seen in the browser at 375x812 with a disposable company: name kept in the agenda and in the order, not offered in a new appointment, kept and saved when editing. Disabled while chosen in an open new appointment: the field empties and the form is not sent.
- known limit: the server still accepts a disabled person for an appointment, for example one queued offline before the change.
- not run: e2e (until T012).

## T012 (2026-12-23)

- status: built, reviewed and green. Not committed, not deployed. Accepted by the owner on 2026-12-23.
- what: the e2e seed creates two companies (`e2e-uno`, `e2e-dos`, same username and password, other data) and the control database. The eight specs share one sign-in that types the code. New `companies.spec.ts`: a change queued by one company is neither shown nor sent in the other on the same phone, cached products of the first are not shown in the second, the code is remembered.
- evidence: 20/20 e2e (19 existing and the new one), three runs in a row; the new one 8 times in parallel. Four deliberate breakages in a temporary copy (queue not filtered, sent without the company header, cache never cleared, code only in memory) each make it fail.
- found by running it: 8 parallel sign-ins exceed the API's cap of 4, so Playwright runs 4 workers; the projection note depends on the hour, so its test accepts one or two appointments.
- risk: tier 2 (a credentials file), three fresh reviewers, one round, no blocker.
- fixed after the review: the seed refuses any URI that is not a local database ending in `_e2e`; the new test missed cached data and a code kept only in memory. The fixes had no second review.
- controls: lint, typecheck, build clean; frontend 335/335. Backend not rerun (no change since 467/467).
- app bug found, not fixed: signing out offline does not last. `/me` is read again on reconnect while the server session is still valid, and the person is signed in again. The same code is in the deployed version. Because of it, the new test signs out online.

## T013 (2026-12-23)

- status: built, reviewed and green. Not committed, not deployed, not run against production.
- what: `npm run register-company -- <code> "<name>"` registers the database named in `MONGODB_URI` as an active company. It only reads that database; the single company record goes to the control database. Prints counts per collection before and after.
- red: 8 of 8 failing on their assertions, then green; the test added after the review was red first too.
- refuses: the control database, a database without staff (a mistyped name opens as an empty one), an invalid code or name, and any second run.
- risk: tier 1, one fresh reviewer, one round, no blocker.
- fixed after the review: a connection lost after registering no longer reads as a failed registration; the duplicate message says "database", not `dbName`. The fixes had no second review.
- controls: lint, typecheck and build clean, backend 476/476, 0 known vulnerabilities in production dependencies. Three deliberate breakages (writing to the database, no staff check, no control check) each fail a test. Traces to AC12.
- tried by hand on a disposable local database, since removed: success and every refusal.
- for the runbook (T027): run it with the same `CONTROL_DB_NAME` as the API, or the company lands in another control database (the output prints which one). There is no command to undo it or change the code. Equal counts are only expected while nobody is using the app.
- not run: e2e (no change in the API or the front end), the rehearsal on a copy of production (T029).

## T014 (2026-12-23)

- status: built, reviewed and green. Not committed, not deployed, not run against production.
- what: `npm --prefix backend run create-admin -- <username> "<displayName>"` asks for the password twice without showing it and stores a super admin in the control database. It replaces `create-staff`, which is gone.
- red: 14 failing against a stub (the index one on a missing collection, the rest on their assertions), then green; the failure message was changed red first too.
- refuses: a password under 10 characters, a repeated username in any spelling, passwords that do not match, input that is not a terminal, an invalid `CONTROL_DB_NAME`.
- also fixed: the prompt inherited from `create-staff` erased its own "Password:" label. An unknown error no longer claims that the account was not created.
- risk: tier 1, one fresh reviewer, one round, no blocker and no should-fix; three nits left as they are.
- controls: lint, typecheck and build clean, backend 477/477, 0 known vulnerabilities in production dependencies. Three deliberate breakages (no unique index, no minimum length, hashing the raw password) each fail a test. Prepares AC11, which T015 proves.
- tried by hand in a pseudo terminal on a disposable local database, since removed: success, every refusal, Ctrl-C and an unreachable server; no password or connection string in the output. The prompt has no automated test.
- for the runbook (T027): same `CONTROL_DB_NAME` as the API. There is no command to change a super admin password or remove an account. Until T017 and T019 there is no supported way to add staff from this working copy.
- not run: e2e (no change in the API or the front end).

## T015 (2026-12-23)

- status: built, reviewed and green. Not committed, not deployed. Tier 2: accepted by the owner on 2026-12-23.
- what: `POST /api/admin/auth/sign-in`, `POST /api/admin/auth/sign-out`, `GET /api/admin/auth/me` and the gate in front of the rest of `/api/admin`. Sessions and attempts live in `adminSessions` and `adminAttempts`. Same rules as staff: 14 days since last use, 5 failures in 15 minutes, 4 simultaneous hashes shared with staff.
- red: 20 of 28 failing before the code (the other 8 hold with no panel routes too), then green. The sign-out change after the review was red first (2 failing).
- one cookie, two identities: signing in as either ends the other's session. A refusal or a sign-out on one side leaves a live session of the other side alone; without this, an open staff tab would sign the super admin out.
- an unknown address under `/api/admin` ends in 404 inside the panel and never reaches the staff routes.
- moved: the username and password checks of staff sign-in to `services/credentials.ts`, shared by both.
- risk: tier 2, three refuters, then one reviewer over the fixes. No blocker. Fixed: a retried offline staff sign-out ended the super admin session; missing tests (lock on an unknown username, disabled account without a version change, routes inside the panel, expired and junk cookies).
- known limits, not changed: someone who knows the username can keep the super admin out with 5 failures every 15 minutes (accepted in the plan's risk table); many sign-ins at once make everyone wait, as today for staff; there is no limit per IP address.
- controls: lint, typecheck and build clean, backend 509/509, e2e 21/21, 0 known vulnerabilities in production dependencies. Seven deliberate breakages each fail a test. Traces to AC11 and to AC2, AC3 and AC4 for sign-in and `/me`; T020 covers every route.
- not run: the panel in a browser (it has no screens until T022).

## T016 (2026-12-23)

- status: built, reviewed and green. Not committed, not deployed.
- what: `models/activity.ts` writes each administration action before it runs and settles it afterwards; `GET /api/admin/activity?before=` answers `{ entries, next }`, 50 per page, newest first, behind the super admin gate. Nothing calls `record` yet: T017 to T019 do.
- red: 16 failing against a stub, then green. One case was dropped: Express reads `before[$ne]` as another parameter, so it never reaches the query.
- unconfirmed means that the action broke halfway or its final mark failed. An action still running shows as unconfirmed for a moment.
- risk: tier 1, one fresh reviewer, one round, no blocker and no should-fix. The plan's signature now matches the code.
- controls: lint, typecheck and build clean, backend 527/527, 0 known vulnerabilities in production dependencies. Four deliberate breakages each fail a test. Prepares AC10, which T017 to T019 complete.
- for T018: an entry holds one company name, so a rename has to choose the old or the new one.
- not run: e2e (no change in the staff routes or the front end).

## T017 (2026-12-23)

- status: built, reviewed and green. Not committed, not deployed.
- what: `POST /api/admin/companies` creates a company with its first staff account (`routes/admin-companies.ts`, `services/company-creation.ts`). 201 when created, 200 with the same company when the same `requestId` is repeated, 409 `CODE_TAKEN` or `NAME_TAKEN`, 500 `CREATION_FAILED` when it is safe to try again, 429 when 4 hashes are running.
- how it stays single: each attempt has a database of its own (`waxline_c_` and 24 random characters), discards unfinished records that block it, and becomes visible only through one conditional write at the end.
- shared rules: the 10-character password minimum moved to `services/password-input.ts`, used by the panel and `create-admin`. Usernames and names with broken characters are now refused for staff too.
- red: 35 failing before the route existed, then green. Six deliberate breakages each fail a test.
- risk: tier 1, one fresh reviewer, one round, no blocker. Two missing tests added (the activation worked but its answer was lost; two requests with different ids want the same code or name). They passed at once, so the code did not change after the review.
- controls: lint, typecheck and build clean, backend 567/567, 0 known vulnerabilities in production dependencies.
- known limits: when the activation has no answer, that attempt stays in Activity as unconfirmed; if it had not been applied, the retry adds its own entry. Failed attempts leave an unused database behind (plan section 7, collection limit). Two creations at once can make the one that lost answer "try again".
- not run: e2e (no screen uses it yet), a cluster like production; the database user's permission to create databases is still to be checked before the move.

## T018 (2026-12-23)

- status: built, reviewed and green. Not committed, not deployed.
- what: list, open, rename, suspend and reactivate under `/api/admin/companies`. Unknown, malformed and unfinished companies answer 404 `NOT_FOUND`; a repeated name 409 `NAME_TAKEN`. One activity entry per real change; a repeated or refused change leaves none.
- choices: `staffCount` counts every account, disabled ones included (spec, Companies screen). A rename records the name the company had, so successive entries keep the history of names. `staff: null` in the detail when that database is not available was added to the plan.
- red: 24 failing before the routes existed, then green. Six deliberate breakages each fail a test.
- risk: tier 1, one fresh reviewer, one round, no blocker. Fixed test-first: a company database that never answers held up the whole list; each read now has 3 seconds. The note on `staffOf` now says it is only for reading. A test for two companies taking the same name at once was added. The fix had no second review.
- controls: lint, typecheck and build clean, backend 601/601, 0 known vulnerabilities in production dependencies.
- known limits: two renames of one company at the same instant may both record the first name; a rename that meets a creation under way with the same name answers `NAME_TAKEN`.
- for T019: write accounts through `servicesFor`, which ensures the unique username index. A registered database may not have it yet.
- not run: e2e (no screen uses it yet); the list with about 50 companies.

## T019 (2026-12-23)

- status: built, reviewed and green. Accepted by the owner. Not committed, not deployed.
- what: `routes/admin-staff.ts`, under `/api/admin/companies/:id/staff`: add an account, disable, enable, reset password. 409 `USERNAME_TAKEN` for a repeated username, 404 for an account of another company, 429 when 4 hashes are running. The checks of a new account moved to `services/credentials.ts`, shared with company creation. It also works for a suspended company.
- red: 29 failing before the routes existed, then green. Six deliberate breakages each fail a test.
- risk: tier 2 (secrets). Three fresh reviewers (correctness, security, tests), one round, no blocker and no should-fix. Two tests strengthened afterwards; the code did not change.
- controls: lint, typecheck and build clean, backend 632/632, e2e 21/21, 0 known vulnerabilities in production dependencies.
- known limits: a reset or an enable does not lift a sign-in lockout, so someone locked out waits up to 15 minutes even with the new password. When opposite actions on one account meet, the answer can show the state that lost; the list is right. Adding has no request id: repeating it after a lost answer says that the username is taken.
- not run: the routes from a screen (none yet), production or a copy of it.

## T020 (2026-12-23)

- status: built, reviewed and green. Not committed, not deployed. No production code changed.
- what: `test/access-matrix.test.ts` reads every route from the running app. Each panel route refuses a visitor, a made-up session and staff (AC2, AC4); each company route refuses a visitor and the super admin (AC3); nothing changes and no other cookie is cleared. Then the super admin calls each panel route and the answer has exactly the planned fields. A new route, a handler that is not a route, or a route outside `/api` fails until it is declared.
- red: a test of code that already existed, so it was proved by breaking the code: eleven deliberate breakages, all caught.
- risk: tier 1 by its path, three fresh reviewers because the plan asks for them (correctness, security, tests), one round. No access hole found in the app. Gaps in the test closed: handlers the reading missed, routes outside `/api`, other methods and spellings of an address, cookies cleared by a refusal, empty values. The fixes had no second review.
- plan: the fields of an activity entry were added to the HTTP table.
- controls: lint, typecheck and build clean, backend 698/698, 0 known vulnerabilities in production dependencies.
- known limits, in the app: a session that is refused for being outdated, disabled or suspended still renews its own expiry; it gives no access.
- not run: e2e (last run in T019, 21/21; no app code changed since).

## T021 (2026-12-23)

- status: complete. The owner approved the sketches in chat on 2026-12-23 ("Sí, apruebo y seguí"). No app code changed.
- what: the five screens at phone (390 px) and computer (1120 px) width, 26 states with the empty, failed, loading and confirmation ones. Source `02-DOCS/raw/super-admin-sketches/sketches.html`, one picture per screen and width next to it.
- style: the app's own colours, type and components; nothing new in DESIGN.md. Red only for failures and for the text of destructive actions.
- checked: nothing overflows sideways and every button is at least 44 px high, measured in a browser. Sketches only: keyboard, screen reader and contrast are checked on the real screens (T026).

## T022 (2026-12-23)

- status: built, reviewed and green. Accepted by the owner (see the decision queue). Not committed, not deployed.
- what: `/admin` opens the panel, any other address the staff app (`frontend/src/start.tsx`). The panel is its own file (`features/admin/`), keeps its session in memory only, and has its own sign-in and "Salir". The company list shows a provisional text until T023.
- behaviour to know: without connection "Salir" keeps the panel open and says so, because this session controls every company and the device remembers nothing to send later. The staff app does the opposite.
- shared with staff, moved without changing behaviour: password field, loading and failure screens, refusal messages, recheck on Back.
- also: hosting headers for `/admin` (no cache, not shown inside another site's frame). They take effect only on deploy and were not checked on real hosting.
- red: 24 of 26 failing on an empty `start`; then green.
- risk: tier 2 (`features/auth`; the plan forecast 1), three fresh reviewers (correctness, security, tests), one round. No blocker.
- review, fixed: blank page while the panel downloads; staff phones stored the panel's code in advance; no protection against framing; tests now fix the focus target, one request per attempt and the empty field.
- review, rejected with evidence: "sign-out says the session is still open when it had already ended". `POST /api/admin/auth/sign-out` answers 204 without asking for a session (`routes/admin-auth.ts`).
- review, for T023 to T025: a 401 from any panel request must return to the sign-in, and company data must not stay on screen after a failed recheck.
- the fixes had no second review. Twelve deliberate breakages: one escaped at first (the staff queue started inside the panel), the test was fixed, and all are caught now.
- controls: lint, typecheck and build clean; frontend 400/400; e2e 21/21; `npm audit --omit=dev` 0. After the last change (space under the alert) everything but e2e was repeated.
- browser, 390 and 1120 px, local API: sign-in, wrong password, no connection, failed sign-out, reload and Back; axe clean with contrast, no sideways overflow, buttons and fields at least 44 px high, nothing in IndexedDB or localStorage. No screen reader. The walk is a throwaway script; the permanent e2e is T026.

## T023 (2026-12-24)

- status: complete, reviewed and green. Not committed, not deployed.
- what: `Companies.tsx` (list, search by name ignoring case and accents, empty, no match, failed, loading) and `NewCompany.tsx` (company plus its first account), opened from the panel at `/admin`.
- behaviour to know: when the answer to a creation is lost or the server fails, the details stay locked until a retry or Cancel. The server answers a repeated request with the company it already made, so changed details would be silently ignored. The sketch did not show the lock.
- behaviour to know: a list that cannot be read again is taken off the screen, and a 401 from any panel request returns to the sign-in (both asked for in the T022 review).
- left for later on purpose: rows do not open yet and have no arrow (T024); the Empresas/Actividad navigation comes with the second screen (T025).
- red: 20 of 20 failing; then green.
- risk: tier 1, one fresh reviewer, one round. No blocker.
- review, fixed: exact limits of code and password covered; a refused password is dropped from memory at once.
- review, rejected with evidence: "cancelling after an unknown outcome loses track of the company". Cancel opens the list, read again from the server, where the company shows if it exists.
- review, left as is: an error stays under its field until the next attempt; the search is cleared after visiting the form; no "created" message besides the new row.
- the fixes had no second review. Fifteen deliberate breakages: one escaped at first (old companies shown while retrying), the test was fixed, and all are caught now.
- controls: lint, typecheck and build clean; frontend 426/426; e2e 21/21; `npm audit --omit=dev` 0. No backend change.
- browser, 320, 390 and 1120 px, local API: every state axe clean with contrast, no sideways overflow, controls at least 44 px high, form filled by keyboard. A creation whose answer was cut ended in one company, and its first account signed in. That it sees no other company's records rests on the T006 and T020 tests. No screen reader. The permanent e2e is T026.

## T024 (2026-12-24)

- status: complete, reviewed and green. Not committed, not deployed.
- what: `CompanyDetail.tsx` (facts, status, staff accounts), opened from a row of Empresas, and `ChangeDialog.tsx`, one dialog for rename, suspend, add account, change password and disable. Parts shared by the panel screens moved to `pieces.tsx` and `fieldRules.ts`.
- decision: the native `<dialog>` instead of the shared `Drawer`, which neither keeps the focus inside nor gives it back. The staff app keeps its `Drawer`.
- decision: reactivate and enable act at once; suspend and disable ask first. The focus starts on the title, never on the confirm button.
- behaviour to know: after every change, made or failed, the company is read again. Without a clear answer the dialog says so and stays open; for a new account it asks to check the staff before trying again.
- differs from the sketch: the company name stays as the title when its details cannot be loaded, and a password change is confirmed with a line under the title. The navigation bar comes with T025.
- red: 22 of 22 failing; then green.
- risk: tier 1, one fresh reviewer, one round. No blocker.
- review, fixed: the last-account warning now follows the company while the dialog is open; repeated Escape while saving no longer hides the result; tests for the right row and for a double tap in a form.
- review, left as is: the warning depends on what the panel last read, and the server does not refuse disabling the last account (as planned); a visible password field stays visible after a refusal.
- the fixes had no second review. Deliberate breakages: twenty-one, all caught at the end; showing old details while retrying escaped at first and its test was fixed.
- controls: lint, typecheck and build clean; frontend 449/449; e2e 21/21; `npm audit --omit=dev` 0. No backend change.
- browser, 320, 390, 768 and 1120 px, local API: every state axe clean with contrast, no sideways overflow, controls at least 44 px high, focus kept in the dialog and given back. Suspending refused the staff's next request (AC7), reactivating let them in again (AC8), a password change ended the open session (AC9). Not seen in the browser: a disabled person's session ending and equal record counts after reactivating; both rest on earlier server tests. No screen reader, no real phone. The permanent e2e is T026.

## T025 (2026-12-24)

- status: complete, reviewed and green. Not committed, not deployed.
- what: `Activity.tsx` and `activity.ts` (every change with company, author, date and account; unconfirmed entries say so; older ones on demand, 50 at a time) and the Empresas/Actividad menu in `PanelApp.tsx`, at the bottom on a phone and in the header on a computer.
- behaviour to know: the menu does not respond while a company is being created, for the same reason Back does not. Leaving a half-filled form discards it, as Cancel does.
- behaviour to know: failing to load older entries keeps the ones shown; failing to read the list again takes it off the screen.
- differs from the sketch: a rename says "Se llamaba <former name>", because the server records the name the company had. The new name is not in the entry; adding it needs a server change.
- also changed: "Nueva empresa" sits above the menu on a phone, and `index.css` keeps what gets the focus from ending up behind either (panel only).
- red: 18 of 18 failing; then green.
- risk: tier 1, one fresh reviewer, one round. No blocker.
- review, fixed: the ambiguous rename; the focus after loading older entries follows the last entry seen instead of a position; the menu's current section is tested inside a company.
- review, left as is: after a failed "Ver más", coming back to the window shows the loading rows for a moment.
- the fixes had no second review. Deliberate breakages: sixteen, all caught at the end; showing old entries while retrying escaped at first and its test was fixed.
- controls: lint, typecheck and build clean; frontend 467/467; e2e 21/21; `npm audit --omit=dev` 0. No backend change.
- browser, 320, 390, 768 and 1120 px, local API, 60 made-up entries plus real ones: every state axe clean with contrast, no sideways overflow, controls at least 44 px high. A real creation and suspension were listed, and the password sent was not in the answer (AC10). Two defects found there and fixed: icons off centre, and a company row covered by "Nueva empresa" when reached by keyboard at 320 px. No screen reader, no real phone. The permanent e2e is T026.

## T026 (2026-12-24)

- status: complete, accepted by the owner on 2026-12-24. Not committed, not deployed.
- what: `frontend/e2e/admin.spec.ts`, two permanent tests. One: a company created with the keyboard, its first staff member signs in and finds none of the other companies' records, it is suspended, the next request and a new sign-in are refused, and the activity tells both changes. Two: the five screens, three dialogs and four more states (form errors, after a change, suspended company, disabled account) checked for axe, 44 px targets, every control reached and seen with Tab, and nothing wider than the phone.
- seed: creates the `e2e-admin` test account and drops the databases of companies made in earlier runs, only when their code is one the tests use.
- defect found and fixed: a long name without spaces widened the "Suspender ..." button beyond its dialog and the "Se cambió la contraseña de ..." notice beyond the screen (`ChangeDialog.tsx`, `CompanyDetail.tsx`, `pieces.tsx`). Both seen failing first.
- correction to T023, T024 and T025: their "no sideways overflow" was measured on the page's scroll width, which cannot grow because `index.css` cuts what does not fit. Measured properly here at 320, 412, 768 and 1120 px: nothing else is cut.
- risk: tier 2 (a file named "credentials"), three fresh reviewers, one round. No blocker. Fixed: the exact sign-in request, axe doubts dropped only for contrast behind a dialog, a clear message when the icon font does not load, the seed limit, more states and long names. The fixes, the product fix included, had no second review.
- review, left as is: the order of Tab is not checked, only that everything is reached; the empty and failed states are not in the e2e; the seed cannot tell a tunnel to a remote cluster from a local server (as before).
- deliberate breakages: eleven. Two escaped at first and their checks were fixed; a twelfth changed nothing, because a general rule already wraps titles.
- controls: lint, typecheck and build clean; frontend 467/467; e2e 23/23 three times in a row, and the two new tests ten out of ten; `npm audit --omit=dev` 0. Backend tests not run: no backend change.
- environment: another project held ports 27018 and 5173, so all of it ran on a separate throwaway database and other ports, with settings kept outside the repository. Run later the same day, during T027, on the default database and ports: 23/23.
- needs a connection: the icon font comes from Google, and without it the accessibility test stops with a message saying so.

## T027 (2026-12-24)

- status: complete, accepted by the owner on 2026-12-24. Not committed, not deployed.
- what: `deploy/move-to-companies.md` (before the day, backup, counts, rehearsal, move, way back), `CONTROL_DB_NAME` in `.env.example`, both commands in the root `README.md`, links and warnings in `deploy/README.md` and the release page, and a "partly replaced" note in the staff sign-in spec.
- also fixed: `.env.example` said port 3000 while the front end looks for the API on 8080; the plan named an older commit for urgent fixes.
- red: the new test failed naming `CONTROL_DB_NAME`; then green.
- the steps were run as written on a throwaway database filled by the version in production (`a5e30c8`): backup and restore, counts, both commands and their repetition, sign-in with the usual password plus the code, `/admin` sign-in, and the way back, where the old version kept working and showed what was loaded after the move.
- not run: anything on Google Cloud, Firebase or Atlas. The `update-traffic` options were checked in Google's documentation only.
- risk: tier 2 (`.env.example`), three fresh reviewers, one round. No blocker. Fixed: a check that stops the rehearsal if the terminal still points to production, deleting the backup, what to do with unsent changes when going back, dependencies, how to reach the pending changes. The fixes had no second review.
- review, left as is: the test does not see a key checked only with `in`, nor one read only when another key has a given value; `loadConfig` does neither today.
- incident: a check of mine included a call to `deploy/deploy-api.sh --help`. That script ignores its arguments and would have deployed to production. The call was refused before running, so nothing was executed.
- controls: lint, typecheck and build clean; backend 699/699; e2e 23/23; `npm audit --omit=dev` 0. Frontend unit tests not run: no front-end change.

## T028 (2026-12-24)

- status: complete. Record: [verification](../verifications/super-admin.md). Not committed, not deployed.
- result: full gate green in one run (backend 699/699, frontend 467/467, e2e 23/23, audit 0); 17 of 18 criteria verified; AC12 open until T029 and T030.
- thirteen deliberate breakages of the main controls, in a copy outside the repository, all caught.
- no source change, so no review of its own. The whole change was reviewed as one piece afterwards: next entry.

## Closing review (2026-12-24)

- status: complete. Record: [review](../reviews/super-admin.md). Four fresh reviewers, no blocker, five should-fix (F1 to F5), all fixed and reviewed on 2026-12-28 (round 2). Not committed, not deployed.
- after the fixes: backend 701/701, frontend 469/469, e2e 23/23. F5 is older than this change and is still in production.

## Commit (2026-12-28)

- T001 to T028 and the review fixes are in `08289a7` on `main`, on the owner's yes. Earlier entries that say "not committed" describe their own day. Not deployed.
- do not deploy from `main` before the move (T030): an urgent production fix starts from `a5e30c8`.

## T029 — 2026-12-28 (first run, not complete)

- status: open. Run by the agent on the owner's word ("hacelo vos"), on code `08289a7`.
- backup: 67,672 documents restored, 0 failed; most are the Atlas sample database. The production database is named `test`.
- counts: equal in production, in the copy and after registering it as a company.
- super admin: created, signed in, saw the company with its 2 staff accounts, refused on operational data, signed out.
- not done: the owner's sign-in on the copy. The copy recorded none.
- the owner then asked for sign-in without a company code, so the rehearsal has to be repeated with that change. The local copy was deleted; the backup file is still in the owner's home folder.

## T031 to T034 — 2026-12-29 (sign-in without a company code)

- status: complete. Not committed, not deployed.
- built by a delegated agent; diff read and gate rerun by the orchestrator, because the agent had reported lint as clean and it was not.
- red: only the model tests were seen failing before the code (16 of 18). The rest were checked afterwards by breaking the code: 5 of 6 breakages caught, plus 20 by the tests reviewer; the survivor is harmless, since the lockout normalises the username itself.
- gate in one run: backend 708/708 (93.30% lines), frontend 460/460 (94.71%), e2e 23/23, lint, types and build clean, audit 0 in both.
- review, three lenses, round 1: no blocker. Fixed: the way back restored the API before the front end, two unformatted test files, one empty assertion.
- accepted limits: a known username answers about 1 ms slower than an unknown one, impractical with five attempts per 15 minutes; a username stays with its company if creating the account fails halfway, until it is retried there; `register-company` is refused by an abandoned panel creation holding the same username, which cannot exist in the move.

## T029 — 2026-12-29 (rehearsal repeated with the sign-in without a code)

- status: complete. The owner accepted it with the orchestrator's test account instead of signing in with their own: they were on a phone, and the local copy has no HTTPS.
- the copy of 2026-12-28 was restored (11 documents of the app's database, 0 failed) and registered; counts were equal in production, in the copy and after registering, and both staff usernames were found by the company.
- walked with generated accounts: super admin sign-in, a username already in use refused (409), an account added, wrong password refused (401), staff sign-in without a code into the right company, its customer and sale read, the old sale without a payment, the super admin panel refused to staff, and no access after signing out.
- not covered: the owner's own password. Password checking is the same as in the published version.

## T030 — 2026-12-29 (move to production)

- status: published on the owner's yes, after they confirmed that no device had pending changes. The owner signed in as staff from their iPhone that day, without a code. The first super admin account was created at their request from their staff account, copying the stored password hash through the app's own model, because they had no terminal at hand. Their sign-in at `/admin` is still to be seen.
- shipped: `13d8238`. API revision `waxline-api-00014-ncf` at 100% (before: `waxline-api-00013-76g`). Hosting before: version `af2c7bd10563802c`, released 2026-12-23T16:53:42Z.
- data: backup made right before; the first company "Waxline" registered on the existing database; counts equal before and after registering and after both deploys (2 sales, 1 customer, 2 staff, both found by the company).
- checked: health 200 through Hosting, published bundle identical to the build, new `/admin` sign-in shown, protected routes answer 401, an unknown user is refused through the control database, no errors in the log of the new revision, service worker installed in a clean Chromium. The desktop app's own browser refuses to install it; a limit of that browser.
- not checked: the screens behind the sign-in in production.
- known limit: the super admin password cannot be changed from the app, and it is now the same as that staff account's.

## T035 — 2026-12-29 (one sign-in)

- status: complete in code; release recorded below once done.
- red and green: AC11, AC16, AC19, AC20 and AC21 tests seen failing first (backend 4 and 17, front end 4 and 9), then green. The two fixes of round 1 also started from failing tests.
- risk: tier 2 (auth). Panel of three; round 1: 6 unique findings, no blocker, 3 fixed (L55 form flash, L56 saved signed-out copy, L57 weak test), 3 accepted (L58, L59, L60). Round 2 on the fixes: 2 nits, accepted: with a saved signed-out copy the form shows until the server answers, and only the super admin case of that path has a test.
- controls: tests, build, security and traceability passed; see the [verification](../verifications/super-admin-2026-12-29-r2.md).

## T035 — 2026-12-29 (release)

- status: published on the owner's yes, from `46db55f` (code `2388303`). API revision `waxline-api-00015-8h8` at 100% (before: `waxline-api-00014-ncf`), then Hosting, bundle `index-DUkyYYDo.js`, identical to the build.
- checked in production: health 200, protected routes 401, `/admin` without a session goes to the one form in a single hop and stays, record counts equal, no errors in the new revision's log.
- pending: the owner's sign-in as super admin from their iPhone.

## Decision queue

- `closed` · T027 · tier 2 (secrets). Question: does the owner accept the documentation and the steps of the move? Accepted by the owner in chat on 2026-12-24 ("Sí, acepto y seguí"), without commit or deploy.
- `closed` · T026 · tier 2 (secrets). Question: does the owner accept the permanent tests of the panel? Accepted by the owner in chat on 2026-12-24 ("Sí, acepto y seguí"), without commit or deploy.
- `closed` · T022 · tier 2 (auth). Question: does the owner accept the panel entry with its own sign-in, and that "Salir" needs a connection? Accepted by the owner in chat on 2026-12-24 ("Sí, acepto y seguí"), without commit or deploy.
- `closed` · T019 · tier 2 (secrets). Question: does the owner accept the administration of staff accounts from the panel? Accepted by the owner in chat on 2026-12-23 ("Sí, acepto y seguí"), without commit or deploy.
- `review-after` · found in T019 · Question: should a password reset lift the 15-minute sign-in lockout of that person? Assumed no: the spec does not ask for it. Recommendation: yes, because a reset usually follows several failed attempts.
- `closed` · T015 · tier 2 (auth). Question: does the owner accept the super admin sign-in and the change in sign-out? Accepted by the owner in chat on 2026-12-23 ("Sí, acepto y seguí"), without commit or deploy.
- `closed` · found in T012 · staff sign-in. Fixed on 2026-12-23 (`02-DOCS/wiki/ftd/offline-sign-out.md`), in `main` and in production. Question was: fix the sign-out made offline, which comes undone on reconnect? Recommendation: yes, before T030. It breaks the staff sign-in criterion "the previous session no longer grants access on that device".
- `review-after` · T011 · tier 1. Question: should the server also refuse a disabled person on a new appointment? Assumed no: the plan asks only for the form, and refusing would reject appointments queued offline.
- `closed` · T010 · tier 2 (auth). The owner accepted the suspended company screen on 2026-12-23, local only, without commit or deploy.
- `closed` · T009 · tier 2 (auth). Question: does the owner accept that the device keeps each company's data and pending changes apart? Accepted by the owner in chat ("Sí, acepto T009. Seguí con T010"), without commit or deploy.
- `closed` · T008 · tier 2 (auth). Question: does the owner accept the sign-in screen with the company code? Accepted by the owner in chat ("Sí, acepto la pantalla de ingreso con código de empresa (T008). Seguí con T009"), without commit or deploy.
- `closed` · T006 · tier 2 (auth). Question: does the owner accept the company sign-in and gate? Accepted by the owner in chat ("Sí, acepto los cambios de T006 en el ingreso. Seguí con T007 y T008"), without commit or deploy.
- `closed` · T004 and T005 · tier 2 (auth). Question: does the owner accept these changes to sign-in, sessions and data access? Accepted by the owner in chat ("Sí, acepto los cambios ya hechos en el ingreso y las sesiones. Seguí con T006"), without commit or deploy.

## Before continuing

- Until T030 `main` must not be deployed: T006 to T027 are in its working folder. An urgent production fix starts from the last deployed commit, `a5e30c8`.
