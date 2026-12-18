/*
 * Kitchen Math (pizza, cake, gingerbread person) - game logic.
 * You should not need to edit this file. Change pictures, names and words in
 * js/config.js.
 *
 * Ways to play, which all do the same thing:
 *   - Tap a topping, then tap the pizza or cake where it should go. The topping
 *     stays chosen, so more taps add more. (VoiceOver, ChromeVox and keyboard:
 *     Enter or Space on the topping, then on the pizza; it finds a free spot.)
 *   - Drag a topping onto the pizza or cake.
 *   - Teacher setup "by itself": tap a topping and it goes on.
 *   - Switch scanning (Settings): the buttons light up one at a time; a switch
 *     press chooses the lit-up one, and toppings go on by themselves.
 * Sauce, cheese, frosting and sprinkles always go on with one tap.
 * Moving toppings that are on: drag one to a new spot (drag it off to take it
 * off), or tap it and then tap a new spot. The Move button gives arrow buttons,
 * Next, Take off and Done, for keyboard, screen reader and switch users.
 * Recipe mode: a recipe card says what to add. Things not on the recipe, or more
 * than it needs, kindly do not go on.
 */
(function () {
  "use strict";

  /* ---------- Config ---------- */
  var userCfg = window.GAME_CONFIG || {};
  var cfg = {
    title: userCfg.title || "Kitchen Math",
    bases: (userCfg.bases || []).filter(function (b) { return b && b.id && b.picture; }),
    maxToppings: Number(userCfg.maxToppings) || 60,
    phrases: Object.assign({
      choose: "What do you want to make?",
      startFree: "Let's make a {base}!",
      startRecipe: "Let's make a {base}! Follow the recipe card.",
      pickTopping: "{item}. Now tap the {base}.",
      added: "{count} {things}.",
      spread: "{item}!",
      good: ["Yum!"],
      notOnRecipe: "The recipe doesn't have {item}.",
      enough: "That's {count} {things}. That's all the recipe needs!",
      lineDone: "That's {count} {things}. Just right!",
      finishFree: "What a great {base}!",
      finishRecipe: "You followed the recipe!"
    }, userCfg.phrases || {}),
    voiceRate: typeof userCfg.voiceRate === "number" ? userCfg.voiceRate : 0.9,
    startSetup: Object.assign({
      base: "choose", mode: "free", maxCount: 5, kinds: 2, spreads: true, bake: true, place: "tap"
    }, userCfg.startSetup || {}),
    defaults: Object.assign({
      voice: true, volume: 90, sounds: true, animation: true, highContrast: false,
      scanning: false, scanSeconds: 2
    }, userCfg.defaults || {})
  };
  // Pictures get "?v=" + imageVersion, so iPads load new pictures straight away
  // instead of old saved copies. Change imageVersion in config.js after swapping pictures.
  var imageVersion = userCfg.imageVersion ? String(userCfg.imageVersion) : "";
  function fresh(src) {
    if (!imageVersion || !src || /^(data:|blob:)/.test(src) || src.indexOf("?") >= 0) return src;
    return src + "?v=" + encodeURIComponent(imageVersion);
  }
  var baseById = {};
  cfg.bases.forEach(function (b) {
    b.picture = fresh(b.picture);
    if (b.oven && b.oven.picture) b.oven.picture = fresh(b.oven.picture);
    (b.spreads || []).concat(b.toppings || []).forEach(function (it) { if (it) it.picture = fresh(it.picture); });
    b.spreads = (b.spreads || []).filter(function (s) { return s && s.id && s.picture; });
    b.toppings = (b.toppings || []).filter(function (t) { return t && t.id && t.picture; });
    // area: one oval, or a list of ovals for a shape that is not round (gingerbread person).
    b.areas = (Array.isArray(b.area) ? b.area : [b.area || {}]).map(function (a) {
      return Object.assign({ x: 50, y: 50, rx: 34, ry: 34 }, a || {});
    });
    b.area = b.areas[0];
    // autoArea: where toppings go when they go on by themselves (the cake top), if not everywhere.
    if (b.autoArea) b.autoAreas = (Array.isArray(b.autoArea) ? b.autoArea : [b.autoArea]).map(function (a) {
      return Object.assign({ x: 50, y: 50, rx: 34, ry: 34 }, a);
    });
    b.toppingSize = Number(b.toppingSize) || 12;
    // writing: where a name can be written in icing (x, y middle; w widest; h letter height; squash for a top seen from the side).
    b.writing = b.writing ? Object.assign({ x: 50, y: 50, w: 60, h: 10, squash: 1, color: "white" }, b.writing) : null;
    b.groups = b.groups || [];
    b.spreads.forEach(function (s) {
      s.kind = "spread";
      if (!s.group) s.group = s.id;
      if (b.groups.indexOf(s.group) < 0) b.groups.push(s.group);
    });
    b.toppings.forEach(function (t) {
      t.kind = "topping";
      if (t.area) t.areas = (Array.isArray(t.area) ? t.area : [t.area]).map(function (a) {
        return Object.assign({ x: 50, y: 50, rx: 5, ry: 5 }, a);
      });
    });
    b.items = {};
    b.spreads.concat(b.toppings).forEach(function (it) { b.items[it.id] = it; });
    baseById[b.id] = b;
  });

  /* ---------- Settings (remembered on this device) ---------- */
  var STORE_KEY = "kitchen.settings";
  var SETUP_KEY = "kitchen.setup";
  // Movement effects start on, even when the device has Reduce Motion on (SG, Dec 17 2026):
  // a teacher turns them off in Settings. A setting saved before then may have copied the
  // device's Reduce Motion without anyone choosing it, so it starts on again once (motionV).
  var settings = Object.assign({}, cfg.defaults);
  try {
    var saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    if (saved && typeof saved === "object" && saved.motionV !== 2) delete saved.animation;
    if (saved && typeof saved === "object") Object.assign(settings, saved);
  } catch (e) { /* storage unavailable: use defaults */ }
  // Face or sound switch on (shared/face-switch.js): one press needs scanning. Not saved.
  var faceScan = !!(window.FaceSwitch && window.FaceSwitch.active()) && !settings.scanning;
  if (faceScan) settings.scanning = true;
  function saveSettings() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(Object.assign({}, settings, faceScan ? { scanning: false } : {}, { motionV: 2 }))); } catch (e) { /* ignore */ }
  }

  /* ---------- Teacher setup: config, then saved, then a setup link ---------- */
  function cleanSetup(s) {
    var max = Number(s.maxCount), kinds = Number(s.kinds);
    return {
      base: baseById[s.base] ? s.base : "choose",
      mode: s.mode === "recipe" ? "recipe" : "free",
      maxCount: [3, 5, 10].indexOf(max) >= 0 ? max : 5,
      kinds: kinds >= 1 && kinds <= 3 ? Math.round(kinds) : 2,
      spreads: s.spreads !== false,
      bake: s.bake !== false,
      place: s.place === "auto" ? "auto" : "tap",
      // Write a name: a word the teacher chose (students trace it, no typing). "" = students type.
      word: okWord(cleanWord(s.word))
    };
  }
  function okWord(w) { return w && !(window.KitchenWordFilter && window.KitchenWordFilter.isBlocked(w)) ? w : ""; }
  var setup = cleanSetup(cfg.startSetup);
  try {
    var savedSetup = JSON.parse(localStorage.getItem(SETUP_KEY) || "null");
    if (savedSetup && typeof savedSetup === "object") {
      // A word saved before Dec 12 2026 may have come from testing: start clear (wordV marks a word saved on purpose).
      if (savedSetup.wordV !== 2) savedSetup.word = "";
      setup = cleanSetup(Object.assign({}, setup, savedSetup));
    }
  } catch (e) { /* ignore */ }
  var locked = false;
  var fromLink = false;
  var aliveLink = false; // testing: the gingerbread person comes alive (&alive=1, visit only)
  try {
    var q = new URLSearchParams(location.search);
    if (q.has("base") || q.has("mode")) {
      fromLink = true;
      setup = cleanSetup({
        base: q.get("base") || "choose",
        mode: q.get("mode") || "free",
        maxCount: q.get("max") || setup.maxCount,
        kinds: q.get("kinds") || setup.kinds,
        spreads: q.get("spreads") !== "0",
        bake: q.get("bake") !== "0",
        place: q.get("place") || setup.place,
        word: q.get("word") || ""
      });
    }
    locked = q.get("lock") === "1";
    aliveLink = q.get("alive") === "1";
  } catch (e) { /* ignore */ }
  function saveSetup() {
    if (fromLink) return; // a student's link never changes the device's own setup
    try { localStorage.setItem(SETUP_KEY, JSON.stringify(Object.assign({ wordV: 2 }, setup))); } catch (e) { /* ignore */ }
  }

  /* ---------- Elements ---------- */
  var $ = function (id) { return document.getElementById(id); };
  var root = document.documentElement;
  var stage = $("stage");
  var pickEl = $("pick");
  var makeEl = $("make");
  var tray = $("tray");
  var plate = $("plate");
  var plateArea = $("plate-area");
  var plateBase = $("plate-base");
  var spreadsEl = $("plate-spreads");
  var toppingsEl = $("plate-toppings");
  var recipeEl = $("recipe");
  var recipeLines = $("recipe-lines");
  var promptEl = $("prompt");
  var live = $("live");

  /* ---------- Words ---------- */
  function cap(s) { s = String(s || ""); return s.charAt(0).toUpperCase() + s.slice(1); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function plural(item) { return item.plural || item.name + "s"; }
  function things(item, n) { return n === 1 ? item.name : plural(item); }
  function fill(text, o) {
    o = o || {};
    return String(text)
      .replace(/\{base\}/g, base ? base.name : "")
      .replace(/\{item\}/g, o.item ? o.item.name : "")
      .replace(/\{count\}/g, o.count !== undefined ? o.count : "")
      .replace(/\{things\}/g, o.item ? things(o.item, o.count) : "");
  }
  function pick(list) {
    if (!Array.isArray(list)) return list || "";
    return list[Math.floor(Math.random() * list.length)] || "";
  }
  function listWords(words) {
    if (words.length < 2) return words.join("");
    return words.slice(0, -1).join(", ") + " and " + words[words.length - 1];
  }

  /* ---------- Voice ---------- */
  var synth = window.speechSynthesis || null;
  var NOVELTY = /^(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|jester|organ|pipe organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|ralph|kathy|grandma|grandpa|eddy|flo|reed|rocko|sandy|shelley)\b/i;
  var GOOD_NAMES = /\b(ava|samantha|allison|susan|zoe|evan|nathan|noelle|joelle|nicky|tom|serena|karen|daniel|kate|moira|tessa|aria|jenny|guy|michelle)\b/i;
  var chosenVoice = null, voiceSearched = false, badVoices = {};
  function scoreVoice(v) {
    var name = v.name || "", lang = (v.lang || "").replace("_", "-").toLowerCase();
    if (lang.indexOf("en") !== 0) return -1;
    if (NOVELTY.test(name) || badVoices[v.voiceURI || name]) return -1;
    var s = 0;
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
    voices.forEach(function (v) { var sc = scoreVoice(v); if (sc > bestScore) { bestScore = sc; best = v; } });
    chosenVoice = best;
    return best;
  }
  if (synth) {
    pickVoice();
    if (synth.addEventListener) synth.addEventListener("voiceschanged", pickVoice);
    else synth.onvoiceschanged = pickVoice;
  }
  var keepAlive = [];
  function speak(text) {
    if (!settings.voice || !text || !synth || !window.SpeechSynthesisUtterance) return;
    var vol = Math.max(0, Math.min(100, settings.volume)) / 100;
    if (vol === 0) return;
    if (!voiceSearched) pickVoice();
    var u = new SpeechSynthesisUtterance(text);
    var v = chosenVoice;
    if (v) { u.voice = v; u.lang = v.lang; } else { u.lang = root.lang || "en"; }
    u.rate = cfg.voiceRate;
    u.volume = vol;
    if (v && !v.localService) {
      // Online voices (like Google's) fail without internet: fall back to the device voice.
      u.onerror = function (ev) {
        if (ev && (ev.error === "interrupted" || ev.error === "canceled")) return;
        badVoices[v.voiceURI || v.name] = true;
        pickVoice();
        speak(text);
      };
    }
    keepAlive.push(u);
    if (keepAlive.length > 6) keepAlive.shift();
    if (synth.speaking || synth.pending) {
      synth.cancel();
      // Safari can drop a phrase spoken right after cancel(): wait a moment.
      setTimeout(function () { synth.speak(u); }, 80);
    } else {
      synth.speak(u);
    }
  }

  /* ---------- Game sounds (made on the fly, no files) ---------- */
  var audioCtx = null;
  function ensureAudio() {
    try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (e) { /* ignore */ }
    if (!audioCtx) {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) { try { audioCtx = new Ctx(); } catch (e) { audioCtx = null; } }
    }
    if (audioCtx && audioCtx.state !== "running" && audioCtx.resume) audioCtx.resume().catch(function () {});
  }
  function tone(freq, start, dur, type, peak, slideTo) {
    var t0 = audioCtx.currentTime + 0.02 + start;
    var osc = audioCtx.createOscillator();
    var gain = audioCtx.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }
  function swish(peak) {
    // A soft "spread" sound: filtered noise that sweeps.
    var len = Math.floor(audioCtx.sampleRate * 0.5);
    var buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    var src = audioCtx.createBufferSource();
    src.buffer = buf;
    var f = audioCtx.createBiquadFilter();
    f.type = "bandpass";
    f.Q.value = 1.2;
    var t0 = audioCtx.currentTime + 0.02;
    f.frequency.setValueAtTime(500, t0);
    f.frequency.exponentialRampToValueAtTime(2200, t0 + 0.45);
    var g = audioCtx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.48);
    src.connect(f).connect(g).connect(audioCtx.destination);
    src.start(t0);
    src.stop(t0 + 0.5);
  }
  // kind: "pick", "plop", "spread", "nope", "undo", "finish", or for Comes alive "boing", "step", "giggle", "yawn"
  function playSound(kind) {
    if (!settings.sounds) return;
    var vol = Math.max(0, Math.min(100, settings.volume)) / 100;
    if (vol === 0) return;
    ensureAudio();
    if (!audioCtx) return;
    var p = 0.3 * vol + 0.0002;
    if (kind === "pick") {
      tone(660, 0, 0.12, "sine", p * 0.6);
    } else if (kind === "plop") {
      tone(520 + Math.random() * 160, 0, 0.16, "sine", p, 180);
    } else if (kind === "spread") {
      swish(p * 1.4);
    } else if (kind === "nope") {
      // Soft and low, never a buzzer.
      tone(440, 0, 0.22, "sine", p * 0.5);
      tone(392, 0.16, 0.3, "sine", p * 0.45);
    } else if (kind === "tick") {
      tone(1200, 0, 0.06, "square", p * 0.25);
    } else if (kind === "ding") {
      tone(1318.5, 0, 1.6, "sine", p);
      tone(2637, 0, 0.9, "sine", p * 0.3);
    } else if (kind === "swoosh") {
      swish(p);
    } else if (kind === "undo") {
      tone(500, 0, 0.14, "sine", p * 0.6, 300);
    } else if (kind === "boing") {
      tone(260, 0, 0.3, "sine", p * 0.8, 720);
    } else if (kind === "step") {
      tone(700 + Math.random() * 250, 0, 0.06, "triangle", p * 0.35, 420);
    } else if (kind === "giggle") {
      [[880, 0], [1046.5, 0.11], [932, 0.22], [1174.7, 0.33]].forEach(function (n) { tone(n[0], n[1], 0.1, "sine", p * 0.55, n[0] * 1.15); });
    } else if (kind === "yawn") {
      tone(520, 0, 0.7, "triangle", p * 0.45, 300);
    } else if (kind === "finish") {
      [[392, 0], [523.25, 0.16], [659.25, 0.32], [783.99, 0.48]].forEach(function (n) { tone(n[0], n[1], 0.25, "triangle", p); });
      [523.25, 659.25, 783.99, 1046.5].forEach(function (f) { tone(f, 0.7, 1.3, "triangle", p * 0.7); });
    }
  }

  /* ---------- Screen reader announcements ---------- */
  var announceTimer = null;
  function announce(text) {
    live.textContent = "";
    clearTimeout(announceTimer);
    announceTimer = setTimeout(function () { live.textContent = text; }, 60);
  }
  // Show, say and announce.
  function tell(text, shown) {
    promptEl.textContent = shown !== undefined ? shown : text;
    announce(text);
    speak(text);
  }

  /* ---------- Game state ---------- */
  var screen = "pick";     // "pick" (choose pizza or cake) or "make"
  var base = null;         // the base being decorated
  var spreadsOn = {};      // group -> spread id
  var placed = [];         // toppings on the base: { id, x, y, rot, el }
  var history = [];        // for Undo
  var selected = null;     // id of the chosen topping (tap mode)
  var moving = null;       // the placed topping being moved (Move mode)
  var moveRun = 0;         // arrow presses in a row count as one Undo step
  var recipe = [];         // recipe lines: { item, count } (count 0 for spreads)
  var finished = false;
  var cards = {};          // item id -> card element
  var own = [];            // toppings students added ("Add your own"), in memory only
  function allToppings() { return base.toppings.concat(own); }

  function countOf(id) {
    var n = 0;
    placed.forEach(function (p) { if (p.id === id) n += 1; });
    return n;
  }
  function recipeLine(item) {
    for (var i = 0; i < recipe.length; i++) if (recipe[i].item.id === item.id) return recipe[i];
    return null;
  }
  function lineDone(line) {
    return line.item.kind === "spread" ? spreadsOn[line.item.group] === line.item.id : countOf(line.item.id) >= line.count;
  }
  function recipeDone() {
    return setup.mode === "recipe" && recipe.length > 0 && recipe.every(lineDone);
  }

  // What is on it, in words: "tomato sauce, cheese, 3 mushrooms and 1 olive".
  function contents() {
    var words = [];
    base.groups.forEach(function (g) { if (spreadsOn[g]) words.push(base.items[spreadsOn[g]].name); });
    if (word) words.push('"' + word.text + '" in ' + (ICING[word.color] || ICING.white).name + " icing");
    allToppings().forEach(function (t) {
      var n = countOf(t.id);
      if (n) words.push(n + " " + things(t, n));
    });
    return words;
  }
  function describe() {
    var w = contents();
    return w.length ? "Your " + base.name + " has " + listWords(w) + "." : "Your " + base.name + " is plain so far.";
  }

  /* ---------- Choosing pizza or cake ---------- */
  function buildPick() {
    var row = $("pick-row");
    row.innerHTML = "";
    row.dataset.count = String(cfg.bases.length);
    cfg.bases.forEach(function (b) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pick-card";
      btn.dataset.base = b.id;
      btn.innerHTML = '<span class="pick-pic"><img src="' + esc(b.picture) + '" alt="" draggable="false"></span><span class="pick-name">' + esc(cap(b.name)) + "</span>";
      btn.addEventListener("click", function () { ensureAudio(); startBase(b.id); });
      row.appendChild(btn);
    });
  }
  function showPick(quiet) {
    screen = "pick";
    finished = false;
    base = null;
    makeEl.hidden = true;
    pickEl.hidden = false;
    unbake();
    party(false);
    var line = cfg.phrases.choose;
    $("pick-title").textContent = line;
    if (!quiet) { announce(line); speak(line); }
    if (settings.scanning) startScan(); else stopScan();
  }

  /* ---------- Making ---------- */
  function startBase(id, quiet) {
    base = baseById[id] || cfg.bases[0];
    screen = "make";
    spreadsOn = {};
    placed = [];
    history = [];
    selected = null;
    moving = null;
    finished = false;
    party(false);
    unbake();
    spreadsEl.innerHTML = "";
    toppingsEl.innerHTML = "";
    clearWord();
    plateBase.src = base.picture;
    preloadOven();
    pickEl.hidden = true;
    makeEl.hidden = false;
    root.dataset.base = base.id;
    recipe = setup.mode === "recipe" ? makeRecipe() : [];
    buildTray();
    buildRecipe();
    refresh();
    var line = fill(setup.mode === "recipe" ? cfg.phrases.startRecipe : cfg.phrases.startFree);
    if (setup.mode === "recipe") line += " " + recipeWords();
    promptEl.textContent = fill(setup.mode === "recipe" ? cfg.phrases.startRecipe : cfg.phrases.startFree);
    if (quiet) announce(line); else { announce(line); speak(line); }
    if (settings.scanning) startScan(); else stopScan();
    fit();
  }

  function shuffled(list) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function makeRecipe() {
    var lines = [];
    if (setup.spreads) {
      // One of each group for the first group (sauce, frosting); later groups
      // (cheese, sprinkles) are usually included too.
      base.groups.forEach(function (g, i) {
        var opts = base.spreads.filter(function (s) { return s.group === g; });
        if (!opts.length) return;
        if (i > 0 && opts.length > 1 && Math.random() < 0.3) return;
        lines.push({ item: opts[Math.floor(Math.random() * opts.length)], count: 0 });
      });
    }
    var kinds = Math.min(setup.kinds, base.toppings.length);
    shuffled(base.toppings).slice(0, kinds).forEach(function (t) {
      lines.push({ item: t, count: 1 + Math.floor(Math.random() * setup.maxCount) });
    });
    return lines;
  }
  function recipeWords() {
    return "The recipe says: " + listWords(recipe.map(function (l) {
      return l.item.kind === "spread" ? l.item.name : l.count + " " + things(l.item, l.count);
    })) + ".";
  }

  function picHtml(src, cls) {
    return '<span class="' + cls + '"><img src="' + esc(src) + '" alt="" draggable="false"></span>';
  }
  // The picture for a card. With spreadCardsOnBase (gingerbread person), a spread
  // is shown on top of the base, so thin icing lines are easy to see.
  function itemPicHtml(item, cls) {
    if (item.kind !== "spread" || !base.spreadCardsOnBase) return picHtml(item.picture, cls);
    return '<span class="' + cls + '"><span class="pic-stack">' +
      '<img src="' + esc(base.picture) + '" alt="" draggable="false">' +
      '<img src="' + esc(item.picture) + '" alt="" draggable="false"></span></span>';
  }

  function buildTray() {
    tray.innerHTML = "";
    cards = {};
    base.spreads.concat(allToppings()).forEach(function (item) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "card" + (item.kind === "spread" ? " is-spread" : "");
      btn.dataset.id = item.id;
      btn.innerHTML = itemPicHtml(item, "card-pic") +
        '<span class="card-name">' + esc(cap(item.name)) + "</span>" +
        '<span class="card-count" aria-hidden="true"></span>';
      btn.addEventListener("pointerdown", function (e) { onCardPointerDown(item.id, e); });
      btn.addEventListener("click", function (e) { onCardClick(item.id, e); });
      tray.appendChild(btn);
      cards[item.id] = btn;
    });
    // "Write a name": trace a name in icing (bases with a writing box).
    if (base.writing) {
      var wr = document.createElement("button");
      wr.type = "button";
      wr.className = "card card-write is-spread";
      wr.id = "btn-write";
      wr.innerHTML = '<span class="card-pic"><svg aria-hidden="true" viewBox="0 0 48 48"><path d="M6 38 15 12l9 26M9.5 29h11" fill="none" stroke="#14213d" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="0.1 5.2"/><path d="M28 36c4-10 8-14 11-14s2 6-3 9-6 5 1 5" fill="none" stroke="#e05297" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span class="card-name">Write a name</span>';
      wr.addEventListener("click", function (e) { if (!settings.scanning) openWrite(e.currentTarget); });
      tray.appendChild(wr);
    }
    // "Add your own": a drawing becomes a new topping card.
    var add = document.createElement("button");
    add.type = "button";
    add.className = "card card-add";
    add.id = "btn-own";
    add.innerHTML = '<span class="card-pic"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg></span><span class="card-name">Add your own</span>';
    add.addEventListener("click", function (e) { openOwn(e.currentTarget); });
    tray.appendChild(add);
    layoutTray();
  }
  function layoutTray() {
    if (!base) return;
    var n = base.spreads.length + base.toppings.length + own.length + 1;
    var narrow = root.classList.contains("narrow");
    var cols = narrow ? Math.min(Math.ceil(n / 2), stage.clientWidth < 560 ? 4 : 6) : (n > 9 ? 3 : 2);
    tray.style.setProperty("--cols", cols);
    tray.style.setProperty("--rows", Math.max(1, Math.ceil(n / cols)));
  }

  function buildRecipe() {
    recipeEl.hidden = setup.mode !== "recipe";
    recipeLines.innerHTML = "";
    recipe.forEach(function (line) {
      var li = document.createElement("li");
      li.className = "line" + (line.item.kind === "spread" ? " is-spread" : "");
      var dots = "";
      if (line.count) {
        for (var i = 0; i < line.count; i++) dots += '<span class="dot"></span>';
      }
      li.innerHTML = itemPicHtml(line.item, "line-pic") +
        '<span class="line-text" aria-hidden="true">' +
          (line.count ? '<span class="line-num">' + line.count + "</span>" : "") +
          '<span class="line-name">' + esc(cap(line.count ? things(line.item, line.count) : line.item.name)) + "</span>" +
        "</span>" +
        (line.count ? '<span class="dots" aria-hidden="true">' + dots + "</span>" : "") +
        '<span class="sr-only line-sr"></span>';
      line.el = li;
      recipeLines.appendChild(li);
    });
  }

  function updateRecipe() {
    recipe.forEach(function (line) {
      var done = lineDone(line);
      line.el.classList.toggle("is-done", done);
      var sr = line.el.querySelector(".line-sr");
      if (line.count) {
        var have = Math.min(countOf(line.item.id), line.count);
        Array.prototype.forEach.call(line.el.querySelectorAll(".dot"), function (d, i) { d.classList.toggle("is-on", i < have); });
        sr.textContent = line.count + " " + things(line.item, line.count) + ". You have " + countOf(line.item.id) + "." + (done ? " Done." : "");
      } else {
        sr.textContent = cap(line.item.name) + "." + (done ? " Done." : " Not yet.");
      }
    });
  }

  function updateCards() {
    if (!base) return;
    base.spreads.concat(allToppings()).forEach(function (item) {
      var c = cards[item.id];
      if (!c) return;
      var label = cap(item.name);
      if (item.kind === "spread") {
        var on = spreadsOn[item.group] === item.id;
        c.classList.toggle("is-on", on);
        c.setAttribute("aria-pressed", on ? "true" : "false");
        if (on) label += ", on the " + base.name;
      } else {
        var n = countOf(item.id);
        c.querySelector(".card-count").textContent = n ? String(n) : "";
        c.classList.toggle("has-count", n > 0);
        c.classList.toggle("is-selected", selected === item.id);
        c.setAttribute("aria-pressed", selected === item.id ? "true" : "false");
        if (n) label += ", " + n + " on the " + base.name;
      }
      c.setAttribute("aria-label", label);
    });
  }

  function updatePlate() {
    var label = cap(base.name) + ". " + describe().replace("Your " + base.name + " ", "It ").replace("It is plain so far.", "Plain so far.");
    if (selected) label += " Press to put on a " + base.items[selected].name + ".";
    plate.setAttribute("aria-label", label);
    plate.classList.toggle("is-ready", !!selected && !finished);
    $("btn-undo").disabled = !history.length;
    $("btn-undo").hidden = !!moving;
    $("btn-done").hidden = setup.mode === "recipe" || !!moving;
    $("btn-move").hidden = !placed.length || !!moving;
    $("move-tools").hidden = !moving;
    placed.forEach(function (p) { p.el.classList.toggle("is-picked", p === moving); });
    if (moving) {
      var it = base.items[moving.id];
      plate.setAttribute("aria-label", cap(base.name) + ". Moving a " + it.name + ". " + describe().replace("Your " + base.name + " ", "It "));
    }
  }

  function refresh() { updateCards(); updateRecipe(); updatePlate(); }

  /* ---------- Spreads ---------- */
  function drawSpreads(animateGroup) {
    spreadsEl.innerHTML = "";
    base.groups.forEach(function (g, i) {
      var id = spreadsOn[g];
      if (!id) return;
      var img = document.createElement("img");
      img.className = "spread" + (animateGroup === g && settings.animation ? " arrive" : "");
      img.src = base.items[id].picture;
      img.alt = "";
      img.draggable = false;
      img.style.zIndex = String(i + 1);
      spreadsEl.appendChild(img);
    });
  }

  // Can this go on? Says kindly why not. Returns true if it can.
  function allowed(item) {
    if (setup.mode !== "recipe") {
      if (item.kind === "topping" && placed.length >= cfg.maxToppings) {
        playSound("nope");
        tell("The " + base.name + " is full! Use Undo to take some off.");
        return false;
      }
      return true;
    }
    var line = recipeLine(item);
    if (!line) {
      playSound("nope");
      nudge(item.id);
      tell(fill(cfg.phrases.notOnRecipe, { item: item.kind === "topping" ? { name: plural(item) } : item }) + " " + nextRecipeHint());
      return false;
    }
    if (item.kind === "topping" && countOf(item.id) >= line.count) {
      playSound("nope");
      nudge(item.id);
      tell(fill(cfg.phrases.enough, { item: item, count: line.count }) + " " + nextRecipeHint());
      return false;
    }
    return true;
  }
  function nextRecipeHint() {
    for (var i = 0; i < recipe.length; i++) {
      var l = recipe[i];
      if (lineDone(l)) continue;
      if (l.item.kind === "spread") return "It needs " + l.item.name + ".";
      var left = l.count - countOf(l.item.id);
      return "It needs " + left + " more " + things(l.item, left) + ".";
    }
    return "";
  }
  function nudge(id) {
    var c = cards[id];
    if (!c || !settings.animation) return;
    c.classList.remove("nudge");
    void c.offsetWidth;
    c.classList.add("nudge");
    setTimeout(function () { c.classList.remove("nudge"); }, 600);
  }

  function applySpread(id) {
    if (finished && setup.mode === "recipe") return;
    var item = base.items[id];
    if (spreadsOn[item.group] === id) {
      tell("The " + base.name + " already has " + item.name + ".");
      return;
    }
    if (!allowed(item)) return;
    history.push({ type: "spread", group: item.group, prev: spreadsOn[item.group] || null });
    spreadsOn[item.group] = id;
    drawSpreads(item.group);
    playSound("spread");
    afterAdd(item);
  }

  /* ---------- Toppings ---------- */
  // The area can be several ovals (gingerbread person): inside any of them counts.
  // A shape with rect: true is a rectangle (the side of the cake): rx and ry are half its size.
  function inOval(a, x, y) {
    var dx = (x - a.x) / a.rx, dy = (y - a.y) / a.ry;
    if (a.rect) return Math.abs(dx) <= 1 && Math.abs(dy) <= 1;
    return dx * dx + dy * dy <= 1;
  }
  // Where a topping may go: its own area if it must stay there (candles on top), or the whole base.
  // A topping placed by hand may hang over the edge a little (config "overhang", in
  // percent of the picture), so it can sit on the rim and show past the border.
  function areasFor(item) {
    var list = item && item.keepIn && item.areas ? item.areas : base.areas;
    var o = (Number(base.overhang) || 0) * (item && item.keepIn ? 0.5 : 1);
    if (!o) return list;
    return list.map(function (a) { return { x: a.x, y: a.y, rx: a.rx + o, ry: a.ry + o, rect: a.rect }; });
  }
  function inArea(x, y, item) {
    return areasFor(item).some(function (a) { return inOval(a, x, y); });
  }
  // Pull a point that is just outside onto the edge of the nearest shape.
  function clampToArea(x, y, item) {
    if (inArea(x, y, item)) return { x: x, y: y };
    var best = null, bestD = Infinity;
    areasFor(item).forEach(function (a) {
      var dx = (x - a.x) / a.rx, dy = (y - a.y) / a.ry;
      var d = Math.sqrt(dx * dx + dy * dy) || 1;
      var p = a.rect ?
        { x: a.x + Math.max(-1, Math.min(1, dx)) * a.rx, y: a.y + Math.max(-1, Math.min(1, dy)) * a.ry } :
        { x: a.x + dx / d * a.rx, y: a.y + dy / d * a.ry };
      var far = Math.hypot(p.x - x, p.y - y);
      if (far < bestD) { bestD = far; best = p; }
    });
    return best;
  }
  // A random oval of a list, bigger ones more often.
  function randomOval(list) {
    var total = 0;
    list.forEach(function (a) { total += a.rx * a.ry; });
    var r = Math.random() * total;
    for (var i = 0; i < list.length; i++) {
      r -= list[i].rx * list[i].ry;
      if (r <= 0) return list[i];
    }
    return list[0];
  }
  // A free spot: try some random spots and keep the one furthest from the others.
  // A topping with its own "area" (eyes on the head) goes there when it goes on by itself.
  function freeSpot(item) {
    var best = null, bestD = -1;
    var list = item && item.areas ? item.areas : (base.autoAreas || base.areas);
    for (var i = 0; i < 40; i++) {
      var a = randomOval(list), x, y;
      if (a.rect) {
        x = a.x + (Math.random() * 2 - 1) * 0.9 * a.rx; y = a.y + (Math.random() * 2 - 1) * 0.9 * a.ry;
      } else {
        var ang = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 0.92;
        x = a.x + Math.cos(ang) * r * a.rx; y = a.y + Math.sin(ang) * r * a.ry;
      }
      var d = 999;
      placed.forEach(function (p) { d = Math.min(d, Math.hypot(p.x - x, p.y - y)); });
      if (d > bestD) { bestD = d; best = { x: x, y: y }; }
    }
    return best;
  }
  function makeToppingEl(item, p, animate) {
    var img = document.createElement("img");
    img.className = "topping" + (item.stand ? " stand" : "") + (animate ? " arrive" : "");
    img.src = item.picture;
    img.alt = "";
    img.draggable = false;
    img.style.left = p.x + "%";
    img.style.top = p.y + "%";
    img.style.width = (Number(item.size) || base.toppingSize) + "%";
    img.style.setProperty("--rot", p.rot + "deg");
    if (base.depth) img.style.zIndex = String(Math.round(p.y * 10));
    toppingsEl.appendChild(img);
    return img;
  }
  // spot: {x, y} in percent of the base, or null for a free spot.
  function addTopping(id, spot, quiet) {
    if (finished && setup.mode === "recipe") return;
    var item = base.items[id];
    if (!allowed(item)) return;
    var p = spot ? clampToArea(spot.x, spot.y, item) : freeSpot(item);
    p.id = id;
    p.rot = item.spin === false ? 0 : Math.round(Math.random() * 70 - 35);
    p.el = makeToppingEl(item, p, settings.animation && !quiet);
    p.el.kitchenSpot = p;
    placed.push(p);
    history.push({ type: "topping", p: p });
    playSound("plop");
    afterAdd(item);
  }

  function afterAdd(item) {
    refresh();
    var n = countOf(item.id);
    var line = recipeLine(item);
    var words;
    if (item.kind === "spread") words = fill(cfg.phrases.spread, { item: item });
    else if (line && n === line.count) words = fill(cfg.phrases.lineDone, { item: item, count: n });
    else words = fill(cfg.phrases.added, { item: item, count: n });
    words = cap(words);
    if (recipeDone()) { tell(words); setTimeout(finish, 900); return; }
    if (setup.mode === "recipe" && line && lineDone(line)) words += " " + nextRecipeHint();
    tell(words);
  }

  function undo() {
    if (!history.length) { announce("Nothing to undo."); return; }
    if (baking) return;
    if (finished) { finished = false; party(false); unbake(); }
    var h = history.pop();
    var what;
    if (moving) moving = null;
    if (h.type === "topping") {
      var i = placed.indexOf(h.p);
      if (i >= 0) placed.splice(i, 1);
      h.p.el.remove();
      what = base.items[h.p.id].name;
    } else if (h.type === "move") {
      setSpot(h.p, h.x, h.y);
      if (h.rot !== undefined) setRot(h.p, h.rot);
      playSound("undo");
      refresh();
      tell("Moved the " + base.items[h.p.id].name + " back.");
      return;
    } else if (h.type === "word") {
      stopPiping();
      var gone = word;
      word = h.prev;
      renderWord();
      playSound("undo");
      refresh();
      if (settings.scanning) { scan.idx = 0; paintScan(); }
      tell(gone ? "Took off " + gone.text + "." : "Undone.");
      return;
    } else if (h.type === "remove") {
      placed.splice(Math.min(h.index, placed.length), 0, h.p);
      toppingsEl.appendChild(h.p.el);
      playSound("plop");
      refresh();
      tell("Put the " + base.items[h.p.id].name + " back on.");
      return;
    } else {
      what = base.items[spreadsOn[h.group]].name;
      if (h.prev) spreadsOn[h.group] = h.prev; else delete spreadsOn[h.group];
      drawSpreads(null);
    }
    playSound("undo");
    refresh();
    tell("Took off the " + what + ".");
  }

  /* ---------- Write a name in icing ----------
     A name or word shows as dotted letters on the cake (or gingerbread person).
     Trace each line with a finger to pipe the icing. "Pipe it for me" pipes one
     line (for switch, keyboard and screen reader users). The name is kept in this
     page's memory only: it is never saved or put in a link. */
  var writingEl = $("plate-writing");
  var traceSvg = $("trace-board");
  var word = null;        // the name on the base: { text, color, flat, letterOf, total, mapped, done }
  var draft = null;       // the name being traced in the big window (same shape)
  var piping = 0;         // animation frame while "Pipe it for me" runs
  var ICING = {
    white: { name: "white", fill: "#ffffff", edge: "#968c80" },
    pink: { name: "pink", fill: "#ff7eb6", edge: "#b8436f" },
    blue: { name: "blue", fill: "#4aa8ff", edge: "#1d5fa8" },
    chocolate: { name: "chocolate", fill: "#6b3a1e", edge: "#3a1d0c" }
  };
  var PAD = 3, LINE = 1.3; // board margin and icing width, in letter units (a letter is 10 high)
  // Capital letters as lines to trace, in a box 10 high (y goes down). Each line
  // is traced in the order given, from its first point, the way letters are taught.
  function arc(cx, cy, rx, ry, a0, a1) {
    var pts = [], n = Math.max(4, Math.ceil(Math.abs(a1 - a0) / 12));
    for (var i = 0; i <= n; i++) {
      var a = (a0 + (a1 - a0) * i / n) * Math.PI / 180;
      pts.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
    }
    return pts;
  }
  var GLYPHS = {
    A: [10, [[[0, 10], [5, 0], [10, 10]], [[2.2, 6], [7.8, 6]]]],
    B: [8, [[[0, 0], [0, 10]], [[0, 0], [4.5, 0]].concat(arc(4.5, 2.5, 2.7, 2.5, -90, 90), [[0, 5]]), [[0, 5], [5, 5]].concat(arc(5, 7.5, 3, 2.5, -90, 90), [[0, 10]])]],
    C: [9, [arc(5, 5, 5, 5, -40, -320)]],
    D: [9, [[[0, 0], [0, 10]], [[0, 0], [3.5, 0]].concat(arc(3.5, 5, 5.5, 5, -90, 90), [[0, 10]])]],
    E: [7, [[[7, 0], [0, 0], [0, 10], [7, 10]], [[0, 5], [5.5, 5]]]],
    F: [7, [[[7, 0], [0, 0], [0, 10]], [[0, 5], [5.5, 5]]]],
    G: [10, [arc(5, 5, 5, 5, -40, -360).concat([[6, 5]])]],
    H: [8, [[[0, 0], [0, 10]], [[8, 0], [8, 10]], [[0, 5], [8, 5]]]],
    I: [0, [[[0, 0], [0, 10]]]],
    J: [6.5, [[[6.5, 0], [6.5, 7]].concat(arc(3.25, 7, 3.25, 3, 0, 180))]],
    K: [8, [[[0, 0], [0, 10]], [[8, 0], [0, 6.5]], [[2.6, 4.6], [8, 10]]]],
    L: [7, [[[0, 0], [0, 10], [7, 10]]]],
    M: [10, [[[0, 10], [0, 0], [5, 7], [10, 0], [10, 10]]]],
    N: [8, [[[0, 10], [0, 0], [8, 10], [8, 0]]]],
    O: [10, [arc(5, 5, 5, 5, -90, -450)]],
    P: [7.5, [[[0, 10], [0, 0], [4.5, 0]].concat(arc(4.5, 2.6, 3, 2.6, -90, 90), [[0, 5.2]])]],
    Q: [10, [arc(5, 5, 5, 5, -90, -450), [[6.2, 7], [10, 10.5]]]],
    R: [7.5, [[[0, 10], [0, 0], [4.5, 0]].concat(arc(4.5, 2.6, 3, 2.6, -90, 90), [[0, 5.2]]), [[3.5, 5.2], [7.5, 10]]]],
    S: [8, [arc(4, 2.6, 4, 2.6, -15, -270).concat(arc(4, 7.4, 4, 2.6, -90, 165))]],
    T: [9, [[[0, 0], [9, 0]], [[4.5, 0], [4.5, 10]]]],
    U: [8, [[[0, 0], [0, 6]].concat(arc(4, 6, 4, 4, 180, 0), [[8, 0]])]],
    V: [9, [[[0, 0], [4.5, 10], [9, 0]]]],
    W: [12, [[[0, 0], [3, 10], [6, 2.5], [9, 10], [12, 0]]]],
    X: [8, [[[0, 0], [8, 10]], [[8, 0], [0, 10]]]],
    Y: [9, [[[0, 0], [4.5, 5]], [[9, 0], [4.5, 5], [4.5, 10]]]],
    Z: [8, [[[0, 0], [8, 0], [0, 10], [8, 10]]]]
  };
  function cleanWord(t) {
    return String(t || "").toUpperCase().replace(/[^A-Z ]/g, "").replace(/\s+/g, " ").trim().slice(0, 24).trim();
  }
  var GAP = 3, SPACE = 5, LGAP = 4; // between letters, for a space, between two lines (letter units)
  var TWO_H = 1.35; // two lines may stand a bit taller than the writing box's one-line height
  function lineWidth(t) {
    var w = 0;
    t.split("").forEach(function (ch, i) { w += (ch === " " ? SPACE : GLYPHS[ch][0]) + (i ? GAP : 0); });
    return w;
  }
  // One line, or two lines split at a space: whichever lets the letters be
  // biggest in the base's writing box (long words shrink to fit either way).
  function chooseLines(text) {
    var box = (base && base.writing) || { w: 60, h: 10 };
    var best = [text], bestK = Math.min(box.h / 10, box.w / Math.max(1, lineWidth(text)));
    for (var i = 1; i < text.length - 1; i++) {
      if (text[i] !== " ") continue;
      var a = text.slice(0, i), b = text.slice(i + 1);
      var k = Math.min(box.h * TWO_H / (20 + LGAP), box.w / Math.max(lineWidth(a), lineWidth(b)));
      if (k > bestK * 1.04) { best = [a, b]; bestK = k; }
    }
    return best;
  }
  // The word as flat lines in letter units (10 high), with a margin, for the big
  // window. Two lines are centred under each other; total is the widest line and
  // height the letters' height (10 for one line).
  function layoutFlat(text) {
    var lines = chooseLines(text), total = 0;
    lines.forEach(function (t) { total = Math.max(total, lineWidth(t)); });
    var strokes = [], letterOf = [], rowOf = [], li = 0;
    lines.forEach(function (t, row) {
      var cursor = (total - lineWidth(t)) / 2, top = PAD + row * (10 + LGAP);
      t.split("").forEach(function (ch) {
        if (ch !== " ") {
          GLYPHS[ch][1].forEach(function (line) {
            var pts = [];
            for (var i = 0; i < line.length; i++) {
              var a = line[i], b = line[i + 1];
              if (!b) { pts.push(a); break; }
              var n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.6));
              for (var j = 0; j < n; j++) pts.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]);
            }
            strokes.push(pts.map(function (q) { return { x: PAD + cursor + q[0], y: top + q[1] }; }));
            letterOf.push(li);
            rowOf.push(row);
          });
        }
        cursor += (ch === " " ? SPACE : GLYPHS[ch][0]) + GAP;
        li++;
      });
      li++; // the space where the lines were split
    });
    return { flat: strokes, letterOf: letterOf, rowOf: rowOf, total: total, lines: lines.length, height: 10 + (lines.length - 1) * (10 + LGAP) };
  }
  // Put the flat word onto the base: centred in its writing box, flattened (squash)
  // to match a top seen from the side, and bent a little to follow the oval (bend).
  function mapWord(w) {
    var box = base.writing, sq = box.squash || 1;
    var hgt = w.height || 10, rows = w.lines || 1;
    var k = Math.min(box.h * (rows > 1 ? TWO_H : 1) / hgt, box.w / Math.max(w.total, 1));
    w.k = k;
    // On a top seen from the side the lines are squashed together, so push
    // them apart by about two icing widths (thick icing must not touch).
    var push = rows > 1 ? Math.max(0, icingWidth(w) * 2.2 - LGAP * k * sq) : 0;
    w.mapped = w.flat.map(function (pts, i) {
      var shift = rows > 1 ? (((w.rowOf && w.rowOf[i]) || 0) - (rows - 1) / 2) * push : 0;
      return pts.map(function (p) {
        var dx = (p.x - PAD - w.total / 2) * k, t = dx / (box.w / 2);
        return { x: box.x + dx, y: box.y + shift + (p.y - PAD - hgt / 2) * k * sq - (box.bend || 0) * t * t };
      });
    });
  }
  function polyPts(pts, upto) {
    var n = upto === undefined ? pts.length : Math.max(1, Math.min(pts.length, upto));
    var out = [];
    for (var i = 0; i < n; i++) out.push(pts[i].x.toFixed(2) + "," + pts[i].y.toFixed(2));
    return out.join(" ");
  }
  function motionOn() { return !!settings.animation; }
  function hyp(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  // Piped icing as a thick, glossy rope with ridges. widths (one per point, in the
  // same units as pts) let it swell where the finger went slowly and thin where it
  // went fast. mul scales the widths (the cake is smaller than the big window).
  function ropeSvg(c, pts, widths, upto, mul) {
    var n = upto === undefined ? pts.length : Math.max(1, Math.min(pts.length, upto));
    mul = mul || 1;
    if (n < 2) {
      var w0 = ((widths && widths[0]) || LINE) * mul, p0 = pts[0];
      return '<circle cx="' + p0.x.toFixed(2) + '" cy="' + p0.y.toFixed(2) + '" r="' + (w0 * 0.72).toFixed(2) + '" fill="' + c.fill + '" stroke="' + c.edge + '" stroke-width="' + (w0 * 0.22).toFixed(2) + '"/>';
    }
    // Runs of segments with about the same width share one path.
    var runs = [], cur = null;
    for (var i = 0; i < n - 1; i++) {
      var a = widths && widths[i] !== undefined ? widths[i] : LINE, b = widths && widths[i + 1] !== undefined ? widths[i + 1] : a;
      var w = Math.round(((a + b) / 2) * 20) / 20 * mul;
      if (!cur || Math.abs(cur.w - w) > 0.001) {
        cur = { w: w, d: "M" + pts[i].x.toFixed(2) + " " + pts[i].y.toFixed(2) };
        runs.push(cur);
      }
      cur.d += "L" + pts[i + 1].x.toFixed(2) + " " + pts[i + 1].y.toFixed(2);
    }
    var cap = '" fill="none" stroke-linecap="round" stroke-linejoin="round"/>', h = "";
    runs.forEach(function (r) { h += '<path d="' + r.d + '" stroke="' + c.edge + '" stroke-width="' + (r.w * 1.45).toFixed(2) + cap; });
    runs.forEach(function (r) { h += '<path d="' + r.d + '" stroke="' + c.fill + '" stroke-width="' + r.w.toFixed(2) + cap; });
    // ridges from the star tip, then a shine along the top
    runs.forEach(function (r) { h += '<path d="' + r.d + '" stroke="' + c.edge + '" stroke-opacity="0.32" stroke-width="' + (r.w * 0.16).toFixed(2) + '" stroke-dasharray="' + (r.w * 0.5).toFixed(2) + " " + (r.w * 0.35).toFixed(2) + cap; });
    runs.forEach(function (r) { h += '<path d="' + r.d + '" stroke="#ffffff" stroke-opacity="0.6" stroke-width="' + (r.w * 0.2).toFixed(2) + '" transform="translate(' + (-r.w * 0.15).toFixed(2) + " " + (-r.w * 0.2).toFixed(2) + ')' + cap; });
    return h;
  }
  function icingWidth(w) { return Math.max(1.2, w.k * LINE); }
  // The name on the cake (or gingerbread person).
  function renderWord() {
    if (!word) { writingEl.innerHTML = ""; return; }
    var c = ICING[word.color] || ICING.white, h = "", mul = icingWidth(word) / LINE;
    word.mapped.forEach(function (pts, i) { h += ropeSvg(c, pts, word.widths && word.widths[i], undefined, mul); });
    writingEl.innerHTML = h;
  }

  /* The big tracing window. */
  function openWrite(opener) {
    if (!base || !base.writing) return;
    var list = $("write-colors");
    list.innerHTML = "";
    var start = (word && word.color) || base.writing.color || "white";
    Object.keys(ICING).forEach(function (id) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "btn";
      b.dataset.color = id;
      b.setAttribute("aria-pressed", id === start ? "true" : "false");
      b.innerHTML = '<span class="swatch" style="background:' + ICING[id].fill + ";border-color:" + ICING[id].edge + '"></span><span>' + cap(ICING[id].name) + "</span>";
      b.addEventListener("click", function () {
        Array.prototype.forEach.call(list.children, function (o) { o.setAttribute("aria-pressed", o === b ? "true" : "false"); });
      });
      list.appendChild(b);
    });
    var fixed = setup.word;
    $("write-text").value = fixed || (word ? word.text : "");
    $("write-text").readOnly = !!fixed;
    $("write-fixed").hidden = !fixed;
    $("write-status").textContent = "";
    showPanel("panel-write", opener);
    setTimeout(function () { (fixed ? $("btn-write-go") : $("write-text")).focus(); }, 60);
  }
  // The key press or switch press that opens the window must not also pipe the
  // first line, so presses are ignored for a moment after it opens.
  var traceReadyAt = 0;
  function startWriting() {
    var text = cleanWord($("write-text").value);
    if (!text) { $("write-status").textContent = "Type a name or word first (letters A to Z)."; $("write-text").focus(); return; }
    // A kind filter: never says the word back.
    if (!okWord(text)) {
      $("write-text").value = "";
      $("write-status").textContent = "Let's pick a different word.";
      tell("Let's pick a different word.");
      playSound("nope");
      $("write-text").focus();
      return;
    }
    var on = $("write-colors").querySelector('[aria-pressed="true"]');
    var lay = layoutFlat(text);
    draft = { text: text, color: on ? on.dataset.color : "white", flat: lay.flat, letterOf: lay.letterOf, rowOf: lay.rowOf, total: lay.total, height: lay.height, lines: lay.lines, done: 0, idx: 0,
      widths: lay.flat.map(function () { return []; }) };
    traceReadyAt = performance.now() + 450;
    stopPiping();
    fx = [];
    pen = null;
    traceDown = null;
    stretch = { x: 0, y: 0 };
    bag.ready = false;
    glideT0 = performance.now() + 600;
    // Room above the letters for the piping bag.
    traceSvg.setAttribute("viewBox", "0 -6 " + (lay.total + PAD * 2).toFixed(1) + " " + (lay.height + PAD * 2 + 6));
    $("trace-title").textContent = "Trace " + text;
    $("btn-trace-put").querySelector("span").textContent = "Put it on the " + base.name;
    hidePanel(true);
    showPanel("panel-trace", $("btn-write"));
    renderDraft();
    startLoop();
    tell("Trace " + text.split("").join(" ") + " with your finger. Start at the green dot." +
      (settings.scanning ? " Press your switch to pipe each line." : " Or press Pipe it for me."),
      "Trace the dots to write " + text + "!");
  }
  $("btn-write-go").addEventListener("click", startWriting);
  $("write-text").addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); startWriting(); }
  });

  /* Motion in the tracing window (all of it off in calm mode):
     - the bag follows the tip, tilts the way it is going, squeezes while icing
       comes out and slowly empties;
     - a soft glowing dot slides along the next line to show the way;
     - dots pop as the icing covers them, and a few sparkles when a letter is done;
     - a gentle magnet: near the line, the bag and the end of the icing are pulled
       onto the line, and stretch back to it when the finger strays. */
  var pen = null;          // where the finger is on the board, while it is down
  var traceDown = null;
  var fx = [];             // pops and sparkles
  var bag = { x: 0, y: 0, ang: 32, sq: 0, ready: false };
  var stretch = { x: 0, y: 0 };
  var lastAdvance = 0, travel = { x: 1, y: 0 }, penSpeed = 0, lastPen = null, glideT0 = 0;
  var loopId = 0, pipeWait = 0;
  var MAG = 4.5, TOL = 2.8;

  function draftDone() { return draft && draft.done >= draft.flat.length; }
  function anchorPt() {
    var pts = draft.flat[draft.done];
    return pts[Math.max(0, Math.min(draft.idx, pts.length) - 1)];
  }
  function nearestAhead(p) {
    var pts = draft.flat[draft.done], best = 1e9;
    for (var j = Math.max(0, draft.idx - 1); j <= Math.min(pts.length - 1, draft.idx + 6); j++) best = Math.min(best, hyp(pts[j], p));
    return best;
  }
  function piped() {
    var n = 0, all = 0;
    draft.flat.forEach(function (pts, i) { all += pts.length; if (i < draft.done) n += pts.length; });
    return (n + draft.idx) / Math.max(1, all);
  }
  // Where the bag's tip goes now.
  function bagTarget() {
    var a = anchorPt();
    if (pen && motionOn()) {
      var d = nearestAhead(pen), s = clamp((d - 2) / 4, 0.3, 1);
      return { x: a.x + (pen.x - a.x) * s, y: a.y + (pen.y - a.y) * s };
    }
    if (pen) return pen;
    return { x: a.x + stretch.x, y: a.y + stretch.y };
  }

  function renderDraft() {
    if (!draft) return;
    var c = ICING[draft.color] || ICING.white, h = "";
    // A line along the bottom, like writing on a line.
    for (var row = 0; row < (draft.lines || 1); row++) {
      var by = PAD + 10 + row * (10 + LGAP);
      h += '<line x1="1" y1="' + by + '" x2="' + (draft.total + PAD * 2 - 1) + '" y2="' + by + '" stroke="rgba(20,33,61,0.18)" stroke-width="0.25" stroke-linecap="round"/>';
    }
    draft.flat.forEach(function (pts, i) {
      if (i < draft.done) { h += ropeSvg(c, pts, draft.widths[i]); return; }
      var now = i === draft.done;
      var rest = now ? pts.slice(Math.max(0, draft.idx - 1)) : pts;
      if (rest.length > 1) h += '<polyline points="' + polyPts(rest) + '" fill="none" stroke="' + (now ? "#14213d" : "rgba(20,33,61,0.35)") +
        '" stroke-width="' + (now ? 0.75 : 0.55) + '" stroke-linecap="round" stroke-dasharray="0.01 1.5"/>';
    });
    h += '<g id="tr-now"></g><g id="tr-glide"></g><g id="tr-fx"></g><g id="tr-bag"></g><g id="tr-cursor"></g>';
    traceSvg.innerHTML = h;
    paintNow();
    paintBag();
    paintCursor();
    paintFx(performance.now());
    var done = draftDone();
    $("btn-trace-put").disabled = !done;
    $("btn-trace-auto").hidden = done;
    $("btn-trace-all").hidden = done;
  }
  // The line being piped: its icing, the stretch toward the finger, and the start dot.
  function paintNow() {
    var g = traceSvg.querySelector("#tr-now");
    if (!g || !draft) return;
    if (draftDone()) { g.innerHTML = ""; return; }
    var c = ICING[draft.color] || ICING.white, pts = draft.flat[draft.done], h = "";
    if (draft.idx > 0) h += ropeSvg(c, pts, draft.widths[draft.done], draft.idx);
    var a = anchorPt();
    if (draft.idx > 0 && Math.hypot(stretch.x, stretch.y) > 0.05) {
      var e = { x: a.x + stretch.x, y: a.y + stretch.y }, w = (draft.widths[draft.done][draft.idx - 1] || LINE) * 0.8;
      h += ropeSvg(c, [a, e], [w, w * 0.7]);
    }
    if (draft.idx < pts.length - 1) {
      var at = pts[Math.min(draft.idx, pts.length - 1)];
      if (!motionOn()) {
        // An arrow pointing the way to go (calm mode; otherwise the glowing dot shows it).
        var nx = pts[Math.min(draft.idx + 3, pts.length - 1)], ang = Math.atan2(nx.y - at.y, nx.x - at.x) * 180 / Math.PI;
        h += '<path d="M1.7 0 L4.2 0 M3.1 -1 L4.3 0 L3.1 1" fill="none" stroke="#2a9d5a" stroke-width="0.5" stroke-linecap="round" stroke-linejoin="round" transform="translate(' + at.x.toFixed(2) + " " + at.y.toFixed(2) + ") rotate(" + ang.toFixed(1) + ')"/>';
      }
      h += '<circle class="trace-start" cx="' + at.x.toFixed(2) + '" cy="' + at.y.toFixed(2) + '" r="1.2" fill="#2a9d5a" stroke="#ffffff" stroke-width="0.35"/>';
    }
    g.innerHTML = h;
  }
  function paintBag() {
    var g = traceSvg.querySelector("#tr-bag");
    if (!g || !draft) return;
    if (draftDone()) { g.innerHTML = ""; return; }
    if (!motionOn() || !bag.ready) {
      var t = bagTarget();
      bag.x = t.x; bag.y = t.y; bag.ang = 32; bag.sq = 0; bag.ready = true;
    }
    g.innerHTML = bagSvg(bag, ICING[draft.color] || ICING.white, 1 - piped() * 0.7);
  }
  // The piping bag: its tip is where the icing comes out. It leans up and to the
  // right so it does not hide the letters, tilts with the way it moves, squeezes
  // (narrower, shorter) while icing comes out, and the icing inside goes down.
  // A big, clear pointer for mice and trackpads (the system cursor is hidden on
  // the board): a black and white ring with a dot at the exact spot, so it shows
  // on any icing colour and on the paper. Drawn above the bag.
  var hoverPt = null;
  function paintCursor() {
    var g = traceSvg.querySelector("#tr-cursor");
    if (!g) return;
    var p = pen || hoverPt;
    if (!p || !draft || draftDone() || !showCursor) { g.innerHTML = ""; return; }
    var x = p.x.toFixed(2), y = p.y.toFixed(2);
    g.innerHTML = '<g pointer-events="none">' +
      '<circle cx="' + x + '" cy="' + y + '" r="1.25" fill="none" stroke="#000000" stroke-width="0.6"/>' +
      '<circle cx="' + x + '" cy="' + y + '" r="1.25" fill="none" stroke="#ffe14d" stroke-width="0.3"/>' +
      '<circle cx="' + x + '" cy="' + y + '" r="0.3" fill="#000000" stroke="#ffffff" stroke-width="0.14"/>' +
      "</g>";
  }
  var showCursor = false; // only for a mouse or pen; a finger is its own pointer
  function bagSvg(b, c, fill) {
    var sx = 1 - 0.16 * b.sq, sy = 1 - 0.07 * b.sq, top = -1.4 - 4.6 * fill, hw = 0.5 + 1.65 * fill;
    return '<g class="piping-bag" transform="translate(' + b.x.toFixed(2) + " " + b.y.toFixed(2) + ") rotate(" + b.ang.toFixed(1) + ') scale(0.8)" pointer-events="none">' +
      '<g transform="scale(' + sx.toFixed(3) + " " + sy.toFixed(3) + ')">' +
      '<path d="M-0.5 -1.4 L' + (-hw).toFixed(2) + " " + top.toFixed(2) + " Q0 " + (top - 1 * fill).toFixed(2) + " " + hw.toFixed(2) + " " + top.toFixed(2) + ' L0.5 -1.4 Z" fill="' + c.fill + '" stroke="' + c.edge + '" stroke-width="0.15"/>' +
      '<path d="M-0.55 -1.3 L-3.1 -8.2 Q0 -9.6 3.1 -8.2 L0.55 -1.3 Z" fill="rgba(255,255,255,0.45)" stroke="#5b6b8c" stroke-width="0.22" stroke-linejoin="round"/>' +
      '<path d="M-2.2 -6.6 Q-1.6 -4 -0.6 -2.2" fill="none" stroke="#ffffff" stroke-opacity="0.8" stroke-width="0.3" stroke-linecap="round"/>' +
      '<path d="M-1.4 -9.1 Q0 -8.4 1.4 -9.1 L0.9 -10.4 Q0 -10 -0.9 -10.4 Z" fill="#e9eef8" stroke="#5b6b8c" stroke-width="0.2"/>' +
      "</g>" +
      '<path d="M-0.6 -1.5 L0.6 -1.5 L0.15 0 L-0.15 0 Z" fill="#c9d1dc" stroke="#6c7686" stroke-width="0.12"/>' +
      "</g>";
  }
  // Pops and sparkles: small, soft and short. Nothing flashes.
  function popAt(p) { fx.push({ kind: "pop", x: p.x, y: p.y, t0: performance.now(), dur: 380 }); }
  function sparkleLetter(li) {
    var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    draft.flat.forEach(function (pts, i) {
      if (draft.letterOf[i] !== li) return;
      pts.forEach(function (p) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); });
    });
    if (x0 > x1) return;
    var cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, now = performance.now();
    for (var i = 0; i < 8; i++) {
      var a = i / 8 * Math.PI * 2 + 0.3;
      fx.push({ kind: "spark", x: cx, y: cy, dx: Math.cos(a), dy: Math.sin(a), r: Math.max(x1 - x0, y1 - y0) / 2 + 1.5, t0: now + i * 25, dur: 750 });
    }
  }
  function paintFx(now) {
    var g = traceSvg.querySelector("#tr-fx");
    if (!g) return;
    var h = "", c = draft ? (ICING[draft.color] || ICING.white) : ICING.white;
    fx = fx.filter(function (f) { return now < f.t0 + f.dur; });
    fx.forEach(function (f) {
      var t = clamp((now - f.t0) / f.dur, 0, 1);
      if (now < f.t0) return;
      var e = 1 - (1 - t) * (1 - t);
      if (f.kind === "pop") {
        h += '<circle cx="' + f.x.toFixed(2) + '" cy="' + f.y.toFixed(2) + '" r="' + (0.35 + 0.9 * e).toFixed(2) + '" fill="none" stroke="' + c.edge + '" stroke-width="0.18" opacity="' + (0.8 * (1 - t)).toFixed(2) + '"/>';
      } else {
        var x = f.x + f.dx * f.r * (0.55 + 0.45 * e), y = f.y + f.dy * f.r * (0.55 + 0.45 * e), s = 0.9 * (1 - t * 0.6);
        h += '<path d="M0 -1 L0.25 -0.25 L1 0 L0.25 0.25 L0 1 L-0.25 0.25 L-1 0 L-0.25 -0.25 Z" fill="#ffc83d" stroke="#c98a00" stroke-width="0.08" opacity="' + (Math.sin(Math.PI * Math.min(1, t * 1.4 + 0.05)) * 0.95).toFixed(2) +
          '" transform="translate(' + x.toFixed(2) + " " + y.toFixed(2) + ") rotate(" + (t * 90).toFixed(0) + ") scale(" + s.toFixed(2) + ')"/>';
      }
    });
    g.innerHTML = h;
  }
  // A soft glowing dot that slides along the line still to pipe, then rests a moment.
  function paintGlide(now) {
    var g = traceSvg.querySelector("#tr-glide");
    if (!g) return;
    if (!draft || draftDone() || pen || piping || pipeWait) { g.innerHTML = ""; return; }
    var pts = draft.flat[draft.done].slice(Math.max(0, draft.idx - 1));
    if (pts.length < 3) { g.innerHTML = ""; return; }
    var len = 0, seg = [];
    for (var i = 1; i < pts.length; i++) { var l = hyp(pts[i - 1], pts[i]); seg.push(l); len += l; }
    var run = Math.max(1100, len / 9 * 1000), period = run + 700, t = ((now - glideT0) % period) / run;
    if (now < glideT0 || t > 1) { g.innerHTML = ""; return; }
    var want = len * (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2), k = 0;
    while (k < seg.length - 1 && want > seg[k]) { want -= seg[k]; k++; }
    var f = seg[k] ? want / seg[k] : 0, p = { x: pts[k].x + (pts[k + 1].x - pts[k].x) * f, y: pts[k].y + (pts[k + 1].y - pts[k].y) * f };
    var o = Math.pow(Math.sin(Math.PI * t), 0.6);
    g.innerHTML = '<circle cx="' + p.x.toFixed(2) + '" cy="' + p.y.toFixed(2) + '" r="1.5" fill="#3ec97a" opacity="' + (0.28 * o).toFixed(2) + '"/>' +
      '<circle cx="' + p.x.toFixed(2) + '" cy="' + p.y.toFixed(2) + '" r="0.6" fill="#2a9d5a" stroke="#ffffff" stroke-width="0.2" opacity="' + (0.9 * o).toFixed(2) + '"/>';
  }
  function frame(now) {
    loopId = 0;
    if (!draft || !openPanel || openPanel.id !== "panel-trace" || !motionOn()) return;
    if (!draftDone()) {
      // the end of the icing reaches toward the finger, and springs back
      var want = { x: 0, y: 0 };
      if (pen && draft.idx > 0) {
        var a = anchorPt(), dx = pen.x - a.x, dy = pen.y - a.y, d = Math.hypot(dx, dy);
        if (nearestAhead(pen) < MAG && d > 0.01) { var m = Math.min(d, 1.6) / d * 0.85; want = { x: dx * m, y: dy * m }; }
      }
      var ox = stretch.x, oy = stretch.y;
      stretch.x += (want.x - stretch.x) * 0.3;
      stretch.y += (want.y - stretch.y) * 0.3;
      if (Math.abs(ox - stretch.x) + Math.abs(oy - stretch.y) > 0.005) paintNow();
      var t = bagTarget(), busy = now - lastAdvance < 160;
      bag.x += (t.x - bag.x) * (pen ? 0.55 : 0.3);
      bag.y += (t.y - bag.y) * (pen ? 0.55 : 0.3);
      var lean = 32 + clamp(travel.x, -1, 1) * 12 - clamp(travel.y, -1, 1) * 4;
      bag.ang += ((busy ? lean : 32) - bag.ang) * 0.12;
      bag.sq += ((busy ? 1 : 0) - bag.sq) * 0.25;
      paintBag();
    }
    paintGlide(now);
    paintFx(now);
    loopId = requestAnimationFrame(frame);
  }
  function startLoop() { if (!loopId && motionOn()) loopId = requestAnimationFrame(frame); }

  // The icing runs on from point `from` to `to` of the line being piped.
  function advanceTo(to, width) {
    var pts = draft.flat[draft.done], from = draft.idx, ws = draft.widths[draft.done];
    if (to <= from) return;
    var prev = ws[from - 1] || width;
    for (var i = from; i < to; i++) {
      prev = prev * 0.6 + width * 0.4;
      ws[i] = prev;
      if (motionOn() && i % 2 === 0) popAt(pts[i]);
    }
    var a = pts[Math.max(0, from - 1)], b = pts[to - 1], d = hyp(a, b);
    if (d > 0.05) travel = { x: (b.x - a.x) / d, y: (b.y - a.y) / d };
    lastAdvance = performance.now();
    draft.idx = to;
  }
  function lineDoneSay() {
    var a = draft.letterOf[draft.done - 1], b = draft.letterOf[draft.done];
    if (a !== b) tell("Now " + draft.text.charAt(b) + ".", "Now " + draft.text.charAt(b) + "!");
  }
  function completeLine() {
    var li = draft.letterOf[draft.done];
    draft.done += 1;
    draft.idx = 0;
    stretch = { x: 0, y: 0 };
    glideT0 = performance.now() + 500;
    playSound("plop");
    if (motionOn() && (draftDone() || draft.letterOf[draft.done] !== li)) sparkleLetter(li);
    renderDraft();
    if (draftDone()) {
      playSound("ding");
      tell("You wrote " + draft.text.split("").join(" ") + "! Now put it on the " + base.name + ".", "You wrote " + draft.text + "!");
      setTimeout(function () { if (openPanel && openPanel.id === "panel-trace") $("btn-trace-put").focus(); }, 50);
    } else lineDoneSay();
  }
  // Trace: the icing follows the finger when it is close to the next dots.
  function traceAt(x, y) {
    if (!draft || draftDone() || piping || pipeWait) return;
    var pts = draft.flat[draft.done], moved = true, before = draft.idx, to = draft.idx;
    while (moved && to < pts.length) {
      moved = false;
      for (var j = Math.min(pts.length - 1, to + 6); j >= to; j--) {
        if (Math.hypot(pts[j].x - x, pts[j].y - y) < TOL) { to = j + 1; moved = true; break; }
      }
    }
    // slow fingers make fat icing, fast ones thin icing
    var speed = penSpeed * 1000;
    if (to > before) advanceTo(to, LINE * clamp(1.3 - speed * 0.026, 0.78, 1.3));
    if (draft.idx >= pts.length) {
      // Lift the finger before the next line, so it is not traced by accident.
      traceDown = null;
      pen = null;
      completeLine();
      return;
    }
    if (draft.idx !== before) renderDraft();
  }
  function boardPoint(e) {
    var m = traceSvg.getScreenCTM();
    if (!m) return { x: -99, y: -99 };
    var pt = traceSvg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    var q = pt.matrixTransform(m.inverse());
    return { x: q.x, y: q.y };
  }
  function notePen(p, t) {
    if (lastPen && t > lastPen.t) penSpeed = penSpeed * 0.7 + (hyp(p, lastPen) / (t - lastPen.t)) * 0.3;
    lastPen = { x: p.x, y: p.y, t: t };
  }
  traceSvg.addEventListener("pointerdown", function (e) {
    if (!draft) return;
    e.preventDefault();
    ensureAudio();
    traceDown = e.pointerId;
    try { traceSvg.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    var p = boardPoint(e);
    pen = p;
    showCursor = e.pointerType !== "touch";
    penSpeed = 0;
    lastPen = { x: p.x, y: p.y, t: e.timeStamp || performance.now() };
    traceAt(p.x, p.y);
    if (traceDown === e.pointerId) renderDraft();
  });
  traceSvg.addEventListener("pointermove", function (e) {
    showCursor = e.pointerType !== "touch";
    if (traceDown === null || traceDown !== e.pointerId) {
      if (traceDown === null && showCursor) { hoverPt = boardPoint(e); paintCursor(); }
      return;
    }
    e.preventDefault();
    // Use every point the finger passed, so fast tracing still counts.
    var list = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    if (!list.length) list = [e];
    var p;
    for (var i = 0; i < list.length && traceDown === e.pointerId; i++) {
      p = boardPoint(list[i]);
      notePen(p, list[i].timeStamp || e.timeStamp || performance.now());
      traceAt(p.x, p.y);
    }
    if (traceDown === e.pointerId && p) { pen = p; hoverPt = p; if (!motionOn()) renderDraft(); else paintCursor(); }
  });
  function traceUp(e) {
    if (traceDown === e.pointerId) traceDown = null;
    pen = null;
    lastPen = null;
    glideT0 = performance.now() + 400;
    renderDraft();
  }
  traceSvg.addEventListener("pointerup", traceUp);
  traceSvg.addEventListener("pointerleave", function () { if (traceDown === null) { hoverPt = null; paintCursor(); } });
  traceSvg.addEventListener("pointercancel", traceUp);

  // "Pipe it for me": the bag glides along one line (or all that are left) at a
  // steady pace you can watch, with a short rest between lines.
  function stopPiping() {
    if (piping) { cancelAnimationFrame(piping); piping = 0; }
    if (pipeWait) { clearTimeout(pipeWait); pipeWait = 0; }
  }
  function pipe(all) {
    if (!draft || draftDone() || piping || pipeWait) return;
    ensureAudio();
    pen = null;
    var pts = draft.flat[draft.done], from = draft.idx, t0 = performance.now(), len = 0;
    for (var i = Math.max(1, from); i < pts.length; i++) len += hyp(pts[i - 1], pts[i]);
    // Long names and messages: "Pipe the rest" speeds up so it ends in about 15 s.
    var speed = 13, rest = 0, lines = draft.flat.length - draft.done;
    if (all) {
      for (var l = draft.done; l < draft.flat.length; l++) for (var q = 1; q < draft.flat[l].length; q++) rest += hyp(draft.flat[l][q - 1], draft.flat[l][q]);
      speed = Math.max(13, rest / Math.max(3, 15 - lines * 0.35));
    }
    var dur = motionOn() ? Math.max(all && speed > 13 ? 250 : 450, len / speed * 1000) : 0;
    function step(now) {
      var f = dur ? Math.min(1, (now - t0) / dur) : 1;
      piping = 0;
      advanceTo(Math.max(from, Math.round(from + (pts.length - from) * f)), LINE);
      if (f >= 1) {
        completeLine();
        if (all && !draftDone()) {
          if (motionOn()) pipeWait = setTimeout(function () { pipeWait = 0; pipe(true); }, 350);
          else pipe(true);
        }
        return;
      }
      renderDraft();
      piping = requestAnimationFrame(step);
    }
    piping = requestAnimationFrame(step);
  }
  // "Put it on": the name lifts off the board, flies over and settles onto the
  // cake (or gingerbread person) with a soft squish. Straight on in calm mode.
  function putOn() {
    if (!draftDone()) return;
    stopPiping();
    var flying = motionOn() && flyWord(draft);
    history.push({ type: "word", prev: word });
    mapWord(draft);
    word = draft;
    draft = null;
    hidePanel(true);
    renderWord();
    refresh();
    function landed() {
      playSound("spread");
      if (settings.animation) { party(true); setTimeout(function () { if (!finished) party(false); }, 1600); }
    }
    tell(cap(word.text) + " is on the " + base.name + "!", word.text + " is on the " + base.name + "!");
    if (flying) flying(landed); else landed();
    if (settings.scanning) { scan.idx = 0; paintScan(); restartScanTimer(); }
    else if ($("btn-write")) $("btn-write").focus();
  }
  // Builds the flying copy while the window is still showing; returns a function
  // that starts the flight once the name is on the base (hidden until it lands).
  function flyWord(w) {
    var m = traceSvg.getScreenCTM();
    if (!m || !window.Element || !Element.prototype.animate) return null;
    var c = ICING[w.color] || ICING.white, x0 = PAD - 1.5, y0 = PAD - 1.5, bw = w.total + 3, bh = (w.height || 10) + 3;
    var sx = m.a * x0 + m.e, sy = m.d * y0 + m.f, sw = bw * m.a, sh = bh * m.d;
    if (!(sw > 0 && sh > 0)) return null;
    var h = "";
    w.flat.forEach(function (pts, i) { h += ropeSvg(c, pts, w.widths[i]); });
    var fly = document.createElement("div");
    fly.className = "word-fly";
    fly.setAttribute("aria-hidden", "true");
    fly.style.width = sw + "px";
    fly.style.height = sh + "px";
    fly.innerHTML = '<svg viewBox="' + x0 + " " + y0 + " " + bw + " " + bh + '" width="100%" height="100%" preserveAspectRatio="none">' + h + "</svg>";
    return function (done) {
      // where the name sits on the base, on screen
      var r = writingEl.getBoundingClientRect(), mx0 = 1e9, mx1 = -1e9, my0 = 1e9, my1 = -1e9;
      w.mapped.forEach(function (pts) { pts.forEach(function (p) { mx0 = Math.min(mx0, p.x); mx1 = Math.max(mx1, p.x); my0 = Math.min(my0, p.y); my1 = Math.max(my1, p.y); }); });
      // the flying copy has a 1.5-letter-unit margin; match it on the base
      var kx = (mx1 - mx0) / Math.max(0.01, w.total), ky = (my1 - my0) / (w.height || 10);
      mx0 -= 1.5 * kx; mx1 += 1.5 * kx; my0 -= 1.5 * ky; my1 += 1.5 * ky;
      var tx = r.left + mx0 / 100 * r.width, ty = r.top + my0 / 100 * r.height;
      var tw = (mx1 - mx0) / 100 * r.width, th = (my1 - my0) / 100 * r.height;
      if (!(tw > 0 && th > 0)) { done(); return; }
      var ax = tw / sw, ay = th / sh;
      function T(x, y, a, b) { return "translate(" + x.toFixed(1) + "px," + y.toFixed(1) + "px) scale(" + a.toFixed(4) + "," + b.toFixed(4) + ")"; }
      var midx = sx + (tx - sx) * 0.35, midy = Math.min(sy, ty) + (ty - sy) * 0.2 - 70;
      writingEl.style.opacity = "0";
      document.body.appendChild(fly);
      var anim = fly.animate([
        { transform: T(sx, sy, 1, 1), offset: 0, easing: "ease-out" },
        { transform: T(sx, sy - 18, 1.04, 1.04), offset: 0.14, easing: "ease-in-out" },
        { transform: T(midx, midy, 1 + (ax - 1) * 0.45, 1 + (ay - 1) * 0.45), offset: 0.5, easing: "ease-in" },
        { transform: T(tx, ty, ax, ay), offset: 0.82, easing: "ease-out" },
        { transform: T(tx - tw * 0.03, ty + th * 0.12, ax * 1.06, ay * 0.88), offset: 0.9, easing: "ease-in-out" },
        { transform: T(tx, ty, ax, ay), offset: 1 }
      ], { duration: 1250, fill: "forwards" });
      var ended = false;
      function end() {
        if (ended) return;
        ended = true;
        writingEl.style.opacity = "";
        if (fly.parentNode) fly.parentNode.removeChild(fly);
        done();
      }
      anim.onfinish = end;
      setTimeout(end, 1800);
    };
  }
  function startOver() {
    if (!draft) return;
    stopPiping();
    draft.done = 0;
    draft.idx = 0;
    draft.widths = draft.flat.map(function () { return []; });
    stretch = { x: 0, y: 0 };
    fx = [];
    glideT0 = performance.now() + 300;
    renderDraft();
    tell("Start again at the green dot.");
  }
  $("btn-trace-auto").addEventListener("click", function () { pipe(false); });
  $("btn-trace-all").addEventListener("click", function () { pipe(true); });
  $("btn-trace-again").addEventListener("click", startOver);
  $("btn-trace-put").addEventListener("click", putOn);
  // Switch scanning, or Space and Enter on the board: one press pipes the next
  // line; when the name is done, a press puts it on.
  document.addEventListener("keydown", function (e) {
    if (!openPanel || openPanel.id !== "panel-trace") return;
    if (e.key !== " " && e.key !== "Enter" && e.key !== "Spacebar") return;
    if (performance.now() < traceReadyAt) { e.preventDefault(); return; }
    var onButton = e.target.closest && e.target.closest("button");
    if (onButton && !settings.scanning) return; // the button does its own thing
    e.preventDefault();
    if (e.repeat) return;
    if (draftDone()) putOn(); else pipe(false);
  });
  function clearWord() {
    stopPiping();
    word = null;
    draft = null;
    writingEl.style.opacity = "";
    renderWord();
  }
  // For the printout: the name, drawn on the picture.
  function drawWord(x, S) {
    if (!word) return;
    var c = ICING[word.color] || ICING.white;
    x.lineCap = "round";
    x.lineJoin = "round";
    [[c.edge, 1.45], [c.fill, 1]].forEach(function (layer) {
      x.strokeStyle = layer[0];
      x.lineWidth = icingWidth(word) * layer[1] / 100 * S;
      word.mapped.forEach(function (pts) {
        x.beginPath();
        pts.forEach(function (p, i) { if (i) x.lineTo(p.x / 100 * S, p.y / 100 * S); else x.moveTo(p.x / 100 * S, p.y / 100 * S); });
        x.stroke();
      });
    });
  }

  /* ---------- Moving toppings that are on ---------- */
  function setSpot(p, x, y) {
    p.x = x; p.y = y;
    p.el.style.left = x + "%";
    p.el.style.top = y + "%";
    if (base.depth) p.el.style.zIndex = String(Math.round(y * 10));
  }
  function whichOf(p) {
    var same = placed.filter(function (q) { return q.id === p.id; });
    return same.length > 1 ? " " + (same.indexOf(p) + 1) + " of " + same.length : "";
  }
  function startMove(p, how) {
    selected = null;
    moving = p;
    moveRun += 1;
    playSound("pick");
    refresh();
    var name = cap(base.items[p.id].name);
    var shown = how === "tap" ? name + ". Tap where it goes." : name + ". Use the arrows to move it.";
    var said = name + whichOf(p) + (how === "tap" ? ". Tap where it goes." : ". Use the arrows to move it, then Done.");
    tell(said, shown);
  }
  function endMove(quiet) {
    if (!moving) return;
    moving = null;
    moveRun += 1;
    refresh();
    if (!quiet) tell("Done moving.");
  }
  // Move a topping and remember where it was for Undo (arrow presses in a row are one step).
  function noteMove(p, run) {
    var last = history[history.length - 1];
    if (!(run && last && last.type === "move" && last.p === p && last.run === run)) {
      history.push({ type: "move", p: p, x: p.x, y: p.y, rot: p.rot, run: run || 0 });
    }
  }
  function moveTo(p, x, y, run) {
    noteMove(p, run);
    var c = clampToArea(x, y, base.items[p.id]);
    setSpot(p, c.x, c.y);
  }
  // Turn a topping (degrees, -180 to 180). The printout draws it turned too.
  function setRot(p, r) {
    p.rot = Math.round((((r % 360) + 540) % 360) - 180);
    p.el.style.setProperty("--rot", p.rot + "deg");
  }
  var TURN = 15; // degrees per Turn press
  function takeOff(p) {
    var i = placed.indexOf(p);
    if (i < 0) return;
    placed.splice(i, 1);
    p.el.remove();
    history.push({ type: "remove", p: p, index: i });
    if (moving === p) moving = null;
    moveRun += 1;
    playSound("undo");
    refresh();
    var item = base.items[p.id], n = countOf(p.id);
    tell("Took off the " + item.name + ". " + cap(n + " " + things(item, n)) + " left.");
  }
  var STEP = 5; // percent of the pizza or cake per arrow press
  function moveAct(act) {
    if (!moving) return;
    var p = moving;
    if (act === "done") { endMove(); return; }
    if (act === "off") { takeOff(p); return; }
    if (act === "next") {
      var i = placed.indexOf(p);
      startMove(placed[(i + 1) % placed.length], "arrows");
      return;
    }
    if (act === "rotl" || act === "rotr") {
      noteMove(p, moveRun);
      setRot(p, p.rot + (act === "rotl" ? -TURN : TURN));
      playSound("pick");
      announce(act === "rotl" ? "Turned left." : "Turned right.");
      return;
    }
    var dx = act === "left" ? -STEP : act === "right" ? STEP : 0;
    var dy = act === "up" ? -STEP : act === "down" ? STEP : 0;
    var bx = p.x, by = p.y;
    moveTo(p, p.x + dx, p.y + dy, moveRun);
    if (Math.abs(p.x - bx) < 0.5 && Math.abs(p.y - by) < 0.5) { playSound("nope"); announce("That's the edge."); return; }
    playSound("pick");
    announce(act === "up" ? "Up." : act === "down" ? "Down." : act === "left" ? "Left." : "Right.");
  }
  // The topping under a point on the pizza or cake, top one first.
  function toppingAt(clientX, clientY) {
    var r = plate.getBoundingClientRect();
    for (var i = placed.length - 1; i >= 0; i--) {
      var p = placed[i], er = p.el.getBoundingClientRect();
      var cx = er.left + er.width / 2, cy = er.top + er.height / 2;
      var rad = Math.max(er.width, er.height) / 2 + 4;
      if (Math.hypot(clientX - cx, clientY - cy) <= rad) return p;
    }
    return null;
  }
  $("btn-move").addEventListener("click", function () {
    if (settings.scanning || !placed.length) return;
    ensureAudio();
    startMove(placed[placed.length - 1], "arrows");
    var first = $("move-tools").querySelector("[data-act=left]");
    if (first) first.focus();
  });
  Array.prototype.forEach.call($("move-tools").querySelectorAll("[data-act]"), function (b) {
    b.addEventListener("click", function () {
      if (settings.scanning) return;
      ensureAudio();
      var act = b.dataset.act;
      moveAct(act);
      if ((act === "done" || act === "off") && !moving) {
        var mv = $("btn-move");
        (mv.hidden ? tray.querySelector(".card") : mv).focus();
      }
    });
  });
  document.addEventListener("keydown", function (e) {
    if (!moving || openPanel) return;
    var map = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down", "[": "rotl", "]": "rotr" };
    if (map[e.key]) { e.preventDefault(); moveAct(map[e.key]); }
    else if (e.key === "Escape") { endMove(); }
  });

  /* Drag a topping that is on the pizza or cake. Off the edge takes it off.
     A second finger turns it: twist the two fingers like turning a dial. */
  var pdrag = null;
  function liftTopping(d) {
    if (d.moved) return;
    d.moved = true;
    if (moving && moving !== d.p) endMove(true);
    d.p.el.classList.add("is-dragging");
    toppingsEl.appendChild(d.p.el); // on top while moving, and after
    placed.splice(placed.indexOf(d.p), 1);
    placed.push(d.p);
    playSound("pick");
  }
  function twistAngle(d) { return Math.atan2(d.twist.y - d.cy, d.twist.x - d.cx) * 180 / Math.PI; }
  plate.addEventListener("pointerdown", function (e) {
    if (pdrag && e.pointerId !== pdrag.pid && !pdrag.twist && !settings.scanning) {
      // the second finger: start turning
      e.preventDefault();
      pdrag.twist = { pid: e.pointerId, x: e.clientX, y: e.clientY };
      pdrag.a0 = twistAngle(pdrag);
      pdrag.rot0 = pdrag.p.rot;
      try { plate.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      liftTopping(pdrag);
      return;
    }
    if (settings.scanning || !base || selected || pdrag || baking || finished) return;
    if (e.button !== undefined && e.button !== 0) return;
    var p = toppingAt(e.clientX, e.clientY);
    if (!p) return;
    ensureAudio();
    pdrag = { p: p, pid: e.pointerId, x0: e.clientX, y0: e.clientY, cx: e.clientX, cy: e.clientY, moved: false, fromX: p.x, fromY: p.y, fromRot: p.rot, twist: null };
    try { plate.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  });
  plate.addEventListener("pointermove", function (e) {
    if (!pdrag) return;
    var d = pdrag;
    if (d.twist && e.pointerId === d.twist.pid) {
      e.preventDefault();
      d.twist.x = e.clientX; d.twist.y = e.clientY;
      setRot(d.p, d.rot0 + twistAngle(d) - d.a0);
      return;
    }
    if (e.pointerId !== d.pid) return;
    if (!d.moved) {
      if (Math.abs(e.clientX - d.x0) < 8 && Math.abs(e.clientY - d.y0) < 8) return;
      liftTopping(d);
    }
    e.preventDefault();
    d.cx = e.clientX; d.cy = e.clientY;
    var r = plate.getBoundingClientRect();
    d.p.el.style.left = ((e.clientX - r.left) / r.width * 100) + "%";
    d.p.el.style.top = ((e.clientY - r.top) / r.height * 100) + "%";
    if (d.twist) setRot(d.p, d.rot0 + twistAngle(d) - d.a0);
    var off = !overPlate(e.clientX, e.clientY);
    d.p.el.classList.toggle("is-leaving", off);
  });
  function endPlateDrag(e, cancel) {
    if (!pdrag) return;
    if (pdrag.twist && e.pointerId === pdrag.twist.pid) {
      // the turning finger lifted: keep the turn, the other finger still drags
      pdrag.twist = null;
      if (cancel) setRot(pdrag.p, pdrag.rot0);
      return;
    }
    if (e.pointerId !== undefined && e.pointerId !== pdrag.pid) return;
    var d = pdrag;
    pdrag = null;
    d.p.el.classList.remove("is-dragging", "is-leaving");
    if (!d.moved) return; // a tap: the click handler picks it up
    plate.skipClick = Date.now();
    var turned = d.p.rot;
    if (cancel) { setSpot(d.p, d.fromX, d.fromY); setRot(d.p, d.fromRot); return; }
    if (!overPlate(e.clientX, e.clientY)) { setSpot(d.p, d.fromX, d.fromY); setRot(d.p, d.fromRot); takeOff(d.p); return; }
    var r = plate.getBoundingClientRect();
    setSpot(d.p, d.fromX, d.fromY);
    setRot(d.p, d.fromRot);
    // still near where it was picked up: the finger only turned it
    var still = Math.hypot(d.cx - d.x0, d.cy - d.y0) < 8;
    moveTo(d.p, still ? d.fromX : (e.clientX - r.left) / r.width * 100, still ? d.fromY : (e.clientY - r.top) / r.height * 100);
    setRot(d.p, turned);
    if (moving === d.p) moving = null;
    moveRun += 1;
    playSound("plop");
    refresh();
    announce((turned !== d.fromRot ? "Turned" : "Moved") + " the " + base.items[d.p.id].name + ".");
  }
  plate.addEventListener("pointerup", function (e) { endPlateDrag(e, false); });
  plate.addEventListener("pointercancel", function (e) { endPlateDrag(e, true); });

  function finish() {
    if (finished) return;
    finished = true;
    selected = null;
    moving = null;
    refresh();
    stopScanTimer();
    bake(function () { if (canComeAlive()) comeAlive(celebrate); else celebrate(); });
  }
  function celebrate() {
    if (!finished) return;
    plate.classList.add("is-celebrating");
    playSound("finish");
    var line = fill(setup.mode === "recipe" ? cfg.phrases.finishRecipe : cfg.phrases.finishFree);
    var desc = describe();
    tell(line + " " + desc, line);
    $("done-title").textContent = setup.mode === "recipe" ? "Order up!" : "All done!";
    $("done-desc").textContent = desc;
    $("btn-keep").hidden = setup.mode === "recipe";
    $("print-label").textContent = "Print my " + base.name;
    $("btn-run").hidden = !canComeAlive();
    party(true);
    stopScanTimer();
    setTimeout(function () {
      if (!finished) return;
      showPanel("panel-done", null);
    }, 1200);
  }

  /* ---------- Comes alive (testing: link &alive=1) ----------
     When the gingerbread person is done it wakes up: blinks, stretches, hops off
     the tray and runs off the edge of the screen, over all the buttons. Then it
     peeks back in from the side and from the bottom, waving, and runs home.
     A copy of the decorated cookie is cut into parts (config "alive": head, body,
     arms, legs) that turn at their joints, so the decorations move with it.
     A tap or a switch press while it is away or peeking catches it (it comes
     straight home); Escape stops it. Off with Movement effects off / Reduce Motion.
     Printing is not changed: the printout is the cookie standing still. */
  var alive = null;
  function canComeAlive() { return aliveLink && !!(base && base.alive) && motionOn(); }
  function comeAlive(done) {
    if (alive) return;
    var r = plate.getBoundingClientRect();
    if (!(r.width > 0)) { done(); return; }
    alive = { stop: function () {} }; // busy while the picture is drawn
    // the cookie, icing and name go in the picture; the decorations stay real pictures
    drawCreationCanvas(function () { return true; }).then(function (pic) { startAlive(pic, r, done); },
      function () { alive = null; done(); });
  }
  /* The parts: each limb is its shape (config "clip") less a round disc at its joint
     (config "r"). The disc's picture turns with the limb inside a circle that stays
     put, so the joints stay closed with no gaps or pointy bits. Each decoration rides whole on the
     part it sits on (never cut in two), and eyes can blink. */
  var ALIVE_ORDER = ["body", "legL", "legR", "armL", "armR", "head"];
  function startAlive(pic, r, done) {
    var cfgA = base.alive, S = pic.width;
    function pathPoly(x, pts) {
      x.beginPath();
      pts.forEach(function (pt, i) { x[i ? "lineTo" : "moveTo"](pt[0] / 100 * S, pt[1] / 100 * S); });
      x.closePath();
    }
    // grow: a little bigger or smaller, so the soft edges overlap instead of leaving a faint ring
    function pathDisc(x, pc, grow) {
      x.beginPath();
      x.arc(pc.joint[0] / 100 * S, pc.joint[1] / 100 * S, (pc.r + (grow || 0)) / 100 * S, 0, Math.PI * 2);
    }
    function clipped(x, makePath) { x.save(); makePath(); x.clip(); x.drawImage(pic, 0, 0); x.restore(); }
    function inPart(name, px, py) {
      var pc = cfgA[name], inside = false, pts = pc.clip;
      if (Math.hypot(px - pc.joint[0], py - pc.joint[1]) <= pc.r) return true;
      for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        if ((pts[i][1] > py) !== (pts[j][1] > py) &&
            px < (pts[j][0] - pts[i][0]) * (py - pts[i][1]) / (pts[j][1] - pts[i][1]) + pts[i][0]) inside = !inside;
      }
      return inside;
    }
    var limbs = ALIVE_ORDER.filter(function (n) { return n !== "body" && cfgA[n]; });
    var layer = document.createElement("div");
    layer.className = "alive-layer";
    var buddy = document.createElement("div");
    buddy.className = "alive-buddy";
    buddy.style.width = r.width + "px";
    buddy.style.height = r.height + "px";
    var parts = {}, decos = {}, joints = {};
    function newCanvas(size) { var c = document.createElement("canvas"); c.width = c.height = size; return c; }
    function holder(origin) {
      var el = document.createElement("div");
      el.className = "alive-part";
      if (origin) el.style.transformOrigin = origin;
      return el;
    }
    // the body: the whole cookie less the limb shapes
    var bodyC = newCanvas(S), bx = bodyC.getContext("2d");
    bx.drawImage(pic, 0, 0);
    bx.globalCompositeOperation = "destination-out";
    limbs.forEach(function (n) { pathPoly(bx, cfgA[n].clip); bx.fill(); });
    bx.globalCompositeOperation = "source-over";
    limbs.forEach(function (n) { clipped(bx, function () { pathDisc(bx, cfgA[n], 1); }); });
    parts.body = holder("");
    parts.body.appendChild(bodyC);
    buddy.appendChild(parts.body);
    // the joints: a disc whose picture turns with the limb, but whose outline is
    // masked to the cookie standing still, so the shoulders and hips keep their shape
    limbs.forEach(function (n) {
      var pc = cfgA[n], origin = pc.joint[0] + "% " + pc.joint[1] + "%";
      var m = newCanvas(400), mx = m.getContext("2d");
      mx.drawImage(pic, 0, 0, 400, 400);
      mx.globalCompositeOperation = "destination-in";
      mx.beginPath();
      mx.arc(pc.joint[0] * 4, pc.joint[1] * 4, pc.r * 4, 0, Math.PI * 2);
      mx.fill();
      var wrap = holder("");
      var url = "url(" + m.toDataURL("image/png") + ")";
      wrap.style.webkitMaskImage = wrap.style.maskImage = url;
      wrap.style.webkitMaskSize = wrap.style.maskSize = "100% 100%";
      var inner = holder(origin), c = newCanvas(S), x = c.getContext("2d");
      clipped(x, function () { pathDisc(x, pc); });
      inner.appendChild(c);
      wrap.appendChild(inner);
      buddy.appendChild(wrap);
      joints[n] = inner;
    });
    // the limbs: their shape less the joint disc (an arc around the joint, so it
    // still meets the disc when it turns)
    limbs.forEach(function (n) {
      var pc = cfgA[n], c = newCanvas(S), x = c.getContext("2d");
      clipped(x, function () { pathPoly(x, pc.clip); });
      x.globalCompositeOperation = "destination-out";
      pathDisc(x, pc, -0.8);
      x.fill();
      parts[n] = holder(pc.joint[0] + "% " + pc.joint[1] + "%");
      parts[n].appendChild(c);
      buddy.appendChild(parts[n]);
    });
    // decorations go in a layer per part that moves the same way, above every
    // part's picture, so a turning joint never hides half a button
    ALIVE_ORDER.forEach(function (n) { if (parts[n]) decos[n] = holder(parts[n].style.transformOrigin); });
    // each decoration rides on the part it sits on (the part drawn last wins)
    var eyes = [];
    Array.prototype.forEach.call(toppingsEl.children, function (el) {
      var p = el.kitchenSpot;
      if (!p || !p.el) return;
      var on = "body";
      limbs.forEach(function (n) { if (inPart(n, p.x, p.y)) on = n; });
      var e = p.el.cloneNode(true);
      e.classList.remove("arrive", "is-picked", "is-dragging", "is-leaving");
      e.removeAttribute("id");
      decos[on].appendChild(e);
      if (p.id === "eye") eyes.push(e);
    });
    ALIVE_ORDER.forEach(function (n) { if (decos[n]) buddy.appendChild(decos[n]); });
    layer.appendChild(buddy);
    document.body.appendChild(layer);
    plate.style.visibility = "hidden";

    var W = window.innerWidth, H = window.innerHeight, s = r.width;
    var home = { x: r.left, y: r.top };
    var offR = W + s * 0.15, offL = -s * 1.15;
    var peekY = Math.min(H - s * 0.9, Math.max(0, home.y));
    var botX = Math.max(0, Math.min(W - s, W * 0.68 - s / 2));
    // A pose: where the cookie is and how its parts are turned.
    function pose() { return { x: home.x, y: home.y, rot: 0, sx: 1, sy: 1, head: 0, armL: 0, armR: 0, legL: 0, legR: 0, blink: false }; }
    function ease(k) { return k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; }
    function lerp(a, b, k) { return a + (b - a) * k; }
    var lastStep = 0;
    function run(st, t, dir) {
      var ph = t / 1000 * Math.PI * 2 * 3.2; // strides
      st.legL = Math.sin(ph) * 20; st.legR = -Math.sin(ph) * 20;
      st.armL = -Math.sin(ph) * 28; st.armR = -Math.sin(ph) * 28;
      st.y -= Math.abs(Math.sin(ph)) * s * 0.06;
      st.rot = 9 * dir;
      st.head = -4 * dir;
      var stepN = Math.floor(ph / Math.PI);
      if (stepN !== lastStep) { lastStep = stepN; playSound("step"); }
    }
    function wave(k, period) { return Math.sin(k * Math.PI * 2 * period); }
    // The steps, in order: [name, ms, what happens at progress k (0-1) and time t].
    var steps = [
      ["wake", 1900, function (st, k, t) {
        st.blink = (t > 250 && t < 400) || (t > 700 && t < 850);
        if (t > 1000) { var a = Math.sin(Math.min(1, (t - 1000) / 600) * Math.PI); st.armL = 45 * a; st.armR = -45 * a; st.sy = 1 + 0.06 * a; st.sx = 1 - 0.03 * a; }
        else { st.rot = Math.sin(t / 50) * 1.5 * (t > 450 ? 1 : 0); }
      }],
      ["look", 900, function (st, k) {
        st.head = Math.sin(k * Math.PI * 2) * 14;
        st.blink = k > 0.45 && k < 0.55;
      }],
      ["hop", 650, function (st, k) {
        var up = Math.sin(k * Math.PI);
        st.y = home.y - up * s * 0.28;
        st.sy = k < 0.15 ? 1 - (0.15 - k) * 1.2 : 1 + up * 0.05;
        st.legL = -10 * up; st.legR = 10 * up; st.armL = 40 * up; st.armR = -40 * up;
      }],
      ["runOff", 1700, function (st, k, t) {
        st.x = lerp(home.x, offR, ease(k * 0.6 + 0.4 * k * k));
        run(st, t, 1);
      }],
      ["gone", 1300, function (st) { st.x = offR; }],
      ["peekLeft", 2300, function (st, k, t) {
        var inK = k < 0.25 ? ease(k / 0.25) : k > 0.8 ? 1 - ease((k - 0.8) / 0.2) : 1;
        st.x = lerp(offL, -s * 0.5, inK);
        st.y = peekY;
        st.rot = 18 * inK;
        st.head = 10 * inK;
        st.armR = k > 0.25 && k < 0.8 ? -70 - 25 * wave((k - 0.25) / 0.55, 3) : -20 * inK;
        st.blink = (t > 900 && t < 1050);
      }],
      ["gone2", 600, function (st) { st.x = offL; }],
      ["peekBottom", 2400, function (st, k, t) {
        var inK = k < 0.2 ? ease(k / 0.2) : k > 0.8 ? 1 - ease((k - 0.8) / 0.2) : 1;
        st.x = botX;
        st.y = lerp(H + s * 0.05, H - s * 0.62, inK);
        var w = k > 0.2 && k < 0.8 ? wave((k - 0.2) / 0.6, 3) : 0;
        st.armL = (50 + 20 * w) * inK; st.armR = (-50 + 20 * w) * inK;
        st.head = Math.sin(t / 260) * 8 * inK;
        st.blink = (t > 1300 && t < 1450);
      }],
      ["gone3", 500, function (st) { st.x = offR; }],
      ["runHome", 1600, function (st, k, t) {
        st.x = lerp(offR, home.x, 1 - Math.pow(1 - k, 2));
        run(st, t, -1);
        if (k > 0.85) { var a = (k - 0.85) / 0.15; st.legL *= 1 - a; st.legR *= 1 - a; st.armL *= 1 - a; st.armR *= 1 - a; st.rot *= 1 - a; }
      }],
      ["land", 700, function (st, k) {
        var a = Math.sin(Math.min(1, k * 2) * Math.PI);
        st.sy = 1 - 0.1 * a; st.sx = 1 + 0.06 * a;
        st.blink = k > 0.6 && k < 0.75;
      }]
    ];
    var said = {};
    var cues = {
      wake: function () { tell("Oh! Your " + base.name + " is waking up!"); playSound("yawn"); },
      hop: function () { playSound("boing"); },
      runOff: function () { tell("Run, run, as fast as you can! You can't catch me, I'm the " + base.name + "!", "Run, run, as fast as you can!"); playSound("giggle"); },
      gone: function () { promptEl.textContent = "Where did it go?"; },
      peekLeft: function () { tell("Peekaboo! Tap to catch it!", "Peekaboo!"); playSound("giggle"); },
      peekBottom: function () { playSound("giggle"); },
      runHome: function () { if (!caught) promptEl.textContent = "Here it comes!"; },
      land: function () { playSound("boing"); }
    };
    var idx = 0, t0 = performance.now(), raf = 0, caught = false;
    var catchable = { gone: 1, peekLeft: 1, gone2: 1, peekBottom: 1, gone3: 1 };
    function jump(name) {
      for (var i = 0; i < steps.length; i++) if (steps[i][0] === name) { idx = i; t0 = performance.now(); return; }
    }
    function draw(st) {
      buddy.style.transform = "translate(" + st.x.toFixed(1) + "px," + st.y.toFixed(1) + "px) rotate(" + st.rot.toFixed(2) + "deg) scale(" + st.sx.toFixed(3) + "," + st.sy.toFixed(3) + ")";
      ["head", "armL", "armR", "legL", "legR"].forEach(function (n) { if (parts[n]) parts[n].style.transform = decos[n].style.transform = joints[n].style.transform = "rotate(" + st[n].toFixed(2) + "deg)"; });
      for (var i = 0; i < eyes.length; i++) eyes[i].classList.toggle("is-blink", !!st.blink);
    }
    function frame(now) {
      var step = steps[idx], t = now - t0;
      if (t >= step[1]) {
        idx += 1; t0 = now; t = 0;
        if (idx >= steps.length) { stop(true); return; }
        step = steps[idx];
      }
      if (!said[step[0] + idx] && cues[step[0]]) { said[step[0] + idx] = true; cues[step[0]](); }
      var st = pose();
      step[2](st, Math.min(1, t / step[1]), t);
      draw(st);
      raf = requestAnimationFrame(frame);
    }
    function catchIt() {
      if (caught || !catchable[steps[idx][0]]) return false;
      caught = true;
      tell("You caught it!");
      playSound("giggle");
      jump("runHome");
      return true;
    }
    function onKey(e) {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") { stop(true); return; }
      if (e.repeat) return;
      catchIt();
    }
    layer.addEventListener("pointerdown", function (e) { e.preventDefault(); catchIt(); });
    document.addEventListener("keydown", onKey, true);
    function stop(finishUp) {
      cancelAnimationFrame(raf);
      document.removeEventListener("keydown", onKey, true);
      if (layer.parentNode) layer.parentNode.removeChild(layer);
      plate.style.visibility = "";
      alive = null;
      if (finishUp) done();
    }
    alive = { stop: stop };
    draw(pose());
    raf = requestAnimationFrame(frame);
  }
  $("btn-run").addEventListener("click", function () {
    if (!canComeAlive() || alive) return;
    hidePanel(true);
    party(false);
    comeAlive(celebrate);
  });

  /* ---------- Into the oven ----------
     When the base has an oven (config "oven") and Teacher setup says to bake:
     the pizza slides into the oven, a glow and a 3-2-1 count, a ding, and it
     comes out baked (a little more golden). Calm mode skips the movement. */
  var baking = false;
  // Load the oven picture early (when the pizza starts), so it is ready at the end.
  // Without this, on a slow connection the pizza shrank into an oven that wasn't there yet.
  var ovenPics = {};
  function preloadOven() {
    var src = base && base.oven && base.oven.picture;
    if (!src || ovenPics[src]) return;
    var i = new Image();
    i.decoding = "async";
    i.src = src;
    ovenPics[src] = i;
  }
  // Calls go(true) when the img has loaded and decoded, go(false) on an error or after "wait" ms.
  function pictureReady(img, wait, go) {
    var called = false;
    function once(ok) { if (!called) { called = true; go(ok); } }
    function decoded() {
      if (img.decode) img.decode().then(function () { once(true); }, function () { once(!!img.naturalWidth); });
      else once(true);
    }
    if (img.complete && img.naturalWidth) { decoded(); }
    else {
      img.addEventListener("load", decoded);
      img.addEventListener("error", function () { once(false); });
    }
    setTimeout(function () { once(!!(img.complete && img.naturalWidth)); }, wait);
  }
  function bake(done) {
    var oven = base.oven;
    if (!oven || !oven.picture || !setup.bake) { done(); return; }
    baking = true;
    root.classList.add("is-baking");
    var name = base.name;
    // Calm mode (movement effects off, or the device's Reduce Motion) shows the oven too:
    // the pizza appears in it without sliding (see .no-motion in style.css).
    var o = Object.assign({ x: 50, y: 64, w: 44 }, oven.opening || {});
    var stageEl = document.createElement("div");
    stageEl.className = "oven-stage";
    stageEl.setAttribute("aria-hidden", "true");
    var size = plate.offsetWidth;
    stageEl.style.width = stageEl.style.height = size + "px";
    stageEl.innerHTML = '<span class="oven-fallback"></span>' +
      '<img class="oven-img" src="' + esc(oven.picture) + '" alt="" draggable="false">' +
      '<span class="oven-glow" style="left:' + o.x + "%;top:" + o.y + "%;width:" + o.w + '%"></span>' +
      fireHtml(oven.fire, size) +
      '<span class="oven-count"></span>';
    plateArea.appendChild(stageEl);
    var count = stageEl.querySelector(".oven-count"), glow = stageEl.querySelector(".oven-glow");
    // Where the pizza goes: the middle of the opening, as wide as the opening.
    var dx = (o.x - 50) / 100 * size, dy = (o.y - 50) / 100 * size, s = o.w / 100;
    tell("Into the oven!", "Into the oven!");
    var steps = [
      [50, function () { stageEl.classList.add("is-on"); }],
      [600, function () { plate.classList.add("to-oven"); plate.style.transform = "translate(" + dx + "px," + dy + "px) scale(" + s + "," + (s * 0.45) + ")"; playSound("swoosh"); }],
      [1000, function () { plate.classList.add("in-oven"); glow.classList.add("is-on"); }],
      [400, function () { count.textContent = "3"; speak("3"); playSound("tick"); }],
      [900, function () { count.textContent = "2"; speak("2"); playSound("tick"); }],
      [900, function () { count.textContent = "1"; speak("1"); playSound("tick"); }],
      [900, function () { count.textContent = "Ding!"; playSound("ding"); glow.classList.remove("is-on"); plate.classList.add("is-baked"); }],
      [700, function () { plate.classList.remove("in-oven"); plate.style.transform = ""; }],
      [1000, function () { stageEl.classList.remove("is-on"); tell("Your " + name + " is baked!", "Baked!"); }],
      [500, function () {
        stageEl.remove();
        plate.classList.remove("to-oven");
        baking = false;
        root.classList.remove("is-baking");
        fit();
        done();
      }]
    ];
    // Start only once the oven picture on the stage is really ready to show. If it
    // can't load in time, a simple drawn oven is shown instead, so there is always an oven.
    var ovenImg = stageEl.querySelector(".oven-img");
    pictureReady(ovenImg, 5000, function (ok) {
      if (!baking) return;
      if (!ok) stageEl.classList.add("no-pic");
      var t = 0;
      steps.forEach(function (st) { t += st[0]; setTimeout(function () { if (baking || st === steps[steps.length - 1]) st[1](); }, t); });
    });
  }
  // A soft flicker and a few rising sparks over the fire in the oven picture.
  function fireHtml(f, size) {
    if (!f) return "";
    f = Object.assign({ x: 50, y: 64, w: 40 }, f);
    var h = '<span class="oven-fire" style="left:' + f.x + "%;top:" + f.y + "%;width:" + f.w + '%"></span>';
    for (var i = 0; i < 9; i++) {
      var left = f.x + (Math.random() - 0.5) * f.w * 0.7;
      h += '<span class="oven-spark" style="left:' + left.toFixed(1) + "%;top:" + (f.y - 2) + "%;" +
        "--rise:" + Math.round(size * (0.08 + Math.random() * 0.06)) + "px;" +
        "--drift:" + Math.round((Math.random() - 0.5) * size * 0.05) + "px;" +
        "animation-duration:" + (1.6 + Math.random() * 1.2).toFixed(2) + "s;" +
        "animation-delay:" + (-Math.random() * 2.5).toFixed(2) + 's"></span>';
    }
    return h;
  }
  function unbake() {
    plate.classList.remove("is-baked", "to-oven", "in-oven");
    plate.style.transform = "";
    var old = plateArea.querySelector(".oven-stage");
    if (old) old.remove();
    baking = false;
    root.classList.remove("is-baking");
  }

  function party(on) {
    var box = $("confetti");
    box.innerHTML = "";
    plate.classList.toggle("is-celebrating", !!on);
    if (!on || !settings.animation) return;
    var colors = ["#e63946", "#ffd60a", "#2a9d8f", "#3a86ff", "#8338ec", "#ff4fa3", "#f4a261"];
    for (var i = 0; i < 50; i++) {
      var f = document.createElement("span");
      f.className = "bit";
      f.style.left = (Math.random() * 100) + "%";
      f.style.background = colors[i % colors.length];
      f.style.animationDuration = (3 + Math.random() * 3) + "s";
      f.style.animationDelay = (-Math.random() * 4) + "s";
      f.style.setProperty("--drift", (Math.random() * 120 - 60) + "px");
      f.style.setProperty("--spin", (Math.random() * 720 - 360) + "deg");
      box.appendChild(f);
    }
  }

  /* ---------- Taps, clicks and keys ---------- */
  // fromTouch: a finger or mouse on the card. Then it works the same with switch scanning
  // on: tap a topping (blue outline), then tap the pizza as many times as you like.
  function choose(id, fromKey, fromTouch) {
    if (baking) return;
    var item = base.items[id];
    if (moving) endMove(true);
    if (item.kind === "spread") { applySpread(id); return; }
    if (setup.place === "auto" || (settings.scanning && !fromTouch)) { addTopping(id, null); return; }
    if (selected === id) {
      selected = null;
      refresh();
      tell(cap(item.name) + " put back.");
      return;
    }
    selected = id;
    playSound("pick");
    refresh();
    promptEl.textContent = fill(cfg.phrases.pickTopping, { item: { name: cap(item.name) } });
    announce(fill(cfg.phrases.pickTopping, { item: { name: cap(item.name) } }));
    speak(cap(item.name) + ".");
    if (fromKey) plate.focus();
  }
  function onCardClick(id, e) {
    if (settings.scanning) return; // the switch chooses
    // Touch and mouse are handled on pointerup (so dragging works). A click with
    // detail 0 comes from Enter, Space, VoiceOver or ChromeVox.
    var c = cards[id];
    if (e.detail !== 0 && c && c.lastTap && Date.now() - c.lastTap < 700) return;
    ensureAudio();
    choose(id, e.detail === 0);
  }
  function spotFromEvent(e) {
    var r = plate.getBoundingClientRect();
    if (!r.width || e.detail === 0 || (!e.clientX && !e.clientY)) return null;
    return { x: (e.clientX - r.left) / r.width * 100, y: (e.clientY - r.top) / r.height * 100 };
  }
  plate.addEventListener("click", function (e) {
    if (!base || baking) return;
    if (settings.scanning && !selected) return; // with scanning on, a tap on the pizza places a chosen topping
    if (plate.skipClick) { var sk = plate.skipClick; plate.skipClick = 0; if (Date.now() - sk < 400) return; }
    ensureAudio();
    if (selected) { addTopping(selected, spotFromEvent(e)); return; }
    var spot = spotFromEvent(e);
    if (spot) {
      var hit = toppingAt(e.clientX, e.clientY);
      if (hit && hit !== moving) { startMove(hit, "tap"); return; }
      if (moving && !hit) {
        var mp = moving;
        moveTo(mp, spot.x, spot.y);
        moving = null;
        moveRun += 1;
        playSound("plop");
        refresh();
        tell("Moved the " + base.items[mp.id].name + ".");
        return;
      }
      if (moving && hit === moving) { endMove(); return; }
    }
    var line = describe();
    if (setup.mode === "recipe" && !finished) line += " " + nextRecipeHint();
    else if (!finished) line += " Choose something to put on it.";
    tell(line, line);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && selected && !openPanel) { selected = null; refresh(); promptEl.textContent = ""; }
  });
  $("btn-undo").addEventListener("click", function () { if (!settings.scanning) { ensureAudio(); undo(); } });
  $("btn-done").addEventListener("click", function () { if (!settings.scanning) { ensureAudio(); finish(); } });
  $("recipe-read").addEventListener("click", function () { if (!settings.scanning) readRecipe(); });
  function readRecipe() {
    var line = recipeWords();
    var hint = nextRecipeHint();
    if (hint) line += " " + hint;
    tell(line, recipeDone() ? line : hint || line);
  }

  /* ---------- Drag and drop ----------
     The topping lifts off its card at the size it will be on the pizza or cake
     and follows the finger. Let go over the pizza or cake and it goes there. */
  var drag = null;
  function onCardPointerDown(id, e) {
    if (drag) return; // works with switch scanning on too: touch acts as touch
    if (e.button !== undefined && e.button !== 0) return;
    ensureAudio();
    var el = cards[id];
    drag = { id: id, el: el, pid: e.pointerId, x0: e.clientX, y0: e.clientY, moving: false, ghost: null };
    try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    el.addEventListener("pointermove", onDragMove);
    el.addEventListener("pointerup", onDragEnd);
    el.addEventListener("pointercancel", onDragCancel);
  }
  function overPlate(x, y) {
    var r = plate.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }
  function ghostSize(item) {
    var r = plate.getBoundingClientRect();
    if (item.kind === "spread") return Math.max(80, Math.min(r.width * 0.5, 220));
    return Math.max(56, (Number(item.size) || base.toppingSize) / 100 * r.width);
  }
  function onDragMove(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    var dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    if (!drag.moving) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      drag.moving = true;
      var item = base.items[drag.id];
      var g = document.createElement("img");
      g.className = "ghost";
      g.src = item.picture;
      g.alt = "";
      g.draggable = false;
      g.setAttribute("aria-hidden", "true");
      drag.size = ghostSize(item);
      g.style.width = drag.size + "px";
      document.body.appendChild(g);
      drag.ghost = g;
      drag.el.classList.add("is-lifted");
      playSound("pick");
    }
    e.preventDefault();
    // A little above the finger, so the finger does not hide it.
    var lift = Math.min(drag.size * 0.4, 50);
    drag.ghost.style.transform = "translate(" + (e.clientX - drag.size / 2) + "px," + (e.clientY - drag.size / 2 - lift) + "px)";
    drag.lift = lift;
    plate.classList.toggle("is-over", overPlate(e.clientX, e.clientY - lift));
  }
  function endDrag() {
    var d = drag;
    drag = null;
    d.el.removeEventListener("pointermove", onDragMove);
    d.el.removeEventListener("pointerup", onDragEnd);
    d.el.removeEventListener("pointercancel", onDragCancel);
    d.el.classList.remove("is-lifted");
    if (d.ghost) d.ghost.remove();
    plate.classList.remove("is-over");
    return d;
  }
  function onDragEnd(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    var d = endDrag();
    d.el.lastTap = Date.now();
    if (!d.moving) { choose(d.id, false, true); return; }
    var x = e.clientX, y = e.clientY - (d.lift || 0);
    var item = base.items[d.id];
    if (!overPlate(x, y)) { announce(cap(item.name) + " went back."); return; }
    if (item.kind === "spread") { applySpread(d.id); return; }
    var r = plate.getBoundingClientRect();
    addTopping(d.id, { x: (x - r.left) / r.width * 100, y: (y - r.top) / r.height * 100 }, true);
  }
  function onDragCancel(e) {
    if (!drag || (e.pointerId !== undefined && e.pointerId !== drag.pid)) return;
    endDrag();
  }

  /* ---------- Switch scanning ----------
     Choosing pizza or cake: the two choices light up.
     Making: the recipe card, each card, then Undo and All done light up. */
  var scan = { timer: null, idx: 0 };
  function scanItems() {
    if (screen === "pick") return Array.prototype.slice.call($("pick-row").children);
    if (moving) return Array.prototype.slice.call($("move-tools").children);
    var list = [];
    if (setup.mode === "recipe") list.push($("recipe-read"));
    list = list.concat(Array.prototype.slice.call(tray.children)); // includes "Add your own"
    if (history.length) list.push($("btn-undo"));
    if (placed.length) list.push($("btn-move"));
    if (setup.mode !== "recipe") list.push($("btn-done"));
    return list;
  }
  function clearScanMarks() {
    Array.prototype.forEach.call(document.querySelectorAll(".scan-on"), function (c) { c.classList.remove("scan-on"); });
  }
  function paintScan() {
    clearScanMarks();
    if (!settings.scanning || finished) return;
    var items = scanItems();
    if (!items.length) return;
    if (scan.idx >= items.length) scan.idx = 0;
    items[scan.idx].classList.add("scan-on");
  }
  function scanTick() {
    if (window.FaceSwitch && window.FaceSwitch.holdsScan()) return; // the face switch moves the light itself
    scan.idx += 1; paintScan();
  }
  function stopScanTimer() { clearInterval(scan.timer); scan.timer = null; paintScan(); }
  function restartScanTimer() {
    clearInterval(scan.timer);
    if (!settings.scanning || finished) return;
    scan.timer = setInterval(scanTick, Math.max(0.5, (window.FaceSwitch && window.FaceSwitch.scanSeconds()) || Number(settings.scanSeconds) || 2) * 1000);
  }
  function startScan() {
    if (!settings.scanning) return;
    scan.idx = 0;
    root.classList.add("scanning");
    $("scan-hint").hidden = false;
    paintScan();
    restartScanTimer();
  }
  function stopScan() {
    clearInterval(scan.timer);
    scan.timer = null;
    root.classList.remove("scanning");
    $("scan-hint").hidden = true;
    clearScanMarks();
  }
  // Face or sound switch: Forward, Back and Select move through the same choices (shared/face-switch.js).
  if (window.FaceSwitch) window.FaceSwitch.setScanner({
    items: function () { return settings.scanning && !openPanel && !finished ? scanItems().map(function (x) { return x; }) : []; },
    index: function () { var n = scanItems().length; return n ? Math.min(scan.idx, n - 1) : -1; },
    go: function (i) { scan.idx = i; paintScan(); },
    select: function () { scanSelect(); },
    resume: function () { restartScanTimer(); }
  });
  function scanSelect() {
    ensureAudio();
    if (baking) return;
    if (finished) { hidePanel(true); newGame(); return; }
    var items = scanItems();
    var el = items[Math.min(scan.idx, items.length - 1)];
    if (!el) return;
    if (el.dataset.base) { startBase(el.dataset.base); return; }
    if (el.dataset.id) {
      choose(el.dataset.id, false);
      // Stay on the same card, so one more press adds one more.
      paintScan();
      restartScanTimer();
      return;
    }
    if (el.dataset.act) {
      moveAct(el.dataset.act);
      if (!moving) scan.idx = 0; // back to the start of the list
      paintScan();
      restartScanTimer();
      return;
    }
    if (el.id === "btn-own") { stopScanTimer(); openOwn(el); return; }
    if (el.id === "btn-write") { stopScanTimer(); openWrite(el); return; }
    if (el.id === "btn-move") { startMove(placed[placed.length - 1], "arrows"); scan.idx = 1; paintScan(); restartScanTimer(); return; }
    if (el.id === "btn-undo") { undo(); }
    else if (el.id === "btn-done") { finish(); return; }
    else if (el.id === "recipe-read") { readRecipe(); }
    paintScan();
    restartScanTimer();
  }
  document.addEventListener("keydown", function (e) {
    if (!settings.scanning) return;
    if (openPanel && openPanel.id !== "panel-done") return;
    if (e.key !== " " && e.key !== "Enter" && e.key !== "Spacebar") return;
    if (e.target.closest && e.target.closest(".actions, .fs-exit")) return; // toolbar buttons still work
    if (e.target.tagName === "INPUT" && e.target.type === "text") return; // typing a name
    e.preventDefault();
    if (!e.repeat) scanSelect();
  });
  stage.addEventListener("pointerdown", function (e) {
    if (!settings.scanning || openPanel) return;
    // Touch still works as touch while scanning is on: "Add your own", the topping cards
    // (tap one, then tap the pizza) and the pizza once a topping is chosen. Elsewhere a tap is the switch.
    if (e.target.closest && (e.target.closest("#btn-own, #btn-write, .card[data-id]") || (selected && e.target.closest("#plate")))) return;
    e.preventDefault();
    scanSelect();
  });

  /* ---------- Panels ---------- */
  var openPanel = null, returnFocus = null;
  function showPanel(id, opener) {
    if (openPanel) hidePanel(true);
    openPanel = $(id);
    returnFocus = opener || document.activeElement;
    openPanel.hidden = false;
    if (id !== "panel-done") {
      $("app").setAttribute("aria-hidden", "true");
      if (settings.scanning) clearInterval(scan.timer);
    }
    var target = id === "panel-done" ? $("btn-again") : openPanel.querySelector("h2");
    setTimeout(function () { target.focus(); }, 30);
  }
  function hidePanel(quiet) {
    if (!openPanel) return;
    var was = openPanel.id;
    openPanel.hidden = true;
    openPanel = null;
    $("app").removeAttribute("aria-hidden");
    if (quiet) return;
    if (was === "panel-setup") applySetupChanges();
    if (settings.scanning) { restartScanTimer(); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); }
    else if (returnFocus && returnFocus.focus && document.contains(returnFocus)) returnFocus.focus();
  }
  document.querySelectorAll(".overlay").forEach(function (ov) {
    ov.addEventListener("click", function (e) {
      if (e.target === ov || e.target.closest("[data-close]")) hidePanel();
    });
  });
  document.addEventListener("keydown", function (e) {
    if (!openPanel) return;
    if (e.key === "Escape") { e.preventDefault(); hidePanel(); return; }
    if (e.key === "Tab" && openPanel.id !== "panel-done") { // keep focus inside the open panel
      var items = Array.prototype.filter.call(openPanel.querySelectorAll("button, input, select"), function (x) { return !x.disabled && x.offsetParent !== null; });
      if (!items.length) return;
      var first = items[0], last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === openPanel.querySelector("h2"))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  $("btn-again").addEventListener("click", function () { hidePanel(true); newGame(); firstFocus(); });
  $("btn-keep").addEventListener("click", function () {
    hidePanel(true);
    finished = false;
    party(false);
    unbake();
    refresh();
    promptEl.textContent = "Keep decorating!";
    if (settings.scanning) { paintScan(); restartScanTimer(); } else firstFocus();
  });
  function firstFocus() {
    if (settings.scanning) return;
    var first = screen === "pick" ? $("pick-row").firstElementChild : tray.querySelector(".card");
    if (first) first.focus();
  }

  // A new pizza or cake: students choose, unless the teacher chose for them.
  function newGame(quiet) {
    if (setup.base === "choose") showPick(quiet);
    else startBase(setup.base, quiet);
  }

  /* ---------- Add your own topping ----------
     A photo of a drawing (or any picture) becomes a new topping card. It is kept
     only in this page's memory: it is never uploaded or saved, and it is gone
     after a refresh. "Remove the white paper" clears the paper around the drawing. */
  var ownSrc = null;      // the picture as chosen
  var ownOut = null;      // the finished topping picture (data URL)
  function openOwn(opener) {
    ownSrc = null; ownOut = null; ownJob++;
    $("btn-own-add").disabled = false;
    $("own-preview").hidden = true;
    $("own-status").textContent = "";
    $("own-name").value = "";
    $("own-input").value = "";
    showPanel("panel-own", opener);
  }
  $("btn-own-choose").addEventListener("click", function () { $("own-input").click(); });
  $("own-input").addEventListener("change", function () {
    var f = this.files && this.files[0];
    if (!f) return;
    $("own-status").textContent = "Getting your picture ready...";
    var url = URL.createObjectURL(f);
    var img = new Image();
    img.onload = function () {
      ownSrc = img;
      makeOwn();
      URL.revokeObjectURL(url);
    };
    img.onerror = function () { $("own-status").textContent = "That picture didn't open. Try another one."; URL.revokeObjectURL(url); };
    img.src = url;
  });
  // Background: "paper" (a drawing on plain paper, instant), "busy" (a photo with a busy
  // background: the Sensory Room's on-device remover, sensory/js/pictures.js) or "keep".
  var ownBg = "paper", ownJob = 0;
  Array.prototype.forEach.call($("own-bg").querySelectorAll("[data-bg]"), function (b) {
    b.addEventListener("click", function () {
      ownBg = b.dataset.bg;
      Array.prototype.forEach.call($("own-bg").querySelectorAll("[data-bg]"), function (o) { o.setAttribute("aria-pressed", o === b ? "true" : "false"); });
      $("own-bg-note").hidden = ownBg !== "busy";
      if (ownSrc) makeOwn();
    });
  });
  function makeOwn() {
    var img = ownSrc, job = ++ownJob;
    var scale = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight));
    var w = Math.max(1, Math.round(img.naturalWidth * scale)), h = Math.max(1, Math.round(img.naturalHeight * scale));
    var c = document.createElement("canvas");
    c.width = w; c.height = h;
    var x = c.getContext("2d");
    x.drawImage(img, 0, 0, w, h);
    var tools = window.SensoryPictures && window.SensoryPictures.tools;
    if (ownBg === "busy" && tools && tools.removeBusy) {
      $("btn-own-add").disabled = true;
      $("own-status").textContent = "Removing the background. The first time, this can take a minute.";
      var small = new Image();
      small.onload = function () {
        tools.removeBusy(small).then(function (cut) {
          if (job !== ownJob) return;
          finishOwn(cut);
        }).catch(function () {
          if (job !== ownJob) return;
          $("btn-own-add").disabled = false;
          $("own-status").textContent = "Sorry, the background remover could not run here. Check the internet connection, or choose Plain paper.";
        });
      };
      small.src = c.toDataURL("image/png");
      return;
    }
    if (ownBg === "paper") {
      var data = x.getImageData(0, 0, w, h);
      clearPaper(data.data, w, h);
      x.putImageData(data, 0, 0);
    }
    finishOwn(c);
  }
  function finishOwn(c) {
    var S = 400, w = c.width, h = c.height;
    var d = c.getContext("2d").getImageData(0, 0, w, h).data;
    // Crop to the drawing, then put it in the middle of a 400 x 400 square.
    var b = bounds(d, w, h);
    var out = document.createElement("canvas");
    out.width = S; out.height = S;
    var o = out.getContext("2d");
    var bw = b.r - b.l + 1, bh = b.b - b.t + 1, k = (S * 0.92) / Math.max(bw, bh);
    o.drawImage(c, b.l, b.t, bw, bh, (S - bw * k) / 2, (S - bh * k) / 2, bw * k, bh * k);
    ownOut = out.toDataURL("image/png");
    $("own-img").src = ownOut;
    $("own-preview").hidden = false;
    $("btn-own-add").disabled = false;
    $("own-status").textContent = ownBg === "busy" ? "Done. If it doesn't look right, try Plain paper or Keep it." : "";
    $("own-name").focus();
  }
  // The paper: light pixels joined to the edge of the photo, a bit like the paper's colour.
  function clearPaper(d, w, h) {
    var r = 0, g = 0, bl = 0, n = 0, i;
    function sample(px) { r += d[px * 4]; g += d[px * 4 + 1]; bl += d[px * 4 + 2]; n++; }
    for (i = 0; i < w; i++) { sample(i); sample((h - 1) * w + i); }
    for (i = 0; i < h; i++) { sample(i * w); sample(i * w + w - 1); }
    r /= n; g /= n; bl /= n;
    var light = (r + g + bl) / 3;
    function isPaper(px) {
      var a = px * 4;
      if (d[a + 3] < 20) return true;
      var dr = d[a] - r, dg = d[a + 1] - g, db = d[a + 2] - bl;
      var near = dr * dr + dg * dg + db * db < 70 * 70;
      var brightEnough = (d[a] + d[a + 1] + d[a + 2]) / 3 > light - 55;
      var grey = Math.max(d[a], d[a + 1], d[a + 2]) - Math.min(d[a], d[a + 1], d[a + 2]) < 40;
      return near || (brightEnough && grey);
    }
    var seen = new Uint8Array(w * h), stack = [];
    for (i = 0; i < w; i++) { stack.push(i, (h - 1) * w + i); }
    for (i = 0; i < h; i++) { stack.push(i * w, i * w + w - 1); }
    while (stack.length) {
      var px = stack.pop();
      if (seen[px]) continue;
      seen[px] = 1;
      if (!isPaper(px)) continue;
      d[px * 4 + 3] = 0;
      var px0 = px % w, py = (px - px0) / w;
      if (px0 > 0) stack.push(px - 1);
      if (px0 < w - 1) stack.push(px + 1);
      if (py > 0) stack.push(px - w);
      if (py < h - 1) stack.push(px + w);
    }
  }
  function bounds(d, w, h) {
    var l = w, t = h, r = -1, b = -1;
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3] > 20) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y; }
    }
    if (r < 0) return { l: 0, t: 0, r: w - 1, b: h - 1 };
    return { l: l, t: t, r: r, b: b };
  }
  // A best guess for a typed name: "berry" -> "berries", "potato" -> "potatoes".
  function pluralOf(word) {
    if (/s$/i.test(word)) return word;
    if (/(x|ch|sh|[^aeiou]o)$/i.test(word)) return word + "es";
    if (/[^aeiou]y$/i.test(word)) return word.slice(0, -1) + "ies";
    return word + "s";
  }
  $("btn-own-add").addEventListener("click", function () {
    if (!ownOut) return;
    var num = own.length + 1;
    var typed = $("own-name").value.trim().replace(/\s+/g, " ");
    var item = {
      id: "own-" + num,
      name: typed || "my topping " + num,
      plural: typed ? pluralOf(typed) : "my topping " + num + "s",
      picture: ownOut,
      kind: "topping",
      own: true
    };
    own.push(item);
    cfg.bases.forEach(function (b) { b.items[item.id] = item; });
    hidePanel(true);
    buildTray();
    refresh();
    fit();
    tell(cap(item.name) + " is a new topping!");
    if (settings.scanning) { paintScan(); restartScanTimer(); }
    else if (cards[item.id]) cards[item.id].focus();
  });

  /* ---------- Print my pizza or cake ----------
     Draws the finished pizza or cake into one picture and prints it on its own page. */
  function loadImg(src) {
    return new Promise(function (ok) {
      var i = new Image();
      i.onload = function () { ok(i); };
      i.onerror = function () { ok(null); };
      i.src = src;
    });
  }
  function drawCreation() {
    return drawCreationCanvas().then(function (c) { return c.toDataURL("image/png"); });
  }
  // The finished creation on a 1000 x 1000 canvas. leaveOut(p): toppings to leave off.
  function drawCreationCanvas(leaveOut) {
    var S = 1000;
    var c = document.createElement("canvas");
    c.width = S; c.height = S;
    var x = c.getContext("2d");
    var layers = [base.picture];
    base.groups.forEach(function (g) { if (spreadsOn[g]) layers.push(base.items[spreadsOn[g]].picture); });
    var tops = Array.prototype.map.call(toppingsEl.children, function (el) { return el.kitchenSpot; }).filter(function (p) { return p && !(leaveOut && leaveOut(p)); });
    if (base.depth) tops.sort(function (a, b) { return a.y - b.y; });
    var baked = plate.classList.contains("is-baked");
    if (baked && "filter" in x) x.filter = "sepia(0.3) saturate(1.25) brightness(0.96)";
    return Promise.all(layers.map(loadImg)).then(function (imgs) {
      imgs.forEach(function (i) { if (i) x.drawImage(i, 0, 0, S, S); });
      drawWord(x, S);
      return Promise.all(tops.map(function (p) { return loadImg(base.items[p.id].picture); }));
    }).then(function (imgs) {
      imgs.forEach(function (i, n) {
        if (!i) return;
        var p = tops[n], item = base.items[p.id];
        var w = (Number(item.size) || base.toppingSize) / 100 * S;
        var h = i.naturalWidth ? w * i.naturalHeight / i.naturalWidth : w;
        x.save();
        x.translate(p.x / 100 * S, p.y / 100 * S);
        x.rotate((p.rot || 0) * Math.PI / 180);
        x.drawImage(i, -w / 2, item.stand ? -h * 0.92 : -h / 2, w, h);
        x.restore();
      });
      return c;
    });
  }
  // A picture graph for the printout: one row per topping, one picture for each one
  // on the pizza, and the number. Returns how many lines it takes (0 = no toppings).
  var CHART_PER_LINE = 14;
  function buildChart(who) {
    var box = $("print-chart");
    box.innerHTML = "";
    var rows = allToppings().map(function (t) { return { t: t, n: countOf(t.id) }; })
      .filter(function (r) { return r.n > 0; });
    if (!rows.length) return 0;
    var lines = 0;
    var h = '<h2>What ' + esc(who || "I") + ' put on it</h2><table><tbody>';
    rows.forEach(function (r) {
      lines += Math.ceil(r.n / CHART_PER_LINE);
      var pics = "";
      for (var i = 0; i < r.n; i++) pics += '<img src="' + esc(r.t.picture) + '" alt="">';
      h += '<tr><th scope="row"><img src="' + esc(r.t.picture) + '" alt=""><span>' + esc(cap(r.n === 1 ? r.t.name : (r.t.plural || r.t.name))) +
        '</span></th><td class="pics">' + pics + '</td><td class="num">' + r.n + "</td></tr>";
    });
    h += "</tbody></table>";
    box.innerHTML = h;
    return lines;
  }
  $("print-name-input").addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); $("btn-print").click(); }
  });
  $("btn-print").addEventListener("click", function () {
    ensureAudio();
    var what = base.name.replace(/\b\w/g, function (c) { return c.toUpperCase(); }); // "Gingerbread Person"
    // The name is only kept while the page is open: never saved (privacy rule).
    var who = $("print-name-input").value.trim().replace(/\s+/g, " ");
    // "Sam's Pizza". With no name: "My Pizza" and a line to write a name on.
    $("print-title").textContent = (who ? who + "'s " : "My ") + what;
    $("print-desc").textContent = describe().replace(/^Your /, who ? who + "'s " : "My ");
    $("print-name").textContent = "Made by ______________________";
    $("print-name").hidden = !!who;
    var lines = buildChart(who);
    // Smaller picture when the chart is long, so everything stays on one page.
    var room = 185 - (who ? 0 : 12) - (lines ? 14 + lines * 11 : 0);
    $("print-img").style.maxHeight = Math.max(80, Math.min(150, room)) + "mm";
    $("print-img").style.maxWidth = $("print-img").style.maxHeight;
    drawCreation().then(function (url) {
      var img = $("print-img");
      img.onload = function () {
        img.onload = null;
        setTimeout(function () { try { window.print(); } catch (e) { /* ignore */ } }, 50);
      };
      img.src = url;
    });
  });

  /* ---------- Teacher setup ---------- */
  var setupBefore = "";
  function shareUrl() {
    var u = location.origin + location.pathname;
    return u + "?base=" + setup.base +
      "&mode=" + setup.mode +
      "&max=" + setup.maxCount +
      "&kinds=" + setup.kinds +
      "&spreads=" + (setup.spreads ? 1 : 0) +
      "&bake=" + (setup.bake ? 1 : 0) +
      "&place=" + setup.place +
      (setup.word ? "&word=" + encodeURIComponent(setup.word) : "") +
      ($("set-lock").checked ? "&lock=1" : "");
  }
  function setupChanged() {
    saveSetup();
    $("share-link").value = shareUrl();
    $("copied").textContent = "";
    $("recipe-setup").hidden = setup.mode !== "recipe";
  }
  function bindSetup() {
    var baseSel = $("set-base"), mode = $("set-mode"), max = $("set-max"), kinds = $("set-kinds"), spreads = $("set-spreads"), place = $("set-place");
    cfg.bases.forEach(function (b) {
      var o = document.createElement("option");
      o.value = b.id;
      o.textContent = cap(b.name) + " only";
      baseSel.appendChild(o);
    });
    function show() {
      baseSel.value = setup.base;
      mode.value = setup.mode;
      max.value = String(setup.maxCount);
      kinds.value = String(setup.kinds);
      spreads.checked = setup.spreads;
      $("set-bake").checked = setup.bake;
      place.value = setup.place;
      $("set-word").value = setup.word;
      $("word-status").textContent = "";
      $("recipe-setup").hidden = setup.mode !== "recipe";
      $("share-link").value = shareUrl();
    }
    baseSel.addEventListener("change", function () { setup.base = baseSel.value; setupChanged(); });
    mode.addEventListener("change", function () { setup.mode = mode.value; setupChanged(); });
    max.addEventListener("change", function () { setup.maxCount = Number(max.value); setupChanged(); });
    kinds.addEventListener("change", function () { setup.kinds = Number(kinds.value); setupChanged(); });
    spreads.addEventListener("change", function () { setup.spreads = spreads.checked; setupChanged(); });
    $("set-bake").addEventListener("change", function () { setup.bake = $("set-bake").checked; setupChanged(); });
    place.addEventListener("change", function () { setup.place = place.value; selected = null; setupChanged(); });
    $("set-lock").addEventListener("change", function () { $("share-link").value = shareUrl(); });
    $("btn-clear-word").addEventListener("click", function () {
      setup.word = "";
      $("set-word").value = "";
      $("word-status").textContent = "Cleared. Students type their own word.";
      setupChanged();
      $("set-word").focus();
    });
    $("set-word").addEventListener("change", function () {
      var w = cleanWord($("set-word").value);
      if (w && !okWord(w)) { $("word-status").textContent = "That word can't be used. Please pick a different word."; $("set-word").value = ""; w = ""; }
      else $("word-status").textContent = w ? "Students will trace " + w + "." : "";
      setup.word = w;
      $("set-word").value = w;
      setupChanged();
    });
    $("btn-copy-link").addEventListener("click", function () {
      var link = $("share-link");
      var done = function () { $("copied").textContent = "Link copied."; };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(link.value).then(done, function () { link.select(); try { document.execCommand("copy"); done(); } catch (e) { /* ignore */ } });
      } else { link.select(); try { document.execCommand("copy"); done(); } catch (e) { /* ignore */ } }
    });
    $("btn-setup").addEventListener("click", function (e) {
      setupBefore = JSON.stringify(setup);
      show();
      showPanel("panel-setup", e.currentTarget);
    });
  }
  function applySetupChanges() {
    var before = JSON.parse(setupBefore || "{}");
    var now = setup;
    // Only the toppings choice changed: keep the pizza or cake as it is.
    var same = ["base", "mode", "maxCount", "kinds", "spreads"].every(function (k) { return before[k] === now[k]; });
    if (!same) newGame(false);
    else refresh();
  }

  /* ---------- Settings controls ---------- */
  function applySettings() {
    root.classList.toggle("hc", !!settings.highContrast);
    root.classList.toggle("no-motion", !settings.animation);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = settings.highContrast ? "#000000" : "#14213d";
  }
  function bindSettings() {
    var voice = $("set-voice"), sounds = $("set-sounds"), vol = $("set-volume"), anim = $("set-animation"),
        hc = $("set-contrast"), scanBox = $("set-scanning"), speed = $("set-scan-speed");
    voice.checked = !!settings.voice;
    sounds.checked = !!settings.sounds;
    vol.value = settings.volume;
    vol.setAttribute("aria-valuetext", settings.volume + " percent");
    anim.checked = !!settings.animation;
    hc.checked = !!settings.highContrast;
    scanBox.checked = !!settings.scanning;
    speed.value = String(settings.scanSeconds);
    if (!speed.value) speed.value = "2";
    voice.addEventListener("change", function () { settings.voice = voice.checked; saveSettings(); if (voice.checked) speak("Voice on."); else if (synth) synth.cancel(); });
    sounds.addEventListener("change", function () { settings.sounds = sounds.checked; saveSettings(); playSound("plop"); });
    vol.addEventListener("input", function () {
      settings.volume = Number(vol.value);
      vol.setAttribute("aria-valuetext", vol.value + " percent");
      saveSettings();
    });
    vol.addEventListener("change", function () { playSound("plop"); });
    anim.addEventListener("change", function () { settings.animation = anim.checked; saveSettings(); applySettings(); if (finished) party(true); });
    hc.addEventListener("change", function () { settings.highContrast = hc.checked; saveSettings(); applySettings(); });
    scanBox.addEventListener("change", function () {
      settings.scanning = scanBox.checked; saveSettings();
      if (settings.scanning) { selected = null; if (base) refresh(); startScan(); clearInterval(scan.timer); } else { stopScan(); }
      fit();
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
  function updateFsButton() {
    var on = !!fsElement();
    var wasOn = root.classList.contains("is-fullscreen");
    root.classList.toggle("is-fullscreen", on);
    $("btn-exit-fs").hidden = !on;
    $("fullscreen-label").textContent = on ? "Exit full screen" : "Full screen";
    if (on && !wasOn) {
      firstFocus();
      announce("Full screen. To leave, use the Exit full screen button in the top corner.");
    } else if (!on && wasOn) {
      $("btn-fullscreen").focus();
    }
    fit();
  }
  function toggleFullscreen(e) {
    var btn = e.currentTarget;
    if (fsElement()) {
      var exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) { var p = exit.call(document); if (p && p.catch) p.catch(function () {}); }
      return;
    }
    if (!fsSupported()) { showPanel("panel-fullscreen", btn); return; }
    try {
      var req = root.requestFullscreen ? root.requestFullscreen() : root.webkitRequestFullscreen();
      if (req && req.catch) req.catch(function () { showPanel("panel-fullscreen", btn); });
    } catch (err) { showPanel("panel-fullscreen", btn); }
  }
  document.addEventListener("fullscreenchange", updateFsButton);
  document.addEventListener("webkitfullscreenchange", updateFsButton);

  /* ---------- Fit everything to the screen ---------- */
  function fit() {
    // In full screen, keep the exit button off the game.
    var exitBtn = $("btn-exit-fs");
    stage.style.paddingTop = "";
    if (!exitBtn.hidden) stage.style.paddingTop = (exitBtn.getBoundingClientRect().height + 10) + "px";
    var w = stage.clientWidth, h = stage.clientHeight;
    var narrow = w < h * 0.95;
    if (narrow !== root.classList.contains("narrow")) {
      root.classList.toggle("narrow", narrow);
    }
    layoutTray();
    // The pizza or cake: a square, as big as fits.
    var aw = plateArea.clientWidth, ah = plateArea.clientHeight;
    var size = Math.max(60, Math.min(aw, ah) - 8);
    if (baking) return; // keep the pizza lined up with the oven; fit again after baking
    plate.style.width = size + "px";
    plate.style.height = size + "px";
  }

  /* ---------- Start ---------- */
  document.title = cfg.title;
  $("game-title").textContent = cfg.title;
  cfg.bases.forEach(function (b) {
    (b.oven && b.oven.picture ? [b.oven.picture, b.picture] : [b.picture]).concat(b.spreads.map(function (s) { return s.picture; }), b.toppings.map(function (t) { return t.picture; }))
      .forEach(function (src) { var i = new Image(); i.src = src; });
  });
  if (locked) $("btn-setup").hidden = true;

  applySettings();
  bindSettings();
  bindSetup();
  buildPick();
  $("btn-new").addEventListener("click", function () { ensureAudio(); hidePanel(true); newGame(false); });
  $("btn-settings").addEventListener("click", function (e) { showPanel("panel-settings", e.currentTarget); });
  // Toolbar buttons tapped with a finger should not keep focus, so Space goes to the game.
  document.querySelectorAll(".actions .btn").forEach(function (b) {
    b.addEventListener("click", function (e) { if (e.detail > 0 && b.blur && settings.scanning) b.blur(); });
  });
  var fsBtn = $("btn-fullscreen");
  if (isStandalone()) fsBtn.hidden = true;
  fsBtn.addEventListener("click", toggleFullscreen);
  $("btn-exit-fs").addEventListener("click", toggleFullscreen);
  ["pointerdown", "keydown", "touchend"].forEach(function (ev) {
    document.addEventListener(ev, ensureAudio, { once: true, passive: true });
  });

  newGame(true);
  fit();
  if (window.ResizeObserver) new ResizeObserver(fit).observe(stage);
  window.addEventListener("resize", fit);
  window.addEventListener("orientationchange", function () { setTimeout(fit, 200); });
})();
