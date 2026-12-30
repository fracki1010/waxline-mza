# SDD decisions (append-only)

## 2026-11-24 — Stack and deployment
- Options: React+Vite+Supabase (proposed), Next.js+Supabase, MERN. Chosen by the human: MERN with Vite, TypeScript, TanStack Query, Zustand.
- Why: human preference. Backend runs on the human's own server, frontend on Firebase Hosting (two deployables, cross-origin, so CORS and HTTPS are required).

## 2026-11-24 — Scope order
- Staff only creates appointments for now; customer self-booking is later.
- Login for staff is a separate, earlier feature (`staff-auth`) so appointments are born protected. Appointments follow as a later feature.

## 2026-11-24 — Workflow
- Commits go straight to `main`; execution mode is automatic (ASDD autopilot).

## 2026-11-24 — Constitution v1.0.0 (provisional)
- Autopilot assumptions taken: npm as package manager, Vitest as test runner, 70% coverage floor, monorepo `backend/` + `frontend/`, Conventional Commits without emoji, argon2/bcrypt hashing. Listed as `review-after` in `progress/staff-auth.md`.

## 2026-11-24 — Spec staff-auth drafted
- Scope: sign in, stay signed in, sign out, lockout. Out: roles, account screens, reset, 2FA.
- Objection recorded, not blocking: managed sign-in (Firebase Authentication) would avoid storing passwords; kept own accounts per the owner's MERN choice (constitution 16).

