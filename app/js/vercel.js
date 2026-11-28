/* CG Motion - publish the project's templates to Vercel, so CasparCG (or a browser source) loads them from a web address.
   Desktop: the token is saved encrypted by the desktop app and every call goes through it (cgNative.vercelApi).
   Browser version: the token stays in this browser and the calls go straight to api.vercel.com. */
var Vercel = { busy: false };

Vercel.slug = function (s) {
  var v = String(s || '').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/-{2,}/g, '-').replace(/^[-._]+|[-._]+$/g, '');
  return (v || 'cg-motion-templates').slice(0, 90);
};
Vercel.browserToken = function (v) {
  try { if (v === undefined) return localStorage.getItem('cgm.vercelToken') || ''; if (v) localStorage.setItem('cgm.vercelToken', v); else localStorage.removeItem('cgm.vercelToken'); } catch (e) {}
  return v || '';
};
Vercel.hasToken = function () { return N && N.vercelToken ? N.vercelToken('has') : Promise.resolve(!!Vercel.browserToken()); };
Vercel.saveToken = function (t) { return N && N.vercelToken ? N.vercelToken('set', t) : Promise.resolve(!!Vercel.browserToken(t)); };
Vercel.forget = function () { return N && N.vercelToken ? N.vercelToken('clear') : Promise.resolve(Vercel.browserToken(null)); };

/* one API call: { method, path, query, json, bytes, headers } -> { status, json, error } */
Vercel.api = function (o) {
  if (N && N.vercelApi) return N.vercelApi(o);
  var q = Object.keys(o.query || {}).filter(function (k) { return o.query[k] != null && o.query[k] !== ''; }).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(o.query[k]); }).join('&');
  var headers = Object.assign({ Authorization: 'Bearer ' + Vercel.browserToken() }, o.headers || {}), body;
  if (o.bytes) { body = o.bytes; headers['Content-Type'] = 'application/octet-stream'; } else if (o.json !== undefined) { body = JSON.stringify(o.json); headers['Content-Type'] = 'application/json'; }
  return fetch('https://api.vercel.com' + o.path + (q ? '?' + q : ''), { method: o.method || 'GET', headers: headers, body: body })
    .then(function (r) { return r.text().then(function (t) { var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) {} return { status: r.status, json: j }; }); })
    .catch(function (e) { return { status: 0, error: 'The browser could not reach Vercel (' + e.message + '). Publish from the desktop app instead.' }; });
};
Vercel.err = function (r) {
  if (!r) return 'no answer';
  if (r.error) return r.error;
  var m = r.json && r.json.error && (r.json.error.message || r.json.error.code);
  if (r.status === 401 || r.status === 403) return (m || 'Vercel refused the token') + '. Check the token (it may have expired) and the account.';
  return (m || r.text || 'Vercel answered ' + r.status);
};
Vercel.sha1 = function (bytes) {
  return crypto.subtle.digest('SHA-1', bytes).then(function (d) { return Array.prototype.map.call(new Uint8Array(d), function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); });
};
Vercel.probe = function (url) {
  if (N && N.probeUrl) return N.probeUrl(url);
  return fetch(url, { cache: 'no-store' }).then(function (r) { return { status: r.status }; }).catch(function () { return { status: 401 }; });
};
Vercel.copy = function (text) {
  if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).then(function () { UI.status('Copied: ' + text); });
  var t = h('textarea', { value: text }); UI.doc.body.appendChild(t); t.select(); try { UI.doc.execCommand('copy'); } catch (e) {} UI.doc.body.removeChild(t); UI.status('Copied: ' + text);
  return Promise.resolve();
};

/* the page at the root of the published site: every template with its address and a CasparCG command */
Vercel.indexPage = function (title, list) {
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(title) + ' - templates</title>' +
    '<style>body{margin:0;background:#0f0f0f;color:#f1f1f1;font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;padding:24px}h1{font-size:22px;margin:0 0 4px}p{color:#a8a8a8;margin:0 0 18px}' +
    'table{border-collapse:collapse;width:100%;max-width:1100px}td,th{padding:8px 10px;border-bottom:1px solid #2a2a2a;text-align:left;vertical-align:top}th{color:#a8a8a8;font-weight:600;font-size:12px;text-transform:uppercase;letter-spacing:.06em}' +
    'a{color:#00ff83}code{font-family:ui-monospace,Consolas,monospace;font-size:13px;background:#1b1b1b;padding:2px 6px;word-break:break-all}</style></head><body>' +
    '<h1>' + esc(title) + '</h1><p>CasparCG templates made with CG Motion. Published ' + esc(new Date().toLocaleString()) + '. Add <code>#preview</code> to an address to try it in a browser (P play, N next, S stop).</p>' +
    '<table><tr><th>Template</th><th>Address</th><th>CasparCG</th></tr>' + list.map(function (t) {
      return '<tr><td>' + esc(t.name) + '</td><td><a href="' + esc(t.file) + '#preview">' + esc(t.file) + '</a></td><td><code>CG 1-20 ADD 1 "' + esc(t.file) + '" 1</code></td></tr>';
    }).join('') + '</table><script>document.querySelectorAll("code").forEach(function(c){c.textContent=c.textContent.replace(/"([^"]+\\.html)"/,function(m,f){return "\\""+new URL(f,location.href).href+"\\""})});document.querySelectorAll("td a").forEach(function(a){a.textContent=new URL(a.getAttribute("href"),location.href).href.replace("#preview","")})</script></body></html>';
};

