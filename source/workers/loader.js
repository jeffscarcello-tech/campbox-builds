/* CampTally site Worker: sign-in, the organizer API, the parent API, and serving the app from D1 (so app updates never need
   a Worker deploy). Sign-in, rate limits, app serving and manual install are adapted from CrankPulse loader.js (read only original). */

/* ===== Settings ===== */
const LOADER = 't3';
const APP_KIND = 'camptally';
const CODE_MINUTES = 10;          // sign-in code lifetime
const CODE_TRIES = 5;             // guesses allowed per code
const MAX_DEVICES = 5;            // phones signed in per account
const SESSION_DAYS = 180;         // an unused sign-in ends after this
const MAX_CLUBS = 3, MAX_CAMPS = 200, MAX_GROUPS = 40, MAX_QUESTIONS = 15, MAX_KIDS = 8;
const MAX_FORM = 150000;          // bytes of one sign-up form
const MAX_BACKUP = 1900000;       // bytes of one backup file
const MAX_LOGO = 150000;          // bytes of a club logo
const FORM_BURST = 80, FORM_WINDOW = 600000;   // sign-ups from one address to one camp in 10 minutes (a gym on one Wi-Fi fits)
const HEALTH_DAYS = 30;           // health notes are deleted this many days after camp
const OFFER_HOURS = 48;           // how long an offered waitlist spot is held
const MAX_PAYS = 60;              // payments kept for one family
const SALT = 'camptally:';
/* Bindings and secrets. DB: the database. HEALTH_KEY (secret): 32 random bytes in base64, scrambles health notes; if lost, notes
   already saved can't be opened. ADMIN_PASSWORD (secret): manual install page. EMAIL + MAIL_FROM: Cloudflare Email.
   TEST SITE ONLY: DEV_CODES=1 shows the sign-in code on screen when no email could be sent. Never set it on the live site. */

const DAY = 86400000;
const enc = s => new TextEncoder().encode(s);
const hexOf = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const sha = async t => hexOf(await crypto.subtle.digest('SHA-256', enc(SALT + t)));
const rand = n => hexOf(crypto.getRandomValues(new Uint8Array(n)));
const newId = k => k + rand(8);
const b64bytes = s => { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
const b64 = u => { let s = ''; for (const x of new Uint8Array(u)) s += String.fromCharCode(x); return btoa(s); };
const nowMs = env => (typeof env.NOW === 'function' ? env.NOW() : Date.now());   // tests move the clock
const SEC = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' };
const res = (body, type, extra, status) => new Response(body, { status: status || 200, headers: Object.assign({ 'Content-Type': type, 'Cache-Control': 'no-cache' }, SEC, extra || {}) });
const json = (o, status) => new Response(JSON.stringify(o), { status: status || 200, headers: Object.assign({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, SEC) });
const bad = (error, status, more) => json(Object.assign({ error }, more || {}), status || 400);
const gone = () => bad('not_found', 404);
const EMAIL_RE = /^[^\s@<>"',;]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$/;
const ip = request => request.headers.get('CF-Connecting-IP') || 'x';

/* ---------- database ---------- */
let ensured = false;
async function ready(env) {
  if (ensured) return;
  const T = s => env.DB.prepare('CREATE TABLE IF NOT EXISTS ' + s), I = s => env.DB.prepare('CREATE INDEX IF NOT EXISTS ' + s);
  await env.DB.batch([
    T('appmeta (k TEXT PRIMARY KEY, v TEXT NOT NULL)'),
    T('apppart (ver TEXT NOT NULL, i INTEGER NOT NULL, d TEXT NOT NULL, PRIMARY KEY (ver, i))'),
    T("users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL DEFAULT '', look TEXT, created INTEGER NOT NULL)"),
    T('logins (email TEXT PRIMARY KEY, code TEXT NOT NULL, exp INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0)'),
    T("sessions (th TEXT PRIMARY KEY, uid TEXT NOT NULL, device TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, last INTEGER NOT NULL)"),
    T('rl (k TEXT PRIMARY KEY, n INTEGER NOT NULL, w INTEGER NOT NULL)'),
    T("orgs (id TEXT PRIMARY KEY, name TEXT NOT NULL, color TEXT NOT NULL, logo TEXT, logov TEXT, reply TEXT NOT NULL DEFAULT '', payto TEXT NOT NULL DEFAULT '', by TEXT NOT NULL, created INTEGER NOT NULL)"),
    T("members (org TEXT NOT NULL, uid TEXT NOT NULL, role TEXT NOT NULL, perms TEXT NOT NULL DEFAULT '{}', added INTEGER NOT NULL, PRIMARY KEY (org, uid))"),
    /* d holds the camp's details as JSON; first and last day are columns so lists and clean-up can use them */
    T("camps (id TEXT PRIMARY KEY, org TEXT NOT NULL, slug TEXT UNIQUE NOT NULL, status TEXT NOT NULL, name TEXT NOT NULL, start TEXT NOT NULL, fin TEXT NOT NULL, d TEXT NOT NULL, waiver TEXT, created INTEGER NOT NULL)"),
    /* taken = spots held. The CHECK is what stops two parents getting the same last spot: the database refuses the second one */
    T('cgroups (id TEXT PRIMARY KEY, org TEXT NOT NULL, camp TEXT NOT NULL REFERENCES camps(id) ON DELETE CASCADE, d TEXT NOT NULL, sort INTEGER NOT NULL, price INTEGER NOT NULL, cap INTEGER NOT NULL, taken INTEGER NOT NULL DEFAULT 0, waiting INTEGER NOT NULL DEFAULT 0, CHECK (taken <= cap AND taken >= 0 AND waiting >= 0))'),
    T('waivers (id TEXT PRIMARY KEY, org TEXT NOT NULL, camp TEXT NOT NULL REFERENCES camps(id) ON DELETE CASCADE, body TEXT NOT NULL, at INTEGER NOT NULL)'),
    /* th: hash of the parent's private link, made from the form's one-time id, so a second tap can't make a second sign-up */
    T('signups (id TEXT PRIMARY KEY, org TEXT NOT NULL, camp TEXT NOT NULL REFERENCES camps(id) ON DELETE CASCADE, th TEXT UNIQUE NOT NULL, d TEXT NOT NULL, waiver TEXT, signed TEXT, created INTEGER NOT NULL)'),
    T('kids (id TEXT PRIMARY KEY, org TEXT NOT NULL, camp TEXT NOT NULL REFERENCES camps(id) ON DELETE CASCADE, signup TEXT NOT NULL REFERENCES signups(id) ON DELETE CASCADE, grp TEXT NOT NULL, first TEXT NOT NULL, last TEXT NOT NULL, dob TEXT NOT NULL, status TEXT NOT NULL, price INTEGER NOT NULL, off INTEGER NOT NULL DEFAULT 0, answers TEXT NOT NULL, hn TEXT, seq INTEGER NOT NULL, offer INTEGER, why TEXT)'),
    /* money belongs to the sign-up (the family). A refund is an amount below 0. Paid and owing are always worked out, never stored */
    T("pays (id TEXT PRIMARY KEY, org TEXT NOT NULL, camp TEXT NOT NULL REFERENCES camps(id) ON DELETE CASCADE, signup TEXT NOT NULL REFERENCES signups(id) ON DELETE CASCADE, amt INTEGER NOT NULL, how TEXT NOT NULL, day TEXT NOT NULL, ref TEXT NOT NULL DEFAULT '', uid TEXT NOT NULL, at INTEGER NOT NULL)"),
    /* more private links to the same sign-up, for offers and lost links. id is the link's hash */
    T('links (id TEXT PRIMARY KEY, org TEXT NOT NULL, signup TEXT NOT NULL REFERENCES signups(id) ON DELETE CASCADE, at INTEGER NOT NULL)'),
    T('healthlog (id TEXT PRIMARY KEY, org TEXT NOT NULL, kid TEXT NOT NULL, uid TEXT NOT NULL, at INTEGER NOT NULL)'),
    I('camps_org ON camps (org)'), I('cgroups_camp ON cgroups (org, camp)'), I('waivers_camp ON waivers (org, camp)'), I('signups_camp ON signups (org, camp)'), I('kids_camp ON kids (org, camp)'), I('kids_signup ON kids (org, signup)'), I('members_uid ON members (uid)'), I('healthlog_kid ON healthlog (org, kid)'), I('pays_signup ON pays (org, signup)'), I('pays_camp ON pays (org, camp)'), I('links_signup ON links (org, signup)')
  ]);
  await newColumns(env);
  ensured = true;
}
/* tables made by an earlier version don't have the newest columns. Two copies of the Worker may both try; the second one's error is fine */
async function newColumns(env) {
  const run = q => env.DB.prepare(q).run();
  try { await run('SELECT offer, why FROM kids LIMIT 1'); } catch (e) {
    for (const c of ['offer INTEGER', 'why TEXT']) try { await run('ALTER TABLE kids ADD COLUMN ' + c); } catch (x) { if (!/duplicate column/i.test(String(x && x.message))) throw x; }
  }
}
/* The wall between organizers. Every query on an organizer's rows is made here: the organizer id is always ?1, and a query
   that does not use it is refused. (tests/server.test.mjs also fails if any code goes around this.) */
function scoped(env, org) {
  if (!/^o[a-f0-9]{16}$/.test(org)) throw new Error('bad_org');
  const st = (sql, ...a) => {
    const okSql = /^\s*INSERT/i.test(sql) ? /\((?:id, )?org\b[^)]*\)\s*(VALUES \((?:\?\d+, )?\?1\b|SELECT (?:[^,]+, )?\?1\b)/ : /\borg = \?1/;
    if (!okSql.test(sql)) throw new Error('unscoped_sql');
    return env.DB.prepare(sql).bind(org, ...a);
  };
  return { org, st, first: (sql, ...a) => st(sql, ...a).first(), all: async (sql, ...a) => (await st(sql, ...a).all()).results || [], run: (sql, ...a) => st(sql, ...a).run(), batch: list => env.DB.batch(list) };
}
/* The only four jobs that look across organizers, each named. */
const sys = (env, why, sql, ...a) => env.DB.prepare(sql).bind(...a);

/* fixed-window rate limit, counted in one step so a burst can't slip past it */
async function allow(env, key, max, windowMs) {
  const t = nowMs(env), k = await sha('rl:' + key);   // network addresses are kept only as hashes
  const r = await env.DB.prepare('INSERT INTO rl (k, n, w) VALUES (?1, 1, ?2) ON CONFLICT(k) DO UPDATE SET n = CASE WHEN ?2 - rl.w > ?3 THEN 1 ELSE rl.n + 1 END, w = CASE WHEN ?2 - rl.w > ?3 THEN ?2 ELSE rl.w END RETURNING n').bind(k, t, windowMs).first();
  return r.n <= max;
}

/* ---------- checking what people type ---------- */
const line = (v, max) => String(v == null || typeof v === 'object' ? '' : v).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').trim().slice(0, max);
const para = (v, max) => String(v == null || typeof v === 'object' ? '' : v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, max);
const isDay = v => typeof v === 'string' && /^20\d\d-\d\d-\d\d$/.test(v) && !isNaN(Date.parse(v)) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
const isTime = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(v || '');
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const cents = v => Number.isInteger(v) && v >= 0 && v <= 1000000;
const isObj = o => !!o && typeof o === 'object' && !Array.isArray(o);
async function body(request, max) {
  if (!/^application\/json/.test(request.headers.get('Content-Type') || '')) return { err: bad('bad_request') };   // also stops forms on other sites
  if (Number(request.headers.get('Content-Length')) > max) return { err: bad('too_big', 413) };
  const t = await request.text(); if (t.length > max) return { err: bad('too_big', 413) };
  try { const b = JSON.parse(t); return isObj(b) ? { b } : { err: bad('bad_request') }; } catch (e) { return { err: bad('bad_request') }; }
}

/* ---------- health notes: scrambled with a key only the Worker has, and tied to one child ---------- */
let keyMemo = null, keyFrom = null;
async function healthKey(env) {
  if (!env.HEALTH_KEY) return null;
  if (keyFrom !== env.HEALTH_KEY) { const raw = b64bytes(env.HEALTH_KEY); if (raw.length !== 32) return null; keyMemo = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']); keyFrom = env.HEALTH_KEY; }
  return keyMemo;
}
async function seal(env, org, kid, o) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc(org + ':' + kid) }, await healthKey(env), enc(JSON.stringify(o)));
  return 'v1.' + b64(iv) + '.' + b64(ct);
}
async function unseal(env, org, kid, s) {
  const [v, iv, ct] = String(s).split('.'); if (v !== 'v1') throw new Error('version');
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64bytes(iv), additionalData: enc(org + ':' + kid) }, await healthKey(env), b64bytes(ct))));
}

