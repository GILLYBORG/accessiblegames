/* Shared speech for the Literacy Playground pages: LitSpeak.say(text, onEnd, onBoundary).
   Works around browser quirks: prefers on-device voices (online ones fail without internet),
   keeps utterances alive (Safari can drop them), waits after cancel() (Safari drops a phrase
   spoken right after it), and calls resume() (iPad can get stuck paused). */
(function () {
  "use strict";
  var synth = window.speechSynthesis || null, voice = null, keep = [], bad = {};
  function pick() {
    if (!synth) return;
    var en = (synth.getVoices() || []).filter(function (v) { return /^en/i.test(v.lang) && !bad[v.voiceURI || v.name]; });
    var local = en.filter(function (v) { return v.localService; });
    var prefer = ["Samantha", "Karen", "Daniel", "Microsoft Aria", "Microsoft Jenny"];
    voice = null;
    for (var i = 0; i < prefer.length && !voice; i++) for (var j = 0; j < local.length; j++) if (local[j].name.indexOf(prefer[i]) === 0) { voice = local[j]; break; }
    if (!voice) voice = local.filter(function (v) { return /en[-_](CA|US)/i.test(v.lang); })[0] || local[0] || null; // null = browser default
  }
  if (synth) { pick(); if (synth.addEventListener) synth.addEventListener("voiceschanged", pick); }
  function say(text, onEnd, onBoundary) {
    var done = false;
    function end() { if (!done) { done = true; if (onEnd) onEnd(); } }
    if (!synth || !window.SpeechSynthesisUtterance || !text) { if (onEnd) setTimeout(end, 300); return; }
    if (!voice) pick();
    var u = new SpeechSynthesisUtterance(text);
    if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = "en-CA";
    u.rate = 0.9;
    if (onBoundary) u.onboundary = function (e) { onBoundary(e.charIndex); };
    u.onend = end;
    u.onerror = function (e) {
      if (e && (e.error === "interrupted" || e.error === "canceled")) return;
      if (voice) { bad[voice.voiceURI || voice.name] = true; voice = null; }
      end();
    };
    keep.push(u); if (keep.length > 6) keep.shift();
    try { if (synth.paused) synth.resume(); } catch (e) {}
    if (synth.speaking || synth.pending) {
      synth.cancel();
      setTimeout(function () { synth.speak(u); }, 80);
    } else synth.speak(u);
    // A safety net for browsers that never fire onend.
    setTimeout(end, 1500 + text.length * 120);
  }
  window.LitSpeak = { say: say };
})();
