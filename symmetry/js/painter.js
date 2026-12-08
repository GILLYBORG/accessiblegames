/* Symmetry Painter. Paint on the paper and the mirror paints the same thing on the other side
   of each mirror line (none, one up-and-down line, one across line, two lines, or four lines).

   How the picture is kept: every brush line and stamp is a list of points from 0 to 1 (so it
   can be drawn again at any size). Each one is drawn once for each mirror copy, using a
   flip or turn of the canvas. Nothing is saved or uploaded: the picture lives in this page only,
   until Save picture makes a PNG file. Only the settings are kept (localStorage).

   Ways to paint:
   - touch, pen or mouse on the paper
   - keyboard: arrow keys move the brush, hold Space to paint (or Enter to put the brush down
     and lift it; Enter stamps when a stamp is chosen)
   - switch scanning (Settings or ?scan=1): the paint box lights up one button at a time;
     "Paint on the picture" lights up rows of the picture, then spots in the row.
   - Face or sound switch (shared/face-switch.js): the same scanning. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var root = document.documentElement;
  var params = new URLSearchParams(location.search);

  /* ---------- What is in the paint box ---------- */
  var MIRRORS = [
    { id: "off",   name: "None",        say: "No mirror. Paint anywhere.", lines: 0 },
    { id: "v",     name: "Up and down", say: "1 line of symmetry, going up and down. The left side mirrors the right side.", lines: 1 },
    { id: "h",     name: "Across",      say: "1 line of symmetry, going across. The top mirrors the bottom.", lines: 1 },
    { id: "both",  name: "2 lines",     say: "2 lines of symmetry. Four parts that all match.", lines: 2 },
    { id: "eight", name: "4 lines",     say: "4 lines of symmetry, like a snowflake. Eight parts that all match.", lines: 4 }
  ];
  // Mirror copies as canvas transforms on a 1 by 1 paper: [a, b, c, d, e, f] (see setTransform).
  var T = {
    I: [1, 0, 0, 1, 0, 0], FX: [-1, 0, 0, 1, 1, 0], FY: [1, 0, 0, -1, 0, 1], R2: [-1, 0, 0, -1, 1, 1],
    S1: [0, 1, 1, 0, 0, 0], S2: [0, 1, -1, 0, 1, 0], S3: [0, -1, 1, 0, 0, 1], S4: [0, -1, -1, 0, 1, 1]
  };
  var COPIES = {
    off: [T.I], v: [T.I, T.FX], h: [T.I, T.FY], both: [T.I, T.FX, T.FY, T.R2],
    eight: [T.I, T.FX, T.FY, T.R2, T.S1, T.S2, T.S3, T.S4]
  };
  // The part of the paper a student paints on when "Paint on one side only" is on (and where the switch grid goes).
  var REGION = {
    off: [0, 0, 1, 1], v: [0, 0, 0.5, 1], h: [0, 0, 1, 0.5], both: [0, 0, 0.5, 0.5], eight: [0, 0, 0.5, 0.5]
  };

  var COLOURS = [
    { id: "red",    name: "Red",     c: "#e3202b", hc: "#ff4646" },
    { id: "orange", name: "Orange",  c: "#ff8a00", hc: "#ffa31f" },
    { id: "yellow", name: "Yellow",  c: "#ffd000", hc: "#ffee00" },
    { id: "green",  name: "Green",   c: "#18a335", hc: "#3cff6a" },
    { id: "blue",   name: "Blue",    c: "#1f6fe0", hc: "#4faaff" },
    { id: "purple", name: "Purple",  c: "#8a3ad1", hc: "#c681ff" },
    { id: "pink",   name: "Pink",    c: "#ff4fa8", hc: "#ff74cc" },
    { id: "brown",  name: "Brown",   c: "#8b5a2b", hc: "#d9944f" },
    { id: "ink",    name: "Black",   c: "#111111", hc: "#ffffff", hcName: "White" },
    { id: "rainbow", name: "Rainbow" }
  ];
  var TOOLS = [
    { id: "brush",    name: "Brush" },
    { id: "eraser",   name: "Eraser" },
    { id: "star",     name: "Star" },
    { id: "heart",    name: "Heart" },
    { id: "circle",   name: "Circle" },
    { id: "square",   name: "Square" },
    { id: "triangle", name: "Triangle" },
    { id: "flower",   name: "Flower" }
  ];
  var SIZES = [
    { id: "s", name: "Small",  line: 0.012, stamp: 0.03 },
    { id: "m", name: "Medium", line: 0.028, stamp: 0.055 },
    { id: "l", name: "Big",    line: 0.056, stamp: 0.09 }
  ];
  function find(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return list[0]; }

  /* ---------- Settings (only these are kept on the device) ---------- */
  var KEY = "symmetry-settings";
  var DEFAULTS = { mirror: "v", mirrorChoice: true, lines: true, oneSide: false, ghost: true, contrast: false,
    sound: true, scanning: false, speed: 2, grid: 6, fsTipSeen: false };
  var saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { saved = {}; }
  var settings = {};
  Object.keys(DEFAULTS).forEach(function (k) { settings[k] = k in saved ? saved[k] : DEFAULTS[k]; });
  function setSetting(k, v) {
    settings[k] = v; saved[k] = v;
    try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) { /* private mode */ }
  }
  // Links change this visit only (not saved).
  var MIRROR_ALIASES = { v: "v", vertical: "v", h: "h", horizontal: "h", both: "both", "2": "both", four: "eight", "4": "eight", eight: "eight", "8": "eight", off: "off", none: "off" };
  if (params.has("mirror") && MIRROR_ALIASES[params.get("mirror")]) settings.mirror = MIRROR_ALIASES[params.get("mirror")];
  if (params.get("side") === "1") settings.oneSide = true;
  if (params.get("side") === "0") settings.oneSide = false;
  if (params.get("contrast") === "1") settings.contrast = true;
  if (params.get("contrast") === "0") settings.contrast = false;
  if (params.get("scan") === "1") settings.scanning = true;
  if (params.get("scan") === "0") settings.scanning = false;
  if (params.has("speed") && Number(params.get("speed")) > 0) settings.speed = Number(params.get("speed"));
  if (params.get("choice") === "0") settings.mirrorChoice = false;
  // The face or sound switch is one press: it needs scanning (this visit only).
  if (window.FaceSwitch && window.FaceSwitch.active()) settings.scanning = true;

  var state = { colour: "blue", tool: "brush", size: "m" };
  if (params.has("colour") && find(COLOURS, params.get("colour")).id === params.get("colour")) state.colour = params.get("colour");

  /* ---------- Announcements ---------- */
  var liveTimer = 0;
  function announce(text) {
    var live = $("live");
    live.textContent = "";
    clearTimeout(liveTimer);
    liveTimer = setTimeout(function () { live.textContent = text; }, 40);
  }

  /* ---------- Sound (soft, optional) ---------- */
  var ctx = null, tone = null;
  function audio() {
    if (!settings.sound) return null;
    if (!ctx) {
      try {
        if (navigator.audioSession) navigator.audioSession.type = "playback"; // iPhone: play with the silent switch on
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
      } catch (e) { ctx = null; return null; }
    }
    if (ctx.state === "suspended") { var r = ctx.resume(); if (r && r.catch) r.catch(function () {}); }
    return ctx;
  }
  function panner(c) {
    if (c.createStereoPanner) return c.createStereoPanner();
    return null;
  }
  function toneStart(x, y) {
    var c = audio(); if (!c) return;
    toneStop(true);
    var osc = c.createOscillator(), g = c.createGain(), p = panner(c);
    osc.type = "sine";
    g.gain.value = 0;
    osc.connect(g);
    if (p) { g.connect(p); p.connect(c.destination); } else g.connect(c.destination);
    osc.start();
    g.gain.setTargetAtTime(0.06, c.currentTime, 0.03);
    tone = { osc: osc, g: g, p: p };
    toneMove(x, y);
  }
  function toneMove(x, y) {
    if (!tone || !ctx) return;
    var t = ctx.currentTime;
    tone.osc.frequency.setTargetAtTime(220 + (1 - y) * 660, t, 0.03);
    if (tone.p) tone.p.pan.setTargetAtTime(Math.max(-1, Math.min(1, (x - 0.5) * 2)), t, 0.03);
  }
  function toneStop(now) {
    if (!tone || !ctx) { tone = null; return; }
    var t0 = tone, t = ctx.currentTime;
    t0.g.gain.cancelScheduledValues(t);
    t0.g.gain.setTargetAtTime(0, t, now ? 0.005 : 0.05);
    t0.osc.stop(t + (now ? 0.05 : 0.3));
    tone = null;
  }
  function pop(x, y) {
    var c = audio(); if (!c) return;
    var t = c.currentTime, osc = c.createOscillator(), g = c.createGain(), p = panner(c);
    var f = 330 + (1 - y) * 660;
    osc.type = "triangle";
    osc.frequency.setValueAtTime(f * 1.6, t);
    osc.frequency.exponentialRampToValueAtTime(f, t + 0.08);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.18, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    osc.connect(g);
    if (p) { p.pan.value = Math.max(-1, Math.min(1, (x - 0.5) * 2)); g.connect(p); p.connect(c.destination); } else g.connect(c.destination);
    osc.start(t); osc.stop(t + 0.25);
  }
  function chime() {
    var c = audio(); if (!c) return;
    var t = c.currentTime;
    [523.25, 659.25, 783.99].forEach(function (f, i) {
      var osc = c.createOscillator(), g = c.createGain();
      osc.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + i * 0.09);
      g.gain.exponentialRampToValueAtTime(0.12, t + i * 0.09 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.09 + 0.5);
      osc.connect(g); g.connect(c.destination);
      osc.start(t + i * 0.09); osc.stop(t + i * 0.09 + 0.55);
    });
  }

  /* ---------- Drawing ---------- */
  var paper = $("paper"), paint = $("paint"), guide = $("guide");
  var pctx = paint.getContext("2d"), gctx = guide.getContext("2d");
  var size = 300, dpr = 1;   // paper size in CSS pixels, and pixels per CSS pixel
  var ops = [];               // the picture: lines, stamps and clears, in order
  var live = null;            // the line being painted now

  function colourOf(id, hueSeed) {
    if (id === "rainbow") return "hsl(" + Math.round(((hueSeed || 0) % 360 + 360) % 360) + ", 95%, " + (settings.contrast ? 60 : 50) + "%)";
    var c = find(COLOURS, id);
    return settings.contrast ? c.hc : c.c;
  }
  function paperColour() { return settings.contrast ? "#000000" : "#ffffff"; }

  // Shapes, drawn round 0,0 with radius r.
  function shapePath(g, shape, r) {
    g.beginPath();
    var i, a;
    if (shape === "circle") g.arc(0, 0, r, 0, Math.PI * 2);
    else if (shape === "square") { var s = r * 0.86; roundRect(g, -s, -s, s * 2, s * 2, r * 0.18); }
    else if (shape === "triangle") {
      g.moveTo(0, -r); g.lineTo(r * 0.95, r * 0.72); g.lineTo(-r * 0.95, r * 0.72); g.closePath();
    } else if (shape === "star") {
      for (i = 0; i < 10; i++) {
        a = -Math.PI / 2 + i * Math.PI / 5;
        var rr = i % 2 ? r * 0.45 : r;
        if (i) g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      g.closePath();
    } else if (shape === "heart") {
      g.moveTo(0, r * 0.9);
      g.bezierCurveTo(-r * 1.25, r * 0.05, -r * 0.75, -r * 1.05, 0, -r * 0.42);
      g.bezierCurveTo(r * 0.75, -r * 1.05, r * 1.25, r * 0.05, 0, r * 0.9);
      g.closePath();
    } else if (shape === "flower") {
      for (i = 0; i < 6; i++) {
        a = i * Math.PI / 3;
        var cx = Math.cos(a) * r * 0.55, cy = Math.sin(a) * r * 0.55;
        g.moveTo(cx + r * 0.45, cy);
        g.arc(cx, cy, r * 0.45, 0, Math.PI * 2);
      }
    }
  }
  function roundRect(g, x, y, w, h, rad) {
    g.moveTo(x + rad, y); g.lineTo(x + w - rad, y); g.quadraticCurveTo(x + w, y, x + w, y + rad);
    g.lineTo(x + w, y + h - rad); g.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    g.lineTo(x + rad, y + h); g.quadraticCurveTo(x, y + h, x, y + h - rad);
    g.lineTo(x, y + rad); g.quadraticCurveTo(x, y, x + rad, y); g.closePath();
  }

  // Draws one line or stamp with every mirror copy. S = paper size in canvas units, k = canvas scale.
  // from = first point index to draw (for a line still being painted).
  function drawOp(g, op, S, k, from) {
    var copies = COPIES[op.m] || COPIES.off;
    var region = op.side ? REGION[op.m] : null;
    for (var i = 0; i < copies.length; i++) {
      var M = copies[i];
      g.save();
      g.setTransform(k * M[0], k * M[1], k * M[2], k * M[3], k * M[4] * S, k * M[5] * S);
      if (region) { g.beginPath(); g.rect(region[0] * S, region[1] * S, (region[2] - region[0]) * S, (region[3] - region[1]) * S); g.clip(); }
      if (op.t === "line") drawLine(g, op, S, from || 0);
      else drawStamp(g, op, S);
      g.restore();
    }
  }
  function drawLine(g, op, S, from) {
    var p = op.pts, w = find(SIZES, op.w).line * S;
    g.globalCompositeOperation = op.er ? "destination-out" : "source-over";
    g.lineCap = "round"; g.lineJoin = "round"; g.lineWidth = w;
    if (p.length <= 2) {
      g.beginPath(); g.arc(p[0] * S, p[1] * S, w / 2, 0, Math.PI * 2);
      g.fillStyle = op.er ? "#000" : colourOf(op.c, op.h0); g.fill();
      return;
    }
    var start = Math.max(0, from - 2);
    if (op.c === "rainbow" && !op.er) {
      // One short piece at a time, each a little further round the rainbow.
      var len = op.lens;
      for (var i = Math.max(2, start + 2); i < p.length; i += 2) {
        g.beginPath(); g.moveTo(p[i - 2] * S, p[i - 1] * S); g.lineTo(p[i] * S, p[i + 1] * S);
        g.strokeStyle = colourOf("rainbow", op.h0 + len[i / 2] * 700); g.stroke();
      }
      return;
    }
    g.beginPath();
    g.moveTo(p[start] * S, p[start + 1] * S);
    for (var j = start + 2; j < p.length; j += 2) g.lineTo(p[j] * S, p[j + 1] * S);
    g.strokeStyle = op.er ? "#000" : colourOf(op.c, op.h0);
    g.stroke();
  }
  function drawStamp(g, op, S) {
    var r = find(SIZES, op.w).stamp * S;
    g.translate(op.x * S, op.y * S);
    shapePath(g, op.s, r);
    g.globalCompositeOperation = "source-over";
    g.fillStyle = colourOf(op.c, op.h0);
    g.fill();
    if (!settings.contrast) {
      g.lineWidth = Math.max(1.5, r * 0.06); g.strokeStyle = "rgba(0,0,0,0.35)"; g.stroke();
    }
  }

  function visibleOps() {
    for (var i = ops.length - 1; i >= 0; i--) if (ops[i].t === "clear") return ops.slice(i + 1);
    return ops;
  }
  function redraw() {
    pctx.setTransform(1, 0, 0, 1, 0, 0);
    pctx.clearRect(0, 0, paint.width, paint.height);
    visibleOps().forEach(function (op) { drawOp(pctx, op, size, dpr, 0); });
    describe();
  }

  /* ---------- Mirror lines, shading, mirror brushes and the keyboard brush ---------- */
  var pointerAt = null;  // {x, y} where the finger, mouse or keyboard brush is, or null
  var guideDirty = true;
  function drawGuide() {
    guideDirty = false;
    var g = gctx, S = size, k = dpr, m = settings.mirror;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, guide.width, guide.height);
    g.setTransform(k, 0, 0, k, 0, 0);
    // Shade the mirror side.
    if (settings.oneSide && m !== "off") {
      var R = REGION[m];
      g.fillStyle = settings.contrast ? "rgba(255,255,255,0.16)" : "rgba(40,50,90,0.14)";
      g.beginPath(); g.rect(0, 0, S, S); g.rect(R[0] * S, R[1] * S, (R[2] - R[0]) * S, (R[3] - R[1]) * S);
      g.fill("evenodd");
    }
    // The lines.
    if (settings.lines && m !== "off") {
      var segs = [];
      if (m === "v" || m === "both" || m === "eight") segs.push([0.5, 0, 0.5, 1]);
      if (m === "h" || m === "both" || m === "eight") segs.push([0, 0.5, 1, 0.5]);
      if (m === "eight") { segs.push([0, 0, 1, 1]); segs.push([1, 0, 0, 1]); }
      var w = settings.contrast ? Math.max(5, S * 0.012) : Math.max(3, S * 0.0065);
      g.lineCap = "butt";
      segs.forEach(function (s) {
        if (settings.contrast) {
          g.setLineDash([]); g.strokeStyle = "#000"; g.lineWidth = w + 4;
          g.beginPath(); g.moveTo(s[0] * S, s[1] * S); g.lineTo(s[2] * S, s[3] * S); g.stroke();
        }
        g.setLineDash([w * 3, w * 2]);
        g.strokeStyle = settings.contrast ? "#ffe14d" : "rgba(60,72,120,0.75)";
        g.lineWidth = w;
        g.beginPath(); g.moveTo(s[0] * S, s[1] * S); g.lineTo(s[2] * S, s[3] * S); g.stroke();
      });
      g.setLineDash([]);
    }
    // The brush and its mirror brushes.
    if (pointerAt && (settings.ghost || kbd.on)) {
      var copies = settings.ghost ? COPIES[m] : [T.I];
      var rad = Math.max(8, (isStamp() ? find(SIZES, state.size).stamp : find(SIZES, state.size).line / 2) * S);
      copies.forEach(function (M, i) {
        var x = (M[0] * pointerAt.x + M[2] * pointerAt.y + M[4]) * S;
        var y = (M[1] * pointerAt.x + M[3] * pointerAt.y + M[5]) * S;
        var main = i === 0;
        if (!main && !settings.ghost) return;
        g.beginPath(); g.arc(x, y, rad + 3, 0, Math.PI * 2);
        g.lineWidth = main ? 4 : 3;
        g.setLineDash(main ? [] : [6, 5]);
        g.strokeStyle = settings.contrast ? "#ffe14d" : "#000";
        g.stroke();
        g.beginPath(); g.arc(x, y, rad + 6, 0, Math.PI * 2);
        g.lineWidth = 2; g.strokeStyle = settings.contrast ? "#000" : "#fff"; g.stroke();
        if (main && kbd.on) {
          // Cross hairs, so the keyboard brush is easy to find.
          g.setLineDash([]); g.lineWidth = 3; g.strokeStyle = settings.contrast ? "#ffe14d" : "#000";
          g.beginPath();
          g.moveTo(x - rad - 16, y); g.lineTo(x - rad - 6, y); g.moveTo(x + rad + 6, y); g.lineTo(x + rad + 16, y);
          g.moveTo(x, y - rad - 16); g.lineTo(x, y - rad - 6); g.moveTo(x, y + rad + 6); g.lineTo(x, y + rad + 16);
          g.stroke();
        }
      });
      g.setLineDash([]);
    }
  }
  function markGuide() {
    if (guideDirty) return;
    guideDirty = true;
    requestAnimationFrame(drawGuide);
  }

  /* ---------- Painting ---------- */
  function isStamp() { return state.tool !== "brush" && state.tool !== "eraser"; }
  function inRegion(x, y) {
    if (!settings.oneSide) return true;
    var R = REGION[settings.mirror];
    return x >= R[0] && x <= R[2] && y >= R[1] && y <= R[3];
  }
  function newHue() { return Math.floor(Math.random() * 360); }
  function startLine(x, y) {
    live = { t: "line", m: settings.mirror, side: settings.oneSide, c: state.colour, w: state.size, er: state.tool === "eraser",
      h0: newHue(), pts: [x, y], lens: [0] };
    ops.push(live);
    drawOp(pctx, live, size, dpr, 0);
    toneStart(x, y);
  }
  function extendLine(x, y) {
    if (!live) return;
    var p = live.pts, n = p.length;
    var dx = x - p[n - 2], dy = y - p[n - 1], d = Math.sqrt(dx * dx + dy * dy);
    if (d < 0.0015) return;
    p.push(x, y);
    live.lens.push(live.lens[live.lens.length - 1] + d);
    if (n === 2) { redraw(); return; } // the first dot becomes a line
    drawOp(pctx, live, size, dpr, n);
    toneMove(x, y);
  }
  function endLine() {
    if (!live) return;
    live = null;
    toneStop(false);
    describe();
  }
  var lastStamp = null;
  function stampAt(x, y) {
    var op = { t: "stamp", m: settings.mirror, side: settings.oneSide, s: state.tool, c: state.colour, w: state.size, x: x, y: y, h0: newHue() };
    ops.push(op);
    drawOp(pctx, op, size, dpr, 0);
    lastStamp = { x: x, y: y };
    pop(x, y);
    describe();
  }
  function dotAt(x, y) { startLine(x, y); endLine(); pop(x, y); }

  function toPaper(e) {
    var r = paper.getBoundingClientRect(), b = paper.clientLeft || 0;
    var inner = r.width - b * 2;
    return { x: Math.max(0, Math.min(1, (e.clientX - r.left - b) / inner)), y: Math.max(0, Math.min(1, (e.clientY - r.top - b) / inner)) };
  }
  var activePointer = null;
  paper.addEventListener("pointerdown", function (e) {
    if (activePointer !== null || openPanel) return;
    if (e.button && e.button !== 0) return;
    if (scan.level !== "box" && settings.scanning) return; // choosing a spot with the switch
    var pt = toPaper(e);
    kbd.on = false; endKbdPen();
    pointerAt = pt; markGuide();
    if (!inRegion(pt.x, pt.y)) { announce("Paint on the side without shading. The mirror paints this side."); return; }
    e.preventDefault();
    activePointer = e.pointerId;
    try { paper.setPointerCapture(e.pointerId); } catch (err) { /* old browsers */ }
    if (isStamp()) stampAt(pt.x, pt.y);
    else startLine(pt.x, pt.y);
  });
  paper.addEventListener("pointermove", function (e) {
    if (activePointer === null) {
      if (e.pointerType === "mouse" || e.pointerType === "pen") { pointerAt = toPaper(e); kbd.on = false; markGuide(); }
      return;
    }
    if (e.pointerId !== activePointer) return;
    var list = (e.getCoalescedEvents && e.getCoalescedEvents()) || [];
    if (!list.length) list = [e];
    for (var i = 0; i < list.length; i++) {
      var pt = toPaper(list[i]);
      pointerAt = pt;
      if (isStamp()) {
        // Dragging a stamp leaves a trail of stamps, spaced out.
        var r = find(SIZES, state.size).stamp;
        if (lastStamp && Math.hypot(pt.x - lastStamp.x, pt.y - lastStamp.y) > r * 2.3 && inRegion(pt.x, pt.y)) stampAt(pt.x, pt.y);
      } else extendLine(pt.x, pt.y); // with "one side only", the clip keeps it on the painting side
    }
    markGuide();
  });
  function pointerEnd(e) {
    if (e.pointerId !== activePointer) return;
    activePointer = null;
    endLine();
    if (e.pointerType !== "mouse") { pointerAt = null; markGuide(); }
  }
  paper.addEventListener("pointerup", pointerEnd);
  paper.addEventListener("pointercancel", pointerEnd);
  paper.addEventListener("pointerleave", function (e) {
    if (activePointer === null && e.pointerType === "mouse") { pointerAt = null; markGuide(); }
  });
  // iPad: stop the page from scrolling or zooming while painting.
  paper.addEventListener("touchstart", function (e) { if (e.cancelable) e.preventDefault(); }, { passive: false });
  paper.addEventListener("touchmove", function (e) { if (e.cancelable) e.preventDefault(); }, { passive: false });

  /* ---------- Keyboard brush ---------- */
  var kbd = { on: false, x: 0.25, y: 0.5, pen: false, held: {} };
  function startKbdPen() {
    if (kbd.pen) return;
    if (!inRegion(kbd.x, kbd.y)) { announce("Move to the side without shading first."); return; }
    kbd.pen = true;
    startLine(kbd.x, kbd.y);
  }
  function endKbdPen() {
    if (!kbd.pen) return;
    kbd.pen = false;
    endLine();
  }
  function kbdClamp(dx, dy) {
    var R = settings.oneSide ? REGION[settings.mirror] : [0, 0, 1, 1];
    kbd.x = Math.max(R[0], Math.min(R[2], kbd.x + dx));
    kbd.y = Math.max(R[1], Math.min(R[3], kbd.y + dy));
  }
  function kbdMove(dx, dy) {
    kbdClamp(dx, dy);
    pointerAt = { x: kbd.x, y: kbd.y };
    if (kbd.pen) extendLine(kbd.x, kbd.y);
    else toneBlip();
    markGuide();
  }
  var blipTimer = 0;
  function toneBlip() {
    // A very short tone, so a student who cannot see the paper hears where the brush is.
    if (!settings.sound) return;
    toneStart(kbd.x, kbd.y);
    clearTimeout(blipTimer);
    blipTimer = setTimeout(function () { if (!kbd.pen && !live) toneStop(false); }, 120);
  }
  paper.addEventListener("keydown", function (e) {
    if (settings.scanning) return;
    var step = e.shiftKey ? 0.06 : 0.02;
    var dirs = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (dirs[e.key]) {
      e.preventDefault();
      if (!kbd.on) { kbd.on = true; pointerAt = { x: kbd.x, y: kbd.y }; }
      kbdMove(dirs[e.key][0], dirs[e.key][1]);
      return;
    }
    if (e.key === " " || e.key === "Spacebar") {
      e.preventDefault();
      if (e.repeat) return;
      kbd.on = true; pointerAt = { x: kbd.x, y: kbd.y }; markGuide();
      if (isStamp()) { if (inRegion(kbd.x, kbd.y)) stampAt(kbd.x, kbd.y); }
      else startKbdPen();
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      if (e.repeat) return;
      kbd.on = true; pointerAt = { x: kbd.x, y: kbd.y }; markGuide();
      if (isStamp()) { if (inRegion(kbd.x, kbd.y)) stampAt(kbd.x, kbd.y); }
      else if (kbd.pen) { endKbdPen(); announce("Brush up."); }
      else { startKbdPen(); if (kbd.pen) announce("Brush down. Arrow keys paint. Enter lifts the brush."); }
      return;
    }
    if (e.key === "Escape" && kbd.pen) { e.preventDefault(); endKbdPen(); }
  });
  paper.addEventListener("keyup", function (e) {
    if ((e.key === " " || e.key === "Spacebar") && kbd.pen) endKbdPen();
  });
  paper.addEventListener("focus", function () {
    if (paper.matches(":focus-visible") && !settings.scanning) { kbd.on = true; pointerAt = { x: kbd.x, y: kbd.y }; markGuide(); }
  });
  paper.addEventListener("blur", function () {
    endKbdPen();
    if (kbd.on) { kbd.on = false; pointerAt = null; markGuide(); }
  });

  /* ---------- Paint box ---------- */
  function mirrorIcon(id) {
    var lines = "";
    if (id === "v" || id === "both" || id === "eight") lines += '<path d="M17 4v26"/>';
    if (id === "h" || id === "both" || id === "eight") lines += '<path d="M4 17h26"/>';
    if (id === "eight") lines += '<path d="M5 5l24 24M29 5 5 29"/>';
    if (id === "off") lines = "";
    return '<svg aria-hidden="true" viewBox="0 0 34 34"><rect x="3" y="3" width="28" height="28" rx="4" fill="none" stroke="currentColor" stroke-width="2.5"/>' +
      '<g fill="none" stroke="currentColor" stroke-width="2.6" stroke-dasharray="3.4 2.6">' + lines + '</g>' +
      (id === "off" ? '<circle cx="12" cy="13" r="4" fill="currentColor"/>' : "") + "</svg>";
  }
  function toolIcon(id) {
    if (id === "brush") return '<svg aria-hidden="true" viewBox="0 0 34 34"><path d="M25 4l5 5-12 12-5-5z" fill="currentColor"/><path d="M11.5 18.5l4 4c-1 5-5 8-11 7 2-2 1.5-4 2.5-6.5 1-3 2.5-4.5 4.5-4.5z" fill="currentColor"/></svg>';
    if (id === "eraser") return '<svg aria-hidden="true" viewBox="0 0 34 34"><path d="M5 22l12-13 12 11-8 8h-9z" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/><path d="M5 22l7 6h9l-7-12z" fill="currentColor"/><path d="M4 30.5h26" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>';
    // Stamps: drawn with the same shape code as the paint, written out as an SVG path.
    var d = [], f = function (n) { return Math.round(n * 100) / 100; };
    var rec = {
      beginPath: function () {}, closePath: function () { d.push("Z"); },
      moveTo: function (x, y) { d.push("M" + f(x) + " " + f(y)); },
      lineTo: function (x, y) { d.push("L" + f(x) + " " + f(y)); },
      quadraticCurveTo: function (a, b, x, y) { d.push("Q" + [a, b, x, y].map(f).join(" ")); },
      bezierCurveTo: function (a, b, c, e, x, y) { d.push("C" + [a, b, c, e, x, y].map(f).join(" ")); },
      arc: function (cx, cy, r) { d.push("M" + f(cx + r) + " " + f(cy) + "A" + f(r) + " " + f(r) + " 0 1 0 " + f(cx - r) + " " + f(cy) + "A" + f(r) + " " + f(r) + " 0 1 0 " + f(cx + r) + " " + f(cy) + "Z"); }
    };
    shapePath(rec, id, 14);
    return '<svg aria-hidden="true" viewBox="-17 -17 34 34"><path fill="currentColor" d="' + d.join("") + '"/></svg>';
  }
  function tile(label, inner, extraClass) {
    var b = document.createElement("button");
    b.type = "button"; b.className = "tile" + (extraClass ? " " + extraClass : "");
    b.innerHTML = inner + (label ? "<span>" + label + "</span>" : "");
    return b;
  }
  function buildBox() {
    var mWrap = $("mirrors"); mWrap.innerHTML = "";
    MIRRORS.forEach(function (m) {
      var b = tile(m.name, mirrorIcon(m.id));
      b.dataset.mirror = m.id;
      b.setAttribute("aria-label", m.id === "off" ? "No mirror" : m.lines + (m.lines === 1 ? " line, " + m.name.toLowerCase() : " lines"));
      b.addEventListener("click", function () { setMirror(m.id, true); });
      mWrap.appendChild(b);
    });
    var cWrap = $("colours"); cWrap.innerHTML = "";
    COLOURS.forEach(function (c) {
      var b = tile("", '<span class="dot' + (c.id === "rainbow" ? " rainbow" : "") + '"></span>', "swatch");
      b.dataset.colour = c.id;
      b.addEventListener("click", function () { setColour(c.id, true); });
      cWrap.appendChild(b);
    });
    var tWrap = $("tools"); tWrap.innerHTML = "";
    TOOLS.forEach(function (t) {
      var b = tile(t.name, toolIcon(t.id));
      b.dataset.tool = t.id;
      b.addEventListener("click", function () { setTool(t.id, true); });
      tWrap.appendChild(b);
    });
    var sWrap = $("sizes"); sWrap.innerHTML = "";
    SIZES.forEach(function (s, i) {
      var d = [10, 18, 28][i];
      var b = tile(s.name, '<span class="size-dot" style="width:' + d + 'px;height:' + d + 'px" aria-hidden="true"></span>');
      b.dataset.size = s.id;
      b.addEventListener("click", function () { setSize(s.id, true); });
      sWrap.appendChild(b);
    });
    paintBox();
  }
  function paintBox() {
    document.querySelectorAll("#mirrors .tile").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.mirror === settings.mirror)); });
    document.querySelectorAll("#colours .tile").forEach(function (b) {
      var c = find(COLOURS, b.dataset.colour);
      var name = settings.contrast && c.hcName ? c.hcName : c.name;
      b.setAttribute("aria-label", name);
      b.title = name;
      b.setAttribute("aria-pressed", String(c.id === state.colour));
      if (c.id !== "rainbow") b.querySelector(".dot").style.background = colourOf(c.id);
    });
    document.querySelectorAll("#tools .tile").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.tool === state.tool)); });
    document.querySelectorAll("#sizes .tile").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.size === state.size)); });
    $("group-mirror").hidden = !settings.mirrorChoice;
    $("mirror-now").textContent = find(MIRRORS, settings.mirror).say;
    $("btn-paint-grid").hidden = !settings.scanning || scan.level !== "box";
    $("scan-hint").hidden = !settings.scanning;
  }
  function kbdHome() {
    var R = REGION[settings.mirror];
    kbd.x = (R[0] + R[2]) / 2; kbd.y = (R[1] + R[3]) / 2;
    if (settings.mirror === "eight") { kbd.x = 0.3; kbd.y = 0.2; }
  }
  function setMirror(id, say) {
    settings.mirror = id;
    if (!kbd.pen) kbdHome();
    if (!params.has("mirror")) setSetting("mirror", id);
    paintBox(); markGuide(); buildGrid();
    if (say) announce(find(MIRRORS, id).say);
  }
  function setColour(id, say) {
    state.colour = id;
    if (state.tool === "eraser") state.tool = "brush";
    paintBox();
    if (say) { var c = find(COLOURS, id); announce(settings.contrast && c.hcName ? c.hcName : c.name); }
  }
  function setTool(id, say) { state.tool = id; paintBox(); markGuide(); if (say) announce(find(TOOLS, id).name + (id === "brush" || id === "eraser" ? "" : " stamp")); }
  function setSize(id, say) { state.size = id; paintBox(); markGuide(); if (say) announce(find(SIZES, id).name); }

  function describe() {
    var n = visibleOps().length;
    paper.setAttribute("aria-roledescription", "painting");
    $("paper").dataset.marks = n;
  }

  /* ---------- Undo and clear ---------- */
  function undo() {
    endLine();
    if (!ops.length) { announce("Nothing to undo."); return; }
    var op = ops.pop();
    redraw();
    announce(op.t === "clear" ? "The picture is back." : "Undone.");
  }
  function clearPicture() {
    if (!visibleOps().length) { announce("The paper is already empty."); return; }
    ops.push({ t: "clear" });
    redraw();
    announce("Cleared. Undo brings it back.");
  }
  $("btn-undo").addEventListener("click", undo);
  $("btn-clear").addEventListener("click", function (e) {
    if (!visibleOps().length) { announce("The paper is already empty."); return; }
    showPanel("panel-clear", e.currentTarget);
  });
  $("btn-clear-yes").addEventListener("click", function () { hidePanel(); clearPicture(); });

  /* ---------- Save picture (the only way a picture leaves the page) ---------- */
  function renderPicture(px) {
    var c = document.createElement("canvas"); c.width = c.height = px;
    var g = c.getContext("2d");
    var layer = document.createElement("canvas"); layer.width = layer.height = px;
    var lg = layer.getContext("2d");
    visibleOps().forEach(function (op) { drawOp(lg, op, px, 1, 0); });
    g.fillStyle = paperColour(); g.fillRect(0, 0, px, px);
    g.drawImage(layer, 0, 0);
    return c;
  }
  function savePicture() {
    if (!visibleOps().length) { announce("Paint something first."); return; }
    var c = renderPicture(1600);
    var d = new Date();
    var name = "symmetry-painting-" + d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0") +
      "-" + String(d.getHours()).padStart(2, "0") + String(d.getMinutes()).padStart(2, "0") + ".png";
    var url = c.toDataURL("image/png");
    // iPad and iPhone: the share sheet has "Save Image" (to Photos). Made straight away, so Safari allows it.
    var appleTouch = /iP(ad|hone|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (appleTouch && navigator.canShare && window.File) {
      try {
        var bin = atob(url.split(",")[1]), bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        var file = new File([bytes], name, { type: "image/png" });
        if (navigator.canShare({ files: [file] })) {
          navigator.share({ files: [file] }).then(function () { announce("Saved."); }, function () { /* closed the share sheet */ });
          return;
        }
      } catch (e) { /* fall back to a download */ }
    }
    var a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    chime();
    announce("Saved as a picture in Downloads.");
  }
  $("btn-save").addEventListener("click", savePicture);

  /* ---------- Switch scanning ---------- */
  var scan = { level: "box", idx: 0, row: 0, group: null, timer: null };
  var grid = $("grid");
  function gridShape() {
    var n = Number(settings.grid) || 6, m = settings.mirror;
    var R = REGION[m];
    return { R: R, cols: Math.max(1, Math.round(n * (R[2] - R[0]))), rows: Math.max(1, Math.round(n * (R[3] - R[1]))) };
  }
  function buildGrid() {
    var gs = gridShape();
    grid.innerHTML = "";
    grid.style.left = gs.R[0] * 100 + "%"; grid.style.top = gs.R[1] * 100 + "%";
    grid.style.right = (1 - gs.R[2]) * 100 + "%"; grid.style.bottom = (1 - gs.R[3]) * 100 + "%";
    grid.style.gridTemplateRows = "repeat(" + gs.rows + ", 1fr)";
    for (var r = 0; r < gs.rows; r++) {
      var row = document.createElement("div");
      row.className = "row";
      row.style.gridTemplateColumns = "repeat(" + gs.cols + ", 1fr)";
      for (var c = 0; c < gs.cols; c++) {
        var cell = document.createElement("div");
        cell.className = "cell";
        cell.dataset.x = String(gs.R[0] + (c + 0.5) / gs.cols * (gs.R[2] - gs.R[0]));
        cell.dataset.y = String(gs.R[1] + (r + 0.5) / gs.rows * (gs.R[3] - gs.R[1]));
        row.appendChild(cell);
      }
      grid.appendChild(row);
    }
    if (scan.level !== "box") { scan.level = "rows"; scan.idx = 0; paintScan(); }
  }
  // Levels: "box" (the groups of the paint box, then Paint on the picture and Undo), "group" (the
  // buttons in one group), "rows" and "cells" (spots on the picture). Clear is left out on purpose.
  function scanItems() {
    if (!settings.scanning || openPanel) return [];
    var back = $("btn-scan-back");
    if (scan.level === "rows") return Array.prototype.slice.call(grid.children).concat([back]);
    if (scan.level === "cells") {
      var row = grid.children[scan.row];
      return (row ? Array.prototype.slice.call(row.children) : []).concat([back]);
    }
    if (scan.level === "group" && scan.group) return Array.prototype.slice.call(scan.group.querySelectorAll(".tile")).concat([back]);
    return Array.prototype.filter.call(document.querySelectorAll("#box > .group:not(.group-do)"), function (g) { return !g.hidden; })
      .concat([$("btn-paint-grid"), $("btn-undo")]);
  }
  function clearScanMarks() { document.querySelectorAll(".scan-on").forEach(function (el) { el.classList.remove("scan-on"); }); }
  function paintScan() {
    clearScanMarks();
    var onPic = settings.scanning && (scan.level === "rows" || scan.level === "cells");
    grid.classList.toggle("on", onPic);
    $("btn-scan-back").hidden = !settings.scanning || scan.level === "box";
    $("btn-paint-grid").hidden = !settings.scanning || scan.level !== "box";
    $("scan-back-label").textContent = scan.level === "cells" ? "Back to the rows" : scan.level === "rows" ? "Done painting" : "Back";
    if (!settings.scanning || openPanel) return;
    var items = scanItems();
    if (!items.length) return;
    if (scan.idx >= items.length) scan.idx = 0;
    var el = items[scan.idx];
    el.classList.add("scan-on");
    if (el.classList.contains("cell")) { pointerAt = { x: Number(el.dataset.x), y: Number(el.dataset.y) }; markGuide(); }
    else if (scan.level !== "box") { pointerAt = null; markGuide(); }
    if (el.scrollIntoView && el.closest("#box") && scan.level !== "rows" && scan.level !== "cells") el.scrollIntoView({ block: "nearest" });
  }
  function scanTick() {
    if (window.FaceSwitch && window.FaceSwitch.holdsScan()) return; // the face switch moves the light itself
    scan.idx += 1; paintScan();
  }
  function scanSeconds() { return Math.max(0.5, (window.FaceSwitch && window.FaceSwitch.scanSeconds()) || Number(settings.speed) || 2); }
  function restartScanTimer() {
    clearInterval(scan.timer); scan.timer = null;
    if (!settings.scanning || openPanel) return;
    scan.timer = setInterval(scanTick, scanSeconds() * 1000);
  }
  function startScan() {
    scan.level = "box"; scan.idx = 0;
    paintBox(); paintScan(); restartScanTimer();
  }
  function stopScan() {
    clearInterval(scan.timer); scan.timer = null;
    scan.level = "box";
    clearScanMarks(); grid.classList.remove("on"); $("btn-scan-back").hidden = true;
    paintBox();
  }
  function scanSelect() {
    audio();
    var items = scanItems();
    var el = items[Math.min(scan.idx, items.length - 1)];
    if (!el) return;
    if (scan.level === "box") {
      if (el.id === "btn-paint-grid") {
        scan.level = "rows"; scan.idx = 0;
        announce("Pick a row of the picture.");
      } else if (el.id === "btn-undo") undo();
      else {
        scan.level = "group"; scan.group = el; scan.idx = 0;
        var h = el.querySelector("h2"); if (h) announce(h.textContent);
      }
    } else if (el.id === "btn-scan-back") {
      if (scan.level === "cells") { scan.level = "rows"; scan.idx = scan.row; }
      else if (scan.level === "group") { scan.level = "box"; scan.idx = scanItems().indexOf(scan.group); }
      else { scan.level = "box"; scan.idx = scanItems().indexOf($("btn-paint-grid")); pointerAt = null; markGuide(); }
    } else if (scan.level === "group") {
      // Pick it, then back to the groups (lit on the same group).
      el.click();
      scan.level = "box"; scan.idx = scanItems().indexOf(scan.group);
    } else if (scan.level === "rows") {
      scan.row = scan.idx; scan.level = "cells"; scan.idx = 0;
    } else {
      // A spot: paint there. The light stays, so another press paints again (bigger blob, or a stamp on top).
      var x = Number(el.dataset.x), y = Number(el.dataset.y);
      if (isStamp()) stampAt(x, y); else dotAt(x, y);
    }
    paintScan();
    restartScanTimer();
  }
  // Touch works too (for the adult, or a student who taps).
  $("btn-paint-grid").addEventListener("click", function () {
    if (!settings.scanning || scan.level !== "box") return;
    scan.idx = scanItems().indexOf($("btn-paint-grid")); scanSelect();
  });
  $("btn-scan-back").addEventListener("click", function () {
    if (!settings.scanning || scan.level === "box") return;
    scan.idx = scanItems().indexOf($("btn-scan-back")); scanSelect();
  });
  document.addEventListener("keydown", function (e) {
    if (!settings.scanning || openPanel) return;
    if (e.key !== " " && e.key !== "Enter" && e.key !== "Spacebar") return;
    if (e.target.closest && e.target.closest(".actions, .fs-exit")) return; // toolbar buttons still work
    e.preventDefault();
    if (!e.repeat) scanSelect();
  });
  if (window.FaceSwitch) window.FaceSwitch.setScanner({
    items: function () { return scanItems(); },
    index: function () { var n = scanItems().length; return n ? Math.min(scan.idx, n - 1) : -1; },
    go: function (i) { scan.idx = i; paintScan(); },
    select: function () { scanSelect(); },
    resume: function () { restartScanTimer(); }
  });

  /* ---------- Panels ---------- */
  var openPanel = null, returnFocus = null;
  function showPanel(id, opener) {
    if (openPanel) hidePanel();
    endLine(); endKbdPen();
    openPanel = $(id); returnFocus = opener || document.activeElement;
    openPanel.hidden = false;
    $("app").setAttribute("aria-hidden", "true");
    clearInterval(scan.timer); clearScanMarks();
    setTimeout(function () { openPanel.querySelector("h2").focus(); }, 30);
  }
  function hidePanel() {
    if (!openPanel) return;
    openPanel.hidden = true; openPanel = null;
    $("app").removeAttribute("aria-hidden");
    if (settings.scanning) { paintScan(); restartScanTimer(); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); }
    else if (returnFocus && returnFocus.focus && !returnFocus.closest("[hidden]")) returnFocus.focus();
  }
  function trapTab(e) {
    var f = Array.prototype.filter.call(openPanel.querySelectorAll("button, input, select, a[href], h2[tabindex='-1']"),
      function (el) { return !el.disabled && !el.closest("[hidden]"); });
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  document.addEventListener("keydown", function (e) {
    if (!openPanel) {
      // Ctrl/Cmd+Z undoes, for keyboard users.
      if ((e.ctrlKey || e.metaKey) && (e.key === "z" || e.key === "Z")) { e.preventDefault(); undo(); }
      return;
    }
    if (e.key === "Escape") { e.preventDefault(); hidePanel(); }
    else if (e.key === "Tab") trapTab(e);
  });
  document.querySelectorAll(".overlay").forEach(function (ov) {
    ov.addEventListener("click", function (e) { if (e.target.closest("[data-close]") || e.target === ov) hidePanel(); });
  });
  $("btn-settings").addEventListener("click", function (e) { showPanel("panel-settings", e.currentTarget); });
  // Toolbar buttons tapped with a finger give focus back, so Space goes to the switch, not to the button.
  document.querySelectorAll(".actions .btn").forEach(function (b) {
    b.addEventListener("click", function (e) { if (e.detail > 0 && b.blur && settings.scanning) b.blur(); });
  });

  /* ---------- Settings controls ---------- */
  var mSel = $("set-mirror");
  MIRRORS.forEach(function (m) {
    var o = document.createElement("option");
    o.value = m.id; o.textContent = m.id === "off" ? "None" : m.lines + (m.lines === 1 ? " line, " + m.name.toLowerCase() : " lines");
    mSel.appendChild(o);
  });
  function bindSelect(id, key, after) {
    var el = $(id);
    el.value = String(settings[key]);
    el.addEventListener("change", function () {
      var v = el.value; if (key === "speed" || key === "grid") v = Number(v);
      setSetting(key, v); if (after) after();
    });
  }
  function bindCheck(id, key, after) {
    var el = $(id);
    el.checked = !!settings[key];
    el.addEventListener("change", function () { setSetting(key, el.checked); if (after) after(); });
  }
  bindSelect("set-mirror", "mirror", function () { setMirror(settings.mirror, false); });
  bindSelect("set-speed", "speed");
  bindSelect("set-grid", "grid", buildGrid);
  bindCheck("set-mirror-choice", "mirrorChoice", paintBox);
  bindCheck("set-lines", "lines", markGuide);
  bindCheck("set-oneside", "oneSide", function () { markGuide(); kbdClamp(0, 0); });
  bindCheck("set-ghost", "ghost", markGuide);
  bindCheck("set-contrast", "contrast", applyContrast);
  bindCheck("set-sound", "sound", function () { if (!settings.sound) toneStop(true); });
  bindCheck("set-scan", "scanning", function () { if (settings.scanning) startScan(); else stopScan(); });
  function applyContrast() {
    root.classList.toggle("contrast", !!settings.contrast);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = settings.contrast ? "#000000" : "#14182a";
    paintBox(); redraw(); markGuide();
  }

  /* ---------- Layout: the paper is the biggest square that fits ---------- */
  var wrap = $("paper-wrap");
  function layout() {
    var w = window.innerWidth, h = window.innerHeight;
    root.classList.toggle("tall", w < h * 1.12);
    root.classList.toggle("short", w >= h * 1.12 && h < 620);
    var avail;
    if (root.classList.contains("tall")) {
      // Paper on top, paint box under it: the paper gets what the paint box leaves (but never too small;
      // then the paint box scrolls).
      var stage = $("stage"), box = $("box");
      var top = box.getBoundingClientRect().top, need = 0;
      Array.prototype.forEach.call(box.children, function (c) { if (!c.hidden) need = Math.max(need, c.getBoundingClientRect().bottom - top); });
      var aw = stage.clientWidth, ah = stage.clientHeight - need - 14;
      avail = Math.floor(Math.min(aw, Math.max(ah, Math.min(aw, h * 0.5)))) - 2;
    } else avail = Math.floor(Math.min(wrap.clientWidth, wrap.clientHeight)) - 4;
    var s = Math.max(160, avail);
    paper.style.setProperty("--size", s + "px");
    var inner = s - 8; // border
    var k = Math.min(window.devicePixelRatio || 1, 2.5);
    if (inner * k > 2400) k = 2400 / inner;
    if (inner !== size || k !== dpr || paint.width !== Math.round(inner * k)) {
      size = inner; dpr = k;
      [paint, guide].forEach(function (c) { c.width = Math.round(inner * k); c.height = Math.round(inner * k); });
      redraw();
      guideDirty = false; markGuide();
    }
  }
  var layoutTimer = 0;
  function layoutSoon() { cancelAnimationFrame(layoutTimer); layoutTimer = requestAnimationFrame(layout); }
  window.addEventListener("resize", layoutSoon);
  window.addEventListener("orientationchange", function () { setTimeout(layout, 250); });
  if (window.ResizeObserver) new ResizeObserver(layoutSoon).observe($("stage"));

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
    if (!settings.fsTipSeen && !isStandalone()) { setSetting("fsTipSeen", true); showPanel("panel-fullscreen", $("btn-exit-fs")); }
  }
  function updateFs() {
    var on = !!fsElement() || pseudoFs, was = root.classList.contains("is-fullscreen");
    root.classList.toggle("is-fullscreen", on);
    $("btn-exit-fs").hidden = !on;
    $("fullscreen-label").textContent = on ? "Exit full screen" : "Full screen";
    if (on && !was) announce("Full screen. To leave, use the Exit full screen button in the top corner.");
    else if (!on && was && !settings.scanning) $("btn-fullscreen").focus();
    layoutSoon();
  }
  function toggleFullscreen() {
    if (pseudoFs) { pseudoFs = false; updateFs(); return; }
    if (fsElement()) { var ex = document.exitFullscreen || document.webkitExitFullscreen; if (ex) { var r0 = ex.call(document); if (r0 && r0.catch) r0.catch(function () {}); } return; }
    if (!fsSupported() || isStandalone()) { fallbackFullscreen(); return; }
    try { var r = root.requestFullscreen ? root.requestFullscreen() : root.webkitRequestFullscreen(); if (r && r.catch) r.catch(fallbackFullscreen); }
    catch (err) { fallbackFullscreen(); }
  }
  document.addEventListener("fullscreenchange", updateFs);
  document.addEventListener("webkitfullscreenchange", updateFs);
  $("btn-fullscreen").addEventListener("click", toggleFullscreen);
  $("btn-exit-fs").addEventListener("click", toggleFullscreen);

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) { endLine(); endKbdPen(); toneStop(true); }
  });

  /* ---------- Start ---------- */
  root.classList.toggle("contrast", !!settings.contrast);
  if (settings.contrast) { var meta0 = document.querySelector('meta[name="theme-color"]'); if (meta0) meta0.content = "#000000"; }
  kbdHome();
  buildBox();
  buildGrid();
  layout();
  if (isStandalone()) { pseudoFs = true; updateFs(); }
  if (settings.scanning) startScan();

  // For testing (and for the home page thumbnail).
  window.SymmetryPainter = {
    state: function () {
      return { mirror: settings.mirror, colour: state.colour, tool: state.tool, size: state.size, ops: ops.length,
        marks: visibleOps().length, scan: { level: scan.level, idx: scan.idx }, paper: size, settings: settings };
    },
    paintLine: function (pts, opts) {
      opts = opts || {};
      if (opts.colour) state.colour = opts.colour;
      if (opts.size) state.size = opts.size;
      state.tool = "brush";
      startLine(pts[0], pts[1]);
      for (var i = 2; i < pts.length; i += 2) extendLine(pts[i], pts[i + 1]);
      endLine(); paintBox();
    },
    stamp: function (shape, x, y, opts) {
      opts = opts || {};
      if (opts.colour) state.colour = opts.colour;
      if (opts.size) state.size = opts.size;
      state.tool = shape; stampAt(x, y); paintBox();
    },
    setMirror: function (id) { setMirror(id, false); },
    picture: function (px) { return renderPicture(px || 400).toDataURL(); }
  };
})();
