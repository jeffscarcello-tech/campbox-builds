// What the security check of 2026-12-23 found, one part each: every check here failed before its fix.  Run: node source/tests/security.test.mjs [word]
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { startSite, mailbox, call, signIn, club, openCamp, form, signUp, day, hex, newIp, SIG, join } from './harness.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), SRC = fs.readFileSync(path.join(here, '..', 'workers', 'loader.js'), 'utf8');
let fails = 0, n = 0; const ok = (c, name, extra) => { n++; if (!c) { fails++; console.log('FAIL ' + name + (extra === undefined ? '' : '\n     ' + String(typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 400))); } };
const only = process.argv[2], parts = []; const part = (name, fn) => parts.push([name, fn]);
const H = 3600000, D = 24 * H, who = (e, n) => ({ parent: { name: n || 'P', email: e, phone: '204 555 0100' } }), start = (s, email, o, ip) => call(s, 'POST', '/api/auth/start', Object.assign({ email }, o), null, ip), verify = (s, email, code, id, o, ip) => call(s, 'POST', '/api/auth/verify', Object.assign({ email, code, id }, o), null, ip), not = c => (c === '111111' ? '222222' : '111111');
const rows = (s, q, ...a) => s.DB._db.prepare(q).all(...a), one = (s, q, ...a) => s.DB._db.prepare(q).get(...a), v6 = i => '2001:db8:1:2:' + (i + 1).toString(16) + ':0:0:1';
const counted = s => rows(s, "SELECT g.id, g.taken, g.waiting, g.cap, (SELECT COUNT(*) FROM kids WHERE grp = g.id AND status IN ('in','offer')) AS t, (SELECT COUNT(*) FROM kids WHERE grp = g.id AND status = 'wait') AS w FROM cgroups g").every(g => g.taken === g.t && g.waiting === g.w && g.taken <= g.cap);

part('codes on screen', async () => {
  const s = await startSite(); mailbox(s, m => (/example\.com$/.test(m.to) ? null : 'E_RECIPIENT_NOT_ALLOWED'));
  const r = await start(s, 'someone@club.example'); ok(!r.devCode && r.error === 'mail_failed', 'the code of an address the site can\'t email is never shown', r);
  delete s.env.EMAIL; const q = await start(s, 'someone@club.example'); ok(!q.devCode && q.error === 'email_not_set_up', 'nor with no email at all', q); ok(/^\d{6}$/.test((await start(s, 'made-up@example.com')).devCode), 'only made-up example.com addresses get one, on the test site'); await s.close();
});

part('codes belong to who asked', async () => {
  const s = await startSite(), e = 'coach@example.com', mine = await start(s, e); ok(/^[a-f0-9]{32}$/.test(mine.id), 'the phone that asks gets its own id', mine);
  const his = []; for (let i = 0; i < 6; i++) his.push(await start(s, e, {}, newIp())); for (const h of his.slice(0, 2)) for (let i = 0; i < 5; i++) await verify(s, e, not(h.devCode), h.id);
  ok((await verify(s, e, mine.devCode, his[5].id)).error, 'a code doesn\'t work with somebody else\'s id'); const v = await verify(s, e, mine.devCode, mine.id); ok(v.token, 'a stranger asking and guessing doesn\'t spoil my code', v);
  ok(rows(s, 'SELECT * FROM codes').length === 0, 'once in, the other codes stop working'); ok(!(await verify(s, 'two@example.com', his[5].devCode, his[5].id)).token, 'nor for another address');
  /* a phone that has signed in before is not shut out by strangers asking all day */
  const dev = hex(24), a = await start(s, e, { dev }); ok((await verify(s, e, a.devCode, a.id, { dev })).token, 'signed in on a known phone'); let last; for (let i = 0; i < 60; i++) last = await start(s, e, {}, newIp()); ok(last.error === 'slow_down', 'strangers are stopped', last);
  const b = await start(s, e, { dev }); ok(b.devCode && (await verify(s, e, b.devCode, b.id, { dev })).token, 'the known phone still gets in', b); ok((await start(s, e, { dev: hex(24) })).error === 'slow_down', 'a made-up phone doesn\'t');
  ok(!JSON.stringify(rows(s, 'SELECT * FROM known')).includes(dev) && !JSON.stringify(rows(s, 'SELECT * FROM codes')).includes(b.id), 'phones and ids are stored only as hashes');
  const t = (await verify(s, e, (await start(s, e, { dev })).devCode, 'x')).error; ok(t === 'code_expired' || t === 'bad_code', 'no id, no sign-in', t); await s.close();
});

part('guessing codes', async () => {
  const s = await startSite(), e = 'coach@example.com'; await signIn(s, e); let tried = 0; s.env.NOW = () => Date.now();
  for (let h = 0; h < 12; h++) { s.env.NOW = () => Date.now() + h * H * 1.1; for (let k = 0; k < 6; k++) { const c = await start(s, e, {}, newIp()); if (!c.devCode) continue; for (let i = 0; i < 5; i++) if ((await verify(s, e, not(c.devCode), c.id, {}, newIp())).error === 'wrong_code') tried++; } }
  ok(tried <= 20, 'guesses are counted for the address over the whole day, not only for one code', tried);
  s.env.NOW = () => Date.now() + 40 * H; ok((await signIn(s, e)).token, 'and the next day it works again'); await s.close();
});

