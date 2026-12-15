/* CG Motion - the editor side of the MCP server (Help > AI assistant (MCP)).
   main.js answers the MCP protocol; every tool call is run here, on the open project, through the same functions the
   editor uses, so each change shows at once and can be undone. The tool list is in mcp-tools.js. */
var Mcp = {};

Mcp.text = function (o) { return { content: [{ type: 'text', text: typeof o === 'string' ? o : JSON.stringify(o, null, 1) }] }; };
Mcp.fail = function (msg) { var e = new Error(msg); e.mcp = true; throw e; };

/* a composition by id or name; none = the one open in the editor */
Mcp.comp = function (ref) {
  if (ref == null || ref === '') return App.comp();
  var cs = App.project.comps, s = String(ref).trim().toLowerCase(), i;
  for (i = 0; i < cs.length; i++) if (cs[i].id === ref) return cs[i];
  for (i = 0; i < cs.length; i++) if (String(cs[i].name).toLowerCase() === s) return cs[i];
  Mcp.fail('No composition "' + ref + '". Compositions: ' + cs.map(function (c) { return c.name + ' (' + c.id + ')'; }).join(', '));
};
Mcp.layer = function (c, ref, soft) {
  if (ref == null || ref === '') { if (soft) return null; Mcp.fail('Say which layer.'); }
  var s = String(ref).trim().toLowerCase(), i;
  for (i = 0; i < c.layers.length; i++) if (c.layers[i].id === ref) return c.layers[i];
  for (i = 0; i < c.layers.length; i++) if (String(c.layers[i].name).toLowerCase() === s) return c.layers[i];
  if (soft) return null;
  Mcp.fail('No layer "' + ref + '" in ' + c.name + '. Layers: ' + c.layers.map(function (L) { return L.name; }).join(', '));
};
/* run fn with c as the open composition (App.newLayer and friends work on the open one) */
Mcp.inComp = function (c, fn) { var keep = App.compId; App.compId = c.id; try { return fn(); } finally { App.compId = keep; } };
/* after a change: one undo step, and the editor shows the composition that changed */
Mcp.done = function (c, project) {
  if (c && c.id !== App.compId) { App.commit(); App.openComp(c.id); }
  else { App.commit(); if (project) App.emit('project'); App.emit('sel'); }
  /* most graphics are invisible on frame 0 (they animate in): show the hold point instead */
  if (c && App.time === 0 && c.layers.length && !App.playing) App.setTime(IO.holdFrame(c));
};
Mcp.color = function (v) { var n = RT.normColor(v); return n || v; };

