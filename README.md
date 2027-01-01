# CampTally

Camp registration for coaches who run one to five camps a year. Parents sign up on one phone page; the organizer runs it from a phone.
What is installed where, and what is waiting: [STATUS.md](STATUS.md). The full plan: [BUILD-BRIEF.md](BUILD-BRIEF.md).

This repo is public. No keys, passwords, real names, emails or anything about real kids goes in it.

## Recent changes
- Dec 31 2026, `ct-20261231a` (0.5.2): **what's new**. Up to three plain lines above Update now, and once after updating.
- **ct-20261225a (0.5.1), 2026-12-25, both sites, Worker code t9.** Layout fixes on every screen and pop-up. Two boxes side by side go under each other where a label or a date doesn't fit (small phones, Largest text), so nothing is cut off. The same room above every button and under every pop-up title. A long camp name in Largest text gets the whole line, with Open or Cancelled under it. A smaller cartoon with the phone on its side.
- **ct-20261224e (0.5.0), 2026-12-24, Worker code t9. On the live site since 2026-12-25 with 0.5.1.** Coaches can pay for a camp, cancel a camp and get their money back; receipts; the site owner can give a camp away and answer refund requests; pages `/about` and `/terms`. Payments stay off until a site has its Stripe settings.
- **ct-20261224d (0.4.3), 2026-12-24, Worker code t8.** Sign in with Face ID, Touch ID, a fingerprint or Windows Hello, next to the emailed codes.
- **ct-20261224c (0.4.2), 2026-12-24, Worker code t7.** A privacy page at `/privacy`, linked from the sign-up form, private pages, sign-in and Settings. A bot check (Cloudflare Turnstile) on the parent form of the live site.
- **ct-20261224b (0.4.1), 2026-12-24, Worker code t6.** The trial: only the site owner and the coaches on their list can start a club. The list is in Settings under **Coaches**, for the owner only.
- **The live site, 2026-12-24, updater code t2.** `camptally.shotpulse.app` with its own Worker and database, starting on 0.4.0. Each site takes only its own folder, and trouble with one never stops the other.
- **ct-20261224a (0.4.0), 2026-12-24, Worker code t5.** Fixes from the security check. A sign-in code works only on the phone that asked for it. Helpers have to say yes before they are in, see less, and can leave a club. Private links can be replaced and a wrong email address fixed. **Delete sign-ups** removes made-up ones in one go. Less stays on a phone, and signing out works with no signal. Daily limits on sign-ups, emails and backups.
- **ct-20261223f (0.3.5), 2026-12-23.** The other half of the blurry top on iPhones: the top bar is now pinned, solid and as wide as the screen on every screen, which is what iOS looks for before it leaves its blur out. Settings spots an old Home Screen icon and says how to replace it.
- **ct-20261223e (0.3.4), 2026-12-23.** The web address on the poster's tear-off tabs is always whole.
- **ct-20261223d (0.3.3), 2026-12-23.** Three new poster designs (big ball, big dates, tear-off tabs) with a picture for the sport, in the club's colour or black only. Line drawings, so about half the ink of the old one.
- **ct-20261223c (0.3.2), 2026-12-23.** iPhone Home Screen app: a solid status bar, so iOS no longer blurs the top or starts the app short (read only when the icon is added), and with an older icon the tabs stay whole above the strip iOS leaves.
- **ct-20261223b (0.3.1), 2026-12-23.** A first camp is easier to get going: one next step on the camp page, a preview that says it is one, **Add a child** for the organizer, and Camp day says what is missing. Camp day also looks again each time its tab is tapped.
- **ct-20261223a (0.3.0), 2026-12-23, Worker code t4.** Emails, camp day with no signal, helpers, rosters and waivers as PDF, poster and QR code, moving a child to another group, clean-up with a warning.
- **ct-20261222d (0.2.0), 2026-12-23, Worker code t3.** Payments, waitlist offers, taking a child out and back in, and the Excel file.
- **ct-20261222c (0.1.2), 2026-12-22, Worker code t2.** A lost reply after signing up no longer leaves a parent waiting; Cloudflare may not add its counting script to pages.
- **ct-20261222b (0.1.1), 2026-12-22.** Logo picked: Huddle 6 in navy, with navy buttons in light and gold in dark.
- **ct-20261222a (0.1.0), 2026-12-22.** First test build: sign-in, clubs, camps, the parent sign-up page and a read-only People list. Worker code t1.