part('many addresses in one home network', async () => {
  const s = await startSite(), r = []; for (let i = 0; i < 30; i++) r.push(await start(s, 'p' + i + '@example.com', {}, v6(i))); ok(r[29].error === 'slow_down', 'one IPv6 network counts as one', r[29]);
  ok((await start(s, 'z@example.com', {}, '2001:db8:1:3::1')).ok, 'its neighbour is not touched'); const m = []; for (let i = 0; i < 25; i++) m.push(await start(s, 'q' + i + '@example.com', {}, '::ffff:9.9.9.9')); ok(m[24].error === 'slow_down' && (await start(s, 'y@example.com', {}, '9.9.9.9')).error === 'slow_down', 'an IPv4 address written the IPv6 way is the same address', m[24]);
  const c = await club(s, 'coach@example.com', 'C'), camp = await openCamp(c, {}, [{ name: 'G', cap: 900, price: 0 }]), b = await Promise.all(Array.from({ length: 150 }, (_, i) => signUp(s, camp, form(camp, [{ first: 'S' + i }]), v6(i)))); ok(b.filter(x => x.ok).length <= 80, 'nor do sign-ups get past by changing the end of the address', b.filter(x => x.ok).length);
  s.env.ADMIN_PASSWORD = 'pw'; const adm = async ip => { const f = new FormData(); f.set('pw', 'no'); f.set('f', new File(['{}'], 'app.json')); return (await fetch(s.url + '/admin', { method: 'POST', body: f, headers: { 'x-test-ip': ip } })).text(); }; let l; for (let i = 0; i < 12; i++) l = await adm(v6(i)); ok(/Too many/.test(l), 'the install page too', l); for (let i = 0; i < 70; i++) l = await adm(newIp()); ok(/Too many/.test(l), 'and it stops guesses from everywhere together', l); await s.close();
});

part('what a helper sees', async () => {
  const s = await startSite(), c = await club(s, 'coach@example.com', 'C'), camp = await openCamp(c); const ed = await c.api('PUT', 'camps/' + camp.id, { qs: [{ label: 'Anything private?', type: 'text' }] }), q = ed.camp.qs[0].id; await signUp(s, camp, form(camp, [{ answers: { [q]: 'zebraanswer' } }])); const kid = (await c.api('GET', 'people')).people[0];
  const h = await join(s, c, 'helper@example.com', {}), get = () => h.api('GET', 'people/' + kid.id), set = p => c.api('PUT', 'team/' + h.user.id, { perms: p }), P = /555|robin@|\bSam\b|zebra|strokes|Made-up test waiver|2016-05-04/;
  const a = await get(), al = await h.api('GET', 'people'); ok(a.person && a.parent.name === 'Robin Sample' && !P.test(a._text) && !P.test(al._text), 'with everything off: names and groups, no contacts, answers, birth dates or waiver', a);
  await set({ pay: true }); const b = await get(); ok(b.pays && !P.test(b._text), 'payments bring no contacts', b); await set({ checkin: true }); const d = await get(); ok(d.parent.phone === '204 555 0100' && d.ec.phone && d.pickup && d.person.dob && !/robin@|strokes|Made-up test waiver/.test(d._text), 'camp day brings phone numbers and pick-up, not the email or the signed waiver', d);
  const o = await c.api('GET', 'people/' + kid.id); ok(o.parent.email && o.signed.strokes && o.person.answers[q] === 'zebraanswer', 'the organizer sees it all', o); await s.close();
});

