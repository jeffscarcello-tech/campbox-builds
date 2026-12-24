/* CampTally help: short answers with a search box, all inside the app so it works with no signal. Adapted from CrankPulse js/help.js
   (read only original). Keep the answers in step with the app. */
(function () {
  'use strict';
  const U = CT.u, { $, $$ } = CT.ui, A = () => CT.app;
  const S = [
    ['camps', 'Making a camp', [
      ['How do I make a camp?', '<p>On <b>Camps</b>, tap <b>New camp</b> and enter the name and dates. Then add a group with its spots and price, paste your waiver, and tap <b>Open sign-up</b>. Until then only you can see it.</p>'],
      ['How do I add a child myself?', '<p>Open the camp and tap <b>Add a child</b>. It is the same page parents use, so hand them the phone to read and sign the waiver. The button shows once sign-up is open. <b>Preview</b> only shows how the page looks and never signs anyone up.</p>'],
      ['How do I run last year\'s camp again?', '<p>Open the old camp and tap <b>Copy this camp</b>. The setup is copied, without the kids. The dates move 52 weeks, so the weekdays stay the same. Check them, then open sign-up.</p>'],
      ['Can I change a camp after parents have signed up?', '<p>Yes. A new price is only for new sign-ups. The spots in a group can\'t go below the number already in. Parents aren\'t told by themselves, so tap <b>Email parents</b> after a change.</p>'],
      ['How do I cancel a camp?', '<p>Open the camp and tap <b>Cancel this camp</b> at the bottom. You see how many families get an email and what it says. Type the camp\'s name to confirm. It can\'t be undone.</p><p>Parents who open the link see that it is cancelled. The list stays under <b>People</b> until clean-up, so you can give money back and write it down. <b>Close sign-up</b> only stops new sign-ups and tells nobody.</p>'],
      ['What does Copy link do?', '<p>It copies your sign-up page\'s address, ready to paste into a message, an email or your website.</p>']]],
    ['signup', 'Sign-ups and spots', [
      ['Can two families get the same last spot?', '<p>No. The first one to finish gets it. The other keeps their filled-in form and can choose another group or the waitlist.</p>'],
      ['How does the waitlist work?', '<p>When a group is full, parents can join its waitlist. While anyone is waiting, new parents join behind them.</p>'],
      ['How do I offer a spot to someone waiting?', '<p>On <b>People</b>, tap <b>Waiting</b>, then the child, then <b>Offer the spot</b>. The parent gets an email with Yes and No buttons on their private page, and you can text them too. The spot is held for 48 hours. If nobody answers, the child goes back to the same place in line, and you can offer it to the next one.</p><p>If the group is full, the button adds one spot and offers that.</p>'],
      ['How do I take a child out of camp?', '<p>Open the child from <b>People</b> and tap <b>Take out of camp</b> at the bottom. The spot opens up. Their details stay under <b>Not coming</b>, so you can put them back.</p>'],
      ['A parent lost their private link', '<p>Open the child from <b>People</b> and tap <b>Send their private link</b>. CampTally can email it, or you can text it yourself. If an old link went to the wrong person, switch on <b>Stop their old links</b>. If the email address is wrong, you can fix it there too.</p>'],
      ['Someone sent in made-up sign-ups', '<p>On <b>People</b>, tap <b>Delete sign-ups</b> at the bottom. Choose the last hour, tap <b>Choose all</b>, and switch off any real ones. Deleting them frees the spots. If it keeps happening, tap <b>Close sign-up</b> on the camp\'s page for a while.</p>'],
      ['Can a parent sign up brothers and sisters?', '<p>Yes, up to 8 kids on one form. A sibling discount can be set under <b>How parents pay</b>. The children are saved together or not at all.</p>'],
      ['Do parents get an email?', '<p>Yes, right after they sign up: the dates, place, what to bring, how to pay and a private link. If it couldn\'t be delivered, it says so on the child\'s page. Children\'s last names and health notes are never in an email.</p>'],
      ['A parent says the page showed an error', '<p>Ask them to tap the button again. The same form can\'t sign a child up twice.</p>'],
      ['A parent is stuck on the bot check', '<p>The form checks that a person is sending it. Most parents do nothing, and some tick a box above the button. If it doesn\'t load, they can turn off their ad blocker or open the link in another browser.</p>']]],
    ['waiver', 'Waivers', [
      ['Does CampTally give me a waiver?', '<p>No. You paste your club\'s own. CampTally doesn\'t write legal wording and hasn\'t checked yours. Ask a lawyer.</p>'],
      ['What if I change the waiver later?', '<p>New parents sign the new words. Everyone who already signed keeps the exact words they signed, with their name, signature, date and time. You can see them on the child\'s page.</p>'],
      ['What if someone can\'t draw a signature?', '<p>They can choose to sign by typing their name. The child\'s page shows which way it was signed.</p>']]],
    ['health', 'Health notes and privacy', [
      ['Who can see health notes?', '<p>Only you, and helpers with <b>Health notes</b> switched on. They are scrambled when saved, and each time someone opens them it is recorded. They are never in emails, links, printouts, Excel or backup files.</p>'],
      ['Is there a privacy page for parents?', '<p>Yes. It is linked at the bottom of every sign-up form, and under <b>Privacy</b> in Settings. It says what is kept, who can see it and when it is deleted.</p>'],
      ['When are health notes deleted?', '<p>30 days after the last day of camp. The date is at the bottom of each camp\'s page.</p>'],
      ['How do I delete a camp\'s information?', '<p>Open the camp, tap <b>Delete this camp</b> and type its name. The kids, contacts and signed waivers go with it. Our database keeps restore points for up to 30 days, so it is fully gone after that.</p>'],
      ['When are families\' details deleted?', '<p>A year after camp, unless you choose another time under <b>Clean-up</b> on the camp\'s page. You get an email 14 days before. The camp\'s setup stays, so you can copy it.</p>'],
      ['What is saved on my phone?', '<p>Your sign-in and your camps\' setup, so they open with no signal. On a camp day, that day\'s list is saved too, with contacts and, if you may see them, health notes. It is deleted when the day is over, or when you sign out.</p>']]],
    ['pay', 'Getting paid', [
      ['How do parents pay?', '<p>By e-transfer or cash, straight to you. Set it under <b>How parents pay</b> on a camp. CampTally never touches the money.</p>'],
      ['Where do I mark someone as paid?', '<p>On <b>People</b>, tap <b>Mark paid</b> beside the child. It records everything that family still owes, brothers and sisters included. Right after, you can tap <b>Undo</b>, or switch between e-transfer and cash.</p>'],
      ['Someone paid only part', '<p>Open the child and tap <b>Add part of it</b>. Enter the amount, the date and how they paid. The list then shows what is left.</p>'],
      ['How do I give money back?', '<p>Send the money yourself, then open the child, tap <b>Add a payment</b> and choose <b>I gave it back</b>.</p>'],
      ['How do I get the list into Excel?', '<p>On <b>People</b>, tap <b>Save as Excel</b> at the bottom. The file has a sheet each for kids, families and payments, and who was there each day once camp has started. Health notes are never in it. It also opens in Numbers and Google Sheets.</p>']]],
    ['cost', 'What CampTally costs', [
      ['What does a camp cost?', '<p>One camp is free, up to 15 athletes. Your first 3 camps are $39 each. After that, they\'re $29. You pay once for each camp, in Canadian dollars, when you open sign-up. It isn\'t a subscription.</p>'],
      ['What if more than 15 sign up for my free camp?', '<p>Nobody is turned away. You get an email and 7 days to pay for it. After that, new sign-ups, group emails, the Excel file and opening other camps wait until it is paid. Camp day always works.</p>'],
      ['I paid, but the camp isn\'t open', '<p>Come back to the app and give it a few seconds. If you closed the pop-up, open the camp again. Some cards take longer, and then the camp says your payment is on its way. You can\'t be charged twice for one camp: a second payment goes back by itself.</p>'],
      ['How do I get my money back?', '<p>Cancel the camp at least 7 days before its first day. The money goes back to your card by itself, once a year for each club. Later than that, cancel it, then go to <b>Settings</b>, <b>Payments</b>, tap the camp and <b>Ask for a refund</b>. A person answers by email.</p>'],
      ['Where are my receipts?', '<p>In <b>Settings</b>, under <b>Payments</b>. Tap the camp, then <b>See the receipt</b> and <b>Save as PDF</b>.</p>'],
      ['Is my card safe?', '<p>You type it on Stripe\'s own page. CampTally never sees it.</p>']]],
    ['day', 'Camp day', [
      ['How does camp day work?', '<p>On the days of a camp, the <b>Camp day</b> tab shows today\'s kids. Tap <b>Check in</b> as they arrive and <b>Sign out</b> when they leave. Tap a name for health notes, phone numbers and who may pick up.</p>'],
      ['Does it work with no signal?', '<p>Yes, once the list has been opened that day. If the gym has no signal, open Camp day the evening before and tap <b>Save tomorrow\'s list</b>. Every tap is saved on the phone and sent when there is signal.</p>'],
      ['Can two of us check kids in at once?', '<p>Yes, each on your own phone. The phones catch up with each other about every 20 seconds. If you both tap the same child, the latest tap counts.</p>'],
      ['I tapped the wrong child', '<p>Tap <b>Undo</b> right after, or open the child and tap <b>Undo check-in</b> or <b>Undo sign-out</b>.</p>'],
      ['How do I add a helper?', '<p>In <b>Settings</b>, tap <b>Helpers</b>, then <b>Add a helper</b>. Enter their email and choose what they can do: camp day, health notes or payments. They get an email, sign in with that address and say yes. Until then they see nothing. Without camp day they see names only, no phone numbers. You can change it or remove them any time.</p>'],
      ['It says CampTally is in a trial', '<p>For now, only coaches who were asked can start a club. If a club wants your help, ask them to add your email under <b>Helpers</b>. Parents don\'t need an account: open the link your coach sent.</p>'],
      ['A club asked me to help', '<p>Sign in with the email address they used. The app asks if you want to help them. Nothing happens until you say yes. To stop later, go to <b>Settings</b> and tap <b>Leave this club</b>.</p>']]],
    ['tell', 'Emails and printing', [
      ['How do I email a group?', '<p>Open the camp and tap <b>Email parents</b>. Choose everyone, one group, who still owes or who is waiting. You see the message and how many get it before anything goes.</p>'],
      ['Can parents reply?', '<p>Yes. Replies go to the address set under <b>Your club</b> in Settings, or to your sign-in email.</p>'],
      ['Did my email arrive?', '<p>On <b>Email parents</b>, tap <b>Sent messages</b>. It shows how many went, and which addresses didn\'t work so you can call them.</p>'],
      ['How do I print a roster?', '<p>Open the camp and tap <b>Rosters and sign-in sheets</b>. Tap <b>Save as PDF</b>, then <b>Print</b> in your phone\'s share menu. Signed waivers are there too.</p>'],
      ['Is there a poster?', '<p>Yes, three. Open the camp, tap <b>Poster and QR code</b> and pick a design: a big ball, big dates, or one with tabs people can tear off. Choose the picture, and your club\'s colour or black only. They are drawn in lines, so they don\'t use much ink.</p><p>Parents point their phone\'s camera at the square to open your sign-up page.</p>'],
      ['How do I move a child to another group?', '<p>Open the child from <b>People</b> and tap <b>Move to another group</b>. You choose whether the price changes and whether the family gets an email.</p>']]],
    ['app', 'The app', [
      ['How do I put CampTally on my Home Screen?', '<p>On an iPhone, open this page in Safari, tap the Share button, then <b>Add to Home Screen</b>.</p>'],
      ['Why is the top of the app blurry?', '<p>The icon was added with an older version. Take it off your Home Screen, open CampTally in Safari, reload the page, then add it again. You sign in again, and your camps are still there.</p>'],
      ['How do I get the newest version?', '<p>A banner shows when one is ready. You can also tap <b>Check for updates</b> in Settings.</p>'],
      ['How do I make the text bigger?', '<p>In <b>Settings</b>, under Look, choose Large or Largest.</p>'],
      ['What does a backup hold?', '<p>All your camps, sign-ups, payments and signed waivers, without health notes or camp day check-ins. Restoring adds copies as drafts and never replaces anything. Families from a backup file don\'t get your group emails. Keep the file private, because it has families\' details in it.</p>'],
      ['I lost my phone', '<p>Sign in on another phone, then go to <b>Settings</b>, <b>Sign out</b>, <b>Sign out on all phones</b>. That also turns off signing in with Face ID, until you turn it on again.</p>'],
      ['Can I sign in with Face ID?', '<p>Yes. In <b>Settings</b>, tap <b>Sign in with Face ID</b>, then <b>Turn on for this device</b>. The name fits your device, for example Touch ID or Windows Hello. Emailed codes keep working.</p><p>An iPhone needs iCloud Keychain or another password app for it. The check happens on your device, and CampTally never sees your face or finger.</p>']]]
  ];
  const TAB = { camps: 'camps', people: 'signup', day: 'day', settings: 'app' }, H = { from: 'settings', open: null, q: '' };
  const html = () => '<button class="back" id="hpBack">‹ Back</button><div class="card"><h2>Help</h2><input class="field" id="hpQ" type="search" placeholder="Search the answers" aria-label="Search the answers" autocomplete="off" value="' + U.esc(H.q) + '"><p class="dim" id="hpNone" hidden>No answers match. Try another word, or Report a problem in Settings.</p></div>' + S.filter(x => x[0] !== 'cost' || CT.ui.st().pays).map(([id, t, qs]) => '<details class="card hsec" data-s="' + id + '"' + (H.open === id ? ' open' : '') + '><summary><h2>' + U.esc(t) + '</h2></summary>' + qs.map(q => '<details class="hq"><summary>' + U.esc(q[0]) + '</summary><div class="ha">' + q[1] + '</div></details>').join('') + '</details>').join('');
  function filter() {
    const w = H.q.toLowerCase().split(/\s+/).filter(Boolean); let any = 0;
    $$('.hsec').forEach(s => { let n = 0; $$('.hq', s).forEach(d => { const hit = w.every(x => d.textContent.toLowerCase().includes(x)); d.hidden = !hit; d.open = hit && !!w.length; if (hit) n++; }); s.hidden = !n; s.open = w.length ? n > 0 : s.dataset.s === H.open; any += n; }); $('#hpNone').hidden = !!any;
  }
  function mount() { $('#hpBack').onclick = () => A().go(H.from); $('#hpQ').oninput = e => { H.q = e.target.value; filter(); }; if (H.q) filter(); }
  CT.help = { html, mount, open(from) { H.from = from && from !== 'help' ? from : 'settings'; H.q = ''; H.open = TAB[H.from] || null; A().go('help'); }, sections: () => S };
})();
