/* Full-screen lock: a teacher lock that keeps a game in full screen, a stand-in
   for iPad Guided Access on Chromebooks (which have nothing like it built in).

   Turn it on with ?fslock=1 on a game's link, or a button with data-fslock-start
   (Monster Sort has one at the bottom of Settings).
   1. A "Lock full screen" start screen appears. The teacher taps it once
      (browsers only allow full screen after a tap or key press).
   2. While locked:
      - If full screen ends (Esc, a swipe, another window), the game is covered
        by "Tap to go back to full screen". Any tap, click or key (a switch too)
        brings full screen back.
      - In Chrome, the Esc key is captured: a quick Esc press does nothing, and
        Chrome only leaves full screen when Esc is HELD.
      - Back, refresh and leave-the-page shortcuts are blocked where a web page
        is allowed to block them; closing or reloading the tab asks first.
      - Links out of the game (like Home) and the game's own full screen
        buttons are hidden and do nothing.
   3. To unlock: press and hold the small lock button in the corner for 3
      seconds (mouse or finger). Hold a key on it works too (Tab to it).
   The lock lasts for this tab until it is unlocked, even after a refresh.

   What a web page CANNOT block on a Chromebook: the Search/Launcher key,
   Overview and window keys, the shelf, holding Esc, Ctrl+Shift+Q, the power
   button, and closing the lid. For a fully locked Chromebook, the school's IT
   can set up a "kiosk" that opens only this site.

   Options: FullscreenLock.init({
     auto: false,            // start locked without ?fslock=1
     hide: "#btn-home",      // extra things to hide while locked
     holdSeconds: 3
   });
   Test hook: FullscreenLock.state() */