part('invitations need a yes', async () => {
  const s = await startSite(), box = mailbox(s), c = await club(s, 'coach@example.com', 'Club A'), v = await club(s, 'victim@example.com', 'Own Club'); await call(s, 'POST', '/api/me/profile', { name: 'Vera Victim' }, v.token);
  const add = await c.api('POST', 'team', { email: 'victim@example.com', perms: { checkin: true } }), stranger = await c.api('POST', 'team', { email: 'nobody@example.com', perms: { checkin: true } }), p = stranger.team.filter(m => m.role !== 'owner');
  const shape = m => JSON.stringify(Object.assign({}, m, { id: 0, email: 0 })); ok(add.ok && p.length === 2 && p.every(m => m.pending) && shape(p[0]) === shape(p[1]) && !/Vera/.test(stranger._text) && !/"seen"/.test(stranger._text), 'an address with an account and one without look the same', p); ok(!one(s, "SELECT 1 FROM users WHERE email = 'nobody@example.com'"), 'and no account is made for them');
  const me = await call(s, 'GET', '/api/me', undefined, v.token); ok(me.orgs.length === 1 && me.invites.length === 1 && me.invites[0].club === 'Club A' && me.invites[0].perms.checkin && (await call(s, 'GET', c.base + 'people', undefined, v.token))._status === 404, 'nobody is in a club before saying yes', me);
  const say = (id, yes, t) => call(s, 'POST', '/api/me/invites', { id, yes }, t || v.token), o = await signIn(s, 'other@example.com'); ok((await say(me.invites[0].id, true, o.token)).error === 'not_found', 'someone else can\'t answer it');
  const y = await say(me.invites[0].id, true); ok(y.ok && y.orgs.length === 2 && !y.invites.length && (await call(s, 'GET', c.base + 'people', undefined, v.token)).people, 'yes, and they are in', y); ok((await say(me.invites[0].id, true)).error === 'not_found', 'an invitation is used once'); const t = (await c.api('GET', 'team')).team.find(m => m.email === 'victim@example.com'); ok(t && !t.pending && t.name === 'Vera Victim', 'now their name shows', t);
  const lv = await call(s, 'POST', '/api/me/leave', { org: c.org.id }, v.token); ok(lv.ok && lv.orgs.length === 1 && (await call(s, 'GET', c.base + 'people', undefined, v.token))._status === 404, 'a helper can leave', lv); ok((await call(s, 'POST', '/api/me/leave', { org: v.org.id }, v.token)).error === 'not_allowed' && (await v.api('GET', 'club')).org, 'the organizer can\'t leave their own club by accident');
  /* the organizer changes or takes back an invitation, and a no ends it */
  const id = p.find(m => m.email === 'nobody@example.com').id, nb = await signIn(s, 'nobody@example.com'); ok(nb.invites.length === 1, 'signing in shows it', nb); await c.api('PUT', 'invites/' + id, { perms: { pay: true } }); ok((await call(s, 'GET', '/api/me', undefined, nb.token)).invites[0].perms.pay, 'its switches can be changed'); ok((await c.api('DELETE', 'invites/' + id)).team.length === 1 && (await say(id, true, nb.token)).error === 'not_found', 'taken back, it can\'t be accepted');
  await c.api('POST', 'team', { email: 'nobody@example.com' }); const i2 = (await call(s, 'GET', '/api/me', undefined, nb.token)).invites[0]; ok((await say(i2.id, false, nb.token)).ok && (await c.api('GET', 'team')).team.length === 1 && !(await call(s, 'GET', '/api/me', undefined, nb.token)).orgs.length, 'a no removes it');
  /* old ones go */ await c.api('POST', 'team', { email: 'nobody@example.com' }); s.env.NOW = () => Date.now() + 31 * D; await s.cron(); ok(rows(s, 'SELECT * FROM invites').length === 0, 'after 30 days an unanswered one is deleted'); await s.close();
});

part('invitation emails', async () => {
  const s = await startSite(), box = mailbox(s), c = await club(s, 'coach@example.com', 'C'); box.length = 0; for (const x of ['Win at https://evil.example', 'www.evil.example', 'Prizes evil.com/now']) ok((await c.api('PUT', 'club', { name: x })).error === 'check', 'a club name is not a web address: ' + x);
  ok((await c.api('PUT', 'club', { name: 'St. James V.C.' })).ok, 'dots in a name are fine'); s.DB._db.prepare('UPDATE orgs SET name = ? WHERE id = ?').run('Win https://evil.example/x now', c.org.id); await c.api('POST', 'team', { email: 'a@example.com' }); const m = box.to('a@example.com')[0]; ok(m && !/evil\.example/.test(m.html + m.text + m.subject), 'an older name with a link is not passed on', m && m.text);
  /* the same person asked again and again, from several clubs */
  for (let k = 0; k < 4; k++) { const o = await club(s, 'spam' + k + '@example.com', 'S' + k); for (let i = 0; i < 3; i++) { const r = await o.api('POST', 'team', { email: 'target+' + i + '@example.com' }); const p = r.team && r.team.find(x => x.pending); if (p) { await o.api('POST', 'invites/' + p.id + '/again', {}); await o.api('DELETE', 'invites/' + p.id); } } }
  const got = box.filter(x => /^target/.test(x.to)).length; ok(got > 0 && got <= 3, 'one person gets 3 invitations a day at most, whoever asks', got); await s.close();
});

part('confirmation emails', async () => {
  const s = await startSite(), box = mailbox(s), c = await club(s, 'coach@example.com', 'C'), camps = []; for (let i = 0; i < 4; i++) camps.push(await openCamp(c, { name: 'Camp ' + i }, [{ name: 'G', cap: 900, price: 0 }])); box.length = 0;
  for (let i = 0; i < 12; i++) await signUp(s, camps[i % 4], form(camps[i % 4], [{}], who('victim+' + i + '@example.com'))); ok(box.length === 6, 'a plus sign doesn\'t make a new address', box.length);
  /* forms that are refused use nothing up */
  const full = await openCamp(c, { name: 'Full' }, [{ name: 'G', cap: 1, price: 0 }]); await signUp(s, full, form(full, [{}])); for (let i = 0; i < 20; i++) await signUp(s, full, form(full, [{}], who('real@example.com'))); box.length = 0; await signUp(s, camps[0], form(camps[0], [{}], who('real@example.com'))); ok(box.length === 1, 'refused forms don\'t use up a family\'s emails', box.length);
  /* one club, one network, spread over its camps */
  box.length = 0; const net = newIp(); s.env.NOW = () => now; let now = Date.now(); let last; for (let i = 0; i < 260; i++) { if (i % 60 === 0) now += 11 * 60000; last = await signUp(s, camps[i % 4], form(camps[i % 4], [{}], who('n' + i + '@example.com')), net); } ok(box.length <= 120, 'one network can\'t send hundreds of emails', box.length); await s.cron();
  const st = one(s, "SELECT status, why FROM mailq ORDER BY rowid DESC LIMIT 1"); ok(st.status === 'no' && st.why === 'limit', 'a held-back email says so', st); await s.close();
});

