/* CG Motion - the walkthrough: a short guided tour of the editor.
   It runs by itself the first time CG Motion starts (once the start screen is closed), Help > Walkthrough plays it again,
   and after an update only the steps for the new features play (Help > What's new plays those again).
   A step: { since: version it is new in, title, text, target: CSS selector or function returning an element, show: panel to open first }.
   Add steps for new features with since set to the new version: that is all an update needs. */
var Tour = { KEY: 'cgm.tour', on: null };

Tour.STEPS = [
  { since: '1.0', title: 'Welcome to CG Motion', text: 'A timeline editor for broadcast graphics. What you build here plays in CasparCG (and OGraf) as a template your operators fill with live data. This walkthrough takes about a minute. Use the arrow keys or the buttons; Esc stops it.' },
  { since: '1.0', title: 'Menus', target: '#menus', text: 'Projects, import (Photoshop, Affinity, Loopic, vMix titles), export and every command live here. Help has the guide, the tutorial project and this walkthrough.' },
  { since: '1.0', title: 'Tools', target: '#topbar', text: 'Draw text, rectangles and ellipses straight in the viewer. Image slots, tables, charts, crawls and repeaters (one row of data repeated for standings or scorecards) are one click away.' },
  { since: '1.0', title: 'The viewer', target: '#center', text: 'Your composition at broadcast size. Drag layers to move them, the handles to size them. Safe areas and snapping are below it.' },
  { since: '1.0', title: 'The timeline', target: '#timeline', text: 'Layers on the left, keyframes on the right. The orange stop marker is where the graphic holds on air: PLAY runs up to it, STOP plays the rest (the way out).' },
  { since: '1.0', title: 'The inspector', target: '#right', text: 'Every property of the selected layer. Tick "Editable from CasparCG" to turn a text into a field the operator fills, and map colours, sizes or visibility to fields too.' },
  { since: '1.0', title: 'Assets and compositions', target: '#pn-assets', show: 'assets', text: 'Fonts, images, image sequences and Lottie files, and the compositions of the project. A composition can be used inside another as a layer, a pre-comp.' },
  { since: '1.0', title: 'Test it like it is live', target: '#pn-control', show: 'control', text: 'Play, Next and Stop the template here exactly as CasparCG will, type test values into the fields and try the invokes (named actions like "compact" or "wicket").' },
  { since: '1.0', title: 'CasparCG', target: '#pn-caspar', show: 'caspar', text: 'Point CG Motion at your CasparCG server and template folder: Export + load puts the template on air for a real test.' },
  { since: '1.0', title: 'Export', target: function () { return Tour.button(/^Export template$/); }, text: 'Writes the composition as a single HTML template (fonts and pictures inside it) into your export folder. Save keeps the editable project (.cgm).' },
  { since: '1.8', title: 'Updates inside CG Motion', target: function () { return Tour.menu('About'); }, text: 'CG Motion checks for new versions when it starts and can download and install them for you. About > Check for updates does it by hand.' },
  { since: '1.9', title: 'Build graphics with an AI assistant', target: function () { return Tour.menu('Help'); }, text: 'Help > AI assistant (MCP) lets Claude (or another AI assistant on this computer) build and change graphics in your project: compositions, layers, animation, repeaters, invokes and live tests. You watch every change happen here and can undo it.' },
  { since: '1.10', title: 'Bold and italic from the data', target: '#right', text: 'Text layers read formatting tags: send <i>Ruan</i> <b>Osborne</b> from CasparCG, OGraf or RFP Manager (Ctrl+B / Ctrl+I there) and it shows in italic and bold. <u>, <s>, <sup>, <sub> and <br> work too; anything else stays plain text. Untick Formatting tags in the Inspector to show tags as typed.' },
  { since: '1.13', title: 'Paths: course maps that draw themselves on', target: function () { return Tour.button(/^Path$/); }, text: 'The Path tool (P) draws a route point by point over a map or drone photo, or Import route reads a GPX (Strava, Garmin), KML or GeoJSON file. The line draws on, splits into coloured sectors with labels, and a live marker can follow the leader from the data. Any layer can also ride along a path: Inspector > Motion path.' },
  { since: '1.14', title: '3D layers', target: '#timeline', text: 'The cube beside a layer in the timeline makes it a 3D layer: Position Z and X / Y / Z Rotation with its own perspective. Shapes and pictures can be extruded so a solid edge shows as they turn: a logo that spins in, a slanted bar that swings open.' },
  { since: '1.15', title: 'Expressions and the pick whip', target: '#timeline', text: 'Open a layer\'s properties in the timeline: = gives a property a formula, and the @ pick whip links it to another layer\'s property – drag it there. Then scale or offset it (* -2, + 100), or use time, wiggle(2, 20), loop() and data fields.' },
  { since: '1.9', title: 'Watch this again', target: function () { return Tour.menu('Help'); }, text: 'Help > Walkthrough plays this tour again any time, and Help > What\'s new shows only what changed in the last update.', always: true }
];

