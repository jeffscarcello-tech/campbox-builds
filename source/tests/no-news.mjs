// The other tests start with what's-new switched off, so its card never lies over what they tap. whatsnew.test.mjs tests the card itself.
import { createRequire } from 'node:module'; import { execSync } from 'node:child_process';
const req = createRequire(import.meta.url); let pw; try { pw = req('playwright'); } catch (e) { pw = req(execSync('npm root -g').toString().trim() + '/playwright'); }
for (const t of [pw.chromium, pw.webkit]) { if (t.quietNews) continue; t.quietNews = true; const launch = t.launch.bind(t);
  t.launch = async (...a) => { const b = await launch(...a), ctx = b.newContext.bind(b); b.newContext = async (...o) => { const c = await ctx(...o); await c.addInitScript(() => { try { localStorage.setItem('camptally_lastbuild', 'off'); } catch (e) {} }); return c; }; return b; }; }
