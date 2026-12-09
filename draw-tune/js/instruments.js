/* Draw a Tune: the instruments and the scales. Every sound is made by code (no sound files,
   nothing to license), so it plays the same on an iPad, a Chromebook or a phone.

   TUNE_PLAY(id, ctx, out, t, freq, hold): play one note of instrument id at time t into node out.
     hold is how long the line stays on that note (seconds); the long instruments (Flute, Space)
     use it, the plucked ones ring on by themselves.
   TUNE_SCALES: the notes a line can snap to, low to high. Every scale only has notes that sound
   nice together, so any scribble makes a pleasant tune. */
(function () {
  "use strict";

  function env(g, t, peak, attack, decay) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }
  function tone(ctx, out, t, type, freq, peak, attack, decay) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    env(g, t, peak, attack, decay);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + attack + decay + 0.05);
    return o;
  }
  // Higher notes a little quieter, so the top of the page is never shrill.
  function level(freq) { return Math.min(1, Math.pow(262 / freq, 0.35)); }

  // A plucked string (Karplus-Strong), worked out once per note and kept.
  var strings = typeof WeakMap === "function" ? new WeakMap() : null;
  function stringBuffer(ctx, freq) {
    var cache = strings && strings.get(ctx);
    if (!cache) { cache = {}; if (strings) strings.set(ctx, cache); }
    var key = Math.round(freq * 10);
    if (cache[key]) return cache[key];
    var sr = ctx.sampleRate, len = Math.floor(sr * 1.8), b = ctx.createBuffer(1, len, sr), d = b.getChannelData(0);
    var N = Math.max(2, Math.round(sr / freq)), decay = 0.996 - Math.min(0.006, freq / 400000);
    var last = 0;
    for (var i = 0; i < N; i++) { var r = Math.random() * 2 - 1; last = 0.6 * last + 0.4 * r; d[i] = last; } // a soft pluck
    for (var j = N; j < len; j++) d[j] = decay * 0.5 * (d[j - N] + d[j > N ? j - N - 1 : j - N]);
    cache[key] = b;
    return b;
  }

  var PLAY = {
    bells: function (ctx, out, t, f) {
      var v = level(f);
      tone(ctx, out, t, "sine", f, 0.30 * v, 0.003, 1.3);
      tone(ctx, out, t, "sine", f * 2.76, 0.07 * v, 0.002, 0.45);
      tone(ctx, out, t, "sine", f * 5.4, 0.025 * v, 0.001, 0.2);
    },
    piano: function (ctx, out, t, f) {
      var v = level(f);
      tone(ctx, out, t, "triangle", f, 0.34 * v, 0.004, 1.0);
      tone(ctx, out, t, "sine", f * 2, 0.10 * v, 0.003, 0.5);
      tone(ctx, out, t, "sine", f * 3, 0.03 * v, 0.002, 0.25);
    },
    marimba: function (ctx, out, t, f) {
      var v = level(f);
      tone(ctx, out, t, "sine", f, 0.42 * v, 0.002, 0.5);
      tone(ctx, out, t, "sine", f * 4, 0.08 * v, 0.001, 0.08);
    },
    harp: function (ctx, out, t, f) {
      var s = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = stringBuffer(ctx, f);
      lp.type = "lowpass"; lp.frequency.value = Math.min(9000, f * 8);
      g.gain.value = 0.9 * level(f);
      s.connect(lp); lp.connect(g); g.connect(out);
      s.start(t); s.stop(t + 1.8);
    },
    flute: function (ctx, out, t, f, hold) {
      var d = Math.max(0.22, Math.min(2.5, hold || 0.3)), v = level(f);
      var o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), g2 = ctx.createGain();
      var lfo = ctx.createOscillator(), lg = ctx.createGain();
      o.type = "sine"; o.frequency.setValueAtTime(f, t);
      o2.type = "sine"; o2.frequency.setValueAtTime(f * 2, t); g2.gain.value = 0.12;
      lfo.frequency.value = 5; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * 0.006, t + 0.35);
      lfo.connect(lg); lg.connect(o.frequency);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.3 * v, t + 0.06);
      g.gain.setValueAtTime(0.3 * v, t + d);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.18);
      o.connect(g); o2.connect(g2); g2.connect(g); g.connect(out);
      [o, o2, lfo].forEach(function (n) { n.start(t); n.stop(t + d + 0.25); });
    },
    space: function (ctx, out, t, f, hold) {
      var d = Math.max(0.4, Math.min(3, hold || 0.5)), v = level(f);
      var lp = ctx.createBiquadFilter(), g = ctx.createGain();
      lp.type = "lowpass"; lp.Q.value = 2;
      lp.frequency.setValueAtTime(f * 1.5, t); lp.frequency.linearRampToValueAtTime(f * 5, t + d * 0.6);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.16 * v, t + 0.12);
      g.gain.setValueAtTime(0.16 * v, t + d);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.7);
      [-7, 7].forEach(function (cents) {
        var o = ctx.createOscillator();
        o.type = "sawtooth"; o.frequency.setValueAtTime(f, t); o.detune.value = cents;
        o.connect(lp); o.start(t); o.stop(t + d + 0.75);
      });
      lp.connect(g); g.connect(out);
    }
  };

  /* The instruments, in the order of their buttons. Each has a colour and a shape (so colour is
     not the only clue) and a line style for the drawing. */
  window.TUNE_INSTRUMENTS = [
    { id: "bells", name: "Bells", color: "#6ee7ff", shape: "diamond" },
    { id: "piano", name: "Piano", color: "#ffe14d", shape: "square" },
    { id: "harp", name: "Harp", color: "#ff7ab8", shape: "triangle" },
    { id: "marimba", name: "Marimba", color: "#ffb547", shape: "circle" },
    { id: "flute", name: "Flute", color: "#9dff6e", shape: "wave" },
    { id: "space", name: "Space", color: "#c9a0ff", shape: "star" }
  ];
  // Instruments whose notes last as long as the line stays on them.
  window.TUNE_LONG = { flute: true, space: true };
  window.TUNE_PLAY = function (id, ctx, out, t, freq, hold) { if (PLAY[id]) PLAY[id](ctx, out, t, freq, hold); };

  /* ---------- Scales ----------
     Notes as MIDI numbers (60 is middle C, C4), from C3 to C6. */
  var NAMES = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
  function build(steps) {
    var out = [];
    for (var oct = 48; oct <= 84; oct += 12) steps.forEach(function (s) { if (oct + s <= 84) out.push(oct + s); });
    return out;
  }
  window.TUNE_SCALES = {
    happy: { name: "Happy (major pentatonic)", notes: build([0, 2, 4, 7, 9]) },
    calm: { name: "Calm (minor pentatonic)", notes: build([0, 3, 5, 7, 10]) },
    doremi: { name: "Do re mi (major scale)", notes: build([0, 2, 4, 5, 7, 9, 11]) },
    dreamy: { name: "Dreamy (whole tones)", notes: build([0, 2, 4, 6, 8, 10]) }
  };
  window.TUNE_NOTE_NAME = function (m) { return NAMES[m % 12] + (Math.floor(m / 12) - 1); };
  window.TUNE_FREQ = function (m) { return 440 * Math.pow(2, (m - 69) / 12); };
})();
