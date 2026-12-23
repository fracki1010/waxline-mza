---
type: feature
author: Franco
branch: fix/impeccable-quick-fixes
status: done
timestamp: 2026-12-23
---
# Quick fixes from the app review

## Intent

Fix five daily annoyances found in the 2026-12-23 review of the staff app, on top of the last deployed version (`a786e98`), so they can ship before the super admin work.

## Scope

In: the five items below. Out: the rest of the review, any backend change, the super admin work on `main`, and the deploy, which needs the owner's yes.

## Checklist

- [x] Stock sheet: the minus, plus and close icons are visible. Proof: icon width measured in the browser.
- [x] Quantities read "40 unidad" and "5000 ml", with a comma for decimals. No thousands dot, because "5.000" is how the old format wrote five. Proof: unit test and browser.
- [x] The agenda says "En curso" only while the appointment runs; the next one says "Próxima". Proof: unit tests around the start and end times.
- [x] Cancelling an appointment and voiding a sale ask first, naming which one. Proof: tests for yes and no.
- [x] Every form field is at least 16 px. Proof: sizes measured on every form in the browser.

## Evidence

2026-12-23, local app and API, never production.

- Tests: frontend 273/273 (247 before), lint, typecheck and build clean. Each fix had a failing test first. Backend unchanged.
- Browser at 375x812: stock sheet icons 24 px wide in 40 and 48 px buttons; "40 unidad", "5000 ml"; every field measured in 17 screens and forms is at least 16 px; "Próxima" at 09:59:59, "En curso" from 10:00 to 10:59:59, nothing at 11:00, and the label moves on by itself with the agenda open; answering no to either question sends nothing, answering yes voids the sale once and the stock comes back.
- E2E: 18/19. The projection test fails before 10:00 because its text expects one appointment and today's 10:00 one is upcoming too. It is in the deployed version as well; its fix is part of the uncommitted work on `main`.
- `rsc risk`: tier 1. One fresh reviewer, no blocker. Fixed: the sale question claimed stock comes back even when the sale took none; the agenda label went stale on an open screen. The fixes had tests and a browser check, not a second review.

## Deploy

2026-12-23, on the owner's yes: `acef4f4` built in its worktree and published with `firebase deploy --only hosting`. The API was not deployed.

- Live files are byte-identical to the build: `index-C5etEeGL.js` (before: `index-sWM5wgDv.js`), `index-B6EobOWj.css` (unchanged). No super admin code in the bundle.
- `/` and `/api/health` return 200; the API still answers 401 without a session.
- Headless Chromium at 375x812, signed out: sign-in screen renders, the new service worker activates, the app opens offline.
- Not checked: the five fixes signed in on production, a real iPhone.

## Next

Nothing pending here. The rest of the review is not started.
