# 2026-12-31 — Loading skeletons, logo inside the app and update button

**Released on 2026-12-31, together with the vehicle details**
- `62f0a7e` logo in the header, `23068d5` vehicle details, `7fea953` loading skeletons, `b9223eb` logo inside the app.
- The version number and the "Actualizar" button, in the commit that adds this file. See `02-DOCS/wiki/ftd/app-updates.md`.

**Decided by the owner**
- The app always has a version, and a small button offers the new one. Later the same day: Cloudinary account opened, test photo passed, release approved.

**Learned**
- An installed app left open keeps running the old version until it is closed, although the phone already downloaded the new one.
- A photo upload goes on after its drawer is closed. It now counts as a running mutation, so the update button waits for it.
- A permanent `role="status"` in the header breaks the tests that expect a single one: render it only when there is something to say.

**Next**
- The owner adds a photo from the iPhone. Details of the release in `02-DOCS/wiki/sdd/progress/vehicle-details.md`.
- Raise the version at each release. Phones get the button only after they load this release, so it shows from the next one.
