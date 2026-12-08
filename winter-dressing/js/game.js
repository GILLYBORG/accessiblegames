/*
 * Winter Dressing - game logic.
 * You should not need to edit this file. Change pictures, names, words and the
 * starting order in js/config.js.
 *
 * Ways to play, which all do the same thing:
 *   - Tap the clothes, then tap the child (VoiceOver, ChromeVox and keyboard:
 *     Enter or Space on the clothes, then on the child).
 *   - Drag the clothes onto the child.
 *   - Teacher setup "by themselves": tap the clothes and they go on.
 *   - Switch scanning (Settings): the clothes light up one at a time; a switch
 *     press puts the lit-up clothes on.
 * Clothes chosen too early do not go on: the game kindly says what goes on first.
 */
(function () {
  "use strict";

  /* ---------- Config ---------- */
  var userCfg = window.GAME_CONFIG || {};
  var cfg = {
    title: userCfg.title || "Winter Dressing",
    child: Object.assign({ src: "images/child.png", name: "the child" }, userCfg.child || {}),
    background: userCfg.background === undefined ? "" : userCfg.background,
    clothes: (userCfg.clothes || []).filter(function (c) { return c && c.id && c.picture; }),
    phrases: Object.assign({
      start: "Let's get dressed! What goes on first?",
      startTold: "Let's get dressed! First, put on the {item}.",
      next: "What goes on next?",
      nextTold: "Next, put on the {item}.",
      good: ["Great job!"],
      on: "The {item} {is} on.",
      notYet: "Not yet. The {first} {go} on first.",
      finish: "You're all dressed!"
    }, userCfg.phrases || {}),
    voiceRate: typeof userCfg.voiceRate === "number" ? userCfg.voiceRate : 0.9,
    startSetup: Object.assign({
      order: [], mix: true, schedule: "pictures", tell: false, hint: true, place: "child"
    }, userCfg.startSetup || {}),
    defaults: Object.assign({
      voice: true, volume: 90, sounds: true, animation: true, highContrast: false,
      scanning: false, scanSeconds: 2
    }, userCfg.defaults || {})
  };
  var byId = {};
  cfg.clothes.forEach(function (c) { byId[c.id] = c; });
  if (!cfg.startSetup.order.length) cfg.startSetup.order = cfg.clothes.map(function (c) { return c.id; });

  /* ---------- Settings (remembered on this device) ---------- */
  var STORE_KEY = "winter-dressing.settings";
  var SETUP_KEY = "winter-dressing.setup";
  var prefersReduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var settings = Object.assign({}, cfg.defaults);
  if (prefersReduced) settings.animation = false;
  try {
    var saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    if (saved && typeof saved === "object") Object.assign(settings, saved);
  } catch (e) { /* storage unavailable: use defaults */ }
  // Face or sound switch on (shared/face-switch.js): one press needs scanning. Not saved.
  var faceScan = !!(window.FaceSwitch && window.FaceSwitch.active()) && !settings.scanning;
  if (faceScan) settings.scanning = true;
  function saveSettings() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(faceScan ? Object.assign({}, settings, { scanning: false }) : settings)); } catch (e) { /* ignore */ }
  }

  /* ---------- Teacher setup: config, then saved, then a setup link ---------- */
  var SCHEDULES = ["pictures", "numbers", "hidden"];
  function cleanSetup(s) {
    var order = (s.order || []).filter(function (id, i, a) { return byId[id] && a.indexOf(id) === i; });
    if (order.length < 1) order = cfg.clothes.map(function (c) { return c.id; });
    return {
      order: order,
      mix: !!s.mix,
      schedule: SCHEDULES.indexOf(s.schedule) >= 0 ? s.schedule : "pictures",
      tell: !!s.tell,
      hint: s.hint !== false,
      place: s.place === "auto" ? "auto" : "child"
    };
  }
  var setup = cleanSetup(cfg.startSetup);
  try {
    var savedSetup = JSON.parse(localStorage.getItem(SETUP_KEY) || "null");
    if (savedSetup && typeof savedSetup === "object") setup = cleanSetup(Object.assign({}, setup, savedSetup));
  } catch (e) { /* ignore */ }
  var locked = false;
  var fromLink = false;
  try {
    var q = new URLSearchParams(location.search);
    if (q.has("order")) {
      fromLink = true;
      var linked = {
        order: q.get("order").split(",").map(function (s) { return s.trim(); }),
        mix: q.get("mix") !== "0",
        schedule: q.get("schedule") || setup.schedule,
        tell: q.get("tell") === "1",
        hint: q.get("hint") !== "0",
        place: q.get("place") || setup.place
      };
      setup = cleanSetup(linked);
    }
    locked = q.get("lock") === "1";
  } catch (e) { /* ignore */ }
  function saveSetup() {
    if (fromLink) return; // a student's link never changes the device's own setup
    try { localStorage.setItem(SETUP_KEY, JSON.stringify(setup)); } catch (e) { /* ignore */ }
  }

  /* ---------- Elements ---------- */
  var $ = function (id) { return document.getElementById(id); };
  var root = document.documentElement;
  var stage = $("stage");
  var closet = $("closet");
  var scheduleEl = $("schedule");
  var promptEl = $("prompt");
  var childBtn = $("child");
  var childArea = $("child-area");
  var childFig = $("child-fig");
  var childImg = $("child-img");
  var live = $("live");

  /* ---------- Words ---------- */
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function fill(text, item, first) {
    return String(text)
      .replace(/\{item\}/g, item ? item.name : "")
      .replace(/\{is\}/g, item && item.plural ? "are" : "is")
      .replace(/\{first\}/g, first ? first.name : "")
      .replace(/\{go\}/g, first && first.plural ? "go" : "goes");
  }
  function pick(list) {
    if (!Array.isArray(list)) return list || "";
    return list[Math.floor(Math.random() * list.length)] || "";
  }
  function listNames(items) {
    var n = items.map(function (c) { return c.name; });
    if (n.length < 2) return n.join("");
    return n.slice(0, -1).join(", ") + " and " + n[n.length - 1];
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
  function tone(freq, start, dur, type, peak) {
    var t0 = audioCtx.currentTime + 0.02 + start;
    var osc = audioCtx.createOscillator();
    var gain = audioCtx.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freq, t0);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }
  // kind: "pick", "on", "notyet" or "finish"
  function playSound(kind) {
    if (!settings.sounds) return;
    var vol = Math.max(0, Math.min(100, settings.volume)) / 100;
    if (vol === 0) return;
    ensureAudio();
    if (!audioCtx) return;
    var p = 0.3 * vol + 0.0002;
    if (kind === "pick") {
      tone(660, 0, 0.12, "sine", p * 0.6);
    } else if (kind === "on") {
      tone(523.25, 0, 0.2, "triangle", p);
      tone(783.99, 0.1, 0.35, "triangle", p);
    } else if (kind === "notyet") {
      // Soft and low, never a buzzer.
      tone(440, 0, 0.22, "sine", p * 0.5);
      tone(392, 0.16, 0.3, "sine", p * 0.45);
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
    if (shown !== undefined) promptEl.textContent = shown;
    announce(text);
    speak(text);
  }

  /* ---------- Game state ---------- */
  var order = [];         // the clothes in this game, in dressing order
  var step = 0;           // how many are on
  var cards = {};         // id -> card element
  var selected = null;    // id of the chosen clothes
  var finished = false;
  var hintId = null;

  function current() { return byId[order[step]] || null; }
  function isOn(id) { return order.indexOf(id) >= 0 && order.indexOf(id) < step; }

  function shuffled(list) {
    var a = list.slice();
    for (var tries = 0; tries < 8; tries++) {
      for (var i = a.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t;
      }
      // Mixed up should not look the same as in order.
      if (a.length < 3 || a.join() !== list.join()) break;
    }
    return a;
  }

  function picHtml(item, cls) {
    var src = esc(item.picture);
    var html = '<img src="' + src + '" alt="" draggable="false">';
    if (item.pair) html += '<img class="flip" src="' + src + '" alt="" draggable="false">';
    return '<span class="' + cls + (item.pair ? " pair" : "") + '">' + html + "</span>";
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  function buildCloset() {
    closet.innerHTML = "";
    cards = {};
    var shown = setup.mix ? shuffled(order) : order.slice();
    shown.forEach(function (id) {
      var item = byId[id];
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "card";
      btn.dataset.id = id;
      btn.innerHTML = picHtml(item, "card-pic") + '<span class="card-name">' + esc(cap(item.name)) + "</span>";
      btn.addEventListener("pointerdown", function (e) { onCardPointerDown(id, e); });
      btn.addEventListener("click", function (e) { onCardClick(id, e); });
      closet.appendChild(btn);
      cards[id] = btn;
    });
    layoutCloset();
  }

  function layoutCloset() {
    var n = order.length;
    var narrow = root.classList.contains("narrow");
    var cols = narrow ? Math.min(n, n > 4 ? 3 : n) : (n > 3 ? 2 : 1);
    closet.style.setProperty("--cols", cols);
    closet.style.setProperty("--rows", Math.max(1, Math.ceil(n / cols)));
  }

  function buildSchedule() {
    scheduleEl.innerHTML = "";
    scheduleEl.className = "schedule " + setup.schedule + (setup.schedule === "hidden" ? " is-hidden" : "");
    order.forEach(function (id, i) {
      var li = document.createElement("li");
      li.className = "step";
      li.dataset.id = id;
      li.innerHTML = '<span class="step-num" aria-hidden="true">' + (i + 1) + "</span>" + picHtml(byId[id], "step-pic");
      scheduleEl.appendChild(li);
    });
  }

  function updateSchedule() {
    Array.prototype.forEach.call(scheduleEl.children, function (li, i) {
      var item = byId[li.dataset.id];
      li.classList.toggle("is-done", i < step);
      li.classList.toggle("is-now", i === step && !finished);
      var what = (setup.schedule === "pictures" || i < step) ? cap(item.name) : "";
      li.setAttribute("aria-label", "Step " + (i + 1) + (what ? ", " + what : "") + (i < step ? ", on" : i === step ? ", next" : ""));
    });
  }

  function updateCards() {
    order.forEach(function (id) {
      var c = cards[id], item = byId[id], on = isOn(id);
      c.classList.toggle("is-done", on);
      c.classList.toggle("is-selected", selected === id);
      c.classList.toggle("is-hint", hintId === id && !on);
      c.setAttribute("aria-disabled", on ? "true" : "false");
      c.setAttribute("aria-pressed", selected === id ? "true" : "false");
      c.setAttribute("aria-label", cap(item.name) + (on ? ", on the child" : ""));
    });
  }

  function updateChild() {
    var wearing = order.slice(0, step).map(function (id) { return byId[id]; });
    var label = cap(cfg.child.name) + ". " + (wearing.length ? "Wearing " + listNames(wearing) + "." : "Not dressed yet.");
    if (selected && setup.place === "child") label += " Press to put on the " + byId[selected].name + ".";
    childBtn.setAttribute("aria-label", label);
    childBtn.classList.toggle("is-ready", !!selected && !finished);
  }

  function refresh() { updateCards(); updateSchedule(); updateChild(); }

  /* ---------- Putting clothes on the child ---------- */
  function addWear(item, animate) {
    var spots = item.wear ? [null] : (item.spots && item.spots.length ? item.spots : [{ x: 50, y: 50, w: 40 }]);
    spots.forEach(function (s) {
      var img = document.createElement("img");
      img.className = "wear" + (s ? "" : " is-full") + (s && s.flip ? " flip" : "") + (s && s.upsideDown ? " upside" : "") + (animate ? " arrive" : "");
      img.src = item.wear || item.picture;
      img.alt = "";
      img.draggable = false;
      img.dataset.id = item.id;
      img.style.zIndex = String(10 + (Number(item.layer) || 1));
      if (s) {
        img.style.left = s.x + "%";
        img.style.top = s.y + "%";
        img.style.width = s.w + "%";
      }
      childFig.appendChild(img);
    });
  }
  function clearWear() {
    Array.prototype.slice.call(childFig.querySelectorAll(".wear")).forEach(function (n) { n.remove(); });
  }

  function select(id, fromKey) {
    if (finished || isOn(id)) return;
    if (setup.place === "auto") { attempt(id); return; }
    if (selected === id) { selected = null; refresh(); announce(cap(byId[id].name) + " put back."); return; }
    selected = id;
    playSound("pick");
    var item = byId[id];
    refresh();
    var words = cap(item.name) + ".";
    promptEl.textContent = cap(item.name) + ". Now tap the child.";
    announce(words + " Now choose the child.");
    speak(words);
    if (fromKey) childBtn.focus();
  }

  function deselect() { selected = null; refresh(); }

  // quiet: the clothes already glided onto the child (drag and drop), so no pop-in.
  function attempt(id, quiet) {
    if (finished || isOn(id)) return;
    var want = current();
    var item = byId[id];
    selected = null;
    if (want && id === want.id) {
      hintId = null;
      step += 1;
      addWear(item, settings.animation && !quiet);
      playSound("on");
      refresh();
      if (step >= order.length) { finish(); return; }
      var nextItem = current();
      var nextLine = setup.tell ? fill(cfg.phrases.nextTold, nextItem) : cfg.phrases.next;
      var said = pick(cfg.phrases.good) + " " + fill(cfg.phrases.on, item) + " " + nextLine;
      tell(said, cap(fill(cfg.phrases.on, item)) + " " + nextLine);
      if (settings.scanning) restartScan(true);
      return;
    }
    // Too early: kind words, and (if the teacher wants) the right clothes glow.
    playSound("notyet");
    var c = cards[id];
    if (c && settings.animation) {
      c.classList.remove("nudge");
      void c.offsetWidth;
      c.classList.add("nudge");
      setTimeout(function () { c.classList.remove("nudge"); }, 600);
    }
    if (setup.hint) hintId = want.id;
    refresh();
    var line = fill(cfg.phrases.notYet, item, want);
    tell(line, line);
    if (settings.scanning) restartScan(false);
  }

  function finish() {
    finished = true;
    selected = null;
    hintId = null;
    refresh();
    childBtn.classList.add("is-celebrating");
    playSound("finish");
    tell(cfg.phrases.finish, cfg.phrases.finish);
    $("done-desc").textContent = cfg.phrases.finish;
    letItSnow(true);
    stopScanTimer();
    setTimeout(function () {
      if (!finished) return;
      showPanel("panel-done", null);
    }, 1400);
  }

  function letItSnow(on) {
    var snow = $("snow");
    snow.innerHTML = "";
    if (!on || !settings.animation) return;
    for (var i = 0; i < 40; i++) {
      var f = document.createElement("span");
      f.className = "flake";
      var size = 6 + Math.random() * 12;
      f.style.width = f.style.height = size + "px";
      f.style.left = (Math.random() * 100) + "%";
      f.style.animationDuration = (5 + Math.random() * 6) + "s";
      f.style.animationDelay = (-Math.random() * 8) + "s";
      f.style.setProperty("--drift", (Math.random() * 80 - 40) + "px");
      f.style.opacity = String(0.6 + Math.random() * 0.4);
      snow.appendChild(f);
    }
  }

  function newGame(isFirst) {
    order = setup.order.slice();
    step = 0;
    selected = null;
    hintId = null;
    finished = false;
    childBtn.classList.remove("is-celebrating");
    letItSnow(false);
    clearWear();
    buildSchedule();
    buildCloset();
    refresh();
    var first = current();
    var line = setup.tell ? fill(cfg.phrases.startTold, first) : cfg.phrases.start;
    promptEl.textContent = line;
    if (!isFirst) tell(line);
    else announce(line);
    if (settings.scanning) startScan();
    fit();
  }

  /* ---------- Taps, clicks and keys ---------- */
  function onCardClick(id, e) {
    if (settings.scanning) return; // the switch chooses
    // Touch and mouse are handled on pointerup (so dragging works). A click with
    // detail 0 comes from Enter, Space, VoiceOver or ChromeVox.
    if (e.detail !== 0 && cards[id] && cards[id].lastTap && Date.now() - cards[id].lastTap < 700) return;
    ensureAudio();
    select(id, e.detail === 0);
  }
  childBtn.addEventListener("click", function () {
    if (settings.scanning || finished) return;
    ensureAudio();
    if (selected) { attempt(selected); return; }
    var want = current();
    var line = cap(cfg.child.name) + " is waiting. " + (setup.tell && want ? fill(cfg.phrases.nextTold, want) : "Choose some clothes first.");
    announce(line);
    speak(line);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && selected && !openPanel) { deselect(); promptEl.textContent = ""; }
  });

  /* ---------- Drag and drop ----------
     The clothing lifts off its card, follows the finger at the size it will be
     on the child, then glides into its place. Too early: it floats back. */
  var drag = null;
  var flying = false;
  function spotsOf(item) {
    return item.wear ? [null] : (item.spots && item.spots.length ? item.spots : [{ x: 50, y: 50, w: 40 }]);
  }
  function figRect() { return childFig.getBoundingClientRect(); }
  // Where each piece sits on the child, in page pixels.
  function targetRects(item) {
    var r = figRect();
    return spotsOf(item).map(function (s) {
      if (!s) return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: r.width };
      return { cx: r.left + s.x / 100 * r.width, cy: r.top + s.y / 100 * r.height, w: s.w / 100 * r.width };
    });
  }
  function makeGhost(item) {
    var g = document.createElement("div");
    g.className = "ghost";
    g.setAttribute("aria-hidden", "true");
    var sizes = targetRects(item);
    spotsOf(item).forEach(function (s, i) {
      var img = document.createElement("img");
      img.src = item.wear || item.picture;
      img.alt = "";
      img.draggable = false;
      img.flip = !!(s && s.flip);
      img.upside = !!(s && s.upsideDown);
      img.w = Math.max(72, Math.min(sizes[i].w, window.innerWidth * 0.45));
      img.style.width = img.w + "px";
      g.appendChild(img);
    });
    document.body.appendChild(g);
    return g;
  }
  function imgH(img) {
    return img.naturalWidth ? img.w * img.naturalHeight / img.naturalWidth : img.w;
  }
  // landing: turn it the way it sits on the child (mittens hang upside down).
  function place(img, cx, cy, w, scale, landing) {
    var h = img.naturalWidth ? w * img.naturalHeight / img.naturalWidth : w;
    img.style.width = w + "px";
    img.style.transform = "translate(" + (cx - w / 2) + "px," + (cy - h / 2) + "px)" +
      (scale ? " scale(" + scale + ")" : "") + (img.flip ? " scaleX(-1)" : "") + (landing && img.upside ? " scaleY(-1)" : "");
  }
  // Pieces held under the finger (a pair sits side by side), a little above it
  // so the finger does not hide them.
  function moveGhost(x, y) {
    var imgs = drag.ghost.children, n = imgs.length;
    var total = 0;
    Array.prototype.forEach.call(imgs, function (img) { total += img.w; });
    var gap = 8, left = x - (total + gap * (n - 1)) / 2;
    Array.prototype.forEach.call(imgs, function (img) {
      var h = imgH(img);
      place(img, left + img.w / 2, y - Math.min(h * 0.35, 60), img.w, 1.04);
      left += img.w + gap;
    });
  }
  function glide(ghost, to, done, landing) {
    // to: one {cx, cy, w} per piece. Calm mode: no movement, straight there.
    if (!settings.animation) { done(); return; }
    flying = true;
    Array.prototype.forEach.call(ghost.children, function (img, i) {
      img.style.transition = "transform 380ms cubic-bezier(.3,.7,.3,1), width 380ms cubic-bezier(.3,.7,.3,1), opacity 380ms";
      place(img, to[i].cx, to[i].cy, to[i].w, 0, landing);
    });
    var ended = false;
    var end = function () { if (ended) return; ended = true; flying = false; done(); };
    setTimeout(end, 420);
  }
  function cardHome(id, n) {
    var r = cards[id].querySelector(".card-pic").getBoundingClientRect();
    var out = [], w = Math.min(r.width / n, r.height) * 0.9;
    for (var i = 0; i < n; i++) out.push({ cx: r.left + r.width * (i + 0.5) / n, cy: r.top + r.height / 2, w: w });
    return out;
  }

  function onCardPointerDown(id, e) {
    if (settings.scanning || finished || isOn(id) || drag || flying) return;
    if (e.button !== undefined && e.button !== 0) return;
    ensureAudio();
    var el = cards[id];
    drag = { id: id, el: el, pid: e.pointerId, x0: e.clientX, y0: e.clientY, moving: false, ghost: null };
    try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    el.addEventListener("pointermove", onDragMove);
    el.addEventListener("pointerup", onDragEnd);
    el.addEventListener("pointercancel", onDragCancel);
  }
  function overChild(x, y) {
    var r = childArea.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }
  function onDragMove(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    var dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    if (!drag.moving) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      drag.moving = true;
      if (selected && selected !== drag.id) deselect();
      drag.ghost = makeGhost(byId[drag.id]);
      drag.el.classList.add("is-lifted");
      playSound("pick");
    }
    e.preventDefault();
    moveGhost(e.clientX, e.clientY);
    childBtn.classList.toggle("is-over", overChild(e.clientX, e.clientY));
  }
  function endDrag() {
    var d = drag;
    drag = null;
    d.el.removeEventListener("pointermove", onDragMove);
    d.el.removeEventListener("pointerup", onDragEnd);
    d.el.removeEventListener("pointercancel", onDragCancel);
    childBtn.classList.remove("is-over");
    return d;
  }
  function floatBack(d) {
    if (!d.ghost) { d.el.classList.remove("is-lifted"); return; }
    glide(d.ghost, cardHome(d.id, d.ghost.children.length), function () {
      d.ghost.remove();
      d.el.classList.remove("is-lifted");
    });
  }
  function onDragEnd(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    var d = endDrag();
    d.el.lastTap = Date.now();
    if (!d.moving) { select(d.id, false); return; }
    var item = byId[d.id];
    if (!overChild(e.clientX, e.clientY)) {
      floatBack(d);
      if (selected === d.id) deselect();
      announce(cap(item.name) + " went back.");
      return;
    }
    var want = current();
    if (want && want.id === d.id) {
      // Right one: glide into place, then it stays on the child.
      glide(d.ghost, targetRects(item), function () {
        attempt(d.id, true);
        d.ghost.remove();
        d.el.classList.remove("is-lifted");
      }, true);
    } else {
      attempt(d.id);
      floatBack(d);
    }
  }
  function onDragCancel(e) {
    if (!drag || (e.pointerId !== undefined && e.pointerId !== drag.pid)) return;
    floatBack(endDrag());
  }

  /* ---------- Switch scanning ---------- */
  var scan = { timer: null, idx: 0 };
  function scanItems() {
    return Array.prototype.filter.call(closet.children, function (c) { return !isOn(c.dataset.id); });
  }
  function paintScan() {
    Array.prototype.forEach.call(closet.children, function (c) { c.classList.remove("scan-on"); });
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
  // After a choice, start again from the first clothes (fromStart) or stay put.
  function restartScan(fromStart) {
    if (fromStart) scan.idx = 0;
    paintScan();
    restartScanTimer();
  }
  function startScan() {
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
    Array.prototype.forEach.call(closet.children, function (c) { c.classList.remove("scan-on"); });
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
    if (finished) { hidePanel(); newGame(false); return; }
    var items = scanItems();
    var c = items[Math.min(scan.idx, items.length - 1)];
    if (c) attempt(c.dataset.id);
  }
  document.addEventListener("keydown", function (e) {
    if (!settings.scanning) return;
    if (openPanel && openPanel.id !== "panel-done") return;
    if (e.key !== " " && e.key !== "Enter" && e.key !== "Spacebar") return;
    if (e.target.closest && e.target.closest(".actions, .fs-exit")) return; // toolbar buttons still work
    e.preventDefault();
    if (!e.repeat) scanSelect();
  });
  stage.addEventListener("pointerdown", function (e) {
    if (!settings.scanning || openPanel) return;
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
  $("btn-again").addEventListener("click", function () { hidePanel(true); newGame(false); closetFocus(); });
  function closetFocus() {
    if (settings.scanning) return;
    var first = closet.querySelector(".card");
    if (first) first.focus();
  }

  /* ---------- Teacher setup ---------- */
  var setupBefore = "";
  function renderOrderList() {
    var list = $("order-list");
    list.innerHTML = "";
    var off = cfg.clothes.map(function (c) { return c.id; }).filter(function (id) { return setup.order.indexOf(id) < 0; });
    var all = setup.order.concat(off);
    all.forEach(function (id) {
      var item = byId[id];
      var on = setup.order.indexOf(id) >= 0;
      var pos = setup.order.indexOf(id);
      var li = document.createElement("li");
      li.className = "order-item" + (on ? "" : " is-off");
      var name = cap(item.name);
      li.innerHTML =
        '<span class="order-num" aria-hidden="true">' + (on ? pos + 1 : "") + "</span>" +
        picHtml(item, "order-pic") +
        '<span class="order-name">' + esc(name) + (on ? '<span class="sr-only">, step ' + (pos + 1) + "</span>" : '<span class="sr-only">, left out</span>') + "</span>" +
        '<button type="button" class="btn btn-small" data-move="-1" aria-label="Move ' + esc(item.name) + ' earlier"' + (on && pos > 0 ? "" : " disabled") + '>▲</button>' +
        '<button type="button" class="btn btn-small" data-move="1" aria-label="Move ' + esc(item.name) + ' later"' + (on && pos < setup.order.length - 1 ? "" : " disabled") + '>▼</button>' +
        '<label class="toggle"><input type="checkbox" data-use' + (on ? " checked" : "") + '><span class="toggle-track" aria-hidden="true"></span><span class="toggle-text">Use<span class="sr-only"> ' + esc(item.name) + "</span></span></label>";
      li.querySelectorAll("[data-move]").forEach(function (b) {
        b.addEventListener("click", function () {
          var d = Number(b.dataset.move), i = setup.order.indexOf(id), j = i + d;
          if (i < 0 || j < 0 || j >= setup.order.length) return;
          setup.order.splice(i, 1);
          setup.order.splice(j, 0, id);
          setupChanged();
          renderOrderList();
          // Keep focus on the same arrow after the list redraws.
          var again = $("order-list").querySelectorAll(".order-item")[j].querySelector('[data-move="' + d + '"]');
          if (again.disabled) again = $("order-list").querySelectorAll(".order-item")[j].querySelector('[data-move="' + -d + '"]');
          again.focus();
          announce(cap(item.name) + " is now step " + (j + 1) + ".");
        });
      });
      var use = li.querySelector("[data-use]");
      use.addEventListener("change", function () {
        if (use.checked) setup.order.push(id);
        else {
          if (setup.order.length <= 2) { use.checked = true; announce("Keep at least two pieces of clothing."); return; }
          setup.order.splice(setup.order.indexOf(id), 1);
        }
        setupChanged();
        renderOrderList();
        var again = null;
        $("order-list").querySelectorAll(".order-item").forEach(function (row) {
          if (row.querySelector(".order-name").textContent.indexOf(name) === 0) again = row.querySelector("[data-use]");
        });
        if (again) again.focus();
      });
      list.appendChild(li);
    });
  }
  function shareUrl() {
    var u = location.origin + location.pathname;
    var p = "?order=" + setup.order.join(",") +
      "&mix=" + (setup.mix ? 1 : 0) +
      "&schedule=" + setup.schedule +
      "&tell=" + (setup.tell ? 1 : 0) +
      "&hint=" + (setup.hint ? 1 : 0) +
      "&place=" + setup.place +
      ($("set-lock").checked ? "&lock=1" : "");
    return u + p;
  }
  function setupChanged() {
    saveSetup();
    $("share-link").value = shareUrl();
    $("copied").textContent = "";
  }
  function bindSetup() {
    var place = $("set-place"), mix = $("set-mix"), sched = $("set-schedule"), tellBox = $("set-tell"), hint = $("set-hint");
    function show() {
      place.value = setup.place;
      mix.value = setup.mix ? "1" : "0";
      sched.value = setup.schedule;
      tellBox.checked = setup.tell;
      hint.checked = setup.hint;
      renderOrderList();
      $("share-link").value = shareUrl();
    }
    place.addEventListener("change", function () { setup.place = place.value; setupChanged(); });
    mix.addEventListener("change", function () { setup.mix = mix.value === "1"; setupChanged(); });
    sched.addEventListener("change", function () { setup.schedule = sched.value; setupChanged(); });
    tellBox.addEventListener("change", function () { setup.tell = tellBox.checked; setupChanged(); });
    hint.addEventListener("change", function () { setup.hint = hint.checked; setupChanged(); });
    $("set-lock").addEventListener("change", function () { $("share-link").value = shareUrl(); });
    $("btn-order-reset").addEventListener("click", function () {
      setup.order = cleanSetup(cfg.startSetup).order;
      setupChanged();
      renderOrderList();
      announce("Back to the usual order.");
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
    if (JSON.stringify(setup) !== setupBefore) newGame(false);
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
    sounds.addEventListener("change", function () { settings.sounds = sounds.checked; saveSettings(); playSound("on"); });
    vol.addEventListener("input", function () {
      settings.volume = Number(vol.value);
      vol.setAttribute("aria-valuetext", vol.value + " percent");
      saveSettings();
    });
    vol.addEventListener("change", function () { playSound("on"); });
    anim.addEventListener("change", function () { settings.animation = anim.checked; saveSettings(); applySettings(); if (finished) letItSnow(true); });
    hc.addEventListener("change", function () { settings.highContrast = hc.checked; saveSettings(); applySettings(); });
    scanBox.addEventListener("change", function () {
      settings.scanning = scanBox.checked; saveSettings();
      if (settings.scanning) { deselect(); startScan(); clearInterval(scan.timer); } else { stopScan(); }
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
      closetFocus();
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
  var childRatio = 0.45; // width / height, updated when the picture loads
  function fit() {
    // In full screen, keep the exit button off the steps.
    var exitBtn = $("btn-exit-fs");
    stage.style.paddingTop = "";
    if (!exitBtn.hidden) {
      var sr = scheduleEl.getBoundingClientRect(), br = exitBtn.getBoundingClientRect();
      var hitsSteps = setup.schedule !== "hidden" && sr.right > br.left - 8;
      var hitsPrompt = setup.schedule === "hidden" && promptEl.getBoundingClientRect().right > br.left - 8;
      if (hitsSteps || hitsPrompt) stage.style.paddingTop = (br.height + 10) + "px";
    }
    var w = stage.clientWidth, h = stage.clientHeight;
    var narrow = w < h * 0.9;
    if (narrow !== root.classList.contains("narrow")) {
      root.classList.toggle("narrow", narrow);
      layoutCloset();
    }
    // The child: as big as fits, with room around for the hat and mittens.
    var aw = childArea.clientWidth, ah = childArea.clientHeight;
    var fh = ah * 0.8, fw = fh * childRatio;
    if (fw > aw * 0.66) { fw = aw * 0.66; fh = fw / childRatio; }
    childFig.style.setProperty("--fig-w", Math.max(20, fw) + "px");
    childFig.style.setProperty("--fig-h", Math.max(40, fh) + "px");
    childFig.style.marginTop = (fh * 0.12) + "px"; // the hat sits above the head
  }

  /* ---------- Start ---------- */
  document.title = cfg.title;
  $("game-title").textContent = cfg.title;
  childImg.src = cfg.child.src;
  childImg.addEventListener("load", function () {
    if (childImg.naturalWidth && childImg.naturalHeight) childRatio = childImg.naturalWidth / childImg.naturalHeight;
    fit();
  });
  if (cfg.background) childArea.style.backgroundImage = 'url("' + cfg.background.replace(/"/g, "%22") + '")';
  cfg.clothes.forEach(function (c) { var i = new Image(); i.src = c.wear || c.picture; });
  if (locked) $("btn-setup").hidden = true;

  applySettings();
  bindSettings();
  bindSetup();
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
  if (window.ResizeObserver) new ResizeObserver(fit).observe(stage);
  window.addEventListener("resize", fit);
  window.addEventListener("orientationchange", function () { setTimeout(fit, 200); });
})();
