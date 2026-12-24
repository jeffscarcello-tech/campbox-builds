/* CampTally organizer app: what a coach pays for a camp, cancelling a camp, receipts and refunds, and the site owner's side of them.
   What a camp costs, and whether it is paid, is always the server's answer. Card details are typed on Stripe's page, never here. */
(function () {
  'use strict';
  const U = CT.u, { $, $$, F, sheet, closeSheet, toast, save, busy, api, msg, org, ask } = CT.ui, st = CT.ui.st, A = () => CT.app;
  const PRICES = 'Your first 3 camps are $39 each. After that, they\'re $29.', cad = c => U.money(c) + ' CAD', dOf = ms => { const d = new Date(ms); return U.dayY(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')); };
  const big = p => '<div class="cntr"><b class="big">' + U.money(p) + '</b><span>CAD, once for this camp<br><small class="dim">' + PRICES + '</small></span></div>';
  const small = '<p class="dim small">Cancel the camp at least 7 days before it starts and your money comes back, once a year. By paying you agree to the <a href="/terms" target="_blank" rel="noopener">Terms</a>.</p>', rows = l => '<dl class="kv">' + l.filter(r => r[1]).map(r => '<dt>' + r[0] + '</dt><dd>' + U.esc(r[1]) + '</dd>').join('') + '</dl>';

  /* ---------- paying. Stripe's page opens beside the app from the Home Screen, and in place of it in a browser: both ways lead back ---------- */
  /* what the pop-up before opening a camp says about money, or null when there is nothing to say */
  function opening(c) {
    const p = c.pay; if (!p || p.cover) return null; const n = t => ({ yes: 'Open sign-up', html: '<div class="note">' + t + '</div>' });
    return p.next === 'pay' ? { yes: 'Pay ' + U.money(p.price) + ' and open', html: big(p.price) + small, pay: true } : p.next === 'free' ? n('<b>This is your free camp.</b> It covers up to ' + p.max + ' athletes. If more sign up, nobody is turned away: you get 7 days to pay ' + U.money(p.price) + '.') : p.next === 'gift' ? n('<b>Nothing to pay.</b> A free camp is waiting for you, and this one uses it.') : n('<b>Nothing to pay.</b> The payment you moved covers this camp.');
  }
  const pay = (c, b) => busy(b, async () => {
    const r = await api('POST', 'camps/' + c.id + '/pay', {}); if (r.paid) { closeSheet(); CT.camps.take(r.camp); return done(r.camp); } if (r.camp && !r.error) { CT.camps.take(r.camp); closeSheet(); return toast('Sign-up is open. Share the link.'); }
    if (r.error === 'not_ready') return toast(r.need.includes('dates') ? 'The dates are in the past. Change them first.' : 'Add a group first.', 4000); if (!r.url) return toast(msg(r), 5000);
    st().paying = { camp: c.id, org: org().id, at: Date.now() }; save(); away(c, r.url); location.href = r.url;
  });
  let beat = null; const rest = () => { clearInterval(beat); beat = null; };
  function away(c, url) {
    rest(); sheet('<h3>Pay for ' + U.esc(c.name) + '</h3><p>The payment page is opening. It belongs to Stripe, which handles the card.</p><p><b>When you have paid, come back here.</b> The camp is ready a few seconds later.</p><button class="btn pri" id="pyCheck">I have paid</button><a class="btn" id="pyAgain" href="' + U.esc(url) + '" style="margin-top:10px">Open the payment page again</a>', { onClose: rest });
    $('#pyCheck').onclick = e => busy(e.currentTarget, () => back(true)); let n = 0; beat = setInterval(() => { if (++n > 40) return rest(); if (document.visibilityState === 'visible') back(); }, 15000);
  }
  function done(c) { const s = st(); delete s.paying; save(); if ($('#pyCheck') || $('#pfGo') || $('#byGo')) closeSheet(); toast(c.status === 'open' && !c.in ? 'Paid. Sign-up is open. Share the link.' : 'Paid. Thank you.', 5000); }
  /* back from Stripe: asks the server, which asks Stripe. Quiet, unless the coach tapped to know */
  let looking = null;
  function back(tell) {
    const w = st().paying; if (looking) return tell ? looking.then(() => { if (st().paying) return back(true); }) : looking; if (!w || !st().token || !org()) return Promise.resolve(); if (Date.now() - w.at > 3 * 86400000) { delete st().paying; save(); return Promise.resolve(); } if (w.org !== org().id) return Promise.resolve();
    return (looking = (async () => {
      try {
        const r = await api('POST', 'camps/' + w.camp + '/paid', {}); if (!r.camp) { if (['not_found', 'not_allowed'].includes(r.error)) { delete st().paying; save(); } if (tell) toast(msg(r), 4000); return; }
        const p = r.camp.pay || {}; CT.camps.take(r.camp); if (['paid', 'given', 'old'].includes(p.cover)) return done(r.camp);
        if (p.slow) { if (tell) toast('Your payment is on its way. The camp is ready when it arrives.', 5000); } else if (tell) toast('Not paid yet. Finish on the payment page first.', 4000); else if (!p.wait) { delete st().paying; save(); }
      } catch (e) { if (tell && !/^(changed|signed_out)$/.test(e.message)) throw e; } finally { looking = null; }
    })());
  }
  function buy(c) { sheet('<h3>Pay for ' + U.esc(c.name) + '</h3>' + big(c.pay.price) + small + '<div class="row"><button class="btn" data-close>Not now</button><button class="btn pri" id="byGo">Pay ' + U.money(c.pay.price) + '</button></div>'); $('#byGo').onclick = e => pay(c, e.currentTarget); }
  /* something that waits until a camp that is late is paid */
  function first(r) {
    sheet('<h3>Pay for ' + U.esc(r.camp.name) + ' first</h3><p>It has more than 15 athletes, and the 7 days to pay are over. Until it is paid, new sign-ups, group emails, the Excel file and opening other camps wait. Camp day always works.</p>' + big(r.price) + small + '<div class="row"><button class="btn" data-close>Not now</button><button class="btn pri" id="pfGo">Pay ' + U.money(r.price) + '</button></div>'); $('#pfGo').onclick = e => pay(r.camp, e.currentTarget);
  }
  const late = c => { if (!c.pay || !c.pay.over) return false; first({ camp: c, price: c.pay.price }); return true; };
  const by = ms => dOf(ms).replace(/, \d{4}$/, '');
  /* the card on a camp's page while there is something to pay */
  function notice(c) {
    const p = c.pay; if (!p) return ''; if (p.slow) return '<div class="note"><b>Your payment is on its way.</b> The camp is ready when it arrives. Nothing to do.</div>'; if (!p.due) return '';
    return '<div class="card"><div class="ch"><h2>' + (p.over ? 'Sign-up is paused' : 'Time to pay for this camp') + '</h2></div><p>Your free camp covers up to ' + p.max + ' athletes, and ' + c.in + ' are in. ' + (p.over ? 'New sign-ups, group emails and the Excel file wait until it is paid. Camp day always works.' : '<b>Pay by ' + by(p.due) + '</b> and nothing changes for your families.') + '</p><button class="btn pri" id="cpDue">Pay ' + U.money(p.price) + '</button></div>';
  }

  /* ---------- cancelling a camp: who hears it, in which words, and what happens to the money, all before the yes ---------- */
  const cancel = (c, b) => busy(b, async () => {
    const r = await api('GET', 'camps/' + c.id + '/cancel'); if (!r.subject) return toast(msg(r), 4000); const f = r.refund, near = U.today() >= new Date(Date.parse(c.start + 'T00:00:00Z') - 6 * 86400000).toISOString().slice(0, 10);
    sheet('<h3>Cancel this camp?</h3>' + (r.n ? '<div class="cntr"><b class="big">' + r.n + '</b><span>' + (r.n === 1 ? 'family gets' : 'families get') + ' this email<br><small class="dim">' + U.plural(r.kids, 'child', 'children') + ', the ones waiting too</small></span></div><div class="mailpv"><b>' + U.esc(r.subject) + '</b>' + r.body.map(p => '<p>' + U.esc(p) + '</p>').join('') + '</div><p class="dim small">Replies go to ' + U.esc(r.reply) + '.</p>' : '<p>Nobody is signed up, so no emails go out.</p>') + (r.restored ? '<div class="note">' + U.plural(r.restored, 'family', 'families') + ' came from a backup file and won\'t get this. Tell them yourself.</div>' : '') + (r.n && !r.on ? '<div class="note">Email isn\'t set up on this site yet, so nobody is told. Call or text them.</div>' : '') +
      (f ? '<div class="note">' + (f.auto ? '<b>Your ' + U.money(f.amt) + ' goes back to your card</b> by itself. It can take 5 to 10 business days to show.' : '<b>Your ' + U.money(f.amt) + ' doesn\'t come back by itself.</b> ' + (f.why === 'second' ? 'That works once a year, and your club had it already.' : near ? 'The camp starts in less than 7 days.' : 'The date it had when you paid is less than 7 days away, or over.') + ' You can still ask for it afterwards, in Settings under Payments.') + '</div>' : '') +
      '<p>Sign-up stops and camp day closes. What families paid you is between you and them. <b>This can\'t be undone.</b></p>' + F.text('cxName', 'Type the camp\'s name to cancel it', '', { ph: c.name }) + '<div class="row"><button class="btn" data-close>Keep the camp</button><button class="btn bad" id="cxGo">Cancel the camp</button></div>');
    $('#cxGo').onclick = e => busy(e.currentTarget, async () => { const x = await api('POST', 'camps/' + c.id + '/cancel', { name: F.val('cxName') }); if (x.error === 'name_mismatch') return F.errs({ cxName: 'That is not the camp\'s name' }); if (!x.camp) return toast(msg(x), 4000); CT.people.forget(); CT.camps.take(x.camp, true); closeSheet(); toast('Camp cancelled.' + (r.n && r.on ? ' We\'re emailing ' + U.plural(r.n, 'family', 'families') + '.' : ''), 5000); });
  });

  /* ---------- Settings, Payments ---------- */
  const gave = b => b.back >= b.amt && b.amt > 0, onWay = b => !gave(b) && (b.todo || ['refunded', 'extra'].includes(b.status));
  const how = b => { const m = U.money(b.amt); return b.kind === 'gift' ? (b.status === 'credit' ? 'A free camp, waiting for your next one' : 'A free camp from CampTally') : b.status === 'credit' ? m + ' moved. It covers your next camp' : b.status === 'asked' ? m + '. You asked for it back on ' + by(b.asked) : gave(b) ? m + ' given back on ' + by(b.backat) + (b.status === 'extra' ? ', because it was paid twice' : '') : onWay(b) ? m + ' is on its way back to your card' : m + ', paid ' + by(b.paid || b.at) + (b.back ? '. ' + U.money(b.back) + ' given back' : '') + (b.ans === 'no' ? '. No refund this time' : ''); };
  const nm = b => b.name || 'Free camp', list = b => busy(b, async () => { const r = await api('GET', 'bills'); if (!r.bills) return toast(msg(r)); drawList(r); });
  function drawList(r) {
    sheet('<h3>Payments</h3><p>' + (r.free ? '<b>Your free camp is still waiting:</b> one camp, up to 15 athletes. ' : '') + PRICES + ' You pay once for each camp, in Canadian dollars.</p>' + (r.bills.length ? '<div class="list">' + r.bills.map(b => '<button class="item go" data-bill="' + b.id + '"><span class="l"><b>' + U.esc(nm(b)) + '</b><small>' + how(b) + '</small></span></button>').join('') + '</div>' : '<div class="note">Nothing paid yet. You pay when you open a camp, not before.</div>') + '<p></p><button class="btn pri" data-close>Done</button>');
    $$('[data-bill]').forEach(e => { e.onclick = () => one(r.bills.find(b => b.id === e.dataset.bill), r); });
  }
  function one(b, r) {
    const again = t => list(document.createElement('button')).then(() => { if (t) toast(t, 5000); }), money = b.kind === 'pay';
    sheet('<h3>' + U.esc(nm(b)) + '</h3><p>' + how(b) + '.</p>' + rows([['Paid', money ? cad(b.amt) : ''], ['On', money && dOf(b.paid || b.at)], ['For', b.start ? 'Camp starting ' + U.dayY(b.start) : ''], ['Given back', b.back ? cad(b.back) + (b.backat ? ', ' + dOf(b.backat) : '') : ''], ['Number', money ? b.id : '']]) + '<p></p>' + (money ? '<button class="btn pri" id="biPdf">See the receipt</button>' : '') + (b.can ? '<button class="btn" id="biAsk">Ask for a refund</button>' : money && b.status === 'paid' && !b.asked ? '<p class="dim small">To get it back, cancel the camp first. That is on the camp\'s page.</p>' : '') + '<button class="btn" id="biBack" style="margin-top:10px">Back</button>');
    $('#biBack').onclick = () => again(); if ($('#biPdf')) $('#biPdf').onclick = () => receipt(b, r); if ($('#biAsk')) $('#biAsk').onclick = askFor;
    function askFor() {
      sheet('<h3>Ask for a refund</h3><p>A person reads this and answers by email. It ends in a refund, in moving your ' + U.money(b.amt) + ' to your next camp, or in a no.</p>' + F.text('asNote', 'What happened? <small>(optional)</small>', '', { area: 1, max: 500, ph: 'The gym flooded, so we had to call it off.', caps: 'sentences' }) + '<p class="dim small">Please leave out children\'s names.</p><div class="row"><button class="btn" id="asBack">Back</button><button class="btn pri" id="asGo">Send</button></div>'); $('#asBack').onclick = () => one(b, r);
      $('#asGo').onclick = e => busy(e.currentTarget, async () => { const x = await api('POST', 'bills/' + b.id + '/ask', { note: F.val('asNote') }); if (!x.ok && x.error !== 'changed') return toast(msg(x)); await again(x.ok ? 'Asked. We answer by email.' : 'This just changed. Here is how it is now.'); });
    }
  }
  const receipt = (b, r) => {
    const t = 'Receipt', d = CT.pdf.doc({ title: t + ', CampTally', foot: 'Receipt ' + b.id + ', CampTally' }), two = c => '$' + (c / 100).toFixed(2) + ' CAD', kv = (k, v, s) => { d.need(24); d.text(d.M, d.y + 13, k, 11, { c: '#4d483f' }); const x = d.M + 130, y = d.y; d.para(v, 11, { x, w: d.W - d.M - x, b: s, gap: 8 }); if (d.y < y + 20) d.y = y + 20; };
    d.page(); d.text(d.M, d.y + 24, t, 24, { b: 1 }); d.text(d.W - d.M, d.y + 22, 'CampTally', 13, { b: 1, right: 1 }); d.y += 44; kv('Sold by', r.seller, 1); kv('Sold to', org().name + '\n' + st().user.email, 1); kv('Paid on', dOf(b.paid || b.at)); kv('Number', b.id); d.y += 10;
    d.table([['What', 72, 1], ['Amount', 28]], [['One camp on CampTally: ' + nm(b) + (b.start ? ', starting ' + U.dayY(b.start) : ''), two(b.amt)]].concat(b.back ? [['Given back' + (b.backat ? ' on ' + dOf(b.backat) : ''), '-' + two(b.back)]] : []), { size: 11, row: 26 }); kv('Total', two(b.amt - b.back), 1); d.para('No sales tax was added.', 10, { c: '#4d483f' });
    CT.print.preview(t, 'For your books. Your card was charged by Stripe.', d, 'camptally-receipt-' + b.id + '.pdf', '', () => one(b, r));
  };

  /* ---------- the site owner: camps given away, and coaches who ask for their money back ---------- */
  const asks = b => busy(b, async () => { const r = await api('GET', '/api/site/bills'); if (!r.bills) return toast(msg(r)); drawAsks(r); });
  function drawAsks(r) {
    const it = (b, k) => '<' + (k ? 'button class="item go" data-rq="' + b.id + '"' : 'div class="item"') + '><span class="l"><b>' + U.esc(b.club) + '</b><small>' + U.money(b.amt) + ' for ' + U.esc(b.camp) + (b.asked ? ', asked ' + by(b.asked) : '') + '</small></span></' + (k ? 'button' : 'div') + '>';
    sheet('<h3>Refund requests</h3>' + (r.bills.length ? '<div class="list">' + r.bills.map(b => it(b, 1)).join('') + '</div>' : '<p>Nobody is asking for money back.</p>') + (r.stuck.length ? '<div class="sec"><h4>Look at these in Stripe</h4><p class="dim">The refund didn\'t go through, or came back.</p><div class="list">' + r.stuck.map(b => it(b)).join('') + '</div></div>' : '') + '<p></p><button class="btn pri" data-close>Done</button>');
    $$('[data-rq]').forEach(e => { e.onclick = () => oneAsk(r.bills.find(b => b.id === e.dataset.rq), r); });
  }
  function oneAsk(b, r) {
    const m = U.money(b.amt); sheet('<h3>' + U.esc(b.club) + '</h3>' + rows([['Paid', cad(b.amt) + ', ' + dOf(b.paid)], ['Camp', b.camp + (b.start ? ', to start ' + U.dayY(b.start) : '')], ['Email', b.email], ['Asked', dOf(b.asked)]]) + (b.note ? '<div class="note pre">' + U.esc(b.note) + '</div>' : '<p class="dim">They didn\'t say why.</p>') + '<button class="btn pri" id="rqYes">Refund ' + m + '</button><button class="btn" id="rqMove">Move it to their next camp</button><button class="btn" id="rqNo">No refund</button><button class="btn" id="rqBack">Back</button>'); $('#rqBack').onclick = () => drawAsks(r);
    const say = (what, title, text, yes, ok) => () => ask(title, text + ' They get an email about it.', yes, k => busy(k, async () => { const x = await api('POST', '/api/site/bills/answer', { id: b.id, do: what }); if (!x.bills) return toast(msg(x)); drawAsks(x); toast(ok, 4000); }));
    $('#rqYes').onclick = say('refund', 'Refund ' + m + '?', m + ' goes back to their card. Stripe keeps its fee, so this costs you a little.', 'Refund', 'Refund sent'); $('#rqMove').onclick = say('move', 'Move the payment?', 'Their next camp costs them nothing, and no money goes back.', 'Move it', 'Moved to their next camp'); $('#rqNo').onclick = say('no', 'Say no?', 'They keep the payment on the cancelled camp, and can\'t ask again.', 'Say no', 'They have been told');
  }
  /* rows to give a coach's clubs a camp. draw: shows the new list */
  const giveHtml = l => l.map(o => '<button class="item go" data-give="' + o.id + '"><span class="l"><b>Give ' + U.esc(o.name) + ' a free camp</b><small>' + (o.gifts ? U.plural(o.gifts, 'free camp') + ' waiting' : 'Their next one costs nothing') + '</small></span></button>').join('');
  const bindGive = (l, draw) => $$('[data-give]').forEach(e => { const o = l.find(x => x.id === e.dataset.give); e.onclick = () => ask('Give a free camp?', 'The next camp ' + U.esc(o.name) + ' opens costs nothing, for any number of athletes. We don\'t email them, so tell them yourself.', 'Give it', k => busy(k, async () => { const r = await api('POST', '/api/site/coaches/give', { org: o.id }); if (!r.coaches) return toast(msg(r)); draw(r); toast('They have a free camp'); })); });

  addEventListener('focus', () => back()); addEventListener('pageshow', e => { if (e.persisted) back(); });
  CT.bills = { opening, pay, back, buy, first, late, notice, cancel, list, one, asks, giveHtml, bindGive, by, PRICES };
})();
