/* CampTally parent page: /c/<camp> is the sign-up form, /p/<private link> shows what was signed up. New for CampTally. */
(function () {
  'use strict';
  const U = CT.u, $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)], esc = U.esc, MAX = 8;
  const url = location.pathname.match(/^\/(c|p)\/([a-z0-9-]+)/) || [], pre = /[?&]preview=(o[a-f0-9]{16})\.(c[a-f0-9]{16})/.exec(location.search), own = (/[?&]own=(c[a-f0-9]{16})/.exec(location.search) || [])[1], KEY = 'ct_form_' + url[2];
  let club, camp, S, sending = false, tT;
  const toast = (m, ms) => { const t = $('#toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(tT); tT = setTimeout(() => { t.style.display = 'none'; }, ms || 3000); };

  /* the club's own colour and logo take over the page, made readable in light and dark */
  const darkQ = matchMedia('(prefers-color-scheme: dark)');
  function look() {
    const d = darkQ.matches, r = document.documentElement; r.dataset.theme = d ? 'dark' : 'light'; if (!club) return;
    const band = /^#[0-9a-fA-F]{6}$/.test(club.color) ? club.color : '#1d5fbf', f = CT.color.fit(band, d); r.style.setProperty('--acc', f.acc); r.style.setProperty('--onacc', f.onacc); r.style.setProperty('--band', band); r.style.setProperty('--onband', CT.color.on(band)); $('meta[name=theme-color]').content = band;
  }
  look(); darkQ.addEventListener('change', look);
  const head = t => { look(); $('#band').innerHTML = '<div class="club">' + (club.logo ? '<img src="' + esc(club.logo) + '" alt="">' : '') + '<span>' + esc(club.name) + '</span></div><h1>' + esc(t) + '</h1>'; };
  const by = '<p class="by">Sign-up by CampTally. <a href="/privacy" target="_blank" rel="noopener">Privacy</a></p>';
  function plain(title, text, again) { if (!club) $('#band').innerHTML = '<h1>' + esc(title) + '</h1>'; $('#page').innerHTML = '<div class="card">' + (club ? '<h2>' + esc(title) + '</h2>' : '') + '<p>' + text + '</p>' + (again ? '<button class="btn pri" id="again">Try again</button>' : '') + '</div>' + by; if (again) $('#again').onclick = typeof again === 'function' ? again : load; }
  const contact = c => { c = (c || '').trim(); if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c)) return '<a href="mailto:' + esc(c) + '">' + esc(c) + '</a>'; if (/^[\d\s().+-]{7,}$/.test(c)) return '<a href="tel:' + esc(c.replace(/[^\d+]/g, '')) + '">' + esc(c) + '</a>'; return esc(c); };
  const facts = () => { const c = camp, f = []; f.push(['When', U.range(c.start, c.end) + (c.from ? '<br>' + U.times(c.from, c.to) : '')]); if (c.place || c.address) f.push(['Where', [c.place, c.address].filter(Boolean).map(esc).join('<br>') + (c.address ? '<br><a href="https://www.google.com/maps/search/?api=1&amp;query=' + esc(encodeURIComponent([c.place, c.address].filter(Boolean).join(', '))) + '" target="_blank" rel="noopener">Directions</a>' : '')]); if (c.contact) f.push(['Questions', contact(c.contact)]); return '<dl class="fact">' + f.map(x => '<dt>' + x[0] + '</dt><dd>' + x[1] + '</dd>').join('') + '</dl>'; };
  const bring = () => (camp.bring ? '<div class="card"><h2>What to bring</h2><p class="pre">' + esc(camp.bring) + '</p></div>' : '');
  const group = id => camp.groups.find(g => g.id === id);

  /* ---------- the form ---------- */
  const kid = last => ({ first: '', last: last || '', dob: '', group: '', wait: false, allergies: '', health: '', answers: {} });
  const fresh = () => ({ once: U.hex(16), kids: [kid()], parent: { name: '', email: '', phone: '' }, ec: { name: '', phone: '', rel: '' }, pickup: '', sign: { name: '', rel: '', typed: false, strokes: [] } });
  /* kept for half an hour in this tab, so a reload loses nothing. Not on the organizer's phone, which goes from parent to parent.
     Health notes and the signature are never kept: the boxes say so instead */
  function keep() { if (pre || own) return; try { sessionStorage.setItem(KEY, JSON.stringify(Object.assign({}, S, { kept: Date.now(), kids: S.kids.map(k => Object.assign({}, k, { allergies: '', health: '', lost: k.lost || !!(k.allergies || k.health) })), sign: Object.assign({}, S.sign, { strokes: [] }) }))); } catch (e) {} }
  function draft() { if (pre || own) return null; try { const d = JSON.parse(sessionStorage.getItem(KEY)); if (d && !(Date.now() - d.kept < 1800000)) forget(); else if (d && /^[a-f0-9]{32}$/.test(d.once) && Array.isArray(d.kids) && d.kids.length) return d; } catch (e) {} return null; }
  const forget = () => { try { sessionStorage.removeItem(KEY); } catch (e) {} };

  /* the organizer's camp day list, left on this phone from a day that is over, goes when any page of ours opens */
  try { const d = JSON.parse(localStorage.getItem('ct_day')), t = U.today(), ks = d ? Object.keys(d.lists) : [], old = ks.filter(k => d.lists[k].day < t); if (old.length) { old.forEach(k => { delete d.lists[k]; }); if (old.length < ks.length || d.ops.length) localStorage.setItem('ct_day', JSON.stringify(d)); else localStorage.removeItem('ct_day'); } } catch (e) {}

  const id = k => k.replace(/\./g, '_');
  function box(k, label, v, o) {
    o = o || {}; const at = 'id="' + id(k) + '" data-f="' + k + '" class="field" aria-describedby="' + id(k) + 'E"' + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : '') + (o.mode ? ' inputmode="' + o.mode + '"' : '') + ' maxlength="' + (o.max || 80) + '" autocomplete="' + (o.ac || 'off') + '"' + (o.caps ? ' autocapitalize="' + o.caps + '"' : '') + (o.maxd ? ' max="' + o.maxd + '" min="1930-01-01"' : '');
    return '<div><label class="fl" for="' + id(k) + '">' + label + '</label>' + (o.sel ? '<select ' + at + '><option value="">Choose</option>' + o.sel.map(x => '<option' + (x === v ? ' selected' : '') + '>' + esc(x) + '</option>').join('') + '</select>' : o.area ? '<textarea ' + at + ' rows="2">' + esc(v) + '</textarea>' : '<input type="' + (o.type || 'text') + '" ' + at + ' value="' + esc(v) + '">') + (o.hint ? '<span class="hint">' + o.hint + '</span>' : '') + '<p class="fe" id="' + id(k) + 'E" role="alert"></p></div>';
  }
  /* spots a child could take, after the brothers and sisters on this form have taken theirs */
  const leftFor = (g, i) => g.left - S.kids.filter((k, j) => j !== i && k.group === g.id && !k.wait).length;
  function groupsHtml(i) {
    const k = S.kids[i];
    return camp.groups.map(g => { const n = leftFor(g, i), full = n <= 0; return '<button type="button" class="g" role="radio" aria-checked="' + (k.group === g.id) + '" data-g="' + i + '.' + g.id + '"><span class="l"><b>' + esc(g.name) + '</b><small>' + [U.agesFor(g), g.start && (g.start !== camp.start || g.end !== camp.end) ? U.range(g.start, g.end) : '', g.from && (g.from !== camp.from || g.to !== camp.to) ? U.times(g.from, g.to) : ''].filter(Boolean).join(', ') + '</small></span><span class="r"><b>' + (g.price ? U.money(g.price) : 'Free') + '</b><small' + (full ? ' class="f">Full. Join waitlist' : '>' + (n <= 5 ? 'Only ' + n + ' left' : n + ' left')) + '</small></span></button>'; }).join('');
  }
  function ageNote(i) { const k = S.kids[i], g = group(k.group); if (!g || !/^\d{4}-\d\d-\d\d$/.test(k.dob) || !(g.ageMin || g.ageMax)) return ''; const a = U.age(k.dob, g.start || camp.start); if (a < 0 || a > 99 || ((!g.ageMin || a >= g.ageMin) && (!g.ageMax || a <= g.ageMax))) return ''; return '<div class="note">' + esc(k.first || 'Your child') + ' will be ' + a + ' on the first day. This group is for ' + U.ages(g) + '. You can still choose it.</div>'; }
  function kidHtml(k, i) {
    const p = 'kid' + i + '.', a = camp.ask;
    return '<section class="card" data-kid="' + i + '"><div class="num"><i' + (i ? ' aria-hidden="true">+' : '>1') + '</i><h2>' + (i ? 'Another child' : 'Your child') + '</h2>' + (i ? '<button type="button" class="x" data-rm="' + i + '" aria-label="Remove this child">Remove</button>' : '') + '</div><div class="two">' + box(p + 'first', 'First name', k.first, { max: 40, caps: 'words' }) + box(p + 'last', 'Last name', k.last, { max: 60, caps: 'words' }) + '</div>' + box(p + 'dob', 'Date of birth', k.dob, { type: 'date', maxd: U.today() }) +
      '<span class="fl" id="' + id(p + 'group') + 'L">Group</span><div class="gs" role="radiogroup" tabindex="-1" id="' + id(p + 'group') + '" aria-labelledby="' + id(p + 'group') + 'L">' + groupsHtml(i) + '</div><p class="fe" id="' + id(p + 'group') + 'E" role="alert"></p><div id="age' + i + '">' + ageNote(i) + '</div>' +
      camp.qs.map(q => box(p + q.id, esc(q.label) + (q.req ? '' : ' <small>(optional)</small>'), k.answers[q.id] || '', q.type === 'text' ? { max: 300 } : { sel: q.type === 'yesno' ? ['Yes', 'No'] : q.opts })).join('') +
      (k.lost && (a.allergies || a.health) ? '<div class="note" data-lost="' + i + '">The page was reloaded. Please fill in the health boxes again. They are never saved on your phone.</div>' : '') +
      (a.allergies ? box(p + 'allergies', 'Allergies <small>(leave empty if none)</small>', k.allergies, { area: 1, max: 1000, ph: 'Peanuts. Carries an EpiPen.' }) : '') + (a.health ? box(p + 'health', 'Anything else coaches should know <small>(optional)</small>', k.health, { area: 1, max: 1000, ph: 'Asthma. Has an inhaler in the bag.' }) : '') + (a.allergies || a.health ? '<span class="hint">Only the camp\'s organizer, and helpers they allow, can open these. They are deleted 30 days after camp.</span>' : '') + '</section>';
  }
  function price() { let n = 0; return S.kids.map(k => { const g = group(k.group); if (!g) return null; if (k.wait) return { g, wait: true, cost: 0, off: 0 }; const off = n++ ? Math.min(g.price, camp.sib) : 0; return { g, off, cost: g.price - off }; }); }
  function totalHtml() {
    const p = price(), all = p.every(Boolean), sum = p.reduce((t, x) => t + (x ? x.cost : 0), 0), how = [camp.etransfer && 'e-transfer', camp.cash && 'cash'].filter(Boolean).join(' or ');
    return '<ul class="lines">' + S.kids.map((k, i) => '<li><span>' + esc((k.first + ' ' + k.last).trim() || 'Child ' + (i + 1)) + '<br><small class="dim">' + (p[i] ? esc(p[i].g.name) + (p[i].wait ? ', waitlist' : '') + (p[i].off ? ', ' + U.money(p[i].off) + ' off' : '') : 'No group chosen yet') + '</small></span><b>' + (!p[i] ? '' : p[i].wait ? 'Nothing now' : p[i].cost ? U.money(p[i].cost) : 'Free') + '</b></li>').join('') + '</ul><div class="tot"><span>Total</span><b class="big">' + (!all ? '' : sum ? U.money(sum) : p.every(x => x.wait) ? '$0' : 'Free') + '</b></div>' + (all && sum ? '<p class="dim">You don\'t pay on this page. ' + (how ? 'Pay by ' + how + (camp.payBy ? ' by ' + U.day(camp.payBy) : '') + '. The details come next.' : 'The organizer will tell you how to pay.') + '</p>' : '');
  }
  const goText = () => { const n = S.kids.length; return S.kids.every(k => k.wait && k.group) ? 'Join the waitlist' : n > 1 ? 'Sign up ' + n + ' kids' : 'Sign up'; };
  const signFor = () => { const n = S.kids.map(k => (k.first + ' ' + k.last).trim()).filter(Boolean); return n.length ? 'You are signing for ' + U.and(n.map(x => '<b>' + esc(x) + '</b>')) + '.' : ''; };
  function form() {
    const a = camp.ask; let n = 2; head(camp.name); const num = (t, x) => '<div class="num"><i>' + n++ + '</i><h2>' + t + '</h2></div>' + (x || '');
    $('#page').innerHTML = '<div class="card">' + facts() + (camp.desc ? '<p class="pre" style="margin-top:12px">' + esc(camp.desc) + '</p>' : '') + '</div>' + bring() + '<form id="f" novalidate><div class="prog" aria-hidden="true"><i><b id="prB"></b></i><span id="prT"></span></div><div id="kids">' + S.kids.map(kidHtml).join('') + '</div><button type="button" class="btn" id="more" style="margin-bottom:12px">Add a brother or sister</button>' +
      '<section class="card">' + num('You') + box('parent.name', 'Your full name', S.parent.name, { ac: 'name', caps: 'words' }) + box('parent.email', 'Email', S.parent.email, { type: 'email', mode: 'email', ac: 'email', caps: 'off', max: 200, ph: 'you@example.com' }) + box('parent.phone', 'Mobile phone', S.parent.phone, { type: 'tel', mode: 'tel', ac: 'tel', max: 30, ph: '204 555 0100' }) + '</section>' +
      (a.ec || a.pickup ? '<section class="card">' + num(a.ec ? 'If we can\'t reach you' : 'Pick-up') + (a.ec ? box('ec.name', 'Emergency contact', S.ec.name, { caps: 'words', hint: 'Someone other than you.' }) + '<div class="two wide">' + box('ec.phone', 'Their phone', S.ec.phone, { type: 'tel', mode: 'tel', max: 30, ph: '204 555 0101' }) + box('ec.rel', 'Relationship <small>(optional)</small>', S.ec.rel, { max: 40, ph: 'Aunt' }) + '</div>' : '') + (a.pickup ? box('pickup', 'Who may pick up your child?', S.pickup, { max: 300, ph: 'Both parents, and Aunt Jo' }) : '') + '</section>' : '') +
      (camp.waiver ? '<section class="card" id="wvCard">' + num('Waiver') + '<p class="dim">From ' + esc(club.name) + '.<span id="wvS" hidden> Scroll to read all of it.</span></p><div class="wv" id="wvT" tabindex="0" role="region" aria-label="Waiver text">' + esc(camp.waiver.text) + '</div><p id="sgFor">' + signFor() + '</p>' + '<div class="two">' + box('sign.name', 'Your full name', S.sign.name, { caps: 'words' }) + box('sign.rel', 'You are their', S.sign.rel, { max: 40, ph: 'Parent' }) + '</div><div id="sgBox"></div><p class="fe" id="sign_strokesE" role="alert"></p></section>' : '') +
      '<section class="card">' + num('Check and send') + '<div id="tot">' + totalHtml() + '</div><div class="hp" aria-hidden="true"><label>Website <input id="website" name="website" tabindex="-1" autocomplete="off"></label></div><div id="msg" role="alert"></div>' + (camp.bot ? '<div id="bot"></div>' : '') + '<button type="button" class="btn pri" id="go" style="margin-top:12px">' + goText() + '</button>' + '<p class="dim small" style="margin-top:12px">Your details are used to run this camp' + (camp.wipe ? ', and are set to be deleted on ' + U.dayY(camp.wipe) : '') + '. <a id="pvForm" href="/privacy" target="_blank" rel="noopener">Who sees them, and more</a></p></section></form>' + by;
    $('#more').onclick = () => { if (S.kids.length >= MAX) return toast('8 kids is the most on one form.'); S.kids.push(kid(S.kids[0].last)); drawKids(); keep(); const e = $('#kid' + (S.kids.length - 1) + '_first'); e.focus({ preventScroll: true }); e.scrollIntoView({ block: 'center' }); };
    $('#go').onclick = send; $('#f').onsubmit = e => e.preventDefault(); $('#f').addEventListener('input', typed); $('#f').addEventListener('change', typed); bindKids(); if (camp.waiver) { signBox(); $('#wvS').hidden = $('#wvT').scrollHeight <= $('#wvT').clientHeight + 4; } progress(); if (camp.bot) botLoad();
  }
  function drawKids() { $('#kids').innerHTML = S.kids.map(kidHtml).join(''); bindKids(); refresh(); }
  function bindKids() {
    $$('[data-rm]').forEach(b => { b.onclick = () => { S.kids.splice(+b.dataset.rm, 1); settle(); drawKids(); keep(); toast('Removed'); }; });
    $$('.g').forEach(b => { b.onclick = () => { const [i, g] = b.dataset.g.split('.'), k = S.kids[+i]; k.group = g; k.wait = leftFor(group(g), +i) <= 0; settle(); S.kids.forEach((_, j) => { $('#kid' + j + '_group').innerHTML = groupsHtml(j); $('#age' + j).innerHTML = ageNote(j); }); bindKids(); $('#kid' + i + '_groupE').textContent = ''; $('[data-g="' + b.dataset.g + '"]').focus({ preventScroll: true }); refresh(); keep(); }; });
  }
  /* someone waiting gets a spot that a brother or sister on this form just gave up */
  const settle = () => S.kids.forEach((k, i) => { if (k.wait && k.group && leftFor(group(k.group), i) > 0) k.wait = false; });
  const refresh = () => { $('#tot').innerHTML = totalHtml(); if (!sending) $('#go').textContent = goText(); if ($('#sgFor')) $('#sgFor').innerHTML = signFor(); progress(); };
  function typed(e) {
    const k = e.target.dataset.f; if (!k) return; const v = e.target.value, m = /^kid(\d+)\.(.+)$/.exec(k);
    if (m) { const c = S.kids[+m[1]]; if (m[2] in c && m[2] !== 'answers') c[m[2]] = v; else c.answers[m[2]] = v; if (m[2] === 'dob' || m[2] === 'first') $('#age' + m[1]).innerHTML = ageNote(+m[1]); if ((m[2] === 'allergies' || m[2] === 'health') && c.lost) { c.lost = false; const l = $('[data-lost="' + m[1] + '"]'); if (l) l.remove(); } }
    else { const [a, b] = k.split('.'); if (b) S[a][b] = v; else S[a] = v; }
    e.target.removeAttribute('aria-invalid'); $('#' + e.target.id + 'E').textContent = ''; refresh(); keep();
  }

  /* ---------- the signature: lines of points, drawn with a finger, or a typed name for anyone who can't draw ---------- */
  function signBox() {
    const b = $('#sgBox'), s = S.sign;
    if (s.typed) { b.innerHTML = '<div class="note">Your typed name above is your signature.</div><button type="button" class="mini" id="sgDraw">Draw it instead</button>'; $('#sgDraw').onclick = () => { s.typed = false; signBox(); progress(); keep(); }; return; }
    b.innerHTML = '<span class="fl">Sign with your finger</span><div id="sigPad" tabindex="-1">' + U.sig(s.strokes) + '<span>Sign above the line</span></div><div class="sigr"><button type="button" class="mini" id="sgClear">Clear</button><button type="button" class="mini" id="sgType">I can\'t draw here</button></div>';
    $('#sgClear').onclick = () => { s.strokes = []; signBox(); progress(); }; $('#sgType').onclick = () => { s.typed = true; s.strokes = []; $('#sign_strokesE').textContent = ''; signBox(); progress(); keep(); };
    const svg = $('#sigPad svg'); let line = null, el = null, pid = null;
    const at = e => { const r = svg.getBoundingClientRect(); return [Math.max(0, Math.min(1000, Math.round((e.clientX - r.left) / r.width * 1000))), Math.max(0, Math.min(400, Math.round((e.clientY - r.top) / r.height * 400)))]; };
    const count = () => s.strokes.reduce((t, l) => t + l.length, 0), paint = () => el.setAttribute('points', (line.length === 1 ? [line[0], line[0]] : line).map(p => p.join(',')).join(' '));
    svg.onpointerdown = e => { if (pid !== null || s.strokes.length >= 80 || count() >= 1900) return; e.preventDefault(); pid = e.pointerId; try { svg.setPointerCapture(pid); } catch (x) {} if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); line = [at(e)]; s.strokes.push(line); el = document.createElementNS('http://www.w3.org/2000/svg', 'polyline'); for (const [k, v] of [['fill', 'none'], ['stroke', '#14213d'], ['stroke-width', 7], ['stroke-linecap', 'round'], ['stroke-linejoin', 'round']]) el.setAttribute(k, v); svg.appendChild(el); paint(); };
    svg.onpointermove = e => { if (e.pointerId !== pid || !line) return; for (const x of (e.getCoalescedEvents ? e.getCoalescedEvents() : [e]).concat(e)) { const p = at(x), l = line[line.length - 1]; if (Math.hypot(p[0] - l[0], p[1] - l[1]) >= 5 && count() < 1900) line.push(p); } paint(); };
    svg.onpointerup = svg.onpointercancel = e => { if (e.pointerId !== pid) return; pid = line = null; $('#sign_strokesE').textContent = ''; $('#sigPad').removeAttribute('aria-invalid'); progress(); };
  }
  const drawn = () => S.sign.typed || S.sign.strokes.reduce((t, l) => t + l.length, 0) >= 5;

  /* ---------- the bot check (Cloudflare Turnstile), on sites that have one. It gives a pass that is good for one try ---------- */
  const bot = { id: null, pass: '', ask: false, broke: false, wake: null, tag: null }, botSays = o => { Object.assign(bot, o); if (bot.wake) bot.wake(); };
  function botLoad() {
    if (window.turnstile) return botDraw(); if (bot.tag) return; window.ctBot = botDraw; const t = bot.tag = document.createElement('script'); t.async = true; t.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=ctBot';
    t.onerror = () => { t.remove(); bot.tag = null; if ($('#bot')) $('#bot').hidden = true; botSays({ broke: true }); }; document.head.appendChild(t);
  }
  function botDraw() {
    const el = $('#bot'); if (!el) return; if (bot.id !== null) try { window.turnstile.remove(bot.id); } catch (e) {} el.innerHTML = ''; el.hidden = false; Object.assign(bot, { pass: '', ask: false, broke: false });
    try { bot.id = window.turnstile.render(el, { sitekey: camp.bot, action: 'signup', theme: document.documentElement.dataset.theme, size: el.clientWidth < 300 ? 'compact' : 'flexible', callback: pass => botSays({ pass, ask: false, broke: false }), 'before-interactive-callback': () => botSays({ ask: true }), 'expired-callback': () => { bot.pass = ''; }, 'timeout-callback': () => { bot.pass = ''; }, 'unsupported-callback': () => botSays({ broke: true }), 'error-callback': () => { botSays({ pass: '', broke: true }); return true; } }); } catch (e) { botSays({ broke: true }); }
  }
  function botAgain() { Object.assign(bot, { pass: '', ask: false, broke: false }); if (!window.turnstile || bot.id === null) return botLoad(); try { window.turnstile.reset(bot.id); } catch (e) { botDraw(); } }
  /* the pass, waiting a little if the check is still busy. Empty when the parent has to tick a box first, or when it broke */
  function botPass() { if (bot.pass || bot.ask) return Promise.resolve(bot.pass); return new Promise(ok => { const end = () => { clearTimeout(t); bot.wake = null; ok(bot.pass); }, t = setTimeout(end, 12000); bot.wake = end; if (bot.broke) botAgain(); }); }

  /* ---------- checking: the same rules and words as the server, which checks everything again ---------- */
  const dig = s => (s.match(/\d/g) || []).length;
  function check() {
    const f = {}; S.kids.forEach((k, i) => { const p = 'kid' + i + '.'; if (!k.first.trim()) f[p + 'first'] = 'Enter a first name'; if (!k.last.trim()) f[p + 'last'] = 'Enter a last name'; if (!/^(19|20)\d\d-\d\d-\d\d$/.test(k.dob) || k.dob > U.today()) f[p + 'dob'] = 'Check the date of birth'; if (!group(k.group)) f[p + 'group'] = 'Choose a group'; camp.qs.forEach(q => { if (q.req && !(k.answers[q.id] || '').trim()) f[p + q.id] = 'Answer this one'; }); });
    if (!S.parent.name.trim()) f['parent.name'] = 'Enter your name'; if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(S.parent.email.trim())) f['parent.email'] = 'Check your email address'; if (dig(S.parent.phone) < 7) f['parent.phone'] = 'Enter a phone number';
    if (camp.ask.ec) { if (!S.ec.name.trim()) f['ec.name'] = 'Enter an emergency contact'; if (dig(S.ec.phone) < 7) f['ec.phone'] = 'Enter their phone number'; } if (camp.ask.pickup && !S.pickup.trim()) f.pickup = 'Say who may pick up';
    if (camp.waiver) { if (!S.sign.name.trim()) f['sign.name'] = 'Type your full name'; if (!S.sign.rel.trim()) f['sign.rel'] = 'Say how you are related'; if (!drawn()) f['sign.strokes'] = 'Sign in the box'; }
    return f;
  }
  function progress() { const need = Object.keys(check()).length, all = S.kids.length * (4 + camp.qs.filter(q => q.req).length) + 3 + (camp.ask.ec ? 2 : 0) + (camp.ask.pickup ? 1 : 0) + (camp.waiver ? 3 : 0); $('#prB').style.width = Math.round((all - need) / all * 100) + '%'; if (!need && flagged) say(''); $('#prT').textContent = need ? U.plural(need, 'box', 'boxes') + ' to go' : 'Ready to send'; }
  function errors(f) {
    $$('.fe').forEach(e => { e.textContent = ''; }); $$('[aria-invalid]').forEach(e => e.removeAttribute('aria-invalid')); let first = null;
    for (const k in f) { const e = k === 'sign.strokes' ? $('#sigPad') : $('#' + id(k)), m = $('#' + id(k) + 'E'); if (m) m.textContent = f[k]; if (e) { e.setAttribute('aria-invalid', 'true'); if (!first || e.compareDocumentPosition(first) & 4) first = e; } }
    const n = Object.keys(f).length; if (n) { say((n === 1 ? 'One box needs' : n + ' boxes need') + ' another look. They are marked in red.'); flagged = true; } if (first) { first.focus({ preventScroll: true }); first.scrollIntoView({ block: 'center' }); }
  }
  let flagged = false, saved = false; const say = m => { flagged = false; $('#msg').innerHTML = m ? '<div class="note">' + m + '</div>' : ''; };

  async function send() {
    if (sending) return; say(''); if (pre) { say('<b>This is only a preview, so nobody was signed up.</b> For real sign-ups, go back to the camp ' + (camp.status === 'open' ? 'and tap <b>Add a child</b>.' : 'and tap <b>Open sign-up</b>.') + '<button type="button" class="btn" id="pvOut" style="margin-top:10px">Back to the camp</button>'); $('#pvOut').onclick = () => $('#pvBack').click(); $('#msg').scrollIntoView({ block: 'center' }); return; } const f = check(); if (Object.keys(f).length) return errors(f); errors({});
    sending = true; const go = $('#go'); go.disabled = true; go.textContent = 'Sending…'; let r = null;
    const body = { once: S.once, website: $('#website').value, waiver: camp.waiver ? camp.waiver.id : null, parent: S.parent, ec: S.ec, pickup: S.pickup, kids: S.kids.map(k => ({ first: k.first, last: k.last, dob: k.dob, group: k.group, wait: k.wait, allergies: k.allergies, health: k.health, answers: k.answers })), sign: camp.waiver ? S.sign : null };
    if (camp.bot) { body.pass = await botPass(); if (!body.pass) { sending = false; go.disabled = false; go.textContent = goText(); say(bot.ask ? '<b>One more step.</b> Do the quick check just below, then tap the button again.' : '<b>The check that keeps out bots didn\'t load,</b> so nothing was sent. Nothing you typed is lost. Tap the button again. If it keeps happening, turn off your ad blocker or open this page in another browser.'); return; } }
    try { r = await U.fetchJson('/api/c/' + url[2] + '/signup', { method: 'POST', body }); } catch (e) {}
    if (r && r.ok) { saved = true; forget(); history.replaceState(null, '', '/p/' + r.token); url[1] = 'p'; url[2] = r.token; scrollTo(0, 0); plain('You\'re signed up', 'Loading your details…'); await load(r.already); sending = false; return; }
    sending = false; go.disabled = false; go.textContent = goText(); if (camp.bot) botAgain();
    if (!r || r._status >= 500 && r.error !== 'not_set_up') return say('<b>We couldn\'t tell if that went through.</b> Nothing is lost: tap the button again when you have signal. You won\'t be signed up twice.');
    if (r.error === 'check') return errors(r.fields);
    if (r.error === 'full') { camp.groups.forEach(g => { if (r.left[g.id] !== undefined) g.left = r.left[g.id]; }); const e = {}, names = []; S.kids.forEach((k, i) => { if (!k.wait && r.groups.includes(k.group)) { e['kid' + i + '.group'] = 'Choose another group, or the waitlist'; if (!names.includes(group(k.group).name)) names.push(group(k.group).name); k.group = ''; } }); drawKids(); errors(e); keep(); return say('<b>' + names.map(esc).join(' and ') + ' just filled up.</b> Nobody was signed up yet, and nothing you typed is lost. Choose another group or join the waitlist.'); }
    if (r.error === 'not_full') { camp.groups.forEach(g => { if (r.left[g.id] !== undefined) g.left = r.left[g.id]; }); settle(); drawKids(); keep(); return say('<b>There is a spot after all in ' + U.and(r.groups.map(g => esc((group(g) || {}).name || 'that group'))) + '.</b> Nothing was sent yet. Tap the button to take it.'); }
    if (r.error === 'line_full') { const e = {}; S.kids.forEach((k, i) => { if (k.wait && r.groups.includes(k.group)) { e['kid' + i + '.group'] = 'Choose another group'; k.group = ''; k.wait = false; } }); drawKids(); errors(e); keep(); return say('<b>That waitlist is full too.</b> Nobody was signed up, and nothing you typed is lost. Choose another group.' + (camp.contact ? ' Questions? ' + contact(camp.contact) : '')); }
    if (r.error === 'camp_full') return say('<b>This camp can\'t take any more sign-ups,</b> so this wasn\'t sent.' + (camp.contact ? ' Questions? ' + contact(camp.contact) : ''));
    if (r.error === 'waiver_changed') { camp.waiver = r.waiver; S.sign.strokes = []; S.sign.typed = false; form(); if (camp.waiver) { say('<b>The waiver was changed while you were filling this in.</b> Read it again and sign.'); $('#wvCard').scrollIntoView({ block: 'start' }); toast('The waiver has changed. Please read it again.', 6000); } else say('<b>The waiver was taken off this camp.</b> Tap the button again.'); return; }
    if (r.error === 'blocked') { $('#website').value = ''; return say('Something on your phone filled in a hidden box, so this wasn\'t sent. It is empty again now. Tap the button once more.'); }
    if (r.error === 'bot') return say('<b>We couldn\'t check that you\'re not a bot,</b> so nothing was sent. Nothing you typed is lost. Tap the button again.');
    if (r.error === 'closed' || r.error === 'not_found') return say('<b>Sign-up has closed,</b> so this wasn\'t sent.' + (camp.contact ? ' Questions? ' + contact(camp.contact) : ''));
    if (r.error === 'slow_down') return say('Too many sign-ups from this network just now. Wait a few minutes and tap again. Nothing you typed is lost.');
    say(r.error === 'not_set_up' ? 'Health notes can\'t be saved right now, so nothing was sent. Tell the organizer.' : 'That didn\'t work. Tap the button again. Nothing you typed is lost.');
  }

  /* ---------- after sign-up: what was saved, and how to pay ---------- */
  function status(r, already) {
    club = r.club; camp = r.camp; const inn = r.kids.filter(k => k.status === 'in'), w = r.kids.filter(k => k.status === 'wait'), of = r.kids.filter(k => k.status === 'offer'), left = r.owed - r.paid, nm = l => U.and(l.map(k => esc(k.first))), p = r.pay; head(camp.name); if (camp.status === 'cancelled') return called(r);
    $('#page').innerHTML = of.map(k => '<div class="card offer"><h2>A spot is open for ' + esc(k.first) + '</h2><p>' + esc((group(k.group) || {}).name || '') + (k.price ? ', <b>' + U.money(k.price) + '</b>' : '') + '. It is held for you until <b>' + U.soon(k.until) + '</b>.</p><div data-o="' + k.id + '"></div></div>').join('') + '<div class="card done"><div class="tick' + (inn.length ? '' : ' w') + '" aria-hidden="true">' + (inn.length ? '✓' : '…') + '</div><h2>' + (inn.length ? nm(inn) + (inn.length > 1 ? ' are in' : ' is in') : of.length ? 'Say yes or no above' : w.length ? nm(w) + (w.length > 1 ? ' are' : ' is') + ' on the waitlist' : 'Not signed up any more') + '</h2>' + (already ? '<div class="note" style="text-align:left">Your first try had already gone through, so nobody was signed up twice. This is what was saved.</div>' : '') + '<ul class="lines" style="text-align:left">' + r.kids.map(k => '<li><span><b>' + esc(k.first + ' ' + k.last) + '</b><br><small class="dim">' + esc((group(k.group) || {}).name || '') + '</small></span><b>' + (k.status === 'in' ? (k.price ? U.money(k.price) : 'Free') : k.status === 'wait' ? U.nth(k.pos) + ' in line' : k.status === 'offer' ? 'Spot offered' : 'Not coming') + '</b></li>').join('') + '</ul></div>' +
      (r.paid > 0 && left <= 0 ? '<div class="card"><h2>Payment</h2><p><b>' + (left ? 'You have paid ' + U.money(-left) + ' more than you owe.</b> Ask the organizer about it.' : 'Paid in full, ' + U.money(r.paid) + '.</b> Thank you.') + '</p></div>' : '') + (left > 0 ? '<div class="card"><h2>To pay</h2><div class="big" style="font-size:40px">' + U.money(left) + '</div>' + (r.paid > 0 ? '<p>You have paid ' + U.money(r.paid) + ' of ' + U.money(r.owed) + '.</p>' : '') + (p.by ? '<p>By <b>' + U.dayY(p.by) + '</b></p>' : '') + (p.to ? '<p>Send an e-transfer to</p><span class="addr">' + esc(p.to) + '</span><button class="btn" id="cpTo">Copy the address</button>' : '') + (p.cash ? '<p>' + (p.to ? 'Or bring cash.' : 'Bring cash.') + '</p>' : '') + (!p.to && !p.cash ? '<p>The organizer will tell you how to pay.</p>' : '') + (p.note ? '<p class="pre">' + esc(p.note) + '</p>' : '') + '</div>' : '') + (w.length ? '<div class="card"><h2>Waitlist</h2><p>' + nm(w) + (w.length > 1 ? ' don\'t have spots yet. You pay nothing for them now.' : ' doesn\'t have a spot yet. You pay nothing for that now.') + ' ' + (r.mail === 'sent' || r.mail === 'wait' ? 'We\'ll email you' : 'The organizer will contact you') + ' if one opens.</p></div>' : '') +
      '<div class="card"><h2>Save this page</h2><p>' + ({ sent: 'We emailed this to <b>' + esc(r.email) + '</b>. If it isn\'t there, look in the junk folder.', wait: 'An email with this is on its way to <b>' + esc(r.email) + '</b>.' }[r.mail] || 'No email went out this time, so keep your private link.') + ' The link opens this page again.</p><button class="btn' + (of.length ? '' : ' pri') + '" id="cpMe">Copy my private link</button><p class="dim small">Anyone with the link can see this page, so don\'t post it. Health notes and phone numbers are never on it.</p></div><div class="card"><h2>Camp</h2>' + facts() + '</div>' + bring() + (r.signed ? '<div class="card"><h2>Waiver</h2><p>Signed by ' + esc(r.signed.name) + ' on ' + U.when(r.signed.at) + '.</p><div id="wvBox" style="margin-top:10px"><button class="btn" id="wvGet">Get a copy</button></div></div>' : '') + by;
    of.forEach(offer); if ($('#wvGet')) $('#wvGet').onclick = waiverCopy;
    if ($('#cpTo')) $('#cpTo').onclick = async () => toast(await U.copy(p.to) ? 'Address copied' : 'Press and hold the address to copy it.'); $('#cpMe').onclick = async () => toast(await U.copy(location.origin + '/p/' + url[2]) ? 'Link copied. Paste it into a note or a message to yourself.' : 'Copy the address at the top of your browser.', 4500);
  }

  /* the camp was called off: nothing to pay, nothing to answer */
  function called(r) {
    $('#page').innerHTML = '<div class="card done"><div class="tick w" aria-hidden="true">!</div><h2>' + esc(camp.name) + ' is cancelled</h2><p>' + esc(club.name) + ' has called it off. You don\'t need to do anything.</p>' + (r.paid > 0 ? '<p><b>You paid ' + U.money(r.paid) + '.</b> Ask the organizer about getting it back.</p>' : '') + (camp.contact ? '<p>Questions? ' + contact(camp.contact) + '</p>' : '') + '<ul class="lines" style="text-align:left">' + r.kids.map(k => '<li><span><b>' + esc(k.first + ' ' + k.last) + '</b><br><small class="dim">' + esc((group(k.group) || {}).name || '') + '</small></span></li>').join('') + '</ul></div>' + (r.signed ? '<div class="card"><h2>Waiver</h2><p>Signed by ' + esc(r.signed.name) + ' on ' + U.when(r.signed.at) + '.</p><div id="wvBox" style="margin-top:10px"><button class="btn" id="wvGet">Get a copy</button></div></div>' : '') + by; if ($('#wvGet')) $('#wvGet').onclick = waiverCopy;
  }

  /* the exact words they signed, as a PDF. Two taps, because the share menu only opens straight from one */
  async function waiverCopy(e) {
    const b = e.currentTarget; if (b.disabled) return; b.disabled = true; b.textContent = 'Getting it…'; try {
      const w = await U.fetchJson('/api/p/' + url[2] + '/waiver'); if (!w.signed) throw new Error(); const d = CT.pdf.doc({ title: 'Signed waiver, ' + camp.name, foot: 'Signed waiver, ' + camp.name + '. Sign-up by CampTally.' }); d.page(); d.text(d.M, d.y + 18, 'Signed waiver', 18, { b: 1 }); d.y += 26; d.para(camp.name + ', ' + U.range(camp.start, camp.end) + '. ' + club.name, 10.5, { gap: 10 }); d.para('The words that were signed', 12, { b: 1 }); d.para(w.text, 9.5, { gap: 12 }); CT.signedRecord(d, w.signed);
      const bytes = d.bytes(); $('#wvBox').innerHTML = '<button class="btn pri" id="wvSave">Save as PDF</button>'; $('#wvSave').focus({ preventScroll: true }); $('#wvSave').onclick = () => U.download('signed-waiver.pdf', bytes, 'application/pdf');
    } catch (x) { b.disabled = false; b.textContent = 'Get a copy'; toast('No connection. Tap again when you have signal.', 4000); }
  }
  /* an offered spot. No is asked twice, because someone else may get it. After either answer the page is read again */
  function offer(k) {
    const b = $('[data-o="' + k.id + '"]'), say = (yes, e) => { if (b.dataset.busy) return; b.dataset.busy = '1'; e.disabled = true; U.fetchJson('/api/p/' + url[2] + '/offer', { method: 'POST', body: { kid: k.id, yes } }).then(async r => { if (!r.ok && r.error !== 'offer_over') throw new Error(); await load(); scrollTo(0, 0); toast(!r.ok ? 'That offer has ended. Ask the organizer if you still want a spot.' : yes ? k.first + ' has the spot' : 'Thanks for telling us', r.ok ? 3500 : 6000); }).catch(() => { delete b.dataset.busy; e.disabled = false; toast('No connection. Tap again when you have signal.', 4000); }); };
    const first = () => { b.innerHTML = '<button class="btn pri" data-yes>Yes, take the spot</button><button class="btn" data-no>No thanks</button>'; $('[data-yes]', b).onclick = e => say(true, e.currentTarget); $('[data-no]', b).onclick = sure; }, sure = () => { b.innerHTML = '<p><b>Give up this spot?</b> It may go to someone else.</p><div class="row"><button class="btn" data-keep>Go back</button><button class="btn bad" data-sure>Give it up</button></div>'; $('[data-keep]', b).onclick = first; $('[data-sure]', b).onclick = e => say(false, e.currentTarget); }; first();
  }

  /* the form was saved, but the page that says so didn't arrive */
  const later = already => plain('Your form went through', 'It is saved, so you don\'t need to send it again. Only this page couldn\'t load.', () => load(already));
  async function load(already) {
    already = already === true; let r;
    try {
      if (pre) { let t = null; try { t = JSON.parse(localStorage.getItem('ct_state')).token; } catch (e) {} r = await U.fetchJson('/api/o/' + pre[1] + '/camps/' + pre[2] + '/preview', {}, t); if (r.error) return plain('Preview is for the organizer', 'Sign in to CampTally first, then open the preview again.'); }
      else {
        const get = () => U.fetchJson('/api/' + url[1] + '/' + url[2], saved ? { wait: 8000 } : {}); r = saved ? await get().catch(get) : await get();   /* just signed up: don't keep them waiting on a lost reply */
      }
    } catch (e) { if (saved) return later(already); return plain('No connection', 'This page needs a connection. Your sign-up, if you sent one, is safe.', true); }
    if (r.error && saved) return later(already); if (r.error) return plain(r.error === 'slow_down' ? 'Busy' : 'This link doesn\'t work', r.error === 'slow_down' ? 'Too many tries. Wait a few minutes.' : 'Check that you have the whole link, or ask the organizer for a new one.', r.error === 'slow_down');
    if (url[1] === 'p') return status(r, already);
    club = r.club; camp = r.camp; camp.bot = pre ? null : r.bot; if (own && mine()) bar('Real sign-up page', own); if (!pre && (camp.status === 'cancelled' || (draft() === null && (camp.status !== 'open' || r.over)))) return closed(r.over);
    const go = d => { S = d; S.kids.forEach((k, i) => { const g = group(k.group); if (!g || (!k.wait && leftFor(g, i) <= 0)) { k.group = ''; k.wait = false; } }); settle(); form(); }, d = draft(); if (pre) bar('Preview only', pre[2]); if (!d) return go(fresh());
    /* it may be someone else's: asked first, without a name */
    head(camp.name); $('#page').innerHTML = '<div class="card"><h2>Continue the form you started?</h2><p>A sign-up was started here a little while ago and not sent. If it wasn\'t you, start a new one and that one is deleted.</p><button class="btn pri" id="dfGo">Continue</button><button class="btn" id="dfNew">Start a new form</button></div>' + by; $('#dfGo').onclick = () => { go(d); scrollTo(0, 0); }; $('#dfNew').onclick = () => { forget(); go(fresh()); scrollTo(0, 0); };
  }
  /* only the organizer gets the bar at the top, with a way back into the app */
  const mine = () => { try { return !!JSON.parse(localStorage.getItem('ct_state')).token; } catch (e) { return false; } };
  function bar(t, id) { $('#pv span').textContent = t; $('#pv').hidden = false; $('#pvBack').onclick = () => { location.href = '/?camp=' + id; }; }
  function closed(over) { head(camp.name); if (camp.status === 'cancelled') { forget(); $('#page').innerHTML = '<div class="card"><h2>This camp is cancelled</h2><p>Nobody can sign up any more. If your child was signed up, ' + esc(club.name) + ' can tell you more.' + (camp.contact ? ' Questions? ' + contact(camp.contact) : '') + '</p></div>' + by; return; } $('#page').innerHTML = '<div class="card"><h2>' + (over ? 'This camp is over' : 'Sign-up is closed') + '</h2><p>' + (over ? 'Thanks for coming by.' : 'New sign-ups aren\'t being taken right now.') + (camp.contact ? ' Questions? ' + contact(camp.contact) : '') + '</p></div><div class="card">' + facts() + '</div>' + by; }
  window.__CTP = { get S() { return S; }, get camp() { return camp; } };
  load();
})();