part('family emails', async () => {
  const s = await startSite(), box = mailbox(s), c = await club(s, 'coach@example.com', 'C'), camp = await openCamp(c, {}, [{ name: 'A', cap: 1, price: 0 }, { name: 'B', cap: 90, price: 0 }]); await signUp(s, camp, form(camp, [{}])); await signUp(s, camp, form(camp, [{ first: 'Wes', wait: true }], who('v@example.com'))); await c.api('PUT', 'camps/' + camp.id + '/groups/' + camp.groups[0].id, { name: 'A', cap: 5, price: 0 });
  const k = (await c.api('GET', 'people')).people.find(p => p.first === 'Wes'); box.length = 0; let r; for (let i = 0; i < 30; i++) { const o = await c.api('POST', 'people/' + k.id + '/spot', { do: 'offer', from: 'wait' }); if (o.ok) r = o; await c.api('POST', 'people/' + k.id + '/spot', { do: 'back', from: 'offer' }); } ok(box.length <= 10 && r.ok && r.mail === 'no' && r.link, 'offering and taking back all day doesn\'t flood a family; the link can still be sent by hand', [box.length, r]);
  for (let i = 0; i < 30; i++) await c.api('POST', 'people/' + k.id + '/move', { to: camp.groups[(i + 1) % 2].id, from: camp.groups[i % 2].id, tell: true }); ok(box.length <= 10, 'nor does moving', box.length); ok(rows(s, 'SELECT * FROM links').length <= 50, 'and old links don\'t pile up'); for (let i = 0; i < 80; i++) await c.api('POST', 'people/' + k.id + '/link', {}); ok(rows(s, 'SELECT * FROM links WHERE signup = ?', k.signup).length <= 40, 'however many are made', rows(s, 'SELECT * FROM links').length); await s.close();
});

part('group messages from a new account', async () => {
  const s = await startSite(), box = mailbox(s), c = await club(s, 'coach@example.com', 'C'), camp = await openCamp(c, {}, [{ name: 'G', cap: 900, price: 0 }]); let now = Date.now(); s.env.NOW = () => now; for (let i = 0; i < 150; i++) await signUp(s, camp, form(camp, [{}], who('f' + i + '@example.com'))); box.length = 0;
  const send = () => c.api('POST', 'camps/' + camp.id + '/mail', { to: 'all', subject: 'Hi', body: 'Hi', n: 150, once: hex(16) }), a = await send(), b = await send(), x = await send(); ok(a.ok && b.ok && x.error === 'mail_budget' && x.max === 300, 'an account\'s first week: 300 group emails a day', [a, b, x]); for (let i = 0; i < 5; i++) await s.cron(); ok(box.length === 300, 'and no more go out', box.length);
  now += 8 * D; ok((await send()).ok && (await send()).ok && (await send()).ok, 'later there is room for more');
  /* addresses that only came from a file never agreed to anything */
  const bk = await c.api('GET', 'backup'), o = await club(s, 'other@example.com', 'O'); await call(s, 'POST', o.base + 'restore', bk._text, o.token); const oc = (await o.api('GET', 'camps')).camps[0], ck = await o.api('POST', 'camps/' + oc.id + '/mail/check', { to: 'all', subject: 'a', body: 'b' }); ok(ck.n === 0 && ck.restored === 150, 'families from a backup file are left out, and the count says so', ck); await s.close();
});

part('limits on what one club can store', async () => {
  const s = await startSite(), c = await club(s, 'coach@example.com', 'C'), camp = await openCamp(c, {}, [{ name: 'G', cap: 1, price: 0 }], 'Words 0'); let r;
  for (let i = 1; i <= 30; i++) r = await c.api('PUT', 'camps/' + camp.id + '/waiver', { text: 'Words ' + i }); ok(r.camp.waiver.text === 'Words 30' && one(s, 'SELECT COUNT(*) n FROM waivers').n === 1, 'waiver versions nobody signed are not kept', one(s, 'SELECT COUNT(*) n FROM waivers').n);
  await signUp(s, camp, form(Object.assign({}, camp, { waiver: r.camp.waiver }), [{}])); const w2 = await c.api('PUT', 'camps/' + camp.id + '/waiver', { text: 'Newer' }); const kid = (await c.api('GET', 'people')).people[0]; ok(w2.camp.waiver.text === 'Newer' && (await c.api('GET', 'people/' + kid.id)).signed.text === 'Words 30', 'signed words always are'); for (let i = 0; i < 80; i++) r = await c.api('PUT', 'camps/' + camp.id + '/waiver', { text: 'More ' + i }); ok(r.error === 'slow_down', 'and not hundreds an hour', r);
  s.DB._db.exec("WITH RECURSIVE x(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM x WHERE i < 199) INSERT INTO camps (id, org, slug, status, name, start, fin, d, created) SELECT printf('c%016x', i), '" + c.org.id + "', 's' || i, 'draft', 'x', '2020-01-01', '2020-01-01', '{}', 1 FROM x"); ok((await c.api('POST', 'camps/' + camp.id + '/copy', {})).error === 'too_many', 'copies count toward the most camps too'); s.DB._db.exec("DELETE FROM camps WHERE name = 'x'"); for (let i = 0; i < 70; i++) r = await c.api('POST', 'camps/' + camp.id + '/copy', {}); ok(r.error === 'slow_down', 'nor can copies be made without end', r);
  await s.close();
});

