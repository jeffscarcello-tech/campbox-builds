# CampTally status

Last updated: 2026-12-22, 22:45 UTC

## Installed right now
| Site | Worker code | App build | How to check |
|---|---|---|---|
| `camptallytest.shotpulse.app` | t2 | ct-20261222c (0.1.2) | `/api/health` |
| `camptally-updater.shotpulse.app` | t1 | - | open the address |
| Live | not created, needs a yes in stage 4 | - | - |

Next: app `ct-20261222d` or a new date, 0.1.3 or 0.2.0 for stage 2. Worker code t3, updater t2.

## On Cloudflare
- Database `camptallytest` (`978afa42-1abe-474a-a816-7822fd2cc84d`), no test data left in it.
- Worker `camptallytest`: `DB`, `EMAIL` (may send to one address only, set on Cloudflare), `MAIL_FROM`, `DEV_CODES` (test only), secrets `HEALTH_KEY` and `ADMIN_PASSWORD`. Timer every 5 minutes for clean-up. Nobody has the admin password: set a new one if the backup install page is ever needed.
- Worker `camptally-updater`: `TEST_DB`, secret `HOOK_SECRET`. Timer every 5 minutes.
- Sending address `camptally.shotpulse.app`. The other shotpulse.app records and the other apps' addresses are unchanged.

## Done
- **Stage 1 is on the test site:** sign-in, clubs, making and copying camps, the parent page with a signed waiver, spot limits and waitlist, People (view only).
- Logo: Huddle 6 in navy.
- Tested on 2026-12-22: all 17 suites, and 18 checks on the real site (`source/tests/live.mjs`), including 20 sign-ups at once for 3 spots on the real database.
- Seen once on the real site and not explained: a saved sign-up whose "you're in" page never loaded. It did not happen again in 24 tries. The page now asks again after 8 seconds, then says the form was saved.
- Not tested: a real sign-in email arriving, a real iPhone, the GitHub webhook as sent by GitHub itself.

## Waiting on the owner
- Try the test site on an iPhone, with made-up names only.
- Add the GitHub webhook (steps were sent in the chat). Until then updates install within 5 minutes.
- Say yes to stage 2.
- Whether to add the test site to the weekly app health check.

## Later stages
2 payments, waitlist and export. 3 emails, camp day and rosters. 4 security check and trial. 5 Stripe plans and About page. 6 card payments, only if trial coaches ask.
Before the first paying customer: the list for a professional (privacy law, waivers, taxes), then the security check.
