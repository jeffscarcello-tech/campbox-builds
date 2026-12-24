// Server tests: the real Worker code against a stand-in database. Run: node source/tests/server.test.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { startSite, mailbox, call, signIn, join, club, openCamp, form, signUp, waitUp, day, hex, newIp, load, makeD1, fakeGithub, SIG } from './harness.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), SRC = fs.readFileSync(path.join(here, '..', 'workers', 'loader.js'), 'utf8');
let fails = 0, n = 0; const ok = (c, name, extra) => { n++; if (!c) { fails++; console.log('FAIL ' + name + (extra === undefined ? '' : '\n     ' + String(typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 400))); } };
const only = process.argv[2]; const part = async (name, fn) => { if (only && !name.includes(only)) return; const f0 = fails, n0 = n; try { await fn(); } catch (e) { fails++; console.log('FAIL ' + name + ' stopped: ' + (e.stack || e)); } console.log((fails === f0 ? 'ok   ' : 'FAIL ') + name + ' (' + (n - n0) + ' checks)'); };

await part('sign-in', async () => {
  const s = await startSite(), e = 'coach@example.com';
  ok((await call(s, 'POST', '/api/auth/start', { email: 'nope' })).error === 'bad_email', 'a bad email is refused');
  const a = await call(s, 'POST', '/api/auth/start', { email: ' Coach@Example.com ' }); ok(/^\d{6}$/.test(a.devCode), 'test site shows the code');
  const bad = a.devCode === '111111' ? '222222' : '111111';
  for (let i = 4; i >= 0; i--) { const r = await call(s, 'POST', '/api/auth/verify', { email: e, code: bad, id: a.id }); ok(r.error === 'wrong_code' && r.triesLeft === i, 'wrong code, tries left ' + i, r); }
  ok((await call(s, 'POST', '/api/auth/verify', { email: e, code: a.devCode, id: a.id })).error === 'code_expired', 'the right code after 5 wrong ones is refused');
  const b = await call(s, 'POST', '/api/auth/start', { email: e }); s.env.NOW = () => Date.now() + 11 * 60000;
  ok((await call(s, 'POST', '/api/auth/verify', { email: e, code: b.devCode, id: b.id })).error === 'code_expired', 'a code stops after 10 minutes'); delete s.env.NOW;
  const v = await signIn(s, e); ok(v.token && v.user.email === e && v.orgs.length === 0, 'signed in, no club yet');
  ok(!JSON.stringify(s.DB._db.prepare('SELECT * FROM sessions').all()).includes(v.token), 'the sign-in key is stored only as a hash');
  ok((await call(s, 'GET', '/api/me', undefined, v.token)).user.email === e, 'the key works');
  ok((await call(s, 'GET', '/api/me')).error === 'signed_out' && (await call(s, 'GET', '/api/me', undefined, hex(24))).error === 'signed_out', 'no key, or a made-up one, is refused');
  /* five wrong guesses sent at the same moment count as five */
  const c = await call(s, 'POST', '/api/auth/start', { email: 'two@example.com' }), g = c.devCode === '333333' ? '444444' : '333333';
  const many = await Promise.all(Array.from({ length: 12 }, () => call(s, 'POST', '/api/auth/verify', { email: 'two@example.com', code: g, id: c.id })));
  ok(many.filter(x => x.error === 'wrong_code').length === 5, '12 wrong guesses at once: only 5 are tried', many.map(x => x.error));
  await call(s, 'POST', '/api/auth/logout', {}, v.token); ok((await call(s, 'GET', '/api/me', undefined, v.token)).error === 'signed_out', 'signing out ends the key');
  let last; const ip = newIp(); for (let i = 0; i < 22; i++) last = await call(s, 'POST', '/api/auth/start', { email: 'x' + i + '@example.com' }, null, ip); ok(last.error === 'slow_down', 'too many codes from one address are stopped');
  /* a live site never shows codes; when mail works on the test site the code is not shown either */
  delete s.env.DEV_CODES; const l = await call(s, 'POST', '/api/auth/start', { email: 'live@example.com' }); ok(l.error === 'email_not_set_up' && !l.devCode, 'without DEV_CODES no code is ever shown', l);
  s.env.DEV_CODES = '1'; s.env.MAIL_FROM = 'hello@example.com'; const sent = []; s.env.EMAIL = { send: async m => { sent.push(m); } };
  const m = await call(s, 'POST', '/api/auth/start', { email: 'mail@example.com' }); ok(m.ok && !m.devCode && sent.length === 1 && /\d{6}/.test(sent[0].text), 'with email working the code is only in the email', m);
  await s.close();
});

await part('clubs and camps', async () => {
  const s = await startSite(), c = await club(s, 'coach@example.com', 'Made-Up Club');
  ok(c.org.name === 'Made-Up Club' && c.org.role === 'owner', 'club made');
  ok((await call(s, 'POST', '/api/orgs', { name: '  ' }, c.token)).error === 'check', 'a club needs a name');
  const up = await c.api('PUT', 'club', { name: 'Better Club', color: 'red;}' }); ok(up.error === 'check', 'a colour that is not a colour is refused');
  const png = 'data:image/png;base64,' + Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]).toString('base64');
  const lg = await c.api('PUT', 'club', { logo: png }); ok(/^\/logo\/o[a-f0-9]{16}\?v=/.test(lg.org.logo), 'a logo is saved', lg);
  const lr = await fetch(s.url + lg.org.logo); ok(lr.headers.get('content-type') === 'image/png' && lr.headers.get('x-content-type-options') === 'nosniff', 'and served as a picture');
  ok((await c.api('PUT', 'club', { logo: 'data:image/svg+xml;base64,' + Buffer.from('<svg onload=alert(1)>').toString('base64') })).error === 'check', 'an SVG logo is refused (it can carry code)');
  ok((await c.api('PUT', 'club', { logo: 'data:image/png;base64,' + Buffer.from('<html>').toString('base64') })).error === 'check', 'a page dressed up as a PNG is refused');

  ok((await c.api('POST', 'camps', { name: 'X', start: '2027-02-30', end: '2027-03-02' })).fields.start, 'a date that does not exist is refused');
  ok((await c.api('POST', 'camps', { name: 'X', start: day(5), end: day(3) })).fields.end, 'the last day cannot be before the first');
  const k = (await c.api('POST', 'camps', { name: 'Été Camp & Friends', start: day(30), end: day(34), place: 'Gym' })).camp;
  ok(k.status === 'draft' && /^ete-camp-friends-[a-z0-9]{5}$/.test(k.slug), 'a new camp is a draft with a readable link', k.slug);
  ok((await call(s, 'GET', '/api/c/' + k.slug)).error === 'not_found', 'parents cannot see a draft');
  ok((await c.api('GET', 'camps/' + k.id + '/preview')).camp.name === k.name, 'the organizer can preview it');
  const pub = await c.api('POST', 'camps/' + k.id + '/status', { status: 'open' }); ok(pub.error === 'not_ready' && pub.need.includes('groups'), 'it cannot open without a group', pub);
  ok((await c.api('POST', 'camps/' + k.id + '/groups', { name: 'A', cap: 0, price: 0 })).error === 'check', 'a group needs at least 1 spot');
  ok((await c.api('POST', 'camps/' + k.id + '/groups', { name: 'A', cap: 5, price: -1 })).error === 'check' && (await c.api('POST', 'camps/' + k.id + '/groups', { name: 'A', cap: 5, price: 12.5 })).error === 'check', 'a price is whole cents, never below 0');
  const g = (await c.api('POST', 'camps/' + k.id + '/groups', { name: 'A', cap: 2, price: 5000 })).group; ok(g.taken === 0 && g.left === 2, 'group added', g);
  const opened = await c.api('POST', 'camps/' + k.id + '/status', { status: 'open' }); ok(opened.camp && opened.camp.status === 'open', 'now it opens');
  const ed = await c.api('PUT', 'camps/' + k.id, { desc: 'Bring water', sib: 1000, ask: { pickup: false }, qs: [{ label: 'T-shirt size', type: 'choice', opts: ['S', 'M'], req: true }] });
  ok(ed.camp.desc === 'Bring water' && ed.camp.place === 'Gym' && ed.camp.ask.pickup === false && ed.camp.ask.ec === true && ed.camp.qs[0].id, 'editing one thing leaves the rest alone', ed);
  const f = form(Object.assign({}, ed.camp, { groups: [g] }), [{ answers: { [ed.camp.qs[0].id]: 'M' } }, { first: 'Blake', answers: { [ed.camp.qs[0].id]: 'S' } }], { pickup: undefined, waiver: null, sign: null });
  const su = await signUp(s, k, f); ok(su.ok, 'two kids signed up', su);
  const low = await c.api('PUT', 'camps/' + k.id + '/groups/' + g.id, { name: 'A', cap: 1, price: 5000 }); ok(low.error === 'cap_low' && low.taken === 2, 'a limit cannot go below the kids already in', low);
  ok((await c.api('DELETE', 'camps/' + k.id + '/groups/' + g.id)).error === 'group_in_use', 'a group with kids cannot be removed');
  const g2 = (await c.api('POST', 'camps/' + k.id + '/groups', { name: 'B', cap: 2, price: 5000 })).group; ok((await c.api('DELETE', 'camps/' + k.id + '/groups/' + g2.id)).ok, 'an empty one can');
  await c.api('PUT', 'camps/' + k.id + '/waiver', { text: 'Version one' });
  const cp = (await c.api('POST', 'camps/' + k.id + '/copy', {})).camp, wd = d => new Date(d + 'T00:00:00Z').getUTCDay();
  ok(cp.status === 'draft' && cp.slug !== k.slug && cp.groups.length === 1 && cp.groups[0].taken === 0 && cp.waiver.text === 'Version one' && cp.qs.length === 1 && cp.desc === 'Bring water', 'a copy has the setup and none of the kids', cp);
  ok(wd(cp.start) === wd(k.start) && (Date.parse(cp.start) - Date.parse(k.start)) === 364 * 86400000, 'copied dates move a year and keep the weekday');
  const list = await c.api('GET', 'camps'); ok(list.camps.length === 2 && list.camps.find(x => x.id === k.id).in === 2, 'the list counts kids', list);
  const cl = await c.api('POST', 'camps/' + k.id + '/status', { status: 'closed' }); ok(cl.camp.status === 'closed' && (await signUp(s, k, form(Object.assign({}, ed.camp, { groups: [g] }), [{}]))).error === 'closed', 'a closed camp takes no sign-ups');
  ok((await c.api('POST', 'camps/' + k.id + '/delete', { name: 'wrong' })).error === 'name_mismatch', 'deleting needs the camp name');
  ok((await c.api('POST', 'camps/' + k.id + '/delete', { name: ' été camp & friends ' })).ok, 'with the name typed it goes');
  const left = ['cgroups', 'waivers', 'signups', 'kids'].map(t => s.DB._db.prepare('SELECT COUNT(*) n FROM ' + t + ' WHERE camp = ?').get(k.id).n); ok(left.every(x => x === 0), 'nothing of that camp is left', left);
  await s.close();
});

