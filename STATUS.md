# CampTally status

Last updated: 2026-12-23

## Installed right now
| Site | Worker code | App build | How to check |
|---|---|---|---|
| `camptallytest.shotpulse.app` | t4 | ct-20261223a (0.3.0) | `/api/health` |
| `camptally-updater.shotpulse.app` | t1 | - | open the address |
| Live | not created, needs a yes in stage 4 | - | - |

Next: a new date letter, 0.3.1 for a fix or 0.4.0 for stage 4. Worker code t5, updater t2.

## On Cloudflare
- Database `camptallytest` (`978afa42-1abe-474a-a816-7822fd2cc84d`), no test data left in it.
- Worker `camptallytest`: `DB`, `EMAIL` (may send to one address only, set on Cloudflare), `MAIL_FROM`, `SITE_URL`, `DEV_CODES` (test only), secrets `HEALTH_KEY` and `ADMIN_PASSWORD`. Timer every 5 minutes for emails, clean-up and offers that ran out. Nobody has the admin password: set a new one if the backup install page is ever needed.
- Worker `camptally-updater`: `TEST_DB`, secret `HOOK_SECRET`. Timer every 5 minutes, and a GitHub webhook that installs within seconds of a push.
- Sending address `camptally.shotpulse.app`.

## Done
- **Stage 1:** sign-in, clubs, making and copying camps, the parent page with a signed waiver, spot limits and waitlist.
- **Stage 2:** who paid and who owes, Mark paid, part payments, waitlist offers, taking a child out and back in, Excel export.
- **Stage 3:** confirmation, offer and group emails; camp day check-in and sign-out with no signal; helpers; rosters and waivers as PDF; poster and QR code; moving a child to another group; clean-up dates with a warning email.
- Tested: all 29 suites (448 server checks, every screen at 7 sizes in light and dark), PDFs opened by separate readers, QR codes read back, and 55 checks on the real site.
- Not tested: any real email arriving, a real iPhone (share menu, Text, Email and Call buttons, a gym with no signal), printing on paper, the Excel file in Excel or Numbers.
- Seen once in stage 1 and not explained: a saved sign-up whose "you're in" page never loaded. Not seen since; the page now asks again after 8 seconds.

## Different from the brief
- Clean-up deletes the families' details after 12 months but keeps the camp's own setup, so it can be copied next year.

## Waiting on the owner
- Try the test site on an iPhone, with made-up names only. Nobody had signed in when this was written.
- Say yes to stage 4, and separately to the live site when it is asked for.
- Whether to add the test site to the weekly app health check.

## To find out before the trial
- How many emails a day Cloudflare allows this account. A 200-athlete camp needs over 200 in one go.
- For a professional: consent rules for group messages, and how long children's waivers must be kept.

## Later stages
4 security check and trial. 5 Stripe plans and About page. 6 card payments, only if trial coaches ask.
Before the first paying customer: the list for a professional (privacy law, waivers, taxes), then the security check.
