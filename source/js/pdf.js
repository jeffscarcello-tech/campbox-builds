/* CampTally PDF writer, no outside library. Adapted from RosterPulse pdf.js (read only original). A document is a list of pages, and a
   page is a list of simple marks (words, boxes, lines, pictures). The same marks draw the preview on screen, so what you see is what
   you save. Measures are points (72 to an inch) from the top left. Letters outside Western Europe are drawn as small pictures. */
(function (root) {
  'use strict';
  const CT = root.CT, U = CT.u;
  const N = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
  const B = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];
  /* the PDF letter set (Windows-1252) above plain ASCII and Latin-1, with each letter's width */
  const X = { '\u20ac': [128, 556], '\u201a': [130, 278], '\u0192': [131, 556], '\u201e': [132, 500], '\u2026': [133, 1000], '\u0160': [138, 667], '\u0152': [140, 1000], '\u017d': [142, 611], '\u2018': [145, 278], '\u2019': [146, 278], '\u201c': [147, 500], '\u201d': [148, 500], '\u2022': [149, 350], '\u2013': [150, 556], '\u2014': [151, 1000], '\u2122': [153, 1000], '\u0161': [154, 556], '\u0153': [156, 944], '\u017e': [158, 500], '\u0178': [159, 667] };
  const OWN = { '\u0142': 'l', '\u0141': 'L', '\u0111': 'd', '\u0110': 'D', '\u0131': 'i', '\u2212': '-', '\u2010': '-', '\u2011': '-', '\u2713': 'ok', '\u00a0': ' ', '\u202f': ' ', '\u2009': ' ', '\t': ' ', '\r': '' };
  const has = c => (c >= ' ' && c <= '~') || (c >= '\u00a1' && c <= '\u00ff') || X[c];
  /* words the PDF fonts can write: letters they have stay, accents they lack come off (c with caron becomes c) */
  const tidy = s => [...String(s == null ? '' : s).normalize('NFC')].map(c => { if (has(c)) return c; if (OWN[c] !== undefined) return OWN[c]; const p = c.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); return p && [...p].every(has) ? p : /[\u0000-\u001f\u200b-\u200f\ufe0f]/.test(c) ? '' : c; }).join('');
  const odd = s => [...s].some(c => !has(c));
  const cvs = () => { if (!root.document) return null; const c = root.document.createElement('canvas'); return c.getContext && c; }, font = (size, b) => (b ? '700 ' : '400 ') + size + 'px Helvetica,Arial,sans-serif'; let mc = null;
  const wide = (s, size, b) => { mc = mc || cvs(); if (!mc) return [...s].length * size * 0.8; const g = mc.getContext('2d'); g.font = font(size, b); return g.measureText(s).width; };
  const w1 = (c, b) => { if (X[c]) return X[c][1]; const n = c.charCodeAt(0); if (n >= 32 && n <= 126) return (b ? B : N)[n - 32]; const p = c.normalize('NFD').charCodeAt(0); return p >= 32 && p <= 126 && p !== n ? (b ? B : N)[p - 32] : { '\u00c6': 1000, '\u00e6': 889, '\u00d8': 778, '\u00f8': 611, '\u00df': 611 }[c] || 556; };
  const width = (s, size, b) => { s = tidy(s); if (odd(s)) return wide(s, size, b); let w = 0; for (const c of s) w += w1(c, b); return w * size / 1000; };
  const fit = (s, size, max, b) => { s = tidy(s); if (width(s, size, b) <= max) return s; let a = [...s]; while (a.length > 1 && width(a.join('') + '\u2026', size, b) > max) a = a.slice(0, -1); return a.join('').trimEnd() + '\u2026'; };
  function wrap(s, size, max, b) {
    const out = []; for (const para of String(s == null ? '' : s).split('\n')) { let line = '';
      for (let w of tidy(para).split(' ')) { const t = line ? line + ' ' + w : w; if (width(t, size, b) <= max) { line = t; continue; } if (line) out.push(line); while (width(w, size, b) > max) { let n = 1; const a = [...w]; while (n < a.length && width(a.slice(0, n + 1).join(''), size, b) <= max) n++; if (n >= a.length) break; out.push(a.slice(0, n).join('')); w = a.slice(n).join(''); } line = w; } out.push(line); }
    return out;
  }
  /* words in other alphabets, as a sharp little picture */
  function inkPic(s, size, b, rgb, bg) { const c = cvs(); if (!c) return null; const k = 4, w = Math.ceil(wide(s, size, b)) + 2, h = Math.ceil(size * 1.5); c.width = w * k; c.height = h * k; const g = c.getContext('2d'); g.scale(k, k); g.fillStyle = bg || '#ffffff'; g.fillRect(0, 0, w, h); g.fillStyle = rgb || '#000000'; g.font = font(size, b); g.fillText(s, 0, size * 1.1); return { data: c.toDataURL('image/jpeg', 0.92), pw: c.width, ph: c.height, w, h }; }

  function doc(o) {
    const W = o.landscape ? 792 : 612, H = o.landscape ? 612 : 792, M = 36, pages = []; let pg = null;
    const d = { W, H, M, y: M, pages, width, fit, wrap, odd: s => odd(tidy(s)),
      page() { pg = []; pages.push(pg); d.y = M; return d; },
      text(x, y, s, size, t) { t = t || {}; s = t.max ? fit(s, size, t.max, t.b) : tidy(s); if (!s) return d; const w = width(s, size, t.b); if (t.mid) x -= w / 2; if (t.right) x -= w; if (odd(s)) { const p = inkPic(s, size, t.b, t.c, t.bg); if (p) { pg.push(['img', x, y - size * 1.1, p.w, p.h, p, s]); return d; } s = [...s].map(c => (has(c) ? c : '?')).join(''); } pg.push(['txt', x, y, s, size, !!t.b, t.c || '#000000'].concat(t.sk || t.rot || t.out ? [{ sk: t.sk || 0, rot: (t.rot || 0) * Math.PI / 180, out: t.out || 0 }] : [])); return d; },
      /* a filled shape */
      poly(pts, c) { pg.push(['poly', pts, c]); return d; },
      box(x, y, w, h, c) { pg.push(['box', x, y, w, h, c]); return d; },
      line(x1, y1, x2, y2, w, c) { pg.push(['ink', [[[x1, y1], [x2, y2]]], w || 0.6, c || '#c9c4bb']); return d; },
      ink(lines, w, c) { pg.push(['ink', lines, w, c || '#14213d']); return d; },
      img(x, y, w, h, p) { pg.push(['img', x, y, w, h, p, '']); return d; },
      need(h) { if (d.y + h > H - M - 14) { d.page(); return true; } return false; },
      para(s, size, t) { t = t || {}; const x = t.x || M, m = t.w || W - 2 * M, lh = size * 1.35; for (const l of wrap(s, size, m, t.b)) { d.need(lh); d.text(x, d.y + size, l, size, t); d.y += lh; } d.y += t.gap === undefined ? 6 : t.gap; return d; },
      /* text can lean (sk), turn left by rot degrees, or be hollow: white inside with a line of out points around it */
      /* cols: [heading, share of the width, bold]. Nothing is cut short: a phone number or who may pick up has to be there in full. ruled: tall empty rows to write in */
      table(cols, rows, t) {
        t = t || {}; const size = t.size || 9, pad = 4, sum = cols.reduce((a, c) => a + c[1], 0), ws = cols.map(c => c[1] / sum * (W - 2 * M)), lh = size * 1.25;
        const head = () => { d.box(M, d.y, W - 2 * M, size + 9, '#e9e5dd'); let x = M; cols.forEach((c, i) => { d.text(x + pad, d.y + size + 3, c[0], size - 0.5, { b: 1, max: ws[i] - pad * 2, bg: '#e9e5dd' }); x += ws[i]; }); d.y += size + 9; };
        d.need(size + 9 + 40); head();
        for (const r of rows) {
          const cells = r.map((c, i) => { return wrap(c, size, ws[i] - pad * 2, cols[i][2]); }), h = Math.max(t.row || 0, Math.max(...cells.map(l => l.length)) * lh + 7);
          if (d.need(h)) { if (t.again) t.again(); head(); } let x = M; cells.forEach((l, i) => { l.forEach((s, j) => d.text(x + pad, d.y + size + 2.5 + j * lh + (t.row ? (h - l.length * lh) / 2 - 2 : 0), s, size, { b: cols[i][2] })); x += ws[i]; if (t.grid && i < cols.length - 1) d.line(x, d.y, x, d.y + h); }); d.y += h; d.line(M, d.y, W - M, d.y);
        }
        d.y += 10; return d;
      },
      /* one page as a picture for the screen */
      svg(i) {
        const n = v => +v.toFixed(2); const turn = m => { const t = m[7]; if (!t) return ' x="' + n(m[1]) + '" y="' + n(m[2]) + '" fill="' + m[6] + '"'; const c = Math.cos(t.rot), s = Math.sin(t.rot); return ' transform="matrix(' + [c, -s, s - t.sk * c, c + t.sk * s].map(v => +v.toFixed(4)).concat(n(m[1]), n(m[2])).join(' ') + ')"' + (t.out ? ' fill="#ffffff" stroke="' + m[6] + '" stroke-width="' + t.out + '" stroke-linejoin="round"' : ' fill="' + m[6] + '"'); }; return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Page ' + (i + 1) + ' of ' + pages.length + '"><rect width="' + W + '" height="' + H + '" fill="#fff"/>' + withFoot(i).map(m => (m[0] === 'txt' ? '<text' + turn(m) + ' font-size="' + m[4] + 'px"' + (m[5] ? ' font-weight="700"' : '') + '>' + U.esc(m[3]) + '</text>' : m[0] === 'poly' ? '<polygon fill="' + m[2] + '" points="' + m[1].map(p => n(p[0]) + ',' + n(p[1])).join(' ') + '"/>' : m[0] === 'box' ? '<rect x="' + n(m[1]) + '" y="' + n(m[2]) + '" width="' + n(m[3]) + '" height="' + n(m[4]) + '" fill="' + m[5] + '"/>' : m[0] === 'img' ? '<image x="' + n(m[1]) + '" y="' + n(m[2]) + '" width="' + n(m[3]) + '" height="' + n(m[4]) + '" href="' + m[5].data + '"/>' : m[1].map(l => '<polyline fill="none" stroke="' + m[3] + '" stroke-width="' + m[2] + '" stroke-linecap="round" stroke-linejoin="round" points="' + l.map(p => n(p[0]) + ',' + n(p[1])).join(' ') + '"/>').join(''))).join('') + '</svg>';
      },
      bytes: () => write(d, o, withFoot)
    };
    /* the page number is known only when all pages are there */
    function withFoot(i) { if (o.foot === undefined) return pages[i]; const was = pg, l = pages[i].slice(); pg = l; d.text(M, H - 20, o.foot, 7.5, { c: '#6b655b', max: W - 2 * M - 80 }); d.text(W - M, H - 20, 'Page ' + (i + 1) + ' of ' + pages.length, 7.5, { c: '#6b655b', right: 1 }); pg = was; return l; }
    return d;
  }
  /* ---------- the file itself: a catalog, the pages, two built-in fonts, pictures, and what is on each page ---------- */
  const rgb = h => [1, 3, 5].map(i => (parseInt(h.substr(i, 2), 16) / 255).toFixed(3)).join(' '), enc = s => [...s].map(c => (X[c] ? String.fromCharCode(X[c][0]) : c)).join('').replace(/[\\()]/g, '\\$&');
  function write(d, o, marks) {
    const objs = [], add = s => objs.push(s), cat = add(''), pgs = add(''), f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'), f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'), kids = [], pics = new Map(), n = v => +v.toFixed(2), H = d.H;
    const pic = p => { if (!pics.has(p.data)) { const b = root.atob(p.data.split(',')[1]); pics.set(p.data, add('<< /Type /XObject /Subtype /Image /Width ' + p.pw + ' /Height ' + p.ph + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + b.length + ' >>\nstream\n' + b + '\nendstream')); } return pics.get(p.data); };
    d.pages.forEach((_, i) => {
      const used = {}, body = marks(i).map(m => {
        if (m[0] === 'txt' && m[7]) { const t = m[7], c = Math.cos(t.rot), s = Math.sin(t.rot); return 'q ' + (t.out ? '1 1 1 rg ' + rgb(m[6]) + ' RG 1 j ' + t.out + ' w ' : rgb(m[6]) + ' rg ') + 'BT /' + (m[5] ? 'F2 ' : 'F1 ') + m[4] + ' Tf ' + (t.out ? '2 Tr ' : '') + [c, s, t.sk * c - s, t.sk * s + c].map(v => +v.toFixed(4)).concat(n(m[1]), n(H - m[2])).join(' ') + ' Tm (' + enc(m[3]) + ') Tj ET Q'; }
        if (m[0] === 'poly') return rgb(m[2]) + ' rg ' + m[1].map((p, j) => n(p[0]) + ' ' + n(H - p[1]) + (j ? ' l' : ' m')).join(' ') + ' h f';
        if (m[0] === 'txt') return rgb(m[6]) + ' rg BT /' + (m[5] ? 'F2 ' : 'F1 ') + m[4] + ' Tf ' + n(m[1]) + ' ' + n(H - m[2]) + ' Td (' + enc(m[3]) + ') Tj ET';
        if (m[0] === 'box') return rgb(m[5]) + ' rg ' + n(m[1]) + ' ' + n(H - m[2] - m[4]) + ' ' + n(m[3]) + ' ' + n(m[4]) + ' re f';
        if (m[0] === 'img') { const k = pic(m[5]); used['I' + k] = k; return 'q ' + n(m[3]) + ' 0 0 ' + n(m[4]) + ' ' + n(m[1]) + ' ' + n(H - m[2] - m[4]) + ' cm /I' + k + ' Do Q'; }
        return rgb(m[3]) + ' RG 1 J 1 j ' + m[2] + ' w ' + m[1].map(l => (l.length === 1 ? [l[0], l[0]] : l).map((p, j) => n(p[0]) + ' ' + n(H - p[1]) + (j ? ' l' : ' m')).join(' ')).join(' ') + ' S';
      }).join('\n');
      const c = add('<< /Length ' + body.length + ' >>\nstream\n' + body + '\nendstream');
      kids.push(add('<< /Type /Page /Parent ' + pgs + ' 0 R /MediaBox [0 0 ' + d.W + ' ' + H + '] /Resources << /Font << /F1 ' + f1 + ' 0 R /F2 ' + f2 + ' 0 R >> /XObject << ' + Object.keys(used).map(k => '/' + k + ' ' + used[k] + ' 0 R').join(' ') + ' >> >> /Contents ' + c + ' 0 R >>'));
    });
    objs[cat - 1] = '<< /Type /Catalog /Pages ' + pgs + ' 0 R >>'; objs[pgs - 1] = '<< /Type /Pages /Kids [' + kids.map(k => k + ' 0 R').join(' ') + '] /Count ' + kids.length + ' >>';
    const parts = ['%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'], offs = []; let at = parts[0].length; const put = s => { parts.push(s); at += s.length; }; objs.forEach((s, i) => { offs.push(at); put((i + 1) + ' 0 obj\n' + s + '\nendobj\n'); }); const xref = at;
    const t = tidy(o.title || 'CampTally'); put('xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + offs.map(v => String(v).padStart(10, '0') + ' 00000 n \n').join('') + 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root ' + cat + ' 0 R /Info ' + '<< /Producer (CampTally) /Title (' + enc([...t].map(c => (has(c) ? c : '?')).join('')) + ') >> >>\nstartxref\n' + xref + '\n%%EOF\n');
    const all = parts.join(''), out = new Uint8Array(all.length); for (let i = 0; i < all.length; i++) out[i] = all.charCodeAt(i) & 255; return out;
  }
  CT.pdf = { doc, width, wrap, fit, tidy };

  /* the waiver a family signed: their record with the signature, used by the organizer and by the parent */
  CT.signedRecord = (d, s, no) => {
    d.need(118); const M = d.M, y = d.y, R = d.W - M - 190; d.text(M, y + 12, (no ? no + '. ' : '') + s.name + ' (' + s.rel + ')', 11, { b: 1, max: R - M - 10 }); let yy = y + 27; const row = t => { for (const l of d.wrap(t, 9.5, R - M - 10).slice(0, 4)) { d.text(M, yy, l, 9.5); yy += 13; } };
    row('Signed for: ' + s.kids.join(', ')); row('On ' + U.when(s.at)); if (s.typed) row('Signed by typing their name.'); if (s.restored) row('Restored from a backup file, so it isn\'t the original record.');
    if (!s.typed && s.strokes && s.strokes.length) { const k = 0.19; d.ink(s.strokes.map(l => (l.length === 1 ? [l[0], l[0]] : l).map(p => [R + Math.max(0, Math.min(1000, +p[0] || 0)) * k, y + 4 + Math.max(0, Math.min(400, +p[1] || 0)) * k])), 1.4); } d.line(R, y + 82, R + 190, y + 82); d.y = Math.max(yy, y + 90) + 4; d.line(M, d.y, d.W - M, d.y); d.y += 8;
  };
})(typeof window !== 'undefined' ? window : globalThis);
