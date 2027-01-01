/* CampTally organizer app: sign-in, first club, tabs, updates and problem reports. Adapted from CrankPulse js/app.js (read only original). */
(function () {
  'use strict';
  const U = CT.u, { $, $$, F, sheet, closeSheet, toast, save, busy, api, msg, org } = CT.ui, st = CT.ui.st;
  const APP = { build: '__BUILD__', label: '__LABEL__', support: 'support@shotpulse.app' };
  let view = 'camps';
  const svg = d => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const ICON = { camps: svg('<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M8 3v4M16 3v4M4 10h16"/>'), people: svg('<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.6"/><path d="M15.5 14.2A5 5 0 0 1 21 19"/>'), day: svg('<rect x="5" y="4" width="14" height="17" rx="3"/><path d="M9 4V3h6v1M8.5 12.5l2.5 2.5 4.5-5"/>'), settings: svg('<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>') };
  const TABS = [['camps', 'Camps'], ['people', 'People'], ['day', 'Camp day'], ['settings', 'Settings']];
  const page = { camps: () => CT.camps, people: () => CT.people, day: () => CT.day, settings: () => CT.settings, help: () => CT.help };
  const mark = '<img class="tlogo" src="/icon.svg?v=' + APP.build + '" alt="">';
  function render(top) {
    const app = $('#app'), s = st();
    if (!s.token) { app.innerHTML = signInHtml(); return bindSignIn(); }
    if (!s.orgs.length) { app.innerHTML = firstHtml(); return bindFirst(); }
    if (view === 'day' && !CT.day.can()) view = 'camps'; const p = page[view](), key = view + ':' + (p.key ? p.key() : ''), om = $('#main'), keep = !top && om && render.k === key ? om.scrollTop : 0, nm = (s.user && s.user.name) || '';
    app.innerHTML = '<div class="top">' + mark + '<h1>Camp<b>Tally</b></h1>' + (view === 'help' ? '' : '<button class="thelp" id="tHelp" aria-label="Help">?</button>') + '<button class="me" id="tMe" aria-label="You' + (nm ? ', ' + U.esc(nm) : '') + '">' + avatar(34) + (nm ? '<span class="nm">' + U.esc(nm) + '</span>' : '') + '</button></div><main class="main" id="main">' + (view === 'settings' || (view === 'camps' && CT.camps.key() === 'list') ? invHtml() : '') + p.html() + '</main><nav class="tabs" aria-label="Main">' +
      TABS.filter(t => t[0] !== 'day' || CT.day.can()).map(t => '<button class="tab" data-v="' + t[0] + '" aria-current="' + (view === t[0]) + '">' + ICON[t[0]] + '<span>' + t[1] + '</span></button>').join('') + '</nav>';
    $$('.tab', app).forEach(b => { b.onclick = () => { const q = page[b.dataset.v](); if (q.home) q.home(); go(b.dataset.v); }; });
    if ($('#tHelp')) $('#tHelp').onclick = () => CT.help.open(view);
    $('#tMe').onclick = () => CT.settings.you();
    p.mount($('#main')); bindInv(); render.k = key; if (keep) $('#main').scrollTop = keep;
  }
  const avatar = () => { const u = st().user || {}; return CT.avatar.av(u.name || u.email || '?', '#ffc83d', u.look); };
  function go(v) { view = v; render(true); }

  /* ---------- sign-in ---------- */
  const foot = () => '<p class="dim small" style="text-align:center">Version ' + APP.label + ' (' + APP.build + '). <a id="fAbout" href="/about" target="_blank" rel="noopener" style="color:inherit">About</a>, <a id="fTerms" href="/terms" target="_blank" rel="noopener" style="color:inherit">Terms</a>, <a id="fPriv" href="/privacy" target="_blank" rel="noopener" style="color:inherit">Privacy</a></p>';
  const hero = t => '<div class="logo"><img src="/icon.svg?v=' + APP.build + '" alt=""><h1>Camp<b>Tally</b></h1><p>' + t + '</p></div>';
  const signInHtml = () => '<main class="main" id="main" style="padding-top:calc(var(--sat) + 8px);padding-bottom:calc(var(--sab) + 16px)">' + hero('Camp sign-up, waivers and spots, from your phone.') + '<div class="card" id="siBox"><h2>Sign in</h2>' + F.text('siEmail', 'Your email', '', { type: 'email', mode: 'email', ac: 'email', caps: 'off', ph: 'you@example.com', hint: 'New here? The same button makes your account.' }) + '<p></p><button class="btn pri" id="siGo">Email me a code</button>' + CT.passkey.button() + '</div>' + foot() + '</main>';
  /* a number this phone makes up once and keeps, also after signing out: the server knows a phone that signed in before by it, so
     strangers guessing codes can't lock its owner out. It says nothing about who it is */
  let devN = null; const dev = () => { if (devN) return devN; try { devN = localStorage.getItem('ct_dev'); } catch (e) {} if (!/^[a-f0-9]{48}$/.test(devN || '')) { devN = U.hex(24); try { localStorage.setItem('ct_dev', devN); } catch (e) {} } return devN; };
  function bindSignIn() {
    let email = '', ask = null; const err = (id, m) => F.errs(m ? { [id]: m } : {});
    const start = () => { email = $('#siEmail').value.trim().toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return err('siEmail', 'Check your email address.'); err();
      busy($('#siGo'), async () => { const r = await U.fetchJson('/api/auth/start', { method: 'POST', body: { email, dev: dev() } }); if (r.ok) { ask = r.id; return code(r.devCode); } err('siEmail', { slow_down: 'Too many tries. Wait a little and try again.', email_not_set_up: 'Email is not set up on this site yet.', mail_failed: 'The email could not be sent. Try again.', bad_email: 'Check your email address.' }[r.error] || 'Could not start. Try again.'); }); };
    const code = shown => {
      $('#siBox').innerHTML = '<h2>Enter your code</h2>' + (shown ? '<div class="note">Test site: no email was sent. Your code is <b>' + U.esc(shown) + '</b></div>' : '<p>We emailed a 6-digit code to <b>' + U.esc(email) + '</b>. It works for 10 minutes.</p>') + F.text('siCode', '6-digit code', '', { mode: 'numeric', ac: 'one-time-code', max: 6, ph: '123456' }) + '<p></p><button class="btn pri" id="siVer">Sign in</button><button class="btn" id="siBack">Use a different email</button>';
      $('#siBack').onclick = () => render(true); $('#siVer').onclick = verify; $('#siCode').oninput = e => { if (/^\d{6}$/.test(e.target.value)) verify(); }; $('#siCode').focus();
    };
    const verify = () => { const c = $('#siCode').value.trim(); if (!/^\d{6}$/.test(c)) return err('siCode', 'Enter the 6 digits.'); err();
      busy($('#siVer'), async () => { const no = () => { $('#siBox').innerHTML = trialHtml(email) + '<button class="btn pri" id="siBack">Use a different email</button>'; $('#siBack').onclick = () => render(true); }; await sayBye(); const r = await U.fetchJson('/api/auth/verify', { method: 'POST', body: { email, code: c, id: ask, dev: dev(), device: device() } }); if (r.ok) return enter(r); if (r.error === 'trial') return no(); err('siCode', r.error === 'wrong_code' ? 'That code is not right. ' + (r.triesLeft ? U.plural(r.triesLeft, 'try', 'tries') + ' left.' : 'Ask for a new one.') : r.error === 'slow_down' ? 'Too many tries. Wait a little.' : 'That code has expired. Go back and ask for a new one.'); }); };
    CT.passkey.bind(sayBye, dev(), enter); $('#siGo').onclick = start; $('#siEmail').onkeydown = e => { if (e.key === 'Enter') start(); };
  }
  /* signed in, with a code or with Face ID */
  function enter(r) { const s = st(); s.token = r.token; s.user = r.user; s.orgs = r.orgs; s.org = r.orgs[0] ? r.orgs[0].id : null; s.invites = r.invites || []; may(r); save(); CT.passkey.want(r); opening(); if (r.orgs.length) toast('Signed in'); }
  /* on a camp day, camp day is what people open the app for. Face ID is offered only after that is known */
  function opening() { go(CT.day.on() ? 'day' : 'camps'); Promise.resolve(toDay()).then(CT.passkey.offer); }
  function toDay() { if (!CT.day.on() && org() && !st().camps) return CT.camps.reload().then(() => { if (view === 'camps' && CT.day.on() && !CT.ui.isOpen() && CT.camps.key() === 'list') go('day'); }).catch(() => {}); }
  /* signing out clears this phone first, with or without signal. The server is told right after, or when there is signal again */
  let byes = []; try { const l = JSON.parse(localStorage.getItem('ct_bye')); if (Array.isArray(l)) byes = l; } catch (e) {} let bying = null;
  const keepByes = () => { try { if (byes.length) localStorage.setItem('ct_bye', JSON.stringify(byes)); else localStorage.removeItem('ct_bye'); } catch (e) {} };
  const sayBye = () => bying || (bying = (async () => { try { while (byes.length) { const [t, all] = byes[0], r = await U.fetchJson('/api/auth/logout', { method: 'POST', body: { all } }, t); if (!r.ok) break; byes.shift(); keepByes(); } } catch (e) {} })().then(() => { bying = null; }));
  function leave(all) { if (st().token) { byes.push([st().token, !!all]); keepByes(); } signedOut(true); sayBye(); }
  const clearForms = () => { try { Object.keys(sessionStorage).filter(k => k.startsWith('ct_form_')).forEach(k => sessionStorage.removeItem(k)); } catch (e) {} };
  function signedOut(quiet) { const had = st().token; ownClub = false; clearForms(); CT.day.signedOut(quiet); CT.ui.reset(); CT.camps.forget(); CT.people.forget(); closeSheet(); view = 'camps'; render(true); if (had && !quiet) toast('You were signed out. Sign in again.', 4000); }

  /* ---------- asked to help: nothing of that club opens before a yes ---------- */
  const CAN = { checkin: 'camp day', health: 'health notes', pay: 'payments' }, invites = () => st().invites || [];
  const invHtml = first => invites().map(i => { const c = Object.keys(CAN).filter(k => i.perms[k]).map(k => CAN[k]); return '<div class="card inv"><div class="ch"><h2>' + U.esc(i.club) + ' asked you to help</h2></div><p>You would see their camps and who is signed up' + (c.length ? ', and help with ' + U.and(c) : '') + '. You can leave any time.</p><div class="row"><button class="btn" data-no="' + i.id + '">No thanks</button><button class="btn' + (first ? ' pri' : '') + '" data-yes="' + i.id + '">Yes, help them</button></div></div>'; }).join('');
  function bindInv() {
    const say = (id, yes, b) => busy(b, async () => { const i = invites().find(x => x.id === id), none = !st().orgs.length, r = await api('POST', '/api/me/invites', { id, yes }); if (r.error === 'not_found') { closeSheet(); await refreshMe(true); return toast('They took that invitation back.', 4000); } if (!r.ok) return toast(msg(r)); closeSheet(); setClubs(r); if (none && r.orgs.length) opening(); else render(); toast(!yes ? 'Thanks for telling them' : none ? 'You are in' : 'You are helping ' + i.club + ' now. Switch clubs in Settings.', 5000); });
    $$('[data-yes]').forEach(b => { b.onclick = () => say(b.dataset.yes, true, b); }); $$('[data-no]').forEach(b => { b.onclick = () => CT.ui.ask('Say no?', U.esc(invites().find(x => x.id === b.dataset.no).club) + ' can ask you again later.', 'Say no', k => say(b.dataset.no, false, k)); });
  }

  /* ---------- the trial: the server says who may start a club, and who keeps the list ---------- */
  const may = r => { const s = st(); s.start = r.start !== false; s.boss = !!r.boss; s.pays = !!r.pays; };
  const trialHtml = e => '<div class="ch"><h2>CampTally is in a trial</h2></div><p>For now, only coaches who were asked can start a club. <b>' + U.esc(e) + '</b> isn\'t on the list.</p><p><b>Helping a club?</b> Ask them to add this address under Helpers.</p><p><b>Signing up a child?</b> Use the link your coach sent. You don\'t need an account.</p>';

  /* ---------- the first club ---------- */
  let ownClub = false;
  const firstHtml = () => (invites().length && !ownClub ? '<main class="main" id="main" style="padding-top:calc(var(--sat) + 8px);padding-bottom:calc(var(--sab) + 16px)">' + hero('You are signed in.') + invHtml(true) + (st().start ? '<button class="btn" id="fcOwn">Start my own club instead</button>' : '') + '<button class="btn" id="fcOut">Sign out</button>' + foot() + '</main>' : !st().start ? '<main class="main" id="main" style="padding-top:calc(var(--sat) + 8px);padding-bottom:calc(var(--sab) + 16px)">' + hero('You are signed in.') + '<div class="card">' + trialHtml(st().user.email) + '<button class="btn" id="fcOut">Sign out</button></div>' + foot() + '</main>' : '<main class="main" id="main" style="padding-top:calc(var(--sat) + 8px);padding-bottom:calc(var(--sab) + 16px)">' + hero('First, your club or team. Parents see this at the top of your sign-up page.') + invHtml() + '<div class="card">' + CT.settings.clubForm({ name: '', color: '#1d5fbf', logo: null, payTo: '' }, true) + '<p></p><button class="btn pri" id="fcGo">Continue</button><button class="btn" id="fcOut">Sign out</button></div>' + foot() + '</main>');
  function bindFirst() {
    bindInv(); $('#fcOut').onclick = () => leave(false); if ($('#fcOwn')) { $('#fcOwn').onclick = () => { ownClub = true; render(true); }; return; } if (!$('#fcGo')) return;
    CT.ui.wireForm($('#main')); const read = CT.settings.bindClub($('#main'), { logo: null, color: '#1d5fbf' });
    $('#fcGo').onclick = () => busy($('#fcGo'), async () => { const r = await api('POST', '/api/orgs', read()); if (r.error === 'check') return F.errs(r.fields, CT.settings.CLUB); if (!r.ok) return toast(msg(r)); const s = st(); s.orgs.push(r.org); s.org = r.org.id; save(); go('camps'); CT.passkey.offer(); });
  }

  /* ---------- report a problem: counts and phone type only, never a name ---------- */
  const device = () => { const u = navigator.userAgent; return /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) || (/Mac/.test(u) && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(u) ? 'Android' : /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : 'Browser'; };
  const reportInfo = () => [['Build', APP.label + ' (' + APP.build + ')'], ['Device', device() + ' ' + (navigator.userAgent.match(/(?:OS|Android) ([\d_.]+)/) || ['', ''])[1].replace(/_/g, '.')], ['Mode', navigator.standalone || matchMedia('(display-mode: standalone)').matches ? 'home-screen app' : 'browser'], ['Screen', screen.width + 'x' + screen.height + ', window ' + innerWidth + 'x' + innerHeight], ['Top bar', CT.ui.oldIcon() ? 'old icon, blurred by iOS' : 'solid'], ['Page', view], ['Online', navigator.onLine ? 'yes' : 'no'], ['Signed in', st().token ? 'yes' : 'no'], ['Camps', String((st().camps || []).length)], ['Time', new Date().toString()], ['User agent', navigator.userAgent]];
  function reportUrl(what, exp) {
    const clean = t => String(t || '').replace(/\s*[\r\n]+\s*/g, ' / ').trim().slice(0, 1000);
    return 'mailto:' + APP.support + '?subject=' + encodeURIComponent('CampTally problem (' + APP.build + ')') + '&body=' + encodeURIComponent('1) What happened: ' + clean(what) + '\r\n\r\n2) What I expected: ' + clean(exp) + '\r\n\r\n- Details for the fix (please leave) -\r\n' + reportInfo().map(p => '\u2022 ' + p[0] + ': ' + p[1]).join('\r\n'));
  }
  function reportSheet() {
    sheet('<h3>Report a problem</h3><p class="dim">Short is fine. Please leave out children\'s names.</p>' + F.text('rpA', 'What happened?', '', { area: 1, max: 1000, ph: 'I tapped Copy link and nothing was copied.' }) + F.text('rpB', 'What did you expect?', '', { area: 1, max: 1000, ph: 'The link to paste into a message.' }) + '<p class="dim small">Your email app opens with this filled in, plus your version and phone type. Tap Send there. Nothing about your camps\' families is added.</p><div class="row"><button class="btn" data-close>Cancel</button><button class="btn pri" id="rpGo">Open email</button></div>');
    $('#rpGo').onclick = () => { const u = reportUrl($('#rpA').value, $('#rpB').value); closeSheet(); location.href = u; setTimeout(() => toast('If no email opened, write to ' + APP.support, 5000), 1200); };
  }

  /* ---------- updates: the server says which build is newest ---------- */
  const liveBuild = () => fetch('/api/health?t=' + Date.now(), { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error('http'); return r.json(); }).then(j => WhatsNew.now(j.build));
  async function applyUpdate(build) {
    st().updTo = build; save();
    try { const reg = 'serviceWorker' in navigator && await navigator.serviceWorker.getRegistration(); if (reg) await Promise.race([reg.update().catch(() => {}), new Promise(ok => setTimeout(ok, 4000))]); } catch (e) {}
    try { for (const k of await caches.keys()) if (k.startsWith('camptally-')) await caches.delete(k); } catch (e) {}
    location.reload();
  }
  function checkButton() {
    const say = m => { const s = $('#updSmall'); if (s) s.textContent = m; }; say('Checking…');
    if (!navigator.onLine) { say('Check for updates needs a connection'); return toast('Check for updates needs a connection'); }
    return liveBuild().then(b => { if (!b) return say('Could not check right now'); if (b === APP.build) { say('You have the latest version (' + b + ')'); toast('You have the latest version'); } else { say('Updating to ' + b + '…'); return applyUpdate(b); } }).catch(() => { say('Could not check right now'); toast('Could not check right now'); });
  }
  let lastQuiet = 0;
  function quietCheck() {
    if (Date.now() - lastQuiet < 8000 || !navigator.onLine) return; lastQuiet = Date.now();
    liveBuild().then(async b => { if (!b || b === APP.build || st().updSeen === b) return; const ls = await WhatsNew.get(b); if (st().updSeen === b) return; st().updSeen = b; save(); $('#bannerTx').textContent = 'A new version is ready'; WhatsNew.banner($('#banner'), $('#bannerTx'), ls); $('#banner').style.display = 'flex'; $('#bannerGo').onclick = () => applyUpdate(b); }).catch(() => {});
  }
  /* the old service worker can make its saved copy again while the page reloads: clear it once the new one is running */
  const dropOld = () => { if (window.caches) caches.keys().then(ks => ks.filter(k => k.startsWith('camptally-') && k !== 'camptally-' + APP.build).forEach(k => caches.delete(k))).catch(() => {}); };
  function afterReload() {
    const s = st(), told = WhatsNew.after(); if (!s.updTo) return; if (APP.build === s.updTo) { s.updTo = s.updSeen = null; s.updTries = 0; save(); setTimeout(dropOld, 3000); return told ? 0 : toast('Updated to ' + APP.label, 3500); }
    if (s.updTries) { s.updTo = null; s.updTries = 0; return save(); } s.updTries = 1; save(); const want = s.updTo; setTimeout(() => applyUpdate(want), 8000);   // the server copy can lag a few seconds: try once more
  }

  /* what this person may do can change while the app is open: another helper added, a switch turned off, a club left */
  let lastMe = 0;
  function refreshMe(now) {
    if (!st().token || (!now && Date.now() - lastMe < 30000)) return Promise.resolve(); lastMe = Date.now(); const t = st().token;
    return U.fetchJson('/api/me', {}, t).then(r => { if (st().token !== t) return; if (r._status === 401) return signedOut(); if (!r.user) return; const s = st(), look = () => JSON.stringify([s.user, s.orgs, s.invites, s.start, s.boss, s.pays]), was = look(); s.user = r.user; setClubs(r); if (look() !== was && !CT.ui.isOpen()) render(); }).catch(() => {});
  }
  /* the clubs and what may be done in each, from the server. What is no longer allowed leaves the phone at once */
  function setClubs(r) {
    const s = st(), old = s.org, now = id => (r.orgs.find(x => x.id === id) || { perms: {} }).perms; if (s.orgs.some(o => o.perms.health && !now(o.id).health)) closeSheet();
    s.orgs.filter(o => !now(o.id).checkin).forEach(o => CT.day.lost(o.id)); r.orgs.filter(o => !o.perms.health).forEach(o => CT.day.noNotes(o.id)); s.orgs = r.orgs; s.invites = r.invites || []; may(r); if (!r.orgs.some(o => o.id === s.org)) s.org = r.orgs[0] ? r.orgs[0].id : null; if (s.org !== old) clubChanged(); save();
  }
  /* another club on screen: nothing of the last one stays in memory */
  function clubChanged() { const s = st(); s.camps = null; s.detail = {}; CT.camps.forget(); CT.people.forget(); CT.day.swap(); view = 'camps'; }

  CT.app = { clubChanged, refreshMe, setClubs, leave, APP, render, go, view: () => view, avatar, signedOut, reportSheet, reportInfo, reportUrl, checkButton, quietCheck, liveBuild, device };
  CT.start = () => {
    const c = /[?&]camp=(c[a-f0-9]{16})/.exec(location.search); if (c) { CT.camps.show(c[1]); history.replaceState(null, '', '/'); }
    CT.day.tidy(); if (st().token && !c && CT.day.on()) view = 'day'; render(true); if (!c) toDay(); afterReload(); CT.bills.back();
    refreshMe(); sayBye();
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { quietCheck(); sayBye(); refreshMe(); CT.bills.back(); if (st().token && org() && !CT.ui.isOpen() && page[view]().wake) page[view]().wake(); } });
    addEventListener('online', () => { quietCheck(); sayBye(); }); setTimeout(quietCheck, 2500);
    if ('serviceWorker' in navigator) { navigator.serviceWorker.addEventListener('controllerchange', quietCheck); navigator.serviceWorker.register('/sw.js').catch(() => {}); }
    window.__CT = { APP, st, view: () => view, go };
  };
})();
