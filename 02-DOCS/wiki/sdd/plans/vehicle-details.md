---
type: plan
title: Plan — Vehicle name, description and photos
description: Contracts, data, flow, tests and tasks for vehicle name, description, editing and private photos kept in Cloudinary.
tags: [sdd, plan, customers, vehicles, photos]
timestamp: 2026-12-30T02:30:00Z
topic: sdd
slug: vehicle-details
status: approved
---

# Plan — Vehicle name, description and photos

> Spec: [../specs/vehicle-details.md](../specs/vehicle-details.md) (approved 2026-12-30) · Constitution: [../constitution.md](../constitution.md) v1.2.0

## 0. Global Constraints
- Limits: name 60, model 100, description 500 characters; 6 photos per vehicle; 1 MB (1,048,576 bytes) per photo.
- Errors use `{ "error": { "code", "message" } }`. Never answer 502, 503 or 504: the app reads them as "no connection".
- Company data is reached only through `res.locals.services`. A vehicle or photo that is not in this company, or not under that customer, answers 404 `NOT_FOUND`, the same as one that does not exist.
- No Cloudinary address, public id, key or error text ever reaches a response or a log.
- Stored vehicles are never migrated. A vehicle without the new fields must keep working everywhere.
- Code, comments and documents in English; UI copy in Spanish, in `shared/messages.ts`.
- No commit, no push, no release, no request to the real Cloudinary.

## 1. Context
- `POST /api/customers/:id/vehicles` exists and is idempotent on `clientId`. There is no vehicle edit route.
- Vehicles waiting on a phone carry `{ plate, model, clientId, vehicleTypeId? }` and no name (AC5).
- The API answers `Cache-Control: no-store` to everything, and the service worker never touches `/api/`. Photos inherit both (AC12, AC16).
- `express.json` only reads JSON, limited to 10 kB, so photos need their own reader on their own route.

## 2. Architecture
```text
phone: choose → reduce to JPEG → PUT photo ─┐
                                            ▼
        customers route (session, company, vehicle, limits)
                    │                    │
          clean image (sharp)      vehicle document { photos: [{ id }] }
                    │
              photo store ──► Cloudinary (type "authenticated")
```
- **Photo store** (`services/photo-store.ts`): the only code that knows Cloudinary. Contract:
  - `put(key, jpeg) -> void`, never overwrites; `get(key) -> Buffer | null`; `remove(key) -> void`, succeeds when it is already gone.
  - Any other result, or no answer in 10 s, throws `PhotoStoreError`, which carries no detail.
  - Built with `fetch` and `node:crypto`, no Cloudinary package: three signed requests do not justify one.
