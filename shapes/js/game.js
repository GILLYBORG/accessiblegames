/* Shape Explorer: a partner-assisted yes / not yes game about 3D shapes.
   The student answers in their own way (for example a long blink = yes). The adult presses
   Yes or Not yes for them, or uses one switch where "no press before the wait ends" = not yes.
   Nothing here needs fast timing from the student. Everything is drawn in the browser (no art files). */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var root = document.documentElement;
  var params = new URLSearchParams(location.search);
  var reduceMotion = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- Settings (saved on this device) and progress ---------- */
  var SKEY = "shape-explorer-settings", PKEY = "shape-explorer-progress";
  function load(key) { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch (e) { return {}; } }
  function store(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* private mode */ } }
  var defaults = {
    answer: "two", wait: 10, keys: "enter-yes", gap: 0.5,
    faces: true, edges: true, vertices: true, vword: "vertices", allShapes: false,
    choices: 3, scanTime: 3, sayChoices: true, style: "choices",
    voice: true, feedbackVoice: true, rate: 0.85, sounds: true, volume: 60, spin: reduceMotion ? 0 : 1, contrast: false
  };
  var settings = Object.assign({}, defaults, load(SKEY));
  function saveSettings() { store(SKEY, settings); }
  // Teacher links (not saved): ?mode=quiz|count|build|explore&answer=one|two|blink&wait=10&spin=0|1|2&voice=0&all=1
  // answer can also be a camera gesture (mouth, brows, smile, pucker, nod, turn) or sound (microphone).
  function isCam(a) { a = a || settings.answer; return !!(window.LongBlink && window.LongBlink.validGesture(a)); }
  if (/^(one|two)$/.test(params.get("answer") || "") || isCam(params.get("answer"))) settings.answer = params.get("answer");
  if (settings.answer === "puff" || settings.answer === "lookUp") settings.answer = "blink"; // taken out: they didn't work on real devices
  if (!/^(one|two)$/.test(settings.answer) && !isCam()) settings.answer = "two";
  function gestureInfo() { return window.LongBlink ? window.LongBlink.GESTURES[settings.answer] || window.LongBlink.GESTURES.blink : { ask: "Long blink", meter: "Eyes closed", watch: "Watching for a long blink" }; }
  var pw = Number(params.get("wait")); if (pw >= 3 && pw <= 60) settings.wait = pw;
  if (params.get("voice") === "0") settings.voice = false;
  if (/^(choices|yesno)$/.test(params.get("style") || "")) settings.style = params.get("style");
  if (/^[234]$/.test(params.get("choices") || "")) settings.choices = Number(params.get("choices"));
  var pst = Number(params.get("scan")); if (pst >= 1 && pst <= 10) settings.scanTime = pst;
  if (params.has("spin") && /^[012]$/.test(params.get("spin"))) settings.spin = Number(params.get("spin"));
  if (params.get("all") === "1") settings.allShapes = true;
  if (params.get("vword") === "corners" || params.get("vword") === "vertices") settings.vword = params.get("vword");

  var progress = Object.assign({ points: 0, level: 1, step: 0 }, load(PKEY));
  function saveProgress() { store(PKEY, progress); }

  /* ---------- 3D shapes ---------- */
  function ring(n, r, y, rot) {
    var a = [];
    for (var i = 0; i < n; i++) { var t = rot + i * 2 * Math.PI / n; a.push([r * Math.cos(t), y, r * Math.sin(t)]); }
    return a;
  }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function newell(pts) {
    var n = [0, 0, 0];
    for (var i = 0; i < pts.length; i++) {
      var a = pts[i], b = pts[(i + 1) % pts.length];
      n[0] += (a[1] - b[1]) * (a[2] + b[2]);
      n[1] += (a[2] - b[2]) * (a[0] + b[0]);
      n[2] += (a[0] - b[0]) * (a[1] + b[1]);
    }
    var l = Math.sqrt(dot(n, n)) || 1;
    return [n[0] / l, n[1] / l, n[2] / l];
  }
  function centroid(pts) {
    var c = [0, 0, 0];
    pts.forEach(function (p) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; });
    return [c[0] / pts.length, c[1] / pts.length, c[2] / pts.length];
  }
  // Make every face point outward, list which faces touch each edge, and centre the shape.
  function finish(m) {
    var c = centroid(m.v);
    m.v = m.v.map(function (p) { return sub(p, c); });
    m.f.forEach(function (face, i) {
      if (face.g === undefined) face.g = i;
      var pts = face.p.map(function (k) { return m.v[k]; });
      if (dot(newell(pts), centroid(pts)) < 0) face.p.reverse();
    });
    var key = function (a, b) { return a < b ? a + "-" + b : b + "-" + a; };
    var touch = {};
    m.f.forEach(function (face, fi) {
      for (var i = 0; i < face.p.length; i++) {
        var k = key(face.p[i], face.p[(i + 1) % face.p.length]);
        (touch[k] = touch[k] || []).push(fi);
      }
    });
    m.e = m.e || [];
    m.adj = m.e.map(function (e) { return touch[key(e[0], e[1])] || []; });
    m.r = 0;
    m.v.forEach(function (p) { m.r = Math.max(m.r, Math.sqrt(dot(p, p))); });
    m.groups = 0;
    m.f.forEach(function (f) { m.groups = Math.max(m.groups, f.g + 1); });
    m.gcenter = [];
    for (var g = 0; g < m.groups; g++) {
      var vs = [];
      m.f.forEach(function (f) { if (f.g === g) f.p.forEach(function (k) { vs.push(m.v[k]); }); });
      m.gcenter.push(centroid(vs));
    }
    return m;
  }
  function prism(n, r, h, rot) {
    var v = ring(n, r, -h, rot).concat(ring(n, r, h, rot));
    var f = [], e = [], i;
    f.push({ p: range(n) });
    f.push({ p: range(n).map(function (k) { return n + k; }) });
    for (i = 0; i < n; i++) f.push({ p: [i, (i + 1) % n, n + (i + 1) % n, n + i] });
    for (i = 0; i < n; i++) e.push([i, (i + 1) % n]);
    for (i = 0; i < n; i++) e.push([n + i, n + (i + 1) % n]);
    for (i = 0; i < n; i++) e.push([i, n + i]);
    return { v: v, f: f, e: e };
  }
  function pyramid(n, r, yb, yt, rot) {
    var v = ring(n, r, yb, rot).concat([[0, yt, 0]]);
    var f = [{ p: range(n) }], e = [], i;
    for (i = 0; i < n; i++) f.push({ p: [i, (i + 1) % n, n] });
    for (i = 0; i < n; i++) e.push([i, (i + 1) % n]);
    for (i = 0; i < n; i++) e.push([i, n]);
    return { v: v, f: f, e: e };
  }
  function box(sx, sy, sz) {
    var m = prism(4, Math.SQRT2, 1, Math.PI / 4);
    m.v = m.v.map(function (p) { return [p[0] * sx, p[1] * sy, p[2] * sz]; });
    return m;
  }
  function octahedron() {
    var s = 1.25;
    var v = [[s, 0, 0], [0, 0, s], [-s, 0, 0], [0, 0, -s], [0, s, 0], [0, -s, 0]];
    var f = [], e = [], i;
    for (i = 0; i < 4; i++) f.push({ p: [i, (i + 1) % 4, 4] });
    for (i = 0; i < 4; i++) f.push({ p: [i, (i + 1) % 4, 5] });
    for (i = 0; i < 4; i++) e.push([i, (i + 1) % 4]);
    for (i = 0; i < 4; i++) e.push([i, 4]);
    for (i = 0; i < 4; i++) e.push([i, 5]);
    return { v: v, f: f, e: e };
  }
  function cylinder() {
    var n = 40, m = prism(n, 0.95, 0.95, 0);
    m.f.forEach(function (f, i) { f.g = i < 2 ? i : 2; });
    m.e = m.e.slice(0, 2 * n);
    m.curved = true;
    return m;
  }
  function cone() {
    var n = 40, m = pyramid(n, 1.05, -0.85, 1.15, 0);
    m.f.forEach(function (f, i) { f.g = i < 1 ? 0 : 1; });
    m.e = m.e.slice(0, n);
    m.curved = true;
    return m;
  }
  function sphere(r0, lat0, lon0) {
    var lat = lat0 || 22, lon = lon0 || 40, r = r0 || 1.15, v = [], f = [], i, j;
    for (i = 0; i <= lat; i++) {
      var th = Math.PI * i / lat;
      for (j = 0; j < lon; j++) {
        var ph = 2 * Math.PI * j / lon;
        v.push([r * Math.sin(th) * Math.cos(ph), r * Math.cos(th), r * Math.sin(th) * Math.sin(ph)]);
      }
    }
    for (i = 0; i < lat; i++) {
      for (j = 0; j < lon; j++) {
        var a = i * lon + j, b = i * lon + (j + 1) % lon, c = (i + 1) * lon + (j + 1) % lon, d = (i + 1) * lon + j;
        f.push({ p: i === 0 ? [a, c, d] : i === lat - 1 ? [a, b, d] : [a, b, c, d], g: 0 });
      }
    }
    return { v: v, f: f, e: [], curved: true, ball: r };
  }
  function range(n) { var a = []; for (var i = 0; i < n; i++) a.push(i); return a; }

  // The game's shapes. level = the level that unlocks it.
  var SHAPES = {
    cube:       { name: "cube", a: "a", level: 1, color: "#5b8def", make: function () { return box(1, 1, 1); }, faces: 6, edges: 12, vertices: 8, rolls: false, point: false, tri: false, square: true },
    sphere:     { name: "sphere", a: "a", level: 1, color: "#e8708f", make: function () { return sphere(); }, curved: true, rolls: true, point: false, tri: false, square: false },
    cylinder:   { name: "cylinder", a: "a", level: 1, color: "#3fb6a8", make: cylinder, curved: true, rolls: true, point: false, tri: false, square: false },
    cone:       { name: "cone", a: "a", level: 1, color: "#f2a33a", make: cone, curved: true, rolls: true, point: true, tri: false, square: false },
    sqPyramid:  { name: "square pyramid", a: "a", level: 2, color: "#e9c84a", still: 0.2, make: function () { return pyramid(4, 1.25, -0.8, 1.05, Math.PI / 4); }, faces: 5, edges: 8, vertices: 5, rolls: false, point: true, tri: true, square: true },
    triPrism:   { name: "triangular prism", a: "a", level: 3, color: "#9b7bea", still: 0.45, make: function () { var m = prism(3, 0.95, 1.25, 0); m.v = m.v.map(function (p) { return [p[1], p[0], p[2]]; }); return m; }, faces: 5, edges: 9, vertices: 6, rolls: false, point: false, tri: true, square: false },
    cuboid:     { name: "rectangular prism", a: "a", level: 4, color: "#4fb0e6", make: function () { return box(1.35, 0.62, 0.85); }, faces: 6, edges: 12, vertices: 8, rolls: false, point: false, tri: false, square: false },
    triPyramid: { name: "triangular pyramid", a: "a", level: 5, color: "#ef8a5b", still: 0.2, make: function () { return pyramid(3, 1.25, -0.6, 1.15, Math.PI / 2); }, faces: 4, edges: 6, vertices: 4, rolls: false, point: true, tri: true, square: false },
    hexPrism:   { name: "hexagonal prism", a: "a", level: 6, color: "#62c46e", make: function () { return prism(6, 1.05, 0.7, 0); }, faces: 8, edges: 18, vertices: 12, rolls: false, point: false, tri: false, square: false },
    pentPrism:  { name: "pentagonal prism", a: "a", level: 7, color: "#d98ad6", make: function () { return prism(5, 1.05, 0.75, -Math.PI / 2); }, faces: 7, edges: 15, vertices: 10, rolls: false, point: false, tri: false, square: false },
    octahedron: { name: "octahedron", a: "an", level: 8, color: "#56c2c9", make: octahedron, faces: 8, edges: 12, vertices: 6, rolls: false, point: null, tri: true, square: false }
  };
  var ORDER = ["cube", "sphere", "cylinder", "cone", "sqPyramid", "triPrism", "cuboid", "triPyramid", "hexPrism", "pentPrism", "octahedron"];
  var MAX_LEVEL = 8, PER_LEVEL = 5;
  var meshCache = {};
  function meshFor(key) {
    if (!meshCache[key]) meshCache[key] = finish(SHAPES[key].make());
    return meshCache[key];
  }
  function unlocked() {
    return ORDER.filter(function (k) { return settings.allShapes || SHAPES[k].level <= progress.level; });
  }
  function solids() { return unlocked().filter(function (k) { return !SHAPES[k].curved; }); }
  function aName(key) { var s = SHAPES[key]; return s.a + " " + s.name; }
  function cap(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
  function pick(list) { return list[Math.floor(Math.random() * list.length)]; }
  function vword(what) { return what === "vertices" ? settings.vword : what; }

  /* ---------- Drawing ---------- */
  var canvas = $("canvas"), ctx = canvas.getContext("2d");
  var view = { key: null, mesh: null, color: "#5b8def", glass: false, spin: true, angle: 0.6, appear: 1, appearStart: 0, hl: null, zoom: 1, target: null, objects: null, dragging: false };
  var dpr = 1, cw = 0, ch = 0;
  function fitCanvas() {
    var r = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    cw = Math.max(1, Math.round(r.width * dpr)); ch = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
  }
  function setMesh(key, mesh, color, label) {
    var changed = view.mesh !== mesh;
    view.key = key; view.mesh = mesh; view.color = color;
    if (changed && !reduceMotion) { view.appear = 0; view.appearStart = performance.now(); }
    $("shape-name").textContent = label || "";
    canvas.setAttribute("aria-label", label ? "A " + label.toLowerCase() : "A 3D shape");
  }
  function showShape(key, named) {
    if (!settings.spin && view.key !== key) view.angle = SHAPES[key].still || 0.6;
    setMesh(key, meshFor(key), SHAPES[key].color, named ? cap(SHAPES[key].name) : "");
  }
  function hexToRgb(h) { var n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  var LIGHT = (function () { var l = [-0.45, 0.65, 0.62], s = Math.sqrt(dot(l, l)); return [l[0] / s, l[1] / s, l[2] / s]; })();
  var lastT = 0, lastDraw = 0;
  function frame(t) {
    var dt = lastT ? Math.min(0.1, (t - lastT) / 1000) : 0;
    lastT = t;
    var speed = [0, 0.28, 0.6][settings.spin] || 0;
    if (view.target) { // smooth turns when he says yes to "Turn it left?" etc.
      var k = Math.min(1, dt * 5);
      view.angle += (view.target.angle - view.angle) * k;
      view.tilt += (view.target.tilt - view.tilt) * k;
      view.zoom += (view.target.zoom - view.zoom) * k;
    } else if (view.spin && speed && !view.dragging) view.angle += dt * speed;
    // While the camera watches for blinks, draw at most 30 times a second, so a phone has time
    // to watch the eyes (drawing 60 times a second left too little on an iPhone).
    if (!(blink && blink.isRunning() && t - lastDraw < 30)) { lastDraw = t; if (S.screen !== "pick") draw(t); drawTiles(t); }
    requestAnimationFrame(frame);
  }
  function draw(t) {
    fitCanvas();
    ctx.clearRect(0, 0, cw, ch);
    var hc = root.classList.contains("hc");
    if (view.objects) { lab.draw(ctx, cw, ch, dpr, t, view.angle, view.tilt || 0.42, hc); return; }
    var m = view.mesh;
    if (!m) return;
    var a = view.angle, tilt = view.tilt || 0.42;
    var ca = Math.cos(a), sa = Math.sin(a), ct = Math.cos(tilt), st = Math.sin(tilt);
    var ease = 1;
    if (view.appear < 1) {
      view.appear = Math.min(1, (t - view.appearStart) / 450);
      ease = 0.82 + 0.18 * (1 - Math.pow(1 - view.appear, 3));
    }
    var D = 7, scale = Math.min(cw, ch * 1.05) * 0.33 / m.r * ease * (view.zoom || 1);
    var cx = cw / 2, cy = ch * 0.53;
    var P = m.v.map(function (p) {
      var x = p[0] * ca + p[2] * sa, z = -p[0] * sa + p[2] * ca, y = p[1];
      var y2 = y * ct - z * st, z2 = y * st + z * ct;
      return [x, y2, z2];
    });
    var S2 = P.map(function (p) { var s = scale * D / (D - p[2]); return [cx + p[0] * s, cy - p[1] * s]; });
    var base = hexToRgb(hc ? "#ffffff" : view.color);
    if (m.ball && !view.glass) { // a smooth ball looks better than lots of little faces
      var br = scale * m.ball * D / Math.sqrt(D * D - m.ball * m.ball);
      var lift = function (k) { return "rgb(" + Math.round(Math.min(255, base[0] * k)) + "," + Math.round(Math.min(255, base[1] * k)) + "," + Math.round(Math.min(255, base[2] * k)) + ")"; };
      var gr = ctx.createRadialGradient(cx - br * 0.38, cy - br * 0.42, br * 0.05, cx, cy, br);
      gr.addColorStop(0, lift(hc ? 0.75 : 1.18)); gr.addColorStop(0.55, lift(hc ? 0.45 : 0.82)); gr.addColorStop(1, lift(hc ? 0.18 : 0.42));
      ctx.beginPath(); ctx.arc(cx, cy, br, 0, Math.PI * 2); ctx.fillStyle = gr; ctx.fill();
      return;
    }
    var faces = m.f.map(function (f, i) {
      var pts = f.p.map(function (k) { return P[k]; });
      var n = newell(pts), c = centroid(pts);
      var front = dot(n, sub([0, 0, D], c)) > 0;
      return { i: i, g: f.g, p: f.p, n: n, z: c[2], front: front };
    });
    var hl = view.hl, glass = view.glass;
    var counted = function (kind, idx) { return hl && hl.kind === kind && idx < hl.upto; };
    var current = function (kind, idx) { return hl && hl.kind === kind && idx === hl.upto - 1; };
    faces.sort(function (p, q) { return p.z - q.z; });
    ctx.lineJoin = "round"; ctx.lineCap = "round";
    faces.forEach(function (f) {
      if (!glass && !f.front) return;
      var lit = 0.38 + 0.62 * Math.max(0, dot(f.n, LIGHT));
      if (hc) lit = 0.15 + 0.35 * Math.max(0, dot(f.n, LIGHT));
      var col = "rgb(" + Math.round(base[0] * lit) + "," + Math.round(base[1] * lit) + "," + Math.round(base[2] * lit) + ")";
      var alpha = 1;
      if (glass) alpha = f.front ? 0.34 : 0.16;
      if (counted("faces", f.g)) { col = current("faces", f.g) ? "#ffd23f" : "#c9a52c"; alpha = current("faces", f.g) ? 0.92 : 0.6; }
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      f.p.forEach(function (k, j) { var s = S2[k]; if (j) ctx.lineTo(s[0], s[1]); else ctx.moveTo(s[0], s[1]); });
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.fill();
      if (m.curved && !glass) { ctx.strokeStyle = col; ctx.lineWidth = 1.2 * dpr; ctx.stroke(); } // hide seams on curved surfaces
    });
    ctx.globalAlpha = 1;
    // Edges
    var frontOf = {};
    faces.forEach(function (f) { frontOf[f.i] = f.front; });
    var edgeCol = hc ? "#ffffff" : "rgba(246,242,231,0.95)";
    m.e.forEach(function (e, i) {
      var vis = m.adj[i].some(function (fi) { return frontOf[fi]; });
      if (!vis && !glass) return;
      var isHl = counted("edges", i), isCur = current("edges", i);
      ctx.beginPath();
      ctx.moveTo(S2[e[0]][0], S2[e[0]][1]);
      ctx.lineTo(S2[e[1]][0], S2[e[1]][1]);
      if (isHl) {
        ctx.setLineDash([]);
        ctx.strokeStyle = isCur ? "#ffd23f" : "#d8b43a";
        ctx.lineWidth = (isCur ? 9 : 6) * dpr;
      } else {
        ctx.setLineDash(vis ? [] : [7 * dpr, 7 * dpr]);
        ctx.strokeStyle = edgeCol;
        ctx.globalAlpha = vis ? 1 : 0.55;
        ctx.lineWidth = (m.curved ? 2.2 : 3) * dpr;
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    });
    ctx.setLineDash([]);
    // Corners (vertices) are shown in glass mode, for counting.
    if (glass && !m.curved) {
      m.v.forEach(function (p, i) {
        var vis = P[i][2] > -0.2;
        var isHl = counted("vertices", i), isCur = current("vertices", i);
        ctx.beginPath();
        ctx.arc(S2[i][0], S2[i][1], (isCur ? 13 : isHl ? 10 : vis ? 6 : 4.5) * dpr, 0, Math.PI * 2);
        ctx.fillStyle = isHl ? (isCur ? "#ffd23f" : "#d8b43a") : edgeCol;
        ctx.globalAlpha = isHl || vis ? 1 : 0.55;
        ctx.fill();
        ctx.globalAlpha = 1;
      });
    }
    // Count labels
    if (hl && hl.upto > 0) {
      for (var k = 0; k < hl.upto; k++) {
        var pt;
        if (hl.kind === "faces") {
          var gc = m.gcenter[k], gx = gc[0] * ca + gc[2] * sa, gz = -gc[0] * sa + gc[2] * ca;
          var gy2 = gc[1] * ct - gz * st, gz2 = gc[1] * st + gz * ct, gs = scale * D / (D - gz2);
          pt = [cx + gx * gs, cy - gy2 * gs];
        } else if (hl.kind === "edges") {
          var e = m.e[k];
          pt = [(S2[e[0]][0] + S2[e[1]][0]) / 2, (S2[e[0]][1] + S2[e[1]][1]) / 2];
        } else {
          pt = S2[k];
        }
        var curr = k === hl.upto - 1, rad = (curr ? 22 : 15) * dpr;
        ctx.beginPath();
        ctx.arc(pt[0], pt[1], rad, 0, Math.PI * 2);
        ctx.fillStyle = curr ? "#ffd23f" : "#101a30";
        ctx.fill();
        ctx.lineWidth = 3 * dpr;
        ctx.strokeStyle = "#ffd23f";
        ctx.stroke();
        ctx.fillStyle = curr ? "#101a30" : "#ffffff";
        ctx.font = "800 " + Math.round((curr ? 24 : 16) * dpr) + "px Nunito, system-ui, sans-serif";
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(String(k + 1), pt[0], pt[1] + 1 * dpr);
      }
    }
  }

  /* ---------- ?debug=1: a log on screen, for finding problems on a phone ---------- */
  var debugOn = params.get("debug") === "1", debugLines = [], debugEl = null, debugT0 = performance.now();
  function dlog(text) {
    if (!debugOn) return;
    debugLines.push(((performance.now() - debugT0) / 1000).toFixed(1) + "s " + text);
    if (debugLines.length > 60) debugLines.shift();
    if (!debugEl) {
      debugEl = document.createElement("pre");
      debugEl.setAttribute("aria-hidden", "true");
      debugEl.style.cssText = "position:fixed;left:4px;right:4px;bottom:4px;max-height:34vh;overflow:auto;margin:0;padding:6px 8px;font:11px/1.35 ui-monospace,Menlo,monospace;background:rgba(0,0,0,.82);color:#b8f5b0;z-index:9999;border-radius:8px;white-space:pre-wrap;pointer-events:auto";
      document.body.appendChild(debugEl);
    }
    debugEl.textContent = debugLines.slice().reverse().join("\n");
  }
  if (debugOn) setInterval(function () {
    if (!blink || !blink.isRunning()) return;
    var st = blink.state;
    dlog("camera: " + (st.fps || 0) + " checks/s, " + (st.detectMs || 0) + " ms each, face " + (st.face ? "yes" : "no") + ", level " + (st.level || 0).toFixed(2) + "/" + (st.threshold || 0).toFixed(2) +
      ", open " + (st.open != null ? st.open.toFixed(2) : "-") + " (calibrated " + (st.calibOpen != null ? st.calibOpen.toFixed(2) : "-") + ")" +
      (st.pose ? ", head " + Math.round(st.pose.yaw) + "/" + Math.round(st.pose.pitch) : "") + (st.offPose ? " turned away" : "") + (actx ? ", sound " + actx.state : ""));
  }, 5000);

  /* ---------- Speech and sound ---------- */
  var live = $("live");
  function announce(text) { live.textContent = ""; setTimeout(function () { live.textContent = text; }, 40); }
  var synth = window.speechSynthesis || null;
  var actx = null, started = false;
  function unlockAudio() {
    try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (e) { /* ignore */ }
    if (synth && !started) {
      try { var u = new SpeechSynthesisUtterance(" "); u.volume = 0; synth.speak(u); } catch (e) { /* ignore */ }
    }
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!actx && AC) actx = new AC();
      if (actx && actx.state === "suspended" && actx.resume) actx.resume();
    } catch (e) { /* ignore */ }
  }
  var NOVELTY = /^(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|jester|organ|pipe organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|ralph|kathy|grandma|grandpa|eddy|flo|reed|rocko|sandy|shelley)\b/i;
  var GOOD_NAMES = /\b(ava|samantha|allison|susan|zoe|evan|nathan|noelle|joelle|nicky|tom|serena|karen|daniel|kate|moira|tessa|aria|jenny|guy|michelle)\b/i;
  var chosenVoice = null;
  function scoreVoice(v) {
    var name = v.name || "", lang = (v.lang || "").replace("_", "-").toLowerCase();
    if (lang.indexOf("en") !== 0 || NOVELTY.test(name)) return -1;
    var s = 0;
    if (/premium/i.test(name)) s += 80;
    if (/enhanced|neural|natural/i.test(name)) s += 70;
    if (/google/i.test(name)) s += 60;
    if (GOOD_NAMES.test(name)) s += 40;
    if (/eloquence|espeak|compact/i.test(name)) s -= 50;
    if (lang === "en-us" || lang === "en-ca") s += 10; else if (lang === "en-gb") s += 5;
    if (v.default) s += 3;
    return s;
  }
  function pickVoice() {
    if (!synth || !synth.getVoices) return;
    var best = null, bestScore = -1;
    (synth.getVoices() || []).forEach(function (v) { var sc = scoreVoice(v); if (sc > bestScore) { bestScore = sc; best = v; } });
    chosenVoice = best;
  }
  if (synth) { pickVoice(); if (synth.addEventListener) synth.addEventListener("voiceschanged", pickVoice); }
  var keepAlive = [], speakToken = 0;
  // Speak, then call done() once (when speech ends, or after a safe guess if the browser never says).
  // On an iPhone the voice is sometimes cut off part way (for example when another sound or the
  // camera takes over the speaker for a moment). Then it carries on from the word it reached,
  // up to twice per sentence. And it never moves on while the voice is still talking.
  function speak(text, done, mute) {
    var token = ++speakToken, finished = false, guard = null, resumes = 0, startedAt = 0;
    function end() {
      if (finished || token !== speakToken) return;
      finished = true; clearTimeout(guard);
      if (done) done();
    }
    function patient() {
      // The safe guess ran out: wait longer while the voice is still talking (up to 3 times).
      var tries = 0;
      guard = setTimeout(function again() {
        if (token !== speakToken || finished) return;
        if (synth && synth.speaking && ++tries <= 3) { dlog("voice still talking, waiting"); guard = setTimeout(again, 2500); return; }
        dlog("voice: moved on (no end heard)"); end();
      }, 2500 + text.length * 95 / settings.rate);
    }
    var useVoice = !mute && settings.voice && synth && window.SpeechSynthesisUtterance && settings.volume > 0 && started;
    if (!useVoice) { guard = setTimeout(end, Math.min(2600, 500 + text.length * 28)); return; }
    if (!chosenVoice) pickVoice();
    function utter(part, offset) {
      var u = new SpeechSynthesisUtterance(part), reached = -1;
      if (chosenVoice) { u.voice = chosenVoice; u.lang = chosenVoice.lang; } else { u.lang = "en-US"; }
      u.rate = settings.rate;
      u.volume = Math.max(0, Math.min(100, settings.volume)) / 100;
      u.onstart = function () { if (token === speakToken) { startedAt = performance.now(); dlog("voice start: " + part.slice(0, 40)); } };
      u.onboundary = function (e) { if (typeof e.charIndex === "number" && e.charIndex > reached) reached = e.charIndex; };
      function over(e) {
        if (token !== speakToken || finished) return;
        var err = e && e.error ? " (" + e.error + ")" : "";
        // Words left after the last word the voice reached (only known if the voice tells us).
        var left = reached >= 0 ? part.slice(reached).trim() : "";
        if (left.split(/\s+/).length > 2 && resumes < 2) {
          // Start again from the beginning of the sentence it was in, so it still makes sense.
          var from = Math.max(part.lastIndexOf(". ", reached), part.lastIndexOf("? ", reached), part.lastIndexOf("! ", reached));
          left = part.slice(from < 0 ? 0 : from + 2).trim();
          resumes++;
          dlog("voice cut off" + err + " after " + Math.round(performance.now() - startedAt) + " ms; carrying on: " + left.slice(0, 40));
          setTimeout(function () { if (token === speakToken && !finished) say1(left, offset + reached); }, 120);
          return;
        }
        dlog("voice end" + err);
        end();
      }
      u.onend = over; u.onerror = over;
      keepAlive.push(u); if (keepAlive.length > 8) keepAlive.shift();
      return u;
    }
    function say1(part, offset) {
      clearTimeout(guard);
      synth.speak(utter(part, offset));
      patient();
    }
    if (synth.speaking || synth.pending) {
      synth.cancel();
      setTimeout(function () { if (token === speakToken) say1(text, 0); }, 90); // Safari drops a phrase spoken right after cancel()
    } else {
      say1(text, 0);
    }
  }
  function stopSpeech() { speakToken++; if (synth && (synth.speaking || synth.pending)) synth.cancel(); }

  function tone(freq, start, len, vol, type) {
    var t0 = actx.currentTime + start;
    var o = actx.createOscillator(), g = actx.createGain();
    o.type = type || "sine";
    o.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
    o.connect(g); g.connect(actx.destination);
    o.start(t0); o.stop(t0 + len + 0.05);
  }
  function sound(kind) {
    if (!settings.sounds || !actx || settings.volume <= 0) return;
    var v = settings.volume / 100 * 0.22;
    try {
      if (kind === "press") tone(520, 0, 0.12, v * 0.5);
      else if (kind === "good") { tone(523.25, 0, 0.5, v); tone(659.25, 0.12, 0.55, v); tone(783.99, 0.24, 0.6, v); tone(1046.5, 0.36, 0.9, v * 0.7); }
      else if (kind === "gentle") { tone(392, 0, 0.45, v * 0.55); tone(329.63, 0.22, 0.7, v * 0.5); }
      else if (kind === "level") { tone(523.25, 0, 0.6, v); tone(659.25, 0.2, 0.6, v); tone(783.99, 0.4, 0.9, v); }
      else if (kind === "tick") tone(700, 0, 0.1, v * 0.45, "triangle");
    } catch (e) { /* ignore */ }
  }

  /* ---------- Game state ---------- */
  var MODES = [
    { id: "pick", name: "Pick the shape", about: "Pictures light up. Pick the right one." },
    { id: "quiz", name: "Shape quiz", about: "Is it a cube? Can it roll?" },
    { id: "count", name: "Count it", about: "Faces, edges and vertices." },
    { id: "build", name: "Build it", about: "Make a shape with code." },
    { id: "explore", name: "Explore", about: "Turn, zoom and learn about shapes." },
    { id: "code", name: "Code lab", about: "Write real JavaScript that builds 3D scenes." }
  ];
  var COLORS = [
    { name: "blue", hex: "#5b8def" }, { name: "green", hex: "#4fbf6a" }, { name: "orange", hex: "#f2a33a" },
    { name: "purple", hex: "#9b7bea" }, { name: "pink", hex: "#e8708f" }, { name: "yellow", hex: "#e9c84a" }
  ];
  var POLY = { 3: "triangle", 4: "square", 5: "pentagon", 6: "hexagon", 7: "heptagon", 8: "octagon" };
  var PRISM = { 3: "triangular", 4: "square", 5: "pentagonal", 6: "hexagonal", 7: "heptagonal", 8: "octagonal" };

  var S = { screen: "menu", phase: "ask", menu: 0 };
  var undoStack = [];
  var timers = [];
  function later(fn, ms) { var id = setTimeout(fn, ms); timers.push(id); return id; }
  function clearTimers() { timers.forEach(clearTimeout); timers = []; stopWait(); }
  var silentRun = 0, paused = false, askedAt = 0, lastPress = 0;
  // Pause button (or P): nothing is read, nothing lights up and blinks are not counted until Carry on.
  var held = false, HELD_TEXT = "Paused. Press Carry on (or the P key) to play again.";
  function setHeld(on) {
    held = !!on;
    var b = $("btn-pause");
    b.setAttribute("aria-pressed", held ? "true" : "false");
    b.lastElementChild.textContent = held ? "Carry on" : "Pause";
    b.classList.toggle("is-on", held);
    root.classList.toggle("is-held", held);
    if (held) {
      if (blink) blink.cancel();
      if (S.phase === "ask") { clearTimers(); stopSpeech(); }
      markChoices();
      setFeedback(HELD_TEXT);
      announce("Paused.");
    } else {
      setFeedback("");
      announce("Carry on.");
      if (started && (S.phase === "ask" || paused)) { silentRun = 0; ask(true); }
    }
  }

  /* ---------- Rendering the side panel ---------- */
  var el = {
    question: $("question"), big: $("big"), modes: $("modes"), code: $("code"), feedback: $("feedback"),
    wait: $("wait"), waitFill: $("wait-fill"), waitText: $("wait-text"), answers: $("answers")
  };
  function setQuestion(text) { el.question.textContent = text; }
  function setBig(html) { if (html === null) { el.big.hidden = true; el.big.innerHTML = ""; } else { el.big.hidden = false; el.big.innerHTML = html; } }
  // tone: "right" or "try" adds a mark and colour; verdict is shown on its own line above the fact.
  function setFeedback(text, tone, verdict) {
    el.feedback.hidden = !text;
    el.feedback.className = "feedback" + (tone ? " is-" + tone : "");
    el.feedback.textContent = "";
    if (!text) return;
    if (verdict) {
      var v = document.createElement("span");
      v.className = "fb-verdict";
      v.textContent = verdict;
      el.feedback.appendChild(v);
      var f = document.createElement("span");
      f.className = "fb-fact";
      f.textContent = text.slice(verdict.length).trim();
      if (f.textContent) el.feedback.appendChild(f);
    } else el.feedback.textContent = text;
  }
  function renderHud() {
    $("hud-level").textContent = progress.level >= MAX_LEVEL && !settings.allShapes ? "Level " + progress.level + " · Shape master" : "Level " + progress.level;
    $("hud-points").textContent = progress.points;
    var pips = $("pips"); pips.innerHTML = "";
    for (var i = 0; i < PER_LEVEL; i++) {
      var s = document.createElement("span");
      s.className = "pip" + (i < progress.step ? " on" : "");
      pips.appendChild(s);
    }
  }
  function buildModes() {
    el.modes.innerHTML = "";
    MODES.forEach(function (m, i) {
      var li = document.createElement("li");
      var b = document.createElement("button");
      b.type = "button"; b.className = "mode"; b.dataset.index = i;
      b.innerHTML = "<strong></strong><span></span>";
      b.firstChild.textContent = m.name; b.lastChild.textContent = m.about;
      b.addEventListener("click", function () { unlockAudio(); startMode(m.id, true); });
      li.appendChild(b); el.modes.appendChild(li);
    });
  }
  function markMode() {
    Array.prototype.forEach.call(el.modes.querySelectorAll(".mode"), function (b, i) {
      b.classList.toggle("is-current", i === S.menu);
    });
  }

  /* ---------- Points and levels ---------- */
  function addPoint() {
    progress.points += 10;
    var unlockedKey = null;
    if (!settings.allShapes && progress.level < MAX_LEVEL) {
      progress.step += 1;
      if (progress.step >= PER_LEVEL) {
        progress.level += 1; progress.step = 0;
        ORDER.forEach(function (k) { if (SHAPES[k].level === progress.level) unlockedKey = k; });
      }
    } else {
      progress.step = (progress.step + 1) % PER_LEVEL;
    }
    saveProgress(); renderHud();
    return unlockedKey;
  }
  function levelUpText(key) {
    return key ? " Level " + progress.level + "! You unlocked the " + SHAPES[key].name + "." : "";
  }

  /* ---------- Asking ---------- */
  function questionFor(full) {
    var q = S.screen;
    if (curSpec) return choiceQuestion(full);
    if (q === "menu") {
      if (!choiceMode()) return { text: "Play " + MODES[S.menu].name + "?" };
      return { text: "Pick a game.", say: (full ? "Pick a game. " : "") + MODES[S.menu].name + "?" };
    }
    if (q === "quiz") return { text: S.quiz.text };
    if (q === "count") {
      var c = S.count, n = c.options[c.idx];
      var head = "How many " + vword(c.what) + " does " + aName(c.shape) + " have?";
      var pre = c.loops > 0 && c.idx === 0 ? "Let's listen again. " : "";
      return { text: head, say: (full || c.first ? head + " " : pre) + "Is it " + n + "?", big: n + "?" };
    }
    if (q === "build") return buildQuestion(full);
    if (q === "explore") return exploreQuestion(full);
    if (q === "code") return lab.question(full);
    return { text: "" };
  }
  function ask(full) {
    clearTimers();
    S.phase = "ask";
    paused = false;
    setFeedback("");
    el.answers.classList.remove("is-waiting");
    renderScreen();
    var q = questionFor(full);
    setQuestion(q.text);
    if (curSpec && q.big === undefined && !q.bigHtml) setBig(null);
    else if (q.big !== undefined) setBig(q.bigHtml || String(q.big)); else if (q.bigHtml) setBig(q.bigHtml); else setBig(null);
    if (S.screen === "count") S.count.first = false;
    askedAt = Date.now();
    if (held) { markChoices(); setFeedback(HELD_TEXT); return; }
    var sayText = q.say !== undefined ? q.say : q.text;
    announce(sayText || q.text);
    speak(sayText, startWait, q.quiet);
  }
  // The shape and extra panels for the current screen.
  function renderScreen() {
    syncChoices();
    var scan = !!curSpec || (S.screen === "menu" && choiceMode());
    $("btn-yes").lastElementChild.textContent = scan ? "Pick this" : "Yes";
    $("btn-no").lastElementChild.textContent = scan ? "Next" : "Not yes";
    el.modes.hidden = S.screen !== "menu";
    el.code.hidden = S.screen !== "build" && S.screen !== "code";
    $("code-tools").hidden = S.screen !== "code";
    $("info").hidden = true;
    if (S.screen !== "code") lab.leave();
    view.hl = null;
    view.glass = false;
    view.tilt = 0.42;
    view.spin = true;
    view.target = null;
    view.zoom = 1;
    if (S.screen === "menu") { markMode(); showShape(["cylinder", "cube", "triPrism", "sqPyramid", "sphere", "hexPrism"][S.menu] || "cube", false); }
    else if (S.screen === "quiz") showShape(S.quiz.shape, false);
    else if (S.screen === "count") { showShape(S.count.shape, false); view.glass = true; }
    else if (S.screen === "build") renderBuild();
    else if (S.screen === "explore") renderExplore();
    else if (S.screen === "code") lab.render();
    renderChoices();
  }

  /* One switch or camera: no yes before the wait ends counts as "not yes". */
  function waitsForYes() { return settings.answer === "one" || isCam(); }
  var waitTimer = null, waitStart = 0, waitRaf = 0;
  function startWait() {
    if (!waitsForYes() || S.phase !== "ask" || !started) return;
    stopWait();
    el.wait.hidden = false;
    waitStart = performance.now();
    // Picture choices and the games menu move on after the scan time; questions wait longer.
    var scanning = !!curSpec || S.screen === "menu";
    var total = (scanning ? settings.scanTime : settings.wait) * 1000;
    el.waitText.textContent = scanning
      ? (isCam() ? gestureInfo().ask + " to pick this one." : "Press to pick this one.") + " The next one lights up in " + fmtSec(scanning ? settings.scanTime : settings.wait) + "."
      : (isCam() ? gestureInfo().ask + " for yes." : "Press for yes.") + " Waiting " + settings.wait + " seconds, then it counts as not yes.";
    (function tick() {
      var p = Math.min(1, (performance.now() - waitStart) / total);
      el.waitFill.style.width = (p * 100).toFixed(1) + "%";
      if (p < 1) waitRaf = requestAnimationFrame(tick);
    })();
    waitTimer = setTimeout(function waitDone() {
      // Not while the eyes are closed in a long blink, or a "Yes?" check is running.
      if (blink && blink.isRunning() && (blink.state.phase === "holding" || blink.hasPending())) { waitTimer = setTimeout(waitDone, 250); return; }
      stopWait();
      silentRun += 1;
      var limit = curSpec ? curSpec.items.length * 3 : S.screen === "menu" ? MODES.length * 2 : 8;
      if (silentRun >= limit) { pause(); return; }
      answer(false, true);
    }, total);
  }
  function stopWait() {
    clearTimeout(waitTimer); waitTimer = null;
    cancelAnimationFrame(waitRaf);
    el.wait.hidden = true;
    el.waitFill.style.width = "0";
  }
  function pause() {
    clearTimers(); stopSpeech();
    paused = true;
    setFeedback("Paused. Press Yes or Not yes to carry on.");
    speak("Paused.");
  }

  /* ---------- Answers ---------- */
  function press(yes, fromBlink) {
    unlockAudio();
    if (held) { if (!fromBlink) { setFeedback(HELD_TEXT); announce(HELD_TEXT); } return; }
    // During a "Yes?" check: Yes counts it now, Not yes cancels it and answers not yes.
    if (!fromBlink && blink && blink.hasPending()) {
      if (yes) { blink.confirmNow(); return; }
      blink.cancel();
    }
    var now = Date.now();
    if (now - lastPress < settings.gap * 1000) return;
    lastPress = now;
    if (!started) { started = true; sound("press"); ask(true); return; }
    if (paused) { silentRun = 0; ask(true); return; }
    if (S.screen === "code" && lab.isRunning()) { lab.skip(); return; }
    if (S.phase !== "ask") return;
    if (now - askedAt < Math.min(400, settings.gap * 1000)) return;
    silentRun = 0;
    sound("press");
    answer(yes, false);
  }
  var lastTimedOut = false;
  function answer(yes, timedOut) {
    if (S.phase !== "ask") return;
    lastTimedOut = !!timedOut;
    clearTimers();
    undoStack.push(JSON.stringify({ S: S, progress: progress }));
    if (undoStack.length > 40) undoStack.shift();
    $("btn-undo").disabled = false;
    S.phase = "busy";
    var flash = $(yes ? "btn-yes" : "btn-no");
    if (!timedOut) { flash.classList.add("is-pressed"); setTimeout(function () { flash.classList.remove("is-pressed"); }, 160); }
    if (curSpec) answerChoice(yes);
    else if (S.screen === "menu") answerMenu(yes);
    else if (S.screen === "quiz") answerQuiz(yes);
    else if (S.screen === "count") answerCount(yes);
    else if (S.screen === "build") answerBuild(yes);
    else if (S.screen === "explore") answerExplore(yes);
    else if (S.screen === "code") lab.answer(yes);
  }
  // feedback: a right / wrong message, which can be shown without speaking it (setting).
  // feedback can be { tone: "right" | "try", verdict: "first part of text" }.
  function say(text, next, pauseAfter, feedback) {
    S.phase = "busy";
    setFeedback(text, feedback && feedback.tone, feedback && feedback.verdict);
    announce(text);
    speak(text, function () { later(next, pauseAfter === undefined ? 900 : pauseAfter); }, feedback && !settings.feedbackVoice);
  }
  function undo() {
    if (blink && blink.cancel()) return; // a "Yes?" check was running: that wasn't a yes
    if (!undoStack.length) return;
    clearTimers(); stopSpeech();
    var snap = JSON.parse(undoStack.pop());
    S = snap.S; progress = snap.progress;
    saveProgress(); renderHud();
    $("btn-undo").disabled = !undoStack.length;
    announce("Answer undone.");
    if (S.screen === "build" && S.build.running) S.build.running = false;
    if (S.screen === "code") lab.stop();
    ask(true);
  }
  function sayAgain() {
    unlockAudio();
    if (held) return;
    if (!started) { started = true; ask(true); return; }
    if (paused) { ask(true); return; }
    if (S.phase === "ask") ask(true);
  }

  /* ---------- Menu ---------- */
  function answerMenu(yes) {
    if (yes) { startMode(MODES[S.menu].id, false); return; }
    S.menu = (S.menu + 1) % MODES.length;
    ask(false);
  }
  function startMode(id, fromTap) {
    clearTimers(); stopSpeech();
    if (fromTap) started = true;
    if (id === "menu") { S = { screen: "menu", phase: "ask", menu: 0 }; ask(true); return; }
    S.screen = id;
    if (id === "quiz") newQuiz();
    if (id === "count") newCount();
    if (id === "build") newBuild();
    if (id === "explore") S.explore = { list: unlocked(), idx: 0, inspect: false, page: 0 };
    if (id === "code") lab.init();
    if (id === "pick") newPick();
    ask(true);
  }

  /* ---------- Shape quiz ---------- */
  var PROPS = {
    curved: { q: "Does it have a curved surface?", yes: "{A} has a curved surface.", no: "{A} has no curved surface. All its faces are flat." },
    rolls:  { q: "Can it roll?", yes: "{A} can roll.", no: "{A} cannot roll. It slides." },
    point:  { q: "Does it come to a point?", yes: "{A} comes to a point at the top.", no: "{A} does not come to a point." },
    tri:    { q: "Does it have a triangle face?", yes: "{A} has triangle faces.", no: "{A} has no triangle faces." },
    square: { q: "Does it have a square face?", yes: "{A} has a square face.", no: "{A} has no square faces." }
  };
  function newQuiz() {
    var list = unlocked(), prev = S.quiz ? S.quiz.shape : null;
    var shape = pick(list.length > 1 ? list.filter(function (k) { return k !== prev; }) : list);
    if (choiceMode()) { S.quiz = newQuizChoices(shape); return; }
    var sh = SHAPES[shape], r = Math.random(), q = { shape: shape };
    var whats = ["faces", "edges", "vertices"].filter(function (w) { return settings[w]; });
    if (r < 0.4 || list.length < 2) {
      q.type = "name";
      q.truth = Math.random() < 0.5;
      q.other = q.truth ? shape : pick(list.filter(function (k) { return k !== shape; }));
      q.text = "Is this " + aName(q.other) + "?";
    } else if (r < 0.75 || sh.curved || !whats.length) {
      q.type = "prop";
      var props = Object.keys(PROPS).filter(function (p) { return p === "curved" ? true : sh[p] !== null; });
      q.prop = pick(props);
      q.truth = q.prop === "curved" ? !!sh.curved : !!sh[q.prop];
      q.text = PROPS[q.prop].q;
    } else {
      q.type = "count";
      q.what = pick(whats);
      var real = sh[q.what];
      q.truth = Math.random() < 0.5;
      q.n = q.truth ? real : Math.max(1, real + pick([-2, -1, 1, 2]));
      if (!q.truth && q.n === real) q.n = real + 1;
      q.text = "Does it have " + q.n + " " + vword(q.what) + "?";
    }
    S.quiz = q;
  }
  // The fact that answers the question, e.g. "A hexagonal prism has 8 faces, not 9."
  function quizFact(q) {
    var A = cap(aName(q.shape));
    if (q.type === "name") return q.truth ? "It is " + aName(q.shape) + "." : "It is " + aName(q.shape) + ", not " + aName(q.other) + ".";
    if (q.type === "prop") return (q.truth ? PROPS[q.prop].yes : PROPS[q.prop].no).replace("{A}", A);
    var real = SHAPES[q.shape][q.what];
    return A + " has " + real + " " + vword(q.what) + (q.truth ? "." : ", not " + q.n + ".");
  }
  // Feedback always starts by saying plainly whether the answer was yes or not yes,
  // then gives the fact. A wrong yes never sounds like praise.
  function answerQuiz(yes) {
    var q = S.quiz, right = yes === q.truth, verdict, un = null;
    $("shape-name").textContent = cap(SHAPES[q.shape].name);
    if (right) {
      sound("good");
      un = addPoint();
      verdict = yes ? "Yes, that's right!" : "That's right! The answer is not yes.";
    } else {
      if (!lastTimedOut) sound("gentle");
      verdict = "Good try. The answer is " + (q.truth ? "yes." : "not yes.");
    }
    var text = verdict + " " + quizFact(q) + levelUpText(un);
    if (un) later(function () { sound("level"); showShape(un, true); }, 700);
    say(text, function () { newQuiz(); ask(true); }, 1400, { tone: right ? "right" : "try", verdict: verdict });
  }

  /* ---------- Count it ---------- */
  function newCount() {
    var list = solids(), prev = S.count ? S.count.shape : null;
    if (!list.length) list = ["cube"];
    var shape = pick(list.length > 1 ? list.filter(function (k) { return k !== prev; }) : list);
    var whats = ["faces", "edges", "vertices"].filter(function (w) { return settings[w]; });
    if (!whats.length) whats = ["faces"];
    var what = pick(whats), real = SHAPES[shape][what];
    var opts = [real], tries = 0;
    while (opts.length < 4 && tries++ < 50) {
      var n = real + pick([-3, -2, -1, 1, 2, 3, 4]);
      if (n > 0 && opts.indexOf(n) < 0) opts.push(n);
    }
    if (choiceMode()) opts = [real].concat(shuffle(opts.slice(1)).slice(0, nChoices() - 1));
    opts.sort(function (a, b) { return a - b; });
    S.count = { shape: shape, what: what, options: opts, idx: 0, loops: 0, first: true, id: uid() };
  }
  function answerCount(yes) {
    var c = S.count, real = SHAPES[c.shape][c.what], name = aName(c.shape), w = vword(c.what);
    if (yes) {
      if (c.options[c.idx] === real) {
        sound("good");
        var un = addPoint();
        say("Yes, that's right! " + cap(name) + " has " + real + " " + w + ". Let's count them.", function () {
          countTogether(function () {
            say(real + " " + w + "!" + levelUpText(un), function () { if (un) { sound("level"); showShape(un, true); } later(function () { newCount(); ask(true); }, un ? 2500 : 0); }, 900);
          });
        }, 300, { tone: "right" });
      } else {
        sound("gentle");
        say("Good try. It is not " + c.options[c.idx] + ". Let's count them together.", function () {
          countTogether(function () { say(cap(name) + " has " + real + " " + w + ".", function () { newCount(); ask(true); }, 1200); });
        }, 300, { tone: "try" });
      }
      return;
    }
    c.idx += 1;
    if (c.idx >= c.options.length) {
      c.idx = 0; c.loops += 1;
      if (c.loops >= 2) {
        say("Let's count them together.", function () {
          countTogether(function () { say(cap(name) + " has " + real + " " + w + ".", function () { newCount(); ask(true); }, 1200); });
        }, 300);
        return;
      }
    }
    ask(false);
  }
  // Light up each face / edge / vertex in turn and say the number.
  function countTogether(done) {
    var c = S.count, real = SHAPES[c.shape][c.what];
    view.glass = true;
    view.hl = { kind: c.what, upto: 0 };
    setBig("0");
    var step = function () {
      if (S.screen !== "count") return;
      view.hl.upto += 1;
      setBig(String(view.hl.upto));
      sound("tick");
      speak(String(view.hl.upto));
      if (view.hl.upto >= real) later(done, 900);
      else later(step, real > 10 ? 850 : 1050);
    };
    later(step, 500);
  }

  /* ---------- Build it (coding) ---------- */
  function newBuild() {
    S.build = { sides: 3, kind: null, color: null, spin: false, step: "sides", colorIdx: 0, kindLoops: 0, colorLoops: 0, running: false, runLine: -1, first: true, id: uid() };
  }
  function buildName(b) {
    if (b.kind === "prism") return b.sides === 4 ? "cube" : PRISM[b.sides] + " prism";
    if (b.kind === "pyramid") return (b.sides === 4 ? "square" : PRISM[b.sides]) + " pyramid";
    return POLY[b.sides];
  }
  function buildMesh(b) {
    var key = "b-" + b.sides + "-" + (b.kind || "flat");
    if (!meshCache[key]) {
      var n = b.sides, rot = -Math.PI / 2 + (n % 2 ? 0 : Math.PI / n), m;
      if (b.kind === "prism") m = n === 4 ? box(1, 1, 1) : prism(n, 1.1, 0.8, rot);
      else if (b.kind === "pyramid") m = pyramid(n, 1.2, -0.75, 1.1, rot);
      else m = prism(n, 1.2, 0.04, rot);
      meshCache[key] = finish(m);
    }
    return meshCache[key];
  }
  // The program, one line per yes.
  function programLines(b) {
    var lines = ['<span class="kw">let</span> shape = <span class="fn">polygon</span>(<span class="num">3</span>);  <span class="cm">// triangle</span>'];
    for (var s = 4; s <= b.sides; s++) lines.push('shape.<span class="fn">addSide</span>();  <span class="cm">// ' + s + ' sides</span>');
    if (b.kind === "prism") lines.push('shape.<span class="fn">makeTall</span>();  <span class="cm">// prism</span>');
    if (b.kind === "pyramid") lines.push('shape.<span class="fn">makePoint</span>();  <span class="cm">// pyramid</span>');
    if (b.color) lines.push('shape.<span class="fn">paint</span>(<span class="str">"' + b.color + '"</span>);');
    if (b.spin) lines.push('shape.<span class="fn">spin</span>();');
    return lines;
  }
  function renderCode(b, highlight) {
    var lines = programLines(b);
    el.code.innerHTML = lines.map(function (l, i) {
      return '<li' + (i === highlight ? ' class="is-current"' : '') + '>' + l + '</li>';
    }).join("");
  }
  function colorHex(name) { var c = COLORS.filter(function (x) { return x.name === name; })[0]; return c ? c.hex : "#3fb6a8"; }
  function renderBuild() {
    var b = S.build;
    var color = b.step === "paint" ? COLORS[b.colorIdx].hex : colorHex(b.color);
    setMesh("build", buildMesh(b), color, b.step === "again" || b.step === "run" ? cap(buildName(b)) : "");
    view.spin = b.spin || b.step === "spin" ? true : false;
    view.tilt = b.kind && b.kind !== "flat" ? 0.42 : 0.95;
    if (!view.spin) view.angle = 0.55;
    renderCode(b, b.running ? b.runLine : programLines(b).length - 1);
  }
  function buildQuestion(full) {
    var b = S.build;
    if (b.step === "sides") {
      var lead = b.first ? "Your program starts with a triangle. " : "";
      b.first = false;
      var t = "Add another side?";
      return { text: t, say: (full && b.sides === 3 ? "Your program starts with a triangle. " : lead) + t, big: b.sides + " sides" };
    }
    if (b.step === "kind") return { text: "Make it tall, like a prism?" };
    if (b.step === "kind2") return { text: "Make it pointy, like a pyramid?" };
    if (b.step === "paint") {
      var c = COLORS[b.colorIdx];
      return { text: "Paint it " + c.name + "?", bigHtml: '<span class="swatch" style="background:' + c.hex + '"></span>' };
    }
    if (b.step === "spin") return { text: "Make it spin?" };
    if (b.step === "run") return { text: "Run your program?" };
    if (b.step === "again") return { text: "Build another shape?" };
    return { text: "" };
  }
  function answerBuild(yes) {
    var b = S.build;
    if (b.step === "sides") {
      if (yes) {
        b.sides += 1;
        sound("tick");
        if (b.sides >= 8) { b.step = "kind"; say("8 sides. That's the most!", function () { ask(true); }, 300); return; }
        renderBuild();
        ask(false);
        return;
      }
      b.step = "kind";
      say("Okay. " + cap(POLY[b.sides]) + ".", function () { ask(true); }, 200);
      return;
    }
    if (b.step === "kind") {
      if (yes) { b.kind = "prism"; b.step = "paint"; sound("tick"); renderBuild(); say("It's tall now!", function () { ask(true); }, 300); return; }
      b.step = "kind2"; ask(true); return;
    }
    if (b.step === "kind2") {
      if (yes) { b.kind = "pyramid"; b.step = "paint"; sound("tick"); renderBuild(); say("It has a point now!", function () { ask(true); }, 300); return; }
      b.kindLoops += 1;
      if (b.kindLoops >= 2) { b.kind = "flat"; b.step = "paint"; say("It can stay flat.", function () { ask(true); }, 300); return; }
      b.step = "kind"; ask(true); return;
    }
    if (b.step === "paint") {
      if (yes) { b.color = COLORS[b.colorIdx].name; b.step = "spin"; sound("tick"); ask(true); return; }
      b.colorIdx += 1;
      if (b.colorIdx >= COLORS.length) {
        b.colorIdx = 0; b.colorLoops += 1;
        if (b.colorLoops >= 2) { b.step = "spin"; ask(true); return; }
      }
      ask(false);
      return;
    }
    if (b.step === "spin") {
      if (yes) { b.spin = true; sound("tick"); }
      b.step = "run"; ask(true); return;
    }
    if (b.step === "run") {
      if (yes) { runProgram(); return; }
      finishBuild(); return;
    }
    if (b.step === "again") {
      if (yes) { newBuild(); ask(true); return; }
      startMode("menu");
    }
  }
  // Step through the program one line at a time, changing the shape as each line runs.
  function runProgram() {
    var b = S.build, lines = programLines(b), i = 0;
    var target = JSON.parse(JSON.stringify(b));
    var temp = { sides: 3, kind: null, color: null, spin: false };
    b.running = true;
    setQuestion("Running your program…");
    setFeedback("");
    var words = [];
    var step = function () {
      if (S.screen !== "build" || !S.build.running) return;
      if (i === 0) { words.push("Start with a triangle."); }
      else if (temp.sides < target.sides) { temp.sides += 1; words.push("Add a side."); }
      else if (target.kind && target.kind !== "flat" && temp.kind !== target.kind) { temp.kind = target.kind; words.push(target.kind === "prism" ? "Make it tall." : "Make a point."); }
      else if (target.color && !temp.color) { temp.color = target.color; words.push("Paint it " + target.color + "."); }
      else if (target.spin && !temp.spin) { temp.spin = true; words.push("Spin!"); }
      b.runLine = i;
      setMesh("build", buildMesh(temp), colorHex(temp.color), "");
      view.tilt = temp.kind ? 0.42 : 0.95;
      view.spin = temp.spin;
      renderCode(target, i);
      sound("tick");
      speak(words[words.length - 1]);
      i += 1;
      if (i < lines.length) later(step, 1300);
      else later(function () { b.running = false; finishBuild(); }, 1300);
    };
    step();
  }
  function finishBuild() {
    var b = S.build, name = buildName(b), text;
    b.step = "again";
    renderBuild();
    var un = addPoint();
    sound("good");
    var col = b.color ? b.color + " " : "";
    if (b.kind === "prism") text = "You made a " + col + name + "! It has " + (b.sides + 2) + " faces, " + (3 * b.sides) + " edges and " + (2 * b.sides) + " " + settings.vword + ".";
    else if (b.kind === "pyramid") text = "You made a " + col + name + "! It has " + (b.sides + 1) + " faces, " + (2 * b.sides) + " edges and " + (b.sides + 1) + " " + settings.vword + ".";
    else text = "You made a " + col + name + "! It is flat, with " + b.sides + " sides.";
    if (b.kind === "prism" && b.sides === 4) text = text.replace("a " + col + "cube", "a " + col + "cube. A cube is a square prism");
    say(text + levelUpText(un), function () { ask(true); }, 1200);
  }

  /* ---------- Explore: turn, tip, zoom and learn about one shape ---------- */
  // Info cards, pitched at secondary school. f = shown big, say = how it is read aloud.
  var INFO = {
    cube: [
      { h: "Volume", f: "V = s³", say: "Volume equals s cubed: side times side times side." },
      { h: "Surface area", f: "A = 6s²", say: "Surface area equals 6 s squared, because there are 6 square faces." },
      { h: "In real life", f: "Dice, sugar cubes, ice cubes", say: "Dice, sugar cubes and ice cubes are cubes." },
      { h: "Fun fact", f: "A Platonic solid", say: "The cube is one of only 5 Platonic solids: every face is the same regular shape, and the same number of faces meet at every corner." }
    ],
    sphere: [
      { h: "Volume", f: "V = ⁴⁄₃ π r³", say: "Volume equals four thirds pi r cubed." },
      { h: "Surface area", f: "A = 4 π r²", say: "Surface area equals 4 pi r squared." },
      { h: "In real life", f: "Balls, planets, bubbles", say: "Balls, planets and bubbles are spheres." },
      { h: "Fun fact", f: "Least surface for its volume", say: "A sphere holds the most volume for the least surface area. That's why bubbles and water drops pull into spheres." }
    ],
    cylinder: [
      { h: "Volume", f: "V = π r² h", say: "Volume equals pi r squared times h: the area of the circle times the height." },
      { h: "Surface area", f: "A = 2πr² + 2πrh", say: "Surface area equals 2 pi r squared for the two circles, plus 2 pi r h for the curved side." },
      { h: "In real life", f: "Cans, pipes, batteries", say: "Cans, pipes and batteries are cylinders." },
      { h: "Fun fact", f: "The side unrolls to a rectangle", say: "If you unroll the curved side of a cylinder, it becomes a rectangle 2 pi r wide." }
    ],
    cone: [
      { h: "Volume", f: "V = ⅓ π r² h", say: "Volume equals one third pi r squared h." },
      { h: "Surface area", f: "A = πr² + πrl", say: "Surface area equals pi r squared for the base, plus pi r l for the curved side, where l is the slant height." },
      { h: "In real life", f: "Ice cream cones, traffic cones", say: "Ice cream cones and traffic cones are cones." },
      { h: "Fun fact", f: "⅓ of a cylinder", say: "A cone holds exactly one third as much as a cylinder with the same base and height." }
    ],
    sqPyramid: [
      { h: "Volume", f: "V = ⅓ b² h", say: "Volume equals one third times b squared times h, where b is the base side." },
      { h: "Surface area", f: "A = b² + 2bl", say: "Surface area equals b squared for the base, plus 2 b l for the 4 triangles, where l is the slant height." },
      { h: "In real life", f: "The pyramids of Giza", say: "The great pyramids of Giza in Egypt are square pyramids." },
      { h: "Fun fact", f: "Tallest for 3,800 years", say: "The Great Pyramid was the tallest human-made structure in the world for about 3,800 years." }
    ],
    triPrism: [
      { h: "Volume", f: "V = ½ b h × l", say: "Volume equals the triangle's area, one half b h, times the length l." },
      { h: "Surface area", f: "2 triangles + 3 rectangles", say: "Surface area is the 2 triangle ends plus the 3 rectangle sides added together." },
      { h: "In real life", f: "Tents, roofs, glass prisms", say: "Tents, roofs and glass prisms are triangular prisms." },
      { h: "Fun fact", f: "It splits light", say: "A glass triangular prism splits white light into a rainbow." }
    ],
    cuboid: [
      { h: "Volume", f: "V = l × w × h", say: "Volume equals length times width times height." },
      { h: "Surface area", f: "A = 2(lw + lh + wh)", say: "Surface area equals 2 times, l w plus l h plus w h." },
      { h: "In real life", f: "Books, bricks, boxes", say: "Books, bricks and cereal boxes are rectangular prisms." },
      { h: "Fun fact", f: "Also called a cuboid", say: "A rectangular prism is also called a cuboid. A cube is a special cuboid where every side is the same." }
    ],
    triPyramid: [
      { h: "Volume", f: "V = ⅓ × base area × h", say: "Volume equals one third times the base area times the height." },
      { h: "Regular one", f: "V = a³ ⁄ (6√2)", say: "If every edge is length a, the volume is a cubed over 6 root 2." },
      { h: "In real life", f: "4-sided dice", say: "4-sided dice are triangular pyramids. It is also called a tetrahedron." },
      { h: "Fun fact", f: "Fewest faces possible", say: "With 4 faces, it has the fewest faces any shape with flat faces can have." }
    ],
    hexPrism: [
      { h: "Volume", f: "V = (3√3 ⁄ 2) a² h", say: "Volume equals 3 root 3 over 2, times a squared, times h." },
      { h: "Surface area", f: "2 hexagons + 6 rectangles", say: "Surface area is 2 hexagon ends plus 6 rectangle sides." },
      { h: "In real life", f: "Pencils, nuts, honeycomb", say: "Pencils, nuts for bolts and honeycomb cells are hexagonal prisms." },
      { h: "Fun fact", f: "Bees' favourite", say: "Bees build hexagonal cells because hexagons tile with no gaps and use the least wax." }
    ],
    pentPrism: [
      { h: "Volume", f: "V = base area × h", say: "Volume equals the pentagon's area times the height. Every prism works this way." },
      { h: "Pentagon area", f: "≈ 1.72 a²", say: "A regular pentagon with side a has an area of about 1.72 a squared." },
      { h: "In real life", f: "Some buildings and boxes", say: "Some buildings, gift boxes and drawing pencils are pentagonal prisms." },
      { h: "Fun fact", f: "Any polygon makes a prism", say: "Any flat polygon pulled straight up makes a prism. Try it in Code lab." }
    ],
    octahedron: [
      { h: "Volume", f: "V = (√2 ⁄ 3) a³", say: "Volume equals root 2 over 3 times a cubed." },
      { h: "Surface area", f: "A = 2√3 a²", say: "Surface area equals 2 root 3 a squared, for its 8 triangles." },
      { h: "In real life", f: "8-sided dice, diamond crystals", say: "8-sided dice are octahedra, and natural diamond crystals often grow in this shape." },
      { h: "Fun fact", f: "Two pyramids glued together", say: "An octahedron is two square pyramids glued base to base. It is a Platonic solid." }
    ]
  };
  function infoCards(key) {
    var s = SHAPES[key], vw = settings.vword, first;
    if (s.curved) {
      var parts = { sphere: "1 curved surface, no edges, no " + vw, cylinder: "2 flat circles + 1 curved surface", cone: "1 flat circle + 1 curved surface + 1 point" }[key];
      first = { h: "Faces", f: parts, say: cap(aName(key)) + " has " + parts.replace("+", "and") + ". Euler's formula is only for shapes with flat faces, so it doesn't work here." };
    } else {
      first = { h: "Faces, edges, " + vw, f: "F = " + s.faces + " · E = " + s.edges + " · V = " + s.vertices,
        say: cap(aName(key)) + " has " + s.faces + " faces, " + s.edges + " edges and " + s.vertices + " " + vw + ".",
        sub: "Euler: V − E + F = " + s.vertices + " − " + s.edges + " + " + s.faces + " = 2" };
      first.say += " Euler's formula: V minus E plus F equals " + s.vertices + " minus " + s.edges + " plus " + s.faces + ", which is 2. It works for every shape with flat faces.";
    }
    return [first].concat(INFO[key] || []);
  }
  var ACTIONS = ["info", "left", "right", "up", "down", "zin", "zout", "see", "next"];
  function exploreQuestion(full) {
    var x = S.explore, key = x.list[x.idx];
    if (!x.inspect) return { text: "Look at " + aName(key) + "?" };
    var a = ACTIONS[x.action];
    var q = {
      info: x.info < 0 ? "Tell me about it?" : "Tell me more?",
      left: "Turn it left?", right: "Turn it right?", up: "Tip it up?", down: "Tip it down?",
      zin: "Zoom in?", zout: "Zoom out?", see: x.see ? "Make it solid again?" : "See through it?",
      next: "Look at a different shape?"
    }[a];
    return { text: q, say: (full && x.action === 0 && x.info < 0 ? "Here is " + aName(key) + ". " : "") + q };
  }
  function renderExplore() {
    var x = S.explore, key = x.list[x.idx];
    showShape(key, true);
    if (!x.inspect) return;
    view.spin = false;
    view.glass = !!x.see && !SHAPES[key].curved;
    view.target = { angle: x.yaw, tilt: x.pitch, zoom: x.zoom };
    var box = $("info");
    if (x.info >= 0) {
      var cards = infoCards(key), c = cards[x.info % cards.length];
      box.hidden = false;
      box.innerHTML = '<p class="info-h"></p><p class="info-f"></p>' + '<p class="info-sub"></p>' + '<p class="info-n"></p>';
      box.querySelector(".info-h").textContent = c.h;
      box.querySelector(".info-f").textContent = c.f;
      box.querySelector(".info-sub").textContent = c.sub || c.say;
      box.querySelector(".info-n").textContent = "Card " + (x.info % cards.length + 1) + " of " + cards.length;
    }
  }
  function answerExplore(yes) {
    var x = S.explore, key = x.list[x.idx];
    if (!x.inspect) {
      if (!yes) { x.list = unlocked(); x.idx = (x.idx + 1) % x.list.length; ask(false); return; }
      exploreOpen();
      return;
    }
    if (!yes) { x.action = (x.action + 1) % ACTIONS.length; ask(false); return; }
    exploreAction(ACTIONS[x.action]);
  }
  function exploreOpen() {
    var x = S.explore;
    x.inspect = true; x.action = 0; x.info = -1; x.see = false;
    x.yaw = view.angle; x.pitch = 0.42; x.zoom = 1;
    sound("good");
    ask(true);
  }
  function exploreAction(a) {
    var x = S.explore, key = x.list[x.idx];
    sound("tick");
    if (a === "info") {
      x.info += 1;
      var cards = infoCards(key), c = cards[x.info % cards.length];
      renderExplore();
      say(c.say, function () { ask(false); }, 600);
      return;
    }
    if (a === "left") x.yaw -= Math.PI / 4;
    else if (a === "right") x.yaw += Math.PI / 4;
    else if (a === "up") x.pitch = Math.min(1.45, x.pitch + 0.35);
    else if (a === "down") x.pitch = Math.max(-1.45, x.pitch - 0.35);
    else if (a === "zin") x.zoom = Math.min(2.2, x.zoom * 1.25);
    else if (a === "zout") x.zoom = Math.max(0.5, x.zoom / 1.25);
    else if (a === "see") x.see = !x.see;
    else if (a === "next") {
      x.inspect = false; x.list = unlocked(); x.idx = (x.idx + 1) % x.list.length;
      x.page = Math.floor(x.idx / PAGE);
      ask(true); return;
    }
    ask(false);
  }

  /* ---------- Scanning choices: every game lights up its choices one at a time ---------- */
  // The lit choice is asked like a yes / not yes question: a long blink, a switch press, Pick this or
  // a tap picks it; Next (or no answer before the scan time ends) lights the next one. After the
  // last choice it goes back to the first. Questions with a right answer end with "I'm not sure".
  // Each game gives a spec: { key, text, intro, items: [{ label, say, shape | mesh+color | swatch |
  // num | icon | emoji, notSure }], subject, start, onHi(i), pick(i, item) }.
  var curSpec = null;
  function choiceMode() { return settings.style !== "yesno"; }
  function notSure() { return { label: "I'm not sure", icon: "?", notSure: true, say: "I'm not sure" }; }
  function choiceSpec() {
    if (S.screen === "pick") return pickSpec();
    if (!choiceMode()) return null;
    if (S.screen === "quiz") return quizSpec();
    if (S.screen === "count") return countSpec();
    if (S.screen === "build") return buildSpec();
    if (S.screen === "explore") return exploreSpec();
    if (S.screen === "code") return lab.choiceSpec();
    return null;
  }
  function syncChoices() {
    curSpec = choiceSpec();
    if (curSpec && !curSpec.items.length) curSpec = null;
    if (!curSpec) return;
    if (!S.ch || S.ch.key !== curSpec.key) {
      var st = Math.max(0, Math.min(curSpec.items.length - 1, curSpec.start || 0));
      S.ch = { key: curSpec.key, hi: st, prevHi: st, first: true };
    }
    if (S.ch.hi >= curSpec.items.length) S.ch.hi = 0;
    if (curSpec.onHi) curSpec.onHi(S.ch.hi);
  }
  function choiceQuestion(full) {
    var it = curSpec.items[S.ch.hi];
    var lead = full || S.ch.first ? (curSpec.intro ? curSpec.intro + " " : "") + curSpec.text + " " : "";
    S.ch.first = false;
    var q = { text: curSpec.text, say: lead + (settings.sayChoices || lead ? (it.say || it.label) + "?" : ""), quiet: !settings.sayChoices && !lead };
    if (curSpec.bigHtml) q.bigHtml = curSpec.bigHtml; else if (curSpec.big !== undefined) q.big = curSpec.big;
    return q;
  }
  function answerChoice(yes) {
    var n = curSpec.items.length;
    if (!yes) { S.ch.prevHi = S.ch.hi; S.ch.hi = (S.ch.hi + 1) % n; ask(false); return; }
    markChoices();
    var i = S.ch.hi;
    curSpec.pick(i, curSpec.items[i]);
  }
  // Show which choice was right (and which was picked, if it was wrong).
  function showMarks(right, got) {
    var els = choiceEls();
    els.forEach(function (b) { b.classList.remove("is-lit"); });
    if (els[right]) els[right].classList.add("is-right");
    if (got >= 0 && got !== right && els[got]) els[got].classList.add("is-wrong");
  }

  /* Tiles: each choice is a button with its own little picture. */
  var tiles = [], tilesFor = "";
  function renderChoices() {
    var box = $("choices"), spec = curSpec;
    var strip = !!spec && S.screen !== "pick";
    $("stage").classList.toggle("is-pick", S.screen === "pick");
    $("stage").classList.toggle("has-strip", strip);
    box.hidden = !spec;
    box.classList.toggle("is-strip", strip);
    if (!spec) { if (tilesFor) { box.innerHTML = ""; tiles = []; tilesFor = ""; } return; }
    var sig = spec.key + "|" + spec.items.map(function (it) { return it.label + (it.color || "") + (it.swatch || ""); }).join("|");
    if (tilesFor !== sig) {
      tilesFor = sig; tiles = [];
      box.innerHTML = "";
      var items = (spec.subject ? [spec.subject] : []).concat(spec.items);
      items.forEach(function (it, i) {
        var isSubject = spec.subject && i === 0, idx = spec.subject ? i - 1 : i;
        var b = document.createElement(isSubject ? "div" : "button");
        b.className = "choice" + (isSubject ? " subject" : "") + (it.notSure ? " not-sure" : "");
        if (!isSubject) {
          b.type = "button";
          b.addEventListener("click", function (e) {
            if (!curSpec || S.phase !== "ask" || held) return;
            S.ch.hi = idx; S.ch.prevHi = idx; markChoices(); askedAt = 0;
            press(true);
            if (e.detail > 0) b.blur();
          });
        }
        var pic = document.createElement("div"); pic.className = "choice-pic";
        var mesh = it.mesh || (it.shape ? meshFor(it.shape) : null);
        var textOnly = false;
        if (mesh) {
          var cv = document.createElement("canvas"); pic.appendChild(cv);
          tiles.push({ canvas: cv, ctx: cv.getContext("2d"), mesh: mesh, color: it.color || (it.shape ? SHAPES[it.shape].color : "#3fb6a8"),
            still: it.shape ? SHAPES[it.shape].still || 0.6 : 0.6, tilt: it.tilt === undefined ? 0.42 : it.tilt, spinOff: i * 0.9 });
        } else if (it.swatch) { var sw = document.createElement("span"); sw.className = "choice-swatch"; sw.style.background = it.swatch; pic.appendChild(sw); }
        else if (it.emoji) { pic.textContent = it.emoji; pic.classList.add("emoji"); }
        else if (it.icon) { pic.textContent = it.icon; pic.classList.add("icon"); }
        else if (it.num !== undefined) { pic.textContent = it.num; pic.classList.add("num"); }
        else textOnly = true;
        var lab2 = document.createElement("span"); lab2.className = "choice-label";
        lab2.textContent = it.num !== undefined && !isSubject && String(it.num) === it.label ? "" : it.label || "";
        if (textOnly) { b.classList.add("text-only"); pic.hidden = true; }
        if (!lab2.textContent) lab2.hidden = true;
        b.appendChild(pic); b.appendChild(lab2);
        if (!isSubject) b.setAttribute("aria-label", it.label);
        box.appendChild(b);
      });
      layoutChoices();
    }
    markChoices();
  }
  function layoutChoices() {
    var box = $("choices"), n = box.children.length, tall = innerHeight * 5 > innerWidth * 4, cols;
    if (S.screen === "pick") cols = tall ? Math.min(n, 2) : n <= 4 ? n : Math.ceil(n / 2);
    else if (tall) cols = n <= 3 ? n : n === 4 ? 2 : n <= 9 ? 3 : 4;
    else cols = n <= 6 ? n : Math.ceil(n / 2);
    box.style.setProperty("--n", String(cols));
    box.style.setProperty("--rows", String(Math.ceil(n / cols)));
  }
  function markChoices() {
    var k = 0, hi = S.ch ? S.ch.hi : -1;
    Array.prototype.forEach.call($("choices").children, function (b) {
      if (b.classList.contains("subject")) return;
      var on = k === hi;
      b.classList.toggle("is-lit", on && S.phase === "ask" && !held);
      b.setAttribute("aria-current", on ? "true" : "false");
      k++;
    });
  }
  function choiceEls() { return Array.prototype.filter.call($("choices").children, function (b) { return !b.classList.contains("subject"); }); }
  // A long blink belongs to the choice that was lit when the eyes closed.
  function blinkPickAdjust(heldFor) {
    if (!curSpec || !heldFor || !S.ch) return;
    var closedAt = Date.now() - heldFor * 1000;
    if (closedAt < askedAt + 350 && S.ch.prevHi !== S.ch.hi) { S.ch.hi = S.ch.prevHi; markChoices(); }
  }
  // Same look as the big shape, drawn small in each choice.
  function drawTiles(t) {
    if (!tiles.length || $("choices").hidden) return;
    var hc = root.classList.contains("hc"), speed = [0, 0.28, 0.6][settings.spin] || 0;
    tiles.forEach(function (tl) {
      var r = tl.canvas.getBoundingClientRect(), w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
      if (tl.canvas.width !== w || tl.canvas.height !== h) { tl.canvas.width = w; tl.canvas.height = h; }
      tl.ctx.clearRect(0, 0, w, h);
      drawSolid(tl.ctx, w, h, tl.mesh, tl.color, tl.still + (speed ? t / 1000 * speed + tl.spinOff : 0), tl.tilt, hc);
    });
  }
  // Every question with a right answer is judged the same way.
  // fact: the sentence that gives the answer, e.g. "A cube has 6 faces."
  function judge(i, item, target, fact, next) {
    var right = i === target, un = null, verdict;
    showMarks(target, item.notSure ? -1 : i);
    if (right) { sound("good"); un = addPoint(); verdict = "Yes, that's right!"; }
    else if (item.notSure) verdict = "That's okay.";
    else { if (!lastTimedOut) sound("gentle"); verdict = "Good try."; }
    if (un) later(function () { sound("level"); }, 700);
    say(verdict + " " + fact + levelUpText(un), next, right ? 700 : 1300, { tone: right ? "right" : "try", verdict: verdict });
  }

  /* ---------- Pick the shape: picture choices ---------- */
  var OBJECTS = [
    { e: "🥫", name: "a can", shape: "cylinder" }, { e: "🥁", name: "a drum", shape: "cylinder" },
    { e: "⚽", name: "a ball", shape: "sphere" }, { e: "🍊", name: "an orange", shape: "sphere" },
    { e: "🎲", name: "a dice", shape: "cube" }, { e: "🧊", name: "an ice cube", shape: "cube" },
    { e: "🍦", name: "an ice cream cone", shape: "cone" }, { e: "⛺", name: "a tent", shape: "triPrism" },
    { e: "🧀", name: "a wedge of cheese", shape: "triPrism" }, { e: "📕", name: "a book", shape: "cuboid" },
    { e: "🧱", name: "a brick", shape: "cuboid" }
  ];
  var PICK_PROPS = [
    { p: "rolls", want: true, q: "Which one can roll?" },
    { p: "rolls", want: false, q: "Which one can't roll?" },
    { p: "point", want: true, q: "Which one comes to a point?" },
    { p: "curved", want: true, q: "Which one has a curved surface?" },
    { p: "curved", want: false, q: "Which one has only flat faces?" },
    { p: "tri", want: true, q: "Which one has triangle faces?" },
    { p: "square", want: true, q: "Which one has a square face?" }
  ];
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function propOf(k, p) { var s = SHAPES[k]; return p === "curved" ? !!s.curved : s[p]; }
  function makeShapeChoices(target, others, n) {
    var list = shuffle([target].concat(shuffle(others).slice(0, n - 1)));
    return { choices: list.map(function (k) { return { shape: k, label: cap(SHAPES[k].name) }; }), target: list.indexOf(target) };
  }
  function newPick() {
    var list = unlocked(), n = Math.max(2, Math.min(4, settings.choices)), prev = S.pick ? S.pick.q.key : "";
    var whats = ["faces", "edges", "vertices"].filter(function (w) { return settings[w]; });
    var types = shuffle(["name", "name", "prop", "prop", "count", "number", "object", "object"]);
    for (var tries = 0; tries < 40; tries++) {
      var type = types[tries % types.length], q = null, c;
      if (type === "name") {
        var t = pick(list);
        c = makeShapeChoices(t, list.filter(function (k) { return k !== t; }), n);
        q = { text: "Which one is the " + SHAPES[t].name + "?", key: "name-" + t };
      } else if (type === "prop") {
        var pp = pick(PICK_PROPS);
        var yes = list.filter(function (k) { return propOf(k, pp.p) === pp.want; });
        var no = list.filter(function (k) { var v = propOf(k, pp.p); return v !== null && v !== pp.want; });
        if (!yes.length || !no.length) continue;
        c = makeShapeChoices(pick(yes), no, n);
        q = { text: pp.q, key: "prop-" + pp.p + pp.want };
      } else if (type === "count" && whats.length) {
        var solidList = list.filter(function (k) { return !SHAPES[k].curved; });
        var what = pick(whats), tk = pick(solidList.length ? solidList : ["cube"]);
        var others = solidList.filter(function (k) { return SHAPES[k][what] !== SHAPES[tk][what]; });
        if (!others.length) continue;
        c = makeShapeChoices(tk, others, n);
        q = { text: "Which one has " + SHAPES[tk][what] + " " + vword(what) + "?", key: "count-" + what + SHAPES[tk][what] };
      } else if (type === "number" && whats.length) {
        var sl = list.filter(function (k) { return !SHAPES[k].curved; });
        var sk = pick(sl.length ? sl : ["cube"]), w2 = pick(whats), real = SHAPES[sk][w2], nums = [real], g = 0;
        while (nums.length < n && g++ < 50) { var x = real + pick([-3, -2, -1, 1, 2, 3, 4]); if (x > 0 && nums.indexOf(x) < 0) nums.push(x); }
        nums.sort(function (a, b) { return a - b; });
        c = { choices: nums.map(function (v) { return { num: v, label: String(v) }; }), target: nums.indexOf(real) };
        q = { text: "How many " + vword(w2) + " does this " + SHAPES[sk].name + " have?", key: "number-" + sk + w2, subject: { shape: sk }, what: w2 };
      } else if (type === "object") {
        var objs = OBJECTS.filter(function (o) { return list.indexOf(o.shape) >= 0; });
        if (!objs.length) continue;
        var ob = pick(objs);
        c = makeShapeChoices(ob.shape, list.filter(function (k) { return k !== ob.shape; }), n);
        q = { text: "Which shape is " + ob.name + "?", key: "object-" + ob.e, subject: { emoji: ob.e, label: cap(ob.name.replace(/^an? /, "")) } };
      }
      if (!q || (q.key === prev && tries < 20) || c.choices.length < 2) continue;
      q.choices = c.choices; q.target = c.target;
      S.pick = { q: q, id: uid() };
      return;
    }
    var t2 = list[0];
    c = makeShapeChoices(t2, list.slice(1), n);
    S.pick = { q: { text: "Which one is the " + SHAPES[t2].name + "?", key: "name", choices: c.choices, target: c.target }, id: uid() };
  }
  function pickSpec() {
    var p = S.pick;
    return {
      key: "pick:" + p.id, text: p.q.text, subject: p.q.subject, items: p.q.choices.concat([notSure()]),
      pick: function (i, it) {
        var t = p.q.choices[p.q.target];
        var name = function (c) { return c.shape ? "the " + SHAPES[c.shape].name : c.label + " " + vword(p.q.what); };
        var fact = i === p.q.target ? cap(name(t)) + "." : (it.notSure ? "" : "That's " + name(it) + ". ") + "The answer is " + name(t) + ".";
        judge(i, it, p.q.target, fact, function () { newPick(); ask(true); });
      }
    };
  }

  /* ---------- Choices for Shape quiz, Count it, Build it and Explore ---------- */
  function nChoices() { return Math.max(2, Math.min(4, settings.choices)); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function numChoices(real, n) {
    var nums = [real], g = 0;
    while (nums.length < n && g++ < 50) { var x = real + pick([-3, -2, -1, 1, 2, 3, 4]); if (x > 0 && nums.indexOf(x) < 0) nums.push(x); }
    return nums.sort(function (a, b) { return a - b; });
  }
  var STATEMENTS = {
    curved: ["It has a curved surface", "All its faces are flat"], rolls: ["It can roll", "It can't roll"],
    point: ["It comes to a point", "It has no point"], tri: ["It has triangle faces", "It has no triangle faces"],
    square: ["It has a square face", "It has no square faces"]
  };
  // Shape quiz as choices: the shape is shown big, the answers light up underneath.
  function newQuizChoices(shape) {
    var list = unlocked(), sh = SHAPES[shape], n = nChoices(), A = cap(aName(shape)), r = Math.random();
    var whats = ["faces", "edges", "vertices"].filter(function (w) { return settings[w]; });
    var q = { shape: shape, c: true, id: uid() };
    if (r < 0.35 && list.length >= 2) {
      var names = shuffle([shape].concat(shuffle(list.filter(function (k) { return k !== shape; })).slice(0, n - 1)));
      q.text = "What is this shape?";
      q.items = names.map(function (k) { return { label: cap(SHAPES[k].name) }; });
      q.target = names.indexOf(shape);
      q.fact = "It is " + aName(shape) + ".";
    } else if (r < 0.7 && !sh.curved && whats.length) {
      var what = pick(whats), real = sh[what], nums = numChoices(real, n);
      q.text = "How many " + vword(what) + " does it have?";
      q.items = nums.map(function (v) { return { num: v, label: String(v) }; });
      q.target = nums.indexOf(real);
      q.fact = A + " has " + real + " " + vword(what) + ".";
    } else {
      var avail = Object.keys(STATEMENTS).filter(function (p) { var v = propOf(shape, p); return v !== null && v !== undefined; });
      var tp = pick(avail), others = shuffle(avail.filter(function (p) { return p !== tp; })).slice(0, n - 1);
      var ps = shuffle([tp].concat(others));
      q.text = "Which one is true about it?";
      q.items = ps.map(function (p) { var v = !!propOf(shape, p); return { label: STATEMENTS[p][(p === tp) === v ? 0 : 1] }; });
      q.target = ps.indexOf(tp);
      q.fact = (propOf(shape, tp) ? PROPS[tp].yes : PROPS[tp].no).replace("{A}", A);
    }
    return q;
  }
  function quizSpec() {
    var q = S.quiz;
    if (!q.c) return null;
    return {
      key: "quiz:" + q.id, text: q.text, items: q.items.concat([notSure()]),
      pick: function (i, it) {
        $("shape-name").textContent = cap(SHAPES[q.shape].name);
        judge(i, it, q.target, q.fact, function () { newQuiz(); ask(true); });
      }
    };
  }
  function countSpec() {
    var c = S.count, real = SHAPES[c.shape][c.what], target = c.options.indexOf(real);
    return {
      key: "count:" + c.id, text: "How many " + vword(c.what) + " does " + aName(c.shape) + " have?",
      items: c.options.map(function (v) { return { num: v, label: String(v) }; }).concat([notSure()]),
      pick: function (i, it) {
        showMarks(target, it.notSure ? -1 : i);
        if (!it.notSure) { c.idx = i; answerCount(true); return; }
        var name = aName(c.shape), w = vword(c.what);
        say("That's okay. Let's count them together.", function () {
          countTogether(function () { say(cap(name) + " has " + real + " " + w + ".", function () { newCount(); ask(true); }, 1200); });
        }, 300, { tone: "try", verdict: "That's okay." });
      }
    };
  }
  var KINDS = [
    { kind: "prism", label: "Tall: a prism", said: "It's tall now!" },
    { kind: "pyramid", label: "Pointy: a pyramid", said: "It has a point now!" },
    { kind: "flat", label: "Stay flat", said: "It can stay flat." }
  ];
  function buildSpec() {
    var b = S.build, key = "build:" + (b.id || "") + ":";
    if (b.running) return null;
    var flatTilt = b.kind && b.kind !== "flat" ? 0.42 : 0.95, col = colorHex(b.color);
    if (b.step === "sides") {
      var sides = [3, 4, 5, 6, 7, 8];
      return {
        key: key + "sides", text: "How many sides?", intro: "Your program starts with a triangle.", start: b.sides - 3,
        items: sides.map(function (n) { return { label: n + " · " + POLY[n], say: n + " sides", mesh: buildMesh({ sides: n, kind: null }), color: col, tilt: 0.95 }; }),
        onHi: function (i) { b.sides = sides[i]; },
        pick: function (i) { b.sides = sides[i]; b.step = "kind"; sound("tick"); say("Okay. " + cap(POLY[b.sides]) + ".", function () { ask(true); }, 200); }
      };
    }
    if (b.step === "kind" || b.step === "kind2") {
      return {
        key: key + "kind", text: "Tall, pointy or flat?",
        items: KINDS.map(function (k) { return { label: k.label, mesh: buildMesh({ sides: b.sides, kind: k.kind }), color: col, tilt: k.kind === "flat" ? 0.95 : 0.42 }; }),
        onHi: function (i) { b.kind = KINDS[i].kind; },
        pick: function (i) { b.kind = KINDS[i].kind; b.step = "paint"; sound("tick"); renderBuild(); say(KINDS[i].said, function () { ask(true); }, 300); }
      };
    }
    if (b.step === "paint") {
      return {
        key: key + "paint", text: "Pick a colour.",
        items: COLORS.map(function (c) { return { label: cap(c.name), mesh: buildMesh(b), color: c.hex, tilt: flatTilt }; }),
        onHi: function (i) { b.colorIdx = i; },
        pick: function (i) { b.colorIdx = i; b.color = COLORS[i].name; b.step = "spin"; sound("tick"); ask(true); }
      };
    }
    if (b.step === "spin") {
      return {
        key: key + "spin", text: "Spin or still?",
        items: [{ label: "Spin it", icon: "⟳" }, { label: "Keep it still", icon: "■" }],
        onHi: function (i) { b.spin = i === 0; },
        pick: function (i) { b.spin = i === 0; if (b.spin) sound("tick"); b.step = "run"; ask(true); }
      };
    }
    if (b.step === "run") {
      return {
        key: key + "run", text: "Your program is ready.",
        items: [{ label: "Run it line by line", icon: "▶" }, { label: "Show the shape now", icon: "⏭" }],
        pick: function (i) { if (i === 0) runProgram(); else finishBuild(); }
      };
    }
    if (b.step === "again") {
      return {
        key: key + "again", text: "What next?",
        items: [{ label: "Build another shape", icon: "+" }, { label: "Back to games", icon: "⌂" }],
        pick: function (i) { if (i === 0) { newBuild(); ask(true); } else startMode("menu"); }
      };
    }
    return null;
  }
  var ACTION_TILES = {
    info: { label: "Tell me about it", icon: "i" }, left: { label: "Turn left", icon: "↶" }, right: { label: "Turn right", icon: "↷" },
    up: { label: "Tip up", icon: "↑" }, down: { label: "Tip down", icon: "↓" }, zin: { label: "Zoom in", icon: "+" },
    zout: { label: "Zoom out", icon: "−" }, see: { label: "See through it", icon: "◐" }, next: { label: "Different shape", icon: "⇄" }
  };
  var PAGE = 4;
  function exploreSpec() {
    var x = S.explore, key = x.list[x.idx];
    if (!x.inspect) {
      var all = x.list, paged = all.length > PAGE + 1, page = paged ? (x.page || 0) : 0;
      var slice = paged ? all.slice(page * PAGE, page * PAGE + PAGE) : all;
      var items = slice.map(function (k) { return { shape: k, label: cap(SHAPES[k].name) }; });
      if (paged) items.push({ label: "More shapes", icon: "…", more: true });
      return {
        key: "explore:list:" + page + ":" + all.length, text: "Which shape do you want to look at?", items: items,
        onHi: function (i) { if (!items[i].more) x.idx = (paged ? page * PAGE : 0) + i; },
        pick: function (i, it) {
          if (it.more) { x.page = (page + 1) % Math.ceil(all.length / PAGE); ask(true); return; }
          x.idx = (paged ? page * PAGE : 0) + i;
          exploreOpen();
        }
      };
    }
    return {
      key: "explore:look:" + key, text: "What do you want to do?", intro: x.info < 0 ? "Here is " + aName(key) + "." : "",
      items: ACTIONS.map(function (a) {
        var t = ACTION_TILES[a], label = t.label;
        if (a === "info" && x.info >= 0) label = "Tell me more";
        if (a === "see" && x.see) label = "Make it solid";
        return { label: label, icon: t.icon };
      }),
      pick: function (i) { x.action = i; exploreAction(ACTIONS[i]); }
    };
  }

  function drawSolid(c, w, h, m, color, a, tilt, hc) {
    var ca = Math.cos(a), sa = Math.sin(a), ct = Math.cos(tilt), st = Math.sin(tilt);
    var D = 7, scale = Math.min(w, h) * 0.36 / m.r, cx = w / 2, cy = h / 2;
    var base = hexToRgb(hc ? "#ffffff" : color);
    if (m.ball) {
      var br = scale * m.ball * D / Math.sqrt(D * D - m.ball * m.ball);
      var lift = function (k) { return "rgb(" + Math.round(Math.min(255, base[0] * k)) + "," + Math.round(Math.min(255, base[1] * k)) + "," + Math.round(Math.min(255, base[2] * k)) + ")"; };
      var gr = c.createRadialGradient(cx - br * 0.38, cy - br * 0.42, br * 0.05, cx, cy, br);
      gr.addColorStop(0, lift(hc ? 0.75 : 1.18)); gr.addColorStop(0.55, lift(hc ? 0.45 : 0.82)); gr.addColorStop(1, lift(hc ? 0.18 : 0.42));
      c.beginPath(); c.arc(cx, cy, br, 0, Math.PI * 2); c.fillStyle = gr; c.fill();
      return;
    }
    var P = m.v.map(function (p) {
      var x = p[0] * ca + p[2] * sa, z = -p[0] * sa + p[2] * ca, y = p[1];
      return [x, y * ct - z * st, y * st + z * ct];
    });
    var S2 = P.map(function (p) { var s = scale * D / (D - p[2]); return [cx + p[0] * s, cy - p[1] * s]; });
    var front = {}, faces = [];
    m.f.forEach(function (f, i) {
      var pts = f.p.map(function (k) { return P[k]; }), n = newell(pts), cc = centroid(pts);
      front[i] = dot(n, sub([0, 0, D], cc)) > 0;
      if (front[i]) faces.push({ f: f, n: n, z: cc[2] });
    });
    faces.sort(function (p, q) { return p.z - q.z; });
    c.lineJoin = "round";
    faces.forEach(function (fc) {
      var lit = hc ? 0.15 + 0.35 * Math.max(0, dot(fc.n, LIGHT)) : 0.38 + 0.62 * Math.max(0, dot(fc.n, LIGHT));
      var col = "rgb(" + Math.round(base[0] * lit) + "," + Math.round(base[1] * lit) + "," + Math.round(base[2] * lit) + ")";
      c.beginPath();
      fc.f.p.forEach(function (k, j) { if (j) c.lineTo(S2[k][0], S2[k][1]); else c.moveTo(S2[k][0], S2[k][1]); });
      c.closePath(); c.fillStyle = col; c.fill();
      if (m.curved) { c.strokeStyle = col; c.lineWidth = 1.2 * dpr; c.stroke(); }
    });
    c.strokeStyle = hc ? "#ffffff" : "rgba(246,242,231,0.95)";
    c.lineWidth = (m.curved ? 2 : 2.6) * dpr; c.lineCap = "round";
    m.e.forEach(function (e, i) {
      if (!m.adj[i].some(function (fi) { return front[fi]; })) return;
      c.beginPath(); c.moveTo(S2[e[0]][0], S2[e[0]][1]); c.lineTo(S2[e[1]][0], S2[e[1]][1]); c.stroke();
    });
  }

  function fmtSec(v) { return v + (v === 1 ? " second" : " seconds"); }
  window.addEventListener("resize", function () { if (curSpec) layoutChoices(); });

  /* ---------- Panels ---------- */
  var openPanel = null, returnFocus = null;
  var openedByKey = false;
  function showPanel(id, opener, byKey) {
    openedByKey = !!byKey;
    clearTimers(); stopSpeech();
    if (S.phase === "ask") paused = true;
    openPanel = $(id); returnFocus = opener || document.activeElement;
    openPanel.hidden = false;
    $("app").setAttribute("aria-hidden", "true");
    setTimeout(function () { openPanel.querySelector("h2").focus(); }, 30);
  }
  function hidePanel() {
    if (!openPanel) return;
    openPanel.hidden = true; openPanel = null;
    $("app").removeAttribute("aria-hidden");
    if (openedByKey && returnFocus && returnFocus.focus && !returnFocus.closest("[hidden]")) returnFocus.focus();
    if (S.build) S.build.running = false;
    if (S.code) lab.stop();
    if (started && S.phase === "ask") ask(true);
    else if (S.phase === "busy") ask(true);
  }
  document.querySelectorAll(".overlay").forEach(function (ov) {
    ov.addEventListener("click", function (e) {
      if (e.target.closest("[data-close]") || e.target === ov) hidePanel();
    });
  });

  function applySettings() {
    root.classList.toggle("hc", !!settings.contrast);
    $("field-wait").hidden = !waitsForYes();
    $("blink-help").hidden = !isCam();
    $("blink-settings").hidden = !isCam();
    if (isCam()) {
      var gi = gestureInfo();
      $("blink-help-link").href = "../blink/?gesture=" + settings.answer;
      $("bhold-name").textContent = settings.answer === "blink" ? "Long blink: eyes closed" : gi.meter;
      $("bprogress-label").textContent = settings.answer === "blink" ? "Sounds while the eyes are closed" : "Sounds while holding the yes";
      if (window.LongBlink && $("set-bhold")) { $("set-bhold").value = String(window.LongBlink.gestureConfig(window.LongBlink.loadSettings(), settings.answer).hold); $("set-bhold").dispatchEvent(new Event("show")); }
    }
    syncBlink();
    $("btn-no").hidden = false;
    var w = { faces: "Faces", edges: "Edges", vertices: settings.vword === "corners" ? "Corners" : "Vertices" };
    $("set-vertices").nextElementSibling.textContent = w.vertices;
  }
  function bindSettings() {
    var bindSel = function (id, key, num) {
      var x = $(id); x.value = String(settings[key]);
      x.addEventListener("change", function () { settings[key] = num ? Number(x.value) : x.value; saveSettings(); applySettings(); });
    };
    var bindChk = function (id, key) {
      var x = $(id); x.checked = !!settings[key];
      x.addEventListener("change", function () { settings[key] = x.checked; saveSettings(); applySettings(); renderHud(); });
    };
    var bindRange = function (id, key, out, fmt) {
      var x = $(id); x.value = String(settings[key]);
      var show = function () { $(out).textContent = fmt(settings[key]); };
      show();
      x.addEventListener("input", function () { settings[key] = Number(x.value); saveSettings(); show(); });
    };
    bindSel("set-answer", "answer"); bindSel("set-keys", "keys"); bindSel("set-vword", "vword"); bindSel("set-spin", "spin", true);
    bindChk("set-faces", "faces"); bindChk("set-edges", "edges"); bindChk("set-vertices", "vertices");
    bindChk("set-all", "allShapes"); bindChk("set-voice", "voice"); bindChk("set-fbvoice", "feedbackVoice"); bindChk("set-sounds", "sounds"); bindChk("set-contrast", "contrast");
    bindRange("set-wait", "wait", "wait-out", function (v) { return v + " seconds"; });
    bindRange("set-gap", "gap", "gap-out", function (v) { return v ? v + " s" : "Off"; });
    bindRange("set-scantime", "scanTime", "scantime-out", fmtSec);
    bindSel("set-style", "style");
    $("set-style").addEventListener("change", function () { if (S.screen === "quiz") newQuiz(); if (S.screen === "count") newCount(); });
    bindSel("set-choices", "choices", true); bindChk("set-saychoices", "sayChoices");
    bindRange("set-rate", "rate", "rate-out", function (v) { return v < 0.75 ? "Slow" : v > 1 ? "Fast" : "Normal"; });
    var vol = $("set-volume"); vol.value = String(settings.volume);
    vol.addEventListener("input", function () { settings.volume = Number(vol.value); saveSettings(); });
    // Long blink settings are shared with the Blink Yes page (saved by ../blink/js/longblink.js).
    if (window.LongBlink) {
      var bs = window.LongBlink.loadSettings();
      var setBlink = function (key, val) {
        var cur = window.LongBlink.loadSettings(); cur[key] = val; window.LongBlink.saveSettings(cur);
        if (blink) blink.reload();
      };
      // The hold time belongs to the camera gesture in use (each gesture has its own).
      var hold = $("set-bhold"), holdOut = function () { $("bhold-out").textContent = Number(hold.value).toFixed(1) + " seconds"; };
      hold.value = String(window.LongBlink.gestureConfig(bs, isCam() ? settings.answer : "blink").hold); holdOut();
      hold.addEventListener("show", holdOut);
      hold.addEventListener("input", function () {
        holdOut();
        var cur = window.LongBlink.loadSettings(); window.LongBlink.gestureConfig(cur, isCam() ? settings.answer : "blink").hold = Number(hold.value); window.LongBlink.saveSettings(cur);
        if (blink) blink.reload();
      });
      var prog = $("set-bprogress"); prog.checked = !!bs.progressSound;
      prog.addEventListener("change", function () { setBlink("progressSound", prog.checked); });
      var chk = $("set-bcheck"); chk.value = String(bs.check || 0);
      chk.addEventListener("change", function () { setBlink("check", Number(chk.value)); });
      var brot = $("set-brotate"); brot.value = String(bs.rotate == null ? "auto" : bs.rotate);
      brot.addEventListener("change", function () { setBlink("rotate", brot.value === "auto" ? "auto" : Number(brot.value)); });
    }
    var armed = false;
    $("btn-reset").addEventListener("click", function () {
      if (!armed) { armed = true; $("reset-msg").textContent = "Press again to go back to level 1 with 0 points."; return; }
      armed = false;
      progress = { points: 0, level: 1, step: 0 }; saveProgress(); renderHud();
      undoStack = []; $("btn-undo").disabled = true;
      $("reset-msg").textContent = "Done. Back to level 1.";
      S = { screen: "menu", phase: "ask", menu: 0 };
    });
  }

  /* ---------- Keys and switches ---------- */
  document.addEventListener("keydown", function (e) {
    if (openPanel) {
      if (e.key === "Escape") { e.preventDefault(); hidePanel(); }
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var k = e.key, t = e.target;
    var onControl = t && t.closest && t.closest("button, a, input, select, textarea");
    if (k === "Tab" || k === "Shift") return;
    if (onControl && (k === "Enter" || k === " ")) return; // let focused buttons work normally
    if (e.repeat) { e.preventDefault(); return; }
    var lower = k.length === 1 ? k.toLowerCase() : k;
    if (lower === "r") { e.preventDefault(); sayAgain(); return; }
    if (lower === "p") { e.preventDefault(); setHeld(!held); return; }
    if (k === "Backspace" || lower === "u") { e.preventDefault(); undo(); return; }
    if (k === "Escape") { if (pseudoFs) toggleFullscreen(); return; }
    var yes = null;
    if (lower === "y" || lower === "1") yes = true;
    else if (lower === "n" || lower === "2") yes = false;
    else if (k === "Enter") yes = settings.keys === "enter-yes";
    else if (k === " ") yes = settings.keys !== "enter-yes";
    else if (settings.answer === "one" && k.length === 1) yes = true;
    if (settings.answer === "one" && yes === false && (k === "Enter" || k === " ")) yes = true; // one switch: any press is yes
    if (yes === null) return;
    e.preventDefault();
    press(yes);
  });
  function bindAnswer(id, yes) {
    var b = $(id);
    b.addEventListener("click", function (e) {
      press(yes);
      if (e.detail > 0) b.blur(); // so a switch press afterwards doesn't re-click this button
    });
  }
  bindAnswer("btn-yes", true);
  bindAnswer("btn-no", false);
  $("btn-pause").addEventListener("click", function (e) { unlockAudio(); setHeld(!held); if (e.detail > 0) e.currentTarget.blur(); });
  el.question.addEventListener("click", sayAgain);
  $("btn-again").addEventListener("click", sayAgain);
  $("btn-undo").addEventListener("click", undo);
  $("btn-undo").disabled = true;
  $("btn-menu").addEventListener("click", function () { unlockAudio(); started = true; startMode("menu"); });
  $("btn-settings").addEventListener("click", function (e) { showPanel("panel-settings", e.currentTarget, e.detail === 0); });
  // After a tap or mouse click, take focus off toolbar buttons so a switch (Enter / Space) answers
  // the question instead of pressing that button again.
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest(".bar button, .bar a, .mode, .question, .code-tools button");
    if (b && e.detail > 0) setTimeout(function () { b.blur(); }, 0);
  });
  ["touchend", "click", "keydown"].forEach(function (type) { document.addEventListener(type, unlockAudio, true); });

  /* ---------- Full screen ---------- */
  function isStandalone() {
    return window.navigator.standalone === true ||
      (window.matchMedia && (matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: fullscreen)").matches));
  }
  function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function fsSupported() {
    return !!((root.requestFullscreen || root.webkitRequestFullscreen) && (document.fullscreenEnabled || document.webkitFullscreenEnabled));
  }
  var pseudoFs = false;
  function fallbackFullscreen() {
    pseudoFs = true; updateFs();
    if (!settings.fsTipSeen && !isStandalone()) { settings.fsTipSeen = true; saveSettings(); showPanel("panel-fullscreen", $("btn-exit-fs")); }
  }
  function updateFs() {
    var on = !!fsElement() || pseudoFs, was = root.classList.contains("is-fullscreen");
    root.classList.toggle("is-fullscreen", on);
    $("btn-exit-fs").hidden = !on;
    $("fullscreen-label").textContent = on ? "Exit full screen" : "Full screen";
    if (on && !was) announce("Full screen. To leave, use the Exit full screen button in the top corner.");
    else if (!on && was) $("btn-fullscreen").focus();
  }
  function toggleFullscreen() {
    if (pseudoFs) { pseudoFs = false; updateFs(); return; }
    if (fsElement()) { var ex = document.exitFullscreen || document.webkitExitFullscreen; if (ex) { var p = ex.call(document); if (p && p.catch) p.catch(function () {}); } return; }
    if (!fsSupported() || isStandalone()) { fallbackFullscreen(); return; }
    try { var r = root.requestFullscreen ? root.requestFullscreen() : root.webkitRequestFullscreen(); if (r && r.catch) r.catch(fallbackFullscreen); }
    catch (err) { fallbackFullscreen(); }
  }
  document.addEventListener("fullscreenchange", updateFs);
  document.addEventListener("webkitfullscreenchange", updateFs);
  $("btn-fullscreen").addEventListener("click", toggleFullscreen);
  $("btn-exit-fs").addEventListener("click", toggleFullscreen);

  /* ---------- Code lab (js/codelab.js) ---------- */
  var lab = window.ShapeCodeLab({
    state: function () { return S; },
    ask: ask, say: say, later: later, sound: sound, addPoint: addPoint, renderScreen: renderScreen,
    startMode: startMode, setQuestion: setQuestion, setBig: setBig, setFeedback: setFeedback,
    label: function (t) { $("shape-name").textContent = t; },
    view: view, el: el,
    geo: { box: box, prism: prism, pyramid: pyramid, sphere: sphere, finish: finish, newell: newell, centroid: centroid }
  });

  /* ---------- Drag to turn the shape (adult or student with a pointer) ---------- */
  var drag = null;
  canvas.addEventListener("pointerdown", function (e) {
    drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
    view.dragging = true;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  });
  canvas.addEventListener("pointermove", function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    var dx = (e.clientX - drag.x) * 0.01, dy = (e.clientY - drag.y) * 0.01;
    drag.x = e.clientX; drag.y = e.clientY;
    var tgt = view.target || view;
    tgt.angle += dx;
    tgt.tilt = Math.max(-1.45, Math.min(1.45, (tgt.tilt || 0.42) + dy));
    if (view.target) { view.angle = tgt.angle; view.tilt = tgt.tilt; }
    if (S.screen === "explore" && S.explore.inspect) { S.explore.yaw = tgt.angle; S.explore.pitch = tgt.tilt; }
  });
  function endDrag() { drag = null; view.dragging = false; }
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener("wheel", function (e) {
    e.preventDefault();
    var z = Math.max(0.5, Math.min(2.2, ((view.target || view).zoom || 1) * (e.deltaY < 0 ? 1.1 : 0.9)));
    if (view.target) view.target.zoom = z; else view.zoom = z;
    if (S.screen === "explore" && S.explore.inspect) S.explore.zoom = z;
  }, { passive: false });

  /* ---------- Long blink camera (../blink/js/longblink.js) ---------- */
  var blink = null;
  function blinkStatus(text, kind) {
    var on = kind === "ready";
    var dev = gestureInfo().mic ? "microphone" : "camera";
    $("blink-status").textContent = on ? gestureInfo().watch : text;
    $("btn-blink-cam").textContent = on ? "Stop " + dev : kind === "loading" ? "Starting…" : "Start " + dev;
    $("btn-blink-cam").disabled = kind === "loading";
    if (!on) { $("blink-fill").style.width = "0"; $("blink-hold").style.width = "0"; }
  }
  var lastBlinkText = "";
  function blinkUpdate(st) {
    $("blink-fill").style.width = Math.round(st.level * 100) + "%";
    $("blink-fill").classList.toggle("is-closed", st.level >= st.threshold);
    $("blink-line").style.left = (st.threshold * 100).toFixed(1) + "%";
    $("blink-hold").style.width = Math.round(st.hold * 100) + "%";
    $("blink-hold").classList.toggle("is-blocked", st.phase === "blocked");
    var text = st.pending ? "Yes? Not yes or Undo cancels it" : st.phase === "paused" ? "Paused" : st.phase === "waiting" ? "Wait for the next question" : !st.face ? "Looking for a face" : st.phase === "blocked" ? "Head moved, not counted" : st.moving ? "Head moving" : st.offPose ? "Head turned away" : st.phase === "holding" ? gestureInfo().meter + "…" : gestureInfo().watch;
    if (text !== lastBlinkText) { lastBlinkText = text; $("blink-status").textContent = text; }
  }
  function startBlink() {
    if (!blink) return;
    blink.reload();
    if (!blink.isRunning()) blink.start().catch(function () {});
  }
  function syncBlink() {
    var want = isCam();
    $("blinkbar").hidden = !want;
    if (want && !blink) {
      // Start loading face tracking now, so the camera is ready sooner after the first tap.
      try { window.LongBlink.preload().catch(function () {}); } catch (e) { /* ignore */ }
      blink = window.LongBlink.create({
        video: $("blink-video"),
        gesture: settings.answer, // this game's own choice of what counts as yes
        onYes: function (e) {
          dlog("long blink " + e.held.toFixed(2) + " s = yes" + (S.phase !== "ask" ? " (but not asking now: " + S.phase + ")" : ""));
          setFeedback(""); blinkPickAdjust(e.held); press(true, true);
        },
        onUpdate: blinkUpdate,
        onStatus: function (text, kind) { dlog("camera status: " + text); blinkStatus(text, kind); },
        yesSound: false, // the game makes its own sound for a right or wrong answer
        volume: function () { return settings.volume; },
        say: function (t) { speak(t); },
        audioContext: function () { return actx; }, // one sound engine for the game and the camera sounds
        onLog: function (t) { dlog("camera: " + t); },
        onCameras: showCameras,
        // Only listen for a long blink when a press would count (not during feedback).
        listening: function () { return !held && (!started || paused || openPanel || S.phase === "ask" || (S.screen === "code" && lab.isRunning())); },
        onIgnored: function (e) { if (e.length >= 0.25) dlog("blink " + e.length.toFixed(2) + " s not counted (" + e.reason + ")"); },
        // Only check a yes that will answer a question.
        shouldCheck: function () { return started && !held && !paused && S.phase === "ask" && !openPanel; },
        onPending: function (e) {
          stopWait();
          $("btn-undo").disabled = false;
          setFeedback("Yes? If that wasn't a yes, press Not yes or Undo answer within " + e.seconds + " seconds.");
        },
        onCancel: function () {
          $("btn-undo").disabled = !undoStack.length;
          setFeedback("That yes was cancelled.");
          announce("That yes was cancelled.");
          later(function () { if (S.phase === "ask" && !held) { setFeedback(""); startWait(); } }, 1200);
        }
      });
      blink.cameras().then(function (list) { showCameras(list, ""); }); // known already if the camera was allowed before
    }
    if (want && blink) {
      blink.setGesture(settings.answer, false);
      $("blinkbar").classList.toggle("no-video", blink.settings.showVideo === false || !!gestureInfo().mic);
      if (!blink.isRunning()) blinkStatus(gestureInfo().mic ? "Microphone off" : "Camera off", "stopped");
    }
    if (!want && blink && blink.isRunning()) blink.stop();
  }
  // Camera chooser: a Switch camera button by the picture and a list in Settings (2 or more cameras).
  function showCameras(list, inUse) {
    var n = window.LongBlink.fillCameraSelect($("set-bcamera"), list, inUse);
    $("field-bcamera").hidden = n < 2;
    $("bcamera-desc").hidden = n < 2;
    $("btn-blink-switch").hidden = n < 2;
  }
  function cameraName() { var sel = $("set-bcamera"), o = sel.options[sel.selectedIndex]; return o ? o.textContent : ""; }
  $("btn-blink-switch").addEventListener("click", function () {
    if (!blink) return;
    blink.nextCamera().then(function () {
      if (!blink.isRunning()) startBlink();
      setTimeout(function () { var nm = cameraName(); if (nm) announce("Camera: " + nm); }, 300);
    });
  });
  $("set-bcamera").addEventListener("change", function () {
    if (!blink) return;
    blink.useCamera($("set-bcamera").value).then(function () { if (!blink.isRunning()) startBlink(); });
  });
  $("btn-blink-cam").addEventListener("click", function () {
    if (!blink) return;
    if (blink.isRunning()) blink.stop(); else startBlink();
  });
  // The camera starts with the first tap or key (browsers ask for camera permission once).
  ["click", "keydown"].forEach(function (type) {
    document.addEventListener(type, function (e) {
      if (!isCam() || !blink || blink.isRunning() || e.target === $("btn-blink-cam") || e.target === $("btn-blink-switch")) return;
      if (blinkTried) return;
      blinkTried = true; startBlink();
    }, true);
  });
  var blinkTried = false;
  $("set-answer").addEventListener("change", function () {
    // Runs before the settings code saves the choice, so wait a moment.
    setTimeout(function () { if (isCam()) { blinkTried = true; startBlink(); } }, 0);
  });

  /* ---------- Start ---------- */
  applySettings();
  bindSettings();
  buildModes();
  renderHud();
  var startId = params.get("mode");
  if (lab.fromHash()) startId = "code";
  if (MODES.some(function (m) { return m.id === startId; })) startMode(startId, false);
  else ask(true);
  // Until the first tap or key, browsers block speech, so show how to begin.
  setFeedback(curSpec || (S.screen === "menu" && choiceMode()) ? "Press Pick this, Next or Say again to begin." : "Press Yes, Not yes or Say again to begin.");
  if (isStandalone()) { pseudoFs = true; updateFs(); }
  requestAnimationFrame(frame);
  window.ShapeExplorer = { state: function () { return S; }, view: view, blink: function () { return blink; } };
})();