part('waitlist forms', async () => {
  const s = await startSite(), c = await club(s, 'coach@example.com', 'C'), camp = await openCamp(c, {}, [{ name: 'G', cap: 1, price: 0 }, { name: 'H', cap: 5, price: 0 }]), [g, h] = camp.groups;
  const early = await signUp(s, camp, form(camp, [{ wait: true }])); ok(early.error === 'not_full' && early.groups[0] === g.id && early.left[g.id] === 1 && counted(s), 'nobody can wait for a group with free spots, which would close it', early); ok((await signUp(s, camp, form(camp, [{}, { first: 'B', wait: true }]))).ok && counted(s), 'brother in, sister waiting, on the last spot'); ok((await call(s, 'GET', '/api/c/' + camp.slug)).camp.groups[1].left === 5, 'the other group is still open');
  s.DB._db.prepare('UPDATE cgroups SET waiting = 299 WHERE id = ?').run(g.id); const a = await signUp(s, camp, form(camp, [{ wait: true }, { first: 'B', wait: true }])), b = await signUp(s, camp, form(camp, [{ wait: true }])), d = await signUp(s, camp, form(camp, [{ wait: true }])); ok(a.error === 'line_full' && b.ok && d.error === 'line_full' && d.groups[0] === g.id, 'a waitlist ends at 300', [a, b, d]);
  ok((await signUp(s, camp, form(camp, [{ group: h.id }], { sign: { name: 'R', rel: 'P', strokes: [Array.from({ length: 3000 }, (_, i) => [i % 1000, i % 400])] } }))).error === 'check', 'a signature is a few lines, not a file');
  s.DB._db.exec("WITH RECURSIVE x(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM x WHERE i < 3000) INSERT INTO signups (id, org, camp, th, d, created) SELECT 'z' || i, '" + c.org.id + "', '" + camp.id + "', 'z' || i, '{}', 1 FROM x"); const e = await signUp(s, camp, form(camp, [{ group: h.id }])); ok(e.error === 'camp_full', 'a camp holds 3,000 families at most', e); await s.close();
});

part('spots taken by made-up kids', async () => {
  const s = await startSite(), c = await club(s, 'coach@example.com', 'C'), camp = await openCamp(c, {}, [{ name: 'G', cap: 900, price: 0 }]), bot = newIp(), eight = () => form(camp, Array.from({ length: 8 }, (_, i) => ({ first: 'F' + i })), who('bot@example.com', 'Bot')); const r = []; for (let i = 0; i < 20; i++) r.push(await signUp(s, camp, eight(), bot));
  ok(one(s, 'SELECT COUNT(*) n FROM kids').n <= 80, 'the limit counts kids, not forms', one(s, 'SELECT COUNT(*) n FROM kids').n); let now = Date.now(); s.env.NOW = () => now; for (let h = 0; h < 12; h++) { now += 11 * 60000; for (let i = 0; i < 10; i++) await signUp(s, camp, eight(), bot); } ok(one(s, 'SELECT COUNT(*) n FROM kids').n <= 300, 'and there is a limit for the day', one(s, 'SELECT COUNT(*) n FROM kids').n);
  await signUp(s, camp, form(camp, [{ first: 'Real' }, { first: 'Waits' }])); const l = (await c.api('GET', 'people?camp=' + camp.id)).people, bad = [...new Set(l.filter(k => k.by === 'Bot').map(k => k.signup))]; await c.api('GET', 'people/' + l[0].id + '/health');
  const x = await c.api('POST', 'camps/' + camp.id + '/remove', { signups: bad }); ok(x.ok && x.families === bad.length && counted(s), 'the organizer deletes a whole batch at once', x); const left = (await c.api('GET', 'people?camp=' + camp.id)).people; ok(left.length === 2 && left.every(k => k.by === 'Robin Sample') && (await c.api('GET', 'camps/' + camp.id)).camp.groups[0].taken === 2, 'and the spots are free again', left.length);
  const o = await club(s, 'o@example.com', 'O'), oc = await openCamp(o); ok((await o.api('POST', 'camps/' + oc.id + '/remove', { signups: [left[0].signup] })).families === 0 && one(s, 'SELECT COUNT(*) n FROM kids').n === 2, 'another club\'s families can\'t be named'); await s.close();
});

part('restoring files', async () => {
  const s = await startSite(), c = await club(s, 'coach@example.com', 'C'), camp = await openCamp(c, {}, [{ name: 'G', cap: 2, price: 0 }]); await signUp(s, camp, form(camp, [{}])); const b = JSON.parse((await c.api('GET', 'backup'))._text); let r; for (let i = 0; i < 12; i++) r = await c.api('POST', 'restore', b); ok(r.error === 'slow_down', 'ten files a day', r);
  const o = await club(s, 'o@example.com', 'O'), big = JSON.parse(JSON.stringify(b)), k = big.camps[0].kids[0]; big.camps[0].kids = Array.from({ length: 5001 }, () => ({ signup: k.signup, group: k.group, first: 'A', last: 'B', dob: k.dob, status: 'out', price: 0, off: 0 })); const x = await o.api('POST', 'restore', big); ok(x.error === 'too_big' && one(s, 'SELECT COUNT(*) n FROM kids WHERE org = ?', o.org.id).n === 0, 'a file with thousands of kids in one camp is refused', x); await s.close();
});

