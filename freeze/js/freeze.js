/* Freeze Dance: music plays, everyone dances. The music stops: FREEZE!
   - By itself (default): the music stops at a surprise moment (between the teacher's shortest and
     longest times), stays frozen for a set time (or until a press), then starts again.
   - Be the DJ: each press (switch, Space, Enter, the big button, or the face or sound switch)
     stops the music or starts it again.
   All music is written for this game and made by code (js/tunes.js), so nothing to license.
   Settings are saved on this device. Nothing is recorded. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var root = document.documentElement;
  var params = new URLSearchParams(location.search);

  /* ---------- Settings (saved on this device) ---------- */
  var SKEY = "freeze-dance-settings";
  function load(key, fallback) { try { var v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; } catch (e) { return fallback; } }
  function store(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* private mode */ } }
  var defaults = {
    mode: "random",   // "random" (stops by itself) or "dj" (a press stops and starts it)
    min: 5, max: 15,  // dance time in seconds (random mode)
    hold: 5,          // freeze time in seconds, or "press"
    tune: "bouncy",   // a tune id, or "mix" (a new tune after each freeze)
    tempo: 1, vol: 80,
    moves: "stand",   // "stand" | "sit" | "off"
    speak: true, sayMoves: false, calm: false, fsTipSeen: false
  };
  var saved = load(SKEY, {});
  if (typeof saved !== "object" || !saved) saved = {};
  var settings = Object.assign({}, defaults, saved);
  function setSetting(key, value) { settings[key] = value; saved[key] = value; store(SKEY, saved); }
  // Teacher links (this visit only, not saved).
  if (/^(random|dj)$/.test(params.get("mode") || "")) settings.mode = params.get("mode");
  if (/^\d+$/.test(params.get("min") || "")) settings.min = Math.max(1, Number(params.get("min")));
  if (/^\d+$/.test(params.get("max") || "")) settings.max = Math.max(1, Number(params.get("max")));
  if (/^\d+$/.test(params.get("hold") || "")) settings.hold = Math.max(1, Number(params.get("hold")));
  if (params.get("hold") === "press") settings.hold = "press";
  if (/^(stand|sit|off)$/.test(params.get("moves") || "")) settings.moves = params.get("moves");
  if (params.get("calm") === "1" || params.get("calm") === "0") settings.calm = params.get("calm") === "1";
  if (params.get("speak") === "0" || params.get("speak") === "1") settings.speak = params.get("speak") === "1";
  var TUNES = window.FD_TUNES || [], MOVES = window.FD_MOVES || [];
  if (params.get("tune") && (params.get("tune") === "mix" || TUNES.some(function (t) { return t.id === params.get("tune"); }))) settings.tune = params.get("tune");

  /* ---------- Spoken updates ---------- */
  var liveTimer = null;
  function announce(text) {
    var el = $("live");
    el.textContent = "";
    clearTimeout(liveTimer);
    liveTimer = setTimeout(function () { el.textContent = text; }, 60);
  }
  // The device voice says "Freeze!" and "Dance!" (placeholder until a recorded voice).
  function say(text) {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return false;
    try {
      speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.rate = 1.05; u.pitch = 1.25; u.volume = 1; u.lang = "en";
      speechSynthesis.speak(u);
      return true;
    } catch (e) { return false; }
  }
  // Says it out loud (setting), or else tells a screen reader.
  function call(text) {
    if (settings.speak && say(text)) return;
    announce(text);
  }

  /* ---------- Sound engine (made on the first touch or key, as in DJ Booth: iPhone silent switch) ---------- */
  var AC = window.AudioContext || window.webkitAudioContext;
  var ctx = null, master = null, musicIn = null, musicFilter = null, musicGain = null, fx = null, noiseBuf = null;
  function initEngine() {
    if (ctx || !AC) return;
    if (navigator.audioSession) { try { navigator.audioSession.type = "playback"; } catch (e) { /* ignore */ } }
    else unmuteOldIos();
    try { ctx = new AC({ latencyHint: "interactive" }); } catch (e) { try { ctx = new AC(); } catch (e2) { ctx = null; } }
    if (!ctx) return;
    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.2;
    master = ctx.createGain(); master.connect(comp); comp.connect(ctx.destination);
    musicIn = ctx.createGain(); musicFilter = ctx.createBiquadFilter(); musicGain = ctx.createGain();
    musicFilter.type = "lowpass"; musicFilter.frequency.value = 18000; musicFilter.Q.value = 0.7;
    musicIn.connect(musicFilter); musicFilter.connect(musicGain); musicGain.connect(master);
    musicGain.gain.value = 0;
    fx = ctx.createGain(); fx.connect(master);
    applyVolume();
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    var nd = noiseBuf.getChannelData(0);
    for (var i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    wakeAudio();
  }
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
  function wakeAudio() {
    if (ctx && ctx.state !== "running") { try { var p = ctx.resume(); if (p && p.catch) p.catch(function () {}); } catch (e) { /* ignore */ } }
  }
  function musicLevel() { return Math.pow(settings.vol / 100, 1.5) * (settings.calm ? 0.55 : 0.85); }
  function applyVolume() {
    if (!ctx) return;
    fx.gain.value = settings.calm ? 0.5 : 0.9;
    if (playing) musicGain.gain.setTargetAtTime(musicLevel(), ctx.currentTime, 0.03);
  }

  /* ---------- Instruments ---------- */
  var NOTE_INDEX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function midiOf(name) {
    var m = /^([A-G])(b|#)?(-?\d)$/.exec(name);
    if (!m) return null;
    return NOTE_INDEX[m[1]] + (m[2] === "b" ? -1 : m[2] === "#" ? 1 : 0) + (Number(m[3]) + 1) * 12;
  }
  function freq(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }
  var QUAL = { "": [0, 4, 7], m: [0, 3, 7], "7": [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11] };
  function chordOf(name) {
    var m = /^([A-G])(b|#)?(m7|maj7|m|7)?$/.exec(name) || ["", "C", "", ""];
    var pc = NOTE_INDEX[m[1]] + (m[2] === "b" ? -1 : m[2] === "#" ? 1 : 0);
    pc = (pc + 12) % 12;
    return { pc: pc, iv: QUAL[m[3] || ""] };
  }
  function env(g, t, peak, attack, decay) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }
  function osc(type, f, t, stop) {
    var o = ctx.createOscillator();
    o.type = type; o.frequency.setValueAtTime(f, t); o.start(t); o.stop(stop);
    return o;
  }
  function noise(t, dur) {
    var s = ctx.createBufferSource();
    s.buffer = noiseBuf; s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
    return s;
  }
  var out; // where the instruments play (the music bus)
  function kick(t) {
    var o = osc("sine", 150, t, t + 0.42), g = ctx.createGain();
    o.frequency.exponentialRampToValueAtTime(48, t + 0.12);
    env(g, t, 0.9, 0.003, 0.34); o.connect(g); g.connect(out);
  }
  function snare(t) {
    var n = noise(t, 0.2), hp = ctx.createBiquadFilter(), g = ctx.createGain();
    hp.type = "highpass"; hp.frequency.value = 1200;
    env(g, t, 0.42, 0.002, 0.16); n.connect(hp); hp.connect(g); g.connect(out);
    var o = osc("triangle", 200, t, t + 0.12), g2 = ctx.createGain();
    env(g2, t, 0.3, 0.002, 0.08); o.connect(g2); g2.connect(out);
  }
  function clap(t) {
    var n = noise(t, 0.25), bp = ctx.createBiquadFilter(), g = ctx.createGain();
    bp.type = "bandpass"; bp.frequency.value = 1500; bp.Q.value = 1.1;
    g.gain.setValueAtTime(0.0001, t);
    [0, 0.011, 0.022].forEach(function (d) { g.gain.setValueAtTime(0.5, t + d); g.gain.exponentialRampToValueAtTime(0.07, t + d + 0.009); });
    g.gain.setValueAtTime(0.42, t + 0.033); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    n.connect(bp); bp.connect(g); g.connect(out);
  }
  function hat(t, open) {
    var n = noise(t, open ? 0.3 : 0.08), hp = ctx.createBiquadFilter(), g = ctx.createGain();
    hp.type = "highpass"; hp.frequency.value = 7500;
    env(g, t, open ? 0.13 : 0.16, 0.001, open ? 0.22 : 0.04); n.connect(hp); hp.connect(g); g.connect(out);
  }
  function shaker(t, accent) {
    var n = noise(t, 0.08), bp = ctx.createBiquadFilter(), g = ctx.createGain();
    bp.type = "bandpass"; bp.frequency.value = 6000; bp.Q.value = 0.8;
    env(g, t, accent ? 0.16 : 0.08, 0.012, 0.05); n.connect(bp); bp.connect(g); g.connect(out);
  }
  function tom(t, high) {
    var f = high ? 260 : 150, o = osc("sine", f, t, t + 0.4), g = ctx.createGain();
    o.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.25);
    env(g, t, 0.55, 0.003, 0.3); o.connect(g); g.connect(out);
  }
  function bassNote(t, midi, dur, soft) {
    var o = osc(soft ? "sine" : "triangle", freq(midi), t, t + dur + 0.06), g = ctx.createGain(), pk = soft ? 0.45 : 0.5;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(pk, t + 0.008);
    g.gain.setValueAtTime(pk, t + Math.max(0.01, dur - 0.04));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.03);
    o.connect(g); g.connect(out);
  }
  function leadNote(t, midi, dur, kind) {
    var f = freq(midi), g = ctx.createGain();
    if (kind === "marimba") {
      var a = osc("sine", f, t, t + 0.6), b = osc("sine", f * 4, t, t + 0.2), gb = ctx.createGain();
      env(g, t, 0.28, 0.003, 0.45); env(gb, t, 0.08, 0.002, 0.08);
      a.connect(g); b.connect(gb); gb.connect(out); g.connect(out);
    } else if (kind === "box") {
      var c = osc("sine", f, t, t + 1.3), d = osc("sine", f * 3, t, t + 0.5), gd = ctx.createGain();
      env(g, t, 0.18, 0.004, 1.1); env(gd, t, 0.04, 0.002, 0.3);
      c.connect(g); d.connect(gd); gd.connect(out); g.connect(out);
    } else {
      // square (bouncy) or brass (funky): a filtered synth
      var o = osc(kind === "brass" ? "sawtooth" : "square", f, t, t + dur + 0.1), lp = ctx.createBiquadFilter();
      var o2 = osc(kind === "brass" ? "sawtooth" : "square", f * 1.004, t, t + dur + 0.1);
      lp.type = "lowpass"; lp.Q.value = 2;
      lp.frequency.setValueAtTime(kind === "brass" ? 900 : 2600, t);
      lp.frequency.exponentialRampToValueAtTime(kind === "brass" ? 2600 : 1400, t + 0.06);
      lp.frequency.exponentialRampToValueAtTime(900, t + dur);
      var pk = kind === "brass" ? 0.09 : 0.07;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(pk, t + 0.012);
      g.gain.setValueAtTime(pk * 0.8, t + Math.max(0.02, dur - 0.03));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.08);
      o.connect(lp); o2.connect(lp); lp.connect(g); g.connect(out);
    }
  }
  function chordNotes(ch) {
    var base = 60 + ch.pc; if (base > 65) base -= 12; // keep chords around middle C
    return ch.iv.map(function (i) { return base + i; });
  }
  function padChord(t, ch, dur, kind) {
    var lp = ctx.createBiquadFilter(), g = ctx.createGain();
    lp.type = "lowpass"; lp.frequency.value = kind === "pad" ? 1200 : 2200;
    if (kind === "pad") {
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05, t + 0.3);
      g.gain.setValueAtTime(0.05, t + Math.max(0.3, dur - 0.3)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.2);
    } else env(g, t, 0.06, 0.004, Math.min(0.16, dur));
    lp.connect(g); g.connect(out);
    chordNotes(ch).forEach(function (m) { osc(kind === "pad" ? "triangle" : "sawtooth", freq(m), t, t + dur + 0.3).connect(lp); });
  }

  /* ---------- Tune player (a lookahead scheduler on the audio clock) ---------- */
  var tune = null, step = 0, nextStepAt = 0, schedTimer = null, playing = false;
  function tuneById(id) { return TUNES.filter(function (t) { return t.id === id; })[0] || TUNES[0]; }
  function tempo() { return Number(settings.tempo) * (settings.calm ? 0.9 : 1); }
  function stepDur() { return 60 / (tune.bpm * tempo()) / 4; }
  function tokens(s) { return s ? s.trim().split(/\s+/) : []; }
  function hit(line, s) { return line ? line.charAt(s % 16) : "."; }
  // Length (in eighths) of the token at i: itself plus the "-" after it.
  function heldFor(list, i) { var n = 1; while (i + n < list.length && list[i + n] === "-") n++; return n; }
  function scheduleStep(s, t) {
    out = musicIn;
    var bars = tune.melody.length, bar = Math.floor(s / 16) % bars, inBar = s % 16, sd = stepDur();
    var tt = t + (s % 2 === 1 ? (tune.swing || 0) * sd : 0);
    var calm = settings.calm;
    if (hit(tune.kick, inBar) === "x") kick(tt);
    if (hit(tune.snare, inBar) === "x") snare(tt);
    if (hit(tune.clap, inBar) === "x" && !calm) clap(tt); else if (hit(tune.clap, inBar) === "x") snare(tt);
    if (hit(tune.open, inBar) === "x" && !calm) hat(tt, true);
    else if (hit(tune.hat, inBar) === "x") hat(tt, false);
    if (hit(tune.shaker, inBar) === "x") shaker(tt, inBar % 4 === 0);
    var tm = hit(tune.tom, inBar);
    if (tm === "h" || tm === "l") tom(tt, tm === "h");
    if (inBar % 2 !== 0) return;
    var e = inBar / 2, ch = chordOf(tune.chords[bar % tune.chords.length]);
    // melody
    var mel = tokens(tune.melody[bar]), mt = mel[e];
    if (mt && mt !== "-" && mt !== ".") { var m = midiOf(mt); if (m != null) leadNote(tt, m, heldFor(mel, e) * sd * 2 * 0.92, tune.lead); }
    // bass
    var bl = tokens(tune.bass), bt = bl[e];
    if (bt && bt !== "-" && bt !== ".") {
      var root0 = 36 + ch.pc; if (ch.pc >= 7) root0 -= 12;
      var add = { R: 0, "3": ch.iv[1], "5": 7, "7": ch.iv[3] || 10, O: 12 }[bt];
      if (add != null) bassNote(tt, root0 + add, heldFor(bl, e) * sd * 2 * 0.85, tune.lead === "box");
    }
    // chords
    var pl = tokens(tune.pad), pt = pl[e];
    if (pt === "x") padChord(tt, ch, heldFor(pl, e) * sd * 2, tune.padSound);
  }
  function schedule() {
    if (!playing) return;
    if (ctx.currentTime > nextStepAt + 0.5) nextStepAt = ctx.currentTime + 0.05; // after a pause: do not catch up
    while (nextStepAt < ctx.currentTime + 0.12) {
      scheduleStep(step, nextStepAt);
      nextStepAt += stepDur();
      step = (step + 1) % (tune.melody.length * 16);
    }
  }
  function startMusic() {
    initEngine();
    if (!ctx) return;
    wakeAudio();
    var t = ctx.currentTime;
    musicFilter.frequency.cancelScheduledValues(t); musicFilter.frequency.setValueAtTime(18000, t);
    musicGain.gain.cancelScheduledValues(t);
    musicGain.gain.setValueAtTime(0.0001, t);
    musicGain.gain.exponentialRampToValueAtTime(musicLevel(), t + 0.06);
    playing = true;
    nextStepAt = t + 0.06;
    clearInterval(schedTimer);
    schedTimer = setInterval(schedule, 25);
    schedule();
  }
  // The music stops: a quick "power down" (or a soft fade when calm).
  function stopMusic(fast) {
    playing = false;
    clearInterval(schedTimer); schedTimer = null;
    if (!ctx) return;
    var t = ctx.currentTime, len = fast ? 0.08 : settings.calm ? 0.6 : 0.3;
    musicGain.gain.cancelScheduledValues(t);
    musicGain.gain.setValueAtTime(Math.max(0.0001, musicGain.gain.value), t);
    musicGain.gain.exponentialRampToValueAtTime(0.0001, t + len);
    musicFilter.frequency.cancelScheduledValues(t);
    musicFilter.frequency.setValueAtTime(18000, t);
    if (!settings.calm && !fast) musicFilter.frequency.exponentialRampToValueAtTime(220, t + len);
  }
  // The freeze sound: icy sparkles (gentle chimes when calm).
  var SPARKLE = [84, 88, 91, 96, 93, 98, 100, 103];
  function freezeSound() {
    if (!ctx) return;
    var t = ctx.currentTime + 0.05, calm = settings.calm, n = calm ? 3 : 7;
    for (var i = 0; i < n; i++) {
      var m = calm ? [79, 84, 88][i] : SPARKLE[Math.floor(Math.random() * SPARKLE.length)];
      var at = t + i * (calm ? 0.18 : 0.055);
      var o = osc("sine", freq(m), at, at + 0.9), g = ctx.createGain();
      env(g, at, calm ? 0.16 : 0.13, 0.003, calm ? 0.8 : 0.5);
      o.connect(g); g.connect(fx);
    }
    if (!calm) {
      var nz = noise(t, 0.5), hp = ctx.createBiquadFilter(), ng = ctx.createGain();
      hp.type = "highpass"; hp.frequency.setValueAtTime(3000, t); hp.frequency.exponentialRampToValueAtTime(9000, t + 0.4);
      env(ng, t, 0.12, 0.02, 0.4); nz.connect(hp); hp.connect(ng); ng.connect(fx);
    }
  }

  /* ---------- The game ---------- */
  var phase = "ready"; // ready | dance | freeze
  var danceTimer = null, freezeTimer = null, moveTimer = null, freezes = 0, move = null, firstDance = true;
  function clearTimers() { clearTimeout(danceTimer); clearTimeout(freezeTimer); clearInterval(moveTimer); danceTimer = freezeTimer = moveTimer = null; }
  function pickTune(fresh) {
    if (settings.tune === "mix") {
      if (!fresh && tune) return;
      var others = TUNES.filter(function (t) { return !tune || t.id !== tune.id; });
      tune = others[Math.floor(Math.random() * others.length)] || TUNES[0];
      step = 0;
    } else if (!tune || tune.id !== settings.tune) { tune = tuneById(settings.tune); step = 0; }
  }
  function moveList() {
    if (settings.moves === "off") return [];
    return MOVES.filter(function (m) { return settings.moves !== "sit" || m.sit; });
  }
  function nextMove(sayIt) {
    var list = moveList();
    if (!list.length) { move = null; showMove(); return; }
    var others = list.filter(function (m) { return !move || m.id !== move.id; });
    move = others[Math.floor(Math.random() * others.length)] || list[0];
    showMove();
    if (sayIt && settings.sayMoves && phase === "dance") call(move.name + "!");
  }
  function showMove() {
    var d = $("dancer");
    d.setAttribute("class", "dancer" + (move ? " move-" + move.id : " move-bop"));
    if (phase === "dance") $("sub").textContent = move ? move.name + "!" : "";
  }
  function randomDanceMs() {
    var a = Number(settings.min), b = Number(settings.max);
    if (a > b) { var c = a; a = b; b = c; }
    return (a + Math.random() * (b - a)) * 1000;
  }

  function start() {
    freezes = 0; firstDance = true; tune = null;
    dance();
  }
  function dance() {
    clearTimers();
    var fresh = phase === "freeze";
    phase = "dance";
    pickTune(fresh);
    startMusic();
    nextMove(false);
    render();
    var words = firstDance ? "Let's dance!" : "Dance!";
    call(move && settings.sayMoves ? words + " " + move.name + "!" : words);
    firstDance = false;
    if (move) moveTimer = setInterval(function () { nextMove(true); }, settings.calm ? 9000 : 6500);
    if (settings.mode === "random") danceTimer = setTimeout(freeze, randomDanceMs());
  }
  function freeze() {
    clearTimers();
    phase = "freeze";
    freezes++;
    stopMusic(false);
    freezeSound();
    render();
    call("Freeze!");
    if (settings.mode === "random" && settings.hold !== "press") {
      var ms = Number(settings.hold) * 1000, fill = $("thaw-fill");
      fill.style.transition = "none"; fill.style.transform = "scaleX(1)";
      void fill.offsetWidth;
      fill.style.transition = "transform " + ms + "ms linear"; fill.style.transform = "scaleX(0)";
      freezeTimer = setTimeout(dance, ms);
    }
  }
  function stopGame(quiet) {
    clearTimers();
    if (phase === "ready") return;
    phase = "ready";
    stopMusic(true);
    if (window.speechSynthesis) try { speechSynthesis.cancel(); } catch (e) { /* ignore */ }
    render();
    if (!quiet) announce("Stopped. Press Start the music to play again.");
  }
  // A press: switch, Space, Enter, the big button, or the face or sound switch.
  function press() {
    if (phase === "ready") { start(); return; }
    if (settings.mode === "dj") { if (phase === "dance") freeze(); else dance(); return; }
    if (phase === "freeze" && settings.hold === "press") dance();
  }
  function pressDoesSomething() {
    return phase === "ready" || settings.mode === "dj" || (phase === "freeze" && settings.hold === "press");
  }

  function render() {
    root.classList.toggle("is-ready", phase === "ready");
    root.classList.toggle("is-dance", phase === "dance");
    root.classList.toggle("is-freeze", phase === "freeze");
    root.classList.toggle("is-dj", settings.mode === "dj");
    root.classList.toggle("is-calm", !!settings.calm);
    $("btn-stop").hidden = phase === "ready";
    var big = $("btn-big"), label = $("big-label"), word = $("word"), sub = $("sub");
    var timed = settings.mode === "random" && settings.hold !== "press";
    $("thaw").hidden = !(phase === "freeze" && timed);
    if (phase === "ready") {
      word.textContent = "Freeze Dance";
      sub.textContent = settings.mode === "dj" ? "Press to start the music. Press again to make everyone FREEZE!" : "Dance when the music plays. When it stops, FREEZE!";
      label.textContent = "Start the music";
      big.className = "big big-start"; big.hidden = false;
      $("dancer").setAttribute("class", "dancer move-bop");
    } else if (phase === "dance") {
      word.textContent = "Dance!";
      sub.textContent = move ? move.name + "!" : "";
      label.textContent = "Freeze!";
      big.className = "big big-freeze";
      big.hidden = settings.mode !== "dj";
    } else {
      word.textContent = "FREEZE!";
      sub.textContent = settings.mode === "dj" ? "Stay still... the DJ will start the music." : timed ? "Stay still..." : "Stay still! Press to dance again.";
      label.textContent = "Dance!";
      big.className = "big big-dance";
      big.hidden = !(settings.mode === "dj" || settings.hold === "press");
    }
  }

  /* ---------- Controls ---------- */
  $("btn-big").addEventListener("click", function () {
    press();
    // keep the focus useful: on the big button if it is still there, else nowhere (so Space keeps working)
    if ($("btn-big").hidden) $("btn-big").blur();
  });
  $("btn-stop").addEventListener("click", function () { stopGame(); });
  document.addEventListener("keydown", function (e) {
    if (openPanel) {
      if (e.key === "Escape") { e.preventDefault(); hidePanel(); }
      else if (e.key === "Tab") trapTab(e);
      return;
    }
    if (e.key === "Escape") { if (pseudoFs) toggleFullscreen(); else stopGame(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var t = e.target;
    if (t && t.closest && t.closest("button, a, input, select, textarea")) return; // Space on a button does that button's job
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      if (e.repeat) return;
      press();
    }
  });
  // Face or sound switch (shared/face-switch.js): it presses Space. Nothing to scan here.
  if (window.FaceSwitch) {
    if (FaceSwitch.setListening) FaceSwitch.setListening(function () { return !openPanel && pressDoesSomething(); });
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
    stopGame(true);
    showPanel("panel-settings", e.currentTarget);
  });

  /* ---------- Settings controls ---------- */
  var tuneSel = $("set-tune");
  TUNES.forEach(function (t) { var o = document.createElement("option"); o.value = t.id; o.textContent = t.name; tuneSel.appendChild(o); });
  var mixOpt = document.createElement("option"); mixOpt.value = "mix"; mixOpt.textContent = "Mix: a new tune after each freeze"; tuneSel.appendChild(mixOpt);
  function sel(id, key, after) {
    var el = $(id);
    el.value = String(settings[key]);
    if (el.value !== String(settings[key])) { // a link asked for a value that is not in the list
      var o = document.createElement("option"); o.value = String(settings[key]); o.textContent = settings[key] + " seconds"; el.appendChild(o); el.value = o.value;
    }
    el.addEventListener("change", function () { var v = el.value; setSetting(key, /^[\d.]+$/.test(v) ? Number(v) : v); if (after) after(); });
  }
  function chk(id, key, after) {
    var el = $(id);
    el.checked = !!settings[key];
    el.addEventListener("change", function () { setSetting(key, el.checked); if (after) after(); });
  }
  function showModeGroups() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-for]"), function (s) { s.hidden = s.getAttribute("data-for") !== settings.mode; });
  }
  sel("set-mode", "mode", function () { showModeGroups(); render(); });
  sel("set-min", "min");
  sel("set-max", "max");
  sel("set-hold", "hold");
  sel("set-tune", "tune", function () { tune = null; });
  sel("set-tempo", "tempo");
  sel("set-moves", "moves");
  chk("set-speak", "speak");
  chk("set-say-moves", "sayMoves");
  chk("set-calm", "calm", function () { applyVolume(); render(); });
  var vol = $("set-vol");
  vol.value = settings.vol; $("vol-out").textContent = settings.vol + "%";
  vol.addEventListener("input", function () { setSetting("vol", Number(vol.value)); $("vol-out").textContent = vol.value + "%"; applyVolume(); });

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
    if (on && !was) { announce("Full screen. To leave, use the Exit full screen button in the top corner."); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); }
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
  // Tapping a toolbar button with a finger should not leave focus on it (Space then presses the game).
  Array.prototype.forEach.call(document.querySelectorAll(".bar .btn"), function (b) {
    b.addEventListener("click", function (e) { if (e.detail > 0 && b.id !== "btn-settings") b.blur(); });
  });

  // Quiet when the page is hidden (another tab, the iPad going to sleep).
  document.addEventListener("visibilitychange", function () { if (document.hidden) stopGame(true); });

  /* ---------- Start ---------- */
  showModeGroups();
  render();
  if (isStandalone()) { pseudoFs = true; updateFs(); }

  window.FreezeDance = {
    state: function () {
      return { phase: phase, mode: settings.mode, tune: tune && tune.id, move: move && move.id, freezes: freezes, playing: playing, ctxState: ctx && ctx.state, settings: settings };
    },
    press: press, freeze: freeze, dance: dance, stop: stopGame,
    _debug: function () { return { ctx: ctx, master: master }; }
  };
})();