- **Clean image** (`services/clean-photo.ts`): `cleanPhoto(bytes) -> Buffer | null`. Decodes with `sharp`, applies the orientation, fits it in 1600 px, and writes a JPEG without metadata. `null` when it is not an image, is over 10 megapixels (the app sends at most 1600 by 1600; four larger decodes at once came near the server's memory), or stays over 1 MB. `sharp` is the one new dependency: checking and rewriting a hostile image by hand is not safe.
- **Decision that matters:** photos pass through the API in both directions. Direct links would be cheaper, but Cloudinary's signed links are not described as expiring.

## 3. Interfaces
Vehicle JSON everywhere: `{ id, plate, name: string | null, model: string, description: string, vehicleTypeId, photos: [{ id }] }`. `model` is `""` when absent, because older app versions expect text.

| Route (all need a staff session) | Request | Answers |
| --- | --- | --- |
| `POST /api/customers/:id/vehicles` | adds optional `name`, `model`, `description`; plate required, and at least one of name or model | 201 / 200 replay / 400 |
| `PATCH /api/customers/:id/vehicles/:vehicleId` | `{ name, model, description }`, name required; plate and type are ignored if sent | 200 vehicle / 400 / 404 |
| `PUT /api/customers/:id/vehicles/:vehicleId/photos/:photoId` | JPEG bytes, `Content-Type: image/jpeg`; `photoId` is a UUID made on the phone | 201 vehicle / 200 if already there / 400 `INVALID_PHOTO` / 409 `PHOTO_LIMIT` / 413 / 424 `PHOTOS_UNAVAILABLE` |
| `GET …/photos/:photoId` | — | 200 `image/jpeg` with `X-Content-Type-Options: nosniff` / 404 / 424 |
| `DELETE …/photos/:photoId` | — | 200 vehicle / 404 / 424 |

Configuration: `CLOUDINARY_URL` (`cloudinary://key:secret@cloud`), optional. Without it every photo route answers 424 and the rest works. `CLOUDINARY_API_BASE` exists only for the local stand-in and defaults to `https://api.cloudinary.com`; `http` is accepted only for localhost.

## 4. Data & flow
- `VehicleDoc` gains optional `name`, `description` and `photos: [{ id, createdBy, createdAt }]`. An edit also records `updatedBy` and `updatedAt`.
- Store key: `waxline/<companyId>/<vehicleId>/<photoId>`.
- **Add:** find the vehicle → already has the id? 200 → already 6? 409 → clean → put → add to the document only if it has fewer than 6 and not this id. If that last step refuses because of the limit, remove the stored photo and answer 409.
- **Delete:** remove from the store first, then from the document. If the store fails, the photo stays and the answer is 424, so a photo is never reported as deleted while it still exists.
- **Phone:** reduce with the browser's own decoder and canvas to 1600 px JPEG, lowering quality until it is under 1 MB. Unreadable file → clear message.
- **Load with photos:** save the vehicle, take its id from the answer, then send photos one at a time. Without connection and with photos chosen, nothing is queued: the form says photos need a connection.

## 5. Testing strategy
| Criteria | Level | Fakes |
| --- | --- | --- |
| AC1–AC4, AC10, AC14, AC15, AC17–AC19 | component | network |
| AC3–AC6, AC8–AC13, AC18 | API on the real test database | photo store in memory |
| AC7, AC9 | unit, with a real JPEG that carries GPS data | nothing |
| AC7, AC13, AC17 store side | unit of the store against a local HTTP stand-in that checks the signature, type and key | Cloudinary |
| AC2, AC4, AC7, AC13, AC19 | end to end on a phone size | Cloudinary stand-in |
| AC7, AC13, AC17 | by hand against the real account before the release | nothing |

## 6. Risks
1. **The free plan may not allow private downloads.** Impact: photos cannot be shown. Checked first with the real account; only the store changes.
2. **The image package needs a native binary.** Impact: the container does not start. Mitigation: build the image locally and start it before the release.
3. **A photo stays in Cloudinary without a vehicle** if the server dies between the two steps of adding. Impact: an unseen photo that takes space. Accepted: it is private and nothing lists it.
4. **The customer's page downloads full photos** (up to 1 MB each). Mitigation: they load only when they come into view. A smaller copy is worth adding if it proves slow.
5. **Release order:** the API goes first, because the new app sends vehicles without model. `deploy-api.sh` needs the new secret in its list, added at release time once the secret exists.

## Tasks
<!-- generated by tasks on 2026-12-30; IDs are stable, do not renumber -->

| ID | [P] | Task | Done-check | Depends-on | Trace | Risk |
| --- | --- | --- | --- | --- | --- | --- |
| T001 |  | Accept and return name, model and description; add the edit route | `customers.test.ts` and `customer-detail.test.ts` green with new cases | — | AC1, AC2, AC3, AC4, AC5, AC6 | 1 |
| T002 |  | Clean a photo and refuse what is not one | `clean-photo.test.ts` green: GPS gone, orientation kept, fake refused | — | AC7, AC9 | 1 |
| T003 |  | Photo store for Cloudinary and its configuration | `photo-store.test.ts` and `config.test.ts` green against the stand-in | — | AC7, AC13, AC17, AC18 | 1 |
| T004 |  | Add, show and delete photos | `vehicle-photos.test.ts` and `access-matrix.test.ts` green, two companies and seven simultaneous photos included | T001, T002, T003 | AC8, AC9, AC10, AC11, AC12, AC13, AC18 | 1 |
| T005 |  | Name, model and description in the form, the customer's page, search, sale and appointment | component tests green | T001 | AC1, AC2, AC3, AC14, AC15 | 1 |
| T006 |  | Edit vehicle drawer | component tests green | T005 | AC4, AC14 | 1 |
| T007 |  | Reduce, send, retry, show, enlarge and delete photos | component tests green | T004, T006 | AC7, AC8, AC10, AC13, AC14, AC16, AC18 | 1 |
| T008 |  | End to end with the stand-in, captures at 320, 375 and 1280 px, accessibility | `npx playwright test` green, captures looked at | T007 | AC2, AC4, AC7, AC13, AC19 | 1 |
| T009 |  | All done-checks pass, full gate green, container starts | `gate.sh` clean; `docker run` of the image answers | all | all | — |

**T004 — Interfaces**
- Consumes: `cleanPhoto(bytes: Buffer): Promise<Buffer | null>`; `PhotoStore { put(key, jpeg): Promise<void>; get(key): Promise<Buffer | null>; remove(key): Promise<void> }`; `AppDeps.photos?: PhotoStore`.
- Produces: the photo routes of section 3.

## Review Workload Forecast
| Dimension | Forecast | Why |
| --- | --- | --- |
| Estimated changed lines | 1,300 to 1,700, about half tests | five routes, one outside service, one new drawer |
| Files / areas | about 25 | customers in both packages, sale, appointment, e2e |
| Risk | tier 1 by path; reviewed with three reviewers because it holds customers' photos | the paths do not show it |
| Suggested delivery | straight on `main`, as this project works, committed only when the owner says so | constitution 12 |

Cross-check done 2026-12-30: every criterion has a task and every task a criterion; no conflict with the constitution.
