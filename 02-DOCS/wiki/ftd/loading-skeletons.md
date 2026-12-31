---
type: feature
title: Loading skeletons
description: Every loading state shows the shape of what is coming instead of the word "Cargando…", and the logo is on every start screen.
tags: [ftd, design]
timestamp: 2026-12-30T22:55:00Z
topic: ftd
author: Franco
branch: main
status: in-progress
---
# Loading skeletons

## Intent
The owner asked for it on 2026-12-30: use the logo in the app, and change and improve every loading screen with skeletons.

Today the app start shows a spinner, eight screens show a bare "Cargando…", two search lists show it as a line, and only the super admin panel has placeholder rows.

## Scope
In: the app start; agenda, customers, customer page, products, projection, sales, sale detail, services and vehicle types; the lists inside the sale and the customer search; the super admin panel, which moves to the shared piece; photos on their way; the logo on the "could not load" screen, the only start screen without it.

Decisions:
- One shared piece. Each skeleton takes the shape of the content it stands for, so nothing jumps when the content arrives.
- Screen readers keep hearing "Cargando…"; the shapes are hidden from them.
- A soft pulse, without motion when the device asks for it. It appears after a short delay, so a fast answer does not flash.
- The app start shows the header with the logo and the shape of a list.

Out: buttons that say "Guardando…" or "Ingresando…", which are actions and not loading screens; the installed icons and the headers, which already have the logo; new dependencies.

## Checklist
- [x] No visible "Cargando…" text is left on a loading screen, except the "see more" button of the activity
- [x] Component tests: shared piece, start screens, home figures, vehicle types, photo tile, and the lists of the new sale while loading, empty and failed
- [x] Seen at 320, 375 and 1280 px with held answers, staff and panel: no overflow, no page errors; axe clean except one point that was there before (the customer page has no main heading until the customer arrives); no pulse with reduced motion at 320 px
- [x] `rsc risk` tier 1, one fresh reviewer: no blocker, 3 nits, all fixed (narrow panel start, enlarged photo without a shape, untested lists). The fixes had no second review
- [x] Full gate, 2026-12-30: backend 808/808, frontend 573/573, end-to-end 32/32, lint, types and build clean, audit 0
- [x] The owner saw the captures and approved the commit, without push or release, 2026-12-31
- [ ] The owner decides on its release

## Known limits
- The number of placeholder rows is fixed, so a longer or shorter list still changes the height.
- A list never opened before stays in placeholder without connection, as it stayed in "Cargando…" before.
- Not looked at in a capture: photos on their way, the vehicle type picker and the customer search while they load.

## Next
The owner decides on the release. The web build also holds the header logo and the vehicle details, so all three go out together, after the steps in the [vehicle-details progress](../sdd/progress/vehicle-details.md).
