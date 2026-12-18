/* Drawn To Sound: draw a line and hear it as music.

   A light (the playhead) sweeps from left to right and plays every line it crosses. Higher on the
   page is a higher note. Lines snap to the notes of a pleasant scale (js/instruments.js), so any
   scribble sounds nice. Each line keeps the instrument it was drawn with, so several instruments
   can play together.

   Ways to draw: finger or mouse (several fingers at once), "Surprise line" (also a switch press or
   Space), switch scanning of the buttons, the face or sound switch (shared/face-switch.js), and
   "Draw in the air": a hand in front of the camera (js/hands.js, on this device only).
   Lines are kept only while the page is open (nothing is saved).

   Links (this visit only, not saved): ?scale=happy|calm|doremi|dreamy &speed=slow|medium|fast
   &inst=bells|piano|harp|marimba|flute|space &press=surprise|play|scan &scan=1 */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var root = document.documentElement;
  var INSTR = window.TUNE_INSTRUMENTS, SCALES = window.TUNE_SCALES;
  var STEPS = 32; // the sweep is cut into this many steps; a line can start a note on each one
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function load(key, fallback) { try { var v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; } catch (e) { return fallback; } }
  function store(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* private mode */ } }
  function instById(id) { for (var i = 0; i < INSTR.length; i++) if (INSTR[i].id === id) return INSTR[i]; return null; }

  /* ---------- Settings (saved on this device) and link options (this visit only) ---------- */
  var SKEY = "draw-tune-settings";
  var DEFAULTS = {
    scale: "happy", sweep: 6.5, volume: 80, hear: true, autoplay: true, names: true,
    lineSize: "thick", look: "metal", calm: false, press: "surprise", scanSeconds: 2, pen: "point", steady: "balanced", showCam: true, bones: false, hands: 1, menu: true, engine: "auto", limit: "20", camera: "", turn: "auto", turnBy: {}, preload: true, beat: false, beatStyle: "simple",
    inst: "bells", fsTipSeen: false
  };
  if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) DEFAULTS.calm = true;
  var saved = load(SKEY, {});
  var settings = Object.assign({}, DEFAULTS, saved);
  function setSetting(key, value) { settings[key] = value; saved[key] = value; store(SKEY, saved); }
  // Link options win for this visit only (they are not saved).
  var q = new URLSearchParams(location.search);
  var fromLink = {};
  if (SCALES[q.get("scale")]) fromLink.scale = q.get("scale");
  var SPEEDS = { slow: 10, medium: 6.5, fast: 4 };
  if (SPEEDS[q.get("speed")]) fromLink.sweep = SPEEDS[q.get("speed")];
  if (instById(q.get("inst"))) fromLink.inst = q.get("inst");
  if (/^(surprise|play|scan)$/.test(q.get("press") || "")) fromLink.press = q.get("press");
  if (q.get("scan") === "1") fromLink.press = "scan";
  if (q.get("cpu") === "1") fromLink.engine = "cpu";
  if (/^[124]$/.test(q.get("hands") || "")) fromLink.hands = Number(q.get("hands"));
  if (q.get("beat") === "1" || q.get("beat") === "0") fromLink.beat = q.get("beat") === "1";
  if (/^(simple|bouncy|march|gentle)$/.test(q.get("beatstyle") || "")) fromLink.beatStyle = q.get("beatstyle");
  if (q.get("scan") === "0" && settings.press === "scan") fromLink.press = "surprise";
  // Face or sound switch with Forward / Back / Select needs the buttons to scan.
  if (window.FaceSwitch && window.FaceSwitch.active() && window.FaceSwitch.mode && window.FaceSwitch.mode() === "step") fromLink.press = "scan";
  Object.assign(settings, fromLink);
  if (!SCALES[settings.scale]) settings.scale = "happy";
  if (!instById(settings.inst)) settings.inst = "bells";
  function scanning() { return settings.press === "scan"; }

  /* ---------- Spoken updates for screen readers ---------- */
  var liveTimer = 0;
  function announce(text) {
    var el = $("live");
    clearTimeout(liveTimer);
    el.textContent = "";
    liveTimer = setTimeout(function () { el.textContent = text; }, 60);
  }

  /* ---------- Notes: rows from low (bottom) to high (top) ---------- */
  function notes() { return SCALES[settings.scale].notes; }
  function pad() { return 0.5 / notes().length; } // half a row of space at the top and bottom
  function yOfRow(r) { var n = notes().length, p = pad(); return p + (1 - 2 * p) * (1 - r / (n - 1)); }
  function rowOf(y) { var n = notes().length, p = pad(); return clamp(Math.round((1 - (y - p) / (1 - 2 * p)) * (n - 1)), 0, n - 1); }

  /* ---------- Sound engine ---------- */
  var AC = window.AudioContext || window.webkitAudioContext;
  var ctx = null, master = null, beatOut = null, noiseBuf = null;
  // The engine starts on the first touch or key, not when the page loads: an iPhone or iPad only lets
  // Web Audio through its silent switch when the page asks for "playback" before the engine is made.
  function initEngine() {
    if (ctx || !AC) return;
    if (navigator.audioSession) { try { navigator.audioSession.type = "playback"; } catch (e) { /* ignore */ } }
    else unmuteOldIos();
    try { ctx = new AC({ latencyHint: "interactive" }); } catch (e) { try { ctx = new AC(); } catch (e2) { ctx = null; } }
    if (!ctx) return;
    // Notes -> volume -> a little echo of a room -> a gentle limiter -> speakers.
    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.2;
    master = ctx.createGain();
    var dry = ctx.createGain(), wet = ctx.createGain(), verb = ctx.createConvolver();
    dry.gain.value = 0.85; wet.gain.value = 0.28;
    verb.buffer = roomEcho(ctx, 2.2);
    master.connect(dry); dry.connect(comp);
    // The drum beat skips the room echo (drums sound muddy with it).
    beatOut = ctx.createGain(); beatOut.connect(comp);
    noiseBuf = window.LOOP_NOISE ? window.LOOP_NOISE(ctx) : null;
    master.connect(verb); verb.connect(wet); wet.connect(comp);
    comp.connect(ctx.destination);
    applyVolume();
    wakeAudio();
  }
  function roomEcho(c, secs) {
    var len = Math.floor(c.sampleRate * secs), b = c.createBuffer(2, len, c.sampleRate);
    for (var ch = 0; ch < 2; ch++) {
      var d = b.getChannelData(ch);
      for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    return b;
  }
  // Older iPhones and iPads (before iOS 17) have no audioSession: a silent looping media element
  // makes the page count as media, so Web Audio is heard even with the silent switch on.
  function unmuteOldIos() {
    var ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (!ios) return;
    try {
      var sr = 8000, n = 800, buf = new ArrayBuffer(44 + n), v = new DataView(buf);
      var str = function (o, t) { for (var i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
      str(0, "RIFF"); v.setUint32(4, 36 + n, true); str(8, "WAVEfmt "); v.setUint32(16, 16, true);
      v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr, true);
      v.setUint16(32, 1, true); v.setUint16(34, 8, true); str(36, "data"); v.setUint32(40, n, true);
      for (var j = 0; j < n; j++) v.setUint8(44 + j, 128);
      var el = document.createElement("audio");
      el.setAttribute("x-webkit-airplay", "deny");
      el.loop = true; el.preload = "auto";
      el.src = URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
      var p = el.play(); if (p && p.catch) p.catch(function () {});
    } catch (e) { /* ignore */ }
  }
  ["pointerdown", "touchstart", "mousedown", "keydown", "click"].forEach(function (type) {
    document.addEventListener(type, initEngine, { capture: true, passive: true });
  });
  function wakeAudio() {
    if (ctx && ctx.state !== "running") { try { var p = ctx.resume(); if (p && p.catch) p.catch(function () {}); } catch (e) { /* ignore */ } }
  }
  function applyVolume() {
    if (!master) return;
    master.gain.setTargetAtTime(Math.pow(settings.volume / 100, 1.6) * 0.9, ctx.currentTime, 0.03);
    if (beatOut) beatOut.gain.setTargetAtTime(Math.pow(settings.volume / 100, 1.6) * 0.5, ctx.currentTime, 0.03);
  }
  function playNote(inst, row, hold, t) {
    initEngine();
    if (!ctx) return;
    wakeAudio();
    var m = notes()[row];
    window.TUNE_PLAY(inst, ctx, master, t || ctx.currentTime + 0.01, window.TUNE_FREQ(m), hold);
  }

  /* ---------- The lines ----------
     Each line: { inst, pts: [{x, y}] (0..1 across and down the drawing), shown: how much of it is
     drawn so far (a surprise line draws itself), surprise: true/false } */
  var lines = [];
  var MAX_LINES = 20;
  var fading = []; // old lines making room: they fade out instead of vanishing
  var toldRoom = false;
  var plan = []; // plan[step] = [{ inst, row, hold }]: the notes each step plays
  function addLine(line) {
    lines.push(line);
    // Too many: the oldest fade away (never one that someone is still drawing).
    while (settings.limit !== "none" && lines.length > MAX_LINES) {
      var i = 0;
      while (i < lines.length && Object.keys(drawing).some(function (k) { return drawing[k].line === lines[i]; })) i++;
      if (i >= lines.length - 1) break;
      var old = lines.splice(i, 1)[0];
      old.gone = performance.now(); fading.push(old);
      if (!toldRoom) { toldRoom = true; camHint("The oldest lines fade away to make room. Tap Clear to start fresh."); }
    }
    clearUndo();
    updateHint();
  }
  function updateHint() { $("hint").hidden = lines.length > 0 || !!handOn; }

  // Work out which notes each step plays. A line plays a note where it crosses the middle of a step;
  // a held (flat) line plays it again every 4 steps (the long instruments keep sounding instead).
  function replan() {
    var p = [];
    for (var k = 0; k < STEPS; k++) p.push([]);
    lines.forEach(function (line) {
      var rows = [];
      for (var k2 = 0; k2 < STEPS; k2++) rows.push({});
      var pts = line.pts;
      function mark(k, y) { if (k >= 0 && k < STEPS) rows[k][rowOf(y)] = true; }
      for (var i = 0; i < pts.length; i++) {
        var a = pts[i];
        mark(Math.floor(a.x * STEPS), a.y);
        if (i === 0) continue;
        var b = pts[i - 1], lo = Math.min(a.x, b.x), hi = Math.max(a.x, b.x);
        for (var k3 = Math.ceil(lo * STEPS - 0.5); k3 + 0.5 <= hi * STEPS; k3++) {
          var cx = (k3 + 0.5) / STEPS;
          if (cx < lo) continue;
          var t = hi > lo ? (cx - b.x) / (a.x - b.x) : 0;
          mark(k3, b.y + (a.y - b.y) * t);
        }
      }
      // At most 3 notes from one line on one step (the lowest, highest and one between).
      var sets = rows.map(function (o) {
        var r = Object.keys(o).map(Number).sort(function (x, y) { return x - y; });
        if (r.length > 3) r = [r[0], r[Math.floor(r.length / 2)], r[r.length - 1]];
        return r;
      });
      var long = !!window.TUNE_LONG[line.inst], sd = stepDur();
      for (var k4 = 0; k4 < STEPS; k4++) {
        sets[k4].forEach(function (r) {
          var run = 0; // how many steps in a row this note was already sounding
          for (var j = k4 - 1; j >= 0 && sets[j].indexOf(r) >= 0; j--) run++;
          var again = long ? run > 0 && run % 8 === 0 : run > 0 && run % 4 === 0;
          if (run > 0 && !again) return;
          var len = 1;
          for (var j2 = k4 + 1; j2 < STEPS && sets[j2].indexOf(r) >= 0 && len < (long ? 8 : 4); j2++) len++;
          p[k4].push({ inst: line.inst, row: r, hold: len * sd });
        });
      }
    });
    plan = p;
  }

  /* ---------- The beat: drums in time with the light (the drum sounds are Loop Grid's) ----------
     The sweep is 2 bars of 4 beats; each step is a sixteenth note. Patterns are for one bar (16 steps). */
  var BEATS = {
    simple: { boom: [0, 8], clap: [4, 12], tss: [0, 2, 4, 6, 8, 10, 12, 14] },
    bouncy: { boom: [0, 6, 10], clap: [4, 12], tss: [0, 2, 4, 6, 8, 10, 12, 14, 15] },
    march: { boom: [0, 4, 8, 12], clap: [], tss: [2, 6, 10, 14] },
    gentle: { boom: [0], clap: [], tss: [0, 4, 8, 12] }
  };
  function playBeat(s, t) {
    if (!settings.beat || !beatOut || !window.LOOP_PLAY) return;
    var pat = BEATS[settings.beatStyle] || BEATS.simple, k = s % 16;
    Object.keys(pat).forEach(function (id) { if (pat[id].indexOf(k) >= 0) window.LOOP_PLAY(id, ctx, beatOut, t, noiseBuf); });
  }
  function showBeat() {
    var b = $("btn-beat");
    b.setAttribute("aria-pressed", settings.beat ? "true" : "false");
    $("beat-label").textContent = settings.beat ? "Beat on" : "Beat off";
  }
  $("btn-beat").addEventListener("click", function () {
    change("beat", !settings.beat);
    showBeat();
    if (settings.beat && !playing) play();
    announce(settings.beat ? "The beat is on." : "The beat is off.");
  });

  /* ---------- Player (a lookahead scheduler on the audio clock) ---------- */
  var playing = false, step = 0, nextAt = 0, timer = null, visQueue = [], head = { step: -1, at: 0 };
  function stepDur() { return settings.sweep / STEPS; }
  function schedule() {
    if (!playing) return;
    if (ctx.currentTime > nextAt + 0.5) nextAt = ctx.currentTime + 0.05; // after a pause: do not catch up
    while (nextAt < ctx.currentTime + 0.12) {
      var s = step;
      playBeat(s, nextAt);
      (plan[s] || []).forEach(function (n) { window.TUNE_PLAY(n.inst, ctx, master, nextAt, window.TUNE_FREQ(notes()[n.row]), n.hold); });
      visQueue.push({ step: s, at: nextAt, notes: plan[s] || [] });
      nextAt += stepDur();
      step = (step + 1) % STEPS;
    }
  }
  function play() {
    initEngine();
    if (!ctx) { announce("Sound needs a newer browser. Please update this device's software."); return; }
    wakeAudio();
    replan();
    playing = true; step = 0; visQueue = [];
    nextAt = ctx.currentTime + 0.06;
    clearInterval(timer);
    timer = setInterval(schedule, 25);
    schedule();
    showPlay();
    announce(lines.length ? "Playing." : "Playing. Draw a line to hear it.");
  }
  function stop(quiet) {
    if (!playing) return;
    playing = false;
    clearInterval(timer); timer = null; visQueue = [];
    head.step = -1;
    showPlay();
    if (!quiet) announce("Stopped.");
  }
  function showPlay() {
    var b = $("btn-play");
    b.setAttribute("aria-pressed", playing ? "true" : "false");
    b.classList.toggle("is-playing", playing);
    $("play-label").textContent = playing ? "Stop" : "Play";
  }
  $("btn-play").addEventListener("click", function () { if (playing) stop(); else play(); });
  function startIfAuto() { if (settings.autoplay && !playing) play(); }

  /* ---------- Drawing on the canvas ---------- */
  var wrap = $("canvas-wrap"), canvas = $("canvas"), g = canvas.getContext("2d");
  var W = 0, H = 0, DPR = 1;
  function fit() {
    W = wrap.clientWidth; H = wrap.clientHeight;
    // Sharp, but not more than about 3 million pixels: big screens (interactive whiteboards, 4K)
    // otherwise spend so long painting the lines that the hand finder falls behind.
    DPR = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(3e6 / Math.max(1, W * H)));
    DPR = Math.max(DPR, 0.75);
    canvas.width = Math.max(1, Math.round(W * DPR)); canvas.height = Math.max(1, Math.round(H * DPR));
  }
  window.addEventListener("resize", fit);
  if (window.ResizeObserver) new ResizeObserver(fit).observe(wrap);

  var drawing = {}; // pointerId -> { line, lastRow, lastNoteAt }
  function pos(e) {
    var r = canvas.getBoundingClientRect();
    return { x: clamp((e.clientX - r.left) / r.width, 0, 1), y: clamp((e.clientY - r.top) / r.height, 0, 1) };
  }
  // Play the note under the pen when it moves to a new one (so drawing itself makes music).
  function penNote(d, p) {
    var r = rowOf(p.y), now = performance.now();
    if (r === d.lastRow || now - d.lastNoteAt < 70) return;
    d.lastRow = r; d.lastNoteAt = now;
    if (settings.hear) playNote(d.line.inst, r, 0.25);
    sparkle(p.x, yOfRow(r), d.line.inst, 0.7);
  }
  function penDown(id, p, inst) {
    var line = { inst: inst || settings.inst, pts: [p], shown: 1 };
    addLine(line);
    drawing[id] = { line: line, lastRow: -1, lastNoteAt: 0 };
    penNote(drawing[id], p);
  }
  function penMove(id, p) {
    var d = drawing[id];
    if (!d) return;
    var last = d.line.pts[d.line.pts.length - 1], dx = (p.x - last.x) * W, dy = (p.y - last.y) * H;
    if (dx * dx + dy * dy < 9) return; // a new point every 3 pixels or more
    d.line.pts.push(p);
    penNote(d, p);
    if (playing && performance.now() - lastReplan > 120) { lastReplan = performance.now(); replan(); }
  }
  var lastReplan = 0;
  function penUp(id) {
    if (!drawing[id]) return;
    delete drawing[id];
    replan();
    startIfAuto();
  }
  canvas.addEventListener("pointerdown", function (e) {
    if (scanning() || openPanel || e.button > 0) return;
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    if (erasing) { var p0 = pos(e); erasers[e.pointerId] = p0; eraseAlong(p0, p0); return; }
    penDown(e.pointerId, pos(e));
  });
  canvas.addEventListener("pointermove", function (e) {
    if (erasers[e.pointerId]) { var p1 = pos(e); eraseAlong(erasers[e.pointerId], p1); erasers[e.pointerId] = p1; return; }
    if (!drawing[e.pointerId]) return;
    var list = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
    if (list && list.length) list.forEach(function (ce) { penMove(e.pointerId, pos(ce)); });
    else penMove(e.pointerId, pos(e));
  });
  ["pointerup", "pointercancel", "lostpointercapture"].forEach(function (t) {
    canvas.addEventListener(t, function (e) { delete erasers[e.pointerId]; penUp(e.pointerId); });
  });
  // No page scroll or zoom while drawing on an iPad.
  canvas.addEventListener("touchstart", function (e) { if (!scanning()) e.preventDefault(); }, { passive: false });

  /* ---------- Surprise line: a scribble that draws itself ---------- */
  function rand(a, b) { return a + Math.random() * (b - a); }
  function surpriseLine() {
    var kind = Math.floor(Math.random() * 3), pts = [], n = 160;
    var x0 = rand(0.04, 0.25), x1 = rand(0.75, 0.96), yc = rand(0.3, 0.7);
    var p1 = rand(0, 6.28), p2 = rand(0, 6.28), f1 = rand(0.6, 1.6), f2 = rand(2, 3.5);
    var loops = Math.round(rand(2, 4)), r = rand(0.07, 0.12), stair = rand(0.1, 0.13);
    for (var i = 0; i <= n; i++) {
      var u = i / n, x = x0 + (x1 - x0) * u, y;
      if (kind === 0) { // a wave
        y = yc + 0.22 * Math.sin(6.283 * f1 * u + p1) + 0.07 * Math.sin(6.283 * f2 * u + p2);
      } else if (kind === 1) { // loops, like a spring
        x -= r * 0.9 * Math.sin(6.283 * loops * u);
        y = yc + 0.12 * Math.sin(6.283 * f1 * u + p1) - r * 1.3 * Math.cos(6.283 * loops * u) + r * 0.6;
      } else { // stairs up, then down, like a scale
        var sIdx = Math.min(7, Math.floor(u * 8)), level = sIdx < 4 ? sIdx : 7 - sIdx;
        y = yc + 0.2 - level * stair;
      }
      pts.push({ x: clamp(x, 0.01, 0.99), y: clamp(y, 0.03, 0.97) });
    }
    // Keep at most 3 surprise lines, so the drawing never gets too busy.
    var sur = lines.filter(function (l) { return l.surprise; });
    if (sur.length >= 3) lines.splice(lines.indexOf(sur[0]), 1);
    var line = { inst: settings.inst, pts: pts, shown: 0, surprise: true, born: performance.now() };
    addLine(line);
    replan();
    if (!playing) play();
    announce("A surprise " + instById(settings.inst).name.toLowerCase() + " line.");
  }
  $("btn-surprise").addEventListener("click", surpriseLine);

  /* ---------- Clear (with a way back for 10 seconds) ---------- */
  var undo = null, undoTimer = 0;
  function clearUndo() {
    if (!undo) return;
    undo = null; clearTimeout(undoTimer);
    $("btn-clear").querySelector("span").textContent = "Clear";
  }
  $("btn-clear").addEventListener("click", function () {
    if (undo) {
      lines = undo; clearUndo(); replan(); updateHint();
      announce("Your lines are back.");
      return;
    }
    if (!lines.length) { announce("There are no lines yet."); return; }
    undo = lines; lines = []; drawing = {}; replan(); updateHint();
    $("btn-clear").querySelector("span").textContent = "Bring it back";
    undoTimer = setTimeout(clearUndo, 10000);
    announce("Cleared. Press Bring it back to undo.");
  });

  /* ---------- Hide or show the buttons (more room to draw). Always shown with switch scanning. ---------- */
  function showMenu(say) {
    var open = settings.menu !== false || scanning();
    $("controls").classList.toggle("collapsed", !open);
    $("btn-menu").setAttribute("aria-expanded", open ? "true" : "false");
    $("btn-menu").hidden = scanning();
    $("menu-label").textContent = open ? "Hide buttons" : "Show buttons";
    if (say) announce(open ? "The buttons are showing." : "The buttons are hidden. Press Show buttons to bring them back.");
  }
  $("btn-menu").addEventListener("click", function () { setSetting("menu", settings.menu === false); showMenu(true); });
  showMenu(false);

  /* ---------- Eraser: rub a line to take it away (it fades out; Bring it back undoes it) ---------- */
  var erasing = false, erasers = {}; // pointerId -> last point
  function setErasing(on, say) {
    erasing = on;
    $("btn-erase").setAttribute("aria-pressed", on ? "true" : "false");
    wrap.classList.toggle("erasing", on);
    if (on) Object.keys(drawing).forEach(function (k) { if (k.indexOf("hand") !== 0) penUp(k); });
    if (say) announce(on ? "Eraser on. Rub a line to take it away." : "Eraser off. Draw again.");
  }
  function busyLine(line) { return Object.keys(drawing).some(function (k) { return drawing[k].line === line; }); }
  function segDist(px, py, ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? clamp(((px - ax) * dx + (py - ay) * dy) / l, 0, 1) : 0;
    return Math.hypot(px - ax - t * dx, py - ay - t * dy);
  }
  function eraseLines(list, why) {
    if (!list.length) return;
    if (!undo) undo = lines.slice(); // Bring it back gives back everything erased in the last 10 seconds
    var now = performance.now();
    lines = lines.filter(function (l) { return list.indexOf(l) < 0; });
    list.forEach(function (l) { l.gone = now; fading.push(l); sparkle(l.pts[0].x, l.pts[0].y, l.inst, 1); });
    if (settings.hear) playNote(list[0].inst, 0, 0.12);
    replan(); updateHint();
    $("btn-clear").querySelector("span").textContent = "Bring it back";
    clearTimeout(undoTimer); undoTimer = setTimeout(clearUndo, 10000);
    announce(why || (list.length === 1 ? "A line was erased." : list.length + " lines were erased."));
  }
  // Take away every line that the eraser passes over, from a to b (0..1 across and down).
  function eraseAlong(a, b) {
    var r = Math.max(22, lineWidth() * 0.9), ax = a.x * W, ay = a.y * H, bx = b.x * W, by = b.y * H, hit = [];
    lines.forEach(function (line) {
      if (busyLine(line)) return;
      var n = line.surprise ? Math.max(1, Math.round(line.pts.length * line.shown)) : line.pts.length;
      for (var i = 0; i < n; i++) {
        var q = line.pts[i], c = line.pts[Math.min(n - 1, i + 1)];
        // the eraser's path against this piece of the line: close at either end, or crossing it
        if (segDist(q.x * W, q.y * H, ax, ay, bx, by) < r || segDist(ax, ay, q.x * W, q.y * H, c.x * W, c.y * H) < r || segDist(bx, by, q.x * W, q.y * H, c.x * W, c.y * H) < r) { hit.push(line); return; }
      }
    });
    eraseLines(hit);
  }
  $("btn-erase").addEventListener("click", function () {
    // A switch can't rub, so with switch scanning the button takes away the newest line.
    if (scanning()) {
      for (var i = lines.length - 1; i >= 0; i--) if (!busyLine(lines[i])) { eraseLines([lines[i]], "The newest line was erased. Press Clear (Bring it back) to undo."); return; }
      announce("There are no lines to erase."); return;
    }
    setErasing(!erasing, true);
  });

  /* ---------- Instruments ---------- */
  var SHAPES = {
    circle: '<circle cx="12" cy="12" r="8"/>',
    square: '<rect x="4.5" y="4.5" width="15" height="15" rx="2"/>',
    triangle: '<path d="M12 3.5 21 19.5H3z"/>',
    diamond: '<path d="M12 2.5 21.5 12 12 21.5 2.5 12z"/>',
    wave: '<path d="M2.5 15c2.5-7 5-7 7 0s4.5 7 7 0 3.5-5 5-3" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round"/>',
    star: '<path d="M12 2.5l2.9 6 6.6.8-4.9 4.5 1.3 6.5L12 17l-5.9 3.3 1.3-6.5-4.9-4.5 6.6-.8z"/>'
  };
  var instBtns = [];
  INSTR.forEach(function (inst) {
    var b = document.createElement("button");
    b.type = "button"; b.className = "inst";
    b.style.setProperty("--c", inst.color);
    b.dataset.inst = inst.id;
    b.innerHTML = '<span class="dot"><svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">' + SHAPES[inst.shape] + '</svg></span><span class="nm">' + inst.name + "</span>";
    b.addEventListener("click", function () { chooseInst(inst.id, true); });
    $("instruments").appendChild(b);
    instBtns.push(b);
  });
  function chooseInst(id, say) {
    if (say && erasing) setErasing(false, false);
    settings.inst = id;
    if (!fromLink.inst || id !== fromLink.inst) { delete fromLink.inst; setSetting("inst", id); }
    instBtns.forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.inst === id ? "true" : "false"); });
    if (say) {
      playNote(id, Math.floor(notes().length / 2), 0.4);
      announce(instById(id).name + ". New lines play the " + instById(id).name.toLowerCase() + ".");
    }
  }
  chooseInst(settings.inst, false);

  /* ---------- Draw in the air (camera hand tracking, on this device only) ---------- */
  var video = $("cam"), handOn = false;
  /* One "pen" for each hand the camera can follow (Settings: 1, 2 or 4 hands). Each keeps its own
     smoothing, line and instrument, so two children (or two hands) can play a duet.
     hand: the smoothed fingertip (for the pointer ring); raw: where it was last seen, unsmoothed. */
  function newPen(k) {
    return { k: k, id: "hand" + k, hand: null, raw: null, down: false, yesSince: 0, noSince: 0, lostAt: 0, seen: false,
      fingers: { index: false, middle: false, ring: false, pinky: false }, pinched: false,
      fx: null, fy: null, trail: [], bones: null };
  }
  var pens = [newPen(0), newPen(1), newPen(2), newPen(3)];
  function handCount() { return settings.hands === 2 || settings.hands === 4 ? settings.hands : 1; }
  // Hand 1 plays the chosen instrument; the others play the next ones on the list (own colour too).
  function penInst(pen) {
    if (pen.k === 0) return settings.inst;
    var i = 0; for (var j = 0; j < INSTR.length; j++) if (INSTR[j].id === settings.inst) i = j;
    return INSTR[(i + pen.k) % INSTR.length].id;
  }
  function forgetPens() { pens.forEach(function (pen) { pen.hand = null; pen.raw = null; pen.bones = null; pen.fx = pen.fy = null; pen.lostAt = 0; pen.yesSince = 0; }); }
  function camStatus(text) { $("cam-status").textContent = text; }
  // A short tip on the picture when drawing stopped for a reason the child may not have meant
  // (shown, not spoken, so it never talks over the music; the same tip at most every 10 s).
  var hintT = 0, hintSaid = {};
  function camHint(text) {
    var now = performance.now();
    if (!handOn || (hintSaid[text] && now - hintSaid[text] < 10000)) return;
    hintSaid[text] = now;
    camStatus(text);
    clearTimeout(hintT);
    hintT = setTimeout(function () { if ($("cam-status").textContent === text) camStatus(""); }, 4000);
  }
  function showCamBtn() {
    $("btn-cam").setAttribute("aria-pressed", handOn ? "true" : "false");
    $("cam-label").textContent = handOn ? "Stop the camera" : "Draw in the air";
    video.hidden = !handOn || !settings.showCam;
    if (!handOn) $("btn-next-cam").hidden = true;
    var vb = $("btn-video");
    vb.hidden = !handOn;
    vb.setAttribute("aria-pressed", settings.showCam ? "true" : "false");
    $("video-label").textContent = settings.showCam ? "Hide the camera picture" : "Show the camera picture";
    $("set-show-cam").checked = !!settings.showCam;
    updateHint();
  }
  // Where a point of the camera picture is on the drawing: the picture fills the drawing (cropped
  // to fit), so the line appears right where the finger is in the picture. In pixels.
  function toDrawing(pt, h) {
    var vw = h.vw || 640, vh = h.vh || 480, s = Math.max(W / vw, H / vh);
    return { x: (W - vw * s) / 2 + pt.x * vw * s, y: (H - vh * s) / 2 + pt.y * vh * s };
  }

  /* One Euro filter (Casiez, Roussel and Vogel, 2012): smooths a lot when the hand moves slowly
     (no wobble), and little when it moves fast (no lag). Works in pixels and seconds. */
  var STEADY = { steady: [0.5, 0.004], balanced: [1.0, 0.012], quick: [2.2, 0.03] };
  function OneEuro() { this.x = null; this.dx = 0; this.t = 0; }
  OneEuro.prototype.alpha = function (cutoff, dt) { var r = 2 * Math.PI * cutoff * dt; return r / (r + 1); };
  OneEuro.prototype.filter = function (v, t) {
    if (this.x === null) { this.x = v; this.t = t; return v; }
    var dt = Math.max(0.001, t - this.t), p = STEADY[settings.steady] || STEADY.balanced;
    this.t = t;
    var dx = (v - this.x) / dt;
    this.dx += this.alpha(1, dt) * (dx - this.dx);
    var cutoff = p[0] + p[1] * Math.abs(this.dx);
    this.x += this.alpha(cutoff, dt) * (v - this.x);
    return this.x;
  };

  // Is the hand making the drawing shape? Each finger has two levels (straight above one, bent below
  // the other), so a finger that is half way does not flicker between drawing and not drawing.
  function wantsToDraw(h, handPen) {
    var f = handPen.fingers;
    // The pointing finger counts as up a little sooner, and the other fingers need to be clearly open
    // before they stop the line (a half-curled middle finger no longer stops it).
    ["index", "middle", "ring", "pinky"].forEach(function (k) {
      var on = k === "index" ? 1.15 : 1.35, off = k === "index" ? 1.0 : 1.15;
      if (!f[k] && h[k] > on) f[k] = true;
      else if (f[k] && h[k] < off) f[k] = false;
    });
    if (!handPen.pinched && h.pinch < 0.35) handPen.pinched = true;
    else if (handPen.pinched && h.pinch > 0.6) handPen.pinched = false;
    if (settings.pen === "any") return true;
    if (settings.pen === "pinch") return handPen.pinched;
    return f.index && !f.middle && !f.ring && !f.pinky;
  }

  // Add a smoothed point to the line, with in-between points on a gentle curve (Catmull-Rom), so the
  // line is round even when the hand moves fast between two camera pictures.
  function handLinePoint(pen, px, py) {
    var trail = pen.trail;
    var p = { x: clamp(px / W, 0, 1), y: clamp(py / H, 0, 1) };
    trail.push(p);
    if (trail.length > 4) trail.shift();
    if (trail.length < 4) { if (trail.length >= 2) penMove(pen.id, trail[trail.length - 2]); return; }
    var p0 = trail[0], p1 = trail[1], p2 = trail[2], p3 = trail[3];
    for (var i = 1; i <= 3; i++) {
      var t = i / 3, t2 = t * t, t3 = t2 * t;
      penMove(pen.id, {
        x: clamp(0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3), 0, 1),
        y: clamp(0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3), 0, 1)
      });
    }
  }
  function handPenUp(pen) {
    if (!pen) { pens.forEach(handPenUp); return; }
    if (!pen.down) return;
    if (pen.trail.length >= 2) penMove(pen.id, pen.trail[pen.trail.length - 1]); // finish the line at the last point
    pen.down = false; pen.trail = [];
    penUp(pen.id);
  }

  var GRACE = 600;      // ms: the hand may vanish for a moment (a blur, a fast move) without ending the line
  var LIFT = 250;       // ms: the drawing shape must be gone this long before the line ends
  var START = 60;       // ms: and there this long before a line starts
  // Every camera picture: the hands seen (none, one or more). Each is given to the pen that was
  // nearest to it last time, so a hand keeps its own line even when the hand finder lists them in a
  // different order.
  function onHands(list, now) {
    now = now || performance.now();
    var n = handCount(), seen = (list || []).slice(0, n).map(function (h) {
      var pt = settings.pen === "pinch" ? { x: (h.tip.x + h.thumb.x) / 2, y: (h.tip.y + h.thumb.y) / 2 } : h.tip;
      return { h: h, raw: toDrawing(pt, h) };
    });
    var free = pens.slice(0, n), pairs = [];
    seen.forEach(function (o, i) { free.forEach(function (pen) {
      if (pen.raw) pairs.push({ i: i, pen: pen, d: Math.hypot(o.raw.x - pen.raw.x, o.raw.y - pen.raw.y) });
    }); });
    pairs.sort(function (a, b) { return a.d - b.d; });
    var used = {}, got = {};
    pairs.forEach(function (q) { if (used[q.i] || got[q.pen.k]) return; used[q.i] = true; got[q.pen.k] = true; onePen(q.pen, seen[q.i], now); });
    // New hands take a pen nobody is using (one with no hand first).
    seen.forEach(function (o, i) {
      if (used[i]) return;
      var pen = null;
      for (var k = 0; k < n; k++) if (!got[k] && !pens[k].raw) { pen = pens[k]; break; }
      if (!pen) for (var k2 = 0; k2 < n; k2++) if (!got[k2]) { pen = pens[k2]; break; }
      if (!pen) return;
      used[i] = true; got[pen.k] = true; onePen(pen, o, now);
    });
    pens.forEach(function (pen) { if (!got[pen.k]) onePen(pen, null, now); });
  }
  function onePen(handPen, o, now) {
    if (!o) {
      if (!handPen.raw && !handPen.down) return;
      if (!handPen.lostAt) handPen.lostAt = now;
      if (now - handPen.lostAt > GRACE) {
        if (handPen.down && now - handPen.downAt > 600) camHint(handPen.edge ? "Your hand went out of the camera picture. Keep it inside to draw." : "The camera lost your hand. Try more light, or move a little slower.");
        handPen.hand = null; handPen.raw = null; handPen.bones = null; handPen.fx = handPen.fy = null; handPenUp(handPen); handPen.yesSince = 0; handPen.lostAt = 0; }
      return;
    }
    var h = o.h, raw = o.raw, hand = handPen.hand;
    var lostFor = handPen.lostAt ? now - handPen.lostAt : 0;
    handPen.lostAt = 0; handPen.raw = raw;
    handPen.edge = h.edge;
    // Back after a short gap but somewhere else: end the old line rather than join with a jump.
    if (lostFor && hand && Math.hypot(raw.x - hand.x * W, raw.y - hand.y * H) > Math.min(W, H) * 0.15) { handPenUp(handPen); handPen.fx = handPen.fy = null; }
    if (!handPen.fx) { handPen.fx = new OneEuro(); handPen.fy = new OneEuro(); }
    var sx = handPen.fx.filter(raw.x, now / 1000), sy = handPen.fy.filter(raw.y, now / 1000);
    hand = handPen.hand = { x: clamp(sx / W, 0, 1), y: clamp(sy / H, 0, 1) };
    // The hand's outline, moved by the same amount the smoothing moved the finger tip, so they line up.
    var ox = sx - raw.x, oy = sy - raw.y;
    handPen.bones = h.pts ? h.pts.map(function (q) { var d = toDrawing(q, h); return { x: d.x + ox, y: d.y + oy }; }) : null;
    var want = wantsToDraw(h, handPen);
    if (want) { handPen.noSince = 0; if (!handPen.yesSince) handPen.yesSince = now; }
    else { handPen.yesSince = 0; if (!handPen.noSince) handPen.noSince = now; }
    if (erasing) {
      // The eraser: the drawing shape rubs out lines instead of drawing.
      if (handPen.down) handPenUp(handPen);
      if (want && now - handPen.yesSince >= START && !scanning()) { eraseAlong(handPen.erasePrev || hand, hand); handPen.erasePrev = hand; handPen.rubbing = true; }
      else { handPen.erasePrev = null; handPen.rubbing = false; }
      return;
    }
    handPen.rubbing = false;
    if (!handPen.down && want && now - handPen.yesSince >= START && !scanning()) {
      handPen.down = true; handPen.trail = []; handPen.downAt = now;
      penDown(handPen.id, { x: hand.x, y: hand.y }, penInst(handPen));
      handPen.trail.push({ x: hand.x, y: hand.y });
    } else if (handPen.down && !want && now - handPen.noSince >= LIFT) {
      // Pointing, but one other finger came up: probably not meant (a whole open hand is the way to stop).
      var f = handPen.fingers, open = (f.middle ? 1 : 0) + (f.ring ? 1 : 0) + (f.pinky ? 1 : 0);
      if (settings.pen === "point" && f.index && open === 1 && now - handPen.downAt > 600) camHint("Keep your other fingers curled to keep drawing. Open your whole hand to stop.");
      handPenUp(handPen);
    }
    else if (handPen.down && want) handLinePoint(handPen, sx, sy);
  }
  function camStart() {
    handOn = true; showCamBtn();
    window.TuneHands.start({
      video: video, onHands: onHands, numHands: handCount(), cpu: settings.engine === "cpu", cameraId: chosenCamera(), turnFor: turnFor, onTurn: onTurn,
      onStatus: function (text, kind) {
        camStatus(text);
        if (kind === "ready") {
          var how = settings.pen === "pinch" ? "Pinch your finger and thumb together to draw." : settings.pen === "any" ? "Move your hand to draw. Hide it to stop." : "Point one finger to draw. Open your hand to stop.";
          camStatus(how);
          announce("The camera is on. " + how);
          setTimeout(function () { if ($("cam-status").textContent === how) camStatus(""); }, 6000);
          refreshCameras();
        }
      }
    }).catch(function (err) { if (err && err.message === "stopped") return; handOn = false; forgetPens(); showCamBtn(); });
  }

  /* ---------- Which camera (when a USB webcam is plugged in), and which way up ----------
     The choice is remembered on this device. Until one is chosen here, the camera chosen in Blink Yes
     or the face switch is used. */
  var cameras = [];
  function chosenCamera() {
    if (settings.camera) return settings.camera;
    try { return (JSON.parse(localStorage.getItem("ag-long-blink")) || {}).camera || ""; } catch (e) { return ""; }
  }
  // Which way up each camera is: the adult's choice; or, set to "find out by itself", what was found
  // for that camera before (here, or by Blink Yes / the face switch), checked again at every start.
  function turnFor(id, label) {
    if (settings.turn === 0 || settings.turn === 180) return { turn: settings.turn, auto: false };
    var by = settings.turnBy || {}, ok = function (r) { return r === 0 || r === 180; };
    if (id && ok(by[id])) return { turn: by[id], auto: true };
    if (label && ok(by["name:" + label])) return { turn: by["name:" + label], auto: true };
    try { var lb = JSON.parse(localStorage.getItem("ag-long-blink")) || {}, r = lb.autoRotBy && id ? lb.autoRotBy[id] : null;
      if (ok(r)) return { turn: r, auto: true }; } catch (e) {}
    return { turn: 0, auto: true };
  }
  function onTurn(id, label, turn, found) {
    var was = video.classList.contains("turned");
    video.classList.toggle("turned", turn === 180);
    // Remember it by the camera's id and by its name (some browsers give a camera a new id now and then).
    if (found && (id || label)) {
      var by = Object.assign({}, settings.turnBy || {}), ch = false;
      if (id && by[id] !== turn) { by[id] = turn; ch = true; }
      if (label && by["name:" + label] !== turn) { by["name:" + label] = turn; ch = true; }
      if (ch) setSetting("turnBy", by);
    }
    if (was !== (turn === 180)) { pens.forEach(function (pen) { pen.fx = pen.fy = null; }); if (found) announce(turn === 180 ? "The camera is upside down. The picture has been turned over." : "The camera picture is the right way up."); }
  }
  function refreshCameras() {
    return window.TuneHands.listCameras().then(function (list) {
      cameras = list;
      var sel = $("set-camera"), inUse = window.TuneHands.cameraId() || chosenCamera();
      sel.innerHTML = "";
      if (!list.length) {
        var none = document.createElement("option"); none.value = ""; none.textContent = "Turn on Draw in the air to see the cameras";
        sel.appendChild(none);
      }
      list.forEach(function (d, i) {
        var o = document.createElement("option"); o.value = d.deviceId; o.textContent = window.TuneHands.cameraName(d, i); sel.appendChild(o);
      });
      if (list.some(function (d) { return d.deviceId === inUse; })) sel.value = inUse;
      sel.disabled = list.length < 2;
      $("btn-next-cam").hidden = !handOn || list.length < 2;
      return list;
    });
  }
  function useCamera(id) {
    change("camera", id || "");
    if (handOn && id !== window.TuneHands.cameraId()) { restartCamera("Changing the camera…"); }
    else refreshCameras();
  }
  function restartCamera(msg) {
    handPenUp();
    forgetPens();
    camStatus(msg);
    camStart();
  }
  $("set-camera").addEventListener("change", function () { useCamera($("set-camera").value); });
  // The "Change camera" button goes to the next camera on the list.
  $("btn-next-cam").addEventListener("click", function () {
    if (cameras.length < 2) return;
    var cur = window.TuneHands.cameraId(), i = 0;
    for (var k = 0; k < cameras.length; k++) if (cameras[k].deviceId === cur) i = k;
    var nx = cameras[(i + 1) % cameras.length];
    useCamera(nx.deviceId);
    announce("Changing to " + window.TuneHands.cameraName(nx, (i + 1) % cameras.length) + ".");
  });
  // A camera plugged in or out while drawing in the air: change to the chosen one when it appears,
  // and away from one that was unplugged.
  try {
    if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener("devicechange", function () {
      refreshCameras().then(function (list) {
        if (!handOn) return;
        var cur = window.TuneHands.cameraId(), want = chosenCamera();
        var has = function (id) { return list.some(function (d) { return d.deviceId === id; }); };
        if (want && want !== cur && has(want)) restartCamera("The chosen camera was plugged in. Changing to it…");
        else if (cur && list.length && !has(cur)) restartCamera("The camera was unplugged. Changing camera…");
      });
    });
  } catch (e) { /* ignore */ }
  function camStop(quiet) {
    if (!handOn) return;
    window.TuneHands.stop();
    handOn = false;
    handPenUp(); forgetPens();
    camStatus(""); showCamBtn();
    if (!quiet) announce("The camera is off.");
  }
  $("btn-cam").addEventListener("click", function () { if (handOn) camStop(); else camStart(); });
  // The camera picture on or off. Off: a dark background with only the hand's outline and finger tip.
  $("btn-video").addEventListener("click", function () {
    change("showCam", !settings.showCam);
    showCamBtn();
    announce(settings.showCam ? "The camera picture is showing." : "The camera picture is hidden. Only the hand's outline shows.");
  });

  /* ---------- Painting the picture ---------- */
  var sparks = []; // { x, y, c, born, size }
  var litRows = {}; // row -> time it last played (lights its name)
  function sparkle(x, y, inst, size) {
    sparks.push({ x: x, y: y, c: instById(inst).color, born: performance.now(), size: size || 1 });
    if (sparks.length > 60) sparks.shift();
  }
  var SIZES = { thin: 10, medium: 18, thick: 28, huge: 40 };
  function lineWidth() { return (SIZES[settings.lineSize] || 28) * clamp(Math.min(W, H) / 600, 0.85, 1.6); }
  function linePath(pts, upto) {
    var p = new Path2D();
    p.moveTo(pts[0].x * W, pts[0].y * H);
    if (upto === 1) { p.lineTo(pts[0].x * W + 0.1, pts[0].y * H); return p; }
    for (var i = 1; i < upto - 1; i++) {
      var mx = (pts[i].x + pts[i + 1].x) / 2, my = (pts[i].y + pts[i + 1].y) / 2;
      p.quadraticCurveTo(pts[i].x * W, pts[i].y * H, mx * W, my * H);
    }
    p.lineTo(pts[upto - 1].x * W, pts[upto - 1].y * H);
    return p;
  }
  // The instrument colour mixed with black (k < 0) or white (k > 0).
  var mixCache = {};
  function mix(hex, k) {
    var key = hex + k;
    if (mixCache[key]) return mixCache[key];
    var n = parseInt(hex.slice(1), 16), rgb = [n >> 16, (n >> 8) & 255, n & 255].map(function (v) {
      return Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k);
    });
    return (mixCache[key] = "rgb(" + rgb.join(",") + ")");
  }
  function strokeAt(path, style, width, dx, dy) {
    g.strokeStyle = style; g.lineWidth = width;
    if (dx || dy) { g.translate(dx, dy); g.stroke(path); g.translate(-dx, -dy); } else g.stroke(path);
  }
  var lineAlpha = 1;
  function drawLine(line, now) {
    var n = line.surprise ? Math.max(1, Math.round(line.pts.length * line.shown)) : line.pts.length;
    var c = instById(line.inst).color, lw = lineWidth(), path = linePath(line.pts, n);
    g.lineCap = "round"; g.lineJoin = "round";
    // A soft glow of the instrument's colour around the line.
    g.globalAlpha = (settings.calm ? 0.12 : 0.2) * lineAlpha;
    strokeAt(path, c, lw * 1.7, 0, 0);
    g.globalAlpha = lineAlpha;
    if (settings.look === "neon") {
      strokeAt(path, c, lw * 0.7, 0, 0);
      strokeAt(path, "rgba(255,255,255,0.75)", Math.max(1.5, lw * 0.2), 0, 0);
      return;
    }
    // Liquid metal: a round, shiny tube tinted with the instrument's colour. Dark edges, a bright
    // middle, a white shine a little above the middle (as if lit from above), and glints that slide
    // along the line.
    strokeAt(path, mix(c, -0.8), lw, 0, 0);                                     // dark edge
    strokeAt(path, mix(c, -0.4), lw * 0.84, 0, lw * 0.03);                      // body, in shadow
    strokeAt(path, mix(c, 0.3), lw * 0.2, lw * 0.04, lw * 0.24);                 // light bouncing up from below
    strokeAt(path, mix(c, 0.05), lw * 0.56, -lw * 0.02, -lw * 0.07);              // body, lit
    strokeAt(path, mix(c, 0.55), lw * 0.32, -lw * 0.04, -lw * 0.13);              // bright band
    strokeAt(path, "rgba(255,255,255,0.95)", Math.max(2, lw * 0.13), -lw * 0.06, -lw * 0.19); // shine
    if (!settings.calm) {
      g.setLineDash([lw * 0.5, lw * 4.5]);
      g.lineDashOffset = -(now / 1000) * lw * 3; // the glints flow slowly along the line
      g.globalAlpha = 0.8 * lineAlpha;
      strokeAt(path, "#ffffff", lw * 0.24, -lw * 0.05, -lw * 0.17);
      g.globalAlpha = lineAlpha;
      g.setLineDash([]);
    }
  }
  function paint(now) {
    if (canvas.width !== Math.round(W * DPR) || !W) fit();
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.clearRect(0, 0, W, H);
    g.fillStyle = handOn && settings.showCam ? "rgba(5,8,20,0.5)" : "#050814"; // the camera picture shows through, dimmed
    g.fillRect(0, 0, W, H);
    var ns = notes(), rowH = H * (1 - 2 * pad()) / (ns.length - 1);
    // Note rows: a faint line for every note, a stronger one for every C.
    for (var r = 0; r < ns.length; r++) {
      var y = yOfRow(r) * H, isC = ns[r] % 12 === 0, lit = now - (litRows[r] || -1e9) < 350;
      g.fillStyle = lit ? "rgba(255,255,255,0.35)" : isC ? "rgba(160,180,230,0.28)" : "rgba(160,180,230,0.12)";
      g.fillRect(0, y - (isC ? 1 : 0.5), W, isC ? 2 : 1);
      if (settings.names && (rowH >= 15 || isC)) {
        g.font = "700 " + Math.round(clamp(rowH * 0.62, 10, 18)) + "px 'Atkinson Hyperlegible', Verdana, sans-serif";
        g.textBaseline = "middle"; g.textAlign = "left";
        g.fillStyle = lit ? "#ffffff" : isC ? "rgba(220,228,250,0.8)" : "rgba(200,210,240,0.5)";
        g.fillText(window.TUNE_NOTE_NAME(ns[r]), 6, y);
      }
    }
    // Beat lines: 8 across.
    g.fillStyle = "rgba(160,180,230,0.07)";
    for (var b = 1; b < 8; b++) g.fillRect(Math.round(W * b / 8), 0, 1, H);
    // The lines (surprise lines draw themselves in about a second).
    fading = fading.filter(function (line) { return now - line.gone < 900; });
    fading.forEach(function (line) { lineAlpha = clamp(1 - (now - line.gone) / 900, 0, 1); drawLine(line, now); });
    lineAlpha = 1;
    lines.forEach(function (line) {
      if (line.surprise && line.shown < 1) line.shown = Math.min(1, (now - line.born) / 1100);
      drawLine(line, now);
    });
    // The playhead, following the sound (not the scheduler, which runs ahead).
    if (playing && ctx) {
      var t = ctx.currentTime - (ctx.outputLatency || 0);
      while (visQueue.length && visQueue[0].at <= t) {
        var v = visQueue.shift();
        head.step = v.step; head.at = v.at;
        v.notes.forEach(function (n) { litRows[n.row] = now; sparkle((v.step + 0.5) / STEPS, yOfRow(n.row), n.inst, 1); });
      }
      if (head.step >= 0) {
        var x = ((head.step + clamp((t - head.at) / stepDur(), 0, 1)) / STEPS) * W;
        var grad = g.createLinearGradient(x - 46, 0, x, 0);
        grad.addColorStop(0, "rgba(255,255,255,0)"); grad.addColorStop(1, "rgba(255,255,255,0.16)");
        g.fillStyle = grad; g.fillRect(x - 46, 0, 46, H);
        g.fillStyle = "rgba(255,255,255,0.95)";
        g.fillRect(x - 2, 0, 4, H);
      }
    }
    // Sparkles where notes play: a soft ring that grows and fades (never flashing).
    var life = settings.calm ? 500 : 750;
    sparks = sparks.filter(function (s) { return now - s.born < life; });
    sparks.forEach(function (s) {
      var k = clamp((now - s.born) / life, 0, 1), rad = (settings.calm ? 10 : 14 + 22 * k) * s.size * clamp(Math.min(W, H) / 650, 0.7, 1.5);
      g.globalAlpha = (1 - k) * (settings.calm ? 0.5 : 0.85);
      g.fillStyle = s.c;
      g.beginPath(); g.arc(s.x * W, s.y * H, rad * 0.45, 0, 6.283); g.fill();
      g.strokeStyle = s.c; g.lineWidth = 3;
      g.beginPath(); g.arc(s.x * W, s.y * H, rad, 0, 6.283); g.stroke();
    });
    g.globalAlpha = 1;
    if (handOn) pens.forEach(function (pen) {
      var hand = pen.hand;
      if (!hand) return;
      // The hand's outline: always when the camera picture is hidden, and if chosen when it shows.
      if (pen.bones && (!settings.showCam || settings.bones)) drawBones(pen.bones);
      // Where the hand is pointing (draw in the air): a ring in its instrument's colour, filled while drawing.
      var hc = erasing ? "#ff8fb8" : instById(penInst(pen)).color, hr = Math.max(14, lineWidth() * 1.4);
      g.lineWidth = 4; g.strokeStyle = "#000";
      g.beginPath(); g.arc(hand.x * W, hand.y * H, hr + 2, 0, 6.283); g.stroke();
      g.lineWidth = 4; g.strokeStyle = hc;
      g.beginPath(); g.arc(hand.x * W, hand.y * H, hr, 0, 6.283); g.stroke();
      if (pen.down || pen.rubbing) { g.fillStyle = hc; g.beginPath(); g.arc(hand.x * W, hand.y * H, hr * 0.55, 0, 6.283); g.fill(); }
    });
  }
  var BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
    [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]];
  function drawBones(bones) {
    var lw = clamp(Math.min(W, H) / 160, 3, 7);
    g.lineCap = "round"; g.lineJoin = "round";
    g.strokeStyle = "rgba(255,255,255,0.5)"; g.lineWidth = lw;
    g.beginPath();
    BONES.forEach(function (b) { g.moveTo(bones[b[0]].x, bones[b[0]].y); g.lineTo(bones[b[1]].x, bones[b[1]].y); });
    g.stroke();
    g.fillStyle = "rgba(255,255,255,0.8)";
    bones.forEach(function (q, i) { if (i === 8) return; g.beginPath(); g.arc(q.x, q.y, lw * 0.9, 0, 6.283); g.fill(); });
  }
  function frame() { paint(performance.now()); requestAnimationFrame(frame); }

  /* ---------- Switch: a press draws a surprise line or starts and stops the music; or scanning ---------- */
  var scan = { timer: null, i: -1 };
  function scanItems() { return ["btn-play", "btn-beat", "btn-surprise", "btn-erase", "btn-clear", "btn-cam", "btn-video", "btn-next-cam"].map($).filter(function (b) { return !b.hidden; }).concat(instBtns); }
  function paintScan() {
    Array.prototype.forEach.call(document.querySelectorAll(".scan-on"), function (el) { el.classList.remove("scan-on"); });
    if (!scanning() || scan.i < 0) return;
    var it = scanItems()[scan.i];
    if (it) it.classList.add("scan-on");
  }
  function sayLit() {
    var it = scanItems()[scan.i];
    if (it) announce(it.textContent.trim().replace(/\s+/g, " "));
  }
  function scanTick() {
    if (window.FaceSwitch && window.FaceSwitch.holdsScan()) return; // the face switch moves the light itself
    scan.i = (scan.i + 1) % scanItems().length;
    paintScan(); sayLit();
  }
  function restartScanTimer() {
    clearInterval(scan.timer);
    if (!scanning() || openPanel) return;
    scan.timer = setInterval(scanTick, Math.max(0.5, (window.FaceSwitch && window.FaceSwitch.scanSeconds()) || Number(settings.scanSeconds) || 2) * 1000);
  }
  function applyPressMode() {
    var on = scanning();
    root.classList.toggle("scanning", on);
    $("scan-hint").hidden = !on;
    showMenu(false);
    if (on) { if (scan.i < 0) scan.i = 0; if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); }
    else { clearInterval(scan.timer); scan.timer = null; }
    paintScan(); restartScanTimer();
    $("draw-help").textContent = on ? "Switch scanning is on: the buttons light up one at a time. Press your switch, Space or Enter to choose the lit one."
      : settings.press === "play" ? "A switch press, Space or Enter starts and stops the music."
      : "A switch press, Space or Enter draws a surprise line and plays it.";
  }
  function switchPress() {
    if (scanning()) {
      var it = scanItems()[scan.i];
      if (it) it.click();
      restartScanTimer();
    } else if (settings.press === "play") { if (playing) stop(); else play(); }
    else surpriseLine();
  }
  if (window.FaceSwitch) window.FaceSwitch.setScanner({
    items: function () { return window.FaceSwitch.mode() === "step" && scanning() && !openPanel ? scanItems() : []; },
    index: function () { return scan.i; },
    go: function (i) { scan.i = i; paintScan(); sayLit(); },
    select: function () { var it = scanItems()[scan.i]; if (it) it.click(); },
    resume: function () { restartScanTimer(); }
  });
  var lastPress = 0;
  document.addEventListener("keydown", function (e) {
    if (openPanel) return;
    if (e.key !== " " && e.key !== "Enter" && e.key !== "Spacebar") return;
    var t = e.target;
    // A focused button, link or field does its own job (unless scanning: then the switch picks the lit one).
    if (!scanning() && t && t.closest && t.closest("button, a, input, select")) return;
    if (t && t.closest && t.closest(".actions, .fs-exit")) return;
    e.preventDefault();
    if (e.repeat || performance.now() - lastPress < 250) return; // ignore a shaky double press
    lastPress = performance.now();
    switchPress();
  });
  // In scanning mode a tap anywhere is "choose", so the buttons must not also do their own job.
  $("stage").addEventListener("pointerdown", function (e) {
    if (!scanning() || openPanel || e.button > 0) return;
    e.preventDefault();
    switchPress();
  });
  $("stage").addEventListener("click", function (e) {
    if (scanning() && e.detail > 0) { e.stopPropagation(); e.preventDefault(); }
  }, true);
  // After a tap on a button, take the focus away from it, so Space (a switch) does the switch job.
  Array.prototype.forEach.call(document.querySelectorAll(".controls button, .actions .btn, .fs-exit"), function (b) {
    b.addEventListener("click", function (e) { if (e.detail > 0) b.blur(); });
  });

  /* ---------- Panels ---------- */
  var openPanel = null, returnFocus = null;
  function showPanel(id, opener) {
    openPanel = $(id); returnFocus = opener || document.activeElement;
    openPanel.hidden = false;
    $("app").setAttribute("aria-hidden", "true");
    clearInterval(scan.timer);
    setTimeout(function () { openPanel.querySelector("h2").focus(); }, 30);
  }
  function hidePanel() {
    if (!openPanel) return;
    openPanel.hidden = true; openPanel = null;
    $("app").removeAttribute("aria-hidden");
    if (scanning()) { if (document.activeElement) document.activeElement.blur(); restartScanTimer(); }
    else if (returnFocus && returnFocus.focus && !returnFocus.closest("[hidden]")) returnFocus.focus();
  }
  function trapTab(e) {
    var f = Array.prototype.filter.call(openPanel.querySelectorAll("button, input, select, a[href], [tabindex='-1'][id$='-title']"),
      function (el) { return !el.disabled && !el.closest("[hidden]"); });
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  Array.prototype.forEach.call(document.querySelectorAll(".overlay"), function (ov) {
    ov.addEventListener("click", function (e) { if (e.target.closest("[data-close]") || e.target === ov) hidePanel(); });
  });
  document.addEventListener("keydown", function (e) {
    if (openPanel) {
      if (e.key === "Escape") { e.preventDefault(); hidePanel(); }
      else if (e.key === "Tab") trapTab(e);
      return;
    }
    if (e.key === "Escape" && pseudoFs) toggleFullscreen();
  });
  $("btn-settings").addEventListener("click", function (e) { showPanel("panel-settings", e.currentTarget); });

  /* ---------- Settings controls ---------- */
  // A setting changed here is saved, and wins over the link for the rest of the visit.
  function change(key, value) { delete fromLink[key]; setSetting(key, value); }
  function sel(id, key, num, after) {
    var el = $(id);
    el.value = String(settings[key]);
    el.addEventListener("change", function () { change(key, num ? Number(el.value) : el.value); if (after) after(); });
  }
  function chk(id, key, after) {
    var el = $(id);
    el.checked = !!settings[key];
    el.addEventListener("change", function () { change(key, el.checked); if (after) after(); });
  }
  Object.keys(SCALES).forEach(function (k) {
    var o = document.createElement("option"); o.value = k; o.textContent = SCALES[k].name; $("set-scale").appendChild(o);
  });
  sel("set-scale", "scale", false, function () { replan(); });
  sel("set-speed", "sweep", true, function () { replan(); if (playing) { step = 0; } });
  var vol = $("set-volume");
  vol.value = settings.volume; $("volume-out").textContent = settings.volume + "%";
  vol.addEventListener("input", function () { change("volume", Number(vol.value)); $("volume-out").textContent = vol.value + "%"; applyVolume(); });
  chk("set-hear", "hear");
  chk("set-autoplay", "autoplay");
  chk("set-names", "names");
  sel("set-width", "lineSize", false);
  sel("set-look", "look", false);
  sel("set-limit", "limit", false, function () {
    announce(settings.limit === "none" ? "No line limit. Lines stay until you erase or clear them." : "Up to 20 lines. The oldest fade away.");
  });
  chk("set-calm", "calm");
  sel("set-press", "press", false, function () { applyPressMode(); clearInterval(scan.timer); });
  sel("set-scan-speed", "scanSeconds", true);
  sel("set-pen", "pen", false);
  sel("set-hands", "hands", true, function () {
    // Hands beyond the new number stop drawing; the camera follows the new number straight away.
    pens.forEach(function (pen) { if (pen.k >= handCount()) { handPenUp(pen); pen.hand = pen.raw = pen.bones = null; pen.fx = pen.fy = null; } });
    window.TuneHands.setNumHands(handCount());
    announce(handCount() === 1 ? "One hand can draw." : handCount() + " hands can draw, each with its own instrument.");
  });
  sel("set-steady", "steady", false);
  sel("set-engine", "engine", false, function () {
    window.TuneHands.useCPU(settings.engine === "cpu");
    announce(settings.engine === "cpu" ? "The hand finder uses the main processor." : "The hand finder uses the graphics chip when it can.");
  });
  sel("set-beat-style", "beatStyle", false);
  chk("set-show-cam", "showCam", showCamBtn);
  chk("set-preload", "preload", function () { if (settings.preload) preloadHands(); });
  var turnSel = $("set-turn");
  turnSel.value = String(settings.turn);
  turnSel.addEventListener("change", function () {
    var v = turnSel.value;
    change("turn", v === "auto" ? "auto" : Number(v));
    window.TuneHands.retune();
  });
  $("btn-settings").addEventListener("click", function () { refreshCameras(); });
  chk("set-bones", "bones");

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
    else if (!on && was && !scanning()) $("btn-fullscreen").focus();
    setTimeout(fit, 50);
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

  // Quiet, and the camera off, when the page is hidden (another tab, the iPad going to sleep).
  document.addEventListener("visibilitychange", function () { if (document.hidden) { stop(true); camStop(true); } });
  window.addEventListener("pagehide", function () { camStop(true); });

  /* ---------- Get "Draw in the air" ready in the background ----------
     Shortly after the page opens (when it is quiet), the hand finder is downloaded and set up, so the
     camera starts at once when the button is pressed. The camera itself is NOT turned on until then.
     Skipped when the device asks to save data. */
  function preloadHands() {
    if (!settings.preload || !window.TuneHands || window.TuneHands.isReady()) return;
    if (navigator.connection && navigator.connection.saveData) return;
    var go = function () { window.TuneHands.preload(handCount(), settings.engine === "cpu").catch(function () { /* it loads when the button is pressed instead */ }); };
    if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 3000 }); else setTimeout(go, 1500);
  }

  /* ---------- Start ---------- */
  fit();
  showPlay();
  showBeat();
  showCamBtn();
  applyPressMode();
  requestAnimationFrame(frame);
  if (document.readyState === "complete") preloadHands(); else window.addEventListener("load", preloadHands);
  if (isStandalone()) { pseudoFs = true; updateFs(); }

  // For testing.
  window.DrawTune = {
    state: function () { return { playing: playing, lines: lines.length, plan: plan.map(function (s) { return s.length; }), inst: settings.inst, scale: settings.scale, press: settings.press, scanI: scan.i, ctx: ctx && ctx.state, cam: handOn, insts: lines.map(function (l) { return l.inst; }), pens: pens.map(function (p) { return p.hand ? (p.down ? "down" : "up") : "-"; }) }; },
    surprise: surpriseLine, play: play, stop: stop, onHands: onHands,
    addLine: function (inst, pts) { addLine({ inst: inst, pts: pts, shown: 1 }); replan(); }
  };
})();
