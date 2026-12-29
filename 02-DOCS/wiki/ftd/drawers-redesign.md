---
type: feature
title: Drawers redesign
description: The approved visual design for the seven drawers, with a new way to put a sale together.
tags: [ftd, design]
timestamp: 2026-12-29T18:30:00Z
topic: ftd
author: Franco
branch: main
status: done
---
# Drawers redesign

## Intent
On 2026-12-29 the owner used the first pass ([Better drawers](drawers.md)) on an iPhone. The action stays in view with the keyboard open, but the new sale "se ve muy feo" and the close cross of every drawer does not look modern. That pass ordered the forms; it did not design them. This time a drawing came first and the owner approved it.

## Scope
In: the seven drawers (sale, appointment, customer, vehicle, new and edit service, stock).

Decisions:
- A grey sheet with white groups, no border around each control, a round close button and one full-width action with the total inside.
- The sale looks for the car by plate or customer in one search, over the customers already loaded, so it also works without connection. It replaces two selects.
- Services and products are rows: a tap adds one, then the quantity is stepped or typed. Lines no longer exist for the person; the request to the API is the same.
- Only services with a price and active products are listed. A customer without vehicles is shown but cannot be picked, because a sale needs one.
- The stock drawer is titled with the product.

Out: creating a customer from the sale, the screens behind the drawers, the super admin's dialog.

## Checklist
- [x] Shared sheet, close button, groups, rows, segments and tiles
- [x] New sale
- [x] The other six drawers
- [x] Seen at 320, 375 and 1280 px; axe clean
- [x] Full gate
- [x] `rsc risk` and the review it asks for
- [x] The owner saw it and approved the release ("Sí, publicalo", 2026-12-29)

## Evidence
- Frontend 506/506 unit tests (95.60% lines), 30/30 end-to-end, lint, types and build clean, audit 0. Backend unchanged, 742/742.
- Axe finds nothing, and leaves nothing undecided, on the drawers at the three widths.
- Found by looking at the screens: the global `ul` gap broke the rows; the search showed two focus rings; a white field hid the dividers.
- `rsc risk` against HEAD: tier 1, one fresh reviewer, no blocker. Fixed with tests seen failing first: retyping "10" as "20" passed through "0" and dropped the row; an invalid quantity in the list that is not on screen did not take the focus. The fixes were tested, not reviewed again.

Not checked: a real phone.

## Release
2026-12-29, commit `e2a59c6`, Hosting only (the API did not change). The served JS, CSS, service worker and page are identical to the build; the sign-in screen opens; health answers 200, protected routes 401; no API errors in the last hour. The drawers were not opened in production: that needs a real account. To go back, use the previous release in the Hosting console.

## Next
The owner tries the drawers on a real phone.
