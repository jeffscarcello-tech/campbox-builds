// Opens every screen and pop-up at 7 sizes with a pretend notch and home bar, and measures the layout.
// Run: node source/tests/browser/tour.mjs "app light"   (app, day, new, money or parent, light or dark; add shots to save pictures)
import { chromium, site, buildTo, phone, tally } from '../kit.mjs'; import { world, dayWorld, coach, fresh, FRESH, SIZES, safe, setSafe, APP, DAY, PARENT, MONEY, moneyWorld } from './views.mjs'; import { checkPage, SIZES as CHECK_SIZES } from '../layout-check.mjs';
const arg = process.argv[2] || 'app light', theme = /dark/.test(arg) ? 'dark' : 'light', pics = /shots/.test(process.argv.join(' ')), T = tally('tour ' + arg), b = await chromium.launch(), { s, w } = await (/^money/.test(arg) ? moneyWorld() : /^day/.test(arg) ? dayWorld() : /^new/.test(arg) ? site(buildTo('main')).then(s => ({ s })) : world()); let n = 0;
/* iPhone Home Screen app: iOS leaves the top sharp only if the thing 4 px down in the middle is a pinned, solid bar as wide as the screen
   (WebKit's rules, see "The top of the iPhone app" in README.md). A pop-up lies over it: iOS keeps the bar it already found. */
