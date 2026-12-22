// Every button that has an id in the app must be tapped by a test. Lists the ones no test names, then fails.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), src = path.join(here, '..', '..'), rd = d => fs.readdirSync(d).filter(f => /\.(js|mjs|html)$/.test(f)).map(f => fs.readFileSync(path.join(d, f), 'utf8')).join('\n');
const code = rd(path.join(src, 'js')) + rd(src), tests = fs.readdirSync(here).filter(f => f !== 'buttons.mjs').map(f => fs.readFileSync(path.join(here, f), 'utf8')).join('\n') + fs.readFileSync(path.join(here, '..', 'kit.mjs'), 'utf8'), ids = new Set();
for (const m of code.matchAll(/<button[^>]*?\bid="([A-Za-z]\w*)"/g)) ids.add(m[1]); for (const m of code.matchAll(/\b(?:it|row)\('(\w+)'/g)) ids.add(m[1]); for (const m of code.matchAll(/F\.sw\('(\w+)'/g)) ids.add(m[1]);
const left = [...ids].filter(i => !new RegExp('[#\']' + i + '\\b').test(tests)); if (left.length) console.log('FAIL never tapped: ' + left.join(', ')); console.log('buttons: ' + (ids.size - left.length) + ' of ' + ids.size + ' tapped by a test'); process.exit(left.length ? 1 : 0);
