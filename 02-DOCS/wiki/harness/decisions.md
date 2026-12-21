# Harness decisions

- Accepted plan `bbd53dc00e0ecc637b7b1882b92961e1f05f34f8cf41b0544f630cb68e4e0108`.
- Project kind: software.
- SDD: deferred.

## Offline sync and home (2026-11-27)
- Cancelling an appointment, editing an appointment, stock and price changes are refused offline (`OFFLINE_BLOCKED`); only creates are queued.
- Creates carry a client-generated `clientId` in the body; replays are idempotent on the server.
- Signing out keeps the outbox (queued work is not lost); it clears every other cached query, including the IndexedDB copy.
- Queue tile: tonal tint while changes wait; error tint when the server refused one; the count is pending only.

## Product, service and customer tests; deploy (2026-12-20)
- Backend flow tests (`backend/test/flows.test.ts`) run against the real test database and cover validation refusals, the composed sale and cancellation path, and 409 on insufficient stock with no side effects.
- WAX-1 stays En curso in Jira. Closing it requires reproducing the hook worker-start timeout first; the 2026-12-20 run did not reproduce it, and no Jira write was made.
- A deploy with a bundle identical to production was held for an explicit yes from the owner, then performed. Hashes are compared before asking, so the owner sees that nothing changes in the app.

## Test pool and e2e data (2026-12-19)
- WAX-1: frontend Vitest uses `maxWorkers: 4`. The default (cores − 1) timed out starting workers under full CPU load. Alternatives rejected: `isolate: false` (broke 19–20 tests even at idle), raising the worker start timeout (hard-coded in Vitest, not configurable here).
- The e2e run reseeds the test database before every run (`frontend/e2e/global-setup.ts`). The seeded "tomorrow" appointment is what the projection test needs, and it expires after a day. Alternatives: a longer horizon in the seed (still expires), or creating the appointment inside the test (needs an API flow for vehicle and recipe setup).
- Production is published only after an explicit yes from the owner, and production screens are checked by the owner signing in, never with the e2e credentials.
