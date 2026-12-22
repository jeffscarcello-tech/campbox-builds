# CampTally stage 2 plan: the list, payments, waitlist and Excel

**Spec:** `BUILD-BRIEF.md`, approved 2026-12-22 (sections 5 and 7). The owner said to go on 2026-12-22. Built natively, server first, tests first.

**Goal:** an organizer sees who has paid, who owes and who is waiting, marks a family paid in one tap, offers a waitlist spot, and saves the camp to Excel.

**Architecture:** new tables `pays` and `links`, two new columns on `kids`, and new routes in `source/workers/loader.js` (t3). The People screen is rebuilt in `source/js/people.js`; the Excel file is made on the phone by `source/js/xlsx.js`.

## Rules (added to the stage 1 rules)
- Money belongs to the sign-up (the family), not to one child. Paid, Partial and Owes are worked out from the amounts and never stored.
- Marking paid adds whatever is still owed, worked out by the database, so two taps or two phones can't record it twice.
- Every spot change (offer, yes, no, take out, put back) moves the child and the group's counts in one all-or-nothing step, and only if the child is still in the state the button was shown for.
- An offered spot counts as taken. After 48 hours the child goes back to their place in line, marked as not answered, and the organizer decides what's next.
- Health notes never go in the Excel file, and neither does the fact that there are any.
- No emails in this stage. The organizer sends the offer from their own phone (text, email or copy), with a private link made for it.

## Decisions made while planning
| Question | Pick | Why |
|---|---|---|
| E-transfer or cash in one tap? | One tap uses the way used last. The row then shows Undo and a button to switch it | Most coaches get nearly all of one kind |
| How does the offer reach a parent before emails exist? | A new private link each time, kept only as a hash | The first link can't be read back |
| Who may do what? | Payments: people with the payments permission. Offers, taking out and Excel: the organizer only | Matches the brief's permissions |
| A child taken out after paying | Shows as overpaid until a refund is recorded | Nothing changes hands in the app |

## Tasks
- [ ] **1. Server: payments.** `POST people/:kid/paid`, `POST people/:kid/pays`, `DELETE people/:kid/pays/:pay`. Family totals on the list.
- [ ] **2. Server: waitlist and spots.** `POST people/:kid/spot` with `do` = offer, yes, back, out, in, wait. Parent answer at `POST /api/p/<link>/offer`. Offers run out on the 5-minute timer. Old databases get the new columns.
- [ ] **3. Server: Excel rows, backup and restore with payments.** `GET camps/:camp/export`.
- [ ] **4. People screen.** Totals, filters, one-tap paid with Undo, search by parent, open-spot note, person page with payments and spot buttons.
- [ ] **5. Excel file.** Kids, Families and Payments sheets. Opened by a separate reader in the tests.
- [ ] **6. Parent page.** What is paid and what is left, and a Yes or No to an offered spot.
- [ ] **7. Help, tests at every size, pictures looked at.**
- [ ] **8. Test site.** Worker t3, build 0.2.0, real-site check, `STATUS.md`, `README.md`.

## Likely to bite, each with a test
1. Two phones mark the same family paid at the same moment: one payment.
2. The parent says yes just as the organizer takes the offer back, or as the 48 hours end: exactly one of them wins, and the counts stay right.
3. An email scanner opens the offer link: nothing is accepted without a button press.
4. A child's name that starts with `=`: Excel shows it as text and never runs it.
5. The signal drops after a tap on Mark paid: tapping again doesn't record it twice.
