/* Real Shadow Bird (test page): the real shadow of the child's own hands (js/cutout.js finds the outline,
   or draws a hand around the tracked points) on a plain white wall. Hold a two-handed bird still and that same shadow slowly wakes up:
   it breathes, ruffles its feathers, leans one way and the other, stretches its wings, then flies away.
   (No eye and no drawn-on face: SG found it creepy. The movement alone shows that it is alive.)
   Nothing is a drawn bird: the shadow that flies is the picture of the shadow as it was held.
   Test hook: window.__real */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); }, root = document.documentElement, SP = window.ShadowPuppets;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function smooth(a, b, v) { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); }

  /* ---------- Settings (this device) ---------- */
  var KEY = "ag-shadow-real", settings = { hands: "camera", hold: "2", speed: "1", sounds: true, talk: true, turn: "0", fsTipSeen: false };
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
  function tone(f0, f1, dur, vol, delay) {
    if (!settings.sounds || !audio()) return;
    var t = ac.currentTime + (delay || 0), o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
  }
  function air(dur, vol, freq, attack) { // breath and wings
    if (!settings.sounds || !audio()) return;
    var t = ac.currentTime, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; f.type = "bandpass"; f.frequency.value = freq; f.Q.value = 0.7;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur + 0.05);
  }
  var SFX = {
    breath: function () { air(1.7, 0.09, 520, 0.8); },
    ruffle: function () { air(0.5, 0.05, 1900, 0.12); },
    chirp: function () { tone(2500, 3500, 0.09, 0.09); tone(3100, 2700, 0.12, 0.07, 0.13); },
    tweet: function () { tone(2600, 3900, 0.08, 0.1); tone(3200, 4300, 0.07, 0.09, 0.12); tone(2800, 3600, 0.1, 0.09, 0.24); },
    flap: function () { air(0.3, 0.16, 700, 0.06); }
  };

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
  }
  window.addEventListener("resize", function () { clearTimeout(fit.t); fit.t = setTimeout(fit, 80); });

  /* ---------- From the mask to a shadow ---------- */
  var cut = window.Cutout.create(), cur = null;      // cur: the last look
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
      if (v > 0 && !o.wall && o.arm[i] < 9 && o.arm[i] > armFrom) v *= 1 - smooth(armFrom, armTo, o.arm[i]);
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

  /* ---------- The camera ---------- */
  var video = $("cam"), camOn = false, camSince = 0, hands = [], seenTwo = 0, lastHands = null, lookMs = 0, counting = 0;
  function camStatus(t) { $("cam-status").textContent = t || ""; }
  function showCam() {
    $("btn-cam").setAttribute("aria-pressed", camOn ? "true" : "false");
    $("cam-label").textContent = camOn ? "Camera off" : "Camera on";
    $("btn-start-cam").hidden = camOn; $("meter").hidden = !camOn;
    if (!camOn) words("Make a bird with two hands", TIP);
  }
  var TIP = "Hook your thumbs together for the head. Spread your fingers for wings. Then hold still.";
  var chooser = window.CameraChoice.attach({ select: $("set-camera"), onChange: function () { forgetWall(); if (camOn) camStart(); } });
  function camStart() {
    audio(); camOn = true; camSince = performance.now(); cur = null; cut.reset(); showCam();
    var started = window.TuneHands.start({
      video: video, numHands: 2, cameraId: window.CameraChoice.saved(), onHands: onHands,
      // Copy the picture before the hand finder looks at it, so the hands and the outline match.
      onPicture: function (v) { if (watching() && (byCamera() || checking || counting)) cut.take(v, settings.turn === "180"); },
      onStatus: function (text, kind) { camStatus(kind === "ready" || kind === "recovered" ? "" : text.replace("Draw in the air", "Camera on")); },
      turnFor: function () { return { turn: Number(settings.turn) || 0, auto: false }; }
    });
    if (byCamera()) window.SkinFinder.load().catch(function () { /* fine without it */ });
    started.then(function () { camSince = performance.now(); chooser.refresh(video.srcObject); say("Make a bird with two hands. " + TIP); })
      .catch(function (err) { if (err && err.message === "stopped") return; camOn = false; showCam(); });
  }
  function camStop() {
    window.TuneHands.stop(); stopCount(); camOn = false; hands = []; cur = null; hold = 0; forgetWall(); camStatus(""); showCam();
  }
  $("btn-start-cam").addEventListener("click", function (e) { e.stopPropagation(); camStart(); });
  $("btn-cam").addEventListener("click", function (e) { if (camOn) camStop(); else camStart(); if (e.detail > 0) this.blur(); });
  document.addEventListener("visibilitychange", function () { if (document.hidden && camOn) camStop(); });
  window.addEventListener("pagehide", function () { if (camOn) camStop(); });

  // While the shadow is away from the hands there is nothing to look at.
  function byCamera() { return settings.hands !== "drawn"; }
  function watching() { return !alive || alive.t <= 0.3 || checking; }
  // Every new camera picture.
  function onHands(list) {
    if (!watching()) return;
    var t0 = performance.now();
    hands = list;
    if (list.length === 2) { seenTwo = t0; lastHands = list; }
    var o;
    if (byCamera() || counting) {
      // The skin finder answers a little later, about the picture it was given.
      var box = !counting && !cut.hasEmpty() && window.SkinFinder.ready() ? cut.skinBox(list) : null;
      if (box) window.SkinFinder.ask(cut.picture(), box, function (p, side) { if (camOn && byCamera()) { cut.setSkin(p, side, box, list); skinFrom = t0; } });
      o = cut.look(null, false, list, t0);
    } else o = cut.drawn(list, t0, { w: video.videoWidth, h: video.videoHeight });
    if (!o) return;
    cur = o;
    if (!alive || checking) paintMask(cur, livex, 0.15, 1.1);
    lookMs = lookMs * 0.9 + (performance.now() - t0) * 0.1;
    if (!alive) match(t0);
  }

  /* ---------- Is it a bird, held still? ---------- */
  var skinFrom = 0, holdFrom = 0, fullAt = 0; // when the skin finder's picture was taken, when the hold began, when it was full
  var hold = 0, lastMatch = 0, still = null, armed = true, notBird = 0, wasBird = 0, matchArea = 0, tipKey = "", tipAt = 0;
  // The shadow in numbers: its middle, box, and how much of it is one piece (the hands touch).
  function shapeOf(o) {
    var w = o.w, h = o.h, m = o.mask, x, y, sx = 0, sy = 0, c = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
    for (y = 0; y < h; y += 2) for (x = 0; x < w; x += 2) {
      var i = y * w + x; if (m[i] < 0.5 || (!o.wall && o.arm[i] < 9 && o.arm[i] > 0.3)) continue;
      c++; sx += x; sy += y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    return { area: c * 4, x: c ? sx / c : w / 2, y: c ? sy / c : h / 2, x0: x0, x1: x1, y0: y0, y1: y1 };
  }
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
  function birdNow(now, shape) {
    if (!cur || !cur.found) return { bird: false };
    if (hands.length === 2) {
      var r = SP.score("bird", hands.map(function (h) { return { px: h.pts.map(function (p) { return { x: p.x * cur.w, y: p.y * cur.h }; }), index: h.index, middle: h.middle, ring: h.ring, pinky: h.pinky }; }));
      var a = palm(hands[0].pts), b = palm(hands[1].pts), apart = Math.abs(a.x - b.x) * cur.w / cur.size;
      var tips = [hands[0], hands[1]].map(function (h) { return h.pts[12].x; }), out = a.x < b.x ? tips[1] - tips[0] : tips[0] - tips[1];
      var j = joined(cur, a, b);
      if (r.score >= 0.5 && j && apart > 0.25 && out > 0) return { bird: true };
      return { bird: false, two: true, joined: j };
    }
    // Hands that hide each other: the hand finder loses one. Still a bird if the shadow has not changed.
    if (now - seenTwo < 4000 && wasBird && now - wasBird < 4000 && matchArea && shape.area > matchArea * 0.85 && shape.area < matchArea * 1.25) return { bird: true, guess: true };
    // Only one hand was ever found, but the shadow has a wing on each side of its thumb.
    if (hands.length === 1) {
      var th = hands[0].pts[4].x * cur.w, big = cur.size * 0.8;
      if (th - shape.x0 > big && shape.x1 - th > big && shape.area > cur.size * cur.size * 2.2) return { bird: true, guess: true };
    }
    return { bird: false, one: hands.length === 1 };
  }
  function match(now) {
    var dt = Math.min(0.4, (now - lastMatch) / 1000); lastMatch = now;
    if (counting || checking) {
      hold = 0; $("meter-fill").style.width = "0"; $("meter-text").textContent = "";
      if (checking && !counting) words("Pink is what makes the shadow", cur.dark && !cur.wall ? "It's dark in here. A light in front of your hands will help." : cur.mix > 0.35 && !cur.wall ? "Your hands and the wall look alike. Try a plain wall in another colour." : byCamera() ? "Not a good fit? Try the Drawn hands button." : "These hands are drawn around where the camera finds your fingers.");
      return;
    }
    var s = shapeOf(cur), b = birdNow(now, s), need = Number(settings.hold), moving = false;
    if (still && cur.size) { var v = Math.hypot(s.x - still.x, s.y - still.y) / cur.size / Math.max(dt, 0.02); moving = v > 1.1; }
    still = s;
    if (b.bird) { if (!b.guess) { wasBird = now; matchArea = s.area; } notBird = 0; } else { notBird += dt; if (notBird > 0.7) armed = true; }
    if (b.bird && armed && need) hold += moving ? -dt * 0.5 : dt; else hold -= dt * (b.bird ? 0 : 1.2);
    hold = clamp(hold, 0, need || 0);
    var pc = need ? hold / need : 0;
    $("meter-fill").style.width = Math.round(pc * 100) + "%";
    $("meter").setAttribute("aria-valuenow", Math.round(pc * 100));
    $("meter").classList.toggle("holding", pc > 0);
    $("meter-text").textContent = pc > 0 ? (moving ? "Hold still" : "Hold it") : "";

    // One tip at a time, and not flickering.
    var key = !armed ? "again" : b.bird ? "hold" : !hands.length && !cur.found ? (now - camSince > 3000 ? "none" : "start")
      : cur.dark && !cur.wall ? "dark" : cur.mix > 0.35 && !cur.wall && !window.SkinFinder.ready() ? "alike" : b.two ? (b.joined ? "wings" : "join") : b.one || hands.length === 1 ? "two" : "start";
    if (key !== tipKey && now - tipAt > (key === "hold" ? 150 : 1200)) {
      tipKey = key; tipAt = now;
      var T = {
        start: ["Make a bird with two hands", TIP],
        none: ["I can't see your hands", "Hold them up in front of the camera, about an arm's length away."],
        two: ["Use both hands", "Hook your thumbs together, and spread your fingers like wings."],
        join: ["Bring your hands together", "Hook your thumbs. They make the bird's head."],
        wings: ["Open your wings", "Spread your fingers out to the sides, palms towards you."],
        dark: ["It's dark in here", "Turn on a light in front of your hands, not behind you."],
        alike: ["Your hands are hard to see here", "Try a plain wall in another colour behind your hands, or use the Drawn hands button."],
        hold: ["A bird! Hold still...", ""],
        again: ["It flew away!", "Take your hands apart, then make a new bird."]
      }[key];
      words(T[0], T[1]); announce(T[0] + " " + T[1]);
    }
    if (!hold) holdFrom = now;
    if (!need || hold < need) { fullAt = 0; return; }
    // Keep the best outline: wait a moment for the skin finder to have seen these held hands.
    if (!fullAt) fullAt = now;
    if (byCamera() && !cut.hasEmpty() && window.SkinFinder.waiting() && skinFrom <= holdFrom && now - fullAt < 1800) return;
    wake();
  }

  /* ---------- Coming to life ----------
     The held shadow is kept as a picture, turned so its wings are level, and moved in thin upright strips:
     the further a strip is from the body, the more it swings, so the child's own fingers flap. */
  var alive = null, strip = document.createElement("canvas"), sg = strip.getContext("2d");
  var T = { breath: 0.2, ruffle: 4.4, look: 6.0, stretch: 9.4, fly: 12.4, gone: 20.3 }; // seconds, at "Slow"

  function wake() {
    if (alive || !cur || !cur.found) return false;
    var o = cur, s = o.size || o.h * 0.25, shape = shapeOf(o);
    if (shape.area < s * s * 0.4) return false;
    var pair = hands.length === 2 ? hands : performance.now() - seenTwo < 4000 ? lastHands : null;
    // Level the wings: from the middle of one hand to the other.
    var cx = shape.x, cy = shape.y, tilt = 0;
    if (pair) {
      var P = pair.map(function (h) { return h.pts.map(function (p) { return { x: p.x * o.w, y: p.y * o.h }; }); });
      if (P[0][9].x > P[1][9].x) P.reverse();
      tilt = clamp(Math.atan2(P[1][9].y - P[0][9].y, P[1][9].x - P[0][9].x), -0.7, 0.7);
      cx = (P[0][0].x + P[1][0].x + P[0][4].x + P[1][4].x) / 4; cy = (P[0][9].y + P[1][9].y) / 2;
    }
    // The kept shadow, with the arm faded shorter (two pictures, so the arm can fade away slowly).
    paintMask(o, livex, 0.15, 1.1);
    var full = copy(live), cutOff = document.createElement("canvas"); paintMask(o, cutOff.getContext("2d"), 0.02, 0.4);
    var R = Math.ceil(Math.max(Math.hypot(o.w, o.h) * 0.5, s * 3)) * UP, v = view(o);
    function level(from) { // turned about the body, wings level, body in the middle
      var c = document.createElement("canvas"); c.width = c.height = R * 2; var g = c.getContext("2d");
      g.translate(R, R); g.rotate(-tilt); g.drawImage(from, -cx * UP, -cy * UP); return c;
    }
    var x = v.x + cx * v.k, y = v.y + cy * v.k, dir = x > W / 2 ? -1 : 1;
    alive = {
      t: 0, last: 0, src: level(full), bare: level(cutOff), R: R, k: v.k / UP, tilt: tilt, x: x, y: y, dir: dir, s: s * UP,
      phase: 0, said: {}
    };
    // Only the strips that have something in them.
    var reach = Math.ceil(Math.max(shape.x1 - cx, cx - shape.x0, shape.y1 - shape.y0) * UP * 1.15); alive.reach = Math.min(R, reach);
    strip.width = strip.height = Math.ceil(alive.reach * 2.5);
    hold = 0; armed = false; notBird = 0; tipKey = "";
    $("meter").hidden = true;
    words("Shhh. It's waking up...", ""); say("Shhh. Your shadow is waking up.");
    return true;
  }
  function copy(c) { var n = document.createElement("canvas"); n.width = c.width; n.height = c.height; n.getContext("2d").drawImage(c, 0, 0); return n; }

  function at(a, name, t, fn) { if (a.last < t && a.t >= t && !a.said[name]) { a.said[name] = 1; fn(); } }

  function stepAlive(dt) {
    var a = alive; a.last = a.t; a.t += dt * (Number(settings.speed) || 1);
    var t = a.t;
    at(a, "b1", T.breath + 0.2, SFX.breath); at(a, "b2", T.breath + 2.2, SFX.breath);
    at(a, "ruffle", T.ruffle, function () { SFX.ruffle(); words("Did it move?", ""); });
    at(a, "look", T.look, function () { words("It's looking around...", ""); });
    at(a, "chirp", T.look + 1.3, SFX.chirp);
    at(a, "stretch", T.stretch, function () { words("It's stretching its wings...", ""); });
    at(a, "fly", T.fly, function () { SFX.tweet(); words("Off it goes!", ""); say("Your bird is flying away!"); });
    at(a, "bye", T.fly + 4.5, SFX.tweet);
    // Wing beats: two slow stretches, then steady flapping, quicker as it takes off.
    var beat = 0, big = 0;
    if (t > T.stretch && t < T.fly) { beat = 0.62; big = 0.42 * smooth(T.stretch, T.stretch + 0.8, t); }
    if (t >= T.fly) { beat = 1.45 - 0.35 * smooth(T.fly + 1, T.fly + 4, t); big = 0.42 + 0.26 * smooth(T.fly, T.fly + 0.8, t); }
    if (calm) big *= 0.45;
    var before = Math.floor(a.phase + 0.25); a.phase += beat * dt * (Number(settings.speed) || 1);
    if (Math.floor(a.phase + 0.25) > before) SFX.flap();
    a.big = big;
    if (t > T.gone) {
      endAlive();
      words("It flew away!", "Take your hands apart, then make a new bird."); announce("It flew away! Make a new bird.");
      if (!camOn) showCam();
    }
  }

  function endAlive() {
    alive = null; camSince = performance.now(); fadeIn = 0; still = null; cut.reset(); tipKey = "";
    $("meter").hidden = !camOn; $("meter-fill").style.width = "0"; $("meter-text").textContent = "";
  }

  // How the bird is posed at time t.
  function pose(a) {
    var t = a.t, br = 0, p = { x: a.x, y: a.y, k: a.k, lean: a.tilt, a: 1 };
    var breathing = smooth(T.breath, T.breath + 0.8, t) * (1 - smooth(T.stretch, T.fly, t));
    br = breathing * (0.5 - 0.5 * Math.cos((t - T.breath) * Math.PI)); // one breath every 2 seconds
    p.sx = 1 + br * 0.022; p.sy = 1 + br * 0.05; p.y -= br * a.s * a.k * 0.03;
    // It tips its head (the whole shadow leans a little) as it looks each way, then levels out to fly.
    var g = gaze(t);
    p.x += g * a.s * a.k * 0.06 * (1 - smooth(T.stretch, T.stretch + 0.6, t));
    p.lean += g * 0.085 * (1 - smooth(T.stretch, T.stretch + 0.6, t));
    p.lean *= 1 - smooth(T.stretch, T.fly, t);
    if (t > T.fly) {
      var f = clamp((t - T.fly) / (T.gone - T.fly - 0.3), 0, 1), e = f * f * (1.7 - 0.7 * f), d = a.dir;
      // Up and across, round in a wide curve, and out over the other top corner.
      var w = Math.max(a.reach * a.k * 0.5, 40);
      var X = [a.x, a.x + d * W * 0.5, a.x + d * W * 0.3, W / 2 - d * (W / 2 + w * 1.6)], Y = [a.y, a.y - H * 0.05, -H * 0.02, H * 0.02];
      var bz = function (q, u) { var n = 1 - u; return n * n * n * q[0] + 3 * n * n * u * q[1] + 3 * n * u * u * q[2] + u * u * u * q[3]; };
      p.x = bz(X, e); p.y = bz(Y, e);
      var vx = bz(X, Math.min(1, e + 0.02)) - bz(X, Math.max(0, e - 0.02));
      p.lean = clamp(vx / W * 3.2, -0.3, 0.3) * smooth(0, 0.15, f);
      p.y -= Math.sin(a.phase * Math.PI * 2 - 0.9) * a.s * a.k * 0.13 * (calm ? 0.3 : 1) * (1 - e * 0.5); // each beat lifts it
      p.k = a.k * (1 - 0.55 * e);
      if (calm) p.a = 1 - smooth(0.55, 1, f);
    }
    return p;
  }
  // Which way it leans to look: left, right, back to the middle.
  function gaze(t) {
    var x = 0;
    [[T.look, -1], [T.look + 1.4, 1], [T.look + 2.7, 0]].forEach(function (k) { x += (k[1] - x) * smooth(k[0], k[0] + 0.7, t); });
    return x;
  }
  function bump(t, from, long) { var u = (t - from) / long; return u <= 0 || u >= 1 ? 0 : Math.sin(u * Math.PI); }

  function drawAlive(g) {
    var a = alive, p = pose(a), L = strip.width, mid = L / 2, reach = a.reach, body = a.s * 0.22, step = 2;
    sg.setTransform(1, 0, 0, 1, 0, 0); sg.clearRect(0, 0, L, L);
    // The ruffle: a small quick shiver that runs out to the fingertips, once before looking around and once before flying.
    var shiver = (bump(a.t, T.ruffle, 0.9) + bump(a.t, T.look + 3, 0.6) * 0.7) * (calm ? 0.4 : 1);
    var ph = a.phase * Math.PI * 2, armGone = smooth(T.breath + 0.4, T.ruffle, a.t);
    function wings(src, alpha) {
      sg.globalAlpha = alpha;
      if (a.big < 0.002 && shiver < 0.002) { sg.drawImage(src, a.R - reach, a.R - reach, reach * 2, reach * 2, mid - reach, mid - reach, reach * 2, reach * 2); return; }
      sg.drawImage(src, a.R - body, a.R - reach, body * 2, reach * 2, mid - body, mid - reach, body * 2, reach * 2);
      [-1, 1].forEach(function (side) {
        var x = body, y = 0;
        for (var u = body; u < reach; u += step) {
          var out = (u - body) / a.s, th = a.big * smooth(0, 0.8, out) * Math.sin(ph - out * 0.55) * (1 + out * 0.12)
            + shiver * 0.16 * smooth(0.1, 1.2, out) * Math.sin(a.t * 30 - out * 3);
          var dx = Math.cos(th) * step, sx = a.R + side * u - (side < 0 ? step : 0), X = mid + side * x - (side < 0 ? dx : 0);
          sg.drawImage(src, sx, a.R - reach, step, reach * 2, X - 0.5, mid - reach + y, dx + 1, reach * 2);
          x += dx; y -= Math.sin(th) * step * 0.95;
        }
      });
    }
    // The arm fades away while it takes its first breaths.
    wings(a.bare, 1);
    if (armGone < 1) wings(a.src, 1 - armGone);
    sg.globalAlpha = 1;
    g.save(); g.translate(p.x, p.y); g.rotate(p.lean); g.scale(p.k * p.sx, p.k * p.sy);
    shadow(g, function (dx, dy) { g.drawImage(strip, -mid + dx / p.k, -mid + dy / p.k); }, p.a);
    g.restore();
  }

  // A dark middle with a softer edge, like a lamp's shadow.
  function shadow(g, draw, alpha) {
    var e = Math.max(1.2, Math.min(W, H) * 0.0035);
    g.globalAlpha = 0.16 * alpha; [[-e, 0], [e, 0], [0, -e], [0, e]].forEach(function (q) { draw(q[0], q[1]); });
    g.globalAlpha = 0.86 * alpha; draw(0, 0); g.globalAlpha = 1;
  }

  /* ---------- Every frame ---------- */
  var before = 0, fadeIn = 1, checking = false;
  function draw(dt) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalAlpha = 1;
    ctx.drawImage(bg, 0, 0, W, H);
    if (cur && checking) {
      var q = view(cur); ctx.drawImage(cur.picture, q.x, q.y, cur.w * q.k, cur.h * q.k);
      tint(); ctx.globalAlpha = 0.65; ctx.drawImage(tintCv, q.x, q.y, cur.w * q.k, cur.h * q.k); ctx.globalAlpha = 1;
    } else if (cur && !alive && live.width > 1) {
      fadeIn = Math.min(1, fadeIn + dt / 1.2);
      var v = view(cur);
      shadow(ctx, function (dx, dy) { ctx.drawImage(live, v.x + dx, v.y + dy, cur.w * v.k, cur.h * v.k); }, fadeIn);
    }
    if (alive) drawAlive(ctx);
  }
  var tintCv = document.createElement("canvas");
  function tint() {
    if (tintCv.width !== live.width || tintCv.height !== live.height) { tintCv.width = live.width; tintCv.height = live.height; }
    var g = tintCv.getContext("2d"); g.globalCompositeOperation = "copy"; g.drawImage(live, 0, 0);
    g.globalCompositeOperation = "source-in"; g.fillStyle = "#ff2fd0"; g.fillRect(0, 0, tintCv.width, tintCv.height);
  }
  var byHand = false;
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
    if (alive || counting || checking) return;
    if (!camOn) { camStart(); return; }
    if (!wake()) { words("I can't see a shadow yet", "Hold your hands up in front of the camera first."); announce("I can't see a shadow yet. Hold your hands up in front of the camera first."); tipKey = ""; tipAt = performance.now(); }
  }
  $("btn-life").addEventListener("click", function (e) { press(); if (e.detail > 0) this.blur(); });
  wrap.addEventListener("click", function () { press(); });
  $("btn-check").addEventListener("click", function (e) { checking = !checking; this.setAttribute("aria-pressed", checking ? "true" : "false"); if (alive) endAlive(); tipKey = ""; tipAt = 0; if (checking && !camOn) camStart(); if (e.detail > 0) this.blur(); });
  function showHands() {
    $("btn-hands").setAttribute("aria-pressed", byCamera() ? "false" : "true");
    $("hands-label").textContent = byCamera() ? "Drawn hands" : "Drawn hands: on";
    $("set-hands").value = byCamera() ? "camera" : "drawn"; $("cut-section").hidden = !byCamera();
  }
  function pickHands(v) {
    setSetting("hands", v); if (alive) endAlive(); forgetWall(); cut.reset(); hold = 0; tipKey = ""; tipAt = 0; showHands();
    if (byCamera() && camOn) window.SkinFinder.load().catch(function () { /* fine without it */ });
    announce(byCamera() ? "The shadow is cut out of the camera picture." : "The shadow is drawn around your fingers.");
  }
  $("btn-hands").addEventListener("click", function (e) { pickHands(byCamera() ? "drawn" : "camera"); if (e.detail > 0) this.blur(); });
  $("set-hands").addEventListener("change", function () { pickHands(this.value); });
  document.addEventListener("keydown", function (e) {
    if (!$("panel-settings").hidden || !$("panel-fullscreen").hidden) { if (e.key === "Escape") closePanels(); return; }
    if (e.key === "Escape" && pseudoFs) { toggleFullscreen(); return; }
    if (/^(BUTTON|A|SELECT|INPUT)$/.test((e.target && e.target.tagName) || "")) return;
    if (e.key === " " || e.key === "Enter") { e.preventDefault(); if (!e.repeat) press(); }
  });

  /* ---------- The empty wall ---------- */
  function cutWords() {
    var has = cut.hasEmpty();
    $("cut-now").textContent = has ? "Now: comparing with the empty wall." : "Now: finding your hands by their colour. Works best with a plain wall behind them.";
    $("btn-forget").hidden = !has;
  }
  function forgetWall() { cut.clearEmpty(); cutWords(); }
  function stopCount() { clearInterval(counting); counting = 0; $("count").hidden = true; }
  $("btn-empty").addEventListener("click", function () {
    closePanels(); if (alive) endAlive();
    if (!camOn) camStart();
    stopCount(); cut.clearEmpty(); var left = 5; $("count").hidden = false;
    say("Move out of the picture. 5 seconds.");
    function show() { $("count").textContent = "Move out of the picture\n" + left; }
    show();
    counting = setInterval(function () {
      if (!cur) return; // the camera is still starting
      left--; show();
      if (left > 0) return;
      stopCount(); cut.setEmpty(); cutWords(); hold = 0; armed = true;
      words("Ready!", "Now make a bird with two hands."); say("Ready! Now make a bird with two hands."); tipKey = ""; tipAt = performance.now() + 1500;
    }, 1000);
  });
  $("btn-forget").addEventListener("click", forgetWall);

  /* ---------- Settings panel ---------- */
  var lastFocus = null;
  function showPanel(id, from) { lastFocus = from || document.activeElement; $(id).hidden = false; var h = $(id).querySelector("h2"); if (h) h.focus(); }
  function closePanels() { ["panel-settings", "panel-fullscreen"].forEach(function (id) { $(id).hidden = true; }); if (lastFocus && lastFocus.focus) lastFocus.focus(); }
  document.querySelectorAll("[data-close]").forEach(function (b) { b.addEventListener("click", closePanels); });
  document.querySelectorAll(".overlay").forEach(function (o) { o.addEventListener("click", function (e) { if (e.target === o) closePanels(); }); });
  $("btn-settings").addEventListener("click", function () { cutWords(); chooser.refresh(video.srcObject || undefined); showPanel("panel-settings", this); });
  function sel(id, key, after) { var el = $(id); el.value = String(settings[key]); el.addEventListener("change", function () { setSetting(key, el.value); if (after) after(); }); }
  function chk(id, key, after) { var el = $(id); el.checked = !!settings[key]; el.addEventListener("change", function () { setSetting(key, el.checked); if (after) after(); }); }
  sel("set-hold", "hold", function () { hold = 0; }); sel("set-speed", "speed");
  sel("set-turn", "turn", function () { forgetWall(); cut.reset(); window.TuneHands.retune(); });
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
  fit(); showCam(); cutWords(); showHands();
  if (window.ResizeObserver) new ResizeObserver(function () { fit(); }).observe(wrap);
  if (isStandalone()) { pseudoFs = true; updateFs(); }
  requestAnimationFrame(frame);

  // For testing: step the magic by hand and look at the state.
  window.__real = {
    state: function () { return { camOn: camOn, hands: hands.length, hold: hold, tip: tipKey, armed: armed, alive: alive && alive.t, style: settings.hands, skin: window.SkinFinder.ready(), skinMs: window.SkinFinder.took(), mix: cur && cur.mix, dark: cur && cur.dark, wall: cut.hasEmpty(), lookMs: lookMs }; },
    byHand: function (on) { byHand = on; }, step: function (dt, quiet) { if (alive) stepAlive(dt); if (!quiet) draw(dt); }, press: press, timing: T
  };
})();
