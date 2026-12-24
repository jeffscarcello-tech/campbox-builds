/* CampTally organizer app: camp day. Check in, sign out and who to call, with or without signal. The day's list is saved on this phone
   only until the day is over. Every tap is saved here first and sent when there is signal; the server keeps the newest tap for each child. */
(function () {
  'use strict';
  const U = CT.u, { $, $$, F, sheet, closeSheet, toast, busy, api, org } = CT.ui, st = CT.ui.st, A = () => CT.app, KEY = 'ct_day', DAY = 86400000;
  const plus = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
  /* lists: what the server sent for one camp and day, with its marks. ops: taps not yet sent. uid: whose they are */
  let D = { v: 1, uid: null, lists: {}, ops: [] }; try { const x = JSON.parse(localStorage.getItem(KEY)); if (x && x.v === 1 && x.lists && Array.isArray(x.ops)) D = x; } catch (e) {}
  let camp = null, show = 'come', q = '', grp = '', last = null, off = false, why = null, sending = false, more = false, full = false;
  const uid = () => (st().user || {}).id || null, id = (c, d) => org().id + '|' + c + '|' + d, can = () => !!(org() && org().perms.checkin);
  function save() { try { if (Object.keys(D.lists).length || D.ops.length) localStorage.setItem(KEY, JSON.stringify(D)); else localStorage.removeItem(KEY); full = false; } catch (e) { if (!full) toast('This phone is out of space, so taps can\'t be saved without signal.', 6000); full = true; } }
  /* the day is over: its names, numbers and notes go. Taps that were never sent stay until they are (the server takes them for 14 days) */
  function tidy() { const t = U.today(), had = JSON.stringify([Object.keys(D.lists), D.ops.length]); if (!st().token) D.lists = {}; else if (D.uid !== uid()) D = { v: 1, uid: uid(), lists: {}, ops: [] }; for (const k in D.lists) if (D.lists[k].day < t) delete D.lists[k]; D.ops = D.ops.filter(o => o.day >= plus(t, -14)); if (JSON.stringify([Object.keys(D.lists), D.ops.length]) === had) return false; save(); return true; }
  /* health notes this person may no longer see */
  function noNotes(o) { let n = 0; for (const k in D.lists) if (k.startsWith(o + '|')) D.lists[k].kids.forEach(x => { if (x.notes) { delete x.notes; n++; } }); if (n) save(); }

  const on = d => (st().camps || []).filter(c => c.start <= d && c.end >= d && !c.wiped && c.status !== 'cancelled').sort((a, b) => b.in - a.in);
  const today = () => on(U.today()), pick = () => { const l = today(); if (!l.some(c => c.id === camp)) camp = l.length ? l[0].id : null; return camp; };
  const list = () => (pick() ? D.lists[id(camp, U.today())] || null : null);
  /* how a child stands: what the server said, with this phone's unsent taps on top */
  function mark(l, k) { const m = Object.assign({ i: 0, o: 0, who: '', iu: '', ou: '' }, l.marks.find(x => x.k === k)); for (const o of D.ops) if (o.k === k && o.day === l.day && o.camp === l.camp.id) { m[o.f] = o.v; m[o.f + 'u'] = ''; if (o.f === 'o') m.who = o.who || ''; } return m; }
  const state = m => (m.o ? 'gone' : m.i ? 'here' : 'come'), clock = ms => { const d = new Date(ms); return U.time(String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')); };
  const unsent = () => D.ops.length;

  /* ---------- the server ---------- */
  function lost(o, c) { for (const k in D.lists) if (k.startsWith(o + '|' + (c || ''))) delete D.lists[k]; D.ops = D.ops.filter(x => x.org !== o || (c && x.camp !== c)); save(); }
  async function fetchDay(c, day) {
    const o = org().id; try { const r = await api('GET', 'camps/' + c + '/day?day=' + day); off = false;
      if (r.kids) { const l = { camp: r.camp, groups: r.groups, kids: r.kids, marks: r.marks, list: r.list, day, at: Date.now() }; D.uid = uid(); D.lists[o + '|' + c + '|' + day] = l; why = null; save(); return l; }
      if (r.error === 'not_a_camp_day') { why = 'none'; return null; } if (r.error === 'not_found' || r.error === 'not_allowed') { lost(o, c); why = 'no'; return null; } why = 'busy'; return null;
    } catch (e) { if (!st().token || e.message === 'changed') return null; off = true; why = 'off'; return null; }
  }
  /* sends what is waiting, camp by camp, and brings back what the other phones did */
  async function sync(quiet) {
    if (sending) { more = true; return; } if (!st().token || !org()) return; tidy(); const mine = D.ops.slice(), cs = [...new Set(mine.map(o => o.org + '|' + o.camp))], l = can() ? list() : null, now = l && org().id + '|' + camp; if (l && !cs.includes(now)) cs.push(now); if (!cs.length) return; sending = true; more = false; let again = false;
    try {
      for (const key of cs) {
        const [o, c] = key.split('|'), ops = mine.filter(x => x.org === o && x.camp === c), day = l && key === now ? l.day : ops[ops.length - 1].day, r = await api('POST', '/api/o/' + o + '/camps/' + c + '/day', { day, now: Date.now(), ops: ops.map(x => ({ k: x.k, f: x.f, v: x.v, who: x.who, at: x.at, day: x.day })) }); off = false;
        if (r.error === 'not_found' || r.error === 'not_allowed') { lost(o, c); if (A().view() === 'day') toast(ops.length ? 'You can\'t run this camp any more, so your last taps weren\'t saved.' : 'You can\'t run this camp any more.', 5000); why = 'no'; continue; }
        if (!r.ok) { why = 'busy'; continue; } D.ops = D.ops.filter(x => !ops.includes(x)); const k = D.lists[o + '|' + c + '|' + day]; if (k) { k.marks = r.marks; k.at = Date.now(); if (r.health === false) noNotes(o); if (k.list !== r.list || (r.health && k.kids.some(z => z.health && !z.notes))) again = key === now; }
      } save();
    } catch (e) { if (st().token && e.message !== 'changed') off = true; } finally { sending = false; }
    if (again) await fetchDay(camp, U.today()); if (st().token) draw(); if (more || (!off && D.ops.some(o => !mine.includes(o)))) { more = false; await sync(true); }
  }
  let clk = 0;   // each tap is later than the one before it, even when the phone's clock is set back
  function tap(k, f, v, who) { const l = list(); clk = Math.max(Date.now(), clk + 1); D.ops = D.ops.filter(o => sending || !(o.k === k && o.f === f && o.day === l.day && o.camp === camp)); D.ops.push({ org: org().id, camp, day: l.day, k, f, v: v ? clk : 0, who: who || '', at: clk }); D.uid = uid(); save(); }
  const kid = k => list().kids.find(x => x.id === k), name = k => k.first + ' ' + k.last;
  function checkIn(ids) { ids.forEach(k => { tap(k, 'i', 1); if (mark(list(), k).o) tap(k, 'o', 0); }); last = { ids, f: 'i' }; draw(); sync(); }
  function signOut(ids, who) { ids.forEach(k => tap(k, 'o', 1, who)); last = { ids, f: 'o', who }; draw(); sync(); }
  function undo(ids, f) { ids.forEach(k => tap(k, f, 0)); last = null; draw(); sync(); }

  /* ---------- the screen ---------- */
  const words = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean), gname = (l, g) => (l.groups.find(x => x.id === g) || { name: '' }).name, digits = t => String(t).replace(/[^\d+]/g, '');
  function status() { const n = unsent(); return n ? '<b>' + U.plural(n, 'change') + ' saved on this phone.</b> ' + (off ? 'Sent when there is signal.' : 'Sending…') : off ? 'No signal. Keep going, every tap is saved.' : 'Up to date'; }
  function head(l) {
    const n = { come: 0, here: 0, gone: 0 }; l.kids.forEach(k => { if (!grp || k.group === grp) n[state(mark(l, k.id))]++; });
    return '<div class="ch"><h2>' + U.esc(l.camp.name) + '</h2></div><p class="dim" id="dyS" role="status">' + U.day(l.day) + '. ' + status() + '</p><div class="seg cnt" role="group" aria-label="Show">' + [['come', 'To come'], ['here', 'Here'], ['gone', 'Gone home']].map(t => '<button data-day="' + t[0] + '" aria-pressed="' + (show === t[0]) + '"><b>' + n[t[0]] + '</b><span>' + t[1] + '</span></button>').join('') + '</div>';
  }
  function rows(l) {
    const w = words(q), hit = k => (!grp || k.group === grp) && w.every(x => words([k.first, k.last, k.parent.name].join(' ')).some(y => y.startsWith(x)));
    /* a search looks through everyone, so nobody seems to be missing */
    const a = l.kids.filter(k => hit(k) && (w.length || state(mark(l, k.id)) === show || (last && last.ids[0] === k.id))), none = w.length ? 'Nobody matches. Try part of a name.' : { come: l.kids.length ? 'Everyone has been checked in.' : 'Nobody is signed up for today.', here: 'Nobody is here right now.', gone: 'Nobody has been signed out yet.' }[show];
    return a.map(k => { const m = mark(l, k.id), s = state(m), hot = last && last.ids[0] === k.id, small = [l.groups.length > 1 && U.esc(gname(l, k.group)), k.health && '<b class="owe">health notes</b>', s === 'here' && 'in at ' + clock(m.i), s === 'gone' && 'out at ' + clock(m.o) + (m.who ? ' with ' + U.esc(m.who) : '')].filter(Boolean).join(', ');
      return '<div class="item pr"><button class="who" data-k="' + k.id + '"><span class="l"><b>' + U.esc(name(k)) + '</b><small>' + small + '</small></span></button>' + (s === 'come' ? '<button class="pay go1" data-in="' + k.id + '" aria-label="Check in ' + U.esc(name(k)) + '">Check in</button>' : s === 'here' ? '<button class="pay" data-out="' + k.id + '" aria-label="Sign out ' + U.esc(name(k)) + '">Sign out</button>' : '') + '</div>' +
        (hot ? '<div class="just"><p>' + U.esc(U.and(last.ids.map(z => kid(z) ? kid(z).first : ''))) + (last.f === 'i' ? ' checked in at ' : ' signed out at ') + clock(m[last.f] || Date.now()) + '.</p><button class="btn" id="dyUndo">Undo</button></div>' : ''); }).join('') || '<div class="item"><span class="l dim">' + none + '</span></div>';
  }
  /* the evening before, for a gym with no signal */
  function next() {
    const t = plus(U.today(), 1), l = on(t).filter(x => x.in); if (!l.length || !can()) return ''; const c = l.find(x => x.id === camp) || l[0], s = D.lists[id(c.id, t)];
    return '<div class="card"><h2>Tomorrow</h2><p>' + (s ? '<b>Tomorrow\'s list is saved on this phone</b> (' + U.plural(s.kids.length, 'child', 'children') + '). It opens here in the morning, even with no signal.' : 'No signal at the gym? Save tomorrow\'s list for ' + U.esc(c.name) + ' now.') + '</p><button class="btn" id="dyNext" data-c="' + c.id + '">' + (s ? 'Save it again' : 'Save tomorrow\'s list') + '</button></div>';
  }
  /* nobody to check in because the camp isn't ready yet: say what is missing */
  function setup(x, l) {
    if (l ? l.kids.length : why !== 'none' && (x.groups || [0]).length) return ''; const n = U.esc(x.name);
    return !(x.groups || [0]).length ? '<b>' + n + ' has no groups yet,</b> so nobody can sign up. Add one on the camp\'s page.' : x.status === 'draft' ? '<b>Sign-up for ' + n + ' isn\'t open yet,</b> so there is nobody to check in.' : l ? '<b>Nobody is signed up for today.</b> ' + (x.status === 'open' ? 'Share the camp\'s link, or add a child yourself on the camp\'s page.' : 'Sign-up is closed. You can open it again on the camp\'s page.') : '';
  }
  function html() {
    tidy(); const cs = st().camps, t = today(), c = pick(), l = list();
    if (!cs) return '<div class="card"><p class="dim">Loading…</p></div>';
    if (!c) { const up = cs.filter(x => x.start > U.today() && x.status !== 'cancelled').sort((a, b) => (a.start < b.start ? -1 : 1))[0]; return '<div class="card"><div class="ch"><h2>No camp today</h2></div><p>' + (up ? U.esc(up.name) + ' starts ' + U.day(up.start) + '.' : 'On the days of a camp, its kids show here.') + ' You check them in with one tap, see who to call, and sign them out with who picked them up. It works with no signal.</p></div>' + next(); }
    const x = cs.find(y => y.id === c), many = l && l.kids.length > 6, todo = setup(x, l);
    return (t.length > 1 ? '<label class="fl" for="dyCamp" style="margin-top:0">Camp</label><select class="field" id="dyCamp" style="margin-bottom:12px">' + t.map(x => '<option value="' + x.id + '"' + (x.id === c ? ' selected' : '') + '>' + U.esc(x.name) + '</option>').join('') + '</select>' : '') +
      (todo ? '<div class="card"><div class="ch"><h2>' + U.esc(x.name) + '</h2></div><p>' + todo + '</p>' + (org().role === 'owner' ? '<button class="btn pri" id="dyOpen">Open the camp</button>' : '') + '</div>' : l ? '<div class="card" id="dyTop">' + head(l) + '</div><div class="card">' + (many ? '<input class="field" id="dyQ" type="search" placeholder="Search everyone" aria-label="Search everyone" autocomplete="off" value="' + U.esc(q) + '" style="margin-bottom:10px">' : '') + (l.groups.length > 1 ? '<select class="field" id="dyGrp" aria-label="Group" style="margin-bottom:14px"><option value="">All groups</option>' + l.groups.map(g => '<option value="' + g.id + '"' + (g.id === grp ? ' selected' : '') + '>' + U.esc(g.name) + '</option>').join('') + '</select>' : '') + '<div class="list' + (many || l.groups.length > 1 ? '' : ' up') + '" id="dyL">' + rows(l) + '</div></div>'
        : '<div class="card"><div class="ch"><h2>' + U.esc(CT.camps.name(c)) + '</h2></div><p>' + ({ none: 'No group has camp today.', off: 'No signal, and today\'s list isn\'t saved on this phone yet. It needs a connection once.', no: 'You can\'t open camp day for this camp.', busy: 'The list could not be read just now.' }[why] || 'Loading…') + '</p>' + (why && why !== 'none' ? '<button class="btn pri" id="dyTry">Try again</button>' : '') + '</div>') +
      next() + (l && !todo ? '<p class="dim small">Today\'s list' + (l.kids.some(k => k.notes) ? ', health notes included,' : '') + ' is kept on this phone until the end of the day, so it works with no signal.</p>' : '');
  }
  function draw() { if (A().view() !== 'day') return; const l = list(); if (!l || !$('#dyL') || $('#dyL').dataset.c !== camp + l.list) return A().render(); $('#dyTop').innerHTML = head(l); $('#dyL').innerHTML = rows(l); bind(); }
  function bind() {
    $$('[data-day]').forEach(b => { b.onclick = () => { show = b.dataset.day; last = null; draw(); $('[data-day="' + show + '"]').focus({ preventScroll: true }); }; });
    $$('[data-in]').forEach(b => { b.onclick = () => { checkIn([b.dataset.in]); seen(); }; }); $$('[data-out]').forEach(b => { b.onclick = () => outSheet(b.dataset.out); }); $$('[data-k]').forEach(b => { b.onclick = () => kidSheet(b.dataset.k); });
    if ($('#dyUndo')) $('#dyUndo').onclick = () => undo(last.ids, last.f);
  }
  const seen = () => { const j = $('.just'); if (j) j.scrollIntoView({ block: 'nearest' }); };
  function mount() {
    const l = list(); if ($('#dyL')) $('#dyL').dataset.c = camp + l.list; bind();
    if ($('#dyCamp')) $('#dyCamp').onchange = e => { camp = e.target.value; q = grp = ''; show = 'come'; last = null; why = null; A().render(true); wake(); };
    if ($('#dyQ')) $('#dyQ').oninput = e => { q = e.target.value; $('#dyL').innerHTML = rows(list()); bind(); }; if ($('#dyGrp')) $('#dyGrp').onchange = e => { grp = e.target.value; draw(); };
    if ($('#dyOpen')) $('#dyOpen').onclick = () => { CT.camps.show(camp); A().go('camps'); };
    if ($('#dyTry')) $('#dyTry').onclick = e => busy(e.currentTarget, wake); if ($('#dyNext')) $('#dyNext').onclick = e => { const c = e.currentTarget.dataset.c; busy(e.currentTarget, async () => { const w = why, x = await fetchDay(c, plus(U.today(), 1)), y = why; why = w; if (!x) return toast(y === 'none' ? 'No group has camp tomorrow.' : off ? 'No connection. Try again when you have signal.' : 'That could not be saved. Try again.', 4000); A().render(); toast('Tomorrow\'s list is saved on this phone', 3500); }); };
    if (!mount.l) { mount.l = 1; wake(); }
  }
  async function wake() { tidy(); if (!st().camps || !today().length || !(list() || { kids: [] }).kids.length) await CT.camps.reload().catch(() => {}); if (pick() && can()) { if (!list()) { if ((today().find(c => c.id === camp).groups || [0]).length) await fetchDay(camp, U.today()); if (A().view() === 'day') A().render(); if (unsent()) await sync(); } else await sync(); } else { if (unsent()) await sync(); if (A().view() === 'day') A().render(); } }

  /* ---------- one child ---------- */
  const call = (label, n) => '<a class="btn" href="tel:' + U.esc(digits(n)) + '">' + label + '</a>';
  function kidSheet(k) {
    const l = list(), x = kid(k), m = mark(l, k), s = state(m), n = x.notes, by = u => (u ? ' by ' + U.esc(u) : '');
    sheet('<h3>' + U.esc(name(x)) + '</h3><p class="dim">' + U.esc(gname(l, x.group)) + ', age ' + U.age(x.dob, l.day) + '</p>' + (x.health ? '<div class="note hn"><b>Health notes</b><br>' + (!n || !org().perms.health ? 'There are notes. Ask the organizer if you need to see them.' : n.bad ? 'These notes can\'t be opened. Ask the parent.' : [n.a && '<b>Allergies:</b> ' + U.esc(n.a), n.h && U.esc(n.h)].filter(Boolean).join('<br>').replace(/\n/g, '<br>')) + '</div>' : '') +
      (m.i || m.o ? '<p>' + (m.i ? 'Checked in at <b>' + clock(m.i) + '</b>' + by(m.iu) + '.' : '') + (m.o ? ' Signed out at <b>' + clock(m.o) + '</b>' + (m.who ? ' with <b>' + U.esc(m.who) + '</b>' : '') + by(m.ou) + '.' : '') + '</p>' : '') +
      (s === 'come' ? '<button class="btn pri" id="dkIn">Check in</button>' : s === 'here' ? '<div class="row"><button class="btn" id="dkNo">Undo check-in</button><button class="btn pri" id="dkOut">Sign out</button></div>' : '<button class="btn" id="dkBack">Undo sign-out</button>') +
      '<div class="sec"><h4>Parent</h4><p><b>' + U.esc(x.parent.name) + '</b><br>' + U.esc(x.parent.phone) + '</p><div class="row">' + call('Call', x.parent.phone) + '<a class="btn" href="sms:' + U.esc(digits(x.parent.phone)) + '">Text</a></div></div>' + (x.ec ? '<div class="sec"><h4>Emergency contact</h4><p><b>' + U.esc(x.ec.name) + '</b>' + (x.ec.rel ? ', ' + U.esc(x.ec.rel) : '') + '<br>' + U.esc(x.ec.phone) + '</p>' + call('Call emergency contact', x.ec.phone) + '</div>' : '') + (x.pickup ? '<div class="sec"><h4>May pick up</h4><p>' + U.esc(x.pickup) + '</p></div>' : '') + '<p></p><button class="btn" data-close>Done</button>');
    const go = (i, f) => { if ($(i)) $(i).onclick = f; }; go('#dkIn', () => { closeSheet(); checkIn([k]); }); go('#dkNo', () => { closeSheet(); undo([k], 'i'); }); go('#dkOut', () => outSheet(k)); go('#dkBack', () => { closeSheet(); undo([k], 'o'); });
  }
  function outSheet(k) {
    const l = list(), x = kid(k), sibs = l.kids.filter(y => y.id !== k && x.fam && y.fam === x.fam && state(mark(l, y.id)) === 'here'), who = [x.parent.name].concat(x.ec && x.ec.name !== x.parent.name ? [x.ec.name] : []);
    sheet('<h3>Who is picking up ' + U.esc(x.first) + '?</h3>' + (x.pickup ? '<div class="note"><b>May pick up:</b> ' + U.esc(x.pickup) + '</div>' : '') + sibs.map(y => F.sw('dsib' + y.id, U.esc(y.first) + ' is leaving too', false, U.esc(gname(l, y.group)))).join('') +
      '<div class="picks">' + who.map((w, i) => '<button class="btn" data-w="' + i + '"><span>' + U.esc(w) + ' <small>' + (i ? U.esc(x.ec.rel) || 'emergency contact' : 'parent') + '</small></span></button>').join('') + '<button class="btn" id="doOwn">Left on their own</button></div>' + F.text('doName', 'Someone else', '', { max: 80, ph: 'Their name', caps: 'words' }) + '<p></p><button class="btn pri" id="doGo">Sign out with this name</button>');
    const go = w => { const ids = [k].concat(sibs.filter(y => F.on('dsib' + y.id)).map(y => y.id)); closeSheet(); signOut(ids, w); seen(); };
    $$('[data-w]').forEach(b => { b.onclick = () => go(who[+b.dataset.w]); }); $('#doOwn').onclick = () => go('nobody (left on their own)'); $('#doGo').onclick = () => { const v = F.val('doName'); if (!v) return F.errs({ doName: 'Type who is picking up' }); go(v); };
  }

  /* left open overnight, or brought back days later: what is over goes, whatever is on screen */
  const old = () => { if (tidy() && st().token && org() && A().view() === 'day' && !CT.ui.isOpen()) A().render(); }; addEventListener('pageshow', old); document.addEventListener('visibilitychange', old);
  setInterval(() => { old(); if (document.visibilityState !== 'visible' || !st().token || !org()) return; if (unsent() || (A().view() === 'day' && list())) sync(true); else if (A().view() === 'day' && pick() && off) wake(); }, 20000);
  addEventListener('online', () => { if (st().token && org()) wake(); });
  CT.day = { html, mount, wake, home() { last = null; q = ''; mount.l = 0; /* tapping the tab always looks again */ }, key: () => camp || 'none', on: () => can() && today().some(c => c.in > 0), can, unsent, lost, noNotes,
    /* another club on screen */ swap() { camp = null; q = grp = ''; show = 'come'; last = why = null; mount.l = 0; },
    /* signed out: the list always goes. When the server ended the sign-in, unsent taps wait for the same person to come back */
    signedOut(own) { camp = null; q = grp = ''; show = 'come'; last = why = null; mount.l = 0; D.lists = {}; if (own) D.ops = []; save(); }, tidy };
})();