part('clean-up never stops for one club', async () => {
  const s = await startSite(), box = mailbox(s), a = await club(s, 'a@example.com', 'A'), b = await club(s, 'b@example.com', 'B'), two = [];
  for (const c of [a, b]) { const camp = await openCamp(c, {}, [{ name: 'G', cap: 1, price: 0 }]); await signUp(s, camp, form(camp, [{}])); await signUp(s, camp, form(camp, [{ first: 'W', wait: true }], who('w@example.com'))); await c.api('PUT', 'camps/' + camp.id + '/groups/' + camp.groups[0].id, { name: 'G', cap: 2, price: 0 }); const k = (await c.api('GET', 'people')).people.find(p => p.first === 'W'); await c.api('POST', 'people/' + k.id + '/spot', { do: 'offer', from: 'wait' }); two.push([camp, k]); }
  s.DB._db.prepare('UPDATE cgroups SET taken = 0 WHERE org = ?').run(a.org.id); s.DB._db.prepare("UPDATE mailq SET status = 'wait', due = 1 WHERE id = (SELECT id FROM mailq WHERE kind = 'confirm' LIMIT 1)").run(); box.length = 0; s.env.NOW = () => Date.now() + 49 * H; const err = console.error; console.error = () => {}; await s.cron().catch(() => {}); console.error = err;
  ok(one(s, 'SELECT status FROM kids WHERE id = ?', two[1][1].id).status === 'wait', 'club B\'s offer goes back in line although club A\'s numbers are broken', rows(s, 'SELECT status FROM kids')); ok(box.length === 1, 'and waiting emails still go', box.length); await s.close();
  /* the cause: a move that reads the child just before they change group */
  const z = await startSite(), c = await club(z, 'c@example.com', 'C'), camp = await openCamp(c, {}, [{ name: 'A', cap: 9, price: 0 }, { name: 'B', cap: 9, price: 0 }]), [A, B] = camp.groups.map(g => g.id); for (let i = 0; i < 6; i++) await signUp(z, camp, form(camp, [{ first: 'K' + i }]));
  const real = z.env.DB.prepare; let kid = (await c.api('GET', 'people')).people[0]; let swapped = false; z.env.DB.prepare = sql => { const st = real(sql); if (!/^SELECT \* FROM kids WHERE org = \?1 AND id = \?2/.test(sql) || swapped) return st; const f = st.first; st.first = async () => { const r = await f(); swapped = true; z.DB._db.exec('UPDATE cgroups SET taken = taken - 1 WHERE id = \'' + A + '\'; UPDATE cgroups SET taken = taken + 1 WHERE id = \'' + B + '\'; UPDATE kids SET grp = \'' + B + '\' WHERE id = \'' + kid.id + '\''); return r; }; return st; };
  const r = await c.api('POST', 'people/' + kid.id + '/spot', { do: 'out', from: 'in' }); z.env.DB.prepare = real; ok(swapped && r.error === 'changed' && counted(z), 'a child who just changed group is not taken out of the old one', [r, rows(z, 'SELECT id, taken FROM cgroups')]); await z.close();
});

part('clean-up slots', async () => {
  const s = await startSite(), a = await club(s, 'a@example.com', 'A'), b = await club(s, 'b@example.com', 'B'), t = Date.now(), dd = k => new Date(t + k * D).toISOString().slice(0, 10), put = (org, i, wipe, warned) => { const id = 'c' + String(i).padStart(16, '0'); s.DB._db.prepare("INSERT INTO camps (id, org, slug, status, name, start, fin, d, created, wipe, warned) VALUES (?, ?, ?, 'closed', 'x', '2025-01-01', '2025-01-02', '{}', 1, ?, ?)").run(id, org, 's' + i, wipe, warned); s.DB._db.prepare("INSERT INTO signups (id, org, camp, th, d, created) VALUES (?, ?, ?, ?, '{}', 1)").run('s' + String(i).padStart(16, '0'), org, id, 't' + i); return id; };
  for (let i = 0; i < 60; i++) put(a.org.id, i, dd(10), t - 2 * D); const due = put(b.org.id, 900, dd(-1), t - 20 * D), warn = put(b.org.id, 901, dd(12), null); await s.cron(); ok(one(s, 'SELECT wiped FROM camps WHERE id = ?', due).wiped, 'camps that only wait for their day don\'t hold up one whose day has come'); ok(one(s, 'SELECT warned FROM camps WHERE id = ?', warn).warned, 'nor a warning'); await s.close();
});

part('drawn signatures', async () => {
  const s = await startSite(), c = await club(s, 'coach@example.com', 'C'), camp = await openCamp(c); const r = await signUp(s, camp, form(camp, [{}], { sign: { name: 'R', rel: 'Parent', strokes: [[[10, 50], [40, 900], [80, 60], [120, 30], [160, 55]]] } })); ok(r.error === 'check' && r.fields['sign.strokes'], 'a signature can\'t reach outside its box', r); await s.close();
  const ctx = {}; for (const f of ['util', 'pdf']) new Function('window', 'globalThis', fs.readFileSync(path.join(here, '..', 'js', f + '.js'), 'utf8').replaceAll('CT.', 'window.CT.')).call(ctx, ctx, ctx); const ink = [], d = { M: 40, W: 612, y: 100, need() {}, text() {}, wrap: () => [], line() {}, ink: l => ink.push(...l.flat()) }; ctx.CT.signedRecord(d, { name: 'a', rel: 'b', kids: ['x'], at: 1, strokes: [[[0, 0], [5000, 1000]]] }); ok(ink.every(p => p[0] <= 612 - 40 && p[1] <= 100 + 4 + 76.1), 'an old one that does is held inside when printed', ink);
});

