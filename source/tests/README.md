# Tests

`node --no-warnings source/tests/all.mjs` builds once, then runs every suite side by side (about a minute). Add a word to run only suites with it in the name. Logs and pictures go to `CT_TMP`, or a temporary folder.

| Suite | What it checks |
|---|---|
| `server.test.mjs` | The real Worker code on a stand-in database: sign-in, camps, sign-up, 20 at once for 3 spots, spam, waivers, health notes, clean-up, the updater, and one organizer trying every route of another |
| `security.test.mjs` | One part for each group of findings from the security check: codes, invitations, what a helper sees, limits, uploads, private links, clean-up. Also the trial list, the bot check and Face ID (iPhone and Windows kinds of key), and ways around them |
| `pay.test.mjs` | Paying on the server, with a made-up Stripe: prices, the free camp, paying twice, lost and forged messages, the 16th athlete, cancelling, refunds, gifts, one club trying another's payments, moving dates, the script-free pages |
| `browser/money.mjs` | The same by tapping: paying from a browser and from the Home Screen, a slow bank, Stripe down, the 7 days, cancelling, receipts, asking for and answering refunds, giving a camp, and a site where nobody pays |
| `browser/safe.mjs` | The same by tapping: yes or no to helping, the trial list, the bot check (with a made-up Cloudflare script), the privacy page, Face ID, less for helpers, replacing a link, deleting made-up sign-ups, a phone passed between parents, what is left on a phone, signing out with no signal |
| `browser/flow.mjs` | Real taps: make a camp, sign up a family, double tap, lost signal, long waiver, offline, updating from an older build, every leftover button, and the iPhone Home Screen app when iOS starts it short |
| `browser/list.mjs` | Real taps for the list: Mark paid, Undo, part payments, two phones at once, offers and the parent's answer, 48 hours, and the Excel file opened by a separate reader (needs Python with `openpyxl`) |
| `browser/day.mjs` | A first camp step by step, camp day on several phones with no signal and lost answers, other days, helpers, emails, and every PDF, and the posters: every design with short, long and crowded camps, nothing cut off or overlapping, and a limit on ink |
| `browser/tour.mjs` | Every screen and pop-up at 7 sizes, light and dark, long names, nothing in the list, Largest text, with a pretend notch. Fails if an amount is cut short. Add `shots` for pictures |
| `browser/tour.mjs "app light" checker` | The same screens measured by the shared layout checker (`layout-check.mjs`), from 320 px up, with the browser's own notch: words cut off, things that overlap or are covered, small buttons, contrast. Also the room above buttons and under pop-up titles. Findings that are right on purpose are in `ALLOW`, each with its reason |
| `layout.selftest.mjs` | Proves the layout checker: a good page passes, 19 broken ones are caught |
| `browser/a11y.mjs` | Tap sizes, contrast and button names |
| `browser/big.mjs` | 200 athletes on a phone, a 200-child camp day, 20 pages racing for 3 spots, a second coach looking in |
| `browser/buttons.mjs` | Every button in the source is tapped by some test |
| `liveface.mjs` | Face ID on the real **test** site with a made-up account. Not part of `all.mjs`. How to prepare and clean up is at its top |

`harness.mjs` is the stand-in site, `kit.mjs` the shared browser steps, `browser/views.mjs` the list of screens. All names and emails are made up.

`look.mjs` looks at a real site and changes nothing, so it is the one for the live site. `live.mjs` makes clubs and sign-ups: **test site only**. It is run by hand against the real test site: see its first lines. It uses made-up addresses, which the test site refuses to email. Delete its two clubs afterwards.

Not covered: real email and a real iPhone.