(function () {
  "use strict";
  if (window.FullscreenLock) return;

  var KEY = "fslock:" + location.pathname;
  var root = document.documentElement;
  var opts = { auto: false, hide: "", holdSeconds: 3 };
  var locked = false, started = false;
  var ui = {};
  var hold = null;

  function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function canFs() {
    return !!((root.requestFullscreen || root.webkitRequestFullscreen) &&
              (document.fullscreenEnabled || document.webkitFullscreenEnabled));
  }
  function enterFs() {
    if (fsElement() || !canFs()) { afterFs(); return; }
    try {
      var p = root.requestFullscreen ? root.requestFullscreen({ navigationUI: "hide" }) : root.webkitRequestFullscreen();
      if (p && p.then) p.then(afterFs, function () { update(); });
    } catch (e) { update(); }
  }
  function afterFs() {
    // Chrome: in full screen, a page can capture Esc so a short press does nothing.
    try { if (navigator.keyboard && navigator.keyboard.lock) navigator.keyboard.lock().catch(function () {}); } catch (e) {}
    update();
  }
  function exitFs() {
    try { if (navigator.keyboard && navigator.keyboard.unlock) navigator.keyboard.unlock(); } catch (e) {}
    if (!fsElement()) return;
    var exit = document.exitFullscreen || document.webkitExitFullscreen;
    try { var p = exit.call(document); if (p && p.catch) p.catch(function () {}); } catch (e) {}
  }

  /* ---------- Building the screens ---------- */
  var LOCK_SVG = '<svg aria-hidden="true" viewBox="0 0 24 24"><rect x="4.5" y="10.5" width="15" height="10" rx="2" fill="currentColor"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>';
  var FS_SVG = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function css() {
    var s = document.createElement("style");
    s.textContent =
      ".fsl-cover{position:fixed;inset:0;z-index:2147483600;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;" +
      "padding:24px;background:rgba(20,33,61,.94);color:#f6f2e7;text-align:center;cursor:pointer;-webkit-tap-highlight-color:transparent;" +
      "touch-action:none;user-select:none;-webkit-user-select:none;font:700 clamp(24px,4vw,40px)/1.25 'Atkinson Hyperlegible',Verdana,system-ui,sans-serif}" +
      ".fsl-cover[hidden]{display:none}" +
      ".fsl-cover svg{width:clamp(70px,12vw,120px);height:auto}" +
      ".fsl-cover .fsl-small{font-weight:400;font-size:clamp(17px,2.2vw,22px);color:#c9d3e8;max-width:40em}" +
      ".fsl-start{background:#14213d}" +
      ".fsl-start .fsl-go{display:inline-flex;align-items:center;gap:14px;min-height:80px;padding:16px 34px;border:5px solid #ffd23f;border-radius:20px;" +
      "background:#ffd23f;color:#14213d;font:inherit;cursor:pointer}" +
      ".fsl-start .fsl-go svg{width:40px;height:40px}" +
      ".fsl-start .fsl-go:focus-visible{outline:6px solid #fff;outline-offset:4px}" +
      ".fsl-start .fsl-skip{min-height:52px;padding:8px 22px;border:3px solid #4a5d86;border-radius:14px;background:#1f2f54;color:#f6f2e7;" +
      "font:700 18px/1.2 'Atkinson Hyperlegible',system-ui,sans-serif;cursor:pointer}" +
      ".fsl-start .fsl-skip:focus-visible{outline:5px solid #fff;outline-offset:3px}" +
      ".fsl-badge{position:fixed;z-index:2147483646;bottom:max(10px,env(safe-area-inset-bottom));left:max(10px,env(safe-area-inset-left));" +
      "width:48px;height:48px;padding:0;border:3px solid rgba(255,255,255,.55);border-radius:50%;background:rgba(20,33,61,.55);color:#fff;" +
      "cursor:pointer;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;opacity:.6}" +
      ".fsl-badge[hidden]{display:none}" +
      ".fsl-badge:hover,.fsl-badge.is-holding,.fsl-badge:focus-visible{opacity:1}" +
      ".fsl-badge:focus-visible{outline:4px solid #ffd23f;outline-offset:3px}" +
      ".fsl-badge>svg{position:absolute;inset:9px;width:24px;height:24px}" +
      ".fsl-ring{position:absolute;inset:-3px;width:48px;height:48px;transform:rotate(-90deg);pointer-events:none}" +
      ".fsl-ring circle{fill:none;stroke:#ffd23f;stroke-width:5;stroke-dasharray:132;stroke-dashoffset:132}" +
      ".fsl-tip{position:fixed;z-index:2147483646;bottom:calc(max(10px,env(safe-area-inset-bottom)) + 58px);left:max(10px,env(safe-area-inset-left));" +
      "padding:8px 14px;border-radius:12px;background:#14213d;color:#fff;border:2px solid #ffd23f;font:700 17px/1.3 'Atkinson Hyperlegible',system-ui,sans-serif;pointer-events:none}" +
      ".fsl-tip[hidden]{display:none}" +
      "html.fsl-locked .fsl-hide{display:none!important}" +
      "html.fsl-locked,html.fsl-locked body{overscroll-behavior:none}" +
      "@media (prefers-reduced-motion:reduce){.fsl-cover{transition:none}}";
    document.head.appendChild(s);
  }

  function build() {
    css();
    // Start screen: the teacher's tap turns the lock on.
    ui.start = document.createElement("div");
    ui.start.className = "fsl-cover fsl-start";
    ui.start.setAttribute("role", "dialog");
    ui.start.setAttribute("aria-modal", "true");
    ui.start.setAttribute("aria-label", "Lock full screen");
    ui.start.hidden = true;
    ui.start.innerHTML =
      '<button type="button" class="fsl-go">' + LOCK_SVG + '<span>Lock full screen</span></button>' +
      '<p class="fsl-small">The game stays in full screen. If it leaves full screen, any tap brings it back. ' +
      'To unlock, press and hold the lock button in the bottom corner for ' + opts.holdSeconds + ' seconds.</p>' +
      '<button type="button" class="fsl-skip">Play without the lock</button>';
    ui.start.querySelector(".fsl-go").addEventListener("click", function () { lock(); });
    ui.start.querySelector(".fsl-skip").addEventListener("click", function () { started = false; ui.start.hidden = true; update(); });

    // Cover: shown while locked but out of full screen.
    ui.cover = document.createElement("div");
    ui.cover.className = "fsl-cover";
    ui.cover.setAttribute("role", "button");
    ui.cover.setAttribute("aria-label", "Tap to go back to full screen");
    ui.cover.hidden = true;
    ui.cover.innerHTML = FS_SVG + '<span>Tap to go back to full screen</span>';

    // Lock button: press and hold to unlock.
    ui.badge = document.createElement("button");
    ui.badge.type = "button";
    ui.badge.className = "fsl-badge";
    ui.badge.setAttribute("aria-label", "Teacher: press and hold for " + opts.holdSeconds + " seconds to unlock");
    ui.badge.hidden = true;
    ui.badge.innerHTML = LOCK_SVG + '<svg class="fsl-ring" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21"/></svg>';
    ui.ring = ui.badge.querySelector(".fsl-ring circle");

    ui.tip = document.createElement("div");
    ui.tip.className = "fsl-tip";
    ui.tip.hidden = true;
    ui.tip.textContent = "Keep holding to unlock";

    document.body.appendChild(ui.cover);
    document.body.appendChild(ui.start);
    document.body.appendChild(ui.tip);
    document.body.appendChild(ui.badge);
    wireHold();
  }

  /* ---------- Press and hold to unlock ---------- */
  function wireHold() {
    var b = ui.badge;
    function begin(e) {
      if (!locked || hold) return;
      if (e) { e.preventDefault(); e.stopPropagation(); }
      var t0 = performance.now(), ms = opts.holdSeconds * 1000;
      b.classList.add("is-holding");
      ui.tip.hidden = false;
      hold = { raf: 0 };
      (function step() {
        var f = Math.min(1, (performance.now() - t0) / ms);
        ui.ring.style.strokeDashoffset = String(132 * (1 - f));
        if (f >= 1) { cancel(); unlock(); return; }
        hold.raf = requestAnimationFrame(step);
      })();
    }
    function cancel() {
      if (!hold) return;
      cancelAnimationFrame(hold.raf);
      hold = null;
      b.classList.remove("is-holding");
      ui.ring.style.strokeDashoffset = "132";
      ui.tip.hidden = true;
    }
    b.addEventListener("pointerdown", function (e) {
      try { b.setPointerCapture(e.pointerId); } catch (x) {}
      begin(e);
    });
    ["pointerup", "pointercancel", "lostpointercapture"].forEach(function (t) { b.addEventListener(t, cancel); });
    b.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    b.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); });
    b.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); if (!e.repeat) begin(null); }
    });
    b.addEventListener("keyup", function (e) { if (e.key === "Enter" || e.key === " ") { e.stopPropagation(); cancel(); } });
    b.addEventListener("blur", cancel);
  }

  /* ---------- Lock and unlock ---------- */
  function lock() {
    locked = true; started = true;
    try { sessionStorage.setItem(KEY, "1"); } catch (e) {}
    root.classList.add("fsl-locked");
    markHidden();
    ui.start.hidden = true;
    trapHistory();
    enterFs();
    update();
  }
  function unlock() {
    locked = false;
    try { sessionStorage.removeItem(KEY); } catch (e) {}
    root.classList.remove("fsl-locked");
    exitFs();
    update();
  }

  function markHidden() {
    var sel = "a[href]:not([href^='#']):not([target]), #btn-exit-fs, #btn-fullscreen, .fs-exit" + (opts.hide ? ", " + opts.hide : "");
    var els = document.querySelectorAll(sel);
    for (var i = 0; i < els.length; i++) if (!ui.start.contains(els[i])) els[i].classList.add("fsl-hide");
  }

  function update() {
    var inFs = !!fsElement();
    ui.cover.hidden = !(locked && !inFs && canFs());
    ui.badge.hidden = !locked;
  }

  // Back gesture, Alt+Left and the Back key: stay on the page.
  var trapped = false;
  function trapHistory() {
    if (trapped) return;
    trapped = true;
    try { history.pushState({ fslock: 1 }, "", location.href); } catch (e) {}
    window.addEventListener("popstate", function () {
      if (locked) { try { history.pushState({ fslock: 1 }, "", location.href); } catch (e) {} }
    });
  }

  /* ---------- Guarding the page while locked ---------- */
  function isBlockedKey(e) {
    var k = (e.key || "").toLowerCase();
    if (k === "f5" || k === "browserback" || k === "browserforward" || k === "browserhome" ||
        k === "browserrefresh" || k === "browsersearch" || k === "f11") return true;
    if (e.altKey && (k === "arrowleft" || k === "arrowright" || k === "home")) return true;
    if ((e.ctrlKey || e.metaKey) && /^(w|t|n|r|l|q|p|s|o|h|j|d|f|g|k|u|tab|pageup|pagedown|\[|\]|[0-9]|-|=|\+)$/.test(k)) return true;
    return false;
  }

  function guard() {
    // A tap, click or key on the cover brings full screen back.
    function wake(e) {
      if (!locked || ui.cover.hidden) return false;
      if (ui.badge.contains(e.target)) return false;
      e.preventDefault(); e.stopPropagation();
      enterFs();
      return true;
    }
    window.addEventListener("pointerdown", wake, true);
    window.addEventListener("click", function (e) {
      if (!locked) return;
      if (!ui.cover.hidden && !ui.badge.contains(e.target)) { e.preventDefault(); e.stopPropagation(); return; }
      var a = e.target.closest && e.target.closest("a[href]");
      if (a && !a.target && leavesGame(a)) { e.preventDefault(); e.stopPropagation(); }
    }, true);
    window.addEventListener("keydown", function (e) {
      if (!locked) return;
      if (ui.badge.contains(e.target)) return;
      if (!ui.cover.hidden) { wake(e); return; }
      if (isBlockedKey(e)) { e.preventDefault(); e.stopPropagation(); }
    }, true);
    window.addEventListener("contextmenu", function (e) { if (locked) e.preventDefault(); }, true);
    window.addEventListener("beforeunload", function (e) {
      if (!locked) return;
      e.preventDefault(); e.returnValue = "";
      return "";
    });
    document.addEventListener("fullscreenchange", update);
    document.addEventListener("webkitfullscreenchange", update);
    document.addEventListener("visibilitychange", update);
  }

  function leavesGame(a) {
    try {
      var u = new URL(a.getAttribute("href"), location.href);
      return u.origin !== location.origin || u.pathname !== location.pathname;
    } catch (e) { return true; }
  }

  /* ---------- Start ---------- */
  // A button with data-fslock-start (for example in a game's Settings) locks
  // straight away, without ?fslock=1. Its panel's Done button is pressed first.
  function wireStartButtons() {
    document.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("[data-fslock-start]");
      if (!b || locked) return;
      e.preventDefault();
      var panel = b.closest(".overlay, [role='dialog']");
      var done = panel && panel.querySelector("[data-close]");
      if (done) done.click();
      if (!ui.start) { build(); guard(); }
      lock();
    });
  }

  function init(o) {
    if (started || ui.start) return;
    if (o) for (var k in o) if (o.hasOwnProperty(k)) opts[k] = o[k];
    var wanted = opts.auto || /[?&]fslock=1\b/.test(location.search);
    var resume = false;
    try { resume = sessionStorage.getItem(KEY) === "1"; } catch (e) {}
    if (!wanted && !resume) return;
    build();
    guard();
    if (resume) {
      // After a refresh: still locked; full screen needs a tap, so the cover shows.
      locked = true; started = true;
      root.classList.add("fsl-locked");
      markHidden();
      trapHistory();
      update();
      if (!canFs()) afterFs();
    } else {
      started = true;
      ui.start.hidden = false;
      setTimeout(function () { var g = ui.start.querySelector(".fsl-go"); if (g) g.focus(); }, 0);
    }
  }

  window.FullscreenLock = {
    init: init,
    lock: function () { if (ui.start) lock(); },
    unlock: function () { if (ui.start) unlock(); },
    state: function () {
      return { locked: locked, fullscreen: !!fsElement(), cover: ui.cover ? !ui.cover.hidden : false,
               start: ui.start ? !ui.start.hidden : false, badge: ui.badge ? !ui.badge.hidden : false };
    }
  };

  wireStartButtons();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { init(); });
  else setTimeout(function () { init(); }, 0);
})();