/* ---------- sign-in ---------- */
async function who(request, env) {
  const m = /^Bearer ([a-f0-9]{48})$/.exec(request.headers.get('Authorization') || ''); if (!m) return null;
  const th = await sha('tok:' + m[1]), t = nowMs(env);
  const r = await env.DB.prepare('SELECT u.id, u.email, u.name, u.look, s.last FROM sessions s JOIN users u ON u.id = s.uid WHERE s.th = ?1 AND s.last > ?2').bind(th, t - SESSION_DAYS * DAY).first();
  if (!r) return null;
  if (t - r.last > 3600000) await env.DB.prepare('UPDATE sessions SET last = ?2 WHERE th = ?1').bind(th, t).run();
  return { th, id: r.id, email: r.email, name: r.name, look: r.look ? JSON.parse(r.look) : null };
}
const userOut = u => ({ id: u.id, email: u.email, name: u.name, look: u.look || null });
async function mail(env, to, subject, text) {
  if (!env.EMAIL || !env.MAIL_FROM) return false;
  await env.EMAIL.send({ to, from: env.MAIL_FROM, subject, text }); return true;
}
const orgOut = (o, m) => ({ id: o.id, name: o.name, color: o.color, logo: o.logov ? '/logo/' + o.id + '?v=' + o.logov : null, reply: o.reply, payTo: o.payto, role: m.role, perms: permsOf(m) });
const permsOf = m => (m.role === 'owner' ? { checkin: true, pay: true, health: true } : (p => ({ checkin: !!p.checkin, pay: !!p.pay, health: !!p.health }))(JSON.parse(m.perms || '{}')));
const myOrgs = async (env, uid) => ((await env.DB.prepare('SELECT o.id, o.name, o.color, o.logov, o.reply, o.payto, m.role, m.perms FROM members m JOIN orgs o ON o.id = m.org WHERE m.uid = ?1 ORDER BY m.added').bind(uid).all()).results || []).map(r => orgOut(r, r));

