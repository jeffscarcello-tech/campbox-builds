/* CampTally help: short answers with a search box, all inside the app so it works with no signal. Adapted from CrankPulse js/help.js
   (read only original). Keep the answers in step with the app. */
(function () {
  'use strict';
  const U = CT.u, { $, $$ } = CT.ui, A = () => CT.app;
  const S = [
    ['camps', 'Making a camp', [
      ['How do I make a camp?', '<p>On <b>Camps</b>, tap <b>New camp</b> and enter the name and dates. Then add a group with its spots and price, paste your waiver, and tap <b>Open sign-up</b>. Until then only you can see it.</p>'],
      ['How do I run last year\'s camp again?', '<p>Open the old camp and tap <b>Copy this camp</b>. The setup is copied, without the kids. The dates move 52 weeks, so the weekdays stay the same. Check them, then open sign-up.</p>'],
      ['Can I change a camp after parents have signed up?', '<p>Yes. A new price is only for new sign-ups. The spots in a group can\'t go below the number already in. CampTally doesn\'t tell parents about a change yet, so let them know yourself.</p>'],
      ['What does Copy link do?', '<p>It copies your sign-up page\'s address, ready to paste into a message, an email or your website.</p>']]],
    ['signup', 'Sign-ups and spots', [
      ['Can two families get the same last spot?', '<p>No. The first one to finish gets it. The other keeps their filled-in form and can choose another group or the waitlist.</p>'],
      ['How does the waitlist work?', '<p>When a group is full, parents can join its waitlist. While anyone is waiting, new parents join behind them.</p>'],
      ['How do I offer a spot to someone waiting?', '<p>On <b>People</b>, tap <b>Waiting</b>, then the child, then <b>Offer the spot</b>. Send the ready message by text or email. The spot is held for 48 hours. If nobody answers, the child goes back to the same place in line, and you can offer it to the next one.</p><p>If the group is full, the button adds one spot and offers that.</p>'],
      ['How do I take a child out of camp?', '<p>Open the child from <b>People</b> and tap <b>Take out of camp</b> at the bottom. The spot opens up. Their details stay under <b>Not coming</b>, so you can put them back.</p>'],
      ['A parent lost their private link', '<p>Open the child from <b>People</b> and tap <b>Send their private link</b>. It makes a new one. The old one still works too.</p>'],
      ['Can a parent sign up brothers and sisters?', '<p>Yes, up to 8 kids on one form. A sibling discount can be set under <b>How parents pay</b>. The children are saved together or not at all.</p>'],
      ['Do parents get an email?', '<p>Not yet. They see a confirmation page with a private link they can save. Emails come in a later version.</p>'],
      ['A parent says the page showed an error', '<p>Ask them to tap the button again. The same form can\'t sign a child up twice.</p>']]],
    ['waiver', 'Waivers', [
      ['Does CampTally give me a waiver?', '<p>No. You paste your club\'s own. CampTally doesn\'t write legal wording and hasn\'t checked yours. Ask a lawyer.</p>'],
      ['What if I change the waiver later?', '<p>New parents sign the new words. Everyone who already signed keeps the exact words they signed, with their name, signature, date and time. You can see them on the child\'s page.</p>'],
      ['What if someone can\'t draw a signature?', '<p>They can choose to sign by typing their name. The child\'s page shows which way it was signed.</p>']]],
    ['health', 'Health notes and privacy', [
      ['Who can see health notes?', '<p>Only you, and later the helpers you allow. They are scrambled when saved, and each time someone opens them it is recorded. They are never in emails, links or backup files.</p>'],
      ['When are health notes deleted?', '<p>30 days after the last day of camp. The date is at the bottom of each camp\'s page.</p>'],
      ['How do I delete a camp\'s information?', '<p>Open the camp, tap <b>Delete this camp</b> and type its name. The kids, contacts and signed waivers go with it. Our database keeps restore points for up to 30 days, so it is fully gone after that.</p>'],
      ['What is saved on my phone?', '<p>Your sign-in and your camps\' setup, so they open with no signal. Nothing about families is saved on the phone.</p>']]],
    ['pay', 'Getting paid', [
      ['How do parents pay?', '<p>By e-transfer or cash, straight to you. Set it under <b>How parents pay</b> on a camp. CampTally never touches the money.</p>'],
      ['Where do I mark someone as paid?', '<p>On <b>People</b>, tap <b>Mark paid</b> beside the child. It records everything that family still owes, brothers and sisters included. Right after, you can tap <b>Undo</b>, or switch between e-transfer and cash.</p>'],
      ['Someone paid only part', '<p>Open the child and tap <b>Add part of it</b>. Enter the amount, the date and how they paid. The list then shows what is left.</p>'],
      ['How do I give money back?', '<p>Send the money yourself, then open the child, tap <b>Add a payment</b> and choose <b>I gave it back</b>.</p>'],
      ['How do I get the list into Excel?', '<p>On <b>People</b>, tap <b>Save as Excel</b> at the bottom. The file has a sheet each for kids, families and payments. Health notes are never in it. It also opens in Numbers and Google Sheets.</p>']]],
    ['app', 'The app', [
      ['How do I put CampTally on my Home Screen?', '<p>On an iPhone, open this page in Safari, tap the Share button, then <b>Add to Home Screen</b>.</p>'],
      ['How do I get the newest version?', '<p>A banner shows when one is ready. You can also tap <b>Check for updates</b> in Settings.</p>'],
      ['How do I make the text bigger?', '<p>In <b>Settings</b>, under Look, choose Large or Largest.</p>'],
      ['What does a backup hold?', '<p>All your camps, sign-ups and signed waivers, without health notes. Restoring adds copies as drafts and never replaces anything. Keep the file private, because it has families\' details in it.</p>'],
      ['I lost my phone', '<p>Sign in on another phone, then go to <b>Settings</b>, <b>Sign out</b>, <b>Sign out on all phones</b>.</p>']]]
  ];
  const TAB = { camps: 'camps', people: 'signup', settings: 'app' }, H = { from: 'settings', open: null, q: '' };
  const html = () => '<button class="back" id="hpBack">‹ Back</button><div class="card"><h2>Help</h2><input class="field" id="hpQ" type="search" placeholder="Search the answers" aria-label="Search the answers" autocomplete="off" value="' + U.esc(H.q) + '"><p class="dim" id="hpNone" hidden>No answers match. Try another word, or Report a problem in Settings.</p></div>' + S.map(([id, t, qs]) => '<details class="card hsec" data-s="' + id + '"' + (H.open === id ? ' open' : '') + '><summary><h2>' + U.esc(t) + '</h2></summary>' + qs.map(q => '<details class="hq"><summary>' + U.esc(q[0]) + '</summary><div class="ha">' + q[1] + '</div></details>').join('') + '</details>').join('');
  function filter() {
    const w = H.q.toLowerCase().split(/\s+/).filter(Boolean); let any = 0;
    $$('.hsec').forEach(s => { let n = 0; $$('.hq', s).forEach(d => { const hit = w.every(x => d.textContent.toLowerCase().includes(x)); d.hidden = !hit; d.open = hit && !!w.length; if (hit) n++; }); s.hidden = !n; s.open = w.length ? n > 0 : s.dataset.s === H.open; any += n; }); $('#hpNone').hidden = !!any;
  }
  function mount() { $('#hpBack').onclick = () => A().go(H.from); $('#hpQ').oninput = e => { H.q = e.target.value; filter(); }; if (H.q) filter(); }
  CT.help = { html, mount, open(from) { H.from = from && from !== 'help' ? from : 'settings'; H.q = ''; H.open = TAB[H.from] || null; A().go('help'); }, sections: () => S };
})();