/* publish every template of the project; onStep(text) reports progress */
Vercel.publish = async function (opts, onStep) {
  var p = App.project, ids = IO.templateIds(), files = [], list = [], enc = new TextEncoder(), i;
  var q = opts.teamId ? { teamId: opts.teamId } : {};
  for (i = 0; i < ids.length; i++) {
    var id = ids[i], c = App.comp(id), file = IO.asComp(id, function () { return IO.safeName(); }) + '.html';
    onStep('Building "' + c.name + '" (' + (i + 1) + ' of ' + ids.length + ')...');
    var html = await IO.buildHTMLFor(id);
    files.push({ file: file, bytes: enc.encode(html) });
    list.push({ name: c.name, file: file });
  }
  files.push({ file: 'index.html', bytes: enc.encode(Vercel.indexPage(p.name || 'CG Motion', list)) });
  files.push({ file: 'vercel.json', bytes: enc.encode(JSON.stringify({ cleanUrls: false, headers: [{ source: '/(.*)', headers: [{ key: 'Access-Control-Allow-Origin', value: '*' }, { key: 'Cache-Control', value: 'no-cache, max-age=0' }] }] }, null, 2)) });
  var refs = [];
  for (i = 0; i < files.length; i++) {
    var f = files[i], sha = await Vercel.sha1(f.bytes);
    onStep('Uploading ' + f.file + ' (' + (f.bytes.length / 1048576).toFixed(2) + ' MB)...');
    var up = await Vercel.api({ method: 'POST', path: '/v2/files', query: q, bytes: f.bytes, headers: { 'x-vercel-digest': sha } });
    if (up.status !== 200) throw new Error('Upload of ' + f.file + ' failed: ' + Vercel.err(up));
    refs.push({ file: f.file, sha: sha, size: f.bytes.length });
  }
  onStep('Publishing...');
  var dep = await Vercel.api({ method: 'POST', path: '/v13/deployments', query: Object.assign({ skipAutoDetectionConfirmation: 1 }, q), json: {
    name: opts.project, files: refs, target: 'production',
    projectSettings: { framework: null, buildCommand: null, installCommand: null, outputDirectory: null, devCommand: null }
  } });
  if (dep.status !== 200 || !dep.json || !dep.json.id) throw new Error(Vercel.err(dep));
  var d = dep.json, waited = 0;
  while (d.readyState !== 'READY' && d.readyState !== 'ERROR' && d.readyState !== 'CANCELED' && waited < 120000) {
    onStep('Vercel is getting it ready (' + String(d.readyState || 'queued').toLowerCase() + ')...');
    await new Promise(function (r) { setTimeout(r, 2000); }); waited += 2000;
    var st = await Vercel.api({ path: '/v13/deployments/' + d.id, query: q });
    if (st.status === 200 && st.json) d = st.json;
  }
  if (d.readyState !== 'READY') throw new Error('The deployment did not finish (' + (d.readyState || 'timed out') + ').');
  /* the lasting address: the project's own .vercel.app domain, not the one-off deployment address */
  var base = null, dm = await Vercel.api({ path: '/v9/projects/' + encodeURIComponent(opts.project) + '/domains', query: q });
  var doms = dm.status === 200 && dm.json && dm.json.domains ? dm.json.domains.map(function (x) { return x.name; }) : [];
  var custom = doms.filter(function (n) { return !/\.vercel\.app$/.test(n); }), own = doms.filter(function (n) { return /\.vercel\.app$/.test(n); }).sort(function (a, b) { return a.length - b.length; });
  base = custom[0] || own[0] || (d.alias && d.alias[0]) || d.url;
  base = 'https://' + String(base).replace(/^https?:\/\//, '').replace(/\/$/, '') + '/';
  return { base: base, list: list, projectId: d.projectId };
};

/* turn off "Vercel Authentication" for the project, so CasparCG can open the templates without signing in */
Vercel.makePublic = function (project, teamId) {
  return Vercel.api({ method: 'PATCH', path: '/v9/projects/' + encodeURIComponent(project), query: teamId ? { teamId: teamId } : {}, json: { ssoProtection: null } });
};

Vercel.open = function () {
  var host = UI.doc.body, box = h('div', { class: 'modal wide vercel' }), bg = h('div', { class: 'modal-bg' }, box);
  function close() { if (bg.parentNode) host.removeChild(bg); }
  host.appendChild(bg);
  Vercel.hasToken().then(function (has) { if (has) main(); else tokenForm(); });

  function tokenForm(msg) {
    box.innerHTML = '';
    var inp = h('input', { type: 'password', placeholder: 'Paste the token here', autocomplete: 'off' });
    inp.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') save(); });
    var err = h('p', { class: 'hint warn', text: msg || '' });
    function save() {
      var t = inp.value.trim(); if (!t) return;
      Vercel.saveToken(t).then(function () { main(); });
    }
    box.appendChild(h('div', { class: 'modal-title', text: 'Publish templates to Vercel' }));
    box.appendChild(h('p', { text: 'Vercel hosts your templates at a web address that CasparCG (and vMix or OBS browser sources) can load, on any machine with internet. It needs an access token from your Vercel account, once.' }));
    box.appendChild(h('ol', { class: 'hint' }, [
      h('li', {}, ['Sign in at vercel.com (free Hobby plan is fine) and open ', h('a', { href: '#', text: 'Account settings > Tokens', onclick: function (e) { e.preventDefault(); Update.open('https://vercel.com/account/settings/tokens'); } }), '.']),
      h('li', { text: 'Create a token (name it CG Motion, choose your account as the scope), copy it and paste it below.' })
    ]));
    box.appendChild(inp);
    box.appendChild(h('p', { class: 'hint', text: N ? 'The token is saved encrypted on this computer and only sent to Vercel.' : 'The token is kept in this browser only. Use a token with an expiry date, and click Forget token on a shared computer.' }));
    box.appendChild(err);
    box.appendChild(h('div', { class: 'modal-btns' }, [h('button', { text: 'Cancel', onclick: close }), h('button', { class: 'primary', text: 'Save token', onclick: save })]));
    inp.focus();
  }

  function main() {
    box.innerHTML = '';
    var p = App.project, saved = p.vercel || {}, ids = IO.templateIds();
    var acct = h('select', {}, [h('option', { value: '', text: 'Loading accounts...' })]);
    var proj = h('input', { type: 'text', value: saved.project || Vercel.slug((p.name || 'cg-motion') + '-templates') });
    proj.addEventListener('keydown', function (e) { e.stopPropagation(); });
    proj.addEventListener('change', function () { proj.value = Vercel.slug(proj.value); });
    var stat = h('p', { class: 'hint' }), out = h('div', { class: 'vercel-out' });
    var pub = h('button', { class: 'primary', text: 'Publish ' + ids.length + ' template' + (ids.length === 1 ? '' : 's'), onclick: go });
    box.appendChild(h('div', { class: 'modal-title', text: 'Publish templates to Vercel' }));
    box.appendChild(h('p', { text: 'Every template in this project is uploaded to one Vercel project and gets its own address. Publishing again replaces them all with the current versions, at the same addresses.' }));
    box.appendChild(h('div', { class: 'f' }, [h('label', { text: 'Account' }), acct]));
    box.appendChild(h('div', { class: 'f' }, [h('label', { text: 'Project' }), proj]));
    box.appendChild(h('p', { class: 'hint', text: 'Lower case letters, numbers and dashes. It becomes the address, for example https://' + Vercel.slug(proj.value) + '.vercel.app (Vercel adds a few letters when that name is taken).' }));
    box.appendChild(h('div', { class: 'hint', text: 'Templates: ' + ids.map(function (id) { return App.comp(id).name; }).join(', ') }));
    box.appendChild(stat); box.appendChild(out);
    box.appendChild(h('div', { class: 'modal-btns' }, [
      h('button', { text: 'Forget token', title: 'Remove the saved Vercel token from this ' + (N ? 'computer' : 'browser'), onclick: function () { Vercel.forget().then(function () { tokenForm('Token removed.'); }); } }),
      h('button', { text: 'Close', onclick: close }), pub
    ]));
    if (saved.url) showResult({ base: saved.url, list: ids.map(function (id) { return { name: App.comp(id).name, file: IO.asComp(id, function () { return IO.safeName(); }) + '.html' }; }) }, true);
    /* the account list: your own account and every team the token can reach */
    Promise.all([Vercel.api({ path: '/v2/user' }), Vercel.api({ path: '/v2/teams', query: { limit: 50 } })]).then(function (r) {
      if (r[0].status !== 200) { tokenForm('Vercel did not accept the saved token: ' + Vercel.err(r[0])); return; }
      var u = r[0].json && r[0].json.user || {}, teams = (r[1].status === 200 && r[1].json && r[1].json.teams) || [];
      acct.innerHTML = '';
      /* the Hobby account itself is a team in newer Vercel accounts: list the teams, and your own name when it is not one of them */
      var opts = teams.map(function (t) { return { v: t.id, n: t.name || t.slug }; });
      if (!opts.length || u.defaultTeamId == null) opts.unshift({ v: '', n: (u.name || u.username || 'My account') + ' (personal)' });
      opts.forEach(function (o) { acct.appendChild(h('option', { value: o.v, text: o.n })); });
      acct.value = saved.teamId != null && opts.some(function (o) { return o.v === saved.teamId; }) ? saved.teamId : (u.defaultTeamId && opts.some(function (o) { return o.v === u.defaultTeamId; }) ? u.defaultTeamId : opts[0].v);
    });
    function go() {
      if (Vercel.busy) return;
      if (!ids.length) { stat.textContent = 'There are no templates to publish.'; return; }
      Vercel.busy = true; pub.disabled = true; out.innerHTML = '';
      var o = { project: Vercel.slug(proj.value), teamId: acct.value };
      proj.value = o.project;
      Vercel.publish(o, function (t) { stat.textContent = t; }).then(function (res) {
        p.vercel = { project: o.project, teamId: o.teamId, url: res.base, at: new Date().toISOString() };
        App.commit();
        stat.textContent = 'Published ' + res.list.length + ' template' + (res.list.length === 1 ? '' : 's') + ' to ' + res.base + IO.fontNote(IO.lastFonts);
        showResult(res, false);
        UI.status('Templates published to ' + res.base);
      }).catch(function (e) { stat.textContent = 'Publishing failed: ' + e.message; }).then(function () { Vercel.busy = false; pub.disabled = false; });
    }
    function showResult(res, old) {
      out.innerHTML = '';
      if (old) out.appendChild(h('p', { class: 'hint', text: 'Last published' + (saved.at ? ' ' + new Date(saved.at).toLocaleString() : '') + ':' }));
      out.appendChild(h('div', { class: 'pbar' }, [
        h('button', { text: 'Open the list of templates', onclick: function () { Update.open(res.base); } }),
        h('button', { text: 'Copy site address', onclick: function () { Vercel.copy(res.base); } })
      ]));
      res.list.forEach(function (t) {
        var url = res.base + encodeURI(t.file), cmd = 'CG 1-20 ADD 1 "' + url + '" 1';
        out.appendChild(h('div', { class: 'vercel-row' }, [
          h('b', { text: t.name }), h('code', { text: url }),
          h('div', { class: 'pbar' }, [pbtn('Copy address', function () { Vercel.copy(url); }), pbtn('Copy CasparCG command', function () { Vercel.copy(cmd); }, cmd), pbtn('Preview', function () { Update.open(url + '#preview'); })])
        ]));
      });
      if (old || !res.list.length) return;
      /* can CasparCG open it without signing in? */
      var warn = h('div', { class: 'hint' , text: 'Checking that the templates are open to CasparCG...' });
      out.insertBefore(warn, out.firstChild);
      Vercel.probe(res.base + encodeURI(res.list[0].file)).then(function (r) {
        if (r.status === 200) { warn.textContent = 'The templates are public: CasparCG can load them by address.'; return; }
        warn.className = 'hint warn';
        warn.textContent = 'Vercel asks for a sign-in on these addresses (Vercel Authentication is on for this project), so CasparCG would only get a login page. ';
        warn.appendChild(h('button', { text: 'Make this project public', title: 'Turns off Vercel Authentication for the ' + p.vercel.project + ' project only. Anyone with an address can then open those templates.', onclick: function (e) {
          var b = e.target; b.disabled = true;
          Vercel.makePublic(p.vercel.project, p.vercel.teamId).then(function (r2) {
            if (r2.status !== 200) { warn.textContent = 'Could not change it: ' + Vercel.err(r2) + '. In Vercel, open the project > Settings > Deployment Protection and turn off Vercel Authentication.'; return; }
            setTimeout(function () { Vercel.probe(res.base + encodeURI(res.list[0].file)).then(function (r3) {
              warn.className = 'hint'; warn.textContent = r3.status === 200 ? 'Done: the templates are public now.' : 'Changed. It can take a minute before the addresses open without a sign-in.';
            }); }, 2500);
          });
        } }));
      });
    }
  }
};