async function auth(request, env, op) {
  if (request.method !== 'POST') return gone();
  const { b, err } = await body(request, 5000); if (err) return err;
  const email = String(b.email || '').trim().toLowerCase(), t = nowMs(env);
  if (op === 'start') {
    if (!EMAIL_RE.test(email)) return bad('bad_email');
    if (!(await allow(env, 'a:ip:' + ip(request), 20, 3600000)) || !(await allow(env, 'a:em:' + email, 8, 3600000))) return bad('slow_down', 429);
    const code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
    await env.DB.prepare('INSERT OR REPLACE INTO logins (email, code, exp, tries) VALUES (?1, ?2, ?3, 0)').bind(email, await sha('code:' + email + ':' + code), t + CODE_MINUTES * 60000).run();
    let sent = false, failed = false;
    try { sent = await mail(env, email, 'Your CampTally code: ' + code, 'Your CampTally sign-in code is ' + code + '.\nIt works for ' + CODE_MINUTES + ' minutes. If you did not ask for it, ignore this email.'); } catch (e) { failed = true; }
    if (sent) return json({ ok: true });
    if (env.DEV_CODES === '1') return json({ ok: true, devCode: code });   // test site only
    return failed ? bad('mail_failed', 502) : bad('email_not_set_up', 503);
  }
  if (op === 'verify') {
    const code = String(b.code || '').trim(); if (!EMAIL_RE.test(email) || !/^\d{6}$/.test(code)) return bad('bad_code');
    if (!(await allow(env, 'v:ip:' + ip(request), 60, 3600000))) return bad('slow_down', 429);
    /* the guess is counted before it is checked, so many guesses at the same moment can't share one try */
    const row = await env.DB.prepare('UPDATE logins SET tries = tries + 1 WHERE email = ?1 AND tries < ?2 AND exp > ?3 RETURNING code, tries').bind(email, CODE_TRIES, t).first();
    if (!row) return bad('code_expired');
    if (row.code !== await sha('code:' + email + ':' + code)) return bad('wrong_code', 400, { triesLeft: CODE_TRIES - row.tries });
    const token = rand(24);
    await env.DB.batch([env.DB.prepare('DELETE FROM logins WHERE email = ?1').bind(email), env.DB.prepare("INSERT OR IGNORE INTO users (id, email, name, created) VALUES (?1, ?2, '', ?3)").bind(newId('u'), email, t)]);
    const u = await env.DB.prepare('SELECT id, email, name, look FROM users WHERE email = ?1').bind(email).first(); u.look = u.look ? JSON.parse(u.look) : null;
    await env.DB.batch([
      env.DB.prepare('INSERT INTO sessions (th, uid, device, created, last) VALUES (?1, ?2, ?3, ?4, ?4)').bind(await sha('tok:' + token), u.id, line(b.device, 80), t),
      env.DB.prepare('DELETE FROM sessions WHERE uid = ?1 AND th NOT IN (SELECT th FROM sessions WHERE uid = ?1 ORDER BY last DESC, created DESC LIMIT ?2)').bind(u.id, MAX_DEVICES)]);
    return json({ ok: true, token, user: userOut(u), orgs: await myOrgs(env, u.id) });
  }
  if (op === 'logout') { const u = await who(request, env); if (u) await env.DB.prepare('DELETE FROM sessions WHERE ' + (b.all ? 'uid' : 'th') + ' = ?1').bind(b.all ? u.id : u.th).run(); return json({ ok: true }); }
  return gone();
}
async function account(request, env, p) {
  const u = await who(request, env); if (!u) return bad('signed_out', 401);
  if (p === '/api/me' && request.method === 'GET') return json({ user: userOut(u), orgs: await myOrgs(env, u.id) });
  if (request.method !== 'POST') return gone();
  const { b, err } = await body(request, 5000); if (err) return err;
  if (p === '/api/me/profile') {
    const look = isObj(b.look) ? JSON.stringify(b.look) : null; if (look && look.length > 600) return bad('check');
    await env.DB.prepare('UPDATE users SET name = ?2, look = ?3 WHERE id = ?1').bind(u.id, line(b.name, 40), look).run(); return json({ ok: true, user: userOut(Object.assign(u, { name: line(b.name, 40), look: look ? b.look : null })) });
  }
  if (p === '/api/orgs') {
    const { v, fields } = clubFields(b, true); if (fields) return bad('check', 400, { fields });
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM orgs WHERE by = ?1').bind(u.id).first(); if (n.n >= MAX_CLUBS) return bad('too_many');
    const id = newId('o'), t = nowMs(env);
    await env.DB.batch([env.DB.prepare('INSERT INTO orgs (id, name, color, logo, logov, reply, payto, by, created) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)').bind(id, v.name, v.color || '#1d5fbf', v.logo || null, v.logov || null, v.reply || '', v.payto || '', u.id, t),
      env.DB.prepare("INSERT INTO members (org, uid, role, added) VALUES (?1, ?2, 'owner', ?3)").bind(id, u.id, t)]);
    return json({ ok: true, org: (await myOrgs(env, u.id)).find(o => o.id === id) });
  }
  return gone();
}
/* a logo is checked by its first bytes, whatever it says it is; SVG is refused because it can carry code */
const PIC = { png: [0x89, 0x50, 0x4e, 0x47], jpeg: [0xff, 0xd8, 0xff], webp: [0x52, 0x49, 0x46, 0x46] };
function clubFields(b, fresh) {
  const v = {}, f = {};
  if (fresh || b.name !== undefined) { v.name = line(b.name, 60); if (!v.name) f.name = 'Give your club a name'; }
  if (b.color !== undefined) { if (/^#[0-9a-fA-F]{6}$/.test(b.color)) v.color = b.color.toLowerCase(); else f.color = 'Pick a colour'; }
  if (b.logo === null) { v.logo = null; v.logov = null; }
  else if (b.logo !== undefined) {
    const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+=*)$/.exec(String(b.logo)); let okPic = false;
    if (m && m[2].length <= MAX_LOGO) try { const u = b64bytes(m[2]); okPic = PIC[m[1]].every((x, i) => u[i] === x); } catch (e) {}
    if (okPic) { v.logo = m[1] + ',' + m[2]; v.logov = rand(4); } else f.logo = 'Use a PNG or JPG picture';
  }
  for (const [k, c] of [['reply', 'reply'], ['payTo', 'payto']]) if (b[k] !== undefined) { v[c] = line(b[k], 120); if (v[c] && !EMAIL_RE.test(v[c])) f[k] = 'Check this email address'; }
  return Object.keys(f).length ? { fields: f } : { v };
}

/* ---------- camps ---------- */
const ASK = { ec: true, pickup: true, allergies: true, health: true };
/* checks the camp details that were sent and leaves the rest as they were */
function campFields(b, old) {
  const f = {}, c = Object.assign({ name: '', start: '', end: '' }, old), d = Object.assign({ desc: '', place: '', address: '', bring: '', contact: '', from: '', to: '', payBy: '', payNote: '', etransfer: true, cash: true, sib: 0, ask: Object.assign({}, ASK), qs: [] }, old && old.d);
  if (!old || b.name !== undefined) { c.name = line(b.name, 80); if (!c.name) f.name = 'Give the camp a name'; }
  if (!old || b.start !== undefined) { c.start = b.start; if (!isDay(b.start)) f.start = 'Pick the first day'; }
  if (!old || b.end !== undefined) { c.end = b.end; if (!isDay(b.end)) f.end = 'Pick the last day'; }
  if (!f.start && !f.end && c.end < c.start) f.end = 'The last day is before the first day';
  if (!f.start && !f.end && Date.parse(c.end) - Date.parse(c.start) > 366 * DAY) f.end = 'A camp can be up to a year long';
  for (const [k, n] of [['place', 100], ['address', 160], ['contact', 160], ['payNote', 300]]) if (b[k] !== undefined) d[k] = line(b[k], n);
  for (const [k, n] of [['desc', 3000], ['bring', 1500]]) if (b[k] !== undefined) d[k] = para(b[k], n);
  for (const k of ['from', 'to']) if (b[k] !== undefined) { d[k] = b[k] || ''; if (d[k] && !isTime(d[k])) f[k] = 'Check the time'; }
  if (b.payBy !== undefined) { d.payBy = b.payBy || ''; if (d.payBy && !isDay(d.payBy)) f.payBy = 'Check the date'; }
  for (const k of ['etransfer', 'cash']) if (b[k] !== undefined) d[k] = b[k] === true;
  if (b.sib !== undefined) { d.sib = b.sib; if (!cents(b.sib)) f.sib = 'Check the amount'; }
  if (isObj(b.ask)) for (const k in ASK) if (typeof b.ask[k] === 'boolean') d.ask = Object.assign({}, d.ask, { [k]: b.ask[k] });
  if (b.qs !== undefined) {
    const ids = new Set();
    d.qs = (Array.isArray(b.qs) ? b.qs : []).slice(0, MAX_QUESTIONS).map((q, i) => {
      q = isObj(q) ? q : {}; const type = ['text', 'yesno', 'choice'].includes(q.type) ? q.type : 'text', label = line(q.label, 140), opts = type === 'choice' ? [...new Set((Array.isArray(q.opts) ? q.opts : []).map(o => line(o, 40)).filter(Boolean))].slice(0, 20) : [];
      if (!label) f['q' + i] = 'Type the question'; else if (type === 'choice' && opts.length < 2) f['q' + i] = 'Give at least 2 choices';
      const id = /^q[a-f0-9]{8}$/.test(q.id) && !ids.has(q.id) ? q.id : 'q' + rand(4); ids.add(id); return { id, label, type, opts, req: q.req === true };
    });
  }
  return Object.keys(f).length ? { fields: f } : { c, d };
}
function groupFields(b) {
  const f = {}, d = { name: line(b.name, 60), ageMin: null, ageMax: null, start: '', end: '', from: '', to: '' };
  if (!d.name) f.name = 'Give the group a name';
  for (const k of ['ageMin', 'ageMax']) if (b[k] != null && b[k] !== '') { if (Number.isInteger(b[k]) && b[k] >= 1 && b[k] <= 99) d[k] = b[k]; else f[k] = 'Check the age'; }
  if (d.ageMin && d.ageMax && d.ageMax < d.ageMin) f.ageMax = 'The oldest age is below the youngest';
  if (b.start || b.end) { if (isDay(b.start) && isDay(b.end) && b.end >= b.start) { d.start = b.start; d.end = b.end; } else f.start = 'Check the dates'; }
  for (const k of ['from', 'to']) if (b[k]) { if (isTime(b[k])) d[k] = b[k]; else f[k] = 'Check the time'; }
  if (!(Number.isInteger(b.cap) && b.cap >= 1 && b.cap <= 1000)) f.cap = 'Enter 1 to 1,000 spots';
  if (!cents(b.price)) f.price = 'Enter a price, or 0 if it is free';
  return Object.keys(f).length ? { fields: f } : { d, cap: b.cap, price: b.price };
}
const slugOf = name => (name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '') || 'camp') + '-' + [...crypto.getRandomValues(new Uint8Array(5))].map(x => 'abcdefghjkmnpqrstuvwxyz23456789'[x % 31]).join('');
/* a group with a waitlist shows 0 left, so nobody jumps the line when a spot frees up */
const groupOut = g => Object.assign({ id: g.id, cap: g.cap, price: g.price, taken: g.taken, waiting: g.waiting, left: g.waiting ? 0 : g.cap - g.taken }, JSON.parse(g.d));
const campOut = (c, groups, waiver) => Object.assign({ id: c.id, slug: c.slug, status: c.status, name: c.name, start: c.start, end: c.fin, created: c.created }, JSON.parse(c.d), { in: groups.reduce((n, g) => n + g.taken, 0), waiting: groups.reduce((n, g) => n + g.waiting, 0), cap: groups.reduce((n, g) => n + g.cap, 0), groups: groups.map(groupOut), waiver: waiver ? { id: waiver.id, text: waiver.body, at: waiver.at } : null });
async function getCamp(q, id) {
  const c = await q.first('SELECT * FROM camps WHERE org = ?1 AND id = ?2', id); if (!c) return null;
  const [g, w] = [await q.all('SELECT * FROM cgroups WHERE org = ?1 AND camp = ?2 ORDER BY sort, id', id), c.waiver ? await q.first('SELECT * FROM waivers WHERE org = ?1 AND id = ?2', c.waiver) : null];
  return { row: c, groups: g, waiver: w, out: campOut(c, g, w) };
}
const newCampSt = (q, id, c, d, t, waiver, status) => q.st('INSERT INTO camps (id, org, slug, status, name, start, fin, d, waiver, created) VALUES (?2, ?1, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)', id, slugOf(c.name), status || 'draft', c.name, c.start, c.end, JSON.stringify(d), waiver || null, t);
const newGroupSt = (q, id, camp, g, sort, taken, waiting) => q.st('INSERT INTO cgroups (id, org, camp, d, sort, price, cap, taken, waiting) VALUES (?2, ?1, ?3, ?4, ?5, ?6, ?7, ?8, ?9)', id, camp, JSON.stringify(g.d), sort, g.price, g.cap, taken || 0, waiting || 0);
const newWaiverSt = (q, id, camp, text, at) => q.st('INSERT INTO waivers (id, org, camp, body, at) VALUES (?2, ?1, ?3, ?4, ?5)', id, camp, text, at);
/* what a parent may see of a camp and its club */
const publicCamp = (camp, o) => { const { id, created, in: n, waiting, cap, groups, payNote, waiver, ...c } = camp; return { club: { name: o.name, color: o.color, logo: o.logov ? '/logo/' + o.id + '?v=' + o.logov : null }, camp: Object.assign(c, { groups: groups.map(({ cap, taken, waiting, ...g }) => g), waiver: waiver ? { id: waiver.id, text: waiver.text } : null }) }; };

