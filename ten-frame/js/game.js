/* Ten Frame: a math manipulative that works with one press.
   Activities:
   - Build: every press drops a counter in the next box and says the count. Tap a box to put a
     counter there, tap a counter to flip it to the other colour (two-sided counters).
   - How many?: counters appear (optionally for a quick look), the student picks the number.
   - Make 10 (or 5, or 20): some counters are there; the student fills the frame one press at a
     time ("7 and 3 make 10"), or picks how many more.
   Access: touch, mouse, keyboard, a switch (one press = add, or scanning), face or sound switch
   (shared/face-switch.js), and eye gaze (dwell to press, a teacher setting).
   Settings are saved on this device; link options are for that visit only.
   Test hook: window.__tf */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var root = document.documentElement;
  var STORE = "ten-frame-settings";

  /* ---------- Settings ---------- */
  var settings = {
    size: 10, number: true, smart: false, buttons: "all",
    show: 0, layout: "order", answer: "fill", choices: 3, rounds: 10,
    voice: true, sounds: true, volume: 80, contrast: false, calm: false,
    press: "add", scanSeconds: 2, sayChoices: true, dwell: 0
  };
  try { var saved = JSON.parse(localStorage.getItem(STORE) || "null"); if (saved && typeof saved === "object") Object.assign(settings, saved); } catch (e) { /* ignore */ }

  // Link options: for this visit only.
  var visit = {}, linkAct = "";
  (function readLink() {
    var q = new URLSearchParams(location.search);
    function pick(name, key, allowed, num) {
      if (!q.has(name)) return;
      var v = q.get(name);
      if (allowed.indexOf(v) < 0) return;
      visit[key] = num ? Number(v) : v;
    }
    function flag(name, key) { if (q.has(name)) visit[key] = q.get(name) !== "0"; }
    pick("size", "size", ["5", "10", "20"], true);
    pick("buttons", "buttons", ["all", "addtake", "add"]);
    pick("show", "show", ["0", "1", "2", "3"], true);
    pick("layout", "layout", ["order", "scatter"]);
    pick("answer", "answer", ["fill", "pick"]);
    pick("choices", "choices", ["2", "3", "4"], true);
    pick("rounds", "rounds", ["5", "10", "15"], true);
    pick("press", "press", ["add", "scan"]);
    pick("speed", "scanSeconds", ["1", "1.5", "2", "3", "4", "6"], true);
    pick("dwell", "dwell", ["0", "1", "1.5", "2", "3"], true);
    flag("num", "number"); flag("big", "smart"); flag("voice", "voice"); flag("hc", "contrast"); flag("calm", "calm");
    if (q.get("scan") === "1") visit.press = "scan";
    var a = q.get("act"); if (["build", "howmany", "make"].indexOf(a) >= 0) linkAct = a;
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
    root.classList.toggle("smart", !!settings.smart);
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
  // Each counter plays the next note of a major scale, so the sound climbs as the frame fills.
  var SCALE = [0, 2, 4, 5, 7, 9, 11];
  function noteFor(n) { var k = Math.max(0, n - 1); return 196 * Math.pow(2, (SCALE[k % 7] + 12 * Math.floor(k / 7)) / 12); }
  var sfx = {
    plop: function (n) { var f = noteFor(n); tone(f * 1.6, 0, 0.22, "triangle", 0.3, f); tone(f * 2, 0.01, 0.12, "sine", 0.06); },
    away: function (n) { var f = noteFor(n + 1); tone(f, 0, 0.18, "triangle", 0.2, f * 0.6); },
    flip: function () { tone(700, 0, 0.06, "square", 0.05); tone(900, 0.05, 0.06, "square", 0.04); },
    full: function () { [523, 659, 784, 1047, 1319].forEach(function (f, i) { tone(f, i * 0.09, 0.32, "triangle", 0.2); }); },
    bump: function () { tone(150, 0, 0.18, "sine", 0.22, 90); },
    right: function () { tone(659, 0, 0.25, "triangle"); tone(784, 0.1, 0.25, "triangle"); tone(1047, 0.2, 0.45, "triangle"); },
    fix: function () { tone(392, 0, 0.3, "sine", 0.18); tone(330, 0.18, 0.4, "sine", 0.18); },
    tick: function () { tone(880, 0, 0.06, "sine", 0.08); },
    done: function () { [523, 659, 784, 659, 784, 1047].forEach(function (f, i) { tone(f, i * 0.14, 0.35, "triangle", 0.22); }); }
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
  var speakingUntil = 0;
  function speak(text) {
    say(text);
    if (!settings.voice || !synth || !window.SpeechSynthesisUtterance || vol() === 0 || !text) { speakingUntil = 0; return; }
    try { synth.cancel(); } catch (e) { /* ignore */ }
    var u = new SpeechSynthesisUtterance(text);
    if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = "en";
    u.rate = 0.92; u.volume = vol();
    speakingUntil = Date.now() + 600 + text.length * 70; // a rough guess, in case the browser never says it ended
    u.onend = u.onerror = function () { speakingUntil = 0; };
    synth.speak(u);
  }
  function hush() { speakingUntil = 0; if (synth) { try { synth.cancel(); } catch (e) { /* ignore */ } } }
  function stillSpeaking() { return speakingUntil && Date.now() < speakingUntil; }
  function say(text) { var l = $("live"); l.textContent = ""; setTimeout(function () { l.textContent = text; }, 30); }

  /* ---------- One pausable timer drives the practice activities ---------- */
  var paused = false, timer = null, timerFn = null, timerDue = 0, timerLeft = 0;
  function wait(ms, fn) {
    clearTimeout(timer); timerFn = fn; timerDue = Date.now() + ms;
    if (paused) { timerLeft = ms; return; }
    timer = setTimeout(function () { var f = timerFn; timerFn = null; if (f) f(); }, ms);
  }
  function stopWait() { clearTimeout(timer); timerFn = null; }
  function afterSpeech(ms, fn) {
    var until = Date.now() + 9000;
    wait(ms, function check() {
      if (stillSpeaking() && Date.now() < until) { wait(150, check); return; }
      fn();
    });
  }

  /* ---------- Helpers ---------- */
  function rnd(n) { return Math.floor(Math.random() * n); }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = rnd(i + 1); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function size() { return Number(settings.size) || 10; }
  function frameWord() { return size() === 5 ? "five frame" : size() === 20 ? "two ten frames" : "ten frame"; }

  /* ---------- The frame ---------- */
  var cells = [];          // { el, colour: null | "red" | "yellow" }
  var stack = [];          // cell indexes in the order counters went in (for Take one away)
  var nextColour = "red";

  function buildFrames() {
    var box = $("frames"); box.innerHTML = ""; cells = []; stack = [];
    var n = size(), frames = n === 20 ? 2 : 1, per = n === 5 ? 5 : 10;
    for (var f = 0; f < frames; f++) {
      var fr = document.createElement("div"); fr.className = "frame";
      for (var k = 0; k < per; k++) {
        var i = f * per + k;
        var b = document.createElement("button");
        b.type = "button"; b.className = "cell"; b.dataset.i = i;
        fr.appendChild(b);
        cells.push({ el: b, colour: null });
      }
      box.appendChild(fr);
    }
    box.setAttribute("aria-label", n === 20 ? "Two ten frames" : n === 5 ? "Five frame" : "Ten frame");
    cells.forEach(function (c, i) {
      c.el.addEventListener("click", function () { cellTapped(i); });
      labelCell(i);
    });
    fit();
  }
  function labelCell(i) {
    var c = cells[i];
    c.el.setAttribute("aria-label", "Box " + (i + 1) + ", " + (c.colour ? c.colour + " counter" : "empty"));
  }
  function frameOf(i) { return size() === 20 ? Math.floor(i / 10) : 0; }
  function count() { return cells.filter(function (c) { return c.colour; }).length; }
  function countOf(col) { return cells.filter(function (c) { return c.colour === col; }).length; }
  function firstEmpty() { for (var i = 0; i < cells.length; i++) if (!cells[i].colour) return i; return -1; }

  function putCounter(i, colour, animate) {
    var c = cells[i]; if (!c || c.colour) return false;
    c.colour = colour;
    var d = document.createElement("span");
    d.className = "counter " + colour + (animate ? " drop" : "");
    c.el.innerHTML = ""; c.el.appendChild(d);
    stack.push(i);
    labelCell(i);
    markFull();
    return true;
  }
  function takeCounter(i) {
    var c = cells[i]; if (!c || !c.colour) return;
    c.colour = null;
    var d = c.el.querySelector(".counter");
    if (d && !settings.calm) { d.classList.add("leave"); setTimeout(function () { if (!cells[i] || cells[i].el !== c.el || c.colour) return; c.el.innerHTML = ""; }, 260); }
    else c.el.innerHTML = "";
    var s = stack.indexOf(i); if (s >= 0) stack.splice(s, 1);
    labelCell(i);
    markFull();
  }
  function flipCounter(i) {
    var c = cells[i]; if (!c || !c.colour) return;
    c.colour = c.colour === "red" ? "yellow" : "red";
    var d = c.el.querySelector(".counter");
    if (d) { d.className = "counter " + c.colour + " flipped"; }
    labelCell(i);
  }
  function clearFrame() {
    cells.forEach(function (c) { c.colour = null; c.el.innerHTML = ""; c.el.classList.remove("counting"); });
    stack = [];
    cells.forEach(function (c, i) { labelCell(i); });
    markFull();
  }
  function markFull() {
    var frames = $("frames").querySelectorAll(".frame");
    frames.forEach(function (fr, f) {
      var per = size() === 5 ? 5 : 10, full = true;
      for (var k = 0; k < per; k++) if (!cells[f * per + k] || !cells[f * per + k].colour) { full = false; break; }
      fr.classList.toggle("full", full && phase !== "ask" && phase !== "makepick");
    });
  }
  function frameEl(f) { return $("frames").querySelectorAll(".frame")[f]; }

  /* ---------- The number beside the frame ---------- */
  function showSide() {
    var on = activity === "build" || activity === "make";
    $("side").hidden = !on;
    $("side").classList.toggle("off", !settings.number);
  }
  function paintCount(bump) {
    var n = count(), el = $("count");
    el.textContent = String(n);
    if (bump && !settings.calm) { el.classList.remove("bump"); void el.offsetWidth; el.classList.add("bump"); }
    var s = $("sentence");
    if (activity === "build") {
      var r = countOf("red"), y = countOf("yellow");
      s.innerHTML = r && y && settings.number ? '<span class="r">' + r + '</span> + <span class="y">' + y + "</span>" : "";
    } else if (activity === "make" && round) {
      var added = countOf("yellow");
      s.innerHTML = settings.number ? '<span class="r">' + round.n + '</span> + <span class="y">' + (round.done ? added : (added || "?")) + "</span>" + (round.done ? " = " + size() : "") : "";
    } else s.innerHTML = "";
    $("status").textContent = "";
  }

  // What the frame shows, in words (Tell me, and after each build press for screen readers).
  function describe() {
    var n = count(), cap = size(), r = countOf("red"), y = countOf("yellow");
    if (!n) return "No counters yet.";
    var out = n + ".";
    if (r && y) out += " " + r + " red and " + y + " yellow.";
    if (cap === 20 && n > 10) out += " Ten and " + (n - 10) + " more.";
    else if (cap >= 10 && n > 5 && n < 10 && !(r && y)) out += " Five and " + (n - 5) + " more.";
    if (n === cap) out += " The frame is full!";
    else out += " " + (cap - n) + " more make" + (cap - n === 1 ? "s " : " ") + cap + ".";
    return out;
  }

  /* ---------- Activities ---------- */
  var activity = "", phase = "start", round = null, session = null;

  function setPrompt(text, pill) {
    $("prompt-text").textContent = text || "";
    $("step-pill").textContent = pill || "";
  }
  function showOnly(id) {
    ["build-btns", "pick-btns", "fill-btns"].forEach(function (x) { $(x).hidden = x !== id; });
  }
  function enterPlay(act) {
    activity = act;
    $("start").hidden = true; $("summary").hidden = true; $("play").hidden = false;
    $("btn-menu").hidden = false;
    $("btn-pause").hidden = act === "build";
    buildFrames(); showSide(); paintCount(false);
    if (act === "build") startBuild(); else newSession();
  }
  function makeName() { return "Make " + size(); }

  // ----- Build -----
  function startBuild() {
    phase = "build"; round = null; session = null;
    nextColour = "red"; paintColourBtn();
    setPrompt("", "");
    showOnly("build-btns");
    var b = settings.buttons;
    $("btn-take").hidden = b === "add";
    $("btn-colour").hidden = b !== "all";
    $("btn-tell").hidden = b !== "all";
    $("btn-clear").hidden = b !== "all";
    $("progress").innerHTML = "";
    cells.forEach(function (c) { c.el.disabled = false; });
    paintCount(false);
    resetScan();
  }
  function paintColourBtn() {
    $("colour-now").classList.toggle("yellow", nextColour === "yellow");
    $("colour-label").textContent = "Colour: " + nextColour;
  }
  function buildAdd(i) {
    if (i == null) i = firstEmpty();
    if (i < 0) { sfx.bump(); speak("The frame is full. " + count() + "."); return; }
    putCounter(i, nextColour, true);
    var n = count();
    sfx.plop(n); paintCount(true);
    var full = n === size(), tenDone = size() === 20 && n === 10 && countInFrame(0) === 10;
    if (full) {
      setTimeout(function () { sfx.full(); }, 180);
      speak(n + "! " + (size() === 20 ? "Twenty! Two full tens." : size() === 5 ? "The five frame is full!" : "Ten! The ten frame is full!"));
      for (var f = 0; f < (size() === 20 ? 2 : 1); f++) burst(frameEl(f));
    } else if (tenDone) {
      setTimeout(function () { sfx.full(); }, 180);
      speak("10! One full ten."); burst(frameEl(0));
    } else speak(String(n));
  }
  function countInFrame(f) { var per = size() === 5 ? 5 : 10, k = 0; for (var i = f * per; i < f * per + per; i++) if (cells[i] && cells[i].colour) k++; return k; }
  function buildTake() {
    if (!stack.length) { sfx.bump(); speak("No counters to take away. 0."); return; }
    var i = stack[stack.length - 1];
    takeCounter(i);
    var n = count(); sfx.away(n); paintCount(true);
    speak(String(n));
  }
  function cellTapped(i) {
    if (paused || openPanel) return;
    var c = cells[i];
    if (phase === "build") {
      if (c.colour) {
        flipCounter(i); sfx.flip(); paintCount(false);
        var r = countOf("red"), y = countOf("yellow");
        speak(c.colour + ". " + (r && y ? r + " red and " + y + " yellow." : count() + "."));
      } else buildAdd(i);
    } else if (phase === "fill") {
      fillAdd(c.colour ? null : i);
    } else if (phase === "ask" || phase === "makepick") {
      // A tap on the frame while choosing: say what is there again (if it can be seen).
      if (!$("frames").classList.contains("hidden-counters")) speak(phase === "ask" ? "How many?" : "How many more make " + size() + "?");
    }
  }

  // ----- How many? and Make 10 -----
  function newSession() {
    session = { total: Number(settings.rounds) || 10, i: 0, results: [], last: -1 };
    paused = false;
    $("progress").innerHTML = "";
    for (var k = 0; k < session.total; k++) { var d = document.createElement("span"); d.className = "pdot"; $("progress").appendChild(d); }
    nextRound();
  }
  function paintProgress() {
    var dots = $("progress").children;
    for (var k = 0; k < dots.length; k++) {
      var r = session.results[k];
      dots[k].className = "pdot" + (r === true ? " right" : r === false ? " fixed" : k === session.i ? " now" : "");
    }
  }
  function pickN(min, max) {
    var n, tries = 0;
    do { n = min + rnd(max - min + 1); tries++; } while (n === session.last && max > min && tries < 20);
    session.last = n; return n;
  }
  function placeCounters(n, colour, scatter) {
    var idx = [];
    if (!scatter) { for (var i = 0; i < n; i++) idx.push(i); }
    else if (size() === 20 && n > 10) { for (var a = 0; a < 10; a++) idx.push(a); idx = idx.concat(shuffle(range(10, 20)).slice(0, n - 10)); }
    else idx = shuffle(range(0, Math.min(size(), 10))).slice(0, n);
    idx.forEach(function (i) { putCounter(i, colour, true); });
    stack = idx.slice();
  }
  function range(a, b) { var out = []; for (var i = a; i < b; i++) out.push(i); return out; }
  function choicesFor(answer, min, max) {
    var k = Math.max(2, Math.min(4, Number(settings.choices) || 3));
    var opts = [answer], d = 1;
    while (opts.length < k && d < 30) {
      [answer + d, answer - d].forEach(function (v) { if (opts.length < k && v >= min && v <= max && opts.indexOf(v) < 0 && Math.random() < 0.8) opts.push(v); });
      d++;
    }
    for (var v = min; opts.length < k && v <= max; v++) if (opts.indexOf(v) < 0) opts.push(v);
    return opts.sort(function (a, b) { return a - b; });
  }
  function showChoices(list) {
    var box = $("choices"); box.innerHTML = "";
    list.forEach(function (v) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "btn choice"; b.textContent = String(v); b.dataset.v = v;
      b.addEventListener("click", function (e) { e.stopPropagation(); choose(v, b); });
      box.appendChild(b);
    });
    $("btn-unsure").disabled = false;
    showOnly("pick-btns");
  }

  function nextRound() {
    stopWait(); hush();
    if (session.i >= session.total) { endSession(); return; }
    phase = activity === "howmany" ? "ask" : settings.answer === "pick" ? "makepick" : "fill";
    clearFrame();
    $("frames").classList.remove("hidden-counters");
    cells.forEach(function (c) { c.el.classList.remove("counting"); c.el.disabled = false; });
    var pill = "Turn " + (session.i + 1) + " of " + session.total;
    paintProgress();
    if (activity === "howmany") {
      var n = pickN(1, size());
      round = { n: n, firstTry: true };
      placeCounters(n, "red", settings.layout === "scatter");
      sfx.plop(Math.min(n, 8));
      setPrompt("How many?", pill);
      showChoices(choicesFor(n, 1, size()));
      phase = "ask";
      speak("How many?");
      var showFor = Number(settings.show) || 0;
      if (showFor) {
        wait(showFor * 1000, function () {
          $("frames").classList.add("hidden-counters");
          setPrompt("How many did you see?", pill);
        });
      }
      resetScan();
    } else {
      var cap = size();
      var m = pickN(cap === 20 ? 10 : 1, cap - 1);
      round = { n: m, need: cap - m, firstTry: true, done: false };
      placeCounters(m, "red", false);
      paintCount(true);
      if (settings.answer === "pick") {
        phase = "makepick";
        setPrompt("How many more make " + cap + "?", pill);
        showChoices(choicesFor(cap - m, 1, cap - 1));
        speak(m + ". How many more make " + cap + "?");
      } else {
        phase = "fill";
        setPrompt("Fill the frame to make " + cap + "!", pill);
        showOnly("fill-btns");
        speak(m + ". Fill it up to make " + cap + "!");
      }
      resetScan();
    }
  }

  // Make 10 by filling: every press drops a yellow counter.
  function fillAdd(i) {
    if (phase !== "fill" || paused) return;
    if (i == null) i = firstEmpty();
    if (i < 0) return;
    putCounter(i, "yellow", true);
    var n = count();
    sfx.plop(n); paintCount(true);
    if (n < size()) { speak(String(n)); return; }
    phase = "check"; round.done = true; paintCount(false);
    setTimeout(function () { sfx.full(); }, 180);
    for (var f = 0; f < (size() === 20 ? 2 : 1); f++) burst(frameEl(f));
    setPrompt(round.n + " and " + round.need + " make " + size() + "!", $("step-pill").textContent);
    speak(size() + "! " + round.n + " and " + round.need + " make " + size() + ".");
    session.results[session.i] = true;
    paintProgress();
    afterSpeech(1800, function () { session.i++; nextRound(); });
  }

  // Picking a number (How many? and Make 10 by picking). v = null for "I'm not sure".
  function choose(v, btn) {
    if ((phase !== "ask" && phase !== "makepick") || paused) return;
    var answer = phase === "ask" ? round.n : round.need, wasAsk = phase === "ask";
    stopWait(); stopScanTimer();
    $("frames").classList.remove("hidden-counters");
    var buttons = $("choices").querySelectorAll(".choice");
    var right = v === answer;
    phase = "check";
    buttons.forEach(function (b) {
      if (Number(b.dataset.v) === answer) b.classList.add("right");
      else if (b === btn) b.classList.add("wrong");
      b.disabled = true;
    });
    $("btn-unsure").disabled = true;
    paintScanLight(-1);
    session.results[session.i] = right;
    paintProgress();
    if (right) {
      sfx.right();
      var rightBtn = $("choices").querySelector(".right"); if (rightBtn) burst(rightBtn);
      if (wasAsk) {
        var extra = settings.layout === "order" && size() >= 10 && round.n > 5 && round.n < 10 ? " Five and " + (round.n - 5) + " more." :
          settings.layout === "order" && round.n > 10 ? " Ten and " + (round.n - 10) + " more." : "";
        setPrompt("Yes! " + round.n, $("step-pill").textContent);
        speak("Yes! " + round.n + "." + extra);
        afterSpeech(1600, function () { session.i++; nextRound(); });
      } else {
        setPrompt("Yes! " + answer + " more", $("step-pill").textContent);
        speak("Yes! " + answer + " more.");
        afterSpeech(700, function () { fillShow(false); });
      }
    } else {
      sfx.fix();
      if (wasAsk) { setPrompt("Let's count them", $("step-pill").textContent); speak(v == null ? "Let's count them together." : "Let's count them together."); afterSpeech(600, function () { countAlong(0); }); }
      else { setPrompt("Let's fill it and count", $("step-pill").textContent); speak("Let's fill it and count."); afterSpeech(500, function () { fillShow(true); }); }
    }
  }
  // Count the counters one by one, each box lights up as it is said.
  function countAlong(k) {
    var filled = cells.map(function (c, i) { return c.colour ? i : -1; }).filter(function (i) { return i >= 0; });
    cells.forEach(function (c) { c.el.classList.remove("counting"); });
    if (k >= filled.length) {
      setPrompt("There are " + filled.length, $("step-pill").textContent);
      speak("There are " + filled.length + ".");
      afterSpeech(1600, function () { session.i++; nextRound(); });
      return;
    }
    cells[filled[k]].el.classList.add("counting");
    sfx.plop(k + 1);
    speak(String(k + 1));
    afterSpeech(650, function () { countAlong(k + 1); });
  }
  // Make 10, after a pick: the missing counters drop in one by one ("1 more, 2 more...").
  function fillShow(countMore) {
    var i = firstEmpty();
    if (i < 0) {
      round.done = true; paintCount(false);
      sfx.full();
      for (var f = 0; f < (size() === 20 ? 2 : 1); f++) burst(frameEl(f));
      setPrompt(round.n + " and " + round.need + " make " + size() + "!", $("step-pill").textContent);
      speak(round.n + " and " + round.need + " make " + size() + ".");
      afterSpeech(1800, function () { session.i++; nextRound(); });
      return;
    }
    putCounter(i, "yellow", true);
    var added = countOf("yellow");
    sfx.plop(count()); paintCount(true);
    speak(countMore ? added + " more" : String(count()));
    afterSpeech(countMore ? 700 : 550, function () { fillShow(countMore); });
  }

  function endSession() {
    stopWait(); stopScanTimer();
    phase = "summary";
    $("play").hidden = true; $("summary").hidden = false;
    $("btn-pause").hidden = true;
    var right = session.results.filter(function (r) { return r === true; }).length, total = session.total;
    var fillMode = activity === "make" && settings.answer !== "pick";
    $("sum-title").textContent = "Great work!";
    $("sum-big").textContent = fillMode ? "You made " + size() + ", " + total + " times!" : right + " of " + total + " right the first time";
    $("sum-stars").innerHTML = session.results.map(function (r) { return '<i class="' + (r ? "on" : "") + '"></i>'; }).join("");
    sfx.done();
    speak("Great work! " + $("sum-big").textContent + ".");
    $("summary").focus({ preventScroll: true });
    resetScan();
  }
  $("btn-again").addEventListener("click", function () { enterPlay(activity); });
  $("btn-acts").addEventListener("click", function () { showStart(); });

  /* ---------- Start screen ---------- */
  function miniFrame(reds, yellows, ghosts) {
    var cw = 40, pad = 6, W = 5 * cw + pad * 2, H = 2 * cw + pad * 2, out = "";
    out += '<rect x="1" y="1" width="' + (W - 2) + '" height="' + (H - 2) + '" rx="8" fill="var(--frame)"/>';
    for (var i = 0; i < 10; i++) {
      var x = pad + (i % 5) * cw, y = pad + Math.floor(i / 5) * cw;
      out += '<rect x="' + (x + 2) + '" y="' + (y + 2) + '" width="' + (cw - 4) + '" height="' + (cw - 4) + '" rx="4" fill="var(--cell)"/>';
      var cx = x + cw / 2, cy = y + cw / 2;
      if (i < reds) out += '<circle cx="' + cx + '" cy="' + cy + '" r="14" fill="var(--red)" stroke="var(--red-dark)" stroke-width="2.5"/>';
      else if (i < reds + yellows) out += '<circle cx="' + cx + '" cy="' + cy + '" r="14" fill="var(--yellow)" stroke="var(--yellow-dark)" stroke-width="2.5"/>';
      else if (i < reds + yellows + ghosts) out += '<circle cx="' + cx + '" cy="' + cy + '" r="13" fill="none" stroke="var(--muted)" stroke-width="2.5" stroke-dasharray="5 4"/>';
    }
    return '<svg viewBox="0 0 ' + W + " " + H + '">' + out + "</svg>";
  }
  function drawStartArt() {
    document.querySelector('[data-art="build"]').innerHTML = miniFrame(3, 0, 1);
    document.querySelector('[data-art="howmany"]').innerHTML = miniFrame(7, 0, 0);
    document.querySelector('[data-art="make"]').innerHTML = miniFrame(7, 0, 3);
    $("make-name").textContent = makeName();
  }
  function aboutText() {
    var bits = [size() === 5 ? "Five frame" : size() === 20 ? "Two ten frames" : "Ten frame"];
    bits.push(settings.press === "scan" ? "switch scanning" : "a switch press adds a counter");
    if (Number(settings.dwell)) bits.push("eye gaze dwell " + settings.dwell + " s");
    return bits.join(" · ") + ". Change this in Teacher settings.";
  }
  function showStart() {
    stopWait(); hush(); stopScanTimer();
    paused = false; $("paused").hidden = true;
    phase = "start"; activity = ""; round = null; session = null;
    $("start").hidden = false; $("play").hidden = true; $("summary").hidden = true;
    $("btn-menu").hidden = true; $("btn-pause").hidden = true;
    drawStartArt();
    var acts = document.querySelectorAll(".act");
    acts.forEach(function (a) { a.hidden = !!linkAct && a.dataset.act !== linkAct; });
    $("acts").classList.toggle("single", !!linkAct);
    $("start-lead").textContent = linkAct ? "Ready?" : "What shall we do?";
    $("start-about").textContent = aboutText();
    resetScan();
  }
  document.querySelectorAll(".act").forEach(function (a) {
    a.addEventListener("click", function () { audio(); enterPlay(a.dataset.act); });
  });
  $("btn-menu").addEventListener("click", function () { linkAct = ""; showStart(); });

  /* ---------- Build buttons ---------- */
  $("btn-add").addEventListener("click", function () { audio(); buildAdd(); });
  $("btn-take").addEventListener("click", function () { buildTake(); });
  $("btn-colour").addEventListener("click", function () {
    nextColour = nextColour === "red" ? "yellow" : "red"; paintColourBtn(); sfx.flip();
    speak("Next counter: " + nextColour + ".");
  });
  $("btn-tell").addEventListener("click", function () { speak(describe()); });
  $("btn-clear").addEventListener("click", function () {
    clearFrame(); paintCount(true); nextColour = "red"; paintColourBtn();
    sfx.away(1); speak("All clear. 0.");
  });
  $("btn-fill").addEventListener("click", function () { audio(); fillAdd(null); });
  $("btn-unsure").addEventListener("click", function (e) { e.stopPropagation(); choose(null, null); });

  /* ---------- Fit the frame to the screen ---------- */
  function fit() {
    var board = $("board"); if (!board || $("play").hidden) return;
    var W = board.clientWidth, H = board.clientHeight;
    if (!W || !H) return;
    var lf = settings.smart ? 0.08 : 0.06;
    var n = size(), rowsPer = n === 5 ? 1 : 2, frames = n === 20 ? 2 : 1;
    var wu = 5 + 6 * lf + 0.1;
    var hu = frames * (rowsPer + (rowsPer + 1) * lf) + (frames - 1) * 0.3 + 0.1;
    var side = !$("side").hidden;
    var sideW = side ? 2.6 : 0, sideH = side ? 2.0 : 0, gap = side ? 24 : 0;
    var cRow = Math.min((W - gap) / (wu + sideW), H / hu);
    var cCol = Math.min(W / wu, (H - gap) / (hu + sideH));
    var portrait = side && cCol > cRow * 1.08;
    var c = Math.floor(Math.max(28, Math.min(portrait ? cCol : cRow, settings.smart ? 400 : 240)));
    board.classList.toggle("portrait", portrait);
    root.style.setProperty("--cell-size", c + "px");
  }
  window.addEventListener("resize", fit);
  if (window.ResizeObserver) new ResizeObserver(function () { fit(); }).observe($("board"));

  function burst(el) {
    if (settings.calm || !el) return;
    var stage = $("stage"), r = el.getBoundingClientRect(), s = stage.getBoundingClientRect();
    var b = document.createElement("div"); b.className = "burst";
    b.style.left = (r.left - s.left + r.width / 2) + "px"; b.style.top = (r.top - s.top + r.height / 2) + "px";
    for (var i = 0; i < 12; i++) {
      var a = (i / 12) * Math.PI * 2, d = Math.max(80, r.width * (0.4 + Math.random() * 0.25));
      var star = document.createElement("i");
      star.style.setProperty("--dx", Math.cos(a) * d + "px"); star.style.setProperty("--dy", Math.sin(a) * d * 0.7 + "px");
      b.appendChild(star);
    }
    stage.appendChild(b);
    setTimeout(function () { b.remove(); }, 1000);
  }

  /* ---------- Switch scanning ----------
     A light steps across the buttons on screen; a press picks the lit one.
     With "A switch press adds a counter", Build and Make 10 need no light: a press adds a counter.
     Where the student must choose (activities, numbers), the light starts by itself when scanning
     is on (or a face switch is on), otherwise the first press starts it, so touch users never see it. */
  var scan = { timer: null, items: [], i: -1, laps: 0 };
  function autoScan() { return settings.press === "scan" || faceOn; }
  function visible(el) { return el && !el.hidden && !el.disabled && el.offsetParent !== null; }
  function scanList() {
    var list = [];
    if (openPanel || paused) return list;
    if (phase === "start") list = Array.prototype.slice.call(document.querySelectorAll(".act"));
    else if (phase === "build") list = ["btn-add", "btn-take", "btn-colour", "btn-tell", "btn-clear"].map($);
    else if (phase === "ask" || phase === "makepick") list = Array.prototype.slice.call($("choices").querySelectorAll(".choice")).concat([$("btn-unsure")]);
    else if (phase === "summary") list = [$("btn-again"), $("btn-acts")];
    return list.filter(visible);
  }
  function pressAdds() { return (phase === "build" && settings.press !== "scan") || phase === "fill"; }
  function paintScanLight(i) {
    document.querySelectorAll(".is-scan").forEach(function (e) { e.classList.remove("is-scan"); });
    scan.i = i;
    var el = scan.items[i]; if (el) el.classList.add("is-scan");
  }
  function announceScan() {
    var el = scan.items[scan.i]; if (!el) return;
    if (!settings.sayChoices) { sfx.tick(); return; }
    var name = el.classList.contains("act") ? el.querySelector(".act-name").textContent : el.textContent.trim();
    speak(name);
  }
  function scanSpeed() { return Math.max(0.5, (window.FaceSwitch && window.FaceSwitch.scanSeconds()) || Number(settings.scanSeconds) || 2) * 1000; }
  function runScanTimer() { clearInterval(scan.timer); scan.timer = setInterval(scanTick, scanSpeed()); }
  function stopScanTimer() { clearInterval(scan.timer); scan.timer = null; }
  function scanTick() {
    if (paused || openPanel) return;
    if (window.FaceSwitch && window.FaceSwitch.holdsScan()) return; // the face switch moves the light itself
    if (!scan.items.length) return;
    var i = scan.i + 1;
    if (i >= scan.items.length) {
      i = 0; scan.laps += 1;
      if (scan.laps >= 4) { // nobody picked after 4 rounds: stop and wait for a press
        stopScanTimer(); paintScanLight(-1);
        $("scan-hint").textContent = "Press the switch to start the light again.";
        $("scan-hint").hidden = phase === "start" || phase === "summary";
        return;
      }
    }
    paintScanLight(i); announceScan();
  }
  function startLight(first) {
    scan.items = scanList(); scan.laps = 0; $("scan-hint").hidden = true;
    if (!scan.items.length) { paintScanLight(-1); return; }
    if (first) { paintScanLight(0); announceScan(); } else paintScanLight(-1);
    runScanTimer();
  }
  // Called whenever the screen changes: the light starts over on the new buttons.
  function resetScan() {
    stopScanTimer(); scan.items = []; paintScanLight(-1); $("scan-hint").hidden = true;
    if (pressAdds()) return;
    if (autoScan()) setTimeout(function () { if (!scan.timer && !pressAdds()) startLight(false); }, 400);
  }
  function scanSelect() {
    if (paused || openPanel) return;
    if (pressAdds()) { if (phase === "build") buildAdd(); else fillAdd(null); return; }
    if (phase === "check") return;
    if (!scan.timer || scan.i < 0) { // no light yet (or it stopped): start it on the first button
      if (!scan.timer) { startLight(true); return; }
      scan.items = scanList(); paintScanLight(0); announceScan(); runScanTimer(); return;
    }
    var el = scan.items[scan.i]; if (!el || !visible(el)) { startLight(true); return; }
    scan.laps = 0;
    el.click();
    // In Build (scanning) the light stays on the same button, so Add can be pressed again and again.
    if (phase === "build") { scan.items = scanList(); runScanTimer(); }
  }
  if (window.FaceSwitch) window.FaceSwitch.setScanner({
    items: function () { return window.FaceSwitch.mode() === "step" && !pressAdds() ? (scan.items.length ? scan.items : (scan.items = scanList())) : []; },
    index: function () { return scan.i; },
    go: function (i) { paintScanLight(i); announceScan(); },
    select: function () { scanSelect(); },
    resume: function () { if (scan.items.length) runScanTimer(); }
  });
  if (window.FaceSwitch && window.FaceSwitch.setListening) window.FaceSwitch.setListening(function () { return !paused && !openPanel && phase !== "check"; });

  /* ---------- Keyboard and switch ---------- */
  var keyNav = false, numBuf = "", numTimer = null;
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
    if ((e.key === "p" || e.key === "P") && !$("btn-pause").hidden) { togglePause(); e.preventDefault(); return; }
    if (paused) { if (e.key === " " || e.key === "Enter") { e.preventDefault(); if (!e.repeat) togglePause(false); } return; }
    var onButton = e.target && e.target.closest && e.target.closest("button, a, select, input");
    if (e.key === " " || e.key === "Enter") {
      // A keyboard user who tabbed to a button presses it, unless the switch light is running.
      if (onButton && keyNav && e.isTrusted && !scan.timer) return;
      e.preventDefault();
      if (!e.repeat) { audio(); scanSelect(); }
      return;
    }
    if (phase === "build" || phase === "fill") {
      if (e.key === "+" || e.key === "=" || e.key === "ArrowUp") { e.preventDefault(); if (phase === "build") buildAdd(); else fillAdd(null); return; }
      if (phase === "build" && (e.key === "-" || e.key === "ArrowDown" || e.key === "Backspace")) { e.preventDefault(); buildTake(); return; }
    }
    if ((phase === "ask" || phase === "makepick") && /^[0-9]$/.test(e.key)) {
      e.preventDefault();
      numBuf += e.key; clearTimeout(numTimer);
      var opts = Array.prototype.map.call($("choices").querySelectorAll(".choice"), function (b) { return b.dataset.v; });
      var longer = opts.some(function (v) { return v.length > numBuf.length && v.indexOf(numBuf) === 0; });
      var hit = function () { var b = $("choices").querySelector('.choice[data-v="' + numBuf + '"]'); numBuf = ""; if (b) b.click(); };
      if (longer) numTimer = setTimeout(hit, 900); else hit();
      return;
    }
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      var list = scanList(); if (!list.length) return;
      var at = list.indexOf(document.activeElement);
      var next = list[(at + (e.key === "ArrowRight" ? 1 : list.length - 1) + (at < 0 ? 1 : 0)) % list.length];
      if (next) { keyNav = true; next.focus(); e.preventDefault(); }
    }
  });
  // With the light running, a tap on empty space picks the lit button (like a big switch).
  $("stage").addEventListener("click", function (e) {
    if (!scan.timer || paused || phase === "check") return;
    if (e.target.closest && e.target.closest("button, a")) return;
    scanSelect();
  });

  /* ---------- Eye gaze: look at a button to press it ---------- */
  var dwell = { el: null, start: 0, raf: 0, bar: null, used: null };
  function dwellMs() { return (Number(settings.dwell) || 0) * 1000; }
  function dwellTarget(t) {
    if (!t || !t.closest) return null;
    var el = t.closest("button, a.btn");
    if (!el || el.disabled || el.closest(".overlay") || !el.closest("#app, #paused")) return null;
    return el;
  }
  function stopDwell() {
    cancelAnimationFrame(dwell.raf);
    if (dwell.bar) dwell.bar.remove();
    dwell.el = null; dwell.bar = null;
  }
  function dwellFrame() {
    if (!dwell.el) return;
    if (paused && !dwell.el.closest("#paused")) { stopDwell(); return; }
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
    if (!dwellMs() || e.pointerType === "touch" || openPanel) return;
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

  /* ---------- Pause ---------- */
  function togglePause(force) {
    if (phase === "start" || phase === "summary" || activity === "build") { paused = false; return; }
    var on = typeof force === "boolean" ? force : !paused;
    if (on === paused) return;
    paused = on;
    $("paused").hidden = !on;
    $("btn-pause").setAttribute("aria-pressed", on ? "true" : "false");
    $("btn-pause").querySelector("span").textContent = on ? "Go on" : "Pause";
    if (on) {
      hush();
      if (timerFn) { clearTimeout(timer); timerLeft = Math.max(0, timerDue - Date.now()); }
      stopScanTimer();
      say("Paused.");
      if (keyNav) $("btn-resume").focus();
    } else {
      if (timerFn) wait(Math.max(200, timerLeft), timerFn);
      if (phase === "ask") speak("How many?");
      if (phase === "makepick") speak("How many more make " + size() + "?");
      resetScan();
    }
  }
  $("btn-pause").addEventListener("click", function () { togglePause(); });
  $("btn-resume").addEventListener("click", function (e) { e.stopPropagation(); togglePause(false); });

  /* ---------- Teacher settings ---------- */
  var openPanel = null, opener = null, gameChanged = false;
  var GAME_KEYS = ["size", "buttons", "show", "layout", "answer", "choices", "rounds", "press"];
  function showPanel() {
    openPanel = $("panel-settings"); opener = document.activeElement;
    openPanel.hidden = false;
    if (phase !== "start" && phase !== "summary" && activity !== "build") togglePause(true);
    stopScanTimer(); stopDwell();
    $("settings-title").focus();
  }
  function closePanel() {
    if (!openPanel) return;
    openPanel.hidden = true; openPanel = null;
    if (opener && opener.focus && keyNav) opener.focus();
    var changed = gameChanged; gameChanged = false;
    paused = false; $("paused").hidden = true;
    $("btn-pause").setAttribute("aria-pressed", "false"); $("btn-pause").querySelector("span").textContent = "Pause";
    if (phase === "start") { showStart(); return; }
    if (changed) { if (activity) { enterPlay(activity); say("Starting over with the new settings."); } return; }
    if (timerFn) wait(Math.max(200, timerLeft), timerFn);
    showSide(); paintCount(false); fit();
    resetScan();
  }
  document.querySelectorAll("[data-close]").forEach(function (b) { b.addEventListener("click", closePanel); });
  $("panel-settings").addEventListener("click", function (e) { if (e.target === this) closePanel(); });
  $("btn-settings").addEventListener("click", showPanel);

  function bindSelect(id, key, num, after) {
    var el = $(id); el.value = String(settings[key]);
    el.addEventListener("change", function () {
      settings[key] = num ? Number(el.value) : el.value; settingChanged(key);
      if (GAME_KEYS.indexOf(key) >= 0) gameChanged = true;
      if (after) after();
    });
  }
  function bindToggle(id, key, after) {
    var el = $(id); el.checked = !!settings[key];
    el.addEventListener("change", function () { settings[key] = el.checked; settingChanged(key); if (GAME_KEYS.indexOf(key) >= 0) gameChanged = true; if (after) after(); });
  }
  bindSelect("set-size", "size", true);
  bindSelect("set-buttons", "buttons");
  bindSelect("set-show", "show", true);
  bindSelect("set-layout", "layout");
  bindSelect("set-answer", "answer");
  bindSelect("set-choices", "choices", true);
  bindSelect("set-rounds", "rounds", true);
  bindSelect("set-press", "press");
  bindSelect("set-scan-speed", "scanSeconds", true);
  bindSelect("set-dwell", "dwell", true, stopDwell);
  bindToggle("set-number", "number");
  bindToggle("set-smart", "smart", function () { applyLook(); setTimeout(fit, 30); });
  bindToggle("set-voice", "voice"); bindToggle("set-sounds", "sounds");
  bindToggle("set-contrast", "contrast", applyLook); bindToggle("set-calm", "calm", applyLook);
  bindToggle("set-say", "sayChoices");
  var volEl = $("set-volume"); volEl.value = settings.volume;
  volEl.addEventListener("change", function () { settings.volume = Number(volEl.value); settingChanged("volume"); });

  $("btn-link").addEventListener("click", function () {
    var q = new URLSearchParams();
    if ($("set-link-act").checked && activity) q.set("act", activity);
    q.set("size", settings.size);
    q.set("num", settings.number ? "1" : "0");
    if (settings.smart) q.set("big", "1");
    q.set("buttons", settings.buttons);
    q.set("show", settings.show); q.set("layout", settings.layout); q.set("answer", settings.answer);
    q.set("choices", settings.choices); q.set("rounds", settings.rounds);
    q.set("press", settings.press);
    if (settings.press === "scan") q.set("speed", settings.scanSeconds);
    if (Number(settings.dwell)) q.set("dwell", settings.dwell);
    if (!settings.voice) q.set("voice", "0");
    if (settings.contrast) q.set("hc", "1");
    if (settings.calm) q.set("calm", "1");
    var url = location.origin + location.pathname + "?" + q.toString();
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
  showStart();

  window.__tf = {
    settings: settings,
    get phase() { return phase; }, get activity() { return activity; }, get round() { return round; }, get session() { return session; },
    count: count, describe: describe, start: enterPlay,
    add: function () { scanSelect(); },
    choose: function (v) { choose(v, $("choices").querySelector('.choice[data-v="' + v + '"]')); },
    skip: function () { if (timerFn) { var f = timerFn; stopWait(); f(); } },
    scan: function () { return { on: !!scan.timer, i: scan.i, items: scan.items.length }; }
  };
})();
