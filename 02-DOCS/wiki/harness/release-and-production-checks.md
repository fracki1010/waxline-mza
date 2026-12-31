---
type: article
title: Production release and checks
description: How Waxline is published to Firebase Hosting, how the deployed build is verified, and how internal screens are checked in production without test credentials.
tags: [release, firebase, production]
timestamp: 2026-12-19T19:55:00Z
topic: harness
status: draft
sources: [Waxline team, 2026-12-19]
score: 0.0
aliases: []
---

# Production release and checks

> Sources: Waxline team, 2026-12-19
> Raw: [2026-12-19 closeout worklog](../../raw/worklog/2026-12-19-cost-stock-and-qa-closeout.md)

## Overview

Production is only published on the owner's explicit yes. Work lands on `main` first; the deploy is a separate step.

The [move to companies](../../../deploy/move-to-companies.md) was done on 2026-12-29, so `main` can be deployed again. If the API and the front end both change, deploy the API first.

## Publish

1. Confirm `main` has the commits to ship and the pre-commit gate passed.
2. Raise the version: `npm version <number> --no-git-tag-version` in `frontend/`, committed before the build. The settings screen shows it; the update button does not depend on it.
3. Build: `npm run build` in `frontend/`.
4. Deploy: `npx firebase deploy --only hosting --project waxline-mza`.
5. Verify: `https://waxline-mza.web.app/` returns 200 and `https://waxline-mza.web.app/api/health` returns `{"status":"ok"}`.

If the build hashes match a previous deploy, the app code did not change; a docs-only commit on top is safe to ship.

Record of the 2026-12-20 deploy: the bundle hashes (`index-DcHezYcv.js`, `index-CXF668OI.css`) were identical to production, so the deploy republished the same files. It was made only after the owner's explicit yes, and `/api/health` returned 200 afterwards. See [the 2026-12-20 worklog](../../raw/worklog/2026-12-20-product-service-tests-and-deploy.md).

## Internal screens in production

- The e2e credentials are local-only. They must never be used against production.
- The owner signs in directly in the browser pane. Credentials are not pasted into chat.
- Checks are read-only unless the owner asks for a write: navigate, read text, and measure width at 375px. Do not click destructive controls (delete, availability switch).

## Related

- [Test pipeline](test-pipeline.md)
- [Harness decisions](decisions.md)
