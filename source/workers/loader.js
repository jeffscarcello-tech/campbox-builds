/* CampTally site Worker: sign-in, the organizer API, the parent API, and serving the app from D1 (so app updates never need
   a Worker deploy). Sign-in, rate limits, app serving and manual install are adapted from CrankPulse loader.js (read only original). */

/* ===== Settings ===== */
const LOADER = 't9';
const APP_KIND = 'camptally';
const CODE_MINUTES = 10;          // sign-in code lifetime
const CODE_TRIES = 5;             // guesses allowed per code
const BAD_CODES = 20;             // wrong codes a day for one email address. A phone that has signed in before has its own count
const MAX_DEVICES = 5;            // phones signed in per account
const MAX_PASSKEYS = 10, PK_MINUTES = 5;   // devices that can sign in with Face ID, per account, and how long one try may take
const SESSION_DAYS = 180;         // an unused sign-in ends after this
const MAX_COACHES = 200;          // coaches on the trial list
const MAX_CLUBS = 3, MAX_CAMPS = 200, MAX_GROUPS = 40, MAX_QUESTIONS = 15, MAX_KIDS = 8;
const MAX_FORM = 120000;          // bytes of one sign-up form
const MAX_LINE = 300, MAX_FAMILIES = 3000, MAX_PEOPLE = 5000;   // waiting for one group; sign-ups and kids in one camp
const MAX_LINKS = 30;             // private links kept for one family, besides the first one
const MAX_APP = 6000000;          // bytes of an app file on the install page
const MAX_BACKUP = 1900000;       // bytes of one backup file
const MAX_LOGO = 150000;          // bytes of a club logo
const FORM_TRIES = 200, FORM_BURST = 80, FORM_DAY = 300, FORM_WINDOW = 600000;   // from one address to one camp: forms sent in 10 minutes, kids in 10 minutes (a gym on one Wi-Fi fits), kids a day
const HEALTH_DAYS = 30;           // health notes are deleted this many days after camp
const OFFER_HOURS = 48;           // how long an offered waitlist spot is held
const MAX_PAYS = 60;              // payments kept for one family
const KEEP = [1, 3, 6, 12, 24];   // months the families' details can be kept after camp; 12 unless the organizer picks another
const WARN_DAYS = 14;             // days between the warning and the clean-up
const MAX_HELPERS = 20;
const LATE_DAYS = 14;             // a phone that was offline can still send its check-ins this many days later
const MAIL_LOT = 40, MAIL_LOT_CRON = 150;      // emails sent right after a tap, and on each 5-minute run
const MAIL_TRIES = 6, MAIL_WAIT = [5, 15, 60, 240, 720];   // minutes before each new try
const SAME_ADDRESS = 6, CAMP_MAILS = 400, CLUB_MAILS = 800, NET_MAILS = 120, ALL_MAILS = 1500;   // confirmations a day: to one address, for one camp, for one club, from one network to one club, and altogether
const FAMILY_MAILS = 8, FAMILY_DAY = 12, CLUB_FAMILY = 300;   // offers, moves and links emailed a day: about one sign-up, to one address, and by one club
const CAMP_MESSAGES = 10, NEW_DAYS = 7, NEW_GROUP = 300, GROUP_DAY = 2000, ALL_NEW = 1500;   // group messages a day for one camp; an account is new for a week; group emails a day from a new account, from an older one, and from all new ones together
const INVITE_DAYS = 30, INVITES = 30, SAME_INVITE = 3;   // an invitation waits this long; invitation emails a day by one club or account, and to one person
const PRICE_FIRST = 3900, PRICE_NEXT = 2900, FIRST_CAMPS = 3;   // what a camp costs in cents: each of a club's first camps, then every one after
const FREE_KIDS = 15, DUE_DAYS = 7;   // athletes in the free camp, and days to pay once there are more
const REFUND_DAYS = 7, MOVE_DAYS = 14;   // cancelled this many days before: the money goes back by itself. A camp that has begun can move this far
const PAY_MINUTES = 60, PAY_AGAIN = 25;   // how long Stripe's page can be paid, and how long the same page is handed out again
const REFUND_TRIES = 12, MAX_GIFTS = 20;  // tries (an hour) before the owner hears about a refund that won't go; free camps waiting for one club
const STRIPE_API = '2026-12-16.endive', STRIPE_TAG = 'camptally_qwhvzkte';
const SALT = 'camptally:';
/* Bindings and secrets. DB: the database. HEALTH_KEY (secret): 32 random bytes in base64, scrambles health notes; if lost, notes
   already saved can't be opened. ADMIN_PASSWORD (secret): manual install page. EMAIL + MAIL_FROM: Cloudflare Email. SITE_URL: this
   site's address, for the links in emails. All three are needed before any queued email goes out.
   OWNER_EMAIL (secret): while it is set the site is a trial. Only that address and the coaches it puts on its list can make an
   account and start a club. Take it away to open the site to everyone.
   OPEN_TO_ALL=1 ends the trial: everyone can start a club, and OWNER_EMAIL only says who runs the site.
   STRIPE_KEY + STRIPE_HOOK (secrets), STRIPE_PRICES (like 3900=price_1,2900=price_2) and PAY_FROM (a date): coaches pay for camps. All
   four are needed; with one missing nobody is charged. Camps made before PAY_FROM are free for good. SELLER: who sells it, for the Terms.
   TURNSTILE_SITEKEY + TURNSTILE_SECRET (secret): Cloudflare's bot check on the parent form. Without both there is no check.
   TESTS ONLY: DEV_CODES=1 shows the sign-in code of made-up example.com addresses on screen. No deployed site has it. */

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
/* who is asking, for the limits. A home or phone network owns a whole IPv6 block (/64) and can use any address in it, so the block counts as one */
const ip = request => {
  const a = (request.headers.get('CF-Connecting-IP') || 'x').toLowerCase(), v4 = /\d{1,3}(\.\d{1,3}){3}$/.exec(a); if (v4) return v4[0]; if (!a.includes(':')) return a;
  const [h, t] = a.split('::').map(p => p.split(':').filter(Boolean)); return (t ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t] : h).slice(0, 4).map(x => x.replace(/^0+(?=.)/, '')).join(':');
};
/* the same mailbox written another way counts as the same one */
const boxOf = e => { const [n, d] = e.toLowerCase().split('@'), m = n.replace(/\+.*$/, ''); return (/^(gmail|googlemail)\.com$/.test(d) ? m.replace(/\./g, '') + '@gmail.com' : m + '@' + d); };

