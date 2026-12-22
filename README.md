# CampTally

Camp registration for coaches who run one to five camps a year. Parents sign up on one phone page; the organizer runs it from a phone.
What is installed where, and what is waiting: [STATUS.md](STATUS.md). The full plan: [BUILD-BRIEF.md](BUILD-BRIEF.md).

This repo is meant to be public. No keys, passwords, real names, emails or anything about real kids goes in it.

## Recent changes
- **ct-20261222c (0.1.2), 2026-12-22, Worker code t2.** A lost reply after signing up no longer leaves a parent waiting; Cloudflare may not add its counting script to pages.
- **ct-20261222b (0.1.1), 2026-12-22.** Logo picked: Huddle 6 in navy, with navy buttons in light and gold in dark.
- **ct-20261222a (0.1.0), 2026-12-22.** First test build: sign-in, clubs, camps, the parent sign-up page and a read-only People list. Worker code t1.

## Folders
| Folder | What |
|---|---|
| `test/` | The build the test site installs: `app.json` and `build.txt` |
| `live/`, `pending/` | Later: the live build, and one waiting for a yes |
| `source/` | Everything the build is made from, the Worker code and the tests |
| `logo-ideas/` | Logo choices |
| `docs/` | Stage plans |

## How an update reaches a phone
1. A finished build is pushed to `test/` on `main`.
2. The Worker `camptally-updater` copies it into the database, reads it back to check it, and switches over. It looks every 5 minutes, or straight away once the GitHub webhook is added (`/hook`, signed with `HOOK_SECRET`).
3. The Worker `camptallytest` serves the app from the database. `/api/health` names the installed build.
4. The app compares its own build with `/api/health` and offers **Update now**. It never reloads without a tap.

Worker code (`source/workers/`) does not go through GitHub. It is uploaded through the Cloudflare connector.

## Settings on the Workers
| Name | Worker | What |
|---|---|---|
| `DB` | camptallytest | The database |
| `HEALTH_KEY` (secret) | camptallytest | Scrambles health notes. If it is lost, notes already saved can't be opened |
| `ADMIN_PASSWORD` (secret) | camptallytest | Backup install page `/admin` |
| `EMAIL`, `MAIL_FROM` | camptallytest | Cloudflare Email. On the test site it may write only to the addresses on its allowed list |
| `DEV_CODES` = 1 | camptallytest | **Test site only, never live.** Shows the sign-in code on screen when no email could be sent |
| `TEST_DB`, `HOOK_SECRET` (secret) | camptally-updater | The database it installs into, and the webhook's signature |

## How the important parts work
- **Each organizer sees only their own camps.** Every row carries the club's id, and every query goes through `scoped(env, org)`. Anything that belongs to someone else answers the same "not found" as something that doesn't exist.
- **The last spot.** The database itself refuses a group count above its limit, and a sign-up is saved all or nothing, brothers and sisters included. While a group has a waitlist, new parents join the line.
- **Double taps and lost signal.** Each form carries a one-time id. Sending it again returns the first result.
- **Waivers.** Each saved wording is a new version that never changes. A sign-up points at the exact version signed, with the date and signature.
- **Health notes** are scrambled in the database, opened one child at a time by people the organizer allows, and each opening is logged. They are never in emails, links or backups. They are deleted 30 days after camp.
- **The parent's private link** is stored only as a fingerprint, so a copy of the database doesn't give the links away.

## Build and test
- `source/version.json` holds the build name and label. `source/brand.json` and `source/icon.svg` hold the colour and logo.
- `node source/build.mjs` writes `dist/app.json` and `dist/build.txt`. Copy both into `test/`.
- Tests: [source/tests/README.md](source/tests/README.md).

Parts copied from CrankPulse and RosterPulse are marked at the top of each file. Those apps were only read.
