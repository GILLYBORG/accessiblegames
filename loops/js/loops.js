/* Loop Grid: tap squares to build a beat that keeps going round.

   Each row is a sound (js/sounds.js), each column a step. The whole grid is one bar, so 4 steps are
   quarter notes, 8 are eighth notes and 16 are sixteenth notes. A light moves along the columns while
   it plays. Ways to play: touch, keyboard (arrow keys + Space), switch scanning (rows, then squares;
   the buttons are the last row), and the face or sound switch (shared/face-switch.js).

   Saving: "Save" makes a link that holds the loop (?loop=boom.88-clap.22&steps=8&speed=90), and a WAV
   sound file made with an OfflineAudioContext. The current loop is also remembered on this device.

   Links (one visit only): ?loop=... &steps=4|8|16 &speed=70..130 &rows=3|4|6 &scan=1 */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var root = document.documentElement;
  var INSTR = window.LOOP_INSTRUMENTS || [];
  var MAX = 16;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function load(key, fallback) { try { var v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; } catch (e) { return fallback; } }
  function store(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* private mode */ } }

  /* ---------- Settings (saved on this device) and link options (this visit only) ---------- */
  var SKEY = "loop-grid-settings", PKEY = "loop-grid-pattern";
  var DEFAULTS = { rows: 4, steps: 8, speed: 90, volume: 80, tapSound: true, count: true, scanning: false, scanSeconds: 2, repeats: 4, fsTipSeen: false };
  var saved = load(SKEY, {});
  var settings = Object.assign({}, DEFAULTS, saved);
  function setSetting(key, value) { settings[key] = value; saved[key] = value; store(SKEY, saved); }
  var ROW_CHOICES = [3, 4, 6], STEP_CHOICES = [4, 8, 16];
  function nearest(list, v) { return list.reduce(function (a, b) { return Math.abs(b - v) < Math.abs(a - v) ? b : a; }); }
  settings.rows = nearest(ROW_CHOICES, Number(settings.rows) || 4);
  settings.steps = nearest(STEP_CHOICES, Number(settings.steps) || 8);

  var q = new URLSearchParams(location.search);
  if (q.has("steps")) settings.steps = nearest(STEP_CHOICES, Number(q.get("steps")) || 8);
  if (q.has("speed")) settings.speed = clamp(Number(q.get("speed")) || 90, 40, 180);
  if (q.has("rows")) settings.rows = nearest(ROW_CHOICES, Number(q.get("rows")) || 4);
  if (q.get("scan") === "1") settings.scanning = true;
  if (q.get("scan") === "0") settings.scanning = false;
  // Face or sound switch on: one press needs scanning (this visit only, not saved).
  if (window.FaceSwitch && window.FaceSwitch.active()) settings.scanning = true;

  /* ---------- The loop: for each sound, 16 on/off steps ---------- */
  var pattern = {};
  function emptyPattern() { var p = {}; INSTR.forEach(function (s) { p[s.id] = new Array(MAX).fill(false); }); return p; }
  function fromHex(hex, n) {
    var out = new Array(MAX).fill(false), bits = "";
    for (var i = 0; i < hex.length; i++) { var d = parseInt(hex.charAt(i), 16); if (isNaN(d)) return out; bits += ("000" + d.toString(2)).slice(-4); }
    for (var j = 0; j < Math.min(n, MAX, bits.length); j++) out[j] = bits.charAt(j) === "1";
    return out;
  }
  function toHex(steps, n) {
    var hex = "";
    for (var i = 0; i < n; i += 4) {
      var d = 0;
      for (var k = 0; k < 4; k++) d = d * 2 + (steps[i + k] ? 1 : 0);
      hex += d.toString(16);
    }
    return hex;
  }
  // "boom.88-clap.22" (the link form) or the saved form {boom: "8888", ...}.
  function parseLoop(str, n) {
    var p = emptyPattern();
    String(str || "").split(/[-_ ]/).forEach(function (part) {
      var m = /^([a-z]+)\.([0-9a-f]+)$/i.exec(part);
      if (m && p[m[1].toLowerCase()]) p[m[1].toLowerCase()] = fromHex(m[2].toLowerCase(), n);
    });
    return p;
  }
  var fromLink = q.has("loop");
  if (fromLink) {
    pattern = parseLoop(q.get("loop"), settings.steps);
    // Show every row the link uses.
    var need = 0;
    INSTR.forEach(function (s, i) { if (pattern[s.id].some(Boolean)) need = i + 1; });
    if (need > settings.rows) settings.rows = need <= 3 ? 3 : need <= 4 ? 4 : 6;
  } else {
    pattern = emptyPattern();
    var sp = load(PKEY, null);
    if (sp && typeof sp === "object" && sp.p) {
      Object.keys(sp.p).forEach(function (id) { if (pattern[id]) pattern[id] = fromHex(String(sp.p[id]), MAX); });
      if (sp.steps && sp.steps !== settings.steps) rescale(Number(sp.steps), settings.steps);
    }
  }
  // The steps the loop is written in (saved with it), so a loop made with 8 steps still fits 16.
  function savePattern() {
    var o = {};
    INSTR.forEach(function (s) { o[s.id] = toHex(pattern[s.id], MAX); });
    store(PKEY, { steps: settings.steps, p: o });
  }
  // Stretch or squeeze the loop from one number of steps to another, so it sounds the same.
  function rescale(from, to) {
    if (STEP_CHOICES.indexOf(from) < 0 || from === to) return;
    INSTR.forEach(function (inst) {
      var src = pattern[inst.id], out = new Array(MAX).fill(false);
      for (var k = 0; k < from; k++) if (src[k]) out[Math.floor(k * to / from)] = true;
      pattern[inst.id] = out;
    });
  }
  function rows() { return INSTR.slice(0, settings.rows); }
  function isEmpty() { return rows().every(function (s) { return !pattern[s.id].slice(0, settings.steps).some(Boolean); }); }

  /* ---------- Spoken updates for screen readers ---------- */
  var liveTimer = 0;
  function announce(text) {
    var el = $("live");
    clearTimeout(liveTimer);
    el.textContent = "";
    liveTimer = setTimeout(function () { el.textContent = text; }, 60);
  }

  /* ---------- Sound engine ---------- */
  var AC = window.AudioContext || window.webkitAudioContext;
  var ctx = null, master = null, noiseBuf = null;
  // The engine starts on the first touch or key, not when the page loads: an iPhone or iPad only lets
  // Web Audio through its silent switch when the page asks for "playback" before the engine is made.
  function initEngine() {
    if (ctx || !AC) return;
    if (navigator.audioSession) { try { navigator.audioSession.type = "playback"; } catch (e) { /* ignore */ } }
    else unmuteOldIos();
    try { ctx = new AC({ latencyHint: "interactive" }); } catch (e) { try { ctx = new AC(); } catch (e2) { ctx = null; } }
    if (!ctx) return;
    var chain = makeChain(ctx);
    master = chain.input;
    applyVolume();
    noiseBuf = window.LOOP_NOISE(ctx);
    wakeAudio();
  }
  function makeChain(c) {
    var comp = c.createDynamicsCompressor();
    comp.threshold.value = -10; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.15;
    var g = c.createGain(); g.gain.value = 0.85;
    g.connect(comp); comp.connect(c.destination);
    return { input: g };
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
    master.gain.setTargetAtTime(Math.pow(settings.volume / 100, 1.6) * 0.95, ctx.currentTime, 0.03);
  }
  function playNow(id) {
    initEngine();
    if (!ctx) return;
    wakeAudio();
    window.LOOP_PLAY(id, ctx, master, ctx.currentTime + 0.01, noiseBuf);
  }

  /* ---------- Player (a lookahead scheduler on the audio clock) ---------- */
  var playing = false, step = 0, nextAt = 0, timer = null, visQueue = [], nowCol = -1;
  function stepDur() { return 240 / settings.speed / settings.steps; } // one bar, whatever the number of steps
  function scheduleStep(s, t) {
    rows().forEach(function (inst) { if (pattern[inst.id][s]) window.LOOP_PLAY(inst.id, ctx, master, t, noiseBuf); });
    visQueue.push({ step: s, at: t });
  }
  function schedule() {
    if (!playing) return;
    if (ctx.currentTime > nextAt + 0.5) nextAt = ctx.currentTime + 0.05; // after a pause: do not catch up
    while (nextAt < ctx.currentTime + 0.12) {
      if (step >= settings.steps) step = 0;
      scheduleStep(step, nextAt);
      nextAt += stepDur();
      step = (step + 1) % settings.steps;
    }
  }
  function play() {
    initEngine();
    if (!ctx) { announce("Sound needs a newer browser. Please update this device's software."); return; }
    wakeAudio();
    playing = true; step = 0; visQueue = [];
    nextAt = ctx.currentTime + 0.06;
    clearInterval(timer);
    timer = setInterval(schedule, 25);
    schedule();
    showPlay();
    announce(isEmpty() ? "Playing. The loop is empty: turn on some squares." : "Playing.");
  }
  function stop(quiet) {
    if (!playing) return;
    playing = false;
    clearInterval(timer); timer = null; visQueue = [];
    setNowCol(-1);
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

  // The light on the playing column follows the sound (not the scheduler, which runs ahead).
  function frame() {
    if (playing && ctx) {
      var t = ctx.currentTime - (ctx.outputLatency || 0);
      var col = -1;
      while (visQueue.length && visQueue[0].at <= t) col = visQueue.shift().step;
      if (col >= 0) setNowCol(col);
    }
    requestAnimationFrame(frame);
  }
  function setNowCol(c) {
    if (c === nowCol && c < 0) return;
    nowCol = c;
    Array.prototype.forEach.call(board.querySelectorAll(".now"), function (el) { el.classList.remove("now", "hit"); });
    if (c < 0) return;
    Array.prototype.forEach.call(board.querySelectorAll('[data-c="' + c + '"]'), function (el) {
      el.classList.add("now");
      if (el.getAttribute("aria-pressed") === "true") {
        // Restart the bounce on squares that sound.
        el.classList.remove("hit"); void el.offsetWidth; el.classList.add("hit");
      }
    });
  }

  /* ---------- The grid ---------- */
  var board = $("board"), wrap = $("board-wrap");
  var cells = [];   // cells[r][c]: the square buttons
  var names = [];   // names[r]: the row's name button
  var rowEls = [];  // rowEls[r]: the row element
  var focusRC = { r: 0, c: 1 }; // c = 0 is the name button, 1.. are squares

  var SHAPES = {
    circle: '<circle cx="12" cy="12" r="8"/>',
    square: '<rect x="4.5" y="4.5" width="15" height="15" rx="2"/>',
    triangle: '<path d="M12 3.5 21 19.5H3z"/>',
    diamond: '<path d="M12 2.5 21.5 12 12 21.5 2.5 12z"/>',
    wave: '<path d="M2.5 15c2.5-7 5-7 7 0s4.5 7 7 0 3.5-5 5-3" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round"/>',
    star: '<path d="M12 2.5l2.9 6 6.6.8-4.9 4.5 1.3 6.5L12 17l-5.9 3.3 1.3-6.5-4.9-4.5 6.6-.8z"/>'
  };
  function shapeSvg(shape) { return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">' + SHAPES[shape] + "</svg>"; }

  function build() {
    board.textContent = "";
    cells = []; names = []; rowEls = [];
    var n = settings.steps;
    board.style.setProperty("--steps", n);
    board.classList.toggle("no-count", !settings.count);
    var top = document.createElement("div");
    top.className = "grow nums"; top.setAttribute("aria-hidden", "true");
    top.appendChild(document.createElement("span"));
    for (var c = 0; c < n; c++) {
      var num = document.createElement("span");
      num.className = "num" + (groupStart(c) ? " gs" : "");
      num.dataset.c = c;
      num.textContent = n === 16 ? (c % 4 === 0 ? String(c / 4 + 1) : "·") : String(n === 8 ? c / 2 + 1 : c + 1).replace(/\.5$/, " +");
      if (n === 8 && c % 2 === 1) num.textContent = "+";
      top.appendChild(num);
    }
    board.appendChild(top);
    rows().forEach(function (inst, r) {
      var row = document.createElement("div");
      row.className = "grow";
      row.setAttribute("role", "group");
      row.setAttribute("aria-label", inst.name + " (" + inst.about + ")");
      row.style.setProperty("--c", inst.color);
      var nb = document.createElement("button");
      nb.type = "button"; nb.className = "rowname"; nb.tabIndex = -1;
      nb.dataset.r = r;
      nb.innerHTML = '<span class="dot">' + shapeSvg(inst.shape) + '</span><span class="nm">' + inst.name + "</span>";
      nb.setAttribute("aria-label", "Hear " + inst.name);
      nb.addEventListener("click", function () { playNow(inst.id); flash(nb); });
      row.appendChild(nb);
      names.push(nb);
      var list = [];
      for (var c2 = 0; c2 < n; c2++) {
        var b = document.createElement("button");
        b.type = "button"; b.className = "cell" + (groupStart(c2) ? " gs" : ""); b.tabIndex = -1;
        b.dataset.r = r; b.dataset.c = c2;
        b.innerHTML = shapeSvg(inst.shape);
        b.setAttribute("aria-label", inst.name + ", step " + (c2 + 1));
        b.addEventListener("click", onCellClick);
        list.push(b);
        row.appendChild(b);
      }
      cells.push(list);
      rowEls.push(row);
      board.appendChild(row);
      paintRow(r);
    });
    focusRC.r = clamp(focusRC.r, 0, cells.length - 1);
    focusRC.c = clamp(focusRC.c, 0, n);
    setRoving();
    fit();
    if (settings.scanning) startScan();
  }
  // Squares come in groups of 4 (for 8 and 16 steps: 2 and 4 to a beat), with a wider gap between groups.
  function groupStart(c) { var g = settings.steps === 16 ? 4 : settings.steps === 8 ? 2 : 1; return c > 0 && c % g === 0 && settings.steps > 4; }
  function paintRow(r) {
    var inst = rows()[r];
    cells[r].forEach(function (b, c) { b.setAttribute("aria-pressed", pattern[inst.id][c] ? "true" : "false"); });
  }
  function flash(el) { el.classList.remove("hit"); void el.offsetWidth; el.classList.add("hit"); }

  function toggle(r, c) {
    var inst = rows()[r];
    pattern[inst.id][c] = !pattern[inst.id][c];
    paintRow(r);
    savePattern();
    var on = pattern[inst.id][c];
    if (on && settings.tapSound) playNow(inst.id);
    if (on) flash(cells[r][c]);
    clearUndo();
  }
  function onCellClick(e) {
    var b = e.currentTarget, r = Number(b.dataset.r), c = Number(b.dataset.c);
    focusRC = { r: r, c: c + 1 }; setRoving();
    toggle(r, c);
  }

  // Squares as big as fit (the grid fills the space above the buttons).
  function fit() {
    var W = wrap.clientWidth, H = wrap.clientHeight, n = settings.steps, R = cells.length;
    if (!W || !H) return;
    var narrow = W < 560;
    var gap = n === 16 ? (narrow ? 3 : 5) : (narrow ? 5 : 8), ggap = n > 4 ? gap + (narrow ? 4 : 8) : 0;
    var groups = n === 16 ? 4 : n === 8 ? 4 : 1;
    var minLabel = narrow ? 58 : W < 900 ? 128 : 140;
    var numH = settings.count ? (narrow ? 24 : 30) : 0;
    var byW = (W - minLabel - gap * n - ggap * (groups - 1)) / n;
    var byH = (H - numH - gap * R) / R;
    var cell = Math.floor(clamp(Math.min(byW, byH), 22, 150));
    // The names get whatever width the squares leave (up to 150 px).
    var label = Math.floor(clamp(W - cell * n - gap * n - ggap * (groups - 1) - 4, minLabel, 150));
    board.style.setProperty("--cell", cell + "px");
    board.style.setProperty("--gap", gap + "px");
    board.style.setProperty("--ggap", ggap + "px");
    board.style.setProperty("--label", label + "px");
    board.style.setProperty("--numh", numH + "px");
    // Every column is a square; the first square of each group is wider by the group gap (and sits on the right).
    var cols = [label + "px"];
    for (var c = 0; c < n; c++) cols.push((groupStart(c) ? cell + ggap : cell) + "px");
    board.style.setProperty("--cols", cols.join(" "));
    board.classList.toggle("is-narrow", label < 80);
    board.classList.toggle("no-names", cell < 54 && label < 80);
  }
  window.addEventListener("resize", fit);
  if (window.ResizeObserver) new ResizeObserver(fit).observe(wrap);

  /* ---------- Keyboard: one tab stop for the grid, arrow keys move ---------- */
  function navEl(r, c) { return c === 0 ? names[r] : cells[r][c - 1]; }
  function setRoving() {
    names.forEach(function (b) { b.tabIndex = -1; });
    cells.forEach(function (l) { l.forEach(function (b) { b.tabIndex = -1; }); });
    var el = navEl(focusRC.r, focusRC.c);
    if (el) el.tabIndex = 0;
  }
  board.addEventListener("keydown", function (e) {
    if (settings.scanning) return;
    var r = focusRC.r, c = focusRC.c, n = settings.steps, R = cells.length;
    var t = e.target;
    if (t && t.dataset && t.dataset.r != null) { r = Number(t.dataset.r); c = t.classList.contains("rowname") ? 0 : Number(t.dataset.c) + 1; }
    switch (e.key) {
      case "ArrowRight": c = Math.min(n, c + 1); break;
      case "ArrowLeft": c = Math.max(0, c - 1); break;
      case "ArrowDown": r = Math.min(R - 1, r + 1); break;
      case "ArrowUp": r = Math.max(0, r - 1); break;
      case "Home": c = e.ctrlKey ? 1 : 0; if (e.ctrlKey) r = 0; break;
      case "End": c = n; if (e.ctrlKey) r = R - 1; break;
      default: return;
    }
    e.preventDefault();
    focusRC = { r: r, c: c }; setRoving();
    navEl(r, c).focus();
  });
  board.addEventListener("focusin", function (e) {
    var t = e.target;
    if (t && t.dataset && t.dataset.r != null) { focusRC = { r: Number(t.dataset.r), c: t.classList.contains("rowname") ? 0 : Number(t.dataset.c) + 1 }; setRoving(); }
  });

  /* ---------- Surprise me, Clear (with a way back) ---------- */
  function rnd(n) { return Math.floor(Math.random() * n); }
  function surprise() {
    var n = settings.steps, beat = n / 4; // squares to a beat (1, 2 or 4)
    var p = {};
    rows().forEach(function (inst) { p[inst.id] = new Array(MAX).fill(false); });
    function set(id, s) { if (p[id] && s >= 0 && s < n) p[id][s] = true; }
    // Boom on 1 (and often 3), clap on 2 and 4, tss on every eighth (or beat), then a few notes.
    set("boom", 0);
    if (Math.random() < 0.75) set("boom", 2 * beat);
    if (beat >= 2 && Math.random() < 0.6) set("boom", 2 * beat + (beat === 4 ? 2 : 1) + (Math.random() < 0.5 ? 0 : beat));
    set("clap", beat); set("clap", 3 * beat);
    if (beat >= 2 && Math.random() < 0.3) set("clap", n - (beat === 4 ? 2 : 1));
    var hatEvery = beat === 4 ? 2 : 1;
    for (var s = 0; s < n; s += hatEvery) if (Math.random() < 0.85) set("tss", s);
    var bells = 1 + rnd(beat >= 2 ? 3 : 2);
    for (var i = 0; i < bells; i++) set("bell", rnd(n));
    set("bass", 0); if (Math.random() < 0.7) set("bass", rnd(n));
    if (Math.random() < 0.8) set("sparkle", rnd(n));
    if (Math.random() < 0.5) set("sparkle", rnd(n));
    rows().forEach(function (inst, r) {
      for (var k = 0; k < n; k++) pattern[inst.id][k] = p[inst.id][k];
      paintRow(r);
    });
    savePattern();
    clearUndo();
    if (!playing) play();
    announce("Here is a surprise loop.");
  }
  $("btn-surprise").addEventListener("click", surprise);

  var undo = null, undoTimer = 0;
  function clearUndo() {
    if (!undo) return;
    undo = null; clearTimeout(undoTimer);
    $("btn-clear").querySelector("span").textContent = "Clear";
  }
  $("btn-clear").addEventListener("click", function () {
    if (undo) {
      // "Bring it back"
      var back = undo; clearUndo();
      Object.keys(back).forEach(function (id) { pattern[id] = back[id]; });
      rows().forEach(function (inst, r) { paintRow(r); });
      savePattern();
      announce("Your loop is back.");
      return;
    }
    if (isEmpty()) { announce("The loop is already empty."); return; }
    var copy = {};
    rows().forEach(function (inst, r) { copy[inst.id] = pattern[inst.id].slice(); pattern[inst.id] = new Array(MAX).fill(false); paintRow(r); });
    savePattern();
    undo = copy;
    $("btn-clear").querySelector("span").textContent = "Bring it back";
    undoTimer = setTimeout(clearUndo, 10000);
    announce("Cleared. Press Bring it back to undo.");
  });

  /* ---------- Save: a link, or a sound file ---------- */
  function loopString() {
    var n = settings.steps;
    return rows().filter(function (inst) { return pattern[inst.id].slice(0, n).some(Boolean); })
      .map(function (inst) { return inst.id + "." + toHex(pattern[inst.id], n); }).join("-");
  }
  function shareUrl() {
    return location.origin + location.pathname + "?loop=" + loopString() + "&steps=" + settings.steps + "&speed=" + settings.speed +
      (settings.rows !== 4 ? "&rows=" + settings.rows : "");
  }
  function openSave(opener) {
    $("share-url").value = shareUrl();
    $("share-status").textContent = "";
    $("file-status").textContent = "";
    $("share-link-label").textContent = navigator.share && isTouch() ? "Share link" : "Copy link";
    showPanel("panel-save", opener);
  }
  function isTouch() { return navigator.maxTouchPoints > 0 && !window.matchMedia("(pointer: fine)").matches; }
  $("btn-save").addEventListener("click", function (e) { openSave(e.currentTarget); });
  $("btn-share-link").addEventListener("click", function () {
    var url = shareUrl(), status = $("share-status");
    if (navigator.share && isTouch()) {
      navigator.share({ title: "My loop", url: url }).then(function () { status.textContent = "Shared."; }, function () { /* closed */ });
      return;
    }
    copyText(url).then(function () { status.textContent = "Link copied. Paste it anywhere to keep the loop."; },
      function () { var f = $("share-url"); f.focus(); f.select(); status.textContent = "Select the link above and copy it."; });
  });
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    return new Promise(function (res, rej) {
      var f = $("share-url"); f.value = text; f.select();
      try { if (document.execCommand("copy")) res(); else rej(); } catch (e) { rej(e); }
    });
  }
  $("share-url").addEventListener("focus", function (e) { e.target.select(); });

  // Render the loop (a few times round) without playing it, then make a WAV file.
  function renderLoop(times) {
    var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OAC) return Promise.reject(new Error("no OfflineAudioContext"));
    var sr = 44100, sd = stepDur(), bar = sd * settings.steps, tail = 0.8;
    var len = Math.ceil((bar * times + tail) * sr);
    var off;
    try { off = new OAC(1, len, sr); } catch (e) { off = new OAC({ numberOfChannels: 1, length: len, sampleRate: sr }); }
    var out = makeChain(off).input;
    out.gain.value = 0.85;
    var nb = window.LOOP_NOISE(off);
    for (var k = 0; k < times; k++) {
      for (var s = 0; s < settings.steps; s++) {
        var t = 0.02 + (k * settings.steps + s) * sd;
        rows().forEach(function (inst) { if (pattern[inst.id][s]) window.LOOP_PLAY(inst.id, off, out, t, nb); });
      }
    }
    return new Promise(function (res, rej) {
      off.oncomplete = function (e) { res(e.renderedBuffer); };
      var p = off.startRendering();
      if (p && p.then) p.then(res, rej);
    });
  }
  function wav(buffer) {
    var data = buffer.getChannelData(0), n = data.length, sr = buffer.sampleRate;
    // Make the loudest moment a little under full volume (no crackle).
    var peak = 0;
    for (var j = 0; j < n; j++) { var a = Math.abs(data[j]); if (a > peak) peak = a; }
    var gain = peak > 0 ? 0.89 / peak : 1;
    var ab = new ArrayBuffer(44 + n * 2), v = new DataView(ab);
    var str = function (o, t) { for (var i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
    str(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); str(8, "WAVEfmt "); v.setUint32(16, 16, true);
    v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true);
    v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, n * 2, true);
    for (var i = 0, o = 44; i < n; i++, o += 2) { var x = clamp(data[i] * gain, -1, 1); v.setInt16(o, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
    return new Blob([ab], { type: "audio/wav" });
  }
  var lastFile = null;
  function makeFile() {
    var times = Number(settings.repeats) || 4;
    return renderLoop(times).then(function (buf) {
      var blob = wav(buf), name = "my-loop.wav";
      try { lastFile = new File([blob], name, { type: "audio/wav" }); } catch (e) { lastFile = null; }
      return { blob: blob, name: name, seconds: buf.duration };
    });
  }
  $("btn-download").addEventListener("click", function () {
    var status = $("file-status"), btn = $("btn-download");
    if (isEmpty()) { status.textContent = "The loop is empty. Turn on some squares first."; return; }
    btn.disabled = true; $("download-label").textContent = "Making the file...";
    makeFile().then(function (f) {
      var url = URL.createObjectURL(f.blob), a = document.createElement("a");
      a.href = url; a.download = f.name; a.rel = "noopener";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      status.textContent = "Done: " + f.name + " (" + Math.round(f.seconds) + " seconds). Look in Downloads" +
        (/iP(hone|ad)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) ? " (the Files app)." : ".");
      showShareFile();
    }, function () {
      status.textContent = "Sorry, this browser could not make the sound file.";
    }).then(function () { btn.disabled = false; $("download-label").textContent = "Download sound file"; });
  });
  function canShareFile() {
    if (!navigator.canShare || !isTouch()) return false;
    try { return navigator.canShare({ files: [new File([new Blob([""], { type: "audio/wav" })], "a.wav", { type: "audio/wav" })] }); } catch (e) { return false; }
  }
  function showShareFile() { $("btn-share-file").hidden = !canShareFile(); }
  $("btn-share-file").addEventListener("click", function () {
    var status = $("file-status");
    var go = function () {
      if (!lastFile) { status.textContent = "Sorry, this device cannot share the file."; return; }
      navigator.share({ files: [lastFile], title: "My loop" }).then(function () { status.textContent = "Shared."; }, function () { /* closed */ });
    };
    if (lastFile) go(); else makeFile().then(go);
  });
  showShareFile();
  var repSel = $("set-repeats");
  repSel.value = String(settings.repeats);
  repSel.addEventListener("change", function () { setSetting("repeats", Number(repSel.value)); lastFile = null; });

  /* ---------- Switch scanning: rows (the buttons are the last row), then squares ---------- */
  var scan = { timer: null, phase: "row", g: 0, i: 0, laps: 0 };
  var controlBtns = ["btn-play", "btn-surprise", "btn-clear", "btn-save"].map($);
  function groups() { return cells.concat([controlBtns]); }
  function groupEl(g) { return g < rowEls.length ? rowEls[g] : $("controls"); }
  function paintScan() {
    Array.prototype.forEach.call(document.querySelectorAll(".scan-row, .scan-on"), function (el) { el.classList.remove("scan-row", "scan-on"); });
    if (!settings.scanning) return;
    if (scan.phase === "row") groupEl(scan.g).classList.add("scan-row");
    else { var it = groups()[scan.g][scan.i]; if (it) it.classList.add("scan-on"); }
  }
  function sayLit() {
    if (scan.phase === "row") announce(scan.g < rowEls.length ? rows()[scan.g].name : "Buttons");
  }
  function scanTick() {
    if (window.FaceSwitch && window.FaceSwitch.holdsScan()) return; // the face switch moves the light itself
    var G = groups();
    if (scan.phase === "row") scan.g = (scan.g + 1) % G.length;
    else {
      scan.i += 1;
      if (scan.i >= G[scan.g].length) {
        scan.i = 0; scan.laps += 1;
        if (scan.laps >= 2) scan.phase = "row"; // nothing chosen after two passes: back to the rows
      }
    }
    paintScan(); sayLit();
  }
  function restartScanTimer() {
    clearInterval(scan.timer);
    if (!settings.scanning || openPanel) return;
    scan.timer = setInterval(scanTick, Math.max(0.5, (window.FaceSwitch && window.FaceSwitch.scanSeconds()) || Number(settings.scanSeconds) || 2) * 1000);
  }
  function startScan() {
    scan.phase = "row"; scan.g = clamp(scan.g, 0, groups().length - 1); scan.i = 0; scan.laps = 0;
    root.classList.add("scanning");
    $("scan-hint").hidden = false;
    paintScan(); restartScanTimer();
    if (document.activeElement && board.contains(document.activeElement)) document.activeElement.blur();
  }
  function stopScan() {
    clearInterval(scan.timer); scan.timer = null;
    root.classList.remove("scanning");
    $("scan-hint").hidden = true;
    paintScan();
  }
  function pickLit() {
    var g = scan.g, it = groups()[g][scan.i];
    if (!it) return;
    if (g < cells.length) {
      // A square: turn it on or off, and carry on along the same row (more squares in one go).
      toggle(g, scan.i);
      scan.laps = 0;
    } else {
      scan.phase = "row";
      it.click();
    }
  }
  function scanSelect() {
    if (scan.phase === "row") {
      scan.phase = "cell"; scan.i = 0; scan.laps = 0;
    } else pickLit();
    paintScan();
    restartScanTimer();
  }
  // Face or sound switch, Move and pick: Forward and Back go square by square through every square
  // and button; Select picks the lit one.
  function flatItems() { var a = []; groups().forEach(function (l) { a = a.concat(l); }); return a; }
  if (window.FaceSwitch) window.FaceSwitch.setScanner({
    items: function () { return window.FaceSwitch.mode() === "step" && settings.scanning && !openPanel ? flatItems() : []; },
    index: function () {
      if (scan.phase !== "cell") return -1;
      var k = 0, G = groups();
      for (var g = 0; g < scan.g; g++) k += G[g].length;
      return k + scan.i;
    },
    go: function (i) {
      var G = groups(), g = 0;
      while (g < G.length - 1 && i >= G[g].length) { i -= G[g].length; g++; }
      scan.phase = "cell"; scan.g = g; scan.i = i; paintScan();
    },
    select: function () { if (scan.phase === "cell") { pickLit(); if (scan.g < cells.length) scan.phase = "cell"; paintScan(); } },
    resume: function () { restartScanTimer(); }
  });
  document.addEventListener("keydown", function (e) {
    if (!settings.scanning || openPanel) return;
    if (e.key !== " " && e.key !== "Enter" && e.key !== "Spacebar") return;
    if (e.target.closest && e.target.closest(".actions, .fs-exit")) return; // let toolbar buttons work
    e.preventDefault();
    if (!e.repeat) scanSelect();
  });
  $("stage").addEventListener("pointerdown", function (e) {
    if (!settings.scanning || openPanel || e.button > 0) return;
    e.preventDefault();
    scanSelect();
  });
  // In scanning mode a tap anywhere is "choose", so the buttons must not also do their own job.
  $("stage").addEventListener("click", function (e) {
    if (settings.scanning && e.detail > 0) { e.stopPropagation(); e.preventDefault(); }
  }, true);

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
    if (settings.scanning) { if (document.activeElement) document.activeElement.blur(); restartScanTimer(); }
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
  // Blur toolbar buttons after a tap, so a switch (Space) then works the grid, not the button again.
  Array.prototype.forEach.call(document.querySelectorAll(".actions .btn, .fs-exit"), function (b) {
    b.addEventListener("click", function (e) { if (e.detail > 0 && settings.scanning) b.blur(); });
  });

  /* ---------- Settings controls ---------- */
  function sel(id, key, after) {
    var el = $(id);
    el.value = String(settings[key]);
    el.addEventListener("change", function () { setSetting(key, Number(el.value)); if (after) after(); });
  }
  function chk(id, key, after) {
    var el = $(id);
    el.checked = !!settings[key];
    el.addEventListener("change", function () { setSetting(key, el.checked); if (after) after(); });
  }
  sel("set-rows", "rows", build);
  // Changing the number of steps stretches or squeezes the loop, so it sounds the same.
  var oldSteps = settings.steps;
  sel("set-steps", "steps", function () {
    rescale(oldSteps, settings.steps);
    oldSteps = settings.steps;
    savePattern();
    if (playing) step = 0;
    build();
  });
  sel("set-speed", "speed");
  chk("set-tap-sound", "tapSound");
  chk("set-count", "count", build);
  var vol = $("set-volume");
  vol.value = settings.volume; $("volume-out").textContent = settings.volume + "%";
  vol.addEventListener("input", function () { setSetting("volume", Number(vol.value)); $("volume-out").textContent = vol.value + "%"; applyVolume(); });
  chk("set-scanning", "scanning", function () { if (settings.scanning) { startScan(); clearInterval(scan.timer); } else stopScan(); });
  sel("set-scan-speed", "scanSeconds");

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

  // Quiet when the page is hidden (another tab, the iPad going to sleep).
  document.addEventListener("visibilitychange", function () { if (document.hidden) stop(true); });

  /* ---------- Start ---------- */
  build();
  showPlay();
  requestAnimationFrame(frame);
  if (isStandalone()) { pseudoFs = true; updateFs(); }
  if (fromLink && !isEmpty()) announce("A loop from a link. Press Play to hear it.");

  // For testing.
  window.LoopGrid = {
    state: function () { return { playing: playing, steps: settings.steps, rows: settings.rows, loop: loopString(), url: shareUrl(), scan: Object.assign({}, scan, { timer: !!scan.timer }), ctx: ctx && ctx.state }; },
    makeFile: makeFile, surprise: surprise, toggle: toggle, play: play, stop: stop, setNowCol: setNowCol
  };
})();
