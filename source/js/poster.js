/* CampTally posters. Three designs, one page each, drawn in lines instead of solid blocks so they cost little ink, and kept a quarter
   inch from the paper's edge because most printers can't reach it. Pictures are worked out here: a ball's seams are lines on a real
   globe, so they are sharp at any size. */
(function () {
  'use strict';
  const U = CT.u, { $, st, save, toast, busy, org, download, F, wireForm } = CT.ui, P = CT.print;
  const L = 36, R = 576, TOP = 18, END = 774, INK = '#101010';
  const LOOKS = [['ball', 'Big ball'], ['dates', 'Big dates'], ['tabs', 'Tear-off']];
  const PICS = [['volleyball', 'Volleyball'], ['basketball', 'Basketball'], ['soccer', 'Soccer ball'], ['baseball', 'Baseball or softball'], ['puck', 'Hockey puck'], ['star', 'Star, for any camp']];
  const guess = t => (/volley/i.test(t) ? 'volleyball' : /basket|hoops/i.test(t) ? 'basketball' : /soccer|futsal/i.test(t) ? 'soccer' : /(base|soft)ball/i.test(t) ? 'baseball' : /hockey|ringette/i.test(t) ? 'puck' : '');

  /* ---------- pictures: lists of { p: points, w: how thick } around 0,0 with a radius of 1 ---------- */
  const arc = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n)), unit = v => { const k = Math.hypot(...v); return v.map(x => x / k); }, mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t), ring = r => arc(72, t => [r * Math.cos(t * 2 * Math.PI), r * Math.sin(t * 2 * Math.PI)]);
  /* lines on a globe, turned to a good angle: only the near side shows */
  function globe(lines, ax, ay, az) {
    const [cx, sx, cy, sy, cz, sz] = [ax, ay, az].flatMap(a => [Math.cos(a), Math.sin(a)]), out = [{ p: ring(1), w: 1 }];
    for (const l of lines) { let run = []; const end = () => { if (run.length > 1) out.push({ p: run, w: l.w }); run = []; }; for (const v of l.p) { let [x, y, z] = v; [y, z] = [y * cx - z * sx, y * sx + z * cx]; [x, z] = [x * cy + z * sy, z * cy - x * sy]; [x, y] = [x * cz - y * sz, x * sz + y * cz]; if (z > 0) run.push([x, y]); else end(); } end(); } return out;
  }
  const DRAW = {
    /* a cube puffed up into a ball: three strips on each side, the middle one shaded with thin lines */
    volleyball() { const l = []; for (let a = 0; a < 3; a++) for (const s of [-1, 1]) for (const [v, w] of [[-1, 0.8], [-0.34, 0.8], [0.34, 0.8], [1, 0.8], [-0.2, 0.28], [-0.07, 0.28], [0.07, 0.28], [0.2, 0.28]]) l.push({ w, p: arc(24, t => { const q = []; q[a] = s; q[(a + 1) % 3] = t * 2 - 1; q[(a + 2) % 3] = v; return unit(q); }) }); return globe(l, 0.55, 0.62, 0.2); },
    basketball() { const c = f => ({ w: 1, p: arc(96, t => f(Math.cos(t * 2 * Math.PI), Math.sin(t * 2 * Math.PI))) }), k = 0.62, q = Math.sqrt(1 - k * k), l = [c((x, y) => [0, x, y]), c((x, y) => [x, 0, y]), c((x, y) => [k, q * x, q * y]), c((x, y) => [-k, q * x, q * y])]; return globe(l, 0.24, 0.16, 0.42); },
    soccer() { const g = (1 + Math.sqrt(5)) / 2, V = []; for (const a of [-1, 1]) for (const b of [-g, g]) V.push([0, a, b], [a, b, 0], [b, 0, a]); const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), l = [], line = (a, b, w) => l.push({ w, p: arc(8, t => unit(mix(a, b, t))) }); V.forEach((a, i) => { const near = V.filter(b => b !== a && far(a, b) < 2.01), five = near.map(b => mix(a, b, 1 / 3)); near.forEach(b => { if (V.indexOf(b) > i) line(mix(a, b, 1 / 3), mix(a, b, 2 / 3), 0.8); }); five.forEach((p, j) => five.forEach((q, k) => { if (k > j && far(p, q) < 0.68) for (const [t, w] of [[1, 0.8], [0.8, 0.4], [0.6, 0.4], [0.4, 0.4], [0.2, 0.4]]) line(mix(a, p, t), mix(a, q, t), w); })); }); return globe(l, 0.3, 0.25, 0.1); },
    baseball() { const at = t => { const a = t * 2 * Math.PI; return [0.75 * Math.cos(a) + 0.25 * Math.cos(3 * a), 0.75 * Math.sin(a) - 0.25 * Math.sin(3 * a), 0.866 * Math.sin(2 * a)]; }, l = [{ w: 0.6, p: arc(160, at) }]; for (let i = 0; i < 88; i++) { const p = at(i / 88), q = at((i + 0.02) / 88), t = unit(q.map((v, k) => v - p[k])), s = [p[1] * t[2] - p[2] * t[1], p[2] * t[0] - p[0] * t[2], p[0] * t[1] - p[1] * t[0]]; for (const e of [-1, 1]) l.push({ w: 0.55, p: arc(2, u => unit(p.map((v, k) => v + s[k] * e * 0.11 * u + t[k] * 0.05 * u))) }); } return globe(l, 0.5, 0.35, 0.5); },
    puck() { const tilt = p => { const a = -0.28; return p.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]); }, e = (r, y0, a, b) => arc(60, t => { const q = (a + (b - a) * t) * Math.PI; return [r * Math.cos(q), y0 + r * 0.4 * Math.sin(q)]; }), h = 0.36, l = [{ w: 1, p: e(1, -0.2, 0, 2) }, { w: 0.4, p: e(0.8, -0.2, 0, 2) }, { w: 0.4, p: e(0.32, -0.2, 0, 2) }, { w: 1, p: e(1, h - 0.2, 0, 1) }]; for (const s of [-1, 1]) l.push({ w: 1, p: [[s, -0.2], [s, h - 0.2]] }); for (let i = 1; i < 30; i++) { const a = i / 30 * Math.PI, x = Math.cos(a), y = -0.2 + 0.4 * Math.sin(a); l.push({ w: 0.3, p: i % 2 ? [[x, y + 0.05], [x, y + h - 0.05]] : [[x, y + 0.12], [x, y + h - 0.12]] }); } return l.map(o => ({ w: o.w, p: tilt(o.p) })); },
    star() { const s = r => arc(10, t => { const i = Math.round(t * 10), a = (i / 5 - 0.5) * Math.PI + 0.2, q = i % 2 ? r * 0.44 : r; return [q * Math.cos(a), q * Math.sin(a)]; }); return [[1, 1], [0.82, 0.45], [0.66, 0.45], [0.5, 0.45], [0.34, 0.45]].map(([r, w]) => ({ p: s(r), w })); }
  };
  /* only the part of a line inside the page's safe area is drawn */
  function ink(d, pts, w, c) { let run = []; const end = () => { if (run.length > 1) d.ink([run], w, c); run = []; }; for (const p of pts) if (p[0] >= TOP && p[0] <= 612 - TOP && p[1] >= TOP && p[1] <= END) run.push([+p[0].toFixed(1), +p[1].toFixed(1)]); else end(); end(); }
  const picture = (d, kind, x, y, r, w, c) => DRAW[kind]().forEach(l => ink(d, l.p.map(p => [x + p[0] * r, y + p[1] * r]), Math.max(0.6, w * l.w), c));
  /* lines rushing up to it, so it looks like it is flying to the right and up */
  function speed(d, x, y, r, w, c, from, floor) { const a = -0.3, ux = Math.cos(a), uy = Math.sin(a); [[-0.78, 0.55], [-0.46, 0.95], [-0.12, 0.7], [0.2, 1.15], [0.52, 0.8], [0.82, 0.45]].forEach(([v, len], i) => { const s = Math.sqrt(1 - v * v) + 0.1, at = q => [x - ux * q * r - uy * v * r, y - uy * q * r + ux * v * r]; let far = s + len; while (far > s + 0.05 && (at(far)[0] < from || at(far)[1] > floor)) far -= 0.03; if (far > s + 0.1) d.ink([[at(s), at(far)]], i % 2 ? w : w * 0.55, c); }); }
  /* a bounce drawn in evenly spaced dots that get smaller, ending in an arrow */
  function bounce(d, x0, y0, x1, y1, w, c) {
    const h = y1 - y0, path = []; let x = x0; [[0.42, 1], [0.58, 0.8]].forEach(([k, up], i) => { const wide = (x1 - x0) * k; for (let j = 0; j <= 40; j++) { const t = j / 40; path.push([x + wide * t, y1 - h * up * (i ? 4 * t * (1 - t) : 1 - t * t)]); } x += wide; });
    let gone = 0, last = path[0]; const dots = [last]; for (const p of path.slice(1)) { gone += Math.hypot(p[0] - last[0], p[1] - last[1]); last = p; if (gone >= 11) { dots.push(p); gone = 0; } } dots.filter(p => Math.hypot(p[0] - x1, p[1] - y1) > 15).forEach((p, i) => d.ink([[p, p]], w * (1 - i / dots.length * 0.4), c)); d.ink([[[x1 - 12, y1 - 7], [x1, y1 + 1], [x1 + 5, y1 - 14]]], w * 0.55, c);
  }

  /* ---------- words ---------- */
  /* the biggest size at which the words fit in so many lines and so much height */
  function big(d, t, w, h, most, max, min, lh) { for (let s = max; ; s -= 1) { const l = d.wrap(t, s, w, 1); if (s <= min || (l.length <= most && l.length * s * lh <= h && l.every(x => d.width(x, s, 1) <= w))) return { s, l: l.slice(0, most + (s <= min ? 1 : 0)) }; } }
  function name(d, t, x, y, w, h, most, max) { const odd = d.odd(t), lean = odd ? 0 : 0.16, lh = odd ? 1.5 : 1.02, b = big(d, t, w - 14, h, most, max, 20, lh); b.l.forEach((l, i) => d.text(x, y + b.s * ((odd ? 1.05 : 0.8) + i * lh), l, b.s, { b: 1, sk: lean, c: INK, max: w })); return y + b.s * (b.l.length * lh - 0.06); }
  /* who it is for and what it costs, the first thing a parent looks for */
  function hook(c) {
    const g = c.groups, one = v => v.every(x => x) , lo = g.map(x => x.ageMin), hi = g.map(x => x.ageMax), pr = g.map(x => x.price), min = Math.min(...pr), from = pr.some(p => p !== min); if (!g.length) return '';
    const ages = one(lo) && one(hi) ? U.ages({ ageMin: Math.min(...lo), ageMax: Math.max(...hi) }) : one(lo) ? U.ages({ ageMin: Math.min(...lo) }) : one(hi) ? U.ages({ ageMax: Math.max(...hi) }) : '', cost = !min ? (from ? '' : 'free') : (from ? 'from ' : '') + U.money(min), s = [ages, cost].filter(Boolean).join(', '); return s.charAt(0).toUpperCase() + s.slice(1);
  }
  /* a leaning label: the only filled shape on the page, and a small one */
  function tag(d, t, x, y, size, c, w) { if (!t) return y; const s = Math.min(size, Math.floor(size * (w - 34) / Math.max(1, d.width(t, size, 1)))), h = s * 1.75, tw = d.width(t, s, 1) + 26, k = 0.16 * h; d.poly([[x + k, y], [x + tw + k, y], [x + tw, y + h], [x, y + h]], c); d.text(x + 13 + k * 0.3, y + h * 0.68, t, s, { b: 1, sk: 0.16, c: CT.color.on(c), bg: c }); return y + h; }
  function head(d, logo, x, y, w) { const o = org(); let tx = x; if (logo) { const m = 50, k = Math.min(m / logo.pw, m / logo.ph); d.img(x, y + (m - logo.ph * k) / 2, logo.pw * k, logo.ph * k, logo); tx += logo.pw * k + 12; } const room = w - (tx - x); let s = 17; while (s > 12 && d.wrap(o.name, s, room, 1).length > 2) s--; const l = d.wrap(o.name, s, room, 1).slice(0, 3), h = l.length * s * 1.2, y0 = logo ? y + Math.max(0, (50 - h) / 2) : y; l.forEach((t, i) => d.text(tx, y0 + s * (0.85 + i * 1.2), t, s, { b: 1, c: INK, max: room })); return Math.max(logo ? y + 50 : y, y0 + h); }
  /* everything a parent needs to know, as big as the room allows. Groups are left out only if they can't fit even in small letters */
  function facts(d, c, x, w, y, end, o) {
    /* a few words about the camp if there is room for them: whole sentences only */
    const about = (String(c.desc || '').replace(/\s+/g, ' ').match(/[^.!?]+[.!?]+(?=\s|$)|[^.!?]+$/g) || []).reduce((a, t) => ((a + t).length <= 150 ? a + t : a), '').trim();
    const lay = (k, cut, put, more) => {
      let at = y; const say = (t, s, b, gap) => { if (!t) return; for (const l of d.wrap(t, s * k, w, b)) { if (put) d.text(x, at + s * k * 0.82, l, s * k, { b, c: INK }); at += s * k * 1.22; } at += (gap || 0) * k; };
      say(U.range(c.start, c.end), 23, 1, 2); if (c.from) say(U.times(c.from, c.to).replace(/^from/, 'From'), 17, 1, 2); say(c.place, 17, 1); if (c.address && c.address !== c.place) say(c.address, 14); at += 7 * k;
      const gs = cut === null ? c.groups : c.groups.slice(0, cut); gs.forEach(g => { const s = 16 * k, r = g.price ? U.money(g.price) : 'Free', rw = d.width(r, s, 1); if (put) d.line(x, at, x + w, at, 0.8, o.c); at += 5 * k; if (put) d.text(x + w, at + s * 0.88, r, s, { b: 1, right: 1, c: INK }); for (const l of d.wrap(g.name, s, w - rw - 12, 1)) { if (put) d.text(x, at + s * 0.88, l, s, { b: 1, c: INK }); at += s * 1.18; } const own = [U.agesFor(g).replace(/^./, m => m.toUpperCase()), g.start || g.end ? U.range(g.start || c.start, g.end || c.end) : '', g.from ? U.times(g.from, g.to) : ''].filter(Boolean).join(', '); if (own) for (const l of d.wrap(own, 12 * k, w)) { if (put) d.text(x, at + 12 * k * 0.85, l, 12 * k, { c: INK }); at += 12 * k * 1.25; } at += 4 * k; });
      if (gs.length) { if (put) d.line(x, at, x + w, at, 0.8, o.c); at += 6 * k; } if (gs.length < c.groups.length) say('And ' + U.plural(c.groups.length - gs.length, 'more group') + ' on the sign-up page', 13, 1, 4); if (more) { at += 3 * k; say(about, 13.5, 0, 4); } if (c.contact) say('Questions? ' + c.contact, 13); return at;
    };
    let k = 1.4, cut = null; const more = !!about && lay(1, null, 0, 1) <= end; while (k > 0.62 && lay(k, null, 0, more) > end) k -= 0.02; if (lay(k, null) > end) { cut = c.groups.length; while (cut > 0 && lay(k, cut) > end) cut--; } return lay(k, cut, 1, more);
  }
  /* the link in words: the address on one line, then the camp's own part, broken only at a dash */
  function linkLines(d, c, s, top, low) {
    const [host, rest] = P.link(c).replace(/^https?:\/\//, '').split('/c/'), fits = (t, z) => d.width(t, z, 1) <= s, cut = z => { const out = []; let l = '/c/'; for (const b of rest.split(/(?<=-)/)) { if (l !== '/c/' && !fits(l + b, z)) { out.push(l); l = ''; } l += b; } return [host].concat(out, l); }, bad = (z, n) => cut(z).length > n || cut(z).some(l => !fits(l, z));
    top = top || 11.5; low = low || 7; let z = top; while (z > low && bad(z, 2)) z -= 0.1; if (bad(z, 2)) { z = top; while (z > 4 && bad(z, 4)) z -= 0.1; } return { z, l: cut(z), h: cut(z).length * z * 1.22 + 6 };
  }
  function scan(d, c, x, y, s) { d.text(x + s / 2, y + 17, 'Scan to sign up', Math.min(21, 21 * s / d.width('Scan to sign up', 21, 1)), { b: 1, mid: 1, c: INK }); P.qrOn(d, P.link(c), x, y + 27, s); const k = linkLines(d, c, s); k.l.forEach((l, i) => d.text(x + s / 2, y + 33 + s + k.z * (0.9 + i * 1.22), l, k.z, { b: 1, mid: 1, c: INK })); }
  const foot = d => d.text(R, END - 1, 'Sign-up by CampTally', 7, { right: 1, c: '#6b655b' });

  /* ---------- the three designs ---------- */
  /* a long list of groups gets the room: the picture or the numbers shrink instead */
  const MAKE = {
    ball(d, c, logo, o) {
      const x = 462, y = 166, r = 144; speed(d, x, y, r, 5, o.c, 296, 304); picture(d, o.pic, x, y, r, 4.2, o.c); const hy = head(d, logo, L, 32, 214); tag(d, hook(c), L, Math.max(hy + 16, 206), 19, o.c, 250);
      const ny = name(d, c.name, L, 318, R - L, 152, 3, 80) + 20, s = 158, qx = R - s, qy = END - 14 - linkLines(d, c, s).h - s - 27; scan(d, c, qx, qy, s); if (qy - ny > 40) bounce(d, qx - 14, ny + 6, qx + s / 2, qy - 6, 8, o.c); facts(d, c, L, qx - L - 34, ny, END - 6, o); foot(d);
    },
    dates(d, c, logo, o) {
      const a = c.start, b = c.end || a, M = z => U.day(z).replace(/^\w+,? /, '').split(' ')[0].toUpperCase(), D = z => String(+z.slice(8)), same = a.slice(0, 7) === b.slice(0, 7), nums = a === b ? D(a) : same ? D(a) + '\u2013' + D(b) : '', rows = same ? [nums] : [M(a) + ' ' + D(a), '\u2013 ' + M(b) + ' ' + D(b)];
      head(d, logo, L, 30, 360); const bx = same ? 508 : 522, by = same ? 84 : 68, br = same ? 58 : 46; picture(d, o.pic, bx, by, br, 2.8, o.c); speed(d, bx, by, br, 3.4, o.c, 390, 150); let y = same ? 96 : 122;
      if (same) { d.text(L, y + 46, M(a) + ' ' + a.slice(0, 4), 46, { b: 1, sk: 0.16, c: INK }); y += 58; }
      const lots = c.groups.length > 6; let z = same ? (lots ? 150 : 236) : lots ? 84 : 106; while (rows.some(t => d.width(t, z, 1) + z * 0.16 + 22 > R - L)) z -= 2; rows.forEach(t => { const w = d.width(t, z, 1) + z * 0.13 + 18, x = same ? L + (R - L - w) / 2 : L; [[18, o.soft2], [9, o.soft]].forEach(([k, col]) => d.text(x + k, y + z * 0.74 + k * 0.7, t, z, { b: 1, sk: 0.16, out: 2.4, c: col })); d.text(x, y + z * 0.74, t, z, { b: 1, sk: 0.16, out: 5, c: o.c }); y += z * (same ? 0.84 : 0.9); }); y += same ? 16 : 8;
      const ny = name(d, c.name, L, y, R - L, Math.min(110, 470 - y), 2, 52) + 14, ty = tag(d, hook(c), L, ny, 19, o.c, R - L) + 18, s = 158, qx = R - s, qy = END - 14 - linkLines(d, c, s).h - s - 27; scan(d, c, qx, qy, s); facts(d, c, L, qx - L - 34, ty, END - 6, o); foot(d);
    },
    tabs(d, c, logo, o) {
      const n = 8, th = 146, room = 72, ty = END - th, tw = (612 - 2 * TOP) / n, t = P.link(c).replace(/^https?:\/\//, ''), odd = d.odd(c.name); d.ink(Array.from({ length: 72 }, (_, i) => [[TOP + i * 8, ty], [TOP + i * 8 + 4, ty]]), 0.8, '#6b655b');
      for (let i = 0; i < n; i++) { const x = TOP + i * tw; if (i) d.ink(Array.from({ length: 18 }, (_, j) => [[x, ty + j * 8], [x, ty + j * 8 + 4]]), 0.8, '#6b655b'); P.qrOn(d, P.link(c), x + (tw - 58) / 2, END - 62, 58); const rows = []; for (const [w, z, b, most] of [[odd ? 'Sign up' : c.name, 8, 1, 2], [U.range(c.start, c.end), 7.5, 0, 1]]) { let q = z; while (q > 5 && (d.wrap(w, q, room, b).length > most || d.wrap(w, q, room, b).some(l => d.width(l, q, b) > room))) q -= 0.2; d.wrap(w, q, room, b).forEach(l => rows.push([l, q, b])); } const k = linkLines(d, c, room, 7.5, 4.8); k.l.forEach(l => rows.push([l, k.z, 1])); const step = Math.min(11, 62 / rows.length); rows.forEach(([w, z, b], j) => d.text(x + tw / 2 + (j - (rows.length - 1) / 2) * step + z * 0.35, END - 68, w, z, { b, rot: 90, c: INK })); }
      const lots = c.groups.length > 6, x = lots ? 502 : 478, y = lots ? 100 : 128, r = lots ? 80 : 108, up = lots ? 58 : 0; speed(d, x, y, r, 4.4, o.c, 312, 232 - up); picture(d, o.pic, x, y, r, 3.6, o.c); const hy = head(d, logo, L, 30, 250); tag(d, hook(c), L, Math.max(hy + 14, 168 - up), 19, o.c, 270); const ny = name(d, c.name, L, 250 - up, R - L, lots ? 90 : 120, 2, 74) + 18, s = 140, qx = R - s, qy = ty - 14 - linkLines(d, c, s).h - s - 27; scan(d, c, qx, qy, s); facts(d, c, L, qx - L - 30, ny, ty - 8, o);
    }
  };
  const soft = (c, k) => '#' + [1, 3, 5].map(i => Math.round(parseInt(c.substr(i, 2), 16) * (1 - k) + 255 * k).toString(16).padStart(2, '0')).join('');
  function make(c, logo, set) { const d = CT.pdf.doc({ title: c.name }), k = set.ink === 'black' ? INK : CT.color.fit(org().color, false).acc; d.page(); MAKE[set.look](d, c, logo, { pic: set.pic, c: k, soft: soft(k, 0.45), soft2: soft(k, 0.72) }); return d; }

  /* the design and ink picked last time are picked again. The picture follows the camp's name until someone chooses another for that camp */
  const chosen = c => { const s = st().poster || {}, has = (l, v) => l.some(x => x[0] === v); return { look: has(LOOKS, s.look) ? s.look : 'ball', pic: has(PICS, (s.pics || {})[c.id]) ? s.pics[c.id] : guess(c.name + ' ' + org().name + ' ' + (c.desc || '')) || 'star', ink: s.ink === 'black' ? 'black' : 'club' }; };
  const open = (c, b) => busy(b, async () => {
    const logo = await P.logoPic(org().logo), png = P.qrPng(P.link(c)), note = (c.status === 'open' ? '' : '<b>Sign-up isn\'t open yet.</b> Until it is, people who scan this can\'t sign up. ') + 'Drawn in lines, so it prints with little ink. Change the camp and the poster changes too.';
    const draw = focus => {
      const s = chosen(c); P.preview('Poster and QR code', note, make(c, logo, s), P.file(c, 'poster'), F.seg('poLook', 'Design', LOOKS, s.look) + '<label class="fl" for="poPic">Picture</label><select class="field" id="poPic">' + PICS.map(p => '<option value="' + p[0] + '"' + (p[0] === s.pic ? ' selected' : '') + '>' + p[1] + '</option>').join('') + '</select>' + F.seg('poInk', 'Ink', [['club', 'Club colour'], ['black', 'Black only']], s.ink) + '<div style="height:14px"></div>'); wireForm($('#sheetBody'));
      const e = document.createElement('div'); e.innerHTML = '<button class="btn" id="prQr" style="margin-top:10px">Save only the QR code</button>'; $('#prSave').after(e); $('#prQr').onclick = async () => { if (await download(P.file(c, 'qr').replace('.pdf', '.png'), png, 'image/png')) toast('QR code saved'); };
      for (const [id, k] of [['poLook', 'look'], ['poPic', 'pic'], ['poInk', 'ink']]) $('#' + id).addEventListener('change', () => { const p = st().poster || {}, v = F.val(id); st().poster = Object.assign({}, p, k === 'pic' ? { pics: Object.assign({}, p.pics, { [c.id]: v }) } : { [k]: v }); save(); draw(id); }); if (focus) { const q = $('#' + focus); (q.matches('select') ? q : $('[aria-checked=true]', q)).focus({ preventScroll: true }); }
    }; draw();
  });
  CT.poster = { open, make, LOOKS, PICS, guess };
})();
