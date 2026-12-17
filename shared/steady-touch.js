/* Steady touch: makes a game behave for students who touch with more than one
   finger, or with the side of the hand, or who slide while they tap.

   What it does (always on, once a game calls SteadyTouch.init):
   1. Locks the page: no right-click or long-press menu, no text selection or
      picture dragging, no pinch zoom, double-tap zoom, scrolling or bounce.
   2. First touch wins: the first contact that lands on something you can pick
      counts; extra fingers or a palm are ignored until every contact lifts.
      (A contact resting on empty space gives way to one that lands on a button.)
   3. Pick on release: the button is chosen when the finger lifts, so a short
      slide still counts. The button under the finger shows a press outline.
      Lifting between buttons picks the one the touch covered most.
   4. Hold to choose (optional, a teacher setting): the finger must stay on a
      button for a moment; a ring fills, and the button is picked when it is full.

   Keyboard, switch and scanning are not changed. Panels and form fields
   (Teacher settings) are left alone so they can scroll and be used normally.

   Page lock only (part 1, safe in every game, even ones that drag, hold or use
   two hands): add data-lock to the script tag, or call SteadyTouch.lock().
     <script src="../shared/steady-touch.js?v=..." data-lock></script>
   Panels and lists that scroll still scroll; two-finger pinch never zooms.

   All four parts in a tap-to-choose game with no hold setting: put the script tag
   at the end of the body with data-pick="<panels to leave alone>".
     <script src="../shared/steady-touch.js?v=..." data-pick=".overlay"></script>

   Use (all four parts, tap-to-choose games only):
     SteadyTouch.init({
       zone: document.body,                 // where it works (default: the page)
       targets: "button, a[href]",          // what can be picked
       ignore: ".overlay",                  // areas left alone (panels)
       holdTargets: ".card",                // what "hold to choose" applies to (default: targets)
       hold: function () { return 0.5; },   // seconds to hold, 0 = off (read on every press)
       tapBackground: true                  // a short tap on empty space still clicks it
     });
   SteadyTouch.pointerRecently(ms): a game can skip focus moves meant for keyboard users.
   Test hook: SteadyTouch.state() */
