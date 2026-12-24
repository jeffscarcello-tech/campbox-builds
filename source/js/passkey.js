/* CampTally organizer app: sign in with Face ID, Touch ID, a fingerprint or Windows Hello. The device keeps the key and does the check;
   the server gets a public key and a signed answer. Emailed codes always keep working. Adapted from CrankPulse (read only original). */
(function () {
  'use strict';
  const U = CT.u, { $, $$, sheet, closeSheet, toast, api, busy, isOpen } = CT.ui, st = CT.ui.st, A = () => CT.app, ua = navigator.userAgent;
  const NAME = /iPad/.test(ua) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1 && !/iPhone/.test(ua)) ? 'Face ID or Touch ID' : /iPhone/.test(ua) ? 'Face ID' : /Macintosh/.test(ua) ? 'Touch ID' : /Windows/.test(ua) ? 'Windows Hello' : 'your fingerprint or face';
  const b64 = buf => { let s = ''; new Uint8Array(buf).forEach(c => { s += String.fromCharCode(c); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }, unb = s => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  /* only where this device itself can check a face, a finger or its passcode */
  const ready = async () => { try { return !!(window.PublicKeyCredential && navigator.credentials && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch (e) { return false; } };
  const must = r => { if (!r.ok) { const e = new Error('server'); e.said = r.error || 'server'; throw e; } return r; }, SAID = { slow_down: 'Too many tries. Wait a little and try again.', too_many: 'That is the most one account can have. Remove an old one first.', no_passkey: 'That one was removed, or belongs to another account. Use an emailed code.' };
  /* what went wrong, in plain words. Nothing for somebody who just tapped Cancel: the caller knows what to say then */
  const why = e => (e.said ? SAID[e.said] || 'That did not work. Try again, or use an emailed code.' : e.name === 'InvalidStateError' ? 'It is already on for this device.' : e.name === 'NotAllowedError' ? '' : e.name === 'TypeError' || e.name === 'AbortError' || e.message === 'not_json' ? 'No connection. Try again when you have signal.' : 'This browser could not do it. Use an emailed code.');
  const ask = (p, body) => U.fetchJson('/api/auth/' + p, { method: 'POST', body }).then(must);
  async function signIn(dev) {
    const o = await ask('pkstart', {}), c = await navigator.credentials.get({ publicKey: { challenge: unb(o.challenge), rpId: o.rpId, userVerification: 'required', timeout: 120000 } }), r = c.response;
    return ask('pkfinish', { id: b64(c.rawId), cdj: b64(r.clientDataJSON), ad: b64(r.authenticatorData), sig: b64(r.signature), uh: r.userHandle ? b64(r.userHandle) : '', dev, device: A().device() });
  }
  async function turnOn() {
    const o = must(await api('POST', '/api/me/passkey/start', {}));
    const c = await navigator.credentials.create({ publicKey: { challenge: unb(o.challenge), rp: { id: o.rpId, name: 'CampTally' }, user: { id: unb(o.uh), name: o.email, displayName: o.email }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], excludeCredentials: o.have.map(id => ({ type: 'public-key', id: unb(id) })),
      authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'required', requireResidentKey: true, userVerification: 'required' }, attestation: 'none', timeout: 120000 } });
    must(await api('POST', '/api/me/passkey/add', { id: b64(c.rawId), cdj: b64(c.response.clientDataJSON), ao: b64(c.response.attestationObject), name: A().device() }));
  }

  /* ---------- the sign-in page: a second button, only where the device can do it ---------- */
  const button = () => '<button class="btn" id="siPk" hidden>Sign in with ' + NAME + '</button><p class="fe" id="siPkE" role="alert"></p>';
  function bind(first, dev, done) {
    const b = $('#siPk'), say = m => { const e = $('#siPkE'); if (e) e.textContent = m; }; ready().then(ok => { b.hidden = !ok; });
    b.onclick = async () => { if (b.disabled) return; b.disabled = true; say(''); try { await first(); const r = await signIn(dev); if (b.isConnected) done(r); } catch (e) { say(why(e) || 'Not signed in. If you haven\'t turned this on yet, use an emailed code first.'); } b.disabled = false; };
  }

  /* ---------- after a code: offered once on this phone, once there is a club, and never on a camp day ---------- */
  let wish = null; const KEY = 'ct_pkask', asked = v => { try { if (v) localStorage.setItem(KEY, v); return localStorage.getItem(KEY); } catch (e) { return v || null; } };
  const want = r => { wish = r.passkey === false ? r.user.id : null; }, now = () => wish && st().token && st().user && st().user.id === wish && st().orgs.length && !isOpen() && !CT.day.on() && asked() !== wish;
  async function offer() {
    if (!now() || !(await ready()) || !now()) return; asked(wish); wish = null;
    sheet('<h3>Use ' + NAME + ' next time?</h3><p>Then you can sign in without an emailed code.</p><p class="dim">The check happens on your device. CampTally never sees your face or finger. Emailed codes keep working.</p><button class="btn pri" id="pkYes">Turn it on</button><button class="btn" id="pkNo" data-close>Not now</button>');
    $('#pkYes').onclick = () => go($('#pkYes'), closeSheet);
  }
  async function go(b, then) { if (b.disabled) return; b.disabled = true; try { await turnOn(); await then(); toast('On. Next time, sign in with ' + NAME, 4000); } catch (e) { if (!/^(changed|signed_out)$/.test(e.message)) toast(why(e) || 'Not turned on', 4000); } b.disabled = false; }

  /* ---------- Settings: the devices it is on for ---------- */
  const manage = b => busy(b, draw);
  async function draw() {
    const [r, ok] = await Promise.all([api('GET', '/api/me/passkey'), ready()]), l = r.list, day = t => U.when(t).split(' at ')[0]; if (!l) return toast(CT.ui.msg(r));
    sheet('<h3>Sign in with ' + NAME + '</h3><p>' + (l.length ? 'On for this account. Apple devices that share the same passwords need it only once.' : 'Off. Turn it on, and you can sign in without an emailed code.') + '</p>' + (l.length ? '<div class="list">' + l.map(p => '<div class="item"><span class="l"><b>' + U.esc(p.name) + '</b><small>Added ' + day(p.at) + (p.used ? ', used ' + day(p.used) : '') + '</small></span><button class="btn" style="width:auto;flex:none;margin:0" data-pkx="' + U.esc(p.id) + '" aria-label="Remove ' + U.esc(p.name) + '">Remove</button></div>').join('') + '</div><p></p>' : '') +
      (ok ? '<button class="btn pri" id="pkOn">Turn on for this device</button>' : '<div class="note">This browser or device can\'t do it. On an iPhone, use Safari or the Home Screen icon.</div>') + '<button class="btn" data-close>Done</button>');
    if (ok) $('#pkOn').onclick = () => go($('#pkOn'), draw);
    $$('[data-pkx]').forEach(x => { x.onclick = () => busy(x, async () => { const q = await api('POST', '/api/me/passkey/remove', { id: x.dataset.pkx }); if (!q.ok) return toast(CT.ui.msg(q)); await draw(); toast('Removed. You can delete it from your saved passwords too.', 4000); }); });
  }
  CT.passkey = { NAME, ready, button, bind, want, offer, manage };
})();
