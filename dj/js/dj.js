/* DJ Booth: pick a looped beat, then scratch the record.
   - Drag the record round (either way) to scratch the sound that is on it.
   - Tap the record, press Space, or use "Scratch for me" for a scratch that lands on the beat.
   - "Record my voice" puts a short recording of the student on the record.
   All sounds are made by code (js/sounds.js) or recorded here. Recordings are kept in memory
   only: nothing is uploaded or saved, and they are gone after a refresh (SG's privacy rule).
   Settings (speeds, volumes) are saved on this device. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var root = document.documentElement;
  var params = new URLSearchParams(location.search);
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function now() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
  var TWO_PI = Math.PI * 2;

  /* ---------- Settings (saved on this device) ---------- */
  var SKEY = "dj-booth-settings";
  function load(key, fallback) { try { var v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; } catch (e) { return fallback; } }
  function store(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* private mode */ } }
  var defaults = {
    tempo: 1, beatVol: 70, scratchVol: 90, spin: true,
    pattern: "baby", onBeat: true,
    recLen: 3, recQuiet: false, recCount: false, fsTipSeen: false, // hold to talk: no countdown, the beat keeps going (quieter)
    sens: 1,             // scratch sensitivity: how much sound a small movement makes
    target: "m",         // finger target on the record: off | s | m | l
    spot: "right",       // where the target sits: right | left | top | bottom
    targetOnly: false,   // only a finger that starts on the target scratches
    layout: "simple",    // student screen: "simple" (record + 3 buttons) or "full"
    beatId: "boom",
    holds: "sound",      // what the record holds: "sound" (a sound to scratch over the beat) or "beat" (the beat itself)      // the beat the simple screen's Beat button plays (the last one picked)
    press: "tap" // a switch press: "tap" = scratch for me, "hold" = turns forward while held, back when let go
  };
  var saved = load(SKEY, {});
  if (typeof saved !== "object" || !saved) saved = {};
  var settings = Object.assign({}, defaults, saved);
  function setSetting(key, value) { settings[key] = value; saved[key] = value; store(SKEY, saved); }
  // Teacher link (this visit only, not saved): ?press=tap|hold
  if (params.get("press") === "tap" || params.get("press") === "hold") settings.press = params.get("press");
  if (params.get("record") === "beat" || params.get("record") === "sound") settings.holds = params.get("record");
  if (params.get("layout") === "simple" || params.get("layout") === "full") settings.layout = params.get("layout");
  // ?target=off|s|m|l &spot=right|left|top|bottom &only=1 (this visit only)
  if (/^(off|s|m|l)$/.test(params.get("target") || "")) settings.target = params.get("target");
  if (/^(right|left|top|bottom)$/.test(params.get("spot") || "")) settings.spot = params.get("spot");
  if (params.get("only") === "1" || params.get("only") === "0") settings.targetOnly = params.get("only") === "1";

  /* ---------- Spoken updates for screen readers ---------- */
  var liveTimer = null;
  function announce(text) {
    var el = $("live");
    el.textContent = "";
    clearTimeout(liveTimer);
    liveTimer = setTimeout(function () { el.textContent = text; }, 60);
  }

  /* ---------- Sound engine ---------- */
  var AC = window.AudioContext || window.webkitAudioContext;
  var smallSpeaker = false, liveGate = null, loopNorm = 1, loopVoice = null, liveOffUntil = 0;
  var ctx = null, master = null, beatBus = null, deckGain = null, deck = null, noiseBuf = null;
  var engineReady = false, engineFailed = false;
  // The engine starts on the first touch or key, not when the page loads: an iPhone or iPad only lets
  // Web Audio through its silent switch when the page asks for "playback" before the engine is made.
  var pendingScratch = null;
  function initEngine() {
    if (ctx || engineFailed) return;
    if (navigator.audioSession) { try { navigator.audioSession.type = "playback"; } catch (e) { /* ignore */ } }
    else unmuteOldIos();
    if (!AC) { failEngine(); return; }
    // iPhone/iPad: a slightly bigger sound buffer, so the sound does not crackle when the phone is busy
    var ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    // A phone speaker cannot play deep bass: it only buzzes and crackles. On phones the bass goes up an octave.
    smallSpeaker = ios && Math.min(screen.width, screen.height) < 500;
    try { ctx = new AC({ latencyHint: ios ? "balanced" : "interactive" }); } catch (e) { try { ctx = new AC(); } catch (e2) { ctx = null; } }
    if (!ctx) { failEngine(); return; }
    var comp = ctx.createDynamicsCompressor();
    // Plenty of headroom and a gentle limiter (a hard one made the beat sound crunchy on iPhone),
    // and no deep rumble that a phone speaker cannot play (it only distorts).
    comp.threshold.value = -12; comp.knee.value = 10; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.25;
    var lowCut = ctx.createBiquadFilter(); lowCut.type = "highpass"; lowCut.frequency.value = smallSpeaker ? 90 : 45; lowCut.Q.value = 0.7;
    master = ctx.createGain(); master.gain.value = 0.7;
    master.connect(lowCut); lowCut.connect(comp); comp.connect(ctx.destination);
    beatBus = ctx.createGain(); liveGate = ctx.createGain(); beatBus.connect(liveGate); liveGate.connect(master);
    deckGain = ctx.createGain(); deckGain.connect(master);
    applyVolumes();
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    var nd = noiseBuf.getChannelData(0);
    for (var ni = 0; ni < nd.length; ni++) nd[ni] = Math.random() * 2 - 1;
    wakeAudio();
    if (ctx.audioWorklet && window.AudioWorkletNode) {
      ctx.audioWorklet.addModule("js/deck-worklet.js?v=20261207a").then(function () {
        deck = new AudioWorkletNode(ctx, "dj-deck", { numberOfInputs: 0, outputChannelCount: [1] });
        deck.port.onmessage = onDeckMessage;
        deck.connect(deckGain);
        engineReady = true;
        putOnRecord(current);
        if (pendingScratch) { var k = pendingScratch; pendingScratch = null; autoScratch(k === true ? undefined : k); }
      }, failEngine);
    } else failEngine();
  }
  // Older iPhones and iPads (before iOS 17) have no audioSession: a silent looping media element
  // makes the page count as media, so Web Audio is heard even with the silent switch on.
  function unmuteOldIos() {
    var ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (!ios) return;
    try {
      var sr = 8000, n = 800, buf = new ArrayBuffer(44 + n), v = new DataView(buf);
      var str = function (o, t) { for (var i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
      str(0, "RIFF"); v.setUint32(4, 36 + n, true); str(8, "WAVEfmt "); v.setUint32(16, 16, true);
      v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr, true);
      v.setUint16(32, 1, true); v.setUint16(34, 8, true); str(36, "data"); v.setUint32(40, n, true);
      for (var j = 0; j < n; j++) v.setUint8(44 + j, 128);
      var el = document.createElement("audio");
      el.setAttribute("x-webkit-airplay", "deny");
      el.loop = true; el.preload = "auto";
      el.src = URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
      var p = el.play(); if (p && p.catch) p.catch(function () {});
    } catch (e) { /* ignore */ }
  }
  ["pointerdown", "touchstart", "mousedown", "keydown", "click"].forEach(function (type) {
    document.addEventListener(type, initEngine, { capture: true, passive: true });
  });
  function failEngine() {
    engineFailed = true;
    $("now-on").textContent = "Scratching needs a newer browser. Please update this device's software.";
    $("btn-rec").disabled = true;
  }
  function applyVolumes() {
    if (!ctx) return;
    var t = ctx.currentTime;
    var deckLevel = Math.pow(settings.scratchVol / 100, 1.6) * 0.8;
    // beat on the record: the live beat plays exactly as loud as the record's copy of it
    var beatLevel = beatOnRecord() ? deckLevel * 0.85 * loopNorm : Math.pow(settings.beatVol / 100, 1.6) * 0.55;
    if (rec && rec.phase === "recording") beatLevel *= 0.35; // quieter while you talk, so the microphone hears you
    beatBus.gain.setTargetAtTime(beatLevel, t, 0.03);
    deckGain.gain.setTargetAtTime(deckLevel, t, 0.03);
  }
  function wakeAudio() {
    if (ctx && ctx.state !== "running") { try { var p = ctx.resume(); if (p && p.catch) p.catch(function () {}); } catch (e) { /* ignore */ } }
  }

  /* ---------- Drums and synths for the beats ---------- */
  var NOTE_INDEX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function noteFreq(name) {
    var m = /^([A-G])(b|#)?(-?\d)$/.exec(name);
    if (!m) return 110;
    var n = NOTE_INDEX[m[1]] + (m[2] === "b" ? -1 : m[2] === "#" ? 1 : 0) + (Number(m[3]) + 1) * 12;
    return 440 * Math.pow(2, (n - 69) / 12);
  }
  function env(g, t, peak, attack, decay) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }
  function noise(t, dur) {
    var s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
    return s;
  }
  function kick(t) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(smallSpeaker ? 85 : 55, t + 0.12);
    env(g, t, 0.8, 0.003, 0.3);
    o.connect(g); g.connect(beatBus); o.start(t); o.stop(t + 0.42);
  }
  function snare(t) {
    var n = noise(t, 0.2), hp = ctx.createBiquadFilter(), g = ctx.createGain();
    hp.type = "highpass"; hp.frequency.value = 1100;
    env(g, t, 0.5, 0.002, 0.17);
    n.connect(hp); hp.connect(g); g.connect(beatBus);
    var o = ctx.createOscillator(), g2 = ctx.createGain();
    o.type = "triangle"; o.frequency.setValueAtTime(190, t);
    env(g2, t, 0.35, 0.002, 0.08);
    o.connect(g2); g2.connect(beatBus); o.start(t); o.stop(t + 0.12);
  }
  function clap(t) {
    var n = noise(t, 0.25), bp = ctx.createBiquadFilter(), g = ctx.createGain();
    bp.type = "bandpass"; bp.frequency.value = 1500; bp.Q.value = 1.1;
    g.gain.setValueAtTime(0.0001, t);
    [0, 0.011, 0.022].forEach(function (d) {
      g.gain.setValueAtTime(0.6, t + d); g.gain.exponentialRampToValueAtTime(0.08, t + d + 0.009);
    });
    g.gain.setValueAtTime(0.5, t + 0.033); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    n.connect(bp); bp.connect(g); g.connect(beatBus);
  }
  function hat(t, open) {
    var n = noise(t, open ? 0.3 : 0.08), hp = ctx.createBiquadFilter(), g = ctx.createGain();
    hp.type = "highpass"; hp.frequency.value = 7200;
    env(g, t, open ? 0.16 : 0.2, 0.001, open ? 0.24 : 0.045);
    n.connect(hp); hp.connect(g); g.connect(beatBus);
  }
  function bass(t, note, dur, wave) {
    var o = ctx.createOscillator(), g = ctx.createGain(), f = noteFreq(note) * (smallSpeaker ? 2 : 1);
    o.type = wave; o.frequency.setValueAtTime(f, t);
    var out = o;
    if (wave !== "sine") {
      var lp = ctx.createBiquadFilter();
      lp.type = "lowpass"; lp.Q.value = 5;
      lp.frequency.setValueAtTime(wave === "square" ? 1400 : 1100, t);
      lp.frequency.exponentialRampToValueAtTime(260, t + Math.min(dur, 0.25));
      o.connect(lp); out = lp;
    }
    var peak = wave === "sine" ? 0.42 : 0.24;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.006);
    g.gain.setValueAtTime(peak, t + Math.max(0.01, dur - 0.04));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.03);
    out.connect(g); g.connect(beatBus); o.start(t); o.stop(t + dur + 0.06);
  }
  function chord(t, notes, dur) {
    var lp = ctx.createBiquadFilter(), g = ctx.createGain();
    lp.type = "lowpass"; lp.frequency.value = 1700;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.09, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.25);
    lp.connect(g); g.connect(beatBus);
    notes.forEach(function (n) {
      var o = ctx.createOscillator();
      o.type = "triangle"; o.frequency.value = noteFreq(n);
      o.connect(lp); o.start(t); o.stop(t + dur + 0.3);
    });
  }

  /* ---------- Beat player (a lookahead scheduler on the audio clock) ---------- */
  var BEATS = window.DJ_BEATS || [];
  var beat = null, step = 0, nextStepAt = 0, schedTimer = null, tempo = settings.tempo;
  var anchor = { at: 0, step: 0 }; // an even step and when it plays: used to line scratches up with the beat
  function stepDur() { return 60 / (beat.bpm * tempo) / 4; }
  function hit(line, s) { return line && line.replace("|", "").charAt(s) === "x"; }
  function scheduleStep(s, t) {
    if (s % 2 === 0) {
      if (tempo !== settings.tempo) tempo = settings.tempo;
      anchor = { at: t, step: s };
    }
    var sd = stepDur(), tt = t + (s % 2 === 1 ? beat.swing * sd : 0);
    if (hit(beat.kick, s)) kick(tt);
    if (hit(beat.snare, s)) snare(tt);
    if (hit(beat.clap, s)) clap(tt);
    if (hit(beat.open, s)) hat(tt, true);
    else if (hit(beat.hat, s)) hat(tt, false);
    (beat.bass || []).forEach(function (b) { if (b[1] === s) bass(tt, b[0], b[2] * sd, beat.wave || "sine"); });
    (beat.keys || []).forEach(function (k) { if (k[1] === s) chord(tt, k[0], k[2] * sd); });
    if (s === 0 && live && loopVoice) playVoice(t - 0.002);
  }
  function playVoice(t) {
    var buf = ctx.createBuffer(1, loopVoice.length, ctx.sampleRate), src = ctx.createBufferSource(), g = ctx.createGain();
    buf.getChannelData(0).set(loopVoice);
    src.buffer = buf; g.gain.value = 0.95 / 0.85; // as loud as in the record's copy
    src.connect(g); g.connect(beatBus); src.start(Math.max(t, ctx.currentTime));
  }
  function schedule() {
    if (!beat) return;
    if (ctx.currentTime > nextStepAt + 0.5) nextStepAt = ctx.currentTime + 0.05; // after a pause: do not catch up
    while (nextStepAt < ctx.currentTime + 0.12) {
      scheduleStep(step, nextStepAt);
      nextStepAt += stepDur();
      step = (step + 1) % 32;
    }
  }
  function startBeat(b) {
    initEngine();
    if (!ctx) return;
    wakeAudio();
    beat = b; step = 0; tempo = settings.tempo;
    if (settings.beatId !== b.id) setSetting("beatId", b.id);
    if (beatOnRecord()) { loadDeck(); renderBeats(); announce(b.name + " beat playing. Touch the record to scratch it."); return; }
    liveOff(); openGate(); applyVolumes();
    nextStepAt = ctx.currentTime + 0.06;
    clearInterval(schedTimer);
    schedTimer = setInterval(schedule, 25);
    schedule();
    renderBeats();
    announce(b.name + " beat playing.");
  }
  function stopBeat(quiet) {
    liveOff();
    clearInterval(schedTimer); schedTimer = null;
    var was = beat;
    beat = null;
    if (beatOnRecord()) send({ type: "motor", on: false }); // the record winds down
    renderBeats();
    if (!quiet && was) announce("Beat stopped.");
  }
  // When does the next half beat (eighth note) play? Used to line "Scratch for me" up with the beat.
  function nextEighth(from) {
    if (!beat) return from;
    var e = stepDur() * 2, k = Math.ceil((from - anchor.at) / e - 1e-6);
    return anchor.at + Math.max(0, k) * e;
  }

  /* ---------- "The record is the beat" (try-out: ?record=beat) ----------
     The beat is made once into a 2-bar loop (with the student's voice on beat 1, if they recorded one).
     The record plays it all the time; a finger slows, stops and scratches it; let go and it carries on. */
  function beatOnRecord() { return settings.holds === "beat"; }
  var loopToken = 0;
  function renderLoop(b, voice) {
    var sr = ctx.sampleRate, sd = 60 / (b.bpm * settings.tempo) / 4, L = Math.round(32 * sd * sr), tail = Math.round(1.2 * sr);
    // Made by our own small renderer (mini-render.js): the browser's offline renderer gave a hiss on iPhone.
    var off = new window.DJ_MiniContext(sr, L + tail);
    var keep = { ctx: ctx, beatBus: beatBus, beat: beat, tempo: tempo, live: live, anchor: anchor };
    var bus = off.createGain(); bus.gain.value = 0.85; bus.connect(off.destination);
    ctx = off; beatBus = bus; beat = b; tempo = settings.tempo; live = false;
    try { for (var s = 0; s < 32; s++) scheduleStep(s, 0.002 + s * sd); }
    finally { ctx = keep.ctx; beatBus = keep.beatBus; beat = keep.beat; tempo = keep.tempo; live = keep.live; anchor = keep.anchor; }
    var done = function (r) {
      var out = new Float32Array(L), i;
      out.set(r.subarray(0, L));
      for (i = 0; i < tail; i++) out[i] += r[L + i]; // ring-outs from the end of the loop carry over to its start
      if (voice) for (i = 0; i < voice.length && i < L; i++) out[i] += voice[i] * 0.95;
      var peak = 0;
      for (i = 0; i < L; i++) { var a = Math.abs(out[i]); if (a > peak) peak = a; }
      var g = peak > 0.95 ? 0.95 / peak : 1;
      if (g < 1) for (i = 0; i < L; i++) out[i] *= g;
      return { data: out, norm: g };
    };
    return new Promise(function (res, rej) {
      setTimeout(function () { try { res(done(off.render())); } catch (err) { rej(err); } }, 0);
    });
  }
  // Put the right thing on the record: the beat loop (beat mode, beat playing) or the plain sound.
  function loadDeck() {
    if (!engineReady) return;
    var my = ++loopToken;
    if (beatOnRecord() && beat) {
      var b = beat, voice = current && current.kind === "voice" ? current.data : null;
      renderLoop(b, voice).then(function (r) {
        if (my !== loopToken || beat !== b) return;
        var data = r.data;
        loopNorm = r.norm; loopVoice = voice; loopLen = data.length;
        applyVolumes();
        send({ type: "loop", on: true, motor: true });
        // the record's copy waits quietly; the beat itself is played live (see onDeckMessage)
        deck.port.postMessage({ type: "sound", data: data, keep: true, quiet: true }, [data.buffer]);
      }, function () { /* ignore */ });
      return;
    }
    liveOff(); loopVoice = null; applyVolumes();
    openGate();
    send({ type: "loop", on: false, motor: false });
    var d = soundData(current), padded = new Float32Array(d.length + Math.floor(PAD * ctx.sampleRate));
    padded.set(d);
    deck.port.postMessage({ type: "sound", data: padded }, [padded.buffer]);
    recordAngle = 0; // the cue mark goes back to the top
  }

  /* ---------- What is on the record ---------- */
  var SOUNDS = (window.DJ_SOUNDS || []).map(function (s) { return Object.assign({ kind: "built" }, s); });
  var soundCache = {};
  var voices = [];            // { id, name, color, data, kind: "voice" } in memory only
  var voiceCount = 0;
  var VOICE_COLORS = ["#ff9f43", "#b48cff", "#6ee7ff", "#ff7ab8", "#9dff6e", "#ffd23f"];
  var current = SOUNDS[0];
  var PAD = 0.35;             // seconds of silence after the sound, so scratching past the end is quiet
  function soundData(s) {
    if (s.kind === "voice") return s.data;
    if (!soundCache[s.id]) soundCache[s.id] = window.DJ_MAKE_SOUND(s.id, ctx.sampleRate);
    return soundCache[s.id];
  }
  function putOnRecord(s) {
    current = s;
    $("label").setAttribute("fill", s.color);
    $("label-word").textContent = s.word || "";
    $("label-word").setAttribute("display", s.kind === "voice" ? "none" : "inline");
    $("label-mic").setAttribute("display", s.kind === "voice" ? "inline" : "none");
    if (!engineFailed) $("now-on").textContent = "On the record: " + s.name;
    renderSounds();
    if (!engineReady) return;
    if (beatOnRecord() && beat && s.kind !== "voice") return; // beat mode: the beat stays on the record
    loadDeck();
  }

  /* ---------- Scratching ---------- */
  var OMEGA = TWO_PI * (100 / 3) / 60;   // 33 1/3 turns a minute: normal speed
  var recordAngle = 0, spinSpeed = 0;     // radians, radians per second (free spinning)
  var held = false, heldBy = null, lastAngle = 0, lastMoveAt = 0, lastT = 0, vel = 0, moved = 0, downAt = 0, sentZero = true;
  var moves = null;                       // the "scratch for me" pattern playing now, in audio clock time
  function send(msg) { if (!deck) return; if (msg.type !== "nudge") liveOff(); deck.port.postMessage(msg); }
  /* Beat on the record and nobody touching it: the beat is played live, note by note, the same way as
     when the record holds a sound (the made-ahead copy sounded crunchy on iPhone). The record engine keeps
     its place in its copy, quietly, and takes over the moment a finger, a pattern or Stop needs it. */
  var live = false, loopLen = 0;
  function onDeckMessage(e) {
    var m = e.data;
    if (!m || m.type !== "steady" || !beatOnRecord() || !beat || live) return;
    var sr = ctx.sampleRate, q = 128 / sr;
    var at = Math.ceil(Math.max(ctx.currentTime + 0.06, liveOffUntil) / q) * q; // on a block edge, a little ahead
    var p = (((m.pos + (at - m.at) * sr) % m.len) + m.len) % m.len / sr; // where the record's copy will be then
    var sd = stepDur(), k = Math.ceil((p - 0.002) / sd - 1e-6);
    if (k < 0) k = 0;
    live = true;
    step = k % 32; nextStepAt = at + (0.002 + k * sd - p);
    clearInterval(schedTimer); schedTimer = setInterval(schedule, 25); schedule();
    var g = liveGate.gain;
    g.cancelScheduledValues(ctx.currentTime); g.setValueAtTime(0, ctx.currentTime);
    g.setValueAtTime(0, at); g.linearRampToValueAtTime(1, at + 0.01);
    deck.port.postMessage({ type: "handoff", at: at });
  }
  function openGate() { // the beat is heard as usual (the record holds a sound)
    liveGate.gain.cancelScheduledValues(ctx.currentTime); liveGate.gain.setValueAtTime(1, ctx.currentTime);
  }
  function liveOff() {
    if (!live || !ctx) return;
    live = false;
    clearInterval(schedTimer); schedTimer = null;
    var t = ctx.currentTime, g = liveGate.gain;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + 0.006);
    liveOffUntil = t + 0.15; // notes already lined up stay silent
  }

  var platter = $("platter");
  // Where a finger is, in the drawing's units (the record's middle is 200,200; its edge is 186 away).
  var svgEl = document.querySelector(".tt-svg");
  function svgPoint(e) {
    var r = svgEl.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * 400, y: (e.clientY - r.top) / r.height * 400, scale: r.width / 400 };
  }
  function angleOf(pt) { return Math.atan2(pt.y - 200, pt.x - 200); }
  function wrapPi(a) { while (a > Math.PI) a -= TWO_PI; while (a < -Math.PI) a += TWO_PI; return a; }
  // The record turns exactly with the finger (so the sticker stays under it). The sound follows the
  // record's position, and between the screen's touch reports it keeps the finger's speed, so it is
  // smooth (no wobble) and stops when the finger stops.
  var lastEvT = 0;
  platter.addEventListener("pointerdown", function (e) {
    if (held || engineFailed) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    wakeAudio();
    var pt = svgPoint(e);
    if (settings.targetOnly && settings.target !== "off" && !onTarget(pt)) return; // only the target scratches
    try { platter.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    held = true; heldBy = e.pointerId; moves = null;
    lastAngle = angleOf(pt); lastEvT = e.timeStamp; lastMoveAt = now(); vel = 0; moved = 0; downAt = now();
    platter.classList.add("is-held");
    showTargetActive(onTarget(pt));
    send({ type: "touch", hold: true, rate: 0, follow: true });
  });
  platter.addEventListener("pointermove", function (e) {
    if (!held || e.pointerId !== heldBy) return;
    var evs = (e.getCoalescedEvents && e.getCoalescedEvents().length) ? e.getCoalescedEvents() : [e];
    var pt, total = 0;
    for (var i = 0; i < evs.length; i++) {
      pt = svgPoint(evs[i]);
      var a = angleOf(pt), d = wrapPi(a - lastAngle), x = pt.x - 200, y = pt.y - 200;
      lastAngle = a;
      if (Math.sqrt(x * x + y * y) < 22) continue; // too near the middle to tell which way it turns
      recordAngle += d; moved += Math.abs(d); total += d;
    }
    showTargetActive(onTarget(pt));
    lastMoveAt = now();
    var dtm = Math.max(0.008, (e.timeStamp - lastEvT) / 1000);
    lastEvT = e.timeStamp;
    vel = vel * 0.2 + (total / OMEGA / dtm) * 0.8; // record speed (1 = normal)
    if (ctx) send({ type: "nudge", d: total / OMEGA * ctx.sampleRate * settings.sens, v: clamp(vel * settings.sens, -12, 12) });
  });
  function release(e) {
    if (!held || (e && e.pointerId !== heldBy)) return;
    held = false; heldBy = null; vel = 0;
    platter.classList.remove("is-held");
    showTargetActive(false);
    send({ type: "touch", hold: false, rate: 0 });
    // A tap (no turning) is "scratch for me": a student who can only tap still scratches.
    if (moved < 0.12 && now() - downAt < 450) autoScratch();
  }
  platter.addEventListener("pointerup", release);
  platter.addEventListener("pointercancel", release);
  platter.addEventListener("lostpointercapture", release);
  platter.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  // VoiceOver / Switch Control "activate" sends a click without pointer events.
  platter.addEventListener("click", function (e) { if (e.detail === 0) autoScratch(); });

  // "Scratch for me": a short pattern of moves (rate = speed and way round), timed on the audio clock.
  function patternMoves(kind, e) {
    var h = e / 2;
    if (kind === "wicka") return [[h / 2, 3], [h / 2, -3], [h / 2, 3], [h / 2, -3], [h / 2, 3], [h / 2, -3], [h / 2, 3], [h / 2, -3]];
    if (kind === "long") return [[e, 1.3], [e, -1.3]];
    if (kind === "play") {
      var len = soundData(current).length / ctx.sampleRate;
      return [[Math.min(len, 4), 1]];
    }
    return [[h, 2], [h, -2], [h, 2], [h, -2]]; // baby scratch
  }
  function autoScratch(kind) {
    if (!engineReady) { initEngine(); if (ctx && !engineFailed) pendingScratch = kind || true; return; }
    wakeAudio();
    var e = beat ? stepDur() * 2 : 0.3;
    var t = ctx.currentTime + 0.03;
    var loopNow = beatOnRecord() && beat;
    if (beat && settings.onBeat && !loopNow) t = nextEighth(t);
    var list = [], at = t;
    patternMoves(kind || settings.pattern, e).forEach(function (m) {
      list.push({ at: at, end: at + m[0], rate: m[1] }); at += m[0];
    });
    moves = list;
    send({ type: "moves", moves: list, cue: !loopNow });
    recordAngleCue = !loopNow;
  }
  var recordAngleCue = false;

  // Keyboard on the record: Space / Enter = scratch for me; arrows (held) turn it by hand.
  var keyTurn = 0;
  function keyHold(dir) {
    if (keyTurn === dir || engineFailed) return;
    keyTurn = dir; moves = null; wakeAudio();
    send({ type: "touch", hold: true, rate: dir * 1.6 });
  }
  function keyRelease() {
    if (!keyTurn) return;
    keyTurn = 0;
    send({ type: "touch", hold: false, rate: 0 });
  }

  // Hold to scratch (switch option): while the switch is held the record turns forward from the
  // start of the sound; when it is let go the record turns back the same way, then stops.
  var HOLD_FWD = 1, HOLD_BACK = -1.6, HOLD_MAX = 4;
  var holding = null; // { at: audio time the turn started, via: "key" | pointer id }
  function holdStart(via) {
    initEngine();
    if (holding || !engineReady || keyTurn) return;
    wakeAudio();
    moves = null;
    holding = { at: ctx.currentTime, via: via };
    send({ type: "cue" });
    send({ type: "touch", hold: true, rate: HOLD_FWD });
    recordAngle = 0;
    setDown(true);
  }
  function holdEnd(via) {
    if (!holding || (via !== undefined && holding.via !== via)) return;
    var fwd = clamp(ctx.currentTime - holding.at, 0.12, HOLD_MAX), back = fwd * HOLD_FWD / -HOLD_BACK;
    holding = null;
    setDown(false);
    send({ type: "touch", hold: false, rate: 0 });
    var t = ctx.currentTime + 0.01;
    moves = [{ at: t, end: t + back, rate: HOLD_BACK }];
    send({ type: "moves", moves: moves });
  }
  function setDown(on) { Array.prototype.forEach.call(document.querySelectorAll(".scratch-btn"), function (b) { b.classList.toggle("is-down", on); }); }
  function holdMode() { return settings.press === "hold"; }
  function showPressMode() {
    $("auto-label").textContent = holdMode() ? "Hold to scratch" : "Scratch for me";
    $("kid-scratch-label").textContent = holdMode() ? "Hold" : "Scratch";
  }

  /* ---------- Finger target (for OT: a spot to put a finger on) ---------- */
  var TARGET_R = { s: 26, m: 38, l: 52 };
  var SPOTS = { right: [330, 200], left: [70, 200], top: [200, 70], bottom: [200, 330] };
  function targetCentre() { return SPOTS[settings.spot] || SPOTS.right; }
  function onTarget(pt) {
    if (settings.target === "off" || !pt) return false;
    // the target turns with the record: turn the finger's spot back to the record's own position
    var x = pt.x - 200, y = pt.y - 200, ca = Math.cos(recordAngle), sa = Math.sin(recordAngle);
    var rx = x * ca + y * sa + 200, ry = -x * sa + y * ca + 200;
    var c = targetCentre(), dx = rx - c[0], dy = ry - c[1];
    return Math.sqrt(dx * dx + dy * dy) <= TARGET_R[settings.target] + 14; // a little forgiving
  }
  function drawTarget() {
    var g = $("target"), off = settings.target === "off";
    g.setAttribute("display", off ? "none" : "inline");
    if (off) return;
    var c = targetCentre(), r = TARGET_R[settings.target];
    g.setAttribute("transform", "translate(" + c[0] + " " + c[1] + ")");
    $("target-ring").setAttribute("r", r);
    $("target-edge").setAttribute("r", r + 6);
    $("target-dot").setAttribute("r", Math.max(7, r * 0.28));
    $("platter").setAttribute("aria-label", "Record. Put a finger on the yellow sticker and move it round, back and forth, to scratch. Tap, or press Space, to scratch for me. Arrow keys turn it.");
  }
  function showTargetActive(on) { $("target").classList.toggle("is-on", !!on); }

  /* ---------- Drawing: the record turns ---------- */
  var recordEl = $("record-svg"), lastFrame = now();
  function frame() {
    var t = now(), dt = Math.min(0.1, (t - lastFrame) / 1000);
    lastFrame = t;
    if (held) {
      spinSpeed = 0;
    } else if (holding) {
      if (ctx.currentTime - holding.at > HOLD_MAX) holdEnd(); // never stuck on
      recordAngle += HOLD_FWD * OMEGA * dt; spinSpeed = 0;
    } else if (keyTurn) {
      recordAngle += keyTurn * 1.6 * OMEGA * dt; spinSpeed = 0;
    } else if (moves && ctx) {
      var ct = ctx.currentTime, r = 0;
      if (recordAngleCue && ct >= moves[0].at) { recordAngle = 0; recordAngleCue = false; }
      for (var i = 0; i < moves.length; i++) if (ct >= moves[i].at && ct < moves[i].end) { r = moves[i].rate; break; }
      recordAngle += r * OMEGA * dt;
      if (ct >= moves[moves.length - 1].end) moves = null;
      spinSpeed = 0;
    } else {
      var want = (beat && (settings.spin || beatOnRecord())) ? OMEGA : 0;
      var k = beatOnRecord() ? (want ? 8 : 3) : 4; // beat mode: matches the sound speeding up / winding down
      spinSpeed += (want - spinSpeed) * Math.min(1, dt * k); // starts and stops smoothly
      recordAngle += spinSpeed * dt;
    }
    recordEl.style.transform = "rotate(" + (recordAngle * 180 / Math.PI).toFixed(2) + "deg)";
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  /* ---------- Buttons: beats and sounds ---------- */
  var NOTE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V5l11-2v13" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/><circle cx="6.5" cy="18" r="3" fill="currentColor"/><circle cx="17.5" cy="16" r="3" fill="currentColor"/></svg>';
  var STOP_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/></svg>';
  var MIC_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8.5" y="3" width="7" height="12" rx="3.5" fill="currentColor"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
  function renderBeats() {
    var box = $("beats");
    if (!box.children.length) {
      BEATS.forEach(function (b) {
        var btn = document.createElement("button");
        btn.type = "button"; btn.className = "tile"; btn.dataset.beat = b.id;
        btn.innerHTML = '<span class="swatch" style="background:' + b.color + '">' + NOTE_ICON + '</span><span>' + b.name + '</span>';
        btn.addEventListener("click", function () { if (beat && beat.id === b.id) stopBeat(); else startBeat(b); });
        box.appendChild(btn);
      });
      var stop = document.createElement("button");
      stop.type = "button"; stop.className = "tile"; stop.dataset.beat = "none";
      stop.innerHTML = '<span class="swatch" style="background:#d8dde8">' + STOP_ICON + '</span><span>No beat</span>';
      stop.addEventListener("click", function () { stopBeat(); });
      box.appendChild(stop);
    }
    var kb = $("kid-beat");
    kb.setAttribute("aria-pressed", beat ? "true" : "false");
    $("kid-beat-label").textContent = beat ? "Stop" : "Beat";
    Array.prototype.forEach.call(box.children, function (btn) {
      var on = btn.dataset.beat === "none" ? !beat : !!(beat && beat.id === btn.dataset.beat);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }
  function chip(s) {
    var btn = document.createElement("button");
    btn.type = "button"; btn.className = "chip";
    btn.setAttribute("aria-pressed", s === current ? "true" : "false");
    btn.innerHTML = '<span class="dot" style="background:' + s.color + '">' + (s.kind === "voice" ? MIC_ICON : "") + '</span><span></span>';
    btn.lastChild.textContent = s.name;
    btn.addEventListener("click", function () {
      wakeAudio();
      putOnRecord(s);
      preview(s); // hear what it is
      announce(s.name + " is on the record.");
    });
    return btn;
  }
  function renderSounds() {
    var a = $("sounds"), b = $("voices"), focusName = document.activeElement && document.activeElement.classList.contains("chip") ? document.activeElement.textContent : null;
    a.textContent = ""; b.textContent = "";
    SOUNDS.forEach(function (s) { a.appendChild(chip(s)); });
    voices.forEach(function (s) { b.appendChild(chip(s)); });
    renderKidVoices();
    if (voices.length) {
      var clr = document.createElement("button");
      clr.type = "button"; clr.className = "chip chip-clear";
      clr.innerHTML = '<span class="dot" style="background:#d8dde8"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg></span><span>Clear my recordings</span>';
      clr.addEventListener("click", clearVoices);
      b.appendChild(clr);
    }
    if (focusName) {
      var again = Array.prototype.filter.call(document.querySelectorAll(".chip"), function (c) { return c.textContent === focusName; })[0];
      if (again) again.focus();
    }
  }
  // Simple screen: a pad for each recording (its colour, a microphone and its number).
  // Tap a pad: it plays on the beat (like a DJ's sampler) and goes on the record to scratch.
  var padIds = "";
  function renderKidVoices() {
    var box = $("kid-voices"), ids = voices.map(function (v) { return v.id; }).join(",");
    if (ids !== padIds) {
      padIds = ids;
      var keep = document.activeElement && box.contains(document.activeElement) ? document.activeElement.dataset.voice : null;
      box.textContent = "";
      voices.forEach(function (v) {
        var btn = document.createElement("button");
        btn.type = "button"; btn.className = "kid kid-voice"; btn.dataset.voice = v.id;
        btn.style.background = v.color;
        btn.setAttribute("aria-label", v.name);
        btn.innerHTML = MIC_ICON + "<span>" + v.num + "</span>";
        // finger or mouse: plays the moment it goes down, so it can be tapped like a drum pad
        btn.addEventListener("pointerdown", function (e) {
          if (e.button > 0) return;
          e.preventDefault(); // no focus, so Space (a switch) still scratches
          padHit(v);
        });
        btn.addEventListener("click", function (e) { if (e.detail === 0) padHit(v); }); // keyboard
        box.appendChild(btn);
        if (keep === v.id) btn.focus();
      });
      box.hidden = !voices.length;
      root.classList.toggle("has-voices", voices.length > 0);
    }
    Array.prototype.forEach.call(box.children, function (btn) {
      btn.setAttribute("aria-pressed", current && btn.dataset.voice === current.id ? "true" : "false");
    });
  }
  function padHit(v) {
    if (!engineReady || !v.data) return;
    wakeAudio();
    if (current !== v) { putOnRecord(v); announce(v.name + " is on the record."); }
    playVoiceOnBeat(v);
  }
  // Play a recording once, starting on the next half beat when a beat is playing.
  function playVoiceOnBeat(v) {
    if (!engineReady || !v.data) return;
    var t = ctx.currentTime + 0.02;
    if (beat && settings.onBeat) t = nextEighth(t);
    if (!v.buf) { v.buf = ctx.createBuffer(1, v.data.length, ctx.sampleRate); v.buf.getChannelData(0).set(v.data); }
    if (v.src) { try { v.src.stop(t); } catch (e) { /* ignore */ } } // a new tap cuts the last one off
    var src = ctx.createBufferSource();
    src.buffer = v.buf; src.connect(deckGain); src.start(t);
    v.src = src;
    var btn = document.querySelector('#kid-voices [data-voice="' + v.id + '"]');
    if (btn) {
      var wait = Math.max(0, (t - ctx.currentTime) * 1000), len = v.data.length / ctx.sampleRate * 1000, my = (v.hits = (v.hits || 0) + 1);
      setTimeout(function () { btn.classList.add("is-playing"); }, wait);
      setTimeout(function () { if (v.hits === my) btn.classList.remove("is-playing"); }, wait + len);
    }
  }
  // Hear what is on the record once: a recording plays on the beat; a built-in sound plays from the record.
  function preview(s) {
    if (!engineReady) return;
    if (s.kind === "voice" && s.data) { wakeAudio(); playVoiceOnBeat(s); return; }
    autoScratch("play");
  }
  function clearVoices() {
    voices.forEach(function (v) { v.data = null; v.buf = null; v.src = null; });
    voices = [];
    if (current.kind === "voice") putOnRecord(SOUNDS[0]); else renderSounds();
    announce("Your recordings are cleared.");
    $("btn-rec").focus();
  }

  /* ---------- Record my voice (memory only) ---------- */
  var rec = null; // { stream, src, node, sink, chunks, timer, startAt, beatWas }
  var recBtn = $("btn-rec");
  function recLabel(text) {
    $("rec-label").textContent = text;
    // the simple screen's round button has room for one short word
    $("kid-mic-label").textContent = text === "Record my voice" ? "My voice" : /^\d/.test(text) ? text.replace("…", "") : rec && rec.phase === "recording" ? (rec.hold ? "Talk!" : "Stop") : "Wait";
  }
  /* Hold the button and talk, let go to finish (like a walkie-talkie). A quick tap, a key or a switch
     starts it instead, and a second tap (or the time limit) finishes it. */
  var micPress = null;
  function micDown() {
    if (rec) { // recording started with a tap: this press finishes it
      micPress = null;
      if (rec.phase === "recording") stopRecording(); else cancelRecording("Recording cancelled.");
      return;
    }
    micPress = { at: now() };
    startRecording();
    if (rec) rec.hold = true;
  }
  function micUp() {
    if (!micPress) return;
    var held = now() - micPress.at;
    micPress = null;
    if (!rec) return;
    if (held < 350 || rec.phase !== "recording") { // a tap, or let go while the microphone was still starting
      rec.hold = false;
      recLabel(rec.phase === "recording" ? "Recording… tap to stop" : "Waiting for the microphone");
      return;
    }
    stopRecording();
  }
  [recBtn, $("kid-mic")].forEach(function (btn) {
    btn.addEventListener("pointerdown", function (e) {
      if (e.button > 0) return;
      e.preventDefault();
      try { btn.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      micDown();
    });
    btn.addEventListener("pointerup", micUp);
    btn.addEventListener("pointercancel", micUp);
    btn.addEventListener("contextmenu", function (e) { e.preventDefault(); }); // a long press must not open a menu
    btn.addEventListener("keydown", function (e) {
      if (e.key !== " " && e.key !== "Enter") return;
      e.preventDefault(); e.stopPropagation();
      if (!e.repeat) micDown();
    });
    btn.addEventListener("keyup", function (e) {
      if (e.key !== " " && e.key !== "Enter") return;
      e.preventDefault(); e.stopPropagation();
      micUp();
    });
  });
  function startRecording() {
    if (!engineReady) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      announceRec("This browser cannot use the microphone here.");
      return;
    }
    wakeAudio();
    rec = { phase: "asking", chunks: [], beatWas: beat };
    recBtn.classList.add("is-recording"); $("kid-mic").classList.add("is-recording");
    recLabel("Waiting for the microphone");
    // iPhone/iPad: the page asks for "playback" so sound works on silent, but "playback" cannot use the
    // microphone (Safari then says there is none). Switch to "play-and-record" for the recording only.
    setSession("play-and-record");
    // Ask straight away, inside the tap (iPad Safari needs that). If the fancy request fails, try a plain one.
    var gum = function (c) { return navigator.mediaDevices.getUserMedia(c); };
    gum({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })["catch"](function (err) {
      if (err && err.name === "NotAllowedError") throw err;
      return gum({ audio: true });
    }).then(function (stream) {
      if (!rec || rec.phase !== "asking") { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      rec.stream = stream;
      if (settings.recQuiet && beat) stopBeat(true);
      if (settings.recCount && !rec.hold) countdown(3); else beginCapture();
    }, function (err) {
      cancelRecording();
      var name = (err && err.name) || "Error";
      announceRec(name === "NotAllowedError"
        ? "The microphone is turned off for this page. An adult can allow it in Settings > Apps > Safari > Microphone, or with the aA button in the address bar."
        : name === "NotFoundError" ? "No microphone was found. (" + name + ")"
        : "The microphone could not start. (" + name + ")");
    });
  }
  function beep(f, len) {
    var o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + 0.01;
    o.frequency.value = f; env(g, t, 0.25, 0.005, len);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + len + 0.05);
  }
  function countdown(n) {
    if (!rec) return;
    rec.phase = "counting";
    recLabel(String(n) + "…");
    announce(String(n));
    beep(n > 1 ? 660 : 880, 0.12);
    rec.timer = setTimeout(function () { if (n > 1) countdown(n - 1); else beginCapture(); }, 800);
  }
  function beginCapture() {
    if (!rec) return;
    try {
      rec.src = ctx.createMediaStreamSource(rec.stream);
      rec.node = new AudioWorkletNode(ctx, "dj-mic", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
      rec.sink = ctx.createGain(); rec.sink.gain.value = 0;
      rec.src.connect(rec.node); rec.node.connect(rec.sink); rec.sink.connect(ctx.destination);
    } catch (e) { cancelRecording(); announceRec("The microphone could not start."); return; }
    rec.node.port.onmessage = function (e) { if (rec) rec.chunks.push(e.data); };
    rec.phase = "recording";
    rec.startAt = now();
    applyVolumes(); // the beat goes quieter while you talk
    recLabel(rec.hold ? "Recording… let go to stop" : "Recording… tap to stop");
    announce("Recording. Say something!");
    var max = settings.recLen * 1000;
    (function tick() {
      if (!rec || rec.phase !== "recording") return;
      var u = (now() - rec.startAt) / max;
      $("rec-fill").style.width = Math.min(100, u * 100) + "%";
      $("kid-mic").style.setProperty("--p", Math.min(100, u * 100).toFixed(1));
      if (u >= 1) { stopRecording(); return; }
      rec.raf = requestAnimationFrame(tick);
    })();
  }
  function setSession(type) {
    try { if (navigator.audioSession) navigator.audioSession.type = type; } catch (e) { /* ignore */ }
  }
  function closeMic(r) {
    setSession("playback");
    setTimeout(wakeAudio, 120); // an iPhone can pause the sound when it switches back from the microphone
    clearTimeout(r.timer); cancelAnimationFrame(r.raf);
    if (r.node) { try { r.node.port.postMessage("stop"); r.src.disconnect(); r.node.disconnect(); r.sink.disconnect(); } catch (e) { /* ignore */ } }
    if (r.stream) r.stream.getTracks().forEach(function (t) { t.stop(); }); // the microphone light goes off
    recBtn.classList.remove("is-recording"); $("kid-mic").classList.remove("is-recording");
    $("rec-fill").style.width = "0";
    $("kid-mic").style.removeProperty("--p");
    applyVolumes();
    recLabel("Record my voice");
    if (settings.recQuiet && r.beatWas && !beat) startBeat(r.beatWas);
  }
  function cancelRecording(msg) {
    var r = rec; rec = null;
    if (r) closeMic(r);
    if (msg) announce(msg);
  }
  function stopRecording() {
    var r = rec; rec = null;
    if (!r) return;
    var chunks = r.chunks;
    closeMic(r);
    var total = 0;
    chunks.forEach(function (c) { total += c.length; });
    var raw = new Float32Array(total), o = 0;
    chunks.forEach(function (c) { raw.set(c, o); o += c.length; });
    var clip = tidy(raw, ctx.sampleRate);
    if (!clip) { announceRec("I could not hear anything. Try again, a bit closer to the microphone."); return; }
    voiceCount++;
    var v = { id: "voice" + voiceCount, num: voiceCount, name: "My voice " + voiceCount, kind: "voice", data: clip, color: VOICE_COLORS[(voiceCount - 1) % VOICE_COLORS.length] };
    voices.push(v);
    if (voices.length > 6) { var old = voices.shift(); old.data = null; old.buf = null; }
    putOnRecord(v);
    preview(v);
    announce(v.name + " is on the record. Scratch it!");
  }
  var recHelpText = $("rec-help").textContent;
  function announceRec(text) {
    $("rec-help").textContent = text;
    announce(text);
    setTimeout(function () { $("rec-help").textContent = recHelpText; }, 6000);
  }
  // Cut the quiet parts off both ends, fade the edges, and make it loud enough.
  function tidy(raw, sr) {
    var peak = 0, i;
    for (i = 0; i < raw.length; i++) { var a = Math.abs(raw[i]); if (a > peak) peak = a; }
    if (peak < 0.02) return null;
    var th = Math.max(0.012, peak * 0.1), start = 0, end = raw.length - 1;
    while (start < raw.length && Math.abs(raw[start]) < th) start++;
    while (end > start && Math.abs(raw[end]) < th) end--;
    start = Math.max(0, start - Math.floor(0.02 * sr));
    end = Math.min(raw.length, end + Math.floor(0.1 * sr));
    if (end - start < 0.08 * sr) return null;
    var out = raw.slice(start, end), fade = Math.floor(0.006 * sr), g = 0.9 / peak;
    for (i = 0; i < out.length; i++) {
      var f = Math.min(1, i / fade, (out.length - 1 - i) / fade);
      out[i] *= g * f;
    }
    return out;
  }

  /* ---------- Keys and switches ---------- */
  document.addEventListener("keydown", function (e) {
    if (openPanel) {
      if (e.key === "Escape") { e.preventDefault(); hidePanel(); }
      else if (e.key === "Tab") trapTab(e);
      return;
    }
    if (e.key === "Escape") { if (pseudoFs) toggleFullscreen(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var t = e.target, onRecord = t === platter || (t && t.classList && t.classList.contains("scratch-btn")), onNothing = !t || t === document.body || t === document.documentElement;
    if (!onRecord && !onNothing) return; // Space on a button does that button's job
    if (e.key === " " || e.key === "Enter") {
      // A switch (it types Space or Enter) or a key: scratch for me, or hold to scratch.
      e.preventDefault();
      if (e.repeat) return;
      if (holdMode()) holdStart("key"); else autoScratch();
    } else if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault(); keyHold(1); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault(); keyHold(-1); }
  });
  document.addEventListener("keyup", function (e) {
    if (/^Arrow/.test(e.key)) keyRelease();
    if (e.key === " " || e.key === "Enter") { if (holding && holding.via === "key") { e.preventDefault(); holdEnd("key"); } }
  });
  window.addEventListener("blur", function () { keyRelease(); holdEnd(); });
  // The big button (and the simple screen's Scratch): a press scratches for me, or (hold mode) holding it turns the record.
  Array.prototype.forEach.call(document.querySelectorAll(".scratch-btn"), function (btn) {
    btn.addEventListener("pointerdown", function (e) {
      if (!holdMode() || (e.pointerType === "mouse" && e.button !== 0)) return;
      e.preventDefault();
      try { btn.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      holdStart(e.pointerId);
    });
    ["pointerup", "pointercancel", "lostpointercapture"].forEach(function (ev) {
      btn.addEventListener(ev, function (e) { holdEnd(e.pointerId); });
    });
    btn.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    btn.addEventListener("click", function (e) {
      // Hold mode: pointer presses are handled above. A click with no pointer (VoiceOver, Switch Control)
      // cannot be held, so it does a short turn forward and back.
      if (holdMode()) { if (e.detail === 0 && !holding) { holdStart("click"); setTimeout(function () { holdEnd("click"); }, 450); } return; }
      autoScratch();
    });
  });
  // The simple screen's Beat button: plays the last beat picked (Teacher panel), or stops it.
  $("kid-beat").addEventListener("click", function () {
    if (beat) { stopBeat(); return; }
    var b = BEATS.filter(function (x) { return x.id === settings.beatId; })[0] || BEATS[0];
    startBeat(b);
  });

  /* ---------- Simple or full student screen ---------- */
  var sideEl = document.querySelector(".side");
  function applyLayout() {
    var simple = settings.layout !== "full";
    root.classList.toggle("is-simple", simple);
    var groups = document.querySelectorAll(".side > .group, .panel-side > .group");
    var into = simple ? $("panel-side") : sideEl;
    Array.prototype.forEach.call(groups, function (g) { into.appendChild(g); });
    sideEl.hidden = simple;
    $("settings-label").textContent = simple ? "Teacher" : "Settings";
    $("settings-title").textContent = simple ? "Teacher" : "Settings";
  }

  /* ---------- Panels ---------- */
  var openPanel = null, returnFocus = null;
  function showPanel(id, opener) {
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
  $("btn-settings").addEventListener("click", function (e) {
    if (rec) cancelRecording();
    showPanel("panel-settings", e.currentTarget);
  });

  /* ---------- Settings controls ---------- */
  function sel(id, key, num, after) {
    var el = $(id);
    el.value = String(settings[key]);
    el.addEventListener("change", function () { setSetting(key, num ? Number(el.value) : el.value); if (after) after(); });
  }
  function chk(id, key, after) {
    var el = $(id);
    el.checked = !!settings[key];
    el.addEventListener("change", function () { setSetting(key, el.checked); if (after) after(); });
  }
  function range(id, key, outId) {
    var el = $(id);
    el.value = settings[key]; $(outId).textContent = settings[key] + "%";
    el.addEventListener("input", function () { setSetting(key, Number(el.value)); $(outId).textContent = el.value + "%"; applyVolumes(); });
  }
  sel("set-tempo", "tempo", true, function () { if (beatOnRecord() && beat) loadDeck(); });
  sel("set-holds", "holds", false, function () { var b = beat; if (b) { stopBeat(true); startBeat(b); } else loadDeck(); });
  range("set-beat-vol", "beatVol", "beat-vol-out");
  range("set-scratch-vol", "scratchVol", "scratch-vol-out");
  chk("set-spin", "spin");
  sel("set-pattern", "pattern", false);
  chk("set-onbeat", "onBeat");
  sel("set-rec-len", "recLen", true);
  chk("set-rec-quiet", "recQuiet");
  chk("set-rec-count", "recCount");
  sel("set-press", "press", false, showPressMode);
  sel("set-layout", "layout", false, applyLayout);
  sel("set-sens", "sens", true);
  sel("set-target", "target", false, drawTarget);
  sel("set-spot", "spot", false, drawTarget);
  chk("set-target-only", "targetOnly");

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
    if (on && !was) announce("Full screen. To leave, use the Exit full screen button in the top corner.");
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
  $("btn-exit-fs").addEventListener("click", toggleFullscreen);

  // Quiet when the page is hidden (another tab, the iPad going to sleep). The microphone always stops.
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) return;
    if (rec) cancelRecording();
    if (beat) stopBeat(true);
    keyRelease(); holdEnd();
  });

  /* ---------- Start ---------- */
  applyLayout();
  renderBeats();
  showPressMode();
  drawTarget();
  putOnRecord(current);
  if (isStandalone()) { pseudoFs = true; updateFs(); }

  window.DJBooth = {
    _debug: function () { return { ctx: ctx, deckGain: deckGain, beatBus: beatBus, master: master, live: live, render: renderLoop }; },
    state: function () {
      return { beat: beat && beat.id, current: current && current.id, voices: voices.length, engineReady: engineReady, engineFailed: engineFailed,
        held: held, recording: rec ? rec.phase : null, angle: recordAngle, ctxState: ctx && ctx.state, settings: settings };
    },
    autoScratch: autoScratch, startBeat: function (id) { startBeat(BEATS.filter(function (b) { return b.id === id; })[0]); }, stopBeat: stopBeat
  };
})();
