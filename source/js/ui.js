/* CampTally organizer app: saved state, theme, toasts, pop-ups and form pieces. Adapted from CrankPulse js/app.js (read only original). */
(function () {
  'use strict';
  const U = CT.u, KEY = 'ct_state', $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const fresh = () => ({ v: 1, token: null, user: null, orgs: [], org: null, invites: [], start: true, boss: false, theme: 'auto', text: '', payHow: 'etransfer', camps: null, detail: {}, updSeen: null, updTo: null, updTries: 0 });
  let st = fresh(); try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && s.v === 1) st = Object.assign(fresh(), s); } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };

  function applyTheme() {
    const t = st.theme === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : st.theme;
    document.documentElement.dataset.theme = t; document.documentElement.dataset.text = st.text || ''; $('meta[name=theme-color]').content = t === 'dark' ? '#11100e' : '#f5f3ef';
  }
  applyTheme(); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
  /* iPhone Home Screen app. The status bar is an ordinary solid one ("default" in index.html): a see-through one makes iOS blur the top
     of the app and start it one status bar short. iOS reads that only when the icon is added, so an older icon still starts short:
     nothing is drawn below innerHeight, so never lay anything out past it. The root's height in base.css makes iOS give the full
     height, usually within a second. Until then the tabs sit just above the strip, need no room for the home bar, and the strip
     takes their colour. With the solid bar the page starts below it, --sat is 0 and nothing is short. */
  function shortScreen() { const root = document.documentElement, sat = parseFloat(getComputedStyle(root).getPropertyValue('--sat')) || 0, g = screen.height - innerHeight; root.classList.toggle('short', navigator.standalone === true && innerHeight > innerWidth && sat >= 20 && g >= 20 && g <= 70); }
  shortScreen(); addEventListener('resize', shortScreen); addEventListener('pageshow', shortScreen);

  /* a see-through status bar takes up room at the top of an upright Home Screen app, a solid one doesn't: that tells an old icon from a new one */
  const oldIcon = () => navigator.standalone === true && innerHeight > innerWidth && (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sat')) || 0) >= 20;
  /* iOS looks for the bar at the top again when the page scrolls, and this page never does: so move it 1 px and back as the app opens.
     Nothing is seen to move, because #app is pinned */
  let nudging = 0; function nudge() {
    const root = document.documentElement; if (nudging || navigator.standalone !== true || oldIcon() || innerHeight < innerWidth || document.hidden || scrollY > 0 || /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName)) return;
    nudging = 1; root.classList.add('nudge'); void root.offsetHeight; scrollTo(0, 1); requestAnimationFrame(() => { scrollTo(0, 0); requestAnimationFrame(() => { root.classList.remove('nudge'); nudging = 0; }); });
  }
  const nudges = () => { setTimeout(nudge, 60); setTimeout(nudge, 400); }; addEventListener('pageshow', nudges); new MutationObserver(nudges).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); document.addEventListener('visibilitychange', () => { if (!document.hidden) nudges(); });

  let toastT; function toast(m, ms) { const t = $('#toast'); t.textContent = m; t.classList.toggle('top', isOpen()); t.style.display = 'block'; clearTimeout(toastT); toastT = setTimeout(() => { t.style.display = 'none'; }, ms || 2600); }

  /* ---------- pop-ups. The X, a tap outside and Escape only ever close: they never send, create or delete. If something was
     typed, they ask first, so a slip can't lose it. ---------- */
  let was = '', back = null, after = null;
  const isOpen = () => $('#sheet').style.display === 'flex';
  const vals = () => $$('#sheetBody input,#sheetBody select,#sheetBody textarea').filter(e => !e.dataset.nokeep).map(e => e.value).concat($$('#sheetBody [aria-checked]:not([data-nokeep])').map(e => e.getAttribute('aria-checked'))).join('\u0001');
  function sheet(html, opt) {
    if (!isOpen()) back = document.activeElement; after = (opt && opt.onClose) || null;
    const b = $('#sheetBody'), t = $('#shT'); b.innerHTML = html; $('#toast').style.display = 'none'; $('#keep').hidden = true; $('#sheet').style.display = 'flex'; b.scrollTop = 0; was = vals();
    /* the title stays in view beside the X, so the X never sits on top of anything */
    const h = $('h3', b); t.textContent = h ? h.textContent : ''; if (h) h.remove(); $('#sheetBox').setAttribute('aria-label', t.textContent); t.focus({ preventScroll: true });
    $$('[data-close]', b).forEach(e => { e.onclick = closeSheet; });
    wireForm(b);
  }
  function closeSheet() { if (!isOpen()) return; $('#sheet').style.display = 'none'; $('#sheetBody').innerHTML = ''; if (back && back.isConnected) back.focus({ preventScroll: true }); const f = after; after = null; if (f) f(); }
  function askClose() { if (!isOpen()) return; if (vals() === was) return closeSheet(); $('#keep').hidden = false; $('#kpYes').focus(); }
  $('#shX').onclick = askClose; $('#kpNo').onclick = closeSheet; $('#kpYes').onclick = () => { $('#keep').hidden = true; };
  $('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet') askClose(); });
  addEventListener('keydown', e => { if (e.key === 'Escape') askClose(); });
  /* a yes or no question; the yes button says what it does */
  function ask(title, text, yes, fn, bad) { sheet('<h3>' + U.esc(title) + '</h3><p>' + text + '</p><p class="fe" id="akE" role="alert"></p><div class="row"><button class="btn" data-close>Cancel</button><button class="btn ' + (bad ? 'bad' : 'pri') + '" id="akY">' + U.esc(yes) + '</button></div>'); $('#akY').onclick = () => fn($('#akY'), m => { const e = $('#akE'); if (e) e.textContent = m; }); }

  /* ---------- form pieces: each has a label and a place for its own error ---------- */
  const F = {
    text(id, label, v, o) { o = o || {}; const at = 'id="' + id + '" class="field' + (o.cls ? ' ' + o.cls : '') + '" aria-describedby="' + id + 'E"' + (o.ph ? ' placeholder="' + U.esc(o.ph) + '"' : '') + (o.max ? ' maxlength="' + o.max + '"' : '') + (o.mode ? ' inputmode="' + o.mode + '"' : '') + ' autocomplete="' + (o.ac || 'off') + '"' + (o.caps ? ' autocapitalize="' + o.caps + '"' : '');
      return '<div><label class="fl" for="' + id + '">' + label + '</label>' + (o.area ? '<textarea ' + at + (o.rows ? ' rows="' + o.rows + '"' : '') + '>' + U.esc(v) + '</textarea>' : '<input type="' + (o.type || 'text') + '" ' + at + ' value="' + U.esc(v == null ? '' : v) + '">') + (o.hint ? '<span class="hint">' + o.hint + '</span>' : '') + '<p class="fe" id="' + id + 'E" role="alert"></p></div>'; },
    two: (a, b) => '<div class="two">' + a + b + '</div>',
    sw: (id, label, on, small) => '<button type="button" class="sw1" role="switch" id="' + id + '" aria-checked="' + !!on + '"><span class="l">' + label + (small ? '<small>' + small + '</small>' : '') + '</span><i></i></button>',
    on: id => $('#' + id).getAttribute('aria-checked') === 'true',
    seg: (id, label, opts, cur) => '<span class="fl" id="' + id + 'L">' + label + '</span><div class="seg" role="radiogroup" id="' + id + '" aria-labelledby="' + id + 'L">' + opts.map(o => '<button type="button" role="radio" data-v="' + U.esc(o[0]) + '" aria-checked="' + (o[0] === cur) + '">' + U.esc(o[1]) + '</button>').join('') + '</div>',
    val: id => { const e = $('#' + id); return e.getAttribute('role') === 'radiogroup' ? ($('[aria-checked=true]', e) || { dataset: {} }).dataset.v : e.value.trim(); },
    /* shows the server's or our own messages under the right boxes and goes to the first one */
    errs(fields, ids) { $$('.fe').forEach(e => { e.textContent = ''; }); $$('[aria-invalid]').forEach(e => e.removeAttribute('aria-invalid')); let first = null; for (const k in fields) { const id = (ids && ids[k]) || k, e = $('#' + id), m = $('#' + id + 'E'); if (m) m.textContent = fields[k]; else toast(fields[k]); if (e) { e.setAttribute('aria-invalid', 'true'); first = first || e; } } if (first) { first.focus({ preventScroll: true }); first.scrollIntoView({ block: 'center' }); } return !first && !Object.keys(fields).length; }
  };
  function wireForm(r) {
    $$('.sw1', r).forEach(b => { b.addEventListener('click', () => b.setAttribute('aria-checked', String(b.getAttribute('aria-checked') !== 'true'))); });
    $$('.seg[role=radiogroup]', r).forEach(g => $$('button', g).forEach(b => b.addEventListener('click', () => { $$('button', g).forEach(x => x.setAttribute('aria-checked', String(x === b))); g.dispatchEvent(new Event('change')); })));
  }
  /* a red message goes away as soon as its box is changed */
  document.addEventListener('input', e => { const m = e.target.id && $('#' + e.target.id + 'E'); if (m && e.target.getAttribute('aria-invalid')) { m.textContent = ''; e.target.removeAttribute('aria-invalid'); } });
  /* runs a tap that talks to the server: one at a time, with the button resting meanwhile */
  async function busy(btn, fn) { if (btn.disabled) return; btn.disabled = true; try { return await fn(); } catch (e) { if (/^(changed|signed_out)$/.test(e.message)) return; toast(navigator.onLine ? 'No answer from the server. Try again.' : 'No connection. Try again when you have signal.', 4000); } finally { btn.disabled = false; } }
  const org = () => st.orgs.find(o => o.id === st.org) || st.orgs[0] || null;
  /* the organizer API of the club on screen. A sign-in that has ended goes back to the sign-in page. An answer that comes after
     signing out, or after switching clubs, is dropped here ("changed"), so nothing of it reaches the screen or the phone */
  async function api(method, path, body) { const club = path[0] !== '/' && org().id, t = st.token, r = await U.fetchJson(club ? '/api/o/' + club + '/' + path : path, { method, body }, t); if (st.token !== t || (club && (org() || {}).id !== club)) throw new Error('changed'); if (r._status === 401 && r.error === 'signed_out') { CT.app.signedOut(); throw new Error('signed_out'); } if (r.error === 'pay_first' && club) { CT.bills.first(r); throw new Error('changed'); } return r; }
  const MSG = { slow_down: 'Too many tries. Wait a little and try again.', not_allowed: 'Only the organizer can do that.', trial: 'CampTally is in a trial. Only coaches who were asked can start a club.', too_many: 'That is as many as fit.', not_found: 'That is not there any more.', server: 'Something went wrong. Try again.', too_big: 'That is too big.', cancelled: 'This camp was cancelled.', pay_down: 'Paying doesn\'t work right now. Nothing was charged. Try again in a few minutes.', pay_slow: 'Your payment is on its way. The camp is ready when it arrives.', already_paid: 'This camp is paid already.', not_open: 'This camp was never opened. Delete it instead.', finished: 'This camp is over, so it can\'t be cancelled.' };
  const msg = r => MSG[r.error] || 'Something went wrong. Try again.';
  CT.ui = { oldIcon, $, $$, st: () => st, reset() { const keep = { theme: st.theme, text: st.text }; st = Object.assign(fresh(), keep); save(); }, save, applyTheme, toast, sheet, closeSheet, isOpen, ask, F, wireForm, busy, org, api, msg, download: U.download };
})();
