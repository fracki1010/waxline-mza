# 2026-12-28 — Rehearsal and sign-in without a company code

**Done**
- Super admin panel committed and pushed (`08289a7`, `9ec5662`). Not deployed.
- First rehearsal on a copy of production: counts equal, super admin works. The owner's own sign-in was not recorded on the copy. Details in `02-DOCS/wiki/sdd/progress/super-admin.md`, T029.
- The owner rejected the company code. Spec amended and approved ("Sí, apruebo"); plan has T031 to T034.

**In progress when the day ended**
- T031 to T033 are being written in the working tree by a delegated agent. Uncommitted and not reviewed: check `git status` and rerun every check before trusting them.

**Next**
1. Read the diff, run the full gate, then T034: three independent reviews (the change is tier 2).
2. Repeat the rehearsal (T029) with `~/waxline-before-companies.gz`, including the owner's sign-in. The file holds personal data: delete it when the owner says so.
3. Commit only on the owner's yes. Production move (T030) only on an explicit yes that day.

**Open**
- The Atlas role of the API's database user has not been checked (it must reach any database).
- Do not deploy from `main` before the move.
