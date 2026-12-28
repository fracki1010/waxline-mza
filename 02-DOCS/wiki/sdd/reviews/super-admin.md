---
type: review
title: Closing review — super-admin — 2026-12-24
description: Review of the whole super admin change as one piece. No blocker; four should-fix in this change, one older defect, and the accepted limits confirmed.
tags: [sdd, review]
timestamp: 2026-12-25T01:30:00Z
topic: sdd
slug: super-admin
source_state: 1bbe70d (dirty)
---

# Closing review — super-admin — 2026-12-24

**5 findings to act on: 0 blockers, 5 should-fix. Verdict: APPROVE WITH NITS.** All five were fixed on 2026-12-28 (round 2, below).

Tier 2. Four reviewers with fresh context (server, front end, security, tests), each on its own copy of the uncommitted working folder. The main session then checked each should-fix against the code; no separate verifier was used. AC12 is still open: this review does not replace the rehearsal.

## Should-fix

| | Finding | Where | Proof | New? |
| --- | --- | --- | --- | --- |
| F1 | No test proves that a password set or reset from the panel, typed with full-width or composed characters, works at sign-in. The deleted `create-staff.test.ts` did. The code is right today. | `backend/src/services/credentials.ts:26`, `backend/src/routes/admin-staff.ts:121` | broken on purpose, all backend tests pass | yes |
| F2 | No test covers a panel sign-out that the server refuses (500). Without that line the panel would look closed with the session alive. The code is right today. | `frontend/src/features/admin/session.ts:68` | line removed, all panel and sign-in tests pass | yes |
| F3 | On a loaded machine the backend tests fail without a defect: `vi.waitFor` waits 1 s and hooks 10 s, while tests have 15 s. | `backend/test/create-company.test.ts:308`, `backend/vitest.config.ts` | three full runs at once: all three failed. Alone: three of three passed | yes |
| F4 | The move does not say how to correct a company code typed wrong and noticed before the deploy. Repeating the command is refused and the code cannot change later. | `deploy/move-to-companies.md`, step 5 | reproduced by the reviewer; read in `register-company.ts` | yes |
| F5 | Two tabs of the staff app rewrite the same list of pending changes. If one removes a sent change while the other stores a new one, the new one can be lost with no notice. | `frontend/src/shared/outbox.ts:51` | reproduced with a simulated store, not in a browser; the read and the write are separate transactions | no, in production today |

F4 has to be closed before the move (T030). F5: `update()` of `idb-keyval`, already a dependency, reads and writes in one transaction.

## Round 2 — the five fixes (2026-12-28)

| | Fix | Proof |
| --- | --- | --- |
| F1 | Two tests set a full-width password from the panel and sign in with both forms | each fails when its normalisation is removed |
| F2 | The sign-out test also covers a 500 | fails without the check |
| F3 | Backend tests and hooks have 60 s, `waitFor` 10 s | three full runs at once: no timeout. Two of them lost one or two files because the three shared one Vitest cache, which a single run does not do |
| F4 | Step 5 of the move explains how to undo a registration before the deploy | run as written on made-up data: wrong code, refused, undone, registered again with equal counts |
| F5 | `outbox.ts` reads and writes in one IndexedDB transaction, which replaces the lock inside each tab | new test, red before the fix; two real Chromium tabs adding 100 changes each kept 200, against 101 with a separate read and write |

After the fixes: backend 701/701, frontend 469/469, end-to-end 23/23, lint, types and build clean. One fresh reviewer: no blocker or should-fix; two notes on F4 (exact code, network in the rehearsal) applied.

## Minor

- `.firebase/` and `frontend/.impeccable/` are neither tracked nor ignored: keep them out of the commit. No secret in them.
- `server.ts` is run by no backend test, so removing its index creation goes unnoticed. It was the same before this change, and `register-company` creates those indexes too.
- The link between the sync worker and the session check in `start.tsx` has no test; the next request recovers it.

## Known limits, confirmed

- Four password checks at once per server: someone outside can keep sign-in busy. In production today; it now reaches the panel and every company.
- Five failures every 15 minutes keep the super admin out (accepted in the plan). No document says how to lift it by hand: delete the entry in `adminAttempts` of the control database.
- A failed or simultaneous creation leaves an unused database, which counts toward the 100 of the Atlas free and Flex tiers.
- The server accepts an appointment for a disabled person (`review-after`, T011).

## Dismissed

- "Repeating a creation with other details shows success for a company with the first ones": `NewCompany.tsx` keeps the fields read-only while the result is unknown, and a refusal that lets them be edited created nothing.
- "A full-width `ｊｕａｎ` next to `juan`": only the super admin creates accounts, and usernames worked this way before.

## What was attacked and held

- Isolation: other companies' ids, headers and queues; staff and super admin sessions on every route of the other side; suspension, disable and reset with open sessions.
- Injection and wrong types in every new route, origin check, passwords in logs and activity, private responses in caches.
- Data created by the version in production, registered as the first company; repeating each command; going back (read).
- Changes and cache stored on a phone before this change; two tabs; offline sign-out; a panel chunk missing after a deploy (read and built, not in a browser).
- About 100 deliberate breakages, by the tests reviewer: about 90 noticed. The rest are F1, F2, the minor ones above, or without a visible effect.

## Not reviewed

Google Cloud, Firebase and Atlas; a real phone, screen reader, service worker or back/forward cache in a browser; a company database that hangs while others work; end-to-end tests were read, not run again.
