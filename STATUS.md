# CampTally status

Last updated: 2026-12-22, 22:30 UTC

## Installed right now
| Site | Worker code | App build | How to check |
|---|---|---|---|
| `camptallytest.shotpulse.app` | **not created yet** (t1 is ready) | none (ct-20261222a is waiting) | `/api/health` |
| `camptally-updater.shotpulse.app` | starter only, not the real updater (t1 is ready) | - | open the address |
| Live | not created, needs a yes in stage 4 | - | - |

**What is holding it up:** this GitHub repo is private, so Cloudflare gets "not found" when it asks for the files. The owner's builds repos are normally public.

## On Cloudflare
- Database `camptallytest` (`978afa42-1abe-474a-a816-7822fd2cc84d`), empty except for the starter's table `boot`.
- Worker `camptally-updater`: a temporary starter that tries every minute to copy `loader.js` and `updater.js` from commit `daa62bc` into `boot`. Its timer is `* * * * *`.
- Sending address `camptally.shotpulse.app`: six new DNS records. The 36 records that were there are unchanged.

## Next steps for the install
1. Once the repo is readable, check `boot` against the tested files (SHA-256 starts `d2620d4a` for the loader, `bd0be1e1` for the updater).
2. Upload the loader as Worker `camptallytest` with `DB`, `HEALTH_KEY`, `ADMIN_PASSWORD`, `DEV_CODES`, email settings, a 5-minute timer and its address. Turn workers.dev off.
3. Upload the real updater with `TEST_DB` and `HOOK_SECRET`, change its timer to `*/5 * * * *`, then drop the table `boot`.
4. Check `ghbuild` in the database and `/api/health`, then run through the site.
5. Give the owner the webhook steps.

## Newest files
- App build `ct-20261222a` (0.1.0): `test/app.json`, `test/build.txt`. Next: `ct-20261222b` or a new date.
- Worker code: loader t1, updater t1. Next: t2.

## Done
- Stage 1 app, parent page, server and tests. All 16 test suites passed on 2026-12-22, including 20 sign-ups at once for 3 spots, one organizer trying to reach another's data, and 200 athletes.
- Not tested: Cloudflare, its real database, real email, a real iPhone.

## Waiting on the owner
- Make this repo public.
- The email address the test site may send to.
- The Huddle version and colour (a number and a letter, like 7B).
- Confirm the paid Workers plan. Without it Cloudflare only sends email to addresses verified in the account.
- Later: add the GitHub webhook.

## Later stages
2 payments, waitlist and export. 3 emails, camp day and rosters. 4 security check and trial. 5 Stripe plans and About page. 6 card payments, only if trial coaches ask.
