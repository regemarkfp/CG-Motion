/* CG Motion - licences: Free (watermark on exports) or Pro / Studio with a key from regemarkfp.com.
   While the website has plans switched off (the beta), everything is unlocked for everyone.
   The website signs each activation (ECDSA P-256); the signed licence is kept here and checked again
   at least every 30 days, so CG Motion keeps working offline in between. */
var License = { server: 'https://regemarkfp.com', product: 'cg-motion', state: null, enforce: false, pubKey: null };

License.load = function () {
  try { License.state = JSON.parse(localStorage.getItem('cgm.licence') || 'null'); } catch (e) { License.state = null; }
  try { License.enforce = localStorage.getItem('cgm.licence.enforce') === '1'; } catch (e) { License.enforce = false; }
  try { var s = localStorage.getItem('cgm.licence.server'); if (s && /^https?:\/\//.test(s)) License.server = s.replace(/\/+$/, ''); } catch (e) {}
};
License.save = function () {
  try {
    if (License.state) localStorage.setItem('cgm.licence', JSON.stringify(License.state)); else localStorage.removeItem('cgm.licence');
    localStorage.setItem('cgm.licence.enforce', License.enforce ? '1' : '0');
  } catch (e) {}
};
/* this computer's id: made once, kept */
License.machine = function () {
  var m = '';
  try { m = localStorage.getItem('cgm.machine') || ''; } catch (e) {}
  if (!m) {
    var b = new Uint8Array(12); (window.crypto || {}).getRandomValues ? crypto.getRandomValues(b) : b.forEach(function (x, i) { b[i] = Math.random() * 256; });
    m = 'm-' + Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    try { localStorage.setItem('cgm.machine', m); } catch (e) {}
  }
  return m;
};
License.call = function (path, body) {
  var o = body ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-RFP': '1' }, body: JSON.stringify(body) } : {};
  return fetch(License.server + path, o).then(function (r) {
    return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || ('The licence server answered ' + r.status)); e.status = r.status; throw e; } return j; });
  });
};

/* the licence on this computer is good: signed by the website, not run out, checked in the last 30 days */
License.pro = function () {
  var s = License.state, l = s && s.license, now = Date.now();
  if (!l || !s.ok) return false;
  if (l.tier !== 'pro' && l.tier !== 'studio') return false;
  if (l.validUntil && l.validUntil < now) return false;
  if (l.checkBy && l.checkBy < now) return false;
  return true;
};
/* exports carry a small watermark only once plans are switched on and there is no good licence */
License.watermark = function () { return License.enforce && !License.pro(); };
License.label = function () {
  if (License.pro()) return (License.state.license.tier === 'studio' ? 'Studio' : 'Pro') + ' – ' + License.state.license.email;
  return License.enforce ? 'Free (exports have a watermark)' : 'Free while in beta: everything is unlocked';
};

