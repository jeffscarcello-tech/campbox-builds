# CampTally: Build Brief

Status: **approved by the owner on 2026-12-22**, including the stage 1 list in section 10. The live site and Stripe are asked again.
Written 2026-12-22. This repo is public: no keys, real names, emails or real children's details in it.

**Name:** CampTally, chosen by the owner on 2026-12-22. The repo stays `campbox-builds`. The first four ideas were turned down: it is a sports camp app, so nothing with tents or outdoor camping. The owner picked Huddle (kids in a ring from above) from the ten sports ideas in `logo-ideas/round-2/`. Ten versions of it and five colours are in `logo-ideas/huddle/`. The owner picked version 6 (Checked in) in colour E (navy).

## 1. What it is and why

Camp registration that a coach can set up on a phone in under 10 minutes. The buyer runs one to five camps a year and today uses a Google Form, a spreadsheet and e-transfers. The app replaces those three, and it starts from the owner's own working camp app.

**It wins by** being simpler than the other tools, treating e-transfer and cash as the normal way to pay, and charging a low flat price.

**It fails if** one organizer ever sees another's families, two families get the same last spot, a health note leaks, or a coach needs help to publish a first camp.

**Not in this version:** leagues and team schedules, overnight-camp features, text messages, French, an App Store app, photos of anyone.

## 2. Decisions (owner, 2026-12-22)

| Topic | Decision |
|---|---|
| Name | CampTally |
| Spot | Held at sign-up. Optional pay-by date. The organizer decides whether to release an unpaid spot |
| Waitlist | Organizer taps Offer spot. The parent has 48 hours to accept |
| Siblings | One sign-up for several kids. Optional sibling discount |
| Health notes | Seen by the organizer and the helpers they choose. Encrypted. Never in Excel, emails or links |
| Camp day | Works with no signal. That day's list stays on the signed-in phone and is deleted the next day |
| Clean-up | Health notes 30 days after camp, everything else after 12 months, with a warning email first. A lawyer to say how long signed waivers must be kept |
| First market | Canada outside Quebec, in English. The privacy page says data can't be locked to Canada |
| Email | Cloudflare Email Service |
| Prices | Decided 2026-12-24: $39 a camp for a club's first 3 paid camps, then $29 (see "Money") |

## 3. Approaches considered

The owner leaves the technical choices to the builder. The builder's picks:

**Keeping organizers apart**
- **A. One database, with the organizer's id on every row (picked).** One helper adds the organizer id to every query, and tests attack it. It's the simplest to update and back up. The risk is a query that skips the helper, so a test fails the build if any route reaches organizer tables without it.
- B. One database per organizer. Stronger walls, but each Worker must be connected to each database, so a new customer means a Worker change, and every update must run on every database.
- C. One Durable Object per organizer. Strong walls and good last-spot safety, but a new pattern none of the owner's other apps use, with harder checks and backups.

**The last spot**
- **A. A counter per group that the database refuses to push past the limit (picked).** The sign-up and the counter change happen in one all-or-nothing step, so nothing is half saved.
- B. Count the rows, then insert. Two parents can pass the count at the same moment. Rejected.

## 4. What gets copied (read only, never changed)

| From | Pieces |
|---|---|
| CrankPulse (`crankpulse-builds`) | `source/index.html` styles, sheets, tabs and toasts; settings and help; `source/js/avatar.js`; sign-in, rate limits and app loading in `source/workers/loader.js`; `source/workers/updater.js`; `source/sw.js`; `source/build.mjs`; test harness and browser tests |
| RosterPulse (`tryout-builds`) | `qr.js`, `pdf.js`, `checkin.js`, offline records and merging in `sync.js`, `install.js`, invited helpers, About and Privacy page layout |
| The owner's live camp app | Code patterns only: numbered form cards, progress bar, field errors, signature pad, payment status, search and filters, Excel writer. Its database is never read |

Copied files get a first-line comment naming where they came from. The app has its own storage names and cache names, so it can't clash with the other apps on one phone.

**Two gaps in the live camp app that this app fixes:** it saves only "I Agree" and not the waiver wording, and it has no spot limit.

## 5. How it works

### People
- **Organizer:** email and a 6-digit code. Has a club name, logo, colour and reply-to email.
- **Helper:** invited by the organizer, signs in by email code. The organizer switches on each permission: check-in, payments, health notes. Health notes start off.
- **Parent:** no account. A private link in the confirmation email shows the sign-up, what is owed and how to pay, and is where they accept an offered spot. It never shows health notes.
- **Registered child:** no account, photo or avatar.

