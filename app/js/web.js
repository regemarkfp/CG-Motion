/* CG Motion in a web browser (the Vercel version): keeps the project you are working on in this browser,
   so closing the tab or a crash does not lose it. The desktop app saves to files instead and skips all of this. */
var Web = { on: !window.cgNative, last: '' };

Web.db = function () {
  if (Web._db) return Web._db;
  Web._db = new Promise(function (res, rej) {
    var r = indexedDB.open('cg-motion', 1);
    r.onupgradeneeded = function () { r.result.createObjectStore('kv'); };
    r.onsuccess = function () { res(r.result); };
    r.onerror = function () { rej(r.error); };
  });
  return Web._db;
};
Web.put = function (k, v) {
  return Web.db().then(function (db) { return new Promise(function (res, rej) { var t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = function () { res(true); }; t.onerror = function () { rej(t.error); }; }); });
};
Web.get = function (k) {
  return Web.db().then(function (db) { return new Promise(function (res) { var q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = function () { res(q.result || null); }; q.onerror = function () { res(null); }; }); }).catch(function () { return null; });
};
/* the project as it is now, kept every few seconds while it changes */
Web.keep = function () {
  if (!Web.on || window.__test || !App.project) return;
  var data = JSON.stringify(App.project);
  if (data === Web.last) return;
  /* an empty project straight after start-up is not worth keeping over yesterday's work */
  if (!App.dirty && !Web.last) { Web.last = data; return; }
  Web.last = data;
  Web.put('autosave', { data: data, name: App.project.name || 'Untitled', comps: (App.project.comps || []).length, at: Date.now() })
    .catch(function (e) { UI.status('This browser could not keep a copy of the project (' + e.message + '). Use File > Save now and then.', true); });
};
Web.start = function () {
  if (!Web.on || window.__test) return;
  setInterval(Web.keep, 10000);
  window.addEventListener('pagehide', Web.keep);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') Web.keep(); });
};
Web.restore = function () {
  return Web.get('autosave').then(function (r) {
    if (!r) { UI.status('Nothing kept in this browser yet.'); return; }
    App.load(IO.parse(r.data), null);
    App.setDirty(true);
    Web.last = r.data;
    IO.hideStart();
    UI.status('Continued "' + r.name + '" from ' + new Date(r.at).toLocaleString() + '. Use File > Save to keep a file of it as well.', true);
  });
};
