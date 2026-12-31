---
type: feature
title: Waxline logo
description: The line-drawn car with a W as its grille, as the app icon, the browser tab and the entry screens.
tags: [ftd, design, brand]
timestamp: 2026-12-29T21:15:00Z
topic: ftd
author: Franco
branch: main
status: in-progress
---
# Waxline logo

## Intent
The app had no logo: its installed icon was an empty dark square and the entry screens showed a letter W. On 2026-12-29 the owner chose the front of a car drawn only with lines, with the W as the grille, and asked to put it in the app ("Pasalo a la app").

## Scope
In: the installed icon, the iPhone icon, the browser tab, and the three entry screens that shared the letter (sign-in, loading, suspended company).

- One drawing, `frontend/src/shared/logo.svg`. The PNG files in `frontend/public/icons/` are rendered from it: rounded for 192 and 512, a full square for the iPhone and Android, which cut the corners themselves.
- The tab uses a simpler drawing, `frontend/public/favicon.svg`: only the body and the W.
- The manifest and the browser bar take the navy of the logo, so the icon does not show as a square on the Android start screen.
- For white paper: `02-DOCS/raw/logo/waxline-light.svg`.

Added the same day, at the owner's request ("Cambiar el de arriba"): the header of the signed-in app and of the super admin panel, where the full drawing at 40 px replaces the round W.

Added 2026-12-31, because the owner saw the logo only in the icons and wants it inside the app: a navy strip with the large logo and the greeting on Home, the same strip on the loading screen, the logo above the text of the empty screens (day, sales, customers, products, services, pending changes) and at the foot of the settings. Out: the super admin panel, which keeps its header, and small lists inside a drawer.

## Checklist
- [x] Logo drawn and rendered at every size
- [x] Entry screens, tab, manifest and iPhone icon
- [x] Seen at 320, 375 and 1280 px; axe clean
- [x] Full gate, 2026-12-29: frontend 507/507, backend 742/742, end-to-end 30/30, lint, types and build clean, audit 0
- [x] Review, 2026-12-29: `rsc risk` says tier 2, because two of the entry screens live in the `auth` folder (only the image changed there). Three fresh reviewers (correctness, security, tests), no findings
- [x] The owner saw it and approved the drawing ("Sí, queda así")
- [x] Header: seen at 320, 375 and 1280 px in the app and the panel, no overflow, axe clean
- [x] Header: full gate again (507/507, 742/742, 30/30) and one fresh reviewer (`rsc risk` tier 1), no findings, 2026-12-29
- [x] Header: the owner approved its commit, without push or release, 2026-12-30
- [ ] Header: the owner decides on its release
- [x] Inside the app: seen at 320, 375 and 1280 px, no overflow, no page errors, axe clean; the figures below the strip sit at the same height while loading and after
- [x] Inside the app: frontend 576/576, end-to-end 32/32, lint and types clean, 2026-12-31. The backend tests and the audits were not run: neither the backend nor the dependencies changed
- [x] Inside the app: one fresh reviewer, 2026-12-31, no blocker. Fixed: no test covered the logo on the real screens. Dismissed: a long name does break (`overflow-wrap: anywhere` on `h1` in `index.css`), and the strip is 104 px with one line or two (seen at 375 px)
- [x] Inside the app: the owner approved its commit, without push or release, 2026-12-31
- [ ] Inside the app: the owner decides on its release

## Release
2026-12-29, commit `a29a78a`, Hosting only (the API did not change). Every served file is identical to the build, the sign-in screen shows the logo, health answers 200, protected routes 401, and the API has no errors in the last hour. To go back, use the previous release in the Hosting console.

## Next
The owner decides on the release of the header and of the logo inside the app. The web build also holds the vehicle details and the loading skeletons, so releasing it publishes all of them.

The owner checks the icon on a real phone. One that already has the app installed may keep the old icon until it is added again.
