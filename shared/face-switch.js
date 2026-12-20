/* Face or sound switch: face movements (long blink, mouth, eyebrows, smile, pursed lips, nod,
   head turn) or any sound work like switches in the games that scan.

   Two ways to use it (the adult chooses):
   - One movement: the choices light up by themselves and the movement picks the lit one (Space).
     After a pick the light stays on that choice for a few seconds, so another pick adds one more.
   - Move and pick: one movement for Forward, one for Back (optional) and one for Select, for
     example head turn right, head turn left and a long blink. The light only moves when the student
     moves it. At the ends it goes round (with a sound and a flash), or stops (a soft bump).
     After Select the light stays on that choice, so Select again adds one more (with a counter).

   Opt-in and off by default. It turns on only when an adult chooses it:
   - on the home page (Face or sound switch button), or the Change button on its panel in a game
     (FaceSwitch.openChooser()); it lasts while the tab is open (sessionStorage), or
   - with a link: ?switch=smile (one movement), ?switch=turnR,turnL,blink (forward, back, select;
     "none" for no Back), ?switch=off.
   Turning it on also turns on switch scanning for the menus (the same as the Switch scanning button).

   Privacy: the camera picture (or the sound) is read inside the browser by the same detector as
   Blink Yes (../blink/js/longblink.js, loaded only when the switch is on). Nothing is recorded,
   saved or sent. Hold time, sensitivity and calibration are the Blink Yes settings.

   For a game page: load this after shared/audio-wake.js, then
     if (window.FaceSwitch && FaceSwitch.active()) settings.scanning = true; // a single press needs scanning
   and tell it how the game scans (so Forward, Back and Select work, and the light can wait):
     FaceSwitch.setScanner({
       items: function () { return [elements now in the scan, in order] }, // [] when not scanning
       index: function () { return the lit item's index (-1 for none) },
       go: function (i) { light item i (and say it, as the game does when scanning) },
       select: function () { pick the lit item, as a switch press does },
       resume: function () { start the game's own timer again (optional) }
     });
     and at the top of the game's scan timer tick: if (window.FaceSwitch && FaceSwitch.holdsScan()) return;
   Optional: FaceSwitch.setPageSound(fn)  fn() true while the page plays a sound the microphone
             should not count (game sounds made with Web Audio or <audio> are noticed already).
             FaceSwitch.setListening(fn)  fn() false while a press would do nothing.
             FaceSwitch.onChange(fn)      the adult turned it on, off or changed it (default: reload). */
