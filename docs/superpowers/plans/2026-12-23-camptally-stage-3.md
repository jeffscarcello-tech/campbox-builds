# CampTally stage 3: emails, camp day, rosters

**Goal:** families get emails, helpers run camp day with no signal, and the organizer prints rosters and a poster.
**Architecture:** Emails are rows in a queue that hold no private link and no wording except the organizer's own message; each is written at the moment it is sent. Camp day is one saved list plus a list of small timed changes that merge by "newest wins" for each child, in and out separately. PDFs are made on the phone.
**Tech:** Cloudflare Worker + D1 + Cloudflare Email, plain JavaScript, no libraries.
**Spec:** `BUILD-BRIEF.md`, sections 5 to 9.

## Rules every task keeps
- Every organizer query goes through `scoped()`; jobs across organizers are named in `sys()` (now six).
- Health notes never in an email, export, backup, link, log or PDF. Printed rosters say "See health notes".
- Test site emails only the address Cloudflare allows. No real names or addresses in the repo.
- 52 px buttons, 4.5:1 contrast, nothing off the page at 375 px and Largest text.

## Decisions
| Topic | Decision |
|---|---|
| Queue | `mailq`, id made from its purpose, so the same email can't be queued twice. A row is claimed in one step before sending. If the Worker dies halfway, the row is marked "not sure" and never resent by itself |
| Limits | Daily limit: whole queue pauses an hour and carries on. Busy or server error: that row waits longer each time, 6 tries. Refused address: marked, shown to the organizer |
| Order | Confirmations, offers and invites go before group messages |
| Private link | Made fresh at the moment of sending. Only its hash is kept |
| Reply-to | The club's reply address, or the organizer's sign-in email if that is blank |
| Names in emails | A child's first name only, and only if it looks like a name (strangers can fill in the form) |
| Abuse | 6 confirmations a day to one address, 400 a day for one camp, 10 group messages a day for one camp |
| Group message | To everyone in, one group, families who owe, or the waitlist. Preview and exact count, then a second tap. If the count changed meanwhile, it asks again |
| Helpers | Added by email with switches. They get an email and sign in with a code. Up to 20 |
| Camp day | Opens on a camp's own days. The day before, the phone can save tomorrow's list by a tap |
| Late changes | Sent when the signal returns, even after the day, up to 14 days |
| Health on camp day | Part of the saved list only for people allowed to see it, today only, one log line per child, person and day |
| Clean-up | 12 months after the last day, or 1, 3, 6 or 24. Warned 14 days before by email and in the app. A shorter choice never deletes sooner than 15 days from now |
| Moving groups | Old and new counts change together. Keep the price or use the new group's. Can email the family |
| Names the PDF fonts lack | Drawn as a small picture, so no child is "????" on a roster |

## Tasks
- [ ] 1. Queue, templates, confirmation, offer, link and sign-in emails (`loader.js`, `server.test.mjs`)
- [ ] 2. Group messages: check, send, history
- [ ] 3. Helpers: add, switch, remove, invite email
- [ ] 4. Camp day: roster, day list, changes that merge, health in the list
- [ ] 5. Moving groups; clean-up date, warning, deletion; waivers for the PDF; Excel sheet of camp days
- [ ] 6. `pdf.js`, `qr.js`, `print.js`: rosters, sign-in sheet, signed waivers, poster
- [ ] 7. `campday.js` tab, offline saving, sign-out with who picked up
- [ ] 8. `mail.js` composer, helpers in Settings, clean-up on the camp page, moving groups on a child's page
- [ ] 9. Parent page and Help words, Excel sheet
- [ ] 10. Browser tests: camp day on two phones with one offline, composer, helpers, PDFs, tour, a11y, buttons, 200 kids
- [ ] 11. Put on the test site, check the real site, notes

## Most likely to bite
1. The phone's clock is wrong, so its change looks older or newer than it is: the server corrects by the phone's own idea of "now".
2. Two helpers sign out the same child: one record, the later one, no error for either.
3. A helper is removed while their phone is offline: their saved list goes and their changes are refused at the next connection.
4. The daily email limit runs out halfway through a 200-family message: the rest go later and nobody gets two.
5. A parent signs up with someone else's address over and over: that address gets 6 at most.