/* a layer object from the assistant, made safe: known shape, fresh ids, comp references checked */
Mcp.cleanLayer = function (c, o, ids) {
  if (!o || typeof o !== 'object') Mcp.fail('Each layer must be an object.');
  var type = o.type;
  if (!/^(text|shape|image|sequence|lottie|comp|null|table|chart|crawl|path)$/.test(type || '')) Mcp.fail('Layer type must be text, shape, image, comp, null, table, chart, crawl or path (got "' + type + '").');
  if (type === 'comp') {
    var sub = Mcp.comp(o.comp);
    if (sub.id === c.id || App.compUses(sub.id, c.id)) Mcp.fail('A composition cannot contain itself.');
    o.comp = sub.id;
    if (!o.p) o.p = {};
    if (o.p.ax == null) o.p.ax = sub.w / 2; if (o.p.ay == null) o.p.ay = sub.h / 2;
    if (o.triggered == null) o.triggered = false;
    if (!o.name) o.name = sub.name;
  }
  if ((type === 'image' || type === 'sequence' || type === 'lottie') && o.asset && !App.project.assets[o.asset]) Mcp.fail('No asset "' + o.asset + '" in the project (see get_project).');
  var extra = JSON.parse(JSON.stringify(o));
  delete extra.id; delete extra.type;
  var L = Mcp.inComp(c, function () { return App.newLayer(type, extra); });
  /* a name the user can tell apart */
  if (o.name) { var nm = String(o.name), n = 2; while (c.layers.some(function (x) { return x.name === L.name && x !== L; })) L.name = nm + ' ' + n++; }
  L.a = L.a || {}; L.p = L.p || {};
  Mcp.fixKeys(L);
  ids[o.id || L.name] = L.id;
  return L;
};
Mcp.fixKeys = function (L) {
  var k, ks;
  for (k in L.p) if (RT.COLOR_PROPS[k] && typeof L.p[k] === 'string') L.p[k] = Mcp.color(L.p[k]);
  for (k in L.a) {
    ks = L.a[k];
    if (!Array.isArray(ks) || !ks.length) { delete L.a[k]; continue; }
    L.a[k] = ks.filter(function (q) { return q && q.t != null; }).map(function (q) {
      var e = q.e || App.project.defaultEase || { type: 'linear' };
      if (typeof e === 'string') e = e === 'linear' || e === 'hold' ? { type: e } : { type: 'preset', id: e };
      return { t: Math.round(+q.t), v: RT.COLOR_PROPS[k] && typeof q.v === 'string' ? Mcp.color(q.v) : q.v, e: e };
    }).sort(function (a, b) { return a.t - b.t; });
  }
};
/* parents and mattes given by name (or by the id the assistant used in the same call) point at the real layers */
Mcp.link = function (c, L, ids) {
  ['parent', 'matte'].forEach(function (f) {
    if (!L[f]) return;
    if (ids && ids[L[f]]) { L[f] = ids[L[f]]; return; }
    var t = Mcp.layer(c, L[f], true);
    L[f] = t && t !== L ? t.id : '';
  });
};
Mcp.place = function (c, list, above, below) {
  list.forEach(function (L) { var i = c.layers.indexOf(L); if (i >= 0) c.layers.splice(i, 1); });
  var at = 0;
  if (above || below) {
    var ref = Mcp.layer(c, above || below);
    at = c.layers.indexOf(ref) + (below ? 1 : 0);
  }
  Array.prototype.splice.apply(c.layers, [at, 0].concat(list));
};
Mcp.brief = function (L) {
  var o = { id: L.id, name: L.name, type: L.type, x: L.p.x, y: L.p.y };
  if (L.key) o.key = L.key;
  if (L.text != null && L.type === 'text') o.text = String(L.text).slice(0, 60);
  if (L.comp) o.comp = L.comp;
  if (L.parent) o.parent = L.parent;
  var anim = Object.keys(L.a || {}); if (anim.length) o.animated = anim;
  return o;
};

