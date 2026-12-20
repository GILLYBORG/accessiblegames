/* Math Playground: Counting bricks. Building bricks (1 to 10 studs long) seen from the side, for
   counting, adding and making 10. Our own drawing of a plain toy brick: no brand, no logo.
   - The board is a grid: columns of studs, rows (layers) going up. A brick takes w columns of one row.
   - "Bricks fall down" (on by default): a brick always rests on the floor or on another brick, so
     bricks stack into towers. Off: bricks stay where they are put.
   - Each row shows how many studs it has, as a number ("10") or a number sentence ("6 + 4 = 10").
   - Count with me: lights the studs one at a time (or brick by brick, counting on, or by 2s, 5s,
     10s) and says each number. On a chosen brick it counts only that brick.
   - Touch and mouse: tap a tray brick to add it (next to the last brick, or on top: a setting), or
     drag it onto the board. Drag bricks around; drag one back to the tray to put it away.
   - Switch: "pick, then do". The light scans the tray, then each row with bricks (a press there
     steps through its bricks), then Count with me and Tell me. A chosen brick gets the action dock:
     Move, Copy, Count it, Break into ones, Join, Take away, Done. Move: Left, Right (Up, Down).
   - Eye gaze: look at a brick or button to press it (dwell, a teacher setting); in Move, look at
     the spot where the brick should go.
   - Keyboard: Tab to a brick, Enter chooses, arrows move, C copy, N count, B break, J join,
     Delete, Esc.
   The board is kept for this tab only (sessionStorage), settings on this device (shared with
   the other mats). Test hook: window.__br */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var root = document.documentElement;
  var STORE = "math-playground-settings", BOARD_STORE = "math-playground-bricks";
  var SVGNS = "http://www.w3.org/2000/svg";
  var SETS = {
    all: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], five: [1, 2, 3, 4, 5], ten: [1, 2, 3, 4, 5, 6, 8, 10],
    doubles: [1, 2, 4, 8], fives: [1, 2, 5, 10], ones: [1]
  };
  var MAXW = 10;                        // the longest brick (Join stops here)
  // Board units (SVG): a stud column is U wide, a brick H tall, the studs on top STUD tall.
  var U = 60, H = 72, STUD = 13, LM = 14, TM = 22, BASE = 26;
  var MIN_ROWS = 8, MAX_ROWS = 14;
  var B36 = "0123456789abcdefghijklmnopqrstuvwxyz"; // link codes: one character each for x, y, length, colour

  /* ---------- Settings (shared with the other mats) ---------- */
  var settings = {
    switches: "one", autoLight: false, scanSeconds: 2, sayChoices: true, dwell: 0,
    voice: true, sounds: true, volume: 80, contrast: false, calm: false,
    bPlay: "studs", bFreeFall: false, bSet: "all", bCols: 10, bGravity: true, bNew: "next", bColour: "size", bNums: true,
    bTotals: "sentence", bAll: true, bCount: "one", bSpeed: 1
  };
  try { var saved = JSON.parse(localStorage.getItem(STORE) || "null"); if (saved && typeof saved === "object") Object.assign(settings, saved); } catch (e) { /* ignore */ }
  var visit = {}, linkBoard = null, linkPlay = "";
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
    pick("set", "bSet", Object.keys(SETS));
    pick("cols", "bCols", ["10", "20"], true);
    pick("new", "bNew", ["next", "top"]);
    pick("colour", "bColour", ["size", "mix", "one"]);
    pick("totals", "bTotals", ["sentence", "total", "none"]);
    pick("count", "bCount", ["one", "brick", "two", "five", "ten"]);
    pick("cspeed", "bSpeed", ["0.7", "1", "1.5", "2.5"], true);
    flag("fall", "bGravity"); flag("ffall", "bFreeFall"); flag("nums", "bNums"); flag("all", "bAll");
    flag("light", "autoLight"); flag("say", "sayChoices"); flag("voice", "voice"); flag("hc", "contrast"); flag("calm", "calm");
    if (q.get("scan") === "1") visit.autoLight = true;
    if (q.has("b")) linkBoard = decodeBoard(q.get("b"));
    if (["studs", "free"].indexOf(q.get("play")) >= 0) linkPlay = visit.bPlay = q.get("play");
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
  // Two kinds of play: "studs" (count the studs, make 10) and "free" (free play: build anything,
  // count and add whole bricks). Free play has its own "fall down" setting (off by default).
  function isFree() { return settings.bPlay === "free"; }
  function fallKey() { return isFree() ? "bFreeFall" : "bGravity"; }
  function gravity() { return !!settings[fallKey()]; }
  function bricksWord(n) { return n + (n === 1 ? " brick" : " bricks"); }
  function COLS() { return Number(settings.bCols) === 10 ? 10 : 20; }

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
    // A plastic "click" when bricks snap. Longer bricks click lower.
    snap: function (w) { var f = 900 - 45 * (w || 1); tone(f, 0, 0.05, "square", 0.08, f * 0.7); tone(f * 0.5, 0.03, 0.09, "triangle", 0.2, f * 0.35); },
    tick: function () { tone(880, 0, 0.06, "sine", 0.1); },
    step: function () { tone(520, 0, 0.08, "triangle", 0.16, 600); },
    bump: function () { tone(150, 0, 0.18, "sine", 0.22, 90); },
    pick: function () { tone(760, 0, 0.08, "triangle", 0.18); },
    count: function (i) { tone(440 * Math.pow(2, ((i % 12) * 2) / 12 / 2), 0, 0.12, "triangle", 0.14); },
    split: function () { [0, 0.05, 0.1, 0.15].forEach(function (t, i) { tone(1000 - i * 80, t, 0.05, "square", 0.05); }); },
    join: function () { tone(500, 0, 0.12, "triangle", 0.2, 700); tone(760, 0.1, 0.16, "triangle", 0.16); },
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
  function studs(n) { return n + (n === 1 ? " stud" : " studs"); }
  function brickWords(w) { return w + "-stud brick"; }
  function list(words) { return words.length > 1 ? words.slice(0, -1).join(", ") + " and " + words[words.length - 1] : (words[0] || ""); }

  /* ---------- Colours ---------- */
  var COLOURS = ["#e0303e", "#f97316", "#facc15", "#22c55e", "#3b82f6", "#a855f7", "#14b8a6", "#ec4899", "#a16207", "#64748b"];
  var ONE_COLOUR = "#3b82f6";
  var mixNext = 0;
  function colourOf(b) {
    if (settings.bColour === "one") return ONE_COLOUR;
    if (settings.bColour === "mix") return COLOURS[b.c % 6];
    return COLOURS[(b.w - 1) % 10];
  }
  function inkOn(hex) {
    var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, bl = n & 255;
    return (0.299 * r + 0.587 * g + 0.114 * bl) > 150 ? "#14213d" : "#ffffff";
  }
  function shade(hex, k) {
    var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    function c(v) { return Math.max(0, Math.min(255, Math.round(v * k))); }
    return "rgb(" + c(r) + "," + c(g) + "," + c(b) + ")";
  }
  function traySet() { return SETS[settings.bSet] || SETS.all; }

  /* ---------- The board ---------- */
  var bricks = [], selected = null, nextId = 1, lastId = null, groupRow = -1;
  var ROWS = 8;
  var V = { w: 1000, h: 600, s: 1 };
  function find(id) { for (var i = 0; i < bricks.length; i++) if (bricks[i].id === id) return bricks[i]; return null; }
  function sel() { return selected == null ? null : find(selected); }
  function overlaps(a, x, w) { return a.x < x + w && x < a.x + a.w; }
  function free(x, y, w, except) {
    if (x < 0 || y < 0 || x + w > COLS() || y >= ROWS) return false;
    for (var i = 0; i < bricks.length; i++) {
      var b = bricks[i];
      if (b === except || b.y !== y) continue;
      if (overlaps(b, x, w)) return false;
    }
    return true;
  }
  // With "fall down": the row a brick of w lands on at column x (the others already settled).
  function landY(x, w, except) {
    var y = 0;
    bricks.forEach(function (b) { if (b !== except && overlaps(b, x, w)) y = Math.max(y, b.y + 1); });
    return y;
  }
  function settle() {
    if (!gravity()) return;
    var done = [];
    bricks.filter(function (b) { return b.y >= 0; }).sort(function (a, b) { return a.y - b.y || a.x - b.x; }).forEach(function (b) {
      var y = 0;
      done.forEach(function (d) { if (overlaps(d, b.x, b.w)) y = Math.max(y, d.y + 1); });
      b.y = y; done.push(b);
    });
  }
  function okAt(x, y, w, except) { return free(x, y, w, except) && (!gravity() || landY(x, w, except) === y); }
  // The free spot for a brick of w nearest to (x, y).
  function nearest(x, y, w, except, anyRow) {
    var best = null, bd = 1e9;
    for (var yy = 0; yy < ROWS; yy++) {
      for (var xx = 0; xx + w <= COLS(); xx++) {
        if (anyRow ? !free(xx, yy, w, except) : !okAt(xx, yy, w, except)) continue;
        var d = Math.abs(xx - x) + Math.abs(yy - y) * 1.4;
        if (d < bd) { bd = d; best = { x: xx, y: yy }; }
      }
    }
    return best;
  }
  // Where a tapped tray brick goes: next to (or on top of) the last brick, else the first free spot.
  function spotFor(w) {
    var last = lastId != null ? find(lastId) : null;
    if (last) {
      if (settings.bNew === "top") {
        var tx = Math.max(0, Math.min(COLS() - w, last.x));
        var ty = gravity() ? landY(tx, w) : last.y + 1;
        if (okAt(tx, ty, w)) return { x: tx, y: ty };
      } else {
        var nx = last.x + last.w, ny = gravity() ? landY(nx, w) : last.y;
        if (nx + w <= COLS() && okAt(nx, ny, w)) return { x: nx, y: ny };
      }
    }
    for (var y = 0; y < ROWS; y++) for (var x = 0; x + w <= COLS(); x++) if (okAt(x, y, w)) return { x: x, y: y };
    return null;
  }
  function rowBricks(y) { return bricks.filter(function (b) { return b.y === y; }).sort(function (a, b) { return a.x - b.x; }); }
  function rowTotal(y) { var t = 0; bricks.forEach(function (b) { if (b.y === y) t += b.w; }); return t; }
  function allStuds() { var t = 0; bricks.forEach(function (b) { t += b.w; }); return t; }
  function topRow() { var m = -1; bricks.forEach(function (b) { m = Math.max(m, b.y); }); return m; }
  function rowName(y) { return y === 0 ? "the bottom row" : "row " + (y + 1); }
  function RowName(y) { return y === 0 ? "Bottom row" : "Row " + (y + 1); }

  /* ---------- Saving and links ---------- */
  function encodeBoard() {
    return bricks.slice().sort(function (a, b) { return a.y - b.y || a.x - b.x; })
      .map(function (b) { return B36[b.x] + B36[b.y] + B36[b.w] + B36[b.c % 10]; }).join("");
  }
  function decodeBoard(s) {
    var out = [];
    if (!/^[0-9a-z]*$/.test(s || "")) return null;
    for (var i = 0; i + 3 < s.length; i += 4) {
      var x = B36.indexOf(s[i]), y = B36.indexOf(s[i + 1]), w = B36.indexOf(s[i + 2]), c = B36.indexOf(s[i + 3]);
      if (w < 1 || w > MAXW || x < 0 || x + w > 20 || y > MAX_ROWS - 1) continue;
      out.push({ x: x, y: y, w: w, c: c });
    }
    return out;
  }
  function loadBricks(arr) {
    bricks = []; nextId = 1;
    (arr || []).forEach(function (b) {
      var nb = { id: nextId++, x: b.x | 0, y: b.y | 0, w: Math.max(1, Math.min(MAXW, b.w | 0)), c: (b.c | 0) % 10 };
      if (nb.x + nb.w > COLS()) nb.x = Math.max(0, COLS() - nb.w);
      bricks.push(nb);
    });
    // Anything that overlaps after a load (a narrower board) moves to the nearest free spot.
    var keep = bricks; bricks = [];
    keep.sort(function (a, b) { return a.y - b.y || a.x - b.x; }).forEach(function (b) {
      ROWS = MAX_ROWS;
      var spot = free(b.x, b.y, b.w) ? { x: b.x, y: b.y } : nearest(b.x, b.y, b.w, null, true);
      if (spot) { b.x = spot.x; b.y = spot.y; bricks.push(b); }
    });
    settle();
    mixNext = bricks.length;
  }
  function keep() {
    try { sessionStorage.setItem(BOARD_STORE + "-" + settings.bPlay, JSON.stringify({ bricks: bricks.map(function (b) { return { x: b.x, y: b.y, w: b.w, c: b.c }; }) })); } catch (e) { /* ignore */ }
  }

  /* ---------- Drawing ---------- */
  function el(name, attrs, parent) {
    var e = document.createElementNS(SVGNS, name);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (parent) parent.appendChild(e);
    return e;
  }
  function RM() { return settings.bTotals === "sentence" ? 5.6 * U : settings.bTotals === "total" ? 1.7 * U : 0.3 * U; }
  function rowTop(y) { return TM + (ROWS - 1 - y) * H; }
  function brickX(x) { return LM + x * U; }
  function layout() {
    var wrap = $("board-wrap"), aw = wrap.clientWidth, ah = wrap.clientHeight;
    if (!aw || !ah) return false;
    var vw = LM + COLS() * U + RM();
    // As many rows as fit (at least 5, at most 14, never fewer than the bricks need).
    var s = Math.min(aw / vw, ah / (TM + MIN_ROWS * H + BASE));
    var rows = Math.floor((ah / s - TM - BASE) / H);
    ROWS = Math.max(MIN_ROWS, Math.min(MAX_ROWS, rows, 12), topRow() + 1);
    var vh = TM + ROWS * H + BASE;
    s = Math.min(aw / vw, ah / vh);
    V = { w: vw, h: vh, s: s };
    var svg = $("board");
    svg.setAttribute("viewBox", "0 0 " + vw + " " + vh);
    svg.style.width = Math.floor(vw * s) + "px"; svg.style.height = Math.floor(vh * s) + "px";
    root.style.setProperty("--stud-px", (U * s).toFixed(1) + "px");
    return true;
  }
  var els = {}, rowEls = [], drawnLook = "";
  function lookKey() { return [settings.bPlay, settings.bColour, settings.bNums, settings.contrast, ROWS, COLS(), settings.bTotals].join("|"); }
  function drawGrid() {
    var g = $("layer-grid"), r = $("layer-rows");
    g.innerHTML = ""; r.innerHTML = ""; rowEls = [];
    var x0 = LM, x1 = LM + COLS() * U, yb = TM + ROWS * H;
    el("rect", { class: "plate-bg", x: x0, y: TM, width: x1 - x0, height: ROWS * H }, g);
    for (var c = 0; c <= COLS(); c++) el("line", { class: c % 5 === 0 ? "grid-line five" : "grid-line", x1: LM + c * U, y1: TM, x2: LM + c * U, y2: yb }, g);
    for (var y = 0; y <= ROWS; y++) el("line", { class: "grid-line", x1: x0, y1: TM + y * H, x2: x1, y2: TM + y * H }, g);
    // The floor: a plate with studs.
    el("rect", { class: "floor", x: x0 - 6, y: yb, width: x1 - x0 + 12, height: BASE, rx: 4 }, g);
    for (var k = 0; k < COLS(); k++) el("rect", { class: "floor-stud", x: LM + k * U + U * 0.22, y: yb - 7, width: U * 0.56, height: 9, rx: 2 }, g);
    for (var row = 0; row < ROWS; row++) {
      var band = el("rect", { class: "row-band", x: x0, y: rowTop(row), width: x1 - x0, height: H, "data-row": row }, r);
      rowEls[row] = band;
    }
  }
  function brickBody(b, g) {
    var col = colourOf(b), w = b.w * U;
    var edge = settings.contrast ? "#ffffff" : shade(col, 0.62);
    for (var i = 0; i < b.w; i++) {
      el("rect", { class: "stud", x: i * U + U * 0.2, y: -STUD, width: U * 0.6, height: STUD + 6, rx: 3, fill: col, stroke: edge }, g);
      el("rect", { class: "stud-shine", x: i * U + U * 0.27, y: -STUD + 3, width: U * 0.14, height: STUD - 5, rx: 2 }, g);
    }
    el("rect", { class: "body", x: 1.5, y: 0, width: w - 3, height: H - 1.5, rx: 6, fill: col, stroke: edge }, g);
    el("rect", { class: "shine", x: 6, y: 4, width: w - 12, height: 7, rx: 3.5 }, g);
    el("rect", { class: "shadow", x: 3, y: H - 13, width: w - 6, height: 10, rx: 3 }, g);
    for (var s = 1; s < b.w; s++) el("line", { class: "seam", x1: s * U, y1: 14, x2: s * U, y2: H - 14 }, g);
    if (settings.bNums && !isFree()) {
      var t = el("text", { class: "num", x: w / 2, y: H / 2 + 2, "text-anchor": "middle", "dominant-baseline": "central", fill: settings.contrast ? "#000" : inkOn(col) }, g);
      t.textContent = b.w;
      if (settings.contrast) { t.setAttribute("stroke", "#fff"); t.setAttribute("stroke-width", "6"); t.setAttribute("paint-order", "stroke"); }
    }
  }
  var popIds = {};
  function draw() {
    var look = lookKey();
    if (look !== drawnLook) {
      Object.keys(els).forEach(function (id) { els[id].g.remove(); delete els[id]; });
      drawGrid(); drawnLook = look;
    }
    var layer = $("layer-bricks"), seen = {};
    // Draw from the bottom row up, so a brick's studs tuck under the brick above.
    bricks.slice().sort(function (a, b) { return a.y - b.y || a.x - b.x; }).forEach(function (b) {
      seen[b.id] = true;
      var e = els[b.id], key = b.w + ":" + b.c;
      if (e && e.key !== key) { e.g.remove(); delete els[b.id]; e = null; }
      if (!e) {
        var g = el("g", { class: "brk", tabindex: "0", role: "button", "data-id": b.id });
        var inner = el("g", { class: "brk-in" }, g);
        brickBody(b, inner);
        g.addEventListener("pointerdown", brickDown);
        g.addEventListener("keydown", function (ev) {
          if ((ev.key === "Enter" || ev.key === " ") && keyNav && !scan.on) { ev.preventDefault(); ev.stopPropagation(); audio(); choose(find(Number(g.dataset.id))); }
        });
        e = els[b.id] = { g: g, key: key };
      }
      layer.appendChild(e.g);
      e.g.style.transform = "translate(" + brickX(b.x) + "px," + rowTop(b.y) + "px)";
      e.g.classList.toggle("selected", b.id === selected);
      e.g.setAttribute("aria-label", brickWords(b.w) + ", " + rowName(b.y) + (b.id === selected ? ", chosen" : ""));
      if (popIds[b.id]) { e.g.classList.remove("pop"); void e.g.getBoundingClientRect(); e.g.classList.add("pop"); delete popIds[b.id]; }
    });
    Object.keys(els).forEach(function (id) { if (!seen[id]) { els[id].g.remove(); delete els[id]; } });
    drawTotals();
    rowEls.forEach(function (r, y) { r.classList.toggle("picked", mode === "group" && y === groupRow); });
    $("total").textContent = settings.bAll && bricks.length ? (isFree() ? bricksWord(bricks.length) : studs(allStuds()) + " in all") : "";
  }
  function sentence(y) {
    var rb = rowBricks(y), t = rowTotal(y);
    if (!rb.length) return "";
    if (isFree()) return String(rb.length);
    if (settings.bTotals === "total" || rb.length === 1) return String(t);
    return rb.map(function (b) { return b.w; }).join(" + ") + " = " + t;
  }
  function drawTotals() {
    var g = $("layer-totals"); g.innerHTML = "";
    if (settings.bTotals === "none") return;
    var x = LM + COLS() * U + 18, max = RM() - 24;
    for (var y = 0; y < ROWS; y++) {
      var s = sentence(y); if (!s) continue;
      var full = !isFree() && rowTotal(y) === COLS() && rowBricks(y).reduce(function (a, b) { return a + b.w; }, 0) === COLS();
      var t = el("text", { class: "row-total" + (full ? " full" : ""), x: x, y: rowTop(y) + H / 2 + 2, "dominant-baseline": "central" }, g);
      t.textContent = s;
      if (s.length * 21 > max) { t.setAttribute("textLength", max); t.setAttribute("lengthAdjust", "spacingAndGlyphs"); }
    }
  }

  /* ---------- Changes ---------- */
  var history = [];
  function snapshot() { return JSON.stringify(bricks); }
  function remember() { stopCount(true); history.push(snapshot()); if (history.length > 80) history.shift(); $("btn-undo").disabled = false; }
  var fullRows = {};
  function checkFull(quietly) {
    var now = {};
    for (var y = 0; y < ROWS; y++) if (!isFree() && rowTotal(y) === COLS()) now[y] = true;
    var news = Object.keys(now).filter(function (y) { return !fullRows[y]; });
    fullRows = now;
    if (quietly || !news.length) return false;
    var y0 = Number(news[0]);
    sfx.win(); burstAt(y0);
    rowEls[y0] && flashRow(y0);
    return y0;
  }
  function changed() { settle(); if (layout()) { /* rows may change */ } keep(); draw(); }
  $("btn-undo").addEventListener("click", function () {
    if (!history.length) return;
    stopCount(true);
    var arr = JSON.parse(history.pop());
    bricks = arr; selected = null; lastId = null;
    $("btn-undo").disabled = !history.length;
    changed(); checkFull(true);
    setMode("idle"); sfx.away(); speak("Undo.");
  });
  function flashRow(y) {
    var r = rowEls[y]; if (!r) return;
    r.classList.remove("flash"); void r.getBoundingClientRect(); r.classList.add("flash");
    setTimeout(function () { r.classList.remove("flash"); }, 1400);
  }
  function burstAt(y) {
    if (settings.calm) return;
    var r = $("board").getBoundingClientRect(), wrap = $("board-wrap").getBoundingClientRect();
    var cx = r.left - wrap.left + (LM + COLS() * U / 2) * V.s, cy = r.top - wrap.top + (rowTop(y) + H / 2) * V.s;
    var b = document.createElement("div"); b.className = "burst"; b.style.left = cx + "px"; b.style.top = cy + "px";
    for (var i = 0; i < 14; i++) {
      var s = document.createElement("i"), a = Math.PI * 2 * i / 14, d = 120 + Math.random() * 90;
      s.style.setProperty("--dx", Math.cos(a) * d + "px"); s.style.setProperty("--dy", Math.sin(a) * d + "px");
      b.appendChild(s);
    }
    $("board-wrap").appendChild(b);
    setTimeout(function () { b.remove(); }, 1000);
  }
  function rowReport(y, lead) {
    if (isFree()) { speak(((lead && lead.length > 3 ? lead + " " : "") + bricksWord(bricks.length) + ".").trim()); return; }
    var full = checkFull(false);
    var t = rowTotal(y), rb = rowBricks(y);
    var txt = (lead ? lead + " " : "");
    if (full !== false) {
      var fr = rowBricks(full);
      txt += (fr.length > 1 ? list(fr.map(function (b) { return String(b.w); })) + " make " + COLS() + "! " : "") + "A full row of " + COLS() + "!";
    } else if (rb.length > 1 && settings.bTotals !== "none") txt += list(rb.map(function (b) { return String(b.w); })) + " make " + t + ".";
    else if (settings.bTotals !== "none") txt += studs(t) + " in " + rowName(y) + ".";
    speak(txt.trim());
  }
  function addBrick(w, at) {
    var spot;
    if (at) {
      var y = gravity() ? landY(at.x, w) : at.y;
      spot = okAt(at.x, y, w) ? { x: at.x, y: y } : nearest(at.x, at.y, w);
    } else spot = spotFor(w);
    if (!spot) { sfx.bump(); speak("There is no room for a " + brickWords(w) + "."); return null; }
    remember();
    var b = { id: nextId++, x: spot.x, y: spot.y, w: w, c: mixNext++ % 6 };
    bricks.push(b); popIds[b.id] = true; lastId = b.id;
    sfx.snap(w); changed();
    rowReport(b.y, String(w) + ".");
    return b;
  }
  // With "fall down", bricks snap together like real ones: moving a brick takes along every brick
  // resting on it (and on those), as one stack. The stack drops (or climbs) to rest at column x.
  function stackOn(b) {
    var out = [b], i = 0;
    while (i < out.length) {
      var m = out[i++];
      bricks.forEach(function (o) { if (out.indexOf(o) < 0 && o.y === m.y + 1 && overlaps(o, m.x, m.w)) out.push(o); });
    }
    return out;
  }
  function planMove(b, x) {
    var group = stackOn(b), dx = x - b.x, d = 1e9;
    for (var i = 0; i < group.length; i++) {
      var m = group[i], nx = m.x + dx;
      if (nx < 0 || nx + m.w > COLS()) return null;
      var land = 0;
      bricks.forEach(function (o) { if (group.indexOf(o) < 0 && overlaps(o, nx, m.w)) land = Math.max(land, o.y + 1); });
      d = Math.min(d, m.y - land);
    }
    var moves = group.map(function (m) { return { b: m, x: m.x + dx, y: m.y - d }; });
    for (var k = 0; k < moves.length; k++) if (moves[k].y >= ROWS) return null;
    return moves;
  }
  // Without "fall down" (free play), a brick still carries the bricks snapped on top of it: the
  // whole stack moves as one, to (x, y) for the brick you hold, if every brick of it has room.
  function planFree(b, x, y) {
    var group = stackOn(b), dx = x - b.x, dy = y - b.y;
    var moves = group.map(function (m) { return { b: m, x: m.x + dx, y: m.y + dy }; });
    for (var i = 0; i < moves.length; i++) {
      var mv = moves[i];
      if (mv.x < 0 || mv.y < 0 || mv.x + mv.b.w > COLS() || mv.y >= ROWS) return null;
      for (var j = 0; j < bricks.length; j++) {
        var o = bricks[j];
        if (group.indexOf(o) < 0 && o.y === mv.y && overlaps(o, mv.x, mv.b.w)) return null;
      }
    }
    return moves;
  }
  function placeBrick(b, x, y, quiet) {
    if (gravity()) {
      var plan = planMove(b, x);
      if (!plan) return false;
      plan.forEach(function (mv) { mv.b.x = mv.x; mv.b.y = mv.y; });
    } else {
      var fplan = planFree(b, x, y);
      if (!fplan) return false;
      fplan.forEach(function (mv) { mv.b.x = mv.x; mv.b.y = mv.y; });
    }
    lastId = b.id;
    changed();
    if (!quiet) sfx.snap(b.w);
    return true;
  }
  function removeBrick(b) {
    remember();
    bricks.splice(bricks.indexOf(b), 1);
    if (selected === b.id) selected = null;
    if (lastId === b.id) lastId = null;
    sfx.away(); changed(); checkFull(true);
    speak(brickWords(b.w) + " taken away.");
  }
  function joinPartner(b) {
    var right = bricks.filter(function (o) { return o.y === b.y && o.x === b.x + b.w; })[0];
    if (right && right.w + b.w <= MAXW) return right;
    var left = bricks.filter(function (o) { return o.y === b.y && o.x + o.w === b.x; })[0];
    if (left && left.w + b.w <= MAXW) return left;
    return null;
  }
  function join(b) {
    var o = joinPartner(b);
    if (!o) { sfx.bump(); speak("Put another brick right next to it first. Joined bricks can be up to " + MAXW + " long."); return; }
    remember();
    var a = o.x < b.x ? o : b, z = a === b ? o : b;
    var n = { id: nextId++, x: a.x, y: a.y, w: a.w + z.w, c: b.c };
    bricks.splice(bricks.indexOf(a), 1); bricks.splice(bricks.indexOf(z), 1); bricks.push(n);
    selected = n.id; lastId = n.id; popIds[n.id] = true;
    sfx.join(); changed();
    speak(a.w + " and " + z.w + " make " + n.w + ".");
  }
  function breakApart(b) {
    if (b.w === 1) { sfx.bump(); speak("It is already one stud."); return; }
    remember();
    var at = bricks.indexOf(b); bricks.splice(at, 1);
    for (var i = 0; i < b.w; i++) { var o = { id: nextId++, x: b.x + i, y: b.y, w: 1, c: b.c }; bricks.push(o); popIds[o.id] = true; }
    selected = null; lastId = nextId - 1;
    sfx.split(); changed();
    speak(b.w + " ones.");
    setMode("idle");
  }
  function copyBrick(b) {
    var spot = null;
    var nx = b.x + b.w, ny = gravity() ? landY(nx, b.w) : b.y;
    if (nx + b.w <= COLS() && okAt(nx, ny, b.w)) spot = { x: nx, y: ny };
    if (!spot) { var ty = gravity() ? landY(b.x, b.w) : b.y + 1; if (okAt(b.x, ty, b.w)) spot = { x: b.x, y: ty }; }
    if (!spot) spot = nearest(b.x, b.y, b.w);
    if (!spot) { sfx.bump(); speak("There is no room for another " + brickWords(b.w) + "."); return; }
    remember();
    var n = { id: nextId++, x: spot.x, y: spot.y, w: b.w, c: b.c };
    bricks.push(n); popIds[n.id] = true; selected = n.id; lastId = n.id;
    sfx.snap(n.w); changed();
    rowReport(n.y, "Copied.");
  }

  /* ---------- Count with me ---------- */
  var count = { on: false, steps: [], i: 0, timer: null, marks: null };
  function countSteps(only) {
    var src = (only ? [only] : bricks.slice()).sort(function (a, b) { return a.y - b.y || a.x - b.x; });
    var units = [];
    src.forEach(function (b) { for (var u = 0; u < b.w; u++) units.push({ b: b, u: u }); });
    var steps = [], k = { two: 2, five: 5, ten: 10 }[settings.bCount] || 1;
    if (isFree()) {
      // Free play counts whole bricks: 1, 2, 3…, bottom row first, left to right.
      var bi = 0;
      return src.map(function (b, i) { var st = { units: units.slice(bi, bi + b.w), n: i + 1, brick: b }; bi += b.w; return st; });
    }
    if (settings.bCount === "brick" && !only) {
      var run = 0, idx = 0;
      src.forEach(function (b) { run += b.w; steps.push({ units: units.slice(idx, idx + b.w), n: run, brick: b }); idx += b.w; });
      return steps;
    }
    for (var i = 0; i < units.length; i += k) steps.push({ units: units.slice(i, i + k), n: Math.min(units.length, i + k) });
    return steps;
  }
  function countLayer() {
    var g = $("layer-count");
    if (!g) { g = el("g", { id: "layer-count", "aria-hidden": "true" }, $("board")); }
    $("board").appendChild(g);
    return g;
  }
  function clearCount() { var g = $("layer-count"); if (g) g.innerHTML = ""; }
  function startCount(only) {
    stopCount(true);
    if (!bricks.length) { sfx.bump(); speak("Put some bricks on the board first."); return; }
    count.steps = countSteps(only); count.i = 0; count.on = true; count.only = only || null;
    clearCount();
    setMode("counting");
    $("count-hint").textContent = only ? "Counting the " + brickWords(only.w) + "…" : "Counting…";
    countStep();
  }
  function countStep() {
    if (!count.on) return;
    var st = count.steps[count.i];
    if (!st) { finishCount(); return; }
    var g = countLayer();
    g.querySelectorAll(".count-now").forEach(function (e) { e.classList.remove("count-now"); });
    st.units.forEach(function (it) {
      el("rect", { class: "count-lit count-now", x: brickX(it.b.x + it.u) + 4, y: rowTop(it.b.y) + 4, width: U - 8, height: H - 9, rx: 5 }, g);
    });
    var last = st.units[st.units.length - 1];
    var cx = st.brick ? brickX(st.brick.x) + st.brick.w * U / 2 : brickX(last.b.x + last.u) + U / 2;
    var cy = rowTop(last.b.y) + H / 2;
    var badge = el("g", { class: "count-badge count-now" }, g);
    el("circle", { cx: cx, cy: cy, r: Math.min(U, H) * 0.4 }, badge);
    var t = el("text", { x: cx, y: cy + 1, "text-anchor": "middle", "dominant-baseline": "central" }, badge);
    t.textContent = st.n;
    if (st.n >= 100) t.setAttribute("font-size", "24");
    sfx.count(count.i);
    speak(String(st.n));
    count.i += 1;
    count.timer = setTimeout(countStep, Math.max(0.5, Number(settings.bSpeed) || 1) * 1000);
  }
  function finishCount() {
    var n = count.steps.length ? count.steps[count.steps.length - 1].n : 0, only = count.only;
    count.on = false; clearTimeout(count.timer);
    var g = $("layer-count"); if (g) g.querySelectorAll(".count-now").forEach(function (e) { e.classList.remove("count-now"); });
    setTimeout(function () {
      speak(isFree() ? bricksWord(n) + " in all." : only ? "The " + brickWords(only.w) + " has " + studs(n) + "." : studs(n) + " in all.");
    }, 350);
    setMode(sel() ? "actions" : "idle");
  }
  function stopCount(clear) {
    if (count.on) { count.on = false; clearTimeout(count.timer); if (mode === "counting") setMode(sel() ? "actions" : "idle"); }
    if (clear) clearCount();
  }
  $("btn-count").addEventListener("click", function () { audio(); startCount(null); });
  $("btn-stop-count").addEventListener("click", function () { stopCount(false); speak("Stop."); });

  /* ---------- Modes: idle, group (pick a brick in a row), actions, move, counting ---------- */
  var mode = "idle";
  function setMode(m) {
    var was = mode; mode = m;
    if (m !== "move") hideGhost();
    $("board").classList.toggle("moving", m === "move");
    paintDock();
    if (was !== m) resetScan();
  }
  function select(b, quiet) {
    stopCount(true);
    selected = b ? b.id : null;
    if (b) { lastId = b.id; if (!quiet) { sfx.pick(); say(brickWords(b.w) + " chosen, " + rowName(b.y) + "."); } }
    groupRow = -1;
    setMode(b ? "actions" : "idle");
    draw();
  }
  function choose(b) {
    if (!b) return;
    if (mode === "move" && b.id !== selected) return;
    audio(); select(b);
  }
  function paintDock() {
    var b = sel();
    if ((mode === "actions" || mode === "move") && !b) mode = "idle";
    $("dock-idle").hidden = mode !== "idle";
    $("dock-group").hidden = mode !== "group";
    $("dock-actions").hidden = mode !== "actions";
    $("dock-move").hidden = mode !== "move";
    $("dock-counting").hidden = mode !== "counting";
    if (b) {
      document.querySelector('#dock-actions [data-do="break"]').hidden = b.w < 2;
      document.querySelector('#dock-actions [data-do="count"]').hidden = isFree();
      document.querySelector('#dock-actions [data-do="join"]').hidden = !joinPartner(b);
    }
    document.querySelectorAll('#dock-move [data-dir="up"], #dock-move [data-dir="down"]').forEach(function (e) { e.hidden = gravity(); });
    $("dock-hint").textContent = bricks.length ? "Take a brick from the tray, or tap a brick on the board." : "Take a brick from the tray. Tap it, or drag it onto the board.";
    $("move-hint").textContent = (Number(settings.dwell) ? "Or look at the spot " : "Or tap the spot ") + "where it should go.";
    if (mode === "group") $("group-hint").textContent = "Pick a brick in " + rowName(groupRow) + ".";
  }
  function doAction(what) {
    var b = sel(); if (!b) { setMode("idle"); return; }
    if (what === "move") { stopCount(true); setMode("move"); speak("Move"); draw(); return; }
    if (what === "done") { select(null); return; }
    if (what === "delete") { removeBrick(b); setMode("idle"); draw(); return; }
    if (what === "copy") { copyBrick(b); paintDock(); return; }
    if (what === "count") { startCount(b); return; }
    if (what === "break") { breakApart(b); return; }
    if (what === "join") { join(b); paintDock(); return; }
  }
  document.querySelectorAll("#dock-actions [data-do]").forEach(function (bt) {
    bt.addEventListener("click", function () { audio(); doAction(bt.dataset.do); });
  });
  $("btn-group-back").addEventListener("click", function () { groupRow = -1; setMode("idle"); draw(); });
  $("btn-tell").addEventListener("click", function () { audio(); speak(describe()); });
  function describe() {
    if (!bricks.length) return "The board is empty.";
    if (isFree()) {
      var rows = [], counts = [];
      for (var fy = 0; fy <= topRow(); fy++) { var n = rowBricks(fy).length; if (n) { rows.push(RowName(fy) + ": " + bricksWord(n) + "."); counts.push(n); } }
      var lead = counts.length > 1 ? counts.join(" + ") + " = " + bricksWord(bricks.length) + "." : bricksWord(bricks.length) + ".";
      return lead + " " + rows.join(" ");
    }
    var parts = [bricks.length + (bricks.length === 1 ? " brick, " : " bricks, ") + studs(allStuds()) + " in all."];
    for (var y = 0; y <= topRow(); y++) {
      var rb = rowBricks(y); if (!rb.length) continue;
      parts.push(RowName(y) + ": " + (rb.length > 1 ? list(rb.map(function (b) { return String(b.w); })) + " make " + rowTotal(y) : brickWords(rb[0].w)) + ".");
    }
    return parts.join(" ");
  }


  /* ---------- Moving with the dock, arrows or keys ---------- */
  function step(dir) {
    var b = sel(); if (!b) return;
    var dx = dir === "left" ? -1 : dir === "right" ? 1 : 0, dy = dir === "up" ? 1 : dir === "down" ? -1 : 0;
    if (gravity() && dy) { sfx.bump(); say("Bricks fall down. Move left or right."); return; }
    var x = b.x + dx, y = b.y + dy, before = snapshot();
    // Hop over bricks in the way (without falling: keep going in that direction).
    while (x >= 0 && y >= 0 && x + b.w <= COLS() && y < ROWS) {
      if (gravity() ? true : planFree(b, x, y)) {
        if (placeBrick(b, x, y, true)) {
          history.push(before); $("btn-undo").disabled = false;
          sfx.step(); say((dir === "left" ? "Left" : dir === "right" ? "Right" : dir === "up" ? "Up" : "Down") + ", " + rowName(b.y) + ".");
          checkFull(false) !== false && speak("A full row of " + COLS() + "!");
          return;
        }
        if (gravity()) break;
      }
      x += dx; y += dy;
    }
    sfx.bump(); say(dir === "left" ? "As far left as it goes." : dir === "right" ? "As far right as it goes." : dir === "up" ? "As high as it goes." : "As low as it goes.");
  }
  document.querySelectorAll("#dock-move [data-dir]").forEach(function (bt) {
    bt.addEventListener("click", function () {
      audio();
      if (bt.dataset.dir === "done") { setMode(sel() ? "actions" : "idle"); draw(); var b = sel(); if (b) rowReport(b.y, ""); return; }
      step(bt.dataset.dir);
    });
  });

  /* ---------- Where on the board ---------- */
  function boardPoint(e) {
    var r = $("board").getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * V.w, y: (e.clientY - r.top) / r.height * V.h };
  }
  // The grid spot for a brick of w whose middle is at board point pt.
  function spotAt(pt, w) {
    var x = Math.round((pt.x - LM) / U - w / 2), y = ROWS - 1 - Math.floor((pt.y - TM) / H);
    x = Math.max(0, Math.min(COLS() - w, x)); y = Math.max(0, Math.min(ROWS - 1, y));
    return { x: x, y: y };
  }
  function targetFor(pt, w, except) {
    var s = spotAt(pt, w);
    if (gravity()) {
      if (except) {
        var plan = planMove(except, s.x);
        return plan ? { x: s.x, y: plan[0].y, ok: true, plan: plan } : { x: s.x, y: except.y, ok: false };
      }
      var ly = landY(s.x, w, null);
      return ly < ROWS ? { x: s.x, y: ly, ok: true } : { x: s.x, y: ROWS - 1, ok: false };
    }
    if (except) {
      // The nearest spot where the whole stack fits.
      var best = null, bd = 1e9;
      for (var yy = 0; yy < ROWS; yy++) for (var xx = 0; xx + w <= COLS(); xx++) {
        var d = Math.abs(xx - s.x) + Math.abs(yy - s.y) * 1.4;
        if (d >= bd) continue;
        var pl = planFree(except, xx, yy);
        if (pl) { bd = d; best = { x: xx, y: yy, ok: true, plan: pl }; }
      }
      return best || { x: s.x, y: s.y, ok: false };
    }
    if (free(s.x, s.y, w, except)) return { x: s.x, y: s.y, ok: true };
    var n = nearest(s.x, s.y, w, except);
    return n ? { x: n.x, y: n.y, ok: true } : { x: s.x, y: s.y, ok: false };
  }
  var ghostKey = "";
  function showGhost(t, w) {
    var g = $("layer-ghost");
    var key = t ? t.x + ":" + t.y + ":" + w + ":" + t.ok + ":" + (t.plan ? t.plan.length : 0) : "";
    if (key === ghostKey) return;
    ghostKey = key; g.innerHTML = "";
    if (!t) return;
    (t.plan || [{ x: t.x, y: t.y, b: { w: w } }]).forEach(function (mv) {
      el("rect", { class: "ghost-brick" + (t.ok ? "" : " no"), x: brickX(mv.x) + 2, y: rowTop(mv.y) + 2, width: mv.b.w * U - 4, height: H - 4, rx: 6 }, g);
    });
  }
  var gaze = { key: "", start: 0, raf: 0, bar: null };
  function hideGhost() { $("layer-ghost").innerHTML = ""; ghostKey = ""; cancelAnimationFrame(gaze.raf); gaze.key = ""; if (gaze.bar) { gaze.bar.remove(); gaze.bar = null; } }
  function moveTo(b, t) {
    if (!t || !t.ok) { sfx.bump(); return false; }
    if (t.x === b.x && t.y === b.y) return true;
    var before = snapshot();
    if (!placeBrick(b, t.x, t.y)) { sfx.bump(); return false; }
    history.push(before); $("btn-undo").disabled = false;
    rowReport(b.y, "");
    return true;
  }
  // In Move: tap (or look at) the spot where it should go.
  $("board").addEventListener("click", function (e) {
    if (drag || Date.now() - dragEndedAt < 300) return;
    if (e.target.closest && e.target.closest(".brk") && mode !== "move") return;
    var b = sel();
    if (mode === "move" && b) { audio(); moveTo(b, targetFor(boardPoint(e), b.w, b)); hideGhost(); return; }
    if (mode === "actions") select(null, true);
  });
  $("board").addEventListener("pointermove", function (e) {
    if (mode !== "move" || drag || e.pointerType === "touch") return;
    var b = sel(); if (!b) return;
    var t = targetFor(boardPoint(e), b.w, b);
    showGhost(t, b.w);
    if (!dwellMs()) return;
    var key = t.x + ":" + t.y;
    if (key === gaze.key) return;
    cancelAnimationFrame(gaze.raf); if (gaze.bar) gaze.bar.remove();
    gaze.key = key; gaze.start = performance.now();
    var r = $("board").getBoundingClientRect();
    gaze.bar = floatingBar(r.left + brickX(t.x) * V.s, r.top + (rowTop(t.y) + H) * V.s - 10, b.w * U * V.s);
    (function frame() {
      var f = (performance.now() - gaze.start) / dwellMs();
      if (gaze.bar) gaze.bar.firstChild.style.transform = "scaleX(" + Math.min(1, f) + ")";
      if (f >= 1) { var tb = sel(); hideGhost(); if (tb) { audio(); moveTo(tb, t); } return; }
      gaze.raf = requestAnimationFrame(frame);
    })();
  });
  $("board").addEventListener("pointerleave", function () { if (mode === "move" && !drag) hideGhost(); });

  /* ---------- Touch and mouse: drag bricks, and drag from the tray ---------- */
  var drag = null, dragEndedAt = 0, trayDragAt = 0;
  function overTray(e) {
    var r = $("tray").getBoundingClientRect();
    return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  }
  function brickDown(e) {
    if (drag || (e.pointerType === "mouse" && e.button !== 0)) return;
    var g = e.currentTarget, b = find(Number(g.dataset.id)); if (!b) return;
    if (mode === "move" && b.id !== selected) return;
    if (mode === "counting") stopCount(false);
    var pt = boardPoint(e);
    drag = { kind: "brick", b: b, g: g, id: e.pointerId, sx: e.clientX, sy: e.clientY, dx: pt.x - brickX(b.x), dy: pt.y - rowTop(b.y), moved: false };
    try { g.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
    e.preventDefault();
    audio();
  }
  function trayDown(e) {
    if (drag || (e.pointerType === "mouse" && e.button !== 0)) return;
    var bt = e.currentTarget;
    drag = { kind: "tray", w: Number(bt.dataset.w), src: bt, id: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false, fl: null };
    try { bt.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
    audio();
  }
  function floatBrick(w) {
    var svg = document.createElementNS(SVGNS, "svg"), g = el("g", { transform: "translate(8 " + (STUD + 8) + ")" }, svg);
    svg.setAttribute("class", "float-brick"); svg.setAttribute("aria-hidden", "true");
    brickBody({ w: w, c: mixNext % 6 }, g);
    var vw = w * U + 16, vh = H + STUD + 16;
    svg.setAttribute("viewBox", "0 0 " + vw + " " + vh);
    svg.style.width = vw * V.s + "px"; svg.style.height = vh * V.s + "px";
    document.body.appendChild(svg);
    return svg;
  }
  document.addEventListener("pointermove", function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved) {
      if (Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) < 10) return;
      drag.moved = true; stopDwell(); stopCount(true);
      if (drag.kind === "brick") {
        // With "fall down", the bricks on top come along (they are snapped on).
        drag.group = stackOn(drag.b).map(function (m) { return { b: m, g: els[m.id].g }; });
        drag.group.forEach(function (it) { it.g.classList.add("lifted"); $("layer-bricks").appendChild(it.g); });
      }
      else drag.fl = floatBrick(drag.w);
    }
    var pt = boardPoint(e);
    if (drag.kind === "brick") {
      var x = pt.x - drag.dx, y = pt.y - drag.dy, b = drag.b;
      drag.group.forEach(function (it) {
        it.g.style.transform = "translate(" + (x + (it.b.x - b.x) * U) + "px," + (y - (it.b.y - b.y) * H) + "px)";
      });
      var away = overTray(e) && drag.group.length === 1;
      drag.g.classList.toggle("to-tray", away);
      showGhost(away ? null : targetFor({ x: x + b.w * U / 2, y: y + H / 2 }, b.w, b), b.w);
    } else {
      var fl = drag.fl, fw = parseFloat(fl.style.width), fh = parseFloat(fl.style.height);
      fl.style.left = (e.clientX - fw / 2) + "px"; fl.style.top = (e.clientY - fh / 2) + "px";
      var r = $("board").getBoundingClientRect();
      var on = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top - 20 && e.clientY <= r.bottom;
      showGhost(on ? targetFor(pt, drag.w, null) : null, drag.w);
    }
  });
  function endDrag(e, cancelled) {
    if (!drag || e.pointerId !== drag.id) return;
    var d = drag; drag = null;
    hideGhost();
    if (d.kind === "tray") {
      if (d.fl) d.fl.remove();
      if (!d.moved || cancelled) return; // a tap: the click adds it
      trayDragAt = Date.now();
      var r = $("board").getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top - 20 || e.clientY > r.bottom) { sfx.bump(); return; }
      var t = targetFor(boardPoint(e), d.w, null);
      if (t.ok) { if (selected != null) { selected = null; setMode("idle"); } addBrick(d.w, { x: t.x, y: t.y }); } else { sfx.bump(); speak("There is no room there."); }
      return;
    }
    if (!d.moved) { if (!cancelled) choose(find(d.b.id)); return; }
    dragEndedAt = Date.now();
    d.group.forEach(function (it) { it.g.classList.remove("lifted", "to-tray"); });
    if (cancelled) { draw(); return; }
    if (overTray(e) && d.group.length === 1) { removeBrick(d.b); setMode("idle"); draw(); return; }
    var pt = boardPoint(e), b = d.b;
    var tg = targetFor({ x: pt.x - d.dx + b.w * U / 2, y: pt.y - d.dy + H / 2 }, b.w, b);
    selected = b.id;
    if (!moveTo(b, tg)) draw();
    if (mode !== "actions") setMode("actions");
    draw();
  }
  document.addEventListener("pointerup", function (e) { endDrag(e, false); });
  document.addEventListener("pointercancel", function (e) { endDrag(e, true); });

  /* ---------- The tray ---------- */
  function miniBrick(w) {
    var col = settings.bColour === "one" ? ONE_COLOUR : settings.bColour === "mix" ? COLOURS[(w - 1) % 6] : COLOURS[(w - 1) % 10];
    var u = 8, vw = w * u + 2, s = "";
    for (var i = 0; i < w; i++) s += '<rect x="' + (i * u + 2.3) + '" y="0.5" width="4.4" height="3" rx=".8" fill="' + col + '"/>';
    return '<svg class="mini-brick" viewBox="0 0 ' + vw + ' 13" style="width:' + (vw * 1.6) + 'px" aria-hidden="true">' + s +
      '<rect x="1" y="3" width="' + (w * u) + '" height="9.5" rx="1.5" fill="' + col + '" stroke="rgba(20,33,61,.45)" stroke-width="1"/></svg>';
  }
  function buildTray() {
    var tray = $("tray"); tray.innerHTML = "";
    var set = traySet();
    tray.classList.toggle("many", set.length > 6);
    set.forEach(function (w) {
      var bt = document.createElement("button");
      bt.type = "button"; bt.className = "tray-btn brick-btn"; bt.dataset.w = w;
      bt.setAttribute("aria-label", brickWords(w));
      bt.innerHTML = miniBrick(w) + '<span class="tray-name" aria-hidden="true">' + w + "</span>";
      bt.addEventListener("pointerdown", trayDown);
      bt.addEventListener("click", function () {
        if (Date.now() - trayDragAt < 150) return; // the click that ends a drag
        audio(); stopCount(true);
        var b = addBrick(w);
        if (b && mode !== "idle") { selected = null; setMode("idle"); draw(); }
      });
      tray.appendChild(bt);
    });
  }

  /* ---------- Start over ---------- */
  var clearTimer = null;
  $("btn-clear").addEventListener("click", function () {
    if (bricks.length && !clearTimer) {
      $("clear-label").textContent = "Press again to start over";
      $("btn-clear").classList.add("btn-go");
      clearTimer = setTimeout(resetClear, 3000);
      return;
    }
    resetClear();
    remember();
    bricks = []; selected = null; lastId = null; fullRows = {};
    changed(); setMode("idle");
    sfx.away(); speak("Start over.");
  });
  function resetClear() { clearTimeout(clearTimer); clearTimer = null; $("clear-label").textContent = "Start over"; $("btn-clear").classList.remove("btn-go"); }

  /* ---------- Fit the board to the screen ---------- */
  var stage = $("stage");
  function fit() {
    stage.classList.toggle("portrait", window.innerWidth < window.innerHeight * 1.05);
    if (drag) return;
    var rows = ROWS;
    if (layout()) { if (rows !== ROWS) drawnLook = ""; draw(); }
  }
  if (window.ResizeObserver) new ResizeObserver(function () { fit(); }).observe($("board-wrap"));
  window.addEventListener("resize", fit);

  /* ---------- Switch scanning ----------
     The light steps through what can be picked now: the tray, then each row with bricks in it
     (a press there steps through its bricks), then Count with me and Tell me; the actions for
     the chosen brick; the Move arrows; Stop while counting. A press picks the lit one. After a
     pick that stays on the same screen (Copy, an arrow) the light stays put. */
  var scan = { on: false, timer: null, items: [], i: -1, laps: 0 };
  function autoScan() { return settings.autoLight || faceOn; }
  function twoSwitch() { return settings.switches === "two"; }
  function visible(e) { return e && !e.hidden && !e.disabled && (e instanceof SVGElement || e.offsetParent !== null); }
  function btnItem(b) { return { el: b, name: function () { var sp = b.querySelector("span"); return b.getAttribute("aria-label") || (sp ? sp.textContent : b.textContent).trim(); }, press: function () { b.click(); } }; }
  function brickItem(b) { return { el: els[b.id] && els[b.id].g, name: function () { return brickWords(b.w); }, press: function () { choose(find(b.id)); } }; }
  function scanList() {
    var items = [];
    if (openPanel) return items;
    if (mode === "picker") items = Array.prototype.slice.call($("kinds").querySelectorAll("button")).map(function (b) { return { el: b, name: function () { return b.querySelector(".mat-name").textContent; }, press: function () { b.click(); } }; });
    else if (mode === "idle") {
      items = Array.prototype.slice.call($("tray").querySelectorAll("button")).map(btnItem);
      for (var y = 0; y < ROWS; y++) {
        var rb = rowBricks(y);
        if (!rb.length) continue;
        if (rb.length === 1) { items.push(brickItem(rb[0])); continue; }
        (function (yy) { items.push({ el: rowEls[yy], name: function () { return RowName(yy); }, press: function () { groupRow = yy; setMode("group"); draw(); } }); })(y);
      }
      items.push(btnItem($("btn-count")), btnItem($("btn-tell")));
    } else if (mode === "group") {
      items = rowBricks(groupRow).map(brickItem);
      items.push(btnItem($("btn-group-back")));
    } else if (mode === "actions") items = Array.prototype.slice.call(document.querySelectorAll("#dock-actions [data-do]")).filter(visible).map(btnItem);
    else if (mode === "move") items = Array.prototype.slice.call(document.querySelectorAll("#dock-move [data-dir]")).filter(visible).map(btnItem);
    else if (mode === "counting") items = [btnItem($("btn-stop-count"))];
    return items.filter(function (it) { return it.el && (it.el.classList.contains("row-band") || visible(it.el)); });
  }
  function paintScanLight(i) {
    document.querySelectorAll(".is-scan").forEach(function (e) { e.classList.remove("is-scan"); });
    scan.i = i;
    var it = scan.items[i];
    if (it && it.el) it.el.classList.add("is-scan");
  }
  function announceScan() {
    var it = scan.items[scan.i]; if (!it) return;
    if (!settings.sayChoices || mode === "counting") { sfx.tick(); return; }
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
    if (openPanel || drag || mode === "counting") return;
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
    if (wasOn) { setTimeout(function () { startLight(mode !== "counting"); if (mode === "counting") paintScanLight(0); }, 60); return; }
    scan.on = false;
    if (autoScan()) setTimeout(function () { if (!scan.on) startLight(false); }, 400);
  }
  function scanSelect() {
    if (openPanel) return;
    if (mode === "counting") { stopCount(false); return; } // any press stops the counting
    if (!scan.on || scan.i < 0) { startLight(true); return; }
    var it = scan.items[scan.i];
    if (!it || !it.el || (!it.el.classList.contains("row-band") && !visible(it.el))) { startLight(true); return; }
    var before = mode, idx = scan.i;
    scan.laps = 0;
    it.press();
    if (mode === before && (before === "actions" || before === "move" || before === "idle")) {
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
    if (mode === "counting") { stopCount(false); return; }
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
    var onButton = e.target && e.target.closest && e.target.closest("button, a, select, input, .brk");
    if (e.key === " " || e.key === "Enter") {
      if (onButton && keyNav && e.isTrusted && !scan.on) return;
      e.preventDefault();
      if (e.repeat) return;
      audio();
      if (twoSwitch() && e.key === " ") scanStep(); else scanSelect();
      return;
    }
    var b = sel();
    if (!b) return;
    var k = e.key;
    if (k.indexOf("Arrow") === 0) { e.preventDefault(); if (mode !== "move") setMode("move"); step(k.replace("Arrow", "").toLowerCase()); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var map = { c: "copy", b: "break", j: "join", m: "move", n: "count" };
    if (map[k.toLowerCase()]) { e.preventDefault(); doAction(map[k.toLowerCase()]); return; }
    if (k === "Delete" || k === "Backspace") { e.preventDefault(); doAction("delete"); return; }
    if (k === "Escape") { e.preventDefault(); if (mode === "move") { setMode("actions"); draw(); } else select(null, true); }
  });
  $("app").addEventListener("click", function (e) {
    if (!scan.on || drag) return;
    if (e.target.closest && e.target.closest("button, a, .brick-board, .overlay")) return;
    scanSelect();
  });

  /* ---------- Eye gaze: look at a button or brick to press it ---------- */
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
    var e = t.closest("button, a.btn, .brk");
    if (!e || e.disabled || e.closest(".overlay") || !e.closest("#app")) return null;
    if (e.classList.contains("brk") && (mode === "move" || Number(e.dataset.id) === selected)) return null;
    return e;
  }
  function stopDwell() { cancelAnimationFrame(dwell.raf); if (dwell.bar) dwell.bar.remove(); dwell.el = null; dwell.bar = null; }
  function dwellFrame() {
    if (!dwell.el) return;
    var f = (performance.now() - dwell.start) / dwellMs();
    dwell.bar.firstChild.style.transform = "scaleX(" + Math.min(1, f) + ")";
    if (f >= 1) {
      var e = dwell.el; stopDwell(); dwell.used = e; audio();
      if (e.classList.contains("brk")) choose(find(Number(e.dataset.id))); else e.click();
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
    $("set-bgravity").checked = gravity();
    document.querySelectorAll("[data-studs-only]").forEach(function (e) { e.hidden = isFree(); });
    openPanel.hidden = false;
    clearInterval(scan.timer); scan.timer = null; stopDwell(); stopCount(false);
    $("settings-title").focus();
  }
  function closePanel() {
    if (!openPanel) return;
    openPanel.hidden = true; openPanel = null;
    if (opener && opener.focus && keyNav) opener.focus();
    buildTray(); drawnLook = ""; fit();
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
  function reflow() {
    // The board changed shape (width or falling): put every brick somewhere that works.
    var arr = bricks.map(function (b) { return { x: b.x, y: b.y, w: b.w, c: b.c }; });
    loadBricks(arr); selected = null; lastId = null; history = []; $("btn-undo").disabled = true;
    fullRows = {}; checkFull(true); keep(); setMode("idle");
  }
  bindSelect("set-bset", "bSet");
  bindSelect("set-bcols", "bCols", true, reflow);
  (function () {
    var e = $("set-bgravity");
    e.addEventListener("change", function () { var k = fallKey(); settings[k] = e.checked; settingChanged(k); reflow(); });
  })();
  bindSelect("set-bnew", "bNew");
  bindSelect("set-bcolour", "bColour");
  bindToggle("set-bnums", "bNums");
  bindSelect("set-btotals", "bTotals");
  bindToggle("set-ball", "bAll");
  bindSelect("set-bcount", "bCount");
  bindSelect("set-bspeed", "bSpeed", true);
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
    var b = encodeBoard(); if (b) q.set("b", b);
    if (settings.bSet !== "all") q.set("set", settings.bSet);
    if (COLS() !== 10) q.set("cols", "20");
    q.set("play", settings.bPlay);
    if (!settings.bGravity) q.set("fall", "0");
    if (settings.bFreeFall) q.set("ffall", "1");
    if (settings.bNew !== "next") q.set("new", settings.bNew);
    if (settings.bColour !== "size") q.set("colour", settings.bColour);
    if (!settings.bNums) q.set("nums", "0");
    if (settings.bTotals !== "sentence") q.set("totals", settings.bTotals);
    if (!settings.bAll) q.set("all", "0");
    if (settings.bCount !== "one") q.set("count", settings.bCount);
    if (Number(settings.bSpeed) !== 1) q.set("cspeed", settings.bSpeed);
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
  /* ---------- Picker: count the studs, or free play ---------- */
  var TITLES = { studs: "Counting bricks", free: "Brick free play" };
  function showPicker() {
    stopCount(true); selected = null;
    $("picker").hidden = false; ["tray", "board-wrap", "dock"].forEach(function (id) { $(id).hidden = true; });
    ["btn-play", "btn-undo", "btn-clear"].forEach(function (id) { $(id).hidden = true; });
    stage.classList.add("picking"); $("total").textContent = "";
    $("title").textContent = "Counting bricks"; document.title = "Counting bricks - Math Playground";
    setMode("picker");
  }
  // Each kind of play keeps its own board (for this tab), so a free play build never falls down.
  function loadSaved(k) {
    try { var st = JSON.parse(sessionStorage.getItem(BOARD_STORE + "-" + k) || "null"); return st && st.bricks ? st.bricks : null; } catch (e) { return null; }
  }
  function openPlay(k, arr) {
    settings.bPlay = k; settingChanged("bPlay");
    loadBricks(arr || loadSaved(k) || []); keep();
    selected = null; lastId = null; history = []; $("btn-undo").disabled = true;
    $("picker").hidden = true; ["tray", "board-wrap", "dock"].forEach(function (id) { $(id).hidden = false; });
    ["btn-play", "btn-undo", "btn-clear"].forEach(function (id) { $(id).hidden = false; });
    stage.classList.remove("picking");
    $("title").textContent = TITLES[k]; document.title = TITLES[k] + " - Math Playground";
    try { var q = new URLSearchParams(location.search); q.set("play", k); q.delete("b"); window.history.replaceState(null, "", location.pathname + "?" + q.toString()); } catch (e) { /* ignore */ }
    buildTray(); drawnLook = "";
    fullRows = {}; checkFull(true);
    mode = ""; setMode("idle"); fit(); draw();
  }
  document.querySelectorAll("#kinds [data-play]").forEach(function (b) {
    b.addEventListener("click", function () { audio(); sfx.pick(); speak(b.querySelector(".mat-name").textContent); openPlay(b.dataset.play); });
  });
  $("btn-play").addEventListener("click", showPicker);

  (function go() {
    stage.classList.toggle("portrait", window.innerWidth < window.innerHeight * 1.05);
    // Straight to the board for a link or a board from this tab; otherwise pick the kind of play.
    var play = linkPlay || settings.bPlay, saved = loadSaved(play);
    if (linkPlay || linkBoard || (saved && saved.length)) openPlay(play, linkBoard);
    else showPicker();
  })();

  window.__br = {
    settings: settings,
    get bricks() { return bricks; }, get mode() { return mode; }, get selected() { return sel(); }, get rows() { return ROWS; },
    add: addBrick, act: doAction, step: step, describe: describe, encode: encodeBoard, sentence: sentence,
    select: function (i) { select(bricks[i]); }, total: allStuds, rowTotal: rowTotal, count: function (only) { startCount(only || null); },
    get counting() { return count.on; },
    press: function () { scanSelect(); }, next: function () { scanStep(); },
    scan: function () { return { on: scan.on, i: scan.i, items: scan.items.map(function (it) { return it.name(); }) }; }
  };
})();