await part('sign-up', async () => {
  const s = await startSite(), c = await club(s, 'coach@example.com', 'Made-Up Club');
  const camp = await openCamp(c, { sib: 1500 }, [{ name: 'Young', cap: 3, price: 10000 }, { name: 'Old', cap: 1, price: 20000 }]), [g1, g2] = camp.groups;
  const pubv = await call(s, 'GET', '/api/c/' + camp.slug); ok(pubv.camp.groups[0].left === 3 && pubv.camp.waiver.text && !/pay@|coach@/.test(pubv._text), 'the parent page data has no organizer email', pubv._text);
  const f = form(camp, [{}, { first: 'Blake', group: g2.id }]);
  const a = await signUp(s, camp, f); ok(a.ok && /^[a-f0-9]{40}$/.test(a.token), 'signed up', a);
  const b = await signUp(s, camp, f); ok(b.ok && b.already && b.token === a.token, 'the same Submit again returns the first result');
  ok((await c.api('GET', 'people')).people.length === 2, 'and makes no second sign-up');
  const st = await call(s, 'GET', '/api/p/' + a.token); ok(st.owed === 10000 + 20000 - 1500 && st.kids.length === 2 && st.pay.to === 'pay@example.com', 'the private page shows what is owed, with the sibling discount', st);
  ok((await call(s, 'GET', '/api/p/' + hex(20))).error === 'not_found', 'a made-up private link shows nothing');
  /* one group full: nothing half saved */
  const h = await signUp(s, camp, form(camp, [{ first: 'Casey' }, { first: 'Drew', group: g2.id }])); ok(h.error === 'full' && h.groups.length === 1 && h.groups[0] === g2.id, 'a full group is named', h);
  ok((await c.api('GET', 'people')).people.length === 2 && (await c.api('GET', 'camps/' + camp.id)).camp.groups[0].taken === 1, 'and the brother or sister was not saved alone');
  const w = await signUp(s, camp, form(camp, [{ first: 'Casey' }, { first: 'Drew', group: g2.id, wait: true }])); ok(w.ok, 'again with the waitlist', w);
  const ws = await call(s, 'GET', '/api/p/' + w.token); ok(ws.owed === 10000 && ws.kids[1].status === 'wait' && ws.kids[1].pos === 1, 'a waitlisted child owes nothing and has a place in line', ws);
  /* a spot frees up while someone waits: a new parent cannot jump the line */
  await c.api('PUT', 'camps/' + camp.id + '/groups/' + g2.id, { name: 'Old', cap: 2, price: 20000 });
  ok((await signUp(s, camp, form(camp, [{ first: 'Jumper', group: g2.id }]))).error === 'full', 'nobody jumps ahead of the waitlist');
  ok((await call(s, 'GET', '/api/c/' + camp.slug)).camp.groups[1].left === 0, 'and the page says full');
  /* checks */
  const chk = async (over, key, kid) => { const r = await signUp(s, camp, form(camp, [kid || {}], over)); ok(r.error === 'check' && r.fields[key], 'needs ' + key, r); };
  await chk({}, 'kid0.first', { first: '' }); await chk({}, 'kid0.dob', { dob: '2031-01-01' }); await chk({}, 'kid0.dob', { dob: 'x' }); await chk({}, 'kid0.group', { group: 'g0000000000000000' });
  await chk({ parent: { name: 'R', email: 'nope', phone: '204 555 0100' } }, 'parent.email'); await chk({ parent: { name: 'R', email: 'r@example.com', phone: '12' } }, 'parent.phone'); await chk({ ec: { name: '', phone: '' } }, 'ec.name');
  await chk({ sign: { name: '', rel: 'Parent', strokes: SIG } }, 'sign.name'); await chk({ sign: { name: 'R', rel: 'Parent', strokes: [] } }, 'sign.strokes'); await chk({ sign: { name: 'R', rel: 'Parent', strokes: [[['<b>', 1]]] } }, 'sign.strokes');
  ok((await signUp(s, camp, form(camp, []))).error === 'check' && (await signUp(s, camp, form(camp, Array(9).fill({})))).error === 'check', '1 to 8 kids at a time');
  ok((await signUp(s, camp, form(camp, [{}], { website: 'http://spam' }))).error === 'blocked', 'the hidden box filled in: a clear no, never a false yes');
  ok((await signUp(s, camp, 'not json')).error === 'bad_request' && (await signUp(s, camp, form(camp, [{}], { once: 'x' }))).error === 'bad_request', 'nonsense is refused');
  ok((await signUp(s, camp, form(camp, [{ health: 'x'.repeat(400000) }]))).error === 'too_big', 'a huge form is refused');
  /* waiver edited while a parent reads it */
  const f3 = form(camp, [{ first: 'Emery' }]); await c.api('PUT', 'camps/' + camp.id + '/waiver', { text: 'Second made-up wording' });
  const wr = await signUp(s, camp, f3); ok(wr.error === 'waiver_changed' && wr.waiver.text === 'Second made-up wording', 'a changed waiver must be read and signed again', wr);
  f3.waiver = wr.waiver.id; ok((await signUp(s, camp, f3)).ok, 'then it goes through');
  const ppl = (await c.api('GET', 'people')).people, first = ppl.find(p => p.first === 'Avery'), last = ppl.find(p => p.first === 'Emery');
  const d1 = await c.api('GET', 'people/' + first.id), d2 = await c.api('GET', 'people/' + last.id);
  ok(d1.signed.text === 'Made-up test waiver. Not legal text.' && d2.signed.text === 'Second made-up wording' && d1.signed.name === 'Robin Sample' && d1.signed.at > 0 && d1.signed.kids.length === 2, 'each keeps the exact words that were signed', d1.signed);
  ok((await c.api('PUT', 'camps/' + camp.id + '/waiver', { text: 'Second made-up wording' })).camp.waiver.id === f3.waiver, 'saving the same words makes no new version');
  await s.close();
});

