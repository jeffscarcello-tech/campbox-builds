# CampTally stage 5: coaches pay, cancel and get refunds

**Status:** approved 2026-12-24 for the test site. Built and tested against a made-up Stripe, and installed on the test site (0.5.0, t9) with payments off. Still to do: the Stripe sandbox and the settings, then one test payment and refund by the owner.

**Goal:** a coach pays $39 or $29 for a camp by card, can cancel a camp and get the money back by the agreed rules, and About and Terms pages exist. Stripe test mode on the test site only.
**Architecture:** Each payment is a row in a new table, `bills`. Paying happens on Stripe's own page. A camp counts as paid only after the server has asked Stripe about that payment itself, prompted by Stripe's signed message or by the coach coming back. A site without Stripe keys charges nobody, so the live site stays free until its keys are added.
**Tech:** Cloudflare Worker + D1, Stripe Checkout over plain `fetch` with `Stripe-Version: 2026-12-16.endive`. No library: the Worker is one file.
**Spec:** `BUILD-BRIEF.md`, section 8.

## Rules every task keeps
- Prices, word for word: "Your first 3 camps are $39 each. After that, they're $29." Never "for life".
- Every query on `bills` goes through `scoped()`. Stripe's messages and the timer name their reason in `sys()`.
- The amount always comes from the server, never from the phone. Card details never reach CampTally.
- Stripe gets the club's id, the bill's id and the coach's email. Never a family's or a child's details.
- Camp day, emergency contacts and health notes are never locked because of money.
- Keys are Cloudflare secrets: never in the repo, the chat, a log or an error message. A test fails if `sk_`, `rk_` or `whsec_` keys appear in the source.
- The live Worker and the `live/` folder don't change in this stage without a yes. ShotPulse's Stripe account is never used.
- The security check runs again before the first real payment.

## Decisions
| Topic | Decision |
|---|---|
| Free camp | One per organizer, not per club, or a new club would mean a new free camp. The first camp they open, up to 15 athletes. Deleting it doesn't give another |
| When the free camp must be paid | When the 16th athlete signs up. Nobody is turned away. The coach is told in the app and by email, and has 7 days. Back at 15 or fewer: nothing to pay |
| After the 7 days | New sign-ups pause, and group emails, Excel export and opening another camp wait until it is paid. Everything about camp day stays open |
| Other camps | Paid before sign-up opens. "Pay $39 and open" opens it by itself once Stripe confirms |
| Price | $39 while the club has fewer than 3 paid camps, then $29. Free, given and refunded camps don't count |
| Camps made before payments start | Free for good |
| Given camps | The owner can give a coach a free camp, from the Coaches screen. For trial coaches and goodwill. Doesn't count toward the 3 |
| Dates | Once a camp's first day has come, its dates can move by 14 days at most. Otherwise one payment could cover next year's camp |
| Back in the app | From a Home Screen app, Stripe opens in its own window. After paying it shows "Paid. Go back to CampTally", and the app looks again when it comes back into view |
| Paid twice | One paid bill per camp, held by a unique index. A second payment is refunded by itself |
| Cancel camp | Any camp that was opened. Preview, number of families, then the camp's name typed in. Can't be undone. Families who are in, offered or waiting get a fixed email with the club's reply address; no free text, so it can't be misused for bulk mail. Families from a backup file are left out, and the screen says so |
| Cancelled camp | Its page says so. No sign-ups, offers, camp day or group emails. The coach still sees the list and payments, and can copy the camp for next year |
| Refund by itself | At least 7 days before the first day (the date when paid or now, whichever is earlier), and the club's first this calendar year |
| Otherwise | The coach can ask the owner, who picks "Refund", "Move to their next camp" or "No". A moved payment still counts toward the 3 |
| Refund the owner makes in Stripe | The camp keeps running. That is the "CampTally let them down" case |
| Dispute | The owner gets an email. Nothing is locked |
| Stripe down | Paying says "Try again in a few minutes". A refund waits and is tried again by the 5-minute timer |
| Tax | Off until an accountant says what applies. Prices say "CAD" |
| Trial | `OWNER_EMAIL` now means only who runs the site. A new setting, `OPEN_TO_ALL`, ends the trial. It is not turned on in this stage |
| Pages | `/about` and `/terms`, linked from sign-in, Settings and the pay screen. The seller's name is a setting on Cloudflare, not in this public repo. Terms are marked as not yet checked by a professional |

