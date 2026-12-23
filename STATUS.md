# CampTally status

Last updated: 2026-12-23

## Installed right now
| Site | Worker code | App build | How to check |
|---|---|---|---|
| `camptallytest.shotpulse.app` | t3 | ct-20261222d (0.2.0) | `/api/health` |
| `camptally-updater.shotpulse.app` | t1 | - | open the address |
| Live | not created, needs a yes in stage 4 | - | - |

Next: a new date letter, 0.2.1 for a fix or 0.3.0 for stage 3. Worker code t4, updater t2.

## On Cloudflare
- Database `camptallytest` (`978afa42-1abe-474a-a816-7822fd2cc84d`), no test data left in it.
- Worker `camptallytest`: `DB`, `EMAIL` (may send to one address only, set on Cloudflare), `MAIL_FROM`, `DEV_CODES` (test only), secrets `HEALTH_KEY` and `ADMIN_PASSWORD`. Timer every 5 minutes for clean-up and offers that ran out. Nobody has the admin password: set a new one if the backup install page is ever needed.
- Worker `camptally-updater`: `TEST_DB`, secret `HOOK_SECRET`. Timer every 5 minutes. The GitHub webhook works: 0.2.0 was installed about 4 seconds after the push.
- Sending address `camptally.shotpulse.app`.

## Done
- **Stage 1:** sign-in, clubs, making and copying camps, the parent page with a signed waiver, spot limits and waitlist.
- **Stage 2:** who paid and who owes, Mark paid in one tap with Undo, part payments and money given back, offering waitlist spots with a yes or no from the parent, taking a child out and back in, private links again, Excel export, payments in backups.
- Tested: all 20 suites (292 server checks, every screen at 7 sizes in light and dark), the Excel file opened by a separate reader, and 36 checks on the real site.
- Not tested: a real sign-in email arriving, a real iPhone (Text and Email buttons, saving the Excel file through the share sheet), the Excel file in Excel or Numbers.
- Seen once in stage 1 and not explained: a saved sign-up whose "you're in" page never loaded. Not seen since; the page now asks again after 8 seconds.

## Waiting on the owner
- Try the test site on an iPhone, with made-up names only. Nobody had signed in when this was written.
- Say yes to stage 3.
- Whether to add the test site to the weekly app health check.

## Later stages
3 emails, camp day and rosters (also moving a child to another group). 4 security check and trial. 5 Stripe plans and About page. 6 card payments, only if trial coaches ask.
Before the first paying customer: the list for a professional (privacy law, waivers, taxes), then the security check.
