/* Note Catcher: read notes on the treble clef and the bass clef (F clef).
   Modes: learn (memory tricks), name (name the note), spell (notes spell a word).
   Notes are counted in "steps" on the staff: p = 0 is the bottom line, 1 the space above it, and so on;
   lines are the even steps 0, 2, 4, 6, 8. Sounds are made with Web Audio; nothing is recorded or sent. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var root = document.documentElement;
  var params = new URLSearchParams(location.search);
  var LETTERS = "CDEFGAB";
  var SEMI = [0, 2, 4, 5, 7, 9, 11];

  // Clef outlines from the Noto Music font (SIL Open Font License), drawn as paths so they look
  // the same on every device. Font units: 1000 per em; a staff space is about 220 units.
  var TREBLE_PATH = "M314 801Q300 854 291 906Q282 958 282 1012Q282 1059 288.5 1100.5Q295 1142 307 1177Q320 1217 341 1252.5Q362 1288 385.5 1311Q409 1334 427 1334Q451 1334 493 1249Q514 1206 524 1156Q534 1106 534 1049Q534 978 515 907.5Q496 837 459.5 775Q423 713 372 666L407 498Q422 500 432 501Q442 502 447 502Q508 502 556 467.5Q604 433 632.5 377Q661 321 661 254Q661 177 621.5 115.5Q582 54 503 25Q508 8 532 -117Q538 -147 541 -164.5Q544 -182 545 -195Q546 -208 546 -225Q546 -275 521.5 -314.5Q497 -354 455.5 -376Q414 -398 363 -398Q311 -398 271 -378.5Q231 -359 208 -324.5Q185 -290 185 -245Q185 -197 211.5 -165Q238 -133 287 -133Q329 -133 355.5 -163.5Q382 -194 382 -236Q382 -272 357 -299Q332 -326 292 -326H282Q308 -365 364 -365Q433 -365 472 -320Q511 -275 511 -205Q511 -188 507 -159.5Q503 -131 493 -91Q483 -51 477.5 -25Q472 1 470 12Q436 2 390 2Q304 2 222 52Q142 102 96 184Q50 266 50 361Q50 451 91 530Q132 609 192.5 675Q253 741 314 801ZM341 826Q364 838 390 870.5Q416 903 440 945Q464 987 479 1029.5Q494 1072 494 1106Q494 1142 483 1163Q472 1184 445 1184Q421 1184 398.5 1162Q376 1140 358.5 1103.5Q341 1067 331 1022Q321 977 321 930Q321 898 327.5 872Q334 846 341 826ZM495 55Q593 97 593 227Q593 270 571 305.5Q549 341 512 362Q475 383 429 383ZM398 379Q371 373 347 353.5Q323 334 308.5 306.5Q294 279 294 248Q294 223 307 196.5Q320 170 339 154Q352 142 365 136Q380 129 380 123Q380 120 370 117Q332 126 301.5 151Q271 176 253.5 211.5Q236 247 236 287Q236 330 253.5 370Q271 410 302.5 442Q334 474 374 490L345 641Q229 547 174.5 456.5Q120 366 120 277Q120 212 154 156Q188 100 247 65.5Q306 31 380 31Q400 31 420.5 35Q441 39 464 45Z";
  var BASS_PATH = "M50 123Q216 231 288 301Q336 348 373 408.5Q410 469 431.5 536Q453 603 453 669Q453 728 435 773.5Q417 819 383 845Q349 871 302 871Q284 871 264.5 867Q245 863 224 855Q181 839 158 813.5Q135 788 135 765Q135 756 143 752Q151 748 158 748Q168 748 183 752Q190 754 196.5 755Q203 756 210 756Q248 756 272 733.5Q296 711 296 674Q296 638 266 612Q236 586 195 586Q146 586 111 617Q76 648 76 697Q76 756 109 802Q142 848 198.5 874Q255 900 324 900Q400 900 460 867Q520 834 555.5 776.5Q591 719 591 646Q591 551 538 464Q511 419 476.5 379Q442 339 389 297.5Q336 256 256 208Q176 160 57 101ZM687 809Q710 809 726 793Q742 777 742 754Q742 731 726 715.5Q710 700 687 700Q664 700 648 715.5Q632 731 632 754Q632 777 648 793Q664 809 687 809ZM687 589Q710 589 726 573Q742 557 742 534Q742 511 726 495.5Q710 480 687 480Q664 480 648 495.5Q632 511 632 534Q632 557 648 573Q664 589 687 589Z";

  var CLEFS = {
    treble: { name: "Treble clef", base: 4 * 7 + 2 /* E4 on the bottom line */,
      lines: ["Every", "Good", "Boy", "Deserves", "Fudge"], linesSay: "Every Good Boy Deserves Fudge",
      spaces: ["F", "A", "C", "E"], spacesSay: "F A C E, spells FACE" },
    bass: { name: "Bass clef", base: 2 * 7 + 4 /* G2 on the bottom line */,
      lines: ["Good", "Boys", "Do", "Fine", "Always"], linesSay: "Good Boys Do Fine Always",
      spaces: ["All", "Cows", "Eat", "Grass"], spacesSay: "All Cows Eat Grass" }
  };
  var WORDS = ["CAB", "BAG", "BED", "BEE", "ADD", "AGE", "ACE", "BAD", "DAD", "FED", "EGG", "DAB", "FAD",
    "CAGE", "CAFE", "FACE", "FADE", "FEED", "DEAF", "BEAD", "BEEF", "DEED", "AGED", "ADDED", "FACED",
    "FADED", "CAGED", "BADGE", "BEADED", "DECADE", "CABBAGE", "BAGGAGE"];

  /* ---------- Settings (this device) ---------- */
  var KEY = "ag-notes";
  var settings = { mode: "learn", clef: "treble", range: "staff", hints: "fade", speed: 0, speedup: true,
    speak: true, sound: true, scan: false, scanSpeed: 2.5, best: 0, fsTipSeen: false };
  try { var saved = JSON.parse(localStorage.getItem(KEY) || "null"); if (saved && typeof saved === "object") Object.assign(settings, saved); } catch (e) { /* ignore */ }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ } }
  if (/^(learn|name|spell)$/.test(params.get("mode") || "")) settings.mode = params.get("mode");
  if (/^(treble|bass|both)$/.test(params.get("clef") || "")) settings.clef = params.get("clef");
  // Switch scanning follows the home page's choice in this tab, like the other games.
  var MENU_SCAN_KEY = "ag-menu-scan";
  try { if (sessionStorage.getItem(MENU_SCAN_KEY) === "1") settings.scan = true; } catch (e) { /* ignore */ }
  if (params.get("scan") === "1") settings.scan = true;
  if (params.get("scan") === "0") settings.scan = false;
  if (window.FaceSwitch && FaceSwitch.active()) settings.scan = true;
  var reduceMotion = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- Note helpers ---------- */
  function noteAt(clef, p) {
    var d = CLEFS[clef].base + p, oct = Math.floor(d / 7), li = ((d % 7) + 7) % 7;
    var midi = 12 * (oct + 1) + SEMI[li];
    return { clef: clef, p: p, letter: LETTERS[li], octave: oct, freq: 440 * Math.pow(2, (midi - 69) / 12) };
  }
  function rangeSteps() {
    var lo = settings.range === "ledger" ? -2 : settings.range === "near" ? -1 : 0;
    var out = []; for (var p = lo; p <= 8 - lo; p++) out.push(p); return out;
  }
  function trickWord(clef, p) {
    var c = CLEFS[clef];
    if (p >= 0 && p <= 8) return p % 2 === 0 ? c.lines[p / 2] : c.spaces[(p - 1) / 2];
    return "";
  }
  function placeName(p) {
    if (p < -1) return "on a ledger line below the staff";
    if (p === -1) return "just below the staff";
    if (p > 9) return "on a ledger line above the staff";
    if (p === 9) return "just above the staff";
    return p % 2 === 0 ? "on line " + (p / 2 + 1) : "in space " + ((p + 1) / 2);
  }
  function hintFor(n) {
    if (n.p < 0) return "Start on the bottom line, " + noteAt(n.clef, 0).letter + ", and count down the alphabet one step at a time.";
    if (n.p > 8) return "Start on the top line, " + noteAt(n.clef, 8).letter + ", and count up the alphabet one step at a time.";
    var c = CLEFS[n.clef];
    return n.p % 2 === 0 ? "Lines: " + c.linesSay + "." : "Spaces: " + c.spacesSay + ".";
  }
  function pickClef() { return settings.clef === "both" ? (Math.random() < 0.5 ? "treble" : "bass") : settings.clef; }

  /* ---------- Sound ---------- */
  var Ctx = window.AudioContext || window.webkitAudioContext, ctx = null, master = null;
  var clockCheck = { t: 0, wall: 0 };
  function makeCtx() {
    ctx = new Ctx(); master = ctx.createGain(); master.gain.value = 0.7; master.connect(ctx.destination);
    clockCheck = { t: 0, wall: 0 };
  }
  // Keep the sound engine going. iPads pause it ("interrupted") when the voice speaks, after sleep,
  // or when another app plays sound, and sometimes leave it "running" with its clock stopped.
  function audio() {
    if (!Ctx) return null;
    if (!ctx || ctx.state === "closed") makeCtx();
    if (ctx.state !== "running") { try { var r = ctx.resume(); if (r && r.catch) r.catch(function () {}); } catch (e) { /* ignore */ } }
    else {
      var now = performance.now();
      if (clockCheck.wall && now - clockCheck.wall > 1000 && ctx.currentTime === clockCheck.t) {
        try { ctx.close(); } catch (e) { /* ignore */ }
        makeCtx();
      }
      clockCheck = { t: ctx.currentTime, wall: now };
    }
    return ctx;
  }
  function tone(freq, when, dur, type, vol) {
    var a = audio(); if (!a || !settings.sound) return;
    lastSound = performance.now();
    if (a.state !== "running") {
      // Play it as soon as the engine is awake again, instead of into a paused engine.
      var r = null; try { r = a.resume(); } catch (e) { /* ignore */ }
      if (r && r.then) { r.then(function () { if (a.state === "running") toneNow(a, freq, when, dur, type, vol); }, function () {}); return; }
    }
    toneNow(a, freq, when, dur, type, vol);
  }
  function toneNow(a, freq, when, dur, type, vol) {
    var t = a.currentTime + (when || 0), o = a.createOscillator(), g = a.createGain();
    o.type = type || "triangle"; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.35, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (dur || 1.2));
    o.connect(g); g.connect(master); o.start(t); o.stop(t + (dur || 1.2) + 0.05);
  }
  // A soft piano-like note: a triangle with a quiet higher partial.
  function playNote(n, when) { tone(n.freq, when, 1.3, "triangle", 0.4); tone(n.freq * 2, when, 0.6, "sine", 0.07); }
  function playWrong() { tone(150, 0, 0.25, "sine", 0.3); tone(110, 0.09, 0.3, "sine", 0.25); }
  function playYay() { [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) { tone(f, 0.12 * i, 0.5, "sine", 0.22); }); }

  var speakQueue = null, lastSound = 0, speakTimer = 0;
  var SAY_LETTER = { A: "eh", B: "bee", C: "see", D: "dee", E: "ee", F: "eff", G: "gee" }; // "ay" was read as "eye"
  function say(text) {
    if (!settings.speak || !window.speechSynthesis) return;
    try {
      speechSynthesis.cancel();
      // Say single letters by their names, so voices don't say "capital A".
      text = String(text).replace(/\b([A-G])\b/g, function (m, L) { return SAY_LETTER[L]; });
      var u = new SpeechSynthesisUtterance(text); u.rate = 0.95; u.lang = "en-US";
      // When the voice finishes, wake the sound engine again (the iPad pauses it for speech).
      u.onend = u.onerror = function () { if (ctx && ctx.state !== "running") audio(); };
      speakQueue = u;
      // Let a note that just started ring first, so the voice does not cut it off.
      clearTimeout(speakTimer);
      var wait = performance.now() - lastSound < 400 ? 450 : 0;
      if (wait) speakTimer = setTimeout(function () { speechSynthesis.speak(u); }, wait); else speechSynthesis.speak(u);
    } catch (e) { /* ignore */ }
  }
  function announce(text) { var l = $("live"); l.textContent = ""; setTimeout(function () { l.textContent = text; }, 30); }

  /* ---------- Staff drawing ---------- */
  var BASE_Y = 150, HALF = 10, K = 20 / 220;
  function yOf(p) { return BASE_Y - p * HALF; }
  function clefSvg(clef) {
    if (clef === "treble") return '<path class="clef" d="' + TREBLE_PATH + '" transform="translate(12 ' + yOf(2) + ') scale(' + K + ' ' + -K + ') translate(0 -240)"/>';
    return '<path class="clef" d="' + BASS_PATH + '" transform="translate(14 ' + yOf(6) + ') scale(' + K + ' ' + -K + ') translate(0 -644)"/>';
  }
  function noteSvg(n, x, cls, label) {
    var y = yOf(n.p), s = "";
    for (var lp = -2; lp >= n.p; lp -= 2) s += '<line class="ledger" x1="' + (x - 20) + '" x2="' + (x + 20) + '" y1="' + yOf(lp) + '" y2="' + yOf(lp) + '"/>';
    for (lp = 10; lp <= n.p; lp += 2) s += '<line class="ledger" x1="' + (x - 20) + '" x2="' + (x + 20) + '" y1="' + yOf(lp) + '" y2="' + yOf(lp) + '"/>';
    var up = n.p < 4;
    s += '<g class="note ' + (cls || "") + '">' +
      '<ellipse cx="' + x + '" cy="' + y + '" rx="11.5" ry="8.4" stroke="none" transform="rotate(-22 ' + x + ' ' + y + ')"/>' +
      '<line stroke-width="2.2" x1="' + (up ? x + 10.6 : x - 10.6) + '" x2="' + (up ? x + 10.6 : x - 10.6) + '" y1="' + (y + (up ? -2 : 2)) + '" y2="' + (up ? y - 68 : y + 68) + '"/></g>';
    if (label) s += '<text class="note-letter" x="' + x + '" y="' + (up ? y + 30 : y - 22) + '">' + label + '</text>';
    return s;
  }
  function highlightSvg(p) {
    if (p == null || p < -1 || p > 9) return "";
    if (p % 2 === 0) return '<line class="hl-line" x1="86" x2="592" y1="' + yOf(p) + '" y2="' + yOf(p) + '"/>';
    return '<rect class="hl-space" x="86" width="506" y="' + (yOf(p) - HALF + 1.2) + '" height="' + (2 * HALF - 2.4) + '"/>';
  }
  function drawStaff(clef, inner, hitSteps) {
    var s = highlightSvg(view.hl);
    for (var p = 0; p <= 8; p += 2) s += '<line class="st-line" x1="6" x2="594" y1="' + yOf(p) + '" y2="' + yOf(p) + '"/>';
    s += '<line class="end-bar" x1="594" x2="594" y1="' + yOf(8) + '" y2="' + yOf(0) + '"/>';
    s += clefSvg(clef) + inner;
    (hitSteps || []).forEach(function (hp) {
      s += '<rect class="hit scan-item" data-p="' + hp + '" x="80" width="514" y="' + (yOf(hp) - HALF / 2) + '" height="' + HALF + '"/>';
    });
    $("staff").innerHTML = '<title id="staff-label">' + view.label + '</title>' + s;
    // Fit each label's box to its text.
    Array.prototype.forEach.call($("staff").querySelectorAll(".lbl"), function (g) {
      var t = g.querySelector(".lbl-rest"), r = g.querySelector("rect");
      if (t && t.getBBox) { try { var bb = t.getBBox(); r.setAttribute("width", String(bb.x + bb.width + 7 - Number(r.getAttribute("x")))); } catch (e) { /* ignore */ } }
    });
    if (settings.scan) paintScan();
  }

  /* ---------- Memory tricks rows ---------- */
  var view = { hl: null, label: "Music staff" };
  function buildTricks(clef, asButtons) {
    var c = CLEFS[clef];
    function make(list, rowP) {
      return list.map(function (w, i) {
        var p = rowP(i), tag = asButtons ? "button" : "span";
        var cls = "word" + (asButtons ? " scan-item" : "");
        var extra = asButtons ? ' type="button" aria-label="' + w + ', ' + noteAt(clef, p).letter + ', ' + placeName(p) + '"' : "";
        return "<" + tag + ' class="' + cls + '" data-p="' + p + '"' + extra + '><span class="first">' + w.charAt(0) + "</span>" + w.slice(1) + "</" + tag + ">";
      }).join("");
    }
    $("words-lines").innerHTML = make(c.lines, function (i) { return i * 2; });
    $("words-spaces").innerHTML = make(c.spaces, function (i) { return i * 2 + 1; });
  }
  function lightWord(p) {
    Array.prototype.forEach.call(document.querySelectorAll(".word"), function (w) { w.classList.toggle("is-lit", Number(w.dataset.p) === p); });
  }
  function setTrickOpacity(v) {
    var t = $("tricks"); t.style.opacity = String(v);
    t.style.visibility = v <= 0.01 ? "hidden" : "visible";
  }

  /* ---------- Score ---------- */
  var streak = 0, right = 0;
  function showScore() {
    if (settings.mode === "learn") { $("score").textContent = ""; return; }
    $("score").innerHTML = "In a row: <b>" + streak + "</b> &nbsp; Best: " + settings.best + " &nbsp; Right: " + right;
  }
  function addRight(helped) {
    right++;
    if (!helped) { streak++; if (streak > settings.best) { settings.best = streak; save(); } }
    if (!helped && streak > 0 && streak % 5 === 0) cheer(streak + " in a row!");
    showScore();
  }
  function cheer(text) {
    var c = $("cheer"); c.textContent = text; c.classList.remove("is-on"); void c.offsetWidth; c.classList.add("is-on");
    // Take it away after a moment, whatever the animation does (iPads with Reduce Motion skip it).
    clearTimeout(cheer.t);
    cheer.t = setTimeout(function () { c.classList.remove("is-on"); c.textContent = ""; }, 1800);
    playYay(); say(text);
  }
  function bigLetter(text, wrong) { var b = $("big-letter"); b.textContent = text || ""; b.classList.toggle("is-wrong", !!wrong); }

  /* ---------- Letter buttons ---------- */
  (function () {
    var html = "";
    "ABCDEFG".split("").forEach(function (L) { html += '<button type="button" class="letter scan-item" data-letter="' + L + '">' + L + "</button>"; });
    $("letters").innerHTML = html;
  })();
  function letterBtn(L) { return document.querySelector('.letter[data-letter="' + L + '"]'); }
  function resetLetters() { Array.prototype.forEach.call(document.querySelectorAll(".letter"), function (b) { b.className = "letter scan-item"; b.disabled = false; }); }
  function shake(el) { if (!el) return; el.classList.remove("shake"); void el.offsetWidth; el.classList.add("shake"); }

  /* ---------- Hints that fade ---------- */
  var mistakes = 0, helped = false;
  function hintLevel() {
    if (settings.hints === "always") return 1;
    if (settings.hints === "mistake") return mistakes > 0 || helped ? 1 : 0;
    if (mistakes > 0 || helped) return 1;
    return Math.max(0, 1 - streak * 0.2);
  }
  function applyHints(n) {
    setTrickOpacity(hintLevel());
    // First mistake: the line or space lights up on the staff. Second mistake (or "I'm not sure"): the word too.
    lightWord(n && (mistakes > 1 || helped) ? n.p : null);
    view.hl = n && (mistakes > 0 || helped) ? n.p : null;
  }

  /* ---------- Mode: Learn the tricks ---------- */
  var learnP = 0, learnClef = "treble";
  function startLearn() {
    if (settings.clef !== "both") learnClef = settings.clef;
    $("btn-other-clef").hidden = settings.clef !== "both";
    $("btn-other-clef").querySelector("span").textContent = learnClef === "treble" ? "Show bass clef" : "Show treble clef";
    buildTricks(learnClef, true);
    setTrickOpacity(1);
    $("learn-tip").innerHTML = "Lines, bottom to top: <b class=\"tip-line\">" + CLEFS[learnClef].linesSay + "</b>. Spaces: <b class=\"tip-space\">" + CLEFS[learnClef].spacesSay + "</b>.";
    $("prompt").textContent = (settings.clef === "both" ? CLEFS[learnClef].name + ": tap" : "Tap") + " a line or a space to put a note there.";
    showLearn(false);
  }
  function showLearn(sound) {
    var n = noteAt(learnClef, learnP);
    view.hl = learnP; view.label = CLEFS[learnClef].name + ". The note " + n.letter + " is " + placeName(learnP) + ".";
    drawStaff(learnClef, staffLabels(learnClef, learnP) + noteSvg(n, 340, "is-now"), rangeSteps().filter(function (p) { return p >= -2 && p <= 10; }));
    lightWord(learnP);
    bigLetter(n.letter);
    if (sound) {
      playNote(n);
      var w = trickWord(learnClef, learnP);
      say(n.letter + (w && w !== n.letter ? ". " + w : ""));
      announce(n.letter + ", " + placeName(learnP) + (w ? ", " + w : ""));
    }
  }
  // The letter (and memory word) on each line and space: lines on the left, spaces on the right.
  function staffLabels(clef, litP) {
    var s = "";
    rangeSteps().forEach(function (p) {
      if (p < -2 || p > 10) return;
      var n = noteAt(clef, p), w = trickWord(clef, p), line = p % 2 === 0;
      var rest = w && w.length > 1 ? w.slice(1) : "";
      var x = line ? 104 : 410, y = yOf(p), wd = 22 + (rest ? rest.length * 8.4 + 14 : 0);
      s += '<g class="lbl ' + (line ? "lbl-line" : "lbl-space") + (p === litP ? " is-lit" : "") + '" aria-hidden="true">' +
        '<rect x="' + x + '" y="' + (y - 8.5) + '" width="' + wd + '" height="17" rx="6"/>' +
        '<text x="' + (x + 11) + '" y="' + (y + 5.6) + '"><tspan class="lbl-letter" text-anchor="middle">' + n.letter + '</tspan></text>' +
        (rest ? '<text class="lbl-rest" x="' + (x + 23) + '" y="' + (y + 5) + '">' + w + '</text>' : "") + "</g>";
    });
    return s;
  }
  function learnTo(p) {
    var r = rangeSteps(); p = Math.max(r[0], Math.min(r[r.length - 1], p));
    learnP = p; showLearn(true);
  }

  /* ---------- Mode: Name the note ---------- */
  var cur = null, lastP = null, slide = null;
  function newNote() {
    var clef = pickClef(), steps = rangeSteps(), p;
    do { p = steps[Math.floor(Math.random() * steps.length)]; } while (steps.length > 1 && p === lastP && clef === (cur && cur.clef));
    lastP = p; cur = noteAt(clef, p); mistakes = 0; helped = false; resetLetters(); bigLetter("");
    buildTricks(clef, false);
    $("prompt").textContent = settings.clef === "both" ? (clef === "treble" ? "Treble clef. " : "Bass clef. ") + "What is this note?" : "What is this note?";
    view.label = CLEFS[clef].name + ". A note " + placeName(p) + ". What is it?";
    applyHints(cur);
    startSlide();
  }
  function noteX() { return slide ? slide.x : 360; }
  function drawName() { drawStaff(cur.clef, noteSvg(cur, noteX(), mistakes || helped ? "is-now" : "")); }
  function slideSeconds() {
    var s = Number(settings.speed) || 0;
    if (!s || settings.scan || reduceMotion) return 0;
    return settings.speedup ? Math.max(s * 0.45, s * (1 - streak * 0.04)) : s;
  }
  function startSlide() {
    stopSlide();
    var secs = slideSeconds();
    if (secs) slide = { x: 575, start: performance.now(), secs: secs, raf: 0 };
    drawName();
    if (slide) slide.raf = requestAnimationFrame(stepSlide);
  }
  function stepSlide(now) {
    if (!slide || openPanel) { if (slide) slide.raf = requestAnimationFrame(stepSlide); if (slide) slide.start += 16; return; }
    var t = (now - slide.start) / (slide.secs * 1000);
    slide.x = 575 - (575 - 105) * Math.min(1, t);
    drawName();
    if (t >= 1) { missed(); return; }
    slide.raf = requestAnimationFrame(stepSlide);
  }
  function stopSlide() { if (slide) cancelAnimationFrame(slide.raf); slide = null; }
  function missed() {
    stopSlide(); streak = 0; showScore(); playWrong();
    helped = true; applyHints(cur); drawName();
    var b = letterBtn(cur.letter); b.classList.add("is-show");
    bigLetter(cur.letter, true);
    $("prompt").textContent = "It got away! It was " + cur.letter + ". Tap " + cur.letter + ".";
    say("It was " + cur.letter);
  }
  function answerName(L) {
    if (!cur) return;
    var b = letterBtn(L);
    if (b.classList.contains("is-right")) return;
    if (L === cur.letter) {
      stopSlide();
      b.classList.add("is-right"); playNote(cur); bigLetter(L);
      var w = trickWord(cur.clef, cur.p);
      say(L + (w && w !== L && (mistakes || helped || hintLevel() > 0.5) ? ". " + w : ""));
      announce("Yes! " + L + ".");
      addRight(mistakes > 0 || helped);
      var wasHelped = mistakes > 0 || helped;
      $("prompt").textContent = wasHelped ? "Yes, " + L + "! Next one..." : "Yes! " + L + "!";
      Array.prototype.forEach.call(document.querySelectorAll(".letter"), function (x) { x.disabled = true; });
      busy = true;
      setTimeout(function () { busy = false; newNote(); restartScan(true); }, wasHelped ? 1600 : 1000);
    } else {
      if (b.classList.contains("is-wrong")) return;
      mistakes++; b.classList.add("is-wrong"); shake(b); playWrong();
      if (!helped) { streak = 0; showScore(); }
      applyHints(cur); drawName();
      $("prompt").textContent = "Not " + L + ". " + hintFor(cur);
      say("Not " + L + ". " + hintFor(cur));
      announce("Not " + L + ". " + hintFor(cur));
      if (mistakes >= 2) letterBtn(cur.letter).classList.add("is-show");
    }
  }
  function showMe() {
    var n = settings.mode === "spell" ? spellNote() : cur;
    if (!n) return;
    helped = true;
    if (settings.mode === "name") { streak = 0; showScore(); stopSlide(); drawName(); } else drawSpell();
    applyHints(n);
    if (settings.mode === "name") drawName(); else drawSpell();
    letterBtn(n.letter).classList.add("is-show");
    $("prompt").textContent = "It's " + n.letter + ". " + hintFor(n);
    say(n.letter + ". " + hintFor(n));
    announce("It is " + n.letter + ". " + hintFor(n));
  }

  /* ---------- Mode: Spell a word ---------- */
  var spell = null, lastWord = "";
  function newWord() {
    var w; do { w = WORDS[Math.floor(Math.random() * WORDS.length)]; } while (w === lastWord);
    lastWord = w;
    var clef = pickClef(), steps = rangeSteps();
    var notes = w.split("").map(function (L) {
      var opts = steps.filter(function (p) { return noteAt(clef, p).letter === L; });
      return noteAt(clef, opts[Math.floor(Math.random() * opts.length)]);
    });
    spell = { word: w, clef: clef, notes: notes, i: 0, done: false };
    mistakes = 0; helped = false; resetLetters(); bigLetter("");
    buildTricks(clef, false);
    $("btn-next").hidden = true; $("btn-show").hidden = false;
    $("prompt").textContent = (settings.clef === "both" ? CLEFS[clef].name + ". " : "") + "The notes spell a word. Name each note.";
    view.label = CLEFS[clef].name + ". " + notes.length + " notes spell a word.";
    var s = ""; for (var i = 0; i < notes.length; i++) s += '<span class="slot"></span>';
    $("slots").innerHTML = s;
    spellStep();
  }
  function spellNote() { return spell && !spell.done ? spell.notes[spell.i] : null; }
  function spellX(i) { var n = spell.notes.length, gap = Math.min(72, 440 / Math.max(1, n - 1)); return 340 - gap * (n - 1) / 2 + gap * i + 20; }
  function drawSpell() {
    var s = "";
    spell.notes.forEach(function (n, i) {
      var cls = spell.done || i < spell.i ? "is-done" : i === spell.i ? "is-now" : "";
      s += noteSvg(n, spellX(i), cls, i < spell.i || spell.done ? n.letter : "");
    });
    drawStaff(spell.clef, s);
  }
  function spellStep() {
    var slots = $("slots").children;
    for (var i = 0; i < slots.length; i++) {
      slots[i].className = "slot" + (i < spell.i || spell.done ? " is-done" : i === spell.i ? " is-now" : "");
      slots[i].textContent = i < spell.i || spell.done ? spell.word[i] : "";
    }
    applyHints(spellNote());
    drawSpell();
  }
  function answerSpell(L) {
    var n = spellNote(); if (!n) return;
    var b = letterBtn(L);
    if (L === n.letter) {
      playNote(n); b.classList.add("is-right"); setTimeout(function () { b.classList.remove("is-right"); }, 450);
      addRight(mistakes > 0 || helped);
      spell.i++; mistakes = 0; helped = false; resetLetters();
      if (spell.i >= spell.notes.length) {
        spell.done = true; spellStep(); bigLetter(spell.word);
        spell.notes.forEach(function (x, k) { playNote(x, 0.6 + k * 0.32); });
        setTimeout(function () { say("You spelled " + spell.word.toLowerCase() + "!"); }, 600 + spell.notes.length * 320);
        $("prompt").textContent = "You spelled " + spell.word + "!";
        announce("You spelled " + spell.word);
        $("btn-next").hidden = false; $("btn-show").hidden = true;
        restartScan(true);
      } else {
        say(L); spellStep();
      }
    } else {
      if (b.classList.contains("is-wrong")) return;
      mistakes++; b.classList.add("is-wrong"); shake(b); playWrong();
      if (!helped) { streak = 0; showScore(); }
      spellStep();
      $("prompt").textContent = "Not " + L + ". " + hintFor(n);
      say("Not " + L + ". " + hintFor(n));
      announce("Not " + L + ". " + hintFor(n));
      if (mistakes >= 2) letterBtn(n.letter).classList.add("is-show");
    }
  }

  /* ---------- Switching modes ---------- */
  var busy = false;
  function setMode(m) {
    settings.mode = m; save(); stopSlide(); busy = false;
    Array.prototype.forEach.call(document.querySelectorAll("[data-mode]"), function (b) { b.setAttribute("aria-pressed", String(b.dataset.mode === m)); });
    Array.prototype.forEach.call(document.querySelectorAll("[data-clef]"), function (b) { b.setAttribute("aria-pressed", String(b.dataset.clef === settings.clef)); });
    $("learn-tools").hidden = m !== "learn";
    $("tricks").hidden = m === "learn";
    root.classList.toggle("is-learn", m === "learn");
    $("answers").hidden = m === "learn";
    $("slots").hidden = m !== "spell";
    $("btn-next").hidden = true; $("btn-show").hidden = false;
    $("tricks").classList.toggle("is-buttons", m === "learn");
    if (m === "learn") startLearn(); else if (m === "name") newNote(); else newWord();
    showScore();
    restartScan(true);
  }

  /* ---------- Clicks and keys ---------- */
  $("letters").addEventListener("click", function (e) {
    var b = e.target.closest(".letter"); if (!b || b.disabled) return;
    if (e.detail > 0) b.blur();
    pick(b.dataset.letter);
  });
  function pick(L) {
    audio();
    if (busy) return;
    if (settings.mode === "name") answerName(L); else if (settings.mode === "spell") answerSpell(L);
  }
  $("tricks").addEventListener("click", function (e) {
    var w = e.target.closest("button.word"); if (!w) return;
    if (e.detail > 0) w.blur();
    audio(); learnTo(Number(w.dataset.p));
  });
  $("staff").addEventListener("pointerdown", function (e) {
    var h = e.target.closest && e.target.closest(".hit");
    if (h && settings.mode === "learn") { audio(); learnTo(Number(h.getAttribute("data-p"))); }
  });
  $("btn-other-clef").addEventListener("click", function (e) {
    if (e.detail > 0) this.blur(); audio();
    learnClef = learnClef === "treble" ? "bass" : "treble"; startLearn(); showLearn(true);
  });
  $("btn-hear").addEventListener("click", function (e) {
    if (e.detail > 0) this.blur(); audio();
    if (settings.mode === "spell" && spell) { if (spell.done) spell.notes.forEach(function (x, k) { playNote(x, k * 0.32); }); else playNote(spellNote()); }
    else if (cur) playNote(cur);
  });
  $("btn-show").addEventListener("click", function (e) { if (e.detail > 0) this.blur(); audio(); showMe(); });
  $("btn-next").addEventListener("click", function (e) { if (e.detail > 0) this.blur(); newWord(); restartScan(true); });
  Array.prototype.forEach.call(document.querySelectorAll("[data-mode]"), function (b) {
    b.addEventListener("click", function (e) { if (e.detail > 0) b.blur(); audio(); setMode(b.dataset.mode); });
  });
  Array.prototype.forEach.call(document.querySelectorAll("[data-clef]"), function (b) {
    b.addEventListener("click", function (e) {
      if (e.detail > 0) b.blur(); audio();
      settings.clef = b.dataset.clef; save();
      setMode(settings.mode);
    });
  });

  document.addEventListener("keydown", function (e) {
    if (openPanel) { if (e.key === "Escape") closePanel(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var k = e.key;
    if (settings.scan && (k === " " || k === "Enter")) { e.preventDefault(); if (!e.repeat) scanSelect(); return; }
    if (/^[a-gA-G]$/.test(k) && settings.mode !== "learn") { e.preventDefault(); pick(k.toUpperCase()); return; }
    if (settings.mode === "learn" && (k === "ArrowUp" || k === "ArrowDown")) { e.preventDefault(); audio(); learnTo(learnP + (k === "ArrowUp" ? 1 : -1)); }
  });

  /* ---------- Switch scanning ---------- */
  var scan = { idx: -1, timer: 0, paused: false };
  function scanItems() {
    if (!settings.scan || openPanel) return [];
    return Array.prototype.filter.call(document.querySelectorAll("#play .scan-item"), function (el) {
      return !el.disabled && el.getClientRects().length > 0 && !el.classList.contains("is-wrong");
    });
  }
  function paintScan() {
    Array.prototype.forEach.call(document.querySelectorAll(".is-scan"), function (el) { el.classList.remove("is-scan"); });
    var items = scanItems(); if (!items.length || scan.idx < 0) return;
    items[Math.min(scan.idx, items.length - 1)].classList.add("is-scan");
  }
  function tick() {
    scan.timer = setTimeout(tick, settings.scanSpeed * 1000);
    if (window.FaceSwitch && FaceSwitch.holdsScan && FaceSwitch.holdsScan()) return;
    if (scan.paused || busy) return;
    var items = scanItems(); if (!items.length) return;
    scan.idx = (scan.idx + 1) % items.length; paintScan();
  }
  function restartScan(fromStart) {
    clearTimeout(scan.timer);
    $("btn-pause").hidden = !settings.scan;
    root.classList.toggle("is-paused", scan.paused && settings.scan);
    if (!settings.scan) { scan.idx = -1; paintScan(); return; }
    if (fromStart) scan.idx = 0;
    paintScan();
    scan.timer = setTimeout(tick, settings.scanSpeed * 1000);
  }
  function scanSelect() {
    audio();
    if (scan.paused) { scan.paused = false; $("btn-pause").textContent = "Pause"; restartScan(true); announce("Going again"); return; }
    var items = scanItems(); if (!items.length) return;
    var el = items[Math.min(Math.max(scan.idx, 0), items.length - 1)];
    if (el.id === "btn-pause") {
      scan.paused = true; el.textContent = "Paused: press to go on"; paintScan(); restartScan(false); announce("Paused"); return;
    }
    if (el.classList.contains("letter")) pick(el.dataset.letter);
    else if (el.classList.contains("hit")) learnTo(Number(el.getAttribute("data-p")));
    else el.click();
    // Keep the light where it was, unless the choices changed.
    setTimeout(function () { restartScan(false); }, 30);
  }
  if (window.FaceSwitch && FaceSwitch.setScanner) {
    FaceSwitch.setScanner({
      items: function () { return scanItems(); },
      index: function () { var n = scanItems().length; return n ? Math.min(Math.max(scan.idx, 0), n - 1) : -1; },
      go: function (i) { scan.idx = i; paintScan(); },
      select: function () { scanSelect(); },
      resume: function () { restartScan(false); }
    });
  }

  /* ---------- Teacher panel ---------- */
  var openPanel = null, returnFocus = null;
  function showPanel(id, back) {
    openPanel = $(id); returnFocus = back || document.activeElement; openPanel.hidden = false;
    var h = openPanel.querySelector("h2"); if (h) h.focus();
    paintScan();
  }
  function closePanel() {
    if (!openPanel) return;
    openPanel.hidden = true; openPanel = null;
    if (returnFocus && returnFocus.focus && !root.classList.contains("is-fullscreen")) returnFocus.focus();
    restartScan(true);
  }
  Array.prototype.forEach.call(document.querySelectorAll("[data-close]"), function (b) { b.addEventListener("click", closePanel); });
  Array.prototype.forEach.call(document.querySelectorAll(".overlay"), function (o) { o.addEventListener("click", function (e) { if (e.target === o) closePanel(); }); });
  $("btn-settings").addEventListener("click", function () { showPanel("panel-settings", $("btn-settings")); });
  function sel(id, key, after) {
    var el = $(id); el.value = String(settings[key]);
    el.addEventListener("change", function () { settings[key] = key === "speed" ? Number(el.value) : el.value; save(); if (after) after(); });
  }
  function chk(id, key, after) {
    var el = $(id); el.checked = !!settings[key];
    el.addEventListener("change", function () { settings[key] = el.checked; save(); if (after) after(); });
  }
  sel("set-range", "range", function () { setMode(settings.mode); });
  sel("set-hints", "hints", function () { if (settings.mode !== "learn") applyHints(settings.mode === "spell" ? spellNote() : cur); });
  sel("set-speed", "speed", function () { if (settings.mode === "name") newNote(); });
  chk("set-speedup", "speedup");
  chk("set-speak", "speak");
  chk("set-sound", "sound");
  chk("set-scan", "scan", function () {
    try { sessionStorage.setItem(MENU_SCAN_KEY, settings.scan ? "1" : "0"); } catch (e) { /* ignore */ }
    scan.paused = false; $("btn-pause").textContent = "Pause";
  });
  var ss = $("set-scan-speed");
  ss.value = settings.scanSpeed; $("scan-speed-out").textContent = settings.scanSpeed + " seconds";
  ss.addEventListener("input", function () { settings.scanSpeed = Number(ss.value); save(); $("scan-speed-out").textContent = ss.value + " seconds"; });

  /* ---------- Full screen ---------- */
  function isStandalone() {
    return window.navigator.standalone === true ||
      (window.matchMedia && (matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: fullscreen)").matches));
  }
  function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function fsSupported() { return !!((root.requestFullscreen || root.webkitRequestFullscreen) && (document.fullscreenEnabled || document.webkitFullscreenEnabled)); }
  var pseudoFs = false;
  function fallbackFullscreen() {
    pseudoFs = true; updateFs();
    if (!settings.fsTipSeen && !isStandalone()) { settings.fsTipSeen = true; save(); showPanel("panel-fullscreen", $("btn-exit-fs")); }
  }
  function updateFs() {
    var on = !!fsElement() || pseudoFs, was = root.classList.contains("is-fullscreen");
    root.classList.toggle("is-fullscreen", on);
    $("btn-exit-fs").hidden = !on;
    $("fullscreen-label").textContent = on ? "Exit full screen" : "Full screen";
    if (on && !was) { announce("Full screen. To leave, use the Exit full screen button in the top corner."); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); }
    else if (!on && was) $("btn-fullscreen").focus();
    paintScan();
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
  $("btn-fullscreen").addEventListener("click", function (e) { if (e.detail > 0) this.blur(); toggleFullscreen(); });
  $("btn-exit-fs").addEventListener("click", function (e) { if (e.detail > 0) this.blur(); toggleFullscreen(); });

  // Quiet when the page is hidden.
  document.addEventListener("visibilitychange", function () { if (document.hidden && window.speechSynthesis) speechSynthesis.cancel(); });

  /* ---------- Start ---------- */
  setMode(settings.mode);
  if (isStandalone()) { pseudoFs = true; updateFs(); }

  window.NoteCatcher = {
    state: function () { return { mode: settings.mode, clef: settings.clef, note: cur, spell: spell, learnP: learnP, learnClef: learnClef, streak: streak, right: right, settings: settings }; },
    pick: pick, setMode: setMode, learnTo: learnTo, noteAt: noteAt, showMe: showMe
  };
})();
