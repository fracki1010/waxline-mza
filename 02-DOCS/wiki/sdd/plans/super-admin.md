---
type: plan
title: Plan — Super admin panel for companies
description: The structure-level implementation plan for running several companies, one database each, from one super admin panel — contracts, shapes, flows.
tags: [sdd, plan, multi-company, super-admin]
timestamp: 2026-12-22T00:00:00Z
topic: sdd
slug: super-admin
status: approved
---

# Plan — Super admin panel for companies

> Spec: [../specs/super-admin.md](../specs/super-admin.md) (approved 2026-12-22) · Constitution: [../constitution.md](../constitution.md) v1.2.0 · Status: approved by owner 2026-12-22 ("Sí, lo apruebo")
> Last updated: 2026-12-22

## 0. Global Constraints

- **Isolation:** a company's services are built only from that company's database and reach a route only through `res.locals.services`. `app.locals` never holds company data access.
- **Identities:** staff and super admin sessions live in separate collections. Neither is accepted in place of the other.
- **Cookie:** `__session` is the only cookie. One browser holds one identity at a time; signing in as either ends the other's session.
- **Sessions:** 14 days since last use, 1 h touch interval, for both identities.
- **Lockout:** 5 failures in 15 minutes, per normalised username, counted apart for staff and super admins.
- **Usernames:** unique across all companies (see "T031 to T033" under Interfaces). There is no company code: any mention below is history.
- **Company name:** 1 to 100 characters after trimming; unique ignoring case and repeated spaces.
- **Passwords:** 10 to 1024 characters after the existing normalisation; argon2 through the existing `hashPassword`; never logged, returned or written to Activity.
- **Database names:** at most 38 bytes (Atlas free and Flex limit). New companies use `waxline_c_<24 hex characters>`.
- **Error envelope:** `{ "error": { "code", "message" } }`. New codes: `COMPANY_SUSPENDED` (403), `COMPANY_MISMATCH` (409), `CODE_TAKEN`, `NAME_TAKEN`, `USERNAME_TAKEN` (409), `CREATION_FAILED` (500, safe to retry).
- **Validation:** every body, param and query checked at the route boundary; no raw object reaches a Mongo query.
- **UI:** Spanish copy in `messages.ts`, WCAG 2.2 AA, touch targets of at least 44 px, server data only in TanStack Query.
- **Tests:** Vitest and Playwright; changed code line coverage at least 70%. E2E credentials are local only.
- **Commits:** Conventional Commits, straight to `main`, no AI attribution. No deploy without the owner's explicit yes.

## 1. Context & constraints

- Criteria that shape the design: AC1 (isolation), AC6 (failed creation), AC7 to AC9 (immediate loss of access), AC10 (activity never loses a completed action), AC12 (current data unchanged), AC13 (offline queue), AC16 (unknown code).
- Constitution in play: 9, 10, 14 to 17, 19, 22 to 24, and 26 (the amendment made for this change).
- Facts verified in the code on 2026-12-22:
  - `createApp` builds every service once from a single `db`; about 25 places read `req.app.locals.services`, and one in `vehicle-types.ts` reads `res.app.locals.services`.
  - `requireStaff` already re-reads the staff record on every request, so revocation can be decided there.
  - Session documents hold only `staffId`; the outbox and the persisted query cache hold no owner. The outbox survives sign-out.
  - Outbox entries refused with a 4xx are marked rejected and never retried, so a suspension must not look like an ordinary refusal.
  - The test MongoDB is a standalone container, where multi-document transactions are not available.
  - The app has no router; Hosting already sends every non-API path to `index.html`.
- Atlas limits, from its documentation (free and Flex): 100 databases and 500 collections in total, database names up to 38 bytes, 500 connections. Free: 0.5 GB, 100 operations per second, no generally available backups. **The tier in use is not recorded in the repo.**
- Out of scope that must NOT creep in: operational data in the panel, impersonation, company deletion, roles, self-service passwords, super admin account screens.

## 2. Architecture

