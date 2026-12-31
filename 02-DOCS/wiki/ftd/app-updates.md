---
type: feature
title: Version number and update button
description: The app shows its version, notices when a newer one was released and offers a small "Actualizar" button.
tags: [ftd, pwa, release]
timestamp: 2026-12-31T12:30:00Z
topic: ftd
author: Franco
branch: main
status: in-progress
---
# Version number and update button

## Intent
The owner wants the app to always have a version, and anyone with the app installed to see a small sign that says "Actualizar" when there is a new one, so that updating is quick (2026-12-31). Today the phone downloads the new version by itself, but an app left open keeps running the old one until it is closed. An installed iPhone app can stay that way for days.

## Scope
In:
- The version comes from `frontend/package.json`, starts at 1.0.0 and shows at the foot of the settings.
- The app asks the server for its start page when it opens, when the person comes back to it and every 30 minutes. If that page names a file this one did not load, there is a new version.
- A small "Actualizar" button: in the header of the staff app, and above the content in the super admin panel. It opens the app again, which loads the new version.
- It never reloads by itself, because a half-filled form would be lost. While something is being saved the button waits. Changes queued without connection live on the phone and survive the update.

Out: a list of what changed, forcing the update, a sign on the sign-in screen, the version in the panel. The service worker does not change.

The check does not depend on the number, so a release that forgets to raise it is still offered. Phones get the button only after they load the first release that has it.

## Checklist
- [x] Component tests: same version, new version, server failure, a page that is not ours, no connection, asking again, waiting while something is saved, and a photo upload that goes on after its drawer is closed
- [x] A real update run locally, 2026-12-31, with two builds (1.0.0 and a pretend 1.0.1) and the real service worker: at 320, 375 and 1280 px in the staff app, and 375 and 1280 px in the panel, the button appears, one tap loads the new version and the button goes away. A change queued without connection is still there after the update. No overflow, no page errors, axe clean
- [x] `rsc risk` tier 1 rules, one fresh reviewer, 2026-12-31: no blocker. Fixed: the button did not wait for photo uploads. Dismissed: overflow at 320 px, seen fitting in the capture. The fix had no second review
- [x] Frontend 585/585, end-to-end 32/32, lint, types and build clean, 2026-12-31. The backend tests were not run: the backend did not change. The dependency audit has 3 warnings in development tools only, there before this change
- [ ] Seen on a real iPhone, after two releases that have it
- [x] The owner approved the commit, on this computer only, 2026-12-31

## Known limits
- Screen readers may not announce the button when it appears; they reach it in the header.
- If the release forgets to raise the number, the button still works but the settings show the old number.
- A tap without connection opens the same version again; the button comes back once there is connection.

## Next
Released on 2026-12-31 as 1.0.0, see the [release record](../sdd/progress/vehicle-details.md). Next, see the button on a real iPhone, from the second release that has it.