Mcp.tools = {
  get_project: function () {
    var p = App.project, as = p.assets || {}, fonts = {}, images = [], k;
    for (k in as) {
      if (as[k].type === 'font') (fonts[as[k].family] = fonts[as[k].family] || []).push(as[k].weight || 400);
      else images.push({ id: k, name: as[k].name, type: as[k].type, w: as[k].w, h: as[k].h });
    }
    return Mcp.text({
      name: p.name, file: App.path || '(not saved yet)', unsavedChanges: !!App.dirty, openComp: App.compId, rootComp: p.rootComp,
      comps: p.comps.map(function (c) { return { id: c.id, name: c.name, w: c.w, h: c.h, fps: c.fps, duration: c.duration, layers: c.layers.length, markers: (c.markers || []).map(function (m) { return m.t; }) }; }),
      fonts: fonts, assets: images,
      easings: (p.easings || []).map(function (e) { return { id: e.id, name: e.name }; }),
      swatches: (p.swatches || []).map(function (s) { return { name: s.name, color: s.color, key: s.key || '' }; }),
      defaultFont: 'Fonts not in the list are not embedded in the template; prefer a listed family.'
    });
  },
  get_comp: function (a) {
    var c = Mcp.comp(a.comp);
    if (a.brief) return Mcp.text({ id: c.id, name: c.name, w: c.w, h: c.h, fps: c.fps, duration: c.duration, markers: (c.markers || []).map(function (m) { return m.t; }), layers: c.layers.map(Mcp.brief) });
    return Mcp.text(c);
  },
  list_fields: function (a) {
    var c = Mcp.comp(a.comp), t = IO.templateInfo(c.id);
    return Mcp.text({ comp: c.name, fields: t.fields.map(function (f) { return { key: f.key, kind: f.kind, default: f.def, about: f.hint }; }), invokes: t.invokes, holdFrame: t.frame, add: t.add });
  },
  create_comp: function (a) {
    var c = { id: uid('c'), name: String(a.name || 'Composition'), w: +a.w || 1920, h: +a.h || 1080, fps: +a.fps || 50, duration: Math.max(1, Math.round(+a.duration || 250)), bg: a.bg || '#1e1e1e', layers: [], markers: [] };
    App.project.comps.push(c);
    App.commit(); App.openComp(c.id);
    return Mcp.text({ id: c.id, name: c.name, opened: true });
  },
  update_comp: function (a) {
    var c = Mcp.comp(a.comp);
    ['name', 'bg'].forEach(function (k) { if (a[k] != null) c[k] = String(a[k]); });
    ['w', 'h', 'fps'].forEach(function (k) { if (a[k] != null && +a[k] > 0) c[k] = +a[k]; });
    if (a.duration != null && +a.duration > 0) c.duration = Math.round(+a.duration);
    if (Array.isArray(a.markers)) c.markers = a.markers.map(function (t) { return { t: Math.round(+t) }; }).filter(function (m) { return m.t > 0 && m.t < c.duration; }).sort(function (x, y) { return x.t - y.t; });
    Mcp.done(c, true);
    return Mcp.text({ id: c.id, name: c.name, w: c.w, h: c.h, fps: c.fps, duration: c.duration, markers: (c.markers || []).map(function (m) { return m.t; }) });
  },
  open_comp: function (a) { var c = Mcp.comp(a.comp); App.openComp(c.id); return Mcp.text('Opened ' + c.name); },
  add_layers: function (a) {
    var c = Mcp.comp(a.comp), ids = {}, list = a.layers;
    if (!Array.isArray(list) || !list.length) Mcp.fail('layers must be a list of layer objects.');
    var made = list.map(function (o) { return Mcp.cleanLayer(c, o, ids); });
    made.forEach(function (L) { Mcp.link(c, L, ids); });
    Mcp.place(c, made, a.above, a.below);
    App.sel = made.map(function (L) { return L.id; });
    Mcp.done(c);
    return Mcp.text({ added: made.map(function (L) { return { id: L.id, name: L.name, type: L.type }; }) });
  },
  update_layer: function (a) {
    var c = Mcp.comp(a.comp), L = Mcp.layer(c, a.layer), k;
    var set = a.set || {};
    for (k in set) {
      if (k === 'id' || k === 'p' || k === 'a' || k === 'bind') continue;
      if (k === 'type' && set[k] !== L.type) Mcp.fail('A layer cannot change its type: delete it and add a new one.');
      if (k === 'comp' && set[k] != null) { var sub = Mcp.comp(set[k]); if (sub.id === c.id || App.compUses(sub.id, c.id)) Mcp.fail('A composition cannot contain itself.'); L.comp = sub.id; continue; }
      if (k === 'name') { App.renameLayer(L, String(set[k])); continue; }
      if (set[k] === null) delete L[k]; else L[k] = set[k];
    }
    if (a.p) for (k in a.p) { if (a.p[k] === null) delete L.p[k]; else L.p[k] = a.p[k]; }
    if (a.a) for (k in a.a) { if (a.a[k] == null || (Array.isArray(a.a[k]) && !a.a[k].length)) delete L.a[k]; else L.a[k] = a.a[k]; }
    if (a.bind) { L.bind = L.bind || {}; for (k in a.bind) { if (a.bind[k] === null) delete L.bind[k]; else L.bind[k] = a.bind[k]; } if (!Object.keys(L.bind).length) delete L.bind; }
    Mcp.fixKeys(L); Mcp.link(c, L);
    App.sel = [L.id];
    Mcp.done(c);
    return Mcp.text(L);
  },
  delete_layers: function (a) {
    var c = Mcp.comp(a.comp), ids = (a.layers || []).map(function (r) { return Mcp.layer(c, r).id; });
    if (!ids.length) Mcp.fail('Say which layers.');
    Mcp.inComp(c, function () { App.deleteLayers(ids); });
    Mcp.done(c);
    return Mcp.text('Deleted ' + ids.length + ' layer' + (ids.length === 1 ? '' : 's') + '.');
  },
  move_layer: function (a) {
    var c = Mcp.comp(a.comp), L = Mcp.layer(c, a.layer);
    if (a.above || a.below) Mcp.place(c, [L], a.above, a.below);
    else if (a.index != null) { c.layers.splice(c.layers.indexOf(L), 1); c.layers.splice(Math.max(0, Math.min(c.layers.length, Math.round(+a.index))), 0, L); }
    else Mcp.fail('Give index, above or below.');
    Mcp.done(c);
    return Mcp.text({ order: c.layers.map(function (x) { return x.name; }) });
  },
  set_test_data: function (a) {
    if (a.replace) App.testData = {};
    var d = a.data || {}, k;
    for (k in d) { if (d[k] == null) delete App.testData[k]; else App.testData[k] = typeof d[k] === 'string' ? d[k] : String(d[k]); }
    App.emit('change'); if (window.Stage && Stage.render) Stage.render();
    return Mcp.text({ testData: App.testData });
  },
  render_preview: function (a) {
    var c = Mcp.comp(a.comp);
    if (!window.cgNative || !cgNative.snapshot) Mcp.fail('Previews need the desktop app.');
    var frame = a.frame != null ? Math.max(0, Math.min(c.duration - 1, Math.round(+a.frame))) : IO.holdFrame(c);
    var data = {}, k; for (k in App.testData) data[k] = App.testData[k]; for (k in (a.data || {})) data[k] = String(a.data[k]);
    var bg = a.background === 'none' ? '' : (a.background || '#303030');
    return IO.buildHTMLFor(c.id).then(function (html) {
      if (bg) html = html.replace(/<head[^>]*>/i, function (m) { return m + '<style>html,body{background:' + String(bg).replace(/[^#\w(),.% ]/g, '') + ' !important}</style>'; });
      return cgNative.snapshot({ html: html, w: c.w, h: c.h, frame: frame, data: data });
    }).then(function (png) {
      if (!png) Mcp.fail('The preview could not be made.');
      return { content: [{ type: 'image', data: png.replace(/^data:image\/png;base64,/, ''), mimeType: 'image/png' }, { type: 'text', text: c.name + ' at frame ' + frame + ' of ' + c.duration + ' (' + c.w + 'x' + c.h + ')' }] };
    });
  },
  undo: function (a) {
    var n = Math.max(1, Math.min(50, Math.round(+a.steps || 1))), i = 0;
    while (i < n && App.hi > 0) { App.undo(); i++; }
    return Mcp.text(i ? 'Undid ' + i + ' step' + (i === 1 ? '' : 's') + '.' : 'Nothing to undo.');
  },
  save_project: function () {
    return Promise.resolve(IO.save(false)).then(function () { return Mcp.text(App.dirty ? 'Not saved (the user cancelled).' : 'Saved' + (App.path ? ' to ' + App.path : '') + '.'); });
  }
};

/* ---------- 1.9.1: repeaters, invokes, live tests ---------- */
Mcp.font = function () { var as = App.project.assets || {}, k; for (k in as) if (as[k].type === 'font') return as[k].family; return 'Arial'; };
Mcp.ease = function (id) { return { type: 'preset', id: id }; };
Mcp.tools.create_repeater = function (a) {
  var c = Mcp.comp(a.comp), row = a.row || {}, n = Math.max(1, Math.min(100, Math.round(+a.rows || +a.n || 5)));
  var dir = a.dir === 'h' ? 'h' : 'v', W = Math.max(10, +row.w || 900), H = Math.max(10, +row.h || 56);
  var fields = Array.isArray(row.fields) ? row.fields : [];
  if (!fields.length && !(row.layers || []).length) Mcp.fail('Give row.fields (one text per field) or row.layers.');
  var animate = a.animate !== false, stagger = a.stagger == null ? 3 : Math.max(0, +a.stagger);
  /* the hold point: the first stop marker, else a new one */
  var marks = (c.markers || []).map(function (m) { return m.t; }).sort(function (x, y) { return x - y; });
  var hold = a.hold != null ? Math.round(+a.hold) : (marks.length ? marks[0] : Math.min(60, Math.max(20, c.duration - 40)));
  var outEnd = hold + 12 + (n - 1) * stagger + 2;
  if (animate && outEnd > c.duration) c.duration = outEnd;
  if (animate && !marks.length) c.markers = [{ t: hold }];
  var rc = { id: uid('c'), name: String(a.name || 'Rows') + ' row', w: W, h: H, fps: c.fps, duration: c.duration, bg: c.bg || '#1e1e1e', layers: [], markers: [] };
  App.project.comps.push(rc);
  var font = row.font || Mcp.font(), pad = row.pad == null ? 14 : +row.pad, auto = (W - pad * 2) / Math.max(1, fields.length), ids = {};
  var opIn = animate ? [{ t: 6, v: 0, e: Mcp.ease('e_snapout') }, { t: 14, v: 100 }, { t: hold, v: 100, e: Mcp.ease('e_in') }, { t: hold + 6, v: 0 }] : null;
  var texts = fields.map(function (f, i) {
    if (!f || !f.key) Mcp.fail('Every field needs a key.');
    var x = f.x != null ? +f.x : pad + i * auto, w = f.w != null ? +f.w : auto - 8;
    var L = Mcp.inComp(rc, function () {
      return App.newLayer('text', { name: f.name || f.key, key: String(f.key), text: f.text != null ? String(f.text) : (f.sample != null ? String(f.sample) : f.key.toUpperCase()),
        font: f.font || font, weight: f.weight || (i === 0 ? 700 : 500), align: f.align || (i === 0 ? 'left' : 'right'), box: true, valign: 'middle', squeeze: true, upper: f.upper !== false,
        styles: f.styles, upd: f.count ? { preset: 'count', dur: f.dur || 25 } : (f.upd || { preset: a.update || 'fade', dur: 12 }),
        p: { x: x, y: 0, ax: 0, ay: 0, w: w, h: H, fontSize: f.fontSize || Math.round(H * 0.46), color: Mcp.color(f.color || '#ffffffff') } });
    });
    if (opIn) L.a.op = JSON.parse(JSON.stringify(opIn));
    return L;
  });
  var extra = (row.layers || []).map(function (o) { return Mcp.cleanLayer(rc, o, ids); });
  var plate = null;
  if (row.fill !== 'none') {
    plate = Mcp.inComp(rc, function () { return App.newLayer('shape', { name: 'Row plate', p: { x: 0, y: 0, ax: 0, ay: 0, w: W, h: H, fill: Mcp.color(row.fill || '#0b1222e6'), radius: +row.radius || 0 } }); });
    if (row.fillKey) plate.bind = { fill: { key: row.fillKey, glide: 10 } };
    if (animate) plate.a.w = [{ t: 0, v: 0, e: Mcp.ease('e_snapout') }, { t: 12, v: W }, { t: hold, v: W, e: Mcp.ease('e_in') }, { t: hold + 10, v: 0 }];
  }
  rc.layers = texts.concat(extra, plate ? [plate] : []);
  extra.forEach(function (L) { Mcp.link(rc, L, ids); });
  var gap = a.gap != null ? +a.gap : (dir === 'v' ? H + 4 : W + 4);
  var R = Mcp.inComp(c, function () {
    return App.newLayer('comp', { name: String(a.name || 'Rows'), comp: rc.id, triggered: false, p: { x: a.x != null ? +a.x : Math.round((c.w - (dir === 'h' ? gap * (n - 1) + W : W)) / 2), y: a.y != null ? +a.y : Math.round((c.h - (dir === 'v' ? gap * (n - 1) + H : H)) / 2), ax: 0, ay: 0 },
      rep: { on: true, n: n, dir: dir, gap: gap, stagger: stagger, first: 1, countKey: a.countKey || '' } });
  });
  c.layers.unshift(R);
  rc.duration = c.duration;
  App.sel = [R.id];
  Mcp.done(c, true);
  var sample = {}, k, j;
  for (j = 1; j <= Math.min(n, 3); j++) fields.forEach(function (f) { k = f.key.indexOf('#') >= 0 ? f.key.split('#').join(j) : f.key + j; sample[k] = f.sample != null ? String(f.sample) : (f.count ? String(10 * j) : f.key.toUpperCase() + ' ' + j); });
  return Mcp.text({ repeater: R.id, rowComp: rc.id, rows: n, hold: hold, fieldsPerRow: fields.map(function (f) { return f.key; }),
    fieldNames: 'Each row gets its own copy of every field: a key with # gets the row number in its place (r#_name -> r1_name), others get it added (name -> name1 ... name' + n + ').' + (a.countKey ? ' Field "' + a.countKey + '" sets how many rows show.' : ''),
    sampleData: sample, note: 'Fields marked count count up from the old number to the new one when updated.' });
};
Mcp.RESERVED = /^(play|stop|next|update|invoke|gotoFrame|setText)$/;
Mcp.invokesOf = function (c) {
  var mine = {}; c.layers.forEach(function (L) { mine[L.id] = L; });
  return (App.project.actions || []).filter(function (x) { return x.comp === c.id || mine[x.target]; });
};
Mcp.tools.set_invokes = function (a) {
  var c = Mcp.comp(a.comp), p = App.project, cas = p.caspar || { channel: 1, layer: 20 };
  p.actions = p.actions || [];
  var drop = (a.remove || []).map(String);
  if (a.replace) drop = drop.concat(Mcp.invokesOf(c).map(function (x) { return x.name; }));
  p.actions = p.actions.filter(function (x) { return !(drop.indexOf(x.name) >= 0 && Mcp.invokesOf(c).indexOf(x) >= 0); });
  (a.invokes || []).forEach(function (o) {
    var name = String(o.name || '').replace(/[^A-Za-z0-9_$]/g, '');
    if (!name || /^[0-9]/.test(name)) Mcp.fail('Invoke names are letters, numbers and _ (not starting with a number): "' + o.name + '".');
    if (Mcp.RESERVED.test(name)) Mcp.fail('"' + name + '" is a reserved name, pick another.');
    var x = { id: uid('x'), name: name, from: Math.max(0, Math.round(+o.from || 0)), to: Math.round(+o.to || 0) };
    var tgt = o.target && o.target !== 'main' ? Mcp.layer(c, o.target) : null, len = c.duration;
    if (tgt) {
      if (tgt.type !== 'comp') Mcp.fail('An invoke can play the main timeline or a composition layer; "' + tgt.name + '" is a ' + tgt.type + ' layer.');
      x.target = tgt.id; tgt.triggered = true; len = App.comp(tgt.comp).duration;
    } else { x.target = 'main'; x.comp = c.id; }
    x.to = Math.max(x.from, Math.min(len, x.to || len));
    if (o.loop === 'loop' || o.loop === 'pingpong') x.loop = o.loop;
    var old = Mcp.invokesOf(c).filter(function (y) { return y.name === name; })[0];
    if (old) { x.id = old.id; p.actions[p.actions.indexOf(old)] = x; } else p.actions.push(x);
  });
  Mcp.done(c);
  return Mcp.text({ invokes: Mcp.invokesOf(c).map(function (x) {
    var t = x.target === 'main' ? 'main timeline' : (Mcp.layer(c, x.target, true) || { name: '?' }).name;
    return { name: x.name, plays: t, from: x.from, to: x.to, loop: x.loop || '', amcp: 'CG ' + cas.channel + '-' + cas.layer + ' INVOKE 1 "' + x.name + '"' };
  }), note: 'Composition layers played by an invoke now run independently (only their invokes move them).' });
};
Mcp.sleep = function (s) { return new Promise(function (r) { setTimeout(r, Math.max(0, Math.min(30, +s || 0)) * 1000); }); };
Mcp.tools.live_test = function (a) {
  var c = Mcp.comp(a.comp), steps = Array.isArray(a.steps) ? a.steps : [], toCaspar = a.target === 'casparcg', log = [];
  if (!steps.length) Mcp.fail('Give steps, e.g. [{"do":"play"},{"wait":2,"do":"update","data":{"score":"45/2"}},{"wait":3,"do":"stop"}].');
  var total = steps.reduce(function (t, s) { return t + (+s.wait || 0); }, 0);
  if (total > 90) Mcp.fail('The waits add up to more than 90 seconds; split the test.');
  var names = {}; IO.exportProject(IO.templatesFor(c.id)[0] || c.id).actions.forEach(function (x) { names[x.name] = 1; });
  steps.forEach(function (s) {
    if (!/^(play|next|stop|invoke|update|load|clear)$/.test(s.do || '')) Mcp.fail('Each step needs do: play, next, stop, invoke, update' + (toCaspar ? ', load or clear' : '') + '.');
    if (s.do === 'invoke' && !names[s.name]) Mcp.fail('No invoke "' + s.name + '" in this template. Invokes: ' + (Object.keys(names).join(', ') || 'none') + '.');
    if (!toCaspar && /^(load|clear)$/.test(s.do)) Mcp.fail('load and clear are CasparCG steps (target "casparcg").');
  });
  if (c.id !== App.compId) App.openComp(c.id);
  var cp = App.project.caspar, addr = cp.channel + '-' + cp.layer, tplId = IO.templatesFor(c.id)[0] || c.id;
  function tplData() { return IO.asComp(tplId, function () { return Panels.sampleData(); }); }
  function send(cmd) {
    return Api.amcp({ host: cp.host, port: +cp.port || 5250, commands: [cmd] }).then(function (r) { log.push('> ' + cmd.slice(0, 160) + '\n  ' + String(r || '(no reply)').trim().slice(0, 200)); }, function (e) { log.push('> ' + cmd.slice(0, 160) + '\n  ! ' + (e && e.message || e)); });
  }
  function step(s) {
    if (s.data && typeof s.data === 'object' && s.do !== 'update') { var k; for (k in s.data) App.testData[k] = String(s.data[k]); }
    if (!toCaspar) {
      if (s.do === 'update') { var d = s.data || {}, key; for (key in d) Stage.live('update', { key: key, value: String(d[key]) }); }
      else Stage.live(s.do, s.name);
      log.push(s.do + (s.name ? ' ' + s.name : '') + (s.data ? ' ' + JSON.stringify(s.data) : ''));
      return Promise.resolve();
    }
    var tpl = IO.asComp(tplId, function () { return IO.safeName(); }), pre = (cp.prefix || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    var nm = (pre ? pre + '/' : '') + tpl, web = App.project.vercel && App.project.vercel.url;
    if (web && cp.useWeb) nm = web + encodeURI(tpl + '.html');
    if (s.do === 'load') {
      var go = web && cp.useWeb ? Promise.resolve() : (App.project.exportFolder ? IO.exportTo(App.project.exportFolder) : Promise.reject(new Error('Set the export folder (the CasparCG template folder) in the CasparCG tab first.')));
      return go.then(function () { return send('CG ' + addr + ' ADD 1 "' + nm + '" 0 "' + Panels.amcpEscape(JSON.stringify(tplData())) + '"'); });
    }
    if (s.do === 'update') { var dd = {}, q; for (q in (s.data || {})) { dd[q] = String(s.data[q]); App.testData[q] = dd[q]; } return send('CG ' + addr + ' UPDATE 1 "' + Panels.amcpEscape(JSON.stringify(dd)) + '"'); }
    if (s.do === 'invoke') return send('CG ' + addr + ' INVOKE 1 "' + s.name + '"');
    if (s.do === 'clear') return send('CG ' + addr + ' CLEAR');
    return send('CG ' + addr + ' ' + s.do.toUpperCase() + ' 1');
  }
  if (toCaspar && !Api.desktop) Mcp.fail('Driving CasparCG needs the desktop app.');
  return steps.reduce(function (pr, s) { return pr.then(function () { return Mcp.sleep(s.wait); }).then(function () { return step(s); }); }, Promise.resolve()).then(function () {
    if (window.Panels && Panels.build) Panels.build();
    return Mcp.text({ ran: steps.length, on: toCaspar ? 'CasparCG ' + cp.host + ':' + (cp.port || 5250) + ' channel ' + addr : 'the editor viewer (watch it there)', log: log });
  });
};

/* main.js hands calls over here */
Mcp.run = function (name, args) {
  var fn = Mcp.tools[name];
  if (!fn) return Promise.resolve({ content: [{ type: 'text', text: 'Unknown tool ' + name }], isError: true });
  return Promise.resolve().then(function () { return fn(args || {}); }).then(function (r) {
    UI.status('AI assistant: ' + name.replace(/_/g, ' '));
    return r;
  }, function (e) {
    return { content: [{ type: 'text', text: (e && e.message) || String(e) }], isError: true };
  });
};
if (window.cgNative && cgNative.onMcpCall) cgNative.onMcpCall(function (o) {
  if (!App.project) { cgNative.mcpResult(o.id, { error: 'CG Motion is still starting.' }); return; }
  Mcp.run(o.name, o.args).then(function (r) { cgNative.mcpResult(o.id, { result: r }); }, function (e) { cgNative.mcpResult(o.id, { error: String(e && e.message || e) }); });
});

/* Help > AI assistant (MCP): switch the server on, and how to connect Claude Desktop / Claude Code */
Mcp.dialog = function () {
  var host = UI.doc.body, bg;
  if (!window.cgNative || !cgNative.mcpInfo) { UI.status('The AI assistant connection needs the desktop app.'); return; }
  var on = h('input', { type: 'checkbox' }), port = h('input', { type: 'number', min: 1024, max: 65535, style: 'width:90px' });
  var state = h('div', { class: 'hint' }), body = h('div', { class: 'mcp-how' });
  function row(label, text) {
    return h('div', { class: 'mcp-row' }, [h('div', { class: 'hint', text: label }), h('pre', { class: 'mcp-code', text: text }),
      h('button', { text: 'Copy', onclick: function () { UI.copy(text); UI.status(label.replace(/:$/, '') + ' copied.'); } })]);
  }
  function show(i) {
    on.checked = !!i.on; port.value = i.port;
    state.textContent = i.on ? (i.state === 'on' ? 'On: AI assistants on this computer can build graphics in the open project.' : 'Not running: ' + i.state) : 'Off.';
    state.className = 'hint' + (i.on && i.state !== 'on' ? ' warn' : '');
    body.innerHTML = '';
    if (!i.on) return;
    body.appendChild(row('Claude Desktop (Settings > Developer > Edit config, inside "mcpServers"):', '"cg-motion": ' + JSON.stringify(i.desktop, null, 2)));
    body.appendChild(row('Claude Code (run once in a terminal):', i.code));
    body.appendChild(row('Other MCP clients (Streamable HTTP, header Authorization):', i.url + '\nAuthorization: Bearer ' + i.token));
    body.appendChild(h('div', { class: 'hint', text: 'Only programs on this computer can connect, and only with the key above. Restart Claude Desktop after editing its config. CG Motion must be open while the assistant works.' }));
  }
  function set(o) { cgNative.mcpSet(o).then(show); }
  on.addEventListener('change', function () { set({ on: on.checked }); });
  port.addEventListener('change', function () { set({ port: +port.value }); });
  function done() { if (bg.parentNode) host.removeChild(bg); }
  bg = h('div', { class: 'modal-bg', onclick: function (e) { if (e.target === bg) done(); } }, h('div', { class: 'modal mcp' }, [
    h('div', { class: 'about-name', text: 'AI assistant (MCP)' }),
    h('div', { class: 'hint', text: 'Let Claude or another AI assistant build and change graphics in the open project: compositions, layers, animation, fields. Every change shows here at once and can be undone.' }),
    h('label', { class: 'chk' }, [on, h('span', { text: ' Allow AI assistants to connect' })]),
    h('label', { class: 'chk' }, [h('span', { text: 'Port ' }), port]),
    state, body,
    h('div', { class: 'modal-btns' }, [
      h('button', { text: 'New key', title: 'Make a new key: assistants set up with the old one stop working', onclick: function () { set({ newToken: true }); } }),
      h('button', { class: 'primary', text: 'Close', onclick: done })
    ])
  ]));
  cgNative.mcpInfo().then(show);
  host.appendChild(bg);
};
