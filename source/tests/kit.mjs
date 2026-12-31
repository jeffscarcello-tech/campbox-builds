// Shared pieces for the browser tests: the real server code, a built copy of the app, and phones that fail the run on any error.
import './no-news.mjs';
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url'; import { execFileSync } from 'node:child_process';
import { startSite, installBuild, newIp } from './harness.mjs';
export const { chromium } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url)); export const TMP = process.env.CT_TMP || '/tmp/camptally-tests';
/* all.mjs builds once and sets CT_READY, so suites running side by side share that build */
export const buildTo = (name, env = {}) => { const d = path.join(TMP, name); if (process.env.CT_READY && fs.existsSync(path.join(d, 'build.txt'))) return d; fs.mkdirSync(d, { recursive: true }); execFileSync('node', [path.join(here, '..', 'build.mjs')], { env: Object.assign({}, process.env, { CT_OUT: d }, env) }); return d; };
export const shots = path.join(TMP, 'shots'); fs.mkdirSync(shots, { recursive: true });
/* a second copy of the server's clock check: skip loader's 15 second app memory by starting a new site for each build */
export async function site(dist, opts) { const s = await startSite(opts); await installBuild(s.DB, dist || buildTo('main')); return s; }
export function tally(name) { let ok = 0; const bad = []; return { check(c, m) { if (c) ok++; else { bad.push(m); console.log('  FAIL', m); } return !!c; }, eq(a, b, m) { return this.check(JSON.stringify(a) === JSON.stringify(b), m + ': got ' + JSON.stringify(a) + ', wanted ' + JSON.stringify(b)); }, done() { console.log(name + ': ' + ok + ' passed, ' + bad.length + ' failed'); if (bad.length) process.exitCode = 1; return !bad.length; } }; }
/* one phone: its own storage and its own address. Any page error or console error is remembered; allow: text of errors that are expected */
export async function phone(browser, s, o = {}) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 393, height: 852 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce', extraHTTPHeaders: { 'x-test-ip': newIp() }, serviceWorkers: o.sw ? 'allow' : 'block', acceptDownloads: true, baseURL: s.url }, o.ctx || {}));
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: s.url }).catch(() => {}); if (o.init) await ctx.addInitScript(o.init);
  const pg = await ctx.newPage(), errs = []; pg.setDefaultTimeout(6000);
  pg.on('pageerror', e => errs.push('page error: ' + e.message)); pg.on('console', m => { if (m.type() === 'error' && !(o.allow || []).some(a => (m.text() + ' ' + m.location().url).includes(a))) errs.push('console: ' + m.text() + ' ' + m.location().url); });
  pg.errs = errs; pg.ctx = ctx; pg.go = p => pg.goto(s.url + p); pg.txt = sel => pg.locator(sel).first().innerText(); pg.toast = () => pg.locator('#toast').innerText();
  pg.shot = n => pg.screenshot({ path: path.join(shots, n + '.png'), fullPage: !!o.full }); return pg;
}
export async function signInUi(pg, email) { await pg.go('/'); await pg.fill('#siEmail', email); await pg.click('#siGo'); const code = (await pg.txt('#siBox .note b')).trim(); await pg.fill('#siCode', code); await pg.waitForSelector('#fcGo, .tabs, .inv'); }
export async function draw(pg) { const p = pg.locator('#sigPad svg'); await p.scrollIntoViewIfNeeded(); const b = await p.boundingBox(); await pg.mouse.move(b.x + 30, b.y + 50); await pg.mouse.down(); for (let i = 1; i <= 12; i++) await pg.mouse.move(b.x + 30 + i * 16, b.y + 50 + (i % 2 ? 24 : -14)); await pg.mouse.up(); }
/* fills the parent form for one made-up family */
export async function fillForm(pg, camp, kids = [{ first: 'Avery', last: 'Sample', dob: '2017-05-04' }]) {
  for (const [i, k] of kids.entries()) { if (i) await pg.click('#more'); const p = '#kid' + i + '_'; await pg.fill(p + 'first', k.first); await pg.fill(p + 'last', k.last); await pg.fill(p + 'dob', k.dob); await pg.locator('[data-kid="' + i + '"] .g').nth(k.g || 0).click(); if (k.allergies) await pg.fill(p + 'allergies', k.allergies); for (const e of await pg.$$('[data-kid="' + i + '"] select')) await e.selectOption({ index: 1 }); }
  await pg.fill('#parent_name', 'Robin Sample'); await pg.fill('#parent_email', 'robin@example.com'); await pg.fill('#parent_phone', '204 555 0100');
  if (await pg.$('#ec_name')) { await pg.fill('#ec_name', 'Sam Sample'); await pg.fill('#ec_phone', '204 555 0101'); } if (await pg.$('#pickup')) await pg.fill('#pickup', 'Robin and Sam');
  if (await pg.$('#sign_name')) { await pg.fill('#sign_name', 'Robin Sample'); await pg.fill('#sign_rel', 'Parent'); await draw(pg); }
}
