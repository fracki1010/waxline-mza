---
type: feature
author: Franco
branch: fix/impeccable-quick-fixes
status: in-progress
timestamp: 2026-12-23
---
# Signing out offline must last

## Intent

Signing out without a connection came undone: on reconnect the app read `/me`, the server session was still valid, and the person was signed in again. On a shared phone someone else could use that account. This restores the staff sign-in criterion "the previous session no longer grants access on that device" (`../sdd/specs/staff-auth.md`).

## Scope

In: the staff app remembers an unconfirmed sign-out and finishes it by itself. Out: any backend change, the super admin work on `main`, the deploy, which needs the owner's yes. The owner approved the commit and the push of the branch on 2026-12-23.

## Behaviour

- The sign-out is remembered on the device before the request is sent, and survives closing the app.
- Until the server confirms it, the app never reads the old session and sends no queued work with it. The sync worker retries on start, on reconnect, on return to the app, with backoff and every minute.
- Signing in first ends the old session. If that fails, the sign-in is refused with the usual message.
- Queued offline work waits for the next sign-in, as it already did after an online sign-out.
- Limit: the server can only be told while the app is open with a connection.

## Checklist

- [x] The old session does not come back on focus, on refetch or after a restart. Proof: unit tests.
- [x] The worker finishes the sign-out before anything else. Proof: unit tests.
- [x] A sign-in after an unconfirmed sign-out works and lasts. Proof: unit tests.
- [x] The server refuses the old cookie after reconnecting. Proof: e2e.
- [x] A queue already being sent stops, a retry by hand sends nothing, and other open tabs sign out too. Proof: unit tests.
- [x] Independent review.

## Evidence

2026-12-23, local only.

- Ten new tests failed first on the reported behaviour. Frontend 287/287, lint, typecheck and build clean, no advisories in production dependencies. Backend unchanged, not rerun.
- E2E 20/20 against a local API, including the new offline sign-out test.
- Browser at 375x812, same walk on both versions with the server refusing the sign-out. Before: the person is back inside after reconnecting and after reopening the app. After: the sign-in screen stays, the server refuses the old session once it is reachable again without anyone touching the app, and a new sign-in lasts after a reload.
- `rsc risk`: tier 2 (sign-in). Three fresh reviewers (correctness, security, tests), no blocker; 14 of 17 deliberate breakages caught, one of the three others now covered. Their fixes had failing tests first, not a second review.

### Production deploy

2026-12-23, on the owner's yes: `a5e30c8` built in its worktree and published with `firebase deploy --only hosting`. The API was not deployed.

- Live files are byte-identical to the build: `index-BWMzyALR.js` (before: `index-C5etEeGL.js`), `index-B6EobOWj.css` (unchanged). No super admin code in the bundle.
- `/` and `/api/health` return 200; the API still answers 401 without a session.
- Headless Chromium at 375x812, signed out: sign-in screen renders, the service worker activates, the app opens offline.
- Not checked: signing out offline with a real account on production, a real iPhone.

## Left as is

- If the server answers the sign-out with an error, signing in is refused too. Both need the same database, so a sign-in would fail anyway.
- Two tabs could each send the sign-out; a very late answer could end a sign-in made in between. The person signs in again.
- With browser storage blocked, the sign-out is remembered only while the app is open.
- Existing before this change: queued offline work stays on the phone after signing out and is sent under the next person who signs in.

## Next

Bring the fix into `main`, where the uncommitted super admin work conflicts in five files.
