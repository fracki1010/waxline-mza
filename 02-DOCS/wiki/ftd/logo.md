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

Out: the round W in the header of the signed-in app and of the super admin panel.

## Checklist
- [x] Logo drawn and rendered at every size
- [x] Entry screens, tab, manifest and iPhone icon
- [x] Seen at 320, 375 and 1280 px; axe clean
- [x] Full gate, 2026-12-29: frontend 507/507, backend 742/742, end-to-end 30/30, lint, types and build clean, audit 0
- [x] Review, 2026-12-29: `rsc risk` says tier 2, because two of the entry screens live in the `auth` folder (only the image changed there). Three fresh reviewers (correctness, security, tests), no findings
- [x] The owner saw it and approved the drawing ("Sí, queda así")

## Next
The owner decides on the commit and the release. A phone that already has the app installed may keep the old icon until it is added again.