/* version strings compared as numbers: 1.10 is newer than 1.9 */
Tour.cmp = function (a, b) {
  var x = String(a || '0').split('.'), y = String(b || '0').split('.'), i, d;
  for (i = 0; i < Math.max(x.length, y.length); i++) { d = (parseInt(x[i], 10) || 0) - (parseInt(y[i], 10) || 0); if (d) return d < 0 ? -1 : 1; }
  return 0;
};
Tour.state = function () { try { return JSON.parse(localStorage.getItem(Tour.KEY) || 'null'); } catch (e) { return null; } };
Tour.mark = function (v) { try { localStorage.setItem(Tour.KEY, JSON.stringify({ seen: v, at: Date.now() })); } catch (e) {} };
Tour.button = function (re) { return [].slice.call(document.querySelectorAll('#topbar button, #topbar a, button')).filter(function (b) { return re.test(b.textContent.trim()) && b.offsetParent; })[0] || null; };
Tour.menu = function (name) { return [].slice.call(document.querySelectorAll('#menus .menu-b')).filter(function (b) { return b.textContent.trim() === name; })[0] || null; };

/* the steps new since a version (plus the closing one) */
Tour.newSince = function (seen) {
  var list = Tour.STEPS.filter(function (s) { return !s.always && Tour.cmp(s.since, seen) > 0; });
  return list.length ? list.concat(Tour.STEPS.filter(function (s) { return s.always; })) : [];
};