/* ---------- the organizer's routes. who: any = helpers too, owner = the organizer, health = allowed to open health notes, pay = allowed to see and record payments ---------- */
const ROUTES = [
  ['GET', 'club', 'any', async x => json({ org: x.club })],
  ['PUT', 'club', 'owner', saveClub],
  ['GET', 'camps', 'any', listCamps],
  ['POST', 'camps', 'owner', makeCamp],
  ['GET', 'camps/:camp', 'any', async x => json({ camp: x.camp.out })],
  ['PUT', 'camps/:camp', 'owner', saveCamp],
  ['GET', 'camps/:camp/preview', 'any', async x => json(publicCamp(x.camp.out, x.orgRow))],
  ['POST', 'camps/:camp/status', 'owner', setStatus],
  ['POST', 'camps/:camp/copy', 'owner', copyCamp],
  ['POST', 'camps/:camp/delete', 'owner', deleteCamp],
  ['PUT', 'camps/:camp/waiver', 'owner', saveWaiver],
  ['POST', 'camps/:camp/groups', 'owner', makeGroup],
  ['PUT', 'camps/:camp/groups/:group', 'owner', saveGroup],
  ['DELETE', 'camps/:camp/groups/:group', 'owner', deleteGroup],
  ['GET', 'people', 'any', listPeople],
  ['GET', 'people/:kid', 'any', onePerson],
  ['GET', 'people/:kid/health', 'health', openHealth],
  ['POST', 'people/:kid/paid', 'pay', markPaid],
  ['POST', 'people/:kid/pays', 'pay', addPay],
  ['POST', 'people/:kid/pays/:pay', 'pay', switchPay],
  ['DELETE', 'people/:kid/pays/:pay', 'pay', dropPay],
  ['POST', 'people/:kid/spot', 'owner', moveSpot],
  ['POST', 'people/:kid/link', 'owner', async x => json({ ok: true, link: await freshLink(x) })],
  ['GET', 'camps/:camp/export', 'owner', exportCamp],
  ['GET', 'backup', 'owner', backup],
  ['POST', 'restore', 'owner', restore],
];
const MATCH = ROUTES.map(([m, p, need, fn]) => ({ m, need, fn, keys: [...p.matchAll(/:(\w+)/g)].map(k => k[1]), re: new RegExp('^' + p.replace(/:(\w)\w*/g, '($1[a-f0-9]{16})') + '$') }));
async function organizer(request, env, path, url) {
  const u = await who(request, env); if (!u) return bad('signed_out', 401);
  const m = /^(o[a-f0-9]{16})\/(.+)$/.exec(path); if (!m) return gone();
  /* someone who is not in this club gets the same answer as for a club that does not exist */
  const row = await env.DB.prepare('SELECT o.id, o.name, o.color, o.logov, o.reply, o.payto, m.role, m.perms FROM members m JOIN orgs o ON o.id = m.org WHERE m.org = ?1 AND m.uid = ?2').bind(m[1], u.id).first(); if (!row) return gone();
  for (const r of MATCH) {
    if (r.m !== request.method) continue; const k = r.re.exec(m[2]); if (!k) continue;
    const x = { env, url, u, q: scoped(env, row.id), orgRow: row, club: orgOut(row, row), t: nowMs(env) }, id = {}; r.keys.forEach((n, i) => { id[n] = k[i + 1]; });
    if (r.need === 'owner' && row.role !== 'owner') return bad('not_allowed', 403);
    if ((r.need === 'health' || r.need === 'pay') && !x.club.perms[r.need]) return bad('not_allowed', 403);
    if (id.camp && !(x.camp = await getCamp(x.q, id.camp))) return gone();
    if (id.group && !(x.group = x.camp.groups.find(g => g.id === id.group))) return gone();
    if (id.kid && !(x.kid = await x.q.first('SELECT * FROM kids WHERE org = ?1 AND id = ?2', id.kid))) return gone();
    if (id.pay && !(x.pay = await x.q.first('SELECT * FROM pays WHERE org = ?1 AND id = ?2 AND signup = ?3', id.pay, x.kid.signup))) return gone();
    if (request.method === 'POST' || request.method === 'PUT') { const { b, err } = await body(request, r.fn === restore ? MAX_BACKUP : 220000); if (err) return err; x.b = b; }
    return r.fn(x);
  }
  return gone();
}
async function saveClub(x) {
  const { v, fields } = clubFields(x.b); if (fields) return bad('check', 400, { fields });
  const k = Object.keys(v); if (k.length) await x.env.DB.prepare('UPDATE orgs SET ' + k.map((n, i) => n + ' = ?' + (i + 2)).join(', ') + ' WHERE id = ?1').bind(x.club.id, ...k.map(n => v[n])).run();
  return json({ ok: true, org: (await myOrgs(x.env, x.u.id)).find(o => o.id === x.club.id) });
}
async function listCamps(x) {
  const c = await x.q.all('SELECT * FROM camps WHERE org = ?1 ORDER BY start DESC, created DESC'), g = await x.q.all('SELECT * FROM cgroups WHERE org = ?1 ORDER BY sort, id'), by = {};
  g.forEach(r => (by[r.camp] = by[r.camp] || []).push(r));
  return json({ camps: c.map(r => { const o = campOut(r, by[r.id] || [], null); return { id: o.id, slug: o.slug, status: o.status, name: o.name, start: o.start, end: o.end, place: o.place, in: o.in, waiting: o.waiting, cap: o.cap, groups: o.groups.map(y => ({ id: y.id, name: y.name })) }; }) });
}
async function makeCamp(x) {
  const n = await x.q.first('SELECT COUNT(*) AS n FROM camps WHERE org = ?1'); if (n.n >= MAX_CAMPS) return bad('too_many');
  const r = campFields(x.b); if (r.fields) return bad('check', 400, { fields: r.fields });
  const id = newId('c'); await newCampSt(x.q, id, r.c, r.d, x.t).run(); return json({ ok: true, camp: (await getCamp(x.q, id)).out });
}
const again = async x => json({ ok: true, camp: (await getCamp(x.q, x.camp.row.id)).out });
async function saveCamp(x) {
  const o = x.camp.row, r = campFields(x.b, { name: o.name, start: o.start, end: o.fin, d: JSON.parse(o.d) }); if (r.fields) return bad('check', 400, { fields: r.fields });
  await x.q.run('UPDATE camps SET name = ?3, start = ?4, fin = ?5, d = ?6 WHERE org = ?1 AND id = ?2', o.id, r.c.name, r.c.start, r.c.end, JSON.stringify(r.d)); return again(x);
}
async function setStatus(x) {
  const s = x.b.status; if (!['open', 'closed'].includes(s)) return bad('bad_request');
  if (s === 'open') { const need = []; if (!x.camp.groups.length) need.push('groups'); if (addDays(x.camp.row.fin, 1) < new Date(x.t).toISOString().slice(0, 10)) need.push('dates'); if (need.length) return bad('not_ready', 409, { need }); }
  await x.q.run('UPDATE camps SET status = ?3 WHERE org = ?1 AND id = ?2', x.camp.row.id, s); return again(x);
}
/* last year's camp again: same weekdays (52 weeks later), as a draft, with none of the kids */
async function copyCamp(x) {
  const o = x.camp.row, d = JSON.parse(o.d), today = new Date(x.t).toISOString().slice(0, 10), id = newId('c'); let by = 364; while (addDays(o.start, by) < today) by += 364;
  const mv = v => (v ? addDays(v, by) : ''), w = x.camp.waiver, wid = w ? newId('w') : null; d.payBy = mv(d.payBy);
  await x.q.batch([newCampSt(x.q, id, { name: o.name, start: mv(o.start), end: mv(o.fin) }, d, x.t, wid), ...(w ? [newWaiverSt(x.q, wid, id, w.body, x.t)] : []),
    ...x.camp.groups.map((g, i) => { const gd = JSON.parse(g.d); gd.start = mv(gd.start); gd.end = mv(gd.end); return newGroupSt(x.q, newId('g'), id, { d: gd, price: g.price, cap: g.cap }, i); })]);
  return json({ ok: true, camp: (await getCamp(x.q, id)).out });
}
async function deleteCamp(x) {
  const n = s => line(s, 80).toLowerCase(); if (n(x.b.name) !== n(x.camp.row.name)) return bad('name_mismatch');
  await x.q.batch([x.q.st('DELETE FROM healthlog WHERE org = ?1 AND kid IN (SELECT id FROM kids WHERE org = ?1 AND camp = ?2)', x.camp.row.id), x.q.st('DELETE FROM camps WHERE org = ?1 AND id = ?2', x.camp.row.id)]);   // groups, waivers, sign-ups and kids go with it
  return json({ ok: true });
}
/* a waiver is never changed: new words make a new version, and earlier sign-ups keep the one they signed */
async function saveWaiver(x) {
  const text = para(x.b.text, 100000), cur = x.camp.waiver, id = x.camp.row.id;
  if (!text) await x.q.run('UPDATE camps SET waiver = NULL WHERE org = ?1 AND id = ?2', id);
  else if (!cur || cur.body !== text) { const w = newId('w'); await x.q.batch([newWaiverSt(x.q, w, id, text, x.t), x.q.st('UPDATE camps SET waiver = ?3 WHERE org = ?1 AND id = ?2', id, w)]); }
  return again(x);
}
async function makeGroup(x) {
  if (x.camp.groups.length >= MAX_GROUPS) return bad('too_many');
  const g = groupFields(x.b); if (g.fields) return bad('check', 400, { fields: g.fields });
  const id = newId('g'); await newGroupSt(x.q, id, x.camp.row.id, g, x.t).run(); return json({ ok: true, group: groupOut(await x.q.first('SELECT * FROM cgroups WHERE org = ?1 AND id = ?2', id)) });
}
async function saveGroup(x) {
  const g = groupFields(x.b); if (g.fields) return bad('check', 400, { fields: g.fields });
  const r = await x.q.run('UPDATE cgroups SET d = ?3, price = ?4, cap = ?5 WHERE org = ?1 AND id = ?2 AND taken <= ?5', x.group.id, JSON.stringify(g.d), g.price, g.cap);
  const now = await x.q.first('SELECT * FROM cgroups WHERE org = ?1 AND id = ?2', x.group.id); if (!now) return gone();
  return r.meta.changes ? json({ ok: true, group: groupOut(now) }) : bad('cap_low', 409, { taken: now.taken });
}
async function deleteGroup(x) {
  const r = await x.q.run('DELETE FROM cgroups WHERE org = ?1 AND id = ?2 AND NOT EXISTS (SELECT 1 FROM kids WHERE org = ?1 AND grp = ?2)', x.group.id); return r.meta.changes ? json({ ok: true }) : bad('group_in_use', 409);
}

