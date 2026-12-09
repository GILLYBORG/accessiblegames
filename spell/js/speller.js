/* Free Speech: a spelling board for switch, blink, sound and touch users.
   Smart letter order: the board starts with the usual high-frequency alphabet
   (E T A O I N S H R D L U C M F W Y P V B G K J Q X Z). After each letter it moves the letters
   that most often come next (after what is already spelled) to the top, so a switch user reaches
   them in fewer steps. After T H, E comes first. Space comes up when the word is likely finished.
   The letter statistics are in js/letter-model.js (made from public domain books, see tools/).

   Privacy: everything runs in this page. What is spelled stays in memory only (never saved),
   and the voice uses only voices on the device (no online voices), so nothing is sent anywhere. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var root = document.documentElement;
  var MODEL = window.LETTER_MODEL || {};
  var FREQ = "ETAOINSHRDLUCMFWYPVBGKJQXZ".split("");
  var ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
  var SPACE = "_";

  /* ---------- Settings (the teacher's choices, kept on this device; the message is never kept) ---------- */
  var SKEY = "ag-spell-settings";
  var DEFAULTS = {
    order: "smart", first: "usual", cols: 6, words: 3, pics: true, speakEvery: false,
    scanning: false, style: "rows", speed: 2, loops: 2,
    sayLit: true, sayPick: true, sayWord: true, rate: 0.85,
    letterCase: "upper", fsTipSeen: false
  };
  /* Student profiles: named sets of Teacher settings, kept on this device (localStorage).
     Only settings are kept: never the message, pictures or recordings. A profile can also go
     to another device as a file (Save as a file / Open a file) or as a link (?profile=...). */
  var PKEY = "ag-spell-profiles";
  var NOT_IN_PROFILE = { fsTipSeen: 1 };
  var profiles = null;
  try { profiles = JSON.parse(localStorage.getItem(PKEY) || "null"); } catch (e) { profiles = null; }
  if (!profiles || !profiles.list || !profiles.list.default) {
    var old = {};
    try { old = JSON.parse(localStorage.getItem(SKEY) || "{}") || {}; } catch (e) { old = {}; }
    profiles = { current: "default", list: { default: { name: "Everyone", s: old } } };
  }
  if (!profiles.list[profiles.current]) profiles.current = "default";
  function storeProfiles() { try { localStorage.setItem(PKEY, JSON.stringify(profiles)); } catch (e) { /* private mode */ } }
  function cleanSettings(s) {
    var out = {};
    Object.keys(DEFAULTS).forEach(function (k) { if (s && k in s && !NOT_IN_PROFILE[k] && typeof s[k] === typeof DEFAULTS[k]) out[k] = s[k]; });
    return out;
  }
  var params = new URLSearchParams(location.search);
  // A shared link (?profile=...) is used for this visit; Save on this device keeps it.
  var linkProf = null;
  if (params.get("profile")) {
    try {
      var raw = params.get("profile").replace(/-/g, "+").replace(/_/g, "/");
      var obj = JSON.parse(decodeURIComponent(escape(atob(raw))));
      if (obj && obj.s) linkProf = { name: String(obj.n || "Shared profile").slice(0, 40), s: cleanSettings(obj.s) };
    } catch (e) { linkProf = null; }
  }
  var saved = linkProf ? Object.assign({}, linkProf.s) : profiles.list[profiles.current].s;
  var settings = Object.assign({}, DEFAULTS, saved);
  function setSetting(key, value) {
    settings[key] = value; saved[key] = value;
    if (!linkProf) storeProfiles();
  }
  // Link options are for this visit only (not saved).
  function linkPick(name, key, allowed) { var v = params.get(name); if (v !== null && allowed.indexOf(v) >= 0) settings[key] = v; }
  function linkNum(name, key, lo, hi) { var v = Number(params.get(name)); if (params.get(name) !== null && v >= lo && v <= hi) settings[key] = v; }
  function linkBool(name, key) { var v = params.get(name); if (v !== null) settings[key] = v === "1" || v === "on" || v === "true"; }
  linkPick("order", "order", ["smart", "freq", "abc"]);
  linkPick("first", "first", ["usual", "smart"]);
  linkPick("style", "style", ["rows", "one"]);
  linkPick("case", "letterCase", ["upper", "lower"]);
  linkNum("cols", "cols", 3, 9);
  linkNum("words", "words", 0, 4);
  linkNum("speed", "speed", 0.5, 10);
  linkNum("loops", "loops", 1, 5);
  linkBool("scan", "scanning");
  linkBool("pics", "pics");
  linkBool("speakrow", "speakEvery");
  linkBool("saylit", "sayLit");
  linkBool("saypick", "sayPick");
  linkBool("sayword", "sayWord");
  // The face or sound switch presses Space, so it needs scanning (for this visit only).
  var faceScan = !!(window.FaceSwitch && FaceSwitch.active());
  if (faceScan) settings.scanning = true;

  /* ---------- The message (memory only) ---------- */
  var text = "";
  var cleared = "";          // what Clear took away, so Delete can bring it back once
  function currentWord() { var m = /[a-z]*$/.exec(text); return m ? m[0] : ""; }

  /* ---------- Smart letter order ---------- */
  function parse(s) {
    var out = {}, re = /([a-z_])(\d+)/g, m;
    while ((m = re.exec(s || ""))) out[m[1].toUpperCase()] = Number(m[2]) / 1000;
    return out;
  }
  var cache = {};
  function probs(ctx) { if (!(ctx in cache)) cache[ctx] = MODEL[ctx] ? parse(MODEL[ctx]) : null; return cache[ctx]; }
  // Letters (and Space) in the order to show them, most likely first.
  function letterOrder() {
    var word = currentWord();
    if (settings.order === "abc") return ABC.concat(word ? [SPACE] : []);
    if (settings.order === "freq" || (!word && settings.first === "usual")) return FREQ.concat(word ? [SPACE] : []);
    // Look at the end of the word (up to 3 letters, ^ = start of the word). The longest match
    // that has data decides; shorter ones only rank, after it, the letters it never saw.
    var ctx = "^" + word, score = {}, level = 1;
    for (var k = 3; k >= 1; k--) {
      if (ctx.length < k) continue;
      var p = probs(ctx.slice(-k));
      if (!p) continue;
      for (var ch in p) if (!(ch in score)) score[ch] = level * (1 + p[ch]);
      level /= 10;
    }
    var list = FREQ.slice();
    if (word) list.push(SPACE);
    list.forEach(function (ch, i) { score[ch] = (score[ch] || 0) + (40 - i) * 1e-6; }); // ties: the usual order
    return list.sort(function (a, b) { return score[b] - score[a]; });
  }

  /* ---------- Word guesses: common words that start with what is spelled so far ---------- */
  var WORDS = String(window.WORD_LIST || "").split(" ").filter(Boolean).map(function (w) { return { shown: w, plain: w.replace(/'/g, "") }; });
  function wordGuesses() {
    var word = currentWord(), n = Number(settings.words) || 0, out = [];
    if (!word || !n) return out;
    for (var i = 0; i < WORDS.length && out.length < n; i++) if (WORDS[i].plain.indexOf(word) === 0) out.push(WORDS[i].shown);
    return out;
  }

  /* ---------- Voice (device voices only, so nothing is sent anywhere) ---------- */
  var synth = window.speechSynthesis || null, voice = null, speechUnlocked = false, lastUtter = null;
  var GOOD_NAMES = /\b(ava|samantha|allison|susan|zoe|evan|nathan|noelle|joelle|nicky|tom|serena|karen|daniel|kate|moira|tessa|aria|jenny|guy|michelle)\b/i;
  var NOVELTY = /^(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|jester|organ|pipe organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|ralph|kathy|grandma|grandpa|eddy|flo|reed|rocko|sandy|shelley)\b/i;
  function pickVoice() {
    if (!synth || !synth.getVoices) return;
    var best = null, bestScore = -1;
    (synth.getVoices() || []).forEach(function (v) {
      var lang = (v.lang || "").replace("_", "-").toLowerCase();
      if (lang.indexOf("en") !== 0 || v.localService === false || NOVELTY.test(v.name || "")) return;
      var s = 0;
      if (/premium|enhanced|neural|natural/i.test(v.name)) s += 60;
      if (GOOD_NAMES.test(v.name)) s += 40;
      if (/eloquence|espeak|compact/i.test(v.name)) s -= 30;
      if (lang === "en-ca" || lang === "en-us") s += 10;
      if (v.default) s += 3;
      if (s > bestScore) { bestScore = s; best = v; }
    });
    voice = best;
  }
  if (synth) { pickVoice(); if ("onvoiceschanged" in synth) synth.addEventListener("voiceschanged", pickVoice); }
  function unlockSpeech() {
    if (!synth || speechUnlocked) return;
    speechUnlocked = true;
    try { var u = new SpeechSynthesisUtterance(" "); u.volume = 0; synth.speak(u); } catch (e) { /* ignore */ }
  }
  ["touchend", "click", "keydown"].forEach(function (t) { document.addEventListener(t, unlockSpeech, true); });
  function say(words, keep) {
    if (!synth || !words) return;
    try {
      if (!keep) synth.cancel();
      var u = new SpeechSynthesisUtterance(words);
      if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = "en-CA";
      u.rate = Number(settings.rate) || 0.85;
      lastUtter = u; // Safari drops utterances that nothing holds on to
      synth.speak(u);
    } catch (e) { /* ignore */ }
  }
  // What the voice says for a letter. A lone "a" is said "uh" and "ay" can be said "eye", so A is "eh" (said "ay"); Z is "zed" (Canadian).
  // Lower case on purpose: iPad voices say "capital B" for "B".
  function spoken(ch) { return ch === SPACE ? "space" : ch === "A" ? "eh" : ch === "Z" ? "zed" : ch.toLowerCase(); }
  function announce(t) { var el = $("live"); el.textContent = ""; setTimeout(function () { el.textContent = t; }, 50); }

  /* ---------- Drawing ---------- */
  var board = $("board"), controls = $("controls"), guessRow = $("guesses");
  var letterKeys = [], rows = [], speakKey = null;
  var SPEAK_HTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 9.5h4l5-4.5v14l-5-4.5H4z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg><span>Speak</span>';
  function shown(ch) { return settings.letterCase === "lower" ? ch.toLowerCase() : ch; }
  function renderBoard() {
    var order = letterOrder(), cols = Number(settings.cols) || 6;
    board.style.setProperty("--cols", cols * 2);
    board.innerHTML = ""; letterKeys = []; rows = [];
    var row = null;
    order.forEach(function (ch, i) {
      if (i % cols === 0) { row = document.createElement("div"); row.className = "row"; row.setAttribute("role", "presentation"); board.appendChild(row); rows.push(row); }
      var b = document.createElement("button");
      b.type = "button"; b.className = "key" + (i < cols ? " key-top" : "") + (ch === SPACE ? " key-space" : "");
      b.setAttribute("data-ch", ch);
      if (ch === SPACE) { b.innerHTML = '<span>Space<span class="sym" aria-hidden="true"></span></span>'; }
      else { b.textContent = shown(ch); b.setAttribute("aria-label", ch === "Z" ? "Zed" : ch); }
      row.appendChild(b); letterKeys.push(b);
    });
    // Speak: a tall button in the last column, beside all the letter rows.
    speakKey = document.createElement("button");
    speakKey.type = "button"; speakKey.className = "key key-tool key-speak"; speakKey.setAttribute("data-act", "speak");
    speakKey.innerHTML = SPEAK_HTML;
    board.insertBefore(speakKey, board.firstChild);
    // Delete and Clear come straight after the last letter, two letters wide each (as room allows),
    // so they need no row of their own.
    var tools = Array.prototype.slice.call(controls.querySelectorAll(".key"));
    // The grid has two columns per letter, so the two buttons can share an odd number of cells evenly.
    var free = (cols - order.length % cols) % cols, spans;
    if (free >= 4) spans = [4, 4];
    else if (free >= 2) spans = [free, free];
    else spans = [cols, cols];
    tools.forEach(function (k, i) { k.style.gridColumn = "span " + spans[i]; });
    board.appendChild(controls);
    var used = order.length + (free >= 2 ? free : free + cols);
    var rowCount = Math.ceil(used / cols);
    board.style.gridTemplateRows = "repeat(" + rowCount + ", 1fr)";
  }
  function renderMessage() {
    var el = $("message-text"), msg = $("message");
    var t = settings.letterCase === "lower" ? text : text.toUpperCase();
    if (t) el.textContent = t;
    else el.innerHTML = '<span class="hint">Pick letters to spell</span>';
    msg.classList.toggle("long", text.length > 24 && text.length <= 60);
    msg.classList.toggle("longer", text.length > 60);
    msg.scrollTop = msg.scrollHeight;
    $("delete-label").textContent = !text && cleared ? "Undo clear" : "Delete";
  }
  function renderGuesses() {
    var n = Number(settings.words) || 0, list = wordGuesses();
    guessRow.hidden = !n;
    guessRow.style.setProperty("--n", n || 3);
    guessRow.innerHTML = "";
    if (!list.length) { var e = document.createElement("span"); e.className = "empty"; e.setAttribute("aria-hidden", "true"); e.textContent = "Word guesses show here after the first letter."; guessRow.appendChild(e); return; }
    list.forEach(function (w) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "key key-word"; b.setAttribute("data-word", w);
      var sym = settings.pics && (window.WORD_SYMBOLS || {})[w.replace(/'/g, "")];
      if (sym) {
        var img = document.createElement("img");
        img.src = "../stamps/symbols/mulberry/" + sym + ".svg"; img.alt = ""; img.className = "sym-pic";
        img.onerror = function () { this.remove(); };
        b.appendChild(img);
      }
      var label = document.createElement("span");
      label.textContent = settings.letterCase === "lower" ? w : w.toUpperCase();
      b.appendChild(label);
      b.setAttribute("aria-label", w);
      guessRow.appendChild(b);
    });
  }
  function render() { renderGuesses(); renderBoard(); renderMessage(); }

  /* ---------- Spelling ---------- */
  function addLetter(ch) {
    cleared = "";
    if (ch === SPACE) {
      var w = currentWord();
      if (!w) return;
      text += " ";
      if (settings.sayWord) say(w); else if (settings.sayPick) say("space");
    } else {
      text += ch.toLowerCase();
      if (settings.sayPick) say(spoken(ch));
    }
    announce(ch === SPACE ? "space" : spoken(ch));
    render();
  }
  function act(what) {
    if (what === "speak") {
      say(text.trim() || "Nothing to say yet");
    } else if (what === "delete") {
      if (!text && cleared) { text = cleared; cleared = ""; say("Back again"); }
      else if (text) { text = text.slice(0, -1); say("delete"); }
      render();
    } else if (what === "clear") {
      if (text) { cleared = text; text = ""; say("cleared"); }
      render();
    }
  }
  function pickWord(w) {
    cleared = "";
    text = text.slice(0, text.length - currentWord().length) + w + " ";
    say(w);
    announce(w);
    render();
  }
  function pick(el) {
    if (!el) return;
    el.classList.add("picked");
    if (el.hasAttribute("data-word")) pickWord(el.getAttribute("data-word"));
    else if (el.hasAttribute("data-ch")) addLetter(el.getAttribute("data-ch"));
    else act(el.getAttribute("data-act"));
  }
  board.addEventListener("click", function (e) {
    var k = e.target.closest(".key"); if (!k) return;
    if (settings.scanning && e.detail > 0 && !faceTap()) { switchPress(); return; } // a tap with scanning on = switch press
    pick(k); afterPick();
  });
  guessRow.addEventListener("click", function (e) {
    var k = e.target.closest(".key"); if (!k) return;
    if (settings.scanning && e.detail > 0 && !faceTap()) { switchPress(); return; }
    pick(k); afterPick();
  });
  controls.addEventListener("click", function (e) {
    var k = e.target.closest(".key"); if (!k) return;
    if (settings.scanning && e.detail > 0 && !faceTap()) { switchPress(); return; }
    pick(k); afterPick();
  });
  function faceTap() { return !!(window.FaceSwitch && FaceSwitch.active()); } // the face switch lets a tap pick the touched key

  /* ---------- Switch scanning ----------
     Rows: the light goes down the rows (letter rows, then Speak/Delete/Clear). A press opens the row;
     the light goes along it (and on to Speak, at the end of every row); a press picks. After `loops`
     times along the row with no press it goes back to the rows. Speak is also its own stop after the
     letter rows. One: the light goes over every key in turn. After each pick the light starts
     again at the top, where the most likely letters now are. */
  var scan = { phase: "row", row: 0, cell: -1, passes: 0, timer: null, hold: false };
  function guessKeys() { return guessRow.hidden ? [] : Array.prototype.slice.call(guessRow.querySelectorAll(".key")); }
  // Rows to scan. With "Speak after every row" (default), Speak is a stop after each row.
  // Speak is only offered once the message has a whole word (a word followed by Space or a picked guess).
  // Then it comes right after the word guesses (or first, when there are none), and, with
  // "Speak after every row" on, after each letter row too.
  function hasWord() { return /[a-z'] /.test(text); }
  function scanOrder() { // [{g: group, keys: [...]}]
    var out = [], speak = hasWord(), guesses = guessKeys();
    if (guesses.length) out.push({ g: guessRow, keys: guesses.concat(speak ? [speakKey] : []) });
    if (speak) out.push({ g: speakKey, keys: [speakKey] });
    rows.forEach(function (r) {
      var keys = Array.prototype.slice.call(r.querySelectorAll(".key"));
      out.push({ g: r, keys: keys.concat(speak && settings.speakEvery ? [speakKey] : []) });
      if (speak && settings.speakEvery) out.push({ g: speakKey, keys: [speakKey] });
    });
    out.push({ g: controls, keys: Array.prototype.slice.call(controls.querySelectorAll(".key")) });
    return out;
  }
  function groups() { return scanOrder().map(function (o) { return o.g; }); }
  function cellsOf(g) {
    var o = scanOrder(), i = groups().indexOf(g);
    return i < 0 ? [] : o[i].keys;
  }
  function allKeys() {
    var list = [];
    scanOrder().forEach(function (o) { if (o.g !== speakKey || !list.length || list[list.length - 1] !== speakKey) list = list.concat(o.g === speakKey ? [speakKey] : o.keys.filter(function (k) { return k !== speakKey; })); });
    return list;
  }
  function clearLight() {
    Array.prototype.forEach.call(document.querySelectorAll(".is-scan, .row-lit"), function (el) { el.classList.remove("is-scan", "row-lit"); });
  }
  function litItem() {
    if (!settings.scanning || scan.cell < 0 && scan.phase !== "row") return null;
    if (settings.style === "one") return allKeys()[scan.cell] || null;
    if (scan.phase === "row") return groups()[scan.row];
    var o = scanOrder()[scan.row]; return o ? o.keys[scan.cell] : null;
  }
  function sayItem(el) {
    if (!settings.sayLit || !el) return;
    if (el === guessRow) { say(guessKeys().map(function (k) { return k.getAttribute("data-word"); }).join(", ")); return; }
    if (el.classList.contains("row") || el === controls) {
      var names = (el === controls ? cellsOf(el) : el.querySelectorAll(".key").length ? Array.prototype.slice.call(el.querySelectorAll(".key")) : []).map(function (k) { return k.hasAttribute("data-ch") ? spoken(k.getAttribute("data-ch")) : k.textContent.trim(); });
      say(el === controls ? names.join(", ") : names.join(" "));
    } else say(el.hasAttribute("data-ch") ? spoken(el.getAttribute("data-ch")) : el.getAttribute("data-word") || el.textContent.trim());
  }
  function paintScan(speak) {
    clearLight();
    var el = litItem();
    if (!el) return;
    el.classList.add(el.classList.contains("key") ? "is-scan" : "row-lit");
    if (el.scrollIntoView && el.classList.contains("key")) { try { el.scrollIntoView({ block: "nearest" }); } catch (e) { /* ignore */ } }
    if (speak !== false) sayItem(el);
  }
  function scanSeconds() { return Math.max(0.5, (window.FaceSwitch && FaceSwitch.scanSeconds()) || Number(settings.speed) || 2); }
  function stopScan() { clearInterval(scan.timer); scan.timer = null; clearLight(); }
  function restartTimer() { clearInterval(scan.timer); scan.timer = setInterval(tick, scanSeconds() * 1000); }
  function startScan() {
    stopScan();
    root.classList.toggle("is-scanning", !!settings.scanning);
    if (!settings.scanning || openPanel) return;
    scan.phase = settings.style === "one" ? "cell" : "row"; scan.row = 0; scan.cell = settings.style === "one" ? 0 : -1; scan.passes = 0;
    paintScan();
    restartTimer();
  }
  function tick() {
    if (window.FaceSwitch && FaceSwitch.holdsScan()) return; // the face switch moves the light itself
    if (settings.style === "one") {
      scan.cell = (scan.cell + 1) % allKeys().length;
    } else if (scan.phase === "row") {
      scan.row = (scan.row + 1) % groups().length;
    } else {
      var n = cellsOf(groups()[scan.row]).length;
      scan.cell++;
      if (scan.cell >= n) {
        scan.passes++;
        if (scan.passes >= Number(settings.loops || 2)) { scan.phase = "row"; scan.cell = -1; }
        else scan.cell = 0;
      }
    }
    paintScan();
  }
  function switchPress() {
    if (!settings.scanning || openPanel) return;
    if (settings.style !== "one" && scan.phase === "row" && groups()[scan.row] === speakKey) { pick(speakKey); afterPick(); return; }
    if (settings.style !== "one" && scan.phase === "row") {
      scan.phase = "cell"; scan.cell = 0; scan.passes = 0;
      paintScan(); restartTimer();
      return;
    }
    var el = litItem();
    if (!el) return;
    pick(el);
    afterPick();
  }
  var resumeToken = 0;
  function afterPick() {
    if (settings.scanning) {
      // Give the voice a moment before the light moves on; start again at the top row.
      scan.phase = settings.style === "one" ? "cell" : "row"; scan.row = 0; scan.cell = settings.style === "one" ? 0 : -1; scan.passes = 0;
      clearInterval(scan.timer);
      scan.timer = null;
      // Wait until the voice has finished (a whole sentence after Speak), so the light's voice does not cut it off.
      var waited = 0, token = ++resumeToken;
      (function resume() {
        if (token !== resumeToken) return;
        var busy = synth && (synth.speaking || synth.pending);
        if (waited < 450 || (busy && waited < 60000)) { waited += 150; setTimeout(resume, 150); return; }
        if (!scan.timer && settings.scanning && !openPanel) { paintScan(); restartTimer(); }
      })();
      clearLight();
    }
  }
  if (window.FaceSwitch) {
    FaceSwitch.setScanner({
      items: function () {
        if (FaceSwitch.mode() !== "step" || !settings.scanning || openPanel) return [];
        if (settings.style === "one") return allKeys();
        return scan.phase === "row" ? groups() : cellsOf(groups()[scan.row]);
      },
      index: function () { return settings.style === "one" ? scan.cell : scan.phase === "row" ? scan.row : scan.cell; },
      go: function (i) {
        if (settings.style === "one" || scan.phase !== "row") scan.cell = i; else scan.row = i;
        paintScan();
      },
      select: function () { switchPress(); },
      resume: function () { if (settings.scanning && !openPanel) restartTimer(); }
    });
    if (FaceSwitch.setListening) FaceSwitch.setListening(function () { return !openPanel && !!settings.scanning; });
  }

  /* ---------- Keys ---------- */
  document.addEventListener("keydown", function (e) {
    if (openPanel) {
      if (e.key === "Escape") { e.preventDefault(); hidePanel(); }
      else if (e.key === "Tab") trapTab(e);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Escape" && pseudoFs) { toggleFullscreen(); return; }
    var t = e.target, onButton = t && t.closest && t.closest(".bar button, .bar a, .fs-exit");
    if (settings.scanning && (e.key === " " || e.key === "Enter" || e.key === "Spacebar")) {
      if (onButton) return;
      e.preventDefault();
      if (!e.repeat) switchPress();
      return;
    }
    if (onButton) return;
    // A keyboard types straight in (handy for testing, and for students who can use one).
    if (/^[a-zA-Z]$/.test(e.key)) { e.preventDefault(); addLetter(e.key.toUpperCase()); afterPick(); }
    else if (e.key === " ") { e.preventDefault(); addLetter(SPACE); afterPick(); }
    else if (e.key === "Backspace") { e.preventDefault(); act("delete"); afterPick(); }
    else if (e.key === "Enter") { e.preventDefault(); act("speak"); }
  });
  // With scanning on, a tap anywhere on the stage (not on a key) is a switch press too.
  $("stage").addEventListener("click", function (e) {
    if (!settings.scanning || e.target.closest(".key, .speed-strip") || e.detail === 0) return;
    switchPress();
  });

  /* ---------- Panels ---------- */
  var openPanel = null, returnFocus = null;
  function showPanel(id, opener) {
    stopScan();
    openPanel = $(id); returnFocus = opener || document.activeElement;
    openPanel.hidden = false;
    $("app").setAttribute("aria-hidden", "true");
    setTimeout(function () { openPanel.querySelector("h2").focus(); }, 30);
  }
  function hidePanel() {
    if (!openPanel) return;
    openPanel.hidden = true; openPanel = null;
    $("app").removeAttribute("aria-hidden");
    if (returnFocus && returnFocus.focus && !returnFocus.closest("[hidden]")) returnFocus.focus();
    if (settings.scanning && document.activeElement && document.activeElement.blur) document.activeElement.blur();
    render(); startScan();
  }
  function trapTab(e) {
    var f = Array.prototype.filter.call(openPanel.querySelectorAll("button, input, select, a[href], [tabindex='-1'][id$='-title']"),
      function (el) { return !el.disabled && !el.closest("[hidden]"); });
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  document.querySelectorAll(".overlay").forEach(function (ov) {
    ov.addEventListener("click", function (e) { if (e.target.closest("[data-close]") || e.target === ov) hidePanel(); });
  });
  $("btn-settings").addEventListener("click", function (e) { showPanel("panel-settings", e.currentTarget); });

  /* ---------- Settings controls ---------- */
  function sel(id, key) {
    var el = $(id);
    el.value = String(settings[key]);
    if (el.value !== String(settings[key])) { var o = document.createElement("option"); o.value = o.textContent = String(settings[key]); el.appendChild(o); el.value = o.value; }
    el.addEventListener("change", function () { var v = el.value; setSetting(key, /^[\d.]+$/.test(v) ? Number(v) : v); showGroups(); });
  }
  function chk(id, key, after) {
    var el = $(id);
    el.checked = !!settings[key];
    el.addEventListener("change", function () { setSetting(key, el.checked); if (after) after(); });
  }
  function showGroups() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-for]"), function (s) { s.hidden = s.getAttribute("data-for") !== settings.order; });
  }
  sel("set-order", "order"); sel("set-first", "first"); sel("set-cols", "cols"); sel("set-words", "words");
  sel("set-style", "style"); sel("set-speed", "speed"); $("set-speed").addEventListener("change", paintSpeed); sel("set-loops", "loops");
  sel("set-rate", "rate"); sel("set-case", "letterCase");
  chk("set-scanning", "scanning", paintScanButton);
  chk("set-speak-every", "speakEvery");
  chk("set-pics", "pics");
  chk("set-say-lit", "sayLit"); chk("set-say-pick", "sayPick"); chk("set-say-word", "sayWord");
  /* ---------- Scan speed strip (left of the board, for the adult; not a scan stop) ---------- */
  var SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8];
  function paintSpeed() {
    var v = Number(settings.speed) || 2;
    $("speed-value").textContent = (v < 1 ? String(v).replace(/^0/, "") : String(v)) + " s";
    $("speed-strip").hidden = !settings.scanning;
    $("speed-faster").disabled = v <= SPEEDS[0];
    $("speed-slower").disabled = v >= SPEEDS[SPEEDS.length - 1];
    var el = $("set-speed"); if (el) { if (!Array.prototype.some.call(el.options, function (o) { return Number(o.value) === v; })) { var o = document.createElement("option"); o.value = o.textContent = String(v); el.appendChild(o); } el.value = String(v); }
  }
  function stepSpeed(dir, e) {
    var v = Number(settings.speed) || 2, next = v;
    if (dir > 0) { for (var i = SPEEDS.length - 1; i >= 0; i--) if (SPEEDS[i] < v) { next = SPEEDS[i]; break; } }
    else { for (var j = 0; j < SPEEDS.length; j++) if (SPEEDS[j] > v) { next = SPEEDS[j]; break; } }
    setSetting("speed", next); paintSpeed();
    if (settings.scanning && scan.timer) restartTimer();
    if (e && e.currentTarget && e.detail > 0) e.currentTarget.blur(); // keep Space for the switch
  }
  $("speed-faster").addEventListener("click", function (e) { e.stopPropagation(); stepSpeed(1, e); });
  $("speed-slower").addEventListener("click", function (e) { e.stopPropagation(); stepSpeed(-1, e); });

  function paintScanButton() {
    paintSpeed();
    $("btn-scan").setAttribute("aria-pressed", settings.scanning ? "true" : "false");
    $("scan-state").textContent = settings.scanning ? "on" : "off";
    $("set-scanning").checked = !!settings.scanning;
  }
  $("btn-scan").addEventListener("click", function (e) {
    setSetting("scanning", !settings.scanning);
    paintScanButton();
    if (e.detail > 0 || settings.scanning) $("btn-scan").blur(); // so Space is the switch, not this button
    announce(settings.scanning ? "Switch scanning on" : "Switch scanning off");
    startScan();
  });

  /* ---------- Student profiles (Teacher panel) ---------- */
  function newId() { return "p" + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36); }
  function profileName() { return linkProf ? linkProf.name : profiles.list[profiles.current].name; }
  function profileNote(t) { var el = $("prof-note"); el.textContent = t; }
  function fillProfiles() {
    var sel = $("prof-select");
    sel.innerHTML = "";
    Object.keys(profiles.list).forEach(function (id) {
      var o = document.createElement("option"); o.value = id; o.textContent = profiles.list[id].name; sel.appendChild(o);
    });
    sel.value = profiles.current;
    sel.disabled = !!linkProf;
    $("prof-delete").disabled = !!linkProf || profiles.current === "default";
    $("prof-link-box").hidden = !linkProf;
    if (linkProf) $("prof-link-name").textContent = linkProf.name;
  }
  function goTo(id) { profiles.current = id; storeProfiles(); location.href = location.pathname; }
  $("prof-select").addEventListener("change", function () { goTo($("prof-select").value); });
  $("prof-new").addEventListener("click", function () { $("prof-new-box").hidden = false; $("prof-name").value = ""; $("prof-name").focus(); });
  $("prof-new-cancel").addEventListener("click", function () { $("prof-new-box").hidden = true; });
  $("prof-new-save").addEventListener("click", function () {
    var name = $("prof-name").value.trim().slice(0, 40);
    if (!name) { $("prof-name").focus(); return; }
    var id = newId();
    profiles.list[id] = { name: name, s: cleanSettings(settings) }; // starts with the settings in use now
    profiles.current = id; saved = profiles.list[id].s; linkProf = null; storeProfiles();
    $("prof-new-box").hidden = true; fillProfiles();
    profileNote("Saved " + name + " on this device. It uses the settings below.");
  });
  var deleteArmed = false;
  $("prof-delete").addEventListener("click", function () {
    if (profiles.current === "default") return;
    if (!deleteArmed) { deleteArmed = true; $("prof-delete").textContent = "Tap again to delete"; setTimeout(function () { deleteArmed = false; $("prof-delete").textContent = "Delete"; }, 4000); return; }
    delete profiles.list[profiles.current];
    goTo("default");
  });
  $("prof-keep").addEventListener("click", function () {
    var id = newId();
    profiles.list[id] = { name: linkProf.name, s: cleanSettings(settings) };
    profiles.current = id; saved = profiles.list[id].s; linkProf = null; storeProfiles();
    history.replaceState(null, "", location.pathname);
    fillProfiles(); profileNote("Saved " + profiles.list[id].name + " on this device.");
  });
  function packed() { return { app: "free-speech", v: 1, n: profileName(), s: cleanSettings(settings) }; }
  // Save as a file. iPads and phones often ignore a plain download link (and a Home Screen app
  // cannot download at all), so use the Share sheet there (Save to Files, AirDrop, Mail...).
  $("prof-file").addEventListener("click", function () {
    var json = JSON.stringify(packed(), null, 2);
    var name = "free-speech-" + (profileName().replace(/[^a-z0-9]+/gi, "-").toLowerCase() || "profile") + ".json";
    var file = null;
    try { file = new File([json], name, { type: "application/json" }); } catch (e) { file = null; }
    var touch = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) || /Android/.test(navigator.userAgent);
    if (file && touch && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: name }).then(function () {
        profileNote("Shared. On the other device, use Open a file.");
      }, function (err) {
        if (err && err.name === "AbortError") return;
        download(json, name);
      });
      return;
    }
    // Chrome on Windows, Mac and Chromebook: a Save dialog, so it is clear where the file goes.
    if (window.showSaveFilePicker && !touch) {
      window.showSaveFilePicker({ suggestedName: name, types: [{ description: "Free Speech profile", accept: { "application/json": [".json"] } }] })
        .then(function (h) { return h.createWritable(); })
        .then(function (w) { return w.write(json).then(function () { return w.close(); }); })
        .then(function () { profileNote("Saved " + name + ". Open it on another device with Open a file."); },
          function (err) { if (!err || err.name !== "AbortError") download(json, name); });
      return;
    }
    download(json, name);
  });
  function download(json, name) {
    var blob = new Blob([json], { type: "application/octet-stream" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = name; a.rel = "noopener";
    a.style.display = "none";
    document.body.appendChild(a); a.click();
    setTimeout(function () { a.remove(); URL.revokeObjectURL(url); }, 60000);
    profileNote("Saved " + name + " (look in Downloads or Files). Open it on another device with Open a file. If nothing saved, use Copy share link instead.");
  }
  $("prof-open").addEventListener("click", function () { $("prof-input").click(); });
  $("prof-input").addEventListener("change", function () {
    var f = this.files && this.files[0]; this.value = "";
    if (!f) return;
    var r = new FileReader();
    r.onload = function () {
      try {
        var obj = JSON.parse(r.result);
        if (!obj || obj.app !== "free-speech" || !obj.s) throw new Error("not a profile");
        var id = newId();
        profiles.list[id] = { name: String(obj.n || "Profile").slice(0, 40), s: cleanSettings(obj.s) };
        goTo(id);
      } catch (e) { profileNote("That file is not a Free Speech profile."); }
    };
    r.readAsText(f);
  });
  $("prof-share").addEventListener("click", function () {
    var json = JSON.stringify({ n: profileName(), s: cleanSettings(settings) });
    var code = btoa(unescape(encodeURIComponent(json))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    var url = location.origin + location.pathname + "?profile=" + code;
    var box = $("prof-share-url"); box.hidden = false; box.value = url;
    var done = function () { profileNote("Link copied. It holds the settings only, nothing that was spelled."); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, function () { box.select(); profileNote("Copy the link below."); });
    else { box.select(); profileNote("Copy the link below."); }
  });
  fillProfiles();

  /* ---------- Full screen ---------- */
  function isStandalone() {
    return window.navigator.standalone === true ||
      (window.matchMedia && (matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: fullscreen)").matches));
  }
  function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function fsSupported() {
    return !!((root.requestFullscreen || root.webkitRequestFullscreen) && (document.fullscreenEnabled || document.webkitFullscreenEnabled));
  }
  var pseudoFs = false;
  function fallbackFullscreen() {
    pseudoFs = true; updateFs();
    if (!settings.fsTipSeen && !isStandalone()) { setSetting("fsTipSeen", true); showPanel("panel-fullscreen", $("btn-exit-fs")); }
  }
  function updateFs() {
    var on = !!fsElement() || pseudoFs, was = root.classList.contains("is-fullscreen");
    root.classList.toggle("is-fullscreen", on);
    $("btn-exit-fs").hidden = !on;
    $("fullscreen-label").textContent = on ? "Exit full screen" : "Full screen";
    if (on && !was) { announce("Full screen. To leave, use the Exit full screen button in the top corner."); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); }
    else if (!on && was) $("btn-fullscreen").focus();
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
  $("btn-fullscreen").addEventListener("click", toggleFullscreen);
  $("btn-exit-fs").addEventListener("click", function (e) { e.stopPropagation(); toggleFullscreen(); });
  Array.prototype.forEach.call(document.querySelectorAll(".bar .btn"), function (b) {
    b.addEventListener("click", function (e) { if (e.detail > 0 && b.id !== "btn-settings") b.blur(); });
  });

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) { stopScan(); if (synth) synth.cancel(); } else startScan();
  });

  /* ---------- Room for the face or sound switch panel ----------
     Its panel sits in the bottom-left corner of the screen. Open, it would cover X and Z, so the
     board moves up to make room. Made small, it is a little circle that fits under the Slower /
     Faster buttons, so the board keeps its full size. */
  function fitFaceSwitch() {
    var f = document.querySelector(".fsw");
    var open = f && !f.hidden && f.getClientRects().length > 0 && !f.classList.contains("is-collapsed");
    var pad = open ? (f.offsetHeight + 16) + "px" : "";
    if ($("stage").style.paddingBottom !== pad) $("stage").style.paddingBottom = pad;
  }
  if (window.FaceSwitch) setInterval(fitFaceSwitch, 400);

  /* ---------- Start ---------- */
  showGroups();
  paintScanButton();
  render();
  if (isStandalone()) { pseudoFs = true; updateFs(); }
  startScan();

  window.SmartSpeller = {
    order: function () { return letterOrder().join(""); },
    text: function () { return text; },
    type: function (s) { s.toUpperCase().split("").forEach(function (c) { addLetter(c === " " ? SPACE : c); }); return letterOrder().join(""); },
    state: function () { return { text: text, scan: Object.assign({}, scan, { timer: !!scan.timer }), settings: settings }; }
  };
})();
