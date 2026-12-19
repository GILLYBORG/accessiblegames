/* Math Playground: Fractions mat. Fraction bars and fraction circles that everyone can use.
   - Fraction bars: the board is rows. Each row holds 1 whole (or 2, a setting). Pieces in a row
     sit side by side from the left, so rows line up and can be compared (a fraction wall).
   - Fraction circles: the board has whole circles (2, 3, 4 or 6). Pieces fill a circle
     clockwise from the top.
   - Fraction wall: a bars board that starts filled with 1, halves, thirds, quarters and so on.
   Pieces: 1 whole, halves, thirds, quarters, fifths, sixths, eighths, tenths and twelfths
   (which ones are in the tray is a teacher setting). A piece goes into a row or circle only if
   there is room. "Same as row 2!" when two rows make the same amount; a cheer for a whole.
   - Touch and mouse: tap a tray fraction to add it, or drag it onto a row or circle. Drag pieces
     to another row or circle, or along a row. Drag a piece back to the tray to take it away.
   - Switch: "pick, then do". The light scans the tray, then each row or circle (then its
     pieces). A press puts a fraction on the board and the action dock scans: Move, Copy,
     Split in 2, Split in 3, Join, Take away, Done. Move: Row up, Row down, Left, Right.
   - Eye gaze: look at a piece or button to press it (dwell, a teacher setting); in Move, look at
     the row or circle where the piece should go.
   - Keyboard: Tab to a piece, Enter chooses, arrows move, C copy, S split, J join, Delete, Esc.
   All sizes are in 120ths of a whole (every denominator here divides 120), so sums are exact.
   The board is kept for this tab only (sessionStorage), settings on this device (shared with
   the other mats). Test hook: window.__fr */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var root = document.documentElement;
  var STORE = "math-playground-settings", BOARD_STORE = "math-playground-fractions";
  var SVGNS = "http://www.w3.org/2000/svg";
  var ALL = [1, 2, 3, 4, 5, 6, 8, 10, 12];
  var SETS = { all: ALL, primary: [1, 2, 3, 4, 6, 8], h: [1, 2, 4, 8], t: [1, 3, 6, 12], f: [1, 2, 5, 10] };
  var FULL = 120;                       // one whole, in 120ths
  // Board units (SVG). Bars: a whole is 1200 long and 100 tall.
  var WHOLE = 1200, RH = 100, PITCH = 140, TM = 40, LM = 40, RM = 250; // PITCH shrinks (to 116) when many rows must fit
  // Circles: each circle sits in a cell.
  var CR = 300, CW = 720, CH = 800, CY = 350;

  /* ---------- Settings (shared with the other mats) ---------- */
  var settings = {
    switches: "one", autoLight: false, scanSeconds: 2, sayChoices: true, dwell: 0,
    voice: true, sounds: true, volume: 80, contrast: false, calm: false,
    fSet: "all", fLabels: "fraction", fTotals: true, fColour: true, fWholes: 1, fPlates: 4
  };
  try { var saved = JSON.parse(localStorage.getItem(STORE) || "null"); if (saved && typeof saved === "object") Object.assign(settings, saved); } catch (e) { /* ignore */ }
  var visit = {}, linkKind = "", linkBoard = null;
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
    pick("set", "fSet", Object.keys(SETS));
    pick("labels", "fLabels", ["fraction", "decimal", "percent", "none"]);
    pick("wholes", "fWholes", ["1", "2"], true);
    pick("plates", "fPlates", ["2", "3", "4", "6"], true);
    flag("light", "autoLight"); flag("say", "sayChoices"); flag("voice", "voice"); flag("hc", "contrast"); flag("calm", "calm");
    flag("totals", "fTotals"); flag("colour", "fColour");
    if (q.get("scan") === "1") visit.autoLight = true;
    if (["bars", "circles", "wall"].indexOf(q.get("kind")) >= 0) linkKind = q.get("kind");
    if (q.has("b") && linkKind) linkBoard = decodeBoard(q.get("b"));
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
    // Bigger pieces make lower sounds.
    plop: function (d) { var f = 300 + 50 * (d || 4); tone(f, 0, 0.2, "triangle", 0.3, f * 0.62); tone(f * 1.45, 0.01, 0.1, "sine", 0.06); },
    tick: function () { tone(880, 0, 0.06, "sine", 0.1); },
    step: function () { tone(520, 0, 0.08, "triangle", 0.16, 600); },
    bump: function () { tone(150, 0, 0.18, "sine", 0.22, 90); },
    pick: function () { tone(760, 0, 0.08, "triangle", 0.18); },
    split: function () { tone(700, 0, 0.07, "square", 0.05); tone(900, 0.06, 0.07, "square", 0.05); tone(1100, 0.12, 0.07, "square", 0.04); },
    join: function () { tone(500, 0, 0.12, "triangle", 0.2, 700); tone(760, 0.1, 0.16, "triangle", 0.16); },
    same: function () { tone(660, 0, 0.14, "sine", 0.2); tone(660, 0.16, 0.22, "sine", 0.2); },
    away: function () { tone(500, 0, 0.2, "triangle", 0.2, 200); },
    win: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, i * 0.09, 0.3, "triangle", 0.2); }); }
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

  /* ---------- Fraction maths and words ---------- */
  function gcd(a, b) { while (b) { var t = b; b = a % b; a = t; } return a; }
  function lcm(a, b) { return a / gcd(a, b) * b; }
  function size(d) { return FULL / d; }
  // A total in 120ths: the plain fraction {n, d}.
  function simplest(t) { var g = gcd(t, FULL); return { n: t / g, d: FULL / g }; }
  // The same total over the common denominator of the pieces in a group (1/4 + 1/4 is 2/4).
  function commonForm(list, t) {
    var l = 1; list.forEach(function (p) { l = lcm(l, p.d); });
    return { n: t * l / FULL, d: l };
  }
  var ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
    "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
  var TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
  function numWords(n) {
    if (n < 20) return ONES[n];
    if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? "-" + ONES[n % 10] : "");
    return ONES[Math.floor(n / 100)] + " hundred" + (n % 100 ? " " + numWords(n % 100) : "");
  }
  var DEN = { 1: ["whole", "wholes"], 2: ["half", "halves"], 3: ["third", "thirds"], 4: ["quarter", "quarters"],
    5: ["fifth", "fifths"], 6: ["sixth", "sixths"], 8: ["eighth", "eighths"], 10: ["tenth", "tenths"], 12: ["twelfth", "twelfths"],
    15: ["fifteenth", "fifteenths"], 20: ["twentieth", "twentieths"], 24: ["twenty-fourth", "twenty-fourths"],
    30: ["thirtieth", "thirtieths"], 40: ["fortieth", "fortieths"], 60: ["sixtieth", "sixtieths"],
    120: ["one hundred twentieth", "one hundred twentieths"] };
  function fracWords(n, d) {
    if (n === 0) return "nothing";
    if (d === 1) return n === 1 ? "one whole" : numWords(n) + " wholes";
    if (n > d) {
      var w = Math.floor(n / d), r = n % d;
      var whole = w === 1 ? "one whole" : numWords(w) + " wholes";
      return r ? (w === 1 ? "one" : numWords(w)) + " and " + fracWords(r, d) : whole;
    }
    if (n === d) return "one whole";
    var name = DEN[d] || [d + "th", d + "ths"];
    return (n === 1 ? (d === 2 ? "one" : "one") : numWords(n)) + " " + (n === 1 ? name[0] : name[1]);
  }
  function pieceWords(d) { return fracWords(1, d); }
  function round(x, places) { var m = Math.pow(10, places); return Math.round(x * m) / m; }
  // Text for an amount (in 120ths) as a decimal or a percent. Not exact: two places and "…".
  function decimalText(t) {
    var v = t / FULL, exact = round(v, 3) === v || Math.abs(round(v, 3) - v) < 1e-9;
    return exact ? String(round(v, 3)) : round(v, 2).toFixed(2) + "…";
  }
  function percentText(t) {
    var v = t / FULL * 100, exact = Math.abs(round(v, 1) - v) < 1e-9;
    return (exact ? String(round(v, 1)) : round(v, 1).toFixed(1) + "…") + "%";
  }

  /* ---------- Colours ---------- */
  var COLOURS = { 1: "#e0303e", 2: "#f97316", 3: "#facc15", 4: "#22c55e", 5: "#14b8a6", 6: "#3b82f6", 8: "#a855f7", 10: "#ec4899", 12: "#a16207" };
  var ONE_COLOUR = "#60a5fa";
  function colourOf(d) { return settings.fColour ? COLOURS[d] : ONE_COLOUR; }
  function inkOn(hex) {
    var r = parseInt(hex.substr(1, 2), 16) / 255, g = parseInt(hex.substr(3, 2), 16) / 255, b = parseInt(hex.substr(5, 2), 16) / 255;
    var lin = function (c) { return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    var L = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    return L > 0.22 ? "#14213d" : "#ffffff";
  }
  function traySet() { return SETS[settings.fSet] || ALL; }

  /* ---------- State ---------- */
  // groups: rows (bars) or circles. Each is a list of pieces {id, d}, in order.
  var kind = "", wallMode = false, groups = [], selected = null, nextId = 1, lastGroup = 0, groupSel = -1;
  var V = { w: 1000, h: 600, s: 1, cols: 1 }; // board size in units, px per unit, circle columns
  function isBars() { return kind !== "circles"; }
  function cap() { return isBars() ? FULL * (Number(settings.fWholes) === 2 ? 2 : 1) : FULL; }
  function wholes() { return cap() / FULL; }
  function trackLen() { return WHOLE * wholes(); }
  function groupName(g) { return (isBars() ? "Row " : "Circle ") + (g + 1); }
  function groupNameLower(g) { return (isBars() ? "row " : "circle ") + (g + 1); }
  function total(g, except) { var t = 0; (groups[g] || []).forEach(function (p) { if (p !== except) t += size(p.d); }); return t; }
  function room(g, except) { return cap() - total(g, except); }
  function find(id) {
    for (var g = 0; g < groups.length; g++) for (var i = 0; i < groups[g].length; i++) if (groups[g][i].id === id) return { g: g, i: i, p: groups[g][i] };
    return null;
  }
  function sel() { var f = selected == null ? null : find(selected); return f ? f.p : null; }
  function where(p) { return find(p.id); }
  function allPieces() { var out = []; groups.forEach(function (gr) { out = out.concat(gr); }); return out; }
  function offsetOf(g, i) { var o = 0; for (var k = 0; k < i; k++) o += size(groups[g][k].d); return o; }
  function lastUsed() { for (var g = groups.length - 1; g >= 0; g--) if (groups[g].length) return g; return -1; }

  /* ---------- Board encoding (share links): "2.2.4_3.3.3" ---------- */
  function encodeBoard() {
    var list = groups.map(function (gr) { return gr.map(function (p) { return p.d; }).join("."); });
    while (list.length && !list[list.length - 1]) list.pop();
    return list.join("_");
  }
  function decodeBoard(s) {
    if (!/^[0-9._]*$/.test(s || "")) return null;
    return s.split("_").slice(0, 12).map(function (row) {
      return row.split(".").map(Number).filter(function (d) { return ALL.indexOf(d) >= 0; });
    });
  }
  function fromLists(lists) {
    nextId = 1;
    var c = cap();
    return lists.map(function (row) {
      var out = [], t = 0;
      row.forEach(function (d) { if (t + size(d) <= c) { out.push({ id: nextId++, d: d }); t += size(d); } });
      return out;
    });
  }

  /* ---------- Layout: the board fills the screen ---------- */
  function rowY(g) { return TM + g * PITCH; }
  function plateC(g) {
    var cols = V.cols, n = groups.length, r = Math.floor(g / cols), c = g % cols;
    var inRow = Math.min(cols, n - r * cols);
    return { x: (c + (cols - inRow) / 2) * CW + CW / 2, y: r * CH + CY };
  }
  function layout() {
    var wrap = $("board-wrap"), W = wrap.clientWidth, H = wrap.clientHeight;
    if (W < 50 || H < 50 || !kind) return false;
    var used = lastUsed() + 1;
    if (isBars()) {
      V.w = LM + trackLen() + RM;
      var rowsFit = Math.floor((H * V.w / W - TM * 2 + (PITCH - RH)) / PITCH);
      var rows = Math.max(Math.min(Math.max(rowsFit, 4), 10), used);
      PITCH = 140;
      if (rows > rowsFit) {
        // More rows than fit (a fraction wall): close the gaps between rows a little.
        PITCH = Math.max(116, Math.floor((H * V.w / W - TM * 2 + 16) / rows));
      }
      while (groups.length < rows) groups.push([]);
      while (groups.length > rows && !groups[groups.length - 1].length) groups.pop();
      V.h = TM * 2 + groups.length * PITCH - (PITCH - RH);
    } else {
      var n = Math.max(Number(settings.fPlates) || 4, used);
      while (groups.length < n) groups.push([]);
      while (groups.length > n && !groups[groups.length - 1].length) groups.pop();
      n = groups.length;
      var best = 1, bs = 0;
      for (var c = 1; c <= n; c++) {
        var r = Math.ceil(n / c), s = Math.min(W / (c * CW), H / (r * CH));
        if (s > bs + 1e-9) { bs = s; best = c; }
      }
      V.cols = best; V.w = best * CW; V.h = Math.ceil(n / best) * CH;
    }
    V.s = Math.min(W / V.w, H / V.h);
    var svg = $("board");
    svg.setAttribute("viewBox", "0 0 " + V.w + " " + V.h);
    svg.style.width = V.w * V.s + "px"; svg.style.height = V.h * V.s + "px";
    return true;
  }

  /* ---------- Drawing ---------- */
  function el(name, attrs, parent) {
    var e = document.createElementNS(SVGNS, name);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (parent) parent.appendChild(e);
    return e;
  }
  // A label made of parts: {f: [n, d]} a stacked fraction, {t: "text"}. fs = font size.
  function drawLabel(parent, parts, cx, cy, fs, ink, cls) {
    var g = el("g", { "class": cls || "lbl" }, parent);
    var widths = parts.map(function (pt) {
      if (pt.f) return Math.max(String(pt.f[0]).length, String(pt.f[1]).length) * fs * 0.6 + fs * 0.25;
      return String(pt.t).length * fs * 0.58 + (pt.gap ? fs * 0.3 : 0);
    });
    var tw = widths.reduce(function (a, b) { return a + b; }, 0) + (parts.length - 1) * fs * 0.25;
    var x = cx - tw / 2;
    parts.forEach(function (pt, i) {
      var w = widths[i], mid = x + w / 2;
      if (pt.f) {
        el("text", { x: mid, y: cy - fs * 0.12, "font-size": fs, fill: ink, "text-anchor": "middle" }, g).textContent = pt.f[0];
        el("line", { x1: x + fs * 0.1, x2: x + w - fs * 0.1, y1: cy, y2: cy, stroke: ink, "stroke-width": Math.max(2, fs * 0.08), "stroke-linecap": "round" }, g);
        el("text", { x: mid, y: cy + fs * 0.82, "font-size": fs, fill: ink, "text-anchor": "middle" }, g).textContent = pt.f[1];
      } else {
        el("text", { x: mid, y: cy + fs * 0.36, "font-size": fs * (pt.big ? 1.25 : 1), fill: ink, "text-anchor": "middle" }, g).textContent = pt.t;
      }
      x += w + fs * 0.25;
    });
    return g;
  }
  // Label parts for an amount in 120ths, in the chosen style.
  function amountParts(t, list, forTotal) {
    var mode = settings.fLabels;
    if (mode === "decimal") return [{ t: decimalText(t) }];
    if (mode === "percent") return [{ t: percentText(t) }];
    var s = simplest(t);
    if (s.d === 1) return [{ t: String(s.n), big: true }];
    if (s.n > s.d) {
      // Bigger than 1: a mixed number (1 1/4).
      return [{ t: String(Math.floor(s.n / s.d)), big: true }, { f: [s.n % s.d, s.d] }];
    }
    if (forTotal && list) {
      var c = commonForm(list, t);
      if (c.d !== s.d) return [{ f: [c.n, c.d] }, { t: "=" }, { f: [s.n, s.d] }];
    }
    return [{ f: [s.n, s.d] }];
  }
  function wedgePath(d, r) {
    var a = 2 * Math.PI / d, x = r * Math.sin(a), y = -r * Math.cos(a);
    return "M0 0L0 " + (-r) + "A" + r + " " + r + " 0 " + (a > Math.PI ? 1 : 0) + " 1 " + x.toFixed(1) + " " + y.toFixed(1) + "Z";
  }
  // A piece drawn at its own origin: bars from the top left, circle pieces from the circle middle.
  function pieceBody(p, g, forKind) {
    g.innerHTML = "";
    var bars = (forKind || kind) !== "circles", col = colourOf(p.d), ink = inkOn(col);
    if (bars) {
      var w = WHOLE / p.d;
      el("rect", { "class": "shape", x: 0, y: 0, width: w, height: RH, rx: 6, fill: col }, g);
      if (settings.fLabels !== "none") {
        var fs = Math.min(RH * 0.36, w * (settings.fLabels === "fraction" ? 0.42 : 0.2));
        if (settings.fLabels !== "fraction") fs = Math.min(RH * 0.34, w / (amountParts(size(p.d))[0].t.length * 0.72 + 0.5));
        var lg = drawLabel(g, amountParts(size(p.d)), w / 2, settings.fLabels === "fraction" && p.d > 1 ? RH / 2 - 2 : RH / 2, fs, ink);
        lg.classList.add("piece-lbl");
      }
    } else {
      if (p.d === 1) el("circle", { "class": "shape", cx: 0, cy: 0, r: CR, fill: col }, g);
      else el("path", { "class": "shape", d: wedgePath(p.d, CR), fill: col }, g);
      if (settings.fLabels !== "none") {
        var lab = el("g", { "class": "lbl-spin" }, g);
        var fs2 = p.d >= 10 ? 44 : p.d >= 6 ? 54 : 64;
        if (settings.fLabels !== "fraction") fs2 = p.d >= 8 ? 36 : p.d >= 5 ? 44 : 56;
        drawLabel(lab, amountParts(size(p.d)), 0, settings.fLabels === "fraction" && p.d > 1 ? -4 : 0, fs2, ink).classList.add("piece-lbl");
      }
    }
  }
  function labelSpot(d) {
    if (d === 1) return [0, 0];
    var mid = Math.PI / d, rl = CR * (d === 2 ? 0.5 : d <= 4 ? 0.58 : 0.66);
    return [rl * Math.sin(mid), -rl * Math.cos(mid)];
  }
  function transformFor(p, g, i, x, y) {
    if (isBars()) {
      if (x == null) { x = LM + offsetOf(g, i) / FULL * WHOLE; y = rowY(g); }
      return "translate(" + x.toFixed(1) + "px," + y.toFixed(1) + "px)";
    }
    var c = plateC(g), a = offsetOf(g, i) / FULL * 360;
    if (x != null) { c = { x: x, y: y }; }
    return "translate(" + c.x.toFixed(1) + "px," + c.y.toFixed(1) + "px) rotate(" + a.toFixed(2) + "deg)";
  }
  var els = {}, trackEls = [], drawnKind = "", drawnLook = "";
  function lookKey() { return [settings.fLabels, settings.fColour, settings.contrast, kind].join("|"); }
  function drawTracks() {
    var t = $("layer-tracks"); t.innerHTML = ""; trackEls = [];
    groups.forEach(function (gr, g) {
      var box = el("g", { "class": "group", "data-g": g }, t);
      if (isBars()) {
        var y = rowY(g);
        el("rect", { "class": "track", x: LM, y: y, width: trackLen(), height: RH, rx: 6 }, box);
        for (var k = 1; k < wholes(); k++) el("line", { "class": "whole-line", x1: LM + k * WHOLE, x2: LM + k * WHOLE, y1: y - 14, y2: y + RH + 14 }, box);
      } else {
        var c = plateC(g);
        el("circle", { "class": "track", cx: c.x, cy: c.y, r: CR }, box);
        el("circle", { "class": "plate-dot", cx: c.x, cy: c.y - CR, r: 9 }, box);
      }
      trackEls[g] = box;
    });
  }
  function drawTotals() {
    var layer = $("layer-tracks");
    layer.querySelectorAll(".total-lbl").forEach(function (e) { e.remove(); });
    if (!settings.fTotals) return;
    groups.forEach(function (gr, g) {
      if (!gr.length) return;
      var t = total(g), parts = amountParts(t, gr, true), ink = settings.contrast ? "#ffffff" : "#14213d";
      if (isBars()) drawLabel(trackEls[g], parts, LM + trackLen() + RM / 2 + 6, rowY(g) + RH / 2 - 2, 40, ink, "total-lbl");
      else { var c = plateC(g); drawLabel(trackEls[g], parts, c.x, c.y + CR + 58, 50, ink, "total-lbl"); }
    });
  }
  function draw() {
    if (!kind) return;
    var layer = $("layer-pieces"), keep = {};
    if (drawnLook !== lookKey()) { Object.keys(els).forEach(function (id) { els[id].remove(); delete els[id]; }); drawnLook = lookKey(); }
    groups.forEach(function (gr, g) {
      gr.forEach(function (p, i) {
        keep[p.id] = true;
        var e = els[p.id];
        if (!e) {
          e = el("g", { "class": "fp", tabindex: "0", role: "button", "data-id": p.id }, layer);
          pieceBody(p, e);
          e.addEventListener("pointerdown", pieceDown);
          e.addEventListener("keydown", function (ev) { if (ev.key === "Enter" && !scan.on) { ev.preventDefault(); ev.stopPropagation(); choose(find(Number(e.dataset.id))); } });
          els[p.id] = e;
          if (popIds[p.id] && !settings.calm) { e.classList.add("pop"); setTimeout(function () { e.classList.remove("pop"); }, 400); }
        }
        e.classList.toggle("selected", p.id === selected);
        e.setAttribute("aria-label", pieceWords(p.d) + ", " + groupNameLower(g) + (p.id === selected ? ", chosen" : ""));
        if (!e.classList.contains("lifted")) e.style.transform = transformFor(p, g, i);
        var spin = e.querySelector(".lbl-spin");
        if (spin) {
          var ls = labelSpot(p.d), a = offsetOf(g, i) / FULL * 360;
          spin.style.transform = "translate(" + ls[0].toFixed(1) + "px," + ls[1].toFixed(1) + "px) rotate(" + (-a).toFixed(2) + "deg)";
        }
      });
    });
    popIds = {};
    Object.keys(els).forEach(function (id) { if (!keep[id]) { els[id].remove(); delete els[id]; } });
    var sp = sel(); if (sp && els[sp.id] && layer.lastChild !== els[sp.id]) layer.appendChild(els[sp.id]);
    drawTotals(); paintDock();
  }
  var popIds = {};

  /* ---------- Undo and keeping the board ---------- */
  var history = [];
  function snapshot() { return JSON.stringify(groups); }
  function remember() { history.push(snapshot()); if (history.length > 80) history.shift(); $("btn-undo").disabled = false; }
  function keep() {
    if (!kind) return;
    try { sessionStorage.setItem(BOARD_STORE, JSON.stringify({ kind: wallMode ? "wall" : kind, groups: groups.map(function (gr) { return gr.map(function (p) { return p.d; }); }) })); } catch (e) { /* ignore */ }
  }
  function changed() { keep(); draw(); }
  $("btn-undo").addEventListener("click", function () {
    if (!history.length) return;
    groups = JSON.parse(history.pop());
    allPieces().forEach(function (p) { nextId = Math.max(nextId, p.id + 1); });
    if (selected != null && !sel()) selected = null;
    sfx.away(); say("Undone.");
    $("btn-undo").disabled = !history.length;
    if (layout()) drawTracks();
    setMode(sel() ? "actions" : "idle");
    changed();
  });

  /* ---------- What happened: say it, cheer for a whole, notice equal rows ---------- */
  function sameAs(g) {
    var t = total(g); if (!t) return -1;
    var mine = groups[g].map(function (p) { return p.d; }).sort().join(".");
    for (var k = 0; k < groups.length; k++) {
      if (k === g || !groups[k].length || total(k) !== t) continue;
      if (groups[k].map(function (p) { return p.d; }).sort().join(".") === mine) continue;
      return k;
    }
    return -1;
  }
  function flash(g, cls) {
    var e = trackEls[g]; if (!e) return;
    e.classList.remove(cls); void e.getBoundingClientRect(); e.classList.add(cls);
    setTimeout(function () { e.classList.remove(cls); }, 1800);
  }
  function burstAt(g) {
    if (settings.calm || !trackEls[g]) return;
    var r = trackEls[g].querySelector(".track").getBoundingClientRect(), wr = $("board-wrap").getBoundingClientRect();
    var b = document.createElement("div"); b.className = "burst";
    b.style.left = (r.left - wr.left + r.width / 2) + "px"; b.style.top = (r.top - wr.top + r.height / 2) + "px";
    for (var i = 0; i < 12; i++) {
      var s = document.createElement("i"), a = (i / 12) * Math.PI * 2, d = 70 + Math.random() * 80;
      s.style.setProperty("--dx", Math.cos(a) * d + "px"); s.style.setProperty("--dy", Math.sin(a) * d + "px");
      b.appendChild(s);
    }
    $("board-wrap").appendChild(b);
    setTimeout(function () { b.remove(); }, 1100);
  }
  function amountWords(g) {
    var t = total(g), s = simplest(t), c = commonForm(groups[g], t);
    if (!t) return "nothing";
    var out = fracWords(c.n, c.d);
    if (c.d !== s.d) out += ", which is " + fracWords(s.n, s.d);
    return out;
  }
  // After a change to group g: one sentence that says it, with a cheer or "same as".
  function report(g, lead) {
    var t = total(g), out = lead ? lead + " " : "";
    if (!t) { speak(out + groupName(g) + " is empty."); return; }
    out += groupName(g) + " makes " + amountWords(g) + ".";
    var same = sameAs(g);
    if (t % FULL === 0) {
      out += t === FULL ? " One whole!" : " " + numWords(t / FULL) + " wholes!";
      setTimeout(function () { sfx.win(); burstAt(g); }, 120);
      flash(g, "full");
    } else if (same >= 0) {
      out += " The same as " + groupNameLower(same) + "!";
      setTimeout(sfx.same, 120);
      flash(g, "match"); flash(same, "match");
    }
    speak(out);
  }

  /* ---------- Adding, moving, splitting, joining ---------- */
  function groupFor(d, prefer) {
    var order = [];
    if (prefer != null && prefer >= 0) order.push(prefer);
    for (var g = 0; g < groups.length; g++) if (order.indexOf(g) < 0) order.push(g);
    for (var k = 0; k < order.length; k++) if (room(order[k]) >= size(d)) return order[k];
    return -1;
  }
  function noRoomText(g, d) {
    var r = room(g);
    if (!r) return groupName(g) + " is full.";
    var s = simplest(r);
    return "No room for " + pieceWords(d) + " in " + groupNameLower(g) + ". There is " + fracWords(s.n, s.d) + " left.";
  }
  function addPiece(d, g, i) {
    if (g == null) {
      var cur = sel() ? where(sel()).g : lastGroup;
      g = groupFor(d, cur);
      if (g < 0) { sfx.bump(); speak(isBars() ? "There is no room for " + pieceWords(d) + " in any row." : "There is no room for " + pieceWords(d) + " in any circle."); return null; }
    } else if (room(g) < size(d)) { sfx.bump(); speak(noRoomText(g, d)); return null; }
    remember();
    var p = { id: nextId++, d: d };
    if (i == null || i > groups[g].length) i = groups[g].length;
    groups[g].splice(i, 0, p);
    popIds[p.id] = true; lastGroup = g;
    sfx.plop(d);
    selected = p.id;
    setMode("actions");
    changed();
    report(g, pieceWords(d) + ".");
    return p;
  }
  function movePiece(p, g, i, quiet) {
    var f = where(p); if (!f) return false;
    if (g !== f.g && room(g) < size(p.d)) { sfx.bump(); speak(noRoomText(g, p.d)); return false; }
    remember();
    groups[f.g].splice(f.i, 1);
    if (i == null || i > groups[g].length) i = groups[g].length;
    groups[g].splice(i, 0, p);
    lastGroup = g;
    changed();
    if (!quiet) { sfx.plop(p.d); report(g); if (g !== f.g && groups[f.g].length) { /* the old row changed too: said by Tell me */ } }
    return true;
  }
  function canSplit(p, k) { return ALL.indexOf(p.d * k) >= 0; }
  function split(p, k) {
    var f = where(p); if (!f || !canSplit(p, k)) { sfx.bump(); return; }
    remember();
    var made = [];
    for (var n = 0; n < k; n++) made.push({ id: nextId++, d: p.d * k });
    groups[f.g].splice.apply(groups[f.g], [f.i, 1].concat(made));
    made.forEach(function (q) { popIds[q.id] = true; });
    selected = made[0].id;
    sfx.split(); changed();
    var c = commonForm(made, size(p.d));
    speak(pieceWords(p.d) + " is the same as " + fracWords(c.n, c.d) + ".");
  }
  // Join: this piece and the same-size pieces next to it become one bigger piece
  // (2 quarters make a half, 3 sixths make a half, 4 quarters make a whole).
  function joinPlan(p) {
    var f = where(p); if (!f) return null;
    var row = groups[f.g];
    for (var k = 2; k <= p.d; k++) {
      if (p.d % k || ALL.indexOf(p.d / k) < 0) continue;
      for (var start = f.i; start > f.i - k; start--) {
        if (start < 0 || start + k > row.length) continue;
        var ok = true;
        for (var j = start; j < start + k; j++) if (row[j].d !== p.d) { ok = false; break; }
        if (ok) return { g: f.g, start: start, k: k, d: p.d / k };
      }
    }
    return null;
  }
  function join(p) {
    var plan = joinPlan(p);
    if (!plan) { sfx.bump(); speak("Put pieces of the same size next to it to join them."); return; }
    remember();
    var q = { id: nextId++, d: plan.d };
    groups[plan.g].splice(plan.start, plan.k, q);
    popIds[q.id] = true; selected = q.id;
    sfx.join(); changed();
    speak(fracWords(plan.k, p.d) + " make " + pieceWords(plan.d) + ".");
  }
  function removePiece(p) {
    var f = where(p); if (!f) return;
    remember(); groups[f.g].splice(f.i, 1);
    if (selected === p.id) selected = null;
    sfx.away(); changed();
    speak(pieceWords(p.d) + " taken away.");
  }

  /* ---------- Modes: picker, idle, group (pick a piece in a row), actions, move ---------- */
  var mode = "picker";
  function setMode(m) {
    var was = mode; mode = m;
    if (m !== "move") hideMark();
    $("board").classList.toggle("moving", m === "move");
    paintDock();
    if (was !== m) resetScan();
  }
  function select(p, quiet) {
    selected = p ? p.id : null;
    if (p && !quiet) { sfx.pick(); say(pieceWords(p.d) + " chosen, " + groupNameLower(where(p).g) + "."); }
    if (p) lastGroup = where(p).g;
    setMode(p ? "actions" : "idle");
    draw();
  }
  function choose(f) {
    if (!f || !f.p) return;
    if (mode === "move" && f.p.id !== selected) return;
    audio(); select(f.p);
  }
  function paintDock() {
    if (mode === "picker") return;
    var p = sel();
    if ((mode === "actions" || mode === "move") && !p) mode = "idle";
    $("dock-idle").hidden = mode !== "idle";
    $("dock-group").hidden = mode !== "group";
    $("dock-actions").hidden = mode !== "actions";
    $("dock-move").hidden = mode !== "move";
    if (p) {
      document.querySelector('#dock-actions [data-do="split2"]').hidden = !canSplit(p, 2);
      document.querySelector('#dock-actions [data-do="split3"]').hidden = !canSplit(p, 3);
      document.querySelector('#dock-actions [data-do="join"]').hidden = !joinPlan(p);
      document.querySelector('#dock-actions [data-do="copy"]').disabled = false;
    }
    var labels = isBars() ? { up: "Row up", down: "Row down", left: "Left", right: "Right" }
      : { up: "Circle before", down: "Next circle", left: "Go back", right: "Go on" };
    document.querySelectorAll("#dock-move [data-dir]").forEach(function (b) { if (labels[b.dataset.dir]) b.querySelector("span").textContent = labels[b.dataset.dir]; });
    $("dock-hint").textContent = allPieces().length ? "Take a fraction from the tray, or tap a piece on the board." : "Take a fraction from the tray. Tap it, or drag it onto " + (isBars() ? "a row." : "a circle.");
    $("move-hint").textContent = (Number(settings.dwell) ? "Or look at the " : "Or tap the ") + (isBars() ? "row where it should go." : "circle where it should go.");
    if (mode === "group") $("group-hint").textContent = "Pick a piece in " + groupNameLower(groupSel) + ".";
  }
  function doAction(what) {
    var p = sel(); if (!p) { setMode("idle"); return; }
    if (what === "move") { setMode("move"); speak("Move"); draw(); return; }
    if (what === "done") { select(null); return; }
    if (what === "delete") { removePiece(p); setMode("idle"); draw(); return; }
    if (what === "copy") {
      var f = where(p), g = room(f.g) >= size(p.d) ? f.g : groupFor(p.d, f.g);
      if (g < 0) { sfx.bump(); speak("There is no room for another " + pieceWords(p.d).replace(/^one /, "") + "."); return; }
      remember();
      var q = { id: nextId++, d: p.d };
      groups[g].splice(g === f.g ? f.i + 1 : groups[g].length, 0, q);
      popIds[q.id] = true; selected = q.id; lastGroup = g;
      sfx.plop(q.d); changed(); report(g, "Copied.");
      return;
    }
    if (what === "split2") { split(p, 2); return; }
    if (what === "split3") { split(p, 3); return; }
    if (what === "join") { join(p); return; }
  }
  document.querySelectorAll("#dock-actions [data-do]").forEach(function (b) {
    b.addEventListener("click", function () { audio(); doAction(b.dataset.do); });
  });
  $("btn-group-back").addEventListener("click", function () { groupSel = -1; setMode("idle"); draw(); });
  $("btn-tell").addEventListener("click", function () { audio(); speak(describe()); });
  function describe() {
    var parts = [];
    groups.forEach(function (gr, g) {
      if (!gr.length) return;
      var names = gr.map(function (p) { return pieceWords(p.d); });
      parts.push(groupName(g) + ": " + (names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names[names.length - 1] : names[0]) + ". That makes " + amountWords(g) + ".");
    });
    return parts.length ? parts.join(" ") : (isBars() ? "The rows are empty." : "The circles are empty.");
  }

  /* ---------- Moving with the dock, arrows or keys ---------- */
  function step(dir) {
    var p = sel(); if (!p) return;
    var f = where(p);
    if (dir === "left" || dir === "right") {
      var j = f.i + (dir === "left" ? -1 : 1);
      if (j < 0 || j >= groups[f.g].length) { sfx.bump(); say(isBars() ? (dir === "left" ? "Start of the row." : "End of the row.") : "End of the circle."); return; }
      movePiece(p, f.g, j, true); sfx.step();
      say(isBars() ? (dir === "left" ? "Left" : "Right") : (dir === "left" ? "Back" : "On"));
      return;
    }
    var dg = dir === "up" ? -1 : 1;
    for (var g = f.g + dg; g >= 0 && g < groups.length; g += dg) {
      if (room(g) >= size(p.d)) {
        movePiece(p, g, Math.min(f.i, groups[g].length), true); sfx.step();
        report(g);
        return;
      }
    }
    sfx.bump(); say(isBars() ? (dir === "up" ? "No room in the rows above." : "No room in the rows below.") : "No room in another circle.");
  }
  document.querySelectorAll("#dock-move [data-dir]").forEach(function (b) {
    b.addEventListener("click", function () {
      audio();
      if (b.dataset.dir === "done") { setMode(sel() ? "actions" : "idle"); draw(); return; }
      step(b.dataset.dir);
    });
  });

  /* ---------- Where on the board: a row or circle, and a place in it ---------- */
  function boardPoint(e) {
    var r = $("board").getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * V.w, y: (e.clientY - r.top) / r.height * V.h };
  }
  // Which group and where in it, for a point. except: a piece being moved (not counted).
  function targetAt(pt, except) {
    var g = -1, pos = 0;
    if (isBars()) {
      g = Math.floor((pt.y - TM + (PITCH - RH) / 2) / PITCH);
      if (pt.y < -40 || pt.y > V.h + 40 || pt.x < -60 || pt.x > V.w + 60) return null;
      g = Math.max(0, Math.min(groups.length - 1, g));
      pos = (pt.x - LM) / WHOLE * FULL;
    } else {
      var bd = 1e18;
      groups.forEach(function (gr, k) { var c = plateC(k), d = (pt.x - c.x) * (pt.x - c.x) + (pt.y - c.y) * (pt.y - c.y); if (d < bd) { bd = d; g = k; } });
      if (g < 0 || bd > (CR * 1.45) * (CR * 1.45)) return null;
      var c0 = plateC(g), ang = Math.atan2(pt.x - c0.x, -(pt.y - c0.y));
      if (ang < 0) ang += 2 * Math.PI;
      pos = ang / (2 * Math.PI) * FULL;
    }
    // The place: before the first piece whose middle is past the point.
    var list = groups[g].filter(function (q) { return q !== except; }), o = 0, i = list.length;
    for (var k = 0; k < list.length; k++) { if (o + size(list[k].d) / 2 > pos) { i = k; break; } o += size(list[k].d); }
    return { g: g, i: i, o: i < list.length ? o : o };
  }
  // A mark where a piece would go.
  var markEl = null;
  function showMark(t, ok) {
    var layer = $("layer-mark"); layer.innerHTML = ""; markEl = null;
    if (!t) return;
    var cls = "mark" + (ok ? "" : " no");
    if (isBars()) {
      var x = LM + t.o / FULL * WHOLE, y = rowY(t.g);
      markEl = el("g", { "class": cls }, layer);
      el("rect", { "class": "mark-row", x: LM - 10, y: y - 10, width: trackLen() + 20, height: RH + 20, rx: 10 }, markEl);
      el("line", { "class": "mark-line", x1: x, x2: x, y1: y - 18, y2: y + RH + 18 }, markEl);
    } else {
      var c = plateC(t.g), a = t.o / FULL * 2 * Math.PI;
      markEl = el("g", { "class": cls }, layer);
      el("circle", { "class": "mark-row", cx: c.x, cy: c.y, r: CR + 14 }, markEl);
      el("line", { "class": "mark-line", x1: c.x, y1: c.y, x2: c.x + (CR + 24) * Math.sin(a), y2: c.y - (CR + 24) * Math.cos(a) }, markEl);
    }
  }
  var gaze = { key: "", start: 0, raf: 0, bar: null, used: "" };
  function hideMark() { $("layer-mark").innerHTML = ""; markEl = null; cancelAnimationFrame(gaze.raf); gaze.key = ""; removeBar(); }
  function removeBar() { if (gaze.bar) { gaze.bar.remove(); gaze.bar = null; } }
  function fitsAt(p, t) { return t && (t.g === where(p).g || room(t.g) >= size(p.d)); }
  function moveToTarget(p, t) {
    if (!t) return false;
    var f = where(p);
    if (t.g === f.g) {
      var j = t.i; // index counted without the piece
      if (j === f.i) { sfx.plop(p.d); return true; }
      return movePiece(p, t.g, j);
    }
    return movePiece(p, t.g, t.i);
  }
  $("board").addEventListener("pointermove", function (e) {
    if (mode !== "move" || drag || e.pointerType === "touch") return;
    var p = sel(); if (!p) return;
    var t = targetAt(boardPoint(e), p);
    if (!t) { hideMark(); return; }
    showMark(t, fitsAt(p, t));
    if (!dwellMs()) return;
    var key = t.g + ":" + t.i;
    if (key === gaze.key) return;
    cancelAnimationFrame(gaze.raf); removeBar();
    gaze.key = key; gaze.start = performance.now();
    if (key === gaze.used) return;
    gaze.bar = floatingBar(e.clientX - 40, e.clientY + 26, 80);
    (function frame() {
      var f = (performance.now() - gaze.start) / dwellMs();
      if (!gaze.bar) return;
      gaze.bar.firstChild.style.transform = "scaleX(" + Math.min(1, f) + ")";
      if (f >= 1) { gaze.used = key; var q = sel(); hideMark(); if (q && mode === "move") { moveToTarget(q, t); setMode(sel() ? "actions" : "idle"); draw(); } return; }
      gaze.raf = requestAnimationFrame(frame);
    })();
  });
  $("board").addEventListener("pointerleave", function () { if (mode === "move") hideMark(); });
  $("board").addEventListener("click", function (e) {
    if (e.target.closest && e.target.closest(".fp")) return;
    if (Date.now() - dragEndedAt < 400) return;
    if (mode === "move") {
      var p = sel(); if (!p || e.detail === 0) return;
      var t = targetAt(boardPoint(e), p);
      hideMark();
      if (t) moveToTarget(p, t);
      setMode(sel() ? "actions" : "idle"); draw();
      return;
    }
    if (scan.on && !e.detail) return;
    if (sel()) select(null, true);
  });

  /* ---------- Touch and mouse: drag pieces, and drag from the tray ---------- */
  var drag = null, dragEndedAt = 0, trayDragAt = 0;
  function overTray(e) {
    var r = $("tray").getBoundingClientRect();
    return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  }
  function pieceDown(e) {
    if (drag || (e.pointerType === "mouse" && e.button !== 0)) return;
    var g = e.currentTarget, f = find(Number(g.dataset.id)); if (!f) return;
    if (mode === "move" && f.p.id !== selected) return;
    var pt = boardPoint(e);
    var org = isBars() ? { x: LM + offsetOf(f.g, f.i) / FULL * WHOLE, y: rowY(f.g) } : plateC(f.g);
    drag = { kind: "piece", p: f.p, g: g, id: e.pointerId, sx: e.clientX, sy: e.clientY, dx: pt.x - org.x, dy: pt.y - org.y, moved: false };
    try { g.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
    e.preventDefault();
    audio();
  }
  function trayDown(e) {
    if (drag || (e.pointerType === "mouse" && e.button !== 0)) return;
    var b = e.currentTarget;
    drag = { kind: "tray", d: Number(b.dataset.d), src: b, id: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false, fl: null };
    try { b.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
    audio();
  }
  function floatPiece(d) {
    // A piece at board size that follows the finger (from the tray).
    var svg = document.createElementNS(SVGNS, "svg"), p = { id: 0, d: d }, g = el("g", {}, svg);
    svg.setAttribute("class", "float-piece"); svg.setAttribute("aria-hidden", "true");
    pieceBody(p, g);
    var w, h;
    if (isBars()) { w = WHOLE / d; h = RH; svg.setAttribute("viewBox", "-8 -8 " + (w + 16) + " " + (h + 16)); }
    else { w = h = CR * 2; svg.setAttribute("viewBox", (-CR - 8) + " " + (-CR - 8) + " " + (w + 16) + " " + (h + 16)); }
    svg.style.width = (w + 16) * V.s + "px"; svg.style.height = (h + 16) * V.s + "px";
    document.body.appendChild(svg);
    return svg;
  }
  function placeFloat(e) {
    var fl = drag.fl, w = parseFloat(fl.style.width), h = parseFloat(fl.style.height);
    if (isBars()) { fl.style.left = (e.clientX - w / 2) + "px"; fl.style.top = (e.clientY - h / 2) + "px"; }
    else { fl.style.left = (e.clientX - w / 2) + "px"; fl.style.top = (e.clientY - h / 2) + "px"; }
  }
  document.addEventListener("pointermove", function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved) {
      if (Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) < 10) return;
      drag.moved = true; stopDwell();
      if (drag.kind === "piece") { drag.g.classList.add("lifted"); $("layer-pieces").appendChild(drag.g); }
      else { drag.fl = floatPiece(drag.d); }
    }
    var pt = boardPoint(e);
    if (drag.kind === "piece") {
      var x = pt.x - drag.dx, y = pt.y - drag.dy;
      if (isBars()) drag.g.style.transform = "translate(" + x + "px," + y + "px)";
      else { var f = where(drag.p); drag.g.style.transform = "translate(" + x + "px," + y + "px) rotate(" + (offsetOf(f.g, f.i) / FULL * 360) + "deg)"; }
      var t = overTray(e) ? null : targetAt(isBars() ? { x: x + WHOLE / drag.p.d / 2, y: y + RH / 2 } : pt, drag.p);
      showMark(t, fitsAt(drag.p, t));
      drag.g.classList.toggle("to-tray", overTray(e));
    } else {
      placeFloat(e);
      var tt = targetAt(pt, null);
      showMark(tt, tt && room(tt.g) >= size(drag.d));
    }
  });
  function endDrag(e, cancelled) {
    if (!drag || e.pointerId !== drag.id) return;
    var d = drag; drag = null;
    hideMark();
    if (d.kind === "tray") {
      if (d.fl) d.fl.remove();
      if (!d.moved || cancelled) return; // a tap: the click adds it
      trayDragAt = Date.now();
      var t = targetAt(boardPoint(e), null);
      if (t) addPiece(d.d, t.g, t.i); else { sfx.bump(); }
      return;
    }
    if (!d.moved) { if (!cancelled) choose(find(d.p.id)); return; }
    dragEndedAt = Date.now();
    d.g.classList.remove("lifted", "to-tray");
    if (cancelled) { draw(); return; }
    if (overTray(e)) { removePiece(d.p); setMode("idle"); draw(); return; }
    var pt = boardPoint(e), x = pt.x - d.dx, y = pt.y - d.dy;
    var tg = targetAt(isBars() ? { x: x + WHOLE / d.p.d / 2, y: y + RH / 2 } : pt, d.p);
    selected = d.p.id;
    if (!tg || !moveToTarget(d.p, tg)) { if (!tg) sfx.bump(); draw(); }
    if (mode !== "actions") setMode("actions");
    draw();
  }
  document.addEventListener("pointerup", function (e) { endDrag(e, false); });
  document.addEventListener("pointercancel", function (e) { endDrag(e, true); });

  /* ---------- The tray ---------- */
  function miniIcon(d) {
    var col = colourOf(d);
    if (isBars()) return '<span class="mini-bar" style="width:' + (72 / d).toFixed(1) + 'px;background:' + col + '"></span>';
    var path = d === 1 ? '<circle cx="0" cy="0" r="15" fill="' + col + '"/>' : '<path d="' + wedgePath(d, 15) + '" fill="' + col + '"/>';
    return '<svg class="mini-pie" viewBox="-17 -17 34 34" aria-hidden="true"><circle cx="0" cy="0" r="15" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-width="1.5"/>' + path + '</svg>';
  }
  function trayLabel(d) {
    if (settings.fLabels === "decimal") return decimalText(size(d));
    if (settings.fLabels === "percent") return percentText(size(d));
    return d === 1 ? "1 whole" : '<span class="sf"><span>1</span><span>' + d + "</span></span>";
  }
  function buildTray() {
    var tray = $("tray"); tray.innerHTML = "";
    traySet().forEach(function (d) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "tray-btn"; b.dataset.d = d;
      b.setAttribute("aria-label", pieceWords(d));
      b.innerHTML = miniIcon(d) + '<span class="tray-name" aria-hidden="true">' + trayLabel(d) + "</span>";
      b.addEventListener("pointerdown", trayDown);
      b.addEventListener("click", function () {
        if (Date.now() - trayDragAt < 150) return; // the click that ends a drag
        audio(); addPiece(d);
      });
      tray.appendChild(b);
    });
  }

  /* ---------- Clear, picker ---------- */
  var clearTimer = null;
  $("btn-clear").addEventListener("click", function () {
    if (!kind) return;
    if (allPieces().length && !clearTimer) {
      $("clear-label").textContent = "Press again to start over";
      $("btn-clear").classList.add("btn-go");
      clearTimer = setTimeout(resetClear, 3000);
      return;
    }
    resetClear();
    openKind(wallMode ? "wall" : kind, null, true);
    sfx.away(); speak("Start over.");
  });
  function resetClear() { clearTimeout(clearTimer); clearTimer = null; $("clear-label").textContent = "Start over"; $("btn-clear").classList.remove("btn-go"); }
  $("btn-kinds").addEventListener("click", showPicker);
  function setUrl(params) {
    try {
      var q = new URLSearchParams(location.search);
      q.delete("kind"); q.delete("b");
      Object.keys(params).forEach(function (k) { q.set(k, params[k]); });
      var s = q.toString();
      window.history.replaceState(null, "", location.pathname + (s ? "?" + s : ""));
    } catch (e) { /* ignore */ }
  }
  var stage = $("stage");
  function showPicker() {
    kind = ""; groups = []; selected = null; history = []; groupSel = -1;
    Object.keys(els).forEach(function (id) { els[id].remove(); delete els[id]; });
    $("picker").hidden = false; ["tray", "board-wrap", "dock"].forEach(function (id) { $(id).hidden = true; });
    ["btn-kinds", "btn-undo", "btn-clear"].forEach(function (id) { $(id).hidden = true; });
    stage.classList.add("picking");
    $("title").textContent = "Fractions mat"; document.title = "Fractions mat - Math Playground";
    setUrl({});
    try { sessionStorage.removeItem(BOARD_STORE); } catch (e) { /* ignore */ }
    mode = ""; setMode("picker");
  }
  document.querySelectorAll("#kinds [data-kind]").forEach(function (b) {
    b.addEventListener("click", function () { audio(); sfx.pick(); speak(b.querySelector(".mat-name").textContent); openKind(b.dataset.kind, null, true); });
  });
  // The fraction wall: a row for each size in the tray.
  function wallLists() { return traySet().map(function (d) { var r = []; for (var i = 0; i < d; i++) r.push(d); return r; }); }
  var TITLES = { bars: "Fraction bars", circles: "Fraction circles", wall: "Fraction wall" };
  function openKind(k, lists, fresh) {
    var wall = k === "wall";
    kind = wall ? "bars" : k; wallMode = wall;
    selected = null; history = []; $("btn-undo").disabled = true; resetClear(); groupSel = -1; lastGroup = 0;
    Object.keys(els).forEach(function (id) { els[id].remove(); delete els[id]; });
    if (!lists && wall && fresh) lists = wallLists();
    groups = fromLists(lists || []);
    $("picker").hidden = true; ["tray", "board-wrap", "dock"].forEach(function (id) { $(id).hidden = false; });
    ["btn-kinds", "btn-undo", "btn-clear"].forEach(function (id) { $(id).hidden = false; });
    stage.classList.remove("picking");
    root.dataset.kind = kind;
    $("title").textContent = TITLES[k];
    document.title = TITLES[k] + " - Fractions mat";
    setUrl({ kind: k });
    buildTray();
    drawnLook = "";
    if (layout()) drawTracks();
    mode = "";
    setMode("idle"); changed();
  }

  /* ---------- Fit the board to the screen ---------- */
  function fit() {
    stage.classList.toggle("portrait", window.innerWidth < window.innerHeight * 1.05);
    if (!kind || drag) return;
    var before = groups.length + ":" + V.cols;
    if (layout()) {
      if (before !== groups.length + ":" + V.cols || !trackEls.length) drawTracks();
      draw();
    }
  }
  if (window.ResizeObserver) new ResizeObserver(function () { fit(); }).observe($("board-wrap"));
  window.addEventListener("resize", fit);

  /* ---------- Switch scanning ----------
     The light steps through what can be picked now: the mats; the tray, then each row or circle
     with pieces in it (a press there steps through its pieces), then Tell me; the actions for
     the chosen piece; the Move arrows. A press picks the lit one. After a pick that stays on the
     same screen (Copy, an arrow) the light stays put, so another press does it again. */
  var scan = { on: false, timer: null, items: [], i: -1, laps: 0 };
  function autoScan() { return settings.autoLight || faceOn; }
  function twoSwitch() { return settings.switches === "two"; }
  function visible(e) { return e && !e.hidden && !e.disabled && (e instanceof SVGElement || e.offsetParent !== null); }
  function btnItem(b) { return { el: b, name: function () { return b.classList.contains("mat-tile") ? b.querySelector(".mat-name").textContent : (b.getAttribute("aria-label") || b.textContent.trim()); }, press: function () { b.click(); } }; }
  function pieceItem(p) { return { el: els[p.id], name: function () { return pieceWords(p.d); }, press: function () { choose(find(p.id)); } }; }
  function scanList() {
    var list = [];
    if (openPanel) return list;
    if (mode === "picker") list = Array.prototype.slice.call($("kinds").querySelectorAll("button")).filter(visible).map(btnItem);
    else if (mode === "idle") {
      list = Array.prototype.slice.call($("tray").querySelectorAll("button")).map(btnItem);
      groups.forEach(function (gr, g) {
        if (!gr.length) return;
        if (gr.length === 1) { list.push(pieceItem(gr[0])); return; }
        list.push({ el: trackEls[g], name: function () { return groupName(g); }, press: function () { groupSel = g; setMode("group"); draw(); } });
      });
      list.push(btnItem($("btn-tell")));
    } else if (mode === "group") {
      list = (groups[groupSel] || []).map(pieceItem);
      list.push(btnItem($("btn-group-back")));
    } else if (mode === "actions") list = Array.prototype.slice.call(document.querySelectorAll("#dock-actions [data-do]")).filter(visible).map(btnItem);
    else if (mode === "move") list = Array.prototype.slice.call(document.querySelectorAll("#dock-move [data-dir]")).map(btnItem);
    return list.filter(function (it) { return it.el && (it.el.classList.contains("group") || visible(it.el)); });
  }
  function paintScanLight(i) {
    document.querySelectorAll(".is-scan").forEach(function (e) { e.classList.remove("is-scan"); });
    scan.i = i;
    var it = scan.items[i];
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
    var it = scan.items[scan.i];
    if (!it || !it.el || (!it.el.classList.contains("group") && !visible(it.el))) { startLight(true); return; }
    var before = mode, idx = scan.i;
    scan.laps = 0;
    it.press();
    if (mode === before && (before === "actions" || before === "move")) {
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
    var onButton = e.target && e.target.closest && e.target.closest("button, a, select, input, .fp");
    if (e.key === " " || e.key === "Enter") {
      if (onButton && keyNav && e.isTrusted && !scan.on) return;
      e.preventDefault();
      if (e.repeat) return;
      audio();
      if (twoSwitch() && e.key === " ") scanStep(); else scanSelect();
      return;
    }
    var p = sel();
    if (!p || !kind) return;
    var k = e.key;
    if (k.indexOf("Arrow") === 0) { e.preventDefault(); step(k.replace("Arrow", "").toLowerCase()); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var map = { c: "copy", s: "split2", j: "join", m: "move" };
    if (map[k.toLowerCase()]) { e.preventDefault(); doAction(map[k.toLowerCase()]); return; }
    if (k === "Delete" || k === "Backspace") { e.preventDefault(); doAction("delete"); return; }
    if (k === "Escape") { e.preventDefault(); if (mode === "move") { setMode("actions"); draw(); } else select(null, true); }
  });
  $("app").addEventListener("click", function (e) {
    if (!scan.on || drag) return;
    if (e.target.closest && e.target.closest("button, a, .frac-board, .overlay")) return;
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
    var e = t.closest("button, a.btn, .fp");
    if (!e || e.disabled || e.closest(".overlay") || !e.closest("#app")) return null;
    if (e.classList.contains("fp") && (mode === "move" || Number(e.dataset.id) === selected)) return null;
    return e;
  }
  function stopDwell() { cancelAnimationFrame(dwell.raf); if (dwell.bar) dwell.bar.remove(); dwell.el = null; dwell.bar = null; }
  function dwellFrame() {
    if (!dwell.el) return;
    var f = (performance.now() - dwell.start) / dwellMs();
    dwell.bar.firstChild.style.transform = "scaleX(" + Math.min(1, f) + ")";
    if (f >= 1) {
      var e = dwell.el; stopDwell(); dwell.used = e; audio();
      if (e.classList.contains("fp")) choose(find(Number(e.dataset.id))); else e.click();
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
    if (kind) { buildTray(); if (layout()) drawTracks(); draw(); }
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
  bindSelect("set-fset", "fSet");
  bindSelect("set-flabels", "fLabels");
  bindToggle("set-ftotals", "fTotals");
  bindToggle("set-fcolour", "fColour");
  bindSelect("set-fwholes", "fWholes", true, function () {
    // Fewer wholes in a row: pieces that no longer fit go to the next row with room, or away.
    if (!kind || !isBars()) return;
    var c = cap(), spill = [];
    groups.forEach(function (gr) { var t = 0; for (var i = 0; i < gr.length; i++) { t += size(gr[i].d); if (t > c) { spill = spill.concat(gr.splice(i)); break; } } });
    spill.forEach(function (p) { var g = groupFor(p.d, null); if (g < 0) { groups.push([]); g = groups.length - 1; } groups[g].push(p); });
    if (spill.length) history = [];
  });
  bindSelect("set-fplates", "fPlates", true);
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
    if (kind) { q.set("kind", wallMode ? "wall" : kind); var b = encodeBoard(); if (b) q.set("b", b); }
    if (settings.fSet !== "all") q.set("set", settings.fSet);
    if (settings.fLabels !== "fraction") q.set("labels", settings.fLabels);
    if (!settings.fTotals) q.set("totals", "0");
    if (!settings.fColour) q.set("colour", "0");
    if (Number(settings.fWholes) === 2) q.set("wholes", "2");
    if (Number(settings.fPlates) !== 4) q.set("plates", settings.fPlates);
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
    stage.classList.toggle("portrait", window.innerWidth < window.innerHeight * 1.05);
    if (linkKind) { openKind(linkKind, linkBoard, true); return; }
    var savedState = null;
    try { savedState = JSON.parse(sessionStorage.getItem(BOARD_STORE) || "null"); } catch (e) { savedState = null; }
    if (savedState && TITLES[savedState.kind]) { openKind(savedState.kind, savedState.groups, false); return; }
    showPicker();
  })();

  window.__fr = {
    settings: settings,
    get groups() { return groups; }, get mode() { return mode; }, get kind() { return kind; }, get selected() { return sel(); },
    open: function (k, lists) { openKind(k, lists || null, true); }, picker: showPicker,
    add: addPiece, act: doAction, step: step, move: movePiece, describe: describe, encode: encodeBoard,
    select: function (g, i) { select(groups[g][i]); }, total: total, words: fracWords,
    press: function () { scanSelect(); }, next: function () { scanStep(); },
    scan: function () { return { on: scan.on, i: scan.i, items: scan.items.map(function (it) { return it.name(); }) }; }
  };
})();
