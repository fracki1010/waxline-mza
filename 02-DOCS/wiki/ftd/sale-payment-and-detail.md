---
type: feature
title: Payment method and sale detail
description: Every sale records how it was paid, has its own detail screen, and is cancelled from there.
tags: [ftd, sales]
timestamp: 2026-12-29T10:45:00Z
topic: ftd
author: Franco
branch: main
status: in-progress
---
# Payment method and sale detail

## Intent
The owner asked for it on 2026-12-29: record whether a sale was paid in cash or by transfer and, for a transfer, which wallet or bank received it, with icons; open a sale to see its details; and cancel it only from there, not from the card in the list.

## Scope
In:
- New sale: "Efectivo" or "Transferencia", required on screen, nothing preselected. For a transfer, where it was received: Mercado Pago, Naranja X, Ualá, Cuenta DNI, Personal Pay, MODO, Brubank, Banco, Otra. Also required.
- The list card shows the payment and opens the detail. It has no cancel button.
- Detail screen: date and time, status, customer, vehicle, lines with quantity and prices, total, margin, payment, and "Anular venta" with the same confirmation as today.
- Server: `payment: { method: "cash" } | { method: "transfer", channel }`, validated. `GET /api/sales/:id`.

Decisions:
- Sales without a payment stay valid and read "Sin registrar": those already recorded, and any sent by a device that still has the previous version. The server refuses a wrong payment, not a missing one, so a sale waiting offline is never lost.
- Icons are our own badges, with each brand's colour and initials. The official logos are trademarks and would have to be downloaded.

Out: card payments, splitting a payment, editing the payment afterwards, and day totals by payment method. The owner confirmed on 2026-12-29 leaving out card, split payments and totals by method.

## Checklist
- [x] Server: payment stored, returned and validated; one sale can be read; another company's sale is not found
- [x] New-sale form asks for the payment, also for a product sale queued offline
- [x] Card shows the payment and opens the detail; cancelling exists only in the detail
- [x] Accessible by keyboard and at phone width, seen in a browser
- [x] Full gate, `rsc risk` and the review it asks for

## Evidence
- Full gate in one run on 2026-12-29, after the last fix: backend 729/729 (93.43% lines), frontend 489/489 (94.98%), e2e 23/23, lint, types and build clean, audit 0 in both.
- Seen failing first: 18 server tests and 12 screen tests by the agent that built it; the scroll, focus and server-failure tests by the orchestrator.
- The e2e records a sale by Mercado Pago, opens the detail, cancels it there and checks that the stock is back. Axe finds nothing on the form, the list and the detail.
- Screens looked at 390 px and, for the form, 320 px. The detail opened scrolled, with its title under the top bar: fixed in `useScreenFocus`, so every screen now opens at the top. No new screenshot of the detail after that fix; the e2e checks its scroll is 0.
- `rsc risk`: tier 1, one fresh reviewer. No blocker. Fixed: the last opened card took the focus again after changing the day, and a server failure hid a sale the list already had. The fixes were tested, not reviewed again.
- Accepted: no test proves that the heading is focused without scrolling, because jsdom has no layout.

## Next
Commit and push only when the owner says so. It reaches production with the move to companies.