## 2026-11-24 — Plan staff-auth
- Sessions: server-side in MongoDB, opaque id in an HttpOnly Secure SameSite=Lax cookie. Chosen over stateless tokens so sign-out and revocation are real.
- Deployment: front end and API under one registrable domain (Option A) so the cookie is first-party. Option B (different domains, token in page storage) only as a recorded exception.
- Passwords: argon2id.
- Isolation: straight on main, no worktree (owner's workflow decision; no other session in this folder).

## 2026-11-24 — Domain confirmed
- The owner has a domain, so deployment Option A (same registrable domain) is viable. Spike S0 (iPhone check) still pending.

## 2026-11-24 — Deployment moved to Firebase (constitution v1.1.0)
- Options: own server + Firebase front (two origins), Cloud Run + Atlas behind Hosting, Firestore + Firebase Auth. Chosen by the owner: Cloud Run + Atlas, keep MERN.
- Why: one origin makes the session cookie first-party and removes CORS and domain setup. Verified in Firebase docs: Hosting forwards only the `__session` cookie to Cloud Run and Cloud Run rewrites need a billing account (Blaze).
- Consequence: the `204.168.212.79` server is no longer used for this app; spike S0 is now task 0 on a real iPhone.

## 2026-11-24 — Delivery
- Owner chose one work-unit commit per slice directly on main for staff-auth (no size exception, no PRs). Tier-2 slices still need the owner's approval before they count as done.

## 2026-11-25 — Backend test database is Docker mongo:7, not an in-memory binary  (feature: staff-auth, task: T002)
Context   — the plan asked for an in-memory MongoDB; no local mongod exists and downloading a binary was not approved.
Options    — mongodb-memory-server (downloads a mongod binary), Docker container from the already-pulled `mongo:7`, a mocked driver.
Decision   — a real MongoDB in Docker on 127.0.0.1:27018 (`scripts/test-db.sh up|down`), started by the backend `pretest` script.
Why        — real index and TTL behaviour with no download. Cost: tests and the pre-commit hook need Docker running.

## 2026-11-25 — Git hooks live in .githooks  (feature: staff-auth, task: T002)
Decision   — `core.hooksPath` is `.githooks` (repo-local, not shared by `git clone`); `.githooks/pre-commit` runs lint, typecheck and tests in both packages. rsc had installed no git hooks, so nothing is bypassed.

## 2026-11-25 — Secrets ignore rules appended to the root .gitignore  (feature: staff-auth, task: T002)
Decision   — `.env`, `.env.*` (except `.env.example`), `node_modules/`, `dist/`, `coverage/` appended below a "not managed by rsc" comment. `rsc repair` may rewrite that file; re-check it after any repair.

## 2026-11-25 — Lockout store shape and shared username key  (feature: staff-auth, task: T005-T006)
Context   — the plan gave `isLocked/recordFailure/clear` without saying how they reach the database, and the lockout and the staff lookup both need the same normalised username.
Options    — module-level functions with a global db, a factory taking `db`, a class.
Decision   — `createLockout(db)` returns the three functions; `ensureLockoutIndexes(db)` creates the TTL index; `normaliseUsername` lives in `services/username.ts` and is reused by T018.
Why        — explicit dependency like `createApp`, testable with `startTestDb`, and one definition of the key. The dead duplicate-key retry was removed: MongoDB retries `_id`-equality upserts itself (checked on mongo:7).

## 2026-11-25 — Invalid clock fails closed in every time-dependent service  (feature: staff-auth, task: T007-T008)
Context   — a NaN `now` is stored by the Mongo driver as 1970, which made every session resolve as valid and a lockout never lock. The lockout review had called it a nit; the sessions review showed it is a fail-open.
Decision   — `assertValidNow` in `services/clock.ts` throws `TypeError`; called by `sessions.create/resolve` and `lockout.isLocked/recordFailure`. `create` also rejects a `staffId` that is not a non-empty string.
Why        — fix the bug class, not the line. Routes must treat a thrown TypeError as a 500 that denies access, never as "allow".

## 2026-11-25 — Reserve the sign-in attempt before verifying it  (feature: staff-auth, task: T009-T010)
Context   — the first route counted a failure after the argon2 check; the security review measured 8 guesses per window instead of 5 with waves of 4 concurrent requests, which breaks AC7.
Decision   — `lockout.reserve(username, now)` increments atomically and says whether the attempt may proceed; success calls `clear`. `isLocked` and `recordFailure` were removed. The server also refuses to start without `MONGODB_URI` and `ALLOWED_ORIGINS`, and `TRUST_PROXY` was dropped.
Why        — the check must be the write, otherwise concurrency defeats the limit. Fail loudly at startup instead of serving 403 on every browser POST.
Accepted   — anonymous traffic can fill the cap of 4 verifications (plan risk 13); unauthenticated unknown `/api/**` paths answer 401, not 404, so the route list is not revealed.

## 2026-11-25 — First account is created by a TTY-only CLI with a 10-character minimum  (feature: staff-auth, task: T011)
Context   — the spec has no account screens; the owner creates the first account outside the app, and the password must never reach argv, environment, logs, a pipe or shell history.
Decision   — `npm --prefix backend run create-staff -- <username> <displayName>` (built then run from `dist/`): the password is typed twice on a muted TTY prompt (one readline, no history; Ctrl-C and Ctrl-D end with "Cancelled", exit 1); non-TTY stdin is refused. `createFirstStaff` normalises with `normalizePassword`, rejects fewer than 10 UTF-16 units after NFKC, then ensures indexes, hashes and inserts. Only fixed messages are printed; every other error prints a generic line because driver errors can embed the connection string. Exit 0 on success, 1 on any failure.
Why        — the length floor of 10 is a product assumption (no strength policy beyond it); normalising through the same helper keeps the account signable on every device.
Accepted   — the CLI file is excluded from coverage; its prompt was checked by hand in a real pty (success, mismatch, Ctrl-C, Ctrl-D, secret never in output), not by the suite. The npm script rebuilds the backend first and needs `tsc`: T015 must decide whether the image ships `dist` and a way to run it, or the owner runs the script from a checkout.

## 2026-11-25 — Hand-written service worker with a build-injected precache and an /api bypass  (feature: staff-auth, task: T012)
Context   — constitution 20 needs an installable PWA that fails clearly offline; staff share phones, so the worker must never keep authenticated content.
Decision   — `frontend/public/sw.js` ignores every `/api/**` request (case-insensitive, any method), every non-GET and every cross-origin request, so the network and the server's `no-store` decide. Navigations are network-first with the cached `/` as fallback and are never stored; only content-hashed `/assets/*` files are cache-first, stored only when the response is ok, basic and not HTML (Hosting's SPA fallback could answer a removed hash with HTML). A Vite plugin (`frontend/swInject.ts`, on `writeBundle`) injects the cache name (hash of the asset names) and the precache list (`/`, manifest, icons, every built asset) so the shell loads offline and each deploy ships a new worker; old caches are deleted on activate. No dependency added. `apiFetch(path, init?, options?)` accepts only `/api/` paths (no `..`, no backslash), sends `cache: "no-store"`, maps 401 to `SessionLostError` unless `expectSessionLoss: false`, and maps a failed request to `NetworkError`.
Why        — a plugin dependency would be more code than 40 lines we can test; the invariant "nothing under /api is intercepted" is simple enough to prove with mutation tests.
Accepted   — icons are solid-colour placeholders; the worker was tested only against fakes (no real browser install, offline launch or Hosting `cleanUrls` check yet: T016 does it on the real URL); `%2e%2e` is not decoded by the `..` check (same-origin relative path, no escape).