Tour.start = function (steps, heading) {
  Tour.stop();
  steps = (steps || Tour.STEPS).slice();
  if (!steps.length) { UI.status('Nothing new to show.'); return; }
  /* the side panel tab that was open comes back afterwards */
  var sideTab = (window.Dock && Dock.groupOf && Dock.groupOf('assets') || {}).active;
  var i = 0, layer = h('div', { class: 'tour' }), hole = h('div', { class: 'tour-hole' }), card = h('div', { class: 'tour-card', role: 'dialog', 'aria-live': 'polite' });
  layer.appendChild(hole); layer.appendChild(card);
  document.body.appendChild(layer);
  function target(s) {
    if (s.show && window.Dock && Dock.show) { try { Dock.show(s.show); } catch (e) {} }
    var t = typeof s.target === 'function' ? s.target() : (s.target ? document.querySelector(s.target) : null);
    if (!t || !t.offsetParent) return null;
    var r = t.getBoundingClientRect();
    return r.width > 4 && r.height > 4 ? r : null;
  }
  function place(r) {
    var W = window.innerWidth, H = window.innerHeight, cw = Math.min(380, W - 32);
    card.style.width = cw + 'px';
    if (!r) { hole.style.cssText = 'left:50%;top:50%;width:0;height:0'; card.style.left = Math.round((W - cw) / 2) + 'px'; card.style.top = Math.round(H / 2 - card.offsetHeight / 2) + 'px'; return; }
    var pad = 6;
    hole.style.cssText = 'left:' + (r.left - pad) + 'px;top:' + (r.top - pad) + 'px;width:' + (r.width + pad * 2) + 'px;height:' + (r.height + pad * 2) + 'px';
    var ch = card.offsetHeight, x, y;
    /* beside the spotlight where there is room: below, above, right, left, else inside it */
    if (r.bottom + 14 + ch < H) { y = r.bottom + 14; x = r.left; }
    else if (r.top - 14 - ch > 0) { y = r.top - 14 - ch; x = r.left; }
    else if (r.right + 14 + cw < W) { x = r.right + 14; y = r.top; }
    else if (r.left - 14 - cw > 0) { x = r.left - 14 - cw; y = r.top; }
    else { x = r.left + r.width / 2 - cw / 2; y = r.top + r.height / 2 - ch / 2; }
    card.style.left = Math.round(Math.max(12, Math.min(W - cw - 12, x))) + 'px';
    card.style.top = Math.round(Math.max(12, Math.min(H - ch - 12, y))) + 'px';
  }
  function show() {
    var s = steps[i];
    card.innerHTML = '';
    card.appendChild(h('div', { class: 'tour-k', text: (heading || 'Walkthrough') + '  ·  ' + (i + 1) + ' / ' + steps.length }));
    card.appendChild(h('div', { class: 'tour-t', text: s.title }));
    card.appendChild(h('div', { class: 'tour-x', text: s.text }));
    card.appendChild(h('div', { class: 'tour-b' }, [
      h('button', { text: 'Skip', title: 'Stop the walkthrough (Esc). Help > Walkthrough plays it again.', onclick: Tour.stop }),
      h('span', { class: 'grow' }),
      i > 0 ? h('button', { text: 'Back', onclick: function () { go(-1); } }) : null,
      h('button', { class: 'primary', text: i === steps.length - 1 ? 'Done' : 'Next', onclick: function () { go(1); } })
    ]));
    place(target(s));
    var nb = card.querySelector('.primary'); if (nb) nb.focus();
  }
  function go(d) { i += d; if (i < 0) i = 0; if (i >= steps.length) { Tour.stop(); return; } show(); }
  function key(e) {
    if (e.key === 'Escape') { e.preventDefault(); Tour.stop(); }
    else if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); go(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    e.stopPropagation();
  }
  function resize() { place(target(steps[i])); }
  document.addEventListener('keydown', key, true);
  window.addEventListener('resize', resize);
  Tour.on = { layer: layer, off: function () { document.removeEventListener('keydown', key, true); window.removeEventListener('resize', resize); if (sideTab && window.Dock && Dock.show) { try { Dock.show(sideTab); } catch (e) {} } } };
  show();
};
Tour.stop = function () {
  if (!Tour.on) return;
  Tour.on.off();
  if (Tour.on.layer.parentNode) Tour.on.layer.parentNode.removeChild(Tour.on.layer);
  Tour.on = null;
};
Tour.full = function () { Tour.start(Tour.STEPS, 'Walkthrough'); };
Tour.whatsNew = function () {
  Update.version().then(function (v) {
    /* the steps of this version (or the newest steps when the version has none) */
    var mine = Tour.STEPS.filter(function (s) { return !s.always && Tour.cmp(s.since, v) === 0; });
    if (!mine.length) { var top = Tour.STEPS.reduce(function (m, s) { return Tour.cmp(s.since, m) > 0 ? s.since : m; }, '0'); mine = Tour.STEPS.filter(function (s) { return !s.always && s.since === top; }); }
    Tour.start(mine.concat(Tour.STEPS.filter(function (s) { return s.always; })), 'What\'s new in ' + v);
  });
};

/* at start-up: the whole tour the first time, the new steps after an update. Waits for the start screen to close. */
Tour.auto = function () {
  if (window.__test) return;
  Update.version().then(function (v) {
    var st = Tour.state(), steps, title;
    if (!st) { steps = Tour.STEPS; title = 'Walkthrough'; }
    else if (Tour.cmp(v, st.seen) > 0) { steps = Tour.newSince(st.seen); title = 'New in ' + v; }
    else return;
    if (!steps.length) { Tour.mark(v); return; }
    (function wait() {
      if (document.getElementById('start') || document.querySelector('.modal-bg') || !document.querySelector('#menus .menu-b')) { setTimeout(wait, 700); return; }
      Tour.mark(v);
      setTimeout(function () { Tour.start(steps, title); }, 400);
    })();
  });
};