/* ---------- payments ---------- */
const HOW = ['etransfer', 'cash', 'other'];
const payOut = p => ({ id: p.id, amt: p.amt, how: p.how, day: p.day, ref: p.ref });
/* what each family owes and has paid */
async function families(q, kids, camp) {
  const f = {}; kids.forEach(k => { const o = f[k.signup] = f[k.signup] || { owed: 0, paid: 0 }; if (k.status === 'in') o.owed += k.price - k.off; });
  (camp ? await q.all('SELECT signup, SUM(amt) AS n FROM pays WHERE org = ?1 AND camp = ?2 GROUP BY signup', camp) : await q.all('SELECT signup, SUM(amt) AS n FROM pays WHERE org = ?1 GROUP BY signup')).forEach(r => { if (f[r.signup]) f[r.signup].paid = r.n; });
  return f;
}
const family = async (q, signup) => { const r = await q.first("SELECT (SELECT COALESCE(SUM(price - off), 0) FROM kids WHERE org = ?1 AND signup = ?2 AND status = 'in') AS owed, (SELECT COALESCE(SUM(amt), 0) FROM pays WHERE org = ?1 AND signup = ?2) AS paid", signup); return { owed: r.owed, paid: r.paid }; };
function payFields(b) { const f = {}; if (!HOW.includes(b.how)) f.how = 'Pick how it was paid'; if (!isDay(b.day)) f.day = 'Check the date'; return f; }
/* one tap: adds whatever is still owed. The database works that out and saves it in one step, so two taps or two phones can't do it twice */
async function markPaid(x) {
  const f = payFields(x.b); if (Object.keys(f).length) return bad('check', 400, { fields: f }); const id = newId('p'), s = x.kid.signup;
  await x.q.run("INSERT INTO pays (id, org, camp, signup, amt, how, day, ref, uid, at) SELECT ?2, ?1, s.camp, s.id, s.due, ?4, ?5, '', ?6, ?7 FROM (SELECT id, camp, (SELECT COALESCE(SUM(price - off), 0) FROM kids WHERE org = ?1 AND signup = ?3 AND status = 'in') - (SELECT COALESCE(SUM(amt), 0) FROM pays WHERE org = ?1 AND signup = ?3) AS due FROM signups WHERE org = ?1 AND id = ?3) s WHERE s.due > 0", id, s, x.b.how, x.b.day, x.u.id, x.t);
  const p = await x.q.first('SELECT * FROM pays WHERE org = ?1 AND id = ?2', id); return json(Object.assign({ ok: true, fam: await family(x.q, s) }, p ? { pay: payOut(p) } : {}));
}
/* part of it, or a refund. The one-time id makes a second tap the same payment */
async function addPay(x) {
  const b = x.b, s = x.kid.signup; if (!/^[a-f0-9]{32}$/.test(b.once || '')) return bad('bad_request');
  const f = payFields(b); if (!Number.isInteger(b.amt) || !b.amt || Math.abs(b.amt) > 1000000) f.amt = 'Enter an amount, like 50 or 62.50'; if (Object.keys(f).length) return bad('check', 400, { fields: f });
  if ((await x.q.first('SELECT COUNT(*) AS n FROM pays WHERE org = ?1 AND signup = ?2', s)).n >= MAX_PAYS) return bad('too_many');
  const id = 'p' + (await sha('pay:' + x.q.org + ':' + s + ':' + b.once)).slice(0, 16);
  await x.q.run('INSERT INTO pays (id, org, camp, signup, amt, how, day, ref, uid, at) VALUES (?2, ?1, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10) ON CONFLICT(id) DO NOTHING', id, x.kid.camp, s, b.amt, b.how, b.day, line(b.ref, 120), x.u.id, x.t);
  return json({ ok: true, fam: await family(x.q, s) });
}
async function switchPay(x) { if (!HOW.includes(x.b.how)) return bad('bad_request'); await x.q.run('UPDATE pays SET how = ?3 WHERE org = ?1 AND id = ?2', x.pay.id, x.b.how); return json({ ok: true }); }
async function dropPay(x) { await x.q.run('DELETE FROM pays WHERE org = ?1 AND id = ?2', x.pay.id); return json({ ok: true, fam: await family(x.q, x.kid.signup) }); }

/* ---------- spots: offer, yes, take back, take out, put back ---------- */
/* what is pressed, from which state: [new state, change in spots taken, change in the line] */
const MOVES = { offer: { wait: ['offer', 1, -1] }, yes: { offer: ['in', 0, 0] }, no: { offer: ['out', -1, 0] }, back: { offer: ['wait', -1, 1] }, out: { in: ['out', -1, 0], wait: ['out', 0, -1], offer: ['out', -1, 0] }, in: { out: ['in', 1, 0] }, wait: { out: ['wait', 0, 1] } };
/* the child and the group's counts change together, and only if the child is still in the state the button was for. Going past
   the limit breaks the group's CHECK, which undoes all of it. until: when an offer ends. live: the offer must still be open now */
async function move(q, k, what, from, o = {}) {
  const m = MOVES[what] && MOVES[what][from]; if (!m) return 'changed';
  const still = " AND EXISTS (SELECT 1 FROM kids WHERE org = ?1 AND id = ?3 AND status = ?4 AND (?5 = 0 OR offer > ?5))", now = o.live || 0;
  const st = [q.st('UPDATE cgroups SET cap = CASE WHEN ?8 = 1 AND taken + ?6 > cap THEN cap + 1 ELSE cap END, taken = taken + ?6, waiting = waiting + ?7 WHERE org = ?1 AND id = ?2' + still, k.grp, k.id, from, now, m[1], m[2], o.raise ? 1 : 0)];
  /* a waiting child gets the sibling discount if a brother or sister already has a spot */
  if (what === 'offer') st.push(q.st("UPDATE kids SET off = CASE WHEN EXISTS (SELECT 1 FROM kids b WHERE b.org = ?1 AND b.signup = ?4 AND b.id != ?2 AND b.status IN ('in', 'offer')) THEN MIN(price, ?3) ELSE 0 END WHERE org = ?1 AND id = ?2 AND status = 'wait'", k.id, o.sib || 0, k.signup));
  st.push(q.st('UPDATE kids SET status = ?5, offer = ?6, why = ?7 WHERE org = ?1 AND id = ?2 AND status = ?3 AND (?4 = 0 OR offer > ?4)', k.id, from, now, m[0], o.until || null, m[0] === 'out' ? what : null));
  try { const r = await q.batch(st); return r[r.length - 1].meta.changes ? 'ok' : 'changed'; } catch (e) { if (/CHECK/i.test(String(e && e.message))) return 'full'; throw e; }
}
/* offers nobody answered in time: back to their place in line. The old end time stays, so the organizer can see it was missed */
const lapse = (q, t) => q.batch([
  q.st("UPDATE cgroups SET taken = taken - (SELECT COUNT(*) FROM kids k WHERE k.org = ?1 AND k.grp = cgroups.id AND k.status = 'offer' AND k.offer <= ?2), waiting = waiting + (SELECT COUNT(*) FROM kids k WHERE k.org = ?1 AND k.grp = cgroups.id AND k.status = 'offer' AND k.offer <= ?2) WHERE org = ?1 AND id IN (SELECT grp FROM kids WHERE org = ?1 AND status = 'offer' AND offer <= ?2)", t),
  q.st("UPDATE kids SET status = 'wait' WHERE org = ?1 AND status = 'offer' AND offer <= ?2", t)]);
/* one more private link to this family's page. Only its hash is kept, so it is shown once */
async function freshLink(x) { const t = rand(20); await x.q.run('INSERT INTO links (id, org, signup, at) VALUES (?2, ?1, ?3, ?4)', await sha('plink:' + t), x.kid.signup, x.t); return x.url.origin + '/p/' + t; }
async function moveSpot(x) {
  const { do: what, from } = x.b; if (!Object.hasOwn(MOVES, String(what)) || what === 'no') return bad('bad_request');
  const o = { raise: x.b.raise === true }; if (what === 'offer') { await lapse(x.q, x.t); o.until = x.t + OFFER_HOURS * 3600000; const c = await x.q.first('SELECT d FROM camps WHERE org = ?1 AND id = ?2', x.kid.camp); o.sib = JSON.parse(c.d).sib || 0; }
  const r = await move(x.q, x.kid, what, String(from), o); if (r !== 'ok') return bad(r, 409);
  return json(Object.assign({ ok: true }, what === 'offer' ? { until: o.until, link: await freshLink(x) } : {}));
}

/* ---------- everything the Excel file needs. Nothing about health, not even that there is a note ---------- */
async function exportCamp(x) {
  const id = x.camp.row.id, c = x.camp.out, k = await x.q.all('SELECT id, signup, grp, first, last, dob, status, price, off, answers, seq FROM kids WHERE org = ?1 AND camp = ?2 ORDER BY last COLLATE NOCASE, first COLLATE NOCASE, id', id), s = await x.q.all('SELECT id, d, signed, created FROM signups WHERE org = ?1 AND camp = ?2 ORDER BY created', id), p = await x.q.all('SELECT * FROM pays WHERE org = ?1 AND camp = ?2 ORDER BY day, at', id), f = await families(x.q, k, id);
  return json({ camp: { name: c.name, start: c.start, end: c.end, qs: c.qs.map(q => ({ id: q.id, label: q.label })), groups: c.groups.map(g => ({ id: g.id, name: g.name })) },
    kids: k.map(r => ({ id: r.id, signup: r.signup, group: r.grp, first: r.first, last: r.last, dob: r.dob, status: r.status, price: r.price - r.off, answers: JSON.parse(r.answers), at: Math.floor(r.seq / 10) })),
    families: s.map(r => { const d = JSON.parse(r.d), g = r.signed ? JSON.parse(r.signed) : null; return Object.assign({ id: r.id, parent: d.parent, ec: d.ec || null, pickup: d.pickup || '', at: r.created, signed: g ? { name: g.name, rel: g.rel, at: g.at } : null }, f[r.id] || { owed: 0, paid: 0 }); }),
    pays: p.map(r => Object.assign({ signup: r.signup }, payOut(r))) });
}