### What is asked of parents
Athlete's name, date of birth and group; parent's name, email and phone; one emergency contact; who may pick up; allergies; other health notes; the organizer's own questions; waiver signature. The organizer can turn off anything they don't need. A note beside custom questions says not to ask for health card numbers.

### Sign-up rules
- Each Submit carries a one-time id. A double tap or a retry after a lost signal returns the first result instead of a second sign-up.
- Siblings save together or not at all. If a group fills while the form is open, nothing is saved, and the parent chooses another group or the waitlist for that child with the rest of the form still filled in.
- An offered waitlist spot counts as taken until it is accepted, declined or 48 hours pass. Accepting needs a button press, because email scanners open links by themselves.
- The organizer can add one more child to a full group, and the app says it is raising the limit.
- Spam: hidden trap field and rate limits loose enough for a gym full of parents on one Wi-Fi. If spam gets through, Cloudflare Turnstile is the next step, and the owner is asked first.

### Waiver
- The organizer pastes their own text. The app supplies no legal wording and says it has not been checked by a lawyer.
- Every change makes a new version. A sign-up keeps the exact text signed, the typed name, the drawn signature, the relationship to the child, and the date and time.
- Long waivers scroll inside the page at full length, and can be saved as a PDF.

### Health notes
- Encrypted before they are stored, with a key held only as a Worker secret, and tied to the one sign-up.
- Opened only on an athlete's own page or the camp-day list, by people allowed to see them. Each opening is logged with who and when.
- Left out of Excel, backup files, emails, links, problem reports and server logs. Printed rosters show only "See health notes".

### Money the parent owes
- E-transfer or cash. One tap marks a sign-up paid in full, with Undo. Part payments, method, date and reference go on the detail sheet.
- Paid, Partial and Owes are worked out from the amounts, never typed.

### Camp day
- Check-in, allergies, emergency contacts, and sign-out with who picked up.
- The day's list is saved on the signed-in phone. Changes made with no signal are sent when it returns, and two helpers' changes merge.
- **Limit:** a closed web app can't delete anything. The list is removed the next time the app is opened after camp day, and it won't show once the day is over. Losing a phone is covered by signing that phone out, which clears the list the next time it connects.

