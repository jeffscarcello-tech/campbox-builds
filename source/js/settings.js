/* CampTally organizer app: settings as a short menu, the club, the coach's name and look, backup and restore. The look maker is
   adapted from CrankPulse js/profile.js (read only original). */
(function () {
  'use strict';
  const U = CT.u, { $, $$, F, sheet, closeSheet, toast, save, busy, api, msg, org, ask, download } = CT.ui, st = CT.ui.st, A = () => CT.app;
  const COLS = [['Blue', '#1d5fbf'], ['Navy', '#1b2a52'], ['Teal', '#0a6a80'], ['Green', '#1f7a3d'], ['Purple', '#5a2a82'], ['Pink', '#c2255c'], ['Red', '#c62828'], ['Orange', '#d9580d'], ['Gold', '#e0a100'], ['Black', '#1c1c1c']];
  const CLUB = { name: 'clName', color: 'clCol', logo: 'clLogo', payTo: 'clPay', reply: 'clReply' };
  function clubForm(c, first) {
    return F.text('clName', 'Club or team name', c.name, { max: 60, ph: 'Riverside Volleyball Club', caps: 'words' }) + '<span class="fl" id="clColL">Colour</span><div class="cols" role="radiogroup" id="clCol" aria-labelledby="clColL">' + COLS.map(x => '<button type="button" role="radio" data-col="' + x[1] + '" style="background:' + x[1] + '" aria-label="' + x[0] + '" aria-checked="' + (x[1] === c.color) + '"></button>').join('') + '<label>Other <input type="color" id="clOther" aria-label="Pick another colour" value="' + U.esc(c.color) + '"></label></div>' +
      '<span class="fl">Logo <small>(optional)</small></span><div class="lg"><span id="clPic">' + pic(c.logo) + '</span><div style="flex:1;min-width:0"><button type="button" class="btn" id="clChoose">Choose a picture</button></div></div><input type="file" id="clFile" accept="image/png,image/jpeg,image/webp" hidden data-nokeep="1"><p class="fe" id="clLogoE" role="alert"></p>' +
      F.text('clPay', 'Send e-transfers to <small>(optional)</small>', c.payTo, { type: 'email', mode: 'email', caps: 'off', ph: 'pay@example.com', hint: 'Parents see this after they sign up.' }) + (first ? '' : F.text('clReply', 'Replies from parents go to <small>(optional)</small>', c.reply, { type: 'email', mode: 'email', caps: 'off', ph: 'coach@example.com', hint: 'Without one, replies go to the email you sign in with.' }));
  }
  const pic = l => (l ? '<img src="' + U.esc(l) + '" alt="Your logo">' : '<span class="no">No logo</span>');
  /* makes the form work and returns a function that reads it. The picture is made small on the phone before it is sent */
  function bindClub(root, c) {
    let color = c.color, logo; const mark = () => $$('[data-col]', root).forEach(b => b.setAttribute('aria-checked', String(b.dataset.col === color)));
    $$('[data-col]', root).forEach(b => { b.onclick = () => { color = b.dataset.col; $('#clOther').value = color; mark(); }; }); $('#clOther').oninput = e => { color = e.target.value; mark(); };
    $('#clChoose').onclick = () => $('#clFile').click();
    $('#clFile').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { logo = await shrink(f); $('#clPic').innerHTML = pic(logo); $('#clLogoE').textContent = ''; } catch (x) { $('#clLogoE').textContent = 'That picture could not be opened. Try a PNG or JPG.'; } };
    return () => { const v = { name: F.val('clName'), color, payTo: F.val('clPay') }; if ($('#clReply')) v.reply = F.val('clReply'); if (logo !== undefined) v.logo = logo; return v; };
  }
  function shrink(file) {
    return new Promise((ok, no) => { const i = new Image(), u = URL.createObjectURL(file); i.onerror = no; i.onload = () => { try { for (const s of [320, 240, 160]) { const k = Math.min(1, s / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(i.naturalWidth * k)); c.height = Math.max(1, Math.round(i.naturalHeight * k)); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); const d = c.toDataURL('image/png'); if (d.length < 140000) return ok(d); } no(); } finally { URL.revokeObjectURL(u); } }; i.src = u; });
  }
  function clubSheet() {
    const o = org(); sheet('<h3>Your club</h3><p class="dim">Parents see the name, logo and colour on your sign-up pages.</p>' + clubForm(o) + '<div class="row"><button class="btn" data-close>Cancel</button><button class="btn pri" id="clGo">Save</button></div>' + (o.logo ? '<button class="btn bad" id="clNoLogo">Take the logo off</button>' : ''));
    const read = bindClub($('#sheetBody'), o), send = (b, v) => busy(b, async () => { const r = await api('PUT', 'club', v); if (r.error === 'check') return F.errs(r.fields, CLUB); if (!r.org) return toast(msg(r)); Object.assign(org(), r.org); save(); closeSheet(); A().render(); toast('Club saved'); });
    $('#clGo').onclick = () => send($('#clGo'), read()); if ($('#clNoLogo')) $('#clNoLogo').onclick = () => send($('#clNoLogo'), { logo: null });
  }

  /* ---------- the coach's own name and cartoon look ---------- */
  function you() {
    const u = st().user; sheet('<h3>You</h3><div class="avpv" style="position:static;border:0">' + (u.look ? CT.avatar.full(u.look, 130) : CT.avatar.av(u.name || u.email, '#ffc83d', null).replace('class="av"', 'class="av" id="yLet"')) + '</div>' + F.text('yName', 'Your name', u.name, { max: 40, ph: 'Coach Sam', ac: 'given-name', caps: 'words' }) + '<p class="dim small">Signed in as ' + U.esc(u.email) + '</p><button class="btn" id="yLook">' + (u.look ? 'Change your look' : 'Make a cartoon look') + '</button><div class="row"><button class="btn" data-close>Cancel</button><button class="btn pri" id="ySave">Save</button></div>');
    $('#yLook').onclick = () => lookSheet($('#yName').value); $('#ySave').onclick = () => busy($('#ySave'), () => saveYou(F.val('yName'), u.look, 'Saved'));
  }
  async function saveYou(name, look, m) { const r = await api('POST', '/api/me/profile', { name, look }); if (!r.ok) return toast(msg(r)); st().user = r.user; save(); closeSheet(); A().render(); toast(m); }
  function lookSheet(name) {
    let l = CT.avatar.fix(st().user.look || CT.avatar.def()); const L = CT.avatar.lists;
    sheet('<h3>Your look</h3><div class="avpv" id="avPv"></div><div class="row"><button class="btn" id="avRnd">Random</button><button class="btn" id="avNone">Just my letter</button></div><div id="avOpts"></div><div class="row"><button class="btn" data-close>Cancel</button><button class="btn pri" id="avOk">Save</button></div>');
    const paint = () => {
      const mod = (k, v) => Object.assign({}, l, { [k]: v }), sw = (k, a) => '<div class="sw">' + a.map((c, i) => '<button class="' + (l[k] === i ? 'on' : '') + '" style="background:' + c[1] + '" data-k="' + k + '" data-v="' + i + '" aria-pressed="' + (l[k] === i) + '" aria-label="' + U.esc(c[0]) + '"></button>').join('') + '</div>';
      const th = (k, a) => '<div class="th">' + a.map(c => '<button class="' + (l[k] === c[0] ? 'on' : '') + '" data-k="' + k + '" data-s="' + c[0] + '" aria-pressed="' + (l[k] === c[0]) + '">' + CT.avatar.bust(k === 'hairStyle' ? Object.assign(mod(k, c[0]), { acc: 'none' }) : mod(k, c[0]), 48) + '<span>' + U.esc(c[1]) + '</span></button>').join('') + '</div>', tx = (k, a) => '<div class="tx">' + a.map(c => '<button class="' + (l[k] === c[0] ? 'on' : '') + '" data-k="' + k + '" data-s="' + c[0] + '" aria-pressed="' + (l[k] === c[0]) + '">' + U.esc(c[1]) + '</button>').join('') + '</div>', h = t => '<span class="fl">' + t + '</span>';
      $('#avPv').innerHTML = CT.avatar.full(l, 130);
      $('#avOpts').innerHTML = h('Body') + tx('body', L.BODIES) + h('Skin') + sw('skin', L.SKIN) + h('Hair') + th('hairStyle', l.body === 'boy' ? L.HAIR_STYLES : L.HAIR_STYLES.filter(x => L.BOY_ONLY.indexOf(x[0]) < 0)) + sw('hairColor', L.HAIRC) + h('Eyes') + sw('eyes', L.EYEC) + h('Glasses') + th('glasses', L.GLASS_STYLES) + h('Hats and extras') + th('acc', L.ACC_STYLES) + (l.acc === 'none' ? '' : sw('accColor', L.TOPC)) + h('Top') + tx('top', L.TOP_STYLES) + sw('topColor', L.TOPC) + h('Bottoms') + tx('bottom', L.BOTTOM_STYLES) + sw('pants', L.PANTC) + h('Freckles') + '<div class="tx">' + [['no', 'No'], ['yes', 'Yes']].map(c => '<button class="' + (l.freckles === (c[0] === 'yes') ? 'on' : '') + '" data-k="freckles" data-s="' + c[0] + '">' + c[1] + '</button>').join('') + '</div>';
      $$('#avOpts [data-k]').forEach(b => { b.onclick = () => { const k = b.dataset.k; l = CT.avatar.fix(mod(k, k === 'freckles' ? b.dataset.s === 'yes' : b.dataset.v != null ? +b.dataset.v : b.dataset.s)); paint(); }; });
    };
    paint(); $('#avRnd').onclick = () => { l = CT.avatar.random(); paint(); }; $('#avNone').onclick = () => busy($('#avNone'), () => saveYou(name, null, 'Your letter is back')); $('#avOk').onclick = () => busy($('#avOk'), () => saveYou(name, l, 'Look saved'));
  }

  /* ---------- backup and restore ---------- */
  const doBackup = b => busy(b, async () => {
    const r = await api('GET', 'backup'); if (r.app !== 'camptally') return toast(msg(r)); delete r._status; const n = r.camps.reduce((t, c) => t + c.kids.length, 0), text = JSON.stringify(r);
    sheet('<h3>Your backup is ready</h3><p>' + U.plural(r.camps.length, 'camp') + ' and ' + U.plural(n, 'child', 'children') + '. Health notes are left out on purpose.</p><div class="note">The file holds families\' names, phone numbers and signed waivers. Keep it somewhere private.</div><div class="row"><button class="btn" data-close>Cancel</button><button class="btn pri" id="bkSave">Save the file</button></div>');
    $('#bkSave').onclick = async () => { if (await download('camptally-backup-' + U.today() + '.json', text, 'application/json')) { closeSheet(); toast('Backup saved'); } };
  });
  async function readFile(f) {
    let b; try { b = JSON.parse(await f.text()); } catch (e) {} if (!b || b.app !== 'camptally' || !Array.isArray(b.camps)) return toast('That is not a CampTally backup file.', 4000);
    ask('Restore this backup?', 'It adds ' + U.plural(b.camps.length, 'camp') + ' as new drafts beside the ones you have. Nothing is replaced. Parents\' old private links won\'t open the copies, and there are no health notes.', 'Restore', btn => busy(btn, async () => { const r = await api('POST', 'restore', b); if (!r.ok) return toast({ not_a_backup: 'That file is damaged, so nothing was restored.', too_big: 'That file is too big to restore.' }[r.error] || msg(r), 5000); closeSheet(); CT.people.forget(); await CT.camps.reload(); toast('Restored ' + U.plural(r.camps, 'camp') + ' and ' + U.plural(r.people, 'child', 'children'), 4000); }));
  }

  /* ---------- helpers: each has their own sign-in, and only what is switched on ---------- */
  const PERM = [['checkin', 'Camp day', 'Check in, sign out, parents\' phone numbers'], ['health', 'Health notes', 'Every time they are opened is recorded'], ['pay', 'Payments', 'See who owes and mark them paid']];
  const permSw = (p, pre) => PERM.map(x => F.sw(pre + x[0], x[1], p[x[0]], x[2])).join(''), readPerm = pre => Object.fromEntries(PERM.map(x => [x[0], F.on(pre + x[0])])), can = p => PERM.filter(x => p[x[0]]).map(x => x[1].toLowerCase()).join(', ');
  const teamSheet = b => busy(b, async () => { const r = await api('GET', 'team'); if (!r.team) return toast(msg(r)); drawTeam(r.team); });
  function drawTeam(l) {
    const h = l.filter(m => m.role !== 'owner'); sheet('<h3>Helpers</h3><p>Helpers sign in with their own email and see only what you switch on. Everyone can see the camps and the names of who is signed up. Only you can change camps, email parents or take kids out.</p>' + (h.length ? '<div class="list">' + h.map(m => '<button class="item go" data-m="' + m.id + '"><span class="l"><b>' + U.esc(m.name || m.email) + '</b><small>' + (m.name ? U.esc(m.email) + '<br>' : '') + (U.esc(can(m.perms)) || 'the list only') + (m.pending ? ', hasn\'t said yes yet' : '') + '</small></span></button>').join('') + '</div>' : '<div class="note">No helpers yet. For example, the coach at the door gets Camp day, and nothing else.</div>') + '<p></p><button class="btn pri" id="tmAdd">Add a helper</button>');
    $('#tmAdd').onclick = addHelper; $$('[data-m]').forEach(b => { b.onclick = () => oneHelper(h.find(m => m.id === b.dataset.m)); });
  }
  const invited = (m, e) => (m === 'sent' || m === 'wait' ? 'We emailed ' + e + ' how to start' : 'Asked. The email didn\'t go, so tell them to open ' + location.host + ' and sign in with ' + e);
  function addHelper() {
    sheet('<h3>Add a helper</h3>' + F.text('haMail', 'Their email', '', { type: 'email', mode: 'email', caps: 'off', max: 200, ph: 'helper@example.com', hint: 'They get an email, sign in and say yes. No password.' }) + '<span class="fl">What they can do</span>' + permSw({ checkin: true }, 'ha_') + '<div class="row"><button class="btn" id="haBack">Back</button><button class="btn pri" id="haGo">Add</button></div>');
    $('#haBack').onclick = e => teamSheet(e.currentTarget); $('#haGo').onclick = e => busy(e.currentTarget, async () => { const email = F.val('haMail'), r = await api('POST', 'team', { email, perms: readPerm('ha_') }); if (r.error === 'check') return F.errs(r.fields, { email: 'haMail' }); if (!r.team) return toast(msg(r)); drawTeam(r.team); toast(invited(r.mail, email), 6000); });
  }
  function oneHelper(m) {
    const at = (m.pending ? 'invites/' : 'team/') + m.id; sheet('<h3>' + U.esc(m.name || m.email) + '</h3>' + (m.name ? '<p class="dim">' + U.esc(m.email) + '</p>' : m.pending ? '<p>They haven\'t said yes yet, so they can\'t see anything.</p>' : '') + permSw(m.perms, 'hp_') + '<div class="row"><button class="btn" id="thBack">Back</button><button class="btn pri" id="hpGo">Save</button></div><p></p>' + (m.pending ? '<button class="btn" id="hpInv">Send the email again</button>' : '') + '<button class="btn bad" id="hpDel">' + (m.pending ? 'Take back the invitation' : 'Remove this helper') + '</button>');
    $('#thBack').onclick = e => teamSheet(e.currentTarget); $('#hpGo').onclick = e => busy(e.currentTarget, async () => { const r = await api('PUT', at, { perms: readPerm('hp_') }); if (!r.team) return toast(msg(r)); drawTeam(r.team); toast('Saved'); });
    if ($('#hpInv')) $('#hpInv').onclick = e => busy(e.currentTarget, async () => { const r = await api('POST', at + '/again', {}); toast(r.ok ? invited(r.mail, m.email).replace(/^Asked\. /, '') : msg(r), 6000); });
    $('#hpDel').onclick = () => ask(m.pending ? 'Take back the invitation?' : 'Remove ' + (m.name || m.email) + '?', m.pending ? U.esc(m.email) + ' can\'t say yes to it any more.' : 'They can\'t open your club any more, on any phone. What they checked in or marked paid stays.', m.pending ? 'Take it back' : 'Remove', b => busy(b, async () => { const r = await api('DELETE', at); if (!r.team && r.error !== 'not_found') return toast(msg(r)); await teamSheet(document.createElement('button')); toast(m.pending ? 'Invitation taken back' : 'Helper removed'); }), true);
  }
  /* ---------- the trial: the site owner's list of coaches. Nothing is emailed from here: the owner sends the link ---------- */
  const SITE = '/api/site/coaches', coachSheet = b => busy(b, async () => { const r = await api('GET', SITE); if (!r.coaches) return toast(msg(r)); drawCoaches(r.coaches); });
  function drawCoaches(l) {
    sheet('<h3>Coaches</h3><p>During the trial, only you and the coaches on this list can start a club. Their helpers and parents don\'t need to be here.</p>' + (l.length ? '<div class="list">' + l.map((c, i) => '<button class="item go" data-co="' + i + '"><span class="l"><b>' + U.esc(c.email) + '</b><small>' + (c.joined ? 'Has an account' : 'Hasn\'t signed in yet') + '</small></span></button>').join('') + '</div>' : '<div class="note">No coaches yet. Add one by email, then send them the link.</div>') + '<p></p><button class="btn pri" id="coAdd">Add a coach</button>');
    $('#coAdd').onclick = addCoach; $$('[data-co]').forEach(b => { b.onclick = () => oneCoach(l[+b.dataset.co]); });
  }
  function addCoach() {
    sheet('<h3>Add a coach</h3>' + F.text('coMail', 'Their email', '', { type: 'email', mode: 'email', caps: 'off', max: 200, ph: 'coach@example.com', hint: 'The one they will sign in with. We don\'t email them.' }) + '<div class="row"><button class="btn" id="caBack">Back</button><button class="btn pri" id="caGo">Add</button></div>');
    $('#caBack').onclick = e => coachSheet(e.currentTarget); $('#caGo').onclick = e => busy(e.currentTarget, async () => { const email = F.val('coMail').trim().toLowerCase(), r = await api('POST', SITE, { email }); if (r.error === 'check') return F.errs(r.fields, { email: 'coMail' }); if (!r.coaches) return toast(msg(r)); oneCoach(r.coaches.find(c => c.email === email)); toast('Added'); });
  }
  function oneCoach(c) {
    sheet('<h3>' + U.esc(c.email) + '</h3><p>' + (c.joined ? 'They have an account.' : 'They can sign in now. Send them the link so they know where to go.') + '</p><button class="btn pri" id="coSend">Send them the link</button><div class="row"><button class="btn" id="coBack">Back</button><button class="btn bad" id="coDel">Take off the list</button></div>');
    $('#coBack').onclick = e => coachSheet(e.currentTarget);
    $('#coSend').onclick = async () => { const text = 'You can try CampTally for your camp sign-ups. Open the link and sign in with ' + c.email + '.', url = location.origin; if (navigator.share) return navigator.share({ title: 'CampTally', text, url }).catch(() => {}); toast(await U.copy(text + ' ' + url) ? 'Copied. Paste it into a message.' : 'Could not copy. The address is ' + url, 4000); };
    $('#coDel').onclick = () => ask('Take ' + c.email + ' off?', c.joined ? 'They keep their account and any club they have. They can\'t start another one.' : 'They can\'t make an account any more, unless a club asks them to help.', 'Take off', b => busy(b, async () => { const r = await api('POST', SITE + '/remove', { email: c.email }); if (!r.coaches) return toast(msg(r)); drawCoaches(r.coaches); toast('Taken off the list'); }), true);
  }
  function newClub() {
    sheet('<h3>Start your own club</h3><p class="dim">You stay a helper where you are. Switch between them in Settings.</p>' + clubForm({ name: '', color: '#1d5fbf', logo: null, payTo: '' }, true) + '<div class="row"><button class="btn" data-close>Cancel</button><button class="btn pri" id="ncGo">Start</button></div>'); const read = bindClub($('#sheetBody'), { logo: null, color: '#1d5fbf' });
    $('#ncGo').onclick = e => busy(e.currentTarget, async () => { const r = await api('POST', '/api/orgs', read()); if (r.error === 'check') return F.errs(r.fields, CLUB); if (!r.ok) return toast(msg(r)); const s = st(); s.orgs.push(r.org); s.org = r.org.id; A().clubChanged(); save(); closeSheet(); A().go('camps'); });
  }

  const leaveClub = () => { const o = org(); ask('Leave ' + o.name + '?', 'You stop seeing its camps and families, on all your phones.' + (CT.day.unsent() ? ' <b>Camp day changes that aren\'t sent yet are lost.</b>' : '') + ' To come back, the organizer has to ask you again.', 'Leave', b => busy(b, async () => { const r = await api('POST', '/api/me/leave', { org: o.id }); if (!r.ok && r.error !== 'not_found') return toast(msg(r)); closeSheet(); if (r.ok) A().setClubs(r); else await A().refreshMe(true); A().go('camps'); toast('You left ' + o.name, 3500); }), true); };
  const it = (id, t, small, r) => '<button class="item go" id="' + id + '"><span class="l"><b>' + t + '</b><small>' + small + '</small></span>' + (r ? '<span class="r">' + r + '</span>' : '') + '</button>';
  function html() {
    const s = st(), o = org(), own = o.role === 'owner';
    return (CT.ui.oldIcon() ? '<div class="card" id="oldIcon"><h2>Is the top blurry?</h2><p>This Home Screen icon was added with an older version. To fix it:</p><ol class="steps"><li>Take the CampTally icon off your Home Screen.</li><li>Open CampTally in Safari and reload the page.</li><li><span>Tap Share, then <b>Add to Home Screen</b>.</span></li></ol><p class="dim">You sign in again with a new code. Your camps are safe on the server.</p></div>' : '') +
      '<div class="card"><h2>' + U.esc(o.name) + '</h2><div class="list">' + (own ? it('sClub', 'Your club', 'Name, colour, logo, e-transfer address') + it('sTeam', 'Helpers', 'Who can check kids in, see notes or mark payments') : '') + it('sYou', 'You', U.esc(s.user.name || s.user.email)) + (s.orgs.length > 1 ? it('sSwitch', 'Switch club', 'You are in ' + s.orgs.length) : '') + (s.orgs.some(x => x.role === 'owner') || !s.start ? '' : it('sNew', 'Start your own club', 'Run your own camps too')) + (own ? '' : it('sLeave', 'Leave this club', 'Stop helping here')) + '</div></div>' +
      (s.boss ? '<div class="card"><h2>Trial</h2><div class="list">' + it('sCoach', 'Coaches', 'Who can start a club. Only you see this') + '</div></div>' : '') +
      '<div class="card"><h2>Look</h2>' + F.seg('sTheme', 'Colours', [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], s.theme) + F.seg('sText', 'Text size', [['', 'Normal'], ['l', 'Large'], ['xl', 'Largest']], s.text) + '</div>' +
      (own ? '<div class="card"><h2>Backup</h2><div class="list">' + it('sBk', 'Save a backup', 'All your camps and sign-ups in one file, without health notes') + it('sRs', 'Restore a backup', 'Adds copies. Never replaces anything') + '</div><input type="file" id="sFile" accept=".json,application/json" hidden></div>' : '') +
      '<div class="card"><h2>App</h2><div class="list">' + it('sHelp', 'Help', 'Short answers. Works with no signal') + '<button class="item go" id="sUpd"><span class="l"><b>Check for updates</b><small id="updSmall">Version ' + A().APP.label + ' (' + A().APP.build + ')</small></span></button>' + it('sRep', 'Report a problem', 'Your version and phone type are added for you') + '<a class="item go" id="sPriv" href="/privacy" target="_blank" rel="noopener"><span class="l"><b>Privacy</b><small>What is kept, who sees it, when it goes</small></span></a>' + it('sPk', 'Sign in with ' + CT.passkey.NAME, 'Instead of an emailed code') + it('sOut', 'Sign out', U.esc(s.user.email)) + '</div></div>';
  }
  function mount(m) {
    CT.ui.wireForm(m); const on = (id, f) => { const b = $('#' + id); if (b) b.onclick = () => f(b); };
    on('sClub', clubSheet); on('sYou', you); on('sTeam', b => teamSheet(b)); on('sCoach', b => coachSheet(b)); on('sNew', newClub); on('sLeave', leaveClub); on('sBk', doBackup); on('sRs', () => $('#sFile').click()); on('sHelp', () => CT.help.open('settings')); on('sUpd', A().checkButton); on('sRep', A().reportSheet); on('sPk', CT.passkey.manage);
    if ($('#sFile')) $('#sFile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) readFile(f); };
    $('#sTheme').addEventListener('change', () => { st().theme = F.val('sTheme'); save(); CT.ui.applyTheme(); }); $('#sText').addEventListener('change', () => { st().text = F.val('sText'); save(); CT.ui.applyTheme(); });
    on('sSwitch', () => { sheet('<h3>Switch club</h3><div class="list">' + st().orgs.map(o => '<button class="item" data-o="' + o.id + '"><span class="l"><b>' + U.esc(o.name) + '</b><small>' + (o.role === 'owner' ? 'Organizer' : 'Helper') + '</small></span><span class="r">' + (o.id === org().id ? '✓' : '') + '</span></button>').join('') + '</div>'); $$('[data-o]').forEach(b => { b.onclick = () => { const s = st(); s.org = b.dataset.o; A().clubChanged(); save(); closeSheet(); A().go('camps'); }; }); });
    on('sOut', () => { sheet('<h3>Sign out?</h3><p>Your camps stay safe. To get back in, use an emailed code, or ' + CT.passkey.NAME + ' if it is on.</p><p>Lost a phone? Sign out on all phones. That also turns ' + CT.passkey.NAME + ' off, until you turn it on again.</p>' + (CT.day.unsent() ? '<div class="note"><b>' + U.plural(CT.day.unsent(), 'camp day change') + ' not sent yet.</b> Signing out now loses ' + (CT.day.unsent() === 1 ? 'it' : 'them') + '. Wait until you have signal.</div>' : '') + '<button class="btn pri" id="soOne">Sign out here</button><button class="btn" id="soAll">Sign out on all phones</button><button class="btn" data-close>Cancel</button>'); const out = all => { A().leave(all); toast(navigator.onLine || !all ? 'Signed out' : 'Signed out here. Your other phones follow when this one has signal.', all ? 5000 : 2600); }; $('#soOne').onclick = () => out(false); $('#soAll').onclick = () => out(true); });
  }
  CT.settings = { html, mount, clubForm, bindClub, CLUB, you, readFile };
})();