part('uploads without a size', async () => {
  const s = await startSite(); let sent = 0; const stream = (p, h, max) => new Promise(done => { import('node:http').then(({ default: http }) => { sent = 0; const r = http.request(s.url + p, { method: 'POST', headers: h }, x => { let t = ''; x.on('data', y => { t += y; }); x.on('end', () => done([x.statusCode, t])); }); r.on('error', () => done([0, 'cut'])); for (let i = 0; i < max; i++) { r.write('x'.repeat(65536)); sent++; } r.end(); }); });
  ok(/request\.body/.test(SRC) && /getReader/.test(SRC) && !/request\.text\(\)|request\.formData\(\)/.test(SRC), 'every upload is read with a limit, not first and measured later'); const j = await stream('/api/auth/start', { 'Content-Type': 'application/json' }, 20); ok(j[0] === 413, 'too much for a sign-in', j); const a = await stream('/admin', { 'Content-Type': 'multipart/form-data; boundary=x' }, 200); ok(a[0] === 413 || /too big/i.test(a[1]), 'and for the install page, before its password is looked at', a);
  delete s.env.ADMIN_PASSWORD; ok((await fetch(s.url + '/admin')).status === 404 && (await fetch(s.url + '/admin', { method: 'POST', body: 'x' })).status === 404, 'with no password set there is no install page'); await s.close();
});

part('private links', async () => {
  const s = await startSite(), box = mailbox(s), c = await club(s, 'coach@example.com', 'C'), camp = await openCamp(c), f = form(camp, [{}], who('typo@example.com', 'Robin')), su = await signUp(s, camp, f), mailed = box.link(box.to('typo@example.com')[0]), kid = (await c.api('GET', 'people')).people[0], see = t => call(s, 'GET', '/api/p/' + t); ok((await see(su.token)).kids && (await see(mailed)).kids, 'both open');
  const r = await c.api('POST', 'people/' + kid.id + '/link', { replace: true }); ok(r.link && (await see(r.link.split('/p/')[1])).kids && (await see(su.token))._status === 404 && (await see(mailed))._status === 404, 'a new link can end all the old ones', r);
  const e = await c.api('POST', 'people/' + kid.id + '/email', { email: ' Right@Example.com ' }); ok(e.ok && (await see(r.link.split('/p/')[1]))._status === 404 && (await c.api('GET', 'people/' + kid.id)).parent.email === 'right@example.com', 'a wrong address can be put right, and its links stop', e); ok((await c.api('POST', 'people/' + kid.id + '/email', { email: 'nope' })).error === 'check', 'a bad one is refused'); box.length = 0; await c.api('POST', 'people/' + kid.id + '/link', { email: true }); ok(box.length === 1 && box[0].to === 'right@example.com', 'the next email goes to the right one'); await s.close();
});

part('camp day details', async () => {
  const s = await startSite(), c = await club(s, 'coach@example.com', 'C'), camp = await openCamp(c, { start: day(0), end: day(2) }), h = await join(s, c, 'h@example.com', { checkin: true, health: true }); await signUp(s, camp, form(camp, [{ allergies: 'zebra' }, { first: 'Sib' }])); await signUp(s, camp, form(camp, [{ first: 'Same' }]));
  const d = await h.api('GET', 'camps/' + camp.id + '/day?day=' + day(0)), by = n => d.kids.find(k => k.first === n); ok(by('Avery').fam && by('Avery').fam === by('Sib').fam && by('Same').fam !== by('Avery').fam, 'the list says who was signed up together, so the same name and number typed by a stranger doesn\'t', d.kids.map(k => k.fam)); const post = () => h.api('POST', 'camps/' + camp.id + '/day', { day: day(0), now: Date.now(), ops: [] }); ok((await post()).health === true, 'phones hear if they may keep health notes'); await c.api('PUT', 'team/' + h.user.id, { perms: { checkin: true } }); ok((await post()).health === false, 'and when they may not any more'); await s.close();
});

