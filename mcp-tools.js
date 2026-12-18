/* CG Motion - the tools an AI assistant gets through the MCP server (Help > AI assistant (MCP)).
   Shared by the app (main.js answers tools/list with it) and mcp-bridge.js (which answers it even while CG Motion is closed).
   The tools themselves run in the editor: app/js/mcp.js. */
(function (root) {
  var ref = { type: 'string', description: 'Id or name of the composition. Leave out for the one open in the editor.' };
  var layerRef = { type: 'string', description: 'Id or name of the layer' };

  var FORMAT = [
    'CG Motion project format (what the tools read and write)',
    '',
    'PROJECT: compositions ("comps"). A comp has id, name, w, h (pixels), fps, duration (frames), bg (editor background only), markers [{t}], layers [].',
    'The comp that is exported as a CasparCG template is played: PLAY runs from frame 0 to the first stop marker and holds; NEXT runs to the next marker; STOP plays from the last marker to the end (put the out animation after the last marker). With no marker the timeline plays once to the end.',
    '',
    'LAYERS: layers[0] is the TOP of the stack. Common fields: id, name, type, start, end (frames the layer exists), visible, parent (id or name of a layer it follows; the child x/y are then relative to the parent anchor point), matte (id of a layer used as its matte), matteMode alpha|alphaInv|luma|lumaInv, blend (CSS blend mode).',
    '  p: the still value of every property. a: animated properties, {prop: [{t, v, e}]} with t in frames.',
    '  Transform props (all types): x, y = position of the anchor point; ax, ay = anchor inside the layer in px (0,0 = top left); sx, sy = scale in % (100); rot (degrees); skx, sky (skew degrees); op = opacity 0-100.',
    '  Colours are #rrggbbaa (#ffffffff white, #00000000 transparent).',
    '  Easing e on a keyframe (the curve TO the next keyframe): {type:"linear"}, {type:"hold"}, {type:"preset", id:"e_ease"|"e_in"|"e_out"|"e_smooth"|"e_snapout"|"e_snapin"|"e_over"|"e_antic"}, or {type:"bezier", b:[x1,y1,x2,y2]}. e_snapout is the usual broadcast "in" ease, e_in for outs.',
    '',
    'TYPES',
    '  text: text, font (family of a font in the project, see get_project), weight (100-900), italic, align left|center|right, upper (all caps), key (CasparCG field name: the operator fills the text), box (true = fixed box p.w x p.h with valign top|middle|bottom), squeeze (shrink long text to fit the box), maxW (shrink to this width), wrapW (wrap at this width).',
    '    p: fontSize, tracking, lineHeight, color, w, h, bg (box colour), radius, stroke, strokeW.',
    '    styles: {on:true, sep:"|", join:" ", segs:[{weight:300, italic:"on"}, {weight:700}]} styles the parts of "FIRST|LAST" differently.',
    '    ta (text animator): {on:true, by:"letter"|"word"|"line", in:{preset:"rise"|"drop"|"slide"|"slideRight"|"scaleUp"|"zoomOut"|"blur"|"flip"|"spin"|"typewriter", at:frame, dur:frames, stagger:frames, order:"forward"|"backward"|"center"|"edges"|"random"}}.',
    '  shape: shape rect|ellipse|poly; poly has pts [[x,y],...] as fractions 0-1 of p.w/p.h (a 20 degree slant: [[0.1,0],[1,0],[0.9,1],[0,1]] depending on the height). p: w, h, radius, fill, fill2 + gradient:true + gradAngle, stroke, strokeW.',
    '  image: asset (id of an image in the project assets) or key (field the operator fills with a picture path); p.w, p.h, fit fill|cover|contain.',
    '  comp: comp (id of another comp, a pre-comp). rep (repeater): {on:true, n:copies, dir:"v"|"h", gap:px, stagger:frames, first:1, countKey:"count"}. Inside a repeated comp, fields get the copy number added (name -> name1, name2 ...) and the text {#} shows the copy number.',
    '  null: an invisible parent to move other layers together.',
    '  table: key, rows "A|B|C\\n1|2|3", header, cols "1,4,1" (relative widths), aligns "c,l,c", reveal slide|fade|none, stagger, revealDur; p: w, h, fontSize, color, fill, fill2 (alternate rows), bg (header), stroke, strokeW.',
    '  chart: key, chart line|bar|dual|pie, data "Team A: 4, 8, 3\\nTeam B: 6, 2, 10" (dual: "A | B\\nStat: a | b"), cumul, legend, anim (frames); p: w, h, fontSize, color, bg, strokeW.',
    '  crawl: key, text "item | item | item", itemSep, sepText, speed (px/s), gap; p: w, h, fontSize, color, bg.',
    '  path (a route that draws on): pts [[x,y]…] 0-1 of the box, smooth, closed, sectors "0-35 #ff2d2d SECTOR 1\\n35-100 #3b9dff SECTOR 2", labels, labelSide auto|left|right, labelOff, labelSlant, head none|dot|ring, anim (frames to draw on), dash, glow, baseW, markerText; p: w, h, prog (drawn to %), trim (from %), strokeW, color (line), bg (course under it), fill (head and marker), fontSize, marker (0-100, -1 off – bind it to move live).',
    '',
    '3D LAYERS: is3d:true switches a layer to 3D; then (animatable in p / a) rx (X Rotation, degrees), ry (Y Rotation), rot (Z Rotation), z (Position Z, + = closer), persp (perspective px, lower = stronger, default 1400) – around the anchor. Shapes and images: ext (extrude depth px) and extColor (side colour; fully transparent = a darker copy). Children do not inherit the tilt.',
    'EXPRESSIONS: ex:{prop:"formula"} on any layer, e.g. ex:{rot:"layer(\\"Wheel\\").rot * -2", op:"wiggle(2, 20)", x:"loop()", text:"layer(\\"Score\\").text"}. Names: value, time, frame, layer("Name").prop, self.prop, data fields; functions min max round clamp sin cos linear ease wiggle loop pingpong random valueAt.',
    'MOTION PATH (any layer): follow:"<id of a path layer in the same comp>", orient:true to turn with it, and the animatable p.along (0-100 %, keyframe it in a, or bind it to a field to move it live). Its own x/y are not used while it follows; rot adds to the path direction.',
    'DATA FROM CASPARCG / RFP: key on a text, image, table, chart or crawl makes it a field. bind maps any property to a field: bind:{fill:{key:"team_color", glide:12}, w:{key:"bar", mode:"mul"}, visible:{key:"show_flag"}} (mode set|add|mul, glide = frames to ease to a new value, visible takes 1/0).',
    '  upd (what a text does when its field changes on air): {preset:"none"|"fade"|"slideUp"|"slideDown"|"slideLeft"|"slideRight"|"pop"|"flip"|"flash"|"spin"|"blur"|"count", dur:frames, dist:px}.',
    '',
    'INVOKES: project-level named actions {name, target:"main"|composition layer id, from, to, loop} that CasparCG calls with CG INVOKE 1 "name" (see set_invokes). A composition layer played by an invoke runs on its own (triggered).',
    '',
    'GOOD PRACTICE: build in the comp size (usually 1920x1080 at 50 fps); animate in over ~10-20 frames, put a stop marker where it holds, out animation after the marker; check your work with render_preview (it also accepts test data).'
  ].join('\n');

  var TOOLS = [
    { name: 'describe_format', title: 'How CG Motion projects work', description: 'Explains the project format: compositions, layer types and their properties, keyframes and easing, markers, CasparCG fields and bindings, repeaters. Read this before building or editing graphics.',
      inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
    { name: 'get_project', title: 'Project overview', description: 'The open project: name, file, compositions (id, name, size, fps, duration, layer count, markers), the open composition, fonts, images, easing presets and colour swatches.',
      inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
    { name: 'get_comp', title: 'Read a composition', description: 'A composition with all its layers as JSON (properties, keyframes, fields, bindings). Use it before changing layers.',
      inputSchema: { type: 'object', properties: { comp: ref, brief: { type: 'boolean', description: 'Only id, name, type, key and position per layer' } } }, annotations: { readOnlyHint: true } },
    { name: 'list_fields', title: 'CasparCG fields', description: 'The fields (CasparCG / RFP data keys) and invokes a composition has as a template, with their default values and the ADD command.',
      inputSchema: { type: 'object', properties: { comp: ref } }, annotations: { readOnlyHint: true } },
    { name: 'create_comp', title: 'New composition', description: 'Makes a new composition and opens it in the editor. Returns its id.',
      inputSchema: { type: 'object', properties: { name: { type: 'string' }, w: { type: 'number', description: 'Width, default 1920' }, h: { type: 'number', description: 'Height, default 1080' }, fps: { type: 'number', description: 'Default 50' }, duration: { type: 'number', description: 'Frames, default 250' }, bg: { type: 'string', description: 'Editor background #rrggbb' } }, required: ['name'] } },
    { name: 'update_comp', title: 'Change a composition', description: 'Changes a composition: name, w, h, fps, duration, bg, and/or the stop markers (list of frames).',
      inputSchema: { type: 'object', properties: { comp: ref, name: { type: 'string' }, w: { type: 'number' }, h: { type: 'number' }, fps: { type: 'number' }, duration: { type: 'number' }, bg: { type: 'string' }, markers: { type: 'array', items: { type: 'number' }, description: 'Frames of the stop markers (replaces them all)' } } } },
    { name: 'open_comp', title: 'Show a composition', description: 'Opens a composition in the editor so the user sees it.',
      inputSchema: { type: 'object', properties: { comp: ref }, required: ['comp'] } },
    { name: 'add_layers', title: 'Add layers', description: 'Adds one or more layers to a composition. Each layer is a layer object as in describe_format (type is required; name, p, a, key, bind, text, font, shape, pts ... optional; ids are made for you). By default they go on top of the stack in the order given (the first one ends up highest); use above/below to place them next to a layer. Returns the new ids. Several layers in one call are undone as one step.',
      inputSchema: { type: 'object', properties: { comp: ref, layers: { type: 'array', items: { type: 'object' }, description: 'Layer objects' }, above: layerRef, below: layerRef }, required: ['layers'] } },
    { name: 'update_layer', title: 'Change a layer', description: 'Changes a layer. set: top-level fields (name, text, key, font, weight, shape, pts, start, end, visible, parent, matte, upd, ta, styles, rep ...; null removes a field). p: still property values (merged). a: keyframes per property, each list replaces that property\'s keyframes ([] or null stops animating it). bind: bindings per property (merged; null removes one).',
      inputSchema: { type: 'object', properties: { comp: ref, layer: layerRef, set: { type: 'object' }, p: { type: 'object' }, a: { type: 'object' }, bind: { type: 'object' } }, required: ['layer'] } },
    { name: 'delete_layers', title: 'Delete layers', description: 'Deletes layers from a composition.',
      inputSchema: { type: 'object', properties: { comp: ref, layers: { type: 'array', items: { type: 'string' }, description: 'Ids or names' } }, required: ['layers'] }, annotations: { destructiveHint: true } },
    { name: 'move_layer', title: 'Restack a layer', description: 'Moves a layer in the stack: to an index (0 = top) or above / below another layer.',
      inputSchema: { type: 'object', properties: { comp: ref, layer: layerRef, index: { type: 'number' }, above: layerRef, below: layerRef }, required: ['layer'] } },
    { name: 'set_test_data', title: 'Test data', description: 'Fills the fields in the editor viewer with test data (like the Data panel), so the user sees the graphic with real values. Merged with what is there; null clears a field.',
      inputSchema: { type: 'object', properties: { data: { type: 'object', description: '{field: value}' }, replace: { type: 'boolean', description: 'Clear the other test data first' } }, required: ['data'] } },
    { name: 'render_preview', title: 'See the graphic', description: 'Renders a still of a composition exactly as the exported CasparCG template shows it and returns the picture. frame defaults to the hold point (first stop marker). data fills fields for this picture only.',
      inputSchema: { type: 'object', properties: { comp: ref, frame: { type: 'number' }, data: { type: 'object' }, background: { type: 'string', description: 'Colour behind the graphic, default dark grey (#303030); "none" for transparent' } } }, annotations: { readOnlyHint: true } },
    { name: 'create_repeater', title: 'Build a repeater (rows of data)', description: 'Builds a list graphic in one go: a row composition with one text per field (and a plate), repeated n times in the composition, with staggered in and out animation around the stop marker (one is added if there is none). Use it for batting/bowling cards, standings, start lists, leaderboards. Each row gets its own numbered fields (runs -> runs1, runs2 ...; r#_runs -> r1_runs ...). Fields with count:true count up to a new number when updated. Returns the field names and sample data.',
      inputSchema: { type: 'object', properties: {
        comp: ref, name: { type: 'string', description: 'Name of the repeater layer, e.g. "Batting rows"' },
        rows: { type: 'number', description: 'How many copies (1-100)' }, dir: { type: 'string', enum: ['v', 'h'], description: 'v = rows under each other (default), h = side by side' },
        x: { type: 'number', description: 'Left of the first row (default: centred)' }, y: { type: 'number', description: 'Top of the first row (default: centred)' },
        gap: { type: 'number', description: 'Distance from one row to the next in px (default row height + 4)' }, stagger: { type: 'number', description: 'Frames between rows animating (default 3)' },
        hold: { type: 'number', description: 'Frame where the graphic holds (default: the first stop marker)' }, animate: { type: 'boolean', description: 'false = no in/out animation' },
        countKey: { type: 'string', description: 'A field that sets how many rows show, e.g. "count"' }, update: { type: 'string', description: 'Update animation for the texts when a field changes (default fade): none, fade, slideUp, pop, flash ...' },
        row: { type: 'object', description: 'The row', properties: {
          w: { type: 'number' }, h: { type: 'number' }, fill: { type: 'string', description: 'Plate colour #rrggbbaa, or "none"' }, fillKey: { type: 'string', description: 'Field that colours the plate (e.g. team colour)' }, radius: { type: 'number' }, pad: { type: 'number' }, font: { type: 'string' },
          fields: { type: 'array', items: { type: 'object', properties: { key: { type: 'string' }, sample: { type: 'string', description: 'Default text ({#} shows the row number)' }, x: { type: 'number' }, w: { type: 'number' }, align: { type: 'string', enum: ['left', 'center', 'right'] }, fontSize: { type: 'number' }, weight: { type: 'number' }, color: { type: 'string' }, count: { type: 'boolean', description: 'Number that counts up when updated' } }, required: ['key'] }, description: 'Texts left to right; without x/w they share the width evenly' },
          layers: { type: 'array', items: { type: 'object' }, description: 'Extra layer objects inside the row (logos, chips, bars), as in add_layers' } } } },
        required: ['rows', 'row'] } },
    { name: 'set_invokes', title: 'Invokes (named actions)', description: 'Adds or changes the invokes of a template: named functions CasparCG calls with CG INVOKE (e.g. compact, large, freeHit, overSummary). Each plays a frame range on the main timeline or on a composition layer (that layer then runs independently, so one element can animate without the rest). An invoke with the same name is replaced. Returns the AMCP commands.',
      inputSchema: { type: 'object', properties: { comp: ref,
        invokes: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, target: { type: 'string', description: '"main" (default) or the id/name of a composition layer' }, from: { type: 'number' }, to: { type: 'number' }, loop: { type: 'string', enum: ['', 'loop', 'pingpong'] } }, required: ['name', 'from', 'to'] } },
        remove: { type: 'array', items: { type: 'string' }, description: 'Names of invokes to delete' }, replace: { type: 'boolean', description: 'Delete this template\'s other invokes first' } } } },
    { name: 'live_test', title: 'Run a live test', description: 'Plays the template like CasparCG does, step by step with waits, to test animation, invokes and data updates (number count-ups, long names, glides). target "viewer" (default) runs it in the CG Motion viewer for the user to watch. target "casparcg" sends the AMCP commands to the CasparCG server set in the project (load = export + CG ADD, then play / next / stop / invoke / update / clear): that is a real output, so only use it when the user asks. Steps: {do, name (invoke), data (fields), wait (seconds before the step)}.',
      inputSchema: { type: 'object', properties: { comp: ref, target: { type: 'string', enum: ['viewer', 'casparcg'] },
        steps: { type: 'array', items: { type: 'object', properties: { do: { type: 'string', enum: ['load', 'play', 'next', 'stop', 'invoke', 'update', 'clear'] }, name: { type: 'string' }, data: { type: 'object' }, wait: { type: 'number' } }, required: ['do'] } } },
        required: ['steps'] }, annotations: { openWorldHint: true } },
    { name: 'undo', title: 'Undo', description: 'Undoes the last change (yours or the user\'s), like Ctrl+Z. steps: how many.',
      inputSchema: { type: 'object', properties: { steps: { type: 'number' } } } },
    { name: 'save_project', title: 'Save', description: 'Saves the project to its file (like Ctrl+S). A project that was never saved asks the user where to save it.',
      inputSchema: { type: 'object', properties: {} } }
  ];

  var INSTRUCTIONS = 'You are connected to CG Motion, a motion-graphics editor for CasparCG broadcast templates, with the user\'s project open. Call describe_format once before building, get_project / get_comp to see what is there, then add or change layers. Every change shows in the editor at once and can be undone by the user. Check your result with render_preview, and try data updates and invokes with live_test in the viewer. Do not save, and do not use live_test on CasparCG, unless the user asks.';

  var api = { TOOLS: TOOLS, FORMAT: FORMAT, INSTRUCTIONS: INSTRUCTIONS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.McpTools = api;
})(typeof window !== 'undefined' ? window : this);