/* ---------- database ---------- */
let ensured = false;
async function ready(env) {
  if (ensured) return;
  const T = s => env.DB.prepare('CREATE TABLE IF NOT EXISTS ' + s), I = s => env.DB.prepare('CREATE INDEX IF NOT EXISTS ' + s), U = s => env.DB.prepare('CREATE UNIQUE INDEX IF NOT EXISTS ' + s);
  await env.DB.batch([
    T('appmeta (k TEXT PRIMARY KEY, v TEXT NOT NULL)'),
    T('apppart (ver TEXT NOT NULL, i INTEGER NOT NULL, d TEXT NOT NULL, PRIMARY KEY (ver, i))'),
    T("users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL DEFAULT '', look TEXT, created INTEGER NOT NULL)"),
    /* a code belongs to the phone that asked: id is the hash of a number only that phone has. own: it has signed in to this account before */
    T('codes (id TEXT PRIMARY KEY, email TEXT NOT NULL, code TEXT NOT NULL, exp INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0, own TEXT)'),
    T('known (k TEXT PRIMARY KEY, uid TEXT NOT NULL, at INTEGER NOT NULL)'),
    /* Face ID and the like: k is the public key only. pkch: questions that wait for one signed answer, kept as a hash */
    T('passkeys (id TEXT PRIMARY KEY, uid TEXT NOT NULL, k TEXT NOT NULL, cnt INTEGER NOT NULL, name TEXT NOT NULL, at INTEGER NOT NULL, last INTEGER NOT NULL)'),
    T('pkch (ch TEXT PRIMARY KEY, kind TEXT NOT NULL, uid TEXT NOT NULL, exp INTEGER NOT NULL)'),
    T('coaches (email TEXT PRIMARY KEY, at INTEGER NOT NULL)'),   // who may start a club during the trial
    /* someone asked to help. They are in no club, and the club learns nothing about them, until they say yes */
    T("invites (id TEXT PRIMARY KEY, org TEXT NOT NULL, email TEXT NOT NULL, perms TEXT NOT NULL DEFAULT '{}', at INTEGER NOT NULL, UNIQUE (org, email))"),
    T("sessions (th TEXT PRIMARY KEY, uid TEXT NOT NULL, device TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, last INTEGER NOT NULL)"),
    T('rl (k TEXT PRIMARY KEY, n INTEGER NOT NULL, w INTEGER NOT NULL)'),
    T("orgs (id TEXT PRIMARY KEY, name TEXT NOT NULL, color TEXT NOT NULL, logo TEXT, logov TEXT, reply TEXT NOT NULL DEFAULT '', payto TEXT NOT NULL DEFAULT '', by TEXT NOT NULL, created INTEGER NOT NULL)"),
    T("members (org TEXT NOT NULL, uid TEXT NOT NULL, role TEXT NOT NULL, perms TEXT NOT NULL DEFAULT '{}', added INTEGER NOT NULL, PRIMARY KEY (org, uid))"),
    /* d holds the camp's details as JSON; first and last day are columns so lists and clean-up can use them */
    T("camps (id TEXT PRIMARY KEY, org TEXT NOT NULL, slug TEXT UNIQUE NOT NULL, status TEXT NOT NULL, name TEXT NOT NULL, start TEXT NOT NULL, fin TEXT NOT NULL, d TEXT NOT NULL, waiver TEXT, created INTEGER NOT NULL, wipe TEXT, warned INTEGER, wiped TEXT, due INTEGER, cancelled INTEGER)"),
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
    /* emails waiting, sent and refused. The id is made from what the email is for, so the same one can't be queued twice. d holds no
       private link: that is made fresh at the moment of sending */
    T("mailq (id TEXT PRIMARY KEY, org TEXT NOT NULL, camp TEXT REFERENCES camps(id) ON DELETE CASCADE, signup TEXT REFERENCES signups(id) ON DELETE CASCADE, kind TEXT NOT NULL, addr TEXT NOT NULL, d TEXT NOT NULL DEFAULT '{}', status TEXT NOT NULL, why TEXT, tries INTEGER NOT NULL DEFAULT 0, due INTEGER NOT NULL, at INTEGER NOT NULL)"),
    T('msgs (id TEXT PRIMARY KEY, org TEXT NOT NULL, camp TEXT NOT NULL REFERENCES camps(id) ON DELETE CASCADE, aud TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL, n INTEGER NOT NULL, uid TEXT NOT NULL, at INTEGER NOT NULL)'),
    /* camp day: i and o are the times in and out (0 = taken back), who picked up. ia and oa are when each was tapped: the newest tap wins */
    T("att (org TEXT NOT NULL, camp TEXT NOT NULL, kid TEXT NOT NULL REFERENCES kids(id) ON DELETE CASCADE, day TEXT NOT NULL, i INTEGER NOT NULL DEFAULT 0, ia INTEGER NOT NULL DEFAULT 0, iu TEXT, o INTEGER NOT NULL DEFAULT 0, oa INTEGER NOT NULL DEFAULT 0, ou TEXT, who TEXT NOT NULL DEFAULT '', PRIMARY KEY (kid, day))"),
    /* what the club pays CampTally for its camps. Not tied to the camp's row, so deleting a camp keeps the payment. kind: free, pay or gift.
       status: wait, slow (the money is still on its way), dead, paid, asked (wants it back), credit (waits for the next camp), refunded, extra (paid
       but not needed). todo: 1 a refund still has to be sent, 2 the bank sent it back. start: the camp's first day when it was paid */
    T("bills (id TEXT PRIMARY KEY, org TEXT NOT NULL, camp TEXT, uid TEXT NOT NULL, kind TEXT NOT NULL, amt INTEGER NOT NULL, status TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', start TEXT NOT NULL DEFAULT '', sess TEXT, url TEXT, pi TEXT, at INTEGER NOT NULL, paid INTEGER, back INTEGER NOT NULL DEFAULT 0, backat INTEGER, todo INTEGER NOT NULL DEFAULT 0, tries INTEGER NOT NULL DEFAULT 0, auto INTEGER, note TEXT, asked INTEGER, ans TEXT)"),
    T('stripelog (id TEXT PRIMARY KEY, type TEXT NOT NULL, at INTEGER NOT NULL)'),   // Stripe's messages already dealt with
    U("bills_free ON bills (uid) WHERE kind = 'free'"), U("bills_one ON bills (camp) WHERE kind != 'free' AND status IN ('paid', 'asked', 'refunded')"),   // one free camp for a person, one payment for a camp
    I('bills_org ON bills (org, camp)'), I('bills_sess ON bills (sess)'), I('bills_pi ON bills (pi)'), I('bills_status ON bills (status)'), I('bills_todo ON bills (todo)'),
    T('healthlog (id TEXT PRIMARY KEY, org TEXT NOT NULL, kid TEXT NOT NULL, uid TEXT NOT NULL, at INTEGER NOT NULL)'),
    I('camps_org ON camps (org)'), I('cgroups_camp ON cgroups (org, camp)'), I('waivers_camp ON waivers (org, camp)'), I('signups_camp ON signups (org, camp)'), I('kids_camp ON kids (org, camp)'), I('kids_signup ON kids (org, signup)'), I('members_uid ON members (uid)'), I('healthlog_kid ON healthlog (org, kid)'), I('pays_signup ON pays (org, signup)'), I('pays_camp ON pays (org, camp)'), I('links_signup ON links (org, signup)'), I('mailq_due ON mailq (status, due)'), I('mailq_camp ON mailq (org, camp)'), I('mailq_signup ON mailq (org, signup)'), I('msgs_camp ON msgs (org, camp)'), I('att_day ON att (org, camp, day)'), I('codes_email ON codes (email)'), I('known_uid ON known (uid)'), I('invites_email ON invites (email)')
  ]);
  await newColumns(env);
  ensured = true;
}
/* tables made by an earlier version don't have the newest columns. Two copies of the Worker may both try; the second one's error is fine */
async function newColumns(env) {
  const run = q => env.DB.prepare(q).run(), add = async (t, cols) => { for (const c of cols) try { await run('ALTER TABLE ' + t + ' ADD COLUMN ' + c); } catch (x) { if (!/duplicate column/i.test(String(x && x.message))) throw x; } };
  try { await run('SELECT offer, why FROM kids LIMIT 1'); } catch (e) { await add('kids', ['offer INTEGER', 'why TEXT']); }
  try { await run('SELECT wipe, warned, wiped FROM camps LIMIT 1'); } catch (e) { await add('camps', ['wipe TEXT', 'warned INTEGER', 'wiped TEXT']); await run("UPDATE camps SET wipe = MAX(date(fin, '+12 months'), date('now', '+15 days')) WHERE wipe IS NULL"); }
  try { await run('SELECT due, cancelled FROM camps LIMIT 1'); } catch (e) { await add('camps', ['due INTEGER', 'cancelled INTEGER']); }
  await run('CREATE INDEX IF NOT EXISTS camps_wipe ON camps (wiped, wipe)'); await run('DROP TABLE IF EXISTS logins');   // codes from before t5, good for 10 minutes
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
/* The only jobs that look across organizers, each named. */
const sys = (env, why, sql, ...a) => env.DB.prepare(sql).bind(...a);

/* fixed-window rate limit, counted in one step so a burst can't slip past it */
async function allow(env, key, max, windowMs, by = 1) {
  const t = nowMs(env), k = await sha('rl:' + key);   // network addresses are kept only as hashes
  const r = await env.DB.prepare('INSERT INTO rl (k, n, w) VALUES (?1, ?4, ?2) ON CONFLICT(k) DO UPDATE SET n = CASE WHEN ?2 - rl.w > ?3 THEN ?4 ELSE rl.n + ?4 END, w = CASE WHEN ?2 - rl.w > ?3 THEN ?2 ELSE rl.w END RETURNING n').bind(k, t, windowMs, by).first();
  return r.n <= max;
}
const giveBack = async (env, keys, by = 1) => { for (const k of keys) await env.DB.prepare('UPDATE rl SET n = MAX(0, n - ?2) WHERE k = ?1').bind(await sha('rl:' + k), by).run(); };
/* counts against several limits [key, most, window] at once. Over any of them: false, and nothing stays counted */
async function spend(env, limits, by = 1) { const done = []; for (const [k, max, w] of limits) { done.push(k); if (!(await allow(env, k, max, w || DAY, by))) { await giveBack(env, done, by); return false; } } return true; }

/* ---------- checking what people type ---------- */
const line = (v, max) => String(v == null || typeof v === 'object' ? '' : v).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').trim().slice(0, max);
const para = (v, max) => String(v == null || typeof v === 'object' ? '' : v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, max);
const isDay = v => typeof v === 'string' && /^20\d\d-\d\d-\d\d$/.test(v) && !isNaN(Date.parse(v)) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
const isTime = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(v || '');
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const cents = v => Number.isInteger(v) && v >= 0 && v <= 1000000;
const isObj = o => !!o && typeof o === 'object' && !Array.isArray(o);
/* reads an upload piece by piece and stops at the limit, whatever size it says it is. Null: too big */
async function readMax(request, max) {
  if (Number(request.headers.get('Content-Length')) > max) return null; if (!request.body) return new Uint8Array(0);
  const r = request.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await r.read(); if (done) break; n += value.byteLength; if (n > max) { r.cancel().catch(() => {}); return null; } parts.push(value); }
  const u = new Uint8Array(n); n = 0; for (const p of parts) { u.set(p, n); n += p.byteLength; } return u;
}
async function body(request, max) {
  if (!/^application\/json/.test(request.headers.get('Content-Type') || '')) return { err: bad('bad_request') };   // also stops forms on other sites
  const u = await readMax(request, max); if (!u) return { err: bad('too_big', 413) };
  try { const b = JSON.parse(new TextDecoder().decode(u)); return isObj(b) ? { b } : { err: bad('bad_request') }; } catch (e) { return { err: bad('bad_request') }; }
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
async function mail(env, to, m) {
  if (!env.EMAIL || !env.MAIL_FROM) return false;
  await env.EMAIL.send(Object.assign({ to, from: { email: env.MAIL_FROM, name: m.from || 'CampTally' }, subject: m.subject, html: m.html, text: m.text }, m.reply ? { replyTo: m.reply } : {})); return true;
}
const orgOut = (o, m) => ({ id: o.id, name: o.name, color: o.color, logo: o.logov ? '/logo/' + o.id + '?v=' + o.logov : null, reply: o.reply, payTo: o.payto, role: m.role, perms: permsOf(m) });
const permsOf = m => (m.role === 'owner' ? { checkin: true, pay: true, health: true } : (p => ({ checkin: !!p.checkin, pay: !!p.pay, health: !!p.health }))(JSON.parse(m.perms || '{}')));
const myOrgs = async (env, uid) => ((await env.DB.prepare('SELECT o.id, o.name, o.color, o.logov, o.reply, o.payto, m.role, m.perms FROM members m JOIN orgs o ON o.id = m.org WHERE m.uid = ?1 ORDER BY m.added').bind(uid).all()).results || []).map(r => orgOut(r, r));

/* invitations waiting for this person's yes or no */
const invitesOf = async (env, u) => ((await env.DB.prepare('SELECT i.id, i.perms, o.name, o.color FROM invites i JOIN orgs o ON o.id = i.org WHERE i.email = ?1 AND i.at > ?2 ORDER BY i.at').bind(u.email, nowMs(env) - INVITE_DAYS * DAY).all()).results || []).map(r => ({ id: r.id, club: r.name, color: r.color, perms: permsOf(r) }));
/* the trial (see OWNER_EMAIL): who runs the site, and who may start a club. With no owner set, everyone may */
const siteOwner = env => String(env.OWNER_EMAIL || '').trim().toLowerCase(), isBoss = (env, u) => !!siteOwner(env) && u.email === siteOwner(env);
const trialOn = env => !!siteOwner(env) && env.OPEN_TO_ALL !== '1';
const mayStart = async (env, email) => !trialOn(env) || email === siteOwner(env) || !!(await env.DB.prepare('SELECT 1 FROM coaches WHERE email = ?1').bind(email).first());
const clubsOf = async (env, u) => Object.assign({ orgs: await myOrgs(env, u.id), invites: await invitesOf(env, u), start: await mayStart(env, u.email), pays: payOn(env) }, isBoss(env, u) ? { boss: true } : {});
/* a phone's own number (made once, sent only when signing in), kept as a hash together with the address */
const devKey = async (email, dev) => (/^[a-f0-9]{48}$/.test(dev || '') ? sha('dev:' + email + ':' + dev) : null);

/* ---------- sign in with Face ID, Touch ID, a fingerprint or Windows Hello ----------
   From CrankPulse loader c12 (read only original). The device keeps the private key and does the face check. Here: the public key, and a
   question that is good for one answer. A key works only on this exact address, so a new address means turning it on again */
const b64u = u => b64(u).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const pkBytes = s => { if (typeof s !== 'string' || !/^[A-Za-z0-9_-]{1,8000}$/.test(s)) throw new Error('b64'); return b64bytes(s.replace(/-/g, '+').replace(/_/g, '/')); };
const sameBytes = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; };
/* the small part of CBOR that passkeys use; returns [value, next position] */
function cbor(b, o, depth) {
  if (o >= b.length || depth > 6) throw new Error('cbor');
  const major = b[o] >> 5, low = b[o] & 31; let n = low; o++;
  if (low >= 24) { const k = { 24: 1, 25: 2, 26: 4 }[low]; if (!k || o + k > b.length) throw new Error('cbor'); n = 0; for (let i = 0; i < k; i++) n = n * 256 + b[o++]; }
  if (major === 0) return [n, o];
  if (major === 1) return [-1 - n, o];
  if (major === 2 || major === 3) { if (o + n > b.length) throw new Error('cbor'); const v = b.slice(o, o + n); return [major === 2 ? v : new TextDecoder().decode(v), o + n]; }
  if (major === 4) { const a = []; for (let i = 0; i < n; i++) { const r = cbor(b, o, depth + 1); a.push(r[0]); o = r[1]; } return [a, o]; }
  if (major === 5) { const m = new Map(); for (let i = 0; i < n; i++) { const k = cbor(b, o, depth + 1), v = cbor(b, k[1], depth + 1); m.set(k[0], v[0]); o = v[1]; } return [m, o]; }
  if (major === 7 && low < 24) return [null, o];
  throw new Error('cbor');
}
/* checks what the browser signed: the right kind, our address, and a challenge we gave out, used once */
async function pkClient(env, url, cdj, type, kind, uid) {
  const c = JSON.parse(new TextDecoder().decode(cdj));
  if (c.type !== type || c.origin !== url.origin || c.crossOrigin === true || typeof c.challenge !== 'string') throw new Error('client');
  const row = await env.DB.prepare('DELETE FROM pkch WHERE ch = ?1 AND kind = ?2 AND uid = ?3 AND exp > ?4 RETURNING ch').bind(await sha('pk:' + c.challenge), kind, uid, nowMs(env)).first();
  if (!row) throw new Error('challenge');
}
/* the authenticator's part: made for this address, by a person (0x01) who passed the face, finger or passcode check (0x04) */
async function pkAuthData(ad, url) {
  if (ad.length < 37 || !sameBytes(ad.slice(0, 32), new Uint8Array(await crypto.subtle.digest('SHA-256', enc(url.hostname)))) || (ad[32] & 5) !== 5) throw new Error('authdata');
  return { flags: ad[32], count: ((ad[33] << 24) | (ad[34] << 16) | (ad[35] << 8) | ad[36]) >>> 0 };
}
function pkKey(k) {
  if (!(k instanceof Map)) throw new Error('key');
  const by = (v, n) => { if (!(v instanceof Uint8Array) || (n ? v.length !== n : v.length < 256 || v.length > 512)) throw new Error('key'); return b64u(v); };
  if (k.get(1) === 2 && k.get(3) === -7 && k.get(-1) === 1) return { kty: 'EC', crv: 'P-256', x: by(k.get(-2), 32), y: by(k.get(-3), 32) };
  if (k.get(1) === 3 && k.get(3) === -257 && k.get(-2) instanceof Uint8Array && k.get(-2).length <= 4) return { kty: 'RSA', n: by(k.get(-1)), e: b64u(k.get(-2)) };
  throw new Error('key');
}
const pkImport = k => crypto.subtle.importKey('jwk', k, k.kty === 'EC' ? { name: 'ECDSA', namedCurve: 'P-256' } : { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
/* a phone's ECDSA signature is DER (two numbers); the crypto here wants them as 64 plain bytes */
function derToRaw(d) {
  const out = new Uint8Array(64); let o = 2; if (d[0] !== 0x30 || d[1] !== d.length - 2) throw new Error('der');
  for (const at of [32, 64]) { if (d[o] !== 2) throw new Error('der'); const n = d[o + 1]; let v = d.slice(o + 2, o + 2 + n); if (!n || v.length !== n) throw new Error('der'); o += 2 + n; while (v.length > 32 && v[0] === 0) v = v.slice(1); if (v.length > 32) throw new Error('der'); out.set(v, at - v.length); }
  if (o !== d.length) throw new Error('der'); return out;
}
async function pkChallenge(env, kind, uid) {
  const ch = b64u(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.prepare('INSERT INTO pkch (ch, kind, uid, exp) VALUES (?1, ?2, ?3, ?4)').bind(await sha('pk:' + ch), kind, uid, nowMs(env) + PK_MINUTES * 60000).run(); return ch;
}
async function pkSignIn(request, env, op, b) {
  const url = new URL(request.url); if (!(await allow(env, 'pk:ip:' + ip(request), 120, 3600000))) return bad('slow_down', 429);
  if (op === 'pkstart') return json({ ok: true, challenge: await pkChallenge(env, 'get', ''), rpId: url.hostname });
  let row;
  try {
    const cdj = pkBytes(b.cdj), ad = pkBytes(b.ad), sig = pkBytes(b.sig); pkBytes(b.id); await pkClient(env, url, cdj, 'webauthn.get', 'get', ''); const count = (await pkAuthData(ad, url)).count;
    row = await env.DB.prepare('SELECT p.k, p.cnt, u.id, u.email, u.name, u.look FROM passkeys p JOIN users u ON u.id = p.uid WHERE p.id = ?1').bind(b.id).first(); if (!row) return bad('no_passkey');
    if (b.uh && new TextDecoder().decode(pkBytes(b.uh)) !== row.id) throw new Error('user');
    const k = JSON.parse(row.k), h = new Uint8Array(await crypto.subtle.digest('SHA-256', cdj)), data = new Uint8Array(ad.length + 32); data.set(ad); data.set(h, ad.length);
    if (!(await crypto.subtle.verify(k.kty === 'EC' ? { name: 'ECDSA', hash: 'SHA-256' } : 'RSASSA-PKCS1-v1_5', await pkImport(k), k.kty === 'EC' ? derToRaw(sig) : sig, data))) throw new Error('signature');
    /* a counter that doesn't grow means a copied key (Apple's stay at 0). Checked while saving, so a key removed at this moment doesn't get in either */
    if (!(await env.DB.prepare('UPDATE passkeys SET cnt = ?2, last = ?3 WHERE id = ?1 AND (cnt < ?2 OR (cnt = 0 AND ?2 = 0)) RETURNING id').bind(b.id, count, nowMs(env)).first())) throw new Error('counter');
  } catch (e) { return bad('bad_passkey'); }
  return newSession(env, row, b);
}
/* the devices that can sign in to this account: see them, add this one, take one off */
async function passkeys(request, env, op) {
  const u = await who(request, env); if (!u) return bad('signed_out', 401); const url = new URL(request.url), list = (await env.DB.prepare('SELECT id, name, at, last FROM passkeys WHERE uid = ?1 ORDER BY at, id').bind(u.id).all()).results || [];
  if (op === '' && request.method === 'GET') return json({ list: list.map(p => ({ id: p.id, name: p.name, at: p.at, used: p.last })) });
  if (request.method !== 'POST') return gone(); const { b, err } = await body(request, 5000); if (err) return err; if (!(await allow(env, 'pk:u:' + u.id, 40, 3600000))) return bad('slow_down', 429);
  if (op === 'remove') { await env.DB.prepare('DELETE FROM passkeys WHERE id = ?1 AND uid = ?2').bind(String(b.id || ''), u.id).run(); return json({ ok: true }); }
  if (op === 'start') return list.length >= MAX_PASSKEYS ? bad('too_many') : json({ ok: true, challenge: await pkChallenge(env, 'create', u.id), rpId: url.hostname, uh: b64u(enc(u.id)), email: u.email, have: list.map(p => p.id) });
  if (op !== 'add') return gone();
  let id, k, count;
  try {
    const cdj = pkBytes(b.cdj), ao = pkBytes(b.ao); await pkClient(env, url, cdj, 'webauthn.create', 'create', u.id);
    const m = cbor(ao, 0, 0)[0], ad = m instanceof Map && m.get('authData'); if (!(ad instanceof Uint8Array)) throw new Error('attestation');
    const a = await pkAuthData(ad, url); if (!(a.flags & 0x40) || ad.length < 56) throw new Error('no key');
    const n = (ad[53] << 8) | ad[54]; if (!n || n > 1023 || 55 + n >= ad.length) throw new Error('id');
    id = b64u(ad.slice(55, 55 + n)); if (id !== b.id) throw new Error('id'); k = pkKey(cbor(ad, 55 + n, 0)[0]); await pkImport(k); count = a.count;
  } catch (e) { return bad('bad_passkey'); }
  /* the number is counted while saving, so many at the same moment can't go over it */
  const r = await env.DB.prepare('INSERT INTO passkeys (id, uid, k, cnt, name, at, last) SELECT ?1, ?2, ?3, ?4, ?5, ?6, 0 WHERE (SELECT COUNT(*) FROM passkeys WHERE uid = ?2) < ?7 ON CONFLICT(id) DO NOTHING RETURNING id').bind(id, u.id, JSON.stringify(k), count, line(b.name, 40) || 'Device', nowMs(env), MAX_PASSKEYS).first();
  return r ? json({ ok: true }) : bad('bad_passkey');
}
/* signs a phone in, whichever way it got here. Keeps the newest MAX_DEVICES phones. passkey: is Face ID on for this account (the app offers it when not) */
async function newSession(env, u, b) {
  const token = rand(24), t = nowMs(env), dk = await devKey(u.email, b.dev);
  await env.DB.batch([
    env.DB.prepare('INSERT INTO sessions (th, uid, device, created, last) VALUES (?1, ?2, ?3, ?4, ?4)').bind(await sha('tok:' + token), u.id, line(b.device, 80), t),
    env.DB.prepare('DELETE FROM sessions WHERE uid = ?1 AND th NOT IN (SELECT th FROM sessions WHERE uid = ?1 ORDER BY last DESC, created DESC LIMIT ?2)').bind(u.id, MAX_DEVICES),
    ...(dk ? [env.DB.prepare('INSERT OR REPLACE INTO known (k, uid, at) VALUES (?1, ?2, ?3)').bind(dk, u.id, t), env.DB.prepare('DELETE FROM known WHERE uid = ?1 AND k NOT IN (SELECT k FROM known WHERE uid = ?1 ORDER BY at DESC LIMIT 10)').bind(u.id)] : [])]);
  const pk = await env.DB.prepare('SELECT 1 FROM passkeys WHERE uid = ?1 LIMIT 1').bind(u.id).first();
  return json(Object.assign({ ok: true, token, user: userOut(Object.assign({}, u, { look: u.look ? JSON.parse(u.look) : null })), passkey: !!pk }, await clubsOf(env, u)));
}

async function auth(request, env, op) {
  if (request.method !== 'POST') return gone();
  const { b, err } = await body(request, 5000); if (err) return err;
  const email = String(b.email || '').trim().toLowerCase(), t = nowMs(env);
  const from = ip(request), H = 3600000;
  if (op === 'pkstart' || op === 'pkfinish') return pkSignIn(request, env, op, b);
  if (op === 'start') {
    if (!EMAIL_RE.test(email)) return bad('bad_email');
    /* a phone that has signed in to this account before has its own limits, so strangers asking for codes can't shut its owner out */
    const dk = await devKey(email, b.dev), own = dk && (await env.DB.prepare('SELECT 1 FROM known WHERE k = ?1').bind(dk).first()) ? dk : null, box = boxOf(email);
    if (!(await spend(env, own ? [['a:own:' + own, 12, H]] : [['a:ip:' + from, 20, H], ['a:ei:' + box + ':' + from, 6, H], ['a:em:' + box, 12, H], ['a:ed:' + box, 30, DAY]]))) return bad('slow_down', 429);
    if (!own) { const bad1 = await env.DB.prepare('SELECT n, w FROM rl WHERE k = ?1').bind(await sha('rl:v:bad:' + email)).first(); if (bad1 && bad1.n >= BAD_CODES && t - bad1.w <= DAY) return bad('slow_down', 429); }
    /* addresses nobody has signed in with share one allowance, so a flood of made-up ones can't use up the emails that people with an account need */
    if (!(await env.DB.prepare('SELECT 1 FROM users WHERE email = ?1').bind(email).first()) && !(await allow(env, 'a:new', 300, H))) return bad('slow_down', 429);
    const code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000)), id = rand(16);
    await env.DB.prepare('INSERT INTO codes (id, email, code, exp, tries, own) VALUES (?1, ?2, ?3, ?4, 0, ?5)').bind(await sha('ask:' + id), email, await sha('code:' + email + ':' + code), t + CODE_MINUTES * 60000, own).run();
    let sent = false, failed = false;
    try { sent = await mail(env, email, Object.assign({ subject: 'Your CampTally code: ' + code }, letter({ name: 'CampTally', color: '#1f3264' }, [{ h: 'Your sign-in code' }, { big: code }, { p: 'It works for ' + CODE_MINUTES + ' minutes, on the phone that asked for it. If you did not ask for it, ignore this email.' }], ''))); } catch (e) { failed = true; }
    if (sent) return json({ ok: true, id });
    if (env.DEV_CODES === '1' && email.endsWith('@example.com')) return json({ ok: true, id, devCode: code });   // tests only
    return failed ? bad('mail_failed', 502) : bad('email_not_set_up', 503);
  }
  if (op === 'verify') {
    const code = String(b.code || '').trim(); if (!EMAIL_RE.test(email) || !/^\d{6}$/.test(code)) return bad('bad_code');
    if (!(await allow(env, 'v:ip:' + from, 60, H))) return bad('slow_down', 429); if (!/^[a-f0-9]{32}$/.test(b.id || '')) return bad('code_expired');
    /* the guess is counted before it is checked, so many guesses at the same moment can't share one try. It counts for the address too, over the whole day */
    const row = await env.DB.prepare('UPDATE codes SET tries = tries + 1 WHERE id = ?1 AND email = ?2 AND tries < ?3 AND exp > ?4 RETURNING code, tries, own').bind(await sha('ask:' + b.id), email, CODE_TRIES, t).first();
    if (!row) return bad('code_expired');
    const day = row.own ? 'v:own:' + row.own : 'v:bad:' + email; if (!(await allow(env, day, BAD_CODES, DAY))) return bad('slow_down', 429);
    if (row.code !== await sha('code:' + email + ':' + code)) return bad('wrong_code', 400, { triesLeft: CODE_TRIES - row.tries });
    await giveBack(env, [day]);
    /* during the trial a new account needs the owner's yes or a club that asked. Said only now, so nobody can try out who is on the list */
    if (!(await env.DB.prepare('SELECT 1 FROM users WHERE email = ?1').bind(email).first()) && !(await mayStart(env, email)) && !(await invitesOf(env, { email })).length) { await env.DB.prepare('DELETE FROM codes WHERE email = ?1').bind(email).run(); return bad('trial', 403); }
    await env.DB.batch([env.DB.prepare('DELETE FROM codes WHERE email = ?1').bind(email), env.DB.prepare("INSERT OR IGNORE INTO users (id, email, name, created) VALUES (?1, ?2, '', ?3)").bind(newId('u'), email, t)]);
    return newSession(env, await env.DB.prepare('SELECT id, email, name, look FROM users WHERE email = ?1').bind(email).first(), b);
  }
  if (op === 'logout') { const u = await who(request, env); if (u) await env.DB.batch([env.DB.prepare('DELETE FROM sessions WHERE ' + (b.all ? 'uid' : 'th') + ' = ?1').bind(b.all ? u.id : u.th), ...(b.all ? [env.DB.prepare('DELETE FROM known WHERE uid = ?1').bind(u.id), env.DB.prepare('DELETE FROM passkeys WHERE uid = ?1').bind(u.id)] : [])]); return json({ ok: true }); }
  return gone();
}
async function account(request, env, p) {
  const u = await who(request, env); if (!u) return bad('signed_out', 401);
  if (p === '/api/me' && request.method === 'GET') return json(Object.assign({ user: userOut(u) }, await clubsOf(env, u)));
  if (request.method !== 'POST') return gone();
  const { b, err } = await body(request, 5000); if (err) return err;
  if (p === '/api/me/profile') {
    const look = isObj(b.look) ? JSON.stringify(b.look) : null; if (look && look.length > 600) return bad('check');
    await env.DB.prepare('UPDATE users SET name = ?2, look = ?3 WHERE id = ?1').bind(u.id, line(b.name, 40), look).run(); return json({ ok: true, user: userOut(Object.assign(u, { name: line(b.name, 40), look: look ? b.look : null })) });
  }
  /* yes or no to helping a club. The invitation is used up in the same step, so it works once */
  if (p === '/api/me/invites') {
    if (typeof b.yes !== 'boolean') return bad('bad_request'); const id = String(b.id), t = nowMs(env), use = env.DB.prepare('DELETE FROM invites WHERE id = ?1 AND email = ?2').bind(id, u.email);
    const r = await env.DB.batch(b.yes ? [env.DB.prepare("INSERT INTO members (org, uid, role, perms, added) SELECT org, ?3, 'helper', perms, ?4 FROM invites WHERE id = ?1 AND email = ?2 AND at > ?5 ON CONFLICT(org, uid) DO NOTHING").bind(id, u.email, u.id, t, t - INVITE_DAYS * DAY), use] : [use]);
    return r[r.length - 1].meta.changes ? json(Object.assign({ ok: true }, await clubsOf(env, u))) : gone();
  }
  if (p === '/api/me/leave') {
    const m = await env.DB.prepare('SELECT role FROM members WHERE org = ?1 AND uid = ?2').bind(String(b.org), u.id).first(); if (!m) return gone(); if (m.role === 'owner') return bad('not_allowed', 403);
    await env.DB.prepare("DELETE FROM members WHERE org = ?1 AND uid = ?2 AND role != 'owner'").bind(String(b.org), u.id).run(); return json(Object.assign({ ok: true }, await clubsOf(env, u)));
  }
  if (p === '/api/orgs') {
    if (!(await mayStart(env, u.email))) return bad('trial', 403);
    const { v, fields } = clubFields(b, true); if (fields) return bad('check', 400, { fields });
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM orgs WHERE by = ?1').bind(u.id).first(); if (n.n >= MAX_CLUBS) return bad('too_many');
    const id = newId('o'), t = nowMs(env);
    await env.DB.batch([env.DB.prepare('INSERT INTO orgs (id, name, color, logo, logov, reply, payto, by, created) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)').bind(id, v.name, v.color || '#1d5fbf', v.logo || null, v.logov || null, v.reply || '', v.payto || '', u.id, t),
      env.DB.prepare("INSERT INTO members (org, uid, role, added) VALUES (?1, ?2, 'owner', ?3)").bind(id, u.id, t)]);
    return json({ ok: true, org: (await myOrgs(env, u.id)).find(o => o.id === id) });
  }
  return gone();
}
/* the site owner's list of trial coaches. For anyone else there is no such address. Adding somebody emails nobody */
async function coaches(request, env, p) {
  const u = await who(request, env); if (!u) return bad('signed_out', 401); if (!isBoss(env, u)) return gone();
  if (request.method === 'POST') {
    const { b, err } = await body(request, 5000); if (err) return err; const email = String(b.email || '').trim().toLowerCase();
    if (p === '/api/site/coaches/give') { if (!(await giveCamp(env, u, String(b.org)))) return gone(); }
    else if (p === '/api/site/coaches/remove') await env.DB.prepare('DELETE FROM coaches WHERE email = ?1').bind(email).run();
    else {
      if (email.length > 200 || !EMAIL_RE.test(email)) return bad('check', 400, { fields: { email: 'Check this email address' } });
      if ((await env.DB.prepare('SELECT COUNT(*) AS n FROM coaches WHERE email != ?1').bind(email).first()).n >= MAX_COACHES) return bad('too_many');
      await env.DB.prepare('INSERT OR IGNORE INTO coaches (email, at) VALUES (?1, ?2)').bind(email, nowMs(env)).run();
    }
  } else if (request.method !== 'GET' || p !== '/api/site/coaches') return gone();
  const l = (await env.DB.prepare('SELECT c.email, EXISTS (SELECT 1 FROM users u WHERE u.email = c.email) AS j FROM coaches c ORDER BY c.at DESC, c.email').all()).results || [];
  const g = (await sys(env, 'camps given away', "SELECT o.id, o.name, u.email, (SELECT COUNT(*) FROM bills b WHERE b.org = o.id AND b.kind = 'gift' AND b.status = 'credit') AS gifts FROM orgs o JOIN users u ON u.id = o.by WHERE u.email = ?1 OR u.email IN (SELECT email FROM coaches) ORDER BY o.created", u.email).all()).results || [], of = e => g.filter(x => x.email === e).map(x => ({ id: x.id, name: x.name, gifts: x.gifts }));
  return json({ ok: true, pay: payOn(env), mine: of(u.email), coaches: l.map(x => ({ email: x.email, joined: !!x.j, clubs: of(x.email) })) });
}
/* a logo is checked by its first bytes, whatever it says it is; SVG is refused because it can carry code */
/* a club's name goes in emails to people who may not know it, so it can't be, or hold, a web address */
const WEB = /:\/\/|\bwww\.|[\p{L}\p{N}-]{2,}\.[\p{L}]{2,}/iu;
const PIC = { png: [0x89, 0x50, 0x4e, 0x47], jpeg: [0xff, 0xd8, 0xff], webp: [0x52, 0x49, 0x46, 0x46] };
function clubFields(b, fresh) {
  const v = {}, f = {};
  if (fresh || b.name !== undefined) { v.name = line(b.name, 60); if (!v.name) f.name = 'Give your club a name'; else if (WEB.test(v.name)) f.name = 'Leave out web addresses, and put a space after a dot'; }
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
  const f = {}, c = Object.assign({ name: '', start: '', end: '' }, old), d = Object.assign({ desc: '', place: '', address: '', bring: '', contact: '', from: '', to: '', payBy: '', payNote: '', etransfer: true, cash: true, sib: 0, keep: 12, ask: Object.assign({}, ASK), qs: [] }, old && old.d);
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
  if (b.keep !== undefined) { d.keep = b.keep; if (!KEEP.includes(b.keep)) f.keep = 'Pick how long to keep it'; }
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
const campOut = (c, groups, waiver) => { const { began, ...d } = JSON.parse(c.d); return Object.assign({ id: c.id, slug: c.slug, status: c.status, name: c.name, start: c.start, end: c.fin, created: c.created, wipe: c.wipe, wiped: c.wiped || '', cancelled: c.cancelled || null }, { keep: 12 }, d, { in: groups.reduce((n, g) => n + g.taken, 0), waiting: groups.reduce((n, g) => n + g.waiting, 0), cap: groups.reduce((n, g) => n + g.cap, 0), groups: groups.map(groupOut), waiver: waiver ? { id: waiver.id, text: waiver.body, at: waiver.at } : null }); };
async function getCamp(q, id) {
  const c = await q.first('SELECT * FROM camps WHERE org = ?1 AND id = ?2', id); if (!c) return null;
  const [g, w] = [await q.all('SELECT * FROM cgroups WHERE org = ?1 AND camp = ?2 ORDER BY sort, id', id), c.waiver ? await q.first('SELECT * FROM waivers WHERE org = ?1 AND id = ?2', c.waiver) : null];
  return { row: c, groups: g, waiver: w, out: campOut(c, g, w) };
}
const newCampSt = (q, id, c, d, t, waiver, status) => q.st('INSERT INTO camps (id, org, slug, status, name, start, fin, d, waiver, created, wipe) VALUES (?2, ?1, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)', id, slugOf(c.name), status || 'draft', c.name, c.start, c.end, JSON.stringify(d), waiver || null, t, wipeOf(c.end, d.keep, t));
/* the day the families' details go: so many months after the last day, and never sooner than a warning needs */
const addMonths = (d, n) => { const [y, m, x] = d.split('-').map(Number), last = new Date(Date.UTC(y, m + n, 0)).getUTCDate(); return new Date(Date.UTC(y, m - 1 + n, Math.min(x, last))).toISOString().slice(0, 10); };
const dayOf = t => new Date(t).toISOString().slice(0, 10);
const wipeOf = (fin, keep, t) => { const w = addMonths(fin, KEEP.includes(keep) ? keep : 12), soon = addDays(dayOf(t), WARN_DAYS + 1); return w > soon ? w : soon; };
const newGroupSt = (q, id, camp, g, sort, taken, waiting) => q.st('INSERT INTO cgroups (id, org, camp, d, sort, price, cap, taken, waiting) VALUES (?2, ?1, ?3, ?4, ?5, ?6, ?7, ?8, ?9)', id, camp, JSON.stringify(g.d), sort, g.price, g.cap, taken || 0, waiting || 0);
const newWaiverSt = (q, id, camp, text, at) => q.st('INSERT INTO waivers (id, org, camp, body, at) VALUES (?2, ?1, ?3, ?4, ?5)', id, camp, text, at);
/* what a parent may see of a camp and its club */
const publicCamp = (camp, o) => { const { id, created, in: n, waiting, cap, groups, payNote, waiver, keep, wiped, cancelled, ...c } = camp; return { club: { name: o.name, color: o.color, logo: o.logov ? '/logo/' + o.id + '?v=' + o.logov : null }, camp: Object.assign(c, { groups: groups.map(({ cap, taken, waiting, ...g }) => g), waiver: waiver ? { id: waiver.id, text: waiver.text } : null }) }; };

/* ---------- the organizer's routes. who: any = helpers too, owner = the organizer, health = allowed to open health notes, pay = allowed to see and record payments, checkin = allowed to run camp day ---------- */
const ROUTES = [
  ['GET', 'club', 'any', async x => json({ org: x.club })],
  ['PUT', 'club', 'owner', saveClub],
  ['GET', 'camps', 'any', listCamps],
  ['POST', 'camps', 'owner', makeCamp],
  ['GET', 'camps/:camp', 'any', async x => json({ camp: await campFor(x) })],
  ['PUT', 'camps/:camp', 'owner', saveCamp],
  ['GET', 'camps/:camp/preview', 'any', async x => json(publicCamp(x.camp.out, x.orgRow))],
  ['POST', 'camps/:camp/status', 'owner', setStatus],
  ['POST', 'camps/:camp/pay', 'owner', startPay],
  ['POST', 'camps/:camp/paid', 'owner', checkPaid],
  ['GET', 'camps/:camp/cancel', 'owner', cancelView],
  ['POST', 'camps/:camp/cancel', 'owner', cancelCamp],
  ['GET', 'bills', 'owner', listBills],
  ['POST', 'bills/:bill/ask', 'owner', askBack],
  ['POST', 'camps/:camp/copy', 'owner', copyCamp],
  ['POST', 'camps/:camp/delete', 'owner', deleteCamp],
  ['POST', 'camps/:camp/remove', 'owner', removeFamilies],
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
  ['POST', 'people/:kid/link', 'owner', privateLink],
  ['POST', 'people/:kid/email', 'owner', fixEmail],
  ['POST', 'people/:kid/move', 'owner', moveGroup],
  ['GET', 'camps/:camp/export', 'owner', exportCamp],
  ['GET', 'camps/:camp/waivers', 'owner', signedWaivers],
  ['GET', 'camps/:camp/mail', 'owner', mailLog],
  ['POST', 'camps/:camp/mail/check', 'owner', checkMessage],
  ['POST', 'camps/:camp/mail', 'owner', sendMessage],
  ['GET', 'camps/:camp/roster', 'checkin', roster],
  ['GET', 'camps/:camp/day', 'checkin', dayList],
  ['POST', 'camps/:camp/day', 'checkin', dayMarks],
  ['GET', 'team', 'owner', listTeam],
  ['POST', 'team', 'owner', addHelper],
  ['PUT', 'team/:user', 'owner', saveHelper],
  ['DELETE', 'team/:user', 'owner', dropHelper],
  ['PUT', 'invites/:invite', 'owner', saveInvite],
  ['POST', 'invites/:invite/again', 'owner', inviteAgain],
  ['DELETE', 'invites/:invite', 'owner', dropInvite],
  ['GET', 'backup', 'owner', backup],
  ['POST', 'restore', 'owner', restore],
];
/* what stops once a camp is cancelled. Check-ins a phone still had to send are taken */
const ENDED = new Set([saveCamp, setStatus, startPay, makeGroup, saveGroup, deleteGroup, saveWaiver, checkMessage, sendMessage, roster, dayList, moveSpot, moveGroup, privateLink]);
const MATCH = ROUTES.map(([m, p, need, fn]) => ({ m, need, fn, keys: [...p.matchAll(/:(\w+)/g)].map(k => k[1]), re: new RegExp('^' + p.replace(/:(\w)\w*/g, '($1[a-f0-9]{16})') + '$') }));
async function organizer(request, env, path, url, ctx) {
  const u = await who(request, env); if (!u) return bad('signed_out', 401);
  const m = /^(o[a-f0-9]{16})\/(.+)$/.exec(path); if (!m) return gone();
  /* someone who is not in this club gets the same answer as for a club that does not exist */
  const row = await env.DB.prepare('SELECT o.id, o.name, o.color, o.logov, o.reply, o.payto, o.by, m.role, m.perms FROM members m JOIN orgs o ON o.id = m.org WHERE m.org = ?1 AND m.uid = ?2').bind(m[1], u.id).first(); if (!row) return gone();
  for (const r of MATCH) {
    if (r.m !== request.method) continue; const k = r.re.exec(m[2]); if (!k) continue;
    const x = { env, url, u, ctx, q: scoped(env, row.id), orgRow: row, club: orgOut(row, row), t: nowMs(env) }, id = {}; r.keys.forEach((n, i) => { id[n] = k[i + 1]; });
    if (r.need === 'owner' && row.role !== 'owner') return bad('not_allowed', 403);
    if (Object.hasOwn(x.club.perms, r.need) && !x.club.perms[r.need]) return bad('not_allowed', 403);
    if (id.camp && !(x.camp = await getCamp(x.q, id.camp))) return gone();
    if (id.group && !(x.group = x.camp.groups.find(g => g.id === id.group))) return gone();
    if (id.kid && !(x.kid = await x.q.first('SELECT * FROM kids WHERE org = ?1 AND id = ?2', id.kid))) return gone();
    if (ENDED.has(r.fn) && (id.kid ? await x.q.first("SELECT 1 FROM camps WHERE org = ?1 AND id = ?2 AND status = 'cancelled'", x.kid.camp) : x.camp.row.status === 'cancelled')) return bad('cancelled', 409);
    if (id.bill && !(x.bill = await x.q.first('SELECT * FROM bills WHERE org = ?1 AND id = ?2', id.bill))) return gone();
    if (id.pay && !(x.pay = await x.q.first('SELECT * FROM pays WHERE org = ?1 AND id = ?2 AND signup = ?3', id.pay, x.kid.signup))) return gone();
    if (id.user && !(x.member = await x.q.first('SELECT m.uid, m.role, u.email FROM members m JOIN users u ON u.id = m.uid WHERE m.org = ?1 AND m.uid = ?2', id.user))) return gone();
    if (id.invite && !(x.invite = await x.q.first('SELECT * FROM invites WHERE org = ?1 AND id = ?2', id.invite))) return gone();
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
  g.forEach(r => (by[r.camp] = by[r.camp] || []).push(r)); const owes = payOn(x.env) && x.club.role === 'owner' ? await owing(x.q) : null;
  return json({ camps: c.map(r => { const o = campOut(r, by[r.id] || [], null); const w = owes && owes.find(y => y.id === o.id); return Object.assign({ id: o.id, slug: o.slug, status: o.status, name: o.name, start: o.start, end: o.end, place: o.place, in: o.in, waiting: o.waiting, cap: o.cap, groups: o.groups.map(y => ({ id: y.id, name: y.name })) }, owes ? { due: w ? w.due : null, over: !!w && w.due <= x.t } : {}); }) });
}
async function campRoom(x) { const n = await x.q.first('SELECT COUNT(*) AS n FROM camps WHERE org = ?1'); return n.n >= MAX_CAMPS ? bad('too_many') : (await allow(x.env, 'nc:' + x.club.id, 60, DAY)) ? null : bad('slow_down', 429); }
async function makeCamp(x) {
  const r = campFields(x.b); if (r.fields) return bad('check', 400, { fields: r.fields }); const no = await campRoom(x); if (no) return no;
  const id = newId('c'); await newCampSt(x.q, id, r.c, r.d, x.t).run(); return json({ ok: true, camp: await campFor(x, id) });
}
/* a camp as the organizer sees it: with what it costs, where coaches pay */
async function campFor(x, id) { const c = id ? await getCamp(x.q, id) : x.camp, pay = await payOf(x, c); return pay ? Object.assign(c.out, { pay }) : c.out; }
const again = async x => json({ ok: true, camp: await campFor(x, x.camp.row.id) });
async function saveCamp(x) {
  const o = x.camp.row, r = campFields(x.b, { name: o.name, start: o.start, end: o.fin, d: JSON.parse(o.d) }); if (r.fields) return bad('check', 400, { fields: r.fields });
  /* one payment is one camp: after its first day a camp can't wander off to next year, in one step or in many */
  if (payOn(x.env) && o.status !== 'draft') {
    const b = r.d.began || (o.start <= dayOf(x.t) ? [o.start, o.fin] : null), f = {}, m = 'It has begun, so it can move ' + MOVE_DAYS + ' days at most. For next year, copy the camp'; if (b) { r.d.began = b; if (r.c.start > addDays(b[0], MOVE_DAYS)) f.start = m; if (r.c.end > addDays(b[1], MOVE_DAYS)) f.end = m; }
    if (Object.keys(f).length) return bad('check', 400, { fields: f });
  }
  const st = [x.q.st('UPDATE camps SET name = ?3, start = ?4, fin = ?5, d = ?6 WHERE org = ?1 AND id = ?2', o.id, r.c.name, r.c.start, r.c.end, JSON.stringify(r.d))];
  if (r.c.end !== o.fin || r.d.keep !== x.camp.out.keep) st.push(x.q.st('UPDATE camps SET wipe = ?3, warned = NULL, wiped = NULL WHERE org = ?1 AND id = ?2', o.id, wipeOf(r.c.end, r.d.keep, x.t)));
  await x.q.batch(st); return again(x);
}
const notReady = x => { const need = []; if (!x.camp.groups.length) need.push('groups'); if (addDays(x.camp.row.fin, 1) < dayOf(x.t)) need.push('dates'); return need; };
async function setStatus(x) {
  const s = x.b.status; if (!['open', 'closed'].includes(s)) return bad('bad_request');
  if (s === 'open') { const need = notReady(x); if (need.length) return bad('not_ready', 409, { need }); const no = await coverCamp(x); if (no) return no; }
  await x.q.run("UPDATE camps SET status = ?3 WHERE org = ?1 AND id = ?2 AND status != 'cancelled'", x.camp.row.id, s); if (s === 'open' && payOn(x.env)) { await x.q.batch(await overSt(x.env, x.q, x.camp.row.id, FREE_KIDS + 1, x.t)); x.ctx.waitUntil(sendMails(x.env, 5)); } return again(x);
}
/* last year's camp again: same weekdays (52 weeks later), as a draft, with none of the kids */
async function copyCamp(x) {
  const no = await campRoom(x); if (no) return no;
  const o = x.camp.row, { began, ...d } = JSON.parse(o.d), today = new Date(x.t).toISOString().slice(0, 10), id = newId('c'); let by = 364; while (addDays(o.start, by) < today) by += 364;
  const mv = v => (v ? addDays(v, by) : ''), w = x.camp.waiver, wid = w ? newId('w') : null; d.payBy = mv(d.payBy);
  await x.q.batch([newCampSt(x.q, id, { name: o.name, start: mv(o.start), end: mv(o.fin) }, d, x.t, wid), ...(w ? [newWaiverSt(x.q, wid, id, w.body, x.t)] : []),
    ...x.camp.groups.map((g, i) => { const gd = JSON.parse(g.d); gd.start = mv(gd.start); gd.end = mv(gd.end); return newGroupSt(x.q, newId('g'), id, { d: gd, price: g.price, cap: g.cap }, i); })]);
  return json({ ok: true, camp: await campFor(x, id) });
}
async function deleteCamp(x) {
  const n = s => line(s, 80).toLowerCase(); if (n(x.b.name) !== n(x.camp.row.name)) return bad('name_mismatch');
  await x.q.batch([x.q.st('DELETE FROM healthlog WHERE org = ?1 AND kid IN (SELECT id FROM kids WHERE org = ?1 AND camp = ?2)', x.camp.row.id), x.q.st('DELETE FROM camps WHERE org = ?1 AND id = ?2', x.camp.row.id)]);   // groups, waivers, sign-ups and kids go with it
  return json({ ok: true });
}
/* made-up or double sign-ups, whole families at once: their kids, payments, links and emails go with them and the spots are free again */
async function removeFamilies(x) {
  const ids = Array.isArray(x.b.signups) ? x.b.signups.filter(v => /^s[a-f0-9]{16}$/.test(v)).slice(0, 500) : [], l = JSON.stringify(ids), c = x.camp.row.id, mine = ' IN (SELECT id FROM signups WHERE org = ?1 AND camp = ?2 AND id IN (SELECT value FROM json_each(?3)))';
  const n = await x.q.first('SELECT COUNT(*) AS n FROM signups WHERE org = ?1 AND camp = ?2 AND id IN (SELECT value FROM json_each(?3))', c, l), sum = st => '(SELECT COUNT(*) FROM kids WHERE org = ?1 AND grp = cgroups.id AND status IN (' + st + ') AND signup' + mine + ')';
  if (n.n) await x.q.batch([x.q.st('UPDATE cgroups SET taken = taken - ' + sum("'in', 'offer'") + ', waiting = waiting - ' + sum("'wait'") + ' WHERE org = ?1 AND camp = ?2', c, l),
    x.q.st('DELETE FROM healthlog WHERE org = ?1 AND kid IN (SELECT id FROM kids WHERE org = ?1 AND signup' + mine + ')', c, l), x.q.st('DELETE FROM signups WHERE org = ?1 AND camp = ?2 AND id IN (SELECT value FROM json_each(?3))', c, l)]);
  return json({ ok: true, families: n.n });
}
/* a waiver is never changed: new words make a new version, and earlier sign-ups keep the one they signed. Versions nobody signed go */
async function saveWaiver(x) {
  const text = para(x.b.text, 100000), cur = x.camp.waiver, id = x.camp.row.id;
  if ((cur ? cur.body : '') === text) return again(x); if (!(await allow(x.env, 'wv:' + id, 60, DAY))) return bad('slow_down', 429);
  const w = text ? newId('w') : null;
  await x.q.batch([...(w ? [newWaiverSt(x.q, w, id, text, x.t)] : []), x.q.st('UPDATE camps SET waiver = ?3 WHERE org = ?1 AND id = ?2', id, w),
    x.q.st('DELETE FROM waivers WHERE org = ?1 AND camp = ?2 AND id IS NOT ?3 AND id NOT IN (SELECT waiver FROM signups WHERE org = ?1 AND camp = ?2 AND waiver IS NOT NULL)', id, w)]);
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
  const still = " AND EXISTS (SELECT 1 FROM kids WHERE org = ?1 AND id = ?3 AND status = ?4 AND grp = ?2 AND (?5 = 0 OR offer > ?5))", now = o.live || 0;   // still in this group too: they may just have been moved
  const st = [q.st('UPDATE cgroups SET cap = CASE WHEN ?8 = 1 AND taken + ?6 > cap THEN cap + 1 ELSE cap END, taken = taken + ?6, waiting = waiting + ?7 WHERE org = ?1 AND id = ?2' + still, k.grp, k.id, from, now, m[1], m[2], o.raise ? 1 : 0)];
  /* a waiting child gets the sibling discount if a brother or sister already has a spot */
  if (what === 'offer') st.push(q.st("UPDATE kids SET off = CASE WHEN EXISTS (SELECT 1 FROM kids b WHERE b.org = ?1 AND b.signup = ?4 AND b.id != ?2 AND b.status IN ('in', 'offer')) THEN MIN(price, ?3) ELSE 0 END WHERE org = ?1 AND id = ?2 AND status = 'wait' AND grp = ?5", k.id, o.sib || 0, k.signup, k.grp));
  st.push(q.st('UPDATE kids SET status = ?5, offer = ?6, why = ?7 WHERE org = ?1 AND id = ?2 AND status = ?3 AND grp = ?8 AND (?4 = 0 OR offer > ?4)', k.id, from, now, m[0], o.until || null, m[0] === 'out' ? what : null, k.grp));
  try { const r = await q.batch(st); return r[r.length - 1].meta.changes ? 'ok' : 'changed'; } catch (e) { if (/CHECK/i.test(String(e && e.message))) return 'full'; throw e; }
}
/* offers nobody answered in time: back to their place in line. The old end time stays, so the organizer can see it was missed */
const lapse = (q, t) => q.batch([
  q.st("UPDATE cgroups SET taken = taken - (SELECT COUNT(*) FROM kids k WHERE k.org = ?1 AND k.grp = cgroups.id AND k.status = 'offer' AND k.offer <= ?2), waiting = waiting + (SELECT COUNT(*) FROM kids k WHERE k.org = ?1 AND k.grp = cgroups.id AND k.status = 'offer' AND k.offer <= ?2) WHERE org = ?1 AND id IN (SELECT grp FROM kids WHERE org = ?1 AND status = 'offer' AND offer <= ?2)", t),
  q.st("UPDATE kids SET status = 'wait' WHERE org = ?1 AND status = 'offer' AND offer <= ?2", t)]);
/* one more private link to this family's page. Only its hash is kept, so it is shown once */
async function freshLink(q, signup, t, site) {
  const k = rand(20); await q.batch([q.st('INSERT INTO links (id, org, signup, at) VALUES (?2, ?1, ?3, ?4)', await sha('plink:' + k), signup, t),
    q.st('DELETE FROM links WHERE org = ?1 AND signup = ?2 AND id NOT IN (SELECT id FROM links WHERE org = ?1 AND signup = ?2 ORDER BY at DESC, rowid DESC LIMIT ' + MAX_LINKS + ')', signup)]);
  return site + '/p/' + k;
}
/* ends every private link the family has. The first one is part of the sign-up itself; an 'r' at its start marks a family from a backup file */
const endLinks = (q, signup) => [q.st('DELETE FROM links WHERE org = ?1 AND signup = ?2', signup), q.st("UPDATE signups SET th = CASE WHEN substr(th, 1, 1) = 'r' THEN 'r' ELSE 'x' END || ?3 WHERE org = ?1 AND id = ?2", signup, rand(32))];
/* the link for the organizer to send, or emailed for them */
async function privateLink(x) {
  if (x.b.replace === true) await x.q.batch(endLinks(x.q, x.kid.signup));
  if (x.b.email !== true) return json({ ok: true, link: await freshLink(x.q, x.kid.signup, x.t, x.url.origin) });
  return json({ ok: true, mail: await mailFamily(x, x.kid.status === 'offer' ? 'offer' : 'link', x.kid.status === 'offer' ? { kid: x.kid.id, tz: tzOf(x.b.tz) } : {}) });
}
/* the parent's email was typed wrong: links that went to the wrong person stop working, and emails still waiting for them are dropped */
async function fixEmail(x) {
  const e = line(x.b.email, 200).toLowerCase(), s = x.kid.signup; if (!EMAIL_RE.test(e)) return bad('check', 400, { fields: { email: 'Check this email address' } });
  await x.q.batch([...endLinks(x.q, s), x.q.st("UPDATE mailq SET status = 'no', why = 'old' WHERE org = ?1 AND signup = ?2 AND status = 'wait'", s), x.q.st("UPDATE signups SET d = json_set(d, '$.parent.email', ?3) WHERE org = ?1 AND id = ?2", s, e)]);
  return json({ ok: true, email: e });
}
async function moveSpot(x) {
  const { do: what, from } = x.b; if (!Object.hasOwn(MOVES, String(what)) || what === 'no') return bad('bad_request');
  const o = { raise: x.b.raise === true }; if (what === 'offer') { const no = await late(x, x.kid.camp); if (no) return no; await lapse(x.q, x.t); o.until = x.t + OFFER_HOURS * 3600000; const c = await x.q.first('SELECT d FROM camps WHERE org = ?1 AND id = ?2', x.kid.camp); o.sib = JSON.parse(c.d).sib || 0; }
  const r = await move(x.q, x.kid, what, String(from), o); if (r !== 'ok') return bad(r, 409); if (payOn(x.env) && MOVES[what][from][1] > 0) { await x.q.batch(await overSt(x.env, x.q, x.kid.camp, 1, x.t)); x.ctx.waitUntil(sendMails(x.env, 5)); }
  return json(Object.assign({ ok: true }, what === 'offer' ? { until: o.until, link: await freshLink(x.q, x.kid.signup, x.t, x.url.origin), mail: await mailFamily(x, 'offer', { kid: x.kid.id, tz: tzOf(x.b.tz) }) } : {}));
}
/* to another group of the same camp. Both groups' counts and the child change together, or nothing does */
async function moveGroup(x) {
  if (x.b.from !== x.kid.grp) return bad('changed', 409);
  const k = x.kid, to = await x.q.first('SELECT * FROM cgroups WHERE org = ?1 AND id = ?2 AND camp = ?3', String(x.b.to), k.camp); if (!to || to.id === k.grp || k.status === 'out') return bad('bad_request');
  const w = k.status === 'wait' ? 1 : 0, still = ' AND EXISTS (SELECT 1 FROM kids WHERE org = ?1 AND id = ?3 AND grp = ?4 AND status = ?5)', a = [k.id, k.grp, k.status, 1 - w, w], price = x.b.price === true;
  try {
    const r = await x.q.batch([x.q.st('UPDATE cgroups SET taken = taken - ?6, waiting = waiting - ?7 WHERE org = ?1 AND id = ?2' + still, k.grp, ...a),
      x.q.st('UPDATE cgroups SET cap = CASE WHEN ?8 = 1 AND taken + ?6 > cap THEN cap + 1 ELSE cap END, taken = taken + ?6, waiting = waiting + ?7 WHERE org = ?1 AND id = ?2' + still, to.id, ...a, x.b.raise === true ? 1 : 0),
      x.q.st('UPDATE kids SET grp = ?5, off = CASE WHEN ?6 = 1 THEN MIN(off, ?7) ELSE off END, price = CASE WHEN ?6 = 1 THEN ?7 ELSE price END WHERE org = ?1 AND id = ?2 AND grp = ?3 AND status = ?4', k.id, k.grp, k.status, to.id, price ? 1 : 0, to.price)]);
    if (!r[2].meta.changes) return bad('changed', 409);
  } catch (e) { if (/CHECK/i.test(String(e && e.message))) return bad('full', 409); throw e; }
  return json(Object.assign({ ok: true }, x.b.tell === true ? { mail: await mailFamily(x, 'update', {}) } : {}));
}

/* ---------- emails ---------- */
const mailOn = env => !!(env.EMAIL && env.MAIL_FROM && env.SITE_URL);
const mailId = async (org, what) => 'e' + (await sha('mail:' + org + ':' + what)).slice(0, 16);
/* with no email set up, or past a limit, the row says so at once, instead of waiting for a day that may come months later */
const mailSt = (env, q, id, o) => { const why = !mailOn(env) ? 'off' : o.limit ? 'limit' : null; return q.st('INSERT INTO mailq (id, org, camp, signup, kind, addr, d, status, why, due, at) VALUES (?2, ?1, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10) ON CONFLICT(id) DO NOTHING', id, o.camp || null, o.signup || null, o.kind, o.addr, JSON.stringify(o.d || {}), why ? 'no' : 'wait', why, o.t); };
/* one email to this child's family, now. Says what became of it: sent, wait or no */
async function mailFamily(x, kind, d) {
  const s = await x.q.first("SELECT d ->> '$.parent.email' AS e FROM signups WHERE org = ?1 AND id = ?2", x.kid.signup), id = await mailId(x.q.org, kind + ':' + x.kid.signup + ':' + x.t);
  const limit = !(await spend(x.env, [['fs:' + x.kid.signup, FAMILY_MAILS], ['fa:' + boxOf(s.e), FAMILY_DAY], ['fc:' + x.club.id, CLUB_FAMILY]]));
  await mailSt(x.env, x.q, id, { camp: x.kid.camp, signup: x.kid.signup, kind, addr: s.e, d, t: x.t, limit }).run(); return sendOne(x.env, x.q, id);
}
/* the whole queue in small lots, a few at a time. Group messages wait behind the ones a family is waiting for */
async function sendMails(env, max) {
  if (!mailOn(env)) return; const t = nowMs(env), hold = await env.DB.prepare("SELECT v FROM appmeta WHERE k = 'mailhold'").first(); if (hold && Number(hold.v) > t) return;
  const rows = (await sys(env, 'send emails', "SELECT id, org FROM mailq WHERE status = 'wait' AND due <= ?1 ORDER BY kind = 'msg', due, rowid LIMIT ?2", t, max).all()).results || []; let stop = false;
  const lane = async () => { while (rows.length && !stop) { const r = rows.shift(); if ((await sendOne(env, scoped(env, r.org), r.id)) === 'stop') stop = true; } };
  await Promise.all([lane(), lane(), lane(), lane()]);
}
const NEVER = { E_RECIPIENT_NOT_ALLOWED: 'test', E_RECIPIENT_SUPPRESSED: 'bounced', E_VALIDATION_ERROR: 'refused', E_FIELD_MISSING: 'refused', E_CONTENT_TOO_LARGE: 'refused' };
async function sendOne(env, q, id) {
  /* claimed first, in one step: whoever claims it is the only one who sends it */
  const t = nowMs(env), m = await q.first("UPDATE mailq SET status = 'send', tries = tries + 1, due = ?3 WHERE org = ?1 AND id = ?2 AND status = 'wait' RETURNING *", id, t); if (!m) { const r = await q.first('SELECT status FROM mailq WHERE org = ?1 AND id = ?2', id); return r ? r.status : 'no'; }
  const set = (status, why, due, back) => q.run('UPDATE mailq SET status = ?3, why = ?4, due = ?5, tries = tries - ?6 WHERE org = ?1 AND id = ?2', id, status, why || null, due || t, back ? 1 : 0);
  let w; try { w = await compose(env, q, m, t); } catch (e) { console.error('email not written', m.kind, String(e && e.message || e).slice(0, 120)); await set('no', 'failed'); return 'no'; }
  if (!w) { await set('no', 'old'); return 'no'; }
  try { await mail(env, m.addr, w); } catch (e) {
    const c = String(e && e.code || ''); console.error('email not sent', m.kind, c || 'no code');
    if (NEVER[c]) { await set('no', NEVER[c]); return 'no'; }
    if (/DAILY_LIMIT|ACCOUNT_SUSPENDED|SENDER_|NOT_READY/.test(c)) { await env.DB.prepare("INSERT OR REPLACE INTO appmeta (k, v) VALUES ('mailhold', ?1)").bind(String(t + 3600000)).run(); await set('wait', 'limit', t, true); return 'stop'; }
    if (c === 'E_RATE_LIMIT_EXCEEDED') { await set('wait', 'busy', t + 120000, true); return 'stop'; }
    if (!c) { await set('no', 'unsure'); return 'no'; }   // no answer at all: it may have gone, and nobody should get two
    if (m.tries >= MAIL_TRIES) { await set('no', 'failed'); return 'no'; }
    await set('wait', 'busy', t + MAIL_WAIT[m.tries - 1] * 60000); return 'wait';
  }
  await set('sent'); return 'sent';
}
/* how an email looks: one white card with the club's colour on top. The same parts make the plain-text copy */
const inkOn = h => { const [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(h.substr(i, 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.183 ? '#101010' : '#ffffff'; };
/* only full https addresses in the text become links, exactly as typed */
function letter(club, parts, foot, inbox) {
  const e = escHtml, F = 'font-family:Arial,Helvetica,sans-serif;', ink = inkOn(club.color), br = t => String(t).split(/(https:\/\/[^\s<>"']+)/).map((u, i) => { if (i % 2 === 0) return e(u); const end = /[.,;:!?)]*$/.exec(u)[0], a = e(u.slice(0, u.length - end.length)); return '<a href="' + a + '" style="color:#1f3264">' + a + '</a>' + end; }).join('').replace(/\n/g, '<br>'), first = parts.find(p => p.p) || { p: '' };
  const row = (h, pad) => '<tr><td style="padding:' + (pad || '0 24px 14px') + ';' + F + 'font-size:16px;line-height:24px;color:#1b1917">' + h + '</td></tr>';
  const html = parts.map(p => (p.h ? row('<h1 style="margin:0;font-size:22px;line-height:28px;color:#1b1917">' + e(p.h) + '</h1>') : p.big ? row('<span style="font-size:34px;line-height:42px;font-weight:bold;letter-spacing:4px">' + e(p.big) + '</span>') : p.b ? row('<b>' + e(p.b) + '</b><br>' + br(p.t) + (p.link ? '<br><a href="' + e(p.link[1]) + '" style="color:#1f3264">' + e(p.link[0]) + '</a>' : '')) :
    p.btn ? '<tr><td style="padding:4px 24px 20px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="' + club.color + '" style="background-color:' + club.color + ';border-radius:12px"><a href="' + e(p.btn[1]) + '" style="display:block;padding:15px 26px;' + F + 'font-size:17px;line-height:22px;font-weight:bold;color:' + ink + ';text-decoration:none">' + e(p.btn[0]) + '</a></td></tr></table></td></tr>' : row(br(p.p)))).join('');
  return {
    html: '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>' + e(club.name) + '</title></head><body style="margin:0;padding:0;background-color:#f5f3ef"><div style="display:none;max-height:0;overflow:hidden">' + e(inbox || first.p).slice(0, 140) + '</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f5f3ef" style="background-color:#f5f3ef"><tr><td align="center" style="padding:20px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="max-width:600px;background-color:#ffffff;border-radius:16px"><tr><td bgcolor="' + club.color + '" style="background-color:' + club.color + ';border-radius:16px 16px 0 0;padding:16px 24px;' + F + 'font-size:18px;line-height:24px;font-weight:bold;color:' + ink + '">' + (club.logo ? '<img src="' + e(club.logo) + '" width="40" height="40" alt="" style="vertical-align:middle;border-radius:8px;margin-right:12px;background-color:#ffffff;object-fit:contain">' : '') + e(club.name) + '</td></tr><tr><td style="height:20px;line-height:20px;font-size:1px">&nbsp;</td></tr>' + html + (foot ? '<tr><td style="padding:14px 24px 20px;border-top:1px solid #e4dfd6;' + F + 'font-size:13px;line-height:19px;color:#5d5750">' + br(foot) + '</td></tr>' : '') + '</table></td></tr></table></body></html>',
    text: parts.map(p => p.h || p.big || (p.b ? p.b + '\n' + p.t + (p.link ? '\n' + p.link[1] : '') : p.btn ? p.btn[0] + ':\n' + p.btn[1] : p.p)).join('\n\n') + (foot ? '\n\n--\n' + foot : '') + '\n'
  };
}
const dOut = d => new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(Date.parse(d + 'T00:00:00Z'));
const tOut = v => { const [h, m] = v.split(':').map(Number); return (h % 12 || 12) + (m ? ':' + String(m).padStart(2, '0') : '') + (h < 12 ? ' am' : ' pm'); };
const whenOut = (a, b, from, to) => dOut(a) + (b && b !== a ? ' to ' + dOut(b) : '') + ', ' + (b || a).slice(0, 4) + (from ? ', ' + (to ? tOut(from) + ' to ' + tOut(to) : 'from ' + tOut(from)) : '');
const moneyOut = c => '$' + (c / 100).toLocaleString('en-CA', c % 100 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : {});
const nthOut = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const tzOf = z => { try { new Intl.DateTimeFormat('en-US', { timeZone: String(z) }); return typeof z === 'string' && z ? z.slice(0, 60) : 'America/Winnipeg'; } catch (e) { return 'America/Winnipeg'; } };
/* strangers fill in the sign-up form, so a name goes in an email only if it reads like one: no web addresses, no messages */
const nameOut = (n, other) => (/^[\p{L}\p{M}][\p{L}\p{M}' -]{0,29}$/u.test(n) ? n : other);
/* writes one email from what is true right now. Nothing about health is read here. Null: there is no point sending it any more */
async function compose(env, q, m, t) {
  const o = await env.DB.prepare('SELECT o.id, o.name, o.color, o.logov, o.reply, o.payto, u.email AS own FROM orgs o JOIN users u ON u.id = o.by WHERE o.id = ?1').bind(q.org).first(); if (!o) return null; if (WEB.test(o.name)) o.name = 'A camp organizer';   // names from before the rule
  const site = env.SITE_URL, d = JSON.parse(m.d), club = { name: o.name, color: o.color, logo: o.logov ? site + '/logo/' + o.id + '?v=' + o.logov : null }, from = o.name.replace(/[<>"@,;:\\]/g, ' ').trim() + ' via CampTally', reply = o.reply || o.own;
  const out = (subject, parts, foot, inbox, cl) => Object.assign({ subject: line(subject, 150), from, reply }, letter(cl || club, parts, foot, inbox)), own = { name: 'CampTally', color: '#1f3264' };
  if (m.kind === 'invite') { const h = await q.first('SELECT id FROM invites WHERE org = ?1 AND email = ?2', m.addr); if (!h) return null;
    return out(o.name + ' asked you to help run camp', [{ h: o.name + ' asked you to help' }, { p: 'They use CampTally for camp sign-up and camp day.' }, { p: 'To say yes or no, open it on your phone and sign in with this email address. A 6-digit code comes by email, so there is no password.' }, { btn: ['Open CampTally', site] }], 'If you don\'t know ' + o.name + ', ignore this email. You are not in their club unless you say yes.'); }
  const site1 = (subject, parts, foot, re) => Object.assign(out(subject, parts, foot, '', own), { from: 'CampTally', reply: re });
  /* to who runs the site: something about a payment needs them */
  if (m.kind === 'own') { const w = OWNER_NEWS[d.what](d, o); return site1(w[0], [{ h: w[0] }, ...w.slice(1).map(p => ({ p })), { btn: ['Open CampTally', site] }], 'You get this because you run CampTally.', d.what === 'ask' ? o.own : undefined); }
  if (m.kind === 'answer') return site1('Your refund request for ' + d.name, [{ h: 'About your refund' }, { p: ANSWERS[d.a](d) }, { btn: ['Open CampTally', site] }], 'You asked about this in CampTally.');
  const c = m.camp ? await getCamp(q, m.camp) : null; if (!c) return null; const camp = c.out;
  if (m.kind === 'due') { const w = (await owing(q)).find(y => y.id === m.camp); if (!w) return null; const by = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'America/Winnipeg' }).format(w.due);
    return site1(camp.name + ' has grown past ' + FREE_KIDS + ' athletes', [{ h: camp.name + ' has ' + camp.in + ' athletes' }, { p: 'Your free camp covers up to ' + FREE_KIDS + '. With more, this camp is ' + moneyOut(await priceOf(q)) + '. Nobody was turned away.' }, { p: 'Please pay by ' + by + '. After that, new sign-ups, emails to groups, the Excel file and opening another camp wait until it is paid. Camp day always works.' }, { btn: ['Open the camp', site + '/?camp=' + m.camp] }], 'Back at ' + FREE_KIDS + ' athletes or fewer, there is nothing to pay.'); }
  if (m.kind === 'cancel') { const s = await q.first('SELECT id FROM signups WHERE org = ?1 AND id = ?2', m.signup); if (!s || camp.status !== 'cancelled') return null; const w = cancelWords(camp, o.name); return out(w.subject, [{ h: w.subject }, ...w.body.map(p => ({ p })), { btn: ['See your sign-up', await freshLink(q, s.id, t, site)] }], w.foot); }
  if (camp.status === 'cancelled' && m.kind !== 'warn') return null;
  if (m.kind === 'warn') { const n = await q.first('SELECT COUNT(*) AS n FROM signups WHERE org = ?1 AND camp = ?2', m.camp); if (!n.n) return null;
    return Object.assign(out(camp.name + ': families\' details are deleted on ' + dOut(camp.wipe), [{ h: 'Save what you need by ' + dOut(camp.wipe) }, { p: 'On ' + dOut(camp.wipe) + ', ' + camp.wipe.slice(0, 4) + ', CampTally deletes the families\' details for ' + camp.name + ': kids, contacts, signed waivers, payments and check-ins.' }, { p: 'If you need any of it, open the camp and save the Excel file and the signed waivers first. The camp\'s own setup stays, so you can still copy it.' }, { btn: ['Open the camp', site + '/?camp=' + m.camp] }], 'You can choose another date on the camp\'s page, under Clean-up.', '', own), { from: 'CampTally', reply: undefined }); }
  if (m.kind === 'msg') {
    const g = await q.first('SELECT * FROM msgs WHERE org = ?1 AND id = ?2', d.msg); if (!g) return null; const parts = [{ h: g.subject }, { p: g.body }];
    if (g.aud === 'owe') { const s = await q.all("SELECT id FROM signups WHERE org = ?1 AND camp = ?2 AND lower(d ->> '$.parent.email') = ?3 ORDER BY created", m.camp, m.addr); let left = 0, one = null; for (const y of s) { const f = await family(q, y.id); if (f.owed > f.paid) { left += f.owed - f.paid; one = one || y.id; } } if (!one) return null; parts.push({ b: 'Left to pay', t: payWords(camp, o, left) }, { btn: ['See your sign-up', await freshLink(q, one, t, site)] }); }
    return out(g.subject, parts, 'From ' + o.name + ', about ' + camp.name + '. Reply to this email to reach them.', g.body);
  }
  /* the rest are about one family */
  const s = await q.first('SELECT d FROM signups WHERE org = ?1 AND id = ?2', m.signup), kids = await q.all('SELECT id, first, grp, status, price, off, offer, seq FROM kids WHERE org = ?1 AND signup = ?2 ORDER BY seq', m.signup); if (!s || !kids.length) return null;
  const grp = id => camp.groups.find(g => g.id === id) || { name: '' }, foot = 'You get this because this address was used to sign up for ' + camp.name + '. Reply to this email to reach ' + o.name + '.';
  const link = () => freshLink(q, m.signup, t, site);
  if (m.kind === 'offer') {
    const k = kids.find(y => y.id === d.kid); if (!k || k.status !== 'offer' || k.offer <= t) return null; const g = grp(k.grp), by = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: tzOf(d.tz), timeZoneName: 'short' }).format(k.offer);
    return out('A spot opened at ' + camp.name, [{ h: 'A spot opened for ' + nameOut(k.first, 'your child') }, { p: 'It is in ' + g.name + ' at ' + camp.name + ', ' + whenOut(g.start || camp.start, g.end || camp.end, g.from || camp.from, g.to || camp.to) + '.' + (k.price - k.off ? ' The price is ' + moneyOut(k.price - k.off) + '.' : '') }, { p: 'Please say yes or no by ' + by + '. After that the spot can go to the next child in line.' }, { btn: ['Answer', await link()] }], foot);
  }
  const live = kids.filter(k => k.status !== 'out'); if (!live.length) return null; const inn = live.filter(k => k.status === 'in'), rows = [];
  for (const k of live) { const g = grp(k.grp), ownDays = g.start && (g.start !== camp.start || g.end !== camp.end) || g.from; rows.push(nameOut(k.first, 'Your child') + ': ' + g.name + (k.status === 'in' ? '' : k.status === 'offer' ? ' (a spot is on offer, open your page to answer)' : ' (waitlist, ' + nthOut((await q.first("SELECT COUNT(*) AS n FROM kids WHERE org = ?1 AND grp = ?2 AND status = 'wait' AND seq < ?3", k.grp, k.seq)).n + 1) + ' in line)') + (ownDays ? '\n' + whenOut(g.start || camp.start, g.end || camp.end, g.from || camp.from, g.to || camp.to) : '')); }
  const f = await family(q, m.signup), left = f.owed - f.paid, parts = [], title = m.kind === 'update' ? 'Your sign-up changed' : m.kind === 'link' ? 'Your sign-up' : !inn.length ? 'You\'re on the waitlist' : inn.length < live.length ? 'Your sign-up is in' : 'You\'re signed up';
  parts.push({ h: title }, { p: m.kind === 'update' ? 'Here is how it is now.' : inn.length ? 'Thanks for signing up for ' + camp.name + '. Here is what you need to know.' : 'Thanks for signing up for ' + camp.name + '. We\'ll email you if a spot opens. You don\'t need to pay anything now.' }, { b: live.length > 1 ? 'Your kids' : 'Who', t: rows.join('\n') }, { b: 'When', t: whenOut(camp.start, camp.end, camp.from, camp.to) });
  if (camp.place || camp.address) parts.push({ b: 'Where', t: [camp.place, camp.address].filter(Boolean).join('\n'), link: camp.address ? ['See it on a map', 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent([camp.place, camp.address].filter(Boolean).join(', '))] : null });
  if (camp.bring && inn.length) parts.push({ b: 'What to bring', t: camp.bring });
  if (f.owed) parts.push({ b: 'Paying', t: left > 0 ? payWords(camp, o, left) : 'All paid. Thank you.' });
  if (camp.contact) parts.push({ b: 'Questions', t: camp.contact });
  parts.push({ btn: ['See your sign-up', await link()] }, { p: 'That page always shows how things stand. The link is private to your family, so please don\'t forward this email.' });
  return out(title + ': ' + camp.name, parts, foot);
}
const payWords = (camp, o, left) => { const how = [camp.etransfer && o.payto && 'Send an e-transfer to ' + o.payto, camp.cash && (camp.etransfer && o.payto ? 'pay cash' : 'Pay cash')].filter(Boolean).join(', or ') + ''; return moneyOut(left) + (camp.payBy ? ', by ' + dOut(camp.payBy) : '') + '.' + (how ? ' ' + how + '.' : '') + (camp.payNote ? '\n' + camp.payNote : ''); };

/* ---------- a message to a group. Each address gets one copy, however many kids they have ---------- */
async function audience(x, aud) {
  const id = x.camp.row.id, k = await x.q.all("SELECT k.signup, k.grp, k.status, k.price, k.off, lower(s.d ->> '$.parent.email') AS e, substr(s.th, 1, 1) = 'r' AS r FROM kids k JOIN signups s ON s.id = k.signup WHERE k.org = ?1 AND s.org = ?1 AND k.camp = ?2 ORDER BY k.seq", id);
  if (!['all', 'owe', 'wait'].includes(aud) && !x.camp.groups.some(g => g.id === aud)) return null;
  /* families from a backup file are left out: a file can hold anyone's address, and they never signed up here */
  const f = aud === 'owe' ? await families(x.q, k, id) : null, all = k.filter(r => (aud === 'wait' ? r.status === 'wait' || r.status === 'offer' : r.status === 'in' && (aud === 'all' || (f ? f[r.signup].owed > f[r.signup].paid : r.grp === aud))));
  const by = new Map(), hit = all.filter(r => !r.r); hit.forEach(r => { if (!by.has(r.e)) by.set(r.e, r.signup); }); return { list: [...by], kids: hit.length, restored: new Set(all.filter(r => r.r).map(r => r.e)).size };
}
function messageFields(b) { const f = {}, v = { subject: line(b.subject, 100), body: para(b.body, 5000) }; if (!v.subject) f.subject = 'Give it a subject'; if (!v.body) f.body = 'Type your message'; return { v, f }; }
async function checkMessage(x) {
  const no = await late(x, x.camp.row.id); if (no) return no;
  const { v, f } = messageFields(x.b); if (Object.keys(f).length) return bad('check', 400, { fields: f }); const a = await audience(x, x.b.to); if (!a) return bad('bad_request');
  return json(Object.assign({ n: a.list.length, kids: a.kids, restored: a.restored, from: x.club.name, reply: x.club.reply || (await ownerMail(x)), on: mailOn(x.env) }, v));
}
const ownerMail = async x => (await x.env.DB.prepare('SELECT u.email FROM orgs o JOIN users u ON u.id = o.by WHERE o.id = ?1').bind(x.club.id).first()).email;
async function sendMessage(x) {
  const no = await late(x, x.camp.row.id); if (no) return no;
  const { v, f } = messageFields(x.b), id = x.camp.row.id; if (Object.keys(f).length) return bad('check', 400, { fields: f }); if (!/^[a-f0-9]{32}$/.test(x.b.once || '')) return bad('bad_request'); if (!mailOn(x.env)) return bad('email_not_set_up', 503);
  const mid = 'm' + (await sha('msg:' + x.q.org + ':' + id + ':' + x.b.once)).slice(0, 16), had = await x.q.first('SELECT n FROM msgs WHERE org = ?1 AND id = ?2', mid); if (had) return json({ ok: true, n: had.n });
  const a = await audience(x, x.b.to); if (!a) return bad('bad_request'); if (!a.list.length) return bad('nobody', 409);
  if (a.list.length !== x.b.n) return bad('count_changed', 409, { n: a.list.length });   // the number on the button must be the number sent
  /* a new account can't mail the world: how many a day depends on how long the organizer has been here */
  const by = await x.env.DB.prepare('SELECT u.id, u.created FROM orgs o JOIN users u ON u.id = o.by WHERE o.id = ?1').bind(x.club.id).first(), fresh = x.t - by.created < NEW_DAYS * DAY, max = fresh ? NEW_GROUP : GROUP_DAY;
  if (!(await allow(x.env, 'gm:' + id, CAMP_MESSAGES, DAY))) return bad('slow_down', 429);
  if (!(await spend(x.env, [['gr:' + by.id, max]], a.list.length))) return bad('mail_budget', 429, { max, fresh });
  if (fresh && !(await spend(x.env, [['gn', ALL_NEW]], a.list.length))) { await giveBack(x.env, ['gr:' + by.id], a.list.length); return bad('mail_busy', 429); }
  const rows = []; for (const [e, s] of a.list) rows.push([await mailId(x.q.org, 'msg:' + mid + ':' + e), s, e]);
  await x.q.batch([x.q.st('INSERT INTO msgs (id, org, camp, aud, subject, body, n, uid, at) VALUES (?2, ?1, ?3, ?4, ?5, ?6, ?7, ?8, ?9) ON CONFLICT(id) DO NOTHING', mid, id, x.b.to, v.subject, v.body, rows.length, x.u.id, x.t),
    x.q.st("INSERT INTO mailq (id, org, camp, signup, kind, addr, d, status, due, at) SELECT value->>0, ?1, ?2, value->>1, 'msg', value->>2, ?4, 'wait', ?5, ?5 FROM json_each(?3) WHERE true ON CONFLICT(id) DO NOTHING", id, JSON.stringify(rows), JSON.stringify({ msg: mid }), x.t)]);
  x.ctx.waitUntil(sendMails(x.env, MAIL_LOT)); return json({ ok: true, n: rows.length });
}
async function mailLog(x) {
  const id = x.camp.row.id, m = await x.q.all('SELECT id, aud, subject, body, n, at FROM msgs WHERE org = ?1 AND camp = ?2 ORDER BY at DESC LIMIT 50', id), c = await x.q.all("SELECT d ->> '$.msg' AS m, status, why, COUNT(*) AS n FROM mailq WHERE org = ?1 AND camp = ?2 AND kind = 'msg' GROUP BY 1, 2, 3", id), h = await x.env.DB.prepare("SELECT v FROM appmeta WHERE k = 'mailhold'").first();
  const num = (i, f) => c.filter(r => r.m === i && f(r)).reduce((t, r) => t + r.n, 0);
  return json({ on: mailOn(x.env), hold: h && Number(h.v) > x.t ? Number(h.v) : null, msgs: m.map(r => Object.assign(r, { sent: num(r.id, y => y.status === 'sent'), wait: num(r.id, y => y.status === 'wait' || y.status === 'send'), no: num(r.id, y => y.status === 'no' && y.why !== 'old') })),
    bad: await x.q.all("SELECT q.addr, q.kind, q.why, q.at, s.d ->> '$.parent.name' AS name FROM mailq q LEFT JOIN signups s ON s.id = q.signup WHERE q.org = ?1 AND q.camp = ?2 AND q.status = 'no' AND q.why != 'old' ORDER BY q.at DESC LIMIT 60", id) });
}

/* ---------- what coaches pay for a camp. A camp counts as paid only after Stripe itself was asked. The phone never says what it costs ---------- */
const priceIds = env => new Map(String(env.STRIPE_PRICES || '').split(',').map(p => p.split('=').map(v => v.trim())).filter(p => /^\d+$/.test(p[0]) && p[1]).map(p => [Number(p[0]), p[1]]));
const payFrom = env => Date.parse(env.PAY_FROM || '') || 0;
const payOn = env => { if (!env.STRIPE_KEY || !env.STRIPE_HOOK || !env.SITE_URL || !payFrom(env)) return false; const m = priceIds(env); return m.has(PRICE_FIRST) && m.has(PRICE_NEXT); };
const COVERS = ['paid', 'asked', 'refunded'], COVER = "kind != 'free' AND status IN ('paid', 'asked', 'refunded')";   // refunded by hand: that camp keeps running
/* camps the club has paid for and didn't get back. Free and given ones don't count */
const priceOf = async q => ((await q.first("SELECT COUNT(*) AS n FROM bills WHERE org = ?1 AND kind = 'pay' AND status IN ('paid', 'asked', 'credit')")).n < FIRST_CAMPS ? PRICE_FIRST : PRICE_NEXT);
/* free camps that grew past their limit and aren't paid yet */
const owing = q => q.all('SELECT id, name, due FROM camps WHERE org = ?1 AND due IS NOT NULL AND status != \'cancelled\' AND (SELECT COALESCE(SUM(taken), 0) FROM cgroups WHERE org = ?1 AND camp = camps.id) > ' + FREE_KIDS + ' AND NOT EXISTS (SELECT 1 FROM bills WHERE org = ?1 AND camp = camps.id AND ' + COVER + ') ORDER BY due');
const payFirst = async (x, c) => bad('pay_first', 402, { camp: { id: c.id, name: c.name }, price: await priceOf(x.q) });
/* the answer for things that wait until a late camp is paid. Never asked for camp day, contacts or health notes */
async function late(x, camp) { if (!payOn(x.env)) return null; const c = (await owing(x.q)).find(y => y.id === camp && y.due <= x.t); return c ? payFirst(x, c) : null; }
/* runs with whatever adds athletes. by: how many came. The first time past the limit starts the week; past it again later leaves at least a day.
   The email joins the queue in the same step, so there is one, however many sign up at once */
async function overSt(env, q, camp, by, t) {
  const first = t + DUE_DAYS * DAY, more = t + DAY, off = mailOn(env) ? null : 'off', n = '(SELECT COALESCE(SUM(taken), 0) FROM cgroups WHERE org = ?1 AND camp = ?2)';
  return [q.st('UPDATE camps SET due = CASE WHEN due IS NULL THEN ?3 ELSE MAX(due, ?4) END WHERE org = ?1 AND id = ?2 AND ' + n + ' > ' + FREE_KIDS + ' AND (due IS NULL OR ' + n + ' - ?5 <= ' + FREE_KIDS + ") AND EXISTS (SELECT 1 FROM bills WHERE org = ?1 AND camp = ?2 AND kind = 'free') AND NOT EXISTS (SELECT 1 FROM bills WHERE org = ?1 AND camp = ?2 AND " + COVER + ')', camp, first, more, by),
    q.st("INSERT INTO mailq (id, org, camp, kind, addr, status, why, due, at) SELECT ?3, ?1, c.id, 'due', u.email, ?4, ?5, ?6, ?6 FROM camps c JOIN orgs o ON o.id = c.org JOIN users u ON u.id = o.by WHERE c.org = ?1 AND c.id = ?2 AND c.due IN (?7, ?8) ON CONFLICT(id) DO NOTHING", camp, await mailId(q.org, 'due:' + camp + ':' + t), off ? 'no' : 'wait', off, t, first, more)];
}
const billOut = b => ({ id: b.id, camp: b.camp, name: b.name, start: b.start, kind: b.kind, amt: b.amt, status: b.status, at: b.at, paid: b.paid, back: b.back, backat: b.backat, todo: b.todo > 0, asked: b.asked, ans: b.ans });
/* what opening a camp would use up: the organizer's one free camp, a payment or a gift that waits, or money */
async function nextCover(x) {
  if (!(await sys(x.env, 'free camp used', "SELECT 1 FROM bills WHERE uid = ?1 AND kind = 'free'", x.orgRow.by).first())) return 'free';
  const w = await x.q.first("SELECT kind FROM bills WHERE org = ?1 AND status = 'credit' ORDER BY kind = 'pay' DESC, at, id LIMIT 1"); return w ? (w.kind === 'pay' ? 'credit' : 'gift') : 'pay';
}
/* how one camp stands. Null where coaches don't pay, and for helpers */
async function payOf(x, camp) {
  if (!payOn(x.env) || x.club.role !== 'owner') return null; const c = camp.row, b = await x.q.all('SELECT * FROM bills WHERE org = ?1 AND camp = ?2 ORDER BY at', c.id), live = b.find(r => r.kind !== 'free' && COVERS.includes(r.status));
  const cover = live ? (live.kind === 'pay' ? 'paid' : 'given') : c.created < payFrom(x.env) ? 'old' : b.some(r => r.kind === 'free') ? 'free' : '', w = cover === 'free' && c.due ? (await owing(x.q)).find(y => y.id === c.id) : null;
  return { cover, next: cover || c.status === 'cancelled' ? null : await nextCover(x), price: await priceOf(x.q), max: FREE_KIDS, wait: !live && b.some(r => r.status === 'slow' || (r.status === 'wait' && r.sess && x.t - r.at < (PAY_MINUTES + 5) * 60000)), slow: !live && b.some(r => r.status === 'slow'), due: w ? w.due : null, over: !!w && w.due <= x.t, bill: live && live.kind === 'pay' ? billOut(live) : null };
}
/* before a camp opens: something has to cover it. Null when it is covered, else the answer for the phone */
async function coverCamp(x) {
  const p = await payOf(x, x.camp), c = x.camp.row; if (!p || (p.cover && !p.over)) return null; if (p.over) return payFirst(x, c);
  const o = (await owing(x.q)).find(y => y.due <= x.t); if (o) return payFirst(x, o);
  if (p.next === 'free') { await x.q.run("INSERT INTO bills (id, org, camp, uid, kind, amt, status, name, start, at) VALUES (?2, ?1, ?3, ?4, 'free', 0, 'free', ?5, ?6, ?7) ON CONFLICT DO NOTHING", newId('b'), c.id, x.orgRow.by, c.name, c.start, x.t); }
  else if (p.next !== 'pay') await x.q.run("UPDATE bills SET status = 'paid', camp = ?2, name = ?3, start = ?4, asked = NULL, note = NULL, ans = NULL WHERE org = ?1 AND id = (SELECT id FROM bills WHERE org = ?1 AND status = 'credit' ORDER BY kind = 'pay' DESC, at, id LIMIT 1) AND NOT EXISTS (SELECT 1 FROM bills WHERE org = ?1 AND camp = ?2 AND " + COVER + ')', c.id, c.name, c.start);
  /* two camps opened at the same moment may both have wanted the same one */
  return p.next !== 'pay' && (await payOf(x, x.camp)).cover ? null : bad('pay', 402, { price: await priceOf(x.q) });
}

/* Stripe, without a library. Trouble of any kind is thrown; what Stripe said is never shown and the key never logged */
async function stripe(env, method, path, form, once) {
  const r = await fetch('https://api.stripe.com/v1/' + path, { method, signal: AbortSignal.timeout(12000), headers: Object.assign({ Authorization: 'Bearer ' + env.STRIPE_KEY, 'Stripe-Version': STRIPE_API }, form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}, once ? { 'Idempotency-Key': once } : {}), body: form ? new URLSearchParams(form).toString() : undefined });
  const j = await r.json().catch(() => ({})); if (r.ok) return j; const e = new Error('stripe ' + r.status + ' ' + line(j.error && (j.error.code || j.error.type), 60)); e.code = j.error && j.error.code; throw e;
}
const waiting = (q, camp) => q.all("SELECT * FROM bills WHERE org = ?1 AND camp = ?2 AND status IN ('wait', 'slow') AND sess IS NOT NULL ORDER BY at DESC", camp);
async function startPay(x) {
  if (!payOn(x.env)) return gone(); const c = x.camp.row, p = await payOf(x, x.camp); if (p.cover && p.cover !== 'free') return bad('already_paid', 409);
  if (!p.cover) { const need = notReady(x); if (need.length) return bad('not_ready', 409, { need }); const o = (await owing(x.q)).find(y => y.due <= x.t); if (o) return payFirst(x, o); if (p.next !== 'pay') { x.b = { status: 'open' }; return setStatus(x); } }
  if (!(await allow(x.env, 'py:' + x.club.id, 40, 3600000))) return bad('slow_down', 429); let id;
  try {
    const w = await waiting(x.q, c.id); for (const b of w) await settle(x.env, b);   // paid already, and only the way back was lost?
    const camp = await campFor(x, c.id); if (camp.pay.cover === 'paid') return json({ ok: true, paid: true, camp }); if (camp.pay.slow) return bad('pay_slow', 409);
    const amt = camp.pay.price, now = await waiting(x.q, c.id), same = now.find(b => b.url && b.amt === amt && x.t - b.at < PAY_AGAIN * 60000); if (same) return json({ ok: true, url: same.url });
    id = newId('b'); await x.q.run("INSERT INTO bills (id, org, camp, uid, kind, amt, status, name, start, at) VALUES (?2, ?1, ?3, ?4, 'pay', ?5, 'wait', ?6, ?7, ?8)", id, c.id, x.u.id, amt, c.name, c.start, x.t);
    /* Stripe learns the club's number, ours for the payment, and the coach's email. Nothing about the camp or its families */
    const s = await stripe(x.env, 'POST', 'checkout/sessions', { mode: 'payment', 'line_items[0][price]': priceIds(x.env).get(amt), 'line_items[0][quantity]': '1', client_reference_id: id, customer_email: x.u.email, 'metadata[club]': x.club.id, 'metadata[bill]': id, 'payment_intent_data[metadata][bill]': id, 'adaptive_pricing[enabled]': 'false', integration_identifier: STRIPE_TAG, expires_at: String(Math.floor(x.t / 1000) + PAY_MINUTES * 60), success_url: x.env.SITE_URL + '/paid?camp=' + c.id, cancel_url: x.env.SITE_URL + '/?camp=' + c.id }, 'ct-pay-' + id);
    if (!/^cs_[A-Za-z0-9_]+$/.test(s.id) || !/^https:\/\/[a-z0-9.-]+\//.test(s.url)) throw new Error('stripe answer');
    await x.q.run('UPDATE bills SET sess = ?3, url = ?4 WHERE org = ?1 AND id = ?2', id, s.id, s.url); return json({ ok: true, url: s.url });
  } catch (e) { console.error('payment not started', String(e && e.message || e).slice(0, 120)); if (id) await x.q.run("UPDATE bills SET status = 'dead' WHERE org = ?1 AND id = ?2 AND sess IS NULL", id); return bad('pay_down', 503); }
}
/* the coach is back in the app: ask Stripe now, instead of waiting for its message */
async function checkPaid(x) {
  if (!payOn(x.env)) return gone(); if (!(await allow(x.env, 'pc:' + x.club.id, 300, 3600000))) return bad('slow_down', 429);
  for (const b of await waiting(x.q, x.camp.row.id)) try { await settle(x.env, b); } catch (e) { console.error('payment not checked', String(e && e.message || e).slice(0, 120)); } return again(x);
}
/* asks Stripe how one payment stands and writes it down, as often as anyone likes: only the first time does something */
async function settle(env, b, failed) {
  const s = await stripe(env, 'GET', 'checkout/sessions/' + b.sess), q = scoped(env, b.org), t = nowMs(env);
  if (s.payment_status !== 'paid') { await q.run("UPDATE bills SET status = ?3 WHERE org = ?1 AND id = ?2 AND status IN ('wait', 'slow')", b.id, failed || s.status === 'expired' ? 'dead' : s.status === 'complete' ? 'slow' : 'wait'); return; }
  const right = s.mode === 'payment' && s.currency === 'cad' && s.amount_total === b.amt && s.client_reference_id === b.id; if (!right) console.error('payment does not match', b.id);
  await q.batch([
    /* the camp is gone, cancelled or paid already: the money isn't needed and goes back */
    q.st("UPDATE bills SET pi = ?3, paid = ?4, url = NULL, start = COALESCE((SELECT start FROM camps WHERE org = ?1 AND id = bills.camp), start), status = CASE WHEN ?5 = 1 AND EXISTS (SELECT 1 FROM camps WHERE org = ?1 AND id = bills.camp AND status != 'cancelled') AND NOT EXISTS (SELECT 1 FROM bills o WHERE o.org = ?1 AND o.camp = bills.camp AND o.kind != 'free' AND o.status IN ('paid', 'asked', 'refunded')) THEN 'paid' ELSE 'extra' END, todo = 0 WHERE org = ?1 AND id = ?2 AND status IN ('wait', 'slow', 'dead')", b.id, String(s.payment_intent || ''), t, right ? 1 : 0),
    q.st("UPDATE bills SET todo = 1 WHERE org = ?1 AND id = ?2 AND status = 'extra' AND back = 0 AND todo = 0", b.id),
    q.st("UPDATE camps SET due = NULL, status = CASE WHEN status = 'draft' AND fin >= ?4 AND EXISTS (SELECT 1 FROM cgroups WHERE org = ?1 AND camp = camps.id) THEN 'open' ELSE status END WHERE org = ?1 AND id = ?2 AND EXISTS (SELECT 1 FROM bills WHERE org = ?1 AND id = ?3 AND status = 'paid')", b.camp, b.id, addDays(dayOf(t), -1))]);
  await refund(env, q, b.id);
}
/* sends the money back, if it still has to go. A try that fails is made again by the timer */
async function refund(env, q, id) {
  const b = await q.first('UPDATE bills SET tries = tries + 1 WHERE org = ?1 AND id = ?2 AND todo = 1 RETURNING *', id); if (!b) return;
  /* each try has its own key: Stripe repeats its first answer to a key, and never refunds more than was paid */
  try { const r = await stripe(env, 'POST', 'refunds', { payment_intent: b.pi, 'metadata[bill]': b.id }, 'ct-refund-' + b.id + '-' + b.tries); if (r.status === 'failed' || r.status === 'canceled') throw new Error('refund ' + r.status); }
  catch (e) { if (e.code !== 'charge_already_refunded') { console.error('refund not sent', String(e && e.message || e).slice(0, 120)); if (b.tries === REFUND_TRIES) await tellOwner(env, q, 'stuck', b); return; } }
  await q.run('UPDATE bills SET todo = 0, back = amt, backat = ?3 WHERE org = ?1 AND id = ?2 AND todo = 1', id, nowMs(env));
}

/* Stripe's messages. Only a signature made with our secret, over exactly these bytes, less than 5 minutes ago, counts */
async function stripeSigned(env, head, raw) {
  const p = String(head || '').split(',').map(v => v.trim().split('=')), ts = (p.find(v => v[0] === 't') || [])[1], sig = p.filter(v => v[0] === 'v1' && /^[a-f0-9]{64}$/.test(v[1] || '')).slice(0, 5); if (!/^\d{1,12}$/.test(ts || '') || Math.abs(nowMs(env) / 1000 - Number(ts)) > 300) return false;
  const pre = enc(ts + '.'), all = new Uint8Array(pre.length + raw.length), key = await crypto.subtle.importKey('raw', enc(env.STRIPE_HOOK), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']); all.set(pre); all.set(raw, pre.length);
  for (const s of sig) if (await crypto.subtle.verify('HMAC', key, Uint8Array.from(s[1].match(/../g), h => parseInt(h, 16)), all)) return true; return false;
}
async function stripeSays(request, env) {
  if (request.method !== 'POST' || !payOn(env)) return gone(); const raw = await readMax(request, 262144); if (!raw) return bad('too_big', 413);
  if (!(await stripeSigned(env, request.headers.get('Stripe-Signature'), raw))) return bad('bad_signature', 400);
  let m; try { m = JSON.parse(new TextDecoder().decode(raw)); } catch (e) { return bad('bad_request'); } const o = isObj(m.data) && isObj(m.data.object) ? m.data.object : {}, id = line(m.id, 100), type = line(m.type, 80), t = nowMs(env), done = () => json({ ok: true });
  if (await env.DB.prepare('SELECT 1 FROM stripelog WHERE id = ?1').bind(id).first()) return done();
  const find = (col, v) => (typeof v === 'string' && v ? sys(env, 'find payment by its number', 'SELECT * FROM bills WHERE ' + col + ' = ?1', v).first() : null);
  /* trouble in here is answered with an error, and then Stripe sends the message again later */
  if (type.startsWith('checkout.session.')) { const b = await find('sess', o.id); if (b) await settle(env, b, type.endsWith('_failed')); }
  else {
    const b = ['charge.refunded', 'refund.failed', 'charge.dispute.created'].includes(type) ? await find('pi', o.payment_intent) : null, q = b && scoped(env, b.org);
    if (b && type === 'charge.refunded' && cents(o.amount_refunded)) await q.run("UPDATE bills SET back = MAX(back, ?3), backat = ?4, todo = CASE WHEN ?3 >= amt THEN 0 ELSE todo END, status = CASE WHEN ?3 >= amt AND status IN ('paid', 'asked', 'credit') THEN 'refunded' ELSE status END WHERE org = ?1 AND id = ?2", b.id, o.amount_refunded, t);
    if (b && type === 'refund.failed') { await q.run('UPDATE bills SET todo = 2 WHERE org = ?1 AND id = ?2', b.id); await tellOwner(env, q, 'failed', b); }
    if (b && type === 'charge.dispute.created') await tellOwner(env, q, 'dispute', b);
  }
  await env.DB.prepare('INSERT OR IGNORE INTO stripelog (id, type, at) VALUES (?1, ?2, ?3)').bind(id, type, t).run(); return done();
}

/* ---------- cancelling a camp, and getting the money back ---------- */
const west = t => dayOf(t - 8 * 3600000);   // the date in British Columbia, so nobody in Canada loses a day to the clock
const cancelWords = (camp, club) => ({ subject: camp.name + ' is cancelled', body: [club + ' has cancelled ' + camp.name + ', ' + whenOut(camp.start, camp.end) + '.', 'You don\'t need to do anything. If you paid for it, or have a question, reply to this email to reach ' + club + '.'], foot: 'You get this because this address was used to sign up for ' + camp.name + '.' });
/* does the money for this camp go back by itself? Null: there is none. The day it was paid for and the day it says now both count, so moving a camp doesn't help */
async function refundOf(x) {
  const p = await payOf(x, x.camp); if (!p || !p.bill || p.bill.status !== 'paid') return null; const c = x.camp.row, first = [p.bill.start || c.start, c.start].sort()[0], today = west(x.t), year = Number(today.slice(0, 4));
  const why = first < addDays(today, REFUND_DAYS) ? 'late' : (await x.q.first('SELECT 1 FROM bills WHERE org = ?1 AND auto = ?2', year)) ? 'second' : null; return { amt: p.bill.amt, auto: !why, why, year };
}
const cantCancel = x => (x.camp.row.status === 'draft' ? bad('not_open', 409) : x.camp.row.fin < west(x.t) ? bad('finished', 409) : null);
async function cancelView(x) {
  if (x.camp.row.status === 'cancelled') return bad('cancelled', 409); const no = cantCancel(x); if (no) return no;
  const k = await x.q.all("SELECT lower(s.d ->> '$.parent.email') AS e, MAX(substr(s.th, 1, 1) = 'r') AS r, COUNT(*) AS n FROM kids k JOIN signups s ON s.id = k.signup WHERE k.org = ?1 AND s.org = ?1 AND k.camp = ?2 AND k.status IN ('in', 'offer', 'wait') GROUP BY 1, substr(s.th, 1, 1) = 'r'", x.camp.row.id), told = k.filter(r => !r.r), r = await refundOf(x);
  return json(Object.assign({ n: told.length, kids: k.reduce((a, y) => a + y.n, 0), restored: k.length - told.length, on: mailOn(x.env), from: x.club.name, reply: x.club.reply || (await ownerMail(x)), refund: r && { amt: r.amt, auto: r.auto, why: r.why } }, cancelWords(x.camp.out, x.club.name)));
}
async function cancelCamp(x) {
  const n = s => line(s, 80).toLowerCase(), c = x.camp.row; if (c.status === 'cancelled') return again(x); const no = cantCancel(x); if (no) return no; if (n(x.b.name) !== n(c.name)) return bad('name_mismatch');
  const r = await refundOf(x), off = mailOn(x.env) ? null : 'off';
  /* all in one step. A family whose form was saved before it gets the email; one whose form comes after it is refused */
  await x.q.batch([x.q.st("UPDATE camps SET status = 'cancelled', cancelled = ?3 WHERE org = ?1 AND id = ?2 AND status IN ('open', 'closed')", c.id, x.t),
    x.q.st("INSERT INTO mailq (org, id, camp, signup, kind, addr, status, why, due, at) SELECT ?1, 'x' || substr(MIN(s.id), 2), ?2, MIN(s.id), 'cancel', lower(s.d ->> '$.parent.email'), ?4, ?5, ?3, ?3 FROM signups s WHERE s.org = ?1 AND s.camp = ?2 AND substr(s.th, 1, 1) != 'r' AND EXISTS (SELECT 1 FROM kids k WHERE k.org = ?1 AND k.signup = s.id AND k.status IN ('in', 'offer', 'wait')) AND EXISTS (SELECT 1 FROM camps WHERE org = ?1 AND id = ?2 AND cancelled = ?3) GROUP BY lower(s.d ->> '$.parent.email') ON CONFLICT(id) DO NOTHING", c.id, x.t, off ? 'no' : 'wait', off),
    ...(r && r.auto ? [x.q.st("UPDATE bills SET status = 'refunded', todo = 1, auto = ?4 WHERE org = ?1 AND camp = ?2 AND kind = 'pay' AND status = 'paid' AND EXISTS (SELECT 1 FROM camps WHERE org = ?1 AND id = ?2 AND cancelled = ?3) AND NOT EXISTS (SELECT 1 FROM bills WHERE org = ?1 AND auto = ?4)", c.id, x.t, r.year)] : [])]);
  for (const b of await x.q.all('SELECT id FROM bills WHERE org = ?1 AND camp = ?2 AND todo = 1', c.id)) await refund(x.env, x.q, b.id);
  x.ctx.waitUntil(sendMails(x.env, MAIL_LOT)); return again(x);
}
async function listBills(x) {
  if (!payOn(x.env)) return gone(); const b = await x.q.all("SELECT * FROM bills WHERE org = ?1 AND kind != 'free' AND status NOT IN ('wait', 'dead') ORDER BY COALESCE(paid, at) DESC, id"), dead = new Set((await x.q.all("SELECT id FROM camps WHERE org = ?1 AND status != 'cancelled'")).map(c => c.id));
  return json({ bills: b.map(r => Object.assign(billOut(r), { can: r.kind === 'pay' && r.status === 'paid' && !r.asked && !dead.has(r.camp) })), price: await priceOf(x.q), free: (await nextCover(x)) === 'free', seller: x.env.SELLER || 'CampTally' });
}
/* outside the rule, a person decides: the coach asks once, the owner answers */
async function askBack(x) {
  if (!payOn(x.env)) return gone(); const note = para(x.b.note, 500);
  const b = await x.q.first("UPDATE bills SET status = 'asked', asked = ?3, note = ?4 WHERE org = ?1 AND id = ?2 AND kind = 'pay' AND status = 'paid' AND asked IS NULL AND NOT EXISTS (SELECT 1 FROM camps WHERE org = ?1 AND id = bills.camp AND status != 'cancelled') RETURNING *", x.bill.id, x.t, note); if (!b) return bad('changed', 409);
  await tellOwner(x.env, x.q, 'ask', b); return json({ ok: true, bill: billOut(b) });
}
/* the owner's emails about payments: [subject, line, line] */
const OWNER_NEWS = {
  ask: (d, o) => [o.name + ' asks for a refund', o.name + ' paid ' + moneyOut(d.amt) + ' for ' + d.name + (d.start ? ', which was to start on ' + dOut(d.start) : '') + '.', d.note ? 'They wrote: ' + d.note : 'They didn\'t say why.', 'Answer in Settings, Refund requests. Reply to this email to write to them.'],
  stuck: (d, o) => ['A refund won\'t go through', 'CampTally has been trying for an hour to give ' + o.name + ' ' + moneyOut(d.amt) + ' back for ' + d.name + '. It keeps trying. Please look in Stripe: often there isn\'t enough money in the balance.'],
  failed: (d, o) => ['A refund came back', 'The bank sent back the refund of ' + moneyOut(d.amt) + ' to ' + o.name + ' for ' + d.name + '. Please look in Stripe and pay them another way.'],
  dispute: (d, o) => ['A payment is in dispute', o.name + '\'s bank questions the payment of ' + moneyOut(d.amt) + ' for ' + d.name + '. Please answer it in Stripe before its deadline. Nothing in their club was locked.']
};
const ANSWERS = { refund: d => 'Your ' + moneyOut(d.amt) + ' for ' + d.name + ' is on its way back to your card as a refund. It can take 5 to 10 business days to show.', move: d => 'Your ' + moneyOut(d.amt) + ' for ' + d.name + ' now covers your next camp. Set it up and tap Open sign-up: there is nothing more to pay. No refund goes to your card.', no: d => 'We looked at your request for ' + d.name + ' and can\'t give a refund this time. Money goes back when a camp is cancelled at least ' + REFUND_DAYS + ' days before its first day, once a year for each club.' };
async function tellOwner(env, q, what, b) {
  if (!siteOwner(env)) return; const id = await mailId(q.org, 'own:' + what + ':' + b.id + ':' + (what === 'ask' ? b.asked : ''));
  await mailSt(env, q, id, { kind: 'own', addr: siteOwner(env), d: { what, amt: b.amt, name: b.name, start: b.start, note: b.note || '' }, t: nowMs(env) }).run(); await sendOne(env, q, id);
}
/* the site owner's side: who asks for money back, and refunds that need a hand. For anyone else there is no such address */
async function siteBills(request, env, p) {
  const u = await who(request, env); if (!u) return bad('signed_out', 401); if (!isBoss(env, u) || !payOn(env)) return gone();
  if (request.method === 'POST' && p === '/api/site/bills/answer') {
    const { b, err } = await body(request, 2000); if (err) return err; if (!Object.hasOwn(ANSWERS, String(b.do))) return bad('bad_request'); const a = b.do, t = nowMs(env), f = await sys(env, 'refund requests', "SELECT id, org FROM bills WHERE id = ?1 AND status = 'asked'", String(b.id)).first();
    if (f) {
      const q = scoped(env, f.org), r = await q.first('UPDATE bills SET status = ?3, ans = ?4, todo = ?5, camp = CASE WHEN ?4 = \'move\' THEN NULL ELSE camp END WHERE org = ?1 AND id = ?2 AND status = \'asked\' RETURNING *', f.id, a === 'refund' ? 'refunded' : a === 'move' ? 'credit' : 'paid', a, a === 'refund' ? 1 : 0);
      if (r) { if (a === 'refund') await refund(env, q, r.id); const to = await env.DB.prepare('SELECT u.email FROM orgs o JOIN users u ON u.id = o.by WHERE o.id = ?1').bind(f.org).first(), id = await mailId(f.org, 'answer:' + r.id + ':' + r.asked); await mailSt(env, q, id, { kind: 'answer', addr: to.email, d: { a, amt: r.amt, name: r.name }, t }).run(); await sendOne(env, q, id); }
    }
  } else if (request.method !== 'GET' || p !== '/api/site/bills') return gone();
  const l = (await sys(env, 'refund requests', "SELECT b.id, b.name AS camp, b.start, b.amt, b.paid, b.asked, b.note, b.status, o.name AS club, u.email FROM bills b JOIN orgs o ON o.id = b.org JOIN users u ON u.id = o.by WHERE b.status = 'asked' OR b.todo = 2 OR (b.todo = 1 AND b.tries >= ?1) ORDER BY COALESCE(b.asked, b.at) LIMIT 200", REFUND_TRIES).all()).results || [];
  return json({ ok: true, bills: l.filter(r => r.status === 'asked').map(({ status, ...r }) => r), stuck: l.filter(r => r.status !== 'asked').map(({ status, ...r }) => r) });
}
/* one camp for nothing: a gift that waits for the club's next camp */
async function giveCamp(env, u, org) {
  if (!payOn(env) || !/^o[a-f0-9]{16}$/.test(org) || !(await env.DB.prepare('SELECT 1 FROM orgs WHERE id = ?1').bind(org).first())) return false;
  await scoped(env, org).run("INSERT INTO bills (id, org, uid, kind, amt, status, at) SELECT ?2, ?1, ?3, 'gift', 0, 'credit', ?4 WHERE (SELECT COUNT(*) FROM bills WHERE org = ?1 AND kind = 'gift' AND status = 'credit') < " + MAX_GIFTS, newId('b'), u.id, nowMs(env)); return true;
}

/* ---------- helpers ---------- */
const permsIn = b => JSON.stringify({ checkin: b.checkin === true, pay: b.pay === true, health: b.health === true });
/* the people in the club, then the ones who haven't answered. Of those only what the organizer typed: nothing says if they use CampTally */
const team = async x => [...(await x.q.all("SELECT m.uid, m.role, m.perms, u.email, u.name FROM members m JOIN users u ON u.id = m.uid WHERE m.org = ?1 ORDER BY m.role = 'owner' DESC, m.added")).map(r => ({ id: r.uid, role: r.role, email: r.email, name: r.name, perms: permsOf(r) })),
  ...(await x.q.all('SELECT id, email, perms FROM invites WHERE org = ?1 AND at > ?2 ORDER BY at, id', x.t - INVITE_DAYS * DAY)).map(r => ({ id: r.id, role: 'helper', email: r.email, name: '', perms: permsOf(r), pending: true }))];
async function listTeam(x) { return json({ team: await team(x) }); }
async function invite(x, iid, addr) {
  const limit = !(await spend(x.env, [['iv:' + x.club.id, INVITES], ['iu:' + x.u.id, INVITES], ['ir:' + boxOf(addr), SAME_INVITE]])), id = await mailId(x.q.org, 'invite:' + iid + ':' + x.t);
  await mailSt(x.env, x.q, id, { kind: 'invite', addr, t: x.t, limit }).run(); return sendOne(x.env, x.q, id);
}
async function addHelper(x) {
  const email = String(x.b.email || '').trim().toLowerCase(), now = await team(x); if (!EMAIL_RE.test(email)) return bad('check', 400, { fields: { email: 'Check this email address' } });
  if (now.some(m => m.email === email)) return bad('check', 400, { fields: { email: 'They are already on the list' } }); if (now.length > MAX_HELPERS) return bad('too_many'); if (!(await allow(x.env, 'ah:' + x.u.id, 60, DAY))) return bad('slow_down', 429);
  const id = newId('i'); await x.q.batch([x.q.st('DELETE FROM invites WHERE org = ?1 AND email = ?2', email), x.q.st('INSERT INTO invites (id, org, email, perms, at) VALUES (?2, ?1, ?3, ?4, ?5)', id, email, permsIn(isObj(x.b.perms) ? x.b.perms : {}), x.t)]);
  return json({ ok: true, mail: await invite(x, id, email), team: await team(x) });
}
async function saveInvite(x) { await x.q.run('UPDATE invites SET perms = ?3 WHERE org = ?1 AND id = ?2', x.invite.id, permsIn(isObj(x.b.perms) ? x.b.perms : {})); return listTeam(x); }
async function inviteAgain(x) { return json({ ok: true, mail: await invite(x, x.invite.id, x.invite.email) }); }
async function dropInvite(x) { await x.q.run('DELETE FROM invites WHERE org = ?1 AND id = ?2', x.invite.id); return listTeam(x); }
async function saveHelper(x) { if (x.member.role === 'owner') return bad('not_allowed', 403); await x.q.run('UPDATE members SET perms = ?3 WHERE org = ?1 AND uid = ?2', x.member.uid, permsIn(isObj(x.b.perms) ? x.b.perms : {})); return listTeam(x); }
async function dropHelper(x) { if (x.member.role === 'owner') return bad('not_allowed', 403); await x.q.run("DELETE FROM members WHERE org = ?1 AND uid = ?2 AND role != 'owner'", x.member.uid); return listTeam(x); }

/* ---------- camp day ---------- */
const runs = (g, c, day) => day >= (g.start || c.start) && day <= (g.end || c.end);
async function roster(x) { return json(await rosterOf(x)); }
/* who is in camp and who to call. Of the health notes, only that there are some */
async function rosterOf(x, day) {
  const c = x.camp.out, g = c.groups.filter(y => !day || runs(y, c, day)), on = new Set(g.map(y => y.id));
  const k = await x.q.all("SELECT k.id, k.signup, k.grp, k.first, k.last, k.dob, k.hn IS NOT NULL AS h, s.d FROM kids k JOIN signups s ON s.id = k.signup WHERE k.org = ?1 AND s.org = ?1 AND k.camp = ?2 AND k.status = 'in' ORDER BY k.first COLLATE NOCASE, k.last COLLATE NOCASE, k.id", x.camp.row.id);
  return { camp: { id: c.id, name: c.name, start: c.start, end: c.end, from: c.from, to: c.to, place: c.place }, groups: g.map(y => ({ id: y.id, name: y.name, start: y.start, end: y.end, from: y.from, to: y.to })),
    kids: k.filter(r => on.has(r.grp)).map(r => { const d = JSON.parse(r.d); return { id: r.id, fam: r.signup, group: r.grp, first: r.first, last: r.last, dob: r.dob, health: !!r.h, parent: { name: d.parent.name, phone: d.parent.phone }, ec: d.ec && d.ec.name ? d.ec : null, pickup: d.pickup || '' }; }) };
}
const campDay = (x, day) => isDay(day) && x.camp.out.groups.some(g => runs(g, x.camp.out, day));
const marks = async (x, day) => (await x.q.all('SELECT a.kid, a.i, a.ia, a.o, a.oa, a.who, u.name AS iu, v.name AS ou FROM att a LEFT JOIN users u ON u.id = a.iu LEFT JOIN users v ON v.id = a.ou WHERE a.org = ?1 AND a.camp = ?2 AND a.day = ?3', x.camp.row.id, day)).map(r => ({ k: r.kid, i: r.i, ia: r.ia, iu: r.iu || '', o: r.o, oa: r.oa, ou: r.ou || '', who: r.who }));
/* changes when a child joins, leaves or changes group, so phones know to read the list again */
const listMark = async x => { const n = await x.q.first("SELECT COUNT(*) AS n, COALESCE(SUM((seq % 100003) * (unicode(substr(grp, 2, 1)) + 7 * unicode(substr(grp, 3, 1)) + 49 * unicode(substr(grp, 4, 1)))), 0) AS s FROM kids WHERE org = ?1 AND camp = ?2 AND status = 'in'", x.camp.row.id); return n.n + '.' + n.s; };
async function dayList(x) {
  const day = x.url.searchParams.get('day') || '', near = [addDays(dayOf(x.t), -1), addDays(dayOf(x.t), 1)]; if (!campDay(x, day)) return bad('not_a_camp_day');
  if (day < near[0] || day > near[1]) return bad('not_today');   // the list is for camp day itself, give or take a time zone and the evening before
  const r = await rosterOf(x, day);
  /* the notes come along only for people allowed to see them, and each child's is written down once for each person and day */
  if (x.club.perms.health && (await healthKey(x.env))) {
    const ids = r.kids.filter(k => k.health).map(k => k.id); if (ids.length) {
      const log = []; for (const k of ids) log.push(['h' + (await sha('day:' + x.u.id + ':' + k + ':' + day)).slice(0, 16), k]);
      await x.q.run('INSERT INTO healthlog (id, org, kid, uid, at) SELECT value->>0, ?1, value->>1, ?3, ?4 FROM json_each(?2) WHERE true ON CONFLICT(id) DO NOTHING', JSON.stringify(log), x.u.id, x.t);
      const hn = await x.q.all("SELECT id, hn FROM kids WHERE org = ?1 AND camp = ?2 AND status = 'in' AND hn IS NOT NULL", x.camp.row.id), by = new Map(r.kids.map(k => [k.id, k]));
      for (const h of hn) if (by.has(h.id)) try { const n = await unseal(x.env, x.club.id, h.id, h.hn); by.get(h.id).notes = { a: n.a || '', h: n.h || '' }; } catch (e) { by.get(h.id).notes = { bad: true }; }
    }
  }
  return json(Object.assign(r, { day, marks: await marks(x, day), list: await listMark(x), health: x.club.perms.health, now: x.t }));
}
/* changes from a phone, old or new, in any order and more than once: for each child the newest tap wins, in and out apart. A phone's
   clock can be wrong, so its times are moved by the difference between its "now" and ours (less than 30 seconds is only the signal) */
async function dayMarks(x) {
  const b = x.b, ops = Array.isArray(b.ops) ? b.ops.slice(0, 1000) : [], gap = Number.isFinite(b.now) ? x.t - b.now : 0, off = Math.abs(gap) > 30000 ? gap : 0, st = [], today = dayOf(x.t), last = addDays(today, 1), oldest = addDays(today, -LATE_DAYS); if (!campDay(x, b.day)) return bad('not_a_camp_day');
  const fix = v => Math.min(x.t, Math.max(1, Math.round(v + off)));
  for (const o of ops) {
    if (!isObj(o) || !/^k[a-f0-9]{16}$/.test(o.k) || (o.f !== 'i' && o.f !== 'o') || !Number.isFinite(o.at) || !Number.isFinite(o.v) || !campDay(x, o.day) || o.day > last || o.day < oldest) continue;
    const v = o.v > 0 ? fix(o.v) : 0, f = o.f, w = f === 'o';
    st.push(x.q.st('INSERT INTO att (org, camp, kid, day, ' + f + ', ' + f + 'a, ' + f + 'u' + (w ? ', who' : '') + ') SELECT ?1, camp, id, ?4, ?5, ?6, ?7' + (w ? ', ?8' : '') + ' FROM kids WHERE org = ?1 AND camp = ?2 AND id = ?3 ON CONFLICT(kid, day) DO UPDATE SET ' + f + ' = excluded.' + f + ', ' + f + 'a = excluded.' + f + 'a, ' + f + 'u = excluded.' + f + 'u' + (w ? ', who = excluded.who' : '') + ' WHERE excluded.' + f + 'a > att.' + f + 'a', x.camp.row.id, o.k, o.day, v, fix(o.at), x.u.id, ...(w ? [v ? line(o.who, 80) : ''] : [])));
  }
  for (let i = 0; i < st.length; i += 50) await x.q.batch(st.slice(i, i + 50));
  return json({ ok: true, day: b.day, marks: await marks(x, b.day), list: await listMark(x), health: x.club.perms.health, now: x.t });   // health: phones delete the notes they hold when it is false
}

/* ---------- everything the Excel file needs. Nothing about health, not even that there is a note ---------- */
async function exportCamp(x) {
  const no = await late(x, x.camp.row.id); if (no) return no;
  const id = x.camp.row.id, c = x.camp.out, k = await x.q.all('SELECT id, signup, grp, first, last, dob, status, price, off, answers, seq FROM kids WHERE org = ?1 AND camp = ?2 ORDER BY last COLLATE NOCASE, first COLLATE NOCASE, id', id), s = await x.q.all('SELECT id, d, signed, created FROM signups WHERE org = ?1 AND camp = ?2 ORDER BY created', id), p = await x.q.all('SELECT * FROM pays WHERE org = ?1 AND camp = ?2 ORDER BY day, at', id), f = await families(x.q, k, id);
  return json({ camp: { name: c.name, start: c.start, end: c.end, qs: c.qs.map(q => ({ id: q.id, label: q.label })), groups: c.groups.map(g => ({ id: g.id, name: g.name })) },
    kids: k.map(r => ({ id: r.id, signup: r.signup, group: r.grp, first: r.first, last: r.last, dob: r.dob, status: r.status, price: r.price - r.off, answers: JSON.parse(r.answers), at: Math.floor(r.seq / 10) })),
    families: s.map(r => { const d = JSON.parse(r.d), g = r.signed ? JSON.parse(r.signed) : null; return Object.assign({ id: r.id, parent: d.parent, ec: d.ec || null, pickup: d.pickup || '', at: r.created, signed: g ? { name: g.name, rel: g.rel, at: g.at } : null }, f[r.id] || { owed: 0, paid: 0 }); }),
    pays: p.map(r => Object.assign({ signup: r.signup }, payOut(r))), days: (await x.q.all('SELECT kid, day, i, o, who FROM att WHERE org = ?1 AND camp = ?2 AND (i > 0 OR o > 0) ORDER BY day', id)) });
}
/* the signed waivers, 40 families at a time: each version's words once, then who signed which */
async function signedWaivers(x) {
  const after = Number(x.url.searchParams.get('after')) || 0, id = x.camp.row.id, r = await x.q.all('SELECT rowid AS n, waiver, signed FROM signups WHERE org = ?1 AND camp = ?2 AND signed IS NOT NULL AND rowid > ?3 ORDER BY rowid LIMIT 40', id, after);
  return json(Object.assign({ camp: { name: x.camp.out.name, start: x.camp.out.start, end: x.camp.out.end }, rows: r.map(s => Object.assign({ waiver: s.waiver }, JSON.parse(s.signed))), next: r.length === 40 ? r[39].n : null }, after ? {} : { texts: await x.q.all('SELECT id, body AS text, at FROM waivers WHERE org = ?1 AND camp = ?2 ORDER BY at', id) }));
}

/* ---------- people (health notes are only ever a yes or no here). A helper gets names and groups; phone numbers, birth dates and pick-up come with
   camp day, amounts with payments; emails, answers to the organizer's questions and signed waivers are the organizer's ---------- */
const kidOut = (k, club) => Object.assign({ id: k.id, camp: k.camp, group: k.grp, signup: k.signup, first: k.first, last: k.last, status: k.status, at: k.seq }, club.perms.checkin ? { dob: k.dob } : {}, club.perms.checkin || club.perms.health ? { health: !!k.hashn } : {}, k.status === 'offer' ? { until: k.offer } : k.status === 'wait' && k.offer ? { missed: true } : k.status === 'out' && k.why ? { why: k.why } : {}, club.perms.pay ? { price: k.price, off: k.off } : {});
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
  const own = x.club.role === 'owner', day = x.club.perms.checkin, em = !own ? null : await x.q.first('SELECT kind, status, why, at FROM mailq WHERE org = ?1 AND signup = ?2 ORDER BY at DESC, rowid DESC LIMIT 1', k.signup);
  return json(Object.assign({ mail: em, person: Object.assign(kidOut(Object.assign({ hashn: k.hn != null }, k), x.club), { pos }, own ? { answers: JSON.parse(k.answers) } : {}), parent: own ? d.parent : Object.assign({ name: d.parent.name }, day ? { phone: d.parent.phone } : {}), qs: own ? c.out.qs : [], family: sib.filter(r => r.id !== k.id).map(r => kidOut(r, x.club)), signed: own && s.signed ? Object.assign(JSON.parse(s.signed), { text: w ? w.body : '' }) : null }, day ? { ec: d.ec, pickup: d.pickup } : {}, money));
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
  if (b.camps.some(c => isObj(c) && (arr(c.kids).length > MAX_PEOPLE || arr(c.signups).length > MAX_FAMILIES || arr(c.waivers).length > 60 || arr(c.pays).length > MAX_FAMILIES * 4))) return bad('too_big', 413);
  if (!(await spend(x.env, [['rs:' + x.club.id, 10], ['ru:' + x.u.id, 10]]))) return bad('slow_down', 429);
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
/* a signature is lines of whole-number points inside its box (1000 by 400), never a picture, so it can't carry anything else */
function strokes(v) {
  if (!Array.isArray(v) || !v.length || v.length > 80) return null; let n = 0;
  for (const s of v) { if (!Array.isArray(s)) return null; for (const p of s) { if (!Array.isArray(p) || p.length !== 2 || !p.every((z, i) => Number.isInteger(z) && z >= 0 && z <= (i ? 400 : 1000)) || ++n > 2000) return null; } }
  return n >= 5 ? v : null;
}
async function campBySlug(env, slug) {
  const r = await sys(env, 'find camp by link', "SELECT id, org FROM camps WHERE slug = ?1 AND status IN ('open', 'closed', 'cancelled')", slug).first(); if (!r) return null;
  const q = scoped(env, r.org), camp = await getCamp(q, r.id), o = await env.DB.prepare('SELECT id, name, color, logov, payto FROM orgs WHERE id = ?1').bind(r.org).first(); 
  /* a camp whose payment is late takes nobody new. Parents see that sign-up is closed, not why */
  if (camp && camp.row.due && camp.out.status === 'open' && payOn(env) && (await owing(q)).some(y => y.id === r.id && y.due <= nowMs(env))) camp.out.status = 'closed';
  return camp && o ? { q, camp, o } : null;
}
const isOver = (env, c) => addDays(c.fin, 1) < new Date(nowMs(env)).toISOString().slice(0, 10);   // a day of slack for time zones
async function publicApi(request, env, path, ctx) {
  let m = /^c\/([a-z0-9-]{3,60})(\/signup)?$/.exec(path);
  if (m) {
    const c = await campBySlug(env, m[1]); if (!c) return gone();
    if (!m[2]) return request.method === 'GET' ? json(Object.assign(publicCamp(c.camp.out, c.o), { over: isOver(env, c.camp.row) }, botOn(env) ? { bot: env.TURNSTILE_SITEKEY } : {})) : gone();
    return request.method === 'POST' ? signUp(request, env, c, ctx) : gone();
  }
  m = /^p\/([a-f0-9]{40})$/.exec(path); if (m && request.method === 'GET') return parentStatus(request, env, m[1]);
  m = /^p\/([a-f0-9]{40})\/waiver$/.exec(path); if (m && request.method === 'GET') return parentWaiver(request, env, m[1]);
  m = /^p\/([a-f0-9]{40})\/offer$/.exec(path); if (m && request.method === 'POST') return answerOffer(request, env, m[1]);
  return gone();
}
/* Cloudflare Turnstile. The pass from the form is good for one try, and must come from this site's sign-up form. true, false, or null when Cloudflare can't be asked */
const botOn = env => !!(env.TURNSTILE_SITEKEY && env.TURNSTILE_SECRET && env.SITE_URL);
async function human(request, env, pass) {
  if (typeof pass !== 'string' || !pass || pass.length > 2048) return false;
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(8000), body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: pass, remoteip: request.headers.get('CF-Connecting-IP') || '' }) });
    if (!r.ok) throw new Error('siteverify ' + r.status); const a = await r.json(), good = a.success === true && a.action === 'signup' && a.hostname === new URL(env.SITE_URL).hostname;
    if (!good) console.log('bot check said no', JSON.stringify([a['error-codes'] || [], a.action || '', a.hostname || '']).slice(0, 200)); return good;
  } catch (e) { console.error('bot check', String(e && e.message || e).slice(0, 120)); return null; }
}
async function signUp(request, env, { q, camp, o }, ctx) {
  const from = camp.row.id + ':' + ip(request); if (!(await allow(env, 'sf:' + from, FORM_TRIES, FORM_WINDOW))) return bad('slow_down', 429);   // before anything is read
  const { b, err } = await body(request, MAX_FORM); if (err) return err;
  const c = camp.out, t = nowMs(env); if (!/^[a-f0-9]{32}$/.test(b.once || '')) return bad('bad_request');
  /* the private link comes from the form's one-time id, so sending the same form again always leads to the same sign-up */
  const token = (await sha('par:' + camp.row.id + ':' + b.once)).slice(0, 40), th = await sha('plink:' + token), had = () => q.first('SELECT id FROM signups WHERE org = ?1 AND th = ?2', th);
  if (await had()) return json({ ok: true, already: true, token });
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
  if (botOn(env)) { const h = await human(request, env, b.pass); if (!h) return h === null ? bad('try_again', 503) : bad('bot', 403); }   // last, so a form with a mistake doesn't use up its pass
  const used = [['su:' + from, FORM_BURST, FORM_WINDOW], ['sd:' + from, FORM_DAY]]; if (!(await spend(env, used, rows.length))) return bad('slow_down', 429);   // kids, not forms: a form can hold 8
  const id = newId('s'), take = {}, wait = {}; rows.forEach(r => { const m = r.wait ? wait : take; m[r.g.id] = (m[r.g.id] || 0) + 1; });
  const st = [q.st('INSERT INTO signups (id, org, camp, th, d, waiver, signed, created) SELECT ?2, ?1, ?3, ?4, ?5, ?6, ?7, ?8 WHERE (SELECT COUNT(*) FROM signups WHERE org = ?1 AND camp = ?3) < ?9 AND (?6 IS NULL OR EXISTS (SELECT 1 FROM waivers WHERE org = ?1 AND id = ?6)) AND EXISTS (SELECT 1 FROM camps WHERE org = ?1 AND id = ?3 AND status = \'open\')', id, camp.row.id, th, JSON.stringify(d), signed ? c.waiver.id : null, signed ? JSON.stringify(signed) : null, t, MAX_FAMILIES)];   // not saved: then the kids can't be either, and all of it is undone
  for (const [i, r] of rows.entries()) st.push(q.st('INSERT INTO kids (id, org, camp, signup, grp, first, last, dob, status, price, off, answers, hn, seq) VALUES (?2, ?1, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)', r.id, camp.row.id, id, r.g.id, r.first, r.last, r.dob, r.wait ? 'wait' : 'in', r.price, r.off, JSON.stringify(r.answers), r.a || r.h ? await seal(env, q.org, r.id, { a: r.a, h: r.h }) : null, t * 10 + i));
  /* going past the limit breaks the group's CHECK, and then the database undoes the whole sign-up. With a waitlist the group counts as full */
  for (const g in take) st.push(q.st('UPDATE cgroups SET taken = CASE WHEN waiting > 0 THEN cap + 1 ELSE taken + ?3 END WHERE org = ?1 AND id = ?2', g, take[g]));
  /* the line opens only when the group is full, because a line closes the group. After the spots above, so the last spot and the line fit in one form */
  for (const g in wait) st.push(q.st('UPDATE cgroups SET waiting = CASE WHEN (taken >= cap OR waiting > 0) AND waiting + ?3 <= ?4 THEN waiting + ?3 ELSE -1 END WHERE org = ?1 AND id = ?2', g, wait[g], MAX_LINE));
  /* the confirmation joins the queue with the sign-up itself, so neither can exist without the other */
  const mails = [['ma:' + boxOf(d.parent.email), SAME_ADDRESS], ['mc:' + camp.row.id, CAMP_MAILS], ['mo:' + q.org, CLUB_MAILS], ['mi:' + q.org + ':' + ip(request), NET_MAILS], ['ms', ALL_MAILS]], mailed = mailOn(env) && (await spend(env, mails));
  st.push(mailSt(env, q, await mailId(q.org, 'confirm:' + id), { camp: camp.row.id, signup: id, kind: 'confirm', addr: d.parent.email, t, limit: !mailed }));
  if (payOn(env)) st.push(...await overSt(env, q, camp.row.id, Object.values(take).reduce((a, v) => a + v, 0), t));
  try { await q.batch(st); } catch (e) {
    await giveBack(env, used.map(u => u[0]), rows.length); if (mailed) await giveBack(env, mails.map(m => m[0]));   // nothing was saved, so nothing counts
    if (await had()) return json({ ok: true, already: true, token });   // two taps at the same moment: the other one got in first
    const now = await getCamp(q, camp.row.id); if (!now) return gone(); if (now.out.status !== 'open') return bad('closed', 409);
    const left = Object.fromEntries(now.out.groups.map(g => [g.id, g.left])), full = Object.keys(take).filter(g => { const y = now.out.groups.find(z => z.id === g); return !y || y.left < take[g]; });
    if (full.length) return bad('full', 409, { groups: full, left });
    const w = now.out.waiver; if ((w ? w.id : null) !== (c.waiver ? c.waiver.id : null)) return bad('waiver_changed', 409, { waiver: w ? { id: w.id, text: w.text } : null });
    const grp = g => now.out.groups.find(z => z.id === g), long = Object.keys(wait).filter(g => grp(g) && grp(g).waiting + wait[g] > MAX_LINE), early = Object.keys(wait).filter(g => grp(g) && !grp(g).waiting && grp(g).taken + (take[g] || 0) < grp(g).cap);
    if (long.length) return bad('line_full', 409, { groups: long }); if (early.length) return bad('not_full', 409, { groups: early, left });
    if ((await q.first('SELECT COUNT(*) AS n FROM signups WHERE org = ?1 AND camp = ?2', camp.row.id)).n >= MAX_FAMILIES) return bad('camp_full', 409);
    return bad('try_again', 503);
  }
  ctx.waitUntil(sendMails(env, 5));
  return json({ ok: true, token });
}
const byLink = async (env, token) => sys(env, 'find sign up by link', 'SELECT id, org, camp FROM signups WHERE th = ?1 UNION SELECT s.id, s.org, s.camp FROM links l JOIN signups s ON s.id = l.signup WHERE l.id = ?1', await sha('plink:' + token)).first();
/* the parent's yes or no to an offered spot. It takes a tap: mail scanners open links by themselves */
async function answerOffer(request, env, token) {
  if (!(await allow(env, 'ps:' + ip(request), 300, 600000))) return bad('slow_down', 429); const { b, err } = await body(request, 2000); if (err) return err;
  const r = await byLink(env, token); if (!r) return gone(); if (typeof b.yes !== 'boolean') return bad('bad_request');
  const q = scoped(env, r.org); if (await q.first("SELECT 1 FROM camps WHERE org = ?1 AND id = ?2 AND status = 'cancelled'", r.camp)) return bad('offer_over', 409);
  const get = () => q.first('SELECT * FROM kids WHERE org = ?1 AND signup = ?2 AND id = ?3', r.id, String(b.kid)), k = await get(); if (!k) return gone();
  if (k.status === 'offer' && (await move(q, k, b.yes ? 'yes' : 'no', 'offer', { live: nowMs(env) })) === 'ok') return json({ ok: true });
  const now = await get(); return now && (b.yes ? now.status === 'in' : now.status === 'out') ? json({ ok: true }) : bad('offer_over', 409);   // a second tap gets the same answer
}
async function parentStatus(request, env, token) {
  if (!(await allow(env, 'ps:' + ip(request), 300, 600000))) return bad('slow_down', 429);
  const r = await byLink(env, token); if (!r) return gone();
  const q = scoped(env, r.org), camp = await getCamp(q, r.camp), o = await env.DB.prepare('SELECT id, name, color, logov, payto FROM orgs WHERE id = ?1').bind(r.org).first(), s = await q.first('SELECT * FROM signups WHERE org = ?1 AND id = ?2', r.id), kids = await q.all('SELECT * FROM kids WHERE org = ?1 AND signup = ?2 ORDER BY seq', r.id);
  const c = camp.out, out = []; for (const k of kids) { if (k.status === 'offer' && k.offer <= nowMs(env)) k.status = 'wait'; out.push({ first: k.first, last: k.last, group: k.grp, status: k.status, price: k.price - k.off, id: k.status === 'offer' ? k.id : undefined, until: k.status === 'offer' ? k.offer : undefined, pos: k.status === 'wait' ? (await q.first("SELECT COUNT(*) AS n FROM kids WHERE org = ?1 AND grp = ?2 AND status = 'wait' AND seq < ?3", k.grp, k.seq)).n + 1 : null }); }
  const p = publicCamp(c, o); p.camp.waiver = null; const g = s.signed ? JSON.parse(s.signed) : null;
  return json(Object.assign(p, { kids: out, owed: owedOf(kids), paid: (await family(q, r.id)).paid, pay: { to: c.etransfer ? o.payto : '', cash: c.cash, by: c.payBy, note: c.payNote }, email: JSON.parse(s.d).parent.email, mail: ((await q.first('SELECT status FROM mailq WHERE org = ?1 AND id = ?2', await mailId(r.org, 'confirm:' + r.id))) || { status: 'no' }).status.replace('send', 'wait'), signed: g ? { name: g.name, at: g.at } : null }));
}

/* the exact words this family signed, for saving as a PDF */
async function parentWaiver(request, env, token) {
  if (!(await allow(env, 'ps:' + ip(request), 300, 600000))) return bad('slow_down', 429);
  const r = await byLink(env, token); if (!r) return gone(); const q = scoped(env, r.org), s = await q.first('SELECT waiver, signed FROM signups WHERE org = ?1 AND id = ?2', r.id); if (!s.signed) return gone();
  const w = s.waiver ? await q.first('SELECT body FROM waivers WHERE org = ?1 AND id = ?2', s.waiver) : null; return json({ signed: JSON.parse(s.signed), text: w ? w.body : '' });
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
const guard = (hashes, bot) => ({ 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'none'; script-src 'self' " + (hashes || []).join(' ') + (bot ? ' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com' : '') + "; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" });
const ADMIN_PAGE = `<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><title>CampTally admin</title>
<body style="font-family:-apple-system,sans-serif;max-width:480px;margin:30px auto;padding:0 16px">
<h2>CampTally: manual install</h2><p>Backup only. Updates normally install by themselves from GitHub.</p>
<form method=post enctype=multipart/form-data><p>Password<br><input name=pw type=password autocomplete=off style="width:100%;padding:10px"></p>
<p>app.json file<br><input name=f type=file accept=".json,application/json"></p><p><button style="padding:12px 20px">Install</button></p></form>`;
async function adminInstall(request, env) {
  if (!(await allow(env, 'adm:' + ip(request), 10, 900000)) || !(await allow(env, 'adm', 60, 900000))) return res('Too many tries. Wait 15 minutes.', 'text/plain');
  const u = await readMax(request, MAX_APP); if (!u) return res('That file is too big', 'text/plain', {}, 413);
  let fd; try { fd = await new Response(u, { headers: { 'Content-Type': request.headers.get('Content-Type') || '' } }).formData(); } catch (e) { return res('No file', 'text/plain'); }
  if ((await sha('adm:' + String(fd.get('pw')).slice(0, 200))) !== (await sha('adm:' + env.ADMIN_PASSWORD))) return res('Wrong password', 'text/plain');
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
/* one club's trouble is written down and never stops the work for the others */
const alone = async (r, fn) => { try { await fn(); } catch (e) { console.error('clean up', r.org, String(e && e.message || e).slice(0, 120)); } };
async function cleanUp(env) {
  const t = nowMs(env), cut = new Date(t - (HEALTH_DAYS + 1) * DAY).toISOString().slice(0, 10);
  await env.DB.batch([sys(env, 'clean up', 'UPDATE kids SET hn = NULL WHERE hn IS NOT NULL AND camp IN (SELECT id FROM camps WHERE fin < ?1)', cut),
    env.DB.prepare('DELETE FROM codes WHERE exp < ?1').bind(t), env.DB.prepare('DELETE FROM pkch WHERE exp < ?1').bind(t), env.DB.prepare('DELETE FROM invites WHERE at < ?1').bind(t - INVITE_DAYS * DAY), env.DB.prepare('DELETE FROM known WHERE at < ?1').bind(t - 400 * DAY), env.DB.prepare('DELETE FROM rl WHERE w < ?1').bind(t - DAY), env.DB.prepare('DELETE FROM sessions WHERE last < ?1').bind(t - SESSION_DAYS * DAY)]);
  const o = await sys(env, 'offers that ran out', "SELECT DISTINCT org FROM kids WHERE status = 'offer' AND offer <= ?1", t).all(); for (const r of o.results || []) await alone(r, () => lapse(scoped(env, r.org), t));
  /* an email whose sending was cut off: nobody knows if it went, so it is never sent again by itself. Finished ones are kept 60 days */
  await env.DB.batch([sys(env, 'clean up', "UPDATE mailq SET status = 'no', why = 'unsure' WHERE status = 'send' AND due < ?1", t - 900000), sys(env, 'clean up', "DELETE FROM mailq WHERE status IN ('sent', 'no') AND at < ?1", t - 60 * DAY)]);
  /* families' details whose time has come: first a warning, then two weeks later they go. The camp's own setup stays, to copy next year */
  const today = dayOf(t), few = w => 'SELECT id, org, wipe FROM (SELECT id, org, wipe, ROW_NUMBER() OVER (PARTITION BY org ORDER BY wipe, id) AS nth FROM camps WHERE wiped IS NULL AND wipe <= ?1 AND ' + w + ' AND EXISTS (SELECT 1 FROM signups WHERE camp = camps.id)) WHERE nth <= 10 ORDER BY wipe LIMIT 40';   // a few from each club, so none can hold up the others
  const go = await sys(env, 'camps to clean up', few('warned <= ?2'), today, t - (WARN_DAYS - 1) * DAY).all(), warn = await sys(env, 'camps to warn about', few('warned IS NULL'), addDays(today, WARN_DAYS)).all();
  for (const r of go.results || []) await alone(r, async () => { const q = scoped(env, r.org); await q.batch([q.st('DELETE FROM healthlog WHERE org = ?1 AND kid IN (SELECT id FROM kids WHERE org = ?1 AND camp = ?2)', r.id), q.st('DELETE FROM mailq WHERE org = ?1 AND camp = ?2', r.id), q.st('DELETE FROM msgs WHERE org = ?1 AND camp = ?2', r.id), q.st('DELETE FROM signups WHERE org = ?1 AND camp = ?2', r.id),   // kids, payments, links and check-ins go with it
    q.st('UPDATE cgroups SET taken = 0, waiting = 0 WHERE org = ?1 AND camp = ?2', r.id), q.st("UPDATE camps SET wiped = ?3, status = CASE WHEN status = 'cancelled' THEN status ELSE 'closed' END WHERE org = ?1 AND id = ?2", r.id, today)]); });
  for (const r of warn.results || []) await alone(r, async () => { const q = scoped(env, r.org), u = await env.DB.prepare('SELECT u.email FROM orgs o JOIN users u ON u.id = o.by WHERE o.id = ?1').bind(r.org).first(); await q.batch([mailSt(env, q, await mailId(r.org, 'warn:' + r.id + ':' + r.wipe), { camp: r.id, kind: 'warn', addr: u.email, t }), q.st('UPDATE camps SET warned = ?3 WHERE org = ?1 AND id = ?2 AND warned IS NULL', r.id, t)]); });
}

/* also every 5 minutes: refunds that didn't get through, and payment pages that ran out without a word from Stripe */
async function payChores(env) {
  if (!payOn(env)) return; const t = nowMs(env); await env.DB.prepare('DELETE FROM stripelog WHERE at < ?1').bind(t - 60 * DAY).run();
  const back = await sys(env, 'refunds to send', 'SELECT id, org FROM bills WHERE todo = 1 ORDER BY tries, at LIMIT 20').all(); for (const b of back.results || []) await alone(b, () => refund(env, scoped(env, b.org), b.id));
  const old = await sys(env, 'payments to check', "SELECT * FROM bills WHERE status = 'wait' AND at < ?1 ORDER BY at LIMIT 20", t - (PAY_MINUTES + 5) * 60000).all(); for (const b of old.results || []) await alone(b, () => settle(env, b));
}

async function route(request, env, ctx) {
  const url = new URL(request.url), p = url.pathname;
  await ready(env);
  if (p.startsWith('/api/auth/')) return auth(request, env, p.slice(10));
  if (p === '/api/me/passkey' || p.startsWith('/api/me/passkey/')) return passkeys(request, env, p.slice(16));
  if (['/api/me', '/api/me/profile', '/api/me/invites', '/api/me/leave', '/api/orgs'].includes(p)) return account(request, env, p);
  if (['/api/site/coaches', '/api/site/coaches/remove', '/api/site/coaches/give'].includes(p)) return coaches(request, env, p);
  if (p === '/api/site/bills' || p === '/api/site/bills/answer') return siteBills(request, env, p);
  if (p === '/api/stripe') return stripeSays(request, env);
  if (p.startsWith('/api/o/')) return organizer(request, env, p.slice(7), url, ctx);
  if (p.startsWith('/api/c/') || p.startsWith('/api/p/')) return publicApi(request, env, p.slice(5), ctx);
  if (p === '/admin' && !env.ADMIN_PASSWORD) return new Response('Not found', { status: 404 });
  if (p === '/admin') return request.method === 'POST' ? adminInstall(request, env) : res(ADMIN_PAGE, 'text/html; charset=utf-8', { 'X-Frame-Options': 'DENY' });
  let m = /^\/logo\/(o[a-f0-9]{16})$/.exec(p);
  if (m) { const r = await env.DB.prepare('SELECT logo FROM orgs WHERE id = ?1').bind(m[1]).first(); if (!r || !r.logo) return new Response('Not found', { status: 404 }); const [t, d] = r.logo.split(','); return res(b64bytes(d), 'image/' + t, { 'Cache-Control': 'public, max-age=31536000, immutable', 'Content-Security-Policy': "default-src 'none'" }); }
  const app = await loadApp(env.DB);
  if (p === '/api/health') { const g = await env.DB.prepare("SELECT v FROM appmeta WHERE k = 'ghlast'").first(); return json({ ok: !!app, app: APP_KIND, build: app ? app.build : null, label: app ? app.label : null, loader: LOADER, email: mailOn(env), healthNotes: !!(await healthKey(env)), trial: trialOn(env), botCheck: botOn(env), payments: payOn(env), updater: g ? JSON.parse(g.v) : null }); }
  if (p.startsWith('/api/')) return gone();
  if (!app) return res('<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><body style="font-family:-apple-system,sans-serif;text-align:center;padding:60px 20px"><h2>CampTally</h2><p>Almost ready. The first version is being installed. Try again in a minute.</p>', 'text/html; charset=utf-8', { 'X-Frame-Options': 'DENY' });
  if (p === '/' || p === '/index.html') {
    const etag = '"' + app.ver + '"', h = Object.assign({ ETag: etag, 'Cache-Control': 'no-cache' + AS_IS }, guard(app.csp && app.csp.app)); if (request.headers.get('If-None-Match') === etag) return new Response(null, { status: 304, headers: { ETag: etag, 'Cache-Control': 'no-cache' + AS_IS } });
    return res(app.html, 'text/html; charset=utf-8', h);
  }
  m = /^\/(c|p)\/([a-z0-9-]{3,60})$/.exec(p);
  if (m) {   // the parent page; the camp's name goes in the title so a shared link shows it
    const c = m[1] === 'c' ? await campBySlug(env, m[2]) : null, name = c ? c.camp.row.name + ', ' + c.o.name : 'Camp sign-up', about = c ? 'Sign up for ' + c.camp.row.name : 'Camp sign-up';
    return res(app.parent.replaceAll('__CAMP__', () => escHtml(name)).replaceAll('__ABOUT__', () => escHtml(about)), 'text/html; charset=utf-8', Object.assign({ 'Cache-Control': 'no-store' + AS_IS }, guard(app.csp && app.csp.parent, m[1] === 'c' && botOn(env)), m[1] === 'p' ? { 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow' } : {}), 200);
  }
  /* pages with no script. The parts about money show only where coaches pay, and the ones about the trial only where they don't */
  if (['/privacy', '/about', '/terms', '/paid'].includes(p) && app[p.slice(1)]) {
    const back = /^\?camp=c[a-f0-9]{16}$/.test(url.search) ? url.search : '', t = app[p.slice(1)].replace(payOn(env) ? /<!--trial-->[^]*?<!--\/trial-->/g : /<!--pay-->[^]*?<!--\/pay-->/g, '').replace(/<!--\/?(pay|trial)-->/g, '').replaceAll('__SELLER__', () => escHtml(env.SELLER || 'CampTally')).replaceAll('__BACK__', back).replaceAll('__SITE__', () => env.SITE_URL || '');
    return res(t, 'text/html; charset=utf-8', Object.assign({ 'Cache-Control': 'no-cache' + AS_IS }, guard()));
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
  async fetch(request, env, ctx) {
    try { return await route(request, env, ctx); }
    catch (e) { console.error('error', new URL(request.url).pathname.replace(/[a-f0-9]{16,}/g, 'id'), String(e && e.message || e).slice(0, 200)); return bad('server', 500); }   // never the form, the link or a name
  },
  async scheduled(event, env, ctx) { ctx.waitUntil(ready(env).then(() => cleanUp(env).catch(e => console.error('clean up', String(e && e.message || e).slice(0, 120)))).then(() => payChores(env).catch(e => console.error('payments', String(e && e.message || e).slice(0, 120)))).then(() => sendMails(env, MAIL_LOT_CRON))); }
};
