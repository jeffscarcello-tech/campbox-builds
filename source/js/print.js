/* CampTally organizer app: rosters, sign-in sheets and signed waivers, each shown first and then saved from the
   phone's share menu. Health notes are never on paper: a roster only says that there are some. */
(function () {
  'use strict';
  const U = CT.u, { $, $$, sheet, closeSheet, toast, busy, api, msg, org, download } = CT.ui;
  const file = (c, what) => (c.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'camp') + '-' + what + '.pdf';
  const doc = (title, c, landscape) => CT.pdf.doc({ title: title + ', ' + c.name, landscape, foot: title + ', ' + c.name + '. Made with CampTally on ' + U.dayY(U.today()) + '. Private: families\' details.' });
  /* the page before saving. The file is ready before the button shows, so the share menu opens straight from the tap */
  function preview(title, note, d, name, more, back) {
    const n = d.pages.length, bytes = d.bytes(), show = Math.min(n, 4); sheet('<h3>' + U.esc(title) + '</h3><p>' + note + '</p>' + (more || '') + '<button class="btn pri" id="prSave">Save as PDF</button><p class="dim small">Then pick Print, Save to Files or Mail from your phone\'s share menu.</p><div class="paper">' + Array.from({ length: show }, (_, i) => d.svg(i)).join('') + '</div>' + (n > show ? '<p class="dim">And ' + U.plural(n - show, 'more page', 'more pages') + ' in the file.</p>' : '') + (back ? '<button class="btn" id="prBack">Back</button>' : ''));
    $('#prSave').onclick = async () => { if (await download(name, bytes, 'application/pdf')) toast('PDF saved'); }; if (back) $('#prBack').onclick = back;
  }
  const title = (d, t, small, right) => { d.text(d.M, d.y + 18, t, 18, { b: 1, max: d.W - 2 * d.M - 170 }); if (right) d.text(d.W - d.M, d.y + 16, right, 11, { right: 1 }); d.y += 26; d.text(d.M, d.y + 9, small, 10, { c: '#4d483f', max: d.W - 2 * d.M }); d.y += 20; };
  const when = (g, c) => [U.range(g.start || c.start, g.end || c.end), U.times(g.from || c.from, g.to || c.to), c.place].filter(Boolean).join(', ');

  const roster = (r, only) => {
    const c = r.camp, d = doc('Roster', c, true), ec = k => (k.ec ? k.ec.name + (k.ec.rel ? ' (' + k.ec.rel + ')' : '') + '\n' + k.ec.phone : '');
    r.groups.filter(g => !only || g.id === only).forEach(g => { const kids = r.kids.filter(k => k.group === g.id); d.page(); title(d, g.name, c.name + '. ' + when(g, c), U.plural(kids.length, 'child', 'children'));
      if (!kids.length) return d.para('Nobody is in this group yet.', 11); d.table([['#', 4], ['Name', 20, 1], ['Age', 5], ['Parent', 19], ['Emergency contact', 19], ['May pick up', 20], ['Health', 13]], kids.map((k, i) => [i + 1, k.first + ' ' + k.last, U.age(k.dob, c.start), k.parent.name + '\n' + k.parent.phone, ec(k), k.pickup, k.health ? 'See health notes' : '']), { again: () => title(d, g.name + ', continued', c.name + '. ' + when(g, c)) }); }); return d;
  };
  const signIn = (r, only) => {
    const c = r.camp, d = doc('Sign-in sheet', c); r.groups.filter(g => !only || g.id === only).forEach(g => { const kids = r.kids.filter(k => k.group === g.id); d.page(); title(d, g.name, c.name + '. ' + when(g, c), 'Date: ____________________'); const n = kids.length; d.table([['#', 5], ['Name', 34, 1], ['In', 13], ['Out', 13], ['Picked up by', 35]], kids.map((k, i) => [i + 1, k.first + ' ' + k.last, '', '', '']).concat(Array.from({ length: 3 }, (_, i) => [n + i + 1, '', '', '', ''])), { size: 10, row: 24, grid: 1, again: () => title(d, g.name + ', continued', c.name, 'Date: ____________________') }); }); return d;
  };
  function paper(c, kind, b) {
    return busy(b, async () => {
      const r = await api('GET', 'camps/' + c.id + '/roster'); if (!r.kids) return toast(msg(r)); if (!r.groups.length) return toast('Add a group first.'); const T = kind === 'in' ? 'Sign-in sheets' : 'Rosters', make = kind === 'in' ? signIn : roster, note = kind === 'in' ? 'One page or more for each group, with room to write times and who picked up. Print one for each day.' : 'Who to call and who may pick up. Health notes aren\'t on it, only that there are some.';
      const draw = only => { preview(T, note, make(r, only), file(c, (kind === 'in' ? 'sign-in' : 'roster') + (only ? '-' + r.groups.find(g => g.id === only).name.replace(/[^A-Za-z0-9]+/g, '-') : '')), r.groups.length > 1 ? '<label class="fl" for="prGrp">Group</label><select class="field" id="prGrp" data-nokeep="1" style="margin-bottom:12px"><option value="">All groups</option>' + r.groups.map(g => '<option value="' + g.id + '"' + (g.id === only ? ' selected' : '') + '>' + U.esc(g.name) + '</option>').join('') + '</select>' : '', () => menu(c)); if ($('#prGrp')) $('#prGrp').onchange = e => { draw(e.target.value); $('#prGrp').focus({ preventScroll: true }); }; }; draw('');
    });
  }
  /* each version's words once, then everyone who signed those words */
  const words = (d, t, text) => { d.para(t, 12, { b: 1 }); d.para(text, 9.5, { gap: 12 }); };
  function waivers(c, b) {
    return busy(b, async () => {
      let rows = [], texts = [], next = 0; do { const r = await api('GET', 'camps/' + c.id + '/waivers' + (next ? '?after=' + next : '')); if (!r.rows) return toast(msg(r)); rows = rows.concat(r.rows); texts = r.texts || texts; next = r.next; } while (next);
      if (!rows.length) return toast('Nobody has signed a waiver for this camp yet.', 3500); const d = doc('Signed waivers', c), vs = texts.filter(t => rows.some(r => r.waiver === t.id)); let no = 0;
      vs.forEach((t, i) => { d.page(); title(d, 'Signed waivers', c.name + '. ' + U.range(c.start, c.end) + '. ' + org().name); words(d, vs.length > 1 ? 'The words signed, version ' + (i + 1) + ' of ' + vs.length : 'The words that were signed', t.text); const l = rows.filter(r => r.waiver === t.id); d.need(150); d.para('Signed by ' + U.plural(l.length, 'parent'), 12, { b: 1, gap: 10 }); l.forEach(s => CT.signedRecord(d, s, ++no)); });
      preview('Signed waivers', U.plural(rows.length, 'signed waiver') + ', with the exact words each parent signed.', d, file(c, 'waivers'), '', () => menu(c));
    });
  }
  function oneWaiver(c, s, back) { const d = doc('Signed waiver', c); d.page(); title(d, 'Signed waiver', c.name + '. ' + org().name); words(d, 'The words that were signed', s.text); CT.signedRecord(d, s); preview('Signed waiver', 'The exact words ' + U.esc(s.name) + ' signed, with their signature.', d, file(c, 'waiver'), '', back); }

  /* ---------- pieces for the poster (poster.js) ---------- */
  const link = c => location.origin + '/c/' + c.slug;
  const logoPic = url => new Promise(ok => { if (!url) return ok(null); const i = new Image(), t = setTimeout(() => ok(null), 6000); i.onerror = () => { clearTimeout(t); ok(null); }; i.onload = () => { clearTimeout(t); try { const k = Math.min(1, 400 / Math.max(i.naturalWidth, i.naturalHeight)), w = Math.max(1, Math.round(i.naturalWidth * k)), h = Math.max(1, Math.round(i.naturalHeight * k)), v = document.createElement('canvas'); v.width = w; v.height = h; const g = v.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); g.drawImage(i, 0, 0, w, h); ok({ data: v.toDataURL('image/jpeg', 0.92), pw: w, ph: h }); } catch (e) { ok(null); } }; i.src = url; });
  function qrOn(d, text, x, y, s) { const q = CT.qr.build(text), k = s / q.size; for (let r = 0; r < q.size; r++) for (let c = 0; c < q.size;) { if (!q.modules[r][c]) { c++; continue; } let w = 1; while (c + w < q.size && q.modules[r][c + w]) w++; d.box(x + c * k, y + r * k, w * k + 0.05, k + 0.05, '#000000'); c += w; } }
  const qrPng = text => { const q = CT.qr.build(text), n = q.size + 8, k = Math.ceil(1100 / n), v = document.createElement('canvas'); v.width = v.height = n * k; const g = v.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, n * k, n * k); g.fillStyle = '#000000'; q.modules.forEach((r, y) => r.forEach((m, x) => { if (m) g.fillRect((x + 4) * k, (y + 4) * k, k, k); })); const b = atob(v.toDataURL('image/png').split(',')[1]); return Uint8Array.from(b, z => z.charCodeAt(0)); };
  function menu(c) {
    const own = org().role === 'owner', it = (id, t, s) => '<button class="item go" id="' + id + '"><span class="l"><b>' + t + '</b><small>' + s + '</small></span></button>'; sheet('<h3>Print or save</h3><div class="list">' + it('prRo', 'Rosters', 'By group: ages, parents, emergency contacts, pick-up') + it('prIn', 'Sign-in sheets', 'Paper backup for camp day') + (own ? it('prWv', 'Signed waivers', 'The words and every signature, in one file') : '') + '</div>');
    $('#prRo').onclick = e => paper(c, 'roster', e.currentTarget); $('#prIn').onclick = e => paper(c, 'in', e.currentTarget); if (own) $('#prWv').onclick = e => waivers(c, e.currentTarget);
  }
  CT.print = { menu, oneWaiver, preview, file, link, logoPic, qrOn, qrPng, make: { roster, signIn } };
})();
