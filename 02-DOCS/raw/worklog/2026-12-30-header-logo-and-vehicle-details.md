# 2026-12-30 — Header logo and vehicle details

**Done, not committed nor released**
- The logo replaces the round "W" in the header of the app and of the super admin panel. See `02-DOCS/wiki/ftd/logo.md`.
- Vehicles carry a name, an optional model, a description and up to 6 private photos, and can be edited. See `02-DOCS/wiki/sdd/progress/vehicle-details.md`.

**Decided by the owner**
- Photos are kept in Cloudinary.
- Build it on this computer only, without git or release.

**Learned**
- A container with `overflow: hidden` hides a cut text from an overflow check on the page: measure the container too.
- `npm install` left the backend lock file out of sync for `npm ci`; two entries were put back.

**Next**
- The owner looks at the vehicles and decides on commit and release, for them and for the header logo.
- Cloudinary account and secret, then one test photo against it.
