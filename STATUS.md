# CampTally status

Last updated: 2026-12-23

## Installed right now
| Site | Worker code | App build | How to check |
|---|---|---|---|
| `camptallytest.shotpulse.app` | t4 | ct-20261223f (0.3.5) | `/api/health` |
| `camptally-updater.shotpulse.app` | t1 | - | open the address |
| Live | not created, needs a yes in stage 4 | - | - |

Next: a new date letter, 0.3.6 for a fix or 0.4.0 for stage 4. Worker code t5, updater t2.

## On Cloudflare
- Database `camptallytest` (`978afa42-1abe-474a-a816-7822fd2cc84d`). It holds the owner's own test camp.
- Worker `camptallytest`: `DB`, `EMAIL` (may send to one address only, set on Cloudflare), `MAIL_FROM`, `SITE_URL`, `DEV_CODES` (test only), secrets `HEALTH_KEY` and `ADMIN_PASSWORD`. Timer every 5 minutes for emails, clean-up and offers that ran out. Nobody has the admin password: set a new one if the backup install page is ever needed.
- Worker `camptally-updater`: `TEST_DB`, secret `HOOK_SECRET`. Timer every 5 minutes, and a GitHub webhook that installs within seconds of a push.
- Sending address `camptally.shotpulse.app`.

## Done
- **Stage 1:** sign-in, clubs, making and copying camps, the parent page with a signed waiver, spot limits and waitlist.
- **Stage 2:** who paid and who owes, Mark paid, part payments, waitlist offers, taking a child out and back in, Excel export.
- **Stage 3:** confirmation, offer and group emails; camp day check-in and sign-out with no signal; helpers; rosters and waivers as PDF; poster and QR code; moving a child to another group; clean-up dates with a warning email.
- Tested: all 36 suites (448 server checks, every screen at 7 sizes in light and dark), PDFs opened by separate readers, QR codes read back, and 55 checks on the real site.
- The owner confirmed on an iPhone: sign-in codes arrive, and Save as PDF opens the share menu.
- **Fixed in 0.3.1 after the owner's first try:** they got stuck in the preview of a camp with no group, and Camp day didn't say why it was empty.
- **Fixed in 0.3.2 after the owner's photo:** the bottom bar was cut off in the Home Screen app. The owner confirmed it on their iPhone.
- **0.3.5, the blurry top:** 0.3.2 changed only the status bar setting, and the owner still saw the blur. iOS also needs a pinned, solid, full-width bar at the top, which is now on every screen. It stayed blurry until the icon was added again from `/index.html`, because Safari had handed over its saved old page. **The owner confirmed on their iPhone that the top is sharp.**
- **New in 0.3.3 and 0.3.4:** three poster designs. Printed pictures of them were read by a separate QR reader, tear-off tabs included.
- Not tested: a real confirmation email arriving, the rest on a real iPhone (Text, Email and Call buttons, a gym with no signal), printing on paper, the Excel file in Excel or Numbers.
- Seen once in stage 1 and not explained: a saved sign-up whose "you're in" page never loaded. Not seen since; the page now asks again after 8 seconds.

## Different from the brief
- Clean-up deletes the families' details after 12 months but keeps the camp's own setup, so it can be copied next year.

## Waiting on the owner
- Print one poster.
- CrankPulse has the same two bar problems (`black-translucent` and `fullHeight()`). Not changed from here: the owner has a message to paste into its own project. Its saved copy answers every address, so there the page must be opened, left 10 seconds and reloaded before adding the icon.
- Finish trying stage 3 on an iPhone: add a group, open sign-up, add a made-up child, then Camp day in airplane mode. Their own camp is on the test site: don't delete it.
- **Stage 4 has a yes for the security check only.** It has not run yet: the claude-security skill needs Dynamic workflows, turned on in `.claude/settings.json`, and a session started after that. Run it on the whole repo at medium effort, then fix what it finds, with a test for each fix.
- Inviting coaches needs its own yes, and so does the live site.
- Whether to add the test site to the weekly app health check.

## To find out before the trial
- How many emails a day Cloudflare allows this account. A 200-athlete camp needs over 200 in one go.
- For a professional: consent rules for group messages, and how long children's waivers must be kept.

## Later stages
4 security check and trial. 5 Stripe plans and About page. 6 card payments, only if trial coaches ask.
Before the first paying customer: the list for a professional (privacy law, waivers, taxes), then the security check.
