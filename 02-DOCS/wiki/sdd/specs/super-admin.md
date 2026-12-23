---
type: spec
title: Spec — Super admin panel for companies
description: WHAT and WHY for running several car-wash companies on Waxline from one super admin panel, with each company's data kept separate.
tags: [sdd, spec, multi-company, super-admin]
timestamp: 2026-12-22T00:00:00Z
topic: sdd
slug: super-admin
branch: main
status: approved
---

# Spec — Super admin panel for companies

> Slug: `super-admin` · Status: approved by owner 2026-12-22 ("Sí, la apruebo") · Created: 2026-12-22
> Inherits: [constitution](../constitution.md)

## Problem & why
Waxline serves one car wash. The owner of the product has several companies to run on it and no way to add one, see which exist, stop one, or give its people access. The app has no notion of a company: every staff account sees the same appointments, customers, sales and stock.

## Cost of not building it
Each new company needs its own copy of the app, installed and updated by hand, with its accounts created from a technical console. Putting two companies in today's app instead would show each one the other's customers and sales.

## The cheapest alternative
One separate installation per company, created with a script. Data stays separate and the app itself does not change. It is not enough because every update must be repeated per company, each company gets a different address, and there is still no single place to see and control them all. It remains the fallback if there will only ever be two or three companies.

## Goals
- The super admin sees and controls every company from one place.
- A new company can start working without technical help or a new installation.
- No company can ever see or change another company's data.
- The current car wash keeps working, with all its data, as the first company.

## Non-goals / out of scope
- Showing the super admin a company's operational data: appointments, customers, sales, products, services, costs or totals derived from them.
- Signing in as a company's staff member ("impersonation").
- Deleting a company or its data; suspending is the strongest action.
- Billing, plans, usage limits and payments.
- Companies signing themselves up.
- Roles inside a company; every staff member keeps the same powers.
- Per-company branding, address or settings.
- One person belonging to several companies with a single account.
- Screens to manage super admin accounts, two-factor sign-in, password recovery by email.

## Users & context
- **Super admin:** the owner of Waxline, who runs the platform from a phone or a desktop. Not a staff member of any company.
- **Company staff:** the people who use the app today, often sharing one phone at the counter. The only change they notice is a company code on the sign-in screen.

## What the user can do
A signed-in super admin can:
- list all companies and find one by name;
- create a company together with its first staff account;
- rename, suspend and reactivate a company (its code never changes);
- see a company's staff accounts, add one, reset its password, and disable or re-enable it;
- see the history of actions taken in the panel.

Staff cannot open the panel or do any of this. A super admin cannot open a company's working screens. Staff sign in with their company code, username and password; the device remembers the last code used, so it is normally typed once.

Nobody can become super admin from the app; the first account is created outside it, as the first staff account is today.

## What result they get
The panel has five screens. This table is the proposed reference; the owner must approve it, and sketches of the screens, before they are built.

| Screen | Shows | Main action |
| --- | --- | --- |
| Super admin sign-in | Username and password | Sign in |
| Companies | Name, code, status, creation date, number of staff accounts | New company |
| New company | Company name and code; first staff member's name, username and initial password | Create company |
| Company detail | Name, code, status, creation date, staff accounts and their status | Add staff account |
| Activity | Date, super admin, action, company, affected account | None (read only) |

## What it must respect
- Constitution principle 15 requires a staff session on every protected route. A super admin is a different identity, so that principle **must be amended before building**.
- Constitution principles 10, 14, 16, 17, 19 and 24: single error shape, no committed secrets, hashed passwords, validated input, accessibility floor, session rules.
- Owner decision, 2026-12-22: each company's data lives in its own database, never mixed with another's.
- [Staff sign-in](staff-auth.md): 14-day sessions, lockout after 5 failures in 15 minutes, and no message that reveals whether a username exists. This spec extends both rules to the company code.
- [Offline work](offline-sync.md): changes queued on a phone reach the server exactly once, and only the company in which they were made.
- Existing accounts and data of the current car wash are kept unchanged.

## How it proves it
Automated tests, at least one per acceptance criterion, using two companies loaded with different data. The isolation test covers every kind of operational record, for reading and for changing. The move of the current car wash is rehearsed on a copy, comparing record counts before and after. Results are saved in `02-DOCS/wiki/sdd/verifications/`.

## Behaviour
- Main path: the super admin signs in, creates a company with its first staff account, and hands over the company code and credentials. That person signs in and finds an empty app belonging to their company.
- Suspending: asks for confirmation naming the company. Its staff lose access at their next request, including those already signed in. No data is removed, and reactivating restores access.
- Disabling an account or resetting its password ends that person's open sessions.
- The company code is short, unique, and ignores upper and lower case and surrounding spaces. It is an identifier, not a secret.
- A username is unique within its company; two companies can each have their own "juan". Failed attempts are counted per company and username, so one company's mistakes never lock out another's staff.
- Edge cases:
  - With no companies, the list invites the super admin to create the first one.
  - Submitting the same creation twice creates one company.
  - A company's last active staff account can be disabled, after a warning that nobody will be able to enter.
  - When someone from another company signs in on a shared phone, nothing from the previous company is shown or sent.
