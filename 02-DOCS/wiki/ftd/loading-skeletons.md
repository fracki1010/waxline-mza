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
- [ ] No visible "Cargando…" text is left on a loading screen, except the "see more" button of the activity
- [ ] Component tests for the shared piece and the start screens
- [ ] Seen at 320, 375 and 1280 px with slow answers: no overflow, no jump, axe clean, reduced motion respected
- [ ] `rsc risk` and a fresh review by its tier
- [ ] Full gate
- [ ] The owner sees it and decides on its commit and release

## Next
Build it.
