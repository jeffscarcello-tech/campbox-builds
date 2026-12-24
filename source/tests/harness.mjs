// Test harness, adapted from CrankPulse tests/harness.mjs (read only original).
// Runs the REAL loader.js and updater.js against node:sqlite standing in for D1.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http';
import { fileURLToPath } from 'node:url'; import C from 'node:crypto';
const here = path.dirname(fileURLToPath(import.meta.url));
const wdir = path.join(here, '..', 'workers');
export function makeD1() {
  const db = new DatabaseSync(':memory:');
  const log = [];
  /* D1 refuses more than 100 values in one statement and strings over 2 MB; the stand-in does too */
  const check = args => { if (args.length > 100) throw new Error('D1_ERROR: too many SQL variables'); args.forEach(a => { if (a === undefined) throw new Error('D1_TYPE_ERROR: undefined'); if (typeof a === 'boolean') throw new Error('test: bind 0 or 1, not a boolean'); if (typeof a === 'string' && a.length > 2000000) throw new Error('D1_ERROR: string or blob too big'); }); return args; };
  const stmt = sql => { let args = []; const o = {
    bind(...a) { args = check(a); return o; },
    async first() { log.push(sql); return db.prepare(sql).get(...args) ?? null; },
    async all() { log.push(sql); return { results: db.prepare(sql).all(...args) }; },
    async run() { log.push(sql); const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: Number(r.changes) } }; },
    _run() { log.push(sql); const p = db.prepare(sql); if (/^\s*SELECT|RETURNING/i.test(sql)) return { results: p.all(...args), meta: { changes: 0 } }; const r = p.run(...args); return { results: [], meta: { changes: Number(r.changes) } }; } }; return o; };
  /* D1 runs a batch as one transaction: if any statement fails, none of it is saved */
  return { prepare: stmt, batch: async list => { await null; db.exec('BEGIN'); try { const out = list.map(s => s._run()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; } }, _db: db, _log: log };
}
export async function load(name) { const src = fs.readFileSync(path.join(wdir, name), 'utf8'); return (await import('data:text/javascript;base64,' + Buffer.from(src + '\n//' + Math.random()).toString('base64'))).default; }
/* fake GitHub for the updater: serves files from a map */
export function fakeGithub(files) {
  const real = globalThis.fetch;
  globalThis.fetch = async (u, o) => {
    const m = /^https:\/\/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/[^/]+\/(.+?)\?/.exec(String(u));
    if (m) { const f = files[m[1]]; return f == null ? new Response('no', { status: 404 }) : new Response(f); }
    return real(u, o);
  };
  return () => { globalThis.fetch = real; };
}
/* a stand-in for Cloudflare's bot check (Turnstile). answer(pass, asked) gives what Cloudflare would say, or throws when it is down. A pass works once, like the real one */
export function botCheck(site, answer) {
  const real = globalThis.fetch, asked = [], used = new Set(); site.env.TURNSTILE_SITEKEY = 'test-site-key'; site.env.TURNSTILE_SECRET = 'test-secret';
  globalThis.fetch = async (u, o) => {
    if (String(u) !== 'https://challenges.cloudflare.com/turnstile/v0/siteverify') return real(u, o);
    const q = Object.fromEntries(new URLSearchParams(String(o.body))); asked.push(q); const a = answer ? await answer(q.response, asked) : null; if (a) return new Response(typeof a === 'string' ? a : JSON.stringify(a), { status: typeof a === 'string' ? 500 : 200 });
    if (!/^good/.test(q.response) || used.has(q.response)) return new Response(JSON.stringify({ success: false, 'error-codes': [used.has(q.response) ? 'timeout-or-duplicate' : 'invalid-input-response'] })); used.add(q.response); return new Response(JSON.stringify({ success: true, hostname: new URL(site.env.SITE_URL).hostname, action: 'signup' }));
  };
  return { asked, undo: () => { globalThis.fetch = real; } };
}
/* a stand-in for Stripe: keeps payments and refunds like the real one, and signs its messages the same way. down: nothing gets through. fail(path): an error code to answer with */
export function stripeSite(site, over = {}) {
  const real = globalThis.fetch, S = { asked: [], sess: {}, pis: {}, refunds: [], down: false, fail: null, once: {}, n: 0 }, KEY = 'test-stripe-key', HOOK = 'test-hook-secret', PRICE = { price_a: 3900, price_b: 2900 };
  Object.assign(site.env, { STRIPE_KEY: KEY, STRIPE_HOOK: HOOK, STRIPE_PRICES: '3900=price_a,2900=price_b', PAY_FROM: '2020-01-01', SELLER: 'Made-Up Seller' }, over);
  const now = () => (site.env.NOW ? site.env.NOW() : Date.now()), J = (o, status) => new Response(JSON.stringify(o), { status: status || 200 }), no = (code, status, message) => J({ error: { type: 'invalid_request_error', code, message: message || 'made up' } }, status || 400);
  globalThis.fetch = async (u, o = {}) => {
    const m = /^https:\/\/api\.stripe\.com\/v1\/(.+)$/.exec(String(u)); if (!m) return real(u, o);
    const h = o.headers || {}, form = Object.fromEntries(new URLSearchParams(String(o.body || ''))), method = o.method || 'GET', once = h['Idempotency-Key']; S.asked.push({ method, path: m[1], form, once, version: h['Stripe-Version'] }); await null;
    if (S.down) throw new TypeError('no connection'); if (h.Authorization !== 'Bearer ' + KEY) return no('bad_key', 401); const f = S.fail && S.fail(m[1]); if (f) return no(f, f === 'server' ? 500 : 400);
    if (method === 'POST' && once && S.once[once]) return J(S.once[once]); const keep = r => { if (once) S.once[once] = r; return J(r); };
    if (method === 'POST' && m[1] === 'checkout/sessions') {
      if (!PRICE[form['line_items[0][price]']] || form.mode !== 'payment' || !form.success_url) return no('parameter_missing'); if (Object.keys(form).some(k => /^payment_method_types/.test(k))) return no('parameter_unknown'); const end = Number(form.expires_at) * 1000 - now(); if (end < 1800000 || end > 86400000) return no('parameter_invalid');
      const id = 'cs_test_' + String(++S.n).padStart(4, '0'), r = S.sess[id] = { id, object: 'checkout.session', mode: 'payment', status: 'open', payment_status: 'unpaid', amount_total: PRICE[form['line_items[0][price]']], currency: 'cad', client_reference_id: form.client_reference_id, payment_intent: null, url: 'https://checkout.stripe.com/c/pay/' + id, expires_at: Number(form.expires_at) }; return keep(r);
    }
    const g = /^checkout\/sessions\/(cs_[a-z0-9_]+)$/.exec(m[1]); if (method === 'GET' && g) return S.sess[g[1]] ? J(S.sess[g[1]]) : no('resource_missing', 404);
    if (method === 'POST' && m[1] === 'refunds') { const p = S.pis[form.payment_intent]; if (!p) return no('resource_missing', 404); if (p.back >= p.amount) return no('charge_already_refunded'); const amount = Number(form.amount) || p.amount - p.back; p.back += amount; const r = { id: 're_' + (S.refunds.length + 1), object: 'refund', amount, currency: 'cad', payment_intent: form.payment_intent, status: 'succeeded' }; S.refunds.push(r); return keep(r); }
    return no('unknown', 404);
  };
  const idOf = v => (/cs_test_\d+/.exec(v) || [])[0];
  /* what the coach does on Stripe's page */
  S.done = (v, o = {}) => { const s = S.sess[idOf(v)], pi = 'pi_' + s.id.slice(8); Object.assign(s, { status: 'complete', payment_status: 'paid', payment_intent: pi }, o); S.pis[pi] = { amount: s.amount_total, back: 0 }; return s; };
  S.send = async (type, object, o = {}) => {
    const t = Math.floor(now() / 1000) + (o.skew || 0), raw = JSON.stringify({ id: o.id || 'evt_' + C.randomBytes(8).toString('hex'), object: 'event', type, created: t, livemode: false, data: { object } }), v1 = C.createHmac('sha256', o.secret || HOOK).update(t + '.' + raw).digest('hex');
    const r = await real(site.url + '/api/stripe', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, o.sig === null ? {} : { 'Stripe-Signature': o.sig ? o.sig(t, v1) : 't=' + t + ',v1=' + v1 + ',v0=00' }), body: o.body ? o.body(raw) : raw }); return r.status;
  };
  /* pays, and Stripe tells the site */
  S.pay = async (v, o) => S.send('checkout.session.completed', S.done(v), o);
  S.undo = () => { globalThis.fetch = real; }; return S;
}
/* a stand-in for one device's Face ID: makes a key and signs like a real one (-7: iPhones, -257: some Windows computers). o bends one part, to see it refused */
export function faceId(site, alg = -7) {
  const u = b => Buffer.from(b).toString('base64url'), sha = b => C.createHash('sha256').update(b).digest(), id = C.randomBytes(20), k = alg === -7 ? C.generateKeyPairSync('ec', { namedCurve: 'P-256' }) : C.generateKeyPairSync('rsa', { modulusLength: 2048 }), j = k.publicKey.export({ format: 'jwk' }), at = n => Buffer.from(j[n], 'base64url'); let count = 0;
  const head = (m, n) => Buffer.from(n < 24 ? [m << 5 | n] : n < 256 ? [m << 5 | 24, n] : [m << 5 | 25, n >> 8, n & 255]), cb = v => (typeof v === 'number' ? (v < 0 ? head(1, -1 - v) : head(0, v)) : typeof v === 'string' ? Buffer.concat([head(3, v.length), Buffer.from(v)]) : Buffer.isBuffer(v) ? Buffer.concat([head(2, v.length), v]) : Buffer.concat([head(5, v.size), ...[...v].flatMap(e => e.map(cb))]));
  const cose = () => cb(alg === -7 ? new Map([[1, 2], [3, -7], [-1, 1], [-2, at('x')], [-3, at('y')]]) : new Map([[1, 3], [3, -257], [-1, at('n')], [-2, at('e')]])), host = () => new URL(site.url);
  const cdj = (type, ch, o) => Buffer.from(JSON.stringify({ type: o.type || type, challenge: o.challenge || ch, origin: o.origin || host().origin, crossOrigin: !!o.cross })), ad = (flags, o) => { const n = Buffer.alloc(4); n.writeUInt32BE(o.count === undefined ? count : o.count); return Buffer.concat([sha(o.host || host().hostname), Buffer.from([o.flags === undefined ? flags : o.flags]), n]); };
  return { id: u(id), step: () => ++count,
    make: (s, o = {}) => ({ id: o.id || u(id), cdj: u(cdj('webauthn.create', s.challenge, o)), ao: u(cb(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', Buffer.concat([ad(0x45, o), Buffer.alloc(16), Buffer.from([0, 20]), id, o.cose || cose()])]]))), name: o.name || 'iPhone' }),
    sign: (s, uid, o = {}) => { const c = cdj('webauthn.get', s.challenge, o), a = ad(5, o); return { id: o.id || u(id), cdj: u(c), ad: u(a), sig: u(C.sign('sha256', Buffer.concat([a, sha(c)]), k.privateKey)), uh: uid ? u(uid) : '', device: 'iPhone' }; } };
}
export const HEALTH_KEY = Buffer.alloc(32, 7).toString('base64');   // made up, for tests only
export async function startSite(opts = {}) {
  let loader = await load('loader.js'); const DB = makeD1(), site = { mails: [], down: false, dropReply: 0, cut: {} };
  const env = Object.assign({ DB, DEV_CODES: '1', ADMIN_PASSWORD: 'pw', HEALTH_KEY }, opts.env || {});
  const server = http.createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    /* one phone with no signal, known by its sign-in (a service worker's requests don't carry x-test-ip): 'all' lets nothing in, 'answer' does the work but the phone never hears back */
    const cut = site.cut[String(req.headers.authorization).slice(7)]; if (site.down || cut === 'all') return req.socket.destroy();
    const body = chunks.length ? Buffer.concat(chunks) : undefined, waits = [];
    const r = new Request('http://' + (req.headers.host || 'localhost') + req.url, { method: req.method, headers: Object.assign({ 'CF-Connecting-IP': req.headers['x-test-ip'] || '1.1.1.1' }, req.headers), body: ['GET', 'HEAD'].includes(req.method) ? undefined : body, duplex: 'half' });
    try {
      const out = await loader.fetch(r, env, { waitUntil(p) { waits.push(p); } }); await Promise.all(waits);
      const buf = Buffer.from(await out.arrayBuffer());
      if (cut === 'answer') return req.socket.destroy();
      /* the server did the work, but the phone never hears back */
      if (site.dropReply > 0 && req.method === 'POST' && /signup$/.test(req.url)) { site.dropReply--; return req.socket.destroy(); }
      res.writeHead(out.status, Object.fromEntries(out.headers)); res.end(buf);
    } catch (e) { site.lastError = e; res.writeHead(500); res.end(String(e && e.stack || e)); }
  });
  await new Promise(r => server.listen(opts.port || 0, r)); env.SITE_URL = env.SITE_URL || 'http://localhost:' + server.address().port;
  return Object.assign(site, { swap: l => { loader = l; }, url: 'http://localhost:' + server.address().port, env, DB, loader, cron: async () => { const w = []; await loader.scheduled({}, env, { waitUntil: p => w.push(p) }); await Promise.all(w); }, close: () => new Promise(r => { server.closeAllConnections(); server.close(r); }) });
}
export async function installBuild(DB, dist) {
  const updater = await load('updater.js');
  const files = { 'test/build.txt': fs.readFileSync(path.join(dist, 'build.txt'), 'utf8'), 'test/app.json': fs.readFileSync(path.join(dist, 'app.json'), 'utf8') };
  const restore = fakeGithub(files);
  try { const waits = []; await updater.scheduled({}, { TEST_DB: DB }, { waitUntil: p => waits.push(p) }); await Promise.all(waits); } finally { restore(); }
}

/* ---------- made-up people and camps for tests ---------- */
let ipN = 0; export const newIp = () => { ipN++; return '10.' + (ipN >> 16 & 255) + '.' + (ipN >> 8 & 255) + '.' + (ipN & 255); };
export const hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(x => x.toString(16).padStart(2, '0')).join('');
export async function call(site, method, p, body, token, ip) {
  const r = await fetch(site.url + p, { method, headers: Object.assign({ 'Content-Type': 'application/json', 'x-test-ip': ip || newIp() }, token ? { Authorization: 'Bearer ' + token } : {}), body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
  const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch (e) {} j._status = r.status; j._text = t; return j;
}
export async function signIn(site, email) {
  const s = await call(site, 'POST', '/api/auth/start', { email }), v = await call(site, 'POST', '/api/auth/verify', { email, code: s.devCode || site.box && /\d{6}/.exec(site.box.to(email).pop().text)[0], id: s.id, device: 'Test' });
  if (!v.token) throw new Error('sign-in failed ' + s._text + v._text); return v;
}
export async function club(site, email, name) {
  const u = await signIn(site, email), o = await call(site, 'POST', '/api/orgs', { name, color: '#1d5fbf', payTo: 'pay@example.com' }, u.token);
  const base = '/api/o/' + o.org.id + '/';
  return { token: u.token, user: u.user, org: o.org, base, api: (m, p, b) => call(site, m, base + p, b, u.token) };
}
/* a helper who was asked and said yes */
export async function join(site, c, email, perms) {
  const r = await c.api('POST', 'team', { email, perms }), u = await signIn(site, email); if (!r.team || !u.invites || !u.invites.length) throw new Error('no invitation: ' + r._text + u._text);
  for (const i of u.invites) await call(site, 'POST', '/api/me/invites', { id: i.id, yes: true }, u.token); return { token: u.token, user: u.user, api: (m, p, b) => call(site, m, c.base + p, b, u.token) };
}
export const day = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
export async function openCamp(c, over, groups, waiver) {
  const camp = await draftCamp(c, over, groups, waiver), p = await c.api('POST', 'camps/' + camp.id + '/status', { status: 'open' }); if (!p.camp) throw new Error(p._text);
  return Object.assign(p.camp, { groups: camp.groups });
}
export async function draftCamp(c, over = {}, groups = [{ name: 'Ages 9 to 11', cap: 12, price: 12500, ageMin: 9, ageMax: 11 }], waiver = 'Made-up test waiver. Not legal text.') {
  const camp = (await c.api('POST', 'camps', Object.assign({ name: 'Test Volleyball Camp', start: day(30), end: day(34), from: '09:00', to: '12:00', place: 'Made-Up Gym' }, over))).camp;
  const gs = []; for (const g of groups) { const r = await c.api('POST', 'camps/' + camp.id + '/groups', g); if (!r.group) throw new Error(r._text); gs.push(r.group); }
  if (waiver) await c.api('PUT', 'camps/' + camp.id + '/waiver', { text: waiver });
  return Object.assign((await c.api('GET', 'camps/' + camp.id)).camp, { groups: gs });
}
export const SIG = [[[10, 50], [40, 20], [80, 60], [120, 30], [160, 55], [200, 40]]];
export function form(camp, kids, over = {}) {
  return Object.assign({ once: hex(16), website: '', waiver: camp.waiver ? camp.waiver.id : null,
    parent: { name: 'Robin Sample', email: 'robin@example.com', phone: '204 555 0100' }, ec: { name: 'Sam Sample', phone: '204 555 0101', rel: 'Aunt' }, pickup: 'Robin, Sam',
    kids: kids.map(k => Object.assign({ first: 'Avery', last: 'Sample', dob: '2016-05-04', group: camp.groups[0].id, allergies: '', health: '', answers: {} }, k)),
    sign: { name: 'Robin Sample', rel: 'Parent', strokes: SIG } }, over);
}
export const signUp = (site, camp, f, ip) => call(site, 'POST', '/api/c/' + camp.slug + '/signup', f, null, ip);
/* children on the waitlist: their groups are full while they join, and get their free spots back after (the organizer added spots) */
export async function waitUp(site, camp, f) {
  const db = site.DB._db, ids = [...new Set(f.kids.filter(k => k.wait).map(k => k.group))], was = ids.map(g => db.prepare('SELECT cap FROM cgroups WHERE id = ?').get(g).cap);
  ids.forEach(g => db.prepare('UPDATE cgroups SET cap = taken + ? WHERE id = ?').run(f.kids.filter(k => k.group === g && !k.wait).length, g)); const r = await signUp(site, camp, f);
  ids.forEach((g, i) => db.prepare('UPDATE cgroups SET cap = ? WHERE id = ?').run(was[i], g)); return r;
}
/* a stand-in for Cloudflare Email: keeps what was sent; fail(m) can give back an error code to throw */
export function mailbox(site, fail) {
  const box = site.box = []; site.env.MAIL_FROM = 'hello@example.com';
  site.env.EMAIL = { send: async m => { const c = fail && fail(m); if (c) { const e = new Error('made up'); if (c !== 'none') e.code = c; throw e; } if (!m.to || !m.subject || !m.text || !m.html) throw new TypeError('missing part'); box.push(m); return { messageId: 'x' }; } };
  box.to = a => box.filter(m => m.to === a); box.link = m => (/\/p\/([a-f0-9]{40})/.exec(m.text) || [])[1]; return box;
}
