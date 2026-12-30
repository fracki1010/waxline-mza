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

## Before the release

1. The owner opens the Cloudinary account, accepts its terms and stores `CLOUDINARY_URL` in the secret store.
2. `deploy/deploy-api.sh` passes that secret to the service (not done yet).
3. One test photo against the real account: kept private, shown, deleted.
4. The API is released before the web.

## Decision queue

- `blocking` · T001 to T009 · tier 2. Question: does the owner accept the release? The owner saw the captures and asked to commit without push or release (2026-12-30). Open until the steps above are done.
