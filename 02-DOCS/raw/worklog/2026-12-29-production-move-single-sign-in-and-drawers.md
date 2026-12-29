# 2026-12-29 — Production move, single sign-in and drawers

**Done**
- Production moved to one control database plus one database per company, and the super admin account was created. Details in `02-DOCS/wiki/sdd/progress/super-admin.md`.
- One sign-in for staff and super admin (T035, `2388303`), released.
- First pass on every drawer (`efc8bd0`), released to Hosting. Everything up to `d419198` is on GitHub.
- The owner checked on an iPhone that the sale button stays in view with the keyboard open.

**Decided by the owner**
- The first pass was not enough: the sale is ugly and the close cross is not modern. A drawing was approved, to be built in the seven drawers without publishing yet. See `02-DOCS/wiki/ftd/drawers-redesign.md`.

**Next**
1. The redesign was approved and released (`e2a59c6`). The owner tries it on a real phone.
2. The owner tries the super admin sign-in on the iPhone.

**Open**
- Atlas network access of this computer, and what to do with the three backups in the home folder (personal data).
- A password reset lifts the 15-minute lockout; the super admin's password cannot be changed from the app; a disabled person in appointments; offline work queued under the next person.
- `npm ci` in the frontend (lock file out of step) and `deploy-api.sh` without a confirmation.
