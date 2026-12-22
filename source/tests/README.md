# Tests

`node --no-warnings source/tests/all.mjs` builds once, then runs every suite side by side (about 30 seconds). Add a word to run only suites with it in the name. Logs and pictures go to `CT_TMP`, or a temporary folder.

| Suite | What it checks |
|---|---|
| `server.test.mjs` | The real Worker code on a stand-in database: sign-in, camps, sign-up, 20 at once for 3 spots, spam, waivers, health notes, clean-up, the updater, and one organizer trying every route of another |
| `browser/flow.mjs` | Real taps: make a camp, sign up a family, double tap, lost signal, long waiver, offline, updating from an older build, every leftover button |
| `browser/tour.mjs` | Every screen and pop-up at 7 sizes, light and dark, long names, nothing in the list, Largest text, with a pretend notch. Add `shots` for pictures |
| `browser/a11y.mjs` | Tap sizes, contrast and button names |
| `browser/big.mjs` | 200 athletes on a phone, 20 pages racing for 3 spots, a second coach looking in |
| `browser/buttons.mjs` | Every button in the source is tapped by some test |

`harness.mjs` is the stand-in site, `kit.mjs` the shared browser steps, `browser/views.mjs` the list of screens. All names and emails are made up.

`live.mjs` is run by hand against the real test site: see its first lines.

Not covered: real email and a real iPhone.