const edge = () => {
  /* iOS looks through "takes no taps" */ const all = new CSSStyleSheet(); all.replaceSync('*{pointer-events:auto!important}'); document.adoptedStyleSheets = [all]; let e = document.elementsFromPoint(innerWidth / 2, 4).filter(x => !x.closest('#sheet'))[0]; document.adoptedStyleSheets = []; const from = e && (e.id || e.className || e.tagName);
  while (e && !/fixed|sticky/.test(getComputedStyle(e).position)) e = e.parentElement; if (!e) return 'nothing pinned at the top (' + from + ')'; const c = getComputedStyle(e), r = e.getBoundingClientRect(), name = e.id || e.className, rgb = (c.backgroundColor.match(/[\d.]+/g) || []).map(Number);
  if (r.width < 0.9 * (innerWidth - 8)) return name + ' is not the full width'; if (r.height <= 10) return name + ' is too thin'; if (r.height > innerHeight * 0.9) return 'only the whole page is pinned, not a bar (' + name + ')'; if (rgb.length === 4 && rgb[3] < 0.75) return name + ' is see-through'; if (+c.opacity < 1 || (c.backdropFilter && c.backdropFilter !== 'none')) return name + ' is not solid'; return '';
};
export const measure = ([sat, sab, side]) => {
  const vw = innerWidth, vh = innerHeight, bad = [], sh = document.querySelector('#sheet'), open = sh && sh.style.display === 'flex', app = document.querySelector('#app'), root = open ? sh : app || document.body, txt = e => '"' + (e.getAttribute('aria-label') || e.textContent || e.id || e.className).trim().slice(0, 24) + '"', seen = e => e.offsetParent !== null || getComputedStyle(e).position === 'fixed';
  if (document.scrollingElement.scrollWidth > vw + 1) bad.push('page scrolls sideways');
  for (const q of ['.main', '#sheetBody', '.wrap']) { const e = document.querySelector(q); if (e && e.scrollWidth > e.clientWidth + 1) bad.push(q + ' scrolls sideways by ' + (e.scrollWidth - e.clientWidth)); }
  root.querySelectorAll('*').forEach(e => { if (!seen(e) || e.closest('.hp,svg')) return; const r = e.getBoundingClientRect(); if (!r.width || !r.height) return; if (r.right > vw + 1 || r.left < -1) bad.push('off the page: ' + txt(e) + ' ' + Math.round(r.left) + '..' + Math.round(r.right)); if (e.matches('button,.btn') && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow !== 'ellipsis') bad.push('label does not fit: ' + txt(e)); });
  /* an amount, a count or a choice is never cut short or broken over two lines */
  root.querySelectorAll('.big,.cnt span,.cnt b,.seg button,.chip,.pay').forEach(e => { if (!seen(e)) return; const g = document.createRange(); g.selectNodeContents(e); const lines = new Set([...g.getClientRects()].filter(r => r.width > 1).map(r => Math.round(r.top / 6))).size; if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth) bad.push('cut short: ' + txt(e)); if (/^\$|^E-/.test(e.textContent.trim()) && lines > 1) bad.push('broken over two lines: ' + txt(e)); });
  /* clear of the notch, the rounded sides and the home bar */
  const ctl = [...root.querySelectorAll('button,a,input:not([type=file]),select,textarea')].filter(e => seen(e) && !e.closest('.hp')); ctl.forEach(e => { const r = e.getBoundingClientRect(); if (r.left < side - 1 || r.right > vw - side + 1) bad.push('under the side notch: ' + txt(e)); if (e.closest('.top,#pv') && r.top < sat) bad.push('under the notch: ' + txt(e)); if (e.closest('.tabs') && r.bottom > vh - sab + 1) bad.push('under the home bar: ' + txt(e)); });
  if (open) { const x = document.querySelector('#sheetBox').getBoundingClientRect(), k = document.querySelector('#shX').getBoundingClientRect(); if (x.top < sat - 1 && vh > vw) bad.push('pop-up runs under the notch'); if (x.height > vh * 0.885) bad.push('pop-up too tall'); if (k.top < 0 || k.bottom > vh || k.width < 44) bad.push('the X is out of view'); }
  /* rows: the same width, height and line */
  root.querySelectorAll('.row,.seg').forEach(row => { if (!seen(row)) return; const r = [...row.children].filter(seen).map(c => c.getBoundingClientRect()); for (const k of ['width', 'height', 'top']) if (Math.max(...r.map(x => x[k])) - Math.min(...r.map(x => x[k])) > 1.5) bad.push('uneven ' + k + ' in a row: ' + txt(row)); });
  root.querySelectorAll('.two').forEach(row => { if (!seen(row)) return; const f = [...row.querySelectorAll('.field')].map(c => c.getBoundingClientRect()); for (const k of ['width', 'height', f.length === 2 && f[1].top >= f[0].bottom ? 'left' : 'top']) if (f.length === 2 && Math.abs(f[0][k] - f[1][k]) > 1.5) bad.push('side-by-side boxes differ in ' + k + ': ' + txt(row)); });
  root.querySelectorAll('.btn').forEach(e => { if (!seen(e)) return; const g = document.createRange(); g.selectNodeContents(e); const t = g.getBoundingClientRect(), r = e.getBoundingClientRect(); if (Math.abs((t.left + t.right - r.left - r.right) / 2) > 3) bad.push('label not centred: ' + txt(e)); });
  /* nothing on top of a control: tap the middle of each one in view */
  ctl.forEach(e => { const r = e.getBoundingClientRect(), x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2, sc = e.closest('#sheetBody,.main'), c = sc ? sc.getBoundingClientRect() : { top: 0, bottom: vh }; if (y < c.top + 2 || y > c.bottom - 2 || y < 0 || y > vh) return; const h = document.elementFromPoint(x, y); if (h && !(h === e || e.contains(h) || h.contains(e) || h.closest('label') || h.closest('.prog,.avpv,#keep,#pv'))) bad.push('covered: ' + txt(e) + ' by ' + (h.id || h.className || h.tagName)); });
  return [...new Set(bad)].slice(0, 6);
};
async function walk(pg, views, k, tag) { if (NEAT) return neat(pg, views, k, tag); const i = /largest/.test(tag) ? 1 : 0;
  for (const [name, go] of views) {
    await pg.setViewportSize({ width: 393, height: 852 }); await go(pg, k, i); await pg.waitForLoadState('networkidle');
    for (const [W, H] of SIZES) { await pg.setViewportSize({ width: W, height: H }); await setSafe(pg, W, H); await pg.waitForTimeout(20); const r = await pg.evaluate(measure, safe(W, H)); if (!/^parent/.test(tag)) { const t = await pg.evaluate(edge); T.check(!t, tag + ', ' + name + ' at ' + W + 'x' + H + ': iOS would blur the top: ' + t); } n++; T.check(!r.length, tag + ', ' + name + ' at ' + W + 'x' + H + ': ' + r.join(' | '));
      const end = await pg.evaluate(sab => { const e = document.querySelector('#sheet'); if (!e || e.style.display !== 'flex' || !document.querySelector('#keep').hidden) return 0; const q = document.querySelector('#sheetBody'), t = q.scrollTop; q.scrollTop = 1e6; const l = [...q.querySelectorAll('button,a,input')].filter(x => x.offsetParent).pop(), o = l ? l.getBoundingClientRect().bottom - (innerHeight - sab) : 0; q.scrollTop = t; return o; }, safe(W, H)[1]); T.check(end <= 1, tag + ', ' + name + ' at ' + W + 'x' + H + ': last button under the home bar by ' + end);
      if (pics && [375, 852, 1280].includes(W)) await pg.shot('tour-' + tag.replace(/\W+/g, '-') + '-' + name.replace(/\W+/g, '-') + '-' + W); }
  }
  T.eq(pg.errs.filter(e => !/404|mail\/check|\/cancel$/.test(e)), [], tag + ': no errors'); await pg.ctx.close();
}
/* The same screens again, measured by the shared layout checker (../layout-check.mjs), with a notch the browser itself pretends to have.
   Run: node source/tests/browser/tour.mjs "app light" checker */
