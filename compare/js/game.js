/* Which Is Bigger? (was "Compare, Check, Fix"): Cover-Copy-Compare for bigger and smaller.
   Each round: LOOK (the answer glows and the voice says it), COVER (the cards flip over),
   PICK (the cards come back, the student picks), CHECK (the answer glows again next to the pick).
   Wrong or "I'm not sure": the student sees the answer, and the same pair is done again (FIX).

   Cards show objects (big and small), groups of dots, dots with numbers, or numbers.
   "Climb the ladder" goes through those four steps, moving up after a run of right-first-time answers.
   A session is a number of pairs or 1 minute; the summary lists the pairs we fixed and a chart of
   right-first-time per session (scores only, kept on this device).

   Links (this visit only, not saved): ?kind=ladder|objects|dots|dotsnum|numbers|mix &start=1-4 &up=3|5|8
   &ask=bigger|smaller|both &max=5|10|20 &gap=far|any|close &choices=2|3 &pairs=5|10|15|20|0 (0 = 1 minute)
   &look=2|3|5|8 &cover=0|1|2|4 &swap=0|1 &words=bigger|more|moreless|most &pics=sg|mulberry|arasaac &scan=1 &voice=0
   &hold=0|0.3|0.5|1|1.5 (hold to choose, seconds)
   Steady touch (shared/steady-touch.js): extra fingers and palms ignored, pick on release, no menus or zoom.
   Test hook: window.__ccf */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var root = document.documentElement;
  var STORE = "compare-check-fix-settings", HISTORY = "compare-check-fix-history";

  /* ---------- Settings ---------- */
  var settings = {
    kind: "ladder", start: 1, up: 5, ask: "bigger", max: 10, gap: "far", choices: 2, words: "bigger",
    pairs: 10, look: 3, cover: 1, swap: true,
    voice: true, sounds: true, volume: 80, contrast: false, calm: false,
    scanning: false, scanSeconds: 2, sayChoices: true, pictures: "sg", hold: 0
  };
  try { var saved = JSON.parse(localStorage.getItem(STORE) || "null"); if (saved && typeof saved === "object") Object.assign(settings, saved); } catch (e) { /* ignore */ }

  // Link options: for this visit only.
  var visit = {};
  (function readLink() {
    var q = new URLSearchParams(location.search);
    function pick(name, key, allowed, num) {
      if (!q.has(name)) return;
      var v = q.get(name);
      if (allowed.indexOf(v) < 0) return;
      visit[key] = num ? Number(v) : v;
    }
    pick("kind", "kind", ["ladder", "objects", "dots", "dotsnum", "numbers", "dice", "tally", "tenframe", "mix"]);
    pick("start", "start", ["1", "2", "3", "4"], true);
    pick("up", "up", ["3", "5", "8"], true);
    pick("ask", "ask", ["bigger", "smaller", "both"]);
    pick("max", "max", ["5", "10", "20"], true);
    pick("gap", "gap", ["far", "any", "close"]);
    pick("choices", "choices", ["2", "3"], true);
    pick("pairs", "pairs", ["0", "5", "10", "15", "20"], true);
    pick("look", "look", ["2", "3", "5", "8"], true);
    pick("cover", "cover", ["0", "1", "2", "4"], true);
    pick("words", "words", ["bigger", "more", "moreless", "most"]);
    pick("pics", "pictures", ["sg", "mulberry", "arasaac"]);
    pick("hold", "hold", ["0", "0.3", "0.5", "1", "1.5"], true);
    if (q.has("swap")) visit.swap = q.get("swap") !== "0";
    if (q.get("scan") === "1") visit.scanning = true;
    if (q.get("voice") === "0") visit.voice = false;
  })();
  var linkKeys = Object.keys(visit);
  Object.assign(settings, visit);

  // Face or sound switch on: one press needs scanning (this visit only).
  var faceOn = !!(window.FaceSwitch && window.FaceSwitch.active());
  var faceScan = faceOn && !settings.scanning;
  if (faceScan) settings.scanning = true;

  function saveSettings() {
    var copy = Object.assign({}, settings);
    try {
      var old = JSON.parse(localStorage.getItem(STORE) || "null") || {};
      linkKeys.forEach(function (k) { if (k in old) copy[k] = old[k]; else delete copy[k]; });
    } catch (e) { /* ignore */ }
    if (faceScan) copy.scanning = false;
    try { localStorage.setItem(STORE, JSON.stringify(copy)); } catch (e) { /* ignore */ }
  }
  function settingChanged(key) {
    // Once the adult changes a setting, it is theirs: stop treating it as a link option.
    var i = linkKeys.indexOf(key); if (i >= 0) linkKeys.splice(i, 1);
    if (key === "scanning") faceScan = false;
    saveSettings();
  }

  function applyLook() {
    root.classList.toggle("hc", !!settings.contrast);
    root.classList.toggle("calm", !!settings.calm);
    root.classList.toggle("juicy", !settings.calm);
  }
  applyLook();

  // Steady touch: first touch wins, pick on release, no menus or zoom; hold to choose is a setting.
  if (window.SteadyTouch) window.SteadyTouch.init({
    zone: document.body,
    targets: "button, a[href]",
    ignore: ".overlay",
    holdTargets: ".card, #btn-unsure",
    hold: function () { return settings.hold; }
  });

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
  function tone(freq, start, dur, type, gain) {
    var c = audio(); if (!c || !settings.sounds || vol() === 0) return;
    var t = c.currentTime + start;
    var o = c.createOscillator(), g = c.createGain();
    o.type = type || "sine"; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime((gain || 0.25) * vol(), t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(c.destination);
    o.start(t); o.stop(t + dur + 0.05);
  }
  var sfx = {
    right: function () { tone(659, 0, .25, "triangle"); tone(784, .1, .25, "triangle"); tone(1047, .2, .45, "triangle"); },
    fix: function () { tone(392, 0, .3, "sine", .2); tone(330, .18, .4, "sine", .2); },
    flip: function () { tone(520, 0, .08, "sine", .08); tone(700, .05, .08, "sine", .06); },
    tick: function () { tone(880, 0, .06, "sine", .08); },
    levelUp: function () { [523, 659, 784, 1047, 1319].forEach(function (f, i) { tone(f, i * .09, .3, "triangle", .2); }); },
    done: function () { [523, 659, 784, 659, 784, 1047].forEach(function (f, i) { tone(f, i * .14, .35, "triangle", .22); }); }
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
    // A rough guess at how long it takes, in case the browser never says it ended.
    speakingUntil = Date.now() + 700 + text.length * 70;
    u.onend = u.onerror = function () { speakingUntil = 0; };
    synth.speak(u);
  }
  function hush() { speakingUntil = 0; if (synth) { try { synth.cancel(); } catch (e) { /* ignore */ } } }
  function stillSpeaking() { return speakingUntil && Date.now() < speakingUntil; }
  function say(text) { var l = $("live"); l.textContent = ""; setTimeout(function () { l.textContent = text; }, 30); }

  /* ---------- One pausable timer drives the game ---------- */
  var paused = false, timer = null, timerFn = null, timerDue = 0, timerLeft = 0;
  function wait(ms, fn) {
    clearTimeout(timer); timerFn = fn; timerDue = Date.now() + ms;
    if (paused) { timerLeft = ms; return; }
    timer = setTimeout(function () { var f = timerFn; timerFn = null; if (f) f(); }, ms);
  }
  function stopWait() { clearTimeout(timer); timerFn = null; }
  // Wait at least ms, and until the voice has finished.
  function afterSpeech(ms, fn) {
    var until = Date.now() + 9000;
    wait(ms, function check() {
      if (stillSpeaking() && Date.now() < until) { wait(200, check); return; }
      fn();
    });
  }

  /* ---------- Pictures ---------- */
  var OBJECTS = [
    { name: "apple", plural: "apples", svg: '<path d="M50 30c-10-8-34-8-36 18-2 24 16 44 28 44 4 0 6-2 8-2s4 2 8 2c12 0 30-20 28-44-2-26-26-26-36-18z" fill="#e23d3d"/><path d="M50 30c0-8 2-16 8-22" stroke="#6b3a1f" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M56 16c8-8 20-6 22-4-4 8-14 10-22 4z" fill="#3fa34d"/><ellipse cx="32" cy="46" rx="6" ry="10" fill="#fff" opacity=".35"/>' },
    { name: "ball", plural: "balls", svg: '<circle cx="50" cy="52" r="42" fill="#2f7fe0"/><path d="M8 52h84M50 10c-18 14-18 70 0 84M50 10c18 14 18 70 0 84" stroke="#fff" stroke-width="5" fill="none"/>' },
    { name: "star", plural: "stars", svg: '<path d="M50 6l12 30 32 2-25 20 9 32-28-18-28 18 9-32L6 38l32-2z" fill="#f5b700" stroke="#c98a00" stroke-width="3" stroke-linejoin="round"/>' },
    { name: "fish", plural: "fish", svg: '<path d="M10 52c14-22 46-30 66-8l14-14v44L76 60C56 82 24 74 10 52z" fill="#ff8a3d"/><circle cx="30" cy="48" r="5" fill="#14213d"/><path d="M48 36c6 10 6 22 0 32" stroke="#e0661c" stroke-width="4" fill="none"/>' },
    { name: "flower", plural: "flowers", svg: '<g fill="#e85aa8"><circle cx="50" cy="24" r="16"/><circle cx="76" cy="44" r="16"/><circle cx="66" cy="74" r="16"/><circle cx="34" cy="74" r="16"/><circle cx="24" cy="44" r="16"/></g><circle cx="50" cy="50" r="14" fill="#f5c400"/>' },
    { name: "house", plural: "houses", svg: '<path d="M10 48 50 12l40 36" fill="#c0392b"/><rect x="18" y="46" width="64" height="46" fill="#f2d39b"/><rect x="42" y="64" width="16" height="28" fill="#7a4a24"/><rect x="24" y="54" width="12" height="12" fill="#7cc4f0"/><rect x="64" y="54" width="12" height="12" fill="#7cc4f0"/>' },
    { name: "tree", plural: "trees", svg: '<rect x="43" y="62" width="14" height="32" rx="3" fill="#8a5a2b"/><circle cx="50" cy="34" r="24" fill="#2e9e4f"/><circle cx="30" cy="50" r="18" fill="#2e9e4f"/><circle cx="70" cy="50" r="18" fill="#2e9e4f"/><circle cx="42" cy="28" r="6" fill="#fff" opacity=".25"/>' },
    { name: "car", plural: "cars", svg: '<path d="M8 66V54l10-4 12-16h36l14 16 12 4v12z" fill="#e23d3d"/><path d="M34 38h14v12H26zM54 38h10l10 12H54z" fill="#bfe6ff"/><circle cx="28" cy="68" r="11" fill="#222"/><circle cx="28" cy="68" r="4.5" fill="#ccc"/><circle cx="72" cy="68" r="11" fill="#222"/><circle cx="72" cy="68" r="4.5" fill="#ccc"/>' },
    { name: "truck", plural: "trucks", svg: '<rect x="6" y="30" width="56" height="38" rx="3" fill="#f5b700"/><path d="M62 42h18l12 14v12H62z" fill="#1e47c2"/><path d="M68 47h10l7 9H68z" fill="#bfe6ff"/><circle cx="24" cy="72" r="10" fill="#222"/><circle cx="24" cy="72" r="4" fill="#ccc"/><circle cx="76" cy="72" r="10" fill="#222"/><circle cx="76" cy="72" r="4" fill="#ccc"/>' },
    { name: "boat", plural: "boats", svg: '<path d="M50 10v56" stroke="#7a4a24" stroke-width="4"/><path d="M53 14l30 44H53z" fill="#fff" stroke="#9fb0d4" stroke-width="2"/><path d="M47 22 22 58h25z" fill="#ff8a3d"/><path d="M8 66h84l-12 20H20z" fill="#c0392b"/><path d="M4 92c8-4 14 4 22 0s14 4 22 0 14 4 22 0 14 4 26 0" stroke="#2f7fe0" stroke-width="4" fill="none"/>' },
    { name: "rocket", plural: "rockets", svg: '<path d="M50 4c16 14 20 34 16 62H34C30 38 34 18 50 4z" fill="#e8ecf5" stroke="#3c4a66" stroke-width="3"/><circle cx="50" cy="36" r="9" fill="#2f7fe0" stroke="#3c4a66" stroke-width="3"/><path d="M34 52 18 74h18zM66 52l16 22H64z" fill="#e23d3d"/><path d="M40 68h20l-10 26z" fill="#f5b700"/>' },
    { name: "sun", plural: "suns", svg: '<g stroke="#f59e0b" stroke-width="6" stroke-linecap="round"><path d="M50 4v14M50 82v14M4 50h14M82 50h14M17 17l10 10M73 73l10 10M17 83l10-10M73 27l10-10"/></g><circle cx="50" cy="50" r="24" fill="#fcd34d" stroke="#f59e0b" stroke-width="3"/>' },
    { name: "heart", plural: "hearts", svg: '<path d="M50 90C20 68 6 52 6 32 6 18 17 8 30 8c9 0 16 5 20 12 4-7 11-12 20-12 13 0 24 10 24 24 0 20-14 36-44 58z" fill="#e8336b"/><ellipse cx="28" cy="28" rx="7" ry="10" fill="#fff" opacity=".35"/>' },
    { name: "balloon", plural: "balloons", svg: '<path d="M50 74c-4 8 4 12 0 22" stroke="#3c4a66" stroke-width="2.5" fill="none"/><ellipse cx="50" cy="38" rx="26" ry="32" fill="#7c3aed"/><path d="M45 70h10l-5-4z" fill="#7c3aed"/><ellipse cx="40" cy="26" rx="6" ry="10" fill="#fff" opacity=".35"/>' },
    { name: "cupcake", plural: "cupcakes", svg: '<path d="M22 54h56l-8 40H30z" fill="#f2a6c9"/><path d="M34 54l2 40M50 54v40M66 54l-2 40" stroke="#d97aa6" stroke-width="3"/><path d="M18 56c-6-14 8-22 16-18 0-12 14-18 22-10 8-6 22 0 20 12 10 0 12 12 6 16z" fill="#fff5e6" stroke="#e8d6b8" stroke-width="2"/><circle cx="50" cy="18" r="7" fill="#e23d3d"/>' },
    { name: "ice cream", plural: "ice creams", svg: '<path d="M30 50h40L50 96z" fill="#e0a85a"/><path d="M36 58l26 14M40 70l18 10M64 58 38 72" stroke="#b97f35" stroke-width="2.5"/><circle cx="50" cy="34" r="20" fill="#f9b4c8"/><circle cx="34" cy="46" r="10" fill="#f9b4c8"/><circle cx="66" cy="46" r="10" fill="#f9b4c8"/><circle cx="56" cy="14" r="5" fill="#e23d3d"/>' },
    { name: "banana", plural: "bananas", svg: '<path d="M18 22c-4 34 18 64 64 60 6 0 6-6 0-8-34 0-50-24-52-52z" fill="#f7d33b" stroke="#c9a400" stroke-width="3" stroke-linejoin="round"/><path d="M16 22l-2-10 10 4z" fill="#6b4a1f"/>' },
    { name: "carrot", plural: "carrots", svg: '<path d="M50 96 32 34h36z" fill="#ff8a3d"/><path d="M40 46h8M44 60h8M46 74h6" stroke="#d9621a" stroke-width="3" stroke-linecap="round"/><path d="M50 34c-4-12-14-20-22-22 8 8 10 16 14 22M50 34c0-12 0-22 0-28M50 34c4-12 14-20 22-22-8 8-10 16-14 22" stroke="#3fa34d" stroke-width="6" fill="none" stroke-linecap="round"/>' },
    { name: "strawberry", plural: "strawberries", svg: '<path d="M50 94C24 76 14 54 18 40c4-12 20-14 32-10 12-4 28-2 32 10 4 14-6 36-32 54z" fill="#e23d3d"/><path d="M30 30 50 20l20 10-10 6-10-4-10 4z" fill="#3fa34d"/><g fill="#ffe08a"><circle cx="36" cy="48" r="2.5"/><circle cx="52" cy="46" r="2.5"/><circle cx="66" cy="50" r="2.5"/><circle cx="42" cy="62" r="2.5"/><circle cx="58" cy="62" r="2.5"/><circle cx="50" cy="76" r="2.5"/></g>' },
    { name: "cat", plural: "cats", svg: '<path d="M20 40 24 10l20 16h12l20-16 4 30c6 30-10 50-30 50S14 70 20 40z" fill="#f2a23c"/><circle cx="38" cy="48" r="5" fill="#14213d"/><circle cx="62" cy="48" r="5" fill="#14213d"/><path d="M46 60h8l-4 5z" fill="#e8336b"/><path d="M50 65c-3 6-10 6-12 2M50 65c3 6 10 6 12 2M8 56l22 4M8 68l22-2M92 56l-22 4M92 68l-22-2" stroke="#14213d" stroke-width="2.5" fill="none" stroke-linecap="round"/>' },
    { name: "dog", plural: "dogs", svg: '<ellipse cx="50" cy="54" rx="28" ry="32" fill="#c98b4e"/><path d="M24 30c-14 0-18 30-8 40 6-6 10-24 8-40zM76 30c14 0 18 30 8 40-6-6-10-24-8-40z" fill="#7a4a24"/><circle cx="40" cy="48" r="5" fill="#14213d"/><circle cx="60" cy="48" r="5" fill="#14213d"/><ellipse cx="50" cy="66" rx="14" ry="10" fill="#f2d39b"/><ellipse cx="50" cy="62" rx="6" ry="4.5" fill="#14213d"/>' },
    { name: "duck", plural: "ducks", svg: '<path d="M14 60c0 18 16 30 40 30s36-12 36-30c-10 6-20 4-28-2 4-6 6-12 4-20-2-14-16-22-28-18-12 4-16 18-10 28-8 4-14 8-14 12z" fill="#fcd34d"/><path d="M26 40 6 42l18 8z" fill="#ff8a3d"/><circle cx="38" cy="34" r="4" fill="#14213d"/><path d="M48 66c10 8 24 6 30-2" stroke="#e0b100" stroke-width="4" fill="none" stroke-linecap="round"/>' },
    { name: "butterfly", plural: "butterflies", svg: '<path d="M48 48C36 18 8 14 8 34s20 22 40 14zM52 48c12-30 40-34 40-14S72 56 52 48zM48 52c-20-4-36 4-32 22s28 10 32-22zM52 52c20-4 36 4 32 22s-28 10-32-22z" fill="#2f7fe0"/><g fill="#fcd34d"><circle cx="28" cy="32" r="6"/><circle cx="72" cy="32" r="6"/><circle cx="32" cy="68" r="5"/><circle cx="68" cy="68" r="5"/></g><rect x="46" y="26" width="8" height="52" rx="4" fill="#14213d"/><path d="M50 26c-4-10-10-14-14-16M50 26c4-10 10-14 14-16" stroke="#14213d" stroke-width="2.5" fill="none" stroke-linecap="round"/>' },
    { name: "snowman", plural: "snowmen", svg: '<circle cx="50" cy="72" r="22" fill="#fff" stroke="#9fb0d4" stroke-width="3"/><circle cx="50" cy="36" r="16" fill="#fff" stroke="#9fb0d4" stroke-width="3"/><rect x="36" y="6" width="28" height="16" fill="#14213d"/><rect x="30" y="20" width="40" height="5" fill="#14213d"/><circle cx="44" cy="34" r="2.5" fill="#14213d"/><circle cx="56" cy="34" r="2.5" fill="#14213d"/><path d="M50 39l12 3-12 3z" fill="#ff8a3d"/><path d="M36 50h28l-4 6H40z" fill="#e23d3d"/><g fill="#14213d"><circle cx="50" cy="64" r="2.5"/><circle cx="50" cy="74" r="2.5"/><circle cx="50" cy="84" r="2.5"/></g>' },
    { name: "mitten", plural: "mittens", svg: '<path d="M30 80V36c0-16 8-26 22-26s22 10 22 28v20l8-10c6-6 14 0 10 8L74 80z" fill="#1b7f4b"/><rect x="26" y="78" width="52" height="16" rx="4" fill="#fff" stroke="#9fb0d4" stroke-width="3"/><path d="M34 40h32M34 52h32" stroke="#fff" stroke-width="4" stroke-dasharray="6 5"/>' },
    { name: "umbrella", plural: "umbrellas", svg: '<path d="M8 50C8 24 28 8 50 8s42 16 42 42c-6-6-12-6-14 0-4-6-10-6-14 0-4-6-10-6-14 0-4-6-10-6-14 0-4-6-10-6-14 0-2-6-8-6-14 0z" fill="#e8336b"/><path d="M50 50v34c0 8-12 8-12 0" stroke="#3c4a66" stroke-width="5" fill="none" stroke-linecap="round"/>' },
    { name: "teddy bear", plural: "teddy bears", svg: '<circle cx="24" cy="22" r="12" fill="#a86b3c"/><circle cx="76" cy="22" r="12" fill="#a86b3c"/><circle cx="50" cy="38" r="28" fill="#a86b3c"/><ellipse cx="50" cy="80" rx="26" ry="18" fill="#a86b3c"/><ellipse cx="50" cy="48" rx="12" ry="9" fill="#e3c19b"/><circle cx="40" cy="32" r="4" fill="#14213d"/><circle cx="60" cy="32" r="4" fill="#14213d"/><ellipse cx="50" cy="44" rx="5" ry="3.5" fill="#14213d"/><ellipse cx="50" cy="82" rx="12" ry="10" fill="#e3c19b"/>' }
  ];
  /* ---------- Picture sets (Teacher settings > Pictures) ----------
     "sg": SG's own pictures (Canva, 600 x 600 WebP, in images/objects/). The default.
     "mulberry": Mulberry Symbols (CC BY-SA, Steve Lee), copied into images/mulberry/ so they always work.
                 Mulberry has no snowman, so that set has 26 objects.
     "arasaac": ARASAAC pictograms (CC BY-NC-SA), looked up on arasaac.org while you play (best match
                for each word). If arasaac.org can't be reached, SG's pictures are used instead.
     The drawings in OBJECTS stay in the code as a last fallback. */
  var NO_MULBERRY = { snowman: true };
  OBJECTS.forEach(function (o) {
    var file = o.name.replace(/ /g, "-");
    o.pics = { sg: "images/objects/" + file + ".webp?v=1" };
    if (!NO_MULBERRY[o.name]) o.pics.mulberry = "images/mulberry/" + file + ".svg?v=1";
  });
  var PIC_SETS = ["sg", "mulberry", "arasaac"];
  var arasaac = { state: "idle", note: "" }; // idle | loading | ready | failed
  function lookUpArasaac() {
    if (arasaac.state !== "idle") return;
    arasaac.state = "loading";
    var api = "https://api.arasaac.org/v1/pictograms/en/";
    var get = function (how, word) {
      return fetch(api + how + "/" + encodeURIComponent(word)).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
    };
    var jobs = OBJECTS.map(function (o) {
      return get("bestsearch", o.name).catch(function () { return get("search", o.name); }).then(function (list) {
        var ok = (list || []).filter(function (x) { return x && x._id && !x.sex && !x.violence; });
        if (ok.length) o.pics.arasaac = "https://static.arasaac.org/pictograms/" + ok[0]._id + "/" + ok[0]._id + "_500.png";
      }).catch(function () { /* this word: none */ });
    });
    Promise.all(jobs).then(function () {
      var found = OBJECTS.filter(function (o) { return o.pics.arasaac; }).length;
      arasaac.state = found >= 10 ? "ready" : "failed";
      arasaac.note = found >= 10 ? "" : "Couldn't reach arasaac.org (the internet or a school filter may block it). Using your pictures for now.";
      objDeck = []; preloaded = {};
      preloadObjects(); paintPicNote();
    });
  }
  function picSet() {
    var set = PIC_SETS.indexOf(settings.pictures) >= 0 ? settings.pictures : "sg";
    if (set === "arasaac") { lookUpArasaac(); if (arasaac.state !== "ready") return "sg"; }
    return set;
  }
  function picFor(o) { return o.pics[picSet()] || null; }
  function objectsInSet() { return OBJECTS.filter(function (o) { return !!picFor(o); }); }
  var preloaded = {};
  function preloadObjects() {
    var set = picSet(); if (preloaded[set]) return; preloaded[set] = true;
    objectsInSet().forEach(function (o) { var im = new Image(); im.decoding = "async"; im.src = picFor(o); });
  }
  var CREDITS = {
    sg: "",
    mulberry: 'Symbols: <a href="https://mulberrysymbols.org" target="_blank" rel="noopener">Mulberry Symbols</a> by Steve Lee, <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA</a>.',
    arasaac: 'Pictograms: Sergio Palao for <a href="https://arasaac.org" target="_blank" rel="noopener">ARASAAC</a>, Government of Aragón, <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noopener">CC BY-NC-SA</a>.'
  };
  function paintPicNote() {
    var want = settings.pictures, used = picSet();
    var note = $("pic-note"), credit = $("pic-credit");
    if (note) note.textContent = want === "arasaac" && arasaac.state === "loading" ? "Looking up ARASAAC symbols..." : (want === "arasaac" ? arasaac.note : "");
    var html = CREDITS[used] || "";
    if (credit) credit.innerHTML = html;
    var sum = $("sum-credit"); if (sum) sum.innerHTML = html;
  }
  var DOT_COLOURS = ["#1e47c2", "#c2185b", "#1b7f4b", "#6a3fc2", "#d35400"];
  var KINDS = ["objects", "dots", "dotsnum", "numbers"]; // the ladder's 4 steps
  var ALL_KINDS = KINDS.concat(["dice", "tally", "tenframe"]); // "A mix" uses all of them
  var KIND_NAMES = { objects: "Objects", dots: "Groups of dots", dotsnum: "Dots with numbers", numbers: "Numbers",
    dice: "Dice", tally: "Tally marks", tenframe: "Ten frames" };
  var QUANTITY = { dots: true, dotsnum: true, dice: true, tally: true, tenframe: true }; // cards you count
  // The biggest number a card type can show (dice: 1 die up to 5 or 6, 2 dice up to 12).
  function kindMax(kind) {
    var max = Number(settings.max) || 10;
    if (kind === "dice") return max <= 5 ? 5 : Math.min(max, 12);
    return max;
  }

  function rnd(n) { return Math.floor(Math.random() * n); }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = rnd(i + 1); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

  /* ---------- Words ---------- */
  /* Words (Teacher settings): bigger/smaller, more/fewer, more/less, most/least.
     Objects always use bigger/smaller. Ten frames use more/fewer when the setting is bigger/smaller.
     With 3 cards: the biggest/smallest, the most/fewest, the most/least. */
  var WORDS = {
    bigger: { two: ["bigger", "smaller"], three: ["the biggest", "the smallest"] },
    more: { two: ["more", "fewer"], three: ["the most", "the fewest"] },
    moreless: { two: ["more", "less"], three: ["the most", "the least"] },
    most: { two: ["the most", "the least"], three: ["the most", "the least"] }
  };
  function wordSet(round) {
    if (round.kind === "objects") return "bigger";
    var w = WORDS[settings.words] ? settings.words : "bigger";
    if (round.kind === "tenframe" && w === "bigger") w = "more";
    return w;
  }
  function wordsFor(round) {
    var set = WORDS[wordSet(round)], pair = round.values.length > 2 ? set.three : set.two;
    return round.ask === "bigger" ? pair[0] : pair[1];
  }
  function tagFor(round) { return wordsFor(round).replace(/^the /, ""); }
  function question(round) {
    var w = wordsFor(round);
    // Counted things "have" more; numbers and objects "are" bigger.
    if (wordSet(round) !== "bigger" && QUANTITY[round.kind]) return "Which has " + w + "?";
    return "Which is " + w + "?";
  }
  function answerIndex(round) {
    var best = 0;
    round.values.forEach(function (v, i) {
      if (round.ask === "bigger" ? v > round.values[best] : v < round.values[best]) best = i;
    });
    return best;
  }
  function modelSentence(round) {
    var w = wordsFor(round), a = round.values[answerIndex(round)];
    if (round.kind === "objects") return "This " + round.obj.name + " is " + w + ".";
    var others = round.values.filter(function (v, i) { return i !== answerIndex(round); });
    if (round.values.length > 2 || /^the /.test(w)) return a + " is " + w + ".";
    return a + " is " + w + " than " + others[0] + ".";
  }
  function describe(round) {
    var w = tagFor(round);
    if (round.kind === "objects") return round.values.length + " " + round.obj.plural + " (" + w + ")";
    var vs = round.values.slice().sort(function (a, b) { return a - b; });
    var list = vs.length > 2 ? vs.slice(0, -1).join(", ") + " and " + vs[vs.length - 1] : vs.join(" and ");
    var unit = { dots: " dots", dice: " on dice", tally: " tally marks", tenframe: " in ten frames" }[round.kind] || "";
    return list + unit + " (" + w + ")";
  }

  /* ---------- Making a round ---------- */
  /* Objects come from a shuffled deck: every object is shown once before any comes back, and a new
     deck never starts with one of the last 10 shown. The last 10 are kept on this device, so a
     reload or a new session doesn't bring them back either. */
  var RECENT_KEY = "compare-check-fix-recent-objects", NO_REPEAT = 10;
  var objDeck = [], recentObjs = [];
  try { var ro = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]"); if (Array.isArray(ro)) recentObjs = ro.slice(-NO_REPEAT); } catch (e) { /* ignore */ }
  var deckSet = "";
  function nextObject() {
    if (deckSet !== picSet()) objDeck = []; // the picture set changed: deal from the new one
    if (!objDeck.length) {
      var pool = objectsInSet(); deckSet = picSet();
      var fresh = shuffle(pool.filter(function (o) { return recentObjs.indexOf(o.name) < 0; }));
      var old = shuffle(pool.filter(function (o) { return recentObjs.indexOf(o.name) >= 0; }));
      objDeck = fresh.concat(old); // the recent ones go last, at least 17 rounds away
    }
    var obj = objDeck.shift();
    recentObjs.push(obj.name); recentObjs = recentObjs.slice(-NO_REPEAT);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(recentObjs)); } catch (e) { /* ignore */ }
    return obj;
  }
  function pickValues(n, max) {
    var tries = 0;
    var far = max <= 5 ? 2 : 3;
    while (tries++ < 400) {
      var vals = [];
      while (vals.length < n) { var v = 1 + rnd(max); if (vals.indexOf(v) < 0) vals.push(v); }
      var s = vals.slice().sort(function (a, b) { return a - b; }), ok = true;
      for (var i = 1; i < s.length; i++) {
        var d = s[i] - s[i - 1];
        if (settings.gap === "far" && d < far) ok = false;
        if (settings.gap === "close" && d > 2) ok = false;
      }
      if (ok) return vals;
    }
    var any = []; while (any.length < n) { var w = 1 + rnd(max); if (any.indexOf(w) < 0) any.push(w); }
    return any;
  }
  function kindNow() {
    if (settings.kind === "ladder") return KINDS[session.step];
    if (settings.kind === "mix") return ALL_KINDS[rnd(ALL_KINDS.length)];
    return settings.kind;
  }
  function makeRound(from) {
    var n = Number(settings.choices) === 3 ? 3 : 2;
    var r = from ? { kind: from.kind, ask: from.ask, values: from.values.slice() } : { kind: kindNow(), ask: settings.ask === "both" ? (Math.random() < .5 ? "bigger" : "smaller") : settings.ask };
    if (!from) {
      if (r.kind === "objects") {
        r.values = n === 3 ? [1, 2, 3] : [1, 3];
        shuffle(r.values);
      } else {
        var last = session.lastKey, tries = 0, vals;
        do { vals = pickValues(n, kindMax(r.kind)); } while (tries++ < 20 && vals.slice().sort().join() === last);
        r.values = vals;
      }
    }
    // Only object rounds use an object; practising a pair we fixed gets a new object too.
    r.obj = r.kind === "objects" ? nextObject() : OBJECTS[0];
    r.colour = DOT_COLOURS[rnd(DOT_COLOURS.length)];
    r.n = r.values.length;
    session.lastKey = r.values.slice().sort().join();
    return r;
  }

  /* ---------- Drawing a card face ---------- */
  function dotsSvg(count, colour) {
    var max = settings.max, cols = 5, rows = Math.max(1, Math.ceil(max / 5));
    if (max <= 5) rows = 1;
    var cell = 20, w = cols * cell, h = rows * cell, out = "";
    for (var i = 0; i < count; i++) {
      var c = i % cols, row = Math.floor(i / cols);
      // Groups of 5 and 10 (ten-frame style); a small gap after each ten.
      var y = row * cell + cell / 2 + (row >= 2 ? 6 : 0);
      out += '<circle cx="' + (c * cell + cell / 2) + '" cy="' + y + '" r="7.5" fill="' + colour + '"/>';
    }
    if (rows > 2) h += 6;
    return '<svg viewBox="0 0 ' + w + " " + h + '" aria-hidden="true" preserveAspectRatio="xMidYMid meet">' + out + "</svg>";
  }
  function svgWrap(w, h, body) {
    return '<svg viewBox="0 0 ' + w + " " + h + '" aria-hidden="true" preserveAspectRatio="xMidYMid meet">' + body + "</svg>";
  }
  // Dice: one die up to 6; over 6, a full 6 and a second die (count on from 6).
  var PIPS = { 1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [2, 0], [0, 2], [2, 2]],
    5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]], 6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]] };
  function dieSvg(x, y, v) {
    var out = '<rect x="' + (x + 2) + '" y="' + (y + 2) + '" width="56" height="56" rx="10" fill="#fff" stroke="#14213d" stroke-width="3.5"/>';
    PIPS[v].forEach(function (p) { out += '<circle cx="' + (x + 14 + p[0] * 16) + '" cy="' + (y + 14 + p[1] * 16) + '" r="5.5" fill="#14213d"/>'; });
    return out;
  }
  function diceSvg(v) {
    if (kindMax("dice") <= 6) return svgWrap(60, 60, dieSvg(0, 0, v));
    if (v <= 6) return svgWrap(60, 130, dieSvg(0, 35, v)); // the same space as two dice, centred
    return svgWrap(60, 130, dieSvg(0, 0, 6) + dieSvg(0, 70, v - 6));
  }
  // Tally marks: groups of five (four lines and one across), two groups to a row.
  function tallySvg(v, colour) {
    var rows = Math.max(1, Math.ceil(kindMax("tally") / 10)), out = "";
    for (var g = 0; g * 5 < v; g++) {
      var inGroup = Math.min(5, v - g * 5), gx = (g % 2) * 60 + 6, gy = Math.floor(g / 2) * 60 + 6;
      for (var i = 0; i < Math.min(4, inGroup); i++) {
        out += '<line x1="' + (gx + 6 + i * 12) + '" y1="' + gy + '" x2="' + (gx + 6 + i * 12) + '" y2="' + (gy + 46) + '" stroke="' + colour + '" stroke-width="5" stroke-linecap="round"/>';
      }
      if (inGroup === 5) out += '<line x1="' + gx + '" y1="' + (gy + 40) + '" x2="' + (gx + 48) + '" y2="' + (gy + 6) + '" stroke="' + colour + '" stroke-width="5" stroke-linecap="round"/>';
    }
    return svgWrap(120, rows * 60, out);
  }
  // Ten frames: 2 rows of 5 boxes, filled left to right, top row first; a second frame for 11 to 20.
  function tenFrameSvg(v, colour) {
    var frames = kindMax("tenframe") > 10 ? 2 : 1, cell = 20, out = "";
    for (var f = 0; f < frames; f++) {
      var y0 = f * 50 + 2;
      out += '<rect x="2" y="' + y0 + '" width="100" height="40" fill="#fff" stroke="#14213d" stroke-width="2.5"/>';
      for (var c = 1; c < 5; c++) out += '<line x1="' + (2 + c * cell) + '" y1="' + y0 + '" x2="' + (2 + c * cell) + '" y2="' + (y0 + 40) + '" stroke="#14213d" stroke-width="2"/>';
      out += '<line x1="2" y1="' + (y0 + 20) + '" x2="102" y2="' + (y0 + 20) + '" stroke="#14213d" stroke-width="2"/>';
      for (var i = 0; i < 10; i++) {
        if (f * 10 + i >= v) break;
        out += '<circle cx="' + (12 + (i % 5) * cell) + '" cy="' + (y0 + 10 + Math.floor(i / 5) * cell) + '" r="7" fill="' + colour + '"/>';
      }
    }
    return svgWrap(104, frames * 50 - 6, out);
  }
  var OBJ_SCALE = { 2: { 1: .42, 3: 1 }, 3: { 1: .38, 2: .66, 3: 1 } };
  function faceHtml(round, v) {
    if (round.kind === "objects") {
      var s = OBJ_SCALE[round.n][v];
      var size = "width:" + (s * 100) + "%;height:" + (s * 100) + "%";
      var src = picFor(round.obj);
      if (src) return '<div class="art"><img src="' + src + '" alt="" draggable="false" style="' + size + '"></div>';
      return '<div class="art"><svg viewBox="0 0 100 100" style="' + size + '" aria-hidden="true">' + round.obj.svg + "</svg></div>";
    }
    if (round.kind === "numbers") return '<span class="numeral">' + v + "</span>";
    if (round.kind === "dice") return '<div class="dots-wrap">' + diceSvg(v) + "</div>";
    if (round.kind === "tally") return '<div class="dots-wrap">' + tallySvg(v, "#14213d") + "</div>";
    if (round.kind === "tenframe") return '<div class="dots-wrap">' + tenFrameSvg(v, round.colour) + "</div>";
    var html = '<div class="dots-wrap">' + dotsSvg(v, round.colour) + "</div>";
    if (round.kind === "dotsnum") html += '<span class="dots-num">' + v + "</span>";
    return html;
  }
  function cardLabel(round, v) {
    if (round.kind === "objects") return (round.n === 3 ? ["small", "middle-sized", "big"][v - 1] : (v === 1 ? "small" : "big")) + " " + round.obj.name;
    if (round.kind === "numbers") return String(v);
    if (round.kind === "dots") return v + (v === 1 ? " dot" : " dots");
    if (round.kind === "dice") return v > 6 ? "two dice, " + v + " dots in all" : "a die showing " + v;
    if (round.kind === "tally") return v + (v === 1 ? " tally mark" : " tally marks");
    if (round.kind === "tenframe") return "ten frame with " + v + (v === 1 ? " dot" : " dots");
    return v + (v === 1 ? " dot, the number " : " dots, the number ") + v;
  }

  /* ---------- Session ---------- */
  var session = null, round = null, phase = "start", cards = [];
  var practicePairs = [];

  function newSession(practice) {
    preloadObjects();
    stopWait(); hush();
    session = {
      step: Math.max(0, Math.min(3, (Number(settings.start) || 1) - 1)), streak: 0,
      done: 0, firstRight: 0, results: [], queue: [], lastKey: "",
      timed: Number(settings.pairs) === 0, total: Number(settings.pairs) || 0,
      playMs: 0, playFrom: 0, kindsUsed: {}
    };
    if (practice && practicePairs.length) {
      // Each pair we fixed, twice, in a mixed-up order.
      session.queue = shuffle(practicePairs.concat(practicePairs).map(function (p) { return p; }));
      if (!session.timed) session.total = session.queue.length;
    }
    $("start").hidden = true; $("summary").hidden = true; $("game").hidden = false;
    $("btn-pause").hidden = false; $("btn-restart").hidden = false;
    buildProgress();
    nextRound();
  }

  function playing() { return phase !== "start" && phase !== "summary"; }
  function clockOn() { if (session && !session.playFrom) session.playFrom = Date.now(); }
  function clockOff() { if (session && session.playFrom) { session.playMs += Date.now() - session.playFrom; session.playFrom = 0; } }
  function playedMs() { return session ? session.playMs + (session.playFrom ? Date.now() - session.playFrom : 0) : 0; }

  function nextRound() {
    if (session.timed ? playedMs() >= 60000 : session.done >= session.total) { endSession(); return; }
    var from = session.queue.length ? session.queue.shift() : null;
    round = makeRound(from);
    round.fixes = 0; round.firstTry = null;
    session.kindsUsed[round.kind] = true;
    round.order = round.values.map(function (v, i) { return i; });
    buildCards();
    paintProgress();
    updateStepPill();
    clockOn();
    look();
  }

  function setPrompt(phaseName, text) {
    $("phase").textContent = phaseName;
    $("prompt-text").textContent = text;
  }

  function look() {
    phase = "look";
    setCovered(false);
    cards.forEach(function (c) { c.el.classList.remove("picked", "right", "faded"); });
    showModel(true);
    setPrompt("Look", modelSentence(round));
    speak(modelSentence(round));
    lockCards(true);
    afterSpeech(settings.look * 1000, cover);
  }

  function cover() {
    phase = "cover";
    showModel(false);
    setCovered(true); sfx.flip();
    setPrompt("Cover", "Remember it!");
    say("The cards are covered.");
    var flipMs = settings.calm ? 0 : 450;
    wait(flipMs + Math.max(300, settings.cover * 1000), function () {
      if (settings.swap) {
        shuffle(round.order);
        buildCards(true);
        cards.forEach(function (c) { c.el.classList.add("covered"); });
      }
      wait(60, pick);
    });
  }

  function pick() {
    phase = "pick";
    setCovered(false); sfx.flip();
    cards.forEach(function (c) { c.el.classList.remove("picked", "right", "faded"); });
    var q = question(round);
    setPrompt("Pick", q);
    speak(q);
    lockCards(false);
    if (settings.scanning) startScan();
    else if (window.SteadyTouch && window.SteadyTouch.pointerRecently(8000)) { /* a touch user: no focus ring */ }
    else if (document.activeElement === document.body || !document.activeElement || document.activeElement.classList.contains("card")) {
      // Keep keyboard users on the cards (no focus ring for touch: :focus-visible decides).
      try { cards[0].el.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
  }

  function choose(valueIndex) {
    if (phase !== "pick" || paused) return;
    stopScan();
    lockCards(true);
    phase = "check";
    var ans = answerIndex(round);
    var picked = valueIndex == null ? null : cardFor(valueIndex);
    if (picked) picked.el.classList.add("picked");
    showModel(true);
    var right = valueIndex === ans;
    if (round.firstTry === null) round.firstTry = right;
    if (right) {
      sfx.right();
      picked.el.classList.add("right");
      burst(picked.el);
      setPrompt("Check", "Yes! " + modelSentence(round));
      speak(praise() + " " + modelSentence(round));
      afterSpeech(1400, finishRound);
    } else {
      sfx.fix();
      round.fixes += 1;
      cards.forEach(function (c) { if (c.v !== ans && c !== picked) c.el.classList.add("faded"); });
      var lead = valueIndex == null ? "Let's look." : "Look.";
      setPrompt("Fix", modelSentence(round) + " Let's do it again.");
      speak(lead + " " + modelSentence(round) + " Let's do it again.");
      afterSpeech(settings.look * 1000, function () {
        if (round.fixes > 2) { finishRound(); return; } // after 3 goes, show it and move on
        cards.forEach(function (c) { c.el.classList.remove("picked", "faded"); });
        cover();
      });
    }
  }
  var PRAISE = ["Yes!", "You got it!", "That's right!", "Great checking!", "Well done!"];
  function praise() { return PRAISE[rnd(PRAISE.length)]; }

  function finishRound() {
    session.done += 1;
    if (round.firstTry) { session.firstRight += 1; session.streak += 1; } else session.streak = 0;
    session.results.push({ firstTry: !!round.firstTry, fixes: round.fixes, kind: round.kind, ask: round.ask, values: round.values.slice(), obj: round.obj, text: describe(round) });
    paintProgress();
    if (settings.kind === "ladder" && session.streak >= settings.up && session.step < 3) {
      session.step += 1; session.streak = 0;
      sfx.levelUp();
      setPrompt("Step up!", "Step " + (session.step + 1) + ": " + KIND_NAMES[KINDS[session.step]]);
      speak("Great work! Next step: " + KIND_NAMES[KINDS[session.step]].toLowerCase() + ".");
      updateStepPill(true);
      afterSpeech(1500, nextRound);
      return;
    }
    wait(500, nextRound);
  }

  function endSession() {
    stopWait(); stopScan(); clockOff();
    phase = "summary";
    var total = session.done, right = session.firstRight;
    var fixed = session.results.filter(function (r) { return !r.firstTry; });
    practicePairs = fixed.map(function (r) { return { kind: r.kind, ask: r.ask, values: r.values, obj: r.obj }; });
    // Save the score (no names) for the chart.
    var entry = { t: Date.now(), right: right, total: total, timed: session.timed, kinds: Object.keys(session.kindsUsed) };
    var hist = loadHistory(); hist.push(entry); hist = hist.slice(-30);
    try { localStorage.setItem(HISTORY, JSON.stringify(hist)); } catch (e) { /* ignore */ }

    $("game").hidden = true; $("summary").hidden = false;
    $("btn-pause").hidden = true;
    $("sum-title").textContent = right === total && total > 0 ? "Super checking!" : "Great work!";
    $("sum-big").textContent = right + " of " + total + " right the first time" + (session.timed ? " in 1 minute" : "") + (settings.kind === "ladder" ? ". Reached step " + (session.step + 1) + "." : ".");
    var ul = $("fixed-list"); ul.innerHTML = "";
    if (!fixed.length) { var li0 = document.createElement("li"); li0.textContent = "None! Every pair was right the first time."; ul.appendChild(li0); }
    fixed.forEach(function (r) {
      var li = document.createElement("li");
      li.textContent = r.text + (r.fixes > 1 ? ", " + r.fixes + " goes" : "");
      ul.appendChild(li);
    });
    $("btn-practise").hidden = !fixed.length;
    drawChart(hist);
    sfx.done();
    speak(right + " right the first time. Great work!");
    $("summary").focus({ preventScroll: true });
    if (settings.scanning) startMenuScan([$("btn-again")].concat(fixed.length ? [$("btn-practise")] : []));
  }

  /* ---------- Cards ---------- */
  function cardFor(valueIndex) { for (var i = 0; i < cards.length; i++) if (cards[i].v === valueIndex) return cards[i]; return null; }
  function buildCards(keepCovered) {
    var box = $("cards"); box.innerHTML = ""; cards = [];
    round.order.forEach(function (vi, pos) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "card" + (keepCovered ? " covered" : "");
      b.setAttribute("aria-label", cardLabel(round, round.values[vi]));
      b.innerHTML = '<span class="flip"><span class="face front">' + faceHtml(round, round.values[vi]) +
        '</span><span class="face back"></span></span><span class="tag">' + tagFor(round) + '</span><span class="you">Your pick</span>';
      b.addEventListener("click", function (e) {
        e.stopPropagation();
        if (phase === "pick") choose(vi);
      });
      box.appendChild(b);
      cards.push({ el: b, v: vi, pos: pos });
    });
    fit();
  }
  function setCovered(on) {
    cards.forEach(function (c) {
      c.el.classList.toggle("covered", on);
      c.el.setAttribute("aria-label", on ? "Covered card" : cardLabel(round, round.values[c.v]));
    });
  }
  function showModel(on) {
    var ans = answerIndex(round);
    cards.forEach(function (c) { c.el.classList.toggle("model", on && c.v === ans); });
  }
  function lockCards(on) {
    cards.forEach(function (c) { c.el.setAttribute("aria-disabled", on ? "true" : "false"); });
    $("btn-unsure").disabled = on;
  }
  function fit() {
    var area = $("cards-area"), n = cards.length || 2;
    var W = area.clientWidth, H = area.clientHeight;
    if (!W || !H) return;
    var gap = Math.max(28, Math.min(64, W * 0.06)), room = 44; // wide gaps: a stray finger lands on nothing // room for the word tags
    // Side by side, or one above the other on a tall narrow screen: whichever gives bigger cards.
    var hRow = Math.min(H - room, ((W - gap * (n - 1)) / n) / 0.8);
    var hCol = Math.min((H - room * n - gap * (n - 1)) / n, W / 0.8);
    var col = hCol > hRow * 1.15;
    var h = Math.max(110, col ? hCol : hRow);
    var w = h * 0.8;
    var box = $("cards");
    box.classList.toggle("stacked", col);
    box.style.setProperty("--gap", (col ? gap + room - 14 : gap) + "px");
    root.style.setProperty("--card-w", Math.floor(w) + "px");
    root.style.setProperty("--card-h", Math.floor(h) + "px");
  }
  window.addEventListener("resize", fit);

  function burst(el) {
    if (settings.calm) return;
    var stage = $("stage"), r = el.getBoundingClientRect(), s = stage.getBoundingClientRect();
    var b = document.createElement("div"); b.className = "burst";
    b.style.left = (r.left - s.left + r.width / 2) + "px"; b.style.top = (r.top - s.top + r.height / 2) + "px";
    for (var i = 0; i < 12; i++) {
      var a = (i / 12) * Math.PI * 2, d = r.width * (0.6 + Math.random() * 0.3);
      var star = document.createElement("i");
      star.style.setProperty("--dx", Math.cos(a) * d + "px"); star.style.setProperty("--dy", Math.sin(a) * d + "px");
      b.appendChild(star);
    }
    stage.appendChild(b);
    setTimeout(function () { b.remove(); }, 1000);
  }

  /* ---------- Progress ---------- */
  function buildProgress() {
    var p = $("progress"); p.innerHTML = "";
    if (session.timed) { p.innerHTML = '<div class="timer"><i id="timer-fill"></i></div>'; return; }
    for (var i = 0; i < session.total; i++) { var d = document.createElement("span"); d.className = "pdot"; p.appendChild(d); }
  }
  function paintProgress() {
    if (session.timed) return;
    var dots = $("progress").children;
    for (var i = 0; i < dots.length; i++) {
      var r = session.results[i];
      dots[i].className = "pdot" + (r ? (r.firstTry ? " right" : " fixed") : (i === session.done ? " now" : ""));
    }
    $("status").textContent = "Pair " + Math.min(session.done + 1, session.total) + " of " + session.total + " · " + session.firstRight + " right the first time";
  }
  setInterval(function () {
    if (!session || !session.timed || !playing()) return;
    var left = Math.max(0, 60000 - playedMs());
    var f = $("timer-fill"); if (f) f.style.transform = "scaleX(" + (left / 60000) + ")";
    $("status").textContent = Math.ceil(left / 1000) + " seconds left · " + session.firstRight + " right the first time";
  }, 250);
  function updateStepPill(flash) {
    var pill = $("step-pill");
    if (settings.kind !== "ladder") { pill.textContent = ""; return; }
    pill.textContent = "Step " + (session.step + 1) + " of 4";
    pill.classList.toggle("level-up", !!flash);
    if (flash) setTimeout(function () { pill.classList.remove("level-up"); }, 2500);
  }

  /* ---------- Chart (right the first time, per session) ---------- */
  function loadHistory() {
    try { var h = JSON.parse(localStorage.getItem(HISTORY) || "[]"); return Array.isArray(h) ? h : []; } catch (e) { return []; }
  }
  function drawChart(hist) {
    var box = $("chart"), list = hist.slice(-12);
    if (!list.length) { box.textContent = "No sessions yet."; return; }
    var W = 520, H = 240, padL = 34, padB = 46, padT = 22, top = 1;
    list.forEach(function (e) { top = Math.max(top, e.total); });
    var bw = (W - padL - 10) / list.length, out = "";
    var stepV = Math.max(1, Math.ceil(top / 4)); top = stepV * Math.ceil(top / stepV);
    for (var gv = 0; gv <= top; gv += stepV) {
      var gy = H - padB - (H - padB - padT) * (gv / top);
      out += '<line x1="' + padL + '" x2="' + W + '" y1="' + gy + '" y2="' + gy + '" stroke="currentColor" stroke-opacity=".18"/>';
      out += '<text x="' + (padL - 6) + '" y="' + (gy + 5) + '" text-anchor="end" font-size="14">' + gv + "</text>";
    }
    list.forEach(function (e, i) {
      var x = padL + i * bw + bw * 0.15, w = bw * 0.7;
      var hTot = (H - padB - padT) * (e.total / top), hR = (H - padB - padT) * (e.right / top);
      var last = i === list.length - 1;
      out += '<rect x="' + x + '" y="' + (H - padB - hTot) + '" width="' + w + '" height="' + hTot + '" rx="4" fill="currentColor" fill-opacity=".12"/>';
      out += '<rect x="' + x + '" y="' + (H - padB - hR) + '" width="' + w + '" height="' + hR + '" rx="4" fill="' + (last ? "var(--glow)" : "var(--right)") + '"/>';
      out += '<text x="' + (x + w / 2) + '" y="' + (H - padB - hTot - 6) + '" text-anchor="middle" font-size="14" font-weight="700">' + e.right + "/" + e.total + "</text>";
      var d = new Date(e.t);
      out += '<text x="' + (x + w / 2) + '" y="' + (H - padB + 18) + '" text-anchor="middle" font-size="13">' + d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) + "</text>";
      if (e.timed) out += '<text x="' + (x + w / 2) + '" y="' + (H - padB + 34) + '" text-anchor="middle" font-size="12">1 min</text>';
    });
    box.innerHTML = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Right the first time in the last ' + list.length + ' sessions: ' +
      list.map(function (e) { return e.right + " of " + e.total; }).join(", ") + '" style="color:var(--fg)">' + out + "</svg>";
  }

  /* ---------- Switch scanning ---------- */
  var scan = { timer: null, items: [], i: -1, laps: 0, menu: false };
  function scanItems() { return cards.map(function (c) { return c.el; }).concat([$("btn-unsure")]); }
  function paintScan() {
    document.querySelectorAll(".is-scan").forEach(function (e) { e.classList.remove("is-scan"); });
    var el = scan.items[scan.i]; if (el) el.classList.add("is-scan");
  }
  function announceScan() {
    var el = scan.items[scan.i]; if (!el) return;
    if (scan.menu) { speak(el.textContent.trim()); return; }
    if (el.id === "btn-unsure") { speak("I'm not sure"); return; }
    var c = cards.filter(function (x) { return x.el === el; })[0];
    if (c && settings.sayChoices && (round.kind === "numbers" || round.kind === "dotsnum")) speak(String(round.values[c.v]));
    else sfx.tick();
  }
  function scanSpeed() { return Math.max(0.5, (window.FaceSwitch && window.FaceSwitch.scanSeconds()) || Number(settings.scanSeconds) || 2) * 1000; }
  function runScanTimer() {
    clearInterval(scan.timer);
    scan.timer = setInterval(scanTick, scanSpeed());
  }
  function scanTick() {
    if (paused) return;
    if (window.FaceSwitch && window.FaceSwitch.holdsScan()) return; // the face switch moves the light itself
    if (stillSpeaking() && scan.i < 0) return;
    scan.i += 1;
    if (scan.i >= scan.items.length) {
      scan.i = 0; scan.laps += 1;
      if (scan.laps >= 4) { // nobody picked after 4 rounds: stop and wait for a press
        clearInterval(scan.timer); scan.timer = null; scan.i = -1; paintScan();
        $("scan-hint").textContent = "Press the switch to start the light again.";
        $("scan-hint").hidden = false;
        return;
      }
    }
    paintScan(); announceScan();
  }
  function startScan() {
    scan.menu = false; scan.items = scanItems(); scan.i = -1; scan.laps = 0;
    $("scan-hint").hidden = true;
    paintScan(); runScanTimer();
  }
  function startMenuScan(items) {
    scan.menu = true; scan.items = items; scan.i = 0; scan.laps = 0;
    paintScan(); runScanTimer();
  }
  function stopScan() {
    clearInterval(scan.timer); scan.timer = null; scan.i = -1; paintScan(); scan.items = [];
  }
  function scanSelect() {
    if (paused || openPanel) return;
    if (phase === "start") { $("btn-start").click(); return; }
    if (!scan.items.length) return;
    if (!scan.timer && scan.i < 0) { // the light had stopped: start it again
      scan.laps = 0; $("scan-hint").hidden = true; scanTick(); runScanTimer(); return;
    }
    var el = scan.items[scan.i]; if (!el) return;
    if (scan.menu) { stopScan(); el.click(); return; }
    el.click();
  }
  if (window.FaceSwitch) window.FaceSwitch.setScanner({
    items: function () { return window.FaceSwitch.mode() === "step" && settings.scanning && !openPanel && !paused ? scan.items : []; },
    index: function () { return scan.i; },
    go: function (i) { scan.i = i; paintScan(); announceScan(); },
    select: function () { scanSelect(); },
    resume: function () { if (scan.items.length) runScanTimer(); }
  });
  if (window.FaceSwitch && window.FaceSwitch.setListening) window.FaceSwitch.setListening(function () { return !paused && !openPanel && (phase === "pick" || phase === "start" || phase === "summary"); });

  /* ---------- Input ---------- */
  $("btn-unsure").addEventListener("click", function (e) { e.stopPropagation(); if (phase === "pick") choose(null); });
  // With scanning on, a tap on the board (not on a card) picks the lit choice.
  $("stage").addEventListener("click", function (e) {
    if (!settings.scanning || phase !== "pick" || paused) return;
    if (e.target.closest && e.target.closest("button, a")) return;
    scanSelect();
  });
  document.addEventListener("keydown", function (e) {
    if (openPanel) { if (e.key === "Escape") closePanel(); return; }
    if (e.key === "p" || e.key === "P") { togglePause(); e.preventDefault(); return; }
    if (paused) return;
    if (settings.scanning && (e.key === " " || e.key === "Enter")) {
      e.preventDefault();
      if (!e.repeat) scanSelect();
      return;
    }
    if (phase === "pick" && /^[1-3]$/.test(e.key)) {
      var c = cards[Number(e.key) - 1]; if (c) { e.preventDefault(); choose(c.v); }
      return;
    }
    if (phase === "pick" && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
      var list = scanItems(), at = list.indexOf(document.activeElement);
      var next = list[(at + (e.key === "ArrowRight" ? 1 : list.length - 1)) % list.length];
      if (next) { next.focus(); e.preventDefault(); }
    }
  });

  /* ---------- Pause ---------- */
  function togglePause(force) {
    if (!playing()) { paused = false; return; }
    var on = typeof force === "boolean" ? force : !paused;
    if (on === paused) return;
    paused = on;
    $("paused").hidden = !on;
    $("btn-pause").setAttribute("aria-pressed", on ? "true" : "false");
    $("btn-pause").querySelector("span").textContent = on ? "Go on" : "Pause";
    if (on) {
      clockOff(); hush();
      if (timerFn) { clearTimeout(timer); timerLeft = Math.max(0, timerDue - Date.now()); }
      clearInterval(scan.timer); scan.timer = null;
      say("Paused.");
      $("btn-resume").focus();
    } else {
      clockOn();
      if (timerFn) wait(Math.max(200, timerLeft), timerFn);
      if (phase === "pick") {
        speak(question(round));
        if (settings.scanning && scan.items.length) runScanTimer();
      }
      if (phase === "look" || phase === "check") speak(modelSentence(round));
    }
  }
  $("btn-pause").addEventListener("click", function () { togglePause(); });
  $("btn-resume").addEventListener("click", function (e) { e.stopPropagation(); togglePause(false); });

  /* ---------- Start and summary buttons ---------- */
  function aboutText() {
    var what = settings.kind === "ladder" ? "Climb the ladder from step " + settings.start : KIND_NAMES[settings.kind] || "A mix";
    var ask = settings.ask === "both" ? "bigger and smaller" : settings.ask;
    var len = Number(settings.pairs) ? settings.pairs + " pairs" : "1 minute";
    return what + " · " + ask + " · 1 to " + settings.max + " · " + len + ". Change this in Teacher settings.";
  }
  // Start screen: two sample cards of a random type, the bigger one glowing (a new pair each time).
  function drawStartCards() {
    var kind = ALL_KINDS[rnd(ALL_KINDS.length)];
    var sample = { kind: kind, ask: "bigger", n: 2, colour: DOT_COLOURS[rnd(DOT_COLOURS.length)] };
    if (kind === "objects") { sample.values = shuffle([1, 3]); var pool = objectsInSet(); sample.obj = pool[rnd(pool.length)]; }
    else sample.values = pickValues(2, Math.min(kindMax(kind), 10));
    var big = sample.values[0] > sample.values[1] ? 0 : 1;
    $("start-cards").innerHTML = sample.values.map(function (v, i) {
      return '<span class="mini' + (i === big ? " mini-big" : "") + '"><span class="face front">' + faceHtml(sample, v) + "</span></span>";
    }).join("");
  }
  function showStart() {
    stopWait(); hush(); stopScan(); clockOff();
    phase = "start"; session = null;
    $("start").hidden = false; $("game").hidden = true; $("summary").hidden = true;
    $("btn-pause").hidden = true; $("btn-restart").hidden = true;
    $("start-about").textContent = aboutText();
    $("status").textContent = "";
    drawStartCards();
    if (settings.scanning) startMenuScan([$("btn-start")]);
  }
  $("btn-start").addEventListener("click", function () { audio(); newSession(false); });
  // Fetch the object pictures early, so a card never shows up empty.
  if (document.readyState === "complete") preloadObjects(); else window.addEventListener("load", preloadObjects);
  $("btn-again").addEventListener("click", function () { newSession(false); });
  $("btn-practise").addEventListener("click", function () { newSession(true); });

  /* ---------- Settings panel ---------- */
  var openPanel = null, opener = null;
  function showPanel(id, from) {
    openPanel = $(id); opener = from || document.activeElement;
    openPanel.hidden = false;
    if (playing()) togglePause(true);
    clearInterval(scan.timer);
    $("settings-title").focus();
  }
  function closePanel() {
    if (!openPanel) return;
    openPanel.hidden = true; openPanel = null;
    if (opener && opener.focus) opener.focus();
    if (gameChanged && phase !== "start") { startOver(); say("Starting over with the new settings."); return; }
    gameChanged = false;
    if (phase === "start") showStart();
    else if (phase === "summary" && settings.scanning) startMenuScan([$("btn-again")].concat($("btn-practise").hidden ? [] : [$("btn-practise")]));
  }
  document.querySelectorAll("[data-close]").forEach(function (b) { b.addEventListener("click", closePanel); });
  $("panel-settings").addEventListener("click", function (e) { if (e.target === this) closePanel(); });
  $("btn-settings").addEventListener("click", function () { showPanel("panel-settings", this); });

  // Changing what the game asks (not sound, look or scanning) starts it over when Teacher settings closes.
  var GAME_KEYS = ["kind", "start", "up", "ask", "max", "gap", "choices", "words", "pairs", "pictures", "swap"];
  var gameChanged = false;
  function bindSelect(id, key, num) {
    var el = $(id); el.value = String(settings[key]);
    el.addEventListener("change", function () {
      settings[key] = num ? Number(el.value) : el.value; settingChanged(key); showLadderFields();
      if (GAME_KEYS.indexOf(key) >= 0) gameChanged = true;
    });
  }
  function bindToggle(id, key, after) {
    var el = $(id); el.checked = !!settings[key];
    el.addEventListener("change", function () { settings[key] = el.checked; settingChanged(key); if (GAME_KEYS.indexOf(key) >= 0) gameChanged = true; if (after) after(); });
  }
  function showLadderFields() {
    document.querySelectorAll('[data-for="ladder"]').forEach(function (f) { f.hidden = settings.kind !== "ladder"; });
  }
  bindSelect("set-kind", "kind"); bindSelect("set-start", "start", true); bindSelect("set-up", "up", true);
  bindSelect("set-ask", "ask"); bindSelect("set-max", "max", true); bindSelect("set-gap", "gap");
  bindSelect("set-choices", "choices", true); bindSelect("set-words", "words");
  bindSelect("set-pictures", "pictures");
  $("set-pictures").addEventListener("change", function () { preloadObjects(); paintPicNote(); });
  if (settings.pictures !== "sg") preloadObjects();
  paintPicNote();
  bindSelect("set-pairs", "pairs", true); bindSelect("set-look", "look", true); bindSelect("set-cover", "cover", true);
  bindSelect("set-scan-speed", "scanSeconds", true);
  bindSelect("set-hold", "hold", true);
  bindToggle("set-swap", "swap"); bindToggle("set-voice", "voice"); bindToggle("set-sounds", "sounds");
  bindToggle("set-contrast", "contrast", applyLook); bindToggle("set-calm", "calm", applyLook);
  bindToggle("set-say", "sayChoices");
  bindToggle("set-scanning", "scanning", function () {
    if (!settings.scanning) stopScan();
    else if (phase === "pick") startScan();
  });
  var volEl = $("set-volume"); volEl.value = settings.volume;
  volEl.addEventListener("change", function () { settings.volume = Number(volEl.value); settingChanged("volume"); });
  showLadderFields();

  // Start over: a fresh session with the settings as they are now (score and progress go back to 0).
  function startOver() {
    paused = false; $("paused").hidden = true;
    $("btn-pause").setAttribute("aria-pressed", "false"); $("btn-pause").querySelector("span").textContent = "Pause";
    if (openPanel) { openPanel.hidden = true; openPanel = null; }
    gameChanged = false;
    audio(); newSession(false);
  }
  $("btn-new").addEventListener("click", startOver);
  $("btn-restart").addEventListener("click", startOver);
  $("btn-link").addEventListener("click", function () {
    var q = new URLSearchParams();
    q.set("kind", settings.kind);
    if (settings.kind === "ladder") { q.set("start", settings.start); q.set("up", settings.up); }
    q.set("ask", settings.ask); q.set("max", settings.max); q.set("gap", settings.gap); q.set("choices", settings.choices);
    q.set("pairs", settings.pairs); q.set("look", settings.look); q.set("cover", settings.cover);
    q.set("swap", settings.swap ? "1" : "0"); q.set("words", settings.words);
    if (settings.pictures !== "sg") q.set("pics", settings.pictures);
    if (settings.hold) q.set("hold", settings.hold);
    if (settings.scanning && !faceScan) q.set("scan", "1");
    var url = location.origin + location.pathname + "?" + q.toString();
    var done = function (ok) { $("link-status").textContent = ok ? "Link copied. Paste it in an email or a bookmark." : url; };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(function () { done(true); }, function () { done(false); });
    else done(false);
  });
  $("btn-clear-history").addEventListener("click", function () {
    try { localStorage.removeItem(HISTORY); } catch (e) { /* ignore */ }
    $("link-status").textContent = "The session chart is cleared.";
    if (phase === "summary") drawChart([]);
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
    $("btn-fullscreen").focus();
  });
  function fsChange() { setFs(!!fsEl() || pseudoFs); }
  document.addEventListener("fullscreenchange", fsChange);
  document.addEventListener("webkitfullscreenchange", fsChange);

  /* ---------- Go ---------- */
  showStart();
  setTimeout(fit, 0);

  window.__ccf = {
    settings: settings,
    get phase() { return phase; }, get round() { return round; }, get session() { return session; },
    answer: function () { return round ? answerIndex(round) : -1; },
    choose: function (vi) { choose(vi); },
    skip: function () { if (timerFn) { var f = timerFn; stopWait(); f(); } },
    end: function () { endSession(); }
  };
})();
