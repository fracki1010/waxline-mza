---
type: feature
title: Better drawers
description: Every drawer shares one sheet with motion, focus, a visible action and one field style.
tags: [ftd, design]
timestamp: 2026-12-29T15:45:00Z
topic: ftd
author: Franco
branch: main
status: in-progress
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
- [ ] Shared sheet: motion, focus, drag, protected input; unit tests
- [ ] The seven forms on the shared sheet with one field style
- [ ] Entrance of the super admin's dialog
- [ ] Seen at 320, 375 and 1280 px, by keyboard and with reduced motion; axe clean
- [ ] Full gate, `rsc risk` and the review it asks for

## Evidence

## Next
Build it.