/* ---------- people (health notes are only ever a yes or no here) ---------- */
const kidOut = (k, club) => Object.assign({ id: k.id, camp: k.camp, group: k.grp, signup: k.signup, first: k.first, last: k.last, dob: k.dob, status: k.status, at: k.seq, health: !!k.hashn }, k.status === 'offer' ? { until: k.offer } : k.status === 'wait' && k.offer ? { missed: true } : k.status === 'out' && k.why ? { why: k.why } : {}, club.perms.pay ? { price: k.price, off: k.off } : {});
const KID = "id, camp, grp, signup, first, last, dob, status, seq, price, off, offer, why, hn IS NOT NULL AS hashn";
async function listPeople(x) {
  const camp = x.url.searchParams.get('camp') || '';
  const k = camp ? await x.q.all('SELECT ' + KID + ' FROM kids WHERE org = ?1 AND camp = ?2 ORDER BY first COLLATE NOCASE, last COLLATE NOCASE, id', camp) : await x.q.all('SELECT ' + KID + ' FROM kids WHERE org = ?1 ORDER BY first COLLATE NOCASE, last COLLATE NOCASE, id LIMIT 5000');
  /* the parent's name, because an e-transfer comes from them. No phone or email in the list */
  const by = {}; (camp ? await x.q.all("SELECT id, d ->> '$.parent.name' AS n FROM signups WHERE org = ?1 AND camp = ?2", camp) : await x.q.all("SELECT id, d ->> '$.parent.name' AS n FROM signups WHERE org = ?1")).forEach(r => { by[r.id] = r.n; });
  const out = { people: k.map(r => Object.assign(kidOut(r, x.club), { by: by[r.signup] || '' })) }; if (x.club.perms.pay) out.fams = await families(x.q, k, camp);
  if (camp) out.open = Object.fromEntries((await x.q.all('SELECT id, cap - taken AS n FROM cgroups WHERE org = ?1 AND camp = ?2', camp)).map(g => [g.id, g.n]));   // spots free in each group
  return json(out);
}
async function onePerson(x) {
  const k = x.kid, s = await x.q.first('SELECT * FROM signups WHERE org = ?1 AND id = ?2', k.signup), sib = await x.q.all('SELECT ' + KID + ' FROM kids WHERE org = ?1 AND signup = ?2 ORDER BY seq', k.signup), w = s.waiver ? await x.q.first('SELECT body FROM waivers WHERE org = ?1 AND id = ?2', s.waiver) : null, d = JSON.parse(s.d);
  const c = await getCamp(x.q, k.camp), pos = k.status === 'wait' ? (await x.q.first("SELECT COUNT(*) AS n FROM kids WHERE org = ?1 AND grp = ?2 AND status = 'wait' AND seq < ?3", k.grp, k.seq)).n + 1 : null;
  const money = x.club.perms.pay ? { owed: owedOf(sib), pays: (await x.q.all('SELECT * FROM pays WHERE org = ?1 AND signup = ?2 ORDER BY day, at', k.signup)).map(payOut) } : {};
  return json(Object.assign({ person: Object.assign(kidOut(Object.assign({ hashn: k.hn != null }, k), x.club), { pos, answers: JSON.parse(k.answers) }), parent: d.parent, ec: d.ec, pickup: d.pickup, qs: c.out.qs, family: sib.filter(r => r.id !== k.id).map(r => kidOut(r, x.club)), signed: s.signed ? Object.assign(JSON.parse(s.signed), { text: w ? w.body : '' }) : null }, money));
}
async function openHealth(x) {
  if (!x.kid.hn) return json({ allergies: '', health: '' });
  if (!(await healthKey(x.env))) return bad('not_set_up', 503);
  await x.q.run('INSERT INTO healthlog (id, org, kid, uid, at) VALUES (?2, ?1, ?3, ?4, ?5)', newId('h'), x.kid.id, x.u.id, x.t);   // written down first, so it can't be opened without a trace
  try { const h = await unseal(x.env, x.club.id, x.kid.id, x.kid.hn); return json({ allergies: h.a || '', health: h.h || '' }); } catch (e) { return bad('cant_open', 500); }
}
const owedOf = kids => kids.reduce((n, k) => n + (k.status === 'in' ? k.price - k.off : 0), 0);

/* ---------- backup and restore ---------- */
async function backup(x) {
  const q = x.q, [c, g, w, s, k, p] = [await q.all('SELECT * FROM camps WHERE org = ?1'), await q.all('SELECT * FROM cgroups WHERE org = ?1 ORDER BY sort, id'), await q.all('SELECT * FROM waivers WHERE org = ?1'), await q.all('SELECT * FROM signups WHERE org = ?1 ORDER BY created'), await q.all('SELECT id, camp, signup, grp, first, last, dob, status, price, off, answers, seq FROM kids WHERE org = ?1 ORDER BY seq'), await q.all('SELECT * FROM pays WHERE org = ?1 ORDER BY at')];
  return json({ app: APP_KIND, v: 1, at: x.t, club: { name: x.club.name, color: x.club.color }, note: 'Health notes are left out on purpose.',
    camps: c.map(r => ({ name: r.name, start: r.start, end: r.fin, d: JSON.parse(r.d), waiver: r.waiver, waivers: w.filter(y => y.camp === r.id).map(y => ({ id: y.id, text: y.body, at: y.at })), groups: g.filter(y => y.camp === r.id).map(y => Object.assign({ id: y.id, price: y.price, cap: y.cap }, JSON.parse(y.d))),
      signups: s.filter(y => y.camp === r.id).map(y => ({ id: y.id, d: JSON.parse(y.d), waiver: y.waiver, signed: y.signed ? JSON.parse(y.signed) : null, at: y.created })), kids: k.filter(y => y.camp === r.id).map(y => ({ signup: y.signup, group: y.grp, first: y.first, last: y.last, dob: y.dob, status: y.status === 'offer' ? 'wait' : y.status, price: y.price, off: y.off, answers: JSON.parse(y.answers), at: y.seq })), pays: p.filter(y => y.camp === r.id).map(y => ({ signup: y.signup, amt: y.amt, how: y.how, day: y.day, ref: y.ref, at: y.at })) })) });
}
/* a backup always comes back as new draft camps beside the ones there; every value is checked again, because a file can be edited */
async function restore(x) {
  const b = x.b, no = () => bad('not_a_backup'); if (b.app !== APP_KIND || b.v !== 1 || !Array.isArray(b.camps) || !b.camps.length) return no();
  const have = await x.q.first('SELECT COUNT(*) AS n FROM camps WHERE org = ?1'); if (have.n + b.camps.length > MAX_CAMPS) return bad('too_many');
  const st = [], arr = v => (Array.isArray(v) ? v.filter(isObj) : []); let people = 0;
  for (const c of b.camps) {
    if (!isObj(c) || typeof c.name !== 'string') return no();
    const r = campFields(Object.assign({}, isObj(c.d) ? c.d : {}, { name: c.name, start: c.start, end: c.end })); if (r.fields) return no();
    const id = newId('c'), wid = {}, gid = {}, sid = {}, S = [], K = [], P = [], n = {};
    arr(c.waivers).forEach(w => { wid[w.id] = newId('w'); });
    const groups = arr(c.groups).slice(0, MAX_GROUPS).map(g => { const f = groupFields(g); if (f.fields) return null; f.id = gid[g.id] = newId('g'); n[f.id] = { in: 0, wait: 0 }; return f; }); if (groups.includes(null)) return no();
    for (const s of arr(c.signups)) { const d = contactFields(isObj(s.d) ? s.d : {}, {}).d; sid[s.id] = newId('s'); const g = isObj(s.signed) ? { name: line(s.signed.name, 80), rel: line(s.signed.rel, 40), at: Number(s.signed.at) || 0, kids: arr1(s.signed.kids), strokes: strokes(s.signed.strokes) || [], typed: s.signed.typed === true, restored: true } : null; S.push([sid[s.id], 'r' + rand(32), JSON.stringify(d), wid[s.waiver] || null, g ? JSON.stringify(g) : null, Number(s.at) || x.t]); }
    for (const k of arr(c.kids)) { const g = gid[k.group], s = sid[k.signup], stt = k.status === 'in' || k.status === 'wait' ? k.status : 'out'; if (!g || !s || !isDay19(k.dob) || !cents(k.price) || !cents(k.off)) return no(); if (stt !== 'out') n[g][stt]++; K.push([newId('k'), s, g, line(k.first, 40), line(k.last, 60), k.dob, stt, k.price, k.off, JSON.stringify(isObj(k.answers) ? Object.fromEntries(Object.entries(k.answers).slice(0, MAX_QUESTIONS).map(([a, v]) => [line(a, 12), line(v, 300)])) : {}), Number(k.at) || x.t]); }
    for (const y of arr(c.pays)) { if (!sid[y.signup] || !Number.isInteger(y.amt) || !y.amt || Math.abs(y.amt) > 1000000 || Object.keys(payFields(y)).length) return no(); P.push([newId('p'), sid[y.signup], y.amt, y.how, y.day, line(y.ref, 120), Number(y.at) || x.t]); }
    people += K.length;
    st.push(newCampSt(x.q, id, r.c, r.d, x.t, wid[c.waiver]));
    /* lists go in as one JSON value each, so a big camp is a handful of statements */
    if (Object.keys(wid).length) st.push(x.q.st('INSERT INTO waivers (id, org, camp, body, at) SELECT value->>0, ?1, ?2, value->>1, value->>2 FROM json_each(?3)', id, JSON.stringify(arr(c.waivers).map(w => [wid[w.id], para(w.text, 100000), Number(w.at) || x.t]))));
    groups.forEach((g, i) => { g.cap = Math.max(g.cap, n[g.id].in); st.push(newGroupSt(x.q, g.id, id, g, i, n[g.id].in, n[g.id].wait)); });
    if (S.length) st.push(x.q.st('INSERT INTO signups (id, org, camp, th, d, waiver, signed, created) SELECT value->>0, ?1, ?2, value->>1, value->>2, value->>3, value->>4, value->>5 FROM json_each(?3)', id, JSON.stringify(S)));
    if (K.length) st.push(x.q.st('INSERT INTO kids (id, org, camp, signup, grp, first, last, dob, status, price, off, answers, seq) SELECT value->>0, ?1, ?2, value->>1, value->>2, value->>3, value->>4, value->>5, value->>6, value->>7, value->>8, value->>9, value->>10 FROM json_each(?3)', id, JSON.stringify(K)));
    if (P.length) st.push(x.q.st('INSERT INTO pays (id, org, camp, signup, amt, how, day, ref, uid, at) SELECT value->>0, ?1, ?2, value->>1, value->>2, value->>3, value->>4, value->>5, ?4, value->>6 FROM json_each(?3)', id, JSON.stringify(P), x.u.id));
  }
  await x.q.batch(st); return json({ ok: true, camps: b.camps.length, people });
}
const arr1 = v => (Array.isArray(v) ? v : []).slice(0, MAX_KIDS).map(t => line(t, 110));
const isDay19 = v => typeof v === 'string' && /^(19|20)\d\d-\d\d-\d\d$/.test(v) && !isNaN(Date.parse(v)) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;