## 2026-11-25 — The session lives only in TanStack Query and every end of session wipes the rest  (feature: staff-auth, task: T013-T014)
Context   — staff share phones; a late `/me` answer, a failed sign-out call or a cached query could show the previous member's screen or data.
Decision   — the session is the query `["session"]` (401 resolves to `null`, not an error; `staleTime: 0`, `refetchOnMount: false`, refetch on focus, reconnect and `pageshow` from the back/forward cache; `retry: 1`, 500 ms). Sign-in and sign-out cancel any in-flight session fetch before setting the cache; sign-out, a 401 from `/me`, a 401 from any other call and sign-in remove every non-session query; mutations use `gcTime: 0`. The error screen shows only when there is no data, so a failed background refetch keeps the app visible. Sign-out always wipes locally; if the server call is not confirmed (network failure, timeout, any non-2xx other than 401) the sign-in screen says so, because the 14-day cookie may still be valid. Every request has a 15 s timeout (`AbortSignal.timeout`, a caller signal is combined). The password is kept in the input after offline, timeout, busy, validation and generic errors, and cleared after wrong credentials and lockout. No router and no Zustand: nothing here is UI state beyond the sign-out notice, held outside the cache.
Why        — server data only in TanStack Query (constitution 3); an async response must never overwrite a newer session state.
Accepted   — a failed password stays in the mutation variables while the form is mounted (memory only, not in the DOM); `messages.sessionExpired` is defined but not shown (expiry just returns to sign-in); no offline banner; focus management, `aria-describedby` and landmarks go to T019; real bfcache and password-manager behaviour not checked; a sign-out answered 401 counts as confirmed (the server session is already gone).

## 2026-11-26 — Accessibility and offline behaviour of the sign-in screens  (feature: staff-auth, task: T019)
Context   — constitution 19 and 20: keyboard-navigable, visible focus, labelled controls, 44 px targets, a clear message offline. Staff use an installed PWA on shared phones.
Decision   — every top-level screen is a `<main>` with an `h1` that takes focus on mount; after a failed sign-in focus goes to the password input (wrong credentials), to the first empty field (validation) or to the alert (anything else), and `aria-describedby`/`aria-invalid` appear only on the fields the error concerns. Submit and Salir use `aria-disabled` plus a same-tick ref guard instead of `disabled`, so focus is kept and Enter still reaches the guard; pending labels read "Ingresando…" and "Saliendo…". The first-load error screen focuses its heading; the loading screen takes focus only after a Retry. The offline banner is an always-mounted `role="status"` paragraph after the `h1`, filled only when the browser reports offline or the session refetch failed with a `NetworkError` (never for a 500), and says "Conexión restablecida." until the next state change. Mutations use `networkMode: "always"`: React Query would otherwise pause them while the browser reports offline, leaving sign-in spinning and sign-out never wiping local state. `axe-core` 4.14.0 (exact, dev only) runs on a container, so page-level rules do not apply: each state also asserts one `main` and one `h1`, and a negative control proves axe can fail.
Why        — the keyboard and screen-reader path is the same path the owner and staff use at the counter; the two bugs found while writing red tests (paused mutations offline, a same-tick double sign-out) were real.
Accepted   — `role="alert"` plus a focus move can announce an error twice (needs a real screen reader, T016); no automatic retry of an unconfirmed server sign-out; no `h1:focus` styling, forced-colors or dark mode; `color-contrast` is off in jsdom, so the ratios (pending button 6.1:1, alert 7.3:1, banner 9.95:1, focus ring 6.2:1) were computed by hand, not measured; 44 px targets and the focus ring are only checked on the stylesheet text.

