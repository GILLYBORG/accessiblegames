/* Sentence Builder: tap (or switch-scan) word cards to build a sentence, then "Read it to me".
   Words: Who / Does / What / Where, with Mulberry Symbols (../../stamps/symbols/mulberry/).
   "Does" words change with Who: "I eat" but "Mom eats".
   Scanning: Space or Enter. The light steps through the columns and the sentence buttons;
   a press goes into a column, a second press picks the lit word. Links: ?scan=1, &speed=2 (seconds).
   Test hook: window.__sb. */
(function () {
  "use strict";
  var SYM = "../../stamps/symbols/mulberry/";
  var GROUPS = [
    { id: "who", name: "Who", color: "var(--who)", words: [
      { t: "I", s: "i", self: true }, { t: "Mom", s: "mum_parent" }, { t: "Dad", s: "dad_parent" },
      { t: "the baby", s: "baby" }, { t: "the teacher", s: "teacher_1a" }, { t: "the dog", s: "dog" }, { t: "the cat", s: "cat" } ] },
    { id: "does", name: "Does", color: "var(--does)", words: [
      { t: "eat", s: "to_eat", es: "eats" }, { t: "drink", s: "to_drink", es: "drinks" }, { t: "want", s: "to_want", es: "wants" },
      { t: "read", s: "to_read", es: "reads" }, { t: "play with", s: "to_play", es: "plays with" }, { t: "kick", s: "to_kick_ball", es: "kicks" },
      { t: "paint", s: "to_paint", es: "paints" } ] },
    { id: "what", name: "What", color: "var(--what)", words: [
      { t: "an apple", s: "apple" }, { t: "a banana", s: "banana" }, { t: "a sandwich", s: "sandwich" }, { t: "pizza", s: "pizza" },
      { t: "cake", s: "cake" }, { t: "milk", s: "milk" }, { t: "a ball", s: "ball" }, { t: "a picture", s: "picture" } ] },
    { id: "where", name: "Where", color: "var(--where)", words: [
      { t: "at school", s: "school" }, { t: "at home", s: "house" }, { t: "in class", s: "class_room" }, { t: "outside", s: "outside" },
      { t: "at the beach", s: "beach" }, { t: "in the bath", s: "bath" }, { t: "on the bus", s: "bus" } ] }
  ];
  var $ = function (id) { return document.getElementById(id); };
  var params = new URLSearchParams(location.search);
  var app = $("app"), board = $("board"), strip = $("strip"), empty = $("strip-empty");
  var sentence = []; // [{g: groupIndex, w: word}]

  /* ---------- Voice ---------- */
  var synth = window.speechSynthesis || null, voice = null;
  function pickVoice() {
    if (!synth) return;
    var en = (synth.getVoices() || []).filter(function (v) { return /^en/i.test(v.lang); });
    var prefer = ["Samantha", "Karen", "Daniel", "Google US English", "Microsoft Aria", "Microsoft Jenny"];
    voice = null;
    for (var i = 0; i < prefer.length && !voice; i++) for (var j = 0; j < en.length; j++) if (en[j].name.indexOf(prefer[i]) === 0) { voice = en[j]; break; }
    if (!voice) voice = en.filter(function (v) { return v.localService; })[0] || en[0] || null;
  }
  if (synth) { pickVoice(); if (synth.addEventListener) synth.addEventListener("voiceschanged", pickVoice); }
  function speak(text, onWord, onEnd) {
    if (!synth || !window.SpeechSynthesisUtterance || !text) { if (onEnd) onEnd(); return; }
    try { synth.cancel(); } catch (e) {}
    var u = new SpeechSynthesisUtterance(text);
    if (voice) u.voice = voice;
    u.rate = 0.9;
    if (onWord) u.onboundary = function (e) { if (e.name === "word" || e.name === undefined) onWord(e.charIndex); };
    u.onend = u.onerror = function () { if (onEnd) onEnd(); };
    synth.speak(u);
  }

  /* ---------- Words ---------- */
  function isSelf() { for (var i = 0; i < sentence.length; i++) if (sentence[i].g === 0) return !!sentence[i].w.self; return true; }
  function wordText(item) { var w = item.w; return w.es && !isSelf() ? w.es : w.t; }
  function sentenceText() {
    var s = sentence.map(wordText).join(" ");
    return s ? s.charAt(0).toUpperCase() + s.slice(1) + "." : "";
  }
  function img(name) { var i = document.createElement("img"); i.src = SYM + name + ".svg"; i.alt = ""; i.draggable = false; return i; }

  function buildBoard() {
    GROUPS.forEach(function (g, gi) {
      var col = document.createElement("section");
      col.className = "col scan-group"; col.dataset.name = g.name; col.dataset.g = gi;
      col.style.setProperty("--c", g.color);
      var h = document.createElement("h2"); h.textContent = g.name; col.appendChild(h);
      var cards = document.createElement("div"); cards.className = "cards";
      g.words.forEach(function (w) {
        var b = document.createElement("button");
        b.type = "button"; b.className = "card"; b._word = w; b._g = gi;
        b.appendChild(img(w.s));
        var span = document.createElement("span"); span.className = "label"; b.appendChild(span);
        b.addEventListener("click", function () { addWord(gi, w); });
        cards.appendChild(b);
      });
      var back = document.createElement("button");
      back.type = "button"; back.className = "card back-card"; back.textContent = "Back"; back.hidden = true; back._back = true;
      back.addEventListener("click", function () { scanTo("groups", gi); });
      cards.appendChild(back);
      col.appendChild(cards);
      board.appendChild(col);
    });
    var aback = document.createElement("button");
    aback.type = "button"; aback.className = "big back-card"; aback.textContent = "Back"; aback.hidden = true; aback._back = true;
    aback.addEventListener("click", function () { scanTo("groups", GROUPS.length); });
    $("grp-actions").appendChild(aback);
    labelCards();
  }
  // Does cards show "eats" after Mum, "eat" after I (or before a Who is picked).
  function labelCards() {
    var self = isSelf();
    board.querySelectorAll(".card").forEach(function (b) {
      if (!b._word) return;
      var t = b._word.es && !self ? b._word.es : b._word.t;
      b.querySelector(".label").textContent = t;
      b.setAttribute("aria-label", t);
    });
  }
  function nextGroup() { return sentence.length ? Math.min(sentence[sentence.length - 1].g + 1, GROUPS.length) : 0; }
  function render(added) {
    strip.querySelectorAll(".word").forEach(function (n) { n.remove(); });
    empty.hidden = sentence.length > 0;
    sentence.forEach(function (item, i) {
      var d = document.createElement("div");
      d.className = "word" + (added && i === sentence.length - 1 ? " is-new" : "");
      d.style.setProperty("--c", GROUPS[item.g].color);
      d.appendChild(img(item.w.s));
      var s = document.createElement("span"); s.textContent = wordText(item); d.appendChild(s);
      strip.appendChild(d);
    });
    labelCards();
    var n = nextGroup();
    board.querySelectorAll(".col").forEach(function (c, i) { c.classList.toggle("is-next", i === n); });
  }
  function addWord(gi, w) {
    if (sentence.length >= 12) return;
    sentence.push({ g: gi, w: w });
    render(true);
    speak(wordText(sentence[sentence.length - 1]));
    if (scan.on) scanTo("groups", nextGroup());
  }
  function readIt() {
    var text = sentenceText();
    if (!text) { speak("Pick some words first."); return; }
    var nodes = strip.querySelectorAll(".word"), starts = [], pos = 0;
    sentence.forEach(function (item) { starts.push(pos); pos += wordText(item).length + 1; });
    strip.classList.add("is-reading");
    function mark(ci) {
      var k = 0; for (var i = 0; i < starts.length; i++) if (ci >= starts[i]) k = i;
      nodes.forEach(function (n, i) { n.classList.toggle("is-said", i === k); });
    }
    speak(text, mark, function () {
      strip.classList.remove("is-reading");
      nodes.forEach(function (n) { n.classList.remove("is-said"); });
    });
  }
  $("btn-read").addEventListener("click", readIt);
  $("btn-delete").addEventListener("click", function () { if (sentence.length) { sentence.pop(); render(); speak("Delete"); } });
  $("btn-clear").addEventListener("click", function () { if (sentence.length) { sentence = []; render(); speak("Clear"); } });

  /* ---------- Switch scanning ---------- */
  var scan = { on: false, level: "groups", items: [], i: -1, timer: null, loops: 0 };
  var faceOn = !!(window.FaceSwitch && window.FaceSwitch.active());
  var speed = Math.max(0.5, Number(params.get("speed")) || 2);
  function groupsEls() { return Array.prototype.slice.call(document.querySelectorAll(".col")).concat([$("grp-actions")]); }
  function itemsFor(level) {
    if (level === "groups") return groupsEls();
    var g = groupsEls()[level];
    return Array.prototype.slice.call(g.querySelectorAll("button"));
  }
  function light(i) {
    document.querySelectorAll(".is-lit").forEach(function (n) { n.classList.remove("is-lit"); });
    scan.i = i;
    var el = scan.items[i];
    if (!el) return;
    el.classList.add("is-lit");
    if (el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
    var name = el.dataset.name || el.getAttribute("aria-label") || el.textContent.trim();
    speak(name);
  }
  function scanTo(level, start) {
    scan.level = level;
    groupsEls().forEach(function (g) { g.querySelectorAll(".back-card").forEach(function (b) { b.hidden = !(scan.on && level !== "groups" && g === groupsEls()[level]); }); });
    scan.items = itemsFor(level);
    scan.loops = 0;
    light(Math.min(start || 0, scan.items.length - 1));
    restartTimer();
  }
  function tick() {
    if (window.FaceSwitch && window.FaceSwitch.holdsScan()) return;
    var n = scan.i + 1;
    if (n >= scan.items.length) {
      n = 0; scan.loops++;
      if (scan.level !== "groups" && scan.loops >= 2) { scanTo("groups", scan.level); return; }
    }
    light(n);
  }
  function restartTimer() { clearInterval(scan.timer); if (scan.on) scan.timer = setInterval(tick, speed * 1000); }
  function select() {
    var el = scan.items[scan.i];
    if (!el) return;
    if (scan.level === "groups") scanTo(scan.i, 0);
    else el.click();
  }
  function setScan(on) {
    scan.on = on;
    $("btn-scan").setAttribute("aria-pressed", on ? "true" : "false");
    try { sessionStorage.setItem("ag-menu-scan", on ? "1" : "0"); } catch (e) {}
    clearInterval(scan.timer);
    document.querySelectorAll(".is-lit").forEach(function (n) { n.classList.remove("is-lit"); });
    document.querySelectorAll(".back-card").forEach(function (b) { b.hidden = true; });
    if (on) scanTo("groups", nextGroup());
  }
  $("btn-scan").addEventListener("click", function (e) { setScan(!scan.on); e.currentTarget.blur(); });
  document.addEventListener("keydown", function (e) {
    if (!scan.on || (e.key !== " " && e.key !== "Enter")) return;
    e.preventDefault();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); // no extra click from a focused button
    if (e.repeat) return;
    select();
  });
  document.addEventListener("keyup", function (e) { if (scan.on && (e.key === " " || e.key === "Enter")) e.preventDefault(); });
  if (window.FaceSwitch) window.FaceSwitch.setScanner({
    items: function () { return scan.on ? scan.items : []; },
    index: function () { return scan.i; },
    go: function (i) { light(i); },
    select: select,
    resume: restartTimer
  });

  /* ---------- Full screen (hide the bar, keep an Exit button) ---------- */
  var root = document.documentElement, pseudoFs = false;
  function setFs(on) { app.classList.toggle("is-fs", on); $("btn-exit").hidden = !on; }
  function fsEl() { return document.fullscreenElement || document.webkitFullscreenElement; }
  ["fullscreenchange", "webkitfullscreenchange"].forEach(function (ev) { document.addEventListener(ev, function () { if (!pseudoFs) setFs(!!fsEl()); }); });
  $("btn-fullscreen").addEventListener("click", function () {
    var req = root.requestFullscreen || root.webkitRequestFullscreen;
    if (req && (document.fullscreenEnabled || document.webkitFullscreenEnabled)) {
      try { var p = req.call(root); if (p && p.catch) p.catch(function () { pseudoFs = true; setFs(true); }); }
      catch (e) { pseudoFs = true; setFs(true); }
    } else { pseudoFs = true; setFs(true); }
  });
  $("btn-exit").addEventListener("click", function () {
    if (fsEl()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    pseudoFs = false; setFs(false);
  });

  buildBoard();
  render();
  var scanStart = params.get("scan") === "1" || faceOn;
  try { if (params.get("scan") !== "0" && sessionStorage.getItem("ag-menu-scan") === "1") scanStart = true; } catch (e) {}
  if (scanStart) setScan(true);

  window.__sb = { add: addWord, groups: GROUPS, text: sentenceText, scan: scan, select: select, setScan: setScan };
})();