- Error paths:
  - If creating a company fails midway, it never appears as active and creation can be retried.
  - A repeated company name or code, or a username already used in that company, is refused, and the form keeps what was typed, except the password.
  - Staff of a suspended company who enter correct credentials are told that access is suspended. A wrong code, username or password gets one generic message that does not say which was wrong.
  - If one company's data is unavailable, the other companies keep working.

## Acceptance criteria
- **AC1** Given two companies with data, When staff of one request, list or change any operational record of the other, Then access is refused or the record is reported as not found, and nothing changes.
- **AC2** Given a signed-in staff member, When they request any panel screen or action, Then it is refused.
- **AC3** Given a signed-in super admin, When they request any company's operational data, Then it is refused.
- **AC4** Given a signed-out visitor, When they request any panel screen or action other than sign-in, Then it is refused.
- **AC5** Given valid details, When the super admin creates a company, Then it is listed as active and its first staff member can sign in and sees no records from any other company.
- **AC6** Given a creation that fails midway, When the list is opened, Then the company is not shown as active, and a retry leaves exactly one company.
- **AC7** Given a staff member signed in to an active company, When it is suspended, Then their next request is refused and they are told access is suspended.
- **AC8** Given a suspended company, When it is reactivated, Then its staff can work again and its record counts match those before suspension.
- **AC9** Given a staff account with an open session, When it is disabled or its password is reset, Then that session no longer grants access.
- **AC10** Given any create, rename, suspend, reactivate, add, disable, re-enable or reset action, When it completes, Then Activity shows one entry with date, author, action and target, and no password.
- **AC11** Given 5 failed super admin sign-ins within 15 minutes, When the correct password is submitted, Then sign-in is refused until the window passes.
- **AC12** Given the current car wash, When it becomes the first company, Then its staff sign in with their existing username and password plus the new company code, and record counts match those before the move.
- **AC13** Given changes queued offline by staff of one company, When staff of another sign in on that device, Then those changes are neither shown to them nor sent to their company.
- **AC14** Given each panel screen, When it is checked at phone width and by keyboard, Then every action is reachable and the automated accessibility check reports no violations.
- **AC15** Given two companies that each have a "juan" with different passwords, When each signs in with their own code, Then each enters their own company, and neither password works with the other's code.
- **AC16** Given an unknown company code, When any credentials are submitted, Then the response has the same status, message and shape as a wrong password in an existing company.
- **AC17** Given 5 failed attempts for "juan" in one company, When "juan" of another company signs in correctly, Then access is granted.
- **AC18** Given a device where someone signed in before, When the sign-in screen opens, Then the company code is already filled in and can be changed.

## Points to clarify
- **suposición tomada** — up to about 50 companies in the first year. *Base:* the owner manages them personally. *Riesgo:* with two or three, separate installations would be cheaper; with hundreds, the list needs more than a name search.
- **suposición tomada** — the super admin chooses the company code when creating it, and it cannot be changed later. *Base:* staff devices remember it. *Riesgo:* a mistyped code stays for good.
- **suposición tomada** — the current staff may have to sign in once more, with the code, after the move. *Base:* today's sessions do not belong to a company. *Riesgo:* the move needs notice and a quiet hour, with no offline changes waiting on any phone.
- **suposición tomada** — the super admin adds staff accounts and resets passwords. *Base:* the owner chose "administer the company", and staff have no account screens today. *Riesgo:* if companies should manage their own staff, roles inside a company come into scope.
- **suposición tomada** — the super admin types the initial password and hands it over in person. *Base:* there is no email in the app. *Riesgo:* the super admin knows that password, and staff cannot change it themselves.
- **suposición tomada** — the panel is a separate area of the same app, with its own sign-in. *Base:* one installation to maintain. *Riesgo:* a separate address would change how it is delivered, not what it does.
- **suposición tomada** — there is a single super admin at first, though Activity records who acted. *Base:* the owner speaks of "las empresas que tengo". *Riesgo:* several super admins would need account screens.
- **suposición tomada** — super admin sessions follow the same 14-day rule as staff. *Base:* consistency. *Riesgo:* this account controls every company, so a shorter session may be wiser.
- **suposición tomada** — a new company starts empty except for the defaults the app needs to work. *Base:* services and prices differ per business. *Riesgo:* the owner may want a starter catalogue.
- **decisión diferida** — deleting or exporting a company's data, billing, and roles inside a company.
- **área no formulable** — what support the super admin will need when a company reports a problem and its data cannot be viewed.

## Clarifications
- 2026-12-22 · Can the super admin see operational data? → No, only companies and their staff accounts → owner answer: "Empresa".
- 2026-12-22 · How does the app know a person's company at sign-in? → A company code typed with the username and password → owner answer: "Código de empresa". Unique usernames were recommended and not chosen: they would keep the sign-in screen unchanged but stop two companies from using the same username.

## Recorded objection
2026-12-22 — The app has no notion of company or role, so this touches sign-in, sessions and every data access, not just new screens. It is the most expensive change so far. The owner was told and chose to continue.
