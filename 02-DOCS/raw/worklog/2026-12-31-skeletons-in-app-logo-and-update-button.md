# 2026-12-31 — Loading skeletons, logo inside the app and update button

**Committed on this computer, not pushed nor released**
- `62f0a7e` logo in the header, `23068d5` vehicle details, `7fea953` loading skeletons, `b9223eb` logo inside the app.
- The version number and the "Actualizar" button, in the commit that adds this file. See `02-DOCS/wiki/ftd/app-updates.md`.

**Decided by the owner**
- The app always has a version, and a small button offers the new one. It is saved in git on this computer only.

**Learned**
- An installed app left open keeps running the old version until it is closed, although the phone already downloaded the new one.
- A photo upload goes on after its drawer is closed. It now counts as a running mutation, so the update button waits for it.
- A permanent `role="status"` in the header breaks the tests that expect a single one: render it only when there is something to say.

**Next**
- The owner decides on push and release, which publish all of the above together.
- Before that: Cloudinary account and secret, then one test photo. Raise the version at each release.
- Phones get the button only after they load the first release that has it.