/* base64url helpers and the signature check (WebCrypto) */
function licB64(s) { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
License.key = function () {
  if (License.pubKey) return Promise.resolve(License.pubKey);
  var spki = '';
  try { spki = localStorage.getItem('cgm.licence.pub') || ''; } catch (e) {}
  var got = spki ? Promise.resolve(spki) : License.call('/api/licenses/public-key').then(function (k) { try { localStorage.setItem('cgm.licence.pub', k.spki); } catch (e) {} return k.spki; });
  return got.then(function (b64) {
    var raw = Uint8Array.from(atob(b64), function (c) { return c.charCodeAt(0); });
    return crypto.subtle.importKey('spki', raw, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  }).then(function (k) { License.pubKey = k; return k; });
};
License.verify = function (token) {
  var parts = String(token || '').split('.');
  if (parts.length !== 2 || !window.crypto || !crypto.subtle) return Promise.resolve(null);
  return License.key().then(function (k) {
    return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, licB64(parts[1]), new TextEncoder().encode(parts[0]));
  }).then(function (ok) {
    if (!ok) return null;
    var l = JSON.parse(new TextDecoder().decode(licB64(parts[0])));
    return l.product === License.product && l.machine === License.machine() ? l : null;
  }).catch(function () { return null; });
};

/* activate a key on this computer (also used to refresh the licence) */
License.activate = function (key) {
  var name = N && N.hostname ? N.hostname() : Promise.resolve(/Win/.test(navigator.platform) ? 'Windows PC' : /Mac/.test(navigator.platform) ? 'Mac' : 'Computer');
  return Promise.all([name.catch(function () { return 'Computer'; }), Update.version()]).then(function (x) {
    return License.call('/api/licenses/activate', { key: key, machine: License.machine(), name: x[0], product: License.product, version: x[1] });
  }).then(function (r) {
    return License.verify(r.token).then(function (l) {
      if (!l) throw new Error('The licence from the server could not be checked. Try again.');
      License.state = { key: key, token: r.token, license: l, ok: true, at: Date.now() };
      License.enforce = !!r.enforce;
      License.save(); License.changed();
      return l;
    });
  });
};
License.deactivate = function () {
  var s = License.state;
  if (!s) return Promise.resolve();
  return License.call('/api/licenses/deactivate', { key: s.key, machine: License.machine() }).catch(function () {}).then(function () { License.state = null; License.save(); License.changed(); });
};
/* at start: is the beta over (plans on)? refresh the licence every few days; offline keeps what was there */
License.init = function () {
  License.load();
  var s = License.state;
  (s && s.token ? License.verify(s.token).then(function (l) { if (!l) { License.state = null; License.save(); } else s.license = l; }) : Promise.resolve()).then(function () {
    License.changed();
    return License.call('/api/licenses/status/' + License.product).then(function (st) { License.enforce = !!st.enforce; License.plans = st.plans || []; License.save(); License.changed(); }).catch(function () {});
  }).then(function () {
    s = License.state;
    if (s && s.key && (!s.at || Date.now() - s.at > 3 * 864e5)) {
      return License.activate(s.key).catch(function (e) {
        if (e.status === 403 || e.status === 402 || e.status === 404) { License.state.ok = false; License.save(); License.changed(); UI.status('Licence: ' + e.message); }
      });
    }
  });
};
License.changed = function () {
  var b = document.getElementById('licBadge');
  if (b) { b.textContent = License.pro() ? (License.state.license.tier === 'studio' ? 'STUDIO' : 'PRO') : License.enforce ? 'FREE' : 'BETA'; b.title = License.label(); b.className = 'lic-badge ' + (License.pro() ? 'pro' : License.enforce ? 'free' : 'beta'); }
  if (License.refreshDialog) License.refreshDialog();
};

/* Help > Licence... */
License.open = function () {
  var host = UI.doc.body, bg, info = h('div', { class: 'lic-info' }), msg = h('div', { class: 'hint' });
  var key = h('input', { type: 'text', placeholder: 'CGM-XXXX-XXXX-XXXX-XXXX', spellcheck: 'false', style: 'width:100%;font-family:monospace;letter-spacing:1px' });
  var actBtn = h('button', { class: 'primary', text: 'Activate' }), offBtn = h('button', { text: 'Remove from this computer' });
  function day(t) { return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); }
  function refresh() {
    var s = License.state, l = s && s.license;
    info.innerHTML = '';
    info.appendChild(h('div', { class: 'lic-now', text: License.label() }));
    if (l) {
      info.appendChild(h('div', { class: 'hint', text: [l.plan, 'key ' + s.key, l.validUntil ? (s.ok ? 'until ' : 'ran out ') + day(l.validUntil) : 'yours to keep', l.updatesUntil ? 'updates until ' + day(l.updatesUntil) : ''].filter(Boolean).join('  ·  ') }));
      if (!s.ok) info.appendChild(h('div', { class: 'hint warn', text: 'This licence is no longer accepted. See My licences on the website.' }));
    }
    if (!License.enforce) info.appendChild(h('div', { class: 'hint', text: 'CG Motion is free while in beta. A key bought now is ready the day plans switch on.' }));
    offBtn.style.display = s ? '' : 'none';
    key.value = s ? s.key : key.value;
  }
  License.refreshDialog = refresh;
  actBtn.addEventListener('click', function () {
    var k = key.value.trim().toUpperCase();
    if (!/^[A-Z]{3}-?(\w{4}-?){3}\w{4}$/.test(k)) { msg.textContent = 'Paste the whole key, like CGM-ABCD-EFGH-JKLM-NPQR.'; return; }
    actBtn.disabled = true; msg.textContent = 'Activating...';
    License.activate(k).then(function (l) { msg.textContent = '✓ Activated: ' + l.plan + '. Thank you!'; }).catch(function (e) { msg.textContent = e.message; }).then(function () { actBtn.disabled = false; });
  });
  offBtn.addEventListener('click', function () { offBtn.disabled = true; License.deactivate().then(function () { msg.textContent = 'Removed. The seat is free for another computer.'; offBtn.disabled = false; }); });
  function done() { License.refreshDialog = null; if (bg.parentNode) host.removeChild(bg); }
  bg = h('div', { class: 'modal-bg', onclick: function (e) { if (e.target === bg) done(); } }, h('div', { class: 'modal lic' }, [
    h('div', { class: 'about-name', text: 'Licence' }), info,
    h('label', { class: 'hint', text: 'Licence key' }), key, msg,
    h('div', { class: 'modal-btns' }, [
      h('button', { text: 'Plans and prices', onclick: function () { Update.open(License.server + '/software/' + License.product); } }),
      h('button', { text: 'My licences', onclick: function () { Update.open(License.server + '/account/licences'); } }),
      offBtn, actBtn,
      h('button', { text: 'Close', onclick: done })
    ])
  ]));
  refresh();
  host.appendChild(bg);
  key.focus();
};
