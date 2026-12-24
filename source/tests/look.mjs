// A look at a real site that changes nothing: no sign-in, no sign-up, no email. Safe on the live site.
// CT_URL=https://camptally.shotpulse.app CT_BUILD_WANT=ct-20261224a node --use-env-proxy --no-warnings source/tests/look.mjs     (add CT_SHOTS=folder for pictures, CT_TRIAL=1 if the trial should be on)
import { chromium, tally } from './kit.mjs';
const url = process.env.CT_URL, want = process.env.CT_BUILD_WANT, T = tally('look'), get = p => fetch(url + p, { redirect: 'manual' });
const h = await (await get('/api/health')).json(); T.check(h.ok && h.app === 'camptally' && h.build === want && h.email && h.healthNotes, 'the build is installed, email and health notes are set up: ' + JSON.stringify(h)); if (process.env.CT_TRIAL) T.eq([h.trial, (await get('/api/site/coaches')).status], [process.env.CT_TRIAL === '1', 401], 'the trial is as expected, and its list is closed to strangers');
const [home, admin, camp, priv, me, sw, man, icon] = await Promise.all(['/', '/admin', '/api/c/no-such-camp', '/p/' + '0'.repeat(40), '/api/me', '/sw.js', '/manifest.webmanifest', '/icon-192.png'].map(get));
T.eq([home.status, admin.status, camp.status, me.status, sw.status, man.status, icon.status], [200, 404, 404, 401, 200, 200, 200], 'each address answers as it should, and there is no install page');
T.check(/script-src 'self' 'sha256-/.test(home.headers.get('content-security-policy')) && home.headers.get('x-frame-options') === 'DENY', 'only our own scripts may run'); T.check(/noindex/.test(priv.headers.get('x-robots-tag') || ''), 'private pages stay out of search');
const b = await chromium.launch(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {});
for (const [w, hh] of [[390, 844], [1280, 800]]) { const c = await b.newContext({ viewport: { width: w, height: hh }, deviceScaleFactor: 2 }), p = await c.newPage(), bad = []; p.on('pageerror', e => bad.push(String(e))); p.on('console', m => { if (m.type() === 'error') bad.push(m.text()); });
  await p.goto(url + '/'); await p.getByRole('button', { name: 'Email me a code' }).waitFor(); const t = await p.evaluate(() => [document.body.innerText, document.documentElement.scrollWidth <= innerWidth]);
  T.check(t[0].includes(want) && t[1] && !/test site/i.test(t[0]), 'the first page at ' + w + ': right version, nothing off the side, nothing about a test site'); T.eq(bad, [], 'no errors at ' + w); if (process.env.CT_SHOTS) await p.screenshot({ path: process.env.CT_SHOTS + '/look-' + w + '.png' }); await c.close(); }
await b.close(); T.done();
