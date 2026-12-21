/* Story Frames: pick a story, then put its four picture cards in order (First, Next, Then, Last).
   A tapped card fills the next empty frame. Read my story reads it aloud; Check ticks the right
   frames and sends the others back. Scanning: Space or Enter, ?scan=1, &speed=2. ?story=<id>.
   Test hook window.__story. Canadian words. */
(function () {
  "use strict";
  var SYM = "../../stamps/symbols/mulberry/";
  var WORDS = ["First", "Next", "Then", "Last"];
  var STORIES = [
    { id: "teeth", name: "Brush my teeth", steps: [
      ["I put toothpaste on my toothbrush.", "toothpaste"], ["I brush my teeth.", "to_brush_teeth"],
      ["I rinse my mouth.", "to_rinse"], ["I put my toothbrush away.", "toothbrush"] ] },
    { id: "hands", name: "Wash my hands", steps: [
      ["I turn on the water.", "tap"], ["I rub on some soap.", "soap"],
      ["I rinse my hands.", "to_wash_hands"], ["I dry my hands with a towel.", "towel"] ] },
    { id: "sandwich", name: "Make a sandwich", steps: [
      ["I get two slices of bread.", "bread"], ["I spread the butter.", "to_spread"],
      ["I add the cheese.", "cheese_slices"], ["I eat my sandwich.", "sandwich"] ] },
    { id: "plant", name: "Grow a flower", steps: [
      ["I put soil in a pot.", "pot"], ["I plant the seeds.", "seeds"],
      ["I water the seeds.", "to_water_plants"], ["A flower grows.", "flower"] ] },
    { id: "snow", name: "Go out in the snow", steps: [
      ["I put on my coat.", "to_put_on_coat"], ["I put on my boots.", "boots"],
      ["I put on my hat and mitts.", "mittens"], ["I go out to play in the snow.", "snow"] ] }
  ];
  var $ = function (id) { return document.getElementById(id); };
  var params = new URLSearchParams(location.search);
  var app = $("app"), framesEl = $("frames"), tray = $("tray"), hint = $("hint");
  var story = null, placed = [null, null, null, null], order = [];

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
  function speak(text, onEnd) {
    if (!synth || !window.SpeechSynthesisUtterance || !text) { if (onEnd) setTimeout(onEnd, 300); return; }
    try { synth.cancel(); } catch (e) {}
    var u = new SpeechSynthesisUtterance(text);
    if (voice) u.voice = voice;
    u.rate = 0.9;
    u.onend = u.onerror = function () { if (onEnd) onEnd(); };
    synth.speak(u);
  }
  function img(name) { var i = document.createElement("img"); i.src = SYM + name + ".svg"; i.alt = ""; i.draggable = false; return i; }
  function lower(s) { return s.charAt(0) === "I" && s.charAt(1) === " " ? s : s.charAt(0).toLowerCase() + s.slice(1); }

  /* ---------- Start ---------- */
  STORIES.forEach(function (s) {
    var b = document.createElement("button");
    b.type = "button"; b.className = "story"; b.setAttribute("aria-label", s.name);
    b.appendChild(img(s.steps[0][1]));
    var t = document.createElement("span"); t.textContent = s.name; b.appendChild(t);
    b.addEventListener("click", function () { begin(s); });
    $("stories").appendChild(b);
  });
  function showStart() {
    story = null;
    $("start").hidden = false; $("play").hidden = true;
    if (scan.on) rescan();
  }
  function begin(s) {
    story = s; placed = [null, null, null, null];
    order = [0, 1, 2, 3];
    do { order.sort(function () { return Math.random() - 0.5; }); } while (order.join() === "0,1,2,3");
    $("start").hidden = true; $("play").hidden = false;
    render();
    speak(s.name + ". What happens first?");
    if (scan.on) rescan();
  }

  /* ---------- Play ---------- */
  function nextSlot() { return placed.indexOf(null); }
  function render() {
    framesEl.innerHTML = "";
    var n = nextSlot();
    WORDS.forEach(function (w, i) {
      var f = document.createElement("div");
      f.className = "frame" + (i === n ? " is-next" : "");
      f.style.setProperty("--c", "var(--f" + (i + 1) + ")");
      var h = document.createElement("h3"); h.textContent = w; f.appendChild(h);
      var slot = document.createElement("div"); slot.className = "slot";
      if (placed[i] === null) { var e = document.createElement("span"); e.className = "empty"; e.textContent = "?"; slot.appendChild(e); }
      else { var st = story.steps[placed[i]]; slot.appendChild(img(st[1])); var t = document.createElement("span"); t.textContent = st[0]; slot.appendChild(t); }
      f.appendChild(slot);
      framesEl.appendChild(f);
    });
    tray.innerHTML = "";
    order.forEach(function (k) {
      if (placed.indexOf(k) >= 0) return;
      var st = story.steps[k];
      var b = document.createElement("button");
      b.type = "button"; b.className = "card"; b.setAttribute("aria-label", st[0]);
      b.appendChild(img(st[1]));
      var t = document.createElement("span"); t.textContent = st[0]; b.appendChild(t);
      b.addEventListener("click", function () { place(k); });
      tray.appendChild(b);
    });
    hint.textContent = n < 0 ? "All done! Read your story, or press Check." : "What happens " + WORDS[n].toLowerCase() + "? Pick a card.";
  }
  function place(k) {
    var n = nextSlot();
    if (n < 0) return;
    placed[n] = k;
    render();
    speak(WORDS[n] + ", " + lower(story.steps[k][0]));
    if (scan.on) rescan();
  }
  function storyText() {
    return placed.map(function (k, i) { return k === null ? "" : WORDS[i] + ", " + lower(story.steps[k][0]); }).filter(Boolean).join(" ");
  }
  $("btn-read").addEventListener("click", function () {
    var parts = []; placed.forEach(function (k, i) { if (k !== null) parts.push(i); });
    if (!parts.length) { speak("Pick a card first."); return; }
    var frames = framesEl.querySelectorAll(".frame"), j = 0;
    (function next() {
      frames.forEach(function (f) { f.classList.remove("is-said"); });
      if (j >= parts.length) return;
      var i = parts[j++];
      frames[i].classList.add("is-said");
      speak(WORDS[i] + ", " + lower(story.steps[placed[i]][0]), next);
    })();
  });
  $("btn-check").addEventListener("click", function () {
    if (nextSlot() >= 0) { speak("Fill all four boxes first."); return; }
    var wrong = [];
    placed.forEach(function (k, i) { if (k !== i) wrong.push(i); });
    var frames = framesEl.querySelectorAll(".frame");
    if (!wrong.length) {
      frames.forEach(function (f) { f.classList.add("is-right"); });
      hint.textContent = "You did it! Your story is in order.";
      speak("You did it! " + storyText());
      return;
    }
    wrong.forEach(function (i) { frames[i].classList.add("is-oops"); });
    speak("Nice try. Some cards need to move. Try those again.");
    setTimeout(function () {
      wrong.forEach(function (i) { placed[i] = null; });
      render();
      placed.forEach(function (k, i) { if (k !== null) framesEl.children[i].classList.add("is-right"); });
      if (scan.on) rescan();
    }, 1400);
  });
  $("btn-undo").addEventListener("click", function () {
    for (var i = 3; i >= 0; i--) if (placed[i] !== null) { placed[i] = null; render(); speak("Take back"); if (scan.on) rescan(); return; }
  });
  $("btn-new").addEventListener("click", showStart);

  /* ---------- Switch scanning ---------- */
  var scan = { on: false, items: [], i: -1, timer: null };
  var faceOn = !!(window.FaceSwitch && window.FaceSwitch.active());
  var speed = Math.max(0.5, Number(params.get("speed")) || 2);
  function list() {
    if (!story) return Array.prototype.slice.call(document.querySelectorAll(".story"));
    return Array.prototype.slice.call(tray.querySelectorAll(".card")).concat(Array.prototype.slice.call(document.querySelectorAll(".tools .big")));
  }
  function light(i) {
    document.querySelectorAll(".is-lit").forEach(function (n) { n.classList.remove("is-lit"); });
    scan.i = i;
    var el = scan.items[i];
    if (!el) return;
    el.classList.add("is-lit");
    if (el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
    speak(el.getAttribute("aria-label") || el.textContent.trim());
  }
  function rescan() { scan.items = list(); scan.i = -1; clearInterval(scan.timer); setTimeout(function () { if (scan.on) { light(0); restart(); } }, 1600); }
  function tick() {
    if (window.FaceSwitch && window.FaceSwitch.holdsScan()) return;
    light((scan.i + 1) % scan.items.length);
  }
  function restart() { clearInterval(scan.timer); if (scan.on) scan.timer = setInterval(tick, speed * 1000); }
  function select() { var el = scan.items[scan.i]; if (el) el.click(); }
  function setScan(on) {
    scan.on = on;
    $("btn-scan").setAttribute("aria-pressed", on ? "true" : "false");
    try { sessionStorage.setItem("ag-menu-scan", on ? "1" : "0"); } catch (e) {}
    clearInterval(scan.timer);
    document.querySelectorAll(".is-lit").forEach(function (n) { n.classList.remove("is-lit"); });
    if (on) { scan.items = list(); light(0); restart(); }
  }
  $("btn-scan").addEventListener("click", function (e) { setScan(!scan.on); e.currentTarget.blur(); });
  document.addEventListener("keydown", function (e) {
    if (!scan.on || (e.key !== " " && e.key !== "Enter")) return;
    e.preventDefault();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    if (e.repeat) return;
    select();
  });
  document.addEventListener("keyup", function (e) { if (scan.on && (e.key === " " || e.key === "Enter")) e.preventDefault(); });
  if (window.FaceSwitch) window.FaceSwitch.setScanner({
    items: function () { return scan.on ? scan.items : []; },
    index: function () { return scan.i; },
    go: function (i) { light(i); },
    select: select,
    resume: restart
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

  var pick = STORIES.filter(function (s) { return s.id === params.get("story"); })[0];
  if (pick) begin(pick);
  var scanStart = params.get("scan") === "1" || faceOn;
  try { if (params.get("scan") !== "0" && sessionStorage.getItem("ag-menu-scan") === "1") scanStart = true; } catch (e) {}
  if (scanStart) setScan(true);

  window.__story = { stories: STORIES, begin: begin, place: place, placed: function () { return placed.slice(); }, text: storyText, setScan: setScan };
})();
