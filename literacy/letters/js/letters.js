/* Letter Tiles: tap letter keys to build a word. Each key says its sound (Open Letter Sounds,
   digraphs from Feed the Monster). Say the sounds plays them in order; Read the word says the
   whole word. A real word with a Mulberry picture shows the picture.
   Scanning: Space or Enter, rows then keys (?scan=1, &speed=2). Test hook window.__letters. */
(function () {
  "use strict";
  var ROWS = [["a", "b", "c", "d", "e", "f", "g"], ["h", "i", "j", "k", "l", "m", "n"], ["o", "p", "q", "r", "s", "t", "u"], ["v", "w", "x", "y", "z"], ["sh", "ch", "ee", "wh"]];
  var VOWELS = /^[aeiou]$/;
  var $ = function (id) { return document.getElementById(id); };
  var params = new URLSearchParams(location.search);
  var app = $("app"), strip = $("strip"), keys = $("keys");
  var word = [];

  function src(k) { return k.length > 1 ? "../../blend/sounds/ftm/" + k + ".mp3" : "../../blend/sounds/" + k + ".wav"; }
  var cache = {}, playing = null;
  function sound(k, onEnd) {
    var a = cache[k] || (cache[k] = new Audio(src(k)));
    try { if (playing) { playing.pause(); } a.currentTime = 0; } catch (e) {}
    playing = a;
    a.onended = function () { if (onEnd) onEnd(); };
    var p = a.play();
    if (p && p.catch) p.catch(function () { if (onEnd) setTimeout(onEnd, 400); });
  }
  var synth = window.speechSynthesis || null;
  function say(text) {
    if (!synth || !window.SpeechSynthesisUtterance) return;
    try { synth.cancel(); } catch (e) {}
    var u = new SpeechSynthesisUtterance(text);
    var en = (synth.getVoices() || []).filter(function (v) { return /^en/i.test(v.lang); });
    u.voice = en.filter(function (v) { return /^(Samantha|Karen|Google US English|Microsoft Aria)/.test(v.name); })[0] || en[0] || null;
    u.rate = 0.85; synth.speak(u);
  }

  function cls(k) { return k.length > 1 ? "d" : VOWELS.test(k) ? "v" : ""; }
  ROWS.forEach(function (r, ri) {
    var row = document.createElement("div");
    row.className = "krow"; row.dataset.name = ri === 4 ? "sh ch ee wh" : r[0] + " to " + r[r.length - 1];
    r.forEach(function (k) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "key " + cls(k); b.textContent = k; b.setAttribute("aria-label", k);
      b.addEventListener("click", function () { add(k); });
      row.appendChild(b);
    });
    var back = document.createElement("button");
    back.type = "button"; back.className = "key back back-card"; back.textContent = "Back"; back.hidden = true;
    back.addEventListener("click", function () { scanTo("rows", ri); });
    row.appendChild(back);
    keys.appendChild(row);
  });
  var toolRow = document.querySelector(".tools.row");
  var tback = document.createElement("button");
  tback.type = "button"; tback.className = "big back-card"; tback.textContent = "Back"; tback.hidden = true;
  tback.addEventListener("click", function () { scanTo("rows", ROWS.length); });
  toolRow.appendChild(tback);

  function text() { return word.join(""); }
  function render(added) {
    strip.querySelectorAll(".tile").forEach(function (n) { n.remove(); });
    $("ph").hidden = word.length > 0;
    word.forEach(function (k, i) {
      var t = document.createElement("span");
      t.className = "tile " + cls(k) + (added && i === word.length - 1 ? " is-new" : "");
      t.textContent = k; strip.appendChild(t);
    });
    var sym = window.WORD_SYMBOLS && window.WORD_SYMBOLS[text()];
    $("pic").hidden = !(sym && word.length >= 2);
    if (sym) $("pic-img").src = "../../stamps/symbols/mulberry/" + sym + ".svg";
  }
  function add(k) {
    if (word.length >= 10) return;
    word.push(k); render(true); sound(k);
    if (scan.on) scanTo("rows", 0);
  }
  function saySounds() {
    var tiles = strip.querySelectorAll(".tile"), i = 0;
    if (!word.length) { say("Tap some letters first."); return; }
    (function next() {
      tiles.forEach(function (t) { t.classList.remove("is-said"); });
      if (i >= word.length) return;
      tiles[i].classList.add("is-said");
      var k = word[i++];
      sound(k, function () { setTimeout(next, 250); });
    })();
  }
  $("btn-sounds").addEventListener("click", saySounds);
  $("btn-word").addEventListener("click", function () { if (word.length) say(text()); else say("Tap some letters first."); });
  $("btn-delete").addEventListener("click", function () { if (word.length) { word.pop(); render(); } });
  $("btn-clear").addEventListener("click", function () { word = []; render(); });

  /* ---------- Switch scanning: rows, then keys ---------- */
  var scan = { on: false, level: "rows", items: [], i: -1, timer: null, loops: 0 };
  var faceOn = !!(window.FaceSwitch && window.FaceSwitch.active());
  var speed = Math.max(0.5, Number(params.get("speed")) || 2);
  function rows() { return Array.prototype.slice.call(keys.querySelectorAll(".krow")).concat([toolRow]); }
  function light(i, quiet) {
    document.querySelectorAll(".is-lit").forEach(function (n) { n.classList.remove("is-lit"); });
    scan.i = i;
    var el = scan.items[i];
    if (!el) return;
    el.classList.add("is-lit");
    if (el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
    if (quiet) return;
    if (el.classList.contains("key") && !el.classList.contains("back")) sound(el.textContent);
    else say(el.dataset.name || el.textContent.trim());
  }
  function scanTo(level, start) {
    scan.level = level;
    var rs = rows();
    rs.forEach(function (r, ri) { r.querySelectorAll(".back-card").forEach(function (b) { b.hidden = !(scan.on && level === ri); }); });
    scan.items = level === "rows" ? rs : Array.prototype.slice.call(rs[level].querySelectorAll("button"));
    scan.loops = 0;
    light(Math.min(start || 0, scan.items.length - 1), level === "rows" && start === 0 && word.length > 0);
    restart();
  }
  function tick() {
    if (window.FaceSwitch && window.FaceSwitch.holdsScan()) return;
    var n = scan.i + 1;
    if (n >= scan.items.length) { n = 0; if (scan.level !== "rows" && ++scan.loops >= 2) { scanTo("rows", scan.level); return; } }
    light(n);
  }
  function restart() { clearInterval(scan.timer); if (scan.on) scan.timer = setInterval(tick, speed * 1000); }
  function select() {
    var el = scan.items[scan.i];
    if (!el) return;
    if (scan.level === "rows") scanTo(scan.i, 0); else el.click();
  }
  function setScan(on) {
    scan.on = on;
    $("btn-scan").setAttribute("aria-pressed", on ? "true" : "false");
    try { sessionStorage.setItem("ag-menu-scan", on ? "1" : "0"); } catch (e) {}
    clearInterval(scan.timer);
    document.querySelectorAll(".is-lit").forEach(function (n) { n.classList.remove("is-lit"); });
    document.querySelectorAll(".back-card").forEach(function (b) { b.hidden = true; });
    if (on) scanTo("rows", 0);
  }
  $("btn-scan").addEventListener("click", function (e) { setScan(!scan.on); e.currentTarget.blur(); });
  document.addEventListener("keydown", function (e) {
    if (!scan.on) {
      // Without scanning, a keyboard can type letters straight in.
      if (/^[a-z]$/i.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) { add(e.key.toLowerCase()); return; }
      if (e.key === "Backspace") { e.preventDefault(); $("btn-delete").click(); }
      return;
    }
    if (e.key !== " " && e.key !== "Enter") return;
    e.preventDefault();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    if (!e.repeat) select();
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

  render();
  var scanStart = params.get("scan") === "1" || faceOn;
  try { if (params.get("scan") !== "0" && sessionStorage.getItem("ag-menu-scan") === "1") scanStart = true; } catch (e) {}
  if (scanStart) setScan(true);
  window.__letters = { add: add, text: text, scan: scan, select: select };
})();
