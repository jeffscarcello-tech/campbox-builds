/* CampTally organizer app: the list of who has signed up, who has paid and who is waiting. Kept in memory only, never saved on the phone.
   One child's page is person.js. */
(function () {
  'use strict';
  const U = CT.u, { $, $$, sheet, toast, busy, api, msg, org, save, download, closeSheet } = CT.ui, st = CT.ui.st, A = () => CT.app, P = CT.pay;
  /* list: the kids. fams: what each family owes and paid (missing without the payments permission). open: free spots per group. last: the payment just marked */
  let list = null, fams = null, open = {}, camp = null, q = '', show = 'all', grp = '', last = null, failed = false;
  const pick = () => { const l = st().camps || []; if (camp && l.some(c => c.id === camp)) return camp; const t = U.today(), up = l.filter(c => c.end >= t).sort((a, b) => (b.in + b.waiting > 0) - (a.in + a.waiting > 0) || (a.start < b.start ? -1 : 1)); return (camp = (up[0] || l[0] || {}).id || null); };
  const fam = p => fams && fams[p.signup], kin = p => list.filter(k => k.signup === p.signup && k.status === 'in'), owner = () => org().role === 'owner', left = f => f.owed - f.paid;
  /* the same child signed up twice: said here, not on the sign-up page, where it would tell a stranger who is at camp */
  const twice = l => { const n = {}; l.forEach(p => { if (p.status !== 'out') { const k = [p.first, p.last, p.dob].join('|').toLowerCase(); n[k] = (n[k] || 0) + 1; } }); return p => p.status !== 'out' && n[[p.first, p.last, p.dob].join('|').toLowerCase()] > 1; };
  /* search matches the start of any word, with or without accents */
  const words = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const line = p => p.status === 'wait' || p.status === 'offer', owes = p => p.status === 'in' && fam(p) && left(fam(p)) > 0, paid = p => p.status === 'in' && fam(p) && fam(p).owed > 0 && left(fam(p)) <= 0;
  const SHOW = { all: p => p.status !== 'out', owes, paid, wait: line };
  const money = () => fams && Object.values(fams).some(f => f.owed || f.paid);

  function row(p, dup) {
    const f = fam(p), l = f ? left(f) : 0, n = kin(p).length, hot = last && last.kid === p.id;
    const small = [U.esc(CT.camps.group(p.camp, p.group)), p.by && U.esc(p.by), p.health && 'health notes', p.missed && 'didn\'t answer the offer', dup(p) && 'signed up twice?'].filter(Boolean).join(', ') + (owes(p) ? '<br><b class="owe">Owes ' + U.money(l) + (f.paid > 0 ? ' of ' + U.money(f.owed) : '') + (n > 1 ? ' for ' + n + ' kids' : '') + '</b>' : f && l < 0 ? '<br><b class="owe">Paid ' + U.money(-l) + ' too much</b>' : '');
    const right = p.status === 'wait' ? '<span class="chip mid">' + U.nth(place(p)) + ' in line</span>' : p.status === 'offer' ? '<span class="chip mid">Offered</span>' : p.status === 'out' ? '<span class="chip bad">' + (p.why === 'no' ? 'Said no' : 'Out') + '</span>' : paid(p) ? '<span class="chip ok">Paid</span>' : '';
    return '<div class="item pr"><button class="who" data-p="' + p.id + '"><span class="l"><b>' + U.esc(p.first + ' ' + p.last) + '</b><small>' + small + '</small></span>' + right + '</button>' + (owes(p) ? '<button class="pay" data-pay="' + p.id + '" aria-label="Mark ' + U.money(l) + ' paid for ' + U.esc(U.and(kin(p).map(k => k.first))) + '">Mark paid</button>' : '') + '</div>' +
      (hot ? '<div class="just"><p>' + U.money(last.amt) + ' paid by ' + P.HOW[last.how] + (n > 1 ? ', for ' + U.esc(U.and(kin(p).map(k => k.first))) : '') + '.</p><div class="row"><button class="btn" id="jsUndo">Undo</button><button class="btn" id="jsHow">It was ' + P.HOW[last.how === 'cash' ? 'etransfer' : 'cash'] + '</button></div></div>' : '');
  }
  const place = p => list.filter(k => k.group === p.group && k.status === 'wait' && k.at < p.at).length + 1;
  const bySeq = (a, b) => (a.group === b.group ? a.at - b.at : a.group < b.group ? -1 : 1);
  function rows() {
    const w = words(q), dup = twice(list), hit = p => { const t = words([p.first, p.last, p.by, CT.camps.group(p.camp, p.group)].join(' ')); return (!grp || p.group === grp) && w.every(x => t.some(y => y.startsWith(x))); };
    if (!list.length) return '<div class="item"><span class="l dim">No sign-ups yet. On the camp\'s page, open sign-up and share its link with parents.</span></div>';
    const l = list.filter(p => (SHOW[show](p) || (last && last.kid === p.id)) && hit(p)), out = show === 'all' ? list.filter(p => p.status === 'out' && hit(p)) : []; if (show === 'wait') l.sort(bySeq);
    const none = w.length || grp ? 'Nobody matches. Try part of a name.' : { all: 'Nobody is in right now.', owes: 'Nobody owes anything.', paid: 'Nobody has paid yet.', wait: 'Nobody is waiting. When a group is full, parents can join its waitlist.' }[show];
    return (l.map(p => row(p, dup)).join('') || (out.length ? '' : '<div class="item"><span class="l dim">' + none + '</span></div>')) + (out.length ? '<div class="outs"><h3>Not coming (' + out.length + ')</h3></div>' + out.map(p => row(p, dup)).join('') : '');
  }
  /* the first group with a free spot and someone waiting for it */
  function next() { if (!owner() || ((st().camps || []).find(c => c.id === camp) || {}).status === 'cancelled') return null; for (const g of Object.keys(open)) { if (open[g] < 1) continue; const w = list.filter(p => p.group === g && p.status === 'wait').sort(bySeq); if (w.length) return { n: open[g], w, p: w.find(p => !p.missed) || w[0] }; } return null; }
  function top() {
    if (!list) return '<h2>People</h2>'; const n = k => list.filter(SHOW[k]).length, inn = list.filter(p => p.status === 'in').length, o = fams ? Object.values(fams) : [], owed = o.reduce((t, f) => t + f.owed, 0), got = o.reduce((t, f) => t + Math.min(f.paid, f.owed), 0), over = o.reduce((t, f) => t + Math.max(0, -left(f)), 0);
    const tabs = [['all', 'All'], ['owes', 'Owe'], ['paid', 'Paid'], ['wait', 'Waiting']].filter(t => money() || t[0] === 'all' || t[0] === 'wait');
    return '<h2>' + inn + ' signed up</h2>' + (money() ? '<div class="sum"><span class="big">' + U.money(got) + '</span> <span class="dim">paid of ' + U.money(owed) + '</span></div><div class="bar"><i style="width:' + (owed ? Math.min(100, Math.max(0, Math.round(got / owed * 100))) : 100) + '%"></i></div>' + (over ? '<p class="small">' + U.money(over) + ' to give back. Look for "too much" in the list.</p>' : '') : '') +
      '<div class="seg cnt" role="group" aria-label="Show">' + tabs.map(t => '<button data-show="' + t[0] + '" aria-pressed="' + (show === t[0]) + '"><b>' + n(t[0]) + '</b><span>' + t[1] + '</span></button>').join('') + '</div>';
  }
  function spot() { const x = list && next(); return x ? '<div class="note">' + (x.n === 1 ? '1 spot is' : x.n + ' spots are') + ' open in <b>' + U.esc(CT.camps.group(camp, x.p.group)) + '</b> and ' + (x.w.length === 1 ? '1 child is' : x.w.length + ' kids are') + ' waiting.<button class="btn" id="ppNext" style="margin-top:10px">See who\'s next</button></div>' : ''; }
  function html() {
    const l = st().camps, c = pick();
    if (l && !l.length) return '<div class="card"><div class="ch"><h2>Nobody yet</h2></div><p>Make a camp first. When parents sign up, their kids show here.</p><button class="btn pri" id="ppGo">Go to Camps</button></div>';
    const gs = [...new Set((list || []).map(p => p.group))].map(g => [g, CT.camps.group(c, g)]).sort((a, b) => a[1].localeCompare(b[1], undefined, { numeric: true })), many = list && list.length > 6;
    return (l && l.length > 1 ? '<label class="fl" for="ppCamp" style="margin-top:0">Camp</label><select class="field" id="ppCamp" style="margin-bottom:12px">' + l.slice().sort((a, b) => (a.start < b.start ? 1 : -1)).map(x => '<option value="' + x.id + '"' + (x.id === c ? ' selected' : '') + '>' + U.esc(x.name) + ', ' + x.start.slice(0, 4) + '</option>').join('') + '</select>' : '') +
      '<div class="card" id="ppTop">' + top() + '</div><div id="ppSpot">' + spot() + '</div><div class="card">' + (many ? '<input class="field" id="ppQ" type="search" placeholder="Search kids, parents or groups" aria-label="Search kids, parents or groups" autocomplete="off" value="' + U.esc(q) + '" style="margin-bottom:10px">' : '') + (gs.length > 1 ? '<select class="field" id="ppGrp" aria-label="Group" style="margin-bottom:14px"><option value="">All groups</option>' + gs.map(g => '<option value="' + g[0] + '"' + (g[0] === grp ? ' selected' : '') + '>' + U.esc(g[1]) + '</option>').join('') + '</select>' : '') +
      '<div class="list' + (many || gs.length > 1 ? '' : ' up') + '" id="ppL">' + (list ? rows() : '<div class="item"><span class="l dim">' + (failed ? 'People need a connection. Nothing about families is saved on this phone.' : 'Loading…') + '</span></div>') + '</div></div>' + (failed ? '<button class="btn" id="ppTry">Try again</button>' : '') + (list && list.length && owner() ? (((st().camps || []).find(x => x.id === camp) || {}).status === 'cancelled' ? '' : '<button class="btn" id="ppMail">Email parents</button>') + '<button class="btn" id="ppXl">Save as Excel</button><button class="btn" id="ppDel">Delete sign-ups</button>' : '');
  }
  /* with no camps the list is empty, not missing: a missing list would load again, forever */
  async function load() {
    try { if (!st().camps) await CT.camps.reload(); const c = pick(); if (!c) { list = []; if (A().view() === 'people') A().render(); return; } const r = await api('GET', 'people?camp=' + c); if (!r.people) throw new Error(); if (c !== camp) return; list = r.people; fams = r.fams || null; open = r.open || {}; if (grp && !list.some(p => p.group === grp)) grp = ''; failed = false; } catch (e) { if (!st().token || e.message === 'changed') return; failed = !list; if (list) toast('No connection. This list may be out of date.'); }
    if (A().view() === 'people') A().render();
  }
  /* only the parts that change, so the search box keeps its keyboard */
  function draw() { if (!list || !$('#ppL')) return; $('#ppTop').innerHTML = top(); $('#ppSpot').innerHTML = spot(); $('#ppL').innerHTML = rows(); bind(); }
  const set = (p, f) => { if (fams && f) fams[p.signup] = f; };
  function bind() {
    $$('[data-p]').forEach(b => { b.onclick = () => CT.person.open(b.dataset.p, b); });
    $$('[data-show]').forEach(b => { b.onclick = () => { show = b.dataset.show; last = null; draw(); $('[data-show="' + show + '"]').focus({ preventScroll: true }); }; });
    $$('[data-pay]').forEach(b => { b.onclick = () => pay(b); });
    if ($('#ppNext')) $('#ppNext').onclick = e => CT.person.open(next().p.id, e.currentTarget);
    if ($('#jsUndo')) { $('#jsUndo').onclick = e => busy(e.currentTarget, async () => { const l = last, r = await api('DELETE', 'people/' + l.kid + '/pays/' + l.id); if (!r.ok && r.error !== 'not_found') return toast(msg(r)); last = null; if (r.fam) set(list.find(p => p.id === l.kid), r.fam); draw(); toast('Taken off'); if (!r.fam) load(); });
      $('#jsHow').onclick = e => busy(e.currentTarget, async () => { const how = last.how === 'cash' ? 'etransfer' : 'cash', r = await api('POST', 'people/' + last.kid + '/pays/' + last.id, { how }); if (!r.ok) return toast(msg(r)); last.how = st().payHow = how; save(); draw(); }); }
  }
  /* one tap, for the whole family, with the way of paying used last time */
  const pay = b => busy(b, async () => {
    const p = list.find(k => k.id === b.dataset.pay), how = st().payHow === 'cash' ? 'cash' : 'etransfer', r = await api('POST', 'people/' + p.id + '/paid', { how, day: U.today() }); if (!r.ok) return toast(msg(r));
    set(p, r.fam); last = r.pay ? { kid: p.id, id: r.pay.id, amt: r.pay.amt, how } : null; draw(); if (!r.pay) return toast('That was already marked paid.', 3500); const u = $('#jsUndo'); if (u) { u.focus({ preventScroll: true }); u.closest('.just').scrollIntoView({ block: 'nearest' }); }
  });
  const excel = b => busy(b, async () => {
    const e = await api('GET', 'camps/' + camp + '/export'); if (!e.kids) return toast(msg(e)); const file = CT.xlsx(CT.campSheets(e)), name = e.camp.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'camp';
    sheet('<h3>Your Excel file is ready</h3><p>' + U.plural(e.kids.length, 'child', 'children') + ', ' + U.plural(e.families.length, 'family', 'families') + ' and ' + U.plural(e.pays.length, 'payment') + (e.days.length ? ', and who was there each day' : '') + ', each on its own sheet. Health notes are left out on purpose.</p><div class="note">The file holds families\' names, phone numbers and emails. Keep it somewhere private.</div><div class="row"><button class="btn" data-close>Cancel</button><button class="btn pri" id="xlSave">Save the file</button></div>');
    $('#xlSave').onclick = async () => { if (await download(name + '-' + U.today() + '.xlsx', file, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')) { closeSheet(); toast('Excel file saved'); } };
  });
  /* made-up, test or double sign-ups: whole families, picked from a list with the newest first */
  function remove() {
    const by = new Map(), pickd = new Set(), HOUR = 3600000; let when = 'all'; list.forEach(p => { const f = by.get(p.signup) || { id: p.signup, at: p.at / 10, by: p.by, kids: [] }; f.at = Math.min(f.at, p.at / 10); f.kids.push(p); by.set(p.signup, f); });
    const all = [...by.values()].sort((a, b) => b.at - a.at), shown = () => all.filter(f => when === 'all' || Date.now() - f.at < (when === 'hour' ? HOUR : 24 * HOUR)), paidF = l => l.filter(f => fams && fams[f.id] && fams[f.id].paid > 0).length;
    sheet('<h3>Delete sign-ups</h3><p>For made-up, test or double sign-ups. The kids, payments and signed waivers go for good. If a child just isn\'t coming, open them and tap <b>Take out of camp</b> instead.</p><div id="rmB"></div>');
    const draw = () => {
      const l = shown(), n = pickd.size; $('#rmB').innerHTML = CT.ui.F.seg('rmWhen', 'Signed up', [['hour', 'Last hour'], ['day', 'Last day'], ['all', 'Any time']], when) + (l.length ? '<div class="row"><button class="btn" id="rmAll">' + (l.every(f => pickd.has(f.id)) ? 'Choose none' : 'Choose all ' + l.length) + '</button><button class="btn bad" id="rmGo"' + (n ? '' : ' disabled') + '>Delete' + (n ? ' ' + U.plural(n, 'sign-up') : '') + '</button></div><div style="margin-top:10px">' + l.map(f => '<button type="button" class="sw1" role="switch" data-f="' + f.id + '" aria-checked="' + pickd.has(f.id) + '"><span class="l">' + U.esc(U.and(f.kids.map(k => k.first + ' ' + k.last))) + '<small>' + U.esc(f.by) + ', ' + U.when(f.at) + (paidF([f]) ? ', <b>has payments</b>' : '') + '</small></span><i></i></button>').join('') + '</div>' : '<p class="dim">Nobody signed up then.</p>');
      $$('#rmB [aria-checked]').forEach(e => { e.dataset.nokeep = 1; }); $$('#rmWhen button').forEach(b => { b.onclick = () => { when = b.dataset.v; pickd.clear(); draw(); $('#rmWhen [data-v=' + when + ']').focus({ preventScroll: true }); }; });
      $$('[data-f]').forEach(b => { b.onclick = () => { const f = b.dataset.f, y = $('#sheetBody').scrollTop; if (!pickd.delete(f)) pickd.add(f); draw(); $('#sheetBody').scrollTop = y; $('[data-f="' + f + '"]').focus({ preventScroll: true }); }; });
      if ($('#rmAll')) $('#rmAll').onclick = () => { const every = l.every(f => pickd.has(f.id)); pickd.clear(); if (!every) l.forEach(f => pickd.add(f.id)); draw(); $('#rmAll').focus({ preventScroll: true }); }; if ($('#rmGo')) $('#rmGo').onclick = sure;
    };
    const sure = () => { const ids = [...pickd], n = paidF(all.filter(f => pickd.has(f.id))); CT.ui.ask('Delete ' + U.plural(ids.length, 'sign-up') + '?', 'This can\'t be undone.' + (n ? ' <b>' + n + ' of them ' + (n === 1 ? 'has' : 'have') + ' payments written down.</b>' : '') + ' The parents aren\'t told, and their private links stop working.', 'Delete', b => busy(b, async () => { let n = 0; for (let i = 0; i < ids.length; i += 200) { const r = await api('POST', 'camps/' + camp + '/remove', { signups: ids.slice(i, i + 200) }); if (!r.ok) { toast(msg(r)); break; } n += r.families; } closeSheet(); await CT.people.changed(); if (n) toast(U.plural(n, 'sign-up') + ' deleted', 3500); }), true); };
    draw();
  }
  function mount() {
    if ($('#ppDel')) $('#ppDel').onclick = remove; if ($('#ppGo')) $('#ppGo').onclick = () => { CT.camps.home(); A().go('camps'); }; if ($('#ppTry')) $('#ppTry').onclick = () => { failed = false; A().render(); load(); };
    if ($('#ppCamp')) $('#ppCamp').onchange = e => { const c = e.target.value; clear(); camp = c; A().render(true); load(); };
    if ($('#ppQ')) $('#ppQ').oninput = e => { q = e.target.value; $('#ppL').innerHTML = rows(); bind(); }; if ($('#ppGrp')) $('#ppGrp').onchange = e => { grp = e.target.value; $('#ppL').innerHTML = rows(); bind(); };
    if ($('#ppXl')) $('#ppXl').onclick = e => excel(e.currentTarget); if ($('#ppMail')) $('#ppMail').onclick = e => busy(e.currentTarget, async () => { const r = await api('GET', 'camps/' + camp); if (!r.camp) return toast(msg(r)); if (!CT.bills.late(r.camp)) CT.mail.write(r.camp, { to: grp || (show === 'owes' ? 'owe' : show === 'wait' ? 'wait' : 'all') }); }); bind(); if (!list && !failed) load();
  }
  const clear = () => { list = fams = last = null; open = {}; q = grp = ''; show = 'all'; failed = false; };
  /* free: spots open in a group. changed: a child's page did something, so the list and the camp counts are read again */
  CT.people = { html, mount, wake: load, free: g => open[g] || 0, changed() { last = null; CT.camps.reload().catch(() => {}); return load(); }, home: clear, forget() { clear(); camp = null; } };
})();