const NEAT = /^checker$/.test(process.argv[3] || ''), ALLOW = [
  /^words cut off: in the box .*input#(bName|bPlace|gName|clName|yName|yNote)\)/,   // a long name somebody typed: a box scrolls as you type
  /^covered: .* by "Taken off" \(div#toast\)/];   // a message that is gone after 2.6 seconds and lets taps through
/* our own spacing rules, which the shared checker doesn't have: room above and below every button and box, and the same room under every pop-up title */
const spacing = () => {
  const bad = [], sh = document.querySelector('#sheet'), open = sh && sh.style.display === 'flex', root = open ? document.querySelector('#sheetBox') : document.querySelector('.main') || document.body, seen = e => e.offsetParent !== null && !e.closest('.hp,svg'), nm = e => '"' + (e.getAttribute('aria-label') || e.textContent || e.placeholder || e.id).trim().slice(0, 24) + '"';
  const boxes = [...root.querySelectorAll('.btn,.field,.paper,.note,.seg,.mailpv,.link,.addr')].filter(e => seen(e) && !e.closest('.item,.lg')).map(e => [e, e.getBoundingClientRect()]).filter(x => x[1].height);
  const words = [], tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n; while ((n = tw.nextNode())) { const e = n.parentElement; if (!n.textContent.trim() || !seen(e) || e.matches('textarea,option')) continue; const r = document.createRange(); r.selectNodeContents(n); words.push([e, r.getBoundingClientRect()]); }
  for (const [a, p] of boxes) { for (const [b, q] of boxes) if (a !== b && !a.closest('#keep') === !b.closest('#keep') && !a.contains(b) && !b.contains(a) && Math.min(p.right, q.right) - Math.max(p.left, q.left) > 4 && q.top >= p.bottom - 1 && q.top - p.bottom < 5.5) bad.push('touching: ' + nm(a) + ' and ' + nm(b) + ' ' + Math.round(q.top - p.bottom)); if (a.matches('.btn')) for (const [b, q] of words) if (!a.contains(b) && Math.min(p.right, q.right) - Math.max(p.left, q.left) > 4 && p.top >= q.bottom - 1 && p.top - q.bottom < 7.5) bad.push('words tight above: ' + nm(a) + ' ' + Math.round(p.top - q.bottom)); }
  if (open) { const b = document.querySelector('#sheetBody'), h = document.querySelector('#shHead').getBoundingClientRect().bottom, tops = words.concat(boxes).filter(x => b.contains(x[0])).map(x => x[1].top + b.scrollTop); [...b.querySelectorAll('.sw1,.item,.av,.avpv,img')].filter(seen).forEach(e => tops.push(e.getBoundingClientRect().top + b.scrollTop)); const g = Math.min(...tops) - h; if (g < 1 || g > 13) bad.push('space under the title: ' + Math.round(g)); }
  return [...new Set(bad)];
};
async function neat(pg, views, k, tag) {
  const i = /largest/.test(tag) ? 1 : 0, cdp = await pg.ctx.newCDPSession(pg), notch = ([t, b, s]) => cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: t, topMax: t, bottom: b, bottomMax: b, left: s, leftMax: s, right: s, rightMax: s } }), seen = new Map();
  for (const [name, go] of views) {
    await pg.setViewportSize({ width: 393, height: 852 }); await notch([0, 0, 0]); await go(pg, k, i); await pg.waitForLoadState('networkidle');
    for (const [, W, H] of CHECK_SIZES) { const I = W < 376 ? [0, 0, 0] : safe(W, H); await pg.setViewportSize({ width: W, height: H }); await notch(I); await pg.waitForTimeout(20); n++; const keep = line => { const key = name + ': ' + line.replace(/-?\d+(\.\d+)?/g, '#'); if (!seen.has(key)) seen.set(key, [name + ': ' + line]); seen.get(key).push(W + 'x' + H); };
      (await pg.evaluate(spacing)).forEach(keep);
      for (const f of await checkPage(pg, { dialog: '#sheet', ignore: '.hp', rowsIgnore: '.item.pr', insets: { t: I[0], b: I[1], l: I[2], r: I[2] } })) { const line = f.kind + ': ' + f.what; if (!ALLOW.some(r => r.test(line))) keep(line); }
    }
    /* one tall picture of each, to see all of it at once */
    if (pics) { await notch([0, 0, 0]); await pg.setViewportSize({ width: 375, height: 1500 }); await pg.waitForTimeout(60); await pg.shot('neat-' + tag.replace(/\W+/g, '-') + '-' + name.replace(/\W+/g, '-')); }
  }
  for (const [line, ...at] of seen.values()) T.check(false, tag + ', ' + line + ' [' + at.join(' ') + ']'); T.check(true, tag); await pg.ctx.close();
}
const jobs = [];
if (/app/.test(arg)) { for (const k of ['plain', 'long']) for (const text of ['', 'xl']) jobs.push(async () => { const pg = await coach(b, s, w[k].c, { theme, text }); await pg.go('/'); await pg.waitForSelector('.tabs'); await walk(pg, APP.full, k, k + (text ? ' largest' : '')); });
  for (const text of ['', 'xl']) jobs.push(async () => { const pg = await coach(b, s, w.none.c, { theme, text }); await pg.go('/'); await pg.waitForSelector('.tabs'); await walk(pg, text ? APP.none : APP.none.concat(APP.out), 'none', 'nothing yet' + (text ? ' largest' : '')); }); }