/* ---------- the parent page ---------- */
const digits = s => (s.match(/\d/g) || []).length;
function contactFields(b, ask) {
  const f = {}, p = isObj(b.parent) ? b.parent : {}, e = isObj(b.ec) ? b.ec : {}, d = { parent: { name: line(p.name, 80), email: line(p.email, 200).toLowerCase(), phone: line(p.phone, 30) }, ec: { name: line(e.name, 80), phone: line(e.phone, 30), rel: line(e.rel, 40) }, pickup: line(b.pickup, 300) };
  if (!d.parent.name) f['parent.name'] = 'Enter your name'; if (!EMAIL_RE.test(d.parent.email)) f['parent.email'] = 'Check your email address'; if (digits(d.parent.phone) < 7) f['parent.phone'] = 'Enter a phone number';
  if (ask.ec) { if (!d.ec.name) f['ec.name'] = 'Enter an emergency contact'; if (digits(d.ec.phone) < 7) f['ec.phone'] = 'Enter their phone number'; }
  if (ask.pickup && !d.pickup) f.pickup = 'Say who may pick up';
  return { d, f };
}
/* a signature is lines of whole-number points, never a picture, so it can't carry anything else */
function strokes(v) {
  if (!Array.isArray(v) || !v.length || v.length > 80) return null; let n = 0;
  for (const s of v) { if (!Array.isArray(s)) return null; for (const p of s) { if (!Array.isArray(p) || p.length !== 2 || !p.every(z => Number.isInteger(z) && z >= 0 && z <= 1000) || ++n > 4000) return null; } }
  return n >= 5 ? v : null;
}
async function campBySlug(env, slug) {
  const r = await sys(env, 'find camp by link', "SELECT id, org FROM camps WHERE slug = ?1 AND status IN ('open', 'closed')", slug).first(); if (!r) return null;
  const q = scoped(env, r.org), camp = await getCamp(q, r.id), o = await env.DB.prepare('SELECT id, name, color, logov, payto FROM orgs WHERE id = ?1').bind(r.org).first(); return camp && o ? { q, camp, o } : null;
}
const isOver = (env, c) => addDays(c.fin, 1) < new Date(nowMs(env)).toISOString().slice(0, 10);   // a day of slack for time zones
async function publicApi(request, env, path) {
  let m = /^c\/([a-z0-9-]{3,60})(\/signup)?$/.exec(path);
  if (m) {
    const c = await campBySlug(env, m[1]); if (!c) return gone();
    if (!m[2]) return request.method === 'GET' ? json(Object.assign(publicCamp(c.camp.out, c.o), { over: isOver(env, c.camp.row) })) : gone();
    return request.method === 'POST' ? signUp(request, env, c) : gone();
  }
  m = /^p\/([a-f0-9]{40})$/.exec(path); if (m && request.method === 'GET') return parentStatus(request, env, m[1]);
  m = /^p\/([a-f0-9]{40})\/offer$/.exec(path); if (m && request.method === 'POST') return answerOffer(request, env, m[1]);
  return gone();
}
async function signUp(request, env, { q, camp, o }) {
  const { b, err } = await body(request, MAX_FORM); if (err) return err;
  const c = camp.out, t = nowMs(env); if (!/^[a-f0-9]{32}$/.test(b.once || '')) return bad('bad_request');
  /* the private link comes from the form's one-time id, so sending the same form again always leads to the same sign-up */
  const token = (await sha('par:' + camp.row.id + ':' + b.once)).slice(0, 40), th = await sha('plink:' + token), had = () => q.first('SELECT id FROM signups WHERE org = ?1 AND th = ?2', th);
  if (await had()) return json({ ok: true, already: true, token });
  if (!(await allow(env, 'su:' + camp.row.id + ':' + ip(request), FORM_BURST, FORM_WINDOW))) return bad('slow_down', 429);
  if (line(b.website, 10)) return bad('blocked');   // the hidden box. Never a false "you're in": a real parent's browser may have filled it
  if (c.status !== 'open' || isOver(env, camp.row)) return bad('closed', 409);
  const { d, f } = contactFields(b, c.ask); if (!c.ask.ec) d.ec = null; if (!c.ask.pickup) d.pickup = '';
  const kids = Array.isArray(b.kids) ? b.kids : []; if (!kids.length || kids.length > MAX_KIDS) f.kids = 'Sign up 1 to ' + MAX_KIDS + ' kids at a time';
  const today = new Date(t).toISOString().slice(0, 10), rows = []; let paidSpots = 0;
  kids.slice(0, MAX_KIDS).forEach((k, i) => {
    k = isObj(k) ? k : {}; const e = (n, msg) => { f['kid' + i + '.' + n] = msg; }, r = { id: newId('k'), first: line(k.first, 40), last: line(k.last, 60), dob: k.dob, wait: k.wait === true, answers: {}, a: c.ask.allergies ? para(k.allergies, 1000) : '', h: c.ask.health ? para(k.health, 1000) : '' };
    if (!r.first) e('first', 'Enter a first name'); if (!r.last) e('last', 'Enter a last name');
    if (!isDay19(r.dob) || r.dob > today || r.dob < addDays(today, -36525)) e('dob', 'Check the date of birth');
    const g = c.groups.find(y => y.id === k.group); if (!g) e('group', 'Choose a group'); else { r.g = g; r.price = g.price; r.off = !r.wait && paidSpots++ ? Math.min(g.price, c.sib) : 0; }
    const an = isObj(k.answers) ? k.answers : {}; c.qs.forEach(z => { const v = line(an[z.id], 300); if (z.req && !v) e(z.id, 'Answer this one'); else if (v && ((z.type === 'yesno' && !['Yes', 'No'].includes(v)) || (z.type === 'choice' && !z.opts.includes(v)))) e(z.id, 'Pick one'); else if (v) r.answers[z.id] = v; });
    rows.push(r);
  });
  let signed = null;
  if (c.waiver) {
    if (b.waiver !== c.waiver.id) return bad('waiver_changed', 409, { waiver: { id: c.waiver.id, text: c.waiver.text } });
    const s = isObj(b.sign) ? b.sign : {}, typed = s.typed === true; signed = { name: line(s.name, 80), rel: line(s.rel, 40), at: t, kids: rows.map(r => r.first + ' ' + r.last), strokes: typed ? [] : strokes(s.strokes), typed };
    if (!signed.name) f['sign.name'] = 'Type your full name'; if (!signed.rel) f['sign.rel'] = 'Say how you are related'; if (!signed.strokes) f['sign.strokes'] = 'Sign in the box';
  } else if (b.waiver) return bad('waiver_changed', 409, { waiver: null });
  if (Object.keys(f).length) return bad('check', 400, { fields: f });
  if (rows.some(r => r.a || r.h) && !(await healthKey(env))) return bad('not_set_up', 503);
  const id = newId('s'), take = {}, wait = {}; rows.forEach(r => { const m = r.wait ? wait : take; m[r.g.id] = (m[r.g.id] || 0) + 1; });
  const st = [q.st('INSERT INTO signups (id, org, camp, th, d, waiver, signed, created) VALUES (?2, ?1, ?3, ?4, ?5, ?6, ?7, ?8)', id, camp.row.id, th, JSON.stringify(d), signed ? c.waiver.id : null, signed ? JSON.stringify(signed) : null, t)];
  for (const [i, r] of rows.entries()) st.push(q.st('INSERT INTO kids (id, org, camp, signup, grp, first, last, dob, status, price, off, answers, hn, seq) VALUES (?2, ?1, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)', r.id, camp.row.id, id, r.g.id, r.first, r.last, r.dob, r.wait ? 'wait' : 'in', r.price, r.off, JSON.stringify(r.answers), r.a || r.h ? await seal(env, q.org, r.id, { a: r.a, h: r.h }) : null, t * 10 + i));
  /* going past the limit breaks the group's CHECK, and then the database undoes the whole sign-up. With a waitlist the group counts as full */
  for (const g in take) st.push(q.st('UPDATE cgroups SET taken = CASE WHEN waiting > 0 THEN cap + 1 ELSE taken + ?3 END WHERE org = ?1 AND id = ?2', g, take[g]));
  for (const g in wait) st.push(q.st('UPDATE cgroups SET waiting = waiting + ?3 WHERE org = ?1 AND id = ?2', g, wait[g]));
  try { await q.batch(st); } catch (e) {
    if (await had()) return json({ ok: true, already: true, token });   // two taps at the same moment: the other one got in first
    const now = await getCamp(q, camp.row.id); if (!now) return gone();
    const full = Object.keys(take).filter(g => { const y = now.out.groups.find(z => z.id === g); return !y || y.left < take[g]; });
    if (full.length) return bad('full', 409, { groups: full, left: Object.fromEntries(now.out.groups.map(g => [g.id, g.left])) });
    return bad('try_again', 503);
  }
  return json({ ok: true, token });
}
const byLink = async (env, token) => sys(env, 'find sign up by link', 'SELECT id, org, camp FROM signups WHERE th = ?1 UNION SELECT s.id, s.org, s.camp FROM links l JOIN signups s ON s.id = l.signup WHERE l.id = ?1', await sha('plink:' + token)).first();
/* the parent's yes or no to an offered spot. It takes a tap: mail scanners open links by themselves */
async function answerOffer(request, env, token) {
  if (!(await allow(env, 'ps:' + ip(request), 300, 600000))) return bad('slow_down', 429); const { b, err } = await body(request, 2000); if (err) return err;
  const r = await byLink(env, token); if (!r) return gone(); if (typeof b.yes !== 'boolean') return bad('bad_request');
  const q = scoped(env, r.org), get = () => q.first('SELECT * FROM kids WHERE org = ?1 AND signup = ?2 AND id = ?3', r.id, String(b.kid)), k = await get(); if (!k) return gone();
  if (k.status === 'offer' && (await move(q, k, b.yes ? 'yes' : 'no', 'offer', { live: nowMs(env) })) === 'ok') return json({ ok: true });
  const now = await get(); return now && (b.yes ? now.status === 'in' : now.status === 'out') ? json({ ok: true }) : bad('offer_over', 409);   // a second tap gets the same answer
}
async function parentStatus(request, env, token) {
  if (!(await allow(env, 'ps:' + ip(request), 300, 600000))) return bad('slow_down', 429);
  const r = await byLink(env, token); if (!r) return gone();
  const q = scoped(env, r.org), camp = await getCamp(q, r.camp), o = await env.DB.prepare('SELECT id, name, color, logov, payto FROM orgs WHERE id = ?1').bind(r.org).first(), s = await q.first('SELECT * FROM signups WHERE org = ?1 AND id = ?2', r.id), kids = await q.all('SELECT * FROM kids WHERE org = ?1 AND signup = ?2 ORDER BY seq', r.id);
  const c = camp.out, out = []; for (const k of kids) { if (k.status === 'offer' && k.offer <= nowMs(env)) k.status = 'wait'; out.push({ first: k.first, last: k.last, group: k.grp, status: k.status, price: k.price - k.off, id: k.status === 'offer' ? k.id : undefined, until: k.status === 'offer' ? k.offer : undefined, pos: k.status === 'wait' ? (await q.first("SELECT COUNT(*) AS n FROM kids WHERE org = ?1 AND grp = ?2 AND status = 'wait' AND seq < ?3", k.grp, k.seq)).n + 1 : null }); }
  const p = publicCamp(c, o); p.camp.waiver = null; const g = s.signed ? JSON.parse(s.signed) : null;
  return json(Object.assign(p, { kids: out, owed: owedOf(kids), paid: (await family(q, r.id)).paid, pay: { to: c.etransfer ? o.payto : '', cash: c.cash, by: c.payBy, note: c.payNote }, email: JSON.parse(s.d).parent.email, signed: g ? { name: g.name, at: g.at } : null }));
}

