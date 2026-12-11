/*
 * Winter Dressing 3D - the social story (made from the 2D Winter Dressing game.js).
 * The child and clothes are drawn in 3D by js/child3d.js (window.Dress3D).
 * Change names, words and the starting order in js/config.js.
 *
 * One tap or one switch press per step:
 *   - Tap the clothes (VoiceOver, ChromeVox and keyboard: Enter or Space) and they go on.
 *   - Switch scanning (Settings): the clothes light up one at a time; a switch
 *     press puts the lit-up clothes on.
 * Clothes chosen too early do not go on: the game kindly says what goes on first.
 * The child's look (skin, hair, standing, walker or wheelchair, AFOs) is in the Child panel.
 */
function startGame() {
  "use strict";

  /* ---------- Config ---------- */
  var userCfg = window.GAME_CONFIG || {};
  var cfg = {
    title: userCfg.title || "Winter Dressing",
    child: Object.assign({ src: "images/child.png", name: "the child" }, userCfg.child || {}),
    background: userCfg.background === undefined ? "" : userCfg.background,
    clothes: (userCfg.clothes || []).filter(function (c) { return c && c.id; }),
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
      order: [], mix: true, schedule: "pictures", tell: false, hint: true, place: "auto"
    }, userCfg.startSetup || {}),
    startLook: Object.assign({ skin: "s2", hair: "short", hairColor: "dark", body: "stand", afo: "step" }, userCfg.startLook || {}),
    defaults: Object.assign({
      voice: true, volume: 90, sounds: true, animation: true, highContrast: false,
      scanning: false, scanSeconds: 2
    }, userCfg.defaults || {})
  };
  var byId = {};
  cfg.clothes.forEach(function (c) { byId[c.id] = c; });
  if (!cfg.startSetup.order.length) cfg.startSetup.order = cfg.clothes.map(function (c) { return c.id; });

  /* ---------- Settings (remembered on this device) ---------- */
  var STORE_KEY = "winter-dressing-3d.settings";
  var SETUP_KEY = "winter-dressing-3d.setup";
  var LOOK_KEY = "winter-dressing-3d.look";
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
    var order = (s.order || []).filter(function (id, i, a) { return byId[id] && id !== "afos" && a.indexOf(id) === i; });
    if (order.length < 1) order = cfg.clothes.map(function (c) { return c.id; }).filter(function (id) { return id !== "afos"; });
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

  /* ---------- The child's look: config, then saved, then a link ---------- */
  var BODIES = ["stand", "walker", "chair"], AFOS = ["none", "on", "step"], HAIRS = ["short", "curly", "long", "puffs", "bun"];
  function cleanLook(l) {
    var D3 = window.Dress3D;
    var skinIds = D3.skins.map(function (x) { return x.id; }), hairCs = D3.hairColors.map(function (x) { return x.id; });
    var d = cfg.startLook;
    return {
      skin: skinIds.indexOf(l.skin) >= 0 ? l.skin : d.skin,
      hair: HAIRS.indexOf(l.hair) >= 0 ? l.hair : d.hair,
      hairColor: hairCs.indexOf(l.hairColor) >= 0 ? l.hairColor : d.hairColor,
      body: BODIES.indexOf(l.body) >= 0 ? l.body : d.body,
      afo: AFOS.indexOf(l.afo) >= 0 ? l.afo : d.afo
    };
  }
  var look = cleanLook(cfg.startLook);
  var lookFromLink = false;
  try {
    var savedLook = JSON.parse(localStorage.getItem(LOOK_KEY) || "null");
    if (savedLook && typeof savedLook === "object") look = cleanLook(Object.assign({}, look, savedLook));
  } catch (e) { /* ignore */ }
  try {
    var ql = new URLSearchParams(location.search);
    if (ql.has("body") || ql.has("skin") || ql.has("afo")) {
      lookFromLink = true;
      look = cleanLook({
        skin: ql.get("skin") || look.skin, hair: ql.get("hair") || look.hair,
        hairColor: ql.get("hairc") || look.hairColor, body: ql.get("body") || look.body, afo: ql.get("afo") || look.afo
      });
    }
  } catch (e) { /* ignore */ }
  function saveLook() {
    if (lookFromLink) return;
    try { localStorage.setItem(LOOK_KEY, JSON.stringify(look)); } catch (e) { /* ignore */ }
  }
  // AFOs as a step go on just before the boots (or first, if there are no boots).
  function dressingOrder() {
    var o = setup.order.filter(function (id) { return id !== "afos"; });
    if (look.afo === "step") {
      var at = o.indexOf("boots");
      o.splice(at < 0 ? 0 : at, 0, "afos");
    }
    return o;
  }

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
  var childArea = $("child-area");
  var D = window.Dress3D;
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

  // The pictures are made from the 3D clothes when the page opens.
  function picHtml(item, cls) {
    var src = D.thumbs[item.id] || "";
    return '<span class="' + cls + '"><img src="' + src + '" alt="" draggable="false"></span>';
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

  function describeLook() {
    var how = look.body === "chair" ? "sitting in a wheelchair" : look.body === "walker" ? "standing with a walker" : "standing";
    return how + (look.afo === "on" ? ", wearing AFOs" : "");
  }
  function updateChild() {
    var wearing = order.slice(0, step).map(function (id) { return byId[id]; });
    var label = "A toy child " + describeLook() + ". " + (wearing.length ? "Wearing " + listNames(wearing) + "." : "Not dressed for the snow yet.");
    $("view-wrap").setAttribute("aria-label", label);
  }

  function refresh() { updateCards(); updateSchedule(); updateChild(); }

  /* ---------- Putting clothes on the child ---------- */
  function deselect() { selected = null; refresh(); }

  function attempt(id) {
    if (finished || isOn(id)) return;
    var want = current();
    var item = byId[id];
    selected = null;
    if (want && id === want.id) {
      hintId = null;
      step += 1;
      if (D.isTurned()) { D.turn(); updateTurnButton(); } // face the front to watch it go on
      D.put(id);
      D.happy();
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
    playSound("finish");
    tell(cfg.phrases.finish, cfg.phrases.finish);
    $("done-desc").textContent = cfg.phrases.finish;
    root.classList.add("is-finished");
    stopScanTimer();
    setTimeout(function () {
      if (!finished) return;
      D.celebrate();
      updateTurnButton();
    }, settings.animation ? 900 : 500);
    setTimeout(function () {
      if (!finished) return;
      showPanel("panel-done", null);
    }, settings.animation ? 5200 : 2600);
  }

  function newGame(isFirst) {
    order = dressingOrder();
    step = 0;
    selected = null;
    hintId = null;
    finished = false;
    root.classList.remove("is-finished");
    D.setLook(look);
    D.reset([]);
    updateTurnButton();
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
    ensureAudio();
    attempt(id);
  }
  // Tapping the child: a giggle and a wiggle (just for fun).
  $("view").addEventListener("click", function () {
    if (settings.scanning || finished) return;
    D.happy();
  });

  /* ---------- Turn around ---------- */
  function updateTurnButton() {
    var back = D.isTurned();
    $("turn-label").textContent = back ? "Turn to the front" : "Turn around";
    $("btn-turn").setAttribute("aria-pressed", back ? "true" : "false");
  }
  $("btn-turn").addEventListener("click", function (e) {
    ensureAudio();
    var back = D.turn();
    updateTurnButton();
    announce(back ? "Showing the back." : "Showing the front.");
    if (settings.scanning && e.detail > 0 && e.currentTarget.blur) e.currentTarget.blur();
  });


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
    if (e.target.closest && e.target.closest("#btn-turn")) return; // Turn around still works by touch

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
    if (was === "panel-child") applyLookChanges();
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
    // AFOs are not in this list: the Child panel chooses them (none, already on, or a step before the boots).
    var off = cfg.clothes.map(function (c) { return c.id; }).filter(function (id) { return id !== "afos" && setup.order.indexOf(id) < 0; });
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
      "&skin=" + look.skin + "&hair=" + look.hair + "&hairc=" + look.hairColor +
      "&body=" + look.body + "&afo=" + look.afo +
      ($("set-lock").checked ? "&lock=1" : "");
    return u + p;
  }
  function setupChanged() {
    saveSetup();
    $("share-link").value = shareUrl();
    $("copied").textContent = "";
  }
  function bindSetup() {
    var mix = $("set-mix"), sched = $("set-schedule"), tellBox = $("set-tell"), hint = $("set-hint");
    function show() {

      mix.value = setup.mix ? "1" : "0";
      sched.value = setup.schedule;
      tellBox.checked = setup.tell;
      hint.checked = setup.hint;
      renderOrderList();
      $("share-link").value = shareUrl();
    }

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
    D.setCalm(!settings.animation);
    D.setContrast(!!settings.highContrast);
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
    anim.checked = !settings.animation; // the box is "Calm motion"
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
    anim.addEventListener("change", function () { settings.animation = !anim.checked; saveSettings(); applySettings(); });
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
    // The 3D view fits itself to its box (child3d.js).
  }

  /* ---------- The Child panel: skin, hair, how the child gets around, AFOs ---------- */
  var lookBefore = "";
  function swatches(boxId, list, key) {
    var box = $(boxId);
    box.innerHTML = "";
    list.forEach(function (x, i) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "swatch";
      b.style.background = x.color;
      b.setAttribute("aria-label", x.label || ("Choice " + (i + 1)));
      b.addEventListener("click", function () { look[key] = x.id; lookChanged(); });
      b.dataset.id = x.id;
      box.appendChild(b);
    });
  }
  function choiceGroup(boxId, key) {
    $(boxId).querySelectorAll("button[data-id]").forEach(function (b) {
      b.addEventListener("click", function () { look[key] = b.dataset.id; lookChanged(); });
    });
  }
  function showLook() {
    [["skin-choices", "skin"], ["hair-color-choices", "hairColor"], ["hair-choices", "hair"], ["body-choices", "body"], ["afo-choices", "afo"]].forEach(function (pair) {
      $(pair[0]).querySelectorAll("button[data-id]").forEach(function (b) {
        b.setAttribute("aria-pressed", b.dataset.id === look[pair[1]] ? "true" : "false");
      });
    });
  }
  function lookChanged() {
    saveLook();
    D.setLook(look);
    showLook();
    updateChild();
    if (setupShown()) $("share-link").value = shareUrl();
  }
  function setupShown() { return !!$("share-link"); }
  function bindLook() {
    var SKIN_NAMES = ["Very light", "Light", "Medium", "Tan", "Brown", "Dark brown"];
    var HAIR_NAMES = { black: "Black", dark: "Dark brown", brown: "Brown", blond: "Blond", red: "Red" };
    swatches("skin-choices", D.skins.map(function (x, i) { return { id: x.id, color: x.color, label: SKIN_NAMES[i] + " skin" }; }), "skin");
    swatches("hair-color-choices", D.hairColors.map(function (x) { return { id: x.id, color: x.color, label: HAIR_NAMES[x.id] + " hair" }; }), "hairColor");
    choiceGroup("hair-choices", "hair");
    choiceGroup("body-choices", "body");
    choiceGroup("afo-choices", "afo");
    $("btn-child").addEventListener("click", function (e) {
      lookBefore = JSON.stringify(look);
      showLook();
      // The child stays in view while choosing: the panel sits beside it, or below it on a tall screen.
      var pnl = $("panel-child").querySelector(".panel");
      pnl.style.maxHeight = "";
      if (root.classList.contains("narrow")) {
        var below = window.innerHeight - childArea.getBoundingClientRect().bottom - 12;
        pnl.style.maxHeight = Math.max(260, below) + "px";
      }
      showPanel("panel-child", e.currentTarget);

    });
  }
  // The look changes at once. If the AFO step was added or taken away, start over.
  function applyLookChanges() {
    var before = lookBefore ? JSON.parse(lookBefore) : look;
    if (before.afo !== look.afo && (before.afo === "step" || look.afo === "step")) { newGame(false); return; }
    if (before.afo !== look.afo || before.body !== look.body) {
      D.reset(order.slice(0, step));
      if (finished) newGame(false);
    }
  }

  /* ---------- Start ---------- */
  document.title = cfg.title;
  $("game-title").textContent = cfg.title;
  if (locked) { $("btn-setup").hidden = true; $("btn-child").hidden = true; }

  applySettings();
  bindSettings();
  bindSetup();
  bindLook();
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
  $("loading").hidden = true;
}

// The 3D scene (js/child3d.js, a module) is made first; then the game starts.
if (window.Dress3D && window.Dress3D.thumbs) startGame();
else window.addEventListener("dress3d-ready", startGame, { once: true });
