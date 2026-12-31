---
type: progress
title: "Progress: vehicle-details"
timestamp: 2026-12-30T22:00:00Z
---

# Progress: vehicle-details

Plan: [../plans/vehicle-details.md](../plans/vehicle-details.md) · Spec: [../specs/vehicle-details.md](../specs/vehicle-details.md)

## T001 to T009 (2026-12-30)

- status: built, reviewed and green on this computer. Committed locally on 2026-12-30 with the owner's yes. Not pushed, not released. Never run against the real Cloudinary.
- server: name, model, description, edit, and photos (clean, keep, show, delete) behind the staff gate. Without `CLOUDINARY_URL` the photo routes answer 424 and the rest works. Failures of the photo store log one fixed line, without detail.
- screens: add form, edit drawer, photos and enlarged photo; the name shows on the customer's page, list, search, sale and appointment.
- checks, one run after the last edit: backend 808 tests, frontend 562, end to end 32, lint, types, build, audit 0, `npm ci` in sync.
- container: the image builds, starts with 512 MB and answers health 200; four photos of 10 megapixels at once cleaned inside it, 193 MB in use by that test process.
- seen in a browser at 320, 375 and 1280 px, including a photo on its way.
- risk: tier 2 (`rsc risk`). Round 1, panel of three: no blocker, 9 findings, 8 fixed, 1 left as is (`.firebase/` and `frontend/.impeccable/` stay untracked; never use `git add .`). Round 2, one reviewer on the fixes: a photo removed while the vehicle was being saved was still sent; fixed with a test seen failing, plus two small points.
- found by looking at the captures, after the reviews: the description was cut at the right edge in both forms. Fixed; the 320 px test now also measures the group of fields, which hid it. This and the round 2 fixes had no third review.
- deviation: the largest photo the server decodes went from 25 to 10 megapixels, for memory. The app sends at most 1600 by 1600.
- not checked: the real Cloudinary (AC7, AC13 and AC17 against the account, and whether the free plan allows private downloads), a real phone's camera and gallery, HEIC photos, a slow connection.

## Test against the real Cloudinary (2026-12-31)

- status: PASS, with the owner's yes. Run from this computer with the server's own cleaning and photo store code, one invented 800 by 600 image and a made-up company and vehicle. The secret was read in memory only.
- seen on the free account: upload; shown with the same bytes; refused with 401 without a signature, with a wrong secret and with an expired link; 404 at the public addresses; a second upload does not replace the first; deleted, 404 afterwards, and deleting again is fine. Nothing was left in the account.
- the first two tries stopped before uploading: the stored value was incomplete, then had a wrong cloud name.
- not checked: the running server reading the secret, a real phone's camera and gallery, HEIC photos, a slow connection.

## Before the release

1. Done 2026-12-31: the owner opened the Cloudinary account and stored the value in Secret Manager as `waxline-cloudinary-url`.
2. Done 2026-12-31: the service account of the API may read that secret, and `deploy/deploy-api.sh` passes it as `CLOUDINARY_URL`.
3. Done 2026-12-31: one test photo against the real account, kept private, shown, deleted.
4. Done 2026-12-31: the API was released before the web.

## Release (2026-12-31)

- With the owner's yes, from `952c18c`, pushed to `main`. It publishes the vehicle details, both logos, the loading skeletons and version 1.0.0 with the update button.
- API: revision `waxline-api-00016-cq2`, all the traffic. Health 200; customers and photos answer 401 without a session; it starts with the Cloudinary value, no errors in its log.
- Web: `index-cVRUyWA5.js` and `index-BSXtihO6.css`. The 12 published files are identical to the build. In a clean browser at 375 px the sign-in opens, with and without connection, without overflow or page errors.
- To go back: the web first (previous version in Firebase Hosting, `index-CZtSLs6X.js`), then the API (revision `waxline-api-00015-8h8`). Data saved meanwhile stays; the old screens do not show it.
- not checked: anything behind the sign-in in production, a photo through the live server, a real iPhone.

## Decision queue

- `blocking` · T001 to T009 · tier 2. Question: does the owner accept the release? The owner saw the captures and asked to commit without push or release (2026-12-30). Closed on 2026-12-31: the owner said yes to the release after the test photo.
