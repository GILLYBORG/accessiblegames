/* DJ Booth: a tiny stand-in for an OfflineAudioContext, in plain JavaScript.

   The beat code (kick, snare, bass, ...) builds its notes with Web Audio nodes. To put the beat on the
   record we need it as one ready-made loop. The browser's own offline renderer gave a loud hiss on
   iPhone, so this file plays the same notes itself: oscillators, noise, gains and filters with the
   same timing rules as Web Audio. Only what the beat code uses is here.
   window.DJ_MiniContext(sampleRate, length) -> a context with createOscillator, createGain,
   createBiquadFilter, createBufferSource, destination and render() -> Float32Array. */
(function () {
  "use strict";

  function Param(v) { this.def = v; this.events = []; }
  Object.defineProperty(Param.prototype, "value", {
    get: function () { return this.def; },
    set: function (v) { this.def = v; }
  });
  Param.prototype.setValueAtTime = function (v, t) { this.events.push({ k: "set", v: v, t: t }); return this; };
  Param.prototype.linearRampToValueAtTime = function (v, t) { this.events.push({ k: "lin", v: v, t: t }); return this; };
  Param.prototype.exponentialRampToValueAtTime = function (v, t) { this.events.push({ k: "exp", v: v, t: t }); return this; };
  Param.prototype.setTargetAtTime = function (v, t) { this.events.push({ k: "set", v: v, t: t }); return this; };
  Param.prototype.cancelScheduledValues = function () { this.events = []; return this; };
  // Values for samples s .. s+n-1 (as Web Audio: a ramp runs from the event before it)
  Param.prototype.fill = function (s, n, sr) {
    var out = new Float32Array(n), ev = this.events.slice().sort(function (a, b) { return a.t - b.t; });
    if (!ev.length) { out.fill(this.def); return out; }
    var j = 0, prevV = this.def, prevT = 0;
    for (var i = 0; i < n; i++) {
      var t = (s + i) / sr;
      while (j < ev.length && ev[j].t <= t) { prevV = ev[j].v; prevT = ev[j].t; j++; }
      var nx = ev[j], v = prevV;
      if (nx && nx.k !== "set") {
        var f = (t - prevT) / (nx.t - prevT);
        if (nx.k === "lin") v = prevV + (nx.v - prevV) * f;
        else if (prevV > 0 && nx.v > 0) v = prevV * Math.pow(nx.v / prevV, f);
      }
      out[i] = v;
    }
    return out;
  };

  function Node(ctx) { this.ctx = ctx; this.ins = []; }
  Node.prototype.connect = function (d) { d.ins.push(this); return d; };
  Node.prototype.disconnect = function () {};
  // Mix of all inputs over this node's window [s, e)
  Node.prototype.mixIns = function () {
    var w = null, parts = this.ins.map(function (n) { return n.out(); }).filter(Boolean);
    if (!parts.length) return null;
    var s = Infinity, e = -Infinity;
    parts.forEach(function (p) { s = Math.min(s, p.s); e = Math.max(e, p.s + p.d.length); });
    w = { s: s, d: new Float32Array(e - s) };
    parts.forEach(function (p) { for (var i = 0; i < p.d.length; i++) w.d[p.s - s + i] += p.d[i]; });
    return w;
  };
  Node.prototype.out = function () { if (!this.cache) this.cache = this.make() || false; return this.cache || null; };

  function Source(ctx) { Node.call(this, ctx); this.t0 = null; this.t1 = Infinity; }
  Source.prototype = Object.create(Node.prototype);
  Source.prototype.start = function (t, offset) { this.t0 = Math.max(0, t || 0); this.offset = offset || 0; };
  Source.prototype.stop = function (t) { this.t1 = t; };
  Source.prototype.span = function () {
    var sr = this.ctx.sampleRate, s = Math.ceil(this.t0 * sr), e = Math.min(this.ctx.length, Math.ceil(Math.min(this.t1, this.t0 + 10) * sr));
    return e > s ? [s, e] : null;
  };

  function Osc(ctx) { Source.call(this, ctx); this.type = "sine"; this.frequency = new Param(440); }
  Osc.prototype = Object.create(Source.prototype);
  Osc.prototype.make = function () {
    if (this.t0 === null) return null;
    var sp = this.span(); if (!sp) return null;
    var sr = this.ctx.sampleRate, n = sp[1] - sp[0], f = this.frequency.fill(sp[0], n, sr), d = new Float32Array(n), ph = 0, type = this.type;
    function blep(t, dt) { // softens the jumps of saw and square waves (less harsh, like the browser's)
      if (t < dt) { t /= dt; return t + t - t * t - 1; }
      if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1; }
      return 0;
    }
    for (var i = 0; i < n; i++) {
      var dt = Math.min(0.5, f[i] / sr), v;
      if (type === "sine") v = Math.sin(2 * Math.PI * ph);
      else if (type === "triangle") v = ph < 0.5 ? 4 * ph - 1 : 3 - 4 * ph;
      else if (type === "sawtooth") v = 2 * ph - 1 - blep(ph, dt);
      else { v = (ph < 0.5 ? 1 : -1) + blep(ph, dt) - blep((ph + 0.5) % 1, dt); }
      d[i] = v;
      ph += dt; if (ph >= 1) ph -= 1;
    }
    return { s: sp[0], d: d };
  };

  function Buf(ctx) { Source.call(this, ctx); this.buffer = null; this.loop = false; }
  Buf.prototype = Object.create(Source.prototype);
  Buf.prototype.make = function () {
    if (this.t0 === null || !this.buffer) return null;
    var sp = this.span(); if (!sp) return null;
    var src = this.buffer.getChannelData ? this.buffer.getChannelData(0) : this.buffer;
    var sr = this.ctx.sampleRate, n = sp[1] - sp[0], o = Math.floor(this.offset * sr), d = new Float32Array(n);
    for (var i = 0; i < n && o + i < src.length; i++) d[i] = src[o + i];
    return { s: sp[0], d: d };
  };

  function Gain(ctx) { Node.call(this, ctx); this.gain = new Param(1); }
  Gain.prototype = Object.create(Node.prototype);
  Gain.prototype.make = function () {
    var w = this.mixIns(); if (!w) return null;
    var g = this.gain.fill(w.s, w.d.length, this.ctx.sampleRate);
    for (var i = 0; i < w.d.length; i++) w.d[i] *= g[i];
    return w;
  };

  // Biquad filter with the Web Audio formulas (lowpass/highpass Q in dB, bandpass Q plain)
  function Biquad(ctx) { Node.call(this, ctx); this.type = "lowpass"; this.frequency = new Param(350); this.Q = new Param(1); this.gain = new Param(0); }
  Biquad.prototype = Object.create(Node.prototype);
  Biquad.prototype.make = function () {
    var w = this.mixIns(); if (!w) return null;
    var sr = this.ctx.sampleRate, tail = Math.round(0.05 * sr);
    var n = Math.min(w.d.length + tail, this.ctx.length - w.s), x = new Float32Array(n);
    x.set(w.d.subarray(0, Math.min(w.d.length, n)));
    var fr = this.frequency.fill(w.s, n, sr), q = this.Q.fill(w.s, n, sr), y = new Float32Array(n);
    var x1 = 0, x2 = 0, y1 = 0, y2 = 0, b0, b1, b2, a1, a2;
    for (var i = 0; i < n; i++) {
      if ((i & 15) === 0) {
        var w0 = 2 * Math.PI * Math.min(fr[i], sr / 2 - 1) / sr, cs = Math.cos(w0), sn = Math.sin(w0), a, a0;
        if (this.type === "bandpass") {
          a = sn / (2 * Math.max(q[i], 1e-4));
          b0 = a; b1 = 0; b2 = -a;
        } else {
          a = sn / (2 * Math.pow(10, q[i] / 20));
          if (this.type === "highpass") { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = (1 + cs) / 2; }
          else { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = (1 - cs) / 2; }
        }
        a0 = 1 + a; a1 = -2 * cs / a0; a2 = (1 - a) / a0; b0 /= a0; b1 /= a0; b2 /= a0;
      }
      var v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
    }
    return { s: w.s, d: y };
  };

  function MiniContext(sampleRate, length) {
    this.sampleRate = sampleRate; this.length = length; this.currentTime = 0;
    this.destination = new Node(this);
  }
  MiniContext.prototype.createOscillator = function () { return new Osc(this); };
  MiniContext.prototype.createGain = function () { return new Gain(this); };
  MiniContext.prototype.createBiquadFilter = function () { return new Biquad(this); };
  MiniContext.prototype.createBufferSource = function () { return new Buf(this); };
  MiniContext.prototype.render = function () {
    var out = new Float32Array(this.length), w = this.destination.mixIns();
    if (w) for (var i = 0; i < w.d.length; i++) { var k = w.s + i; if (k >= 0 && k < out.length) out[k] = isFinite(w.d[i]) ? w.d[i] : 0; }
    return out;
  };
  window.DJ_MiniContext = MiniContext;
})();
