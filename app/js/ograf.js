/* CG Motion - OGraf export (EBU OGraf v1, https://ograf.ebu.io)
   A template becomes an OGraf graphic: <name>.ograf.json (the manifest) and <name>.mjs (a Web Component that holds the
   runtime and the project, like the exported HTML template does). Stop markers are the steps, fields are the data schema,
   invokes are the custom actions. Real time (live playout) and non-realtime (rendering frame by frame to a file) since 1.16.0. */
var OGraf = {};
OGraf.SCHEMA = 'https://ograf.ebu.io/v1/specification/json-schemas/graphics/schema.json';

/* the stop markers the runtime uses (same rule as Player.markers) */
OGraf.markers = function (c) {
  return (c.markers || []).map(function (m) { return typeof m === 'number' ? m : m.t; }).filter(function (t) { return t > 0 && t < c.duration; }).sort(function (a, b) { return a - b; });
};

OGraf.schema = function (id) {
  var props = {}, n = 0;
  IO.asComp(id, function () { return Panels.fieldList(); }).forEach(function (f) {
    if (f.cell) return; /* table cells and texture settings: still accepted by updateAction, left out of the form */
    var def = f.def == null ? '' : String(f.def), pr = { title: f.key, description: f.hint || '', order: n++, v_cgKind: f.kind };
    if (f.kind === 'number' && def !== '' && isFinite(+def)) { pr.type = 'number'; pr['default'] = +def; }
    else if (f.kind === 'toggle') { pr.type = 'boolean'; pr['default'] = def === '1' || def === 'true'; }
    else {
      pr.type = 'string'; pr['default'] = def;
      if (f.kind === 'colour' && /^#[0-9a-f]{6}$/i.test(def)) pr.gddType = 'color-rrggbb';
      if (f.kind === 'image') pr.gddType = 'file-path/image-path';
      if (/\n/.test(def)) pr.gddType = 'multi-line';
    }
    props[f.key] = pr;
  });
  return { type: 'object', properties: props };
};

OGraf.manifest = function (id, file) {
  var c = App.comp(id), p = IO.exportProject(id), ms = OGraf.markers(c), fps = c.fps || 50, seen = {};
  function ms2(fr) { return Math.max(0, Math.round(fr / fps * 1000)); }
  var actions = (p.actions || []).filter(function (a) { if (!a.name || seen[a.name]) return false; seen[a.name] = 1; return true; });
  var names = {}; p.comps.forEach(function (k) { k.layers.forEach(function (L) { names[L.id] = L.name; }); });
  var steps = ms.length ? ms.map(function (t, i) { return { step: i, duration: ms2(t - (i ? ms[i - 1] : 0)) }; }) : [{ step: 0, duration: ms2(c.duration) }];
  var stopDur = !ms.length ? 0 : (c.outReverse || ms.length > 1 ? -1 : ms2(c.duration - ms[ms.length - 1]));
  var m = {
    $schema: OGraf.SCHEMA,
    id: ('cgmotion.' + IO.safeName(App.project.name || 'project') + '.' + IO.safeName(c.name)).replace(/\//g, '_'),
    version: String(App.project.version || '1'),
    name: c.name,
    description: c.note || ('Made with CG Motion' + (IO.version ? ' ' + IO.version : '') + ' (' + c.w + 'x' + c.h + ' @ ' + fps + ' fps)'),
    main: file + '.mjs',
    supportsRealTime: true,
    supportsNonRealTime: true,
    stepCount: Math.max(1, ms.length),
    schema: OGraf.schema(id),
    customActions: actions.map(function (a) {
      return { id: a.name, name: a.name, description: 'Plays ' + (a.target && a.target !== 'main' ? '"' + (names[a.target] || 'a composition layer') + '"' : 'the main timeline') + ' frames ' + a.from + '-' + a.to + (a.loop ? ' (' + a.loop + ')' : ''), schema: null };
    }),
    actionDurations: [{ type: 'playAction', duration: steps[0].duration, steps: steps }, { type: 'stopAction', duration: stopDur }, { type: 'updateAction', duration: -1 }],
    renderRequirements: [{ resolution: { width: { ideal: c.w }, height: { ideal: c.h } }, frameRate: { ideal: fps } }],
    v_cgMotion: { version: IO.version || undefined, exported: new Date().toISOString(), composition: c.name }
  };
  if (!m.customActions.length) delete m.customActions;
  if (App.project.author) m.author = { name: String(App.project.author) };
  return m;
};

/* the Web Component: the CG Motion player behind the OGraf graphics API */
OGraf.COMPONENT = [
  'var FONT_ID = "cg-fonts-" + PROJECT.rootComp + "-" + Math.random().toString(36).slice(2, 8), fontUsers = 0;',
  'function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }',
  '/* resolves once done() is true, or after ms at the latest */',
  'function until(done, ms) { var end = Date.now() + ms; return new Promise(function (r) { (function chk() { if (done() || Date.now() >= end) r(); else setTimeout(chk, 30); })(); }); }',
  '/* OGraf data can hold numbers and booleans; CG Motion fields are text, as CasparCG sends them */',
  'function norm(d) {',
  '  if (!d || typeof d !== "object") return d;',
  '  var o = {}, k, v;',
  '  for (k in d) { v = d[k]; o[k] = typeof v === "boolean" ? (v ? "1" : "0") : (typeof v === "number" ? String(v) : v); }',
  '  return o;',
  '}',
  'class CGMotionGraphic extends HTMLElement {',
'  /* a fresh player on a fresh stage (load, and every restart of the non-realtime simulation) */',
'  _make(data) {',
'    var stage = document.createElement("div");',
'    this.innerHTML = ""; this.appendChild(stage);',
'    if (this._p) { this._p.halt(); this._p = null; }',
'    var p = this._p = new RT.Player(JSON.parse(JSON.stringify(PROJECT)), stage, { live: true });',
'    this._step = undefined;',
'    if (this._nrt) { p.manual = true; p.clock = 0; }',
'    if (data != null) p.update(norm(data));',
'    return p;',
'  }',
'  async load(params) {',
'    params = params || {};',
'    this._nrt = params.renderType === "non-realtime";',
'    var root = PROJECT.comps.filter(function (c) { return c.id === PROJECT.rootComp; })[0] || PROJECT.comps[0];',
'    RT.installFonts(PROJECT, document, FONT_ID); if (!this._fonts) { this._fonts = true; fontUsers++; }',
'    this.style.cssText = "position:absolute;left:0;top:0;width:" + root.w + "px;height:" + root.h + "px;overflow:hidden;transform-origin:0 0;pointer-events:none;";',
'    var rc = params.renderCharacteristics, res = rc && rc.resolution;',
'    if (res && res.width > 0 && res.height > 0 && (res.width !== root.w || res.height !== root.h)) this.style.transform = "scale(" + Math.min(res.width / root.w, res.height / root.h) + ")";',
'    this._data0 = params.data;',
'    this._sched = []; this._simT = null;',
'    this._make(params.data);',
'    if (document.fonts && document.fonts.ready) await Promise.race([document.fonts.ready, wait(3000)]);',
'    return { statusCode: 200 };',
'  }',
'  async dispose() {',
'    var p = this._p;',
'    if (p) { p.halt(); if (p.rootEl) p.show(false); (p.anims || []).forEach(function (a) { try { a.destroy(); } catch (e) {} }); this._p = null; }',
'    this.innerHTML = "";',
'    if (this._fonts) { this._fonts = false; if (--fontUsers <= 0) { fontUsers = 0; var st = document.getElementById(FONT_ID); if (st) st.parentNode.removeChild(st); } }',
'    return { statusCode: 200 };',
'  }',
'  /* the actions themselves, without waiting: shared by real time (which then waits for the animation) and non-realtime */',
'  _play(params) {',
'    var p = this._p, ms = p.markers(), count = Math.max(1, ms.length);',
'    var target = params.goto != null && params.goto >= 0 ? Math.floor(params.goto) : (this._step == null ? -1 : this._step) + (params.delta == null ? 1 : Math.round(params.delta));',
'    if (target < 0) target = 0;',
'    if (target >= count) { this._stop(params); return { end: true }; }',
'    var frame = ms.length ? ms[target] : p.rootComp.duration;',
'    if (!p.shown || this._step == null) p.livePlay();',
'    p.ending = false;',
'    if (params.skipAnimation) { p.go(p.main, frame, frame); p.dirty = true; p.startLoop(); }',
'    else if (frame !== p.main.target || !p.main.playing) { p.release(p.main, p.rootComp.loops); p.go(p.main, null, frame); p.startLoop(); }',
'    this._step = target;',
'    return { frame: frame, step: target };',
'  }',
'  _stop(params) {',
'    var p = this._p; this._step = undefined;',
'    if (!p || !p.shown) return false;',
'    if (params.skipAnimation) { p.halt(); p.show(false); if (p.manual) p.halted = false; return false; }',
'    p.liveStop();',
'    return true;',
'  }',
'  _custom(params) {',
'    var p = this._p;',
'    return p.invoke(params.id);',
'  }',
'  async playAction(params) {',
'    params = params || {};',
'    var p = this._p; if (!p) return { statusCode: 400, statusMessage: "Call load() first" };',
'    if (this._nrt) return { statusCode: 400, statusMessage: "Loaded for non-realtime rendering: use setActionsSchedule and goToTime" };',
'    var fps = p.rootComp.fps || 50, r = this._play(params);',
'    if (r.end) { await this._waitOut(); return { statusCode: 200, currentStep: undefined }; }',
'    var far = Math.abs(r.frame - p.main.time) / fps * 1000 + 400;',
'    await until(function () { return !p.main.playing || !p.shown; }, far);',
'    return { statusCode: 200, currentStep: r.step };',
'  }',
'  async _waitOut() {',
'    var p = this._p; if (!p || !p.shown) return;',
'    var fps = p.rootComp.fps || 50, left = (p.main.dir < 0 ? p.main.time : p.rootComp.duration - p.main.time) / fps * 1000;',
'    await until(function () { return !p.shown; }, left + 600);',
'    if (p.shown) { p.halt(); p.show(false); }',
'  }',
'  async stopAction(params) {',
'    params = params || {};',
'    if (this._nrt) return { statusCode: 400, statusMessage: "Loaded for non-realtime rendering: use setActionsSchedule and goToTime" };',
'    if (this._stop(params)) await this._waitOut();',
'    return { statusCode: 200 };',
'  }',
'  async updateAction(params) {',
'    var p = this._p; if (!p) return { statusCode: 400, statusMessage: "Call load() first" };',
'    if (this._nrt) return { statusCode: 400, statusMessage: "Loaded for non-realtime rendering: use setActionsSchedule and goToTime" };',
'    p.update(norm((params || {}).data));',
'    return { statusCode: 200 };',
'  }',
'  async customAction(params) {',
'    params = params || {};',
'    var p = this._p; if (!p) return { statusCode: 400, statusMessage: "Call load() first" };',
'    if (this._nrt) return { statusCode: 400, statusMessage: "Loaded for non-realtime rendering: use setActionsSchedule and goToTime" };',
'    var acts = (p.project.actions || []).filter(function (a) { return a.name === params.id; });',
'    if (!this._custom(params)) return { statusCode: 404, statusMessage: "No custom action \\"" + params.id + "\\"" };',
'    var fps = p.rootComp.fps || 50, span = 0;',
'    acts.forEach(function (a) { if (!a.loop) span = Math.max(span, Math.abs(a.to - a.from)); });',
'    await wait(Math.min(10000, span / fps * 1000));',
'    return { statusCode: 200 };',
'  }',
'  /* ---- non-realtime rendering (1.16.0): the renderer gives the whole schedule of actions, then asks for frames by time.',
'     The graphic replays the schedule on a virtual clock, frame by frame, so every frame is the same every time it is asked for.',
'     Going forward continues from the last frame; going back starts again from 0. */',
'  async setActionsSchedule(params) {',
'    if (!this._nrt) return { statusCode: 400, statusMessage: "Load the graphic with renderType non-realtime first" };',
'    var list = ((params || {}).schedule || []).filter(function (x) { return x && x.action && isFinite(+x.timestamp); });',
'    this._sched = list.map(function (x, i) { return { t: Math.max(0, +x.timestamp), i: i, type: x.action.type, params: x.action.params || {} }; }).sort(function (a, b) { return a.t - b.t || a.i - b.i; });',
'    this._simT = null;',
'    return { statusCode: 200 };',
'  }',
'  _apply(a) {',
'    var pr = a.params || {};',
'    if (a.type === "playAction") this._play(pr);',
'    else if (a.type === "stopAction") this._stop(pr);',
'    else if (a.type === "updateAction") this._p.update(norm(pr.data));',
'    else if (a.type === "customAction") this._custom(pr);',
'  }',
'  /* move the virtual clock to ms, a frame at a time (the frame rate of the composition) */',
'  _run(ms) {',
'    var p = this._p, frame = 1000 / (p.rootComp.fps || 50);',
'    while (this._simT < ms - 1e-6) {',
'      var dt = Math.min(frame, ms - this._simT);',
'      this._simT += dt; p.clock = this._simT;',
'      if (p.shown && !p.halted) p.step(dt / 1000);',
'    }',
'  }',
'  async goToTime(params) {',
'    if (!this._nrt) return { statusCode: 400, statusMessage: "Load the graphic with renderType non-realtime first" };',
'    var t = Math.max(0, +((params || {}).timestamp) || 0);',
'    if (this._simT == null || t < this._simT) { this._make(this._data0); this._simT = 0; this._next = 0; }',
'    var s = this._sched;',
'    while (this._next < s.length && s[this._next].t <= t) { this._run(s[this._next].t); this._apply(s[this._next]); this._next++; }',
'    this._run(t);',
'    var p = this._p; p.clock = t; p.dirty = false; if (p.shown) p.render();',
'    /* the frame is drawn once pictures have loaded */',
'    var imgs = Array.prototype.slice.call(this.querySelectorAll("img")).filter(function (im) { return im.src && !im.complete; });',
'    if (imgs.length) await Promise.race([Promise.all(imgs.map(function (im) { return new Promise(function (r) { im.onload = im.onerror = r; }); })), wait(3000)]);',
'    return { statusCode: 200 };',
'  }',
'}',
'export default CGMotionGraphic;'
].join('\n');

OGraf.build = async function (id) {
  var c = App.comp(id), file = IO.asComp(id, function () { return IO.safeName(); });
  var html = await IO.buildHTMLFor(id); /* the same project, fonts and runtime the HTML template gets */
  var json = (html.match(/<script id="cg-project" type="application\/json">([\s\S]*?)<\/script>/) || [])[1];
  if (!json) throw new Error('could not build the template');
  json = json.replace(/<\\\/script/gi, '</script');
  var p = JSON.parse(json), usesLottie = false;
  p.comps.forEach(function (k) { k.layers.forEach(function (L) { if (L.type === 'lottie') usesLottie = true; }); });
  var rt = await Api.readApp('runtime.js'), lot = usesLottie ? await Api.readApp('lottie') : '';
  var js = '/* ' + c.name.replace(/\*\//g, '* /') + ' - OGraf graphic made with CG Motion' + (IO.version ? ' ' + IO.version : '') + '.\n' +
    '   Load ' + file + '.ograf.json in an OGraf renderer. Steps = stop markers, data = the template fields, custom actions = invokes. */\n' +
    (lot ? '/* Lottie player (MIT) */\n' + lot + '\n' : '') +
    'var PROJECT = ' + JSON.stringify(p).replace(new RegExp(String.fromCharCode(0x2028), 'g'), '\\u2028').replace(new RegExp(String.fromCharCode(0x2029), 'g'), '\\u2029') + ';\n' +
    /* the runtime sets window.CGRuntime; keep this graphic's copy and leave any other graphic's one in place */
    'var RT = (function () { var prev = window.CGRuntime;\n' + rt + '\nvar mine = window.CGRuntime; if (prev) window.CGRuntime = prev; return mine; })();\n' +
    OGraf.COMPONENT + '\n';
  var man = OGraf.manifest(id, file), thumb = null;
  if (Api.desktop) {
    try { var t = IO.templateInfo(id); thumb = await IO.still(t); } catch (e) { thumb = null; }
    if (thumb) man.thumbnails = [{ file: file + '.png', resolution: { width: Math.min(1400, c.w), height: Math.round(Math.min(1400, c.w) * c.h / c.w) } }];
  }
  return { file: file, name: c.name, manifest: JSON.stringify(man, null, 2) + '\n', js: js, thumb: thumb };
};

/* a stored (uncompressed) zip, for the browser version */
OGraf.zip = function (files) {
  var crcT = OGraf.crcT || (OGraf.crcT = (function () { var t = [], c, n, k; for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })());
  function crc(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  var enc = new TextEncoder(), parts = [], cen = [], off = 0;
  function u16(v) { return [v & 255, (v >>> 8) & 255]; }
  function u32(v) { return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; }
  files.forEach(function (f) {
    var name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data, cr = crc(data);
    var head = [].concat(u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(cr), u32(data.length), u32(data.length), u16(name.length), u16(0));
    parts.push(new Uint8Array(head), name, data);
    cen.push(new Uint8Array([].concat(u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(cr), u32(data.length), u32(data.length), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(off))), name);
    off += head.length + name.length + data.length;
  });
  var cl = 0; cen.forEach(function (b) { cl += b.length; });
  var end = new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(cl), u32(off), u16(0)));
  return new Blob(parts.concat(cen, [end]), { type: 'application/zip' });
};
OGraf.b64bytes = function (s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };

/* File > Export as OGraf graphic: the template(s) the open composition belongs to, each in its own folder */
OGraf.export = async function () {
  var ids = IO.templatesFor(App.compId), done = [], folder = App.project.exportFolder;
  try {
    if (Api.desktop && !folder) { folder = await Api.pickFolder(); if (!folder) return null; }
    for (var i = 0; i < ids.length; i++) {
      var g = await OGraf.build(ids[i]);
      if (Api.desktop) {
        var sep = folder.indexOf('\\') >= 0 ? '\\' : '/', dir = folder.replace(/[\\\/]+$/, '') + sep + 'OGraf' + sep + g.file;
        await Api.writeTo(dir, g.file + '.mjs', g.js);
        if (g.thumb) await Api.writeTo(dir, g.file + '.png', { base64: g.thumb.split(',')[1] });
        await Api.writeTo(dir, g.file + '.ograf.json', g.manifest);
        done.push({ name: g.name, path: dir });
      } else {
        var files = [{ name: g.file + '/' + g.file + '.ograf.json', data: g.manifest }, { name: g.file + '/' + g.file + '.mjs', data: g.js }];
        if (g.thumb) files.push({ name: g.file + '/' + g.file + '.png', data: OGraf.b64bytes(g.thumb.split(',')[1]) });
        var a = h('a', { href: URL.createObjectURL(OGraf.zip(files)), download: g.file + '.ograf.zip' });
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        done.push({ name: g.name, path: g.file + '.ograf.zip' });
      }
    }
    UI.status('OGraf graphic' + (done.length > 1 ? 's' : '') + ' exported: ' + done.map(function (r) { return '"' + r.name + '" to ' + r.path; }).join(', ') + IO.fontNote(IO.lastFonts));
    return done;
  } catch (e) { UI.status('OGraf export failed: ' + e.message, true); return null; }
};
