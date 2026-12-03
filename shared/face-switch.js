/* Face or sound switch: turns a face movement (long blink, mouth, eyebrows, smile, pursed
   lips, nod, head turn) or any sound into a switch press (Space), in any game that scans.

   Opt-in and off by default. It turns on only when an adult chooses it:
   - on the home page (Face or sound switch button), or the small button this adds to games
     (FaceSwitch.openChooser()), which lasts while the tab is open (sessionStorage), or
   - with a link: ?switch=smile (blink, mouth, brows, smile, pucker, nod, turn, sound; ?switch=off).
   Turning it on also turns on switch scanning for the menus (the same as the Switch scanning button).

   Privacy: the camera picture (or the sound) is read inside the browser by the same detector as
   Blink Yes (../blink/js/longblink.js, loaded only when the switch is on). Nothing is recorded,
   saved or sent. Only the choice of movement is kept, for this tab only. Hold time, sensitivity
   and calibration are the Blink Yes settings (shared by every game, set on the Blink Yes page).

   For a game page: load this after shared/audio-wake.js, then
     if (window.FaceSwitch && FaceSwitch.active()) settings.scanning = true; // a single press needs scanning
   Optional: FaceSwitch.setPageSound(fn)  fn() true while the page plays a sound the microphone
             should not count (game sounds made with Web Audio or <audio> are noticed already).
             FaceSwitch.setListening(fn)  fn() false while a press would do nothing.
             FaceSwitch.onChange(fn)      the adult turned it on, off or changed it (default: reload). */