else if (/^day/.test(arg)) for (const k of ['plain', 'long']) for (const text of ['', 'xl']) for (const who of ['owner', 'helper']) jobs.push(async () => { const pg = await coach(b, s, who === 'owner' ? w[k].c : w[k].helper, { theme, text }); await pg.go('/'); await pg.waitForSelector('#dyL'); await walk(pg, DAY(w)[who], k, 'day ' + k + (text ? ' largest' : '')); });
else if (/^money/.test(arg)) for (const k of ['plain', 'long']) { for (const text of ['', 'xl']) for (const who of ['coach', 'owner']) jobs.push(async () => { const pg = await coach(b, s, who === 'owner' ? w.owner : w[k].c, { theme, text, pays: true, boss: who === 'owner' }); await pg.go('/'); await pg.waitForSelector('.tabs'); await walk(pg, MONEY(w, k)[who], k, 'money ' + k + (text ? ' largest' : '')); }); jobs.push(async () => { const pg = await phone(b, s, { ctx: { colorScheme: theme } }); await walk(pg, MONEY(w, k).parent, k, 'parent money ' + k); }); }
else if (/^parent/.test(arg)) for (const k of ['plain', 'long']) jobs.push(async () => { const pg = await phone(b, s, { ctx: { colorScheme: theme } }); await walk(pg, PARENT(w), k, 'parent ' + k); });
if (/^new/.test(arg)) for (const long of [false, true]) for (const text of ['', 'xl']) jobs.push(async () => { const f = await fresh(s, long), pg = await coach(b, s, f.c, { theme, text }); await walk(pg, FRESH(f), 'fresh', 'new camp' + (long ? ' long' : '') + (text ? ' largest' : '')); });
await Promise.all(jobs.map(j => j().catch(e => T.check(false, 'stopped: ' + String(e.stack || e).slice(0, 700)))));
console.log(n + ' views measured'); await b.close(); T.done(); process.exit(process.exitCode || 0);
