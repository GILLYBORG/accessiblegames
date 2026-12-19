/* Math Playground: Shapes mat. Tangram and pentomino puzzles that everyone can use.
   - Tangrams: 7 flat shapes (2 big triangles, a middle triangle, 2 small triangles, a square
     and a parallelogram) fill a picture. Easy pictures use 3 to 5 of them, show the lines inside
     and start the pieces the right way round. Pieces turn by 45 degrees.
   - Pentominoes: the 12 pieces of 5 squares (F I L N P T U V W X Y Z) fill a rectangle or a
     picture on the square grid. Pieces turn by 90 degrees.
   A piece snaps into place when it is let go close to a space it fits (the right way round).
   - Touch and mouse: drag pieces; tap a piece to choose it, then Turn, Turn back or Flip.
   - Switch: "pick, then do". The light scans the pieces; a press chooses one and the action dock
     scans: Move (one square per press, or tap a spot), Put it in a space (the light shows each
     space the piece could go), Turn, Turn back, Flip, Show me where, Done.
   - Eye gaze: look at a piece or button to press it (dwell, a teacher setting); in Move, look at
     the spot where the piece should go.
   - Keyboard: Tab to a piece, Enter chooses, arrows move, R turn, E turn back, F flip,
     S put it in a space, H show me where, Esc lets go.
   The board is a fixed board that fills the screen. The board is kept for this tab only
   (sessionStorage), settings on this device (shared with the other mats).
   Test hook: window.__shapes */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var root = document.documentElement;
  var DATA = window.SHAPES_PUZZLES;
  var STORE = "math-playground-settings", BOARD_STORE = "math-playground-shapes", SOLVED_STORE = "math-playground-shapes-solved";
  var SC = 100;          // SVG units in one square of the grid
  var SVGNS = "http://www.w3.org/2000/svg";

  /* ---------- Settings (shared with the other mats) ---------- */
  var settings = {
    switches: "one", autoLight: false, scanSeconds: 2, sayChoices: true, dwell: 0,
    voice: true, sounds: true, volume: 80, contrast: false, calm: false,
    lines: "easy", autoTurn: false, hints: true, rightWay: false
  };
  try { var saved = JSON.parse(localStorage.getItem(STORE) || "null"); if (saved && typeof saved === "object") Object.assign(settings, saved); } catch (e) { /* ignore */ }
  var visit = {}, linkPuzzle = "", linkKind = "";
  (function readLink() {
    var q = new URLSearchParams(location.search);
    function pick(name, key, allowed, num) {
      if (!q.has(name)) return;
      var v = q.get(name);
      if (allowed.indexOf(v) < 0) return;
      visit[key] = num ? Number(v) : v;
    }
    function flag(name, key) { if (q.has(name)) visit[key] = q.get(name) !== "0"; }
    pick("sw", "switches", ["one", "two"]);
    pick("speed", "scanSeconds", ["1", "1.5", "2", "3", "4", "6"], true);
    pick("dwell", "dwell", ["0", "1", "1.5", "2", "3"], true);
    pick("lines", "lines", ["easy", "always", "never"]);
    flag("light", "autoLight"); flag("say", "sayChoices"); flag("voice", "voice"); flag("hc", "contrast"); flag("calm", "calm");
    flag("turnhelp", "autoTurn"); flag("hints", "hints"); flag("rightway", "rightWay");
    if (q.get("scan") === "1") visit.autoLight = true;
    if (q.get("kind") === "tangram" || q.get("kind") === "pento") linkKind = q.get("kind");
    if (q.has("p")) linkPuzzle = q.get("p");
  })();
  var linkKeys = Object.keys(visit);
  Object.assign(settings, visit);
  var faceOn = !!(window.FaceSwitch && window.FaceSwitch.active());

  function saveSettings() {
    var copy = {};
    try { copy = JSON.parse(localStorage.getItem(STORE) || "null") || {}; } catch (e) { copy = {}; }
    Object.keys(settings).forEach(function (k) { if (linkKeys.indexOf(k) < 0) copy[k] = settings[k]; });
    try { localStorage.setItem(STORE, JSON.stringify(copy)); } catch (e) { /* ignore */ }
  }
  function settingChanged(key) {
    var i = linkKeys.indexOf(key); if (i >= 0) linkKeys.splice(i, 1);
    saveSettings();
  }
  function applyLook() {
    root.classList.toggle("hc", !!settings.contrast);
    root.classList.toggle("calm", !!settings.calm);
    root.classList.toggle("juicy", !settings.calm);
  }
  applyLook();

  /* ---------- Sound ---------- */
  var ctx = null;
  function audio() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC(); } catch (e) { return null; }
    }
    if (ctx.state === "suspended") { try { ctx.resume(); } catch (e) { /* ignore */ } }
    return ctx;
  }
  function vol() { return Math.max(0, Math.min(100, settings.volume)) / 100; }
  function tone(freq, start, dur, type, gain, toFreq) {
    var c = audio(); if (!c || !settings.sounds || vol() === 0) return;
    var t = c.currentTime + start;
    var o = c.createOscillator(), g = c.createGain();
    o.type = type || "sine"; o.frequency.setValueAtTime(freq, t);
    if (toFreq) o.frequency.exponentialRampToValueAtTime(toFreq, t + Math.min(dur, 0.08));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime((gain || 0.25) * vol(), t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(c.destination);
    o.start(t); o.stop(t + dur + 0.05);
  }
  var sfx = {
    plop: function () { tone(620, 0, 0.2, "triangle", 0.3, 380); tone(900, 0.01, 0.1, "sine", 0.06); },
    tick: function () { tone(880, 0, 0.06, "sine", 0.1); },
    step: function () { tone(520, 0, 0.08, "triangle", 0.16, 600); },
    bump: function () { tone(150, 0, 0.18, "sine", 0.22, 90); },
    turn: function () { tone(560, 0, 0.07, "triangle", 0.14, 700); tone(760, 0.05, 0.07, "triangle", 0.1); },
    flip: function () { tone(700, 0, 0.06, "square", 0.05); tone(900, 0.05, 0.06, "square", 0.04); },
    pick: function () { tone(760, 0, 0.08, "triangle", 0.18); },
    fit: function () { tone(660, 0, 0.12, "triangle", 0.22); tone(990, 0.08, 0.2, "triangle", 0.2); },
    almost: function () { tone(440, 0, 0.12, "sine", 0.16); tone(415, 0.1, 0.16, "sine", 0.14); },
    away: function () { tone(500, 0, 0.2, "triangle", 0.2, 200); },
    win: function () { [523, 659, 784, 1047, 784, 1047].forEach(function (f, i) { tone(f, i * 0.1, 0.32, "triangle", 0.2); }); }
  };

  /* ---------- Voice ---------- */
  var synth = window.speechSynthesis || null, voice = null;
  function pickVoice() {
    if (!synth) return;
    var list = synth.getVoices() || [];
    var en = list.filter(function (v) { return /^en/i.test(v.lang); });
    var prefer = ["Samantha", "Karen", "Daniel", "Google US English", "Microsoft Aria", "Microsoft Jenny"];
    voice = null;
    for (var i = 0; i < prefer.length && !voice; i++) {
      for (var j = 0; j < en.length; j++) if (en[j].name.indexOf(prefer[i]) === 0) { voice = en[j]; break; }
    }
    if (!voice) voice = en.filter(function (v) { return v.localService; })[0] || en[0] || null;
  }
  if (synth) { pickVoice(); if (synth.addEventListener) synth.addEventListener("voiceschanged", pickVoice); }
  function speak(text) {
    say(text);
    if (!settings.voice || !synth || !window.SpeechSynthesisUtterance || vol() === 0 || !text) return;
    try { synth.cancel(); } catch (e) { /* ignore */ }
    var u = new SpeechSynthesisUtterance(text);
    if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = "en";
    u.rate = 0.95; u.volume = vol();
    synth.speak(u);
  }
  function say(text) { var l = $("live"); l.textContent = ""; setTimeout(function () { l.textContent = text; }, 30); }

  /* ---------- Shapes ---------- */
  // Tangram pieces, in squares of the grid. L big triangle, M middle triangle, S small triangle,
  // Q square, P parallelogram. Each is moved so its middle (the average of its corners) is 0,0.
  var TAN = {
    L: { pts: [[0, 0], [4, 0], [2, 2]], name: "big triangle" },
    M: { pts: [[0, 0], [2, 0], [0, 2]], name: "middle triangle" },
    S: { pts: [[0, 0], [2, 0], [1, 1]], name: "small triangle" },
    Q: { pts: [[1, 0], [2, 1], [1, 2], [0, 1]], name: "square" },
    P: { pts: [[0, 0], [2, 0], [3, 1], [1, 1]], name: "parallelogram" }
  };
  Object.keys(TAN).forEach(function (k) { TAN[k].pts = centred(TAN[k].pts); });
  var TAN_ORDER = { L: 0, M: 1, S: 2, Q: 3, P: 4 };
  var PENTO = {
    F: [".XX", "XX.", ".X."], I: ["XXXXX"], L: ["X.", "X.", "X.", "XX"], N: [".X", ".X", "XX", "X."],
    P: ["XX", "XX", "X."], T: ["XXX", ".X.", ".X."], U: ["X.X", "XXX"], V: ["X..", "X..", "XXX"],
    W: ["X..", "XX.", ".XX"], X: [".X.", "XXX", ".X."], Y: [".X", "XX", ".X", ".X"], Z: ["XX.", ".X.", ".XX"]
  };
  var COLOURS = [
    ["#ef4444", "red"], ["#3b82f6", "blue"], ["#facc15", "yellow"], ["#22c55e", "green"], ["#a855f7", "purple"],
    ["#f97316", "orange"], ["#14b8a6", "teal"], ["#ec4899", "pink"], ["#84cc16", "lime"], ["#6366f1", "indigo"],
    ["#0ea5e9", "sky blue"], ["#a16207", "brown"]
  ];
  function centred(pts) {
    var cx = 0, cy = 0;
    pts.forEach(function (p) { cx += p[0]; cy += p[1]; });
    cx /= pts.length; cy /= pts.length;
    return pts.map(function (p) { return [p[0] - cx, p[1] - cy]; });
  }
  function rowsToCells(rows) {
    var out = [];
    rows.forEach(function (r, y) { for (var x = 0; x < r.length; x++) if (r[x] === "X") out.push([x, y]); });
    return out;
  }
  function mod(n, m) { return ((n % m) + m) % m; }
  // A pose: turned by ang degrees (clockwise), then flipped left to right when hf is -1.
  function tanPts(type, ang, hf) {
    var r = ang * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
    return TAN[type].pts.map(function (p) {
      var x = p[0] * c - p[1] * s, y = p[0] * s + p[1] * c;
      return [x * hf, y];
    });
  }
  function samePts(a, b) {
    if (a.length !== b.length) return false;
    return a.every(function (p) { return b.some(function (q) { return Math.abs(p[0] - q[0]) < 0.01 && Math.abs(p[1] - q[1]) < 0.01; }); });
  }
  // Pentomino cells in a pose (quarter turns k, flipped when hf is -1), moved to start at 0,0.
  function pentoCells(type, k, hf) {
    var cells = rowsToCells(PENTO[type]).map(function (p) {
      var x = p[0], y = p[1], t;
      for (var i = 0; i < mod(k, 4); i++) { t = x; x = -y; y = t; }
      return [x * hf, y];
    });
    var mx = Math.min.apply(null, cells.map(function (c) { return c[0]; }));
    var my = Math.min.apply(null, cells.map(function (c) { return c[1]; }));
    return cells.map(function (c) { return [c[0] - mx, c[1] - my]; });
  }
  function cellsSize(cells) {
    return { w: Math.max.apply(null, cells.map(function (c) { return c[0]; })) + 1, h: Math.max.apply(null, cells.map(function (c) { return c[1]; })) + 1 };
  }
  function area(pts) { var s = 0; for (var i = 0; i < pts.length; i++) { var a = pts[i], b = pts[(i + 1) % pts.length]; s += a[0] * b[1] - a[1] * b[0]; } return Math.abs(s) / 2; }
  function dist2(a, b) { return (a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]); }

  /* ---------- Puzzles ---------- */
  function allPuzzles() { return DATA.tangram.concat(DATA.pento); }
  function findPuzzle(id) { return allPuzzles().filter(function (p) { return p.id === id; })[0] || null; }
  function kindOf(def) { return def.polys ? "tangram" : "pento"; }
  function pieceCount(def) { return def.polys ? def.polys.length : def.sol.length; }

  // Work out each tangram space: which piece, where its middle is, and which poses fit it.
  function prepTangram(def) {
    var minx = 1e9, miny = 1e9, maxx = -1e9, maxy = -1e9;
    def.polys.forEach(function (poly) { poly.forEach(function (p) { minx = Math.min(minx, p[0]); miny = Math.min(miny, p[1]); maxx = Math.max(maxx, p[0]); maxy = Math.max(maxy, p[1]); }); });
    var slots = def.polys.map(function (poly) {
      var pts = poly.map(function (p) { return [p[0] - minx, p[1] - miny]; });
      var ar = area(pts), type;
      if (pts.length === 3) type = ar > 3 ? "L" : ar > 1.5 ? "M" : "S";
      else type = Math.abs(Math.sqrt(dist2(pts[0], pts[2])) - Math.sqrt(dist2(pts[1], pts[3]))) < 0.01 ? "Q" : "P";
      var cx = 0, cy = 0; pts.forEach(function (p) { cx += p[0]; cy += p[1]; }); cx /= pts.length; cy /= pts.length;
      var rel = pts.map(function (p) { return [p[0] - cx, p[1] - cy]; });
      var poses = [];
      [1, -1].forEach(function (hf) { for (var k = 0; k < 8; k++) if (samePts(tanPts(type, k * 45, hf), rel)) poses.push([k, hf]); });
      return { type: type, pts: pts, c: [cx, cy], poses: poses };
    });
    var order = slots.map(function (s, i) { return i; }).sort(function (a, b) { return TAN_ORDER[slots[a].type] - TAN_ORDER[slots[b].type] || a - b; });
    return { def: def, kind: "tangram", easy: !!def.easy, slots: slots, order: order, w: Math.ceil(maxx - minx - 0.001), h: Math.ceil(maxy - miny - 0.001) };
  }
  function prepPento(def) {
    var cells = rowsToCells(def.rows);
    var set = {};
    cells.forEach(function (c) { set[c[0] + "," + c[1]] = true; });
    var size = cellsSize(cells);
    var sol = def.sol.map(function (s) {
      var cs = pentoCells(s[0], s[1], s[2] ? -1 : 1);
      return { type: s[0], k: s[1], hf: s[2] ? -1 : 1, cells: cs.map(function (c) { return [c[0] + s[3], c[1] + s[4]]; }) };
    });
    return { def: def, kind: "pento", easy: def.sol.length <= 4, cells: cells, set: set, sol: sol, w: size.w, h: size.h };
  }
  function prep(def) { return kindOf(def) === "tangram" ? prepTangram(def) : prepPento(def); }

  /* ---------- State ---------- */
  var puz = null;                 // the prepared puzzle on the board
  var pieces = [], selected = null, nextId = 1;
  var B = { w: 20, h: 12, ox: 0, oy: 0, u: 40 }; // board size in squares, where the shape sits, square size in px
  var solved = false;

  function byId(id) { for (var i = 0; i < pieces.length; i++) if (pieces[i].id === id) return pieces[i]; return null; }
  function sel() { return selected == null ? null : byId(selected); }
  function turnStep() { return puz && puz.kind === "tangram" ? 45 : 90; }
  function poseK(p) { return mod(Math.round(p.ang / turnStep()), puz.kind === "tangram" ? 8 : 4); }
  function nameOf(p) {
    if (puz.kind === "tangram") return p.colourName + " " + TAN[p.type].name;
    return p.colourName + " " + p.type;
  }
  function longName(p) { return puz.kind === "pento" ? p.colourName + " " + p.type + " piece" : nameOf(p); }

  // Where a piece's shape is now, on the board.
  function tanAbs(p, x, y, ang, hf) {
    var pts = tanPts(p.type, ang == null ? p.ang : ang, hf == null ? p.hf : hf);
    x = x == null ? p.x : x; y = y == null ? p.y : y;
    return pts.map(function (q) { return [q[0] + x, q[1] + y]; });
  }
  function pCells(p, x, y, ang, hf) {
    var cs = pentoCells(p.type, Math.round((ang == null ? p.ang : ang) / 90), hf == null ? p.hf : hf);
    x = x == null ? p.x : x; y = y == null ? p.y : y;
    return cs.map(function (c) { return [c[0] + x, c[1] + y]; });
  }
  function footprint(p) {
    if (puz.kind === "tangram") {
      var pts = tanPts(p.type, p.ang, p.hf), x1 = 1e9, y1 = 1e9, x2 = -1e9, y2 = -1e9;
      pts.forEach(function (q) { x1 = Math.min(x1, q[0]); y1 = Math.min(y1, q[1]); x2 = Math.max(x2, q[0]); y2 = Math.max(y2, q[1]); });
      return { w: x2 - x1, h: y2 - y1, dx: -x1, dy: -y1 };
    }
    var s = cellsSize(pentoCells(p.type, Math.round(p.ang / 90), p.hf));
    return { w: s.w, h: s.h, dx: 0, dy: 0 };
  }
  function slotAbs(i) { var s = puz.slots[i]; return [s.c[0] + B.ox, s.c[1] + B.oy]; }

  /* ---------- Making the pieces and laying out the board ---------- */
  function makePieces() {
    pieces = []; nextId = 1;
    var rightWay = puz.easy || settings.rightWay;
    if (puz.kind === "tangram") {
      puz.order.forEach(function (si, n) {
        var s = puz.slots[si], pose = s.poses[0] || [0, 1];
        var ang, hf;
        if (rightWay) { ang = pose[0] * 45; hf = pose[1]; }
        else { ang = [0, 90, 180, 270][Math.floor(Math.random() * 4)]; hf = 1; }
        if (!rightWay && s.poses.some(function (q) { return q[0] === mod(ang / 45, 8) && q[1] === hf; })) ang += 90; // never start already fitting
        pieces.push({ id: nextId++, type: s.type, ang: ang, hf: hf, x: 0, y: 0, slot: -1, colour: COLOURS[n][0], colourName: COLOURS[n][1] });
      });
    } else {
      puz.sol.forEach(function (s, n) {
        var ang = rightWay ? s.k * 90 : Math.floor(Math.random() * 4) * 90;
        var hf = rightWay ? s.hf : 1;
        var ci = "FILNPTUVWXYZ".indexOf(s.type);
        pieces.push({ id: nextId++, type: s.type, ang: ang, hf: hf, x: 0, y: 0, colour: COLOURS[ci][0], colourName: COLOURS[ci][1] });
      });
    }
  }
  // Shelf packing: pieces in rows inside the free part of the board.
  function pack(region, list, gap, whole) {
    var x = region.x, y = region.y, rowH = 0, out = [];
    for (var i = 0; i < list.length; i++) {
      var f = list[i].f;
      if (x + f.w > region.x + region.w + 0.001) { x = region.x; y += rowH + gap; rowH = 0; }
      if (x + f.w > region.x + region.w + 0.001 || y + f.h > region.y + region.h + 0.001) return null;
      out.push({ p: list[i].p, x: x, y: y });
      x += f.w + gap; if (whole) x = Math.ceil(x - 0.001);
      rowH = Math.max(rowH, f.h); if (whole) rowH = Math.ceil(rowH - 0.001);
    }
    return out;
  }
  // The board fills the space: the shape on one side, the pieces around it, as big as they fit.
  function layout() {
    var wrap = $("board-wrap"), W = wrap.clientWidth, H = wrap.clientHeight;
    if (W < 50 || H < 50 || !puz) return false;
    var tw = puz.w, th = puz.h, m = 1, gap = puz.kind === "tangram" ? 0.6 : 1, whole = puz.kind === "pento";
    var list = pieces.map(function (p) { return { p: p, f: footprint(p) }; })
      .sort(function (a, b) { return b.f.h - a.f.h || b.f.w - a.f.w; });
    var u = Math.min(W / (tw + 2), H / (th + 2), 130);
    for (var tries = 0; tries < 60; tries++, u *= 0.94) {
      var bw = Math.floor(W / u), bh = Math.floor(H / u);
      var opts = [];
      // Shape on the right, pieces on the left.
      var tx = bw - m - tw, ty = Math.floor((bh - th) / 2);
      if (tx >= m && ty >= 0) opts.push({ tx: tx, ty: ty, r: { x: m, y: m, w: tx - 2 * m + 0.4, h: bh - 2 * m } });
      // Shape on top, pieces underneath.
      var tx2 = Math.floor((bw - tw) / 2), ty2 = m;
      if (tx2 >= 0 && ty2 + th <= bh) opts.push({ tx: tx2, ty: ty2, r: { x: m, y: ty2 + th + m, w: bw - 2 * m, h: bh - ty2 - th - 2 * m } });
      for (var i = 0; i < opts.length; i++) {
        var o = opts[i];
        if (o.r.w <= 0 || o.r.h <= 0) continue;
        var spots = pack(o.r, list, gap, whole);
        if (!spots) continue;
        // Centre the pieces in their area.
        var maxX = 0, maxY = 0;
        spots.forEach(function (s) { var f = footprint(s.p); maxX = Math.max(maxX, s.x + f.w); maxY = Math.max(maxY, s.y + f.h); });
        var sx = (o.r.x + o.r.w - maxX) / 2, sy = (o.r.y + o.r.h - maxY) / 2;
        if (whole) { sx = Math.floor(sx); sy = Math.floor(sy); }
        sx = Math.max(0, sx); sy = Math.max(0, sy);
        B.w = bw; B.h = bh; B.ox = o.tx; B.oy = o.ty;
        spots.forEach(function (s) {
          var f = footprint(s.p);
          s.p.x = s.x + sx + f.dx; s.p.y = s.y + sy + f.dy;
        });
        return true;
      }
    }
    // Nothing fits (a tiny screen): pile the pieces under the shape.
    B.w = Math.max(tw + 2, 10); B.h = th + 8; B.ox = 1; B.oy = 1;
    pieces.forEach(function (p, i) { var f = footprint(p); p.x = 1 + (i % 4) * 3 + f.dx; p.y = th + 2 + f.dy; });
    return true;
  }
  function sizeBoard() {
    var wrap = $("board-wrap"), W = wrap.clientWidth, H = wrap.clientHeight;
    if (W < 50 || H < 50) return;
    B.u = Math.max(6, Math.min(W / B.w, H / B.h));
    var svg = $("board");
    svg.setAttribute("viewBox", "0 0 " + B.w * SC + " " + B.h * SC);
    svg.style.width = B.w * B.u + "px"; svg.style.height = B.h * B.u + "px";
    svg.style.setProperty("--cell", B.u + "px");
  }

  /* ---------- Drawing ---------- */
  function el(name, attrs, parent) {
    var e = document.createElementNS(SVGNS, name);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (parent) parent.appendChild(e);
    return e;
  }
  function ptsAttr(pts, ox, oy) { return pts.map(function (p) { return ((p[0] + (ox || 0)) * SC).toFixed(1) + "," + ((p[1] + (oy || 0)) * SC).toFixed(1); }).join(" "); }
  // The outline of a set of squares (edges between a square and an empty neighbour).
  function cellsPath(cells, ox, oy) {
    var set = {}; cells.forEach(function (c) { set[c[0] + "," + c[1]] = true; });
    var d = "";
    cells.forEach(function (c) {
      var x = (c[0] + (ox || 0)) * SC, y = (c[1] + (oy || 0)) * SC;
      if (!set[c[0] + "," + (c[1] - 1)]) d += "M" + x + " " + y + "h" + SC;
      if (!set[(c[0] + 1) + "," + c[1]]) d += "M" + (x + SC) + " " + y + "v" + SC;
      if (!set[c[0] + "," + (c[1] + 1)]) d += "M" + x + " " + (y + SC) + "h" + SC;
      if (!set[(c[0] - 1) + "," + c[1]]) d += "M" + x + " " + y + "v" + SC;
    });
    return d;
  }
  function cellsFill(cells, ox, oy) {
    return cells.map(function (c) { return "M" + (c[0] + (ox || 0)) * SC + " " + (c[1] + (oy || 0)) * SC + "h" + SC + "v" + SC + "h-" + SC + "z"; }).join("");
  }
  function showLines() { return settings.lines === "always" || (settings.lines === "easy" && puz.easy); }
  function drawTarget() {
    var t = $("layer-target"), hl = $("layer-help");
    t.innerHTML = ""; hl.innerHTML = "";
    if (puz.kind === "tangram") {
      // Outlines first, then the fills on top: only the outside edge of the picture shows.
      puz.slots.forEach(function (s) { el("polygon", { "class": "sil-out", points: ptsAttr(s.pts, B.ox, B.oy) }, t); });
      puz.slots.forEach(function (s) { el("polygon", { "class": "sil", points: ptsAttr(s.pts, B.ox, B.oy) }, t); });
      if (showLines()) puz.slots.forEach(function (s) { el("polygon", { "class": "help-line", points: ptsAttr(s.pts, B.ox, B.oy) }, hl); });
    } else {
      el("path", { "class": "sil", d: cellsFill(puz.cells, B.ox, B.oy) }, t);
      el("path", { "class": "sil-grid", d: cellsFill(puz.cells, B.ox, B.oy) }, t);
      el("path", { "class": "sil-edge", d: cellsPath(puz.cells, B.ox, B.oy) }, t);
      if (showLines()) puz.sol.forEach(function (s) { el("path", { "class": "help-line", d: cellsPath(s.cells, B.ox, B.oy) }, hl); });
    }
  }
  var els = {};
  function pieceShape(p, g) {
    // Drawn around 0,0; the group's transform puts it in place.
    g.innerHTML = "";
    if (puz.kind === "tangram") {
      el("polygon", { "class": "face", points: ptsAttr(TAN[p.type].pts), fill: p.colour }, g);
    } else {
      var cs = rowsToCells(PENTO[p.type]), s = cellsSize(cs), ox = -s.w / 2, oy = -s.h / 2;
      el("path", { "class": "face", d: cellsFill(cs, ox, oy), fill: p.colour }, g);
      el("path", { "class": "inner", d: cellsFill(cs, ox, oy) }, g);
      el("path", { "class": "edge", d: cellsPath(cs, ox, oy) }, g);
    }
  }
  function transformFor(p, x, y) {
    x = x == null ? p.x : x; y = y == null ? p.y : y;
    if (puz.kind === "pento") {
      // Pentomino shapes are drawn around the middle of their box; x, y is the box's top left.
      var f = footprint(p); x += f.w / 2; y += f.h / 2;
    }
    return "translate(" + (x * SC).toFixed(1) + "px," + (y * SC).toFixed(1) + "px) scale(" + p.hf + ",1) rotate(" + p.ang + "deg)";
  }
  function isPlaced(p) {
    if (puz.kind === "tangram") return p.slot >= 0;
    return pentoFits(p, p.x, p.y);
  }
  function draw() {
    var layer = $("layer-pieces"), keep = {};
    pieces.forEach(function (p) {
      keep[p.id] = true;
      var g = els[p.id];
      if (!g) {
        g = el("g", { "class": "sp", tabindex: "0", role: "button", "data-id": p.id }, layer);
        pieceShape(p, g);
        g.addEventListener("pointerdown", pieceDown);
        g.addEventListener("keydown", function (e) { if ((e.key === "Enter") && !scan.on) { e.preventDefault(); e.stopPropagation(); choose(byId(Number(g.dataset.id))); } });
        els[p.id] = g;
      }
      g.classList.toggle("selected", p.id === selected);
      g.classList.toggle("placed", isPlaced(p));
      g.setAttribute("aria-label", longName(p) + (isPlaced(p) ? ", in place" : "") + (p.id === selected ? ", chosen" : ""));
      if (!g.classList.contains("lifted")) g.style.transform = transformFor(p);
    });
    Object.keys(els).forEach(function (id) { if (!keep[id]) { els[id].remove(); delete els[id]; } });
    // The chosen piece goes on top.
    var sp = sel(); if (sp && els[sp.id] && layer.lastChild !== els[sp.id]) layer.appendChild(els[sp.id]);
    paintTotal(); paintDock();
  }
  function placedCount() { return pieces.filter(isPlaced).length; }
  function paintTotal() {
    var t = $("total");
    t.innerHTML = puz ? "<b>" + placedCount() + "</b> of " + pieces.length + " in place" : "";
  }

  /* ---------- Fitting ---------- */
  function slotTaken(i, except) { return pieces.some(function (q) { return q !== except && q.slot === i; }); }
  function poseFits(p, slot) { var k = poseK(p); return slot.poses.some(function (q) { return q[0] === k && q[1] === p.hf; }); }
  // Tangram: is the piece close to an empty space of its shape? Returns what happened.
  function tanSnap(p, near) {
    p.slot = -1;
    var best = -1, bd = near * near;
    puz.slots.forEach(function (s, i) {
      if (s.type !== p.type || slotTaken(i, p)) return;
      var d = dist2([p.x, p.y], slotAbs(i));
      if (d < bd) { bd = d; best = i; }
    });
    if (best < 0) return "";
    var s = puz.slots[best], c = slotAbs(best);
    if (!poseFits(p, s)) {
      if (!settings.autoTurn) {
        var turnOnly = s.poses.some(function (q) { return q[1] === p.hf; });
        return turnOnly ? "turn" : "flip";
      }
      // Help: turn (and flip) to the nearest pose that fits.
      var pick = null, pd = 1e9;
      s.poses.forEach(function (q) {
        var a = q[0] * 45, diff = mod(a - p.ang + 180, 360) - 180, cost = Math.abs(diff) + (q[1] === p.hf ? 0 : 1000);
        if (cost < pd) { pd = cost; pick = { ang: p.ang + diff, hf: q[1] }; }
      });
      if (pick) { p.hf = pick.hf; p.ang = pick.ang; }
    }
    p.x = c[0]; p.y = c[1]; p.slot = best;
    return "fit";
  }
  function cellSet(list, except) {
    var set = {};
    list.forEach(function (q) { if (q === except) return; pCells(q).forEach(function (c) { set[c[0] + "," + c[1]] = true; }); });
    return set;
  }
  function inTarget(c) { return !!puz.set[(c[0] - B.ox) + "," + (c[1] - B.oy)]; }
  function pentoFits(p, x, y, others) {
    others = others || cellSet(pieces, p);
    return pCells(p, x, y).every(function (c) { return inTarget(c) && !others[c[0] + "," + c[1]]; });
  }
  // Pentomino: snap to the grid; if most of it is on the shape, nudge it one square to fit.
  function pentoSnap(p) {
    p.x = Math.round(p.x); p.y = Math.round(p.y); clampPiece(p);
    var others = cellSet(pieces, p);
    if (pentoFits(p, p.x, p.y, others)) return "fit";
    var on = pCells(p).filter(inTarget).length;
    if (on < 3) return "";
    var tries = [[0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]];
    for (var i = 0; i < tries.length; i++) {
      if (pentoFits(p, p.x + tries[i][0], p.y + tries[i][1], others)) { p.x += tries[i][0]; p.y += tries[i][1]; return "fit"; }
    }
    var turned = false;
    // Would it fit here turned or flipped? (a gentle hint)
    for (var k = 0; k < 4 && !turned; k++) for (var hf = 1; hf >= -1 && !turned; hf -= 2) {
      var cs = pentoCells(p.type, k, hf), sz = cellsSize(cs);
      for (var dx = -1; dx <= 1 && !turned; dx++) for (var dy = -1; dy <= 1 && !turned; dy++) {
        var x = p.x + dx, y = p.y + dy;
        if (cs.every(function (c) { var a = [c[0] + x, c[1] + y]; return inTarget(a) && !others[a[0] + "," + a[1]]; })) turned = hf === p.hf ? "turn" : "flip";
      }
      void sz;
    }
    return turned || "";
  }
  function clampPiece(p) {
    var f = footprint(p);
    var minX = f.dx, minY = f.dy, maxX = B.w - f.w + f.dx, maxY = B.h - f.h + f.dy;
    p.x = Math.max(minX, Math.min(maxX, p.x)); p.y = Math.max(minY, Math.min(maxY, p.y));
    if (puz.kind === "pento") { p.x = Math.round(p.x); p.y = Math.round(p.y); }
  }
  // After any move, turn or flip: snap, say what happened, check for a finished puzzle.
  function settle(p, how) {
    var res = puz.kind === "tangram" ? tanSnap(p, how === "drop" ? 0.9 : 0.8) : pentoSnap(p);
    changed();
    var g = els[p.id];
    if (res === "fit") {
      sfx.fit();
      if (g && !settings.calm) { g.classList.remove("snap"); void g.getBoundingClientRect(); g.classList.add("snap"); setTimeout(function () { g.classList.remove("snap"); }, 500); }
      if (checkSolved()) return res;
      speak(puz.kind === "tangram" ? "It fits!" : "It fits.");
      if (puz.kind === "tangram" && selected === p.id) select(null, true);
    } else if (res === "turn" || res === "flip") {
      sfx.almost();
      speak(res === "turn" ? "Almost! Try turning it." : "Almost! Try flipping it.");
    }
    return res;
  }
  function checkSolved() {
    if (solved) return true;
    var done;
    if (puz.kind === "tangram") done = puz.slots.every(function (s, i) { return slotTaken(i, null); });
    else { var set = cellSet(pieces, null); done = puz.cells.every(function (c) { return set[(c[0] + B.ox) + "," + (c[1] + B.oy)]; }); }
    if (!done) return false;
    solved = true; selected = null;
    sfx.win();
    var name = puz.def.name;
    speak((/rectangle|square/i.test(name) && puz.kind === "pento" ? "You filled the " : "You made the ") + name.toLowerCase() + "! You did it!");
    $("done-text").textContent = "You did it! " + name + " is finished.";
    markSolved(puz.def.id);
    burst();
    setMode("done"); draw();
    return true;
  }
  function burst() {
    if (settings.calm) return;
    var r = $("board").getBoundingClientRect(), wr = $("board-wrap").getBoundingClientRect();
    var b = document.createElement("div"); b.className = "burst";
    b.style.left = (r.left - wr.left + (B.ox + puz.w / 2) * B.u) + "px"; b.style.top = (r.top - wr.top + (B.oy + puz.h / 2) * B.u) + "px";
    for (var i = 0; i < 14; i++) {
      var s = document.createElement("i"), a = (i / 14) * Math.PI * 2, d = 90 + Math.random() * 90;
      s.style.setProperty("--dx", Math.cos(a) * d + "px"); s.style.setProperty("--dy", Math.sin(a) * d + "px");
      b.appendChild(s);
    }
    $("board-wrap").appendChild(b);
    setTimeout(function () { b.remove(); }, 1100);
  }

  /* ---------- Undo and keeping the board ---------- */
  var history = [];
  function snapshot() { return JSON.stringify(pieces); }
  function remember() { history.push(snapshot()); if (history.length > 80) history.shift(); $("btn-undo").disabled = false; }
  function keep() {
    if (!puz) return;
    try { sessionStorage.setItem(BOARD_STORE, JSON.stringify({ id: puz.def.id, pieces: pieces, B: { w: B.w, h: B.h, ox: B.ox, oy: B.oy }, solved: solved })); } catch (e) { /* ignore */ }
  }
  function changed() { keep(); draw(); }
  $("btn-undo").addEventListener("click", function () {
    if (!history.length) return;
    pieces = JSON.parse(history.pop());
    if (solved) { solved = false; }
    if (selected != null && !sel()) selected = null;
    sfx.away(); say("Undone.");
    $("btn-undo").disabled = !history.length;
    setMode(sel() ? "actions" : "idle");
    changed();
  });
  function solvedList() { try { return JSON.parse(sessionStorage.getItem(SOLVED_STORE) || "[]"); } catch (e) { return []; } }
  function markSolved(id) { var l = solvedList(); if (l.indexOf(id) < 0) l.push(id); try { sessionStorage.setItem(SOLVED_STORE, JSON.stringify(l)); } catch (e) { /* ignore */ } }

  /* ---------- Modes: picker, idle (choose a piece), actions, move, spots, done ---------- */
  var mode = "picker", pickerKind = "";
  function setMode(m) {
    var was = mode; mode = m;
    if (m !== "move") hideGhost();
    if (m !== "spots") clearSpots();
    $("board").classList.toggle("moving", m === "move");
    paintDock();
    if (was !== m) resetScan();
  }
  function select(p, quiet) {
    selected = p ? p.id : null;
    if (p && !quiet) { sfx.pick(); say(longName(p) + " chosen."); }
    setMode(p ? "actions" : "idle");
    draw();
  }
  function choose(p) {
    if (!p || mode === "done") return;
    if (mode === "move" && p.id !== selected) return;
    audio(); select(p);
  }
  function paintDock() {
    if (mode === "picker") return;
    var p = sel();
    if ((mode === "actions" || mode === "move" || mode === "spots") && !p) mode = "idle";
    $("dock-idle").hidden = mode !== "idle";
    $("dock-actions").hidden = mode !== "actions";
    $("dock-move").hidden = mode !== "move";
    $("dock-spots").hidden = mode !== "spots";
    $("dock-done").hidden = mode !== "done";
    var hint = document.querySelector('#dock-actions [data-do="hint"]');
    hint.hidden = !settings.hints;
    var flip = document.querySelector('#dock-actions [data-do="flip"]');
    // A piece that looks the same flipped (most triangles, the square, I T U V W X) still flips: fine.
    flip.hidden = false;
    $("dock-hint").textContent = puz && puz.kind === "pento" ? "Drag a piece onto the shape, or tap a piece to choose it. Fill every square." : "Drag a piece onto the shape, or tap a piece to choose it.";
    $("move-hint").textContent = Number(settings.dwell) ? "Or look at the spot where it should go." : "Or tap the spot where it should go.";
  }

  /* ---------- Actions ---------- */
  function doAction(what) {
    var p = sel(); if (!p) { setMode("idle"); return; }
    if (what === "move") { setMode("move"); speak("Move"); draw(); return; }
    if (what === "done") { select(null); return; }
    if (what === "spots") { showSpots(p); return; }
    if (what === "hint") { showWhere(p); return; }
    if (what === "right" || what === "left" || what === "flip") {
      remember();
      if (puz.kind === "pento") { var f0 = footprint(p), cx = p.x + f0.w / 2, cy = p.y + f0.h / 2; }
      if (what === "flip") { p.hf = -p.hf; sfx.flip(); }
      else { p.ang += (what === "right" ? 1 : -1) * turnStep() * p.hf; sfx.turn(); }
      if (puz.kind === "pento") { var f1 = footprint(p); p.x = Math.round(cx - f1.w / 2); p.y = Math.round(cy - f1.h / 2); }
      clampPiece(p);
      var res = settle(p, "turn");
      if (res !== "fit" && res !== "turn" && res !== "flip") say(what === "flip" ? "Flipped." : "Turned.");
      return;
    }
  }
  document.querySelectorAll("#dock-actions [data-do]").forEach(function (b) {
    b.addEventListener("click", function () { audio(); doAction(b.dataset.do); });
  });
  $("btn-tell").addEventListener("click", function () { audio(); speak(describe()); });
  function describe() {
    var n = placedCount(), left = pieces.filter(function (p) { return !isPlaced(p); });
    var out = puz.def.name + ". " + n + " of " + pieces.length + " pieces " + (n === 1 ? "is" : "are") + " in place.";
    if (left.length && left.length <= 4) out += " Still to go: " + left.map(longName).join(", ") + ".";
    if (puz.kind === "pento") {
      var set = cellSet(pieces, null), empty = puz.cells.filter(function (c) { return !set[(c[0] + B.ox) + "," + (c[1] + B.oy)]; }).length;
      out += " " + empty + (empty === 1 ? " square is" : " squares are") + " still empty.";
    }
    return out;
  }

  // "Show me where": the space glows for a moment.
  function showWhere(p) {
    var layer = $("layer-hint"); layer.innerHTML = "";
    var shape = null, needTurn = false;
    if (puz.kind === "tangram") {
      var best = -1, bd = 1e9;
      puz.slots.forEach(function (s, i) {
        if (s.type !== p.type || slotTaken(i, p)) return;
        var d = dist2([p.x, p.y], slotAbs(i)); if (d < bd) { bd = d; best = i; }
      });
      if (best < 0) { speak("It is already in place."); return; }
      shape = el("polygon", { "class": "hint-shape", points: ptsAttr(puz.slots[best].pts, B.ox, B.oy) }, layer);
      needTurn = !poseFits(p, puz.slots[best]);
    } else {
      var s = puz.sol.filter(function (q) { return q.type === p.type; })[0];
      if (!s) return;
      shape = el("path", { "class": "hint-shape", d: cellsFill(s.cells, B.ox, B.oy) }, layer);
      var mine = pCells(p, 0, 0), want = pentoCells(s.type, s.k, s.hf);
      needTurn = !samePts(mine, want);
    }
    shape.style.setProperty("--c", p.colour);
    speak("It goes here." + (needTurn ? " Turn or flip it to fit." : ""));
    clearTimeout(showWhere.t);
    showWhere.t = setTimeout(function () { layer.innerHTML = ""; }, 3000);
  }

  /* ---------- Moving ---------- */
  var DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  function step(dir) {
    var p = sel(); if (!p) return;
    var d = DIRS[dir], ox = p.x, oy = p.y;
    var nx = p.x + d[0], ny = p.y + d[1];
    var t = { x: nx, y: ny }; var f = footprint(p);
    if (nx - f.dx < -0.001 || ny - f.dy < -0.001 || nx - f.dx + f.w > B.w + 0.001 || ny - f.dy + f.h > B.h + 0.001) { sfx.bump(); say("Edge of the board."); return; }
    remember(); p.x = t.x; p.y = t.y; sfx.step(); say(dir);
    void ox; void oy;
    var res = settle(p, "step");
    if (res === "fit" && puz.kind === "tangram" && !solved) { /* back to choosing */ }
  }
  function moveTo(p, x, y) {
    remember(); p.x = x; p.y = y; clampPiece(p); sfx.plop();
    settle(p, "drop");
  }
  document.querySelectorAll("#dock-move [data-dir]").forEach(function (b) {
    b.addEventListener("click", function () {
      audio();
      if (b.dataset.dir === "done") { setMode(sel() ? "actions" : "idle"); draw(); return; }
      step(b.dataset.dir);
    });
  });

  // Board point (in squares) from a pointer event.
  function boardPoint(e) {
    var r = $("board").getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * B.w, y: (e.clientY - r.top) / r.height * B.h };
  }
  // Where a piece would go when put at a point (its middle there).
  function spotFor(p, pt) {
    var f = footprint(p), x, y;
    if (puz.kind === "tangram") { x = pt.x; y = pt.y; }
    else { x = Math.round(pt.x - f.w / 2); y = Math.round(pt.y - f.h / 2); }
    var q = { type: p.type, ang: p.ang, hf: p.hf, x: x, y: y };
    clampPiece(q);
    return { x: q.x, y: q.y };
  }
  var ghostEl = null;
  function showGhost(p, x, y, cls) {
    var layer = $("layer-ghost");
    if (!ghostEl) { ghostEl = el("g", { "class": "ghost-piece" }, layer); }
    ghostEl.setAttribute("class", "ghost-piece" + (cls ? " " + cls : ""));
    if (ghostEl.dataset.for !== String(p.id) + puz.def.id) { pieceShape(p, ghostEl); ghostEl.dataset.for = String(p.id) + puz.def.id; }
    ghostEl.style.transform = transformFor(p, x, y);
    ghostEl.style.display = "";
  }
  var gaze = { key: "", start: 0, raf: 0, bar: null, used: "" };
  function hideGhost() { if (ghostEl) ghostEl.style.display = "none"; cancelAnimationFrame(gaze.raf); gaze.key = ""; removeBar(); }
  function removeBar() { if (gaze.bar) { gaze.bar.remove(); gaze.bar = null; } }
  $("board").addEventListener("pointermove", function (e) {
    if (mode !== "move" || drag) return;
    var p = sel(); if (!p) return;
    if (e.pointerType === "touch") return;
    var s = spotFor(p, boardPoint(e)), key = s.x.toFixed(1) + "," + s.y.toFixed(1);
    if (Math.abs(s.x - p.x) < 0.3 && Math.abs(s.y - p.y) < 0.3) { hideGhost(); return; }
    showGhost(p, s.x, s.y);
    if (!dwellMs()) return;
    if (puz.kind === "tangram") key = Math.round(s.x) + "," + Math.round(s.y);
    if (key === gaze.key) return;
    cancelAnimationFrame(gaze.raf); removeBar();
    gaze.key = key; gaze.start = performance.now();
    if (key === gaze.used) return;
    gaze.bar = floatingBar(e.clientX - 40, e.clientY + 26, 80);
    (function frame() {
      var f = (performance.now() - gaze.start) / dwellMs();
      if (!gaze.bar) return;
      gaze.bar.firstChild.style.transform = "scaleX(" + Math.min(1, f) + ")";
      if (f >= 1) { gaze.used = key; var q = sel(); hideGhost(); if (q && mode === "move") { moveTo(q, s.x, s.y); if (mode === "move") { setMode(sel() ? "actions" : "idle"); draw(); } } return; }
      gaze.raf = requestAnimationFrame(frame);
    })();
  });
  $("board").addEventListener("pointerleave", function () { if (mode === "move") hideGhost(); });
  $("board").addEventListener("click", function (e) {
    if (e.target.closest && e.target.closest(".sp")) return;
    if (Date.now() - dragEndedAt < 400) return;
    if (mode === "move") {
      var p = sel(); if (!p || e.detail === 0) return;
      var s = spotFor(p, boardPoint(e));
      hideGhost(); moveTo(p, s.x, s.y);
      if (mode === "move") { setMode(sel() ? "actions" : "idle"); draw(); }
      return;
    }
    if (scan.on && !e.detail) return;
    if (sel() && mode !== "spots") select(null, true);
  });

  /* ---------- Put it in a space (switch friendly) ---------- */
  var spots = [];
  function spotList(p) {
    var out = [];
    if (puz.kind === "tangram") {
      puz.slots.forEach(function (s, i) {
        if (s.type !== p.type || slotTaken(i, p)) return;
        var c = slotAbs(i); out.push({ x: c[0], y: c[1] });
      });
    } else {
      var others = cellSet(pieces, p), f = footprint(p);
      for (var y = B.oy - f.h + 1; y < B.oy + puz.h; y++) for (var x = B.ox - f.w + 1; x < B.ox + puz.w; x++) {
        if (pentoFits(p, x, y, others)) out.push({ x: x, y: y });
      }
    }
    return out.sort(function (a, b) { return a.y - b.y || a.x - b.x; }).slice(0, 60);
  }
  function showSpots(p) {
    spots = spotList(p);
    if (!spots.length) {
      sfx.bump();
      speak(puz.kind === "tangram" ? "There is no empty space for this piece." : "It does not fit in any space this way round. Try turning or flipping it.");
      return;
    }
    $("spots-hint").textContent = spots.length === 1 ? "There is 1 space. Press to put it there." : "There are " + spots.length + " spaces. Press when the piece is in the right one.";
    setMode("spots");
    speak(spots.length === 1 ? "1 space." : spots.length + " spaces.");
    draw();
  }
  function clearSpots() { spots = []; }
  function putInSpot(i) {
    var p = sel(), s = spots[i]; if (!p || !s) return;
    remember(); p.x = s.x; p.y = s.y; sfx.plop();
    hideGhost();
    var res = settle(p, "spot");
    if (solved) return;
    if (res === "fit") { if (puz.kind === "pento") select(null, true); else if (mode === "spots") setMode("idle"); }
    else { setMode("actions"); speak("Turn or flip it until it fits."); }
    draw();
  }
  $("btn-spots-back").addEventListener("click", function () { hideGhost(); setMode("actions"); draw(); });

  /* ---------- Touch and mouse: drag ---------- */
  var drag = null, dragEndedAt = 0, pieceTapAt = 0;
  function pieceDown(e) {
    if (drag || (e.pointerType === "mouse" && e.button !== 0) || mode === "done") return;
    var g = e.currentTarget, p = byId(Number(g.dataset.id)); if (!p) return;
    if (mode === "move" && p.id !== selected) return;
    var pt = boardPoint(e);
    drag = { p: p, g: g, id: e.pointerId, sx: e.clientX, sy: e.clientY, dx: pt.x - p.x, dy: pt.y - p.y, moved: false };
    try { g.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
    e.preventDefault();
    audio();
  }
  document.addEventListener("pointermove", function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved) {
      if (Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) < 10) return;
      drag.moved = true; remember();
      drag.g.classList.add("lifted"); $("layer-pieces").appendChild(drag.g);
      hideGhost(); stopDwell();
    }
    var pt = boardPoint(e);
    drag.x = pt.x - drag.dx; drag.y = pt.y - drag.dy;
    drag.g.style.transform = transformFor(drag.p, drag.x, drag.y);
  });
  function endDrag(e, cancelled) {
    if (!drag || e.pointerId !== drag.id) return;
    var d = drag; drag = null;
    if (!d.moved) { if (!cancelled) { pieceTapAt = Date.now(); choose(d.p); } return; }
    dragEndedAt = Date.now();
    d.g.classList.remove("lifted");
    if (cancelled) { history.pop(); $("btn-undo").disabled = !history.length; draw(); return; }
    var p = d.p;
    p.x = d.x; p.y = d.y; clampPiece(p);
    sfx.plop();
    selected = p.id;
    if (mode !== "actions") setMode("actions");
    settle(p, "drop");
  }
  document.addEventListener("pointerup", function (e) { endDrag(e, false); });
  document.addEventListener("pointercancel", function (e) { endDrag(e, true); });

  /* ---------- Start over, puzzles ---------- */
  var restartTimer = null;
  $("btn-restart").addEventListener("click", function () {
    if (!puz) return;
    if (history.length && !solved && !restartTimer) {
      $("restart-label").textContent = "Press again to start over";
      $("btn-restart").classList.add("btn-go");
      restartTimer = setTimeout(resetRestart, 3000);
      return;
    }
    resetRestart();
    startPuzzle(puz.def, true);
    sfx.away(); speak("Start over.");
  });
  function resetRestart() { clearTimeout(restartTimer); restartTimer = null; $("restart-label").textContent = "Start over"; $("btn-restart").classList.remove("btn-go"); }
  $("btn-puzzles").addEventListener("click", function () { showPicker(puz ? puz.kind : ""); });
  $("btn-more").addEventListener("click", function () { showPicker(puz ? puz.kind : ""); });
  $("btn-again").addEventListener("click", function () { startPuzzle(puz.def, true); });
  $("btn-next").addEventListener("click", function () {
    var list = puz.kind === "tangram" ? DATA.tangram : DATA.pento;
    var i = list.indexOf(puz.def);
    startPuzzle(list[(i + 1) % list.length], true);
    speak(puz.def.name);
  });

  /* ---------- Picker ---------- */
  function thumb(def) {
    var svg = document.createElementNS(SVGNS, "svg"), p = prep(def);
    var pad = 0.4;
    svg.setAttribute("viewBox", (-pad * SC) + " " + (-pad * SC) + " " + (p.w + 2 * pad) * SC + " " + (p.h + 2 * pad) * SC);
    svg.setAttribute("aria-hidden", "true");
    if (p.kind === "tangram") ["sil-out", "sil"].forEach(function (c) { p.slots.forEach(function (s) { el("polygon", { "class": c, points: ptsAttr(s.pts) }, svg); }); });
    else { el("path", { "class": "sil", d: cellsFill(p.cells) }, svg); el("path", { "class": "sil-grid", d: cellsFill(p.cells) }, svg); el("path", { "class": "sil-edge", d: cellsPath(p.cells) }, svg); }
    return svg;
  }
  function showPicker(kind) {
    puz = null; pieces = []; selected = null; solved = false; history = [];
    Object.keys(els).forEach(function (id) { els[id].remove(); delete els[id]; });
    pickerKind = kind || "";
    $("picker").hidden = false; $("board-wrap").hidden = true; $("dock").hidden = true;
    ["btn-puzzles", "btn-undo", "btn-restart"].forEach(function (id) { $(id).hidden = true; });
    $("title").textContent = "Shapes mat"; document.title = "Shapes mat - Math Playground";
    $("total").innerHTML = "";
    $("kinds").hidden = !!pickerKind; $("cards").hidden = !pickerKind;
    $("picker-title").textContent = !pickerKind ? "Pick a puzzle" : pickerKind === "tangram" ? "Tangrams" : "Pentominoes";
    if (pickerKind) {
      var cards = $("cards"); cards.innerHTML = "";
      var list = pickerKind === "tangram" ? DATA.tangram : DATA.pento, done = solvedList();
      var groups = pickerKind === "tangram" ? [["Easy", function (d) { return d.easy; }], ["All 7 pieces", function (d) { return !d.easy; }]]
        : [["Rectangles", function (d) { return /rect|square/i.test(d.name); }], ["Pictures", function (d) { return !/rect|square/i.test(d.name); }]];
      groups.forEach(function (gr) {
        var h = document.createElement("h3"); h.className = "cards-head"; h.textContent = gr[0]; cards.appendChild(h);
        list.filter(gr[1]).forEach(function (def) {
          var b = document.createElement("button"); b.type = "button"; b.className = "pz-card" + (done.indexOf(def.id) >= 0 ? " done" : "");
          var art = document.createElement("span"); art.className = "pz-art"; art.appendChild(thumb(def));
          var n = pieceCount(def);
          b.appendChild(art);
          b.insertAdjacentHTML("beforeend", '<span class="pz-name"></span><span class="pz-about">' + n + " pieces</span>");
          b.querySelector(".pz-name").textContent = def.name;
          b.setAttribute("aria-label", def.name + ", " + n + " pieces" + (done.indexOf(def.id) >= 0 ? ", done" : ""));
          b.addEventListener("click", function () { audio(); sfx.pick(); speak(def.name); startPuzzle(def, true); });
          cards.appendChild(b);
        });
      });
      var back = document.createElement("button"); back.type = "button"; back.className = "btn big pz-back"; back.id = "btn-picker-back";
      back.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Back</span>';
      back.addEventListener("click", function () { showPicker(""); });
      cards.appendChild(back);
    }
    setUrl(pickerKind ? { kind: pickerKind } : {});
    try { sessionStorage.removeItem(BOARD_STORE); } catch (e) { /* ignore */ }
    mode = ""; setMode("picker");
  }
  document.querySelectorAll("#kinds [data-kind]").forEach(function (b) {
    b.addEventListener("click", function () { audio(); sfx.pick(); speak(b.querySelector(".mat-name").textContent); showPicker(b.dataset.kind); });
  });
  function setUrl(params) {
    try {
      var q = new URLSearchParams(location.search);
      q.delete("p"); q.delete("kind");
      Object.keys(params).forEach(function (k) { q.set(k, params[k]); });
      var s = q.toString();
      window.history.replaceState(null, "", location.pathname + (s ? "?" + s : ""));
    } catch (e) { /* ignore */ }
  }

  /* ---------- Starting a puzzle ---------- */
  function startPuzzle(def, fresh, savedState) {
    puz = prep(def); solved = false; selected = null; history = []; $("btn-undo").disabled = true; resetRestart();
    Object.keys(els).forEach(function (id) { els[id].remove(); delete els[id]; });
    if (ghostEl) { ghostEl.remove(); ghostEl = null; }
    $("layer-hint").innerHTML = "";
    $("picker").hidden = true; $("board-wrap").hidden = false; $("dock").hidden = false;
    ["btn-puzzles", "btn-undo", "btn-restart"].forEach(function (id) { $(id).hidden = false; });
    $("title").textContent = def.name;
    document.title = def.name + " - Shapes mat";
    root.dataset.kind = puz.kind;
    setUrl({ p: def.id });
    if (savedState && !fresh) {
      pieces = savedState.pieces; B.w = savedState.B.w; B.h = savedState.B.h; B.ox = savedState.B.ox; B.oy = savedState.B.oy;
      pieces.forEach(function (p) { nextId = Math.max(nextId, p.id + 1); });
      solved = !!savedState.solved;
    } else {
      makePieces();
      layout();
    }
    sizeBoard(); drawTarget();
    mode = "";
    setMode(solved ? "done" : "idle"); changed();
  }

  /* ---------- Fit the board to the screen ---------- */
  var stage = $("stage");
  function fit() {
    stage.classList.toggle("portrait", window.innerWidth < window.innerHeight * 1.05);
    if (!puz) return;
    if (!history.length && !solved && !drag) {
      // Nothing moved yet: lay the board out again for the new screen shape.
      var before = JSON.stringify([B.w, B.h]);
      layout();
      if (JSON.stringify([B.w, B.h]) !== before) drawTarget();
      draw();
    }
    sizeBoard();
  }
  if (window.ResizeObserver) new ResizeObserver(function () { fit(); }).observe($("board-wrap"));
  window.addEventListener("resize", fit);

  /* ---------- Switch scanning ----------
     The light steps through what can be picked now: the puzzles, the pieces, the actions for the
     chosen piece, the Move arrows, or the spaces a piece could go. A press picks the lit one.
     After a pick that stays on the same screen (Turn, an arrow) the light stays put, so another
     press does it again. The light starts on the first press (or by itself, a setting). */
  var scan = { on: false, timer: null, items: [], i: -1, laps: 0 };
  function autoScan() { return settings.autoLight || faceOn; }
  function twoSwitch() { return settings.switches === "two"; }
  function visible(e) { return e && !e.hidden && !e.disabled && (e instanceof SVGElement || e.offsetParent !== null); }
  function btnItem(b) { return { el: b, name: function () { return b.classList.contains("mat-tile") ? b.querySelector(".mat-name").textContent : (b.getAttribute("aria-label") || b.textContent.trim()); }, press: function () { b.click(); } }; }
  function scanList() {
    var list = [];
    if (openPanel) return list;
    if (mode === "picker") {
      var btns = pickerKind ? $("cards").querySelectorAll("button") : $("kinds").querySelectorAll("button");
      list = Array.prototype.slice.call(btns).filter(visible).map(btnItem);
    } else if (mode === "idle") {
      var ps = pieces.slice().sort(function (a, b) { return (isPlaced(a) - isPlaced(b)) || a.y - b.y || a.x - b.x; });
      if (puz.kind === "tangram") ps = ps.filter(function (p) { return !isPlaced(p); });
      list = ps.map(function (p) { return { el: els[p.id], name: function () { return longName(p); }, press: function () { choose(p); } }; });
      list.push(btnItem($("btn-tell")));
    } else if (mode === "actions") list = Array.prototype.slice.call(document.querySelectorAll("#dock-actions [data-do]")).filter(visible).map(btnItem);
    else if (mode === "move") list = Array.prototype.slice.call(document.querySelectorAll("#dock-move [data-dir]")).map(btnItem);
    else if (mode === "spots") {
      list = spots.map(function (s, i) {
        return { el: null, spot: s, name: function () { return "Space " + (i + 1); }, press: function () { putInSpot(i); } };
      });
      list.push(btnItem($("btn-spots-back")));
    } else if (mode === "done") list = ["btn-next", "btn-again", "btn-more"].map(function (id) { return btnItem($(id)); });
    return list.filter(function (it) { return it.spot || visible(it.el); });
  }
  function paintScanLight(i) {
    document.querySelectorAll(".is-scan").forEach(function (e) { e.classList.remove("is-scan"); });
    scan.i = i;
    var it = scan.items[i];
    if (mode === "spots") { var p = sel(); if (it && it.spot && p) showGhost(p, it.spot.x, it.spot.y, "is-scan-ghost"); else hideGhost(); }
    if (it && it.el) it.el.classList.add("is-scan");
  }
  function announceScan() {
    var it = scan.items[scan.i]; if (!it) return;
    if (!settings.sayChoices) { sfx.tick(); return; }
    speak(it.name());
  }
  function scanSpeed() { return Math.max(0.5, (window.FaceSwitch && window.FaceSwitch.scanSeconds()) || Number(settings.scanSeconds) || 2) * 1000; }
  function runScanTimer() { clearInterval(scan.timer); scan.timer = null; if (!twoSwitch()) scan.timer = setInterval(scanTick, scanSpeed()); }
  function stopScan() { clearInterval(scan.timer); scan.timer = null; scan.on = false; paintScanLight(-1); }
  function advance() {
    if (!scan.items.length) return;
    var i = scan.i + 1;
    if (i >= scan.items.length) {
      i = 0; scan.laps += 1;
      if (scan.laps >= 4 && !twoSwitch()) {
        stopScan();
        $("scan-hint").textContent = "Press the switch to start the light again.";
        $("scan-hint").hidden = false;
        return;
      }
    }
    paintScanLight(i); announceScan();
  }
  function scanTick() {
    if (openPanel || drag) return;
    if (window.FaceSwitch && window.FaceSwitch.holdsScan()) return;
    advance();
  }
  function startLight(first) {
    scan.items = scanList(); scan.laps = 0; scan.on = true; $("scan-hint").hidden = true;
    if (!scan.items.length) { paintScanLight(-1); return; }
    if (first) { paintScanLight(0); announceScan(); } else paintScanLight(-1);
    runScanTimer();
  }
  function resetScan() {
    var wasOn = scan.on;
    clearInterval(scan.timer); scan.timer = null; scan.items = []; paintScanLight(-1); $("scan-hint").hidden = true;
    if (wasOn) { setTimeout(function () { startLight(true); }, 60); return; }
    scan.on = false;
    if (autoScan()) setTimeout(function () { if (!scan.on) startLight(false); }, 400);
  }
  function scanSelect() {
    if (openPanel) return;
    if (!scan.on || scan.i < 0) { startLight(true); return; }
    var it = scan.items[scan.i]; if (!it || (!it.spot && !visible(it.el))) { startLight(true); return; }
    var before = mode, idx = scan.i;
    scan.laps = 0;
    it.press();
    if (mode === before && before !== "idle" && before !== "picker" && before !== "spots") {
      setTimeout(function () {
        scan.items = scanList(); scan.on = true;
        paintScanLight(Math.min(idx, scan.items.length - 1));
        runScanTimer();
      }, 30);
    } else if (mode === before) {
      setTimeout(function () { startLight(true); }, 60);
    }
  }
  function scanStep() {
    if (openPanel) return;
    if (!scan.on || scan.i < 0) { startLight(true); return; }
    scan.laps = 0; advance();
  }
  if (window.FaceSwitch) window.FaceSwitch.setScanner({
    items: function () { return window.FaceSwitch.mode() === "step" ? (scan.items.length ? scan.items.map(function (it) { return it.el; }) : (scan.items = scanList()).map(function (it) { return it.el; })) : []; },
    index: function () { return scan.i; },
    go: function (i) { scan.on = true; paintScanLight(i); announceScan(); },
    select: function () { scanSelect(); },
    resume: function () { if (scan.items.length) runScanTimer(); }
  });
  if (window.FaceSwitch && window.FaceSwitch.setListening) window.FaceSwitch.setListening(function () { return !openPanel; });

  /* ---------- Keyboard and switch ---------- */
  var keyNav = false;
  document.addEventListener("pointerdown", function () { keyNav = false; }, true);
  document.addEventListener("click", function (e) {
    if (keyNav || openPanel) return;
    var b = e.target.closest && e.target.closest("#app button");
    if (b && e.detail !== 0) setTimeout(function () { if (document.activeElement === b) b.blur(); }, 0);
  }, true);
  document.addEventListener("keydown", function (e) {
    if (openPanel) { if (e.key === "Escape") closePanel(); return; }
    if (e.key === "Tab") { keyNav = true; return; }
    var onButton = e.target && e.target.closest && e.target.closest("button, a, select, input, .sp");
    if (e.key === " " || e.key === "Enter") {
      if (onButton && keyNav && e.isTrusted && !scan.on) return;
      e.preventDefault();
      if (e.repeat) return;
      audio();
      if (twoSwitch() && e.key === " ") scanStep(); else scanSelect();
      return;
    }
    var p = sel();
    if (!p || !puz) return;
    var k = e.key;
    if (k.indexOf("Arrow") === 0 && DIRS[k.replace("Arrow", "").toLowerCase()]) { e.preventDefault(); step(k.replace("Arrow", "").toLowerCase()); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var map = { r: "right", t: "right", e: "left", f: "flip", s: "spots", h: "hint", m: "move" };
    if (map[k.toLowerCase()]) { e.preventDefault(); if (map[k.toLowerCase()] === "hint" && !settings.hints) return; doAction(map[k.toLowerCase()]); return; }
    if (k === "Escape") { e.preventDefault(); if (mode === "move" || mode === "spots") { setMode("actions"); draw(); } else select(null, true); }
  });
  $("app").addEventListener("click", function (e) {
    if (!scan.on || drag) return;
    if (e.target.closest && e.target.closest("button, a, .shape-board, .overlay")) return;
    scanSelect();
  });

  /* ---------- Eye gaze: look at a button or piece to press it ---------- */
  var dwell = { el: null, start: 0, raf: 0, bar: null, used: null };
  function dwellMs() { return (Number(settings.dwell) || 0) * 1000; }
  function floatingBar(x, y, w) {
    var b = document.createElement("div"); b.className = "dwell-float"; b.setAttribute("aria-hidden", "true");
    b.style.left = x + "px"; b.style.top = y + "px"; b.style.width = w + "px";
    b.appendChild(document.createElement("span"));
    document.body.appendChild(b);
    return b;
  }
  function dwellTarget(t) {
    if (!t || !t.closest) return null;
    var e = t.closest("button, a.btn, .sp");
    if (!e || e.disabled || e.closest(".overlay") || !e.closest("#app")) return null;
    if (e.classList.contains("sp") && (mode === "move" || Number(e.dataset.id) === selected)) return null;
    return e;
  }
  function stopDwell() { cancelAnimationFrame(dwell.raf); if (dwell.bar) dwell.bar.remove(); dwell.el = null; dwell.bar = null; }
  function dwellFrame() {
    if (!dwell.el) return;
    var f = (performance.now() - dwell.start) / dwellMs();
    dwell.bar.firstChild.style.transform = "scaleX(" + Math.min(1, f) + ")";
    if (f >= 1) {
      var e = dwell.el; stopDwell(); dwell.used = e; audio();
      if (e.classList.contains("sp")) choose(byId(Number(e.dataset.id))); else e.click();
      return;
    }
    dwell.raf = requestAnimationFrame(dwellFrame);
  }
  document.addEventListener("pointerover", function (e) {
    if (!dwellMs() || e.pointerType === "touch" || openPanel || drag) return;
    var t = dwellTarget(e.target);
    if (t === dwell.el) return;
    stopDwell();
    if (!t || t === dwell.used) return;
    dwell.el = t; dwell.start = performance.now();
    var r = t.getBoundingClientRect();
    dwell.bar = floatingBar(r.left, r.bottom - 10, r.width);
    dwell.raf = requestAnimationFrame(dwellFrame);
  });
  document.addEventListener("pointerout", function (e) {
    var from = dwellTarget(e.target), to = dwellTarget(e.relatedTarget);
    if (from && from !== to) { if (from === dwell.el) stopDwell(); if (from === dwell.used) dwell.used = null; }
  });

  /* ---------- Teacher settings ---------- */
  var openPanel = null, opener = null;
  function showPanel() {
    openPanel = $("panel-settings"); opener = document.activeElement;
    openPanel.hidden = false;
    clearInterval(scan.timer); scan.timer = null; stopDwell();
    $("settings-title").focus();
  }
  function closePanel() {
    if (!openPanel) return;
    openPanel.hidden = true; openPanel = null;
    if (opener && opener.focus && keyNav) opener.focus();
    if (puz) { drawTarget(); draw(); }
    scan.on = false; resetScan();
  }
  document.querySelectorAll("[data-close]").forEach(function (b) { b.addEventListener("click", closePanel); });
  $("panel-settings").addEventListener("click", function (e) { if (e.target === this) closePanel(); });
  $("btn-settings").addEventListener("click", showPanel);
  function bindSelect(id, key, num, after) {
    var e = $(id); e.value = String(settings[key]);
    e.addEventListener("change", function () { settings[key] = num ? Number(e.value) : e.value; settingChanged(key); if (after) after(); });
  }
  function bindToggle(id, key, after) {
    var e = $(id); e.checked = !!settings[key];
    e.addEventListener("change", function () { settings[key] = e.checked; settingChanged(key); if (after) after(); });
  }
  bindSelect("set-lines", "lines");
  bindToggle("set-autoturn", "autoTurn");
  bindToggle("set-hints", "hints");
  bindToggle("set-rightway", "rightWay");
  bindSelect("set-switches", "switches");
  bindSelect("set-scan-speed", "scanSeconds", true);
  bindSelect("set-dwell", "dwell", true, stopDwell);
  bindToggle("set-auto", "autoLight");
  bindToggle("set-say", "sayChoices");
  bindToggle("set-voice", "voice"); bindToggle("set-sounds", "sounds");
  bindToggle("set-contrast", "contrast", applyLook); bindToggle("set-calm", "calm", applyLook);
  var volEl = $("set-volume"); volEl.value = settings.volume;
  volEl.addEventListener("change", function () { settings.volume = Number(volEl.value); settingChanged("volume"); });

  $("btn-link").addEventListener("click", function () {
    var q = new URLSearchParams();
    if (puz) q.set("p", puz.def.id); else if (pickerKind) q.set("kind", pickerKind);
    if (settings.lines !== "easy") q.set("lines", settings.lines);
    if (settings.autoTurn) q.set("turnhelp", "1");
    if (!settings.hints) q.set("hints", "0");
    if (settings.rightWay) q.set("rightway", "1");
    if (settings.switches === "two") q.set("sw", "two");
    if (settings.autoLight) q.set("light", "1");
    if (settings.autoLight || settings.switches === "one") q.set("speed", settings.scanSeconds);
    if (!settings.sayChoices) q.set("say", "0");
    if (Number(settings.dwell)) q.set("dwell", settings.dwell);
    if (!settings.voice) q.set("voice", "0");
    if (settings.contrast) q.set("hc", "1");
    if (settings.calm) q.set("calm", "1");
    var s = q.toString();
    var url = location.origin + location.pathname + (s ? "?" + s : "");
    var done = function (ok) { $("link-status").textContent = ok ? "Link copied. Paste it in an email, a bookmark or your class page." : url; };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(function () { done(true); }, function () { done(false); });
    else done(false);
  });

  /* ---------- Full screen (only an exit button shows) ---------- */
  function fsEl() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  var pseudoFs = false;
  function setFs(on) {
    root.classList.toggle("is-fullscreen", on);
    $("btn-exit-fs").hidden = !on;
    setTimeout(fit, 60);
  }
  $("btn-fullscreen").addEventListener("click", function () {
    var req = root.requestFullscreen || root.webkitRequestFullscreen;
    if (req && (document.fullscreenEnabled || document.webkitFullscreenEnabled)) {
      try {
        var p = req.call(root);
        if (p && p.catch) p.catch(function () { pseudoFs = true; setFs(true); });
      } catch (e) { pseudoFs = true; setFs(true); }
    } else { pseudoFs = true; setFs(true); }
  });
  $("btn-exit-fs").addEventListener("click", function () {
    if (fsEl()) { var ex = document.exitFullscreen || document.webkitExitFullscreen; if (ex) ex.call(document); }
    pseudoFs = false; setFs(false);
  });
  function fsChange() { setFs(!!fsEl() || pseudoFs); }
  document.addEventListener("fullscreenchange", fsChange);
  document.addEventListener("webkitfullscreenchange", fsChange);

  /* ---------- Go ---------- */
  (function go() {
    var savedState = null;
    try { savedState = JSON.parse(sessionStorage.getItem(BOARD_STORE) || "null"); } catch (e) { savedState = null; }
    var def = linkPuzzle ? findPuzzle(linkPuzzle) : null;
    if (def) { startPuzzle(def, !(savedState && savedState.id === def.id), savedState); return; }
    if (!linkPuzzle && !linkKind && savedState && findPuzzle(savedState.id)) { startPuzzle(findPuzzle(savedState.id), false, savedState); return; }
    showPicker(linkKind);
  })();

  window.__shapes = {
    settings: settings,
    get pieces() { return pieces; }, get mode() { return mode; }, get puzzle() { return puz; }, get board() { return B; },
    get selected() { return sel(); }, get solved() { return solved; },
    start: function (id) { startPuzzle(findPuzzle(id), true); }, picker: showPicker,
    select: function (i) { select(pieces[i]); }, act: doAction, step: step, describe: describe,
    // Put piece i in its answer (for tests): the space, the right way round.
    solveOne: function (i) {
      var p = pieces[i]; if (!p) return;
      remember();
      if (puz.kind === "tangram") {
        var si = -1; puz.slots.forEach(function (s, j) { if (si < 0 && s.type === p.type && !slotTaken(j, p)) si = j; });
        var s = puz.slots[si]; p.ang = s.poses[0][0] * 45; p.hf = s.poses[0][1]; var c = slotAbs(si); p.x = c[0]; p.y = c[1];
      } else {
        var used = pieces.filter(function (q) { return q !== p && q.type === p.type; }).length; void used;
        var so = puz.sol.filter(function (q) { return q.type === p.type; })[0];
        p.ang = so.k * 90; p.hf = so.hf;
        var mx = Math.min.apply(null, so.cells.map(function (c) { return c[0]; })), my = Math.min.apply(null, so.cells.map(function (c) { return c[1]; }));
        p.x = mx + B.ox; p.y = my + B.oy;
      }
      settle(p, "spot");
    },
    press: function () { scanSelect(); }, next: function () { scanStep(); },
    scan: function () { return { on: scan.on, i: scan.i, items: scan.items.map(function (it) { return it.name(); }) }; },
    spots: function () { return spots.length; }, putInSpot: putInSpot
  };
})();