## The top of the iPhone app
From iOS 26, a Home Screen app gets a blur over its top unless both of these are true:
1. The status bar is a solid one: `apple-mobile-web-app-status-bar-style` is `default`, never `black-translucent`. iOS reads it only when the icon is added.
2. Four points down, in the middle, there is a `fixed` or `sticky` box at least 90% as wide as the screen, more than 10 px tall, with a solid `background-color` and no `backdrop-filter`. `theme-color` does nothing here.

**Always add the icon from `/index.html`.** Safari opens `/` from the copy it saved on an earlier visit, so an icon added from there can take the old page's setting and keep it for good. The owner's re-added icon stayed blurry until it was added from `/index.html`, then the top was sharp. `/index.html` is never answered from the saved copy, and the icon still opens `/`. How to tell: Settings shows "Is the top blurry?" only on an old icon.

`.top` is that box, and `#edge` stands in on screens with no top bar. This page never scrolls as a whole, so `nudge()` in `ui.js` moves it 1 px and back as the app opens, to make iOS look. The rule comes from WebKit's code as written up at github.com/rexdotsh/ios-pwa-top-blur. `edge()` in `tour.mjs` checks it on every screen, but the blur itself only shows on a real iPhone.

## Folders
| Folder | What |
|---|---|
| `test/` | The build the test site installs: `app.json` and `build.txt` |
| `live/` | The build the live site installs. Only after the owner's yes, and always the same file that was tested in `test/` |
| `pending/` | Later: a live build waiting for a yes |
| `source/` | Everything the build is made from, the Worker code and the tests |
| `logo-ideas/` | Logo choices |
| `docs/` | Stage plans |

## How an update reaches a phone
1. A finished build is pushed to `test/` on `main`.
2. The Worker `camptally-updater` copies it into the database, reads it back to check it, and switches over. A GitHub webhook tells it the moment a build is pushed (`/hook`, signed with `HOOK_SECRET`). It also looks every 5 minutes, as a backup.
3. The Worker `camptallytest` serves the app from the database. `/api/health` names the installed build.
4. The app compares its own build with `/api/health` and offers **Update now**. It never reloads without a tap.

Worker code (`source/workers/`) does not go through GitHub. It is uploaded through the Cloudflare connector.

## Settings on the Workers
| Name | Worker | What |
|---|---|---|
| `DB` | camptallytest | The database |
| `HEALTH_KEY` (secret) | camptallytest | Scrambles health notes. If it is lost, notes already saved can't be opened |
| `ADMIN_PASSWORD` (secret) | camptallytest | Backup install page `/admin` |
| `TURNSTILE_SITEKEY`, `TURNSTILE_SECRET` (secret) | camptally only | The bot check on the parent form. Without both there is none |
| `OWNER_EMAIL` (secret) | camptallytest | The site owner's sign-in address. While it is set, the site is a trial |
| `EMAIL`, `MAIL_FROM` | camptallytest | Cloudflare Email. On the test site it may write only to the addresses on its allowed list |
| `SITE_URL` | camptallytest | The site's own address, for links in emails. No queued email goes out without it |
| `STRIPE_KEY`, `STRIPE_HOOK` (secrets), `STRIPE_PRICES`, `PAY_FROM` | camptallytest, not set yet | Coaches pay for camps. All four are needed, or nobody is charged. `STRIPE_PRICES` looks like `3900=price_…,2900=price_…`. Camps made before the date `PAY_FROM` are free for good |
| `SELLER` | camptallytest, not set yet | The seller's name on Terms and receipts. Kept out of this repo |
| `OPEN_TO_ALL` = 1 | none | Ends the trial: anyone can start a club, and `OWNER_EMAIL` only says who runs the site |
| `DEV_CODES` = 1 | none, only in tests | Shows the sign-in code on screen, and only for `@example.com` addresses. Taken off the test site with t5. **Never set it on a real site** |
| `TEST_DB`, `LIVE_DB`, `HOOK_SECRET` (secret) | camptally-updater | The databases it installs into, and the webhook's signature |

