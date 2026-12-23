/* CampTally helpers shared by the organizer app and the parent page: safe text, money, dates, fetch, colours. */
(function (root) {
  'use strict';
  const CT = root.CT = root.CT || {};
  const pad = n => (n < 10 ? '0' : '') + n, MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const D = d => { const [y, m, x] = d.split('-').map(Number); return new Date(y, m - 1, x); };   // a plain day, never shifted by a time zone
  const U = CT.u = {
    esc: t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    plural: (n, one, many) => n.toLocaleString('en-CA') + ' ' + (n === 1 ? one : many || one + 's'),
    /* 12500 -> "$125", 12550 -> "$125.50" */
    money: c => '$' + (c / 100).toLocaleString('en-CA', c % 100 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : {}),
    /* "$1,250.5" -> 125050; anything that is not an amount -> null */
    cents: t => { const s = String(t).replace(/[$,\s]/g, ''); return /^\d{1,5}(\.\d{1,2})?$/.test(s) ? Math.round(parseFloat(s) * 100) : null; },
    today: () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); },
    day: (d, noWd) => { if (!d) return ''; const x = D(d); return (noWd ? '' : WD[x.getDay()] + ', ') + MON[x.getMonth()] + ' ' + x.getDate(); },
    dayY: d => (d ? U.day(d) + ', ' + d.slice(0, 4) : ''),
    /* "Jul 6 to 10, 2027", "Jul 30 to Aug 3, 2027", "Mon, Jul 6, 2027" */
    range: (a, b) => { if (!a) return ''; if (!b || a === b) return U.dayY(a); const x = D(a), y = D(b), sy = a.slice(0, 4) === b.slice(0, 4); return MON[x.getMonth()] + ' ' + x.getDate() + (sy ? '' : ', ' + a.slice(0, 4)) + ' to ' + (sy && x.getMonth() === y.getMonth() ? '' : MON[y.getMonth()] + ' ') + y.getDate() + ', ' + b.slice(0, 4); },
    time: t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return (h % 12 || 12) + (m ? ':' + pad(m) : '') + (h < 12 ? '\u00a0am' : '\u00a0pm'); },
    times: (a, b) => (a && b ? U.time(a) + ' to ' + U.time(b) : a ? 'from ' + U.time(a) : ''),
    ages: g => (g.ageMin && g.ageMax ? (g.ageMin === g.ageMax ? 'age ' + g.ageMin : 'ages ' + g.ageMin + ' to ' + g.ageMax) : g.ageMin ? 'ages ' + g.ageMin + ' and up' : g.ageMax ? 'up to age ' + g.ageMax : ''),
    /* ages, unless the group's own name already says them */
    agesFor: g => { const a = U.ages(g); return a && !g.name.toLowerCase().includes(a) ? a : ''; },
    and: l => (l.length < 3 ? l.join(' and ') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1]),
    /* how old someone born on dob is on a given day */
    age: (dob, on) => { const [y, m, d] = dob.split('-').map(Number), [Y, M, X] = on.split('-').map(Number); return Y - y - (M < m || (M === m && X < d) ? 1 : 0); },
    when: ms => { const d = new Date(ms); return MON[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear() + ' at ' + (d.getHours() % 12 || 12) + ':' + pad(d.getMinutes()) + (d.getHours() < 12 ? ' am' : ' pm'); },
    /* "Thu, Dec 24 at 3:05 pm", for a time a few days away */
    soon: ms => { const x = new Date(ms); return WD[x.getDay()] + ', ' + U.when(ms).replace(/, \d{4}/, ''); },
    nth: n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'),
    hex: n => [...crypto.getRandomValues(new Uint8Array(n))].map(x => x.toString(16).padStart(2, '0')).join(''),
    /* a request that never hangs: gives up after 25 seconds. Rejects only when there was no usable answer */
    fetchJson(path, opt, token) {
      const c = new AbortController(), t = setTimeout(() => c.abort(), (opt && opt.wait) || 25000), h = { 'Content-Type': 'application/json' }; if (token) h.Authorization = 'Bearer ' + token;
      return fetch(path, { method: (opt && opt.method) || 'GET', headers: h, body: opt && opt.body !== undefined ? JSON.stringify(opt.body) : undefined, cache: 'no-store', signal: c.signal })
        .then(r => r.text().then(x => { let j; try { j = JSON.parse(x); } catch (e) { throw new Error('not_json'); } j._status = r.status; return j; })).finally(() => clearTimeout(t));
    },
    copy(text) { if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).then(() => true, () => U.copyOld(text)); return Promise.resolve(U.copyOld(text)); },
    /* hands a file to the phone's share menu, or saves it on a computer. Call it straight from a tap, or the menu may not open */
    async download(name, data, type) {
      const f = new File([data], name, { type }); if (navigator.canShare && navigator.canShare({ files: [f] }) && /iPhone|iPad|Android/.test(navigator.userAgent)) { try { await navigator.share({ files: [f] }); return true; } catch (e) { if (e.name === 'AbortError') return false; } }
      const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000); return true;
    },
    copyOld(text) { const a = document.createElement('textarea'); a.value = text; a.style.cssText = 'position:fixed;top:0;opacity:0'; document.body.appendChild(a); a.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (e) {} a.remove(); return ok; },
    /* a drawn signature as a picture made of lines */
    sig: s => '<svg class="sigbox" viewBox="0 0 1000 400" role="img" aria-label="Signature">' + (s || []).map(l => '<polyline fill="none" stroke="#14213d" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" points="' + (l.length === 1 ? [l[0], l[0]] : l).map(p => (+p[0]) + ',' + (+p[1])).join(' ') + '"/>').join('') + '</svg>'
  };
  /* a club's colour, made light or dark enough that text can always be read on it and with it */
  const rgb = h => [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16)), hexc = r => '#' + r.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
  const lum = h => { const [r, g, b] = rgb(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  CT.color = {
    ratio,
    on: h => (ratio(h, '#ffffff') >= 4.5 ? '#ffffff' : ratio(h, '#101010') >= 4.5 ? '#101010' : '#000000'),
    fit(h, dark) {
      if (!/^#[0-9a-fA-F]{6}$/.test(h)) h = '#1d5fbf'; const bgs = dark ? ['#11100e', '#1b1917', '#272421'] : ['#f5f3ef', '#ffffff', '#efebe4'], to = dark ? 255 : 0, c = rgb(h);
      for (let k = 0; k <= 1.0001; k += 0.04) { const x = hexc(c.map(v => v + (to - v) * k)); if (bgs.every(b => ratio(x, b) >= 4.6)) return { acc: x, onacc: CT.color.on(x) }; }
      return { acc: dark ? '#ffffff' : '#000000', onacc: dark ? '#000000' : '#ffffff' };
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
