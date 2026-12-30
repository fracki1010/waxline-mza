---
type: spec
title: Spec — Vehicle name, description and photos
description: WHAT and WHY for giving each vehicle a name such as "Fiat Cronos", a description and photos, and for editing vehicles already loaded.
tags: [sdd, spec, customers, vehicles, photos]
timestamp: 2026-12-30T02:00:00Z
topic: sdd
slug: vehicle-details
branch: main
status: approved
---

# Spec — Vehicle name, description and photos

> Slug: `vehicle-details` · Status: approved by owner 2026-12-30 ("Sí, que lo construya"), to build on this computer without commit or release · Created: 2026-12-30
> Inherits: [constitution](../constitution.md)

## Problem & why
A vehicle holds a plate, a "Modelo" and a type. Staff who read "Modelo" as the year or version have nowhere to write what the car is, for example "Fiat Cronos". There is also no place for its condition, no photo of it, and no way to correct or complete a vehicle once it is loaded.

## Cost of not building it
Staff keep recognising cars by plate alone, or write the name in a field meant for something else, so the same field means different things from one vehicle to the next. Scratches that were there before the wash cannot be shown when a customer complains.

## The cheapest alternative
Write "Fiat Cronos 2022" in "Modelo" and keep photos in the phone's gallery. It costs nothing and covers the name for new vehicles. It is not enough because existing vehicles cannot be edited, there is no place for the condition, and photos in one phone are not next to the vehicle nor visible to the rest of the staff.

## Goals
- Anyone on the staff recognises a vehicle by its name next to its plate.
- The condition and care notes of a vehicle are written and visible to the whole staff.
- Photos of a vehicle are kept with it, private to the company.
- Vehicles loaded before this change can be completed without loading them again.

## Non-goals / out of scope
- Changing the plate or the type of an existing vehicle: appointments are tied to the plate and stock forecasts to the type.
- Deleting vehicles, or moving one to another customer.
- Photos of customers, sales or appointments; before/after photo pairs; notes or dates on each photo; drawing on photos.
- A list of brands to pick from, or recognising the car or plate from a photo.
- Searching by vehicle name.
- Sending photos to the customer, or sharing them by link.
- Uploading photos without connection.
- Showing photos, or a count of them, in the super admin panel.

## Users & context
Car-wash staff, standing next to the car with a phone, often with wet hands and an unreliable signal. They load the vehicle on its first visit and look it up on the next ones.

## What the user can do
Any signed-in staff member of an active company, on the vehicles of their own company, can:

1. Load a vehicle with plate, "Auto" (required), "Modelo" (optional), type, description (optional) and photos (optional).
2. Edit the "Auto", "Modelo" and description of an existing vehicle.
3. Add photos to it, look at them enlarged, and delete one after confirming.

People without a session, staff of another company, staff of a suspended company and the super admin cannot see or change any of it.

## What result they get
The screens follow the sketch in `02-DOCS/raw/vehicle-details-sketch.png`, which is approved together with this text:

- The customer's page shows each vehicle with its plate, name, model, type, description, photos and an "Editar vehículo" button.
- The search results and the detail of a sale show the name next to the plate.

## What it must respect
- Each company's data stays separate, and the super admin never receives a company's operational data (constitution 26).
- Loading a vehicle without connection keeps working as it does today, now with name and description.
- A vehicle waiting on a phone from before this change has no name and must still be accepted when the connection returns.
- A repeated send of the same vehicle or the same photo does not create it twice.
- Appointments keep their own plate and model, and keep requiring both.
- Signing out leaves no company data on the device.
- Accessibility floor: labels, keyboard, visible focus, 44 px targets (constitution 19).
- Photos are kept in Cloudinary, the owner's choice on 2026-12-30 ("Vamos a poner las fotos en cludinary"). They are stored as restricted, separated by company, and Cloudinary never decides who may see one: Waxline does, on every request.
- The Cloudinary key is never in the repository, in the app on the phone or in a chat (constitution 14 and 23).
- Nothing is published, and no real photo is sent to Cloudinary, before the owner says yes.

## How it proves it
Automated checks cover every criterion below, including one company trying to open another company's photo. A walk in a real browser at 320, 375 and 1280 px leaves captures next to the verification record. Loading a photo from a real iPhone is checked by the owner after the release and is recorded as not checked until then.

## Behaviour
**Limits**

| What | Limit |
| --- | --- |
| Auto | Required in the form, up to 60 characters |
| Modelo | Optional, up to 100 characters, as today |
| Descripción | Optional, up to 500 characters |
| Photos | Up to 6 per vehicle, up to 1 MB each once reduced |

**Main path**
- Staff fill the form and choose photos from the camera or the gallery. The phone reduces each photo and removes its location and other hidden data before sending it.
- The vehicle is saved first. The photos go next, each with its own progress, and appear on the vehicle as they arrive.

**Edge cases**
- A vehicle without a name shows its model in the place of the name, as today, until someone completes it.
- Opening "Editar vehículo" on such a vehicle asks for the name before saving. Photos can be added or deleted without completing the name.
- When an appointment is booked by picking a customer's vehicle, its "Modelo" is filled with name and model together ("Fiat Cronos 2022"), cut to the 60 characters the agenda allows. It can still be edited.
- With 6 photos, adding is not offered and the screen says why. Choosing more than fit takes the first ones and says how many were left out.
- Two people adding photos at once never leave more than 6.
- If two people edit the same vehicle, the last save wins.
- Without connection: a vehicle can be loaded without photos; editing, and adding, deleting or opening photos, say that they need a connection.