(function () {
  "use strict";
  if (window.SteadyTouch) return;

  var opts = null, root = document.documentElement;
  var FORM = "input, select, textarea, [contenteditable=''], [contenteditable='true'], .st-free";
  var gesture = null;       // the press that counts
  var down = {};            // every contact on the screen: id -> true
  var downCount = 0;
  var waitAllUp = false;
  var lastPointer = -1e9;    // a press has ended but fingers are still down: ignore them
  var blockClicksUntil = 0; // native clicks are blocked during and just after a press
  var passing = false;      // our own click is going through
  var ring = null, raf = 0;
  var stats = { picks: 0, ignored: 0, menus: 0 };

  function now() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
  function matches(el, sel) { return !!(el && el.nodeType === 1 && sel && (el.matches || el.webkitMatchesSelector).call(el, sel)); }
  function closest(el, sel) {
    while (el && el.nodeType === 1) { if (matches(el, sel)) return el; el = el.parentElement; }
    return null;
  }
  function inZone(el) { return !!(el && opts && opts.zone.contains(el)); }
  function ignored(el) { return !!closest(el, opts.ignore ? opts.ignore + ", " + FORM : FORM); }
  function usable(el) {
    if (!el || el.disabled || el.hidden) return false;
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }
  function targetAt(x, y) {
    var el = document.elementFromPoint(x, y);
    if (!el || !inZone(el) || ignored(el)) return null;
    var t = closest(el, opts.targets);
    return usable(t) ? t : null;
  }
  function holdSeconds() {
    var s = 0;
    try { s = Number(typeof opts.hold === "function" ? opts.hold() : opts.hold) || 0; } catch (e) { s = 0; }
    return Math.max(0, s);
  }
  function holdApplies(el) { return !!el && holdSeconds() > 0 && matches(el, opts.holdTargets || opts.targets); }

  /* ---------- Look: press outline and hold ring ---------- */
  function addLockStyle() {
    if (document.getElementById("steady-lock-style")) return;
    var css =
      "html.st-lock, html.st-lock body { -webkit-touch-callout: none; -webkit-user-select: none; user-select: none;" +
      " overscroll-behavior: none; -webkit-tap-highlight-color: transparent; touch-action: pan-x pan-y; }" +
      "html.st-lock img, html.st-lock svg { -webkit-user-drag: none; user-drag: none; }" +
      "html.st-lock input, html.st-lock select, html.st-lock textarea, html.st-lock [contenteditable] { -webkit-user-select: auto; user-select: auto; -webkit-touch-callout: default; }";
    var s = document.createElement("style");
    s.id = "steady-lock-style"; s.textContent = css;
    (document.head || document.documentElement).appendChild(s);
  }
  function addStyle() {
    var css =
      "html.st-fixed.st-zone, html.st-fixed body.st-zone, html.st-fixed .st-zone { touch-action: none; }" +
      ".st-press { outline: 6px solid #ffd166 !important; outline-offset: 4px; }" +
      ".st-ring { position: fixed; z-index: 2147483000; pointer-events: none; width: 96px; height: 96px; margin: -48px 0 0 -48px;" +
      " border-radius: 50%; background: conic-gradient(#ffd166 calc(var(--st-p, 0) * 1turn), rgba(20,33,61,.35) 0);" +
      " -webkit-mask: radial-gradient(circle, transparent 54%, #000 56%); mask: radial-gradient(circle, transparent 54%, #000 56%);" +
      " filter: drop-shadow(0 0 3px rgba(0,0,0,.6)); }" +
      ".st-ring[hidden] { display: none; }";
    var s = document.createElement("style");
    s.id = "steady-touch-style"; s.textContent = css;
    document.head.appendChild(s);
  }
  function setPress(el) {
    if (gesture && gesture.pressEl === el) return;
    if (gesture && gesture.pressEl) gesture.pressEl.classList.remove("st-press");
    if (gesture) gesture.pressEl = el;
    if (el) el.classList.add("st-press");
  }
  function showRing(el, p) {
    if (!ring) { ring = document.createElement("div"); ring.className = "st-ring"; ring.setAttribute("aria-hidden", "true"); document.body.appendChild(ring); }
    var r = el.getBoundingClientRect();
    var d = Math.round(Math.max(72, Math.min(180, Math.min(r.width, r.height) * 0.6)));
    ring.style.width = ring.style.height = d + "px";
    ring.style.margin = (-d / 2) + "px 0 0 " + (-d / 2) + "px";
    ring.style.left = (r.left + r.width / 2) + "px";
    ring.style.top = (r.top + r.height / 2) + "px";
    ring.style.setProperty("--st-p", Math.max(0, Math.min(1, p)).toFixed(3));
    ring.hidden = false;
  }
  function hideRing() { if (ring) ring.hidden = true; cancelAnimationFrame(raf); raf = 0; }

  /* ---------- Which button did the touch cover most ---------- */
  function feel(g, x, y, w, h) {
    var t = now(), dt = Math.min(200, Math.max(1, t - g.lastT));
    g.lastT = t; g.x = x; g.y = y;
    var hw = Math.max(1, (w || 1) / 2), hh = Math.max(1, (h || 1) / 2);
    g.list.forEach(function (it) {
      var r = it.el.getBoundingClientRect();
      var ox = Math.max(0, Math.min(r.right, x + hw) - Math.max(r.left, x - hw));
      var oy = Math.max(0, Math.min(r.bottom, y + hh) - Math.max(r.top, y - hh));
      it.score += ox * oy * dt;
    });
    var under = targetAt(x, y);
    if (under) {
      var found = null;
      g.list.forEach(function (it) { if (it.el === under) found = it; });
      if (!found) { found = { el: under, score: 0 }; g.list.push(found); }
      found.score += dt; // the point itself always counts a little
    }
    return under;
  }
  function bestCovered(g) {
    var best = null;
    g.list.forEach(function (it) { if (it.score > 0 && usable(it.el) && (!best || it.score > best.score)) best = it; });
    return best ? best.el : null;
  }

  /* ---------- Picking ---------- */
  function pick(el) {
    if (!el) return;
    stats.picks += 1;
    // A tap leaves no keyboard focus ring behind on an earlier button.
    var a = document.activeElement;
    if (a && a !== el && a !== document.body && inZone(a) && !ignored(a) && a.blur) a.blur();
    passing = true;
    try { el.click(); } finally { passing = false; }
  }
  function startGesture(e, under) {
    var list = [];
    opts.zone.querySelectorAll(opts.targets).forEach(function (el) { if (usable(el) && !ignored(el)) list.push({ el: el, score: 0 }); });
    gesture = {
      id: e.pointerId, type: e.pointerType, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY,
      t0: now(), lastT: now(), list: list, pressEl: null, startEl: e.target,
      holdEl: null, holdT0: 0, done: false, moved: 0, everOn: !!under
    };
    feel(gesture, e.clientX, e.clientY, e.width, e.height);
    track(under);
  }
  // Follow the button under the finger; in hold mode, run the ring.
  function track(under) {
    var g = gesture; if (!g || g.done) return;
    if (under) g.everOn = true;
    setPress(under);
    if (!holdApplies(under)) { g.holdEl = null; hideRing(); return; }
    if (g.holdEl !== under) { g.holdEl = under; g.holdT0 = now(); }
    if (!raf) raf = requestAnimationFrame(holdTick);
  }
  function holdTick() {
    raf = 0;
    var g = gesture; if (!g || g.done || !g.holdEl) { hideRing(); return; }
    var p = (now() - g.holdT0) / (holdSeconds() * 1000);
    if (p >= 1) {
      g.done = true; hideRing(); setPress(null);
      pick(g.holdEl);
      return;
    }
    showRing(g.holdEl, p);
    raf = requestAnimationFrame(holdTick);
  }
  function endGesture(e, cancelled) {
    var g = gesture; gesture = null;
    hideRing();
    if (g && g.pressEl) g.pressEl.classList.remove("st-press");
    blockClicksUntil = now() + 700;
    if (!g || g.done || cancelled) return;
    var under = targetAt(e.clientX, e.clientY);
    if (holdSeconds() > 0) {
      // Hold mode: only buttons that do not need a hold are picked on release.
      var el = under || bestCovered(g);
      if (el && !holdApplies(el)) pick(el);
      return;
    }
    var chosen = under || bestCovered(g);
    if (chosen) { pick(chosen); return; }
    // A short, small tap on empty space still counts as a tap there (e.g. "tap anywhere" in scanning).
    var short = now() - g.t0 < 600 && g.moved < 24;
    if (opts.tapBackground && short && g.startEl && inZone(g.startEl) && !ignored(g.startEl)) pick(g.startEl);
  }

  /* ---------- Events ---------- */
  function onDown(e) {
    if (!inZone(e.target) || ignored(e.target)) {
      if (!gesture && !downCount) blockClicksUntil = 0; // a new press in a panel: its click is real
      return;
    }
    if (e.pointerType === "mouse" && e.button !== 0) { e.preventDefault(); return; }
    if (!down[e.pointerId]) { down[e.pointerId] = true; downCount += 1; }
    blockClicksUntil = Infinity;
    lastPointer = now();
    // No pretend mouse presses or focus from this contact: the pick below does the work.
    if (e.cancelable) e.preventDefault();
    var under = targetAt(e.clientX, e.clientY);
    if (!gesture && !waitAllUp) { startGesture(e, under); return; }
    // A contact resting on empty space (never on a button) gives way to one on a button.
    if (gesture && !gesture.done && !gesture.everOn && under) { startGesture(e, under); return; }
    stats.ignored += 1;
    e.stopPropagation();
  }
  function onMove(e) {
    if (!gesture || e.pointerId !== gesture.id) { if (down[e.pointerId]) e.stopPropagation(); return; }
    if (e.cancelable && e.pointerType !== "mouse") e.preventDefault();
    gesture.moved = Math.max(gesture.moved, Math.hypot(e.clientX - gesture.x0, e.clientY - gesture.y0));
    var under = feel(gesture, e.clientX, e.clientY, e.width, e.height);
    track(under);
  }
  function onUp(e, cancelled) {
    var mine = gesture && e.pointerId === gesture.id;
    if (down[e.pointerId]) { delete down[e.pointerId]; downCount = Math.max(0, downCount - 1); }
    if (mine) { endGesture(e, cancelled); waitAllUp = downCount > 0; }
    else if (gesture || downCount || waitAllUp) e.stopPropagation();
    if (!downCount) waitAllUp = false;
    if (!downCount && !gesture) blockClicksUntil = Math.min(blockClicksUntil, now() + 700);
  }
  function onClick(e) {
    if (passing || !e.isTrusted) return; // clicks made by the game itself (switch, scanning) always go through
    if (now() >= blockClicksUntil) return; // keyboard and switch clicks go through
    // The browser's own click from the press (it may land on a panel that just opened) is dropped.
    e.preventDefault(); e.stopImmediatePropagation();
  }
  /* ---------- Page lock (part 1) ---------- */
  var locked = false, lockIgnore = "";
  var touchMayScroll = false;
  function lockFree(el) { return !!closest(el, lockIgnore ? lockIgnore + ", " + FORM : FORM); }
  // Can this touch scroll something (a panel, a list, or a page taller than the screen)?
  function canScroll(el) {
    while (el && el.nodeType === 1 && el !== document.body && el !== root) {
      var cs = getComputedStyle(el);
      if ((/(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1) ||
          (/(auto|scroll)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1)) return true;
      el = el.parentElement;
    }
    var se = document.scrollingElement || root;
    var bs = getComputedStyle(document.body), rs = getComputedStyle(root);
    if (bs.overflow === "hidden" || rs.overflow === "hidden") return false;
    return se.scrollHeight > window.innerHeight + 1 || se.scrollWidth > window.innerWidth + 1;
  }
  // A tap-to-choose game that fits the screen never scrolls. On a small phone it may
  // be taller than the screen: then one finger can still scroll the page.
  var fixed = true;
  function fitCheck() {
    if (!opts) return;
    var se = document.scrollingElement || root;
    fixed = !(se.scrollHeight > window.innerHeight + 1 || se.scrollWidth > window.innerWidth + 1);
    root.classList.toggle("st-fixed", fixed);
  }
  function onTouchStart(e) {
    fitCheck();
    touchMayScroll = e.touches.length === 1 && (lockFree(e.target) || canScroll(e.target));
  }
  function noTouchMove(e) {
    if (!e.cancelable) return;
    // Two fingers never pinch the page. One finger only moves things that really scroll,
    // so the page does not bounce, slide or pull away.
    if (e.touches.length > 1) { e.preventDefault(); return; }
    if (lockFree(e.target)) return;
    if (opts && fixed && inZone(e.target) && !ignored(e.target) && !canScrollInZone(e.target)) { e.preventDefault(); return; }
    if (!touchMayScroll) e.preventDefault();
  }
  // In a tap-to-choose game the zone never scrolls, but a list or panel inside it can.
  function canScrollInZone(el) {
    while (el && el.nodeType === 1 && el !== opts.zone && el !== document.body && el !== root) {
      var cs = getComputedStyle(el);
      if ((/(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1) ||
          (/(auto|scroll)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1)) return true;
      el = el.parentElement;
    }
    return false;
  }
  function noMenu(e) {
    if (closest(e.target, FORM)) return;
    stats.menus += 1;
    e.preventDefault();
  }
  function noGesture(e) { if (!lockFree(e.target)) e.preventDefault(); }

  // Part 1 alone: no long-press or right-click menu, no text selection or picture dragging,
  // no pinch or double-tap zoom, no page bounce or slide. Scrolling panels still scroll.
  function lock(o) {
    if (locked) return window.SteadyTouch;
    locked = true;
    lockIgnore = (o && o.ignore) || "";
    addLockStyle();
    root.classList.add("st-lock");
    var cap = { capture: true, passive: false };
    document.addEventListener("contextmenu", noMenu, true);
    document.addEventListener("selectstart", function (e) { if (!closest(e.target, FORM)) e.preventDefault(); }, true);
    document.addEventListener("dragstart", function (e) { if (closest(e.target, "img, a, svg")) e.preventDefault(); }, true);
    document.addEventListener("touchstart", onTouchStart, { capture: true, passive: true });
    document.addEventListener("touchmove", noTouchMove, cap);
    document.addEventListener("gesturestart", noGesture, cap);
    document.addEventListener("gesturechange", noGesture, cap);
    return window.SteadyTouch;
  }

  function init(o) {
    if (opts) return window.SteadyTouch;
    if (!window.PointerEvent) return lock(o); // very old browser: the page lock only
    opts = Object.assign({ zone: document.body, targets: "button, a[href], [role='button']", ignore: "", holdTargets: null, hold: 0, tapBackground: true }, o || {});
    if (typeof opts.zone === "string") opts.zone = document.querySelector(opts.zone) || document.body;
    lock({ ignore: opts.ignore });
    if (opts.ignore && lockIgnore !== opts.ignore) lockIgnore = lockIgnore ? lockIgnore + ", " + opts.ignore : opts.ignore;
    addStyle();
    root.classList.add("st-on");
    opts.zone.classList.add("st-zone");
    if (opts.zone === document.body) root.classList.add("st-zone");
    fitCheck();
    window.addEventListener("resize", fitCheck);
    window.addEventListener("load", fitCheck);
    window.addEventListener("orientationchange", function () { setTimeout(fitCheck, 300); });
    var cap = { capture: true, passive: false };
    document.addEventListener("pointerdown", onDown, cap);
    document.addEventListener("pointermove", onMove, cap);
    document.addEventListener("pointerup", function (e) { onUp(e, false); }, cap);
    document.addEventListener("pointercancel", function (e) { onUp(e, true); }, cap);
    document.addEventListener("click", onClick, true);
    document.addEventListener("dblclick", function (e) { if (inZone(e.target) && !ignored(e.target)) e.preventDefault(); }, true);
    window.addEventListener("blur", function () { gesture = null; down = {}; downCount = 0; waitAllUp = false; hideRing(); blockClicksUntil = 0; });
    return window.SteadyTouch;
  }

  var me = document.currentScript;
  window.SteadyTouch = {
    init: init,
    lock: lock,
    // True if a finger, pen or mouse pressed in the last ms (default 1.5 s): skip keyboard-only focus moves.
    pointerRecently: function (ms) { return now() - lastPointer < (ms || 1500); },
    state: function () { return { on: !!opts, locked: locked, fixed: !!opts && fixed, pressing: !!gesture, contacts: downCount, hold: opts ? holdSeconds() : 0, picks: stats.picks, ignored: stats.ignored, menus: stats.menus }; }
  };
  if (me && me.hasAttribute("data-pick")) init({ ignore: me.getAttribute("data-pick") || "" });
  else if (me && me.hasAttribute("data-lock")) lock({ ignore: me.getAttribute("data-lock") || "" });
})();
