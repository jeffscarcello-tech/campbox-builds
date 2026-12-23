// Runs every test side by side, one log each.  Run: node source/tests/all.mjs [word in the suite's name]
import { spawn } from 'node:child_process'; import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), TMP = process.env.CT_TMP = process.env.CT_TMP || '/tmp/camptally-tests'; fs.mkdirSync(path.join(TMP, 'logs'), { recursive: true });
const { buildTo } = await import('./kit.mjs'); delete process.env.CT_READY; buildTo('main'); buildTo('next', { CT_BUILD: 'ct-test-next', CT_LABEL: '9.9.9' }); process.env.CT_READY = '1';
const S = [['server', 'server.test.mjs'], ...['coach', 'trouble', 'coach extras', 'every button', 'lost page', 'offline and updates'].map(p => ['flow ' + p, 'browser/flow.mjs', p])];
for (const p of ['money', 'waitlist', 'excel']) S.push(['list ' + p, 'browser/list.mjs', p]);
for (const p of ['camp day', 'other days', 'helpers', 'emails', 'print']) S.push(['day ' + p, 'browser/day.mjs', p]);
for (const f of ['tour', 'a11y']) if (fs.existsSync(path.join(here, 'browser', f + '.mjs'))) for (const p of ['app light', 'app dark', 'day light', 'day dark', 'parent light', 'parent dark']) S.push([f + ' ' + p, 'browser/' + f + '.mjs', p]);
for (const f of ['big', 'buttons']) if (fs.existsSync(path.join(here, 'browser', f + '.mjs'))) S.push([f, 'browser/' + f + '.mjs']);
const list = S.filter(s => !process.argv[2] || s[0].includes(process.argv[2])), t0 = Date.now(); let bad = 0;
const run = s => new Promise(ok => { const log = path.join(TMP, 'logs', s[0].replace(/\W+/g, '-') + '.log'), o = fs.createWriteStream(log), p = spawn('node', ['--no-warnings', path.join(here, s[1]), ...s.slice(2)], { env: process.env }); let out = ''; for (const x of [p.stdout, p.stderr]) x.on('data', d => { out += d; o.write(d); }); const kill = setTimeout(() => p.kill('SIGKILL'), 170000); p.on('close', c => { clearTimeout(kill); o.end(); if (c !== 0) bad++; console.log((c === 0 ? 'ok   ' : 'FAIL ') + s[0] + ': ' + (out.trim().split('\n').pop() || '') + ' (' + Math.round((Date.now() - t0) / 1000) + ' s)'); if (c !== 0) console.log(out.split('\n').filter(l => /FAIL|Error/.test(l)).slice(0, 25).join('\n').slice(0, 5000)); ok(); }); });
const q = list.slice(), lanes = Math.max(2, Math.min(4, os.cpus().length)); await Promise.all(Array.from({ length: lanes }, async () => { while (q.length) await run(q.shift()); }));
console.log(bad ? bad + ' suites failed' : 'all ' + list.length + ' suites passed'); process.exit(bad ? 1 : 0);