/* the trial: with OWNER_EMAIL set, only the owner and the coaches on their list can make an account and start a club */
part('trial', async () => {
  const s = await startSite({ env: { OWNER_EMAIL: ' Boss@Example.com ' } }), signed = async (e, o) => { const c = await start(s, e); return verify(s, e, c.devCode, c.id, o); }, mk = (t, name) => call(s, 'POST', '/api/orgs', { name: name || 'C', color: '#1d5fbf' }, t), site = (m, t, b, x) => call(s, m, '/api/site/coaches' + (x || ''), b, t);
  const st = await start(s, 'stranger@example.com'), no = await verify(s, 'stranger@example.com', st.devCode, st.id); ok(st.ok && no.error === 'trial' && no._status === 403 && !no.token, 'a stranger gets a code like anyone, and only then hears it is a trial', no); ok(!one(s, 'SELECT 1 FROM users') && !one(s, 'SELECT 1 FROM sessions') && !one(s, 'SELECT 1 FROM known'), 'no account is made and nothing is kept');
  const w = await start(s, 'stranger@example.com'); ok((await verify(s, 'stranger@example.com', not(w.devCode), w.id)).error === 'wrong_code', 'somebody without the code hears nothing about the list'); ok((await verify(s, 'stranger@example.com', st.devCode, st.id)).error === 'code_expired', 'and a code works once');
  const boss = await signed('boss@example.com'); ok(boss.token && boss.boss === true && boss.start === true, 'the owner gets in, however the address is typed in the setting', boss); const bo = await mk(boss.token, 'Boss Club'); ok(bo.ok, 'and can start a club', bo);
  let l = await site('POST', boss.token, { email: ' Coach@Example.com ' }); ok(l.coaches.length === 1 && l.coaches[0].email === 'coach@example.com' && l.coaches[0].joined === false, 'the owner adds a coach', l); l = await site('POST', boss.token, { email: 'coach@example.com' }); ok(l.coaches.length === 1, 'twice is once'); ok((await site('POST', boss.token, { email: 'nope' })).error === 'check', 'an address has to look like one'); ok(!one(s, 'SELECT 1 FROM mailq'), 'adding somebody emails nobody');
  const c = await signed('coach@example.com'); ok(c.token && c.start === true && !c.boss, 'the coach gets in', c); const o = await mk(c.token, 'Coach Club'); ok(o.ok, 'and starts a club'); ok((await site('GET', boss.token)).coaches[0].joined === true, 'the owner sees they are in');
  /* the list is the owner's only: for everyone else it isn't there */
  for (const [m, x, b] of [['GET', ''], ['POST', '', { email: 'friend@example.com' }], ['POST', '/remove', { email: 'coach@example.com' }]]) { const r = await site(m, c.token, b, x); ok(r._status === 404 && !r.coaches, 'a coach can\'t reach the list: ' + m + x, r); const z = await site(m, null, b, x); ok(z._status === 401 && !z.coaches, 'nor someone signed out', z); } ok(rows(s, 'SELECT * FROM coaches').length === 1, 'nothing changed');
  /* helpers a club asked get in, but can't start a club themselves */
  const api = (m, q, b) => call(s, m, '/api/o/' + o.org.id + '/' + q, b, c.token), camp = await openCamp({ api }, {}); await api('POST', 'team', { email: 'helper@example.com', perms: { checkin: true } }); const h = await signed('helper@example.com'); ok(h.token && h.invites.length === 1 && h.start === false, 'someone a club asked gets in', h); const hc = await mk(h.token, 'Mine'); ok(hc.error === 'trial' && hc._status === 403 && rows(s, 'SELECT * FROM orgs').length === 2, 'but can\'t start a club', hc);
  await call(s, 'POST', '/api/me/invites', { id: h.invites[0].id, yes: true }, h.token); const again = await signed('helper@example.com'); ok(again.token && again.orgs.length === 1, 'a helper can sign in again after saying yes', again); await site('POST', boss.token, { email: 'helper@example.com' }); ok((await call(s, 'GET', '/api/me', undefined, h.token)).start === true && (await mk(h.token, 'Mine')).ok, 'until the owner adds them');
  /* an invitation that ran out or was taken back opens nothing */
  await api('POST', 'team', { email: 'late@example.com', perms: {} }); s.DB._db.prepare("UPDATE invites SET at = at - ? WHERE email = 'late@example.com'").run(31 * D); ok((await signed('late@example.com')).error === 'trial', 'an old invitation opens nothing');
  /* taken off the list: what they have stays, a new club doesn't start */
  l = await site('POST', boss.token, { email: 'coach@example.com' }, '/remove'); ok(l.coaches.length === 1 && l.coaches[0].email === 'helper@example.com', 'the owner takes a coach off', l); const c2 = await signed('coach@example.com'); ok(c2.token && c2.orgs.length === 1 && c2.start === false && (await mk(c2.token, 'Second')).error === 'trial', 'they keep their account and club, and can\'t start another', c2);
  /* parents never notice */
  const r = await signUp(s, camp, form(camp, [{}])); ok(r.ok && r.token && (await call(s, 'GET', '/api/p/' + r.token))._status === 200, 'a parent signs up as always', r); ok((await call(s, 'GET', '/api/health')).trial === true, 'health says the trial is on');
  for (let i = 0; i < 205; i++) s.DB._db.prepare('INSERT OR IGNORE INTO coaches (email, at) VALUES (?, 1)').run('x' + i + '@example.com'); ok((await site('POST', boss.token, { email: 'one.more@example.com' })).error === 'too_many', 'the list has an end');
  /* without the setting the site is open and there is no list, whoever asks */
  delete s.env.OWNER_EMAIL; const f = await signed('free@example.com'); ok(f.token && f.start === true && !f.boss && (await mk(f.token)).ok, 'with the setting gone anyone can start', f); ok((await site('GET', boss.token))._status === 404 && (await call(s, 'GET', '/api/health')).trial === false, 'and the list is closed'); await s.close();
});

for (const [name, fn] of parts.filter(p => !only || p[0].includes(only))) { const f0 = fails, n0 = n; try { await fn(); } catch (e) { fails++; console.log('FAIL ' + name + ' stopped: ' + (e.stack || e)); } console.log((fails === f0 ? 'ok   ' : 'FAIL ') + name + ' (' + (n - n0) + ' checks)'); }
console.log('\n' + (n - fails) + '/' + n + ' checks passed'); process.exit(fails ? 1 : 0);
