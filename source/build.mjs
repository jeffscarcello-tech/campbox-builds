// Builds dist/app.json + dist/build.txt for the CampTally auto-updater.  Run: node source/build.mjs
// Adapted from CrankPulse build.mjs (read only original).
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import vm from 'node:vm'; import { fileURLToPath } from 'node:url'; import { createRequire } from 'node:module'; import { whatsNew } from './whatsnew.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url)), out = process.env.CT_OUT || path.join(here, '..', 'dist'); fs.mkdirSync(out, { recursive: true });
const read = f => fs.readFileSync(path.join(here, f), 'utf8'), v = JSON.parse(read('version.json')), brand = JSON.parse(read('brand.json'));
const build = process.env.CT_BUILD || v.build, label = process.env.CT_LABEL || v.label;   // overrides are for tests only
if (!/^[A-Za-z0-9._-]{3,40}$/.test(build)) throw new Error('bad build name');
if (/['"]/.test(label)) throw new Error('no quotes in label');
const news = whatsNew(here, build, 'camptally_lastbuild', !!process.env.CT_BUILD);   // the lines at Update now (news.json)
const sub = t => t.replaceAll('__BUILD__', build).replaceAll('__LABEL__', label);
/* text size (Settings, Look): sizes up to 26px grow with --ts, which is 1 unless Large or Largest is chosen */
const grow = t => t.replace(/font-size:(\d+(?:\.\d+)?)px/g, (m, n) => (+n <= 26 ? 'font-size:calc(' + n + 'px*var(--ts,1))' : m));
const css = (read('css/base.css') + '\n' + news.css).replaceAll('__ACC_L__', brand.light.acc).replaceAll('__ONACC_L__', brand.light.onacc).replaceAll('__ACC_D__', brand.dark.acc).replaceAll('__ONACC_D__', brand.dark.onacc);
const APP = ['util', 'avatar', 'ui', 'pdf', 'qr', 'print', 'poster', 'mail', 'passkey', 'bills', 'settings', 'camps', 'xlsx', 'people', 'person', 'campday', 'help', 'app'], PARENT = ['util', 'pdf', 'parent'];
function page(file, mods, end, first) {
  const js = (first || '') + mods.map(m => read('js/' + m + '.js')).join('\n') + (end || ''); if (/<\/script/i.test(js)) throw new Error('script end tag inside js'); new vm.Script(js, { filename: file });
  const html = sub(grow(read(file).replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => js)));
  /* the page may only run the scripts whose fingerprints are taken here */
  const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => "'sha256-" + crypto.createHash('sha256').update(m[1]).digest('base64') + "'"); if (hashes.length !== 1) throw new Error('expected one script in ' + file);
  if (/ on[a-z]+="/.test(html)) throw new Error('inline handler in ' + file + ' would be blocked'); return { html, hashes };
}
/* a page with no script at all: light or dark comes from the phone's own setting */
function plain(file) { const dark = css.replace(/:root\[data-theme=dark\]\{([^}]*)\}/, (m, r) => '@media (prefers-color-scheme:dark){:root{' + r + '}}'); if (dark === css) throw new Error('dark colours not found'); const html = sub(grow(read(file).replace('/*__CSS__*/', () => dark))); if (/<script|javascript:| on[a-z]+="/i.test(html)) throw new Error('script in ' + file); return html; }
const app = page('index.html', APP, '\nCT.start();\n', news.js + '\n'), parent = page('parent.html', PARENT), sw = sub(read('sw.js')) + news.sw, privacy = plain('privacy.html'), about = plain('about.html'), terms = plain('terms.html'), paid = plain('paid.html'), svg = read('icon.svg');
if (/__(BUILD|LABEL|CSS|JS|ACC_|ONACC)/.test(app.html + parent.html + privacy + about + terms + paid + sw)) throw new Error('placeholder left');
if (/__CAMP__|__ABOUT__/.test(parent.html.split('</head>')[1])) throw new Error('camp name placeholder outside the head');
const browser = await chromium.launch();
async function png(size, square) {
  const s = square ? svg.replace(/ rx="1\d\d"/, '') : svg, pg = await browser.newPage({ viewport: { width: size, height: size } });
  await pg.setContent(`<body style="margin:0;background:transparent"><div style="width:${size}px;height:${size}px">${s.replace('<svg ', `<svg width="${size}" height="${size}" `)}</div>`);
  const b = await pg.screenshot({ omitBackground: !square, clip: { x: 0, y: 0, width: size, height: size } }); await pg.close(); return b.toString('base64');
}
const manifest = JSON.stringify({ name: 'CampTally', short_name: 'CampTally', description: 'Camp sign-up, waivers and spots, from your phone', start_url: '/', scope: '/', display: 'standalone', background_color: '#f5f3ef', theme_color: '#f5f3ef', icons: [{ src: `/icon-192.png?v=${build}`, sizes: '192x192', type: 'image/png' }, { src: `/icon-512.png?v=${build}`, sizes: '512x512', type: 'image/png', purpose: 'any maskable' }] });
const bundle = { app: 'camptally', build, label, html: app.html, parent: parent.html, privacy, about, terms, paid, csp: { app: app.hashes, parent: parent.hashes }, sw, manifest, icon_svg: svg, i192: await png(192), i512: await png(512, true), apple: await png(180, true), files: {} };
await browser.close();
/* plain ASCII only: the updater stores the file in 50,000-character parts, and an emoji cut in half at a part boundary would fail its read-back */
const ascii = JSON.stringify(bundle).replace(/[\u007f-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
if (JSON.stringify(JSON.parse(ascii)) !== JSON.stringify(bundle)) throw new Error('app.json escape check failed');
fs.writeFileSync(path.join(out, 'app.json'), ascii); fs.writeFileSync(path.join(out, 'build.txt'), build + '\n');
console.log('built', build, label, ascii.length, 'bytes');