**Error paths**
- If a photo fails, the vehicle and the other photos stay saved, and that photo can be tried again without choosing it again while the form is open.
- A file that is not a photo, or that the phone cannot read, is refused with a clear message. The server does not trust the phone: it checks that the file is an image, refuses one over 1 MB, and removes hidden data itself before keeping it.
- A request for a photo of another company gets the same answer as one for a photo that does not exist.
- A deleted photo disappears at once for everyone. It cannot be recovered: Cloudinary's backup is off by default and stays off.
- If Cloudinary does not answer or refuses, the vehicle and its texts keep working, and only the photos say they are not available.

## Acceptance criteria
- **AC1** Given the form to load a vehicle, When "Auto" is empty, Then it is not saved and the field is marked; with "Auto" filled and "Modelo" empty, it is saved.
- **AC2** Given a vehicle with name, model and description, When its customer's page opens, Then all three show, and the name shows next to the plate in search results and in the detail of a sale.
- **AC3** Given a vehicle loaded before this change, When its customer's page opens, Then plate and model show as before and nothing stored has changed.
- **AC4** Given an existing vehicle, When staff edit name, model or description, Then the new values show for every staff member of the company; plate and type are shown but cannot be changed.
- **AC5** Given a vehicle queued without connection before this change, When it is sent, Then it is accepted without a name.
- **AC6** Given a name over 60, a model over 100 or a description over 500 characters, When it is sent, Then the server refuses it.
- **AC7** Given a photo with location data, When it is added, Then the stored photo is at most 1 MB and carries no location or other hidden data, even when it is sent to the server without passing through the app.
- **AC8** Given a vehicle with 6 photos, When another is sent, even at the same time as others, Then it is refused and 6 remain.
- **AC9** Given a file that is not an image but claims to be one, When it is sent, Then the server refuses it and stores nothing.
- **AC10** Given a photo that fails while loading a vehicle, When the form shows the failure, Then the vehicle is already saved and trying again sends only that photo.
- **AC11** Given a photo sent twice because the answer was lost, When both arrive, Then the vehicle has it once.
- **AC12** Given a photo of company A, When staff of company B, a signed-out person, staff of a suspended company or the super admin ask for it, Then none receives it, company B gets the same answer as for a photo that does not exist, and the photo is served with the instruction that nothing on the way may keep a copy.
- **AC13** Given a photo, When staff delete it and confirm, Then it is gone from the vehicle and its address no longer returns it; without confirming, nothing changes.
- **AC14** Given no connection, When staff load a vehicle without photos, Then it is queued as today with its name and description; editing and photo actions say they need a connection.
- **AC15** Given a customer's vehicle "Fiat Cronos" with model "2022", When it is picked for an appointment, Then the appointment's model reads "Fiat Cronos 2022", never over 60 characters.
- **AC16** Given photos were viewed, When the person signs out, Then no photo remains stored by the app on the device.
- **AC17** Given any answer the phone receives, When it is inspected, Then it holds no Cloudinary address or key; and a photo's address at Cloudinary, opened without Waxline, does not show the photo.
- **AC18** Given Cloudinary is unavailable, When a customer's page opens or a vehicle is saved, Then both work and the photos show a clear message.
- **AC19** Given the form, the edit drawer and the enlarged photo, When used at 320 px and with the keyboard only, Then everything is reachable, nothing overflows and the automated accessibility check finds no violation.

## Cost, for the owner's decision
Read on Cloudinary's pages on 2026-12-30, in US dollars.

| What | Figure |
| --- | --- |
| Free plan | 25 credits a month, no card required |
| One credit | 1 GB kept, or 1 GB sent, or 1,000 image changes |
| Going over | Described as a soft limit: they ask the account to upgrade. No automatic charge was found |
| Next plan | 99 a month, 225 credits |

Example at the maximum: 1,000 vehicles with 6 photos of 1 MB use 6 credits to keep. Viewing 5,000 photos in a month uses up to 10, because private delivery is described as counting twice. That is 16 of the 25 free credits.

Photos also travel from Waxline's own server to the phone, which Google bills at about 0.12 per GB, about 0.60 in the same example.

Photos are kept in the United States; choosing another region needs an Enterprise plan.

## What is needed from the owner
1. A Cloudinary account in their own name. They create it and accept its terms themselves.
2. Its three values: cloud name, API key and API secret. The owner stores them in the project's secret store; they are never written in a chat.

Neither is needed to build: automated checks use a stand-in. AC7, AC13 and AC17 are checked against the real account before the release, with a test photo.

## Clarifications
- 2026-12-30: Where are the photos kept? → Cloudinary, not Google Cloud. Decided by the owner after seeing the Google Cloud version of this text.

## Points to clarify
- **suposición tomada** — "Modelo" keeps its label and becomes the year or version. *Base:* the owner said that with plate and model there was no place for "Fiat Cronos". *Riesgo:* if it means something else to other staff, only its label changes.
- **suposición tomada** — plate and type cannot be edited. *Base:* appointments are found by plate and stock forecasts use the type. *Riesgo:* a plate typed wrong still cannot be corrected.
- **suposición tomada** — picking a vehicle fills the appointment's model with name and model together. *Base:* otherwise the agenda would show only "2022". *Riesgo:* low, the field stays editable.
- **suposición tomada** — any staff member can delete photos. *Base:* the app has no roles among staff. *Riesgo:* a photo kept as proof can be deleted by anyone.
- **suposición tomada** — photos always reach the phone through Waxline, never by a direct Cloudinary link. *Base:* Cloudinary's signed links are not described as expiring and can be passed on, and its expiring ones by token need a paid plan. *Riesgo:* a little slower, and the traffic is paid twice.
- **suposición tomada** — private downloads through the server are available on the free plan. *Base:* the page names no plan restriction. *Riesgo:* if they are not, the way the server fetches photos changes; checked first with the real account.
- **decisión diferida** — how long photos are kept when a customer stops coming. Nothing is deleted on its own in this change.
