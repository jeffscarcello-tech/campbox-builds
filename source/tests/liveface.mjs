// Face ID on the real test site, with a made-up account and a pretend Face ID in the browser. TEST site only, never the live one.
// Needs a code for live-three@example.com in the test database (X_ID, X_CODE) and that address in `coaches`; delete both, and what this made, afterwards.
// Run: CT_URL=https://camptallytest.shotpulse.app X_ID=.. X_CODE=.. node --use-env-proxy --no-warnings source/tests/liveface.mjs
import { chromium, tally } from './kit.mjs'; const URL0 = process.env.CT_URL || '', MAIL = 'live-three@example.com', T = tally('live face'); if (!/^https:\/\/camptallytest\./.test(URL0)) { console.log('test site only'); process.exit(1); }
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1', b = await chromium.launch(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {}), c = await b.newContext({ viewport: { width: 393, height: 852 }, userAgent: UA, serviceWorkers: 'block', baseURL: URL0 }), p = await c.newPage(), errs = []; p.setDefaultTimeout(12000); p.on('pageerror', e => errs.push(e.message));
const d = await c.newCDPSession(p); await d.send('WebAuthn.enable'); await d.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
const out = async all => { await p.click('.tab[data-v=settings]'); await p.click('#sOut'); await p.click(all ? '#soAll' : '#soOne'); await p.waitForSelector('#siEmail'); }, has = (s, re) => p.waitForFunction(([q, r]) => new RegExp(r).test((document.querySelector(q) || {}).innerText || ''), [s, re.source]).then(() => true, () => false);
/* the code was put in the database by hand, so no email is asked for */
await p.route('**/api/auth/start', r => r.fulfill({ json: { ok: true, id: process.env.X_ID } }));
try {
  await p.goto('/'); await p.waitForSelector('#siPk', { state: 'visible' }); T.check(true, 'the button is there'); await p.fill('#siEmail', MAIL); await p.click('#siGo'); await p.fill('#siCode', process.env.X_CODE); await p.waitForSelector('#fcGo'); await p.fill('#clName', 'Live Club Three'); await p.click('#fcGo'); await p.click('#pkYes'); T.check(await has('#toast', /Next time/), 'offered and turned on');
  await out(); await p.click('#siPk'); await p.waitForSelector('.tabs'); T.eq(await p.evaluate(() => [CT.ui.st().user.email, CT.ui.org().name]), [MAIL, 'Live Club Three'], 'in again with Face ID only');
  await p.click('.tab[data-v=settings]'); await p.click('#sPk'); T.check(await has('#sheetBody', /iPhone[^]*Added[^]*used/), 'Settings lists it'); await p.click('#shX');
  await out(true); await p.waitForTimeout(1500); await p.click('#siPk'); T.check(await has('#siPkE', /was removed/), 'signing out on all phones turned it off');
} catch (e) { T.check(false, 'stopped: ' + String(e).slice(0, 300)); }
T.eq(errs, [], 'no page errors'); await b.close(); T.done(); process.exit(process.exitCode || 0);