(function () {
  "use strict";
  if (window.FaceSwitch) return;
  var KEY = "ag-face-switch", MENU_SCAN_KEY = "ag-menu-scan";
  var SCRIPT = (document.currentScript && document.currentScript.src) || location.href;
  var NAMES = {
    blink: "Long blink", mouth: "Open and close the mouth", brows: "Raise the eyebrows", smile: "Smile",
    pucker: "Purse the lips", nod: "Nod (head down, then up)", turn: "Turn the head to the side", sound: "Any sound (microphone)"
  };
  var ORDER = ["blink", "mouth", "brows", "smile", "pucker", "nod", "turn", "sound"];
  function valid(g) { return g && Object.prototype.hasOwnProperty.call(NAMES, g) ? g : ""; }
  function readStore() { try { return valid(sessionStorage.getItem(KEY)); } catch (e) { return ""; } }
  function writeStore(g) {
    try {
      if (g) { sessionStorage.setItem(KEY, g); sessionStorage.setItem(MENU_SCAN_KEY, "1"); }
      else sessionStorage.removeItem(KEY);
    } catch (e) { /* ignore */ }
  }

  var gesture = readStore();
  try {
    var p = new URLSearchParams(location.search).get("switch");
    if (p != null) { gesture = /^(off|0|none)$/i.test(p) ? "" : valid(p) || gesture; writeStore(gesture); }
  } catch (e) { /* ignore */ }

  var changeFns = [], pageSoundFn = null, listeningFn = null;
  var det = null, root = null, ui = {}, chooser = null, chooserOpen = false, actx = null, started = false, collapsed = false;
  var lastPress = 0;

  /* ---------- Game sounds (so the microphone doesn't count the game's own sounds) ---------- */
  var soundUntil = 0;
  function busyFor(ms) { soundUntil = Math.max(soundUntil, performance.now() + Math.min(ms, 6000)); }
  function watchWebAudio() {
    var Node = window.AudioScheduledSourceNode;
    if (!Node || !Node.prototype || Node.prototype.__fswWatched) return;
    Node.prototype.__fswWatched = true;
    var start0 = Node.prototype.start, stop0 = Node.prototype.stop;
    Node.prototype.start = function (when, offset, dur) {
      try {
        var ctx = this.context, ahead = Math.max(0, ((when || 0) - ctx.currentTime) * 1000);
        var len = dur != null ? dur : this.buffer ? this.buffer.duration / (this.playbackRate ? this.playbackRate.value || 1 : 1) - (offset || 0) : 1.5;
        if (this.loop) len = 3;
        busyFor(ahead + Math.max(0, len) * 1000 + 150);
        this.__fswCtx = ctx;
      } catch (e) { /* ignore */ }
      return start0.apply(this, arguments);
    };
    Node.prototype.stop = function (when) {
      try { var ctx = this.context; busyFor(Math.max(0, ((when || 0) - ctx.currentTime) * 1000) + 150); } catch (e) { /* ignore */ }
      return stop0.apply(this, arguments);
    };
  }
  function mediaPlaying() {
    var els = document.querySelectorAll("audio, video");
    for (var i = 0; i < els.length; i++) {
      var m = els[i];
      if (root && root.contains(m)) continue;
      if (!m.paused && !m.ended && !m.muted && m.volume > 0) return true;
    }
    return false;
  }
  function pageSound() {
    if (performance.now() < soundUntil) return true;
    if (mediaPlaying()) return true;
    try { return !!(pageSoundFn && pageSoundFn()); } catch (e) { return false; }
  }

  /* ---------- The switch press ---------- */
  function isTyping(el) {
    if (!el) return false;
    if (el.isContentEditable || el.tagName === "TEXTAREA" || el.tagName === "SELECT") return true;
    return el.tagName === "INPUT" && !/^(button|checkbox|radio|range|submit|reset|color|file)$/i.test(el.type || "");
  }
  function key(type, target) {
    var ev;
    try { ev = new KeyboardEvent(type, { key: " ", code: "Space", keyCode: 32, which: 32, bubbles: true, cancelable: true, composed: true }); }
    catch (e) { ev = document.createEvent("Event"); ev.initEvent(type, true, true); ev.key = " "; }
    try { if (ev.keyCode !== 32) { Object.defineProperty(ev, "keyCode", { get: function () { return 32; } }); Object.defineProperty(ev, "which", { get: function () { return 32; } }); } } catch (e) { /* ignore */ }
    try { ev.__faceSwitch = true; } catch (e) { /* ignore */ }
    target.dispatchEvent(ev);
  }
  // Like pressing a switch that sends Space. Games treat Space as the switch, so it goes to the game,
  // not to a toolbar button that happens to have focus.
  function press() {
    if (chooserOpen) return;
    var now = performance.now();
    if (now - lastPress < 250) return;
    lastPress = now;
    var a = document.activeElement;
    if (isTyping(a)) return; // never type into a box
    if (a && a !== document.body && (root && root.contains(a) || a.matches && a.matches("button, a[href], summary, [role=button], input"))) {
      try { a.blur(); } catch (e) { /* ignore */ }
      a = null;
    }
    var target = a && a !== document.documentElement && document.contains(a) ? a : document.body;
    key("keydown", target);
    setTimeout(function () { key("keyup", target); }, 120);
    flash();
  }

  /* ---------- Look ---------- */
  var CSS = [
    ".fsw{position:fixed;left:12px;bottom:12px;z-index:2147483000;display:flex;align-items:center;gap:8px;max-width:calc(100vw - 24px);",
    "padding:8px;border-radius:18px;background:rgba(20,26,40,.88);color:#fff;font:600 15px/1.2 system-ui,-apple-system,'Segoe UI',sans-serif;",
    "box-shadow:0 4px 18px rgba(0,0,0,.35);-webkit-user-select:none;user-select:none;touch-action:manipulation}",
    ".fsw[hidden],.fsw-dlg[hidden]{display:none}",
    ".fsw.is-yes{box-shadow:0 0 0 5px #ffd84d,0 4px 18px rgba(0,0,0,.35)}",
    ".fsw-cam{width:72px;height:54px;border-radius:10px;overflow:hidden;background:#000;flex:none}",
    ".fsw-cam video{width:100%;height:100%;object-fit:cover;display:block}",
    ".fsw.no-video .fsw-cam{display:none}",
    ".fsw-mid{display:flex;flex-direction:column;gap:5px;min-width:0;width:150px}",
    ".fsw-status{font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    ".fsw-track{position:relative;height:9px;border-radius:5px;background:rgba(255,255,255,.22);overflow:hidden}",
    ".fsw-fill{position:absolute;left:0;top:0;bottom:0;width:0;background:#7cc4ff;border-radius:5px}",
    ".fsw-fill.on{background:#ffd84d}",
    ".fsw-hold .fsw-fill{background:#6ee7a1}",
    ".fsw-line{position:absolute;top:-2px;bottom:-2px;width:3px;margin-left:-1px;background:#fff}",
    ".fsw-btn{appearance:none;border:0;border-radius:12px;min-width:44px;min-height:44px;padding:0 10px;background:rgba(255,255,255,.16);",
    "color:#fff;font:inherit;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;flex:none}",
    ".fsw-btn:focus-visible{outline:3px solid #ffd84d;outline-offset:2px}",
    ".fsw-btn svg{width:22px;height:22px}",
    ".fsw.is-collapsed .fsw-cam,.fsw.is-collapsed .fsw-mid,.fsw.is-collapsed .fsw-start,.fsw.is-collapsed .fsw-change{display:none}",
    ".fsw.is-collapsed{padding:5px;border-radius:50%}",
    ".fsw-dot{display:none;width:12px;height:12px;border-radius:50%;background:#888}",
    ".fsw.is-collapsed .fsw-dot{display:block}.fsw.is-on .fsw-dot{background:#6ee7a1}",
    ".fsw-dlg{position:fixed;inset:0;z-index:2147483001;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.55)}",
    ".fsw-box{background:#fff;color:#1d2433;border-radius:20px;max-width:520px;width:100%;max-height:calc(100vh - 32px);overflow:auto;padding:20px;",
    "font:16px/1.4 system-ui,-apple-system,'Segoe UI',sans-serif;box-shadow:0 10px 40px rgba(0,0,0,.4)}",
    ".fsw-box h2{margin:0 0 6px;font-size:22px}.fsw-box p{margin:0 0 12px;color:#3c4a66}",
    ".fsw-list{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:0 0 14px}",
    "@media (max-width:480px){.fsw-list{grid-template-columns:1fr}}",
    ".fsw-opt{appearance:none;border:3px solid #c9d3e6;border-radius:14px;background:#f5f7fb;color:#1d2433;font:600 16px/1.2 inherit;",
    "font-family:inherit;min-height:52px;padding:8px 12px;text-align:left;cursor:pointer}",
    ".fsw-opt[aria-pressed=true]{border-color:#1f6feb;background:#e3eeff}",
    ".fsw-opt:focus-visible,.fsw-close:focus-visible{outline:3px solid #1f6feb;outline-offset:2px}",
    ".fsw-row{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between}",
    ".fsw-close{appearance:none;border:0;border-radius:14px;background:#1f6feb;color:#fff;font:700 17px/1 inherit;font-family:inherit;min-height:48px;padding:0 22px;cursor:pointer}",
    ".fsw-box a{color:#1f4fbf;font-weight:600}",
    "@media (forced-colors:active){.fsw,.fsw-box{border:2px solid CanvasText}.fsw-fill{background:Highlight}}",
    "@media print{.fsw,.fsw-dlg{display:none!important}}"
  ].join("");
  function addCss() {
    if (document.getElementById("fsw-css")) return;
    var s = document.createElement("style"); s.id = "fsw-css"; s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
  }
  var ICON_MIN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" transform="rotate(-90 12 12)"/></svg>';
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  // Taps on the switch's own buttons must not also reach the game underneath.
  function keepToSelf(node) {
    ["pointerdown", "pointerup", "mousedown", "mouseup", "touchstart", "touchend", "click", "keydown", "keyup"].forEach(function (t) {
      node.addEventListener(t, function (e) { if (!e.__faceSwitch) e.stopPropagation(); });
    });
  }

  function buildPanel() {
    if (root) return;
    addCss();
    root = el("div", "fsw");
    root.setAttribute("role", "region");
    root.setAttribute("aria-label", "Face or sound switch");
    var cam = el("div", "fsw-cam"); cam.setAttribute("aria-hidden", "true");
    ui.video = document.createElement("video");
    ui.video.setAttribute("playsinline", ""); ui.video.setAttribute("muted", ""); ui.video.muted = true; ui.video.autoplay = true;
    cam.appendChild(ui.video);
    var mid = el("div", "fsw-mid");
    ui.status = el("div", "fsw-status"); ui.status.setAttribute("role", "status"); ui.status.setAttribute("aria-live", "polite");
    var t1 = el("div", "fsw-track"); t1.setAttribute("aria-hidden", "true");
    ui.fill = el("div", "fsw-fill"); ui.line = el("div", "fsw-line"); t1.appendChild(ui.fill); t1.appendChild(ui.line);
    var t2 = el("div", "fsw-track fsw-hold"); t2.setAttribute("aria-hidden", "true");
    ui.hold = el("div", "fsw-fill"); t2.appendChild(ui.hold);
    mid.appendChild(ui.status); mid.appendChild(t1); mid.appendChild(t2);
    ui.start = el("button", "fsw-btn fsw-start", "Start"); ui.start.type = "button";
    ui.change = el("button", "fsw-btn fsw-change", "Change"); ui.change.type = "button";
    ui.change.setAttribute("aria-label", "Change the face or sound switch"); ui.change.setAttribute("aria-haspopup", "dialog");
    ui.min = el("button", "fsw-btn fsw-min", '<span class="fsw-dot" aria-hidden="true"></span>' + ICON_MIN); ui.min.type = "button";
    root.appendChild(cam); root.appendChild(mid); root.appendChild(ui.start); root.appendChild(ui.change); root.appendChild(ui.min);
    keepToSelf(root);
    ui.start.addEventListener("click", function (e) {
      if (e.detail > 0) ui.start.blur();
      if (det && det.isRunning()) { det.stop(); started = false; } else startNow();
    });
    ui.change.addEventListener("click", function () { openChooser(ui.change); });
    ui.min.addEventListener("click", function (e) { if (e.detail > 0) ui.min.blur(); setCollapsed(!collapsed); });
    (document.body || document.documentElement).appendChild(root);
    setCollapsed(false);
  }
  function setCollapsed(on) {
    collapsed = !!on;
    root.classList.toggle("is-collapsed", collapsed);
    ui.min.setAttribute("aria-label", collapsed ? "Show the face or sound switch" : "Make the face or sound switch small");
    ui.min.setAttribute("aria-expanded", collapsed ? "false" : "true");
    ui.min.querySelector("svg").style.transform = collapsed ? "scaleX(-1)" : "";
  }
  var flashTimer = 0;
  function flash() {
    if (!root) return;
    root.classList.add("is-yes"); clearTimeout(flashTimer);
    flashTimer = setTimeout(function () { root.classList.remove("is-yes"); }, 450);
  }
  var lastText = "";
  function setStatus(text) { if (ui.status && text !== lastText) { lastText = text; ui.status.textContent = text; } }
  function info() { return det ? det.gestureInfo() : { watch: NAMES[gesture] || "", meter: "" }; }
  function onUpdate(st) {
    if (!root) return;
    ui.fill.style.width = Math.round(st.level * 100) + "%";
    ui.fill.classList.toggle("on", st.level >= st.threshold);
    ui.line.style.left = (st.threshold * 100).toFixed(1) + "%";
    ui.hold.style.width = Math.round(st.hold * 100) + "%";
    var mic = !!info().mic;
    var text = st.phase === "off" ? (mic ? "Microphone off" : "Camera off")
      : st.phase === "loading" ? "Starting…"
      : st.phase === "waiting" ? (mic ? "Not listening during game sounds" : "Wait…")
      : !mic && !st.face ? "Looking for a face"
      : st.phase === "blocked" ? "Head moved, not counted"
      : st.phase === "holding" ? info().meter + "…"
      : info().watch;
    if (mic && actx && actx.state !== "running") text = "Tap the screen once to start listening";
    setStatus(text);
    root.classList.toggle("is-on", st.phase !== "off" && st.phase !== "loading");
  }
  function onStatus(text, kind) {
    if (ui.start) {
      var on = det && det.isRunning();
      ui.start.textContent = on ? "Stop" : "Start";
      ui.start.setAttribute("aria-label", (on ? "Stop the " : "Start the ") + (info().mic ? "microphone" : "camera"));
      ui.start.disabled = kind === "loading";
    }
    if (kind === "error" || kind === "loading" || kind === "stopped") setStatus(text);
  }

  /* ---------- The detector (Blink Yes) ---------- */
  var loading = null;
  function loadDetector() {
    if (window.LongBlink) return Promise.resolve(window.LongBlink);
    if (loading) return loading;
    loading = new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = new URL("../blink/js/longblink.js?v=20261203a", SCRIPT).href;
      s.onload = function () { window.LongBlink ? resolve(window.LongBlink) : reject(new Error("no detector")); };
      s.onerror = function () { loading = null; reject(new Error("The face switch could not load. Check the internet connection.")); };
      document.head.appendChild(s);
    });
    return loading;
  }
  function makeDetector(LB) {
    if (det) { det.setGesture(gesture, false); return det; }
    try { LB.preload().catch(function () {}); } catch (e) { /* ignore */ }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (AC && !actx) { try { actx = new AC(); } catch (e) { actx = null; } } // audio-wake starts it on the first tap
    det = LB.create({
      video: ui.video,
      gesture: gesture,                 // this tab's choice (the Blink Yes page keeps its own)
      yesSound: false,                  // the game answers the press with its own sound
      audioContext: function () { return actx; },
      onYes: function () { press(); },
      onUpdate: onUpdate,
      onStatus: onStatus,
      pageSound: pageSound,
      listening: function () {
        if (chooserOpen || document.hidden) return false;
        try { return listeningFn ? listeningFn() !== false : true; } catch (e) { return true; }
      }
    });
    return det;
  }
  function showVideoPref() {
    var mic = gesture === "sound";
    var hide = mic || (det && det.settings && det.settings.showVideo === false);
    root.classList.toggle("no-video", !!hide);
  }
  function startNow() {
    if (!gesture) return Promise.resolve();
    started = true;
    setStatus("Starting…");
    return loadDetector().then(function (LB) {
      makeDetector(LB); showVideoPref();
      det.reload();
      if (det.isRunning()) return;
      return det.start();
    }).catch(function (err) {
      started = false;
      setStatus((err && err.message) || "Tap Start to try again");
      waitForTap();
    });
  }
  // Browsers may only allow the camera or microphone after a tap: start on the next one.
  var waiting = false;
  function waitForTap() {
    if (waiting) return;
    waiting = true;
    function go(e) {
      if (root && root.contains(e.target)) return;
      document.removeEventListener("pointerdown", go, true);
      document.removeEventListener("keydown", go, true);
      waiting = false;
      if (gesture && !(det && det.isRunning())) startNow();
    }
    document.addEventListener("pointerdown", go, true);
    document.addEventListener("keydown", go, true);
  }

  /* ---------- Chooser (for the adult) ---------- */
  var returnFocus = null;
  function buildChooser() {
    if (chooser) return;
    addCss();
    chooser = el("div", "fsw-dlg");
    chooser.hidden = true;
    var box = el("div", "fsw-box");
    box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-labelledby", "fsw-title");
    box.innerHTML = '<h2 id="fsw-title" tabindex="-1">Face or sound switch</h2>' +
      '<p>Choose a movement or a sound that works like pressing a switch. The games light up their choices one at a time (switch scanning, turned on for you), and the movement picks the lit one.</p>' +
      '<p>The camera picture or sound stays on this device and is never recorded or saved. It stays on until this tab is closed.</p>';
    var list = el("div", "fsw-list"); list.setAttribute("role", "group"); list.setAttribute("aria-label", "Use as a switch");
    ["", ].concat(ORDER).forEach(function (g) {
      var b = el("button", "fsw-opt"); b.type = "button"; b.dataset.g = g;
      b.textContent = g ? NAMES[g] : "Off";
      b.addEventListener("click", function () { choose(g); });
      list.appendChild(b);
    });
    box.appendChild(list);
    var row = el("div", "fsw-row");
    ui.calib = el("a", "", "Calibrate and change sensitivity (Blink Yes page)");
    ui.calib.target = "_blank"; ui.calib.rel = "noopener";
    var close = el("button", "fsw-close", "Done"); close.type = "button";
    close.addEventListener("click", closeChooser);
    row.appendChild(ui.calib); row.appendChild(close);
    box.appendChild(row);
    chooser.appendChild(box);
    keepToSelf(chooser);
    chooser.addEventListener("click", function (e) { if (e.target === chooser) closeChooser(); });
    chooser.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { e.preventDefault(); closeChooser(); }
      else if (e.key === "Tab") {
        var f = chooser.querySelectorAll("button, a[href]"), first = f[0], last = f[f.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === box.querySelector("h2"))) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
    (document.body || document.documentElement).appendChild(chooser);
  }
  function paintChooser() {
    chooser.querySelectorAll(".fsw-opt").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.g === gesture ? "true" : "false"); });
    ui.calib.href = new URL("../blink/" + (gesture ? "?gesture=" + gesture : ""), SCRIPT).href;
  }
  function openChooser(opener) {
    buildChooser(); paintChooser();
    returnFocus = opener || document.activeElement;
    chooserOpen = true; chooser.hidden = false;
    var cur = chooser.querySelector('.fsw-opt[aria-pressed="true"]');
    setTimeout(function () { (cur || chooser.querySelector("h2")).focus(); }, 30);
  }
  var pendingChange = false;
  function closeChooser() {
    if (!chooser || chooser.hidden) return;
    chooser.hidden = true; chooserOpen = false;
    if (returnFocus && returnFocus.focus && document.contains(returnFocus)) { try { returnFocus.focus({ preventScroll: true }); returnFocus.blur(); } catch (e) { /* ignore */ } }
    if (pendingChange) { pendingChange = false; changed(); }
  }
  function choose(g) {
    g = valid(g);
    if (g === gesture) { paintChooser(); return; }
    gesture = g; writeStore(g); pendingChange = true; paintChooser();
  }
  function changed() {
    if (!changeFns.length) { location.reload(); return; } // the game sets up scanning when it loads
    apply();
    changeFns.forEach(function (fn) { try { fn(gesture); } catch (e) { /* ignore */ } });
  }

  /* ---------- On / off ---------- */
  function apply() {
    if (!gesture) {
      if (det && det.isRunning()) det.stop();
      started = false;
      if (root) root.hidden = true;
      return;
    }
    buildPanel(); root.hidden = false;
    if (gesture === "sound") watchWebAudio();
    if (det) { if (det.isRunning()) det.stop(); det.setGesture(gesture, false); }
    showVideoPref();
    startNow();
  }

  window.FaceSwitch = {
    active: function () { return gesture; },
    name: function (g) { return NAMES[valid(g === undefined ? gesture : g)] || "Off"; },
    gestures: ORDER.slice(),
    openChooser: openChooser,
    onChange: function (fn) { if (typeof fn === "function") changeFns.push(fn); },
    setPageSound: function (fn) { pageSoundFn = fn; },
    setListening: function (fn) { listeningFn = fn; },
    press: press,          // for testing: the same as a counted movement
    detector: function () { return det; }
  };

  if (gesture) {
    watchWebAudio();
    var boot = function () { apply(); };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
  }
})();
