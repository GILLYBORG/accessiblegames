/* Math Playground: Number line. Hop forward to add, hop back to take away.
   - Hop freely: pick a start, then hop. Each hop leaves an arc, and the number sentence grows.
   - Solve it: "3 + 4 = ?" The hopper waits on the first number; landing on the answer finishes it.
     Nothing is marked wrong: going too far, or the other way, gets a hint and can be hopped back.
   - Touch and mouse: the hop buttons, tap a number to go there, or drag the hopper.
     Before the first free hop, a tapped number is the start; after that it is one big hop.
   - Switch: the light goes Hop forward, Hop back, hop sizes, then the other buttons. It waits on
     the same button after a hop, so one switch can hop again and again.
   - Eye gaze: look at a button or a number (dwell, a teacher setting).
   - Keyboard: left and right hop, up and down change the hop size, Backspace, S, T, N.
   The line is kept for this tab only (sessionStorage), settings on this device (shared with the
   other mats). Test hook: window.__nl */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var root = document.documentElement;
  var STORE = "math-playground-settings", BOARD_STORE = "math-playground-numberline-";
  var SVGNS = "http://www.w3.org/2000/svg";
  var LINES = {
    "10": { lo: 0, hi: 10, sizes: [1, 2, 5], most: 10 },
    "20": { lo: 0, hi: 20, sizes: [1, 2, 5, 10], most: 10 },
    "100": { lo: 0, hi: 100, sizes: [1, 5, 10], most: 30 },
    neg: { lo: -10, hi: 10, sizes: [1, 2, 5, 10], most: 10 }
  };

  /* ---------- Settings (shared with the other mats) ---------- */
  var settings = {
    switches: "one", autoLight: false, scanSeconds: 2, sayChoices: true, dwell: 0,
    voice: true, sounds: true, volume: 80, contrast: false, calm: false,
    nPlay: "free", nLine: "10", nHop: 1, nSizes: "all", nNums: "all", nSent: "join", nSay: "land",
    nLabels: true, nHopper: "frog", nOps: "both", nOwn: ""
  };
  try { var saved = JSON.parse(localStorage.getItem(STORE) || "null"); if (saved && typeof saved === "object") Object.assign(settings, saved); } catch (e) { /* ignore */ }
  var visit = {}, linkPlay = "", linkStart = null;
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
    pick("line", "nLine", Object.keys(LINES));
    pick("hop", "nHop", ["1", "2", "5", "10"], true);
    pick("sizes", "nSizes", ["all", "one"]);
    pick("nums", "nNums", ["all", "some", "ends", "none"]);
    pick("sent", "nSent", ["join", "each", "none"]);
    pick("count", "nSay", ["land", "count", "none"]);
    pick("who", "nHopper", ["frog", "dot"]);
    pick("ops", "nOps", ["both", "add", "take"]);
    // In links "p" stands for plus and "m" for minus: 3p4,9m5
    if (q.has("own")) visit.nOwn = q.get("own").slice(0, 400).replace(/p/g, "+").replace(/m/g, "-").replace(/,/g, ", ");
    if (/^-?\d{1,3}$/.test(q.get("start") || "")) linkStart = Number(q.get("start"));
    flag("labels", "nLabels");
    flag("light", "autoLight"); flag("say", "sayChoices"); flag("voice", "voice"); flag("hc", "contrast"); flag("calm", "calm");
    if (q.get("scan") === "1") visit.autoLight = true;
    if (["free", "solve"].indexOf(q.get("play")) >= 0) linkPlay = visit.nPlay = q.get("play");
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
  function line() { return LINES[settings.nLine] || LINES["10"]; }
  function sizes() { return settings.nSizes === "one" ? [1] : line().sizes; }
  function hopSize() { return sizes().indexOf(Number(settings.nHop)) >= 0 ? Number(settings.nHop) : 1; }
  function isSolve() { return settings.nPlay === "solve"; }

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
    if (toFreq) o.frequency.exponentialRampToValueAtTime(toFreq, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime((gain || 0.25) * vol(), t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(c.destination);
    o.start(t); o.stop(t + dur + 0.05);
  }
  // Further along the line sounds higher, so forward goes up and back comes down.
  function pitch(n) { var L = line(); return 262 * Math.pow(2, (n - L.lo) / (L.hi - L.lo) * 1.6); }
  var sfx = {
    hop: function (a, b) { tone(pitch(a), 0, 0.2, "triangle", 0.2, pitch(b)); tone(pitch(b), 0.24, 0.16, "sine", 0.2); },
    tick: function () { tone(880, 0, 0.06, "sine", 0.1); },
    step: function (n) { tone(pitch(n), 0, 0.1, "triangle", 0.18); },
    bump: function () { tone(150, 0, 0.18, "sine", 0.22, 90); },
    pick: function () { tone(760, 0, 0.08, "triangle", 0.18); },
    away: function () { tone(500, 0, 0.2, "triangle", 0.2, 200); },
    win: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, i * 0.09, 0.3, "triangle", 0.2); }); }
  };

  /* ---------- Voice ---------- */
  var synth = window.speechSynthesis || null, voice = null, speakTimer = null, utter = null;
  function pickVoice() {
    if (!synth) return;
    var en = (synth.getVoices() || []).filter(function (v) { return /^en/i.test(v.lang); });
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
    clearTimeout(speakTimer);
    if (!settings.voice || !synth || !window.SpeechSynthesisUtterance || vol() === 0 || !text) return;
    var u = utter = new SpeechSynthesisUtterance(text); // kept, or Safari can drop it
    if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = "en-CA";
    u.rate = 0.95; u.volume = vol();
    try { if (synth.paused) synth.resume(); } catch (e) { /* ignore */ }
    // Safari drops a phrase spoken right after cancel(), so wait a moment.
    if (synth.speaking || synth.pending) { synth.cancel(); speakTimer = setTimeout(function () { synth.speak(u); }, 80); }
    else synth.speak(u);
  }
  function say(text) { var l = $("live"); l.textContent = ""; setTimeout(function () { l.textContent = text; }, 30); }
  function words(n) { return n < 0 ? "negative " + -n : String(n); }
  function digits(n) { return n < 0 ? "\u2212" + -n : String(n); }

  /* ---------- The line: where it started and every hop since ---------- */
  var start = 0, hops = [], problem = null, solved = false, mode = "";
  function pos() { return hops.reduce(function (a, b) { return a + b; }, start); }
  function clampN(n) { return Math.max(line().lo, Math.min(line().hi, n)); }
  function joined(arr) {
    var out = [];
    arr.forEach(function (d) { if (out.length && (out[out.length - 1] > 0) === (d > 0)) out[out.length - 1] += d; else out.push(d); });
    return out;
  }
  // How far the last run of hops in one direction has gone.
  function runLength() { var j = joined(hops); return j.length ? Math.abs(j[j.length - 1]) : 0; }
  function spoken(from, parts, end) {
    return words(from) + parts.map(function (d) { return (d > 0 ? " plus " : " minus ") + Math.abs(d); }).join("") + " is " + words(end) + ".";
  }

  /* ---------- Problems ---------- */
  var ownAt = 0;
  function fits(p) { var L = line(), t = p.a + p.d; return p.d !== 0 && p.a >= L.lo && p.a <= L.hi && t >= L.lo && t <= L.hi; }
  function parseOwn(text) {
    var good = [], bad = [];
    String(text || "").split(/[,;\n]+/).forEach(function (raw) {
      var s = raw.replace(/\s|=.*$/g, "").replace(/[\u2212\u2013]/g, "-"); if (!s) return;
      var m = /^(-?\d{1,3})([+-])(\d{1,3})$/.exec(s);
      var p = m && { a: Number(m[1]), d: Number(m[3]) * (m[2] === "+" ? 1 : -1) };
      if (p && fits(p)) good.push(p); else bad.push(raw.trim());
    });
    return { good: good, bad: bad };
  }
  function rnd(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }
  function makeProblem() {
    var own = parseOwn(settings.nOwn).good;
    if (own.length) return own[ownAt++ % own.length];
    var L = line(), p, tries = 0;
    do {
      var add = settings.nOps === "add" || (settings.nOps === "both" && Math.random() < 0.5);
      var a = add ? rnd(L.lo, L.hi - 1) : rnd(L.lo + 1, L.hi);
      var b = rnd(1, Math.min(L.most, add ? L.hi - a : a - L.lo));
      p = { a: a, d: add ? b : -b };
    } while (problem && p.a === problem.a && p.d === problem.d && ++tries < 20);
    return p;
  }
  function askWords() { return words(problem.a) + (problem.d > 0 ? " plus " : " minus ") + Math.abs(problem.d) + "."; }
  function setProblem(p, quiet) {
    problem = p; start = p.a; hops = []; solved = false; forget();
    land(); keep(); draw(); setMode("hop");
    if (!quiet) { holdLight(1800); speak(askWords() + " Hop " + (p.d > 0 ? "forward " : "back ") + Math.abs(p.d) + "."); }
  }

  /* ---------- Undo and saving ---------- */
  var history = [];
  function snapshot() { return JSON.stringify({ start: start, hops: hops, problem: problem, solved: solved, line: settings.nLine }); }
  function remember() { history.push(snapshot()); if (history.length > 200) history.shift(); $("btn-undo").disabled = false; }
  function forget() { history = []; $("btn-undo").disabled = true; }
  function keep() { try { sessionStorage.setItem(BOARD_STORE + settings.nPlay, snapshot()); } catch (e) { /* ignore */ } }
  function restore(st) {
    if (!st || st.line !== settings.nLine || typeof st.start !== "number" || !Array.isArray(st.hops)) return false;
    if (isSolve() && !(st.problem && fits(st.problem))) return false;
    start = st.start; hops = st.hops; problem = isSolve() ? st.problem : null; solved = isSolve() && !!st.solved;
    return true;
  }
  function undo() {
    if (!history.length) { sfx.bump(); return; }
    land(); restore(JSON.parse(history.pop()));
    $("btn-undo").disabled = !history.length;
    keep(); draw(); setMode(solved ? "solved" : "hop");
    sfx.away(); speak("Undo. On " + words(pos()) + ".");
  }
  $("btn-undo").addEventListener("click", function () { audio(); undo(); });

  /* ---------- Hopping ---------- */
  function hop(d) {
    if (mode === "start") setMode("hop");
    if (mode !== "hop") return;
    var from = pos(), to = from + d, L = line();
    if (to > L.hi || to < L.lo) {
      sfx.bump();
      var room = d > 0 ? L.hi - from : from - L.lo;
      speak(room ? "No room for a hop of " + Math.abs(d) + ". Try a smaller hop." : "The line stops at " + words(from) + ".");
      return;
    }
    land(); remember();
    hops.push(d);
    if (isSolve() && to === problem.a + problem.d) solved = true;
    keep(); draw(true); fly(from, to); sfx.hop(from, to);
    if (solved) {
      var text = words(to) + ". " + spoken(problem.a, [problem.d], to) + " You did it!";
      holdLight(3500); setMode("solved");
      winTimer = setTimeout(function () { sfx.win(); burst(); speak(text); }, flightMs());
      return;
    }
    var out = settings.nSay === "none" ? "" : settings.nSay === "count" ? String(runLength()) + "." : words(to) + ".";
    if (isSolve()) {
      var gone = to - problem.a, want = problem.d;
      if (gone && (gone > 0) !== (want > 0)) out += want > 0 ? " We are adding. Hop forward." : " We are taking away. Hop back.";
      else if (Math.abs(gone) > Math.abs(want)) out += " A bit too far. Hop " + (want > 0 ? "back." : "forward.");
    }
    if (out) speak(out.trim()); else say("On " + words(to));
    paintDock();
  }
  // A tapped (or looked at, or dragged to) number: the start before the first free hop, then a hop.
  function goTo(n) {
    n = clampN(n);
    if (mode === "start" || (mode === "hop" && !isSolve() && !hops.length)) { setStart(n); return; }
    if (mode === "hop" && n !== pos()) hop(n - pos()); else draw();
  }
  function setStart(n) {
    n = clampN(n);
    if (n === start && !hops.length) { if (mode === "start") sfx.bump(); draw(); return; }
    land(); remember(); start = n; hops = [];
    keep(); draw(); sfx.step(n); speak("Start at " + words(n) + ".");
  }
  function again() {
    land();
    if (!hops.length) { sfx.bump(); return; }
    remember(); hops = []; solved = false;
    keep(); draw(); setMode("hop"); sfx.away();
    speak("Back to " + words(start) + ".");
  }
  function setSize(n) {
    settings.nHop = n; settingChanged("nHop"); paintTray(); draw();
    sfx.pick(); speak("Hops of " + n + ".");
  }
  function describe() {
    var p = pos();
    if (isSolve() && !solved) {
      var gone = p - problem.a, left = problem.a + problem.d - p;
      if (!gone) return askWords() + " Start on " + words(problem.a) + ". Hop " + (problem.d > 0 ? "forward " : "back ") + Math.abs(problem.d) + ".";
      return askWords() + " You are on " + words(p) + ". Hop " + (left > 0 ? "forward " : "back ") + Math.abs(left) + " more.";
    }
    if (!hops.length) return "On " + words(p) + ". Hops of " + hopSize() + ".";
    return spoken(start, settings.nSent === "each" ? hops : joined(hops), p);
  }
  $("btn-forward").addEventListener("click", function () { audio(); hop(hopSize()); });
  $("btn-back").addEventListener("click", function () { audio(); hop(-hopSize()); });
  $("btn-again").addEventListener("click", function () { audio(); again(); });
  $("btn-same").addEventListener("click", function () { audio(); again(); });
  $("btn-tell").addEventListener("click", function () { audio(); speak(describe()); });
  $("btn-tell-solved").addEventListener("click", function () { audio(); speak(describe()); });
  $("btn-next").addEventListener("click", function () { audio(); sfx.pick(); setProblem(makeProblem()); });
  $("btn-skip").addEventListener("click", function () { audio(); sfx.pick(); setProblem(makeProblem()); });
  $("btn-start").addEventListener("click", function () { audio(); sfx.pick(); setMode("start"); draw(); });
  $("btn-start-done").addEventListener("click", function () { audio(); sfx.pick(); setMode("hop"); draw(); });
  // On 0 to 100 the start moves by the hop size, so far numbers do not take dozens of presses.
  function nudgeStart(dir) {
    var n = start + dir * (settings.nLine === "100" ? hopSize() : 1);
    if (n !== clampN(n)) { sfx.bump(); return; }
    setStart(n);
  }
  $("btn-left").addEventListener("click", function () { audio(); nudgeStart(-1); });
  $("btn-right").addEventListener("click", function () { audio(); nudgeStart(1); });

  /* ---------- Modes and the dock ---------- */
  function setMode(m) {
    var was = mode; mode = m;
    paintDock();
    if (was !== m) resetScan();
  }
  function paintDock() {
    $("dock-hop").hidden = mode !== "hop";
    $("dock-start").hidden = mode !== "start";
    $("dock-solved").hidden = mode !== "solved";
    var fresh = !hops.length;
    $("btn-start").hidden = isSolve() || !fresh;
    $("btn-again").hidden = fresh;
    $("btn-skip").hidden = !isSolve() || !fresh;
    var it = settings.nHopper === "frog" ? "frog" : "marker";
    $("dock-hint").textContent = mode === "start" ? "Where should the " + it + " start? Tap a number, or use the arrows."
      : mode === "solved" ? "You found it!"
      : isSolve() ? "Hop to find the answer."
      : fresh ? "Tap a number to start there, then hop." : "Keep hopping, or tap a number to jump there.";
  }
  function paintTray() {
    var tray = $("tray"), list = sizes(), now = hopSize();
    tray.hidden = list.length < 2 || mode === "picker";
    tray.innerHTML = "";
    var h = document.createElement("p"); h.className = "tray-head"; h.textContent = "Hop size"; tray.appendChild(h);
    list.forEach(function (n) {
      var b = document.createElement("button"), w = n === 1 ? 14 : n === 2 ? 22 : n === 5 ? 36 : 50;
      b.type = "button"; b.className = "tray-btn size"; b.dataset.size = n;
      b.setAttribute("aria-label", "Hops of " + n); b.setAttribute("aria-pressed", String(n === now));
      b.innerHTML = '<svg viewBox="0 0 56 24" aria-hidden="true"><path d="M' + (28 - w / 2) + " 21Q28 " + (n === 1 ? 2 : -10) + " " + (28 + w / 2) + ' 21" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg><span class="tray-name" aria-hidden="true">' + n + "</span>";
      b.addEventListener("click", function () { audio(); setSize(n); });
      tray.appendChild(b);
    });
  }

  /* ---------- Drawing (the SVG is drawn in screen pixels) ---------- */
  var V = { w: 0, h: 0, u: 50, pad: 40, y: 300, s: 60 };
  function el(name, attrs, parent) {
    var e = document.createElementNS(SVGNS, name);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (parent) parent.appendChild(e);
    return e;
  }
  function X(n) { return V.pad + (n - line().lo) * V.u; }
  function layout() {
    var f = $("fill"), w = f.clientWidth, h = f.clientHeight, L = line();
    if (!w || !h) return false;
    V.w = w; V.h = h;
    V.pad = Math.max(26, Math.min(56, w * 0.05));
    V.u = (w - 2 * V.pad) / (L.hi - L.lo);
    V.s = Math.max(40, Math.min(96, V.u * 1.2, h * 0.24));
    V.y = Math.round(Math.min(h - 78, h * 0.76));
    $("board").setAttribute("viewBox", "0 0 " + w + " " + h);
    return true;
  }
  function numbered(n) {
    var L = line(), big = settings.nLine === "100" ? 10 : 5;
    if (settings.nNums === "none") return false;
    if (n === L.lo || n === L.hi) return true;
    if (settings.nNums === "ends") return false;
    if (settings.nNums === "some") return n % big === 0;
    var every = V.u >= 27 ? 1 : V.u >= 14 ? 2 : V.u >= 8 ? 5 : 10;
    return n % every === 0;
  }
  function drawLine() {
    var g = $("layer-line"), L = line(), y = V.y; g.innerHTML = "";
    var big = settings.nLine === "100" ? 10 : 5;
    var fs = Math.max(17, Math.min(38, V.u * (settings.nLine === "100" ? 2.5 : settings.nLine === "neg" ? 0.52 : 0.62)));
    for (var n = L.lo; n <= L.hi; n++) {
      if (V.u >= 14 || n % big === 0) el("line", { class: "nl-guide" + (n % 5 === 0 ? " five" : ""), x1: X(n), y1: 0, x2: X(n), y2: V.h }, g);
    }
    if (V.u >= 14) for (var gy = y - V.u; gy > 0; gy -= V.u) el("line", { class: "nl-guide", x1: 0, y1: gy, x2: V.w, y2: gy }, g);
    var a = X(L.lo), b = X(L.hi), out = V.pad - 9;
    el("line", { class: "nl-line", x1: L.lo < 0 ? a - out : a, y1: y, x2: b + out, y2: y }, g);
    el("path", { class: "nl-tip", d: "M" + (b + out - 10) + " " + (y - 10) + "l10 10l-10 10" }, g);
    if (L.lo < 0) el("path", { class: "nl-tip", d: "M" + (a - out + 10) + " " + (y - 10) + "l-10 10l10 10" }, g);
    var here = pos(), ny = y + 22 + fs * 0.62;
    for (n = L.lo; n <= L.hi; n++) {
      var strong = n % big === 0;
      var len = strong ? 17 : (n % 5 === 0 ? 13 : V.u < 14 ? 7 : 11);
      el("line", { class: "nl-tick" + (strong ? " big" : ""), x1: X(n), y1: y - len, x2: X(n), y2: y + len }, g);
      if (n !== here && !(n === start && hops.length) && !numbered(n)) continue;
      // With hidden numbers, only the start is given away; the number landed on stays a "?".
      var known = numbered(n) || n === start || settings.nNums === "all";
      // Between printed numbers (a tight line), the chosen ones go one row lower.
      var ty = numbered(n) ? ny : ny + fs * 1.15, t = known ? digits(n) : "?";
      var wide = Math.max(fs * 1.35, t.length * fs * 0.62 + fs * 0.5);
      if (n === here) el("rect", { class: "nl-here", x: X(n) - wide / 2, y: ty - fs * 0.66, width: wide, height: fs * 1.32, rx: fs * 0.45 }, g);
      else if (n === start && hops.length) el("rect", { class: "nl-start", x: X(n) - wide / 2, y: ty - fs * 0.66, width: wide, height: fs * 1.32, rx: fs * 0.45 }, g);
      el("text", { class: "nl-num" + (n === here ? " here" : ""), x: X(n), y: ty, "font-size": fs, "text-anchor": "middle", "dominant-baseline": "central" }, g).textContent = t;
    }
  }
  function tier(i) { var t = 0; for (var k = 1; k <= i; k++) if ((hops[k] > 0) !== (hops[k - 1] > 0)) t++; return t; }
  // Turning around lifts the next hops a little, so they never hide the ones before.
  function arcHeight(d, t) {
    var w = Math.abs(d) * V.u, room = V.y - 34;
    var base = Math.max(26, V.u >= 10 ? V.s * 1.1 : Math.min(V.s * 1.1, w * 1.35), w * 0.4);
    return Math.max(24, Math.min(room, base + (t % 6) * (V.u >= 26 && settings.nLabels ? 52 : 30)));
  }
  function drawArcs(fresh) {
    var g = $("layer-arcs"), at = start, y = V.y - 9; g.innerHTML = "";
    hops.forEach(function (d, i) {
      var x1 = X(at), x2 = X(at + d), h = arcHeight(d, tier(i)), dir = d > 0 ? "fwd" : "back", s = d > 0 ? 1 : -1;
      var it = el("g", { class: "nl-hop" + (fresh && i === hops.length - 1 ? " new" : "") }, g);
      // A cubic with both handles straight up: its top is 3/4 of the handle height.
      el("path", { class: "nl-arc " + dir, d: "M" + x1 + " " + y + "C" + (x1 + (x2 - x1) * 0.15) + " " + (y - h / 0.75) + " " + (x2 - (x2 - x1) * 0.15) + " " + (y - h / 0.75) + " " + x2 + " " + y }, it);
      if (Math.abs(d) * V.u > 16) el("path", { class: "nl-head " + dir, d: "M" + (x2 + s * 2) + " " + (y + 3) + "l" + (-s * 13) + " -11l" + (s * 13) + " -7z" }, it);
      if (settings.nLabels && Math.abs(d) * V.u >= 26) {
        var fs = Math.max(15, Math.min(26, V.u * 0.5 + 4));
        el("text", { class: "nl-label " + dir, x: (x1 + x2) / 2, y: Math.max(fs, y - h - 9), "font-size": fs, "text-anchor": "middle" }, it).textContent = (d > 0 ? "+" : "\u2212") + Math.abs(d);
      }
      at += d;
    });
  }
  var hopper = null;
  function drawHopper() {
    var g = $("layer-hopper"); g.innerHTML = "";
    hopper = el("g", { class: "nl-hopper" }, g);
    if (settings.nHopper === "frog") el("use", { href: "#frog-art", transform: "scale(" + V.s / 100 + ")" }, hopper);
    else el("circle", { class: "nl-dot", cx: 0, cy: -V.s * 0.3, r: V.s * 0.28 }, hopper);
    if (flight) flight.place(); else placeHopper(X(pos()), 0);
  }
  function placeHopper(x, up) { if (hopper) hopper.setAttribute("transform", "translate(" + x + " " + (V.y - 4 - up) + ")"); }
  function sentenceHtml() {
    function part(d) { return ' <span class="' + (d > 0 ? "plus" : "minus") + '">' + (d > 0 ? "+" : "\u2212") + " " + Math.abs(d) + "</span>"; }
    if (isSolve()) return digits(problem.a) + part(problem.d) + ' = <span class="slot' + (solved ? " found" : "") + '">' + (solved ? digits(pos()) : "?") + "</span>";
    if (settings.nSent === "none") return "";
    if (!hops.length) return '<span class="soft">Start at</span> ' + digits(start);
    return digits(start) + (settings.nSent === "each" ? hops : joined(hops)).map(part).join("") + " = " + digits(pos());
  }
  function draw(fresh) {
    if (mode === "picker") return;
    var s = $("sentence"); s.innerHTML = sentenceHtml(); s.classList.toggle("long", s.textContent.length > 26);
    if (!layout()) return;
    drawLine(); drawArcs(fresh); drawHopper();
    $("board").setAttribute("aria-label", "Number line from " + words(line().lo) + " to " + words(line().hi) + ". On " + words(pos()) + ".");
  }

  /* The hop itself: along the arc, about half a second. Calm motion slides along the line. */
  var flight = null, winTimer = null;
  var lessMotion = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  function flightMs() { return lessMotion.matches ? 0 : 480; }
  function fly(from, to) {
    var ms = flightMs(); if (!ms) return;
    var t = 0, t0 = performance.now(), turn = tier(hops.length - 1);
    // Worked out afresh each frame, because the board can change size in the middle of a hop.
    var f = flight = { raf: 0, place: function () {
      var x1 = X(from), x2 = X(to), h = settings.calm ? 0 : arcHeight(to - from, turn), k = 1 - t;
      placeHopper(x1 + (x2 - x1) * (3 * k * k * t * 0.15 + 3 * k * t * t * 0.85 + t * t * t), 4 * h * t * k);
    } };
    f.place();
    (function frame() {
      if (flight !== f) return;
      t = Math.min(1, (performance.now() - t0) / ms);
      f.place();
      if (t >= 1) { flight = null; placeHopper(X(pos()), 0); return; }
      f.raf = requestAnimationFrame(frame);
    })();
  }
  // Finish any hop in the air (a new press never has to wait).
  function land() { clearTimeout(winTimer); if (flight) { cancelAnimationFrame(flight.raf); flight = null; } }
  function burst() {
    if (settings.calm || lessMotion.matches) return;
    var f = $("fill"), b = document.createElement("div"); b.className = "burst";
    b.style.left = f.offsetLeft + X(pos()) + "px"; b.style.top = f.offsetTop + V.y - V.s / 2 + "px";
    for (var i = 0; i < 14; i++) {
      var s = document.createElement("i"), a = Math.PI * 2 * i / 14, d = 110 + Math.random() * 80;
      s.style.setProperty("--dx", Math.cos(a) * d + "px"); s.style.setProperty("--dy", Math.sin(a) * d + "px");
      b.appendChild(s);
    }
    $("board-wrap").appendChild(b);
    setTimeout(function () { b.remove(); }, 1000);
  }

  /* ---------- Touch and mouse on the line: tap a number, or drag the hopper ---------- */
  var drag = null;
  function point(e) { var r = $("board").getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function near(x, snap) { return clampN(line().lo + Math.round((x - V.pad) / V.u / snap) * snap); }
  // On 0 to 100 a tapped (or looked at) number is the nearest ten: single numbers are too small.
  // Dragging the hopper still reaches every number.
  function tapSnap() { return V.u < 14 ? 10 : 1; }
  function onLine(p) { return p.y > V.y - 34 && p.y < V.y + 76; }
  function onHopper(p) { var r = Math.max(30, V.s * 0.6); return Math.abs(p.x - X(pos())) < r && p.y > V.y - V.s - 14 && p.y < V.y + 14; }
  $("board").addEventListener("pointerdown", function (e) {
    if (drag || (e.pointerType === "mouse" && e.button !== 0)) return;
    if (mode !== "hop" && mode !== "start") return;
    audio(); land(); draw();
    var p = point(e);
    if (!onHopper(p) && !onLine(p)) return;
    e.preventDefault(); stopGaze();
    drag = { id: e.pointerId, x: p.x, y: p.y, hopper: onHopper(p), moved: false, n: null };
    try { $("board").setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
  });
  document.addEventListener("pointermove", function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    var p = point(e);
    if (!drag.moved) {
      if (Math.abs(p.x - drag.x) + Math.abs(p.y - drag.y) < 12) return;
      drag.moved = true;
      if (drag.hopper) hopper.classList.add("lifted");
    }
    if (!drag.hopper) return;
    var n = near(p.x, 1);
    placeHopper(Math.max(X(line().lo), Math.min(X(line().hi), p.x)), 16);
    if (n !== drag.n) { drag.n = n; sfx.step(n); bubble(n); }
  });
  function bubble(n) {
    var g = $("layer-hopper"), old = g.querySelector(".nl-bubble"); if (old) old.remove();
    var b = el("g", { class: "nl-bubble", transform: "translate(" + X(n) + " " + Math.max(26, V.y - V.s - 52) + ")" }, g);
    el("rect", { x: -34, y: -24, width: 68, height: 48, rx: 14 }, b);
    el("text", { x: 0, y: 1, "font-size": 32, "text-anchor": "middle", "dominant-baseline": "central" }, b).textContent = numbered(n) || settings.nNums === "all" ? digits(n) : "?";
    el("rect", { class: "nl-target", x: X(n) - 16, y: V.y - 20, width: 32, height: 40, rx: 8 }, $("layer-line")).id = "nl-drop";
    document.querySelectorAll(".nl-target").forEach(function (t, i, all) { if (i < all.length - 1) t.remove(); });
  }
  function endDrag(e, cancelled) {
    if (!drag || e.pointerId !== drag.id) return;
    var d = drag; drag = null;
    if (cancelled) { draw(); return; }
    if (d.hopper && d.moved) { if (d.n == null) draw(); else goTo(d.n); return; }
    if (d.moved) return;           // a swipe across the line is not a tap
    if (d.hopper && d.y < V.y - 20) return; // a tap on the hopper itself
    goTo(near(d.x, tapSnap()));
  }
  document.addEventListener("pointerup", function (e) { endDrag(e, false); });
  document.addEventListener("pointercancel", function (e) { endDrag(e, true); });

  /* ---------- Fit the board to the screen ---------- */
  var stage = $("stage");
  function fit() {
    stage.classList.toggle("portrait", window.innerWidth < window.innerHeight * 1.05);
    if (!drag) draw();
  }
  var lastFit = "";
  if (window.ResizeObserver) new ResizeObserver(function () {
    var k = $("fill").clientWidth + "x" + $("fill").clientHeight;
    if (k !== lastFit) { lastFit = k; fit(); }
  }).observe($("fill"));
  window.addEventListener("resize", fit);

  /* ---------- Switch scanning ----------
     Hop forward comes first. A press picks the lit button; when the same buttons stay (a hop, a
     hop size, an arrow) the light stays put, so the next press does it again. */
  var scan = { on: false, timer: null, items: [], i: -1, laps: 0 }, holdUntil = 0;
  // Let a cheer or a new problem be heard before the light moves on and talks over it.
  function holdLight(ms) { if (settings.voice) holdUntil = Date.now() + ms; }
  function autoScan() { return settings.autoLight || faceOn; }
  function twoSwitch() { return settings.switches === "two"; }
  function visible(e) { return e && !e.hidden && !e.disabled && e.offsetParent !== null; }
  function nameOf(b) {
    if (b.dataset.play) return b.querySelector(".mat-name").textContent;
    return b.getAttribute("aria-label") || b.querySelector("span").textContent;
  }
  function scanList() {
    if (openPanel) return [];
    var ids = { hop: ["btn-forward", "btn-back", "*", "btn-start", "btn-again", "btn-skip", "btn-tell"], start: ["btn-right", "btn-left", "btn-start-done"], solved: ["btn-next", "btn-tell-solved", "btn-same"] }[mode];
    if (!ids) return mode === "picker" ? Array.prototype.slice.call($("kinds").querySelectorAll("button")) : [];
    var out = [];
    ids.forEach(function (id) {
      if (id === "*") out = out.concat(Array.prototype.slice.call($("tray").querySelectorAll("button"))); else out.push($(id));
    });
    return out.filter(visible);
  }
  function paintScanLight(i) {
    document.querySelectorAll(".is-scan").forEach(function (e) { e.classList.remove("is-scan"); });
    scan.i = i;
    if (scan.items[i]) scan.items[i].classList.add("is-scan");
  }
  function announceScan() {
    var it = scan.items[scan.i]; if (!it) return;
    if (!settings.sayChoices || Date.now() < holdUntil) { sfx.tick(); return; }
    speak(nameOf(it));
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
    if (openPanel || drag || Date.now() < holdUntil) return;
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
    if (autoScan()) setTimeout(function () { if (!scan.on) startLight(false); }, 400);
  }
  function scanSelect() {
    if (openPanel) return;
    if (!scan.on || scan.i < 0 || !visible(scan.items[scan.i])) { startLight(true); return; }
    var before = mode, key = nameOf(scan.items[scan.i]);
    scan.laps = 0;
    scan.items[scan.i].click();
    if (mode !== before) return;
    // The buttons may have changed (Pick a start turns into Start again): find the same one.
    scan.items = scanList();
    var i = scan.items.map(nameOf).indexOf(key);
    paintScanLight(i < 0 ? 0 : i);
    runScanTimer();
  }
  function scanStep() {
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
      if (onButton && keyNav && e.isTrusted && !scan.on) return;
      e.preventDefault();
      if (e.repeat) return;
      audio();
      if (twoSwitch() && e.key === " ") scanStep(); else scanSelect();
      return;
    }
    if (mode === "picker" || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest && e.target.closest("select, input")) return;
    var k = e.key, side = k === "ArrowRight" ? 1 : k === "ArrowLeft" ? -1 : 0;
    if (side) { e.preventDefault(); audio(); if (mode === "start") nudgeStart(side); else if (!e.repeat) hop(side * hopSize()); return; }
    if (k === "ArrowUp" || k === "ArrowDown") {
      e.preventDefault(); audio();
      var l = sizes(), i = l.indexOf(hopSize()) + (k === "ArrowUp" ? 1 : -1);
      if (l[i]) setSize(l[i]); else sfx.bump();
      return;
    }
    if (k === "Backspace" || k === "Delete") { e.preventDefault(); audio(); undo(); return; }
    if (k === "Escape" && mode === "start") { setMode("hop"); draw(); return; }
    k = k.toLowerCase();
    if (k === "s") { audio(); again(); } else if (k === "t") { audio(); speak(describe()); }
    else if (k === "n" && isSolve()) { audio(); sfx.pick(); setProblem(makeProblem()); }
  });
  $("app").addEventListener("click", function (e) {
    if (!scan.on || drag) return;
    if (e.target.closest && e.target.closest("button, a, .nl-board, .overlay")) return;
    scanSelect();
  });

  /* ---------- Eye gaze: look at a button, or at a number on the line ---------- */
  var dwell = { key: null, start: 0, raf: 0, bar: null, used: null };
  function dwellMs() { return (Number(settings.dwell) || 0) * 1000; }
  function stopGaze() { cancelAnimationFrame(dwell.raf); if (dwell.bar) dwell.bar.remove(); dwell.key = null; dwell.bar = null; }
  function gazeAt(e) {
    var t = e.target;
    if (!t || !t.closest) return null;
    if (t.closest("#board")) {
      var p = point(e); if ((mode !== "hop" && mode !== "start") || !onLine(p)) return null;
      var n = near(p.x, tapSnap()); if (n === pos()) return null;
      var r = $("board").getBoundingClientRect(), w = Math.max(40, V.u * tapSnap() * 0.9);
      return { key: "n" + n, x: r.left + X(n) - w / 2, y: r.top + V.y + 62, w: w, go: function () { goTo(n); } };
    }
    var b = t.closest("#app button, #app a.btn");
    if (!b || b.disabled) return null;
    var q = b.getBoundingClientRect();
    // Keyed by name: the hop size buttons are drawn again after each press.
    return { key: (b.id || "b") + nameOf(b), x: q.left, y: q.bottom - 10, w: q.width, go: function () { b.click(); } };
  }
  document.addEventListener("pointermove", function (e) {
    if (!dwellMs() || e.pointerType === "touch" || openPanel || drag) return;
    var g = gazeAt(e), key = g ? g.key : null;
    if (key !== dwell.used) dwell.used = null;
    if (key === dwell.key) return;
    stopGaze();
    if (!g || key === dwell.used) return;
    dwell.key = key; dwell.start = performance.now();
    var bar = dwell.bar = document.createElement("div");
    bar.className = "dwell-float"; bar.setAttribute("aria-hidden", "true");
    bar.style.left = g.x + "px"; bar.style.top = g.y + "px"; bar.style.width = g.w + "px";
    bar.appendChild(document.createElement("span")); document.body.appendChild(bar);
    (function frame() {
      var f = (performance.now() - dwell.start) / dwellMs();
      bar.firstChild.style.transform = "scaleX(" + Math.min(1, f) + ")";
      if (f >= 1) { stopGaze(); dwell.used = key; audio(); g.go(); return; }
      dwell.raf = requestAnimationFrame(frame);
    })();
  });
  document.addEventListener("pointerleave", stopGaze);

  /* ---------- Teacher settings ---------- */
  var openPanel = null, opener = null;
  function showPanel() {
    openPanel = $("panel-settings"); opener = document.activeElement;
    document.querySelectorAll("[data-solve-only]").forEach(function (e) { e.hidden = !isSolve(); });
    openPanel.hidden = false;
    clearInterval(scan.timer); scan.timer = null; stopGaze();
    $("settings-title").focus();
  }
  function closePanel() {
    if (!openPanel) return;
    openPanel.hidden = true; openPanel = null;
    if (opener && opener.focus && keyNav) opener.focus();
    if (mode !== "picker") { paintTray(); paintDock(); }
    fit();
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
  // A different line or kind of problem starts fresh.
  function fresh() {
    checkOwn();
    if (mode === "picker") return;
    ownAt = 0; land();
    if (isSolve()) setProblem(makeProblem(), true);
    else { start = Math.max(0, line().lo); hops = []; problem = null; solved = false; forget(); keep(); draw(); setMode("hop"); }
  }
  function checkOwn() {
    var r = parseOwn(settings.nOwn);
    $("set-nown-desc").textContent = r.bad.length ? "These do not fit on this number line, or need a + or - sign: " + r.bad.join(", ") + "." : "Put a comma between problems. They come up in this order.";
  }
  bindSelect("set-nline", "nLine", false, fresh);
  bindSelect("set-nsizes", "nSizes"); bindSelect("set-nnums", "nNums"); bindSelect("set-nsent", "nSent");
  bindSelect("set-nsay", "nSay"); bindToggle("set-nlabels", "nLabels"); bindSelect("set-nhopper", "nHopper");
  bindSelect("set-nops", "nOps", false, fresh);
  bindSelect("set-nown", "nOwn", false, fresh);
  bindSelect("set-switches", "switches");
  bindSelect("set-scan-speed", "scanSeconds", true);
  bindSelect("set-dwell", "dwell", true, stopGaze);
  bindToggle("set-auto", "autoLight");
  bindToggle("set-say", "sayChoices");
  bindToggle("set-voice", "voice"); bindToggle("set-sounds", "sounds");
  bindToggle("set-contrast", "contrast", applyLook); bindToggle("set-calm", "calm", applyLook);
  var volEl = $("set-volume"); volEl.value = settings.volume;
  volEl.addEventListener("change", function () { settings.volume = Number(volEl.value); settingChanged("volume"); });

  function shareUrl() {
    var q = new URLSearchParams();
    q.set("play", settings.nPlay); q.set("line", settings.nLine); q.set("hop", hopSize());
    if (!isSolve() && start !== 0) q.set("start", start);
    if (settings.nSizes !== "all") q.set("sizes", settings.nSizes);
    if (settings.nNums !== "all") q.set("nums", settings.nNums);
    if (settings.nSent !== "join") q.set("sent", settings.nSent);
    if (settings.nSay !== "land") q.set("count", settings.nSay);
    if (!settings.nLabels) q.set("labels", "0");
    if (settings.nHopper !== "frog") q.set("who", settings.nHopper);
    if (isSolve()) {
      var own = parseOwn(settings.nOwn).good;
      // Always sent, so a student's own saved list never replaces the teacher's choice.
      q.set("own", own.map(function (p) { return p.a + (p.d > 0 ? "p" : "m") + Math.abs(p.d); }).join(","));
      q.set("ops", settings.nOps);
    }
    if (settings.switches === "two") q.set("sw", "two");
    if (settings.autoLight) q.set("light", "1");
    if (settings.autoLight || settings.switches === "one") q.set("speed", settings.scanSeconds);
    if (!settings.sayChoices) q.set("say", "0");
    if (Number(settings.dwell)) q.set("dwell", settings.dwell);
    if (!settings.voice) q.set("voice", "0");
    if (settings.contrast) q.set("hc", "1");
    if (settings.calm) q.set("calm", "1");
    return location.origin + location.pathname + "?" + q.toString();
  }
  $("btn-link").addEventListener("click", function () {
    var url = shareUrl();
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

  /* ---------- Picker, and go ---------- */
  var TITLES = { free: "Number line", solve: "Number line: solve it" };
  function showParts(playing) {
    $("picker").hidden = playing;
    ["tray", "board-wrap", "dock", "btn-play", "btn-undo"].forEach(function (id) { $(id).hidden = !playing; });
    stage.classList.toggle("picking", !playing);
  }
  function showPicker() {
    land(); showParts(false);
    $("title").textContent = "Number line"; document.title = "Number line - Math Playground";
    setMode("picker");
  }
  function openPlay(k) {
    settings.nPlay = k; settingChanged("nPlay");
    mode = ""; showParts(true); paintTray();
    $("title").textContent = TITLES[k]; document.title = TITLES[k] + " - Math Playground";
    try { var q = new URLSearchParams(location.search); q.set("play", k); window.history.replaceState(null, "", location.pathname + "?" + q.toString()); } catch (e) { /* ignore */ }
    var st = null;
    try { st = JSON.parse(sessionStorage.getItem(BOARD_STORE + k) || "null"); } catch (e) { /* ignore */ }
    forget();
    if (restore(st)) { setMode(solved ? "solved" : "hop"); fit(); return; }
    if (isSolve()) { setProblem(makeProblem(), true); fit(); return; }
    start = clampN(linkStart != null ? linkStart : 0); hops = []; problem = null; solved = false;
    setMode("hop"); fit();
  }
  document.querySelectorAll("#kinds [data-play]").forEach(function (b) {
    b.addEventListener("click", function () {
      audio(); sfx.pick(); holdLight(1800); openPlay(b.dataset.play);
      speak(isSolve() && !solved ? askWords() : nameOf(b) + ".");
    });
  });
  $("btn-play").addEventListener("click", showPicker);
  checkOwn();
  stage.classList.toggle("portrait", window.innerWidth < window.innerHeight * 1.05);
  if (linkPlay) openPlay(linkPlay); else showPicker();

  window.__nl = {
    settings: settings, hop: hop, goTo: goTo, undo: undo, describe: describe, parse: parseOwn, url: shareUrl, make: makeProblem,
    problem: function (a, d) { setProblem({ a: a, d: d }, true); },
    get mode() { return mode; }, get pos() { return pos(); }, get start() { return start; }, get hops() { return hops; }, get asked() { return problem; }, get solved() { return solved; },
    x: function (n) { var r = $("board").getBoundingClientRect(); return { x: r.left + X(n), y: r.top + V.y + 40 }; },
    scan: function () { return { on: scan.on, i: scan.i, items: scan.items.map(nameOf) }; }
  };
})();
