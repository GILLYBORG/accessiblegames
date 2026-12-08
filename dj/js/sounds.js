/* DJ Booth: the built-in sounds. Everything is made by code here, so there are no
   sound files to license. Each maker returns a Float32Array at the given sample rate.

   DJ_BEATS: the looped beats, played by js/dj.js with drums and synths made on the spot. */
(function () {
  "use strict";

  /* ---------- Sounds to scratch (placeholders until SG's own) ---------- */
  function formantAmp(f, formants) {
    var a = 0;
    for (var i = 0; i < formants.length; i++) {
      var F = formants[i], x = (f - F[0]) / F[1];
      a += F[2] * Math.exp(-x * x);
    }
    return a;
  }
  // A sung vowel (or a glide between vowels), made by adding up harmonics.
  function voice(sr, opts) {
    var dur = opts.dur, n = Math.floor(sr * dur), out = new Float32Array(n);
    var phase = 0, block = 64, amps = [];
    for (var s = 0; s < n; s += block) {
      var u = s / n;
      var f0 = opts.pitch(u) * (1 + 0.012 * Math.sin(2 * Math.PI * 5.5 * s / sr));
      var fm = opts.formants(u);
      var K = Math.min(60, Math.floor(5000 / f0));
      for (var k = 1; k <= K; k++) amps[k] = formantAmp(k * f0, fm) / Math.sqrt(k);
      var env = Math.min(1, s / (0.03 * sr)) * Math.min(1, (n - s) / (0.12 * sr));
      for (var j = s; j < s + block && j < n; j++) {
        phase += f0 / sr;
        var v = 0, ph = 2 * Math.PI * phase;
        for (k = 1; k <= K; k++) v += amps[k] * Math.sin(k * ph);
        out[j] = v * env;
      }
    }
    return normalize(out, 0.85);
  }
  var AH = [[750, 120, 1], [1150, 140, 0.55], [2600, 220, 0.25]];
  var EH = [[530, 100, 1], [1850, 160, 0.6], [2500, 220, 0.3]];
  var OO = [[320, 80, 1], [800, 120, 0.4], [2300, 220, 0.12]];
  var IY = [[280, 80, 1], [2250, 180, 0.45], [2900, 240, 0.3]];
  function mix(a, b, u) { return a.map(function (f, i) { return [f[0] + (b[i][0] - f[0]) * u, f[1] + (b[i][1] - f[1]) * u, f[2] + (b[i][2] - f[2]) * u]; }); }

  function normalize(buf, peak) {
    var m = 0;
    for (var i = 0; i < buf.length; i++) { var a = Math.abs(buf[i]); if (a > m) m = a; }
    if (m > 0) { var g = peak / m; for (i = 0; i < buf.length; i++) buf[i] *= g; }
    return buf;
  }

  var MAKERS = {
    ahh: function (sr) { return voice(sr, { dur: 0.9, pitch: function (u) { return 180 - 25 * u; }, formants: function () { return AH; } }); },
    yeah: function (sr) {
      return voice(sr, {
        dur: 0.75,
        pitch: function (u) { return 210 - 70 * u; },
        formants: function (u) { return u < 0.15 ? mix(IY, EH, u / 0.15) : mix(EH, AH, Math.min(1, (u - 0.15) / 0.35)); }
      });
    },
    wow: function (sr) {
      return voice(sr, {
        dur: 0.85,
        pitch: function (u) { return 150 + 90 * Math.sin(Math.PI * u); },
        formants: function (u) { return u < 0.25 ? mix(OO, AH, u / 0.25) : (u > 0.7 ? mix(AH, OO, (u - 0.7) / 0.3) : AH); }
      });
    },
    horn: function (sr) {
      // A short brass-like chord.
      var dur = 0.7, n = Math.floor(sr * dur), out = new Float32Array(n), notes = [233.1, 293.7, 349.2];
      for (var i = 0; i < n; i++) {
        var t = i / sr, env = Math.min(1, t / 0.02) * Math.exp(-t * 1.6), bright = 0.35 + 0.65 * Math.exp(-t * 5), v = 0;
        for (var c = 0; c < notes.length; c++) {
          for (var k = 1; k <= 12; k++) v += Math.sin(2 * Math.PI * notes[c] * k * t * (1 + 0.002 * c)) * Math.pow(bright, k - 1) / k;
        }
        out[i] = v * env;
      }
      return normalize(out, 0.8);
    },
    zap: function (sr) {
      var dur = 0.55, n = Math.floor(sr * dur), out = new Float32Array(n), ph = 0;
      for (var i = 0; i < n; i++) {
        var u = i / n, f = 1400 * Math.pow(0.12, u);
        ph += f / sr;
        var sq = (ph % 1) < 0.5 ? 1 : -1;
        out[i] = (0.6 * Math.sin(2 * Math.PI * ph) + 0.25 * sq) * Math.min(1, i / (0.005 * sr)) * (1 - u);
      }
      return normalize(out, 0.7);
    }
  };

  // Built-in sounds on the record. color is the record label's colour; word is shown on the label.
  window.DJ_SOUNDS = [
    { id: "ahh", name: "Ahh", word: "AHH", color: "#ff7ab8" },
    { id: "yeah", name: "Yeah", word: "YEAH", color: "#ffd23f" },
    { id: "wow", name: "Wow", word: "WOW", color: "#6ee7ff" },
    { id: "horn", name: "Horn", word: "HORN", color: "#ff9f43" },
    { id: "zap", name: "Zap", word: "ZAP", color: "#9dff6e" }
  ];
  window.DJ_MAKE_SOUND = function (id, sr) { return MAKERS[id](sr); };

  /* ---------- Beats ----------
     Each beat is 2 bars of 16 steps (sixteenth notes). drums: one line per drum, one letter per step
     (x = hit, . = rest), "|" between the two bars. bass and keys: [note, step (0-31), length in steps]. */
  window.DJ_BEATS = [
    {
      id: "boom", name: "Boom Bap", color: "#ff7ab8", bpm: 90, swing: 0.12, wave: "sine",
      kick:  "x.......x.x.....|x.........x..x..",
      snare: "....x.......x...|....x.......x..x",
      hat:   "x.x.x.x.x.x.x.x.|x.x.x.x.x.x.x...",
      open:  "................|..............x.",
      bass: [["C2", 0, 6], ["C2", 8, 1], ["Eb2", 10, 3], ["G1", 13, 3], ["Ab1", 16, 6], ["Ab1", 24, 1], ["G1", 26, 3], ["Bb1", 29, 3]]
    },
    {
      id: "disco", name: "Disco", color: "#ffd23f", bpm: 112, swing: 0, wave: "sawtooth",
      kick:  "x...x...x...x...|x...x...x...x...",
      clap:  "....x.......x...|....x.......x...",
      hat:   "x.x.x.x.x.x.x.x.|x.x.x.x.x.x.x.x.",
      open:  "..x...x...x...x.|..x...x...x...x.",
      bass: [["F2", 0, 1], ["F3", 2, 1], ["F2", 4, 1], ["F3", 6, 1], ["F2", 8, 1], ["F3", 10, 1], ["F2", 12, 1], ["F3", 14, 1],
             ["Eb2", 16, 1], ["Eb3", 18, 1], ["Eb2", 20, 1], ["Eb3", 22, 1], ["G2", 24, 1], ["G3", 26, 1], ["G2", 28, 1], ["G3", 30, 1]]
    },
    {
      id: "chill", name: "Chill", color: "#6ee7ff", bpm: 80, swing: 0.18, wave: "sine",
      kick:  "x.........x.....|x.......x.x.....",
      snare: "....x.......x...|....x.......x...",
      hat:   "x.x.x.x.x.x.x.x.|x.x.x.x.x.x.x.x.",
      bass: [["D2", 0, 8], ["D2", 10, 4], ["G1", 16, 8], ["A1", 24, 6]],
      keys: [[["D3", "F3", "A3", "C4"], 0, 7], [["D3", "F3", "A3", "C4"], 10, 4], [["G3", "B3", "D4", "F4"], 16, 7], [["A3", "C4", "E4", "G4"], 24, 6]]
    },
    {
      id: "robot", name: "Robot", color: "#9dff6e", bpm: 100, swing: 0, wave: "square",
      kick:  "x..x....x..x....|x..x....x..x..x.",
      clap:  "....x.......x...|....x.......x.x.",
      hat:   "xxxxxxxxxxxxxxxx|xxxxxxxxxxxxxxxx",
      bass: [["A1", 0, 1], ["A1", 3, 1], ["A2", 6, 1], ["A1", 9, 1], ["C2", 12, 1], ["A1", 14, 1],
             ["A1", 16, 1], ["A1", 19, 1], ["A2", 22, 1], ["A1", 25, 1], ["G1", 28, 1], ["E2", 30, 1]]
    }
  ];
})();