(function () {
  "use strict";
  if (window.FaceSwitch) return;
  var KEY = "ag-face-switch", PREFS_KEY = "ag-face-switch-prefs", MENU_SCAN_KEY = "ag-menu-scan";
  var SCRIPT = (document.currentScript && document.currentScript.src) || location.href;
  var NAMES = {
    blink: "Long blink", mouth: "Open and close the mouth", brows: "Raise the eyebrows", smile: "Smile",
    pucker: "Purse the lips", nod: "Nod (head down, then up)", turn: "Turn the head (either side)",
    turnL: "Turn the head left", turnR: "Turn the head right", sound: "Any sound (microphone)"
  };
  var ORDER = ["blink", "mouth", "brows", "smile", "pucker", "nod", "turn", "turnL", "turnR", "sound"];
  var ROLE_NAMES = { fwd: "Forward", back: "Back", sel: "Select" };
  // Movements that set each other off: one can't tell them apart.
  var CLASH = { turn: ["turnL", "turnR"], turnL: ["turn"], turnR: ["turn"] };
  function valid(g) { return g && Object.prototype.hasOwnProperty.call(NAMES, g) ? g : ""; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* ---------- Choices ----------
     cfg (this tab): { mode: "one" | "step", one, fwd, back, sel }  (null = off)
     prefs (this device, the adult's last choices): { one, fwd, back, sel, ends: "wrap" | "stop", stay: seconds, swap } */
  var prefs = { one: "blink", fwd: "turnR", back: "turnL", sel: "blink", ends: "wrap", stay: 3, swap: false, speed: 0 };
  try { var sp = JSON.parse(localStorage.getItem(PREFS_KEY) || "null"); if (sp && typeof sp === "object") Object.assign(prefs, sp); } catch (e) { /* ignore */ }
  function savePrefs() { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) { /* ignore */ } }
  function cleanCfg(c) {
    if (!c) return null;
    if (typeof c === "string") { var g0 = valid(c); return g0 ? { mode: "one", one: g0 } : null; }
    if (c.mode === "one") { var g1 = valid(c.one); return g1 ? { mode: "one", one: g1 } : null; }
    if (c.mode === "step") {
      var f = valid(c.fwd), s = valid(c.sel), b = valid(c.back);
      if (!f || !s || f === s) return null;
      if (b === f || b === s) b = "";
      return { mode: "step", fwd: f, back: b, sel: s };
    }
    return null;
  }
  function readStore() {
    try { var raw = sessionStorage.getItem(KEY); if (!raw) return null; return cleanCfg(raw.charAt(0) === "{" ? JSON.parse(raw) : raw); } catch (e) { return null; }
  }
  function writeStore(c) {
    try {
      if (c) { sessionStorage.setItem(KEY, JSON.stringify(c)); sessionStorage.setItem(MENU_SCAN_KEY, "1"); }
      else sessionStorage.removeItem(KEY);
    } catch (e) { /* ignore */ }
  }
  var cfg = readStore();
  try {
    var q = new URLSearchParams(location.search).get("switch");
    if (q != null) {
      if (/^(off|0|none)$/i.test(q)) cfg = null;
      else if (q.indexOf(",") >= 0) {
        var parts = q.split(",");
        cfg = cleanCfg({ mode: "step", fwd: parts[0], back: parts[2] == null ? "" : parts[1], sel: parts[2] == null ? parts[1] : parts[2] }) || cfg;
      } else cfg = cleanCfg(q) || cfg;
      writeStore(cfg);
    }
  } catch (e) { /* ignore */ }
  function stepMode() { return !!(cfg && cfg.mode === "step"); }
  // The movements in use: [{ role, g }]. Swap: the camera sees left and right the other way round.
  function roles() {
    if (!cfg) return [];
    var sw = function (g) { return prefs.swap ? (g === "turnL" ? "turnR" : g === "turnR" ? "turnL" : g) : g; };
    if (cfg.mode === "one") return [{ role: "sel", g: sw(cfg.one) }];
    var list = [{ role: "fwd", g: sw(cfg.fwd) }];
    if (cfg.back) list.push({ role: "back", g: sw(cfg.back) });
    list.push({ role: "sel", g: sw(cfg.sel) });
    return list;
  }

  var changeFns = [], pageSoundFn = null, listeningFn = null, scanner = null;
  var root = null, ui = {}, chooser = null, chooserOpen = false, actx = null, collapsed = false;
  var dets = []; // [{ role, g, det, primary, mic }]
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
        if (!this.__fswOwn) busyFor(ahead + Math.max(0, len) * 1000 + 150);
      } catch (e) { /* ignore */ }
      return start0.apply(this, arguments);
    };
    Node.prototype.stop = function (when) {
      try { var ctx = this.context; if (!this.__fswOwn) busyFor(Math.max(0, ((when || 0) - ctx.currentTime) * 1000) + 150); } catch (e) { /* ignore */ }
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

  /* ---------- The switch's own sounds (soft, short) ---------- */
  function tone(freq, at, len, peak, type, toFreq) {
    if (!actx || actx.state !== "running") return;
    try {
      var t0 = actx.currentTime + (at || 0), o = actx.createOscillator(), gn = actx.createGain();
      o.__fswOwn = true;
      o.type = type || "sine"; o.frequency.setValueAtTime(freq, t0);
      if (toFreq) o.frequency.exponentialRampToValueAtTime(toFreq, t0 + len);
      gn.gain.setValueAtTime(0.0001, t0);
      gn.gain.exponentialRampToValueAtTime(peak || 0.12, t0 + 0.015);
      gn.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
      o.connect(gn); gn.connect(actx.destination);
      o.start(t0); o.stop(t0 + len + 0.03);
      soundUntil = Math.max(soundUntil, performance.now() + ((at || 0) + len) * 1000 + 200); // the microphone ignores it
    } catch (e) { /* ignore */ }
  }
  // Going round: three quick notes, up to the first choice or down to the last one.
  function loopSound(dir) {
    var n = dir > 0 ? [523, 659, 784, 1047] : [1047, 784, 659, 523];
    n.forEach(function (f, i) { tone(f, i * 0.07, 0.16, 0.13, "triangle"); });
  }
  function bumpSound() { tone(150, 0, 0.18, 0.2, "sine", 90); tone(300, 0, 0.08, 0.05, "square"); }
  function moveSound() { tone(880, 0, 0.05, 0.04, "sine"); }
  function againSound(n) { tone(660 + Math.min(n, 8) * 70, 0, 0.12, 0.09, "triangle"); }

  /* ---------- The switch press (one movement, or a game that doesn't say how it scans) ---------- */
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
    var a = document.activeElement;
    if (isTyping(a)) return; // never type into a box
    if (a && a !== document.body && (root && root.contains(a) || a.matches && a.matches("button, a[href], summary, [role=button], input"))) {
      try { a.blur(); } catch (e) { /* ignore */ }
      a = null;
    }
    var target = a && a !== document.documentElement && document.contains(a) ? a : document.body;
    key("keydown", target);
    setTimeout(function () { key("keyup", target); }, 120);
  }

  /* ---------- Moving through the game's choices ---------- */
  var stayUntil = 0, stayTimer = 0, lastSel = null, selCount = 0;
  function scanList() {
    if (!scanner) return [];
    try { var l = scanner.items(); return l && l.length ? Array.prototype.slice.call(l) : []; } catch (e) { return []; }
  }
  function scanIndex(list) {
    var i = -1;
    try { i = Number(scanner.index()); } catch (e) { i = -1; }
    return isFinite(i) && i >= 0 && i < list.length ? i : -1;
  }
  function goTo(i) { try { scanner.go(i); } catch (e) { /* ignore */ } }
  function resumeGame() { stayUntil = 0; clearTimeout(stayTimer); if (scanner && scanner.resume && !stepMode()) { try { scanner.resume(); } catch (e) { /* ignore */ } } }
  // While true, the game's own timer must not move the light.
  function holdsScan() { return stepMode() || performance.now() < stayUntil || chooserOpen; }

  function step(dir) {
    var list = scanList(), n = list.length;
    if (!n) { press(); return; } // nothing to move through here (for example a Sensory Room activity): any movement plays
    clearBadge();
    var i = scanIndex(list);
    if (i < 0) { goTo(dir > 0 ? 0 : n - 1); moveSound(); return; }
    var next = i + dir;
    if (next >= n || next < 0) {
      if (prefs.ends === "stop") { bumpSound(); flashEl(list[i], "end"); return; }
      next = (next + n) % n;
      goTo(next);
      loopSound(dir); flashEl(list[next], "loop");
      return;
    }
    goTo(next); moveSound();
  }
  function select() {
    var list = scanList();
    if (!list.length) { press(); return; }
    var i = scanIndex(list);
    if (i < 0) { if (stepMode()) { goTo(0); moveSound(); return; } press(); return; }
    var el = list[i];
    // Keep the light where it is while the game picks (one movement: for a few seconds).
    if (!stepMode()) { stayUntil = performance.now() + clamp(Number(prefs.stay) || 0, 0, 15) * 1000; }
    try { scanner.select(); } catch (e) { /* ignore */ }
    setTimeout(function () {
      var now = scanList(), j = now.indexOf(el);
      if (j < 0) { lastSel = null; selCount = 0; clearBadge(); resumeGame(); return; }
      if (scanIndex(now) !== j) goTo(j); // the light stays on the same choice
      selCount = lastSel === el ? selCount + 1 : 1; lastSel = el;
      if (selCount >= 2) { againSound(selCount); showBadge(el, selCount); }
      if (!stepMode()) {
        clearTimeout(stayTimer);
        stayTimer = setTimeout(function () { clearBadge(); lastSel = null; resumeGame(); }, Math.max(0, stayUntil - performance.now()));
      }
    }, 0);
  }
  function act(role) {
    if (chooserOpen) return;
    var now = performance.now();
    if (now - lastPress < 250) return;
    lastPress = now;
    flash(role);
    if (role === "fwd") step(1);
    else if (role === "back") step(-1);
    else if (scanner) select();
    else press();
  }

  /* ---------- Look ---------- */
  var CSS = [
    ".fsw{position:fixed;left:12px;bottom:12px;z-index:2147483000;display:flex;align-items:center;gap:8px;max-width:calc(100vw - 24px);",
    "padding:8px;border-radius:18px;background:rgba(20,26,40,.9);color:#fff;font:600 15px/1.2 system-ui,-apple-system,'Segoe UI',sans-serif;",
    "box-shadow:0 4px 18px rgba(0,0,0,.35);-webkit-user-select:none;user-select:none;touch-action:manipulation}",
    ".fsw[hidden],.fsw-dlg[hidden],.fsw-box [hidden],.fsw [hidden]{display:none!important}",
    ".fsw.is-yes{box-shadow:0 0 0 5px #ffd84d,0 4px 18px rgba(0,0,0,.35)}",
    ".fsw-cam{width:72px;height:54px;border-radius:10px;overflow:hidden;background:#000;flex:none}",
    ".fsw-cam video{width:100%;height:100%;object-fit:cover;display:block}",
    ".fsw.no-video .fsw-cam{display:none}",
    ".fsw-mid{display:flex;flex-direction:column;gap:4px;min-width:0;width:160px}",
    ".fsw-status{font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    ".fsw-meter{display:flex;align-items:center;gap:6px}",
    ".fsw-meter b{font-size:11px;font-weight:700;width:42px;flex:none;opacity:.85}",
    ".fsw-meter.is-hit b{color:#ffd84d;opacity:1}",
    ".fsw-track{position:relative;flex:1;height:9px;border-radius:5px;background:rgba(255,255,255,.22);overflow:hidden}",
    ".fsw-fill{position:absolute;left:0;top:0;bottom:0;width:0;background:#7cc4ff;border-radius:5px}",
    ".fsw-fill.on{background:#ffd84d}",
    ".fsw-hold .fsw-fill{background:#6ee7a1}",
    ".fsw-line{position:absolute;top:-2px;bottom:-2px;width:3px;margin-left:-1px;background:#fff}",
    ".fsw-btn{appearance:none;border:0;border-radius:12px;min-width:44px;min-height:44px;padding:0 10px;background:rgba(255,255,255,.16);",
    "color:#fff;font:inherit;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;flex:none}",
    ".fsw-btn:focus-visible{outline:3px solid #ffd84d;outline-offset:2px}",
    ".fsw-btn svg{width:22px;height:22px}",
    ".fsw.is-collapsed .fsw-cam,.fsw.is-collapsed .fsw-mid,.fsw.is-collapsed .fsw-start,.fsw.is-collapsed .fsw-change,.fsw.is-collapsed .fsw-camsw{display:none}",
    ".fsw.is-collapsed{padding:5px;border-radius:50%}",
    ".fsw-dot{display:none;width:12px;height:12px;border-radius:50%;background:#888}",
    ".fsw.is-collapsed .fsw-dot{display:block}.fsw.is-on .fsw-dot{background:#6ee7a1}",
    ".fsw-dlg{position:fixed;inset:0;z-index:2147483001;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.55)}",
    ".fsw-box{background:#fff;color:#1d2433;border-radius:20px;max-width:560px;width:100%;max-height:calc(100vh - 32px);overflow:auto;padding:20px;",
    "font:16px/1.4 system-ui,-apple-system,'Segoe UI',sans-serif;box-shadow:0 10px 40px rgba(0,0,0,.4)}",
    ".fsw-box h2{margin:0 0 6px;font-size:22px}.fsw-box h3{margin:14px 0 6px;font-size:17px}.fsw-box p{margin:0 0 10px;color:#3c4a66}",
    ".fsw-list{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:0 0 10px}",
    "@media (max-width:480px){.fsw-list{grid-template-columns:1fr}}",
    ".fsw-opt{appearance:none;border:3px solid #c9d3e6;border-radius:14px;background:#f5f7fb;color:#1d2433;font:600 16px/1.2 inherit;",
    "font-family:inherit;min-height:52px;padding:8px 12px;text-align:left;cursor:pointer}",
    ".fsw-opt small{display:block;font-weight:500;font-size:13px;color:#3c4a66;margin-top:2px}",
    ".fsw-opt[aria-pressed=true]{border-color:#1f6feb;background:#e3eeff}",
    ".fsw-opt:focus-visible,.fsw-close:focus-visible,.fsw-box select:focus-visible{outline:3px solid #1f6feb;outline-offset:2px}",
    ".fsw-field{display:grid;grid-template-columns:90px 1fr;align-items:center;gap:8px;margin:0 0 8px}",
    ".fsw-field label{font-weight:700}",
    ".fsw-box select{font:inherit;min-height:46px;border:2px solid #9aa8c4;border-radius:12px;padding:4px 10px;background:#fff;color:#1d2433;width:100%}",
    ".fsw-check{display:flex;gap:10px;align-items:center;margin:0 0 8px;font-weight:600}.fsw-check input{width:24px;height:24px}",
    ".fsw-warn{background:#fff3cd;border:2px solid #b7791f;border-radius:12px;padding:8px 12px;color:#5c3b00;font-weight:600;margin:0 0 10px}",
    ".fsw-row{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;margin-top:8px}",
    ".fsw-links{display:flex;flex-direction:column;gap:4px}",
    ".fsw-close{appearance:none;border:0;border-radius:14px;background:#1f6feb;color:#fff;font:700 17px/1 inherit;font-family:inherit;min-height:48px;padding:0 22px;cursor:pointer}",
    ".fsw-box a{color:#1f4fbf;font-weight:600}",
    ".fsw-ring{position:fixed;z-index:2147482999;pointer-events:none;border-radius:16px;border:6px solid #ffd84d;box-shadow:0 0 0 4px #1d2433,0 0 24px 8px rgba(255,216,77,.8)}",
    ".fsw-ring.loop{animation:fsw-pulse .3s ease-in-out 3}.fsw-ring.end{border-color:#ff8a65;animation:fsw-shake .35s ease-in-out 1}",
    "@keyframes fsw-pulse{50%{transform:scale(1.08);opacity:.55}}",
    "@keyframes fsw-shake{25%{transform:translateX(-8px)}75%{transform:translateX(8px)}}",
    ".fsw-badge{position:fixed;z-index:2147482999;pointer-events:none;min-width:44px;height:44px;padding:0 10px;border-radius:22px;",
    "background:#1d2433;color:#ffd84d;border:3px solid #ffd84d;font:800 22px/38px system-ui,-apple-system,sans-serif;text-align:center}",
    "@media (prefers-reduced-motion:reduce){.fsw-ring.loop,.fsw-ring.end{animation:none}}",
    "@media (forced-colors:active){.fsw,.fsw-box{border:2px solid CanvasText}.fsw-fill{background:Highlight}.fsw-ring{border-color:Highlight}}",
    "@media print{.fsw,.fsw-dlg,.fsw-ring,.fsw-badge{display:none!important}}"
  ].join("");
  function addCss() {
    if (document.getElementById("fsw-css")) return;
    var s = document.createElement("style"); s.id = "fsw-css"; s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
  }
  var ICON_CAM = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-2h6l2 2h3v11H4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 13a3 3 0 0 1 5.2-2M15 13a3 3 0 0 1-5.2 2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M14.6 9.2v1.9h-1.9M9.4 16.8v-1.9h1.9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var ICON_MIN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  // Taps on the switch's own buttons must not also reach the game underneath.
  function keepToSelf(node) {
    ["pointerdown", "pointerup", "mousedown", "mouseup", "touchstart", "touchend", "click", "keydown", "keyup"].forEach(function (t) {
      node.addEventListener(t, function (e) { if (!e.__faceSwitch) e.stopPropagation(); });
    });
  }

  // A ring around a choice: going round (pulses) or the end of the list (a shake).
  function flashEl(target, kind) {
    if (!target || !target.getBoundingClientRect) return;
    addCss();
    var r = target.getBoundingClientRect(), ring = el("div", "fsw-ring " + kind);
    ring.setAttribute("aria-hidden", "true");
    ring.style.left = (r.left - 8) + "px"; ring.style.top = (r.top - 8) + "px";
    ring.style.width = (r.width + 16) + "px"; ring.style.height = (r.height + 16) + "px";
    document.body.appendChild(ring);
    setTimeout(function () { ring.remove(); }, 1000);
  }
  // "x2", "x3"... on a choice picked again and again.
  var badge = null, badgeEl = null, badgeRaf = 0;
  function placeBadge() {
    if (!badge || !badgeEl) return;
    if (!document.contains(badgeEl)) { clearBadge(); return; }
    var r = badgeEl.getBoundingClientRect();
    badge.style.left = Math.max(4, Math.min(window.innerWidth - 60, r.right - 30)) + "px";
    badge.style.top = Math.max(4, r.top - 16) + "px";
    badgeRaf = requestAnimationFrame(placeBadge);
  }
  function showBadge(target, n) {
    addCss();
    if (!badge) { badge = el("div", "fsw-badge"); badge.setAttribute("aria-hidden", "true"); document.body.appendChild(badge); }
    badge.textContent = "×" + n; badgeEl = target; badge.hidden = false;
    cancelAnimationFrame(badgeRaf); placeBadge();
    announce(n + " times");
  }
  function clearBadge() { cancelAnimationFrame(badgeRaf); badgeEl = null; if (badge) badge.hidden = true; }
  var live = null;
  function announce(text) {
    if (!live) { live = el("div"); live.setAttribute("aria-live", "polite"); live.style.cssText = "position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)"; document.body.appendChild(live); }
    live.textContent = ""; setTimeout(function () { live.textContent = text; }, 50);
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
    ui.mid = el("div", "fsw-mid");
    ui.status = el("div", "fsw-status"); ui.status.setAttribute("role", "status"); ui.status.setAttribute("aria-live", "polite");
    ui.meters = el("div");
    ui.mid.appendChild(ui.status); ui.mid.appendChild(ui.meters);
    ui.start = el("button", "fsw-btn fsw-start", "Start"); ui.start.type = "button";
    // Switch camera (shown when two or more cameras are plugged in, e.g. a USB webcam)
    ui.camsw = el("button", "fsw-btn fsw-camsw", ICON_CAM); ui.camsw.type = "button"; ui.camsw.hidden = true;
    ui.camsw.setAttribute("aria-label", "Switch camera");
    ui.change = el("button", "fsw-btn fsw-change", "Change"); ui.change.type = "button";
    ui.change.setAttribute("aria-label", "Change the face or sound switch"); ui.change.setAttribute("aria-haspopup", "dialog");
    ui.min = el("button", "fsw-btn fsw-min", '<span class="fsw-dot" aria-hidden="true"></span>' + ICON_MIN); ui.min.type = "button";
    root.appendChild(cam); root.appendChild(ui.mid); root.appendChild(ui.start); root.appendChild(ui.camsw); root.appendChild(ui.change); root.appendChild(ui.min);
    keepToSelf(root);
    ui.start.addEventListener("click", function (e) {
      if (e.detail > 0) ui.start.blur();
      if (anyRunning()) stopAll(); else startNow();
    });
    ui.camsw.addEventListener("click", function (e) {
      if (e.detail > 0) ui.camsw.blur();
      var p = primaryDet();
      if (!p) return;
      p.det.nextCamera().then(function (n) { if (n) announce("Camera: " + camName(n)); });
    });
    ui.change.addEventListener("click", function () { openChooser(ui.change); });
    ui.min.addEventListener("click", function (e) { if (e.detail > 0) ui.min.blur(); setCollapsed(!collapsed); });
    (document.body || document.documentElement).appendChild(root);
    setCollapsed(false);
  }
  // One meter per movement: how much of it, the line it must pass, and the hold.
  function buildMeters() {
    ui.meters.innerHTML = "";
    var many = dets.length > 1;
    dets.forEach(function (d) {
      var row = el("div", "fsw-meter"); row.setAttribute("aria-hidden", "true");
      if (many) row.appendChild(el("b", "", ROLE_NAMES[d.role]));
      var tr = el("div", "fsw-track"), fill = el("div", "fsw-fill"), line = el("div", "fsw-line");
      tr.appendChild(fill); tr.appendChild(line); row.appendChild(tr);
      var col = el("div"); col.style.cssText = "flex:1;display:flex;flex-direction:column;gap:3px";
      if (!many) {
        var t2 = el("div", "fsw-track fsw-hold"), hold = el("div", "fsw-fill"); t2.appendChild(hold);
        col.appendChild(tr); col.appendChild(t2); row.appendChild(col); d.hold = hold;
      } else {
        // The bar fills with the movement; it turns green as it is held.
        d.hold = null;
      }
      d.row = row; d.fill = fill; d.line = line;
      ui.meters.appendChild(row);
    });
  }
  function setCollapsed(on) {
    collapsed = !!on;
    root.classList.toggle("is-collapsed", collapsed);
    ui.min.setAttribute("aria-label", collapsed ? "Show the face or sound switch" : "Make the face or sound switch small");
    ui.min.setAttribute("aria-expanded", collapsed ? "false" : "true");
    ui.min.querySelector("svg").style.transform = collapsed ? "scaleX(-1)" : "";
  }
  var flashTimer = 0, lastAct = "", lastActAt = 0;
  function flash(role) {
    if (!root) return;
    root.classList.add("is-yes"); clearTimeout(flashTimer);
    lastAct = role; lastActAt = performance.now();
    dets.forEach(function (d) { if (d.row) d.row.classList.toggle("is-hit", d.role === role); });
    flashTimer = setTimeout(function () { root.classList.remove("is-yes"); dets.forEach(function (d) { if (d.row) d.row.classList.remove("is-hit"); }); }, 600);
  }
  var lastText = "";
  function setStatus(text) { if (ui.status && text !== lastText) { lastText = text; ui.status.textContent = text; } }
  function info(d) { return d && d.det ? d.det.gestureInfo() : { watch: "", meter: "" }; }
  function onUpdate(d, st) {
    if (!root || !d.fill) return;
    d.st = st;
    d.fill.style.width = Math.round(st.level * 100) + "%";
    d.fill.classList.toggle("on", st.level >= st.threshold);
    if (!d.hold) d.fill.style.background = st.hold >= 1 ? "#6ee7a1" : "";
    d.line.style.left = (st.threshold * 100).toFixed(1) + "%";
    if (d.hold) d.hold.style.width = Math.round(st.hold * 100) + "%";
    if (d.primary || d.mic) paintStatus();
  }
  // Browsers keep a page's sound off until a real tap, click or key. A face or sound switch is not a
  // real one, so until an adult taps once, game sounds (and videos with sound) stay quiet.
  function soundsAsleep() {
    var w = window.AudioWake, list = w && w.contexts;
    if (!list || !list.length) return false;
    if (navigator.userActivation && navigator.userActivation.hasBeenActive) return false;
    for (var i = 0; i < list.length; i++) if (list[i].state === "suspended") return true;
    return false;
  }
  function paintStatus() {
    var main = dets.filter(function (d) { return d.primary || (d.mic && !dets.some(function (x) { return x.primary; })); })[0] || dets[0];
    if (!main || !main.st) return;
    var st = main.st, mic = !!main.mic, many = dets.length > 1;
    var text = st.phase === "off" ? (mic ? "Microphone off" : "Camera off")
      : st.phase === "loading" ? "Starting…"
      : st.phase === "waiting" ? (mic ? "Not listening during game sounds" : "Wait…")
      : !mic && !st.face ? "Looking for a face"
      : !many && st.phase === "blocked" ? "Head moved, not counted"
      : !many && st.phase === "holding" ? info(main).meter + "…"
      : many ? (performance.now() - lastActAt < 1200 ? ROLE_NAMES[lastAct] + "!" : "Watching")
      : info(main).watch;
    if (mic && actx && actx.state !== "running") text = "Tap the screen once to start listening";
    else if (soundsAsleep() && st.phase !== "holding" && st.phase !== "yes" && st.phase !== "blocked" && !(many && performance.now() - lastActAt < 1200)) text = "Tap the screen once to turn the sound on";
    if (clashText && performance.now() - clashAt < 4000) text = clashText;
    setStatus(text);
    root.classList.toggle("is-on", st.phase !== "off" && st.phase !== "loading");
  }
  function onStatus(d, text, kind) {
    if (d.primary) paintCams();
    if (ui.start) {
      var on = anyRunning();
      ui.start.textContent = on ? "Stop" : "Start";
      ui.start.setAttribute("aria-label", (on ? "Stop the " : "Start the ") + (dets.every(function (x) { return x.mic; }) ? "microphone" : "camera"));
      ui.start.disabled = kind === "loading";
    }
    if (kind === "error" || kind === "loading" || kind === "stopped") setStatus(text);
  }

  /* ---------- The detectors (Blink Yes) ----------
     One camera for all the face movements: the first one runs the camera and face tracking, the
     others watch the same measurements. Any sound uses the microphone on its own. */
  var loading = null;
  function loadDetector() {
    if (window.LongBlink) return Promise.resolve(window.LongBlink);
    if (loading) return loading;
    loading = new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = new URL("../blink/js/longblink.js?v=20261203b", SCRIPT).href;
      s.onload = function () { window.LongBlink ? resolve(window.LongBlink) : reject(new Error("no detector")); };
      s.onerror = function () { loading = null; reject(new Error("The face switch could not load. Check the internet connection.")); };
      document.head.appendChild(s);
    });
    return loading;
  }
  // Two movements counted at the same moment: the movements are too alike. Neither counts.
  var fired = {}, clashText = "", clashAt = 0;
  function onYes(d) {
    var t = performance.now();
    var other = dets.filter(function (x) { return x !== d && fired[x.role] && t - fired[x.role] < 450; })[0];
    fired[d.role] = t;
    if (other) {
      clashText = NAMES[d.g] + " and " + NAMES[other.g].toLowerCase() + " came together. Not counted.";
      clashAt = t; setStatus(clashText);
      clearTimeout(d.pendingAct); clearTimeout(other.pendingAct);
      return;
    }
    // Wait a moment in case another movement comes with it (then it's a clash).
    d.pendingAct = setTimeout(function () { act(d.role); }, dets.length > 1 ? 200 : 0);
  }
  function makeDetectors(LB) {
    if (dets.length) return;
    try { LB.preload().catch(function () {}); } catch (e) { /* ignore */ }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (AC && !actx) { try { actx = new AC(); } catch (e) { actx = null; } } // audio-wake starts it on the first tap
    var listening = function () {
      if (chooserOpen || document.hidden) return false;
      try { return listeningFn ? listeningFn() !== false : true; } catch (e) { return true; }
    };
    var hasPrimary = false;
    roles().forEach(function (r) {
      var mic = r.g === "sound", primary = !mic && !hasPrimary;
      if (primary) hasPrimary = true;
      var d = { role: r.role, g: r.g, mic: mic, primary: primary };
      d.det = LB.create({
        video: primary ? ui.video : null,
        gesture: r.g,                     // this tab's choice (the Blink Yes page keeps its own)
        yesSound: false,                  // the game answers with its own sound
        audioContext: function () { return actx; },
        onYes: function () { onYes(d); },
        onUpdate: function (st) { onUpdate(d, st); },
        onStatus: function (text, kind) { if (d.primary || d.mic) onStatus(d, text, kind); },
        pageSound: pageSound,
        listening: listening,
        onCameras: primary ? function (list, inUse) { cams = list.filter(function (c) { return c.deviceId; }); camInUse = inUse || ""; paintCams(); } : null,
        onMeasure: primary ? function (m, t) { dets.forEach(function (x) { if (!x.primary && !x.mic) x.det.feed(m ? Object.assign({}, m) : null, t); }); } : null
      });
      dets.push(d);
    });
    buildMeters();
  }
  /* ---------- Which camera (a USB webcam as well as the built-in one) ----------
     The choice is the same one Blink Yes, Shape Explorer and Drawn To Sound use (remembered on this
     device in ag-long-blink). Plugging the chosen camera in switches to it. */
  var cams = [], camInUse = "";
  function primaryDet() { return dets.filter(function (d) { return d.primary; })[0] || null; }
  function camName(d) {
    var i = cams.indexOf(d);
    return ((d && d.label) || "").replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, "") || "Camera " + (i + 1);
  }
  function savedCamera() {
    try { return (JSON.parse(localStorage.getItem("ag-long-blink")) || {}).camera || ""; } catch (e) { return ""; }
  }
  function saveCamera(id) {
    try { var s = JSON.parse(localStorage.getItem("ag-long-blink")) || {}; s.camera = id || ""; localStorage.setItem("ag-long-blink", JSON.stringify(s)); } catch (e) { /* ignore */ }
  }
  // Before the camera starts, ask the browser for the list (names show once the camera was allowed).
  function refreshCams() {
    var md = navigator.mediaDevices;
    if (!md || !md.enumerateDevices) return;
    md.enumerateDevices().then(function (d) {
      var list = d.filter(function (x) { return x.kind === "videoinput" && x.deviceId; });
      if (list.length || !cams.length) { cams = list; paintCams(); }
    }).catch(function () {});
  }
  function paintCams() {
    var p = primaryDet(), on = !!(p && p.det.isRunning());
    if (ui.camsw) ui.camsw.hidden = !(on && cams.length > 1);
    if (!ui.cam) return;
    var chosen = camInUse || savedCamera();
    ui.cam.innerHTML = "";
    cams.forEach(function (c) { var o = el("option"); o.value = c.deviceId; o.textContent = camName(c); ui.cam.appendChild(o); });
    if (cams.some(function (c) { return c.deviceId === chosen; })) ui.cam.value = chosen;
    var usesCam = draft && draft.mode !== "off" && (draft.mode === "one" ? draft.one !== "sound" : [draft.fwd, draft.back, draft.sel].some(function (g) { return g && g !== "sound"; }));
    ui.camPart.hidden = !usesCam;
    ui.camField.hidden = cams.length < 2;
    ui.camNote.textContent = cams.length > 1 ? "Plug in a USB webcam and it shows up here. The choice is remembered on this device."
      : cams.length === 1 ? "Only one camera found. Plug in a USB webcam and it shows up here."
      : "Press Start on the switch (or Done) and allow the camera. Then the cameras show up here.";
  }
  function anyRunning() { return dets.some(function (d) { return (d.primary || d.mic) && d.det.isRunning(); }); }
  function stopAll() { dets.forEach(function (d) { if ((d.primary || d.mic) && d.det.isRunning()) d.det.stop(); }); }
  function showVideoPref() {
    var p = dets.filter(function (d) { return d.primary; })[0];
    root.classList.toggle("no-video", !p || (p.det.settings && p.det.settings.showVideo === false));
  }
  function startNow() {
    if (!cfg) return Promise.resolve();
    setStatus("Starting…");
    return loadDetector().then(function (LB) {
      makeDetectors(LB); showVideoPref();
      return Promise.all(dets.map(function (d) {
        d.det.reload();
        if (!(d.primary || d.mic) || d.det.isRunning()) return null;
        return d.det.start();
      }));
    }).catch(function (err) {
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
      if (cfg && !anyRunning()) startNow();
    }
    document.addEventListener("pointerdown", go, true);
    document.addEventListener("keydown", go, true);
  }

  /* ---------- Chooser (for the adult) ---------- */
  var returnFocus = null, draft = null;
  function gestureSelect(id, withNone) {
    var s = el("select"); s.id = id;
    if (withNone) { var o0 = el("option"); o0.value = ""; o0.textContent = "None (Forward goes round)"; s.appendChild(o0); }
    ORDER.forEach(function (g) { var o = el("option"); o.value = g; o.textContent = NAMES[g]; s.appendChild(o); });
    return s;
  }
  function field(label, control) {
    var f = el("div", "fsw-field"), l = el("label"); l.textContent = label; l.htmlFor = control.id;
    f.appendChild(l); f.appendChild(control); return f;
  }
  function buildChooser() {
    if (chooser) return;
    addCss();
    chooser = el("div", "fsw-dlg");
    chooser.hidden = true;
    var box = el("div", "fsw-box");
    box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-labelledby", "fsw-title");
    box.innerHTML = '<h2 id="fsw-title" tabindex="-1">Face or sound switch</h2>' +
      '<p>Face movements or a sound work like switches. The camera picture or sound stays on this device and is never recorded or saved. It stays on until this tab is closed.</p>';
    var modes = el("div", "fsw-list"); modes.setAttribute("role", "group"); modes.setAttribute("aria-label", "How it works");
    [["off", "Off", "No face or sound switch"],
     ["one", "One movement", "The choices light up by themselves. The movement picks the lit one."],
     ["step", "Move and pick", "One movement for Forward, one for Back, one for Select."]].forEach(function (m) {
      var b = el("button", "fsw-opt"); b.type = "button"; b.dataset.mode = m[0];
      b.innerHTML = m[1] + "<small>" + m[2] + "</small>";
      b.addEventListener("click", function () { draft.mode = m[0]; paintChooser(); });
      modes.appendChild(b);
    });
    box.appendChild(modes);

    // One movement
    ui.onePart = el("div");
    ui.onePart.appendChild(el("h3", "", "The movement"));
    var list = el("div", "fsw-list"); list.setAttribute("role", "group"); list.setAttribute("aria-label", "The movement");
    ORDER.forEach(function (g) {
      var b = el("button", "fsw-opt"); b.type = "button"; b.dataset.g = g;
      b.textContent = NAMES[g];
      b.addEventListener("click", function () { draft.one = g; paintChooser(); });
      list.appendChild(b);
    });
    ui.onePart.appendChild(list);
    var stay = el("select"); stay.id = "fsw-stay";
    [[0, "Moves on straight away"], [2, "2 seconds"], [3, "3 seconds"], [5, "5 seconds"], [8, "8 seconds"]].forEach(function (o) {
      var op = el("option"); op.value = String(o[0]); op.textContent = o[1]; stay.appendChild(op);
    });
    stay.addEventListener("change", function () { draft.stay = Number(stay.value); });
    ui.stay = stay;
    var speed = el("select"); speed.id = "fsw-speed";
    [[0, "The game's own setting"], [1, "1 second"], [1.5, "1.5 seconds"], [2, "2 seconds"], [2.5, "2.5 seconds"], [3, "3 seconds"], [4, "4 seconds"], [5, "5 seconds"], [7, "7 seconds"], [10, "10 seconds"]].forEach(function (o) {
      var op = el("option"); op.value = String(o[0]); op.textContent = o[1]; speed.appendChild(op);
    });
    speed.addEventListener("change", function () { draft.speed = Number(speed.value); });
    ui.speed = speed;
    var spf = field("Light moves every", speed); spf.style.gridTemplateColumns = "120px 1fr";
    ui.onePart.appendChild(spf);
    var sf = field("After a pick", stay); sf.style.gridTemplateColumns = "120px 1fr";
    ui.onePart.appendChild(sf);
    ui.onePart.appendChild(el("p", "", "After a pick the light stays on that choice for this long, so another pick adds one more."));
    box.appendChild(ui.onePart);

    // Move and pick
    ui.stepPart = el("div");
    ui.stepPart.appendChild(el("h3", "", "The movements"));
    ui.fwd = gestureSelect("fsw-fwd"); ui.back = gestureSelect("fsw-back", true); ui.sel = gestureSelect("fsw-sel");
    ui.stepPart.appendChild(field("Forward", ui.fwd));
    ui.stepPart.appendChild(field("Back", ui.back));
    ui.stepPart.appendChild(field("Select", ui.sel));
    [["fwd", ui.fwd], ["back", ui.back], ["sel", ui.sel]].forEach(function (p) {
      p[1].addEventListener("change", function () { draft[p[0]] = p[1].value; paintChooser(); });
    });
    ui.warn = el("div", "fsw-warn"); ui.warn.setAttribute("role", "alert");
    ui.stepPart.appendChild(ui.warn);
    var ends = el("select"); ends.id = "fsw-ends";
    [["wrap", "Go round (a sound and a flash)"], ["stop", "Stop at the ends (a bump)"]].forEach(function (o) {
      var op = el("option"); op.value = o[0]; op.textContent = o[1]; ends.appendChild(op);
    });
    ends.addEventListener("change", function () { draft.ends = ends.value; });
    ui.ends = ends;
    var ef = field("At the ends", ends); ef.style.gridTemplateColumns = "120px 1fr";
    ui.stepPart.appendChild(ef);
    ui.stepPart.appendChild(el("p", "", "After Select the light stays on that choice, so Select again adds one more."));
    var swapLab = el("label", "fsw-check"), swap = el("input"); swap.type = "checkbox"; swap.id = "fsw-swap";
    swapLab.appendChild(swap); swapLab.appendChild(document.createTextNode("Left and right are the wrong way round (swap them)"));
    swap.addEventListener("change", function () { draft.swap = swap.checked; });
    ui.swap = swap; ui.swapLab = swapLab;
    ui.stepPart.appendChild(swapLab);
    box.appendChild(ui.stepPart);

    ui.camPart = el("div");
    ui.camPart.appendChild(el("h3", "", "Camera"));
    ui.cam = el("select"); ui.cam.id = "fsw-camera";
    ui.camField = field("Use", ui.cam); ui.camField.style.gridTemplateColumns = "120px 1fr";
    ui.camPart.appendChild(ui.camField);
    ui.camNote = el("p");
    ui.camPart.appendChild(ui.camNote);
    ui.cam.addEventListener("change", function () {
      var id = ui.cam.value, p = primaryDet();
      if (p) p.det.useCamera(id); else saveCamera(id);
    });
    box.appendChild(ui.camPart);

    ui.tunePart = el("div");
    box.appendChild(ui.tunePart);

    var row = el("div", "fsw-row");
    ui.links = el("div", "fsw-links");
    var close = el("button", "fsw-close", "Done"); close.type = "button";
    close.addEventListener("click", closeChooser);
    ui.close = close;
    row.appendChild(ui.links); row.appendChild(close);
    box.appendChild(row);
    chooser.appendChild(box);
    keepToSelf(chooser);
    chooser.addEventListener("click", function (e) { if (e.target === chooser) closeChooser(); });
    chooser.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { e.preventDefault(); closeChooser(); }
      else if (e.key === "Tab") {
        var f = Array.prototype.filter.call(chooser.querySelectorAll("button, a[href], select, input"), function (x) { return x.offsetParent !== null; });
        var first = f[0], last = f[f.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === box.querySelector("h2"))) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
    (document.body || document.documentElement).appendChild(chooser);
  }
  function stepProblem(d) {
    var picked = [["Forward", d.fwd], ["Back", d.back], ["Select", d.sel]].filter(function (p) { return p[1]; });
    for (var i = 0; i < picked.length; i++) for (var j = i + 1; j < picked.length; j++) {
      var a = picked[i], b = picked[j];
      if (a[1] === b[1]) return a[0] + " and " + b[0] + " are the same movement. Choose a different one for each.";
      if ((CLASH[a[1]] || []).indexOf(b[1]) >= 0) return a[0] + " (" + NAMES[a[1]].toLowerCase() + ") and " + b[0] + " (" + NAMES[b[1]].toLowerCase() + ") would set each other off. Choose movements that are further apart.";
    }
    return "";
  }
  function calibLink(g, label) {
    var a = el("a"); a.target = "_blank"; a.rel = "noopener";
    a.href = new URL("../blink/?gesture=" + g, SCRIPT).href;
    a.textContent = label;
    return a;
  }
  function paintChooser() {
    var d = draft;
    chooser.querySelectorAll(".fsw-opt[data-mode]").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.mode === d.mode ? "true" : "false"); });
    chooser.querySelectorAll(".fsw-opt[data-g]").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.g === d.one ? "true" : "false"); });
    ui.onePart.hidden = d.mode !== "one";
    ui.stepPart.hidden = d.mode !== "step";
    ui.fwd.value = d.fwd; ui.back.value = d.back || ""; ui.sel.value = d.sel;
    ui.ends.value = d.ends; ui.stay.value = String(d.stay); ui.swap.checked = !!d.swap; ui.speed.value = String(d.speed || 0);
    var sides = [d.fwd, d.back, d.sel].some(function (g) { return g === "turnL" || g === "turnR"; });
    ui.swapLab.hidden = !sides;
    var prob = d.mode === "step" ? stepProblem(d) : "";
    ui.warn.textContent = prob || "Try each movement once: the panel in the corner says Forward, Back or Select. If two count together, it says so and neither counts.";
    ui.warn.style.background = prob ? "" : "#eef4ff"; ui.warn.style.borderColor = prob ? "" : "#9aa8c4"; ui.warn.style.color = prob ? "" : "#1d2433";
    ui.close.textContent = prob ? "Fix the movements first" : "Done";
    ui.close.disabled = !!prob;
    paintCams();
    ui.links.innerHTML = "";
    if (d.mode === "one") ui.links.appendChild(calibLink(d.one, "Calibrate and change sensitivity (Blink Yes page)"));
    else if (d.mode === "step") {
      ui.links.appendChild(el("span", "", "Calibrate on the Blink Yes page:"));
      [["Forward", d.fwd], ["Back", d.back], ["Select", d.sel]].forEach(function (p) { if (p[1]) ui.links.appendChild(calibLink(p[1], p[0] + ": " + NAMES[p[1]].toLowerCase())); });
    }
  }
  /* ---------- Fine-tune (hold time, sensitivity, calibrate) ----------
     The same settings as the Blink Yes page (shared by every game on this device). Shown for the
     movements that are on now. */
  var calBusy = false;
  function paintTune() {
    var part = ui.tunePart;
    part.innerHTML = "";
    if (!dets.length) {
      if (draft.mode !== "off") part.appendChild(el("p", "", "Press Done to start. Then open this again (Change) to set the hold time and sensitivity, or to calibrate."));
      return;
    }
    part.appendChild(el("h3", "", "Fine-tune"));
    part.appendChild(el("p", "", "Shared with the Blink Yes page and every game on this device."));
    dets.forEach(function (d, k) {
      var det = d.det, G = det.gestureInfo(), C = det.config(), mic = !!G.mic;
      var box = el("div"); box.style.cssText = "border:2px solid #c9d3e6;border-radius:14px;padding:10px 12px;margin:0 0 10px";
      box.appendChild(el("h3", "", (dets.length > 1 ? ROLE_NAMES[d.role] + ": " : "") + NAMES[d.g]));
      box.firstChild.style.margin = "0 0 6px";
      // Hold time
      var hold = el("input"); hold.type = "range"; hold.id = "fsw-hold-" + k;
      hold.min = String(G.minHold || 0.1); hold.max = "3"; hold.step = "0.1";
      hold.value = String(Number(C.hold) || G.hold);
      var holdOut = el("output"); var showHold = function () { holdOut.textContent = Number(hold.value).toFixed(1) + " s"; };
      showHold();
      hold.addEventListener("input", function () { showHold(); det.config().hold = Number(hold.value); det.save(); });
      var hl = el("div", "fsw-field"); hl.style.gridTemplateColumns = "120px 1fr 52px";
      var hlab = el("label"); hlab.htmlFor = hold.id; hlab.textContent = mic ? "Sound for at least" : "Hold for at least";
      hl.appendChild(hlab); hl.appendChild(hold); hl.appendChild(holdOut);
      box.appendChild(hl);
      // Sensitivity (face) or loudness needed (sound)
      var sens = el("input"); sens.type = "range"; sens.id = "fsw-sens-" + k;
      var sensOut = el("output"), showSens;
      if (mic) {
        sens.min = "5"; sens.max = "95"; sens.step = "1"; sens.value = String(Math.round(det.line() * 100));
        showSens = function () { sensOut.textContent = sens.value + "%"; };
        sens.addEventListener("input", function () { showSens(); det.setLine(Number(sens.value) / 100); });
      } else {
        sens.min = "1"; sens.max = "10"; sens.step = "1"; sens.value = String(Number(C.sensitivity) || 5);
        showSens = function () { sensOut.textContent = sens.value; };
        sens.addEventListener("input", function () { showSens(); det.config().sensitivity = Number(sens.value); det.save(); });
      }
      showSens();
      var sl = el("div", "fsw-field"); sl.style.gridTemplateColumns = "120px 1fr 52px";
      var slab = el("label"); slab.htmlFor = sens.id; slab.textContent = mic ? "Loudness needed" : "Sensitivity";
      sl.appendChild(slab); sl.appendChild(sens); sl.appendChild(sensOut);
      box.appendChild(sl);
      box.appendChild(el("p", "", mic ? "Lower counts quieter sounds. Higher ignores more room noise." : "Higher counts a smaller movement. Lower it if it counts by mistake."));
      // Calibrate
      var cal = el("button", "fsw-opt", "Calibrate"); cal.type = "button"; cal.style.minHeight = "46px";
      var msg = el("p"); msg.setAttribute("aria-live", "polite"); msg.style.fontWeight = "600";
      var c0 = d.g === "blink" ? det.settings.calib : C.calib;
      msg.textContent = c0 && c0.at ? "Calibrated " + new Date(c0.at).toLocaleDateString() + "." : "Not calibrated yet (typical settings).";
      cal.addEventListener("click", function () { calibrate(d, msg, cal, hold, showHold, sens, showSens); });
      box.appendChild(cal); box.appendChild(msg);
      part.appendChild(box);
    });
  }
  function calibrate(d, msg, btn, hold, showHold, sens, showSens) {
    if (calBusy) return;
    var det = d.det, G = det.gestureInfo(), mic = !!G.mic;
    var feeder = d.mic ? d : dets.filter(function (x) { return x.primary; })[0];
    calBusy = true; btn.disabled = true;
    var ready = feeder && feeder.det.isRunning() ? Promise.resolve() : startNow();
    var openRes = null;
    ready.then(function () {
      msg.textContent = "Step 1 of 2 (3 seconds): " + G.restHelp;
      return det.calibrateOpen(3000);
    }).then(function (r) {
      if (!r.ok) throw new Error(mic ? "That didn't work. Try again." : "The face was not seen clearly. Move the camera so the whole face shows, then try again.");
      openRes = r;
      msg.textContent = "Step 2 of 2 (8 seconds): " + G.doHelp;
      return det.calibrateClosed(r, 8000);
    }).then(function (r) {
      calBusy = false; btn.disabled = false;
      if (!r.ok) { msg.textContent = r.reason === "face" ? "The face was not seen clearly. Try again." : "Not enough change was seen (" + G.doIt + "). Try again with a bigger movement" + (mic ? " or a louder sound." : "."); return; }
      det.applyCalibration(openRes, r);
      var sug = det.suggestHold(openRes, r), text = "Calibrated.";
      if (sug) { det.config().hold = sug.hold; det.save(); hold.value = String(sug.hold); showHold(); text += " Hold time set to " + sug.hold.toFixed(1) + " s from the student's own movement."; }
      if (mic) { sens.value = String(Math.round(det.line() * 100)); showSens(); }
      msg.textContent = text + " Close this and try it.";
    }).catch(function (err) {
      calBusy = false; btn.disabled = false;
      msg.textContent = (err && err.message) || "That didn't work. Try again.";
    });
  }
  function openChooser(opener) {
    buildChooser();
    draft = {
      mode: cfg ? cfg.mode : "off",
      one: (cfg && cfg.one) || prefs.one, fwd: (cfg && cfg.fwd) || prefs.fwd,
      back: cfg && cfg.mode === "step" ? cfg.back : prefs.back, sel: (cfg && cfg.sel) || prefs.sel,
      ends: prefs.ends, stay: prefs.stay, swap: prefs.swap, speed: prefs.speed
    };
    paintChooser(); paintTune(); refreshCams();
    returnFocus = opener || document.activeElement;
    chooserOpen = true; chooser.hidden = false;
    var cur = chooser.querySelector('.fsw-opt[aria-pressed="true"]');
    setTimeout(function () { (cur || chooser.querySelector("h2")).focus(); }, 30);
  }
  function closeChooser() {
    if (!chooser || chooser.hidden) return;
    if (calBusy) { ui.close.textContent = "Calibrating…"; return; }
    var d = draft;
    if (d.mode === "step" && stepProblem(d)) { ui.warn.focus && ui.warn.focus(); return; }
    chooser.hidden = true; chooserOpen = false;
    if (returnFocus && returnFocus.focus && document.contains(returnFocus)) { try { returnFocus.focus({ preventScroll: true }); returnFocus.blur(); } catch (e) { /* ignore */ } }
    // Remember the adult's choices for next time (not whether it is on).
    prefs.one = d.one; prefs.fwd = d.fwd; prefs.back = d.back || ""; prefs.sel = d.sel;
    prefs.ends = d.ends; prefs.stay = d.stay;
    var speedChanged = Number(prefs.speed || 0) !== Number(d.speed || 0); prefs.speed = Number(d.speed) || 0;
    var swapChanged = !!prefs.swap !== !!d.swap; prefs.swap = !!d.swap;
    savePrefs();
    var next = d.mode === "off" ? null : cleanCfg(d.mode === "one" ? { mode: "one", one: d.one } : { mode: "step", fwd: d.fwd, back: d.back, sel: d.sel });
    if (JSON.stringify(next) === JSON.stringify(cfg) && !swapChanged) { if (speedChanged && cfg && cfg.mode === "one") changed(); return; }
    cfg = next; writeStore(cfg);
    changed();
  }
  function changed() {
    if (!changeFns.length) { location.reload(); return; } // the game sets up scanning when it loads
    apply();
    changeFns.forEach(function (fn) { try { fn(api.active()); } catch (e) { /* ignore */ } });
  }

  /* ---------- On / off ---------- */
  function apply() {
    stopAll();
    dets = [];
    clearBadge(); stayUntil = 0;
    if (!cfg) { if (root) root.hidden = true; resumeGame(); return; }
    buildPanel(); root.hidden = false;
    watchWebAudio();
    startNow();
  }

  var api = window.FaceSwitch = {
    // Truthy while it is on (games turn their scanning on).
    active: function () { return cfg ? (cfg.mode === "one" ? cfg.one : cfg.sel) : ""; },
    mode: function () { return cfg ? cfg.mode : ""; },
    label: function () { return !cfg ? "Off" : cfg.mode === "one" ? NAMES[cfg.one].replace(/ \(.*\)$/, "") : "Move and pick"; },
    name: function (g) { return NAMES[valid(g === undefined ? api.active() : g)] || "Off"; },
    gestures: ORDER.slice(),
    openChooser: openChooser,
    onChange: function (fn) { if (typeof fn === "function") changeFns.push(fn); },
    setPageSound: function (fn) { pageSoundFn = fn; },
    setListening: function (fn) { listeningFn = fn; },
    setScanner: function (s) { scanner = s && typeof s.items === "function" ? s : null; },
    holdsScan: holdsScan,
    // One movement: how often the light moves (seconds), when the adult set it here; 0 = the game's own setting.
    scanSeconds: function () { return cfg && cfg.mode === "one" ? Number(prefs.speed) || 0 : 0; },
    // For testing: the same as a counted movement ("sel", "fwd", "back").
    act: function (role) { lastPress = 0; act(role || "sel"); },
    press: function () { lastPress = 0; act("sel"); },
    detectors: function () { return dets; }
  };

  /* ---------- Touch while the switch is on ----------
     Many games treat a tap anywhere as "pick the lit choice" while scanning. With the face switch
     that goes wrong: the light only moves with the switch (Move and pick), so tapping All done
     added another of the lit topping instead. So a tap on a choice picks THAT choice, and (Move
     and pick) a tap elsewhere in the game no longer picks the lit one. Buttons outside the scan
     (Settings, Home...) work as usual. */
  var swallowClick = null;
  document.addEventListener("pointerdown", function (e) {
    if (!cfg || !scanner || e.button > 0) return;
    var t = e.target;
    if (!t || !t.closest || (root && root.contains(t)) || (chooser && chooser.contains(t))) return;
    var list = scanList();
    if (!list.length) return;
    var j = -1;
    for (var i = 0; i < list.length; i++) { if (list[i] === t || (list[i].contains && list[i].contains(t))) { j = i; break; } }
    if (j >= 0) {
      e.preventDefault(); e.stopPropagation();
      swallowClick = { el: list[j], until: performance.now() + 1500 };
      clearBadge();
      if (scanIndex(list) !== j) goTo(j);
      select();
      return;
    }
    if (t.closest("button, a[href], input, select, textarea, label, summary, [role=button]")) return; // buttons work as usual
    if (stepMode()) e.stopPropagation(); // not "pick the lit one"
  }, true);
  // The click that follows a tap on a choice was already handled.
  document.addEventListener("click", function (e) {
    if (!swallowClick) return;
    var w = swallowClick;
    if (performance.now() > w.until) { swallowClick = null; return; }
    if (w.el === e.target || (w.el.contains && w.el.contains(e.target))) { e.preventDefault(); e.stopPropagation(); swallowClick = null; }
  }, true);

  /* ---------- A button in the game's own Settings ----------
     Every game's Settings (#panel-settings) gets a "Face or sound switch" button at the top, so it can
     be turned on and set up from a bookmarked game, not only from the home page. */
  function addSettingsButton() {
    var body = document.querySelector("#panel-settings .panel-body");
    if (!body || document.getElementById("fsw-settings")) return;
    addCss();
    var wrap = el("div"); wrap.id = "fsw-settings";
    wrap.style.cssText = "margin:0 0 14px;padding:0 0 12px;border-bottom:2px solid rgba(127,127,127,.35)";
    var b = el("button", "btn"); b.type = "button"; b.setAttribute("aria-haspopup", "dialog");
    b.style.cssText = "width:100%;justify-content:flex-start;text-align:left;min-height:52px";
    var paint = function () { b.innerHTML = "Face or sound switch: <strong>" + api.label() + "</strong>"; };
    paint();
    b.addEventListener("click", function () { openChooser(b); });
    var help = el("p"); help.className = "help";
    help.textContent = "Use a face movement or a sound as a switch, with switch scanning. Set the movements, hold time, sensitivity and calibration here.";
    wrap.appendChild(b); wrap.appendChild(help);
    body.insertBefore(wrap, body.firstChild);
    // (The game reloads after a change, so the label is always up to date.)
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", addSettingsButton); else addSettingsButton();

  if (cfg) {
    watchWebAudio();
    var boot = function () { apply(); };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
  }
})();