The live Worker `camptally` has the same settings as `camptallytest`, with its own database and `HEALTH_KEY`, no list of allowed addresses on `EMAIL`, and no `ADMIN_PASSWORD`.

## How the important parts work
- **Each organizer sees only their own camps.** Every row carries the club's id, and every query goes through `scoped(env, org)`. Anything that belongs to someone else answers the same "not found" as something that doesn't exist.
- **The last spot.** The database itself refuses a group count above its limit, and a sign-up is saved all or nothing, brothers and sisters included. While a group has a waitlist, new parents join the line.
- **Money belongs to the family**, not the child. Only payments are stored; paid, partial and owes are worked out from them each time. "Mark paid" adds whatever is still owed in one database step, so two phones can't record it twice. Money given back is a payment below zero.
- **Offers.** An offered spot is held for 48 hours (`OFFER_HOURS`) and counts as taken. Unanswered, the child goes back to the same place in line. Opening the link accepts nothing: the parent has to tap Yes. The offer goes by email, and the organizer can also send it from their own phone.
- **The Excel file** is made on the phone (`source/js/xlsx.js`). Everything typed by a parent is saved as text, so a name can't run as a formula. Nothing about health is in it.
- **Double taps and lost signal.** Each form carries a one-time id. Sending it again returns the first result.
- **Waivers.** Each saved wording is a new version that never changes. A sign-up points at the exact version signed, with the date and signature.
- **Health notes** are scrambled in the database, opened one child at a time by people the organizer allows, and each opening is logged. On camp day they come along with the list, only for people allowed to see them. They are never in emails, links, backups, Excel or PDFs. They are deleted 30 days after camp.
- **Emails** wait in the table `mailq`. A confirmation is saved together with the sign-up. Each row is claimed before it is sent, so nobody gets two. A failed one is tried again up to 6 times over about 17 hours. If Cloudflare gives no answer it is marked "unsure" and never sent again by itself. When Cloudflare's daily limit is reached the queue rests for an hour. Limits are at the top of `loader.js`.
- **Group messages** go once to each address, however many kids they have. The number on the button must match the number the server counts, or nothing is sent.
- **Camp day** (`source/js/campday.js`) keeps the day's list on the phone. Each tap is saved there first and sent when there is signal. For each child the newest tap wins, in and out apart, whatever order they arrive in.
- **Sign-in.** A code belongs to the page that asked for it: `/api/auth/start` gives back an id, and the code works only with that id (table `codes`: `id` is `sha256('camptally:ask:' + id)`, `code` is `sha256('camptally:code:' + email + ':' + code)`). Each phone keeps a number of its own (`ct_dev`). A phone that has signed in before has its own limit, so strangers guessing can't lock its owner out.
- **Face ID** (`source/js/passkey.js`, and `pkSignIn()` and `passkeys()` in `loader.js`; from CrankPulse). The device keeps the private key and does the check. Table `passkeys` holds the public key, table `pkch` the questions that wait for an answer: each works once, for 5 minutes. The server checks the exact address, that the device checked the person, the signature and the counter. A code and Face ID both end in `newSession()`. It is offered once per phone after a code, once there is a club, and never on a camp day. "Sign out on all phones" turns it off for the account. Up to 10 devices. **A key works on one web address only**, so test and live each need their own, and a new address means everyone turns it on again. Never write "passkey" on screen.
- **Helpers** are asked by email and get in only after they say yes (table `invites`, 30 days). They see camps and names. Phone numbers, birth dates and pick-up need Camp day, amounts need Payments, notes need Health notes. Email addresses, answers and signed waivers are for the organizer only.
- **The trial.** While the secret `OWNER_EMAIL` is set, a new account needs to be on the owner's list (table `coaches`) or asked to help by a club, and only the owner and the list can start a club (`mayStart()`). Someone else hears it only after typing a right code, so nobody can try out who is on the list. Being taken off stops new clubs, not the ones they have. Adding somebody emails nobody. To open the site to everyone, set `OPEN_TO_ALL` = 1 and keep `OWNER_EMAIL`. `/api/health` says `trial`.
- **The bot check.** With `TURNSTILE_SITEKEY` and the secret `TURNSTILE_SECRET` both set, the parent form shows Cloudflare Turnstile and `signUp()` asks Cloudflare about the pass (`human()`): it must be a clear yes, for the action `signup`, from this site's own address. It is asked last, so a form with a mistake doesn't use up its pass, and never for a form that was already saved. If Cloudflare can't be asked, nothing is saved and the parent taps again. To switch it off, take one of the two away. Only `/c/` pages may load Cloudflare's script. `/api/health` says `botCheck`.
- **What a coach pays** (table `bills`, one row per payment, gift or free camp; `payOf()` says how a camp stands). The server picks the price. Paying happens on Stripe's page; `settle()` asks Stripe about that one payment, called by Stripe's signed message (`/api/stripe`), by the app when the coach comes back, and by the 5-minute timer. However often it runs, only the first time counts. A second payment for a camp goes back by itself. Stripe gets the club's number, the payment's number and the coach's email, and nothing about families.
- **The 16th athlete** in a free camp starts 7 days (`camps.due`, `overSt()`). Nobody is turned away. After that `late()` answers `pay_first` for new sign-ups, group emails, Excel and opening other camps. Never use it for camp day, contacts or health notes.
- **Cancelling a camp** (`cancelCamp()`) is one database step: status, one email per family, and the refund if the rule gives one. The rule is in `refundOf()`: 7 days before the first day by British Columbia's date, the earlier of the date when paid and the date now, once a year for a club. Otherwise the coach asks and the owner answers.
- **From the Home Screen**, Stripe's page opens over the app, and the app stays behind with a pop-up that asks every 15 seconds and whenever it comes back into view (`source/js/bills.js`). In a browser the page is replaced, and `/paid` leads back.
- **Pages without a script** (`privacy`, `about`, `terms`, `paid`): the parts between `<!--pay-->` show only where coaches pay, and those between `<!--trial-->` only where they don't.
- **The privacy page** is `source/privacy.html`, with no script. It promises what the code does, so change it together with the code: how long things are kept, who sees what, and what is in emails.
- **Signing out** clears the phone first and tells the server after, from a list of its own (`ct_bye`) when there was no signal. An answer that arrives after signing out or switching clubs is dropped in `api()` (`ui.js`).
- **A half-filled parent form** is kept in its tab for 30 minutes and asked about before it shows. On the organizer's phone (`?own=`) it isn't kept at all.
- **Limits** are named constants at the top of `loader.js`: sign-ups per network, waiting children per group, confirmations, group emails (less in an account's first week), new camps, waiver versions and restores. Families from a backup file never get group emails.
- **Posters** (`source/js/poster.js`): `MAKE` has the three designs, `DRAW` works out the pictures as lines. Everything stays 18 points from the paper's edge, and words shrink to fit before anything is left out. Design and ink are remembered on the phone, the picture per camp.
- **PDFs** are made on the phone (`source/js/pdf.js`, no library) and handed to the share menu. Rosters say "See health notes", never what they are.
- **Clean-up.** The families' details go 12 months after camp (1, 3, 6, 12 or 24 can be picked), after an email 14 days before. The camp's own setup stays so it can be copied next year.
- **The parent's private link** is stored only as a fingerprint, so a copy of the database doesn't give the links away. Sending it again can end the older ones, and fixing the parent's email address always does.

## Build and test
- **What's new** (Dec 31 2026): every new version needs an entry at the top of `source/news.json`: none to three short, plain lines on what users can now do or what is fixed. Behind-the-scenes changes: leave the list empty (`"t": []`). The build stops when the entry is missing. The lines show above Update now, and once after updating (`source/whatsnew.js`); new people see nothing. No server part: the build adds the lines to the end of `sw.js`, and an older page reads them there. Test: `node source/tests/browser/whatsnew.test.mjs`; the other tests switch the list off. Nobody reads a list twice (Dec 31, Jeff's report): what was shown above Update now does not come again after the update (`<key>_told`), and an older build named by a server copy that lags is not offered as new (`WhatsNew.now`).
- `source/version.json` holds the build name and label. `source/brand.json` and `source/icon.svg` hold the colour and logo.
- `node source/build.mjs` writes `dist/app.json` and `dist/build.txt`. Copy both into `test/`.
- Tests: [source/tests/README.md](source/tests/README.md).

Parts copied from CrankPulse and RosterPulse are marked at the top of each file. Those apps were only read.
