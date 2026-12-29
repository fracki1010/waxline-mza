---
type: verification
title: Verification — super-admin — 2026-12-29
description: Evidence before publishing the move to companies, the sign-in without a company code and the sale payment.
tags: [sdd, verification]
timestamp: 2026-12-29T11:25:00Z
topic: sdd
slug: super-admin
source_state: 9ec5662 (dirty; the tree committed right after this run)
---

# Verification — super-admin — 2026-12-29

## Gate, one run after the last code edit
- backend: lint, types and build exit 0; 729/729 tests, 93.43% lines; audit 0.
- frontend: lint, types and build exit 0; 490/490 tests, 94.98% lines; audit 0.
- e2e: 23/23 against the local API and database.
- search for "company code" in code, tests, README and deploy guide: nothing left.

## What changed since the record of 2026-12-28
- AC12 and AC15 to AC18 were rewritten for the sign-in without a code. AC12: rehearsal of T029. AC15 to AC18: the backend, frontend and e2e tests of T031 to T033, checked by breaking the code.
- Sale payment and detail: [its feature document](../../ftd/sale-payment-and-detail.md).

## Rollback plan
- "Going back" in [the move guide](../../../../deploy/move-to-companies.md): Hosting first, then the API revision. The move does not change the existing database.

## Not run
- **SUSTITUIDA** — the owner's own sign-in in the rehearsal: a generated account signed in instead. It cannot show a problem with the owner's stored password; the owner tests it in production.
- **HERRAMIENTA-AUSENTE** — a real iPhone: nothing ran on one.

## Verdict: PASS for publishing, with the owner's sign-in in production still to be seen.