## 2026-11-26 — API ships as a Cloud Run container behind a Hosting `/api/**` rewrite, configured by a deploy script  (feature: staff-auth, task: T015)
Context   — constitution 22-25: one origin, Cloud Run behind Hosting, Atlas through a secret, the `__session` cookie is the only one Hosting forwards.
Decision   — `backend/Dockerfile` (node:24-slim, multi-stage, runs as `node`, `node dist/server.js`, no env baked in). `firebase.json` rewrites `/api/**` to the Cloud Run service `waxline-api` in `us-central1` before the SPA fallback, and serves `/sw.js` and `/index.html` with `no-cache`. `.firebaserc` points at `waxline-mza`. `deploy/deploy-api.sh` holds the Cloud Run flags and their reasons: concurrency 4 (the argon2 cap per instance), max-instances 2 (cost and flood cap), min-instances 0 (owner decides cost against cold starts), `MONGODB_URI` from Secret Manager secret `waxline-mongodb-uri`, `ALLOWED_ORIGINS` from the Hosting origin.
Why        — one script keeps flags and their why-comments together; secrets are injected at run time and never stored in the image or the repo.
Accepted   — `backend/package-lock.json` was regenerated with npm 11.19.1 because the image's npm rejected the committed lock (two optional beta entries and `peer` flags; no version changed); the Hosting origin `https://waxline-mza.web.app` is a placeholder to confirm; the script is untested against gcloud; the rewrite is unexercised on a live URL (T016); Atlas and the secret do not exist yet.

## 2026-11-26 — Owner keeps Cloud Run minimum instances 0 and the Hosting origin  (feature: staff-auth)
Context   — two items left open in the T015 and T016 ledger: min-instances (cost against cold start) and the Hosting origin in `ALLOWED_ORIGINS`.
Decision   — min-instances stays 0, and `ALLOWED_ORIGINS` stays `https://waxline-mza.web.app`. Both values are the defaults in `deploy/deploy-api.sh`.
Why        — the owner answered "bien vamos con eso" and then "si" to the proposed values. The reasons were not stated in the chat.
Accepted   — Atlas network access stays at 0.0.0.0/0 (plan risk 3). A fixed egress is still an open option for later.

## 2026-12-17 — Product stock never goes below zero; the app clamps at 0  (feature: cost-and-stock-usage)
Context   — the stock sheet no longer has a "sumar o restar" input, and its stepper cannot go below zero. The open question was whether stock may go negative, which would change the below-zero refusal test.
Decision   — stock stays at 0 or above. A product change that would go below zero is refused with `INSUFFICIENT_STOCK` (backend, `product.ts`), and the stepper clamps at 0 (`ProductList.tsx`). A sale that needs more stock than there is is refused with `INSUFFICIENT_STOCK` and changes nothing (`sales.ts`).
Why        — the owner said "stock en 0, no hay negativo". The backend already enforces it with a conditional decrement, so the e2e product test does not need a below-zero step.
Accepted   — the e2e below-zero refusal step stays removed from `stock-sales.spec.ts`; the sales path keeps covering the refusal.

## 2026-12-22 — One database per company, and a super admin who only administers  (feature: super-admin)
Context   — the owner wants to control several companies from one panel; the app today serves one car wash with no notion of company or role.
Options    — for data: one shared database with a company field, or one database per company. For the super admin: administer companies only, or also see their operational data.
Decision   — one database per company, plus a separate control database for companies, super admin accounts and activity, all on the same cluster. The super admin administers companies and their staff accounts and cannot see operational data.
Why        — the owner stated that each company has its own database and answered "Empresa" to the scope question. Separate databases mean a missing filter cannot expose another company's data.
Accepted   — schema changes must be applied to every company database; constitution principle 15 needs an amendment before building. The spec is a draft, not approved.

## 2026-12-22 — Staff sign in with a company code  (feature: super-admin)
Context   — with several companies, the app must know which one a person belongs to before checking their password.
Options    — usernames unique across all companies (recommended to the owner), or a company code typed at sign-in.
Decision   — a company code. Usernames are unique only within a company, and failed attempts are counted per company and username.
Why        — the owner answered "Código de empresa". The reason was not stated.
Accepted   — one more field at sign-in, remembered by the device; the current staff must be given a code when their car wash becomes the first company.

## 2026-12-22 — Company resolved once in the session gate; the current database is registered, not copied  (feature: super-admin, phase: plan)
Context   — the owner approved the super admin spec. The app builds all data access from one database at startup, and the current car wash must keep its data.
Options    — pass the company to every data call, or bind the services to the company in the session gate. Copy the current data into a new database, or point the first company at the existing one.
Decision   — the gate resolves session, company and account, and hands routes services already bound to that company's database. Sessions, lockouts, companies, super admins and activity live in the control database. The first company points at the existing database. A version number on each account, stored in its sessions, ends them on disable or reset. Constitution amended to v1.2.0 (15 superseded by 26).
Why        — a forgotten filter cannot leak data; no data is moved, so going back means redeploying the previous release; one atomic write revokes every session.
Accepted   — staff and super admin cannot be signed in at once in the same browser (Hosting forwards one cookie); offline changes queued before the update are never sent, so phones must be synced first; Atlas free and Flex tiers stop at 500 collections, about 60 companies.