```text
 [ Staff app  / ] ---code+user+password---> [ staff auth ] ----+
       |                                                        v
       +---X-Company-Id + cookie---> [ staff gate ] ---> [ control database ]
                                          |               companies, sessions,
                                          v               lockouts, admins, activity
                                 [ company registry ]           ^
                                          |                     |
                                          v                     |
                              [ company database (1..n) ]       |
                                          ^                     |
                                          | staff accounts,     |
                                          | set-up only         |
 [ Panel /admin ] ---cookie---> [ admin gate ] ---> [ company administration ]

 all databases: one Atlas cluster, one connection pool (EXTERNAL)
```

- **Control database** (external store) — which companies exist and who may enter; never operational data.
- **Company registry** (internal) — turns a database name into that company's services, building indexes on first use.
- **Staff gate** (internal, extends `requireStaff`) — session, company, staff account, then `res.locals.services`.
- **Admin gate** (internal) — super admin session only; never sets `res.locals.services`.
- **Company administration** (internal) — create, rename, suspend, reactivate, staff accounts. The only panel code that touches a company database, and it receives only the staff model and the set-up step.
- **Activity** (internal) — append-only record around every administration action.
- **Panel** (internal) — a separately loaded front-end area at `/admin` with its own query client, no offline cache and no outbox.

**Top architectural decision:** the company is resolved once, in the gate, and routes receive services already bound to that company's database. Routes never see a company id, so forgetting a filter cannot leak data (AC1). The alternative, passing the company to every call, touches the same lines and leaves each one able to get it wrong.

**Second decision:** the current car wash is *registered*, not copied. Its control record points at the existing database, so AC12 holds by construction and the previous release still works against the same data if we must go back.

## 3. Interfaces & contracts

```text
registry.servicesFor(dbName) -> CompanyServices | throws
  - memoised per process; indexes ensured once per company, before first use
  - a failure is not memoised, and affects only that company

companies.findByCode(code) / findById(id) -> Company | null      (never returns `provisioning`)
companies.create(requestId, name, code, firstStaff) -> Company | CODE_TAKEN | NAME_TAKEN | CREATION_FAILED
  - same requestId as a finished company returns that company
  - an unfinished record with the same requestId, code or name is discarded first
  - becomes visible only in the last step, by a conditional provisioning -> active change
  - each attempt uses a new database, so a late or parallel attempt cannot touch the winner's

sessions(kind).create(subject, now) / resolve(id, now) / destroy(id)
  - staff subject: { companyId, staffId, authVersion }; admin subject: { adminId, authVersion }
lockout(kind).reserve(key, now) / clear(key)       behaviour unchanged; key replaces username

staff.setPassword(id, hash) / disable(id) / enable(id)
  - password change and disable raise authVersion in the same write, which ends every open session
  - missing authVersion reads as 0 and missing disabledAt as enabled: existing accounts need no migration

activity.record(entry, now, action) -> result of action
  - writes the entry as pending, runs the action, marks it done; a refused action removes the entry
  - the action answers { done: true, result, companyId?, accountId? } or, when refused or nothing changed,
    { done: false, result }; it throws when nobody can say whether it took effect
  - an entry left pending by a crash, a throw or a failed mark is listed as unconfirmed
activity.list(before?) -> { entries, next } | null      (null: not a cursor this list handed out)
```

**Staff gate**, in order: session missing or unknown, staff missing or disabled, or `authVersion` different → 401. Company suspended → 403 `COMPANY_SUSPENDED`, session kept. `X-Company-Id` present and different from the session's company → 409 `COMPANY_MISMATCH`.

**HTTP**

