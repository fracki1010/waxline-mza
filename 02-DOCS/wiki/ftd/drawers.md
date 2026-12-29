---
type: feature
title: Better drawers
description: Every drawer shares one sheet with motion, focus, a visible action and one field style.
tags: [ftd, design]
timestamp: 2026-12-29T15:45:00Z
topic: ftd
author: Franco
branch: main
status: done
---
# Better drawers

## Intent
The owner asked for it on 2026-12-29: improve every drawer of the app with an Impeccable pass, Emil Kowalski's skills and a better design. They dictated "drivers"; it is read as drawers.

Found before the change, on a 375x740 screen: drawers appear and vanish with no motion; the focus stays on the button behind; the page behind scrolls; a tap outside loses what was typed; the save button and the errors of the appointment and the sale are out of view; three field styles; repeated or wrong group titles in the sale; cards inside the sheet; stock changes only one unit at a time.

## Scope
In: the six shared drawers (appointment, sale, customer, vehicle, new and edit service), the stock sheet, which moves to the shared one, and the entrance of the super admin's change dialog.

Decisions:
- Native modal `<dialog>`, as the super admin's dialog already does: the browser keeps the focus inside and the page behind inert. No new dependency (Vaul was the alternative).
- It slides from the bottom on a phone and appears in the centre from 768 px. The exit is shorter than the entrance. Without motion when the device asks for it.
- It can be dragged down by its header. A tap outside or a drag closes it only while nothing was typed; the close button and Escape always close it.
- The main action, the total and the error stay in view at the bottom.
- The "Cancelar" button of the appointment and the sale goes away: the close button does the same in every drawer.

Out: the screens behind the drawers, NewProduct (a full screen), the rules and the text of the super admin's dialog.

## Checklist
- [x] Shared sheet: motion, focus, drag, protected input; unit tests
- [x] The seven forms on the shared sheet with one field style
- [x] Entrance of the super admin's dialog
- [x] Seen at 320, 375 and 1280 px, by keyboard and with reduced motion; axe clean
- [x] Full gate, `rsc risk` and the review it asks for

## Evidence
- Frontend after the last code change, 2026-12-29: 495/495 unit tests (94.88% lines), 30/30 end-to-end, lint, types and build clean, audit 0. Backend unchanged, 742/742 in the gate before the commit.
- `e2e/drawer.spec.ts` checks in a real browser what jsdom cannot: title and action in view at 320 px, focus kept inside and given back, tap outside, drag, and the missing choice clear of the error. The last one was seen failing without its fix.
- Motion measured frame by frame: about 400 ms in and 250 ms out on a phone, about 200 and 160 ms from 768 px, only a fade with reduced motion.
- Axe finds nothing on the seven drawers, except one field it cannot measure because the foot covers it while scrolled.
- Found by looking at the screens: focusing a hidden radio scrolled the whole sheet and hid its title; "Transferencia" left the edge at 320 px. Both fixed.
- `rsc risk` against HEAD: tier 1, one fresh reviewer. No blocker. Fixed with tests: stepping the stock did not count as input, a drawer closed by the browser kept its old form, a second finger broke the drag, and the flick speed was an average. The fixes were tested, not reviewed again.
- Stock can now be typed, not only stepped by one.

Not checked: a real iPhone or Android phone, mainly the keyboard over the fixed foot. Before iOS 17.5 there is no entrance motion.

## Release
2026-12-29, commit `efc8bd0`, Hosting only (the API did not change). The served JS, CSS and service worker are identical to the build, the sign-in screen opens without page errors, health answers 200, protected routes answer 401, and the API log has no errors. The drawers were not opened in production: that needs a real account. To go back, use the previous release in the Hosting console.

## Next
The owner tries them on a real phone, mainly with the keyboard open.