## To create, after a yes
| Where | What |
|---|---|
| Stripe (the owner) | A separate CampTally account, and a sandbox in it. Stripe requires a separate account for each independent project, and a coach's card statement would otherwise name another app |
| Stripe sandbox | One product, "One camp on CampTally", with two prices: $39.00 and $29.00 CAD, one-time |
| Stripe sandbox | One event destination to `camptallytest.shotpulse.app/api/stripe`: `checkout.session.completed`, `.async_payment_succeeded`, `.async_payment_failed`, `.expired`, `charge.refunded`, `refund.failed`, `charge.dispute.created` |
| Stripe sandbox (the owner) | One secret key that can only write Checkout Sessions, and Charges and Refunds. The owner puts it on Cloudflare |
| Worker `camptallytest` | Secrets `STRIPE_KEY`, `STRIPE_HOOK`; settings `STRIPE_PRICES`, `PAY_FROM`, `SELLER`; code t9 |
| Database `camptallytest` | Tables `bills` and `stripelog`; columns `due`, `cancelled` on `camps` |

Cost: nothing in test mode.

## Likely trouble, and what must happen
1. The coach pays and loses signal before the page returns: the camp still opens.
2. Two phones pay for one camp at the same moment: one payment stays, one goes back.
3. The 16th and 17th athletes sign up at once: one notice, one 7-day clock.
4. A camp is cancelled while a parent is on the form: that form is refused with a plain reason, or the family is counted and emailed. Never neither.
5. Cancelling is tapped twice, or the signal drops in between: one email per family, one refund.

## Tasks
Each starts with a test that fails. Server tests use a stand-in for Stripe.
- [ ] 1. `bills`, the price, who gets the free camp, and paying before opening (`loader.js`: `priceOf`, `covered`, `setStatus` answers `pay` with the price)
- [ ] 2. Stripe: `stripe(env, method, path, form, once)`, starting a payment, `settle(env, session)`, `POST /api/stripe` with the signature checked by hand (5 minutes at most, the raw text, all `v1` values)
- [ ] 3. The 16th athlete: `camps.due`, notice and email, what waits after 7 days, and what never does
- [ ] 4. Cancel camp: the emails, the parent pages, a form or an offer that arrives at that moment
- [ ] 5. Refunds: by itself, by asking, a moved payment, twice, too late, moved dates, Stripe down, a dispute
- [ ] 6. Attacks: another club's bill, made-up, old and repeated messages, a changed amount or currency, a helper paying or cancelling, a backup or a copy used to get round paying
- [ ] 7. App: pay sheet, notice on the camp and in Camps, Cancel camp, "Payments" in Settings with receipts
- [ ] 8. App for the owner: give a camp, answer refund requests
- [ ] 9. `/about` and `/terms`; a tagline for the owner to pick; new lines on the privacy page (Stripe, payment records). New words need a yes
- [ ] 10. Help entries, tour, contrast, every button tapped, offline, long names, Largest text, all suites
- [ ] 11. The test site: Stripe sandbox, t9, build 0.5.0, then the owner pays with Stripe's test card on their iPhone, cancels, and sees the refund
- [ ] 12. Notes

## Not in this stage
Real payments. They need a yes of their own, plus: the Stripe account activated with the owner's details, the professional's answers (privacy, waivers, taxes, terms), the security check, and trial coaches who say they would pay. Parents paying by card is stage 6.
