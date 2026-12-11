/*
 * Monster Sort - game logic.
 * You should not need to edit this file. Change pictures, words and levels in js/config.js.
 *
 * Three ways to play, all of which do the same thing:
 *   - Drag a shape into a monster (touch or mouse).
 *   - Tap a shape, then tap a monster (also how VoiceOver, ChromeVox and
 *     keyboard users play: Enter or Space on a shape, then on a monster).
 *   - Switch scanning (Settings): shapes light up one at a time, then monsters.
 */
(function () {
  "use strict";

  /* ---------- Config ---------- */
  var userCfg = window.GAME_CONFIG || {};
  var cfg = {
    title: userCfg.title || "Monster Sort",
    phrases: Object.assign({ correct: "That's right!", wrong: "Try again", finish: "Woo hoo, you did it!", champion: "You sorted them all! You're a Monster Sort champion!" }, userCfg.phrases || {}),
    voiceFiles: Object.assign({ correct: "", wrong: "", finish: "", champion: "" }, userCfg.voiceFiles || {}),
    voiceRate: typeof userCfg.voiceRate === "number" ? userCfg.voiceRate : 0.9,
    sillyVoice: Object.assign({ pitch: 1.9, rate: 1.05 }, userCfg.sillyVoice || {}),
    sillyVoiceFiles: Object.assign({ correct: "", wrong: "", finish: "", champion: "" }, userCfg.sillyVoiceFiles || {}),
    growlyVoice: Object.assign({ pitch: 0.4, rate: 0.8 }, userCfg.growlyVoice || {}),
    growlyVoiceFiles: Object.assign({ correct: "", wrong: "", finish: "", champion: "" }, userCfg.growlyVoiceFiles || {}),
    voiceName: userCfg.voiceName || "",
    pointsPerCorrect: typeof userCfg.pointsPerCorrect === "number" ? userCfg.pointsPerCorrect : 100,
    pieceColor: userCfg.pieceColor || "#f9c4d8",
    pieceOutline: userCfg.pieceOutline || "#d9789f",
    colors: Object.assign({
      pink: { fill: "#f9c4d8", outline: "#d9789f" },
      red: { fill: "#e0282e", outline: "#8f1116" },
      blue: { fill: "#1f6fe0", outline: "#0b3a85" }
    }, userCfg.colors || {}),
    backdropColor: userCfg.backdropColor || "#dcdcdc",
    backdropOutline: userCfg.backdropOutline || "#8c8c8c",
    barColor: userCfg.barColor || "#000000",
    levels: (userCfg.levels && userCfg.levels.length) ? userCfg.levels : [],
    defaults: Object.assign({
      voice: true, voiceStyle: "regular", volume: 90, animation: true, calmMotion: false, highContrast: false,
      scanning: false, scanSeconds: 2
    }, userCfg.defaults || {})
  };

  /* ---------- Settings (remembered on this device) ---------- */
  var STORE_KEY = "monster-sort.settings";
  var prefersReduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var settings = Object.assign({ level: 0 }, cfg.defaults);
  // Reduce motion on the device: movement off, and Calm motion if it is turned back on.
  if (prefersReduced) { settings.animation = false; settings.calmMotion = true; }
  try {
    var saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    if (saved && typeof saved === "object") Object.assign(settings, saved);
  } catch (e) { /* storage unavailable: use defaults */ }
  // A link can open a level directly, for example index.html?level=2
  try {
    var urlLevel = parseInt(new URLSearchParams(location.search).get("level"), 10);
    if (urlLevel >= 1 && urlLevel <= cfg.levels.length) settings.level = urlLevel - 1;
  } catch (e) { /* ignore */ }
  if (!(settings.level >= 0 && settings.level < cfg.levels.length)) settings.level = 0;

  // Face or sound switch on (shared/face-switch.js): one press needs scanning. Not saved.
  var faceScan = !!(window.FaceSwitch && window.FaceSwitch.active()) && !settings.scanning;
  if (faceScan) settings.scanning = true;
  function saveSettings() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(faceScan ? Object.assign({}, settings, { scanning: false }) : settings)); } catch (e) { /* ignore */ }
  }

  /* ---------- Elements ---------- */
  var $ = function (id) { return document.getElementById(id); };
  var root = document.documentElement;
  var stage = $("stage");
  var scene = $("scene");
  var targetsEl = $("targets");
  var piecesEl = $("pieces");
  var floorEl = $("floor");
  var statusEl = $("status");
  var live = $("live");

  /* ---------- Shapes ---------- */
  var SHAPES = {
    circle: '<circle cx="50" cy="50" r="46"/>',
    square: '<rect x="4" y="4" width="92" height="92"/>',
    rectangle: '<rect x="4" y="20" width="92" height="60"/>',
    triangle: '<polygon points="50,6 96,90 4,90"/>',
    "right-triangle": '<polygon points="8,8 8,92 92,92"/>',
    "tall-triangle": '<polygon points="50,4 74,96 26,96"/>',
    "wide-triangle": '<polygon points="50,26 97,80 3,80"/>',
    "slanted-triangle": '<polygon points="30,8 96,88 4,68"/>',
    trapezoid: '<polygon points="26,20 74,20 96,80 4,80"/>',
    parallelogram: '<polygon points="30,22 96,22 70,78 4,78"/>',
    kite: '<polygon points="50,4 84,36 50,96 16,36"/>',
    oval: '<ellipse cx="50" cy="50" rx="46" ry="31"/>',
    semicircle: '<path d="M4 74 A46 46 0 0 1 96 74 Z"/>',
    hexagon: '<polygon points="27,8 73,8 96,50 73,92 27,92 4,50"/>',
    diamond: '<polygon points="50,4 92,50 50,96 8,50"/>',
    star: '<polygon points="50,5 61,37 95,37 68,57 78,90 50,70 22,90 32,57 5,37 39,37"/>',
    heart: '<path d="M50 90 C 18 66, 4 48, 4 30 C 4 14, 16 6, 28 6 C 38 6, 46 12, 50 22 C 54 12, 62 6, 72 6 C 84 6, 96 14, 96 30 C 96 48, 82 66, 50 90 Z"/>'
  };
  // color: a name from cfg.colors ("red"), a colour code ("#ff0000"), or empty for pink.
  function colorOf(color) {
    if (!color) return { fill: cfg.pieceColor, outline: cfg.pieceOutline };
    var c = cfg.colors[String(color).toLowerCase()];
    if (c) return { fill: c.fill, outline: c.outline || c.fill };
    return { fill: color, outline: color };
  }
  function shapeSvg(shape, color) {
    var c = colorOf(color);
    return '<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false"><g fill="' + c.fill +
      '" stroke="' + c.outline + '" stroke-width="3" stroke-linejoin="round">' +
      (SHAPES[shape] || SHAPES.circle) + "</g></svg>";
  }

  /* ---------- Scene layout (in scene units, scaled to fit) ---------- */
  // "wide" for landscape screens, "tall" for portrait: shapes go in two rows.
  var LAYOUTS = {
    wide: { w: 1600, h: 1000, barH: 200, rows: 1, targetFrac: 0.76 },
    tall: { w: 1000, h: 940, barH: 300, rows: 2, targetFrac: 0.88 }
  };
  var layout = LAYOUTS.wide;
  var unit = 1; // pixels per scene unit

  /* ---------- Game state ---------- */
  var level = null;
  var targets = [];   // { el, def, cx, cy, size }
  var pieces = [];    // { el, shape, label, slot, done, cx, cy, size }
  var selected = null;
  var sortedCount = 0;
  var score = 0;
  var finished = false;

  /* ---------- Voice ---------- */
  var synth = window.speechSynthesis || null;
  var speechUnlocked = false;
  // Recordings, if any: one set for each voice style.
  // All recordings play through ONE audio player. iPhones and iPads (Safari and
  // Chrome) only let a player make sound once it has played during a real tap;
  // after that the same player may play any recording, at any time.
  var voiceClips = { regular: {}, silly: {}, growly: {} };
  var preloads = [];
  function loadClips(files, into) {
    Object.keys(files).forEach(function (k) {
      var src = files[k];
      if (src && src !== "none") {
        into[k] = src;
        var a = new Audio(); // only to fetch the file early
        a.preload = "auto";
        a.src = src;
        preloads.push(a);
      }
    });
  }
  loadClips(cfg.voiceFiles, voiceClips.regular);
  loadClips(cfg.sillyVoiceFiles, voiceClips.silly);
  loadClips(cfg.growlyVoiceFiles, voiceClips.growly);
  function voiceStyle() {
    var s = settings.voiceStyle;
    return s === "silly" || s === "growly" ? s : "regular";
  }
  var SILENT = "data:audio/wav;base64,UklGRrQBAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YZABAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA";
  var player = new Audio();
  player.preload = "auto";
  var playerUnlocked = false, playerBusy = false, playerNext = null;
  player.addEventListener("ended", function () {
    playerBusy = false;
    if (playerNext) { var f = playerNext; playerNext = null; f(); }
  });
  player.addEventListener("error", function () { playerBusy = false; playerNext = null; });

  // A tap counts on touchend or click, not on touchstart or pointerdown, so the
  // game unlocks sound on those (see the listeners below). "strong" means the
  // call comes from one of them.
  function unlockAudio(strong) {
    try {
      // Safari 16.4+: play even when the silent switch is on.
      if (navigator.audioSession) navigator.audioSession.type = "playback";
    } catch (e) { /* ignore */ }
    if (synth && !speechUnlocked) {
      // Speak a silent word now, so later words are allowed.
      if (strong) speechUnlocked = true;
      try {
        var u = new SpeechSynthesisUtterance(" ");
        u.volume = 0;
        synth.speak(u);
      } catch (e) { /* ignore */ }
    }
    // The fanfare and chimes need a sound engine that was started during a tap too.
    if (strong) {
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!actx && AC) actx = new AC();
        if (actx && actx.state === "suspended" && actx.resume) actx.resume();
      } catch (e) { /* ignore */ }
    }
    // Play a moment of silence (not muted: muted play does not count) during the tap.
    if (strong && !playerUnlocked && !playerBusy) {
      try {
        player.src = SILENT;
        var pr = player.play();
        if (pr && pr.then) pr.then(function () { playerUnlocked = true; }, function () {});
        else playerUnlocked = true;
      } catch (e) { /* ignore */ }
    }
  }
  ["touchend", "click", "keydown"].forEach(function (type) {
    document.addEventListener(type, function () { unlockAudio(true); }, true);
  });

  // key: "correct", "wrong" or "finish". queue: wait for what is already playing.
  function say(key, queue) {
    if (!settings.voice) return;
    var vol = Math.max(0, Math.min(100, settings.volume)) / 100;
    if (vol === 0) return;
    var src = voiceClips[voiceStyle()][key];
    if (src) {
      var play = function () {
        try {
          playerBusy = true;
          player.src = src;
          player.volume = vol;
          var p = player.play();
          if (p && p.then) p.then(function () { playerUnlocked = true; }, function () { playerBusy = false; });
        } catch (e) { playerBusy = false; }
      };
      if (queue && playerBusy) {
        playerNext = play;
      } else {
        playerNext = null;
        play();
      }
      return;
    }
    // No recording: use the computer voice, after any recording that is playing.
    if (queue && playerBusy) {
      playerNext = function () { speak(cfg.phrases[key], false); };
      return;
    }
    speak(cfg.phrases[key], queue);
  }

  /* ---------- Little sounds (fanfare, chimes) made in the browser ---------- */
  var actx = null;
  function soundOk() { return settings.voice && settings.volume > 0; }
  function tone(freq, at, dur, type, gain) {
    if (!actx) return;
    try {
      var t0 = actx.currentTime + at;
      var o = actx.createOscillator(), g = actx.createGain();
      o.type = type || "triangle";
      o.frequency.value = freq;
      var peak = (gain || 0.25) * Math.max(0, Math.min(100, settings.volume)) / 100;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(peak, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(actx.destination);
      o.start(t0); o.stop(t0 + dur + 0.05);
    } catch (e) { /* ignore */ }
  }
  function playFanfare() {
    if (!soundOk() || !actx) return;
    if (actx.state === "suspended" && actx.resume) actx.resume();
    // Ta-da-da-DAAA: G4 C5 E5 G5, then a big C major chord.
    [[392, 0], [523, 0.16], [659, 0.32], [784, 0.48]].forEach(function (n) { tone(n[0], n[1], 0.22, "triangle", 0.3); });
    [523, 659, 784, 1047].forEach(function (f) { tone(f, 0.68, 1.3, "triangle", 0.22); });
  }
  function playChime(i) {
    if (!soundOk() || !actx) return;
    var f = [880, 988, 1175, 1319, 1568, 1760][i % 6];
    tone(f, 0, 0.6, "sine", 0.3);
    tone(f * 2, 0, 0.35, "sine", 0.08);
  }

  /* Pick the most natural-sounding English voice this device has.
     Chromebook: Google voices. iPad: Premium or Enhanced voices if downloaded
     (Settings > Accessibility > Spoken Content > Voices), else Samantha.
     Novelty and old robotic voices are never chosen. */
  var NOVELTY = /^(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|jester|organ|pipe organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|ralph|kathy|grandma|grandpa|eddy|flo|reed|rocko|sandy|shelley)\b/i;
  var GOOD_NAMES = /\b(ava|samantha|allison|susan|zoe|evan|nathan|noelle|joelle|nicky|tom|serena|karen|daniel|kate|moira|tessa|aria|jenny|guy|michelle)\b/i;
  var chosenVoice = null;
  var voiceSearched = false;
  var badVoices = {};
  function scoreVoice(v) {
    var name = v.name || "", lang = (v.lang || "").replace("_", "-").toLowerCase();
    if (lang.indexOf("en") !== 0) return -1;
    if (NOVELTY.test(name) || badVoices[v.voiceURI || name]) return -1;
    var s = 0;
    if (cfg.voiceName && name.toLowerCase().indexOf(String(cfg.voiceName).toLowerCase()) >= 0) s += 1000;
    if (/premium/i.test(name)) s += 80;
    if (/enhanced|neural|natural/i.test(name)) s += 70;
    if (/google/i.test(name)) s += 60;
    if (GOOD_NAMES.test(name)) s += 40;
    if (/eloquence|espeak|compact/i.test(name)) s -= 50;
    if (lang === "en-us" || lang === "en-ca") s += 10;
    else if (lang === "en-gb") s += 5;
    if (v.default) s += 3;
    return s;
  }
  function pickVoice() {
    if (!synth || !synth.getVoices) return null;
    var voices = synth.getVoices() || [];
    if (!voices.length) return null;
    voiceSearched = true;
    var best = null, bestScore = -1;
    voices.forEach(function (v) {
      var sc = scoreVoice(v);
      if (sc > bestScore) { bestScore = sc; best = v; }
    });
    chosenVoice = best;
    return best;
  }
  if (synth) {
    pickVoice();
    // Chrome loads its voice list a moment after the page.
    if (synth.addEventListener) synth.addEventListener("voiceschanged", pickVoice);
    else synth.onvoiceschanged = pickVoice;
  }

  // Speak any text with the browser's built-in voice.
  var keepAlive = [];      // keeps Chrome from dropping utterances early
  var readyAt = 0;         // when a delayed phrase will start
  function speak(text, queue) {
    if (!settings.voice || !text || !synth || !window.SpeechSynthesisUtterance) return;
    var vol = Math.max(0, Math.min(100, settings.volume)) / 100;
    if (vol === 0) return;
    if (!voiceSearched) pickVoice();
    var u = new SpeechSynthesisUtterance(text);
    var v = chosenVoice;
    if (v) { u.voice = v; u.lang = v.lang; } else { u.lang = root.lang || "en"; }
    var styled = voiceStyle() === "silly" ? cfg.sillyVoice : voiceStyle() === "growly" ? cfg.growlyVoice : null;
    if (styled) {
      // Silly monster: the same clear voice pitched way up. Growly monster: pitched down and slower.
      u.pitch = Math.max(0, Math.min(2, styled.pitch));
      u.rate = styled.rate;
    } else {
      u.rate = cfg.voiceRate;
    }
    u.volume = vol;
    if (v && !v.localService) {
      // Online voices (like Google's) fail without internet: fall back to the device voice.
      u.onerror = function (ev) {
        if (ev && (ev.error === "interrupted" || ev.error === "canceled")) return;
        badVoices[v.voiceURI || v.name] = true;
        pickVoice();
        speak(text, true);
      };
    }
    keepAlive.push(u);
    if (keepAlive.length > 6) keepAlive.shift();
    var now = Date.now();
    if (queue) {
      // Wait for a phrase that is about to start, then line up behind it.
      var wait = Math.max(0, readyAt - now);
      if (wait) setTimeout(function () { synth.speak(u); }, wait + 10); else synth.speak(u);
    } else if (synth.speaking || synth.pending) {
      synth.cancel();
      // Safari can drop a phrase spoken right after cancel(): wait a moment.
      readyAt = now + 80;
      setTimeout(function () { synth.speak(u); }, 80);
    } else {
      synth.speak(u);
    }
  }

  /* ---------- Announcements for screen readers ---------- */
  var announceTimer = null;
  function announce(text) {
    live.textContent = "";
    clearTimeout(announceTimer);
    announceTimer = setTimeout(function () { live.textContent = text; }, 60);
  }

  /* ---------- Build a level ---------- */
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function preload(src) { var i = new Image(); i.src = src; }

  function buildLevel() {
    level = cfg.levels[settings.level];
    document.title = cfg.title;
    $("game-title").textContent = cfg.title;
    $("sr-directions").textContent = level.directions || "";
    scene.style.setProperty("--bar-color", cfg.barColor);
    scene.style.setProperty("--backdrop-color", cfg.backdropColor);
    scene.style.setProperty("--backdrop-outline", cfg.backdropOutline === "none" ? "transparent" : cfg.backdropOutline);

    targetsEl.innerHTML = "";
    targets = level.targets.map(function (def, i) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "target is-" + (def.backdrop === "square" || def.backdrop === "rounded" || def.backdrop === "none" ? def.backdrop : "circle");
      btn.dataset.index = String(i);
      btn.setAttribute("aria-label", def.label);
      btn.innerHTML = '<span class="backdrop" aria-hidden="true"></span>' +
        '<span class="monster-wrap"><img class="monster" alt="" draggable="false"></span>' +
        (def.showLabel ? '<span class="target-label" aria-hidden="true"></span>' : "");
      var img = btn.querySelector(".monster");
      img.src = def.monster;
      var wrap = btn.querySelector(".monster-wrap");
      wrap.style.setProperty("--monster-size", ((def.monsterSize || 0.8) * 100) + "%");
      // Each monster breathes on its own beat, so they never move in step.
      wrap.style.setProperty("--idle-delay", (-i * 1.3 - Math.random()) + "s");
      if (def.showLabel) btn.querySelector(".target-label").textContent = def.showLabel === true ? def.label : def.showLabel;
      if (def.monster) preload(def.monster);
      if (def.monsterClosed) preload(def.monsterClosed);
      btn.addEventListener("click", function (e) { onTargetClick(i, e); });
      btn.addEventListener("keydown", onTargetKey);
      targetsEl.appendChild(btn);
      return { el: btn, def: def, index: i };
    });
    buildRuleBox();
    newGame(true);
  }

  /* ---------- Rule switch levels ----------
     A level with "rules" is sorted once for each rule, in order. The two sides
     of the T-chart take their names and what they accept from the rule in the
     Rule Spotlight. When every shape is sorted, the rule changes and the shapes
     come back. */
  var ruleIdx = 0;
  var ruleBox = null;
  function activeRule() { return level && level.rules ? level.rules[ruleIdx] : null; }
  function sideOf(t) { var r = activeRule(); return r ? r.sides[t.index] : null; }
  function targetAccepts(t) { var s = sideOf(t); return (s ? s.accepts : t.def.accepts) || []; }
  function targetLabel(t) { var s = sideOf(t); return s ? s.label + " side" : t.def.label; }
  function chipSvg(chip) { return chip ? shapeSvg(chip.shape || "circle", chip.color || "#555555") : ""; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  function buildRuleBox() {
    if (ruleBox) { ruleBox.remove(); ruleBox = null; }
    scene.classList.toggle("has-rules", !!level.rules);
    if (!level.rules) return;
    ruleBox = document.createElement("div");
    ruleBox.className = "rulebox";
    ruleBox.setAttribute("aria-hidden", "true"); // the rule is read out in the status and announcements
    var html = "";
    targets.forEach(function (t) { html += '<div class="rule-head" data-side="' + t.index + '"></div>'; });
    html += '<div class="tchart-h"></div><div class="tchart-v"></div>';
    ruleBox.innerHTML = html;
    scene.insertBefore(ruleBox, targetsEl);
  }

  // The big sentence centred above the game: the level's rule, or the
  // current rule on a rule switch level.
  function showRuleBanner() {
    var el = $("rule-banner");
    var r = activeRule();
    var text = (r && (r.rule || "Sort by " + r.name.toLowerCase())) || level.rule || "";
    el.textContent = text;
    el.hidden = !text;
    fitScene();
  }

  function renderRule(switching) {
    showRuleBanner();
    var r = activeRule();
    if (!r) { $("sr-directions").textContent = level.directions || ""; return; }
    $("sr-directions").textContent = (level.directions || "") + " " + ruleDirections(r);
    targets.forEach(function (t) {
      var s = r.sides[t.index];
      ruleBox.querySelector('.rule-head[data-side="' + t.index + '"]').innerHTML =
        chipSvg(s.chip) + "<span>" + esc(s.label) + "</span>";
      t.el.setAttribute("aria-label", targetLabel(t));
    });
    if (switching && settings.animation) {
      ruleBox.classList.remove("is-switching");
      void ruleBox.offsetWidth;
      ruleBox.classList.add("is-switching");
      var banner = $("rule-banner");
      banner.classList.remove("is-switching");
      void banner.offsetWidth;
      banner.classList.add("is-switching");
      setTimeout(function () { if (ruleBox) ruleBox.classList.remove("is-switching"); }, 1400);
    }
  }
  function ruleDirections(r) {
    return "Rule: sort by " + r.name.toLowerCase() + ". " + r.sides.map(function (s, i) {
      return s.label + " on the " + (i === 0 ? "left" : "right") + " side";
    }).join(", ") + ".";
  }

  // Every shape is sorted under this rule: switch to the next one.
  function nextRule() {
    finished = true; // no sorting while the rule changes
    stopScan();
    setTimeout(function () {
      ruleIdx += 1;
      var r = activeRule();
      newGame(true, true, true);
      renderRule(true);
      var text = (r.say || ("New rule! Sort by " + r.name.toLowerCase() + ".")) ;
      speak(text, false);
      announce(text + " " + ruleDirections(r));
      var first = nextRemaining(-1);
      if (first && !settings.scanning && document.activeElement && document.activeElement !== document.body) first.el.focus();
    }, settings.animation ? 1300 : 900);
  }

  function newGame(isFirst, keepScore, keepRule) {
    finished = false;
    if (!keepRule) ruleIdx = 0;
    sortedCount = 0;
    // Play again starts the score over; Scramble shapes and Next level keep it.
    if (!isFirst && !keepScore) score = 0;
    showScore(false);
    selected = null;
    root.classList.remove("won", "has-selection");
    hideWin();

    var list = [];
    level.pieces.forEach(function (p) {
      for (var k = 0; k < (p.count || 1); k++) list.push(p);
    });
    shuffle(list);

    piecesEl.innerHTML = "";
    pieces = list.map(function (p, i) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "piece";
      btn.dataset.index = String(i);
      btn.setAttribute("aria-pressed", "false");
      if (p.image) {
        btn.innerHTML = '<img alt="" draggable="false">';
        btn.querySelector("img").src = p.image;
      } else {
        btn.innerHTML = shapeSvg(p.shape, p.color);
      }
      var colorName = p.color || "pink";
      var piece = { el: btn, shape: p.shape, color: String(colorName).toLowerCase(),
        label: p.label || (colorName.charAt(0) === "#" ? "" : colorName + " ") + String(p.shape).replace(/-/g, " "), slot: i, done: false, lastDrag: 0, lastTap: 0 };
      btn.addEventListener("pointerdown", function (e) { onPiecePointerDown(piece, e); });
      btn.addEventListener("click", function (e) { onPieceClick(piece, e); });
      btn.addEventListener("keydown", function (e) { onPieceKey(piece, e); });
      piecesEl.appendChild(btn);
      return piece;
    });
    pieces.forEach(function (p) { labelPiece(p); });
    if (level.rules) renderRule(false); else showRuleBanner();
    layoutScene();
    updateStatus();
    if (!isFirst) announce("Shapes scrambled. " + pieces.length + " shapes to sort. " + (level.directions || ""));
    if (settings.scanning) startScan();
  }

  function remaining() { return pieces.filter(function (p) { return !p.done; }); }

  function labelPiece(p) {
    var name = p.label.charAt(0).toUpperCase() + p.label.slice(1).toLowerCase();
    p.el.setAttribute("aria-label", name);
  }

  var shownScore = 0, scoreRaf = 0;
  function showScore(bump) {
    var el = $("score");
    var valEl = $("score-value");
    el.setAttribute("aria-label", "Score: " + score);
    if (scoreRaf) cancelAnimationFrame(scoreRaf);
    scoreRaf = 0;
    if (!bump || !settings.animation || !window.requestAnimationFrame) {
      shownScore = score;
      valEl.textContent = String(score);
      return;
    }
    el.classList.remove("bump");
    void el.offsetWidth;
    el.classList.add("bump");
    // The number counts up to the new score.
    var from = shownScore, to = score, t0 = performance.now(), dur = calm() ? 700 : 450;
    (function step(now) {
      var k = Math.min(1, (now - t0) / dur);
      shownScore = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)));
      valEl.textContent = String(shownScore);
      scoreRaf = k < 1 ? requestAnimationFrame(step) : 0;
    })(t0);
    // A "+100" rises from the score, with a few sparkles.
    var plus = document.createElement("span");
    plus.className = "score-plus";
    plus.setAttribute("aria-hidden", "true");
    plus.textContent = "+" + cfg.pointsPerCorrect;
    scene.appendChild(plus);
    setTimeout(function () { plus.remove(); }, 1300);
    var star = el.querySelector("svg").getBoundingClientRect(), sr = scene.getBoundingClientRect();
    fxBurst(star.left + star.width / 2 - sr.left, star.top + star.height / 2 - sr.top, 7, 0.55);
  }

  function updateStatus() {
    var name = cfg.levels.length > 1 ? "Level " + (settings.level + 1) + ": " + level.name + ". " : (level.name ? level.name + ". " : "");
    var r = activeRule();
    statusEl.textContent = name + (r ? "Rule: " + r.name + ". " : "") + sortedCount + " of " + pieces.length + " sorted";
  }

  /* ---------- Placing things in the scene ---------- */
  function placeEl(el, cx, cy, w, h) {
    el.style.left = ((cx - w / 2) / layout.w * 100) + "%";
    el.style.top = ((cy - h / 2) / layout.h * 100) + "%";
    el.style.width = (w / layout.w * 100) + "%";
    el.style.height = (h / layout.h * 100) + "%";
  }

  function layoutScene() {
    var W = layout.w, H = layout.h, barH = layout.barH;
    var areaH = H - barH;
    floorEl.style.height = (barH / H * 100) + "%";

    // Monsters: spread evenly across the top area.
    var n = targets.length;
    var spacing = W / n;
    var top = 0;
    if (ruleBox) top = layoutRuleBox(W, areaH, spacing);
    var size = Math.min(spacing * layout.targetFrac, (areaH - top) * (top ? 0.9 : 0.8));
    targets.forEach(function (t, i) {
      var s = t.def.backdrop === "circle" || !t.def.backdrop ? size : size * 0.95;
      t.cx = spacing * (i + 0.5);
      t.cy = top ? top + (areaH - top) / 2 : areaH / 2 + 6;
      t.size = s;
      // On a T-chart, a drop anywhere in the column counts.
      t.zone = top ? { x0: spacing * i, x1: spacing * (i + 1), y0: top - 20, y1: areaH } : null;
      placeEl(t.el, t.cx, t.cy, s, s);
    });

    // Shapes: one row (wide screens) or two rows (tall screens) on the bar.
    var count = pieces.length;
    var rows = layout.rows;
    if (count > 10) rows = Math.max(rows, 2);
    var perRow = Math.ceil(count / rows);
    var slotW = W / perRow;
    var rowH = barH / rows;
    var ps = Math.min(slotW * 0.7, rowH * 0.72);
    pieces.forEach(function (p) {
      var r = Math.floor(p.slot / perRow);
      var c = p.slot % perRow;
      var inRow = Math.min(perRow, count - r * perRow);
      var offset = (W - inRow * slotW) / 2;
      p.cx = offset + slotW * (c + 0.5);
      p.cy = areaH + rowH * (r + 0.5);
      p.size = ps;
      placeEl(p.el, p.cx, p.cy, ps, ps);
    });
  }

  // Column headings and T-chart lines. Returns where
  // the columns start (scene units from the top).
  function layoutRuleBox(W, areaH, spacing) {
    var wide = layout === LAYOUTS.wide;
    var q = function (sel) { return ruleBox.querySelector(sel); };
    // The score sits in the top-left corner, so keep the headings below it.
    // Big colour circles (or shape pictures) so the sorting rule is easy to see.
    var headY = 185;
    targets.forEach(function (t, i) {
      placeEl(q('.rule-head[data-side="' + i + '"]'), spacing * (i + 0.5), headY, spacing * 0.9, 130);
    });
    var lineY = headY + 78;
    placeEl(q(".tchart-h"), W / 2, lineY, W - 60, 8);
    placeEl(q(".tchart-v"), W / 2, (headY - 40 + areaH - 10) / 2, 8, areaH - 10 - (headY - 40));
    return lineY + 6;
  }

  function mouthOf(t) {
    var m = t.def.mouth || { x: 0.5, y: 0.65 };
    var ms = t.size * (t.def.monsterSize || 0.8);
    return { x: t.cx - ms / 2 + ms * m.x, y: t.cy - ms / 2 + ms * m.y };
  }

  function fitScene() {
    var hint = $("scan-hint");
    var hintH = hint.hidden ? 0 : hint.offsetHeight + 8;
    var banner = $("rule-banner");
    if (!banner.hidden) hintH += banner.offsetHeight + 8;
    var exitBtn = $("btn-exit-fs");
    stage.style.setProperty("--fs-room", "0px");
    var w = stage.clientWidth;
    var h = stage.clientHeight - hintH;
    if (w <= 0 || h <= 0) return;
    var next = (w / h) >= 1.2 ? LAYOUTS.wide : LAYOUTS.tall;
    var s = Math.min(w / next.w, h / next.h);
    // In full screen, make sure the exit button never covers the scene.
    if (!exitBtn.hidden) {
      var bw = exitBtn.offsetWidth + 16, bh = exitBtn.offsetHeight + 16;
      if ((w - next.w * s) / 2 < bw) {
        stage.style.setProperty("--fs-room", bh + "px");
        h -= bh;
        next = (w / h) >= 1.2 ? LAYOUTS.wide : LAYOUTS.tall;
        s = Math.min(w / next.w, h / next.h);
      }
    }
    if (drag) cancelDrag();
    var changed = next !== layout;
    layout = next;
    unit = Math.max(0.05, s);
    scene.style.setProperty("--scene-w", (layout.w * unit) + "px");
    scene.style.setProperty("--scene-h", (layout.h * unit) + "px");
    root.style.setProperty("--u", unit + "px");
    if (changed || !pieces.length || !pieces[0].el.style.left) layoutScene();
    fxSize();
  }

  /* ---------- Choosing and sorting ---------- */
  function select(p, moveFocus) {
    if (finished || p.done) return;
    if (selected === p) { deselect(true); return; }
    if (selected) selected.el.classList.remove("is-selected");
    pieces.forEach(function (q) { q.el.setAttribute("aria-pressed", "false"); });
    selected = p;
    p.el.classList.add("is-selected");
    pickUp(p);
    p.el.setAttribute("aria-pressed", "true");
    root.classList.add("has-selection");
    announce(p.el.getAttribute("aria-label") + " chosen. Now choose a monster.");
    if (moveFocus) targets[0].el.focus();
  }

  function deselect(speak) {
    if (!selected) return;
    selected.el.classList.remove("is-selected");
    selected.el.setAttribute("aria-pressed", "false");
    if (speak) announce(selected.el.getAttribute("aria-label") + " put back.");
    selected = null;
    root.classList.remove("has-selection");
  }

  // Try to feed piece p to monster t. how: "drag", "tap", "key" or "scan".
  function attempt(p, t, how) {
    if (finished || p.done) return;
    // accepts lists shapes ("circle") and/or colours ("red") this monster eats.
    var acc = targetAccepts(t).map(function (a) { return String(a).toLowerCase(); });
    var ok = acc.indexOf(p.shape) >= 0 || acc.indexOf(p.color) >= 0;
    var name = p.el.getAttribute("aria-label");
    var hadFocus = document.activeElement === p.el || document.activeElement === t.el;
    deselect(false);
    if (ok) {
      p.done = true;
      sortedCount++;
      score += cfg.pointsPerCorrect;
      showScore(true);
      p.el.setAttribute("aria-hidden", "true");
      p.el.tabIndex = -1;
      p.el.classList.add("is-eaten");
      var m = mouthOf(t);
      var dx = (m.x - p.cx) * unit, dy = (m.y - p.cy) * unit;
      if (settings.animation) {
        // From wherever it is now, fly into the mouth and shrink away.
        void p.el.offsetWidth;
        p.el.style.transform = "translate(" + dx + "px," + dy + "px) scale(0.12)" + (calm() ? "" : " rotate(160deg)");
        p.el.style.opacity = "0";
        setTimeout(function () { p.el.classList.add("is-done"); }, 420);
        setTimeout(function () {
          react(t, "chomp");
          var mm = mouthOf(t);
          fxBurst(mm.x * unit, mm.y * unit, 16, 1);
        }, 260);
        setTimeout(function () { chompMouth(t); }, 330);
      } else {
        p.el.classList.add("is-done");
        chompMouth(t);
      }
      updateStatus();
      say("correct");
      var all = sortedCount === pieces.length;
      var moreRules = all && level.rules && ruleIdx < level.rules.length - 1;
      announce(cfg.phrases.correct + " " + name + " went to the " + targetLabel(t) + ". " +
        (moreRules ? "All sorted. " : all ? cfg.phrases.finish + " " : sortedCount + " of " + pieces.length + " sorted. ") +
        "Score " + score + ".");
      if (moreRules) {
        nextRule();
      } else if (all) {
        finished = true;
        stopScan();
        if (settings.level >= cfg.levels.length - 1 && cfg.levels.length > 1) {
          // The last level: the big champion party.
          setTimeout(showChampion, settings.animation ? 1100 : 500);
        } else {
          say("finish", true);
          setTimeout(showWin, settings.animation ? 1100 : 500);
        }
      } else if (hadFocus || how === "key") {
        // Keep keyboard and screen reader users moving: go to the next shape.
        var next = nextRemaining(p.slot);
        if (next) next.el.focus();
      }
    } else {
      say("wrong");
      react(t, "nope");
      returnHome(p);
      announce(cfg.phrases.wrong + ". The " + p.label.toLowerCase() + " went back to the bar.");
      if (hadFocus || how === "key") p.el.focus();
    }
    if (settings.scanning && !finished) {
      // Back to the shapes: the same shape after a miss, the next one after a match.
      scan.phase = "piece"; scan.laps = 0;
      scan.idx = Math.max(0, scanItems().indexOf(nextRemaining(p.slot - 1)));
      paintScan();
      restartScanTimer();
    }
  }

  function nextRemaining(fromSlot) {
    var left = remaining();
    if (!left.length) return null;
    var sorted = left.slice().sort(function (a, b) { return a.slot - b.slot; });
    for (var i = 0; i < sorted.length; i++) if (sorted[i].slot > fromSlot) return sorted[i];
    return sorted[0];
  }

  function returnHome(p) {
    p.el.style.transform = "";
    land(p);
    if (settings.animation) {
      p.el.classList.remove("shake");
      void p.el.offsetWidth;
      p.el.classList.add("shake");
      setTimeout(function () { p.el.classList.remove("shake"); }, 900);
    }
  }

  // If the level has a closed-mouth picture, the monster closes and opens
  // its mouth twice: chomp, chomp.
  function chompMouth(t) {
    var closed = t.def.monsterClosed;
    if (!closed) return;
    var img = t.el.querySelector(".monster");
    clearTimeout(t.chompTimer);
    var steps = [closed, t.def.monster, closed, t.def.monster];
    var i = 0;
    (function next() {
      img.src = steps[i];
      i += 1;
      if (i < steps.length) t.chompTimer = setTimeout(next, i % 2 ? 200 : 140);
    })();
  }

  /* ---------- Juice: squash, stretch, bounce, shake and sparkles ----------
     Everything here only changes how things move. Movement effects off: none of it.
     Calm motion: smaller and slower, nothing idles, no sparkles fly. Nothing flashes. */
  function calm() { return settings.animation && !!settings.calmMotion; }
  function animate(el, frames, opts) {
    if (!el || !el.animate || !settings.animation) return null;
    try { return el.animate(frames, opts); } catch (e) { return null; }
  }
  function sx(x, y) { return "scale(" + x + "," + y + ")"; }
  function innerOf(p) { return p.el.firstElementChild; }

  // A monster's reaction. "chomp": gulp, hop up and land. "nope": a gentle head shake.
  function react(t, kind) {
    var img = t.el.querySelector(".monster");
    if (!img || !settings.animation) return;
    if (t.anim) { try { t.anim.cancel(); } catch (e) { /* ignore */ } }
    if (kind === "chomp") {
      t.anim = calm()
        ? animate(img, [{ transform: "none" }, { transform: sx(1.05, 1.05) }, { transform: "none" }], { duration: 700, easing: "ease-in-out" })
        : animate(img, [
            { transform: "none", offset: 0 },
            { transform: sx(1.16, 0.84), offset: 0.16 },
            { transform: "translateY(-14%) " + sx(0.9, 1.12) + " rotate(-4deg)", offset: 0.42 },
            { transform: "translateY(-15%) " + sx(0.96, 1.05) + " rotate(4deg)", offset: 0.52 },
            { transform: "translateY(0) " + sx(1.12, 0.88), offset: 0.7 },
            { transform: sx(0.97, 1.03), offset: 0.85 },
            { transform: "none", offset: 1 }
          ], { duration: 820, easing: "ease-out" });
    } else {
      var a = calm() ? 0.4 : 1;
      t.anim = animate(img, [
        { transform: "none" },
        { transform: "translateX(" + (-6 * a) + "%) rotate(" + (-5 * a) + "deg)" },
        { transform: "translateX(" + (5 * a) + "%) rotate(" + (4 * a) + "deg)" },
        { transform: "translateX(" + (-3 * a) + "%) rotate(" + (-2 * a) + "deg)" },
        { transform: "translateX(" + (1.5 * a) + "%) rotate(" + (1 * a) + "deg)" },
        { transform: "none" }
      ], { duration: calm() ? 760 : 580, easing: "ease-in-out" });
    }
  }

  // A shape is picked up (drag or tap): it squashes, then stretches up.
  function pickUp(p) {
    var el = innerOf(p);
    if (calm()) animate(el, [{ transform: "none" }, { transform: "scale(1.06)" }, { transform: "none" }], { duration: 420, easing: "ease-out" });
    else animate(el, [
      { transform: "none" }, { transform: sx(1.2, 0.8), offset: 0.25 }, { transform: sx(0.88, 1.14), offset: 0.55 },
      { transform: sx(1.04, 0.97), offset: 0.8 }, { transform: "none" }
    ], { duration: 420, easing: "ease-out" });
  }
  // A shape lands back on the bar: a little squash as it touches down.
  function land(p) {
    var el = innerOf(p);
    if (!settings.animation || calm()) return;
    setTimeout(function () {
      if (p.done) return;
      animate(el, [
        { transform: "none" }, { transform: "translateY(4%) " + sx(1.16, 0.84), offset: 0.3 },
        { transform: sx(0.95, 1.06), offset: 0.65 }, { transform: "none" }
      ], { duration: 360, easing: "ease-out" });
    }, 320);
  }
  // While dragging, the shape leans the way it moves.
  function lean(p, vx) {
    var el = innerOf(p);
    if (!el || !settings.animation) return;
    var max = calm() ? 5 : 16;
    el.style.rotate = Math.max(-max, Math.min(max, vx * (calm() ? 0.2 : 0.7))).toFixed(1) + "deg";
  }
  function unlean(p) { var el = innerOf(p); if (el) el.style.rotate = ""; }

  // Sparkles: little stars that burst out and fade, drawn on one canvas over the game.
  var fx = { cv: null, c: null, w: 0, h: 0, bits: [], raf: 0 };
  var FX_COLORS = ["#ffbf00", "#f28cb8", "#1f6fe0", "#2bb673", "#ff8a00", "#8e5cf0"];
  function fxSize() {
    fx.cv = fx.cv || $("fx");
    if (!fx.cv) return;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    fx.w = scene.clientWidth; fx.h = scene.clientHeight;
    fx.cv.width = Math.round(fx.w * dpr); fx.cv.height = Math.round(fx.h * dpr);
    fx.c = fx.cv.getContext && fx.cv.getContext("2d");
    if (fx.c) fx.c.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  // x, y in pixels inside the scene. power: 1 for a full burst.
  function fxBurst(x, y, count, power) {
    if (!settings.animation || !window.requestAnimationFrame) return;
    if (!fx.c || fx.w !== scene.clientWidth) fxSize();
    if (!fx.c) return;
    var gentle = calm();
    var big = Math.min(fx.w, fx.h);
    if (gentle) count = Math.ceil(count / 3);
    for (var i = 0; i < count; i++) {
      var a = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      var sp = gentle ? big * 0.0012 : big * (0.006 + Math.random() * 0.008) * power;
      fx.bits.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (gentle ? 0 : big * 0.002 * power),
        s: big * (gentle ? 0.022 : 0.016 + Math.random() * 0.014) * Math.max(0.6, power), r: Math.random() * 6,
        vr: gentle ? 0 : (Math.random() - 0.5) * 0.25, life: 0, max: gentle ? 70 : 42 + Math.random() * 18,
        col: FX_COLORS[i % FX_COLORS.length], g: gentle ? 0 : big * 0.0005 });
    }
    // A soft ring that grows and fades.
    fx.bits.push({ ring: true, x: x, y: y, s: big * 0.03 * power, grow: big * (gentle ? 0.0015 : 0.006) * power, life: 0, max: gentle ? 50 : 26 });
    if (!fx.raf) fx.raf = requestAnimationFrame(fxFrame);
  }
  function fxFrame() {
    var c = fx.c;
    c.clearRect(0, 0, fx.w, fx.h);
    fx.bits = fx.bits.filter(function (b) { return b.life < b.max; });
    fx.bits.forEach(function (b) {
      b.life += 1;
      var k = b.life / b.max;
      c.globalAlpha = Math.max(0, 1 - k * k); // fades out smoothly, never blinks
      if (b.ring) {
        b.s += b.grow;
        c.strokeStyle = "#ffbf00"; c.lineWidth = Math.max(2, b.s * 0.12);
        c.beginPath(); c.arc(b.x, b.y, b.s, 0, Math.PI * 2); c.stroke();
        return;
      }
      b.vy += b.g; b.vx *= 0.97; b.vy *= 0.97;
      b.x += b.vx; b.y += b.vy; b.r += b.vr;
      fxStar(c, b.x, b.y, b.s * (1 - k * 0.4), b.r, b.col);
    });
    c.globalAlpha = 1;
    fx.raf = fx.bits.length ? requestAnimationFrame(fxFrame) : 0;
    if (!fx.raf) c.clearRect(0, 0, fx.w, fx.h);
  }
  function fxStar(c, x, y, s, rot, col) {
    c.save(); c.translate(x, y); c.rotate(rot); c.beginPath();
    for (var i = 0; i < 10; i++) {
      var rad = i % 2 ? s * 0.45 : s, ang = -Math.PI / 2 + i * Math.PI / 5;
      c[i ? "lineTo" : "moveTo"](Math.cos(ang) * rad, Math.sin(ang) * rad);
    }
    c.closePath(); c.fillStyle = col; c.fill();
    c.lineWidth = Math.max(1, s * 0.12); c.strokeStyle = "rgba(0,0,0,0.35)"; c.stroke();
    c.restore();
  }

  /* ---------- Tap and keyboard ---------- */
  function onPieceClick(p, e) {
    if (settings.scanning) return;
    if (Date.now() - p.lastDrag < 600) return; // the click that ends a drag
    if (Date.now() - p.lastTap < 800) return;  // already chosen on pointerup
    unlockAudio();
    // Keyboard, VoiceOver and ChromeVox send clicks with detail 0: move them on to the monsters.
    select(p, e.detail === 0);
  }

  function onTargetClick(i, e) {
    if (settings.scanning) return;
    unlockAudio();
    var t = targets[i];
    if (!selected) {
      react(t, "nope");
      announce(targetLabel(t) + ". Choose a shape first.");
      return;
    }
    attempt(selected, t, e.detail === 0 ? "key" : "tap");
  }

  function onPieceKey(p, e) {
    if (settings.scanning) return;
    var left = remaining().sort(function (a, b) { return a.slot - b.slot; });
    var i = left.indexOf(p);
    var next = null;
    switch (e.key) {
      case "ArrowRight": case "ArrowDown": next = left[(i + 1) % left.length]; break;
      case "ArrowLeft": case "ArrowUp": next = left[(i - 1 + left.length) % left.length]; break;
      case "Home": next = left[0]; break;
      case "End": next = left[left.length - 1]; break;
      case "Escape": if (selected) { e.preventDefault(); deselect(true); } return;
      default: return;
    }
    e.preventDefault();
    if (next) next.el.focus();
  }

  function onTargetKey(e) {
    if (settings.scanning) return;
    var i = Number(e.currentTarget.dataset.index);
    var n = targets.length;
    var next = -1;
    switch (e.key) {
      case "ArrowRight": case "ArrowDown": next = (i + 1) % n; break;
      case "ArrowLeft": case "ArrowUp": next = (i - 1 + n) % n; break;
      case "Escape":
        if (selected) { e.preventDefault(); var p = selected; deselect(true); p.el.focus(); }
        return;
      default: return;
    }
    e.preventDefault();
    targets[next].el.focus();
  }

  /* ---------- Drag and drop ---------- */
  var drag = null;
  var DRAG_START_PX = 8;

  function onPiecePointerDown(p, e) {
    if (settings.scanning || finished || p.done) return;
    if (e.button !== undefined && e.button !== 0) return;
    if (drag) return;
    unlockAudio();
    drag = { p: p, id: e.pointerId, x0: e.clientX, y0: e.clientY, moving: false, over: null };
    try { p.el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    p.el.addEventListener("pointermove", onDragMove);
    p.el.addEventListener("pointerup", onDragEnd);
    p.el.addEventListener("pointercancel", onDragCancel);
    p.el.addEventListener("lostpointercapture", onDragCancel);
  }

  function sceneUnits(clientX, clientY) {
    var r = scene.getBoundingClientRect();
    return { x: (clientX - r.left) / unit, y: (clientY - r.top) / unit };
  }

  // Which monster is under this point? Generous: the whole gray shape plus a margin.
  function targetAt(pt) {
    var best = null, bestD = Infinity;
    targets.forEach(function (t) {
      if (t.zone) {
        if (pt.x >= t.zone.x0 && pt.x < t.zone.x1 && pt.y >= t.zone.y0 && pt.y <= t.zone.y1) { best = t; bestD = -1; }
        return;
      }
      var half = t.size / 2 + 40;
      var dx = pt.x - t.cx, dy = pt.y - t.cy;
      if (Math.abs(dx) <= half && Math.abs(dy) <= half) {
        var d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = t; }
      }
    });
    return best;
  }

  function onDragMove(e) {
    if (!drag || e.pointerId !== drag.id) return;
    var dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    if (!drag.moving) {
      if (Math.abs(dx) < DRAG_START_PX && Math.abs(dy) < DRAG_START_PX) return;
      drag.moving = true;
      if (selected && selected !== drag.p) deselect(false);
      if (selected === drag.p) { drag.p.el.classList.remove("is-selected"); }
      drag.p.el.classList.add("is-dragging");
      pickUp(drag.p);
      drag.lx = e.clientX; drag.lt = performance.now(); drag.v = 0;
    }
    e.preventDefault();
    var nowT = performance.now(), dt = Math.max(8, nowT - drag.lt);
    drag.v = drag.v * 0.7 + ((e.clientX - drag.lx) / dt * 16) * 0.3; // pixels per frame, smoothed
    drag.lx = e.clientX; drag.lt = nowT;
    lean(drag.p, drag.v);
    drag.p.el.style.transform = "translate(" + dx + "px," + dy + "px) scale(1.12)";
    var t = targetAt(sceneUnits(e.clientX, e.clientY));
    if (t !== drag.over) {
      if (drag.over) drag.over.el.classList.remove("is-over");
      if (t) t.el.classList.add("is-over");
      drag.over = t;
    }
  }

  function endDragListeners(p) {
    p.el.removeEventListener("pointermove", onDragMove);
    p.el.removeEventListener("pointerup", onDragEnd);
    p.el.removeEventListener("pointercancel", onDragCancel);
    p.el.removeEventListener("lostpointercapture", onDragCancel);
    p.el.classList.remove("is-dragging");
    unlean(p);
    targets.forEach(function (t) { t.el.classList.remove("is-over"); });
  }

  function onDragEnd(e) {
    if (!drag || e.pointerId !== drag.id) return;
    var d = drag;
    drag = null;
    endDragListeners(d.p);
    if (!d.moving) {
      // A plain tap chooses the shape. Handled here, not on click, because
      // Chrome sometimes skips the click on a touch screen right after a drag.
      d.p.lastTap = Date.now();
      select(d.p, false);
      return;
    }
    d.p.lastDrag = Date.now();
    var t = targetAt(sceneUnits(e.clientX, e.clientY));
    if (selected === d.p) deselect(false);
    if (t) {
      attempt(d.p, t, "drag");
    } else {
      // Dropped somewhere else: float back to the bar quietly.
      d.p.el.style.transform = "";
      land(d.p);
      announce("The " + d.p.label.toLowerCase() + " went back to the bar.");
    }
  }

  function onDragCancel(e) {
    if (!drag || (e.pointerId !== undefined && e.pointerId !== drag.id)) return;
    if (e.type === "lostpointercapture" && !drag.moving) {
      // Some browsers drop capture on a plain tap; nothing to undo.
      var q = drag; drag = null; endDragListeners(q.p); return;
    }
    cancelDrag();
  }

  function cancelDrag() {
    if (!drag) return;
    var d = drag;
    drag = null;
    endDragListeners(d.p);
    if (d.moving) d.p.lastDrag = Date.now();
    if (!d.p.done) d.p.el.style.transform = "";
  }

  /* ---------- Win ---------- */
  function showWin() {
    root.classList.add("won");
    $("win-title").textContent = cfg.phrases.finish;
    $("win-score-value").textContent = String(score);
    $("btn-next").hidden = settings.level >= cfg.levels.length - 1;
    showPanel("panel-win", null, $("btn-again"));
  }
  function hideWin() {
    if (openPanel && (openPanel.id === "panel-win" || openPanel.id === "panel-champion")) hidePanel(true);
  }

  /* ---------- Champion party (after the last level) ----------
     Every monster from every level dances in with confetti and a fanfare, then
     a champion certificate pops up with a star for each level, the final score,
     and SG's "Woo hoo" followed by the champion line. With Animation off,
     nothing moves: the sparkles stay still and everything shows at once. */
  var party = { timers: [], raf: 0 };
  var championName = "";
  function later(fn, ms) { party.timers.push(setTimeout(fn, ms)); }
  function allMonsters() {
    var seen = {}, list = [];
    cfg.levels.forEach(function (lv) {
      (lv.targets || []).forEach(function (t) {
        if (t.monster && !seen[t.monster]) { seen[t.monster] = true; list.push(t.monster); }
      });
    });
    return list;
  }
  function showChampion() {
    stopParty();
    root.classList.add("won");
    var ov = $("panel-champion");
    var anim = settings.animation;
    var n = cfg.levels.length;
    $("champion-count").textContent = String(n);
    // The name stays only while the page is open; it is never saved or sent anywhere.
    $("champion-name-input").value = championName;
    $("champion-score").textContent = String(score);
    try {
      $("champion-date").textContent = new Date().toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
    } catch (e) { $("champion-date").textContent = ""; }

    var row = $("party-monsters");
    row.innerHTML = "";
    allMonsters().forEach(function (src, i) {
      var img = document.createElement("img");
      img.src = src; img.alt = ""; img.draggable = false;
      img.style.setProperty("--i", String(i));
      row.appendChild(img);
    });
    var stars = $("champion-levels");
    stars.innerHTML = "";
    var starSvg = $("tpl-star").innerHTML;
    for (var i = 0; i < n; i++) {
      var li = document.createElement("li");
      li.innerHTML = starSvg + "<span>Level " + (i + 1) + "</span>";
      stars.appendChild(li);
    }

    ov.classList.toggle("is-intro", anim);
    ov.classList.remove("show-stars");
    showPanel("panel-champion", null, $("champion-title"));
    startConfetti(anim && !calm());
    playFanfare();
    var popAt = anim ? 2300 : 0;
    later(function () {
      ov.classList.remove("is-intro");
      $("champion-title").focus(); // it could not take focus while hidden
      say("finish", false);
      say("champion", true);
    }, popAt);
    // One star for each level, popping in with a chime.
    var starsAt = popAt + (anim ? 600 : 900);
    stars.querySelectorAll("li").forEach(function (li, k) {
      later(function () { li.classList.add("is-on"); playChime(k); }, starsAt + k * 450);
    });
  }
  function stopParty() {
    party.timers.forEach(clearTimeout);
    party.timers = [];
    if (party.raf) cancelAnimationFrame(party.raf);
    party.raf = 0;
  }

  // Confetti in the monsters' colours. Still sparkles when Animation is off.
  var CONFETTI_COLORS = ["#e0282e", "#1f6fe0", "#f28cb8", "#ffbf00", "#2bb673", "#ff8a00", "#8e5cf0"];
  function startConfetti(moving) {
    var cv = $("confetti");
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var w = cv.clientWidth || window.innerWidth, h = cv.clientHeight || window.innerHeight;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    var c = cv.getContext && cv.getContext("2d");
    if (!c) return;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    var size = Math.max(10, Math.min(w, h) / 45);
    if (!moving) {
      c.clearRect(0, 0, w, h);
      for (var k = 0; k < 70; k++) {
        drawSparkle(c, Math.random() * w, Math.random() * h, size * (0.6 + Math.random() * 0.8), CONFETTI_COLORS[k % CONFETTI_COLORS.length]);
      }
      return;
    }
    var bits = [];
    function burst(x, count) {
      for (var j = 0; j < count; j++) {
        var a = -Math.PI / 2 + (Math.random() - 0.5) * 1.6;
        var sp = h * (0.012 + Math.random() * 0.018);
        bits.push({ x: x, y: h + 10, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3,
          s: size * (0.6 + Math.random() * 0.7), col: CONFETTI_COLORS[j % CONFETTI_COLORS.length],
          star: Math.random() < 0.25 });
      }
    }
    burst(w * 0.2, 90); burst(w * 0.8, 90);
    later(function () { burst(w * 0.5, 110); }, 700);
    later(function () { burst(w * 0.3, 70); burst(w * 0.7, 70); }, 2400);
    var start = performance.now();
    function frame(now) {
      var t = now - start;
      c.clearRect(0, 0, w, h);
      var fade = t > 6500 ? Math.max(0, 1 - (t - 6500) / 1500) : 1;
      c.globalAlpha = fade;
      bits.forEach(function (b) {
        b.vy += h * 0.0004; b.vx *= 0.99; b.vy = Math.min(b.vy, h * 0.006);
        b.x += b.vx + Math.sin((t + b.r * 300) / 300) * 0.6; b.y += b.vy; b.r += b.vr;
        if (b.y > h + 40) return;
        if (b.star) { drawSparkle(c, b.x, b.y, b.s, b.col); return; }
        c.save(); c.translate(b.x, b.y); c.rotate(b.r);
        c.fillStyle = b.col; c.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2);
        c.restore();
      });
      c.globalAlpha = 1;
      if (fade > 0) party.raf = requestAnimationFrame(frame); else { party.raf = 0; c.clearRect(0, 0, w, h); }
    }
    party.raf = requestAnimationFrame(frame);
  }
  function drawSparkle(c, x, y, s, col) {
    c.save(); c.translate(x, y); c.fillStyle = col; c.beginPath();
    for (var i = 0; i < 8; i++) {
      var rad = i % 2 ? s * 0.22 : s * 0.6, a = i * Math.PI / 4;
      c[i ? "lineTo" : "moveTo"](Math.cos(a) * rad, Math.sin(a) * rad);
    }
    c.closePath(); c.fill(); c.restore();
  }

  /* ---------- Switch scanning ---------- */
  var scan = { timer: null, phase: "piece", idx: 0, laps: 0 };

  function scanItems() {
    if (scan.phase === "piece") return remaining().sort(function (a, b) { return a.slot - b.slot; });
    return targets;
  }
  function paintScan() {
    var items = scanItems();
    pieces.concat(targets).forEach(function (x) { x.el.classList.remove("scan-on"); });
    if (!settings.scanning || finished || !items.length) return;
    if (scan.idx >= items.length) scan.idx = 0;
    items[scan.idx].el.classList.add("scan-on");
  }
  function scanTick() {
    if (window.FaceSwitch && window.FaceSwitch.holdsScan()) return; // the face switch moves the light itself
    var items = scanItems();
    if (!items.length) return;
    scan.idx += 1;
    if (scan.idx >= items.length) {
      scan.idx = 0;
      if (scan.phase === "target") {
        scan.laps += 1;
        if (scan.laps >= 3) { // nothing chosen after three passes: back to the shapes
          deselect(true);
          scan.phase = "piece";
        }
      }
    }
    paintScan();
  }
  function restartScanTimer() {
    clearInterval(scan.timer);
    if (!settings.scanning || finished) return;
    scan.timer = setInterval(scanTick, Math.max(0.5, (window.FaceSwitch && window.FaceSwitch.scanSeconds()) || Number(settings.scanSeconds) || 2) * 1000);
  }
  function startScan() {
    clearInterval(scan.timer);
    scan.phase = "piece"; scan.idx = 0; scan.laps = 0;
    deselect(false);
    root.classList.add("scanning");
    $("scan-hint").hidden = false;
    paintScan();
    restartScanTimer();
    fitScene();
  }
  function stopScan() {
    clearInterval(scan.timer);
    scan.timer = null;
    root.classList.remove("scanning");
    $("scan-hint").hidden = true;
    pieces.concat(targets).forEach(function (x) { x.el.classList.remove("scan-on"); });
    fitScene();
  }
  function pauseScan() { clearInterval(scan.timer); scan.timer = null; }
  // Face or sound switch: Forward, Back and Select move through the same choices (shared/face-switch.js).
  if (window.FaceSwitch) window.FaceSwitch.setScanner({
    items: function () { return settings.scanning && !openPanel && !finished ? scanItems().map(function (x) { return x.el; }) : []; },
    index: function () { var n = scanItems().length; return n ? Math.min(scan.idx, n - 1) : -1; },
    go: function (i) { scan.idx = i; paintScan(); },
    select: function () { scanSelect(); },
    resume: function () { restartScanTimer(); }
  });
  function scanSelect() {
    if (finished) return;
    unlockAudio();
    var items = scanItems();
    if (!items.length) return;
    var item = items[Math.min(scan.idx, items.length - 1)];
    if (scan.phase === "piece") {
      select(item, false);
      scan.phase = "target"; scan.idx = 0; scan.laps = 0;
      paintScan();
      restartScanTimer();
    } else {
      attempt(selected, item, "scan");
    }
  }

  document.addEventListener("keydown", function (e) {
    if (!settings.scanning || openPanel) return;
    if (e.key !== " " && e.key !== "Enter" && e.key !== "Spacebar") return;
    if (e.target.closest && e.target.closest(".actions, .fs-exit")) return; // let toolbar buttons work
    e.preventDefault();
    if (!e.repeat) scanSelect();
  });
  stage.addEventListener("pointerdown", function (e) {
    if (!settings.scanning || openPanel) return;
    e.preventDefault();
    scanSelect();
  });

  /* ---------- Panels ---------- */
  var openPanel = null;
  var returnFocus = null;

  function showPanel(id, opener, focusEl) {
    if (openPanel) hidePanel(true);
    openPanel = $(id);
    returnFocus = opener || document.activeElement;
    openPanel.hidden = false;
    $("app").setAttribute("aria-hidden", "true");
    if (settings.scanning) pauseScan();
    var f = focusEl || openPanel.querySelector("h2");
    setTimeout(function () { f.focus(); }, 30);
  }
  function hidePanel(silent) {
    if (!openPanel) return;
    // Closing the level picker after a win (without picking) also starts a new game.
    var wasWin = openPanel.id === "panel-win" || openPanel.id === "panel-champion" ||
      (openPanel.id === "panel-levels" && finished);
    if (openPanel.id === "panel-champion") stopParty();
    openPanel.hidden = true;
    openPanel = null;
    $("app").removeAttribute("aria-hidden");
    if (silent) return;
    if (wasWin) {
      // Closing the win message starts a new game.
      newGame(false);
      var first = nextRemaining(-1);
      if (first && !settings.scanning) first.el.focus();
      return;
    }
    if (settings.scanning) {
      restartScanTimer();
      scene.focus();
    } else if (returnFocus && returnFocus.focus) {
      returnFocus.focus();
    }
  }
  document.querySelectorAll(".overlay").forEach(function (ov) {
    ov.addEventListener("click", function (e) {
      if (e.target.closest("[data-close]")) { hidePanel(); return; }
      if (e.target === ov && ov.id !== "panel-win" && ov.id !== "panel-champion") hidePanel();
    });
  });
  document.addEventListener("keydown", function (e) {
    if (!openPanel) return;
    if (e.key === "Escape") { e.preventDefault(); hidePanel(); return; }
    if (e.key === "Tab") { // keep focus inside the open panel
      var items = openPanel.querySelectorAll("button:not([hidden]), input, select, [tabindex='0']");
      if (!items.length) return;
      var first = items[0], last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === openPanel.querySelector("h2"))) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault(); first.focus();
      }
    }
  });

  /* ---------- Settings controls ---------- */
  function applySettings() {
    root.classList.toggle("hc", !!settings.highContrast);
    root.classList.toggle("no-motion", !settings.animation);
    root.classList.toggle("calm", !!settings.animation && !!settings.calmMotion);
    root.classList.toggle("juicy", !!settings.animation && !settings.calmMotion);
  }
  function bindSettings() {
    var voice = $("set-voice"), vol = $("set-volume"), anim = $("set-animation"),
        hc = $("set-contrast"), scanBox = $("set-scanning"), speed = $("set-scan-speed"),
        levelSel = $("set-level");
    voice.checked = !!settings.voice;
    var style = $("set-voice-style");
    style.value = voiceStyle();
    style.addEventListener("change", function () {
      settings.voiceStyle = style.value; saveSettings();
      unlockAudio(); say("correct");
    });
    vol.value = settings.volume;
    vol.setAttribute("aria-valuetext", settings.volume + " percent");
    anim.checked = !!settings.animation;
    var calmBox = $("set-calm");
    calmBox.checked = !!settings.calmMotion;
    calmBox.addEventListener("change", function () { settings.calmMotion = calmBox.checked; saveSettings(); applySettings(); });
    hc.checked = !!settings.highContrast;
    scanBox.checked = !!settings.scanning;
    speed.value = String(settings.scanSeconds);
    if (!speed.value) speed.value = "2";

    if (cfg.levels.length > 1) {
      $("field-level").hidden = false;
      cfg.levels.forEach(function (l, i) {
        var o = document.createElement("option");
        o.value = String(i);
        o.textContent = "Level " + (i + 1) + (l.name ? ": " + l.name : "");
        levelSel.appendChild(o);
      });
      levelSel.value = String(settings.level);
      levelSel.addEventListener("change", function () {
        settings.level = Number(levelSel.value); saveSettings(); buildLevel();
      });
    }

    voice.addEventListener("change", function () { settings.voice = voice.checked; saveSettings(); if (voice.checked) { unlockAudio(); say("correct"); } });
    vol.addEventListener("input", function () {
      settings.volume = Number(vol.value);
      vol.setAttribute("aria-valuetext", vol.value + " percent");
      saveSettings();
    });
    vol.addEventListener("change", function () { unlockAudio(); say("correct"); });
    anim.addEventListener("change", function () { settings.animation = anim.checked; saveSettings(); applySettings(); });
    hc.addEventListener("change", function () { settings.highContrast = hc.checked; saveSettings(); applySettings(); });
    scanBox.addEventListener("change", function () {
      settings.scanning = scanBox.checked; saveSettings();
      if (settings.scanning) { startScan(); pauseScan(); } else { stopScan(); }
    });
    speed.addEventListener("change", function () { settings.scanSeconds = Number(speed.value); saveSettings(); });
  }

  /* ---------- Full screen ---------- */
  function isStandalone() {
    return window.navigator.standalone === true ||
      (window.matchMedia && (window.matchMedia("(display-mode: standalone)").matches ||
                             window.matchMedia("(display-mode: fullscreen)").matches));
  }
  function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function fsSupported() {
    return !!((root.requestFullscreen || root.webkitRequestFullscreen) &&
              (document.fullscreenEnabled || document.webkitFullscreenEnabled));
  }
  // In full screen, hide the top bar and show only an exit button.
  // iPhone Safari (and some other browsers) can't make a page full screen.
  // There the button still hides the top bar and shows only the exit button,
  // and the first time it explains Add to Home Screen for true full screen.
  var pseudoFs = false;
  function fallbackFullscreen() {
    pseudoFs = true;
    updateFsButton();
    fitScene();
    if (!settings.fsTipSeen && !isStandalone()) {
      settings.fsTipSeen = true;
      saveSettings();
      showPanel("panel-fullscreen", $("btn-exit-fs"));
    }
  }
  function updateFsButton() {
    var on = !!fsElement() || pseudoFs;
    var wasOn = root.classList.contains("is-fullscreen");
    root.classList.toggle("is-fullscreen", on);
    $("btn-exit-fs").hidden = !on;
    $("fullscreen-label").textContent = on ? "Exit full screen" : "Full screen";
    if (on && !wasOn) {
      // The button that was pressed is now hidden: move focus into the game.
      var first = nextRemaining(-1);
      if (!settings.scanning && first) first.el.focus(); else scene.focus();
      announce("Full screen. To leave, use the Exit full screen button in the top corner.");
    } else if (!on && wasOn) {
      $("btn-fullscreen").focus();
    }
  }
  function toggleFullscreen(e) {
    if (pseudoFs) { pseudoFs = false; updateFsButton(); fitScene(); return; }
    if (fsElement()) {
      var exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) { var p = exit.call(document); if (p && p.catch) p.catch(function () {}); }
      return;
    }
    if (!fsSupported() || isStandalone()) { fallbackFullscreen(); return; }
    try {
      var req = root.requestFullscreen ? root.requestFullscreen() : root.webkitRequestFullscreen();
      if (req && req.catch) req.catch(fallbackFullscreen);
    } catch (err) {
      fallbackFullscreen();
    }
  }
  document.addEventListener("fullscreenchange", function () { updateFsButton(); fitScene(); });
  document.addEventListener("webkitfullscreenchange", function () { updateFsButton(); fitScene(); });

  /* ---------- Start ---------- */
  if (!cfg.levels.length) {
    statusEl.textContent = "No levels found in js/config.js.";
    return;
  }
  applySettings();
  bindSettings();
  fitScene();
  buildLevel();

  $("btn-new").addEventListener("click", function () { unlockAudio(); newGame(false, true, true); });
  $("btn-directions").addEventListener("click", function () {
    unlockAudio();
    var text = (level.directions || "") + (activeRule() ? " " + ruleDirections(activeRule()) : "");
    announce(text);
    speak(text, false);
  });
  $("btn-settings").addEventListener("click", function (e) { showPanel("panel-settings", e.currentTarget); });
  $("btn-again").addEventListener("click", function () { hidePanel(); });
  // Go to any level, with the score at 0. Level 1 is "start over".
  function goToLevel(idx) {
    unlockAudio();
    hidePanel(true);
    settings.level = Math.max(0, Math.min(cfg.levels.length - 1, idx));
    saveSettings();
    // Drop a ?level=2 from the address so reloading the page stays on the picked level.
    try {
      if (/[?&]level=/.test(location.search) && history.replaceState) {
        history.replaceState(null, "", location.pathname + location.hash);
      }
    } catch (e) { /* ignore */ }
    var sel = $("set-level"); if (sel) sel.value = String(settings.level);
    score = 0;
    buildLevel();
    announce("Level " + (settings.level + 1) + ": " + (level.name || "") + ". " + (level.directions || ""));
    var first = nextRemaining(-1);
    if (first && !settings.scanning) first.el.focus();
  }

  // Level picker: a big button for each level, with its monsters.
  function showLevels(e) {
    var grid = $("level-grid");
    grid.innerHTML = "";
    cfg.levels.forEach(function (lv, i) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "level-btn" + (i === settings.level ? " is-current" : "");
      if (i === settings.level) b.setAttribute("aria-current", "true");
      var pics = (lv.targets || []).map(function (t) {
        return t.monster ? '<img src="' + esc(t.monster) + '" alt="" draggable="false">' : "";
      }).join("");
      b.innerHTML = '<span class="level-pics" aria-hidden="true">' + pics + "</span>" +
        '<span class="level-num">Level ' + (i + 1) + "</span>" +
        '<span class="level-name">' + esc(lv.name || "") + "</span>" +
        (i === settings.level ? '<span class="level-now">Playing now</span>' : "");
      b.setAttribute("aria-label", "Level " + (i + 1) + (lv.name ? ": " + lv.name : "") + (i === settings.level ? ", playing now" : ""));
      b.addEventListener("click", function () { goToLevel(i); });
      grid.appendChild(b);
    });
    showPanel("panel-levels", e && e.currentTarget, $("levels-title"));
  }
  $("btn-levels").addEventListener("click", showLevels);
  $("btn-win-levels").addEventListener("click", showLevels);
  $("btn-champ-levels").addEventListener("click", showLevels);
  $("btn-champ-again").addEventListener("click", function () { hidePanel(); });
  $("champion-name-input").addEventListener("input", function (e) { championName = e.target.value; });
  $("champion-name-input").addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); $("btn-champ-print").focus(); } // done typing
  });
  $("btn-champ-print").addEventListener("click", function () { try { window.print(); } catch (e) { /* ignore */ } });
  $("btn-next").addEventListener("click", function () {
    hidePanel(true);
    settings.level = Math.min(cfg.levels.length - 1, settings.level + 1);
    saveSettings();
    var sel = $("set-level"); if (sel) sel.value = String(settings.level);
    buildLevel();
    var first = nextRemaining(-1);
    if (first && !settings.scanning) first.el.focus();
  });
  var fsBtn = $("btn-fullscreen");
  // Opened from the Home Screen: start full screen (top bar hidden, only the
  // Exit full screen button showing), which brings back the buttons if needed.
  if (isStandalone()) { pseudoFs = true; updateFsButton(); fitScene(); }
  fsBtn.addEventListener("click", toggleFullscreen);
  $("btn-exit-fs").addEventListener("click", toggleFullscreen);


  if (window.ResizeObserver) new ResizeObserver(fitScene).observe(stage);
  window.addEventListener("resize", fitScene);
  window.addEventListener("orientationchange", function () { setTimeout(fitScene, 200); });
})();