/* ---------- the app files from D1 ---------- */
let appCache = null, appChecked = 0; const picMemo = new Map();
async function loadApp(db) {
  if (appCache && Date.now() - appChecked < 15000) return appCache;
  const m = await db.prepare("SELECT v FROM appmeta WHERE k = 'cur'").first(); appChecked = Date.now(); if (!m) return (appCache = null);
  const cur = JSON.parse(m.v); if (appCache && appCache.ver === cur.ver) return appCache;
  const rows = (await db.prepare('SELECT d FROM apppart WHERE ver = ?1 ORDER BY i').bind(cur.ver).all()).results || []; if (rows.length !== cur.n) return appCache;
  try { const b = JSON.parse(rows.map(r => r.d).join('')); b.ver = cur.ver; appCache = b; picMemo.clear(); } catch (e) {}
  return appCache;
}
const pic = (app, k) => { if (!picMemo.has(k)) picMemo.set(k, b64bytes(app[k])); return res(picMemo.get(k), 'image/png'); };
const escHtml = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* only scripts whose fingerprint was taken when the app was built may run */
/* no-transform: Cloudflare must send pages as they are. Without it, it adds its visitor-counting script to them, private pages included */
const AS_IS = ', no-transform';
const guard = hashes => ({ 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'none'; script-src 'self' " + (hashes || []).join(' ') + "; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" });
const ADMIN_PAGE = `<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><title>CampTally admin</title>
<body style="font-family:-apple-system,sans-serif;max-width:480px;margin:30px auto;padding:0 16px">
<h2>CampTally: manual install</h2><p>Backup only. Updates normally install by themselves from GitHub.</p>
<form method=post enctype=multipart/form-data><p>Password<br><input name=pw type=password autocomplete=off style="width:100%;padding:10px"></p>
<p>app.json file<br><input name=f type=file accept=".json,application/json"></p><p><button style="padding:12px 20px">Install</button></p></form>`;
async function adminInstall(request, env) {
  if (!(await allow(env, 'adm:' + ip(request), 10, 900000))) return res('Too many tries. Wait 15 minutes.', 'text/plain');
  let fd; try { fd = await request.formData(); } catch (e) { return res('No file', 'text/plain'); }
  if (!env.ADMIN_PASSWORD || (await sha('adm:' + fd.get('pw'))) !== (await sha('adm:' + env.ADMIN_PASSWORD))) return res('Wrong password', 'text/plain');
  const f = fd.get('f'); if (!f || typeof f === 'string') return res('No file', 'text/plain');
  const text = await f.text(); let b; try { b = JSON.parse(text); } catch (e) { return res('Not a valid app file', 'text/plain'); }
  if (b.app !== APP_KIND || typeof b.html !== 'string' || !b.build) return res('That is not a CampTally app file', 'text/plain');
  const db = env.DB, PART = 50000, ver = String(b.build).replace(/[^A-Za-z0-9]/g, '').slice(0, 14) + Date.now().toString(36), n = Math.ceil(text.length / PART);
  for (let i = 0; i < n; i += 8) { const st = []; for (let j = i; j < Math.min(n, i + 8); j++) st.push(db.prepare('INSERT OR REPLACE INTO apppart (ver, i, d) VALUES (?1, ?2, ?3)').bind(ver, j, text.slice(j * PART, (j + 1) * PART))); await db.batch(st); }
  await db.prepare("INSERT OR REPLACE INTO appmeta (k, v) VALUES ('cur', ?1)").bind(JSON.stringify({ ver, n })).run();
  await db.prepare('DELETE FROM apppart WHERE ver != ?1').bind(ver).run(); appCache = null;
  return res('Installed ' + b.build, 'text/plain');
}

/* every 5 minutes: offers that ran out go back in line; old health notes, old codes, unused sign-ins and rate-limit counters go */
async function cleanUp(env) {
  const t = nowMs(env), cut = new Date(t - (HEALTH_DAYS + 1) * DAY).toISOString().slice(0, 10);
  await env.DB.batch([sys(env, 'clean up', 'UPDATE kids SET hn = NULL WHERE hn IS NOT NULL AND camp IN (SELECT id FROM camps WHERE fin < ?1)', cut),
    env.DB.prepare('DELETE FROM logins WHERE exp < ?1').bind(t), env.DB.prepare('DELETE FROM rl WHERE w < ?1').bind(t - DAY), env.DB.prepare('DELETE FROM sessions WHERE last < ?1').bind(t - SESSION_DAYS * DAY)]);
  const o = await sys(env, 'offers that ran out', "SELECT DISTINCT org FROM kids WHERE status = 'offer' AND offer <= ?1", t).all(); for (const r of o.results || []) await lapse(scoped(env, r.org), t);
}

async function route(request, env) {
  const url = new URL(request.url), p = url.pathname;
  await ready(env);
  if (p.startsWith('/api/auth/')) return auth(request, env, p.slice(10));
  if (p === '/api/me' || p === '/api/me/profile' || p === '/api/orgs') return account(request, env, p);
  if (p.startsWith('/api/o/')) return organizer(request, env, p.slice(7), url);
  if (p.startsWith('/api/c/') || p.startsWith('/api/p/')) return publicApi(request, env, p.slice(5));
  if (p === '/admin') return request.method === 'POST' ? adminInstall(request, env) : res(ADMIN_PAGE, 'text/html; charset=utf-8', { 'X-Frame-Options': 'DENY' });
  let m = /^\/logo\/(o[a-f0-9]{16})$/.exec(p);
  if (m) { const r = await env.DB.prepare('SELECT logo FROM orgs WHERE id = ?1').bind(m[1]).first(); if (!r || !r.logo) return new Response('Not found', { status: 404 }); const [t, d] = r.logo.split(','); return res(b64bytes(d), 'image/' + t, { 'Cache-Control': 'public, max-age=31536000, immutable', 'Content-Security-Policy': "default-src 'none'" }); }
  const app = await loadApp(env.DB);
  if (p === '/api/health') { const g = await env.DB.prepare("SELECT v FROM appmeta WHERE k = 'ghlast'").first(); return json({ ok: !!app, app: APP_KIND, build: app ? app.build : null, label: app ? app.label : null, loader: LOADER, email: !!(env.EMAIL && env.MAIL_FROM), healthNotes: !!(await healthKey(env)), updater: g ? JSON.parse(g.v) : null }); }
  if (p.startsWith('/api/')) return gone();
  if (!app) return res('<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><body style="font-family:-apple-system,sans-serif;text-align:center;padding:60px 20px"><h2>CampTally</h2><p>Almost ready. The first version is being installed. Try again in a minute.</p>', 'text/html; charset=utf-8', { 'X-Frame-Options': 'DENY' });
  if (p === '/' || p === '/index.html') {
    const etag = '"' + app.ver + '"', h = Object.assign({ ETag: etag, 'Cache-Control': 'no-cache' + AS_IS }, guard(app.csp && app.csp.app)); if (request.headers.get('If-None-Match') === etag) return new Response(null, { status: 304, headers: { ETag: etag, 'Cache-Control': 'no-cache' + AS_IS } });
    return res(app.html, 'text/html; charset=utf-8', h);
  }
  m = /^\/(c|p)\/([a-z0-9-]{3,60})$/.exec(p);
  if (m) {   // the parent page; the camp's name goes in the title so a shared link shows it
    const c = m[1] === 'c' ? await campBySlug(env, m[2]) : null, name = c ? c.camp.row.name + ', ' + c.o.name : 'Camp sign-up', about = c ? 'Sign up for ' + c.camp.row.name : 'Camp sign-up';
    return res(app.parent.replaceAll('__CAMP__', () => escHtml(name)).replaceAll('__ABOUT__', () => escHtml(about)), 'text/html; charset=utf-8', Object.assign({ 'Cache-Control': 'no-store' + AS_IS }, guard(app.csp && app.csp.parent), m[1] === 'p' ? { 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow' } : {}), 200);
  }
  if (p === '/sw.js') return res(app.sw, 'application/javascript; charset=utf-8', { 'Service-Worker-Allowed': '/' });
  if (p === '/manifest.webmanifest') return res(app.manifest, 'application/manifest+json');
  if (p === '/icon.svg') return res(app.icon_svg, 'image/svg+xml', { 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" });
  if (p === '/icon-192.png') return pic(app, 'i192');
  if (p === '/icon-512.png') return pic(app, 'i512');
  if (p === '/apple-touch-icon.png' || p === '/apple-touch-icon-precomposed.png') return pic(app, 'apple');
  return new Response('Not found', { status: 404 });
}
export default {
  async fetch(request, env) {
    try { return await route(request, env); }
    catch (e) { console.error('error', new URL(request.url).pathname.replace(/[a-f0-9]{16,}/g, 'id'), String(e && e.message || e).slice(0, 200)); return bad('server', 500); }   // never the form, the link or a name
  },
  async scheduled(event, env, ctx) { ctx.waitUntil(ready(env).then(() => cleanUp(env))); }
};
