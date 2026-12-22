/* CampTally organizer app: who has signed up. Kept in memory only, never saved on the phone. Payments and changes come in stage 2. */
(function () {
  'use strict';
  const U = CT.u, { $, $$, sheet, toast, busy, api, msg, org } = CT.ui, st = CT.ui.st, A = () => CT.app;
  let list = null, camp = null, q = '', failed = false;
  const pick = () => { const l = st().camps || []; if (camp && l.some(c => c.id === camp)) return camp; const t = U.today(), up = l.filter(c => c.end >= t).sort((a, b) => (b.in + b.waiting > 0) - (a.in + a.waiting > 0) || (a.start < b.start ? -1 : 1)); return (camp = (up[0] || l[0] || {}).id || null); };
  const chip = p => (p.status === 'wait' ? '<span class="chip mid">Waiting</span>' : p.status === 'out' ? '<span class="chip bad">Out</span>' : '');
  /* the same child signed up twice: said here, not on the sign-up page, where it would tell a stranger who is at camp */
  const twice = l => { const n = {}; l.forEach(p => { if (p.status !== 'out') { const k = [p.first, p.last, p.dob].join('|').toLowerCase(); n[k] = (n[k] || 0) + 1; } }); return p => p.status !== 'out' && n[[p.first, p.last, p.dob].join('|').toLowerCase()] > 1; };
  /* search matches the start of any word, with or without accents */
  const words = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  function rows() {
    const w = words(q), dup = twice(list), l = list.filter(p => { const t = words(p.first + ' ' + p.last + ' ' + CT.camps.group(p.camp, p.group)); return w.every(x => t.some(y => y.startsWith(x))); });
    if (!list.length) return '<div class="item"><span class="l dim">No sign-ups yet. Open the camp and share its link with parents.</span></div>';
    return l.map(p => '<button class="item go" data-p="' + p.id + '"><span class="l"><b>' + U.esc(p.first + ' ' + p.last) + '</b><small>' + [U.esc(CT.camps.group(p.camp, p.group)), p.health && 'health notes', dup(p) && 'signed up twice?'].filter(Boolean).join(', ') + '</small></span>' + chip(p) + '</button>').join('') || '<div class="item"><span class="l dim">Nobody matches. Try part of a name.</span></div>';
  }
  function html() {
    const l = st().camps, c = pick();
    if (l && !l.length) return '<div class="card"><div class="ch"><h2>Nobody yet</h2></div><p>Make a camp first. When parents sign up, their kids show here.</p><button class="btn pri" id="ppGo">Go to Camps</button></div>';
    return (l && l.length > 1 ? '<label class="fl" for="ppCamp" style="margin-top:0">Camp</label><select class="field" id="ppCamp" style="margin-bottom:12px">' + l.slice().sort((a, b) => (a.start < b.start ? 1 : -1)).map(x => '<option value="' + x.id + '"' + (x.id === c ? ' selected' : '') + '>' + U.esc(x.name) + ', ' + x.start.slice(0, 4) + '</option>').join('') + '</select>' : '') +
      '<div class="card"><h2 id="ppN">' + (list ? count() : 'People') + '</h2>' + (list && list.length > 6 ? '<input class="field" id="ppQ" type="search" placeholder="Search by name or group" aria-label="Search by name or group" autocomplete="off" value="' + U.esc(q) + '" style="margin:8px 0 12px">' : '') + '<div class="list" id="ppL">' + (list ? rows() : '<div class="item"><span class="l dim">' + (failed ? 'People need a connection. Nothing about families is saved on this phone.' : 'Loading…') + '</span></div>') + '</div></div>' + (failed ? '<button class="btn" id="ppTry">Try again</button>' : '');
  }
  const count = () => { const i = list.filter(p => p.status === 'in').length, w = list.filter(p => p.status === 'wait').length; return i + ' signed up' + (w ? ', ' + w + ' waiting' : ''); };
  /* with no camps the list is empty, not missing: a missing list would load again, forever */
  async function load() {
    try { if (!st().camps) await CT.camps.reload(); const c = pick(); if (!c) { list = []; if (A().view() === 'people') A().render(); return; } const r = await api('GET', 'people?camp=' + c); if (!r.people) throw new Error(); if (c !== camp) return; list = r.people; failed = false; } catch (e) { if (!st().token) return; failed = !list; if (list) toast('No connection. This list may be out of date.'); }
    if (A().view() === 'people') A().render();
  }
  const bindRows = () => $$('[data-p]').forEach(b => { b.onclick = () => person(b.dataset.p, b); });
  function mount() {
    if ($('#ppGo')) $('#ppGo').onclick = () => { CT.camps.home(); A().go('camps'); }; if ($('#ppTry')) $('#ppTry').onclick = () => { failed = false; A().render(); load(); };
    if ($('#ppCamp')) $('#ppCamp').onchange = e => { camp = e.target.value; list = null; q = ''; A().render(true); load(); };
    if ($('#ppQ')) $('#ppQ').oninput = e => { q = e.target.value; $('#ppL').innerHTML = rows(); bindRows(); }; bindRows();
    if (!list && !failed) load();
  }
  const kv = a => '<dl class="kv">' + a.filter(x => x[1]).map(x => '<dt>' + U.esc(x[0]) + '</dt><dd>' + U.esc(x[1]) + '</dd>').join('') + '</dl>';
  const person = (id, btn) => busy(btn, async () => {
    const r = await api('GET', 'people/' + id); if (!r.person) return toast(msg(r)); const p = r.person, c = (st().camps || []).find(x => x.id === p.camp), tel = r.parent.phone.replace(/[^\d+]/g, '');
    sheet('<h3>' + U.esc(p.first + ' ' + p.last) + '</h3><p class="dim">' + U.esc(CT.camps.group(p.camp, p.group)) + (p.pos ? ', ' + U.nth(p.pos) + ' on the waitlist' : '') + '</p>' + kv([['Born', U.dayY(p.dob).replace(/^\w+, /, '') + (c ? ' (' + U.age(p.dob, c.start) + ' at camp)' : '')], ['Signed up', U.when(r.signed ? r.signed.at : Math.floor(p.at / 10))], ['Price', p.price === undefined ? '' : p.price ? U.money(p.price - p.off) + (p.off ? ', after ' + U.money(p.off) + ' sibling discount' : '') : 'Free']].concat(r.qs.map(z => [z.label, p.answers[z.id]]))) +
      (p.health ? '<div class="sec"><h4>Health notes</h4>' + (org().perms.health ? '<div id="pHn"><p class="dim small">Opening these is recorded with your name and the time.</p><button class="btn" id="pShow">Show health notes</button></div>' : '<p>There are notes. Ask the organizer if you need to see them.</p>') + '</div>' : '') +
      '<div class="sec"><h4>Parent</h4>' + kv([['Name', r.parent.name], ['Phone', r.parent.phone], ['Email', r.parent.email]]) + '<div class="row"><a class="btn" href="tel:' + U.esc(tel) + '">Call</a><a class="btn" href="sms:' + U.esc(tel) + '">Text</a><a class="btn" href="mailto:' + U.esc(encodeURIComponent(r.parent.email).replace('%40', '@')) + '">Email</a></div></div>' +
      (r.ec && r.ec.name ? '<div class="sec"><h4>Emergency contact</h4>' + kv([['Name', r.ec.name + (r.ec.rel ? ', ' + r.ec.rel : '')], ['Phone', r.ec.phone]]) + '<a class="btn" style="margin-top:10px" href="tel:' + U.esc(r.ec.phone.replace(/[^\d+]/g, '')) + '">Call emergency contact</a></div>' : '') + (r.pickup ? '<div class="sec"><h4>May pick up</h4><p>' + U.esc(r.pickup) + '</p></div>' : '') +
      (r.family.length ? '<div class="sec"><h4>Signed up together</h4>' + kv(r.family.map(k => [k.first + ' ' + k.last, CT.camps.group(k.camp, k.group) + (k.status === 'wait' ? ', waiting' : '')])) + '</div>' : '') +
      (r.signed ? '<div class="sec"><h4>Waiver</h4><p>Signed by ' + U.esc(r.signed.name) + ' (' + U.esc(r.signed.rel) + ') on ' + U.when(r.signed.at) + (r.signed.restored ? '. Restored from a backup file, so it isn\'t the original record' : '') + '.</p>' + (r.signed.typed ? '<p>Signed by typing their name.</p>' : U.sig(r.signed.strokes)) + '<p class="dim small">For ' + U.esc(r.signed.kids.join(', ')) + '</p><details class="det"><summary>The words that were signed</summary><div class="sgn">' + U.esc(r.signed.text) + '</div></details></div>' : '<div class="sec"><h4>Waiver</h4><p>None was asked for when they signed up.</p></div>') + '<p></p><button class="btn pri" data-close>Done</button>');
    if ($('#pShow')) $('#pShow').onclick = () => busy($('#pShow'), async () => { const h = await api('GET', 'people/' + id + '/health'); if (h.error) return toast({ cant_open: 'These notes can\'t be opened. Ask the parent.', not_set_up: 'Health notes aren\'t set up on this site.' }[h.error] || msg(h), 5000); $('#pHn').innerHTML = '<p><b>Allergies</b></p><p class="pre">' + (U.esc(h.allergies) || 'None given') + '</p><p><b>Other health notes</b></p><p class="pre">' + (U.esc(h.health) || 'None given') + '</p>'; });
  });
  CT.people = { html, mount, wake: load, home() { q = ''; list = null; failed = false; }, forget() { list = null; camp = null; q = ''; failed = false; } };
})();
