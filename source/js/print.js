/* CampTally organizer app: rosters, sign-in sheets, signed waivers, the poster and the QR code, each shown first and then saved from the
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

  /* ---------- poster and QR code ---------- */
  const link = c => location.origin + '/c/' + c.slug;
  const logoPic = url => new Promise(ok => { if (!url) return ok(null); const i = new Image(), t = setTimeout(() => ok(null), 6000); i.onerror = () => { clearTimeout(t); ok(null); }; i.onload = () => { clearTimeout(t); try { const k = Math.min(1, 400 / Math.max(i.naturalWidth, i.naturalHeight)), w = Math.max(1, Math.round(i.naturalWidth * k)), h = Math.max(1, Math.round(i.naturalHeight * k)), v = document.createElement('canvas'); v.width = w; v.height = h; const g = v.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); g.drawImage(i, 0, 0, w, h); ok({ data: v.toDataURL('image/jpeg', 0.92), pw: w, ph: h }); } catch (e) { ok(null); } }; i.src = url; });
  function qrOn(d, text, x, y, s) { const q = CT.qr.build(text), k = s / q.size; for (let r = 0; r < q.size; r++) for (let c = 0; c < q.size;) { if (!q.modules[r][c]) { c++; continue; } let w = 1; while (c + w < q.size && q.modules[r][c + w]) w++; d.box(x + c * k, y + r * k, w * k + 0.05, k + 0.05, '#000000'); c += w; } }
  function poster(c, logo) {
    const o = org(), d = CT.pdf.doc({ title: c.name }), band = /^#[0-9a-fA-F]{6}$/.test(o.color) ? o.color : '#1d5fbf', on = CT.color.on(band), W = 612, X = 48; d.page();
    /* the camp's name as big as it fits in three lines */
    let size = 50, lines; do { size -= 2; lines = d.wrap(c.name, size, W - 2 * X, 1); } while ((lines.length > 3 || lines.some(l => d.width(l, size, 1) > W - 2 * X)) && size > 18); lines = lines.slice(0, 4); const top = logo ? 104 : 74, bh = top + lines.length * size * 1.08 + 30;
    d.box(0, 0, W, bh, band); let x = X; if (logo) { const m = 60, k = Math.min(m / logo.pw, m / logo.ph); d.box(X, 28, m + 8, m + 8, '#ffffff'); d.img(X + 4 + (m - logo.pw * k) / 2, 32 + (m - logo.ph * k) / 2, logo.pw * k, logo.ph * k, logo); x += m + 22; } d.text(x, logo ? 68 : 52, o.name, 18, { b: 1, c: on, bg: band, max: W - x - X });
    lines.forEach((l, i) => d.text(X, top + size * (i * 1.08 + 0.92), l, size, { b: 1, c: on, bg: band })); d.y = bh + 34;
    const big = (t, s, b) => { d.wrap(t, s, W - 2 * X, b).slice(0, 2).forEach(l => { d.text(X, d.y + s * 0.8, l, s, { b }); d.y += s * 1.28; }); }; big(U.range(c.start, c.end), 26, 1); if (c.from) big(U.times(c.from, c.to), 18); if (c.place || c.address) big([c.place, c.address].filter(Boolean).join(', '), 18); d.y += 12;
    const room = Math.max(3, Math.floor((792 - 262 - d.y) / 25)), gs = c.groups.length > room ? c.groups.slice(0, room - 1) : c.groups, big1 = gs.length * 36 <= 792 - 262 - d.y, z = big1 ? 21 : 15, lh = big1 ? 36 : 25; gs.forEach(g => { const r = g.price ? U.money(g.price) : 'Free'; d.text(W - X, d.y + z, r, z, { b: 1, right: 1 }); d.text(X, d.y + z, g.name + (U.agesFor(g) ? ', ' + U.agesFor(g) : ''), z, { max: W - 2 * X - d.width(r, z, 1) - 14 }); d.y += lh; d.line(X, d.y - 4, W - X, d.y - 4); }); if (gs.length < c.groups.length) d.text(X, d.y + 14, 'And ' + (c.groups.length - gs.length) + ' more groups', 15);
    const s = 168, qy = 792 - 46 - s; qrOn(d, link(c), X, qy, s); const tx = X + s + 28, tw = W - X - tx; d.text(tx, qy + 34, 'Sign up here', 28, { b: 1, max: tw }); let ty = qy + 60; for (const l of d.wrap('Point your phone\'s camera at the square, then tap the link.', 14, tw)) { d.text(tx, ty, l, 14); ty += 19; } ty += 6; for (const l of d.wrap(link(c).replace(/^https?:\/\//, ''), 12, tw, 1).slice(0, 3)) { d.text(tx, ty, l, 12, { b: 1 }); ty += 16; } if (c.contact) { const q = d.wrap('Questions? ' + c.contact, 12, tw).slice(0, 2); q.forEach((l, i) => d.text(tx, qy + s - 2 - (q.length - 1 - i) * 15, l, 12)); }
    d.text(W / 2, 776, 'Sign-up by CampTally', 8, { mid: 1, c: '#6b655b' }); return d;
  }
  const qrPng = text => { const q = CT.qr.build(text), n = q.size + 8, k = Math.ceil(1100 / n), v = document.createElement('canvas'); v.width = v.height = n * k; const g = v.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, n * k, n * k); g.fillStyle = '#000000'; q.modules.forEach((r, y) => r.forEach((m, x) => { if (m) g.fillRect((x + 4) * k, (y + 4) * k, k, k); })); const b = atob(v.toDataURL('image/png').split(',')[1]); return Uint8Array.from(b, z => z.charCodeAt(0)); };
  const posterSheet = (c, b) => busy(b, async () => {
    const d = poster(c, await logoPic(org().logo)), open = c.status === 'open'; preview('Poster and QR code', (open ? '' : '<b>Sign-up isn\'t open yet.</b> Until it is, people who scan this can\'t sign up. ') + 'A ready-made page to print and put up. Change the camp\'s name, dates or groups and it changes too.', d, file(c, 'poster'), '');
    const png = qrPng(link(c)), e = document.createElement('div'); e.innerHTML = '<button class="btn" id="prQr" style="margin-top:10px">Save only the QR code</button>'; $('#prSave').after(e); $('#prQr').onclick = async () => { if (await download(file(c, 'qr').replace('.pdf', '.png'), png, 'image/png')) toast('QR code saved'); };
  });
  function menu(c) {
    const own = org().role === 'owner', it = (id, t, s) => '<button class="item go" id="' + id + '"><span class="l"><b>' + t + '</b><small>' + s + '</small></span></button>'; sheet('<h3>Print or save</h3><div class="list">' + it('prRo', 'Rosters', 'By group: ages, parents, emergency contacts, pick-up') + it('prIn', 'Sign-in sheets', 'Paper backup for camp day') + (own ? it('prWv', 'Signed waivers', 'The words and every signature, in one file') : '') + '</div>');
    $('#prRo').onclick = e => paper(c, 'roster', e.currentTarget); $('#prIn').onclick = e => paper(c, 'in', e.currentTarget); if (own) $('#prWv').onclick = e => waivers(c, e.currentTarget);
  }
  CT.print = { menu, posterSheet, oneWaiver, make: { roster, signIn, poster } };
})();
