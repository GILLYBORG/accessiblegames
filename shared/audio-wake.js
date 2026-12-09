/* Audio wake: keeps every game's sound engine (Web Audio) awake, so a tap is
   heard straight away.

   Why: iPads and Chromebooks pause a page's sound engine until a tap, and an
   iPad pauses it again ("interrupted") after the screen sleeps, another app
   plays sound, or the tab is hidden. The games used to wake it only when a
   finger was LIFTED, so the first tap after a pause was silent or late.

   What it does: every sound engine a game makes is noted here. On any touch,
   click or key (including the moment a finger goes down), and when the page
   comes back into view, each paused engine is asked to start again, with a
   moment of silence to satisfy iPad Safari. Load this before the game's own
   scripts. It changes nothing else about how the games make sound. */
(function () {
  "use strict";
  var Native = window.AudioContext || window.webkitAudioContext;
  if (!Native) return;
  var contexts = [];
  var wake = { lastGesture: 0, contexts: contexts };
  window.AudioWake = wake;

  function register(ctx) {
    contexts.push(ctx);
    try {
      ctx.addEventListener("statechange", function () {
        // The iPad paused it: try again now (works when the page was tapped before).
        if (ctx.state !== "running" && ctx.state !== "closed" && !document.hidden) resume(ctx, false);
      });
    } catch (e) { /* ignore */ }
  }
  function resume(ctx, gesture) {
    if (!ctx || ctx.state === "running" || ctx.state === "closed") return;
    try { var p = ctx.resume(); if (p && p.catch) p.catch(function () {}); } catch (e) { /* ignore */ }
    if (!gesture) return;
    // A real (not muted) moment of silence during the tap: iPad Safari needs it.
    try {
      var b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource();
      s.buffer = b; s.connect(ctx.destination); s.start(0);
    } catch (e) { /* ignore */ }
  }
  function wakeAll(gesture) {
    for (var i = 0; i < contexts.length; i++) resume(contexts[i], gesture);
  }
  wake.wakeAll = wakeAll;
  // True while a tap or key press from the last moment may still be starting the sound.
  wake.recentGesture = function (ms) { return Date.now() - wake.lastGesture < (ms || 1500); };

  // Note every sound engine a game makes.
  var Wrapped;
  try {
    Wrapped = new Function("Native", "register",
      "return class AudioContext extends Native { constructor(o) { if (o === undefined) super(); else super(o); register(this); } };")(Native, register);
  } catch (e) {
    Wrapped = null; // very old browser: games still work, just without this help
  }
  if (Wrapped) {
    if (window.AudioContext) window.AudioContext = Wrapped;
    if (window.webkitAudioContext) window.webkitAudioContext = Wrapped;
  }

  function onGesture() {
    wake.lastGesture = Date.now();
    // A page that is listening to the microphone sets AudioWake.recording: "playback" would turn it off.
    try { if (navigator.audioSession) navigator.audioSession.type = wake.recording ? "play-and-record" : "playback"; } catch (e) { /* ignore */ }
    wakeAll(true);
  }
  ["pointerdown", "touchstart", "mousedown", "keydown", "pointerup", "touchend", "click"].forEach(function (type) {
    document.addEventListener(type, onGesture, { capture: true, passive: true });
  });
  function onShow() { if (!document.hidden) wakeAll(false); }
  document.addEventListener("visibilitychange", onShow);
  window.addEventListener("pageshow", onShow);
  window.addEventListener("focus", onShow);
})();
