/* Shadow Puppets, new version (test page): the child's own hand shadow, drawn around the tracked points (js/hand.js),
   on a plain white wall. Make a bird, a dog, a bunny or a goat, hold still, and that same shadow slowly wakes up and goes.
   Only the child's own shadow moves: never a ready-made animal, and no eyes or faces (SG found an eye creepy).
   - Bird: the held shadow is kept as a picture and moved in thin strips, so the fingers flap.
   - Dog, bunny and goat: the held points themselves are moved (little finger = jaw, thumb = ear; two fingers = ears;
     thumb = jaw, first and little finger = horns)
     and the hand is drawn again around them.
   Test hook: window.__real */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); }, root = document.documentElement, SP = window.ShadowPuppets, GUIDES = window.ShadowGuides;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function smooth(a, b, v) { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); }
  function bump(t, from, long) { var u = (t - from) / long; return u <= 0 || u >= 1 ? 0 : Math.sin(u * Math.PI); }

  /* ---------- Settings (this device) ---------- */
  var KEY = "ag-shadow-real", settings = { puppet: "bird", hold: "2", speed: "1", sounds: true, talk: true, turn: "0", fsTipSeen: false };
  try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) { /* ignore */ }
  function setSetting(k, v) { settings[k] = v; try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ } }
  var calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- Words and voice ---------- */
  var synth = window.speechSynthesis || null;
  function announce(text) { $("live").textContent = ""; setTimeout(function () { $("live").textContent = text; }, 30); }
  function say(text) {
    announce(text);
    if (!settings.talk || !synth || !window.SpeechSynthesisUtterance) return;
    try { synth.cancel(); var u = new SpeechSynthesisUtterance(text); u.rate = 0.9; u.lang = "en-CA"; synth.speak(u); } catch (e) { /* the words are on the screen */ }
  }
  function words(title, tip) {
    if ($("prompt-title").textContent !== title) $("prompt-title").textContent = title;
    if ($("prompt-tip").textContent !== (tip || "")) $("prompt-tip").textContent = tip || "";
  }

  /* ---------- Sounds (made in code) ---------- */
  var ac = null, master, noiseBuf;
  function audio() {
    if (ac) return ac;
    var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    try { ac = new AC(); } catch (e) { return null; }
    master = ac.createGain(); master.gain.value = 0.8; master.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    var d = noiseBuf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ac;
  }
  function tone(f0, f1, dur, vol, delay, type, low) {
    if (!settings.sounds || !audio()) return;
    var t = ac.currentTime + (delay || 0), o = ac.createOscillator(), g = ac.createGain();
    if (type) o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (low) { var f = ac.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = low; o.connect(f); f.connect(g); } else o.connect(g);
    g.connect(master); o.start(t); o.stop(t + dur + 0.05);
  }
  function air(dur, vol, freq, attack) { // breath and wings
    if (!settings.sounds || !audio()) return;
    var t = ac.currentTime, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; f.type = "bandpass"; f.frequency.value = freq; f.Q.value = 0.7;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur + 0.05);
  }
  function bleat(dur, vol) { // "maaa": a buzzy voice that shakes
    if (!settings.sounds || !audio()) return;
    var t = ac.currentTime, o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain(), shake = ac.createOscillator(), much = ac.createGain();
    o.type = "sawtooth"; o.frequency.setValueAtTime(400, t); o.frequency.linearRampToValueAtTime(330, t + dur);
    shake.frequency.value = 9; much.gain.value = 32; shake.connect(much); much.connect(o.frequency);
    f.type = "bandpass"; f.frequency.setValueAtTime(700, t); f.frequency.linearRampToValueAtTime(1150, t + dur * 0.3); f.Q.value = 1.1;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.06); g.gain.setValueAtTime(vol, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(master); o.start(t); shake.start(t); o.stop(t + dur + 0.05); shake.stop(t + dur + 0.05);
  }
  var SFX = {
    maa: function () { bleat(0.95, 0.24); },
    munch: function () { air(0.12, 0.08, 1300, 0.03); },
    breath: function () { air(1.7, 0.09, 520, 0.8); },
    ruffle: function () { air(0.5, 0.05, 1900, 0.12); },
    chirp: function () { tone(2500, 3500, 0.09, 0.09); tone(3100, 2700, 0.12, 0.07, 0.13); },
    tweet: function () { tone(2600, 3900, 0.08, 0.1); tone(3200, 4300, 0.07, 0.09, 0.12); tone(2800, 3600, 0.1, 0.09, 0.24); },
    flap: function () { air(0.3, 0.16, 700, 0.06); },
    sniff: function () { air(0.16, 0.08, 2400, 0.05); },
    yawn: function () { tone(330, 190, 0.9, 0.07, 0, "triangle", 900); },
    woof: function () { tone(230, 105, 0.17, 0.4, 0, "sawtooth", 750); air(0.1, 0.14, 500, 0.01); },
    step: function () { air(0.07, 0.07, 420, 0.01); },
    hop: function () { tone(240, 430, 0.16, 0.12); },
    land: function () { tone(150, 80, 0.1, 0.18); }
  };

  /* ---------- The puppets ---------- */
  // at: what happens when (seconds, at "Slow"): [time, sound, words]. go: it leaves. gone: it has left.
  var PUPPETS = {
    bird: {
      name: "Bird", hands: 2, title: "Make a bird with two hands",
      tip: "Hook your thumbs together for the head. Spread your fingers for wings. Then hold still.",
      ready: "A bird! Hold still...", bye: "Your bird is flying away!", gone: "It flew away!",
      T: { breath: 0.2, ruffle: 4.4, look: 6.0, stretch: 9.4, go: 12.4, gone: 20.3 },
      at: [[0.4, "breath"], [2.4, "breath"], [4.4, "ruffle", "Did it move?"], [6, "", "It's looking around..."], [7.3, "chirp"],
        [9.4, "", "It's stretching its wings..."], [12.4, "tweet", "Off it goes!"], [16.9, "tweet"]]
    },
    dog: {
      name: "Dog", hands: 1, title: "Make a dog with one hand",
      tip: "Point your fingers sideways, squeezed together. Thumb up for an ear. Drop your little finger for the mouth.",
      ready: "A dog! Hold still...", bye: "Your dog is trotting off!", gone: "It trotted away!",
      T: { breath: 0.2, ruffle: 4.4, look: 6.0, stretch: 9.0, go: 13, gone: 19 },
      at: [[0.4, "breath"], [2.4, "breath"], [4.4, "", "Did its ear move?"], [6, "sniff", "It's sniffing..."], [6.35, "sniff"], [7.4, "sniff"], [7.75, "sniff"],
        [9, "yawn", "A big yawn..."], [11.2, "woof", "Woof!"], [11.95, "woof"], [13, "", "Off it goes!"]]
    },
    bunny: {
      name: "Bunny", hands: 1, title: "Make a bunny with one hand",
      tip: "Put two fingers up for the ears. Fold the others down and hold them with your thumb.",
      ready: "A bunny! Hold still...", bye: "Your bunny is hopping away!", gone: "It hopped away!",
      T: { breath: 0.2, ruffle: 4.4, look: 7.6, stretch: 10.6, go: 12.4, gone: 18.4 },
      at: [[0.4, "breath"], [2.4, "breath"], [4.4, "ruffle", "Did its ear move?"], [5.7, "ruffle"], [7.6, "", "It's looking around..."],
        [10.6, "sniff", "Wiggle, wiggle..."], [10.95, "sniff"], [11.3, "sniff"], [12.4, "", "Off it goes!"]]
    },
    goat: {
      name: "Goat", hands: 1, title: "Make a goat with one hand",
      tip: "Press your thumb, middle finger and ring finger together for the nose. Put your first and little fingers up for horns.",
      ready: "A goat! Hold still...", bye: "Your goat is skipping away!", gone: "It skipped away!",
      T: { breath: 0.2, ruffle: 4.4, look: 6, stretch: 9, go: 13.4, gone: 19 },
      at: [[0.4, "breath"], [2.4, "breath"], [4.4, "", "Did a horn move?"], [6, "", "It's looking around..."], [9, "munch", "Munch, munch..."],
        [9.55, "munch"], [10.1, "munch"], [10.65, "munch"], [11.6, "maa", "Maaaa!"], [13.4, "", "Off it goes!"]]
    }
  };
  var ORDER = ["bird", "dog", "bunny", "goat"], link = new URLSearchParams(location.search).get("puppet");
  var pick = PUPPETS[link] ? link : PUPPETS[settings.puppet] ? settings.puppet : "bird";
  function me() { return PUPPETS[pick]; }

  /* ---------- The wall ---------- */
  var wrap = $("wall-wrap"), canvas = $("wall"), ctx = canvas.getContext("2d"), W = 1, H = 1, dpr = 1;
  var bg = document.createElement("canvas");
  function fit() {
    var r = wrap.getBoundingClientRect(), D = Math.min(2, window.devicePixelRatio || 1);
    if (Math.round(r.width) === W && Math.round(r.height) === H && D === dpr) return;
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height)); dpr = D;
    canvas.width = bg.width = Math.round(W * dpr); canvas.height = bg.height = Math.round(H * dpr);
    var g = bg.getContext("2d");
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, bg.width, bg.height);
    if (guide) makeGuide();
  }
  window.addEventListener("resize", function () { clearTimeout(fit.t); fit.t = setTimeout(fit, 80); });

  /* ---------- From the hands to a shadow ---------- */
  var hs = window.HandShadow.create(), painter = window.HandShadow.create(), cur = null; // cur: the last look
  var UP = 2;                                        // the shadow is made at twice the mask's size, so edges are smooth
  var live = document.createElement("canvas"), livex = live.getContext("2d"), img = null, rowA = null;
  // Smooth the stair steps, then make the edge firm again. armTo: how much of the arm to show (palm lengths).
  function paintMask(o, g, armFrom, armTo) {
    var w = o.w, h = o.h, W2 = w * UP, H2 = h * UP;
    if (!img || img.width !== W2 || img.height !== H2) { img = livex.createImageData(W2, H2); rowA = new Float32Array(w * h); for (var q = 0; q < img.data.length; q += 4) { img.data[q] = 24; img.data[q + 1] = 24; img.data[q + 2] = 28; } }
    var m = o.mask, d = img.data, x, y, i;
    for (y = 0, i = 0; y < h; y++) for (x = 0; x < w; x++, i++) {
      var l = x ? i - 1 : i, r = x < w - 1 ? i + 1 : i, u = y ? w : 0, b = y < h - 1 ? w : 0;
      var v = (m[i] * 4 + (m[l] + m[r] + m[i - u] + m[i + b]) * 2 + m[l - u] + m[r - u] + m[l + b] + m[r + b]) / 16;
      if (v > 0 && o.arm[i] < 9 && o.arm[i] > armFrom) v *= 1 - smooth(armFrom, armTo, o.arm[i]);
      rowA[i] = v;
    }
    for (y = 0; y < H2; y++) {
      var fy = clamp(y / UP - 0.25, 0, h - 1), y0 = fy | 0, y1 = Math.min(h - 1, y0 + 1), ty = fy - y0; y0 *= w; y1 *= w;
      var p = y * W2 * 4 + 3;
      for (x = 0; x < W2; x++, p += 4) {
        var fx = x / UP - 0.25; if (fx < 0) fx = 0; else if (fx > w - 1) fx = w - 1;
        var x0 = fx | 0, x1 = x0 < w - 1 ? x0 + 1 : x0, tx = fx - x0;
        var a = (rowA[y0 + x0] * (1 - tx) + rowA[y0 + x1] * tx) * (1 - ty) + (rowA[y1 + x0] * (1 - tx) + rowA[y1 + x1] * tx) * ty;
        a = (a - 0.28) * 2.3; d[p] = a <= 0 ? 0 : a >= 1 ? 255 : a * a * (3 - 2 * a) * 255;
      }
    }
    if (g.canvas.width !== W2 || g.canvas.height !== H2) { g.canvas.width = W2; g.canvas.height = H2; }
    g.putImageData(img, 0, 0);
  }
  // Where the camera picture sits on the wall (it fills the wall).
  function view(o) { var k = Math.max(W / o.w, H / o.h); return { k: k, x: (W - o.w * k) / 2, y: (H - o.h * k) / 2 }; }

  /* The guide: the shape to make, as a pale shadow on the wall until the child's own hands are there. */
  var guide = null;
  function makeGuide() {
    var G = GUIDES[pick], w = W >= H ? 400 : Math.round(400 * W / H), h = W >= H ? Math.round(400 * H / W) : 400;
    var x1 = 0, y1 = 0; G.forEach(function (P) { P.forEach(function (q) { x1 = Math.max(x1, Math.abs(q[0])); y1 = Math.max(y1, Math.abs(q[1])); }); });
    var up = !camOn && !alive, s = Math.min(w * 0.33 / x1, h * (up ? 0.29 : 0.36) / y1), mid = h * (up ? 0.36 : 0.45); // leave room for the camera button
    var o = painter.paint(G.map(function (P) { return P.map(function (q) { return { x: w / 2 + q[0] * s, y: mid + q[1] * s }; }); }), s, Math.max(8, w), Math.max(8, h));
    var c = document.createElement("canvas"); paintMask(o, c.getContext("2d"), 0.15, 0.9);
    // Kept apart from the painter, which is used again for the moving shadow.
    guide = { cv: c, o: { w: o.w, h: o.h, mask: o.mask.slice(), arm: o.arm.slice(), size: o.size, area: o.area, found: true, hands: o.hands }, a: 1 };
  }
  function icon(id) {
    var p = window.HandShadow.create(), G = GUIDES[id], x1 = 0, y1 = 0;
    G.forEach(function (P) { P.forEach(function (q) { x1 = Math.max(x1, Math.abs(q[0])); y1 = Math.max(y1, Math.abs(q[1])); }); });
    var s = Math.min(62 / x1, 46 / y1), o = p.paint(G.map(function (P) { return P.map(function (q) { return { x: 72 + q[0] * s, y: 52 + q[1] * s }; }); }), s, 144, 104);
    var c = document.createElement("canvas"), g = c.getContext("2d"); paintMask(o, g, 0.1, 0.8);
    return c.toDataURL();
  }

  /* ---------- Choosing a puppet ---------- */
  function choose(id, speak) {
    pick = id; if (speak) setSetting("puppet", id);
    if (alive) endAlive();
    hold = 0; armed = true; tipKey = ""; tipAt = 0; makeGuide(); if (cur && !cur.found) guide.a = 1;
    document.querySelectorAll(".pup").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.id === id ? "true" : "false"); });
    words(me().title, me().tip); if (speak) say(me().title + ". " + me().tip);
  }
  ORDER.forEach(function (id) {
    var b = document.createElement("button"); b.type = "button"; b.className = "pup"; b.dataset.id = id;
    var im = document.createElement("img"); im.alt = ""; im.src = icon(id);
    var s = document.createElement("span"); s.className = "nm"; s.textContent = PUPPETS[id].name;
    b.appendChild(im); b.appendChild(s);
    b.addEventListener("click", function (e) { choose(id, true); if (e.detail > 0) b.blur(); });
    $("puppets").appendChild(b);
  });

  /* ---------- The camera ---------- */
  var video = $("cam"), camOn = false, camSince = 0, hands = [], lookMs = 0;
  function camStatus(t) { $("cam-status").textContent = t || ""; }
  function showCam() {
    $("btn-cam").setAttribute("aria-pressed", camOn ? "true" : "false");
    $("cam-label").textContent = camOn ? "Camera off" : "Camera on";
    $("btn-start-cam").hidden = camOn || !!alive; $("meter").hidden = !camOn || !!alive;
    if (!camOn && !alive) words(me().title, me().tip);
    if (guide && !alive) { var was = guide.a; makeGuide(); guide.a = was; }
  }
  var chooser = window.CameraChoice.attach({ select: $("set-camera"), onChange: function () { if (camOn) camStart(); } });
  function camStart() {
    audio(); if (alive) endAlive(); camOn = true; camSince = performance.now(); cur = null; hs.reset(); showCam();
    window.TuneHands.start({
      video: video, numHands: 2, cameraId: window.CameraChoice.saved(), onHands: onHands,
      onStatus: function (text, kind) { camStatus(kind === "ready" || kind === "recovered" ? "" : text.replace("Draw in the air", "Camera on")); },
      turnFor: function () { return { turn: Number(settings.turn) || 0, auto: false }; }
    }).then(function () { camSince = performance.now(); chooser.refresh(video.srcObject); say(me().title + ". " + me().tip); })
      .catch(function (err) { if (err && err.message === "stopped") return; camOn = false; showCam(); });
  }
  function camStop() { window.TuneHands.stop(); camOn = false; hands = []; cur = null; hold = 0; camStatus(""); showCam(); }
  $("btn-start-cam").addEventListener("click", function (e) { e.stopPropagation(); camStart(); });
  $("btn-cam").addEventListener("click", function (e) { if (camOn) camStop(); else camStart(); if (e.detail > 0) this.blur(); });
  document.addEventListener("visibilitychange", function () { if (document.hidden && camOn) camStop(); });
  window.addEventListener("pagehide", function () { if (camOn) camStop(); });

  // Every new camera picture.
  function onHands(list) {
    if (alive) return; // the shadow is away from the hands: nothing to look at
    var t0 = performance.now();
    hands = list; cur = hs.look(list, t0, { w: video.videoWidth, h: video.videoHeight });
    if (cur.found) paintMask(cur, livex, 0.15, 1.1);
    lookMs = lookMs * 0.9 + (performance.now() - t0) * 0.1;
    match(t0);
  }

  /* ---------- Is it the puppet, held still? ---------- */
  var hold = 0, lastMatch = 0, still = null, armed = true, notIt = 0, tipKey = "", tipAt = 0, chosen = 0;
  // Can you walk from one hand to the other without leaving the shadow?
  function joined(o, a, b) {
    var w = o.w, h = o.h, m = o.mask, st = joined.st && joined.st.length === w * h ? joined.st : (joined.st = new Int32Array(w * h));
    var seen = joined.seen && joined.seen.length === w * h ? joined.seen : (joined.seen = new Uint8Array(w * h)); seen.fill(0);
    function at(p) { return clamp(Math.round(p.y * h), 0, h - 1) * w + clamp(Math.round(p.x * w), 0, w - 1); }
    var s = at(a), t = at(b), top = 0; if (m[s] < 0.5 || m[t] < 0.5) return false;
    st[top++] = s; seen[s] = 1;
    while (top) {
      var p = st[--top], x = p % w; if (p === t) return true;
      if (x && !seen[p - 1] && m[p - 1] > 0.5) { seen[p - 1] = 1; st[top++] = p - 1; }
      if (x < w - 1 && !seen[p + 1] && m[p + 1] > 0.5) { seen[p + 1] = 1; st[top++] = p + 1; }
      if (p >= w && !seen[p - w] && m[p - w] > 0.5) { seen[p - w] = 1; st[top++] = p - w; }
      if (p < w * (h - 1) && !seen[p + w] && m[p + w] > 0.5) { seen[p + w] = 1; st[top++] = p + w; }
    }
    return false;
  }
  function palm(P) { return { x: (P[0].x + P[5].x + P[17].x) / 3, y: (P[0].y + P[5].y + P[17].y) / 3 }; }
  function middle(o) { var x = 0, y = 0, k = 0; o.hands.forEach(function (P) { P.forEach(function (q) { x += q.x; y += q.y; k++; }); }); return { x: x / (k || 1), y: y / (k || 1) }; }
  // The goat: nose of thumb, middle and ring fingertips together; first and little fingers up. raw: how straight each finger is.
  function goatScore(P, raw, size) {
    function far(a, b) { return Math.hypot(P[a].x - P[b].x, P[a].y - P[b].y) / size; }
    var nose = { x: (P[12].x + P[16].x) / 2, y: (P[12].y + P[16].y) / 2 }, low = 1, sum = 0, hint = "";
    var parts = [
      [(0.75 - Math.min(far(4, 12), far(4, 16))) / 0.4, "Touch your thumb to your middle and ring fingertips. They make the nose."],
      [(0.75 - far(12, 16)) / 0.4, "Press your middle and ring fingers together."],
      [(raw.index - 1) / 0.25, "Put your first finger up for a horn."],
      [(raw.pinky - 1) / 0.2, "Put your little finger up for the other horn."],
      [(nose.y - P[8].y) / size / 0.6, "Point the nose sideways, with the horns up."],
      [(nose.y - P[20].y) / size / 0.3, "Point the nose sideways, with the horns up."],
      [Math.abs(nose.x - P[5].x) / size / 0.6, "Turn your hand so the nose points sideways."]
    ];
    parts.forEach(function (p) { var v = clamp(p[0], 0, 1); sum += v; if (v < low) { low = v; hint = p[1]; } });
    return { score: 0.5 * sum / parts.length + 0.5 * low, hint: hint };
  }
  // -> { ok, hint }. chosen: which hand of cur.hands makes the puppet.
  function check() {
    if (!cur.found) return { ok: false, hint: "" };
    var H = cur.hands;
    if (pick === "bird") {
      if (H.length < 2) return { ok: false, hint: "Use both hands." };
      var r = SP.score("bird", H.map(function (P) { return { px: P }; }));
      var a = palm(H[0]), b = palm(H[1]), apart = Math.abs(a.x - b.x) / cur.size, out = a.x < b.x ? H[1][12].x - H[0][12].x : H[0][12].x - H[1][12].x;
      if (!joined(cur, { x: a.x / cur.w, y: a.y / cur.h }, { x: b.x / cur.w, y: b.y / cur.h })) return { ok: false, hint: "Bring your hands together and hook your thumbs. They make the head." };
      if (apart < 0.25 || out < 0) return { ok: false, hint: "Open your wings: point your fingers out to the sides." };
      return { ok: r.score >= 0.5, hint: r.hint };
    }
    // One hand: how straight each finger is comes from the hand finder (it also guesses depth), so match it up.
    var best = { score: -1 };
    H.forEach(function (P, k) {
      var raw = null, d0 = cur.size; hands.forEach(function (h) { var d = Math.hypot(h.pts[0].x * cur.w - P[0].x, h.pts[0].y * cur.h - P[0].y); if (d < d0) { d0 = d; raw = h; } });
      if (!raw) return;
      var r = pick === "goat" ? goatScore(P, raw, cur.size) : SP.score(pick, [{ px: P, index: raw.index, middle: raw.middle, ring: raw.ring, pinky: raw.pinky }]);
      var dx = P[12].x - P[0].x, dy = P[12].y - P[0].y;
      if (pick === "dog") {
        if (Math.abs(dx) < Math.abs(dy) * 1.1) r = { score: r.score * 0.45, hint: "Turn your hand so your fingers point sideways." };
        else if (P[4].y > P[17].y) r = { score: r.score * 0.45, hint: "Turn your hand over so your thumb is on top." };
        else if (Math.max(Math.hypot(P[8].x - P[12].x, P[8].y - P[12].y), Math.hypot(P[12].x - P[16].x, P[12].y - P[16].y)) > cur.size * 0.42) r = { score: r.score * 0.45, hint: "Squeeze your top three fingers together. They make the nose." };
      } else if (pick === "bunny" && -dy < Math.abs(dx)) r = { score: r.score * 0.45, hint: "Point your two fingers up." };
      if (r.score > best.score) best = { score: r.score, hint: r.hint, k: k };
    });
    if (best.score < 0) return { ok: false, hint: "" };
    chosen = best.k;
    return { ok: best.score >= (hold > 0 ? 0.5 : 0.55), hint: best.hint };
  }
  function match(now) {
    var dt = Math.min(0.4, (now - lastMatch) / 1000); lastMatch = now;
    var c = check(), need = Number(settings.hold), moving = false, mid = middle(cur);
    if (still && cur.size) moving = Math.hypot(mid.x - still.x, mid.y - still.y) / cur.size / Math.max(dt, 0.02) > 1.1;
    still = cur.found ? mid : null;
    if (c.ok) notIt = 0; else { notIt += dt; if (notIt > 0.7) armed = true; }
    if (c.ok && armed && need) hold += moving ? -dt * 0.5 : dt; else hold -= dt * (c.ok ? 0 : 1.2);
    hold = clamp(hold, 0, need || 0);
    var pc = need ? hold / need : 0;
    $("meter-fill").style.width = Math.round(pc * 100) + "%";
    $("meter").setAttribute("aria-valuenow", Math.round(pc * 100));
    $("meter").classList.toggle("holding", pc > 0);
    $("meter-text").textContent = pc > 0 ? (moving ? "Hold still" : "Hold it") : "";

    // One tip at a time, and not flickering.
    var none = !cur.found, late = now - camSince > 4000;
    var key = !armed ? "again" : c.ok ? "ok" : none ? (late ? "none" : "start") : c.hint || "start";
    if (key !== tipKey && now - tipAt > (key === "ok" ? 150 : 1500)) {
      tipKey = key; tipAt = now;
      var t = key === "again" ? [me().gone, "Make a new one, or pick another puppet."] : key === "ok" ? [me().ready, ""]
        : key === "none" ? ["I can't see your hands", "Hold them up in front of the camera, about an arm's length away."] : key === "start" ? [me().title, me().tip] : [me().title, c.hint];
      words(t[0], t[1]); announce(t[0] + " " + t[1]);
    }
    if (need && hold >= need) wake(cur, chosen);
  }

  /* ---------- Coming to life ---------- */
  var alive = null, strip = document.createElement("canvas"), sg = strip.getContext("2d");
  var UNIT = 60, SIDE = 400; // a moving hand is drawn with a palm of 60 dots, on a square of 400

  function wake(o, which) {
    if (alive || !o || !o.found) return false;
    var bird = pick === "bird" && o.hands.length === 2, v = view(o), s = o.size;
    var id = bird ? "bird" : pick === "bird" ? "" : pick; if (!id) return false;
    alive = { id: id, t: 0, last: 0, phase: 0, T: PUPPETS[id].T, done: [] };
    if (bird) wakeBird(o, v, s); else wakeHand(o.hands[which] || o.hands[0], v);
    alive.dir = id === "dog" || id === "goat" ? alive.face : alive.x > W / 2 ? -1 : 1;
    hold = 0; armed = false; notIt = 0; tipKey = "";
    $("meter").hidden = true; $("btn-start-cam").hidden = true;
    words("Shhh. It's waking up...", ""); say("Shhh. Your shadow is waking up.");
    return true;
  }
  function endAlive() {
    alive = null; camSince = performance.now(); fadeIn = 0; still = null; cur = null; hs.reset(); tipKey = "";
    if (guide) guide.a = 0;
    $("meter-fill").style.width = "0"; $("meter-text").textContent = ""; showCam();
  }
  function stepAlive(dt) {
    var a = alive, sp = Number(settings.speed) || 1; a.last = a.t; a.dt = dt * sp; a.t += a.dt;
    PUPPETS[a.id].at.forEach(function (e, i) {
      if (a.t < e[0] || a.done[i]) return;
      a.done[i] = 1; if (e[1]) SFX[e[1]](); if (e[2]) words(e[2], "");
    });
    if (a.last < a.T.go && a.t >= a.T.go) say(PUPPETS[a.id].bye);
    if (a.t > a.T.gone) { var p = PUPPETS[a.id]; endAlive(); words(p.gone, "Make a new one, or pick another puppet."); announce(p.gone + " Make a new one, or pick another puppet."); tipAt = performance.now() + 2500; }
  }
  // Two slow breaths, for every puppet.
  function breathing(a) { return smooth(a.T.breath, a.T.breath + 0.8, a.t) * (1 - smooth(a.T.stretch, a.T.stretch + 1, a.t)) * (0.5 - 0.5 * Math.cos((a.t - a.T.breath) * Math.PI)); }
  // Leaning to look: one way, the other way, back to the middle.
  function gaze(a) {
    var x = 0, L = a.T.look;
    [[L, -1], [L + 1.4, 1], [L + 2.7, 0]].forEach(function (k) { x += (k[1] - x) * smooth(k[0], k[0] + 0.7, a.t); });
    return x;
  }

  /* ----- Dog and bunny: move the points, then draw the hand again ----- */
  function wakeHand(P, v) {
    var s = Math.max(Math.hypot(P[0].x - P[9].x, P[0].y - P[9].y), Math.hypot(P[5].x - P[17].x, P[5].y - P[17].y) * 1.25), c = { x: (P[0].x + P[9].x) / 2, y: (P[0].y + P[9].y) / 2 };
    alive.P = P.map(function (q) { return { x: (q.x - c.x) / s * UNIT, y: (q.y - c.y) / s * UNIT }; });
    alive.x = v.x + c.x * v.k; alive.y = v.y + c.y * v.k; alive.k = v.k * s / UNIT; alive.s = s * v.k; // on the wall: place, scale, palm length
    alive.face = P[12].x >= P[0].x ? 1 : -1;
    // Which way opens the jaw: the dog's little finger goes away from the ring finger, the goat's thumb from the middle finger.
    alive.jaw = Math.sign(cross(P[17], P[20], P[17], P[16])) > 0 ? -1 : 1;
    if (alive.id === "goat") { alive.face = P[12].x >= P[5].x ? 1 : -1; alive.jaw = Math.sign(cross(P[2], P[4], P[2], P[11])) > 0 ? -1 : 1; }
  }
  function cross(a, b, c, d) { return (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x); }
  function turn(P, about, ids, ang) {
    var c = Math.cos(ang), n = Math.sin(ang), o = { x: P[about].x, y: P[about].y };
    ids.forEach(function (i) { var x = P[i].x - o.x, y = P[i].y - o.y; P[i] = { x: o.x + x * c - y * n, y: o.y + x * n + y * c }; });
  }
  function bend(P, j, ang) { turn(P, j, [j + 1, j + 2, j + 3], ang * 0.35); turn(P, j + 1, [j + 2, j + 3], ang * 0.4); turn(P, j + 2, [j + 3], ang * 0.25); }
  function drawHand(g) {
    var a = alive, t = a.t, T = a.T, P = a.P.map(function (q) { return { x: q.x, y: q.y }; }), br = breathing(a), g1 = gaze(a), soft = calm ? 0.4 : 1;
    var x = a.x, y = a.y - br * a.s * 0.03, lean = 0, sx = 1 + br * 0.02, sy = 1 + br * 0.045, alpha = 1, off = a.s * 3.2;
    var f = clamp((t - T.go) / (T.gone - T.go - 0.2), 0, 1), end = a.dir > 0 ? W + off : -off;
    if (a.id === "dog") {
      // Ear: two quick flicks, and one now and then.
      var ear = bump(t, T.ruffle, 0.28) + bump(t, T.ruffle + 0.4, 0.28) + bump(t, T.look + 2.2, 0.3) + bump(t, 10.9, 0.3);
      // Sniffing: nose up a little, in small quick pushes. Then a yawn, two barks, and panting as it trots.
      var sniff = bump(t, T.look, 0.7) + bump(t, T.look + 1.4, 0.7), yawn = smooth(9, 9.7, t) * (1 - smooth(10.2, 10.6, t)), bark = bump(t, 11.15, 0.32) + bump(t, 11.9, 0.32);
      var trot = smooth(T.go, T.go + 0.6, t), ph = (t - T.go) * Math.PI * 2 * 1.7;
      var open = yawn * 0.3 + bark * 0.34 + trot * (0.1 + 0.07 * Math.sin(ph * 2)) - 0.05 * br;
      turn(P, 17, [18, 19, 20], a.jaw * open); turn(P, 13, [14, 15, 16], a.jaw * open * 0.03);
      turn(P, 2, [3, 4], -a.face * (ear * 0.3 + trot * 0.12 * Math.sin(ph) + bark * 0.12));
      lean = -a.face * (sniff * 0.1 + yawn * 0.2 + bark * 0.13) + a.face * 0.04 * g1 * (1 - trot);
      x += a.face * a.s * (sniff * 0.06 * (1 + Math.sin(t * 22)) + bark * 0.12); y -= a.s * bark * 0.1;
      if (t > T.go) {
        var e = f * f * (1.5 - 0.5 * f); x += (end - a.x) * e;
        y -= Math.abs(Math.sin(ph / 2 * 2)) * a.s * 0.13 * trot * soft; lean += Math.sin(ph) * 0.045 * trot * soft;
        beat(a, ph / Math.PI, SFX.step);
      }
    } else if (a.id === "goat") {
      // Horns: the little one flicks twice, then the big one. Chewing goes round and round. Then a long "maaa", and skipping off.
      var small = bump(t, T.ruffle, 0.3) + bump(t, T.ruffle + 0.45, 0.3) + bump(t, T.look + 2.4, 0.3), tall = bump(t, T.ruffle + 1, 0.5);
      var chew = smooth(T.stretch, T.stretch + 0.2, t) * (1 - smooth(T.stretch + 2.1, T.stretch + 2.3, t)), maa = smooth(11.55, 11.75, t) * (1 - smooth(12.35, 12.65, t));
      var skip = smooth(T.go, T.go + 0.5, t), step = Math.max(0, t - T.go) * 1.5, up = Math.abs(Math.sin(step * Math.PI)), round = (t - T.stretch) * Math.PI * 2 / 0.55;
      var wide = chew * 0.09 * (1 - Math.cos(round)) + maa * (0.3 + 0.03 * Math.sin(t * 56)) + skip * 0.06 * up;
      turn(P, 2, [3, 4], a.jaw * wide); turn(P, 9, [10, 11, 12], -a.jaw * wide * 0.12); turn(P, 13, [14, 15, 16], -a.jaw * wide * 0.12);
      bend(P, 17, -a.face * (small * 0.45 + skip * 0.12 * Math.cos(step * Math.PI * 2) * soft)); bend(P, 5, -a.face * (tall * 0.3 + skip * 0.08 * Math.cos(step * Math.PI * 2) * soft));
      lean = -a.face * maa * 0.16 + a.face * (g1 * 0.09 + chew * 0.02 * Math.sin(round)) * (1 - skip) - a.face * skip * 0.12 * Math.cos(step * Math.PI * 2) * soft;
      y -= maa * a.s * 0.05;
      if (t > T.go) { x += (end - a.x) * f * f * (1.5 - 0.5 * f); y -= up * a.s * 0.36 * skip * soft; beat(a, step + 0.9, SFX.hop); beatB(a, step, SFX.land); }
    } else {
      // Ears: one flops and comes back, then the other; they lag behind when it hops.
      var one = smooth(T.ruffle, T.ruffle + 0.35, t) * (1 - smooth(T.ruffle + 0.8, T.ruffle + 1.05, t)), two = smooth(T.ruffle + 1.3, T.ruffle + 1.65, t) * (1 - smooth(T.ruffle + 2.1, T.ruffle + 2.35, t));
      var away = P[8].x < P[12].x ? -1 : 1, wig = smooth(T.stretch, T.stretch + 0.2, t) * (1 - smooth(T.stretch + 1.1, T.stretch + 1.3, t));
      var hop = 0, lag = 0, squash = 0;
      if (t > T.go) {
        var n = 6, q = f * n, u = q % 1, i = Math.floor(q); // each hop: crouch, up and over, land
        var air0 = clamp((u - 0.22) / 0.62, 0, 1); hop = 4 * air0 * (1 - air0); squash = bump(u, 0, 0.22) + bump(u, 0.84, 0.16);
        lag = air0 > 0 && air0 < 1 ? Math.cos(air0 * Math.PI) : 0;
        x += (end - a.x) * Math.min(1, (i + smooth(0, 1, air0)) / n); y -= hop * a.s * 0.55 * soft;
        beat(a, Math.floor(q + 0.78), SFX.hop); beatB(a, Math.floor(q + 0.16), SFX.land);
        lean = a.dir * (0.1 * lag * -1) * soft;
      }
      bend(P, 5, away * one * 1.25 - a.dir * lag * 0.5 * soft + wig * 0.05 * Math.sin(t * 34));
      bend(P, 9, -away * two * 1.25 - a.dir * lag * 0.6 * soft - wig * 0.05 * Math.sin(t * 34));
      lean += g1 * 0.13 * (1 - smooth(T.stretch, T.stretch + 0.5, t)) + wig * 0.03 * Math.sin(t * 28) * soft;
      sy *= 1 - squash * 0.09; sx *= 1 + squash * 0.05; y += squash * a.s * 0.06;
    }
    if (calm) alpha = 1 - smooth(0.6, 1, f);
    // The arm fades to a short neck during the first breaths.
    var short = smooth(T.breath + 0.4, T.ruffle, t), mid = SIDE / 2;
    var o = painter.paint([P.map(function (p) { return { x: p.x + mid, y: p.y + mid }; })], UNIT, SIDE, SIDE);
    paintMask(o, sg, 0.15 - 0.13 * short, 1.1 - 0.7 * short);
    g.save(); g.translate(x, y); g.rotate(lean); g.scale(a.k * sx, a.k * sy);
    shadow(g, function (dx, dy) { g.drawImage(strip, -mid + dx / a.k, -mid + dy / a.k, SIDE, SIDE); }, alpha);
    g.restore();
  }
  function beat(a, n, fn) { n = Math.floor(n); if (a.b1 === undefined) a.b1 = n; if (n > a.b1) { a.b1 = n; fn(); } }
  function beatB(a, n, fn) { if (a.b2 === undefined) a.b2 = n; if (n > a.b2) { a.b2 = n; fn(); } }

  /* ----- Bird: thin upright strips. The further a strip is from the body, the more it swings ----- */
  function copy(c) { var n = document.createElement("canvas"); n.width = c.width; n.height = c.height; n.getContext("2d").drawImage(c, 0, 0); return n; }
  function wakeBird(o, v, s) {
    var P = o.hands.slice(); if (P[0][9].x > P[1][9].x) P.reverse();
    // Level the wings: from the middle of one hand to the other.
    var tilt = clamp(Math.atan2(P[1][9].y - P[0][9].y, P[1][9].x - P[0][9].x), -0.7, 0.7);
    var cx = (P[0][0].x + P[1][0].x + P[0][4].x + P[1][4].x) / 4, cy = (P[0][9].y + P[1][9].y) / 2, far = 0;
    P.forEach(function (Q) { Q.forEach(function (q) { far = Math.max(far, Math.hypot(q.x - cx, q.y - cy)); }); });
    // Two pictures of the held shadow, one with the arms cut shorter, so the arms can fade away slowly.
    paintMask(o, livex, 0.15, 1.1); var full = copy(live), bare = document.createElement("canvas"); paintMask(o, bare.getContext("2d"), 0.02, 0.4);
    var R = Math.ceil(far + s * 1.3) * UP;
    function level(from) { var c = document.createElement("canvas"); c.width = c.height = R * 2; var g = c.getContext("2d"); g.translate(R, R); g.rotate(-tilt); g.drawImage(from, -cx * UP, -cy * UP); return c; }
    var a = alive; a.src = level(full); a.bare = level(bare); a.R = a.reach = R; a.k = v.k / UP; a.tilt = tilt; a.x = v.x + cx * v.k; a.y = v.y + cy * v.k; a.s = s * UP;
  }
  function drawBird(g) {
    var a = alive, t = a.t, T = a.T, br = breathing(a), g1 = gaze(a), big = 0, pace = 0, soft = calm ? 0.45 : 1;
    // Wing beats: slow stretches, then steady flapping, quickest as it takes off.
    if (t > T.stretch) { pace = 0.62; big = 0.42 * smooth(T.stretch, T.stretch + 0.8, t); }
    if (t >= T.go) { pace = 1.45 - 0.35 * smooth(T.go + 1, T.go + 4, t); big += 0.26 * smooth(T.go, T.go + 0.8, t); }
    big *= soft; a.phase += pace * (a.dt || 0); a.dt = 0; if (pace) beat(a, a.phase + 0.25, SFX.flap);
    var x = a.x + g1 * a.s * a.k * 0.06, y = a.y - br * a.s * a.k * 0.03, k = a.k, alpha = 1, lean = (a.tilt + g1 * 0.085) * (1 - smooth(T.stretch, T.go, t));
    if (t > T.go) {
      // Up and across, round in a wide curve, and out over the other top corner.
      var f = clamp((t - T.go) / (T.gone - T.go - 0.3), 0, 1), e = f * f * (1.7 - 0.7 * f), d = a.dir, w = Math.max(a.reach * a.k * 0.5, 40);
      var X = [a.x, a.x + d * W * 0.5, a.x + d * W * 0.3, W / 2 - d * (W / 2 + w * 1.6)], Y = [a.y, a.y - H * 0.05, -H * 0.02, H * 0.02];
      var bz = function (q, u) { var n = 1 - u; return n * n * n * q[0] + 3 * n * n * u * q[1] + 3 * n * u * u * q[2] + u * u * u * q[3]; };
      x = bz(X, e); y = bz(Y, e) - Math.sin(a.phase * Math.PI * 2 - 0.9) * a.s * a.k * 0.13 * soft * (1 - e * 0.5); // each beat lifts it
      lean = clamp((bz(X, Math.min(1, e + 0.02)) - bz(X, Math.max(0, e - 0.02))) / W * 3.2, -0.3, 0.3) * smooth(0, 0.15, f);
      k *= 1 - 0.55 * e; if (calm) alpha = 1 - smooth(0.55, 1, f);
    }
    var L = Math.ceil(a.reach * 2.5), mid = L / 2, reach = a.reach, body = a.s * 0.22, step = 2, ph = a.phase * Math.PI * 2, armGone = smooth(T.breath + 0.4, T.ruffle, t);
    if (strip.width !== L || strip.height !== L) { strip.width = strip.height = L; }
    // The ruffle: a small quick shiver that runs out to the fingertips.
    var shiver = (bump(t, T.ruffle, 0.9) + bump(t, T.look + 3, 0.6) * 0.7) * soft;
    sg.setTransform(1, 0, 0, 1, 0, 0); sg.clearRect(0, 0, L, L);
    function wings(src, al) {
      sg.globalAlpha = al;
      if (big < 0.002 && shiver < 0.002) { sg.drawImage(src, a.R - reach, a.R - reach, reach * 2, reach * 2, mid - reach, mid - reach, reach * 2, reach * 2); return; }
      sg.drawImage(src, a.R - body, a.R - reach, body * 2, reach * 2, mid - body, mid - reach, body * 2, reach * 2);
      [-1, 1].forEach(function (side) {
        var px = body, py = 0;
        for (var u = body; u < reach; u += step) {
          var out = (u - body) / a.s, th = big * smooth(0, 0.8, out) * Math.sin(ph - out * 0.55) * (1 + out * 0.12) + shiver * 0.16 * smooth(0.1, 1.2, out) * Math.sin(t * 30 - out * 3);
          var dx = Math.cos(th) * step, from = a.R + side * u - (side < 0 ? step : 0), to = mid + side * px - (side < 0 ? dx : 0);
          sg.drawImage(src, from, a.R - reach, step, reach * 2, to - 0.5, mid - reach + py, dx + 1, reach * 2);
          px += dx; py -= Math.sin(th) * step * 0.95;
        }
      });
    }
    wings(a.bare, 1); if (armGone < 1) wings(a.src, 1 - armGone); sg.globalAlpha = 1;
    g.save(); g.translate(x, y); g.rotate(lean); g.scale(k * (1 + br * 0.022), k * (1 + br * 0.05));
    shadow(g, function (dx, dy) { g.drawImage(strip, -mid + dx / k, -mid + dy / k); }, alpha);
    g.restore();
  }

  // A dark middle with a softer edge, like a lamp's shadow.
  function shadow(g, draw, alpha) {
    var e = Math.max(1.2, Math.min(W, H) * 0.0035);
    g.globalAlpha = 0.16 * alpha; [[-e, 0], [e, 0], [0, -e], [0, e]].forEach(function (q) { draw(q[0], q[1]); });
    g.globalAlpha = 0.86 * alpha; draw(0, 0); g.globalAlpha = 1;
  }

  /* ---------- Every frame ---------- */
  var before = 0, fadeIn = 1, byHand = false;
  function draw(dt) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalAlpha = 1;
    ctx.drawImage(bg, 0, 0, W, H);
    var own = !!(cur && cur.found);
    if (guide) {
      guide.a = clamp(guide.a + (own || alive ? -dt * 2.5 : dt * 0.8), 0, 1);
      if (guide.a > 0) { var u = view(guide.o); ctx.globalAlpha = 0.2 * guide.a; ctx.drawImage(guide.cv, u.x, u.y, guide.o.w * u.k, guide.o.h * u.k); ctx.globalAlpha = 1; }
    }
    if (own && !alive && live.width > 1) {
      fadeIn = Math.min(1, fadeIn + dt / 1.2);
      var v = view(cur);
      shadow(ctx, function (dx, dy) { ctx.drawImage(live, v.x + dx, v.y + dy, cur.w * v.k, cur.h * v.k); }, fadeIn);
    }
    if (alive) { if (alive.id === "bird") drawBird(ctx); else drawHand(ctx); }
  }
  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, (now - before) / 1000 || 0); before = now;
    if (byHand) return;
    if (alive) stepAlive(dt);
    draw(dt);
  }

  /* ---------- Buttons, switch and keys ---------- */
  function press() {
    audio();
    if (alive) return;
    if (!camOn) { wake(guide.o, 0); return; } // no camera (or a switch user): the guide's shadow comes to life
    if (cur && cur.found && (pick !== "bird" || cur.hands.length === 2)) { check(); wake(cur, chosen); return; }
    words("I can't see a shadow yet", me().hands === 2 ? "Hold both hands up in front of the camera first." : "Hold your hand up in front of the camera first.");
    announce($("prompt-title").textContent + ". " + $("prompt-tip").textContent); tipKey = ""; tipAt = performance.now();
  }
  $("btn-life").addEventListener("click", function (e) { press(); if (e.detail > 0) this.blur(); });
  wrap.addEventListener("click", function () { press(); });
  document.addEventListener("keydown", function (e) {
    if (!$("panel-settings").hidden || !$("panel-fullscreen").hidden) { if (e.key === "Escape") closePanels(); return; }
    if (e.key === "Escape" && pseudoFs) { toggleFullscreen(); return; }
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") { choose(ORDER[(ORDER.indexOf(pick) + (e.key === "ArrowRight" ? 1 : ORDER.length - 1)) % ORDER.length], true); return; }
    if (/^(BUTTON|A|SELECT|INPUT)$/.test((e.target && e.target.tagName) || "")) return;
    if (e.key === " " || e.key === "Enter") { e.preventDefault(); if (!e.repeat) press(); }
  });

  /* ---------- Settings panel ---------- */
  var lastFocus = null;
  function showPanel(id, from) { lastFocus = from || document.activeElement; $(id).hidden = false; var h = $(id).querySelector("h2"); if (h) h.focus(); }
  function closePanels() { ["panel-settings", "panel-fullscreen"].forEach(function (id) { $(id).hidden = true; }); if (lastFocus && lastFocus.focus) lastFocus.focus(); }
  document.querySelectorAll("[data-close]").forEach(function (b) { b.addEventListener("click", closePanels); });
  document.querySelectorAll(".overlay").forEach(function (o) { o.addEventListener("click", function (e) { if (e.target === o) closePanels(); }); });
  $("btn-settings").addEventListener("click", function () { chooser.refresh(video.srcObject || undefined); showPanel("panel-settings", this); });
  function sel(id, key, after) { var el = $(id); el.value = String(settings[key]); el.addEventListener("change", function () { setSetting(key, el.value); if (after) after(); }); }
  function chk(id, key, after) { var el = $(id); el.checked = !!settings[key]; el.addEventListener("change", function () { setSetting(key, el.checked); if (after) after(); }); }
  sel("set-hold", "hold", function () { hold = 0; }); sel("set-speed", "speed");
  sel("set-turn", "turn", function () { hs.reset(); window.TuneHands.retune(); });
  chk("set-sounds", "sounds"); chk("set-talk", "talk", function () { if (!settings.talk && synth) synth.cancel(); });

  /* ---------- Full screen (as in Shadow Puppets) ---------- */
  function isStandalone() { return window.navigator.standalone === true || (window.matchMedia && (matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: fullscreen)").matches)); }
  function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function fsSupported() { return !!((root.requestFullscreen || root.webkitRequestFullscreen) && (document.fullscreenEnabled || document.webkitFullscreenEnabled)); }
  var pseudoFs = false;
  function fallbackFullscreen() {
    pseudoFs = true; updateFs();
    if (!settings.fsTipSeen && !isStandalone()) { setSetting("fsTipSeen", true); showPanel("panel-fullscreen", $("btn-exit-fs")); }
  }
  function updateFs() {
    var on = !!fsElement() || pseudoFs, was = root.classList.contains("is-fullscreen");
    root.classList.toggle("is-fullscreen", on); $("btn-exit-fs").hidden = !on;
    $("fullscreen-label").textContent = on ? "Exit full screen" : "Full screen";
    if (on && !was) { announce("Full screen. Space, Enter or a tap brings the shadow to life. To leave, use the Exit full screen button in the top corner."); if (document.activeElement) document.activeElement.blur(); }
    else if (!on && was) $("btn-fullscreen").focus();
    setTimeout(fit, 60);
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
  $("btn-exit-fs").addEventListener("click", function (e) { e.stopPropagation(); toggleFullscreen(); });

  /* ---------- Start ---------- */
  fit(); choose(pick, false); showCam();
  if (window.ResizeObserver) new ResizeObserver(function () { fit(); draw(0); }).observe(wrap);
  if (isStandalone()) { pseudoFs = true; updateFs(); }
  requestAnimationFrame(frame);

  // For testing: step the magic by hand and look at the state.
  window.__real = {
    state: function () { return { puppet: pick, camOn: camOn, hands: hands.length, kept: cur && cur.hands.length, hold: hold, tip: tipKey, armed: armed, alive: alive && alive.t, lookMs: lookMs }; },
    byHand: function (on) { byHand = on; }, step: function (dt, quiet) { if (alive) stepAlive(dt); if (!quiet) draw(dt); }, press: press, choose: choose, puppets: PUPPETS
  };
})();
