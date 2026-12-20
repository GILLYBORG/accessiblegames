/* Math Playground: math mats that everyone can use. A launcher offers one mat per idea:
   - Counting mat: red and yellow counters, and ten frames that counters snap into.
   - Place value mat: base ten blocks on a hundreds, tens and ones chart.
   - Shapes mat: tangrams and pentominoes, its own page (shapes/).
   - Fractions mat: fraction bars, circles and a fraction wall, its own page (fractions/).
   Each mat has its own link (?mat=counting, ?mat=placevalue). The board fills the screen.
   - Touch and mouse: drag pieces from the tray and around the board; drag the corner handle of a
     chosen counter to resize it. Pieces snap to the grid when let go, never on top of another
     piece (they slide to the nearest free spot). Drag a piece back to the tray to put it away.
   - Switch: "pick, then do". The light scans the tray; a press puts a piece on the board and the
     action dock scans: Move (one grid step per press, or tap a spot), Copy, Bigger, Smaller, Turn,
     Break into 10, Delete, Done. One switch (the light moves by itself) or two (Space moves the
     light, Enter picks). Face or sound switch works too (shared/face-switch.js).
   - Eye gaze: look at a piece or button to press it (dwell, a teacher setting); in Move, look at
     the spot where the piece should go.
   - Keyboard: Tab to a piece, Enter chooses, arrows move, + and - resize, T turn, C copy,
     B break, Delete removes, Esc lets go.
   Math: 10 touching ones snap into a ten, 10 tens side by side snap into a hundred (a setting).
   "Tell me" says what is on the board. A teacher can share a starting board as a link.
   The board is kept for this tab only (sessionStorage), settings on this device.
   Test hook: window.__mp */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var root = document.documentElement;
  var STORE = "math-playground-settings", BOARD_STORE = "math-playground-board";
  var COLS = 24, ROWS = 14, MAX_SIZE = 4; // COLS and ROWS change to fill the screen (see fit)
  var TOP = 0;                            // rows kept for the chart labels (place value mat)
  var MATS = {
    counting: { title: "Counting mat", tray: ["counter-red", "counter-yellow", "frame"] },
    placevalue: { title: "Place value mat", tray: ["one", "ten", "hundred"] }
  };
  var mat = "";                           // "" = the launcher

  /* ---------- Settings ---------- */
  var settings = {
    trade: true, total: true, step: 1, grid: "normal",
    switches: "one", autoLight: false, scanSeconds: 2, sayChoices: true, dwell: 0,
    voice: true, sounds: true, volume: 80, contrast: false, calm: false
  };
  try { var saved = JSON.parse(localStorage.getItem(STORE) || "null"); if (saved && typeof saved === "object") Object.assign(settings, saved); } catch (e) { /* ignore */ }

  // Link options: for this visit only.
  var visit = {}, linkBoard = null, linkMat = "";
  (function readLink() {
    var q = new URLSearchParams(location.search);
    function pick(name, key, allowed, num) {
      if (!q.has(name)) return;
      var v = q.get(name);
      if (allowed.indexOf(v) < 0) return;
      visit[key] = num ? Number(v) : v;
    }
    function flag(name, key) { if (q.has(name)) visit[key] = q.get(name) !== "0"; }
    pick("step", "step", ["1", "2", "5"], true);
    pick("grid", "grid", ["normal", "bigger", "biggest"]);
    pick("sw", "switches", ["one", "two"]);
    pick("speed", "scanSeconds", ["1", "1.5", "2", "3", "4", "6"], true);
    pick("dwell", "dwell", ["0", "1", "1.5", "2", "3"], true);
    flag("trade", "trade"); flag("total", "total"); flag("light", "autoLight"); flag("say", "sayChoices");
    flag("voice", "voice"); flag("hc", "contrast"); flag("calm", "calm");
    if (q.get("scan") === "1") visit.autoLight = true;
    if (MATS[q.get("mat")]) linkMat = q.get("mat");
    if (q.has("board") && linkMat) linkBoard = q.get("board");
  })();
  var linkKeys = Object.keys(visit);
  Object.assign(settings, visit);
  var faceOn = !!(window.FaceSwitch && window.FaceSwitch.active());

  function saveSettings() {
    var copy = Object.assign({}, settings);
    try {
      var old = JSON.parse(localStorage.getItem(STORE) || "null") || {};
      linkKeys.forEach(function (k) { if (k in old) copy[k] = old[k]; else delete copy[k]; });
    } catch (e) { /* ignore */ }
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
    flip: function () { tone(700, 0, 0.06, "square", 0.05); tone(900, 0.05, 0.06, "square", 0.04); },
    grow: function () { tone(440, 0, 0.14, "sine", 0.2, 660); },
    shrink: function () { tone(660, 0, 0.14, "sine", 0.2, 440); },
    away: function () { tone(500, 0, 0.2, "triangle", 0.2, 200); },
    pick: function () { tone(760, 0, 0.08, "triangle", 0.18); },
    snap: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, i * 0.07, 0.3, "triangle", 0.2); }); },
    crack: function () { for (var i = 0; i < 6; i++) tone(1200 - i * 120, i * 0.04, 0.08, "square", 0.04); }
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

  /* ---------- Pieces ----------
     { id, kind: "counter" | "frame" | "one" | "ten" | "hundred", x, y (grid squares, top-left),
       s: counter size 1-4, c: counter colour "red" | "yellow", v: ten is upright (true) or lying (false) } */
  var pieces = [], nextId = 1, selected = null;
  var NAMES = { one: "One", ten: "Ten", hundred: "Hundred", frame: "Ten frame" };
  function nameOf(p) { return p.kind === "counter" ? (p.c === "yellow" ? "Yellow counter" : "Red counter") : NAMES[p.kind]; }
  function dims(p) {
    if (p.kind === "counter") return { w: p.s, h: p.s };
    if (p.kind === "one") return { w: 1, h: 1 };
    if (p.kind === "frame") return { w: 10, h: 4 }; // 5 x 2 boxes, each the size of a counter
    if (p.kind === "ten") return p.v ? { w: 1, h: 10 } : { w: 10, h: 1 };
    return { w: 10, h: 10 };
  }
  function rectOf(p, x, y) { var d = dims(p); x = x == null ? p.x : x; y = y == null ? p.y : y; return { x1: x, y1: y, x2: x + d.w, y2: y + d.h }; }
  function overlaps(a, b) { return a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2; }
  function clampPiece(p) {
    var d = dims(p);
    p.x = Math.max(0, Math.min(COLS - d.w, Math.round(p.x)));
    p.y = Math.max(TOP, Math.min(ROWS - d.h, Math.round(p.y)));
  }
  function byId(id) { for (var i = 0; i < pieces.length; i++) if (pieces[i].id === id) return pieces[i]; return null; }
  function sel() { return selected == null ? null : byId(selected); }
  function makePiece(kind, extra) {
    var p = { id: nextId++, kind: kind, x: 0, y: 0 };
    if (kind === "counter") { p.s = 2; p.c = "red"; }
    if (kind === "ten") p.v = true;
    return Object.assign(p, extra || {});
  }
  // Counters may sit on ten frames, so the two never block each other.
  function isFree(r, skip, kind) {
    if (r.x1 < 0 || r.y1 < TOP || r.x2 > COLS || r.y2 > ROWS) return false;
    for (var i = 0; i < pieces.length; i++) {
      var q = pieces[i];
      if (skip && skip.indexOf(q) >= 0) continue;
      if ((kind === "counter" && q.kind === "frame") || (kind === "frame" && q.kind === "counter")) continue;
      if (overlaps(r, rectOf(q))) return false;
    }
    return true;
  }
  function freeAt(p, x, y, skip) { return isFree(rectOf(p, x, y), skip, p.kind); }

  /* ---------- Ten frames: counters snap into the boxes ---------- */
  function boxesOf(f) {
    var out = [];
    for (var i = 0; i < 10; i++) out.push({ x: f.x + (i % 5) * 2, y: f.y + Math.floor(i / 5) * 2 });
    return out;
  }
  function frames() { return pieces.filter(function (q) { return q.kind === "frame"; }); }
  function counterAt(x, y, skip) {
    for (var i = 0; i < pieces.length; i++) { var q = pieces[i]; if (q !== skip && q.kind === "counter" && q.x === x && q.y === y && q.s === 2) return q; }
    return null;
  }
  function inFrame(c, f) { var r = rectOf(c), fr = rectOf(f); return c.kind === "counter" && r.x1 >= fr.x1 && r.y1 >= fr.y1 && r.x2 <= fr.x2 && r.y2 <= fr.y2; }
  function contentsOf(f) { return pieces.filter(function (q) { return inFrame(q, f); }); }
  function inAnyFrame(c) { return frames().some(function (f) { return inFrame(c, f) && (c.x - f.x) % 2 === 0 && (c.y - f.y) % 2 === 0 && c.s === 2; }); }
  // A counter whose middle lands in a box snaps into it (into the nearest empty box of that frame
  // if the box is taken; with exact, a taken box is just passed over). Returns true if it snapped.
  function snapCounter(c, exact) {
    if (!c || c.kind !== "counter") return false;
    var cx = c.x + c.s / 2, cy = c.y + c.s / 2, fs = frames();
    for (var k = fs.length - 1; k >= 0; k--) {
      var f = fs[k], fr = rectOf(f);
      if (cx < fr.x1 || cx >= fr.x2 || cy < fr.y1 || cy >= fr.y2) continue;
      var boxes = boxesOf(f), best = null, bd = 1e9;
      if (exact) {
        var hit = boxes.filter(function (b) { return cx >= b.x && cx < b.x + 2 && cy >= b.y && cy < b.y + 2; })[0];
        if (!hit || counterAt(hit.x, hit.y, c)) return false;
        boxes = [hit];
      }
      boxes.forEach(function (b) {
        if (counterAt(b.x, b.y, c)) return;
        var d = (b.x + 1 - cx) * (b.x + 1 - cx) + (b.y + 1 - cy) * (b.y + 1 - cy);
        if (d < bd) { bd = d; best = b; }
      });
      if (!best) return false;
      c.s = 2; c.x = best.x; c.y = best.y;
      return true;
    }
    return false;
  }
  function firstEmptyBox() {
    var fs = frames();
    for (var k = 0; k < fs.length; k++) {
      var boxes = boxesOf(fs[k]);
      for (var i = 0; i < boxes.length; i++) if (!counterAt(boxes[i].x, boxes[i].y)) return boxes[i];
    }
    return null;
  }
  // Moving a ten frame carries the counters in it.
  function shiftContents(list, dx, dy) { list.forEach(function (q) { q.x += dx; q.y += dy; clampPiece(q); }); }

  // Place value chart: hundreds | tens | ones columns (in grid squares).
  function chartCols() {
    // A wide board (a laptop or smartboard) gets a hundreds column 2 hundreds wide.
    var h = COLS >= 38 ? 21 : 11, o = Math.max(4, Math.round((COLS - h) * 0.45)), t = COLS - h - o;
    if (t < 3) { t = 3; o = Math.max(2, COLS - h - t); }
    if (t < 10 && o > 6) { var give = Math.min(10 - t, o - 6); t += give; o -= give; } // 10 tens fit side by side

    return { hundred: [0, h], ten: [h, h + t], one: [h + t, COLS] };
  }
  // Where a new piece goes: next to the last piece of its kind, so presses build tidy rows and
  // columns (ones stack down, tens line up side by side), else in its own part of the board.
  // On the place value mat each kind stays in its own column of the chart.
  function zoneOf(kind) {
    if (mat === "placevalue" && (kind === "one" || kind === "ten" || kind === "hundred")) { var z = chartCols()[kind]; return { x1: z[0], x2: z[1] }; }
    return { x1: 0, x2: COLS };
  }
  function inZone(p, x, zone) { return x >= zone.x1 && x + dims(p).w <= zone.x2; }
  function placeNew(p, near) {
    var d = dims(p), skip = [p], x, y, zone = zoneOf(p.kind);
    if (near) {
      var tries = p.kind === "one" ? [[0, 1], [1, 0], [0, -1]] :
        p.kind === "ten" ? (p.v ? [[1, 0], [0, 10]] : [[0, 1], [10, 0]]) :
        p.kind === "hundred" ? [[0, 10], [10, 0]] : p.kind === "frame" ? [[0, 5], [11, 0]] : [[near.s, 0], [0, near.s]];
      for (var t = 0; t < tries.length; t++) {
        x = near.x + tries[t][0]; y = near.y + tries[t][1];
        if (inZone(p, x, zone) && freeAt(p, x, y, skip)) { p.x = x; p.y = y; return; }
      }
    }
    if (stacks(p)) {
      // Place value: the kind's own column, never another one. When it is full, its pieces fan out.
      for (x = zone.x1; x <= zone.x2 - d.w; x++) for (y = TOP; y <= ROWS - d.h; y++) if (freeAt(p, x, y, skip)) { p.x = x; p.y = y; return; }
      fanOut(p.kind, p);
      return;
    }
    if (p.kind === "one" || p.kind === "ten") {
      // Column by column, top to bottom, in the kind's own area, then anywhere.
      for (var pass = 0; pass < 2; pass++) {
        var xa = pass ? 0 : zone.x1, xb = pass ? COLS : zone.x2;
        for (x = xa; x <= xb - d.w; x++) for (y = TOP; y <= ROWS - d.h; y++) if (freeAt(p, x, y, skip)) { p.x = x; p.y = y; return; }
      }
    } else if (p.kind === "counter" || p.kind === "frame") {
      // Nearest free spot to the middle of the board (frames: the top middle).
      var best = null, bd = 1e9, cx = (COLS - d.w) / 2, cy = p.kind === "frame" ? 1 : (ROWS - d.h) / 2;
      for (x = 0; x <= COLS - d.w; x++) for (y = TOP; y <= ROWS - d.h; y++) {
        if (!freeAt(p, x, y, skip)) continue;
        var dist = (x - cx) * (x - cx) + (y - cy) * (y - cy) * 1.4;
        if (dist < bd) { bd = dist; best = [x, y]; }
      }
      if (best) { p.x = best[0]; p.y = best[1]; return; }
    } else {
      for (var pass2 = 0; pass2 < 2; pass2++) {
        var xa2 = pass2 ? 0 : zone.x1, xb2 = pass2 ? COLS : zone.x2;
        for (y = TOP; y <= ROWS - d.h; y++) for (x = xa2; x <= xb2 - d.w; x++) if (freeAt(p, x, y, skip)) { p.x = x; p.y = y; return; }
      }
    }
    // The board is full: put it on top, a little off from the last one.
    p.x = near ? near.x + 1 : Math.max(zone.x1, Math.floor((zone.x1 + zone.x2 - d.w) / 2));
    p.y = near ? near.y + 1 : Math.floor((ROWS - d.h) / 2);
    clampPiece(p);
  }
  // Place value tens and hundreds stay in their own column. When it runs out of room they fan out
  // like a deck of cards: each one a little lower than the one before, so every top edge shows and
  // they can all be counted (9 hundreds fit on a landscape iPad).
  function stacks(p) { return mat === "placevalue" && (p.kind === "ten" || p.kind === "hundred"); }
  function fanOut(kind, extra) {
    var zone = zoneOf(kind), list = pieces.filter(function (q) {
      return q.kind === kind && q !== extra && q.x + dims(q).w / 2 >= zone.x1 && q.x + dims(q).w / 2 <= zone.x2;
    }).sort(function (a, b) { return a.y - b.y || a.x - b.x; });
    if (extra) list.push(extra);
    var n = list.length, room = ROWS - TOP;
    // Gaps are whole squares and the same all the way down, so every strip is the same size.
    if (kind === "hundred") {
      var lanes = Math.max(1, Math.floor((zone.x2 - zone.x1 + 1) / 11)); // side by side when the column is wide
      var per = Math.ceil(n / lanes);
      if (per > room - 9) { per = room - 9; lanes = Math.ceil(n / per); } // more than fit: an extra fan, 1 square over
      list.forEach(function (q, i) {
        var lane = Math.floor(i / per), k = i % per, inLane = Math.min(per, n - lane * per);
        var gap = inLane > 1 ? Math.max(1, Math.min(11, Math.floor((room - 10) / (inLane - 1)))) : 0;
        var fit = Math.max(1, Math.floor((zone.x2 - zone.x1 + 1) / 11));
        var lx = lane < fit ? lane * 11 : (lane - fit) * 11 + 1;
        q.v = true; q.x = Math.min(zone.x2 - 10, zone.x1 + lx); q.y = TOP + k * gap;
      });
    } else {
      var across = Math.max(1, zone.x2 - zone.x1), lines = Math.ceil(n / across);
      var step = lines > 1 ? Math.max(1, Math.min(11, Math.floor((room - 10) / (lines - 1)))) : 0;
      list.forEach(function (q, i) {
        q.v = true; q.x = zone.x1 + (i % across); q.y = TOP + Math.floor(i / across) * step;
      });
    }
    list.forEach(clampPiece);
  }
  function lastOfKind(kind, colour) {
    for (var i = pieces.length - 1; i >= 0; i--) {
      var q = pieces[i];
      if (q.kind === kind && (kind !== "counter" || q.c === colour)) return q;
    }
    return null;
  }

  /* ---------- Trading: 10 ones -> a ten, 10 tens -> a hundred ---------- */
  function touching(a, b) {
    var ox = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1), oy = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
    return (ox > 0 && oy >= 0) || (oy > 0 && ox >= 0);
  }
  function sideBySide(a, b, upright) {
    var ra = rectOf(a), rb = rectOf(b);
    var ox = Math.min(ra.x2, rb.x2) - Math.max(ra.x1, rb.x1), oy = Math.min(ra.y2, rb.y2) - Math.max(ra.y1, rb.y1);
    return upright ? (ox >= 0 && oy >= 5) : (oy >= 0 && ox >= 5);
  }
  // Pieces of the same kind joined to p (touching each other), nearest first.
  function groupFrom(p) {
    var same = pieces.filter(function (q) { return q.kind === p.kind && (p.kind !== "ten" || q.v === p.v); });
    var seen = [p], queue = [p];
    while (queue.length) {
      var a = queue.shift();
      same.forEach(function (b) {
        if (seen.indexOf(b) >= 0) return;
        // On the place value mat tens join when they touch at all, so a row that wrapped or a fan
        // of tens in the Tens column still trades at 10.
        var joined = (p.kind === "one" || mat === "placevalue") ? touching(rectOf(a), rectOf(b)) : sideBySide(a, b, p.v);
        if (joined) { seen.push(b); queue.push(b); }
      });
    }
    return seen;
  }
  function tradeFrom(p) {
    if (!settings.trade || !p || (p.kind !== "one" && p.kind !== "ten")) return null;
    var group = groupFrom(p);
    if (group.length < 10) return null;
    var ten = group.slice(0, 10);
    var x1 = 1e9, y1 = 1e9, x2 = -1, y2 = -1;
    ten.forEach(function (q) { var r = rectOf(q); x1 = Math.min(x1, r.x1); y1 = Math.min(y1, r.y1); x2 = Math.max(x2, r.x2); y2 = Math.max(y2, r.y2); });
    var made = p.kind === "one" ? makePiece("ten", { v: (y2 - y1) >= (x2 - x1) }) : makePiece("hundred");
    pieces = pieces.filter(function (q) { return ten.indexOf(q) < 0; });
    if (mat === "placevalue") { made.v = true; placeNew(made, lastOfKind(made.kind)); } // the new piece goes to its own column
    else { made.x = x1; made.y = y1; clampPiece(made); }
    pieces.push(made);
    mergeOut(ten, made);
    var more = made.kind === "ten" ? tradeFrom(made) : null; // a new ten can finish a hundred
    if (!more) {
      sfx.snap();
      speak(p.kind === "one" ? "10 ones make 1 ten!" : "10 tens make 1 hundred!");
      setTimeout(function () { burstAt(made); }, settings.calm ? 0 : 380);
    }
    return more || made;
  }

  /* ---------- Drawing the board ---------- */
  var els = {};                 // id -> element
  var popIds = {};              // pieces to animate in on the next draw
  var cell = 40;
  var board = $("board");
  function labelFor(p) {
    var bits = nameOf(p);
    if (p.kind === "counter") bits += ", size " + p.s;
    if (p.kind === "ten") bits += p.v ? ", standing up" : ", lying down";
    if (p.kind === "frame") bits += ", " + plural(contentsOf(p).length, "counter", "counters") + " in it";
    return bits + ", row " + (p.y + 1) + ", column " + (p.x + 1) + (p.id === selected ? ", chosen" : "");
  }
  function placeEl(el, p) {
    var d = dims(p);
    el.style.width = d.w * cell + "px"; el.style.height = d.h * cell + "px";
    el.style.transform = "translate(" + p.x * cell + "px," + p.y * cell + "px)";
  }
  function draw() {
    var keep = {};
    pieces.forEach(function (p) {
      keep[p.id] = true;
      var el = els[p.id];
      if (!el) {
        el = document.createElement("button");
        el.type = "button"; el.dataset.id = p.id;
        el.innerHTML = '<span class="face" aria-hidden="true">' + (p.kind === "frame" ? new Array(11).join("<i></i>") : "") + "</span>";
        el.addEventListener("pointerdown", pieceDown);
        el.addEventListener("click", pieceClick);
        board.appendChild(el); els[p.id] = el;
        if (popIds[p.id]) { el.classList.add("pop"); setTimeout(function () { el.classList.remove("pop"); }, 400); }
      }
      el.className = "piece " + p.kind + (p.kind === "counter" ? " " + p.c : "") + (p.kind === "ten" ? (p.v ? " v" : " h") : "") +
        (p.id === selected ? " selected" : "") + (el.classList.contains("pop") ? " pop" : "") + (el.classList.contains("is-scan") ? " is-scan" : "") +
        (el.classList.contains("lifted") ? " lifted" : "");
      el.setAttribute("aria-label", labelFor(p));
      if (p.kind === "ten" || p.kind === "hundred") el.style.zIndex = (p.kind === "ten" ? 200 : 100) + p.y;
      if (!el.classList.contains("lifted")) placeEl(el, p);
      var h = el.querySelector(".handle");
      var wantHandle = p.id === selected && p.kind === "counter" && mode !== "move";
      if (wantHandle && !h) { h = document.createElement("span"); h.className = "handle"; h.setAttribute("aria-hidden", "true"); h.addEventListener("pointerdown", handleDown); el.appendChild(h); }
      if (!wantHandle && h) h.remove();
    });
    Object.keys(els).forEach(function (id) { if (!keep[id]) { els[id].remove(); delete els[id]; } });
    popIds = {};
    paintTotal(); paintDock();
  }
  // Traded pieces slide into the new piece and fade (drawn apart from the board's own elements).
  function mergeOut(list, into) {
    list.forEach(function (q) {
      var el = els[q.id]; if (!el) return;
      delete els[q.id];
      if (settings.calm) { el.remove(); return; }
      el.classList.add("glow"); el.classList.remove("selected", "is-scan", "lifted");
      el.style.pointerEvents = "none";
      setTimeout(function () {
        el.classList.add("merge");
        var r = rectOf(into);
        el.style.transform = "translate(" + ((r.x1 + r.x2) / 2 - dims(q).w / 2) * cell + "px," + ((r.y1 + r.y2) / 2 - dims(q).h / 2) * cell + "px) scale(.6)";
      }, 200);
      setTimeout(function () { el.remove(); }, 700);
    });
    popIds[into.id] = true;
  }

  function counts() {
    var c = { hundred: 0, ten: 0, one: 0, red: 0, yellow: 0, frame: 0 };
    pieces.forEach(function (p) { if (p.kind === "counter") c[p.c]++; else c[p.kind]++; });
    c.counters = c.red + c.yellow; c.value = c.hundred * 100 + c.ten * 10 + c.one; c.blocks = c.hundred + c.ten + c.one;
    return c;
  }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }
  function listJoin(a) { return a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]; }
  function describe() {
    var c = counts(), out = [];
    if (!pieces.length) return "The board is empty. Take a piece from the tray.";
    if (c.blocks) {
      var parts = [];
      if (c.hundred) parts.push(plural(c.hundred, "hundred", "hundreds"));
      if (c.ten) parts.push(plural(c.ten, "ten", "tens"));
      if (c.one) parts.push(plural(c.one, "one", "ones"));
      out.push(listJoin(parts) + ". That makes " + c.value + ".");
      if (c.one >= 10) out.push("You could trade 10 ones for a ten.");
    }
    if (c.counters) {
      var cs = [];
      if (c.red) cs.push(c.red + " red"); if (c.yellow) cs.push(c.yellow + " yellow");
      out.push(plural(c.counters, "counter", "counters") + (c.red && c.yellow ? ": " + listJoin(cs) + "." : ", " + cs[0] + "."));
    }
    out.push.apply(out, frameLines());
    return out.join(" ");
  }
  function frameLines() {
    var out = [];
    var fs = frames().sort(function (a, b) { return a.y - b.y || a.x - b.x; });
    fs.forEach(function (f, i) {
      var n = contentsOf(f).length, name = fs.length > 1 ? "Ten frame " + (i + 1) : "The ten frame";
      out.push(name + " has " + n + "." + (n === 10 ? " It is full: 10!" : n >= 1 ? " " + (10 - n) + " more make 10." : ""));
    });
    return out;
  }
  function paintTotal() {
    var t = $("total"), c = counts();
    if (!settings.total || !mat) t.innerHTML = "";
    else if (mat === "placevalue") t.innerHTML = c.blocks ? "<b>" + c.value + "</b>" : "";
    else t.innerHTML = c.counters ? "<b>" + c.counters + "</b> " + (c.counters === 1 ? "counter" : "counters") : "";
    paintChart(c);
  }
  // The hundreds | tens | ones chart behind the place value mat (labels in the top row).
  function paintChart(c) {
    var ch = $("chart");
    ch.hidden = mat !== "placevalue";
    if (ch.hidden) return;
    var cols = chartCols();
    c = c || counts();
    [["hundred", "Hundreds"], ["ten", "Tens"], ["one", "Ones"]].forEach(function (k) {
      var col = ch.querySelector('[data-col="' + k[0] + '"]'), z = cols[k[0]];
      col.style.left = z[0] * cell + "px"; col.style.width = (z[1] - z[0]) * cell + "px";
      col.querySelector(".chart-name").textContent = (z[1] - z[0] < 5 && k[0] === "ten") ? "Tens" : k[1];
      col.querySelector(".chart-num").textContent = settings.total ? c[k[0]] : "";
    });
  }

  /* ---------- Undo and keeping the board ---------- */
  var history = [];
  function snapshot() { return JSON.stringify(pieces); }
  function remember() { history.push(snapshot()); if (history.length > 60) history.shift(); $("btn-undo").disabled = false; }
  function keep() { if (mat) { try { sessionStorage.setItem(BOARD_STORE + "-" + mat, encodeBoard()); } catch (e) { /* ignore */ } } }
  function changed() { keep(); draw(); }
  $("btn-undo").addEventListener("click", function () {
    if (!history.length) return;
    pieces = JSON.parse(history.pop());
    pieces.forEach(function (p) { nextId = Math.max(nextId, p.id + 1); });
    if (selected != null && !sel()) selected = null;
    sfx.away(); say("Undone.");
    $("btn-undo").disabled = !history.length;
    setMode(sel() ? (mode === "move" ? "move" : "actions") : "idle");
    changed();
  });
  // Board in a link: o19.0 (one), tv11.0 / th11.0 (ten), h0.0 (hundred), f2.1 (ten frame), cr2.5.5 / cy2.5.5 (counter size.x.y)
  function encodeBoard() {
    return pieces.map(function (p) {
      if (p.kind === "one") return "o" + p.x + "." + p.y;
      if (p.kind === "ten") return "t" + (p.v ? "v" : "h") + p.x + "." + p.y;
      if (p.kind === "hundred") return "h" + p.x + "." + p.y;
      if (p.kind === "frame") return "f" + p.x + "." + p.y;
      return "c" + (p.c === "yellow" ? "y" : "r") + p.s + "." + p.x + "." + p.y;
    }).join("_");
  }
  function decodeBoard(str) {
    var out = [];
    String(str || "").split("_").forEach(function (t) {
      var m, p = null;
      if ((m = /^o(\d+)\.(\d+)$/.exec(t))) p = makePiece("one", { x: +m[1], y: +m[2] });
      else if ((m = /^t([vh])(\d+)\.(\d+)$/.exec(t))) p = makePiece("ten", { v: m[1] === "v", x: +m[2], y: +m[3] });
      else if ((m = /^h(\d+)\.(\d+)$/.exec(t))) p = makePiece("hundred", { x: +m[1], y: +m[2] });
      else if ((m = /^f(\d+)\.(\d+)$/.exec(t))) p = makePiece("frame", { x: +m[1], y: +m[2] });
      else if ((m = /^c([ry])([1-4])\.(\d+)\.(\d+)$/.exec(t))) p = makePiece("counter", { c: m[1] === "y" ? "yellow" : "red", s: +m[2], x: +m[3], y: +m[4] });
      if (p && mat && MATS[mat].tray.some(function (k) { return k.indexOf(p.kind) === 0; })) { clampPiece(p); out.push(p); }
    });
    return out.slice(0, 300);
  }

  /* ---------- Modes: idle (tray), groups/pieces (choosing on the board), actions, move ---------- */
  var mode = "idle", chooseKind = null;
  function setMode(m) {
    var was = mode; mode = m;
    if (!mat) mode = m = "launcher";
    if (m !== "move") hideGhost();
    board.classList.toggle("moving", m === "move");
    paintDock();
    if (was !== m) resetScan();
  }
  function select(p, quiet) {
    selected = p ? p.id : null;
    if (p && !quiet) { sfx.pick(); say(nameOf(p) + " chosen."); }
    setMode(p ? "actions" : "idle");
    draw();
  }
  var GROUPS = [["counter", "Counters"], ["frame", "Ten frames"], ["one", "Ones"], ["ten", "Tens"], ["hundred", "Hundreds"]];
  function paintDock() {
    var p = sel();
    if (mode === "launcher") return;
    if (mode === "actions" && !p) mode = "idle";
    $("dock-idle").hidden = mode !== "idle";
    $("dock-groups").hidden = mode !== "groups" && mode !== "pieces";
    $("dock-actions").hidden = mode !== "actions";
    $("dock-move").hidden = mode !== "move";
    $("btn-choose").hidden = !pieces.length;
    $("dock-hint").textContent = pieces.length ? "Take a piece from the tray, or tap a piece on the board." : "Take a piece from the tray. Tap it, or drag it onto the board.";
    if (p) {
      var show = {
        move: true, copy: true, delete: true, done: true,
        bigger: p.kind === "counter", smaller: p.kind === "counter",
        turn: p.kind === "counter" || (p.kind === "ten" && mat !== "placevalue"), break: p.kind === "ten" || p.kind === "hundred"
      };
      document.querySelectorAll("#dock-actions [data-do]").forEach(function (b) { b.hidden = !show[b.dataset.do]; });
      $("turn-label").textContent = p.kind === "counter" ? "Flip colour" : "Turn";
    }
    $("move-hint").textContent = Number(settings.dwell) ? "Or look at the spot where it should go." : "Or tap the spot where it should go.";
  }
  function showGroups() {
    var row = $("dock-groups"); row.innerHTML = "";
    var c = counts(), present = kindsPresent();
    if (!present.length) return;
    if (present.length === 1) { choosePieces(present[0][0]); return; }
    present.forEach(function (g) {
      var n = g[0] === "counter" ? c.counters : c[g[0]];
      var b = document.createElement("button"); b.type = "button"; b.className = "btn big";
      b.innerHTML = '<span class="mini ' + miniClass(g[0]) + '" aria-hidden="true"></span><span>' + g[1] + " (" + n + ")</span>";
      b.addEventListener("click", function () { choosePieces(g[0]); });
      row.appendChild(b);
    });
    row.appendChild(backBtn(function () { setMode("idle"); }));
    setMode("groups");
  }
  function miniClass(kind) { return kind === "counter" ? "mini-counter red" : "mini-" + kind; }
  function kindsPresent() { var c = counts(); return GROUPS.filter(function (g) { return g[0] === "counter" ? c.counters : c[g[0]]; }); }
  function backBtn(fn) {
    var b = document.createElement("button"); b.type = "button"; b.className = "btn big"; b.id = "btn-back";
    b.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Back</span>';
    b.addEventListener("click", fn);
    return b;
  }
  function choosePieces(kind) {
    chooseKind = kind;
    var row = $("dock-groups"); row.innerHTML = "";
    var hint = document.createElement("p"); hint.className = "dock-hint"; hint.textContent = "Press when your piece lights up.";
    row.appendChild(hint);
    row.appendChild(backBtn(function () { if (kindsPresent().length > 1) showGroups(); else setMode("idle"); }));
    if (mode === "pieces") resetScan(); else setMode("pieces");
  }
  $("btn-choose").addEventListener("click", function () { showGroups(); });

  /* ---------- Adding from the tray ---------- */
  function specToPiece(spec) {
    if (spec === "counter-red") return makePiece("counter", { c: "red" });
    if (spec === "counter-yellow") return makePiece("counter", { c: "yellow" });
    return makePiece(spec);
  }
  function addFromTray(spec) {
    var p = specToPiece(spec);
    var near = lastOfKind(p.kind, p.c);
    if (near && p.kind === "counter") p.s = near.s;
    remember();
    var box = p.kind === "counter" ? firstEmptyBox() : null;
    if (box) { p.s = 2; p.x = box.x; p.y = box.y; } else placeNew(p, near);
    pieces.push(p); popIds[p.id] = true;
    sfx.plop();
    var made = tradeFrom(p);
    var home = box ? frames().filter(function (f) { return inFrame(p, f); })[0] : null;
    if (home) {
      // Filling a ten frame: say the count, and cheer when it is full.
      var n = contentsOf(home).length;
      if (n === 10) { setTimeout(function () { sfx.snap(); burstAt(home); }, 150); speak("10! The ten frame is full."); }
      else speak(String(n));
    } else if (!made) speak(nameOf(p));
    selected = (made || p).id;
    setMode("actions");
    changed();
  }
  function paintTray() {
    document.querySelectorAll(".tray-btn[data-add]").forEach(function (b) {
      b.hidden = !mat || MATS[mat].tray.indexOf(b.dataset.add) < 0;
    });
  }

  /* ---------- Actions ---------- */
  function doAction(what) {
    var p = sel(); if (!p) { setMode("idle"); return; }
    if (what === "move") { setMode("move"); speak("Move"); draw(); return; }
    if (what === "done") { select(null); return; }
    if (what === "delete") {
      var gone = p.kind === "frame" ? contentsOf(p).concat([p]) : [p];
      remember(); pieces = pieces.filter(function (q) { return gone.indexOf(q) < 0; }); selected = null;
      sfx.away(); speak(nameOf(p) + " taken away.");
      setMode("idle"); changed(); return;
    }
    if (what === "copy") {
      var q = Object.assign({}, p, { id: nextId++ });
      remember(); placeNew(q, p);
      if (q.kind === "counter" && inAnyFrame(p)) { var bx = firstEmptyBox(); if (bx) { q.x = bx.x; q.y = bx.y; } }
      pieces.push(q); popIds[q.id] = true;
      sfx.plop();
      var made = tradeFrom(q);
      if (!made) speak("Copy");
      selected = (made || q).id;
      if (made && made.kind !== p.kind) setMode("actions");
      changed(); return;
    }
    if (what === "bigger" || what === "smaller") {
      if (p.kind !== "counter") return;
      var ns = p.s + (what === "bigger" ? 1 : -1);
      if (ns < 1 || ns > MAX_SIZE) { sfx.bump(); say(ns < 1 ? "That is the smallest." : "That is the biggest."); return; }
      remember(); p.s = ns; clampPiece(p);
      if (what === "bigger") sfx.grow(); else sfx.shrink();
      say("Size " + ns); changed(); return;
    }
    if (what === "turn") {
      remember();
      if (p.kind === "counter") {
        p.c = p.c === "red" ? "yellow" : "red"; sfx.flip(); speak(p.c);
        var el = els[p.id]; if (el) { el.classList.remove("flip"); void el.offsetWidth; el.classList.add("flip"); setTimeout(function () { el.classList.remove("flip"); }, 400); }
        changed(); return;
      }
      if (p.kind === "ten") {
        p.v = !p.v; clampPiece(p); sfx.flip(); speak(p.v ? "Standing up" : "Lying down");
        var t = tradeFrom(p); if (t) { selected = t.id; }
        changed(); return;
      }
    }
    if (what === "break") {
      if (p.kind !== "ten" && p.kind !== "hundred") return;
      remember();
      var parts = [], i;
      pieces = pieces.filter(function (q) { return q !== p; });
      for (i = 0; i < 10; i++) {
        var part = p.kind === "ten" ? makePiece("one", { x: p.v ? p.x : p.x + i, y: p.v ? p.y + i : p.y })
          : makePiece("ten", { v: true, x: p.x + i, y: p.y });
        // On the place value mat the new pieces go to their own column, lined up with the others.
        if (mat === "placevalue") placeNew(part, lastOfKind(part.kind));
        else settle(part);
        pieces.push(part); parts.push(part);
      }
      parts.forEach(function (q) { popIds[q.id] = true; });
      selected = null; sfx.crack();
      speak(p.kind === "ten" ? "1 ten is 10 ones." : "1 hundred is 10 tens.");
      setMode("idle"); changed(); return;
    }
  }
  document.querySelectorAll("#dock-actions [data-do]").forEach(function (b) {
    b.addEventListener("click", function () { audio(); doAction(b.dataset.do); });
  });

  /* ---------- Moving ---------- */
  var DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  function step(dir) {
    var p = sel(); if (!p) return;
    var d = DIRS[dir], n = Number(settings.step) || 1;
    if (inAnyFrame(p)) n = Math.max(n, 2); // in a ten frame, a step is one box
    var ox = p.x, oy = p.y;
    var nx = p.x + d[0] * n, ny = p.y + d[1] * n, dd = dims(p);
    nx = Math.max(0, Math.min(COLS - dd.w, nx)); ny = Math.max(TOP, Math.min(ROWS - dd.h, ny));
    if (nx === ox && ny === oy) { sfx.bump(); say("Edge of the board."); return; }
    // A piece in the way is hopped over (to the next free spot that way), never covered up.
    var cont = p.kind === "frame" ? contentsOf(p) : [], skip = [p].concat(cont);
    if (!freeAt(p, nx, ny, skip)) {
      var hx = nx, hy = ny;
      while (!freeAt(p, hx, hy, skip)) {
        hx += d[0] * n; hy += d[1] * n;
        if (hx < 0 || hy < TOP || hx > COLS - dd.w || hy > ROWS - dd.h) { hx = null; break; }
      }
      if (hx == null) { sfx.bump(); say("No room that way."); return; }
      nx = hx; ny = hy;
    }
    remember(); relocate(p, nx, ny); sfx.step();
    say(dir);
    afterMove(p, true);
  }
  function moveTo(p, x, y) {
    remember(); relocate(p, x, y); sfx.plop();
    afterMove(p);
  }
  // Put p at x, y (snapped to the grid, on the board); a ten frame takes its counters along.
  function relocate(p, x, y, carried) {
    var cont = carried || (p.kind === "frame" ? contentsOf(p) : []);
    var ox = p.x, oy = p.y;
    p.x = x; p.y = y; clampPiece(p);
    shiftContents(cont, p.x - ox, p.y - oy);
  }
  // A piece never ends up on top of another one (where it would hide it): it slides to the
  // nearest free spot. Counters may still sit on ten frames. A ten frame takes its counters along.
  function settle(p, carried) {
    var cont = carried || (p.kind === "frame" ? contentsOf(p) : []);
    if (freeAt(p, p.x, p.y, [p].concat(cont))) return false;
    var ox = p.x, oy = p.y;
    if (stacks(p)) {
      var z = zoneOf(p.kind), mid = p.x + dims(p).w / 2;
      if (mid >= z.x1 && mid <= z.x2) {
        var spot = nearestFree(p, z);
        if (spot) { p.x = spot[0]; p.y = spot[1]; } else fanOut(p.kind);
        return true;
      }
    }
    placeNear(p, cont);
    shiftContents(cont, p.x - ox, p.y - oy);
    return p.x !== ox || p.y !== oy;
  }
  function afterMove(p, stepping) {
    if (snapCounter(p, stepping)) sfx.tick();
    else if (!stepping) settle(p);
    var made = tradeFrom(p);
    if (made) { selected = made.id; setMode("actions"); }
    changed();
  }
  document.querySelectorAll("#dock-move [data-dir]").forEach(function (b) {
    b.addEventListener("click", function () {
      audio();
      if (b.dataset.dir === "done") { setMode("actions"); draw(); return; }
      step(b.dataset.dir);
    });
  });

  // In Move, a tap (or a look) on the board puts the piece there, centred on that spot.
  var ghost = $("ghost");
  function boardPoint(e) {
    var r = board.getBoundingClientRect();
    return { x: (e.clientX - r.left - board.clientLeft) / cell, y: (e.clientY - r.top - board.clientTop) / cell };
  }
  function spotFor(p, pt) {
    var d = dims(p);
    var x = Math.floor(pt.x - d.w / 2 + 0.5), y = Math.floor(pt.y - d.h / 2 + 0.5);
    x = Math.max(0, Math.min(COLS - d.w, x)); y = Math.max(TOP, Math.min(ROWS - d.h, y));
    return { x: x, y: y };
  }
  var gaze = { key: "", start: 0, raf: 0, bar: null, used: "" };
  function hideGhost() { ghost.hidden = true; cancelAnimationFrame(gaze.raf); gaze.key = ""; if (gaze.bar) { gaze.bar.remove(); gaze.bar = null; } }
  function showGhost(p, s) {
    var d = dims(p);
    ghost.hidden = false;
    ghost.style.width = d.w * cell + "px"; ghost.style.height = d.h * cell + "px";
    ghost.style.transform = "translate(" + s.x * cell + "px," + s.y * cell + "px)";
  }
  board.addEventListener("pointermove", function (e) {
    if (mode !== "move" || drag) return;
    var p = sel(); if (!p) return;
    if (e.pointerType === "touch") return;
    var s = spotFor(p, boardPoint(e)), key = s.x + "," + s.y;
    if (s.x === p.x && s.y === p.y) { hideGhost(); return; }
    showGhost(p, s);
    if (!dwellMs() || key === gaze.key) return;
    cancelAnimationFrame(gaze.raf); if (gaze.bar) gaze.bar.remove();
    gaze.key = key; gaze.start = performance.now();
    if (key === gaze.used) { gaze.bar = null; return; }
    gaze.bar = document.createElement("span"); gaze.bar.className = "dwell-bar"; ghost.appendChild(gaze.bar);
    (function frame() {
      var f = (performance.now() - gaze.start) / dwellMs();
      if (!gaze.bar) return;
      gaze.bar.style.transform = "scaleX(" + Math.min(1, f) + ")";
      if (f >= 1) { gaze.used = key; var q = sel(); hideGhost(); if (q && mode === "move") { moveTo(q, s.x, s.y); setMode("actions"); draw(); } return; }
      gaze.raf = requestAnimationFrame(frame);
    })();
  });
  board.addEventListener("pointerleave", function () { if (mode === "move") hideGhost(); });
  board.addEventListener("click", function (e) {
    if (e.target !== board && e.target !== ghost) return;
    if (Date.now() - dragEndedAt < 400) return;
    if (mode === "move") {
      var p = sel(); if (!p || e.detail === 0) return;
      var s = spotFor(p, boardPoint(e));
      hideGhost(); moveTo(p, s.x, s.y); setMode("actions"); draw();
      return;
    }
    if (scan.on && !e.detail) return;
    if (sel()) select(null, true);
  });

  /* ---------- Touch and mouse: drag, resize ---------- */
  var drag = null, dragEndedAt = 0, pieceTapAt = 0;
  function pieceDown(e) {
    if (drag || (e.pointerType === "mouse" && e.button !== 0)) return;
    var p = byId(Number(e.currentTarget.dataset.id)); if (!p) return;
    if (mode === "move" && p.id !== selected) return;
    var pt = boardPoint(e);
    drag = { kind: "move", p: p, el: e.currentTarget, id: e.pointerId, sx: e.clientX, sy: e.clientY, dx: pt.x - p.x, dy: pt.y - p.y, moved: false,
      carried: p.kind === "frame" ? contentsOf(p) : [] };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
    audio();
  }
  function handleDown(e) {
    e.stopPropagation(); e.preventDefault();
    if (drag) return;
    var p = sel(); if (!p) return;
    drag = { kind: "resize", p: p, el: els[p.id], id: e.pointerId, moved: false, start: p.s };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
  }
  function trayDown(e) {
    if (drag || (e.pointerType === "mouse" && e.button !== 0)) return;
    var b = e.currentTarget;
    drag = { kind: "tray", spec: b.dataset.add, src: b, id: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false, p: null, el: null };
    try { b.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
    audio();
  }
  document.addEventListener("pointermove", function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    var pt = boardPoint(e);
    if (drag.kind === "resize") {
      var p = drag.p, ns = Math.max(1, Math.min(MAX_SIZE, Math.round(Math.max(pt.x - p.x, pt.y - p.y))));
      if (ns !== p.s) {
        if (!drag.moved) remember();
        drag.moved = true; p.s = ns; clampPiece(p); if (ns > drag.start) sfx.grow(); else sfx.shrink(); drag.start = ns; draw();
      }
      return;
    }
    if (!drag.moved) {
      if (Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) < 10) return;
      drag.moved = true;
      if (drag.kind === "tray") {
        remember();
        var q = specToPiece(drag.spec), near = lastOfKind(q.kind, q.c);
        if (near && q.kind === "counter") q.s = near.s;
        pieces.push(q); drag.p = q; draw(); drag.el = els[q.id];
        drag.dx = dims(q).w / 2; drag.dy = dims(q).h / 2;
      } else remember();
      drag.el.classList.add("lifted"); board.classList.add("dragging");
      hideGhost();
    }
    var x = pt.x - drag.dx, y = pt.y - drag.dy;
    drag.el.style.transform = "translate(" + x * cell + "px," + y * cell + "px)";
    (drag.carried || []).forEach(function (q) {
      var qe = els[q.id]; if (!qe) return;
      qe.classList.add("lifted");
      qe.style.transform = "translate(" + (q.x + x - drag.p.x) * cell + "px," + (q.y + y - drag.p.y) * cell + "px)";
    });
    drag.lastX = x; drag.lastY = y;
    if (drag.kind === "move") { var away = overTray(e); drag.el.classList.toggle("to-tray", away); $("tray").classList.toggle("drop-away", away); }
  });
  function overTray(e) {
    var t = $("tray"); if (!t || t.hidden) return false;
    var r = t.getBoundingClientRect();
    return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  }
  function endDrag(e, cancelled) {
    if (!drag || e.pointerId !== drag.id) return;
    var d = drag; drag = null;
    board.classList.remove("dragging"); $("tray").classList.remove("drop-away");
    if (d.el) d.el.classList.remove("to-tray");
    if (d.kind === "resize") { if (d.moved) { say("Size " + d.p.s); keep(); } dragEndedAt = Date.now(); return; }
    if (!d.moved) { if (d.kind === "move") { pieceTapAt = Date.now(); if (d.p.id !== selected) select(d.p); } return; }
    dragEndedAt = Date.now();
    d.el.classList.remove("lifted");
    (d.carried || []).forEach(function (q) { if (els[q.id]) els[q.id].classList.remove("lifted"); });
    if (d.kind === "tray") {
      var r = board.getBoundingClientRect();
      var over = !cancelled && e.clientX >= r.left - 20 && e.clientX <= r.right + 20 && e.clientY >= r.top - 20 && e.clientY <= r.bottom + 20;
      if (!over) { pieces = pieces.filter(function (q) { return q !== d.p; }); history.pop(); $("btn-undo").disabled = !history.length; draw(); return; }
    }
    if (cancelled && d.kind === "move") { history.pop(); $("btn-undo").disabled = !history.length; draw(); return; }
    if (d.kind === "move" && overTray(e)) {
      // Dragged back to the tray: put it away (a ten frame takes its counters with it).
      var gone = [d.p].concat(d.carried || []);
      pieces = pieces.filter(function (q) { return gone.indexOf(q) < 0; });
      if (selected != null && !sel()) selected = null;
      sfx.away(); speak(nameOf(d.p) + " put away.");
      setMode(sel() ? "actions" : "idle"); changed(); return;
    }
    var p = d.p;
    relocate(p, d.lastX, d.lastY, d.carried || []);
    sfx.plop();
    if (!snapCounter(p)) settle(p, d.carried || []);
    var made = tradeFrom(p);
    selected = (made || p).id;
    setMode("actions");
    changed();
  }
  document.addEventListener("pointerup", function (e) { endDrag(e, false); });
  document.addEventListener("pointercancel", function (e) { endDrag(e, true); });
  function pieceClick(e) {
    // Taps are handled on pointerup; this is for Enter on a piece, a switch pick or an eye gaze look.
    if (Date.now() - pieceTapAt < 500 || Date.now() - dragEndedAt < 500) return;
    var p = byId(Number(e.currentTarget.dataset.id)); if (!p) return;
    if (mode === "move" && p.id !== selected) return;
    audio(); select(p);
  }
  document.querySelectorAll(".tray-btn[data-add]").forEach(function (b) {
    b.addEventListener("pointerdown", trayDown);
    b.addEventListener("click", function () {
      if (Date.now() - dragEndedAt < 300) return;
      audio(); addFromTray(b.dataset.add);
    });
  });
  $("btn-tell").addEventListener("click", function () { speak(describe()); });

  var clearTimer = null;
  $("btn-clear").addEventListener("click", function () {
    if (!pieces.length) return;
    if (!clearTimer) {
      $("clear-label").textContent = "Press again to clear";
      $("btn-clear").classList.add("btn-go");
      clearTimer = setTimeout(resetClear, 3000);
      return;
    }
    resetClear();
    remember(); pieces = []; selected = null; sfx.away(); speak("The board is clear.");
    setMode("idle"); changed();
  });
  function resetClear() { clearTimeout(clearTimer); clearTimer = null; $("clear-label").textContent = "Clear board"; $("btn-clear").classList.remove("btn-go"); }

  /* ---------- Fit the board to the screen ---------- */
  var stage = $("stage");
  // The board fills all the room there is: the grid gets as many squares as fit at the chosen
  // square size (Board size setting), so an iPad held upright gets a tall board, not a letterbox.
  // It is never smaller than 11 x 11 squares, so a hundred always fits.
  var CELL_TARGET = { normal: 44, bigger: 34, biggest: 26 };
  function fit() {
    stage.classList.toggle("portrait", window.innerWidth < window.innerHeight * 1.05);
    if (!mat) return;
    var wrap = $("board-wrap");
    var w = wrap.clientWidth, h = wrap.clientHeight;
    if (w < 50 || h < 50) return;
    var pv = mat === "placevalue";
    var target = (CELL_TARGET[settings.grid] || 44) * (pv ? 0.8 : 1);
    if (window.innerWidth >= 1600 && window.innerHeight >= 1000) target *= 1.25; // smartboards
    var minC = pv ? 18 : 11, minR = pv ? 11 + TOP : 8;
    var c = Math.max(8, Math.floor(Math.min(target, w / minC, h / minR)));
    var cols = Math.max(minC, Math.floor(w / c)), rows = Math.max(minR, Math.floor(h / c));
    c = Math.max(8, Math.floor(Math.min(w / cols, h / rows)));
    var gridChanged = cols !== COLS || rows !== ROWS;
    COLS = cols; ROWS = rows;
    if (c !== cell) { cell = c; board.style.setProperty("--cell", c + "px"); }
    board.style.width = COLS * cell + "px"; board.style.height = ROWS * cell + "px";
    paintChart();
    if (gridChanged && pieces.length) { pieces.forEach(clampPiece); keep(); draw(); return; }
    pieces.forEach(function (p) { var el = els[p.id]; if (el && !el.classList.contains("lifted")) placeEl(el, p); });
  }
  // Find my pieces: pulls every piece fully onto the board, moves pieces that hide under others to
  // a free spot, and makes them all glow for a moment.
  function findPieces() {
    if (!pieces.length) { speak("The board is empty."); return; }
    remember();
    // Biggest first; counters sitting in ten frames stay where they are.
    var fanned = function (p) { if (!stacks(p)) return false; var z = zoneOf(p.kind); return p.x >= z.x1 && p.x + dims(p).w <= z.x2; };
    var order = pieces.filter(function (p) { return !inAnyFrame(p) && !fanned(p); })
      .sort(function (a, b) { return dims(b).w * dims(b).h - dims(a).w * dims(a).h; });
    var placed = pieces.filter(fanned), all = pieces;
    order.forEach(function (p) {
      var cont = p.kind === "frame" ? contentsOf(p) : [];
      var ox = p.x, oy = p.y;
      clampPiece(p);
      pieces = placed.slice();
      if (!freeAt(p, p.x, p.y, [p])) placeNear(p);
      pieces = all;
      shiftContents(cont, p.x - ox, p.y - oy);
      placed.push(p);
    });
    changed();
    pieces.forEach(function (p) { var el = els[p.id]; if (el) { el.classList.add("glow"); setTimeout(function () { el.classList.remove("glow"); }, 1600); } });
    sfx.snap();
    speak(plural(pieces.length, "piece", "pieces") + " on the board.");
  }
  function nearestFree(p, zone) {
    var d = dims(p), best = null, bd = 1e9, x, y;
    for (x = zone.x1; x <= zone.x2 - d.w; x++) for (y = TOP; y <= ROWS - d.h; y++) {
      if (!freeAt(p, x, y, [p])) continue;
      var dist = (x - p.x) * (x - p.x) + (y - p.y) * (y - p.y);
      if (dist < bd) { bd = dist; best = [x, y]; }
    }
    return best;
  }
  // Nearest free spot to where the piece is now (used by Find my pieces).
  function placeNear(p, also) {
    var d = dims(p), best = null, bd = 1e9, x, y, skip = [p].concat(also || []);
    for (x = 0; x <= COLS - d.w; x++) for (y = TOP; y <= ROWS - d.h; y++) {
      if (!freeAt(p, x, y, skip)) continue;
      var dist = (x - p.x) * (x - p.x) + (y - p.y) * (y - p.y);
      if (dist < bd) { bd = dist; best = [x, y]; }
    }
    if (best) { p.x = best[0]; p.y = best[1]; }
  }
  $("btn-find").addEventListener("click", function () { audio(); findPieces(); });
  if (window.ResizeObserver) new ResizeObserver(function () { fit(); }).observe($("board-wrap"));
  window.addEventListener("resize", fit);

  function burstAt(p) {
    if (settings.calm || !p) return;
    var r = rectOf(p), b = document.createElement("div");
    b.className = "burst";
    b.style.left = (r.x1 + r.x2) / 2 * cell + "px"; b.style.top = (r.y1 + r.y2) / 2 * cell + "px";
    for (var i = 0; i < 10; i++) {
      var s = document.createElement("i"), a = (i / 10) * Math.PI * 2, dist = 70 + Math.random() * 60;
      s.style.setProperty("--dx", Math.cos(a) * dist + "px"); s.style.setProperty("--dy", Math.sin(a) * dist + "px");
      b.appendChild(s);
    }
    board.appendChild(b);
    setTimeout(function () { b.remove(); }, 1000);
  }

  /* ---------- Switch scanning ----------
     The light steps through what can be picked now: the tray, the kinds or pieces on the board,
     the actions for the chosen piece, or the Move arrows. A press picks the lit one. After a pick
     that stays on the same screen (Bigger, Copy, an arrow) the light stays put, so another press
     does it again. The light starts on the first press (or by itself, a setting). */
  var scan = { on: false, timer: null, items: [], i: -1, laps: 0 };
  function autoScan() { return settings.autoLight || faceOn; }
  function twoSwitch() { return settings.switches === "two"; }
  function visible(el) { return el && !el.hidden && !el.disabled && el.offsetParent !== null; }
  function scanList() {
    var list = [];
    if (openPanel) return list;
    if (mode === "launcher") list = Array.prototype.slice.call(document.querySelectorAll(".mat-tile"));
    else if (mode === "idle") list = Array.prototype.slice.call(document.querySelectorAll(".tray-btn")).concat([$("btn-choose")]);
    else if (mode === "groups") list = Array.prototype.slice.call($("dock-groups").querySelectorAll("button"));
    else if (mode === "pieces") {
      list = pieces.filter(function (p) { return p.kind === chooseKind; })
        .sort(function (a, b) { return a.y - b.y || a.x - b.x; })
        .map(function (p) { return els[p.id]; });
      list.push($("btn-back"));
    }
    else if (mode === "actions") list = Array.prototype.slice.call(document.querySelectorAll("#dock-actions [data-do]"));
    else if (mode === "move") list = Array.prototype.slice.call(document.querySelectorAll("#dock-move [data-dir]"));
    return list.filter(visible);
  }
  function paintScanLight(i) {
    document.querySelectorAll(".is-scan").forEach(function (e) { e.classList.remove("is-scan"); });
    scan.i = i;
    var el = scan.items[i]; if (el) el.classList.add("is-scan");
  }
  function itemName(el) {
    if (el.classList.contains("piece")) { var p = byId(Number(el.dataset.id)); return p ? nameOf(p) : ""; }
    if (el.classList.contains("mat-tile")) return el.querySelector(".mat-name").textContent;
    return el.textContent.trim();
  }
  function announceScan() {
    var el = scan.items[scan.i]; if (!el) return;
    if (!settings.sayChoices) { sfx.tick(); return; }
    speak(itemName(el));
  }
  function scanSpeed() { return Math.max(0.5, (window.FaceSwitch && window.FaceSwitch.scanSeconds()) || Number(settings.scanSeconds) || 2) * 1000; }
  function runScanTimer() { clearInterval(scan.timer); scan.timer = null; if (!twoSwitch()) scan.timer = setInterval(scanTick, scanSpeed()); }
  function stopScan() { clearInterval(scan.timer); scan.timer = null; scan.on = false; paintScanLight(-1); }
  function advance() {
    if (!scan.items.length) return;
    var i = scan.i + 1;
    if (i >= scan.items.length) {
      i = 0; scan.laps += 1;
      if (scan.laps >= 4 && !twoSwitch()) { // nobody picked after 4 rounds: stop and wait for a press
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
    if (window.FaceSwitch && window.FaceSwitch.holdsScan()) return; // the face switch moves the light itself
    advance();
  }
  function startLight(first) {
    scan.items = scanList(); scan.laps = 0; scan.on = true; $("scan-hint").hidden = true;
    if (!scan.items.length) { paintScanLight(-1); return; }
    if (first) { paintScanLight(0); announceScan(); } else paintScanLight(-1);
    runScanTimer();
  }
  // Called whenever the choices change: the light starts over on the new ones.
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
    var el = scan.items[scan.i]; if (!el || !visible(el)) { startLight(true); return; }
    var before = mode, idx = scan.i;
    scan.laps = 0;
    el.click();
    if (mode === before && before !== "pieces") {
      // Same screen: keep the light where it is, so the next press does it again.
      setTimeout(function () {
        scan.items = scanList(); scan.on = true;
        paintScanLight(Math.min(idx, scan.items.length - 1));
        runScanTimer();
      }, 30);
    }
  }
  function scanStep() { // two switches: Space moves the light
    if (openPanel) return;
    if (!scan.on || scan.i < 0) { startLight(true); return; }
    scan.laps = 0; advance();
  }
  if (window.FaceSwitch) window.FaceSwitch.setScanner({
    items: function () { return window.FaceSwitch.mode() === "step" ? (scan.items.length ? scan.items : (scan.items = scanList())) : []; },
    index: function () { return scan.i; },
    go: function (i) { scan.on = true; paintScanLight(i); announceScan(); },
    select: function () { scanSelect(); },
    resume: function () { if (scan.items.length) runScanTimer(); }
  });
  if (window.FaceSwitch && window.FaceSwitch.setListening) window.FaceSwitch.setListening(function () { return !openPanel; });

  /* ---------- Keyboard and switch ---------- */
  var keyNav = false;
  document.addEventListener("pointerdown", function () { keyNav = false; }, true);
  // After a tap or click, let go of focus, so a later switch press (Space) cannot press that button again.
  document.addEventListener("click", function (e) {
    if (keyNav || openPanel) return;
    var b = e.target.closest && e.target.closest("#app button");
    if (b && e.detail !== 0) setTimeout(function () { if (document.activeElement === b) b.blur(); }, 0);
  }, true);
  document.addEventListener("keydown", function (e) {
    if (openPanel) { if (e.key === "Escape") closePanel(); return; }
    if (e.key === "Tab") { keyNav = true; return; }
    var onButton = e.target && e.target.closest && e.target.closest("button, a, select, input");
    if (e.key === " " || e.key === "Enter") {
      // A keyboard user who tabbed to a button presses it, unless the switch light is running.
      if (onButton && keyNav && e.isTrusted && !scan.on) return;
      e.preventDefault();
      if (e.repeat) return;
      audio();
      if (twoSwitch() && e.key === " ") scanStep(); else scanSelect();
      return;
    }
    var p = sel();
    if (!p) return;
    var k = e.key;
    if (DIRS[k.replace("Arrow", "").toLowerCase()] && k.indexOf("Arrow") === 0) {
      e.preventDefault(); step(k.replace("Arrow", "").toLowerCase());
      if (els[p.id] && keyNav && document.activeElement && document.activeElement.classList.contains("piece")) { /* focus stays on the piece */ }
      return;
    }
    if (k === "+" || k === "=") { e.preventDefault(); doAction("bigger"); return; }
    if (k === "-" || k === "_") { e.preventDefault(); doAction("smaller"); return; }
    if (k === "t" || k === "T") { e.preventDefault(); doAction("turn"); return; }
    if (k === "c" || k === "C") { if (e.ctrlKey || e.metaKey) return; e.preventDefault(); doAction("copy"); return; }
    if (k === "b" || k === "B") { e.preventDefault(); doAction("break"); return; }
    if (k === "m" || k === "M") { e.preventDefault(); doAction("move"); return; }
    if (k === "Delete" || k === "Backspace") { e.preventDefault(); doAction("delete"); return; }
    if (k === "Escape") { e.preventDefault(); if (mode === "move") { setMode("actions"); draw(); } else select(null, true); }
  });
  // With the light running, a tap on empty space (not the board) picks the lit thing, like a big switch.
  $("app").addEventListener("click", function (e) {
    if (!scan.on || drag) return;
    if (e.target.closest && e.target.closest("button, a, .board, .overlay")) return;
    scanSelect();
  });

  /* ---------- Eye gaze: look at a button or piece to press it ---------- */
  var dwell = { el: null, start: 0, raf: 0, bar: null, used: null };
  function dwellMs() { return (Number(settings.dwell) || 0) * 1000; }
  function dwellTarget(t) {
    if (!t || !t.closest) return null;
    var el = t.closest("button, a.btn");
    if (!el || el.disabled || el.closest(".overlay") || !el.closest("#app")) return null;
    if (el.classList.contains("piece") && (mode === "move" || Number(el.dataset.id) === selected)) return null;
    return el;
  }
  function stopDwell() {
    cancelAnimationFrame(dwell.raf);
    if (dwell.bar) dwell.bar.remove();
    dwell.el = null; dwell.bar = null;
  }
  function dwellFrame() {
    if (!dwell.el) return;
    var p = (performance.now() - dwell.start) / dwellMs();
    dwell.bar.style.transform = "scaleX(" + Math.min(1, p) + ")";
    if (p >= 1) {
      var el = dwell.el; stopDwell(); dwell.used = el;
      audio(); el.click();
      return;
    }
    dwell.raf = requestAnimationFrame(dwellFrame);
  }
  document.addEventListener("pointerover", function (e) {
    if (!dwellMs() || e.pointerType === "touch" || openPanel || drag) return;
    var el = dwellTarget(e.target);
    if (el === dwell.el) return;
    stopDwell();
    if (!el || el === dwell.used) return;
    dwell.el = el; dwell.start = performance.now();
    dwell.bar = document.createElement("span"); dwell.bar.className = "dwell-bar"; dwell.bar.setAttribute("aria-hidden", "true");
    el.appendChild(dwell.bar);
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
    paintDock(); paintTotal(); fit();
    scan.on = false; resetScan();
  }
  document.querySelectorAll("[data-close]").forEach(function (b) { b.addEventListener("click", closePanel); });
  $("panel-settings").addEventListener("click", function (e) { if (e.target === this) closePanel(); });
  $("btn-settings").addEventListener("click", showPanel);

  function bindSelect(id, key, num, after) {
    var el = $(id); el.value = String(settings[key]);
    el.addEventListener("change", function () { settings[key] = num ? Number(el.value) : el.value; settingChanged(key); if (after) after(); });
  }
  function bindToggle(id, key, after) {
    var el = $(id); el.checked = !!settings[key];
    el.addEventListener("change", function () { settings[key] = el.checked; settingChanged(key); if (after) after(); });
  }
  bindSelect("set-step", "step", true);
  bindSelect("set-grid", "grid", false, function () { setTimeout(fit, 30); });
  bindSelect("set-switches", "switches");
  bindSelect("set-scan-speed", "scanSeconds", true);
  bindSelect("set-dwell", "dwell", true, stopDwell);
  bindToggle("set-trade", "trade");
  bindToggle("set-total", "total");
  bindToggle("set-auto", "autoLight");
  bindToggle("set-say", "sayChoices");
  bindToggle("set-voice", "voice"); bindToggle("set-sounds", "sounds");
  bindToggle("set-contrast", "contrast", applyLook); bindToggle("set-calm", "calm", applyLook);
  var volEl = $("set-volume"); volEl.value = settings.volume;
  volEl.addEventListener("change", function () { settings.volume = Number(volEl.value); settingChanged("volume"); });

  $("btn-link").addEventListener("click", function () {
    var q = new URLSearchParams();
    if (mat) q.set("mat", mat);
    if (!settings.trade) q.set("trade", "0");
    if (!settings.total) q.set("total", "0");
    if (settings.step !== 1) q.set("step", settings.step);
    if (settings.grid !== "normal") q.set("grid", settings.grid);
    if (settings.switches === "two") q.set("sw", "two");
    if (settings.autoLight) q.set("light", "1");
    if (settings.autoLight || settings.switches === "one") q.set("speed", settings.scanSeconds);
    if (!settings.sayChoices) q.set("say", "0");
    if (Number(settings.dwell)) q.set("dwell", settings.dwell);
    if (!settings.voice) q.set("voice", "0");
    if (settings.contrast) q.set("hc", "1");
    if (settings.calm) q.set("calm", "1");
    if (mat && $("set-link-board").checked && pieces.length) q.set("board", encodeBoard());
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
    } else { pseudoFs = true; setFs(true); } // iPhone: no full screen, so hide the top bar instead
  });
  $("btn-exit-fs").addEventListener("click", function () {
    if (fsEl()) { var ex = document.exitFullscreen || document.webkitExitFullscreen; if (ex) ex.call(document); }
    pseudoFs = false; setFs(false);
  });
  function fsChange() { setFs(!!fsEl() || pseudoFs); }
  document.addEventListener("fullscreenchange", fsChange);
  document.addEventListener("webkitfullscreenchange", fsChange);

  /* ---------- Go ---------- */
  /* ---------- Mats and the launcher ---------- */
  function setUrl() {
    try {
      var q = new URLSearchParams(location.search);
      q.delete("board");
      if (mat) q.set("mat", mat); else q.delete("mat");
      var s = q.toString();
      window.history.replaceState(null, "", location.pathname + (s ? "?" + s : ""));
    } catch (e) { /* ignore */ }
  }
  function clearEls() { Object.keys(els).forEach(function (id) { els[id].remove(); delete els[id]; }); }
  function openMat(m) {
    mat = m; TOP = m === "placevalue" ? 1 : 0;
    var str = null;
    if (linkBoard != null && m === linkMat) { str = linkBoard; linkBoard = null; }
    else { try { str = sessionStorage.getItem(BOARD_STORE + "-" + m); } catch (e) { str = null; } }
    history = []; $("btn-undo").disabled = true; selected = null; resetClear();
    root.dataset.mat = m;
    $("launcher").hidden = true; ["tray", "board-wrap", "dock"].forEach(function (id) { $(id).hidden = false; });
    ["btn-mats", "btn-undo", "btn-find", "btn-clear"].forEach(function (id) { $(id).hidden = false; });
    $("title").textContent = MATS[m].title;
    document.title = MATS[m].title + " - Math Playground";
    paintTray(); setUrl(); clearEls();
    pieces = [];
    COLS = 0; fit();
    pieces = decodeBoard(str);
    pieces.forEach(function (p) { nextId = Math.max(nextId, p.id + 1); });
    mode = "";
    setMode("idle"); draw();
  }
  function showLauncher() {
    mat = ""; delete root.dataset.mat; pieces = []; selected = null; history = []; clearEls();
    $("launcher").hidden = false; ["tray", "board-wrap", "dock"].forEach(function (id) { $(id).hidden = true; });
    ["btn-mats", "btn-undo", "btn-find", "btn-clear"].forEach(function (id) { $(id).hidden = true; });
    $("title").textContent = "Math Playground"; document.title = "Math Playground";
    setUrl(); paintTotal();
    setMode("launcher");
  }
  document.querySelectorAll(".mat-tile").forEach(function (t) {
    t.addEventListener("click", function () { if (t.disabled) return; if (t.dataset.href) { location.href = t.dataset.href; return; } audio(); sfx.pick(); speak(t.querySelector(".mat-name").textContent); openMat(t.dataset.mat); });
  });
  $("btn-mats").addEventListener("click", function () { showLauncher(); });

  if (linkMat) openMat(linkMat); else showLauncher();

  window.__mp = {
    settings: settings,
    get pieces() { return pieces; }, get mode() { return mode; }, open: openMat, launcher: showLauncher, get selected() { return sel(); },
    add: addFromTray, act: doAction, step: step, select: function (i) { select(pieces[i]); },
    describe: describe, find: findPieces, grid: function () { return { cols: COLS, rows: ROWS, cell: cell }; }, counts: counts, encode: encodeBoard,
    press: function () { scanSelect(); }, next: function () { scanStep(); },
    scan: function () { return { on: scan.on, i: scan.i, items: scan.items.map(itemName) }; }
  };
})();