| Route | Result |
| --- | --- |
| `POST /api/auth/sign-in` `{ companyCode, username, password }` | `{ user, company: { id, name, code } }` · 400 a field is empty · 401 generic · 403 suspended, only after a correct password · 429 |
| `GET /api/auth/me` | same body as sign-in |
| `POST /api/admin/auth/sign-out`, `GET /api/admin/auth/me` | same rules as staff, without a company |
| `POST /api/auth/sign-in`, `GET /api/auth/me` | staff: `{user, company}`; super admin: `{admin: {id, displayName}}` and nothing else (T035) |
| `GET /api/admin/companies` | id, name, code, status, createdAt, staffCount (`null` when that company's database fails or takes over 3 seconds) |
| `POST /api/admin/companies` `{ requestId, name, code, staff: { displayName, username, password } }` | 201 company · 200 on replay |
| `GET /api/admin/companies/:id` | company and its staff: id, displayName, username, active; `staff` is `null` when that database fails or takes over 3 seconds, so the company can still be opened and suspended |
| `PATCH /api/admin/companies/:id` `{ name }` | company |
| `POST /api/admin/companies/:id/suspend`, `/reactivate` | company; repeating it changes nothing and adds no activity |
| `POST /api/admin/companies/:id/staff` `{ displayName, username, password }` | 201 account |
| `POST /api/admin/companies/:id/staff/:staffId/disable`, `/enable`, `/reset-password` | account |
| `GET /api/admin/activity?before=` | newest first, 50 per page: `{ entries, next }`; each entry has id, at, admin (id, name), action, company (id, name), account (id, username) when there is one, confirmed |

- **Unknown company code (AC16):** a malformed or unknown code follows the wrong-password path: lockout reserved, dummy hash verified, same 401. The lockout key uses the typed code, so the sixth attempt answers 429 either way. Response time may differ slightly; the code is an identifier, not a secret.
- **Hashing cap:** the limit of 4 simultaneous password hashes becomes process-wide and covers staff sign-in, admin sign-in, account creation and resets.
- **Staff list:** `GET /api/staff` adds `active`. The appointment form offers active people plus the one already chosen, and old appointments keep the names of disabled people.

**Front end**

- `apiFetch` sends `X-Company-Id` on staff requests once a session is known. `COMPANY_MISMATCH` clears local data and re-reads the session; `COMPANY_SUSPENDED` opens a suspended screen with sign-out. In both cases queued writes stay pending.
- Every outbox entry is stamped with its company. Listing, counting and sending consider only the signed-in company's entries.
- When `/me` reports another company than the cached session, all cached data is dropped before anything is shown. The cache version is raised.
- The last code used is kept in local storage and survives sign-out.
- The company list is loaded whole and searched by name in the browser; about 50 rows do not need a server search.

## 4. Data model & flow

**Control database** (`CONTROL_DB_NAME`, default `waxline_control`)

- **companies** — name, nameKey (unique), code (unique), dbName (unique), requestId (unique), status `provisioning | active | suspended`, createdAt.
- **admins** — username (unique), displayName, passwordHash, authVersion, createdAt.
- **staffSessions**, **adminSessions**, **staffAttempts**, **adminAttempts** — as today's sessions and attempts, with the new subject or key.
- **activity** — at, admin (id and name), action, company (id and name), account (id and username) when there is one, state.

**Company database** — today's eight collections. `staff` gains optional `authVersion` and `disabledAt`. The old `sessions` and `signInAttempts` in the current database are left unused and untouched.

**Primary flow** (create a company, AC5)

1. The panel sends the form with a `requestId` generated when the form opened.
2. The API validates, hashes the password and records the activity entry as pending.
3. Unfinished leftovers are discarded; the company is inserted as `provisioning` with a new database name.
4. That database gets its indexes, the default vehicle type and the first staff account.
5. The company turns `active` and the entry `done`. The first staff member can sign in.

- **Consistency:** each step is one atomic write; nothing depends on a cross-database transaction. A failure at 3 or 4 leaves an invisible record and possibly an unused database, which nothing can reach.
- **Migration impact:** no copy, no backfill, nothing destructive. A command registers the current database as the first company; it refuses the control database, a database without staff, or one already registered, and prints record counts per collection before and after.

## 5. Testing strategy

Integration tests run on the real test MongoDB with two company databases and a control database.

| Criterion | Level | Asserts | Fakes |
| --- | --- | --- | --- |
| AC1 | integration | for every operational route, reading and changing the other company's ids answers 404 or a refusal, and its database is byte-for-byte the same; a second test fails if `app.locals` exposes company services | clock |
| AC2, AC3, AC4 | integration | every admin route × no session and staff session, every staff route × admin session → 401; routes are enumerated from the router, so a new one cannot be missed | clock |
| AC5, AC15, AC17 | integration | create, then sign in; two "juan"; independent lockouts | clock |
| AC6 | integration | a failure injected at each creation step; list, retry, one company; parallel double submit | failing set-up step |
| AC7, AC8 | integration, unit (front end) | next request 403, counts equal after reactivation; suspended screen shown and queue still pending | clock; fetch in the front end |
| AC9 | integration | old cookie refused after disable and after reset, and still refused after re-enable; a sign-in overlapping a reset gains no lasting access | clock |
| AC10 | integration | one entry per action, none for a refused one, password text absent from the whole control database | clock |
| AC11 | integration | sixth attempt refused with the correct password, accepted after the window | clock |
| AC12 | rehearsal | register command on a copy; counts equal; existing username and password work with the code | none |
| AC13 | unit, e2e | entries of company A neither listed nor sent under B, sent when A returns; server refuses a mismatched header | fetch in unit |
| AC14 | e2e | axe, 44 px targets, keyboard path and no sideways scroll at phone width on the five screens | none |
| Spec §Behaviour: one company's data unavailable | integration | other companies keep answering; the panel list still loads with that count empty | failing database |
| AC16 | integration | status, headers that matter and body equal for unknown, malformed and existing codes, including the 429 | clock |
| AC18 | unit, e2e | code prefilled after sign-out and reload, and editable | storage in unit |

- **E2E line:** create a company in the panel, sign in as its staff on the same browser, find it empty, suspend it, see access end.
- **Must be real:** MongoDB, the cookie path and the browser's IndexedDB in the queue test.
- **Existing suites:** about 20 backend test files build the app from one `db`. One shared helper registers that database as a company and signs in, so their assertions stay as they are.

## 6. Sequencing & dependencies

1. Control database: config, companies, admins, activity, indexes — depends on: none — serial.
2. Sessions, lockout and hashing cap generalised; staff `authVersion` and `disabledAt` — depends on: none — parallelizable with 1.
3. Company registry, staff gate, sign-in with code, services moved to `res.locals`, test helper, e2e seed — depends on: 1, 2 — serial, the largest step.
4. Front end for staff: company code field, session with company, header, outbox and cache ownership, suspended screen — depends on: 3.
5. Register command, and the super admin account command (reusing the hidden-password prompt of `create-staff`, which it replaces) — depends on: 1, 2.
6. Admin gate and sign-in, companies and staff accounts API — depends on: 3.
7. **Owner approves sketches of the five screens** (spec §What result they get) — depends on: none; blocks 8.
8. Panel screens — depends on: 6, 7.
9. Isolation, accessibility and end-to-end closing pass — depends on: 4, 8.
10. Rehearsal on a copy, then the production move, only on the owner's explicit yes — depends on: 5, 9.

- **Parallel candidates:** 1 with 2; 4 with 6; 7 with everything before 8.
- **Hard constraint:** 3 and 4 reach production together, since the new API refuses a sign-in without a code. Nothing is deployed before step 10.
- **Production move:** choose the code; confirm the Atlas tier and user permission; take a backup; empty the pending queue on every phone; register the company and create the super admin; deploy API, then front end; staff reload and sign in with the code; compare counts.
- **Going back:** redeploy the previous API and front end; they read the same, unchanged database. Any companies created meanwhile become unreachable, and disabled accounts regain access.

## 7. Risks & open decisions

| Risk | Trigger | Impact | Mitigation / spike to retire it |
| --- | --- | --- | --- |
| The database user cannot create or read new databases | It was made with access to one database only | Every company creation fails | Check in Atlas before step 10; it needs read and write on any database of the cluster. This widens what a leaked connection string exposes |
| No backup before the move | Free tier has no generally available backups | A mistake cannot be undone | A dump taken by the owner right before the move is a precondition of step 10 |
| A route keeps using the old services | Missed in step 3 | Crash or data leak | `app.locals.services` stops existing, so the type check and the AC1 enumeration both fail |
| Offline changes made before the update have no owner | A phone still has pending changes at the move | They stay stored but are never shown or sent | Empty every queue first. Assigning them to the next company that signs in was rejected: it could send one company's data to another |
| Collection limit | 8 collections per company, 500 in total | Creation fails near 60 companies, sooner if failed attempts pile up | Enough for the 50 assumed; a dedicated tier removes it |
| Super admin account is stolen | Known or weak password | Control of every company's access | Long password, lockout, activity record; two-factor is out of scope by the spec |
| Super admin locked out on purpose | Someone knows the username and fails 5 times | No panel for 15 minutes | Accepted, same as staff today; use a username that is hard to guess |
| Phone keeps the old front end | App not reloaded after the move | Sign-in refused without a code | Reload is part of the move checklist |

**Open decisions**

- The code and name of the first company — closes when the owner chooses them, before step 10.
- The Atlas tier and the permission of its user — closes when the owner checks the Atlas console, before step 10. Neither blocks building.

## Tasks

<!-- generated by tasks on 2026-12-22; IDs are stable, do not renumber -->

Test commands run inside `backend/` or `frontend/` according to the path (`test/…` is backend, `src/…` and Playwright are frontend). Every task is test first: its check is a test that was red and is now green. Every task also leaves lint, typecheck and the full suite of the packages it touches green, because the pre-commit hook requires it. Commits only when the owner asks.

| ID | [P] | Task | Done-check | Depends-on | Trace | Risk |
| --- | --- | --- | --- | --- | --- | --- |
| T001 |  | Move the repeated "database, staff member, session, app" set-up of the backend route tests into one helper in `test/helpers.ts`, with no change in behaviour | `npm --prefix backend test` passes with the same number of tests as before; no test file outside the auth, session, lockout, staff and smoke ones calls `createApp(` directly | — | AC1 | 1 |
| T002 | [P] | Add the control database: `CONTROL_DB_NAME` in config (default `waxline_control`), company and super admin models, their unique indexes; code and name rules | `npx vitest run test/company.test.ts test/admin.test.ts test/config.test.ts`: repeated code, name (case and spaces) and request id refused; code `Lav-01 ` stored as `lav-01`; `a`, `ab c` and 21 characters refused | — | AC5, AC6 | 1 |
| T003 | [P] | Staff accounts gain `authVersion` and `disabledAt`, with set password, disable and enable | `npx vitest run test/staff.test.ts`: an account without the new fields reads as version 0 and enabled; reset and disable each raise the version in one write | — | AC9 | 1 |
| T004 |  | Sessions and lockout take a subject and a key, each kind in its own collection; the limit of 4 hashes becomes process-wide | `npx vitest run test/sessions.test.ts test/lockout.test.ts`: a staff session id does not resolve as super admin and the reverse; existing expiry and window tests still green; a fifth simultaneous hash is refused | T001 | AC2, AC3, AC11, AC17 | 2 |
| T005 |  | Company registry, and services per request: every route reads them from `res.locals`, bound for now to the single current database; `app.locals.services` is removed | `npm --prefix backend run typecheck` clean; `grep -rn "app.locals.services" backend/src` finds nothing; `npx vitest run test/company-registry.test.ts`: one company's failing database leaves another answering and works again once it recovers; full suite green | T001, T002 | AC1 | 1 |
| T006 |  | Staff gate (session, company, account, version, company header) together with sign-in by company code; `/me` and sign-in return the company | `npx vitest run test/company-gate.test.ts test/company-sign-in.test.ts test/routes.test.ts`: suspended → 403 with the session kept, other header → 409, disabled or old version → 401; two "juan"; independent lockouts; unknown, malformed and existing codes give equal status, body and headers for attempts 1 to 6; suspended message only with the correct password | T003, T004, T005 | AC7, AC8, AC9, AC13, AC15, AC16, AC17 | 2 |
| T007 |  | Isolation test over two loaded companies, for every operational route, listed from the router itself | `npx vitest run test/isolation.test.ts` green; it fails when one route is pointed at the other company's services on purpose, then restored | T006 | AC1 | 1 |
| T008 |  | Staff sign-in screen with the company code, prefilled from the last sign-in; session holds the company | `npx vitest run src/features/auth`: code prefilled after sign-out and remount, editable, included in focus and error handling; axe clean | T006 | AC18 | 2 |
| T009 |  | Company ownership on the device: header on requests, stamped outbox entries, cached data dropped when the company changes, cache version raised | `npx vitest run src/shared`: entries of A are not listed, counted or sent under B and are sent when A returns; an entry without a company is never sent; 403 suspended and 409 mismatch leave entries pending; `/me` with another company empties the cache before showing anything | T008 | AC13 | 1 |
| T010 |  | Suspended screen with sign-out | `npx vitest run src/features/auth/Suspended.test.tsx`: shown at sign-in and in mid-session, queue still pending, axe clean | T009 | AC7 | 2 |
| T011 | [P] | `GET /api/staff` returns `active`; the appointment form offers active people plus the one already chosen | `npx vitest run test/routes.test.ts` and `npx vitest run src/features/appointments`: a disabled person is not offered for a new appointment and keeps their name on an old one | T006 | AC9 | 1 |
| T012 |  | E2E seed creates the control database and two companies with different data; the shared e2e sign-in types the code | the 19 existing e2e tests pass; `e2e/companies.spec.ts` passes: a change queued offline by company A never reaches company B on the same phone | T009, T010 | AC13, AC18 | 1 |
| T013 |  | Command that registers an existing database as a company | `npx vitest run test/register-company.test.ts`: counts per collection equal before and after, the existing staff member signs in with the code, a second run changes nothing, refuses the control database and a database without staff | T006 | AC12 | 1 |
| T014 | [P] | Command that creates a super admin with a hidden password prompt, replacing `create-staff` | `npx vitest run test/create-admin.test.ts`: short password and repeated username refused, no password in the output; `create-staff` is gone from `package.json` and the docs that name it | T002 | AC11 | 1 |
| T015 |  | Super admin gate, sign-in, sign-out and `/me` | `npx vitest run test/admin-auth.test.ts`: sixth attempt refused with the correct password and accepted after 15 minutes; signing in as either identity ends the other's session | T004, T006 | AC4, AC11 | 2 |
| T016 |  | Activity: entry pending, action, entry done; paged list | `npx vitest run test/activity.test.ts`: a refused action leaves none; an action whose final mark fails is listed as unconfirmed; 50 per page, newest first | T002 | AC10 | 1 |
| T017 |  | Create a company with its first account | `npx vitest run test/create-company.test.ts`: failure injected at each step, then retry, leaves one active company; same request twice and two at once leave one; first staff member signs in and sees empty lists | T015, T016 | AC5, AC6, AC10 | 1 |
| T018 |  | List, open, rename, suspend and reactivate companies | `npx vitest run test/admin-companies.test.ts`: next staff request refused after suspending; counts equal after reactivating; staff count `null` for a failing database while the rest of the list answers; one entry per change and none when repeated | T017 | AC7, AC8, AC10 | 1 |
| T019 |  | Staff accounts from the panel: add, disable, re-enable, reset password | `npx vitest run test/admin-staff.test.ts`: old cookie refused after disable, after reset and after re-enable; a sign-in overlapping a reset has no access; password text found nowhere in the control database | T017 | AC9, AC10 | 1 |
| T020 |  | Access matrix: every panel route without session and as staff, every company route as super admin | `npx vitest run test/access-matrix.test.ts` green with the routes listed from the router; admin answers contain only the fields in the plan's table | T018, T019 | AC2, AC3, AC4 | 1 |
| T021 | [P] | Sketches of the five screens, empty and error states included, at phone and desktop width | **The owner says yes in chat to the sketches.** Files kept under `02-DOCS/raw/` | — | AC14 | 1 |
| T022 |  | Panel area at `/admin`, loaded separately, with its own sign-in, no offline data and no outbox | `npx vitest run src/features/admin/AdminApp.test.tsx`: `/` never renders the panel; offline shows a clear message; nothing is written to IndexedDB; `npm --prefix frontend run build` puts the panel in its own chunk | T015, T021 | AC4, AC14 | 1 |
| T023 |  | Companies and New company screens | `npx vitest run src/features/admin/Companies.test.tsx`: search by name, empty list invites to create, a refused form keeps everything except the password, double tap sends one request id | T017, T018, T022 | AC5, AC6, AC14 | 1 |
| T024 |  | Company detail screen: rename, suspend, reactivate, staff accounts | `npx vitest run src/features/admin/CompanyDetail.test.tsx`: suspending asks for confirmation naming the company; disabling the last active account warns that nobody will be able to enter | T018, T019, T022 | AC7, AC8, AC9, AC14 | 1 |
| T025 |  | Activity screen | `npx vitest run src/features/admin/Activity.test.tsx`: date, author, action, company and account; unconfirmed entries say so; load more | T016, T022 | AC10, AC14 | 1 |
| T026 |  | Panel end to end, with accessibility at phone width | `npx playwright test admin.spec.ts`: create, sign in as its staff, empty app, suspend, access ends; axe clean, 44 px targets, keyboard path and no sideways scroll on the five screens | T012, T023, T024, T025 | AC5, AC7, AC14 | 1 |
| T027 | [P] | Document `CONTROL_DB_NAME`, both commands, the move and the way back; and add the key to the root `.env.example`; point the staff sign-in spec to this one where the code and account screens replace it | `npx vitest run test/deploy-config.test.ts` checks that every key read by `loadConfig` is in `.env.example`; the runbook lists the steps of plan §6 | T013, T014 | AC12 | 2 |
| T028 |  | Closing check | lint, typecheck and tests green in both packages; all e2e green; each AC1 to AC18 linked to its evidence in `02-DOCS/wiki/sdd/verifications/super-admin.md` | T001–T027 | all | — |
| T031 |  | Remove the company code from the API, the control database and `register-company`; usernames unique across companies | `npm --prefix backend test`: AC15 (taken in another company, disabled or suspended, and two at once), AC16, AC17, AC18; retry after a failed creation with the same username; registering an existing database lets its staff sign in | T028 | AC5, AC6, AC12, AC15 to AC18 | 2 |
| T032 |  | Remove the company code from the sign-in screen and the panel; the saved cache is tied to the company id | `npm --prefix frontend test`: sign-in sends only username and password; a taken username is shown on its field in both forms; another company's cache is discarded | T031 | AC13, AC15, AC18 | 2 |
| T033 |  | End-to-end tests, README and the move without a code | e2e all pass; no "company code" left outside the history in `02-DOCS` | T032 | AC12, AC18 | 1 |
| T034 |  | Full gate, three independent reviews of T031 to T033, fixes | gate green in one run; no open blocker | T033 | all | 2 |
| T029 |  | Rehearsal on a copy of production, taken and restored by the owner | counts equal before and after, and the owner signs in to the copy with their usual username and password; result saved without personal data | T034 | AC12 | 1 |
| T035 |  | One sign-in for everybody: the staff route recognises a super admin, the panel's own form and route are removed, a super admin's username is reserved | tests for AC11, AC16, AC19, AC20 and AC21 seen failing and then green; full gate; three independent reviews | T030 | AC11, AC16, AC19, AC20, AC21 | 2 |
| T030 |  | Production move | **The owner's explicit yes that day.** Counts equal, `/api/health` 200, the owner signs in as staff and as super admin | T029 | AC12 | 2 |

### Interfaces

**T001** — Produces: `signedInApp({ now, origin }) -> { app, db, stop, cookie, staffId }` (as built: tests keep their own `withSession`). T004 to T006 change only this helper, not the route tests.

**T002** — Produces: `Company { id, name, code, dbName, status, createdAt }`; `normaliseCode(text) -> string | null`; `companies.findByCode(code)` and `findById(id)`, which never return a `provisioning` company.

**T003** — Produces: `staff.findForGate(id) -> { id, displayName, authVersion } | null` (null when disabled); `findByUsername` also returns `authVersion` and `disabled`; `findById` keeps finding disabled people, because old appointments name them.

**T004** — Produces: `createSessions<Subject>(db, collection)` with `create(subject, now)`, `resolve(id, now) -> { subject, touched } | null`, `destroy(id)`; `createLockout(db, collection)` with `reserve(key, now)`, `clear(key)`; `withHashSlot(task) -> result | BUSY`.

**T005** — Consumes: T002. Produces: `registry.servicesFor(dbName) -> Promise<CompanyServices>`; `res.locals.services`.

**T006** — Consumes: T003, T004, T005. Produces: `res.locals.staff`, `res.locals.company { id, name, code }`; errors `COMPANY_SUSPENDED` 403 and `COMPANY_MISMATCH` 409; request header `X-Company-Id`; `POST /api/auth/sign-in { companyCode, username, password }` → `200 { user: { id, displayName }, company: { id, name, code } }`; `GET /api/auth/me` → same body. The session is created with the `authVersion` read together with the password hash, so a sign-in that overlaps a reset is already outdated. A correct password clears the lockout even when the company is suspended.

**T009** — Consumes: `company.id` from T008's session. Produces: `OutboxEntry.companyId: string`; `useOutbox()` returns only the signed-in company's entries.

**T015 to T019** — Produce the `/api/admin` routes exactly as in the HTTP table of section 3. Creation receives only the staff model and the set-up step of a company, never its other services.

**T031 to T033 (amendment of 2026-12-28)** — They replace everything in this plan that mentions a company code.
- `companies.usernames: string[]` holds the normalised usernames of each company, with a unique multikey index `{ usernames: 1 }`. It is what makes a username unique across companies, and how sign-in finds the company. The accounts stay in each company's database.
- `companies.findByUsername(username) -> Company | null`, never `provisioning`. `companies.reserveUsername(id, username) -> boolean` is one `$addToSet`; false when another company holds it. `reserveUsername` drops unfinished creations that hold the name, as `rename` does.
- Creation inserts its record with the first username, so an abandoned creation is discarded by the same rule as names, and frees it.
- Adding staff reserves first and creates the account after. If the second step fails the name stays with that company, which can retry.
- `register-company -- "<name>"` copies the usernames that the database already has.
- Removed: `code`, `normaliseCode`, `findByCode`, `CODE_TAKEN`. `POST /api/auth/sign-in { username, password }`; `company` is `{ id, name }`. Lockout key: the normalised username.
- No data conversion: nothing with a company code was ever deployed.

## Review Workload Forecast

| Dimension | Forecast | Why |
| --- | --- | --- |
| Estimated changed lines | 4,000 to 5,500, more than half of them tests | 30 tasks across API, app, commands and e2e |
| Files / areas | about 90; T001 alone edits about 17 test files, mechanically | every route changes where it reads its services |
| Risk | highest tier 2: T004, T006, T008, T010, T015, T027, T030 | sign-in, secrets and production |
| Suggested delivery | one commit per task, straight to `main`; T001, T005 and T006 may pass 400 lines | far over the 400-line budget as a single change |

`rsc risk` works from paths and gives tier 1 to T005, T007, T019 and T020, although they hold the separation between companies. They get the three tier 2 reviews anyway. T015 and T030 are listed as tier 2 for the same reason, although their paths alone give 1.

`main` will hold unfinished work from T006 on: the new API needs a registered company, so **nothing can be deployed from `main` between T006 and T030**. An urgent production fix in that period starts from commit `a5e30c8`, the last one deployed.