## 2026-12-22 — Super admin accounts reuse the staff account model (feature: super-admin, task: T002)
Context   — super admin accounts need the same username, password and version rules as staff accounts.
Options   — a second model with copied rules; the same model on another collection.
Decision  — `createStaffModel(db, collection)` serves both; `models/admin.ts` exposes only create and the two lookups.
Why       — one place for the rules. The accounts stay apart because they live in different databases and collections.

## 2026-12-22 — A session subject may not use the session's own field names (feature: super-admin, task: T004)
Context   — the subject is stored flat in the session document, so sessions already open in production keep working.
Options   — nest the subject under its own key; keep it flat and refuse the reserved names.
Decision  — flat, with `_id`, `createdAt`, `lastUsedAt` and `expireAt` refused.
Why       — nesting would sign everybody out on the next deploy.

## 2026-12-22 — A company database that is down answers 500, also at sign-in (feature: super-admin, task: T006)
Context   — an existing code then answers differently from an unknown one, which answers 401.
Options   — hide it behind the generic 401; answer 500.
Decision  — 500.
Why       — a 401 would tell people with the right password that it is wrong. The code is an identifier, not a secret.

## 2026-12-23 — `create-staff` is replaced by `create-admin` (feature: super-admin, task: T014)
Context   — staff accounts will be created from the panel; the panel itself needs a first account.
Options   — keep both commands; replace the old one.
Decision  — `npm --prefix backend run create-admin -- <username> "<displayName>"` writes to the control database with the same hidden prompt and password rules. `create-staff` is gone; older entries that name it stay as history.
Why       — a command that writes staff to the database in `MONGODB_URI` would skip the company list and the activity record.
Accepted  — until the panel can create accounts (T017, T019) there is no supported way to add a staff member from this working copy.

## 2026-12-23 — A refusal or sign-out on one side keeps the other identity's live session (feature: super-admin, task: T015)
Context   — staff and super admin share the only cookie Hosting forwards, and the staff app keeps asking in the background and retries a sign-out made offline.
Options   — clear the cookie on any refusal, as before; keep it while it belongs to a live session of the other identity.
Decision  — keep it. Only a successful sign-in ends the other identity's session.
Why       — an open staff tab would otherwise sign the super admin out without anyone asking. Neither identity is ever accepted as the other.

## 2026-12-28 — Staff sign in without a company code  (feature: super-admin)
Context   — the owner saw the code field during the rehearsal and rejected it: the app has to know the company from the user.
Options    — usernames unique across all companies; or repeated usernames, asking for the company when two match.
Decision   — unique usernames. It replaces "Staff sign in with a company code" (2026-12-22).
Why        — the owner answered "Sí, usuario único". The sign-in screen stays as in production, and only the super admin, who creates every account, ever sees that a username is taken.
Accepted   — two companies cannot both have a "juan". The code in `08289a7` still uses the company code and has to change before the move.

## 2026-12-29 — One sign-in for staff and super admin  (feature: super-admin, task: T035)
Context    — in production the owner signed in twice on the staff form, looking for the panel. The two forms looked alike.
Options    — a link between the two forms; or one form where the server recognises the account.
Decision   — one form at "/", and the panel's own form and route are removed. A super admin's username is only theirs: it never falls back to a staff account with the same name, and no company can create one.
Why        — the owner asked for "un solo ingreso". It replaces the assumption that the panel has its own sign-in (2026-12-22).
Accepted   — a staff account that shares the name cannot sign in; `create-admin` and `register-company` do not warn about it. Whoever knows a super admin's username can keep it locked, as before.

## 2026-12-30 — Vehicle photos are kept in Cloudinary  (feature: vehicle-details)
Context    — vehicles get photos, and the app had nowhere to keep files.
Options    — a private Google Cloud space in the project already in use (under 1 dollar a month); or Cloudinary (free plan with 25 credits, next plan 99 a month).
Decision   — Cloudinary, with restricted photos that always reach the phone through Waxline's own server.
Why        — the owner chose it ("Vamos a poner las fotos en cludinary"). Direct links were ruled out because Cloudinary's signed links are not described as expiring.
Accepted   — one more outside service holds customers' photos, in the United States, and the traffic is paid twice.
