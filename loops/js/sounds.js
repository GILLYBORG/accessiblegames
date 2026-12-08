/* Loop Grid: the instruments. Every sound is made by code (no sound files, nothing to license).
   Each instrument plays into any AudioContext, so the same code makes the live sound and the
   downloaded sound file (OfflineAudioContext).

   play(ctx, out, t, noiseBuf): schedule one hit at time t into the node out.
   The notes (bass, bell, sparkle) all come from a C major pentatonic chord, so any pattern sounds nice. */
(function () {
  "use strict";

  function env(g, t, peak, attack, decay) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }
  function noise(ctx, buf, t, dur) {
    var s = ctx.createBufferSource();
    s.buffer = buf;
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
    return s;
  }
  function tone(ctx, out, t, type, freq, peak, attack, decay) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    env(g, t, peak, attack, decay);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + attack + decay + 0.05);
    return o;
  }

  var PLAY = {
    boom: function (ctx, out, t) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(46, t + 0.12);
      env(g, t, 1, 0.003, 0.38);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.45);
    },
    clap: function (ctx, out, t, nb) {
      var n = noise(ctx, nb, t, 0.25), bp = ctx.createBiquadFilter(), g = ctx.createGain();
      bp.type = "bandpass"; bp.frequency.value = 1500; bp.Q.value = 1.1;
      g.gain.setValueAtTime(0.0001, t);
      [0, 0.011, 0.022].forEach(function (d) {
        g.gain.setValueAtTime(0.75, t + d); g.gain.exponentialRampToValueAtTime(0.1, t + d + 0.009);
      });
      g.gain.setValueAtTime(0.6, t + 0.033); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      n.connect(bp); bp.connect(g); g.connect(out);
    },
    tss: function (ctx, out, t, nb) {
      var n = noise(ctx, nb, t, 0.12), hp = ctx.createBiquadFilter(), g = ctx.createGain();
      hp.type = "highpass"; hp.frequency.value = 7000;
      env(g, t, 0.32, 0.001, 0.07);
      n.connect(hp); hp.connect(g); g.connect(out);
    },
    bass: function (ctx, out, t) {
      // A round low note (C2) with a little growl at the start.
      var o = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = "sawtooth"; o.frequency.setValueAtTime(65.4, t);
      lp.type = "lowpass"; lp.Q.value = 4;
      lp.frequency.setValueAtTime(900, t); lp.frequency.exponentialRampToValueAtTime(180, t + 0.22);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.5, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
      o.connect(lp); lp.connect(g); g.connect(out); o.start(t); o.stop(t + 0.46);
      tone(ctx, out, t, "sine", 65.4, 0.45, 0.006, 0.4);
    },
    bell: function (ctx, out, t) {
      // G4 with a bright, bell-like overtone.
      tone(ctx, out, t, "sine", 392, 0.32, 0.003, 0.6);
      tone(ctx, out, t, "sine", 392 * 2.76, 0.08, 0.002, 0.25);
      tone(ctx, out, t, "triangle", 784, 0.06, 0.002, 0.35);
    },
    sparkle: function (ctx, out, t) {
      // A quick high C6 then E6 twinkle.
      tone(ctx, out, t, "triangle", 1046.5, 0.16, 0.002, 0.22);
      tone(ctx, out, t + 0.05, "sine", 1318.5, 0.12, 0.002, 0.25);
      tone(ctx, out, t, "sine", 2093, 0.04, 0.001, 0.12);
    }
  };

  /* The rows. shape: drawn on a square that is on (so colour is not the only clue).
     The first "rows" of this list are shown: 3 = drums, 4 = drums and bell, 6 = all. */
  window.LOOP_INSTRUMENTS = [
    { id: "boom", name: "Boom", about: "big drum", color: "#ff5d8f", shape: "circle" },
    { id: "clap", name: "Clap", about: "clap", color: "#ffb547", shape: "square" },
    { id: "tss", name: "Tss", about: "shaker", color: "#ffe14d", shape: "triangle" },
    { id: "bell", name: "Ding", about: "bell", color: "#6ee7ff", shape: "diamond" },
    { id: "bass", name: "Bass", about: "low note", color: "#9dff6e", shape: "wave" },
    { id: "sparkle", name: "Star", about: "twinkly high notes", color: "#c9a0ff", shape: "star" }
  ];
  window.LOOP_PLAY = function (id, ctx, out, t, noiseBuf) { if (PLAY[id]) PLAY[id](ctx, out, t, noiseBuf); };
  window.LOOP_NOISE = function (ctx) {
    var b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = b.getChannelData(0);
    for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  };
})();
