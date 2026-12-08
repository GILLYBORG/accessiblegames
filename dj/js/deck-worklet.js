/* DJ Booth sound engine, running on the audio thread (AudioWorklet).

   "dj-deck" plays the sound that is on the record. The page tells it how fast
   the record is turning (rate: 1 = normal speed forward, -1 = backwards,
   0 = stopped) and it reads the sound at that speed, so dragging the record
   back and forth makes the scratch. "Scratch for me" sends a short list of
   moves (a pattern) with exact start times, so it lands on the beat.

   "dj-mic" passes the microphone through in small chunks while recording.
   The page keeps the recording in memory only. */
class DeckProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.data = null;      // Float32Array: the sound, followed by a little silence
    this.pos = 0;          // where we are in the sound (in samples)
    this.rate = 0;         // smoothed speed
    this.target = 0;       // speed the page asked for
    this.hold = false;     // a finger (or a key) is on the record
    this.gain = 0;
    this.moves = null;     // "scratch for me" pattern: [{at, end, rate}] in seconds (audio clock)
    this.idleSince = 0;
    this.follow = false;   // a finger is moving the record: follow it
    this.vff = 0; this.vAt = 0; // the finger's speed (as a rate) and when it was last told
    this.pred = 0;         // how far we guessed the finger went since its last report
    this.loop = false;     // "the record is the beat": it plays all the time, a touch scratches it
    this.motor = false;    // the turntable's motor is on (the record turns at normal speed by itself)
    this.lag = 0;          // how far (in samples) the sound still has to travel to catch up with the finger
    // Beat on the record, nobody touching it: once it runs at exactly normal speed the page plays the
    // beat itself, live (clean on iPhone), and this one goes quiet but keeps its place in the loop.
    this.steadyFor = 0;    // samples it has run at normal speed
    this.told = false;     // the page was told where we are
    this.handAt = -1;      // the page's player takes over at this time (audio clock)
    this.own = 1;          // 1 = we are heard, 0 = the page's player is heard
    this.port.onmessage = (e) => {
      const m = e.data;
      if (m.type === "handoff") { this.handAt = m.at; return; }
      // anything else (a touch, a pattern, the motor, a new sound): we play again, right away
      this.steadyFor = 0; this.told = false; this.handAt = -1; // fade back in as the page's player fades out
      if (m.type === "sound") {
        this.data = m.data; this.moves = null;
        this.pos = m.keep && this.data.length ? this.pos % this.data.length : 0;
        // the page plays the beat itself from the start: run at normal speed, quietly, and say where we are
        if (m.quiet) { this.rate = 1; this.own = 0; this.handAt = 0; }
      }
      else if (m.type === "loop") { this.loop = !!m.on; this.motor = !!m.motor; }
      else if (m.type === "motor") { this.motor = !!m.on; }
      else if (m.type === "touch") {
        this.hold = !!m.hold; this.target = m.rate || 0; this.follow = !!(m.hold && m.follow); this.lag = 0; this.pred = 0; this.vff = 0;
        if (m.hold) this.moves = null;
      }
      else if (m.type === "nudge") { if (this.follow) { this.lag += m.d - this.pred; this.pred = 0; this.vff = m.v || 0; this.vAt = currentTime; } }
      else if (m.type === "rate") { this.target = m.rate; }
      else if (m.type === "moves") { this.moves = m.moves; if (m.cue && !this.loop) this.cuePending = true; }
      else if (m.type === "cue") { this.pos = 0; }
    };
  }
  process(inputs, outputs) {
    const out = outputs[0][0];
    if (!out) return true;
    const d = this.data, n = out.length;
    if (!d || !d.length) { out.fill(0); return true; }
    const len = d.length, sr = sampleRate;
    const smooth = 1 - Math.exp(-1 / (0.006 * sr)); // about 6 ms
    const gSmooth = 1 - Math.exp(-1 / (0.004 * sr));
    const follow = 1 / (0.02 * sr); // any gap to the finger closes in about 20 ms
    const fSmooth = 1 - Math.exp(-1 / (0.005 * sr));
    const spinUp = 1 - Math.exp(-1 / (0.12 * sr));  // let go: back up to speed in about a tenth of a second
    const brake = 1 - Math.exp(-1 / (0.35 * sr));   // motor off: winds down like a real turntable
    const xfade = 1 / (0.01 * sr);                  // 10 ms hand-over to the page's player
    let t = currentTime;
    for (let i = 0; i < n; i++, t += 1 / sr) {
      let wantRate = this.target, on = this.hold, sm = smooth;
      if (!this.moves && !this.hold && this.loop) {
        on = true; wantRate = this.motor ? 1 : 0; sm = this.motor ? spinUp : brake;
      }
      if (this.moves) {
        on = false; wantRate = 0;
        const mv = this.moves;
        if (t >= mv[0].at && this.cuePending) { this.pos = 0; this.cuePending = false; }
        for (let k = 0; k < mv.length; k++) {
          if (t >= mv[k].at && t < mv[k].end) { on = true; wantRate = mv[k].rate; break; }
        }
        if (t >= mv[mv.length - 1].end) { this.moves = null; }
        if (this.loop) on = true;
      }
      if (this.follow && this.hold) {
        // Follow the finger's position (not its speed), so a slow finger, or a phone that reports
        // the finger only now and then, still makes smooth sound, and a still finger is silent.
        // Run at the finger's speed between its reports (no 60-a-second wobble in pitch), and close any gap.
        const age = t - this.vAt;
        const v = age < 0.04 ? this.vff : this.vff * Math.exp(-(age - 0.04) / 0.015);
        // between reports, guess that the finger keeps going at the same speed
        this.lag += v; this.pred += v;
        wantRate = Math.max(-12, Math.min(12, v + this.lag * follow));
        this.rate += (wantRate - this.rate) * fSmooth;
        this.lag -= this.rate;
      } else this.rate += (wantRate - this.rate) * sm;
      if (this.loop && this.motor && !this.hold && !this.moves) {
        if (Math.abs(this.rate - 1) < 1e-3) { this.rate = 1; this.steadyFor++; }
        if (this.steadyFor > 0.05 * sr && !this.told) {
          this.told = true;
          this.port.postMessage({ type: "steady", pos: this.pos, at: t, len });
        }
        if (this.handAt >= 0 && t >= this.handAt && this.own > 0) this.own = Math.max(0, this.own - xfade);
      }
      if (this.handAt < 0 && this.own < 1) this.own = Math.min(1, this.own + 1 / (0.006 * sr));
      const speed = Math.abs(this.rate);
      const g = on ? Math.min(1, speed * 3) : 0;
      this.gain += (g - this.gain) * gSmooth;
      if (on) this.idleSince = t;
      else if (!this.loop && t - this.idleSince > 1.2 && this.gain < 0.001) this.pos = 0; // back to the start of the sound
      // read with linear interpolation, wrapping round
      let p = this.pos;
      const i0 = Math.floor(p), f = p - i0;
      const a = d[((i0 % len) + len) % len], b = d[(((i0 + 1) % len) + len) % len];
      out[i] = (a + (b - a) * f) * this.gain * this.own;
      if (on || this.gain > 0.0005) {
        p += this.rate;
        if (p >= len) p -= len; else if (p < 0) p += len;
        this.pos = p;
      }
    }
    for (let c = 1; c < outputs[0].length; c++) outputs[0][c].set(out);
    return true;
  }
}
registerProcessor("dj-deck", DeckProcessor);

class MicProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.on = true;
    this.port.onmessage = (e) => { if (e.data === "stop") this.on = false; };
  }
  process(inputs) {
    if (!this.on) return false;
    const ch = inputs[0] && inputs[0][0];
    if (ch && ch.length) this.port.postMessage(ch.slice(0));
    return true;
  }
}
registerProcessor("dj-mic", MicProcessor);
