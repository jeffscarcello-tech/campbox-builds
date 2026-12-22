# CampTally stage 1 plan: camps and sign-up

**Spec:** `BUILD-BRIEF.md`, approved 2026-12-22. That approval covers building this stage. Built natively, one task at a time, tests first.

**Goal:** an organizer signs in, makes and publishes a camp in under 10 minutes, copies last year's, and shares a link. Parents sign up kids with a signed waiver, and spot limits hold.

**Architecture:** one Worker (`source/workers/loader.js`) holds the API and serves the built app from D1. Two pages come out of the build: the organizer app (`/`) and the parent page (`/c/<slug>`, `/p/<private link>`). The updater Worker installs builds from `test/` on `main`.

## Rules for every task
- Every SQL statement on an organizer table goes through `scoped(env, org)`, which always binds the organizer id as `?1` and refuses SQL without it. A test scans the source for any that don't.
- Another organizer's id gets the same answer as an id that doesn't exist: 404 `not_found`.
- Health notes never appear in any reply except `GET .../people/<id>/health`, which logs the opening first.
- Money is whole cents, worked out on the server.
- Only made-up people in tests. No personal details in the repo.

## Files
| File | Job |
|---|---|
| `source/workers/loader.js` | Sign-in, organizer API, parent API, app serving, clean-up job |
| `source/workers/updater.js` | Copied from CrankPulse, own names |
| `source/css/base.css` | House style, used by both pages |
| `source/index.html`, `source/js/{util,ui,app,camps,people,settings,help,profile,avatar}.js` | Organizer app |
| `source/parent.html`, `source/js/parent.js` | Parent page |
| `source/js/{util,color}.js` | Shared by both pages |
| `source/brand.json`, `source/icon.svg` | Accent colours and icon, so the final logo pick is a small swap |
| `source/tests/` | `server.test.mjs`, `browser/{tour,a11y,buttons,flow}.mjs`, `harness.mjs`, `kit.mjs` |

## Tasks
- [x] **1. Test harness and sign-in.** A stand-in database whose batches are all-or-nothing, like D1. Codes last 10 minutes and 5 tries.
- [x] **2. Clubs and camps.** Create, edit, copy (dates move 364 days so weekdays match), publish, close, delete by typing the name. A limit can't go below the kids already in. A group with kids can't be removed.
- [x] **3. Sign-up.** One-time id, all-or-nothing siblings, `taken <= cap` enforced by the database, waitlist first in line, waiver version check, encrypted health notes, private link.
- [x] **4. Attack tests.** Two organizers on every route; a helper without health permission; 20 at once for 3 spots; double tap; spam and shared Wi-Fi; a made-up health note searched for everywhere.
- [x] **5. Organizer app.** Camps, People (read-only list until stage 2), Settings. Camp day appears in stage 3, so no empty tab is shown.
- [x] **6. Parent page.** Numbered cards, brothers and sisters, full-length waiver, signature, on-screen confirmation at the private link.
- [x] **7. House-style features.** Update check, report a problem, backup and restore, text size, offline help, avatar.
- [x] **8. Browser tests.** Tour, a11y, buttons, and the real flow including lost signal, updating, long names and 200 athletes. Look at the screenshots.
- [x] **9. Install.** Database, Workers, address, secrets, push to `main`, check the build on the site. Then `STATUS.md` and `README.md`.

## Likely to bite, each with a test in the task that owns it
1. The parent taps Submit, the signal drops, they change the group and submit again: they get the first result, told plainly that it had already gone through.
2. The organizer edits the waiver while a parent is reading it: the parent is shown the new text and signs again.
3. A spot frees while others wait: a new parent can't jump the line.
4. The browser fills the hidden spam box for a real parent: they see an error and never a false "you're in".
5. The phone drops the page mid-form: the form comes back, without health notes or signature.