### Clean-up
- The date is set when the camp is made and shown on its page. The organizer gets a warning email 14 days before, and can save the Excel file and signed waivers first.
- The organizer can delete a camp's data at any time, after typing the camp's name.
- **Limit:** Cloudflare keeps restore points for its databases for up to [30 days](https://developers.cloudflare.com/d1/reference/time-travel/), so deleted data is fully gone up to 30 days later. The privacy page must say so.

### Email
- Sent from the app's address, with replies going to the organizer.
- A message to a group shows a preview and the exact number of people, then needs a second tap to send. Each address gets one copy, even with three kids.
- Messages wait in a queue sent in small lots, so a limit or an error continues later and nobody gets two.
- Cloudflare includes [3,000 a month](https://developers.cloudflare.com/email-service/platform/pricing/), shared with the owner's other apps, plus a [daily limit](https://developers.cloudflare.com/email-service/platform/limits/) that starts low. The real limit must be known before a 200-athlete camp uses this.
- The test site can send only to addresses the owner has approved. Cloudflare enforces this, not just the app.

## 6. Look

CrankPulse's layout, sizes, spacing and button shapes. Its own accent colour, picked with the logo. Clean, trustworthy and sporty. The parent page takes the organizer's logo and colour, and the app darkens or lightens that colour when the text on it would be hard to read.

Tabs: **Camps, People, Camp day, Settings.**

In from version 1: light and dark, visible version, Check for updates, Report a problem, backup and restore, text size, searchable offline Help. The backup file leaves out health notes, and a restore makes a new copy and never overwrites.

## 7. Stages

Each stage is finished, tested and on the test site before the next one starts.

| Stage | What the owner can do at the end |
|---|---|
| **1. Camps and sign-up** | Sign in, make and publish a camp in under 10 minutes, copy last year's camp, share the link, and sign up kids on the parent page with a signed waiver. Spot limits hold. Confirmation shows on screen |
| **2. The list** | See who has paid, owes or is waiting; search and filter; mark paid in one tap; offer a waitlist spot; export to Excel |
| **3. Emails, camp day, rosters** | Confirmation, offer and group emails; check-in and sign-out with no signal; helpers; PDF rosters; QR code and poster; clean-up dates |
| **4. Security and trial** | `claude-security` run and its findings fixed, live site set up after a yes, then 2 or 3 coaches the owner knows |
| **5. Plans and About page** | Organizers pay the owner through Stripe, in test mode until a yes. About, Privacy and Terms pages |
| **6. Parents' card payments** | Right after stage 5 (owner's choice, 2026-12-24). An organizer connects their own Stripe account, and parents can pay by card next to e-transfer and cash. Stripe test mode until a yes |

**Before the trial in stage 4:** real families' details go in for the first time, so the owner approves the privacy page, and trial coaches are told it is a trial.

**Before the first paying customer:** the owner gets a short list for a professional to check, covering privacy law, waivers (including how long to keep them) and taxes.

## 8. Money

### Prices (chosen by the owner, 2026-12-24)
| Camp | Price |
|---|---|
| Try it | Free, one camp, up to 15 athletes |
| A club's first 3 paid camps | $39 CAD each |
| Every paid camp after that | $29 CAD each |

- One payment for one camp. No subscription, no yearly pass, no pack of camps, and no reset after a year without a camp.
- Paid camps are counted per club, not per person. The free camp and refunded camps don't count.
- Say "$29 a camp after that". Never "for life": it would be a promise that prices never change.

Suggested by the decision council, to confirm when stage 5 is planned: at the 15 limit no family is turned away and no camp-day list or health note is locked, and the organizer gets a week to pay. A payment belongs to one camp, so changing the dates of an old camp doesn't make a free new one.

### Refunds to organizers (chosen by the owner, 2026-12-24; built in stage 5)
- Full refund up to 7 days before the camp's first day. None after that.
- **A refund cancels the camp**, so nobody gets the money back and still runs the camp here. The registration page says it is cancelled; camp day, check-in and group emails turn off for that camp. It can't be opened again.
- Every family gets an email that the camp is cancelled. The organizer first sees a preview and the number of families, and must confirm.
- The organizer can still see the family list, to pay parents back. Clean-up dates stay the same.
- One automatic refund per club each year. After that the owner decides.
- Cancelled inside the 7 days: no money back, but the owner can move the payment to the club's next camp. Families still get the email.
- A refunded camp doesn't count toward the first 3 paid camps. Stripe keeps its fee on a refund.
- What parents paid is between them and the organizer. It never goes through the owner.
- The 7 days count from the camp's first day as it was when the organizer paid or as it is now, whichever is earlier. Otherwise moving the date would reopen the refund.
- There is no "Cancel camp" yet, only "Close sign-up". A professional checks the wording before the first paying customer.

No coach has said yet that they would pay this. Ask the trial coaches: "Would you pay $39 each for your first 3 camps, then $29?"

### Similar tools, read December 2026
| Tool | Price |
|---|---|
| [CampPulse 360](https://camppulse360.com/pricing) | US$2 per sign-up + 1.5%. Also takes e-transfer |
| [Campio](https://campio.io/pricing) | $5 per player, + 3% if it handles payments |
| [Camp Network](https://campnetwork.com/pricing) | US$75 a month beyond 50 sign-ups a year paid outside its system |
| [Campix](https://campix.io/pricing) | Free + 2%, or $79 CAD a month + 1.5% |

### Stage 5: organizers pay the owner
Stripe Checkout with one-time payments. No subscriptions, so no Stripe Billing. The server marks a camp as paid only after Stripe's signed message arrives, never because a success page opened. Built in a Stripe sandbox with limited keys. Tax collection stays off until an accountant says what applies.

### Stage 6: parents pay by card (right after stage 5)
Optional for each organizer, and e-transfer stays the main way to pay. CampTally adds no fee of its own. A child is marked paid only after Stripe's signed message arrives. The organizer is told before switching it on what Stripe charges ([2.9% + $0.30](https://stripe.com/en-ca/pricing) for a Canadian card, about $3.93 on $125) and that Stripe [keeps its fee on a refund](https://docs.stripe.com/refunds). Stripe charges the app's owner [nothing extra](https://stripe.com/en-ca/connect/pricing) when it sets and collects the organizers' fees itself. To plan: refunds when a camp is cancelled, a card payment that arrives for a spot just lost, and disputes.

Stripe Connect with direct charges. Each organizer has their own full Stripe account and is the seller, pays Stripe's fees and handles refunds. The money goes to the organizer and never through the owner's account. Built on Accounts v2, with card payments switched on only once Stripe says the organizer's account is active.

## 9. Testing

CrankPulse's tour, a11y, buttons and sheet tests, copied and adapted: 375, 393 and 430 px in both directions and 1280 px, every theme, fake notch and home bar, long names, zero and many items, Largest text, offline, and updating from an older build.

| Extra test | Must happen |
|---|---|
| Two organizers, every route tried with the other's ids | Always refused, and nothing hints that the item exists |
| Helper without a permission | Health notes and payments refused by the server, not just hidden |
| 20 sign-ups at once for 3 spots | Exactly 3 get in, 17 are offered the waitlist |
| Double tap, and signal lost after Submit | One sign-up |
| Very long waiver, then edited | Readable on a phone; earlier sign-ups keep the old text |
| Three siblings, one group full | Nothing half saved |
| Spam burst, and 30 parents on one Wi-Fi | Spam stopped, parents not |
| 200-athlete camp on a phone | Smooth to scroll and search |
| Search for a made-up health note in every email, export, backup, link and log | Never found |
| Clean-up with a fake clock | Warned once, then deleted on time |

## 10. What will be created

The stage 1 rows were approved on 2026-12-22. The rows marked "asked again" were not. On 2026-12-22 no Worker, database or shotpulse.app address used the name.

| When | What |
|---|---|
| Stage 1 | Database `camptallytest` |
| Stage 1 | Worker `camptallytest` at `camptallytest.shotpulse.app`, running a small job every 5 minutes for emails and clean-up |
| Stage 1 | Worker `camptally-updater` at `camptally-updater.shotpulse.app`, checking GitHub every 5 minutes |
| Stage 1 | Sending address on `camptally.shotpulse.app` in Cloudflare Email. It adds new DNS records to shotpulse.app and changes none that are there |
| Stage 1 | Secrets on those Workers: admin password, health-note key, GitHub webhook secret |
| Stage 1 | One GitHub webhook, added by the owner in the browser with step-by-step links |
| Stage 1 | Permission to push finished builds to this repo's `main` branch, which the updater reads |
| Stage 4, asked again | Live database `camptally` and live Worker `camptally` at `camptally.shotpulse.app` |
| Stage 5, asked again | Stripe sandbox, products, prices and webhook |

Expected added cost up to stage 4: none, if the account is on Cloudflare's paid Workers plan and stays inside its included amounts. The plan couldn't be confirmed from here.

**The health-note key can't be read back once saved.** If it is lost, stored health notes can't be opened. They are short-lived, so the plan accepts this.

## 11. Names

Checked with web searches and a read-only domain search. Nothing was bought. The Canadian and US trademark registers were not searched directly.

**Chosen: CampTally.** Someone else owns camptally.com, and its page didn't load, so who they are is unknown. camptally.app and camptally.ca were free (about US$8 and US$9 a year). The app starts on shotpulse.app, so nothing needs buying now.

| Name | Found | .com / .app / .ca |
|---|---|---|
| LanyardPulse | Nothing with this name | all free |
| HeadcountPulse | Nothing with this name | all free |
| DropoffPulse | Nothing with this name | all free |
| KneepadPulse | Nothing with this name. PadPulse is a rocket-launch app | all free |
| WaterbreakPulse | Nothing with this name. Waterbreak and WaterPulse are water-drinking apps | all free |
| SignedAndSet | Nothing with this name | all free |
| CampTape | Nothing with this name | all free |
| PaidAndPacked | Nothing with this name. Several apps are called Packed | all free |
| CampTally | Nothing with this name, but someone owns the .com and its page didn't load | .app and .ca free |
| CampCubby | Nothing with this name. Cubby is a daycare app, which is close | all free |

**Rejected:** CampPulse (two products in this field), WhistlePulse (a messaging company), PinniePulse (pinnie.app does sports sign-ups), PinnieUp (reads like the Pin-Up betting app), SpotHeld (a booking-deposit product at spotheld.com), CampBox (.com taken, close to Campix and Campio), WarmupPulse (WarmPulse is a sports heart-rate app), RollcallPulse and TipoffPulse (crowded by apps called RollCall and Tipoff), SidelinePulse, ClipboardPulse, SpotPulse and FrontTable (.com taken or for sale).

## 12. Not checked yet

- Whether the Cloudflare account is on the paid Workers plan, and its daily email limit.
- Consent rules for collecting children's details in each province.
- How long signed waivers for children must be kept.
