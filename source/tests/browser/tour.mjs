// Opens every screen and pop-up at 7 sizes with a pretend notch and home bar, and measures the layout.
// Run: node source/tests/browser/tour.mjs "app light"   (app or parent, light or dark; add shots to save pictures)
import { chromium, phone, tally } from '../kit.mjs'; import { world, coach, SIZES, safe, setSafe, APP, PARENT } from './views.mjs';
const arg = process.argv[2] || 'app light', theme = /dark/.test(arg) ? 'dark' : 'light', pics = /shots/.test(process.argv.join(' ')), T = tally('tour ' + arg), b = await chromium.launch(), { s, w } = await world(); let n = 0;
export const measure = ([sat, sab, side]) => {
  const vw = innerWidth, vh = innerHeight, bad = [], sh = document.querySelector('#sheet'), open = sh && sh.style.display === 'flex', app = document.querySelector('#app'), root = open ? sh : app || document.body, txt = e => '"' + (e.getAttribute('aria-label') || e.textContent || e.id || e.className).trim().slice(0, 24) + '"', seen = e => e.offsetParent !== null || getComputedStyle(e).position === 'fixed';
  if (document.scrollingElement.scrollWidth > vw + 1) bad.push('page scrolls sideways');
  for (const q of ['.main', '#sheetBody', '.wrap']) { const e = document.querySelector(q); if (e && e.scrollWidth > e.clientWidth + 1) bad.push(q + ' scrolls sideways by ' + (e.scrollWidth - e.clientWidth)); }
  root.querySelectorAll('*').forEach(e => { if (!seen(e) || e.closest('.hp,svg')) return; const r = e.getBoundingClientRect(); if (!r.width || !r.height) return; if (r.right > vw + 1 || r.left < -1) bad.push('off the page: ' + txt(e) + ' ' + Math.round(r.left) + '..' + Math.round(r.right)); if (e.matches('button,.btn') && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow !== 'ellipsis') bad.push('label does not fit: ' + txt(e)); });
  /* an amount, a count or a choice is never cut short or broken over two lines */
  root.querySelectorAll('.big,.cnt span,.cnt b,.seg button,.chip,.pay').forEach(e => { if (!seen(e)) return; const g = document.createRange(); g.selectNodeContents(e); const lines = new Set([...g.getClientRects()].filter(r => r.width > 1).map(r => Math.round(r.top / 6))).size; if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth) bad.push('cut short: ' + txt(e)); if (/^\$|^E-/.test(e.textContent.trim()) && lines > 1) bad.push('broken over two lines: ' + txt(e)); });
  /* clear of the notch, the rounded sides and the home bar */
  const ctl = [...root.querySelectorAll('button,a,input:not([type=file]),select,textarea')].filter(e => seen(e) && !e.closest('.hp')); ctl.forEach(e => { const r = e.getBoundingClientRect(); if (r.left < side - 1 || r.right > vw - side + 1) bad.push('under the side notch: ' + txt(e)); if (e.closest('.top') && r.top < sat) bad.push('under the notch: ' + txt(e)); if (e.closest('.tabs') && r.bottom > vh - sab + 1) bad.push('under the home bar: ' + txt(e)); });
  if (open) { const x = document.querySelector('#sheetBox').getBoundingClientRect(), k = document.querySelector('#shX').getBoundingClientRect(); if (x.top < sat - 1 && vh > vw) bad.push('pop-up runs under the notch'); if (x.height > vh * 0.885) bad.push('pop-up too tall'); if (k.top < 0 || k.bottom > vh || k.width < 44) bad.push('the X is out of view'); }
  /* rows: the same width, height and line */
  root.querySelectorAll('.row,.seg').forEach(row => { if (!seen(row)) return; const r = [...row.children].filter(seen).map(c => c.getBoundingClientRect()); for (const k of ['width', 'height', 'top']) if (Math.max(...r.map(x => x[k])) - Math.min(...r.map(x => x[k])) > 1.5) bad.push('uneven ' + k + ' in a row: ' + txt(row)); });
  root.querySelectorAll('.two').forEach(row => { if (!seen(row)) return; const f = [...row.querySelectorAll('.field')].map(c => c.getBoundingClientRect()); for (const k of ['width', 'height', 'top']) if (f.length === 2 && Math.abs(f[0][k] - f[1][k]) > 1.5) bad.push('side-by-side boxes differ in ' + k + ': ' + txt(row)); });
  root.querySelectorAll('.btn').forEach(e => { if (!seen(e)) return; const g = document.createRange(); g.selectNodeContents(e); const t = g.getBoundingClientRect(), r = e.getBoundingClientRect(); if (Math.abs((t.left + t.right - r.left - r.right) / 2) > 3) bad.push('label not centred: ' + txt(e)); });
  /* nothing on top of a control: tap the middle of each one in view */
  ctl.forEach(e => { const r = e.getBoundingClientRect(), x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2, sc = e.closest('#sheetBody,.main'), c = sc ? sc.getBoundingClientRect() : { top: 0, bottom: vh }; if (y < c.top + 2 || y > c.bottom - 2 || y < 0 || y > vh) return; const h = document.elementFromPoint(x, y); if (h && !(h === e || e.contains(h) || h.contains(e) || h.closest('label') || h.closest('.prog,.avpv,#keep'))) bad.push('covered: ' + txt(e) + ' by ' + (h.id || h.className || h.tagName)); });
  return [...new Set(bad)].slice(0, 6);
};
async function walk(pg, views, k, tag) { const i = /largest/.test(tag) ? 1 : 0;
  for (const [name, go] of views) {
    await pg.setViewportSize({ width: 393, height: 852 }); await go(pg, k, i); await pg.waitForLoadState('networkidle');
    for (const [W, H] of SIZES) { await pg.setViewportSize({ width: W, height: H }); await setSafe(pg, W, H); await pg.waitForTimeout(20); const r = await pg.evaluate(measure, safe(W, H)); n++; T.check(!r.length, tag + ', ' + name + ' at ' + W + 'x' + H + ': ' + r.join(' | '));
      const end = await pg.evaluate(sab => { const e = document.querySelector('#sheet'); if (!e || e.style.display !== 'flex' || !document.querySelector('#keep').hidden) return 0; const q = document.querySelector('#sheetBody'), t = q.scrollTop; q.scrollTop = 1e6; const l = [...q.querySelectorAll('button,a,input')].filter(x => x.offsetParent).pop(), o = l ? l.getBoundingClientRect().bottom - (innerHeight - sab) : 0; q.scrollTop = t; return o; }, safe(W, H)[1]); T.check(end <= 1, tag + ', ' + name + ' at ' + W + 'x' + H + ': last button under the home bar by ' + end);
      if (pics && [375, 852, 1280].includes(W)) await pg.shot('tour-' + tag.replace(/\W+/g, '-') + '-' + name.replace(/\W+/g, '-') + '-' + W); }
  }
  T.eq(pg.errs.filter(e => !/404/.test(e)), [], tag + ': no errors'); await pg.ctx.close();
}
const jobs = [];
if (/app/.test(arg)) { for (const k of ['plain', 'long']) for (const text of ['', 'xl']) jobs.push(async () => { const pg = await coach(b, s, w[k].c, { theme, text }); await pg.go('/'); await pg.waitForSelector('.tabs'); await walk(pg, APP.full, k, k + (text ? ' largest' : '')); });
  for (const text of ['', 'xl']) jobs.push(async () => { const pg = await coach(b, s, w.none.c, { theme, text }); await pg.go('/'); await pg.waitForSelector('.tabs'); await walk(pg, text ? APP.none : APP.none.concat(APP.out), 'none', 'nothing yet' + (text ? ' largest' : '')); }); }
else for (const k of ['plain', 'long']) jobs.push(async () => { const pg = await phone(b, s, { ctx: { colorScheme: theme } }); await walk(pg, PARENT(w), k, 'parent ' + k); });
await Promise.all(jobs.map(j => j().catch(e => T.check(false, 'stopped: ' + String(e.stack || e).slice(0, 700)))));
console.log(n + ' views measured'); await b.close(); T.done(); process.exit(process.exitCode || 0);
