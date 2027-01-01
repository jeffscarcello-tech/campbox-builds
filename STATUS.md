# CampTally status

Last updated: 2026-12-31

## Installed right now
| Site | Worker code | App build | How to check |
|---|---|---|---|
| `camptallytest.shotpulse.app` | t9 | ct-20261231b (0.5.3, what's new shows once), payments off | `/api/health` |
| `camptally-updater.shotpulse.app` | t2 | - | open the address |
| `camptally.shotpulse.app` (**live**) | t9 | ct-20261231b (0.5.3, same file as test, since Dec 31), payments off | `/api/health` |

Next: a new date letter, 0.5.3. Worker code t10, updater t3. The live site changes only after a yes in the chat.

## On Cloudflare
- Database `camptallytest` (`978afa42-1abe-474a-a816-7822fd2cc84d`). It holds the owner's own test camp.
- Worker `camptallytest`: `DB`, `EMAIL` (may send to one address only, set on Cloudflare), `MAIL_FROM`, `SITE_URL`, secrets `HEALTH_KEY`, `OWNER_EMAIL` and `ADMIN_PASSWORD`. Timer every 5 minutes for emails, clean-up and offers that ran out. Nobody has the admin password: set a new one if the backup install page is ever needed.
- **Live:** database `camptally` (`48390909-0fb7-40f6-9c19-9cdb27caf540`) and Worker `camptally`: `DB`, `EMAIL` (may write to anyone, from one sender only), `MAIL_FROM`, `SITE_URL`, `TURNSTILE_SITEKEY`, secrets `TURNSTILE_SECRET`, `OWNER_EMAIL` and `HEALTH_KEY` (its own, made on Cloudflare and never shown). No `DEV_CODES` and no `ADMIN_PASSWORD`, so there is no install page. Same 5-minute timer.
- Worker `camptally-updater`: `TEST_DB`, `LIVE_DB`, secret `HOOK_SECRET`. Timer every 5 minutes, and a GitHub webhook that installs within seconds of a push.
- Sending address `camptally.shotpulse.app`.
- Turnstile check `CampTally sign-up form`, for `camptally.shotpulse.app` only. The test site has none.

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

- **Stage 4, first half, 0.4.0 and t5: the security check.** The claude-security skill read the whole repo: 30 findings, none critical or high, 17 medium, 13 low. All 30 have a fix and a test. The report stays out of this public repo (`CLAUDE-SECURITY-*`, git-ignored), so it is only in the session that ran it.
- Tested for 0.4.0: all 45 suites (462 server checks, 95 security checks, every screen at 7 sizes in light and dark). On the real site 57 of 58 checks passed; the last one expected an old reason for an unsent email and was corrected, not run again.

- **The live site, 2026-12-24.** Made after the owner's yes, with the same Worker code (same SHA-256) and the same build as the test site. `look.mjs` passed 8 of 8 on it: health, the first page on a phone and a computer, no install page. Nobody has signed in there yet and no email has been sent from it.
- **0.4.1 and t6, the trial list, on both sites.** Asked for by the owner. Only they and the coaches on their list (Settings, Coaches) can start a club. Tested: all 46 suites, 58 of 58 on the real test site, a stranger refused there, and `look.mjs` on the live site. Since t9, `OPEN_TO_ALL` = 1 opens a site to everyone.
- **0.4.2 and t7, a privacy page and a bot check.** The owner asked for both straight on the live site, because nobody uses it yet. Tested: all 48 suites, and `look.mjs` 11 of 11 on the live site. The real check loads on the live form at the right size, and held back a test browser as it should. Not tested: a real person passing it, because Cloudflare refuses test browsers on purpose. In a test browser with a pretend `deviceScaleFactor` the box looks shrunken; with the real density it doesn't.
- **0.4.3 and t8, Face ID sign-in, on both sites.** Asked for by the owner, who said yes to live on 2026-12-24, with the new line on the privacy page. Tested: all 49 suites, 6 of 6 for Face ID and 58 of 58 on the real test site; the made-up rows were removed. A pretend Face ID was used: the real one can only be tried on the owner's iPhone. On live: `look.mjs` 11 of 11, the button shows on an iPhone-sized page, and nothing was written to the live database.

- **0.5.0 and t9, stage 5, on the test site only.** Paying for a camp, cancelling one, refunds, receipts, giving a camp, About and Terms. Tested: all 74 suites, with a made-up Stripe; 58 of 58 on the real test site with payments off, and the made-up rows were removed. **Not tested: the real Stripe**, because its sandbox isn't connected yet.

- **0.5.1, layout fixes, on both sites.** Found by a new layout check on every screen and pop-up: normal, long and empty data, Normal and Largest text, light and dark, 320 px phones to a computer. What was wrong: labels and date boxes cut off, **Remove this group** touching Cancel and Save, words tight against buttons, uneven room under pop-up titles, and the cartoon covering its choices with the phone on its side. A first version of these fixes was lost before it was saved, so they were made again. Tested: all 85 suites. The `trouble` test sometimes failed because it left a page too early; it now waits (72 runs in a row passed). The owner looked at it on the test site and said yes to it, then yes to live. Live got Worker code t9 (same SHA-256 as the test site) and the same app file on 2026-12-25, which also brought cancelling a camp, `/about` and `/terms`. It has no Stripe settings, so payments are off. Checked on live: health, first page, About, Terms, Privacy, no install page, the settings and timer as before, two new columns and two new tables in the database. Not tested on live: signing in, and `look.mjs`, because this session couldn't reach the site directly.

## Different from the brief
- Clean-up deletes the families' details after 12 months but keeps the camp's own setup, so it can be copied next year.

## Waiting on the owner
- **Stage 5:** make a separate Stripe account for CampTally with a sandbox, connect that sandbox to the chat, put the limited key on Cloudflare as `STRIPE_KEY` (Worker `camptallytest`), and say which seller name to show. Then Claude makes the product, two prices and the event destination there and sets `STRIPE_HOOK`, `STRIPE_PRICES`, `PAY_FROM` and `SELLER`. Never ShotPulse's Stripe account.
- **Stage 5, after that:** one test payment with card 4242 4242 4242 4242, cancel that camp, and see the refund.
- Read `/about` and `/terms` and say if the words are fine. They are on the live site too since 2026-12-25; Terms says it is a draft. The parts about money show once payments are on. Then pick a tagline.
- The stage 5 code is on live since 2026-12-25 with payments off. Real payments need their own yes, the professional's answers and a new security check.
- Print one poster.
- CrankPulse has the same two bar problems (`black-translucent` and `fullHeight()`). Not changed from here: the owner has a message to paste into its own project. Its saved copy answers every address, so there the page must be opened, left 10 seconds and reloaded before adding the icon.
- Finish trying stage 3 on an iPhone: add a group, open sign-up, add a made-up child, then Camp day in airplane mode. Their own camp is on the test site: don't delete it.
- Open Settings, Check for updates, and sign out and in once with an emailed code: the code now works only on the phone that asked.
- The owner approved the privacy page's words on 2026-12-24, for the trial. A professional should check it before the first paying customer. If the words change, ask again.
- Turn Face ID on once on the live site: the one from the test site does not work there.
- Prices are decided (2026-12-24): one free camp up to 15 athletes, then $39 each for a club's first 3 paid camps and $29 each after that, no reset. Refunds up to 7 days before the camp, and a refund cancels the camp and tells every family. Rules are in BUILD-BRIEF.md, section 8. Next: ask the trial coaches if they would pay it.
- Sign up one made-up child on the live site: the first real pass through the bot check.
- To know: a parent's private link works until clean-up unless the organizer replaces it.
- Sign in once on the live site with an emailed code, then add its icon from `/index.html`.
- Add the 2 or 3 trial coaches in Settings, Coaches, and send them the link. The owner does this: nothing is emailed by itself.
- Whether to add the test site to the weekly app health check.

## To find out before the trial
- How many emails a day Cloudflare allows this account. A 200-athlete camp needs over 200 in one go.
- For a professional: consent rules for group messages, and how long children's waivers must be kept.

## Later stages
4 security check and trial. 5 Stripe plans and About page. 6 parents' card payments, right after stage 5 (owner's choice, 2026-12-24). Stage 5 is being finished on the test site; stage 6 still needs a yes to start.
Before the first paying customer: the list for a professional (privacy law, waivers, taxes), then the security check.
