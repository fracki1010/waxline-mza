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
- [ ] Server: payment stored, returned and validated; one sale can be read; another company's sale is not found
- [ ] New-sale form asks for the payment, also for a product sale queued offline
- [ ] Card shows the payment and opens the detail; cancelling exists only in the detail
- [ ] Accessible by keyboard and at phone width, seen in a browser
- [ ] Full gate, `rsc risk` and the review it asks for

## Evidence

## Next
Build it once the sign-in change (T031 to T034) has passed its gate: both edit `frontend/src/shared/messages.ts`.