await part('last spot', async () => {
  const s = await startSite(), c = await club(s, 'coach@example.com', 'Made-Up Club');
  for (let round = 0; round < 5; round++) {
    const camp = await openCamp(c, {}, [{ name: 'G', cap: 3, price: 0 }]);
    const r = await Promise.all(Array.from({ length: 20 }, (_, i) => signUp(s, camp, form(camp, [{ first: 'Kid' + i }]))));
    ok(r.filter(x => x.ok).length === 3 && r.filter(x => x.error === 'full').length === 17, '20 at once for 3 spots: 3 in, 17 told it is full', r.map(x => x.error || 'in'));
    const g = (await c.api('GET', 'camps/' + camp.id)).camp.groups[0]; ok(g.taken === 3, 'the count is 3', g);
    const f = form(camp, [{ first: 'Twice', wait: true }]), two = await Promise.all([signUp(s, camp, f), signUp(s, camp, f), signUp(s, camp, f)]);
    ok(two.every(x => x.ok && x.token === two[0].token) && (await c.api('GET', 'people?camp=' + camp.id)).people.filter(p => p.first === 'Twice').length === 1, 'three taps at the same moment: one sign-up', two);
  }
  ok(/CHECK \(taken <= cap/.test(SRC), 'the database itself refuses to pass the limit');
  await s.close();
});

await part('spam and shared wifi', async () => {
  const s = await startSite(), c = await club(s, 'coach@example.com', 'Made-Up Club'), camp = await openCamp(c, {}, [{ name: 'G', cap: 900, price: 0 }]);
  const gym = newIp(), r = []; for (let i = 0; i < 40; i++) r.push(await signUp(s, camp, form(camp, [{ first: 'K' + i }], { parent: { name: 'P', email: 'p' + i + '@example.com', phone: '204 555 0100' } }), gym));
  ok(r.every(x => x.ok), '40 parents on one Wi-Fi all get through', r.filter(x => !x.ok).map(x => x._text));
  const bot = newIp(), b = await Promise.all(Array.from({ length: 200 }, (_, i) => signUp(s, camp, form(camp, [{ first: 'S' + i }]), bot))); ok(b.filter(x => x.ok).length <= 80 && b.some(x => x.error === 'slow_down'), 'a burst from one address is stopped', b.filter(x => x.ok).length);
  await s.close();
});

await part('health notes', async () => {
  const s = await startSite(), c = await club(s, 'coach@example.com', 'Made-Up Club'), camp = await openCamp(c), W = 'zebrafruitallergy', W2 = 'zebrainhaler';
  const su = await signUp(s, camp, form(camp, [{ allergies: W, health: W2 }, { first: 'Blake' }])); const seen = [su._text, (await call(s, 'GET', '/api/p/' + su.token))._text];
  const ppl = await c.api('GET', 'people'); const kid = ppl.people.find(p => p.first === 'Avery'), sib = ppl.people.find(p => p.first === 'Blake');
  ok(kid.health === true && sib.health === false, 'the list says only that there is a note');
  for (const p of ['camps', 'camps/' + camp.id, 'camps/' + camp.id + '/preview', 'people', 'people/' + kid.id, 'backup', 'club']) { const r = await c.api('GET', p); ok(r._status === 200, p + ' works', r); seen.push(r._text); }
  seen.push((await call(s, 'GET', '/api/c/' + camp.slug))._text);
  ok(!seen.some(t => /zebra|v1\.[A-Za-z0-9+/]/.test(t)), 'the note is in no list, backup, link or page, readable or scrambled');
  ok(!JSON.stringify(s.DB._db.prepare('SELECT * FROM kids').all()).includes('zebra') && !JSON.stringify(s.DB._db.prepare('SELECT * FROM signups').all()).includes('zebra'), 'and is scrambled in the database');
  const h = await c.api('GET', 'people/' + kid.id + '/health'); ok(h.allergies === W && h.health === W2, 'the organizer can open it', h);
  const log = s.DB._db.prepare('SELECT * FROM healthlog').all(); ok(log.length === 1 && log[0].kid === kid.id && log[0].uid === c.user.id, 'and the opening is written down', log);
  /* a note moved onto another child's row does not open */
  s.DB._db.prepare('UPDATE kids SET hn = (SELECT hn FROM kids WHERE id = ?) WHERE id = ?').run(kid.id, sib.id); const mv = await c.api('GET', 'people/' + sib.id + '/health'); ok(mv.error === 'cant_open' && !/zebra/.test(mv._text), 'a note is tied to its own child', mv);
  /* helper without the permission */
  const hp = await signIn(s, 'helper@example.com'); s.DB._db.prepare("INSERT INTO members (org, uid, role, perms, added) VALUES (?, ?, 'helper', '{\"checkin\":true}', 1)").run(c.org.id, hp.user.id);
  const as = (m, p, b) => call(s, m, c.base + p, b, hp.token);
  const no = await as('GET', 'people/' + kid.id + '/health'); ok(no.error === 'not_allowed' && !/zebra/.test(no._text), 'a helper without permission is refused by the server', no);
  const hl = await as('GET', 'people'), hd = await as('GET', 'people/' + kid.id); ok(hl.people.length === 2 && !/"price"|"owed"/.test(hl._text + hd._text), 'and sees no amounts', hd);
  for (const [m, p, b] of [['PUT', 'club', { name: 'Hacked' }], ['POST', 'camps', { name: 'X', start: day(1), end: day(2) }], ['PUT', 'camps/' + camp.id, { desc: 'x' }], ['POST', 'camps/' + camp.id + '/delete', { name: camp.name }], ['GET', 'backup'], ['POST', 'restore', {}], ['POST', 'camps/' + camp.id + '/status', { status: 'closed' }], ['PUT', 'camps/' + camp.id + '/waiver', { text: 'x' }]]) ok((await as(m, p, b)).error === 'not_allowed', 'a helper cannot ' + m + ' ' + p.replace(/[a-f0-9]{16}/, 'id'));
  /* clean-up 30 days after camp */
  s.env.NOW = () => Date.parse(camp.end) + 29 * 86400000; await s.cron(); ok(s.DB._db.prepare('SELECT hn FROM kids WHERE id = ?').get(kid.id).hn, '29 days after camp the note is still there');
  s.env.NOW = () => Date.parse(camp.end) + 32 * 86400000; await s.cron(); ok(s.DB._db.prepare('SELECT hn FROM kids WHERE id = ?').get(kid.id).hn === null && s.DB._db.prepare('SELECT COUNT(*) n FROM kids').get().n === 2, 'after 30 days it is deleted and the sign-up stays');
  delete s.env.NOW; delete s.env.HEALTH_KEY; const nk = await signUp(s, camp, form(camp, [{ first: 'Nokey', allergies: W }])); ok(nk.error === 'not_set_up' && !(await c.api('GET', 'people')).people.some(p => p.first === 'Nokey'), 'with no key nothing is saved unscrambled', nk);
  await s.close();
});

const ALL = ['camps', 'cgroups', 'waivers', 'signups', 'kids', 'orgs', 'healthlog', 'pays', 'links', 'mailq', 'msgs', 'att', 'members', 'invites'];
await part('two organizers', async () => {
  const s = await startSite(), a = await club(s, 'a@example.com', 'Club A'), b = await club(s, 'b@example.com', 'Club B');
  const ca = await openCamp(a, { name: 'Zebra Secret Camp' }), cb = await openCamp(b); await signUp(s, ca, form(ca, [{ first: 'Zebrakid', allergies: 'zebra' }]));
  const hp = await join(s, a, 'helper-a@example.com', { checkin: true }), inv = (await a.api('POST', 'team', { email: 'asked-a@example.com', perms: {} })).team.find(m => m.pending);
  const kid = (await a.api('GET', 'people')).people[0], pay = (await a.api('POST', 'people/' + kid.id + '/paid', { how: 'cash', day: day(0) })).pay, before = JSON.stringify(ALL.map(t => s.DB._db.prepare('SELECT * FROM ' + t).all()));
  /* every organizer route in the source, tried by B with A's ids: through A's club, and through B's own club */
  const routes = [...SRC.matchAll(/^\s*\['(GET|POST|PUT|DELETE)', '([^']+)', '(any|owner|health|pay|checkin)'/gm)].map(m => [m[1], m[2]]); ok(routes.length >= 43, 'found the route list', routes.length);
  const body = { name: ca.name, start: day(1), end: day(2), cap: 5, price: 0, text: 'x', status: 'closed', desc: 'hacked', how: 'cash', day: day(0), amt: 1, once: hex(16), do: 'out', from: 'in', to: ca.groups[0].id, subject: 'x', body: 'x', n: 1, email: 'x@example.com', perms: { health: true }, now: Date.now(), ops: [] }, fill = (p, camp, g, k) => p.replace(':camp', camp).replace(':group', g).replace(':kid', k).replace(':pay', k === kid.id ? pay.id : 'p0000000000000000').replace(':user', k === kid.id ? hp.user.id : 'u0000000000000000').replace(':invite', k === kid.id ? inv.id : 'i0000000000000000');
  const fake = (m, p) => call(s, m, '/api/o/o0000000000000000/' + p, m === 'GET' ? undefined : body, b.token);
  for (const [m, p] of routes) {
    const real = fill(p, ca.id, ca.groups[0].id, kid.id), none = fill(p, 'c0000000000000000', 'g0000000000000000', 'k0000000000000000');
    const r1 = await call(s, m, a.base + real, m === 'GET' ? undefined : body, b.token), r0 = await fake(m, none);
    ok(r1._status === 404 && r1._text === r0._text, 'B in A\'s club: ' + m + ' ' + p + ' looks like it does not exist', r1);
    if (/:/.test(p)) { const r2 = await b.api(m, real, m === 'GET' ? undefined : body), r3 = await b.api(m, none, m === 'GET' ? undefined : body); ok(r2._status === 404 && r2._text === r3._text && !/zebra/i.test(r2._text), 'A\'s ids through B\'s club: ' + m + ' ' + p, r2); }
    ok((await call(s, m, a.base + real, m === 'GET' ? undefined : body))._status === 401, 'signed out: ' + m + ' ' + p);
  }
  ok((await b.api('GET', 'people?camp=' + ca.id)).people.length === 0, 'A\'s camp as a filter shows nothing');
  ok((await b.api('POST', 'camps/' + cb.id + '/groups', { name: 'G', cap: 1, price: 0, org: a.org.id, camp: ca.id })).group && (await a.api('GET', 'camps/' + ca.id)).camp.groups.length === 1, 'ids slipped into the body are ignored');
  const mix = await signUp(s, cb, form(cb, [{ group: ca.groups[0].id }])); ok(mix.error === 'check', 'a sign-up cannot use another camp\'s group', mix);
  const mw = await signUp(s, cb, form(cb, [{}], { waiver: ca.waiver.id })); ok(mw.error === 'waiver_changed' && !/zebra/i.test(mw._text), 'or another camp\'s waiver');
  s.DB._db.prepare('DELETE FROM signups WHERE org = ?').run(b.org.id);
  const was = JSON.parse(before), rowsOf = l => l.filter(r => (r.org || r.id) === a.org.id).map(r => JSON.stringify(r)).sort().join(); ALL.forEach((t, i) => ok(rowsOf(s.DB._db.prepare('SELECT * FROM ' + t).all()) === rowsOf(was[i]), 'nothing of A\'s changed in ' + t));
  /* the source: organizer tables are only reached through scoped() or the short list of named exceptions */
  const T = /\b(camps|cgroups|waivers|signups|kids|healthlog|pays|links|mailq|msgs|att|bills)\b/, direct = [...SRC.matchAll(/env\.DB\.prepare\((["'`])([\s\S]*?)\1\)/g)].map(m => m[2]).filter(q => T.test(q)); ok(direct.length === 0, 'no query reaches organizer tables directly', direct);
  const sys = [...SRC.matchAll(/sys\((?:x\.)?env, '([a-z ]+)'/g)].map(m => m[1]).sort(); ok(JSON.stringify(sys) === JSON.stringify(['camps given away', 'camps to clean up', 'camps to warn about', 'clean up', 'clean up', 'clean up', 'find camp by link', 'find payment by its number', 'find sign up by link', 'free camp used', 'offers that ran out', 'payments to check', 'refund requests', 'refund requests', 'refunds to send', 'send emails']), 'the exceptions are the ones we know', sys);
  await s.close();
});

/* the counts on a group must always match the kids in it */
const counted = s => s.DB._db.prepare("SELECT g.id, g.taken, g.waiting, g.cap, (SELECT COUNT(*) FROM kids WHERE grp = g.id AND status IN ('in','offer')) AS t, (SELECT COUNT(*) FROM kids WHERE grp = g.id AND status = 'wait') AS w FROM cgroups g").all().every(g => g.taken === g.t && g.waiting === g.w && g.taken <= g.cap);

await part('payments', async () => {
  const s = await startSite(), c = await club(s, 'coach@example.com', 'Made-Up Club'), camp = await openCamp(c, { sib: 1500 }, [{ name: 'G', cap: 9, price: 10000 }]);
  const su = await signUp(s, camp, form(camp, [{}, { first: 'Blake' }])); await signUp(s, camp, form(camp, [{ first: 'Casey' }], { parent: { name: 'Jo Example', email: 'jo@example.com', phone: '204 555 0111' } }));
  const list = async () => c.api('GET', 'people?camp=' + camp.id), l0 = await list(), av = l0.people.find(p => p.first === 'Avery'), bl = l0.people.find(p => p.first === 'Blake'), ca = l0.people.find(p => p.first === 'Casey');
  ok(l0.fams[av.signup].owed === 18500 && l0.fams[av.signup].paid === 0 && ca.by === 'Jo Example', 'the list has each family\'s total and the parent\'s name', l0);
  ok(!/@|555/.test(l0._text), 'and no phone numbers or emails', l0._text);
  /* two phones, three taps, one payment */
  const r = await Promise.all([1, 2, 3].map(() => c.api('POST', 'people/' + av.id + '/paid', { how: 'etransfer', day: day(0) }))); ok(r.every(x => x.ok) && r.filter(x => x.pay).length === 1 && r.find(x => x.pay).pay.amt === 18500, 'three taps at once record one payment for the family', r.map(x => x._text));
  const l1 = await list(); ok(l1.fams[bl.signup].paid === 18500 && l1.fams[ca.signup].paid === 0, 'brothers and sisters are paid together, others are not', l1.fams);
  const pid = r.find(x => x.pay).pay.id; const st = await call(s, 'GET', '/api/p/' + su.token); ok(st.owed === 18500 && st.paid === 18500, 'the parent sees it', st);
  ok((await c.api('POST', 'people/' + av.id + '/pays/' + pid, { how: 'cash' })).ok && (await c.api('GET', 'people/' + av.id)).pays[0].how === 'cash', 'e-transfer can be switched to cash');
  ok((await c.api('DELETE', 'people/' + ca.id + '/pays/' + pid)).error === 'not_found', 'a payment is only reached through its own family');
  ok((await c.api('DELETE', 'people/' + bl.id + '/pays/' + pid)).ok && (await list()).fams[av.signup].paid === 0, 'Undo takes it away'); ok((await c.api('DELETE', 'people/' + bl.id + '/pays/' + pid)).error === 'not_found', 'only once');
  /* parts */
  const once = hex(16), p1 = await c.api('POST', 'people/' + av.id + '/pays', { once, amt: 5000, how: 'cash', day: day(-1), ref: 'Envelope' }), p2 = await c.api('POST', 'people/' + av.id + '/pays', { once, amt: 5000, how: 'cash', day: day(-1), ref: 'Envelope' });
  ok(p1.ok && p2.ok && (await list()).fams[av.signup].paid === 5000, 'the same part payment sent twice counts once', [p1, p2]);
  const rest = await c.api('POST', 'people/' + av.id + '/paid', { how: 'etransfer', day: day(0) }); ok(rest.pay.amt === 13500, 'mark paid adds only what is left', rest);
  for (const [b, k] of [[{ amt: 0 }, 'amt'], [{ amt: 12.5 }, 'amt'], [{ amt: 2000000 }, 'amt'], [{ amt: 100, how: 'bitcoin' }, 'how'], [{ amt: 100, day: '2026-02-31' }, 'day'], [{ amt: '5' }, 'amt']]) { const x = await c.api('POST', 'people/' + av.id + '/pays', Object.assign({ once: hex(16), how: 'cash', day: day(0) }, b)); ok(x.error === 'check' && x.fields[k], 'a bad ' + k + ' is refused', x); }
  ok((await c.api('POST', 'people/' + av.id + '/pays', { once: 'x', amt: 100, how: 'cash', day: day(0) })).error === 'bad_request', 'a payment needs its one-time id');
  const back = await c.api('POST', 'people/' + av.id + '/pays', { once: hex(16), amt: -8500, how: 'cash', day: day(0) }); ok(back.ok && (await list()).fams[av.signup].paid === 10000, 'a refund is a payment the other way', back);
  /* helpers */
  const hp = await signIn(s, 'helper@example.com'), as = (m, p, b) => call(s, m, c.base + p, b, hp.token), perm = o => { s.DB._db.prepare('DELETE FROM members WHERE uid = ?').run(hp.user.id); s.DB._db.prepare("INSERT INTO members (org, uid, role, perms, added) VALUES (?, ?, 'helper', ?, 1)").run(c.org.id, hp.user.id, JSON.stringify(o)); };
  perm({ checkin: true }); const hl = await as('GET', 'people'), hd = await as('GET', 'people/' + av.id); ok(!/"fams"|"pays"|"owed"|"price"/.test(hl._text + hd._text) && (await as('POST', 'people/' + av.id + '/paid', { how: 'cash', day: day(0) })).error === 'not_allowed', 'a helper without the payments permission sees and changes no money', hd);
  for (const [m, p, b] of [['POST', 'people/' + av.id + '/spot', { do: 'out', from: 'in' }], ['GET', 'camps/' + camp.id + '/export']]) ok((await as(m, p, b)).error === 'not_allowed', 'nor ' + p.replace(/[a-f0-9]{16}/, 'id'));
  perm({ pay: true }); ok((await as('POST', 'people/' + ca.id + '/paid', { how: 'cash', day: day(0) })).pay.amt === 10000 && (await as('GET', 'people/' + ca.id + '/health')).error === 'not_allowed', 'with it, they can mark paid and still open no health notes');
  ok((await as('POST', 'people/' + ca.id + '/spot', { do: 'out', from: 'in' })).error === 'not_allowed', 'and can take nobody out');
  /* a free camp owes nothing */
  const fr = await openCamp(c, {}, [{ name: 'F', cap: 5, price: 0 }]); await signUp(s, fr, form(fr, [{ first: 'Free' }])); const fk = (await c.api('GET', 'people?camp=' + fr.id)).people[0]; const fp = await c.api('POST', 'people/' + fk.id + '/paid', { how: 'cash', day: day(0) }); ok(fp.ok && !fp.pay && s.DB._db.prepare('SELECT COUNT(*) n FROM pays WHERE camp = ?').get(fr.id).n === 0, 'nothing is recorded when nothing is owed', fp);
  await c.api('POST', 'camps/' + camp.id + '/delete', { name: camp.name }); ok(s.DB._db.prepare('SELECT COUNT(*) n FROM pays').get().n === 0, 'deleting the camp deletes its payments');
  await s.close();
});

await part('waitlist offers', async () => {
  const s = await startSite(), c = await club(s, 'coach@example.com', 'Made-Up Club'), camp = await openCamp(c, { sib: 1500 }, [{ name: 'G', cap: 2, price: 10000 }]), g = camp.groups[0], H = 3600000;
  const a = await signUp(s, camp, form(camp, [{}])), b = await signUp(s, camp, form(camp, [{ first: 'Blake' }])), w1 = await signUp(s, camp, form(camp, [{ first: 'Wendy', wait: true }])), w2 = await signUp(s, camp, form(camp, [{ first: 'Willa', wait: true }]));
  const who = async n => (await c.api('GET', 'people?camp=' + camp.id)).people.find(p => p.first === n), ids = {}; for (const n of ['Avery', 'Blake', 'Wendy', 'Willa']) ids[n] = (await who(n)).id;
  const spot = (n, d, from, more) => c.api('POST', 'people/' + ids[n] + '/spot', Object.assign({ do: d, from }, more)), group = async () => (await c.api('GET', 'camps/' + camp.id)).camp.groups[0], tok = r => r.link.split('/p/')[1], answer = (t, id, yes) => call(s, 'POST', '/api/p/' + t + '/offer', { kid: id, yes });
  const full = await spot('Wendy', 'offer', 'wait'); ok(full.error === 'full' && (await who('Wendy')).status === 'wait', 'no spot to offer in a full group', full);
  ok((await spot('Avery', 'dance', 'in')).error === 'bad_request' && (await spot('Avery', 'yes', 'wait')).error === 'changed', 'only real moves, and only from the state on screen');
  ok((await spot('Avery', 'out', 'in')).ok && (await who('Avery')).status === 'out' && (await group()).taken === 1 && counted(s), 'taken out, and the spot is free');
  const of = await spot('Wendy', 'offer', 'wait'); ok(of.ok && /\/p\/[a-f0-9]{40}$/.test(of.link) && of.until > Date.now() + 47 * H && (await who('Wendy')).status === 'offer' && (await group()).taken === 2 && (await group()).waiting === 1 && counted(s), 'an offered spot counts as taken', of);
  ok(!JSON.stringify(s.DB._db.prepare('SELECT * FROM links').all()).includes(tok(of)), 'the link is stored only as a hash');
  ok((await signUp(s, camp, form(camp, [{ first: 'Jumper' }]))).error === 'full', 'nobody can take it meanwhile'); ok((await spot('Willa', 'offer', 'wait')).error === 'full', 'and it can\'t be offered twice');
  /* opening the link accepts nothing */
  const seen = await call(s, 'GET', '/api/p/' + tok(of)); await call(s, 'GET', '/api/p/' + tok(of) + '/offer'); ok(seen.kids[0].status === 'offer' && seen.kids[0].id === ids.Wendy && seen.kids[0].until && seen.owed === 0 && (await who('Wendy')).status === 'offer', 'opening the link shows the offer and accepts nothing', seen);
  ok(!/204\D{0,2}555|555\D{0,2}01\d\d/.test(seen._text) && /204\D{0,2}555/.test(JSON.stringify(form(camp, [{}]).parent)), 'and holds no phone number');   // the whole number: random ids hold 555 now and then
  ok((await answer(tok(of), ids.Willa, true)).error === 'not_found' && (await answer(a.token, ids.Wendy, true)).error === 'not_found' && (await answer(hex(20), ids.Wendy, true)).error === 'not_found', 'a link answers only for its own family');
  const yes = await Promise.all([1, 2, 3].map(() => answer(tok(of), ids.Wendy, true))); ok(yes.every(x => x.ok) && (await who('Wendy')).status === 'in' && counted(s), 'yes, tapped three times, is one yes', yes.map(x => x._text)); ok((await call(s, 'GET', '/api/p/' + w1.token)).owed === 10000, 'and now the price is owed, on the first link too');
  /* no */
  await spot('Blake', 'out', 'in'); const o2 = await spot('Willa', 'offer', 'wait'); ok((await answer(tok(o2), ids.Willa, false)).ok && (await who('Willa')).status === 'out' && (await who('Willa')).why === 'no' && (await group()).taken === 1 && counted(s), 'no frees the spot'); ok((await answer(tok(o2), ids.Willa, true)).error === 'offer_over', 'and can\'t be turned into a yes later');
  /* 48 hours */
  ok((await spot('Willa', 'wait', 'out')).ok && counted(s), 'back on the waitlist'); const o3 = await spot('Willa', 'offer', 'wait'); s.env.NOW = () => Date.now() + 47 * H; await s.cron(); ok((await who('Willa')).status === 'offer', 'after 47 hours the offer stands');
  s.env.NOW = () => Date.now() + 48.1 * H; ok((await answer(tok(o3), ids.Willa, true)).error === 'offer_over' && counted(s), 'after 48 hours a yes is too late, even before the timer runs'); const lp = (await call(s, 'GET', '/api/p/' + tok(o3))).kids[0]; ok(lp.status === 'wait' && lp.pos === 1 && !lp.id, 'and the page shows their place in line again', lp); await s.cron(); const late = await who('Willa'); ok(late.status === 'wait' && late.missed === true && (await group()).taken === 1 && (await group()).waiting === 1 && counted(s), 'and the child goes back in line, marked', late); delete s.env.NOW;
  /* a yes and a take-back at the same moment, many times */
  for (let i = 0; i < 12; i++) { const o = await spot('Willa', 'offer', 'wait'); const [y, t] = await Promise.all(i % 2 ? [answer(tok(o), ids.Willa, true), spot('Willa', 'back', 'offer')] : [spot('Willa', 'back', 'offer'), answer(tok(o), ids.Willa, true)].reverse()); const now = (await who('Willa')).status; ok((now === 'in' ? y.ok && t.error === 'changed' : now === 'wait' && t.ok && y.error === 'offer_over') && counted(s), 'yes against take back: one wins', [now, y, t]); if (now === 'in') { await spot('Willa', 'out', 'in'); await spot('Willa', 'wait', 'out'); } }
  /* the organizer answers for them, raises the limit, puts back */
  await spot('Willa', 'offer', 'wait'); ok((await spot('Willa', 'yes', 'offer')).ok && (await who('Willa')).status === 'in' && counted(s), 'the organizer can say yes for a parent');
  const pb = await spot('Blake', 'in', 'out'); ok(pb.error === 'full', 'no room to put someone back', pb); const up = await spot('Blake', 'in', 'out', { raise: true }); ok(up.ok && (await group()).cap === 3 && (await group()).taken === 3 && counted(s), 'unless the organizer raises the limit by one', up);
  await c.api('PUT', 'camps/' + camp.id + '/groups/' + g.id, { name: 'G', cap: 4, price: 10000 }); ok((await spot('Avery', 'in', 'out', { raise: true })).ok && (await group()).cap === 4, 'which it does only when it has to');
  /* a waiting brother or sister gets the discount once they are in */
  const fam = await signUp(s, camp, form(camp, [{ first: 'Zed', wait: true }])), two = await openCamp(c, { sib: 1500 }, [{ name: 'A', cap: 5, price: 10000 }, { name: 'B', cap: 1, price: 10000 }]); await signUp(s, two, form(two, [{ first: 'Full', group: two.groups[1].id }]));
  const m = await signUp(s, two, form(two, [{ first: 'Sib1' }, { first: 'Sib2', group: two.groups[1].id, wait: true }])), sb = (await c.api('GET', 'people?camp=' + two.id)).people.find(p => p.first === 'Sib2'); const so = await c.api('POST', 'people/' + sb.id + '/spot', { do: 'offer', from: 'wait', raise: true }); await answer(tok(so), sb.id, true); ok((await call(s, 'GET', '/api/p/' + m.token)).owed === 18500 && counted(s), 'the sibling discount counts once the waiting child is in');
  /* many people, many moves at once: the counts still match */
  const cr = await openCamp(c, {}, [{ name: 'C', cap: 5, price: 0 }]); await Promise.all(Array.from({ length: 5 }, (_, i) => signUp(s, cr, form(cr, [{ first: 'I' + i }])))); await Promise.all(Array.from({ length: 6 }, (_, i) => signUp(s, cr, form(cr, [{ first: 'W' + i, wait: true }]))));
  const all = (await c.api('GET', 'people?camp=' + cr.id)).people; await Promise.all(all.map(p => c.api('POST', 'people/' + p.id + '/spot', p.status === 'in' ? { do: 'out', from: 'in' } : { do: 'offer', from: 'wait' }))); await Promise.all(all.map(p => c.api('POST', 'people/' + p.id + '/spot', { do: 'offer', from: 'wait' }))); ok(counted(s) && (await c.api('GET', 'camps/' + cr.id)).camp.groups[0].taken === 5, 'a rush of moves keeps the counts right');
  await s.close();
});

await part('emails', async () => {
  const s = await startSite(), box = mailbox(s), c = await club(s, 'coach@example.com', 'Made-Up Club'); await c.api('PUT', 'club', { payTo: 'pay@example.com' });
  const camp = await openCamp(c, { address: '12 Example Street', bring: 'Court shoes\nWater', payBy: day(20), contact: 'coach@example.com' }, [{ name: 'Ages 9 to 11', cap: 2, price: 12500 }, { name: 'Ages 12 to 14', cap: 5, price: 10000 }]), rows = q => s.DB._db.prepare(q).all(); box.length = 0;
  const su = await signUp(s, camp, form(camp, [{ allergies: 'zebranuts', health: 'zebrainhaler' }, { first: 'Blake', group: camp.groups[1].id }])), m = box[0];
  ok(su.ok && box.length === 1 && m.to === 'robin@example.com' && /You're signed up: Test Volleyball Camp/.test(m.subject), 'one confirmation for two kids', box.map(x => x.subject));
  ok(m.from.email === 'hello@example.com' && m.from.name === 'Made-Up Club via CampTally' && m.replyTo === 'coach@example.com', 'from the app, replies to the organizer', m);
  for (const w of ['Avery: Ages 9 to 11', 'Blake: Ages 12 to 14', 'Made-Up Gym', '12 Example Street', 'Court shoes', '$225', 'pay@example.com', '9 am to 12 pm']) ok(m.text.includes(w) && m.html.includes(w), 'it says ' + w, m.text);
  ok(!/zebra/.test(JSON.stringify(m)) && !/zebra/.test(JSON.stringify(rows('SELECT * FROM mailq'))) && !m.text.includes('Sample'), 'no health note and no last name');
  const t = box.link(m); ok(t && t !== su.token && (await call(s, 'GET', '/api/p/' + t)).kids.length === 2, 'the link inside opens the family\'s page'); ok(!JSON.stringify([rows('SELECT * FROM mailq'), rows('SELECT * FROM links')]).includes(t), 'and is stored only as a hash');
  ok((await call(s, 'GET', '/api/p/' + su.token)).mail === 'sent', 'the page knows it was sent');
  const f = form(camp, [{ first: 'Casey', group: camp.groups[1].id }]); await Promise.all([signUp(s, camp, f), signUp(s, camp, f)]); await signUp(s, camp, f); await s.cron(); await s.cron(); ok(box.length === 2, 'the same form three times is one email', box.length);
  const w = await waitUp(s, camp, form(camp, [{ first: 'Dana', wait: true }], { parent: { name: 'W', email: 'wait@example.com', phone: '204 555 0111' } })); ok(w.ok && /waitlist/.test(box.to('wait@example.com')[0].subject) && /1st in line/.test(box.to('wait@example.com')[0].text) && !/Paying/.test(box.to('wait@example.com')[0].text), 'a waitlist email asks for no money', box.to('wait@example.com')[0]);
  await signUp(s, camp, form(camp, [{ first: 'win.at evil.example', group: camp.groups[1].id }], { parent: { name: 'X', email: 'x@example.com', phone: '204 555 0111' } })); ok(!/evil/.test(JSON.stringify(box.to('x@example.com'))) && /Your child: Ages 12/.test(box.to('x@example.com')[0].text), 'a web address typed as a name is not passed on');
  for (let i = 0; i < 9; i++) await waitUp(s, camp, form(camp, [{ first: 'Kid', wait: true }], { parent: { name: 'V', email: 'victim@example.com', phone: '204 555 0111' } })); ok(box.to('victim@example.com').length === 6, 'one address gets 6 confirmations a day at most', box.to('victim@example.com').length);
  /* offers */
  const dana = (await c.api('GET', 'people')).people.find(p => p.first === 'Dana'), of = await c.api('POST', 'people/' + dana.id + '/spot', { do: 'offer', from: 'wait', tz: 'America/Winnipeg' }), om = box.to('wait@example.com')[1];
  ok(of.mail === 'sent' && /A spot opened/.test(om.subject) && /(CST|CDT|GMT-[56])/.test(om.text), 'an offer is emailed with its time and time zone', om && om.text);
  ok((await call(s, 'GET', '/api/p/' + box.link(om))).kids[0].status === 'offer', 'opening the link accepts nothing'); const yes = await call(s, 'POST', '/api/p/' + box.link(om) + '/offer', { kid: dana.id, yes: true }); ok(yes.ok, 'the button does', yes);
  const lk = await c.api('POST', 'people/' + dana.id + '/link', { email: true }); ok(lk.mail === 'sent' && !lk.link && /Your sign-up/.test(box.to('wait@example.com')[2].subject), 'the organizer can have the link emailed again', lk);
  ok((await c.api('GET', 'people/' + dana.id)).mail.status === 'sent', 'the child\'s page says what became of the last email');
  await s.close();
});

await part('email trouble', async () => {
  let code = null; const s = await startSite(), c = await club(s, 'coach@example.com', 'C'), camp = await openCamp(c, {}, [{ name: 'G', cap: 100, price: 0 }]), box = mailbox(s, m => (typeof code === 'function' ? code(m) : code)), st = () => s.DB._db.prepare("SELECT status, why, tries FROM mailq ORDER BY rowid DESC LIMIT 1").get(); let i = 0, now = Date.now(); s.env.NOW = () => now;
  const one = () => { i++; return signUp(s, camp, form(camp, [{}], { parent: { name: 'P', email: 'p' + i + '@example.com', phone: '204 555 0100' } })); };
  code = 'E_INTERNAL_SERVER_ERROR'; ok((await one()).ok && st().status === 'wait' && box.length === 0, 'a sign-up works while email is down', st()); code = null; await s.cron(); ok(box.length === 0, 'it is not tried again at once'); now += 6 * 60000; await s.cron(); ok(box.length === 1 && st().status === 'sent', 'and goes a little later');
  code = 'E_RECIPIENT_NOT_ALLOWED'; const z = await one(); ok(st().status === 'no' && st().why === 'test' && (await call(s, 'GET', '/api/p/' + z.token)).mail === 'no', 'an address the test site may not email is marked, and the parent\'s page says no email went', st());
  code = 'none'; await one(); ok(st().status === 'no' && st().why === 'unsure', 'no answer at all: it may have gone, so it is not sent again', st()); code = null; now += 86400000; await s.cron(); ok(box.length === 1, 'not even a day later');
  code = 'E_INTERNAL_SERVER_ERROR'; await one(); for (let k = 0; k < 8; k++) { now += 13 * 3600000; await s.cron(); } ok(st().status === 'no' && st().why === 'failed' && st().tries === 6, 'it stops after 6 tries', st());
  const log = await c.api('GET', 'camps/' + camp.id + '/mail'); ok(log.bad.length === 3 && log.bad.every(b => b.addr && b.why), 'the organizer can see which addresses got nothing', log);
  /* a Worker that dies halfway through sending */
  code = null; await one(); s.DB._db.prepare("UPDATE mailq SET status = 'send', due = ? WHERE id = (SELECT id FROM mailq ORDER BY rowid DESC LIMIT 1)").run(now); const had = box.length; now += 16 * 60000; await s.cron(); await s.cron(); ok(st().why === 'unsure' && box.length === had, 'an email cut off halfway is never sent twice', st());
  /* the daily limit runs out during a group message */
  for (let k = 0; k < 30; k++) await one(); box.length = 0; let left = 20; code = () => (left-- > 0 ? null : 'E_DAILY_LIMIT_EXCEEDED'); const chk = await c.api('POST', 'camps/' + camp.id + '/mail/check', { to: 'all', subject: 'Hi', body: 'Bring water' });
  const go = await c.api('POST', 'camps/' + camp.id + '/mail', { to: 'all', subject: 'Hi', body: 'Bring water', n: chk.n, once: hex(16) }); ok(go.ok && box.length === 20, 'the limit stops it at 20', [go, box.length]);
  let l2 = await c.api('GET', 'camps/' + camp.id + '/mail'); ok(l2.hold > now && l2.msgs[0].sent === 20 && l2.msgs[0].wait === chk.n - 20, 'the organizer sees the pause and how many wait', l2); await s.cron(); ok(box.length === 20, 'nothing is tried during the pause');
  code = null; now += 61 * 60000; for (let k = 0; k < 3; k++) await s.cron(); const to = box.map(m => m.to); ok(to.length === chk.n && new Set(to).size === chk.n, 'the rest go later and nobody gets two', [to.length, chk.n]);
  await s.close();
});

await part('group messages', async () => {
  const s = await startSite(), box = mailbox(s), c = await club(s, 'coach@example.com', 'Made-Up Club'), camp = await openCamp(c, {}, [{ name: 'A', cap: 9, price: 5000 }, { name: 'B', cap: 9, price: 5000 }]), [A, B] = camp.groups.map(g => g.id), P = (n, e) => ({ parent: { name: n, email: e, phone: '204 555 0100' } });
  await signUp(s, camp, form(camp, [{ group: A }, { first: 'Blake', group: A }, { first: 'Casey', group: B }], P('Robin', 'Robin@Example.com'))); await signUp(s, camp, form(camp, [{ first: 'Dana', group: B }], P('Robin', 'robin@example.com'))); await signUp(s, camp, form(camp, [{ first: 'Eli', group: B }], P('Kim', 'kim@example.com'))); await waitUp(s, camp, form(camp, [{ first: 'Fin', group: A, wait: true }], P('Lee', 'lee@example.com'))); box.length = 0;
  const chk = (to, o) => c.api('POST', 'camps/' + camp.id + '/mail/check', Object.assign({ to, subject: 'Change of gym', body: 'We are in gym 2.\nSee https://example.com/map.' }, o)), send = (to, n, o) => c.api('POST', 'camps/' + camp.id + '/mail', Object.assign({ to, subject: 'Change of gym', body: 'We are in gym 2.\nSee https://example.com/map.', n, once: hex(16) }, o));
  const a = await chk('all'); ok(a.n === 2 && a.kids === 5, 'everyone: 2 addresses for 5 kids, with no copy twice', a); ok((await chk(A)).n === 1 && (await chk(B)).n === 2 && (await chk('wait')).n === 1 && (await chk('owe')).n === 2, 'groups, waitlist and who owes'); ok(box.length === 0, 'checking sends nothing');
  ok((await chk('all', { subject: '' })).fields.subject && (await chk('g0000000000000000')).error === 'bad_request', 'no subject, or a group from elsewhere, is refused');
  const no = await send('all', 3); ok(no.error === 'count_changed' && no.n === 2 && box.length === 0, 'if the number changed since the preview, nothing goes', no);
  const once = hex(16), r = await Promise.all([send('all', 2, { once }), send('all', 2, { once })]); await send('all', 2, { once }); await s.cron(); ok(r.every(x => x.ok) && box.length === 2, 'a double tap sends one copy each', [r, box.length]);
  const m = box[0]; ok(m.html.includes('<a href="https://example.com/map"') && m.html.includes('gym 2.<br>') && m.replyTo === 'coach@example.com' && m.text.includes('We are in gym 2.'), 'the words arrive as typed', m.html.slice(-900));
  box.length = 0; const x = await send('all', 2, { subject: '<b>Hi</b>', body: '<script>alert(1)</script> https://a.example/"onclick="x' }); ok(x.ok && !/<script|onclick="x|<b>Hi/.test(box[0].html), 'code typed in a message is only text', box[0].html.slice(-700));
  const kim = (await c.api('GET', 'people')).people.find(p => p.first === 'Eli'); await c.api('POST', 'people/' + kim.id + '/paid', { how: 'cash', day: day(0) }); box.length = 0; ok((await chk('owe')).n === 1, 'someone who paid is no longer asked'); await send('owe', 1, { subject: 'Payment', body: 'Please pay.' }); ok(box.length === 1 && box[0].text.includes('$200') && box.link(box[0]), 'the reminder shows what is left for all their sign-ups, with their link', box[0] && box[0].text);
  const log = await c.api('GET', 'camps/' + camp.id + '/mail'); ok(log.msgs.length === 3 && log.msgs[2].sent === 2 && log.msgs[0].aud === 'owe', 'the history shows each message', log.msgs);
  let last; for (let i = 0; i < 9; i++) last = await send('wait', 1); ok(last.error === 'slow_down', '10 messages a day for one camp', last);
  delete s.env.EMAIL; ok((await send('all', 2)).error === 'email_not_set_up', 'with no email set up it says so');
  await s.close();
});

await part('helpers', async () => {
  const s = await startSite(), c = await club(s, 'coach@example.com', 'Made-Up Club'), box = mailbox(s), camp = await openCamp(c, { start: day(0), end: day(2) }); await signUp(s, camp, form(camp, [{ allergies: 'zebranuts' }])); const kid = (await c.api('GET', 'people')).people[0];
  const add = await c.api('POST', 'team', { email: ' Helper@Example.com ', perms: { checkin: true, role: 'owner' } }); ok(add.ok && add.mail === 'sent' && add.team.length === 2 && add.team[1].email === 'helper@example.com' && add.team[1].pending && !add.team[1].perms.health && !add.team[1].perms.pay, 'a helper is asked, with health notes and payments off', add);
  ok(/asked you to help run camp/.test(box.to('helper@example.com')[0].subject) && box.to('helper@example.com')[0].text.includes(s.url), 'and gets an email with the address');
  ok((await c.api('POST', 'team', { email: 'helper@example.com' })).error === 'check' && (await c.api('POST', 'team', { email: 'nope' })).error === 'check', 'twice, or a bad address, is refused');
  delete s.env.EMAIL; const h = await signIn(s, 'helper@example.com'), as = (m, p, b) => call(s, m, c.base + p, b, h.token), id = h.user.id; ok(!h.orgs.length && h.invites.length === 1 && h.invites[0].club === 'Made-Up Club' && (await as('GET', 'people'))._status === 404, 'signing in shows who asked, and opens nothing yet', h); const y = await call(s, 'POST', '/api/me/invites', { id: h.invites[0].id, yes: true }, h.token); ok(y.orgs.length === 1 && y.orgs[0].role === 'helper' && y.orgs[0].perms.checkin, 'a yes opens the club', y);
  const D = 'camps/' + camp.id + '/day?day=' + day(0), d1 = await as('GET', D); ok(d1.kids.length === 1 && d1.kids[0].health === true && !d1.kids[0].notes && !/zebra|price|owed/.test(d1._text) && d1.kids[0].ec.phone, 'the helper gets the day list with contacts, without notes or money', d1);
  for (const [m, p, b] of [['GET', 'people/' + kid.id + '/health'], ['POST', 'people/' + kid.id + '/paid', { how: 'cash', day: day(0) }], ['GET', 'team'], ['POST', 'team', { email: 'x@example.com' }], ['PUT', 'team/' + id, { perms: { health: true } }], ['DELETE', 'team/' + id], ['POST', 'camps/' + camp.id + '/mail', {}], ['GET', 'camps/' + camp.id + '/mail'], ['GET', 'camps/' + camp.id + '/export'], ['GET', 'camps/' + camp.id + '/waivers'], ['POST', 'people/' + kid.id + '/move', {}]]) ok((await as(m, p, b)).error === 'not_allowed', 'refused for the helper: ' + m + ' ' + p.replace(/[a-f0-9]{16}/, 'id'));
  await c.api('PUT', 'team/' + id, { perms: { checkin: false, pay: true, health: true } }); ok((await as('GET', D)).error === 'not_allowed' && (await as('POST', 'camps/' + camp.id + '/day', { day: day(0), now: Date.now(), ops: [] })).error === 'not_allowed' && (await as('GET', 'camps/' + camp.id + '/roster')).error === 'not_allowed', 'check-in off is refused by the server'); ok((await as('GET', 'people/' + kid.id + '/health')).allergies === 'zebranuts', 'health on works at once');
  await c.api('PUT', 'team/' + id, { perms: { checkin: true, health: true } }); const d2 = await as('GET', D); ok(d2.kids[0].notes.a === 'zebranuts', 'with both, the notes are in the day list'); await as('GET', D); await as('GET', D); const lg = s.DB._db.prepare('SELECT * FROM healthlog WHERE uid = ?').all(id); ok(lg.length === 2, 'that is written down once a day, beside the earlier opening', lg);
  const me = (await c.api('GET', 'team')).team[0]; ok(me.role === 'owner' && (await c.api('DELETE', 'team/' + me.id)).error === 'not_allowed' && (await c.api('PUT', 'team/' + me.id, { perms: {} })).error === 'not_allowed', 'the organizer can\'t be removed or limited');
  const rm = await c.api('DELETE', 'team/' + id); ok(rm.team.length === 1 && (await as('GET', D))._status === 404 && (await call(s, 'GET', '/api/me', undefined, h.token)).orgs.length === 0, 'a removed helper is out at once, on a phone that is still signed in', rm);
  await s.close();
});

await part('camp day', async () => {
  const s = await startSite(), c = await club(s, 'coach@example.com', 'C'), camp = await openCamp(c, { start: day(0), end: day(4) }, [{ name: 'A', cap: 9, price: 0 }, { name: 'Later', cap: 9, price: 0, start: day(2), end: day(3) }]); await waitUp(s, camp, form(camp, [{}, { first: 'Blake' }, { first: 'Casey', group: camp.groups[1].id }, { first: 'Wait', wait: true }]));
  const other = await openCamp(c, { name: 'Other' }); await signUp(s, other, form(other, [{ first: 'Zed' }])); const zed = (await c.api('GET', 'people?camp=' + other.id)).people[0], T = day(0), U = 'camps/' + camp.id + '/day', get = d => c.api('GET', U + '?day=' + d), t0 = Date.now(), post = (ops, o) => c.api('POST', U, Object.assign({ day: T, now: Date.now(), ops: ops.map(x => Object.assign({ day: T }, x)) }, o));
  const d = await get(T); ok(d.kids.map(k => k.first).join() === 'Avery,Blake' && d.groups.length === 1, 'today\'s list has the groups that run today, without the waitlist', d); ok((await get(day(1))).kids && (await get(day(2))).error === 'not_today' && (await get(day(-1))).error === 'not_a_camp_day' && (await get('x')).error === 'not_a_camp_day', 'tomorrow can be saved ahead; other days are not given out');
  const [A, B] = d.kids.map(k => k.id), mk = (r, k) => r.marks.find(m => m.k === k); let r = await post([{ k: A, f: 'i', v: t0, at: t0 }]); ok(mk(r, A).i === t0 && !mk(r, B), 'checked in', r);
  r = await post([{ k: A, f: 'o', v: t0 + 5, at: t0 + 5, who: 'Robin' }, { k: A, f: 'i', v: t0, at: t0 }]); ok(mk(r, A).o && mk(r, A).who === 'Robin' && mk(r, A).i === t0, 'signed out with who picked up; the same check-in again changes nothing', r);
  r = await post([{ k: A, f: 'o', v: 0, at: t0 + 3 }]); ok(mk(r, A).o > 0, 'an older change arriving late loses'); r = await post([{ k: A, f: 'o', v: 0, at: Date.now() }]); ok(mk(r, A).o === 0 && mk(r, A).who === '' && mk(r, A).i === t0, 'a newer one wins: the sign-out is taken back');
  /* a phone two hours fast, offline since before the other helper's change */
  const n = Date.now(); await post([{ k: B, f: 'i', v: n - 1000, at: n - 1000 }]); r = await c.api('POST', U, { day: T, now: n + 7200000, ops: [{ day: T, k: B, f: 'i', v: 0, at: n + 7200000 - 60000 }] }); ok(mk(r, B).i === n - 1000, 'a fast clock doesn\'t make an old change look new', mk(r, B));
  r = await post([{ k: B, f: 'i', v: n + 9e9, at: n + 9e9 }]); ok(mk(r, B).ia <= Date.now() + 5, 'a time in the future is brought back to now'); r = await post([{ k: zed.id, f: 'i', v: n, at: n }, { k: 'k0000000000000000', f: 'i', v: n, at: n }, { k: A, f: 'x', v: 1, at: 1 }, null, { k: A, f: 'i', v: 5, at: n, day: day(-30) }, { k: A, f: 'i', v: 5, at: n, day: day(3) }]); ok(r.ok && r.marks.length === 2 && s.DB._db.prepare('SELECT COUNT(*) n FROM att').get().n === 2, 'another camp\'s child, nonsense and wrong days are left out', r);
  s.env.NOW = () => Date.now() + 5 * 86400000; const late = await c.api('POST', U, { day: day(4), now: Date.now() + 5 * 86400000, ops: [{ day: T, k: A, f: 'o', v: n + 50, at: n + 50 + 1000, who: 'Aunt Sam' }] }); ok(late.ok && s.DB._db.prepare('SELECT who FROM att WHERE kid = ?').get(A).who === 'Aunt Sam', 'a phone that was off for days still gets its sign-out saved', late); delete s.env.NOW;
  const l0 = (await get(T)).list; await signUp(s, camp, form(camp, [{ first: 'New', group: camp.groups[1].id }])); ok((await post([])).list !== l0, 'phones can tell that a child was added');
  const e = await c.api('GET', 'camps/' + camp.id + '/export'); ok(e.days.some(x => x.kid === A && x.who === 'Aunt Sam'), 'the times are in the Excel data', e.days); const ro = await c.api('GET', 'camps/' + camp.id + '/roster'); ok(ro.kids.length === 4 && ro.groups.length === 2, 'the roster has every group');
  await s.close();
});

await part('moving groups', async () => {
  const s = await startSite(), box = mailbox(s), c = await club(s, 'coach@example.com', 'C'), camp = await openCamp(c, { sib: 2000 }, [{ name: 'A', cap: 3, price: 10000 }, { name: 'B', cap: 1, price: 15000 }]), [A, B] = camp.groups.map(g => g.id); await waitUp(s, camp, form(camp, [{}, { first: 'Blake' }, { first: 'Wes', wait: true }])); box.length = 0;
  const all = async () => (await c.api('GET', 'people?camp=' + camp.id)).people, by = async n => (await all()).find(p => p.first === n), mv = (k, o) => c.api('POST', 'people/' + k.id + '/move', Object.assign({ to: B, from: k.group }, o)); const av = await by('Avery'), bl = await by('Blake'), we = await by('Wes');
  const r = await mv(bl, { price: true, tell: true }); const b2 = await by('Blake'); ok(r.ok && r.mail === 'sent' && b2.group === B && b2.price === 15000 && b2.off === 2000 && counted(s), 'moved, at the new price with the sibling discount', b2); ok(/Your sign-up changed/.test(box[0].subject) && /Blake: B/.test(box[0].text), 'and the family is told', box[0].text);
  ok((await mv(bl)).error === 'changed', 'a second tap changes nothing'); ok((await mv(av)).error === 'full' && counted(s) && (await by('Avery')).group === A, 'a full group is refused and nothing is half done'); ok((await mv(av, { raise: true })).ok && counted(s) && (await by('Avery')).price === 10000, 'or gets one more spot, with the old price kept');
  ok((await mv(we)).ok && counted(s) && (await by('Wes')).group === B, 'a waiting child moves to the other waitlist'); const o2 = await openCamp(c); ok((await c.api('POST', 'people/' + we.id + '/move', { to: o2.groups[0].id, from: B })).error === 'bad_request', 'not to another camp\'s group');
  const k = await Promise.all(Array.from({ length: 6 }, (_, i) => mv({ id: av.id, group: B }, { to: A }))); ok(k.filter(x => x.ok).length === 1 && counted(s), 'six taps at once move once', k.map(x => x.error || 'ok'));
  await s.close();
});

await part('clean-up date', async () => {
  const s = await startSite(), c = await club(s, 'coach@example.com', 'C'), box = mailbox(s), D = 86400000, camp = await openCamp(c, { start: day(0), end: day(1) }), empty = await openCamp(c, { name: 'Empty', start: day(0), end: day(1) }), cnt = t => s.DB._db.prepare('SELECT COUNT(*) n FROM ' + t).get().n; await signUp(s, camp, form(camp, [{ allergies: 'zebra' }]));
  s.DB._db.exec('UPDATE sessions SET last = 9000000000000');   // this coach stays signed in while the clock moves
  const kid = (await c.api('GET', 'people')).people[0]; await c.api('POST', 'people/' + kid.id + '/paid', { how: 'cash', day: day(0) }); await c.api('GET', 'people/' + kid.id + '/health'); await c.api('POST', 'camps/' + camp.id + '/day', { day: day(0), now: Date.now(), ops: [{ day: day(0), k: kid.id, f: 'i', v: Date.now(), at: Date.now() }] }); await c.api('POST', 'camps/' + camp.id + '/mail', { to: 'all', subject: 'a', body: 'b', n: 1, once: hex(16) });
  const w = camp.wipe, y = String(+camp.end.slice(0, 4) + 1); ok(w.startsWith(y) && w.slice(5, 7) === camp.end.slice(5, 7), 'set to 12 months after camp from the start', w); box.length = 0;
  const at = async (d, h) => { s.env.NOW = () => Date.parse(d) + (h || 12) * 3600000; await s.cron(); }, add = n => new Date(Date.parse(w) + n * D).toISOString().slice(0, 10);
  await at(add(-16)); ok(box.length === 0 && cnt('kids') === 1, 'nothing 16 days before'); await at(add(-14)); await at(add(-14), 13); await at(add(-8)); await at(add(-1)); ok(box.length === 1 && box[0].to === 'coach@example.com' && /deleted on/.test(box[0].subject) && box[0].text.includes('?camp=' + camp.id) && cnt('kids') === 1, 'warned once, 14 days before', box.map(b => b.subject));
  await at(add(0)); ok(['kids', 'signups', 'pays', 'links', 'att', 'mailq', 'msgs', 'healthlog'].every(t => cnt(t) === 0), 'on the day everything about families is gone', ['kids', 'signups', 'pays', 'links', 'att', 'mailq', 'msgs', 'healthlog'].map(cnt)); const a = (await c.api('GET', 'camps/' + camp.id)).camp; ok(a && a.wiped && a.groups[0].taken === 0 && a.waiver && a.status === 'closed' && (await c.api('POST', 'camps/' + camp.id + '/copy', {})).ok, 'the camp\'s setup stays and can be copied', a); ok(box.length === 1 && (await c.api('GET', 'camps/' + empty.id)).camp.wiped === '', 'a camp nobody signed up for brings no email');
  /* a cron that did not run for a month still warns first */
  delete s.env.NOW; const c2 = await openCamp(c, { start: day(0), end: day(1) }); await signUp(s, c2, form(c2, [{}])); box.length = 0; await at(add(40)); ok(box.length === 1 && cnt('kids') === 1, 'late: it warns and waits'); await at(add(50)); ok(cnt('kids') === 1, 'for two weeks'); await at(add(54)); ok(cnt('kids') === 0, 'and then deletes');
  delete s.env.NOW; const c3 = await openCamp(c, { start: day(0), end: day(1) }), p = o => c.api('PUT', 'camps/' + c3.id, o); ok((await p({ keep: 24 })).camp.wipe > c3.wipe && (await p({ keep: 5 })).error === 'check', 'the organizer can choose another time'); s.env.NOW = () => Date.now() + 300 * D; const sh = (await p({ keep: 1 })).camp; ok(sh.wipe === new Date(Date.now() + 315 * D).toISOString().slice(0, 10), 'a shorter one never deletes sooner than 15 days from now', sh.wipe); const same = (await p({ desc: 'x' })).camp; ok(same.wipe === sh.wipe, 'other changes leave the date alone');
  await s.close();
});

await part('signed waivers', async () => {
  const s = await startSite(), c = await club(s, 'coach@example.com', 'C'), camp = await openCamp(c, {}, [{ name: 'A', cap: 99, price: 0 }], 'First words'); for (let i = 0; i < 3; i++) await signUp(s, camp, form(camp, [{}])); await c.api('PUT', 'camps/' + camp.id + '/waiver', { text: 'Second words' }); const now = (await call(s, 'GET', '/api/c/' + camp.slug)).camp; let last; for (let i = 0; i < 41; i++) last = await signUp(s, camp, form(Object.assign({}, camp, { waiver: now.waiver }), [{}]));
  const a = await c.api('GET', 'camps/' + camp.id + '/waivers'), b = await c.api('GET', 'camps/' + camp.id + '/waivers?after=' + a.next); ok(a.rows.length === 40 && b.rows.length === 4 && b.next === null && a.texts.length === 2 && a.rows[0].waiver !== a.rows[5].waiver, 'all of them, in lots of 40, each with the words it signed', [a.rows.length, b.rows.length]);
  const w = await call(s, 'GET', '/api/p/' + last.token + '/waiver'); ok(w.text === 'Second words' && w.signed.name === 'Robin Sample', 'a parent can fetch the waiver they signed', w); ok((await call(s, 'GET', '/api/p/' + hex(20) + '/waiver'))._status === 404, 'a made-up link gets nothing'); await s.close();
});

await part('older database', async () => {
  /* the test site already has tables from stage 1: they get the new columns, and keep their rows */
  const s = await startSite(), old = s.DB._db; old.exec("CREATE TABLE kids (id TEXT PRIMARY KEY, org TEXT NOT NULL, camp TEXT NOT NULL, signup TEXT NOT NULL, grp TEXT NOT NULL, first TEXT NOT NULL, last TEXT NOT NULL, dob TEXT NOT NULL, status TEXT NOT NULL, price INTEGER NOT NULL, off INTEGER NOT NULL DEFAULT 0, answers TEXT NOT NULL, hn TEXT, seq INTEGER NOT NULL); INSERT INTO kids VALUES ('k1','o1','c1','s1','g1','Old','Row','2016-01-01','in',1,0,'{}',NULL,1)");
  const r = await Promise.all([1, 2, 3].map(() => call(s, 'GET', '/api/health'))); ok(r.every(x => x.loader), 'it starts, even when asked three times at once', r); const row = old.prepare('SELECT * FROM kids').get(); ok(row.first === 'Old' && row.offer === null && row.why === null, 'the new columns are there and the row is kept', row);
  await s.close();
});

await part('excel rows and backup of payments', async () => {
  const s = await startSite(), c = await club(s, 'coach@example.com', 'Made-Up Club'), camp = await openCamp(c, {}, [{ name: 'G', cap: 3, price: 10000 }]); await signUp(s, camp, form(camp, [{ first: '=1+1', allergies: 'zebra' }, { first: 'Blake' }])); await waitUp(s, camp, form(camp, [{ first: 'Waits', wait: true }]));
  const p = (await c.api('GET', 'people')).people, k = p.find(x => x.first === 'Blake'), w = p.find(x => x.first === 'Waits'); await c.api('POST', 'people/' + k.id + '/pays', { once: hex(16), amt: 5000, how: 'cash', day: day(0), ref: 'Envelope' });
  const e = await c.api('GET', 'camps/' + camp.id + '/export'); ok(e.kids.length === 3 && e.families.length === 2 && e.pays.length === 1 && e.families[0].parent.email === 'robin@example.com' && e.families.find(f => f.id === k.signup).paid === 5000, 'everything Excel needs', e); ok(!/zebra|health|v1\./i.test(e._text), 'and nothing about health, not even that there is a note', e._text.match(/.{20}(zebra|health|v1\.).{20}/i));
  await c.api('PUT', 'camps/' + camp.id + '/groups/' + camp.groups[0].id, { name: 'G', cap: 4, price: 10000 }); const wo = await c.api('POST', 'people/' + w.id + '/spot', { do: 'offer', from: 'wait' }); ok(wo.ok, 'offered', wo);
  const b = await c.api('GET', 'backup'); ok(!/zebra|[a-f0-9]{64}/.test(b._text), 'the backup still has no health notes or link keys'); const o = await club(s, 'other@example.com', 'Other Club'), r = await call(s, 'POST', o.base + 'restore', b._text, o.token); ok(r.ok, 'restored', r);
  const l = await o.api('GET', 'people'), x = l.people.find(q => q.first === 'Blake'); ok(l.fams[x.signup].paid === 5000 && l.people.find(q => q.first === 'Waits').status === 'wait' && counted(s), 'payments come back, and an open offer comes back as waiting', l);
  const v1 = JSON.parse(b._text); delete v1._status; v1.camps[0].pays = undefined; ok((await o.api('POST', 'restore', v1)).ok, 'a backup from before payments still opens'); const ev = JSON.parse(b._text); delete ev._status; ev.camps[0].pays[0].amt = 'lots'; ok((await o.api('POST', 'restore', ev)).error === 'not_a_backup', 'a payment that is not an amount is refused');
  await s.close();
});

await part('backup and restore', async () => {
  const s = await startSite(), c = await club(s, 'coach@example.com', 'Made-Up Club'), camp = await openCamp(c, {}, [{ name: 'G', cap: 2, price: 1000 }]);
  await signUp(s, camp, form(camp, [{ allergies: 'zebra' }, { first: 'Blake' }])); await waitUp(s, camp, form(camp, [{ first: 'Waits', wait: true }]));
  const b = await c.api('GET', 'backup'); ok(b.app === 'camptally' && !/zebra|coach@example/.test(b._text) && !/[a-f0-9]{64}/.test(b._text), 'the backup has no health notes, sign-ins or link keys');
  const other = await club(s, 'other@example.com', 'Other Club'), r = await call(s, 'POST', other.base + 'restore', b._text, other.token); ok(r.ok && r.camps === 1 && r.people === 3, 'restored into another club', r);
  const oc = (await other.api('GET', 'camps')).camps; ok(oc.length === 1 && oc[0].status === 'draft' && oc[0].id !== camp.id && oc[0].in === 2 && oc[0].waiting === 1, 'as a new draft copy', oc);
  const p = (await other.api('GET', 'people')).people, d = await other.api('GET', 'people/' + p.find(x => x.first === 'Avery').id); ok(d.signed.text === 'Made-up test waiver. Not legal text.' && d.signed.restored === true, 'signed waivers come back marked as from a backup', d.signed);
  ok((await c.api('GET', 'camps')).camps.length === 1 && (await c.api('GET', 'people')).people.length === 3, 'the first club is untouched');
  ok((await c.api('POST', 'restore', { app: 'crankpulse' })).error === 'not_a_backup' && (await c.api('POST', 'restore', { app: 'camptally', v: 1, camps: [{ name: 5 }] })).error === 'not_a_backup', 'other files are refused');
  const evil = JSON.parse(b._text); delete evil._status; evil.camps[0].groups[0].cap = 1; ok((await c.api('POST', 'restore', evil)).ok && (await c.api('GET', 'camps')).camps.length === 2, 'a file with fewer spots than kids still opens');
  await s.close();
});

await part('two hundred', async () => {
  const s = await startSite(), c = await club(s, 'coach@example.com', 'Made-Up Club'), camp = await openCamp(c, {}, [{ name: 'G', cap: 250, price: 1000 }]);
  for (let i = 0; i < 100; i++) await signUp(s, camp, form(camp, [{ first: 'K' + i }, { first: 'L' + i }]));
  const n0 = s.DB._log.length, p = await c.api('GET', 'people?camp=' + camp.id); ok(p.people.length === 200 && s.DB._log.length - n0 < 10, '200 kids in a handful of queries', s.DB._log.length - n0);
  const b = await c.api('GET', 'backup'), n1 = s.DB._log.length, r = await c.api('POST', 'restore', b._text); ok(r.people === 200 && s.DB._log.length - n1 < 25, 'and restored in a handful too', [r, s.DB._log.length - n1]);
  await s.close();
});

await part('app serving and updater', async () => {
  const s = await startSite(), h0 = await call(s, 'GET', '/api/health'); ok(h0.ok === false && h0.loader, 'health answers before an app is installed');
  const app = b => JSON.stringify({ app: 'camptally', build: b, label: '0.1', html: '<html>' + 'x'.repeat(1200) + '🏐</html>', parent: '<html><title>__CAMP__</title><meta content="__ABOUT__">__CAMP__</html>', csp: { app: ["'sha256-a'"], parent: ["'sha256-b'"] }, sw: 'sw', manifest: '{}', icon_svg: '<svg/>', i192: 'AA==', i512: 'AA==', apple: 'AA==', files: {}, privacy: '<html>Privacy words</html>' });
  const up = await load('updater.js'), files = { 'test/build.txt': 'ct-1\n', 'test/app.json': app('ct-1') }, undo = fakeGithub(files), go = async () => { const w = []; await up.scheduled({}, { TEST_DB: s.DB }, { waitUntil: p => w.push(p) }); await Promise.all(w); };
  await go(); const h = await call(s, 'GET', '/api/health'); ok(h.build === 'ct-1' && h.updater.r === 'installed ct-1', 'the updater installs a build', h);
  files['test/build.txt'] = 'ct-2'; files['test/app.json'] = app('ct-2').replace('camptally', 'crankpulse'); await go(); ok((await call(s, 'GET', '/api/health')).updater.r === 'wrong_app', 'another app\'s file is refused');
  files['test/app.json'] = app('ct-3'); await go(); ok((await call(s, 'GET', '/api/health')).updater.r === 'build_name_mismatch' , 'a half-pushed build is refused'); undo();
  /* the test site and the live site: each takes only its own folder, into its own database */
  { const t = makeD1(), l = makeD1(), two = { 'test/build.txt': 'ct-9', 'test/app.json': app('ct-9') }, back = fakeGithub(two), both = async (env = { TEST_DB: t, LIVE_DB: l }) => { const w = []; await up.scheduled({}, env, { waitUntil: p => w.push(p) }); await Promise.all(w); }, at = (d, k) => { try { return (d._db.prepare('SELECT v FROM appmeta WHERE k = ?').get(k) || {}).v || null; } catch (e) { return null; } }, said = d => JSON.parse(at(d, 'ghlast') || '{}').r;
    await both(); ok(at(t, 'ghbuild') === 'ct-9' && at(l, 'ghbuild') === null && said(l) === 'nothing_to_install', 'a new test build never reaches the live site by itself', said(l));
    two['live/build.txt'] = 'ct-8'; two['live/app.json'] = app('ct-8'); await both(); ok(at(l, 'ghbuild') === 'ct-8' && at(t, 'ghbuild') === 'ct-9', 'the live folder goes to the live site only', [at(l, 'ghbuild'), at(t, 'ghbuild')]);
    two['live/build.txt'] = 'ct-10'; two['live/app.json'] = '{"half'; two['test/build.txt'] = 'ct-10'; two['test/app.json'] = app('ct-10'); await both(); ok(said(l) === 'app_file_damaged' && at(l, 'ghbuild') === 'ct-8' && at(t, 'ghbuild') === 'ct-10', 'a damaged live file leaves the live site on its old build', said(l));
    two['test/build.txt'] = 'ct-11'; two['test/app.json'] = app('ct-11'); const dead = { prepare() { throw new Error('down'); } }; await both({ TEST_DB: t, LIVE_DB: dead }); ok(at(t, 'ghbuild') === 'ct-11', 'trouble with one database never stops the other site');
    const page = JSON.parse(await (await up.fetch(new Request('https://x.example/'), { TEST_DB: t, LIVE_DB: l }, { waitUntil() {} })).text()); ok(page.sites.live && page.sites.live.installed === 'ct-8' && page.sites.test.installed === 'ct-11', 'the status page shows both sites', page); back(); }
  const c = await club(s, 'coach@example.com', 'Club <b>"X"'), camp = await openCamp(c, { name: 'Camp <script>alert(1)</script>' });
  const pg = await fetch(s.url + '/c/' + camp.slug), t = await pg.text(); ok(t.includes('Camp &lt;script&gt;') && !t.includes('<script>alert') && !t.includes('__CAMP__'), 'camp names are made safe in the page', t.slice(0, 200));
  ok(/script-src 'self' 'sha256-b'/.test(pg.headers.get('content-security-policy')) && pg.headers.get('x-frame-options') === 'DENY', 'only our own scripts may run');
  const pp = await fetch(s.url + '/p/' + hex(20)); ok([pg, pp, await fetch(s.url + '/')].every(r => /no-transform/.test(r.headers.get('cache-control'))), 'nothing on the way may add scripts to a page'); ok(pp.headers.get('referrer-policy') === 'no-referrer' && /noindex/.test(pp.headers.get('x-robots-tag') || ''), 'private pages are not indexed or leaked to other sites');
  const adm = async pw => { const f = new FormData(); f.set('pw', pw); f.set('f', new File([app('ct-9')], 'app.json')); return (await fetch(s.url + '/admin', { method: 'POST', body: f, headers: { 'x-test-ip': '9.9.9.9' } })).text(); };
  ok(/Wrong/.test(await adm('no')) && /Installed/.test(await adm('pw')), 'manual install needs the password');
  { const r = await fetch(s.url + '/privacy'), x = r.headers.get('content-security-policy') || ''; ok(r.status === 200 && /text\/html/.test(r.headers.get('content-type')) && (await r.text()).includes('Privacy words') && /default-src 'none'/.test(x) && r.headers.get('x-frame-options') === 'DENY', 'the privacy page opens for anyone', r.status); }
  ok((await fetch(s.url + '/nothing')).status === 404 && (await call(s, 'GET', '/api/nothing'))._status === 404, 'unknown addresses are 404');
  await s.close();
});
console.log('\n' + (n - fails) + '/' + n + ' checks passed'); process.exit(fails ? 1 : 0);
