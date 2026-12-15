/* Shadow Puppets: make a hand shadow puppet in front of the camera. A guide hand shows the shape;
   when the hand is close enough for a moment, the shadow comes to life (the bunny hops away, the dog
   walks off, the bird flies away).

   The hand finder is the one Drawn To Sound uses (../draw-tune/js/hands.js, MediaPipe, on this device).
   Privacy: the camera picture is looked at frame by frame inside this browser. Nothing is recorded,
   saved or sent, and the camera turns off when the page is hidden. Settings are the only thing kept. */
(function () {
  "use strict";
  var SP = window.ShadowPuppets, $ = function (id) { return document.getElementById(id); };
  var root = document.documentElement;
  var reduceMotion = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- Settings (kept on this device) ---------- */
  var KEY = "ag-shadow";
  var DEFAULTS = { puppet: "bunny", level: "easy", hold: "1", after: "same", ghost: true, wall: "lamp", sounds: true, talk: true, hum: false,
    press: "life", scanSpeed: "2", camera: "", turn: "auto", turns: {}, peek: false, fsTipSeen: false };
  var settings = Object.assign({}, DEFAULTS);
  try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) { /* ignore */ }
  var visit = {}; // link options, for this visit only
  var q = new URLSearchParams(location.search);
  if (q.get("puppet") && (SP.byId[q.get("puppet")] || q.get("puppet") === "free")) visit.puppet = q.get("puppet");
  if (/^(easy|medium|tricky)$/.test(q.get("level") || "")) visit.level = q.get("level");
  if (q.get("scan") === "1") visit.press = "scan";
  if (q.get("talk") === "0") visit.talk = false;
  function get(k) { return k in visit ? visit[k] : settings[k]; }
  function setSetting(k, v) {
    settings[k] = v; delete visit[k];
    try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ }
  }
  var THRESH = { easy: 0.55, medium: 0.68, tricky: 0.82 };

  /* ---------- Speaking ---------- */
  var live = $("live"), synth = window.speechSynthesis || null, lastSaid = 0;
  function announce(text) { live.textContent = ""; setTimeout(function () { live.textContent = text; }, 30); }
  function say(text) {
    announce(text);
    if (!get("talk") || !synth || !window.SpeechSynthesisUtterance) return;
    try {
      synth.cancel();
      var u = new SpeechSynthesisUtterance(text); u.rate = 0.95; u.pitch = 1.1; u.lang = "en";
      synth.speak(u); lastSaid = performance.now();
    } catch (e) { /* no voice: the words are on the screen */ }
  }

  /* ---------- Sounds (all made in code) ---------- */
  var ac = null, master = null, noiseBuf = null;
  function audio() {
    if (ac) return ac;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ac = new AC(); } catch (e) { return null; }
    master = ac.createGain(); master.gain.value = 0.8; master.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    var d = noiseBuf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ac;
  }
  function env(g, t, a, peak, dec) {
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
  }
  function tone(type, f0, f1, dur, vol, delay, filt) {
    var c = audio(); if (!c || !get("sounds")) return;
    var t = c.currentTime + (delay || 0), o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    env(g, t, 0.01, vol, dur);
    if (filt) { var f = c.createBiquadFilter(); f.type = filt[0]; f.frequency.value = filt[1]; f.Q.value = filt[2] || 1; o.connect(f); f.connect(g); } else o.connect(g);
    g.connect(master); o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(dur, vol, type, freq, q, delay) {
    var c = audio(); if (!c || !get("sounds")) return;
    var t = c.currentTime + (delay || 0), s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = noiseBuf; f.type = type; f.frequency.value = freq; f.Q.value = q || 1;
    env(g, t, 0.005, vol, dur); s.connect(f); f.connect(g); g.connect(master);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }
  var SFX = {
    chime: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone("sine", f, f, 0.5, 0.18, i * 0.08); tone("triangle", f * 2, f * 2, 0.25, 0.04, i * 0.08); }); },
    woof: function () { tone("sawtooth", 210, 110, 0.16, 0.35, 0, ["lowpass", 700, 2]); noise(0.08, 0.15, "bandpass", 500, 1.5); },
    step: function () { noise(0.05, 0.12, "lowpass", 900, 1); },
    boing: function () { tone("sine", 260, 640, 0.22, 0.25); tone("sine", 520, 1100, 0.12, 0.05); },
    tweet: function () { tone("sine", 2600, 3900, 0.08, 0.12); tone("sine", 3200, 4300, 0.07, 0.1, 0.12); tone("sine", 2800, 3600, 0.09, 0.1, 0.24); },
    flap: function () { noise(0.07, 0.12, "bandpass", 1400, 0.8); },
    quack: function () { tone("sawtooth", 420, 300, 0.2, 0.3, 0, ["bandpass", 1100, 3]); tone("square", 210, 160, 0.2, 0.06, 0, ["lowpass", 900, 1]); },
    patter: function () { noise(0.04, 0.08, "highpass", 1500, 1); },
    clop: function () { tone("sine", 900, 500, 0.06, 0.25); noise(0.04, 0.1, "bandpass", 2200, 3); },
    sparkle: function () { var f = 1500 + Math.random() * 1500; tone("sine", f, f * 1.1, 0.25, 0.06); }
  };
  // What each animal sounds like as it moves: [time, sound] once, and [from, every, sound] over and over.
  var ANIMAL_SOUNDS = {
    dog: { at: [[0.18, "woof"], [0.85, "woof"]], every: [1.2, 0.34, "step"] },
    bunny: { at: [[0.2, "sparkle"]], every: [0.7, 0.55, "boing"] },
    bird: { at: [[0.05, "tweet"], [0.9, "tweet"]], every: [0.5, 0.3, "flap"] },
    duck: { at: [[0.15, "quack"], [0.75, "quack"]], every: [1.2, 0.3, "patter"] },
    deer: { at: [[0.3, "sparkle"]], every: [1.6, 0.7, "clop"] },
    butterfly: { at: [], every: [0, 0.35, "sparkle"] }
  };

  /* The getting-close hum (a setting): higher as the hand gets closer to the shape. */
  var hum = null;
  function setHum(level) {
    var c = ac;
    if (!get("hum") || !get("sounds") || !camOn || level <= 0.02 || alive) {
      if (hum) { hum.g.gain.setTargetAtTime(0, c.currentTime, 0.1); }
      return;
    }
    c = audio(); if (!c) return;
    if (!hum) {
      hum = { o: c.createOscillator(), g: c.createGain() };
      hum.o.type = "sine"; hum.g.gain.value = 0; hum.o.connect(hum.g); hum.g.connect(master); hum.o.start();
    }
    hum.o.frequency.setTargetAtTime(180 + level * 420, c.currentTime, 0.08);
    hum.g.gain.setTargetAtTime(0.05, c.currentTime, 0.1);
  }

  /* ---------- The wall ---------- */
  var wrap = $("wall-wrap"), canvas = $("wall"), ctx = canvas.getContext("2d");
  var W = 0, H = 0, dpr = 1;
  var bg = document.createElement("canvas"), sh = document.createElement("canvas"), shx = sh.getContext("2d");
  var an = document.createElement("canvas"), anx = an.getContext("2d"); // the animal, drawn whole, then faded in
  var ghostCv = document.createElement("canvas"), ghost = null; // ghost: { hands: [[px pts]], size }
  var THEMES = {
    lamp: { shadow: "#1d130c", ghostA: "#3b2414", ghostB: "#fff7e8", glow: "#ffcf4a", spark: "#e0651a" },
    contrast: { shadow: "#000000", ghostA: "#000000", ghostB: "#ffffff", glow: "#ff8a00", spark: "#e05a00" },
    night: { shadow: "#9fe8ff", ghostA: "#0b1030", ghostB: "#ffe14d", glow: "#ffffff", spark: "#ffe14d" }
  };
  function theme() { return THEMES[settings.wall] || THEMES.lamp; }
  function paintWall() {
    bg.width = Math.round(W * dpr); bg.height = Math.round(H * dpr);
    var g = bg.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (settings.wall === "contrast") { g.fillStyle = "#ffffff"; g.fillRect(0, 0, W, H); return; }
    var r = Math.max(W, H) * 0.8, grd = g.createRadialGradient(W * 0.5, H * 0.42, 0, W * 0.5, H * 0.42, r);
    if (settings.wall === "night") { grd.addColorStop(0, "#1c2a5e"); grd.addColorStop(0.6, "#0e1638"); grd.addColorStop(1, "#05081a"); }
    else { grd.addColorStop(0, "#fff6e2"); grd.addColorStop(0.4, "#f6dcae"); grd.addColorStop(0.75, "#b98552"); grd.addColorStop(1, "#4a3020"); }
    g.fillStyle = grd; g.fillRect(0, 0, W, H);
    if (settings.wall === "night") { // a few stars
      g.fillStyle = "rgba(255,255,255,0.7)";
      for (var i = 0; i < 40; i++) { g.beginPath(); g.arc((i * 137.5) % W, (i * 89.3 + i * i * 3.1) % (H * 0.7), 1 + (i % 3) * 0.6, 0, 7); g.fill(); }
    }
  }
  function fit() {
    var r = wrap.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    // The shadow is drawn at half size, then stretched: its edges come out soft, like a real shadow.
    sh.width = an.width = Math.max(1, Math.round(W / 2)); sh.height = an.height = Math.max(1, Math.round(H / 2));
    paintWall(); makeGhost();
  }
  window.addEventListener("resize", function () { clearTimeout(fit.t); fit.t = setTimeout(fit, 80); });

  /* The guide hand: the puppet's hand shape, as a two-colour outline, in the middle of the wall. */
  function layoutGhost(id) {
    var hands = id && id !== "free" ? SP.ghost(id) : [];
    if (!hands.length) return null;
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    hands.forEach(function (h) { h.forEach(function (p) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }); });
    var room = Math.min(W * 0.5 / (x1 - x0 + 0.4), H * 0.52 / (y1 - y0 + 0.4));
    var cx = W * 0.5, cy = H * 0.56;
    return { size: room, hands: hands.map(function (h) { return h.map(function (p) { return { x: cx + (p.x - (x0 + x1) / 2) * room, y: cy + (p.y - (y0 + y1) / 2) * room }; }); }) };
  }
  function makeGhost() {
    ghostCv.width = Math.round(W * dpr); ghostCv.height = Math.round(H * dpr);
    ghost = layoutGhost(current());
    if (!ghost) return;
    var px = ghost.hands, room = ghost.size;
    var g = ghostCv.getContext("2d"), t = theme(), o = document.createElement("canvas");
    o.width = ghostCv.width; o.height = ghostCv.height;
    var og = o.getContext("2d");
    function ring(color, out, inn) {
      og.setTransform(1, 0, 0, 1, 0, 0); og.clearRect(0, 0, o.width, o.height); og.setTransform(dpr, 0, 0, dpr, 0, 0);
      og.globalCompositeOperation = "source-over"; og.fillStyle = og.strokeStyle = color;
      px.forEach(function (h) { SP.drawHand(og, h, room, out); });
      og.globalCompositeOperation = "destination-out";
      px.forEach(function (h) { SP.drawHand(og, h, room, inn); });
      g.drawImage(o, 0, 0);
    }
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, ghostCv.width, ghostCv.height);
    // A faint fill, then a dark ring with a light ring inside it: it shows on any wall.
    og.setTransform(dpr, 0, 0, dpr, 0, 0); og.fillStyle = og.strokeStyle = t.ghostA;
    px.forEach(function (h) { SP.drawHand(og, h, room, 0); });
    g.globalAlpha = 0.16; g.drawImage(o, 0, 0); g.globalAlpha = 1;
    ring(t.ghostA, 7, 0);
    ring(t.ghostB, 4, 1.5);
  }

  /* ---------- Puppets ---------- */
  var puppetsBox = $("puppets");
  var BOX = { dog: [-1.15, -1.7, 1.55, 0.05], bunny: [-0.85, -1.85, 0.8, 0.05], bird: [-1.0, -1.5, 1.0, -0.05],
    duck: [-0.9, -1.4, 0.85, 0.05], deer: [-0.8, -2.9, 1.25, 0.05], butterfly: [-0.9, -1.7, 0.9, -0.3] };
  function icon(ids) {
    var c = document.createElement("canvas"); c.width = 116; c.height = 84;
    var g = c.getContext("2d"), n = ids.length;
    ids.forEach(function (id, k) {
      var b = BOX[id], a = SP.animal(id), m = a.move(0.01), cw = 116 / n;
      var s = Math.min((cw - 10) / (b[2] - b[0]), 72 / (b[3] - b[1]));
      g.save(); g.translate(k * cw + cw / 2 - (b[0] + b[2]) / 2 * s, 78 - b[3] * s); g.scale(s, s);
      g.fillStyle = g.strokeStyle = "#1d130c"; g.lineCap = g.lineJoin = "round";
      a.draw(g, 0.01, m); g.restore();
    });
    return c.toDataURL();
  }
  var ORDER = SP.list.map(function (p) { return p.id; }).concat(["free"]);
  ORDER.forEach(function (id) {
    var b = document.createElement("button"), p = SP.byId[id];
    b.type = "button"; b.className = "pup scan-item"; b.dataset.id = id; b.setAttribute("aria-pressed", "false");
    var img = document.createElement("img"); img.alt = ""; img.src = icon(id === "free" ? ["bunny", "bird"] : [id]);
    var nm = document.createElement("span"); nm.className = "nm"; nm.textContent = p ? p.name : "Any animal";
    b.appendChild(img); b.appendChild(nm);
    b.addEventListener("click", function (e) { choose(id, true); if (e.detail > 0) b.blur(); });
    puppetsBox.appendChild(b);
  });
  function current() { return get("puppet"); }
  function choose(id, speak) {
    if (!SP.byId[id] && id !== "free") id = "bunny";
    if (id !== current()) setSetting("puppet", id); else if ("puppet" in visit) visit.puppet = id;
    hold = 0; best = null;
    puppetsBox.querySelectorAll(".pup").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.id === id ? "true" : "false"); });
    var p = SP.byId[id];
    $("prompt-title").textContent = p ? "Make " + (/^[aeiou]/i.test(p.name) ? "an " : "a ") + p.name.toLowerCase() : "Make any animal";
    $("prompt-tip").textContent = p ? p.tip : "Bunny, dog, bird, duck or deer: make one and watch it come to life.";
    makeGhost();
    if (speak) say($("prompt-title").textContent + ". " + $("prompt-tip").textContent);
  }

  /* ---------- Hands from the camera ---------- */
  var hands = [], lastSeen = 0, camOn = false, video = $("cam");
  function onHands(list) {
    var now = performance.now();
    if (!list.length) { if (now - lastSeen > 220) hands = []; return; }
    lastSeen = now;
    var vw = list[0].vw || 1, vh = list[0].vh || 1, k = Math.max(W / vw, H / vh);
    var next = list.map(function (h) {
      var px = h.pts.map(function (p) { return { x: (p.x * vw - vw / 2) * k + W / 2, y: (p.y * vh - vh / 2) * k + H / 2 }; });
      return { px: px, index: h.index, middle: h.middle, ring: h.ring, pinky: h.pinky };
    });
    // Smooth each hand a little (matched to the nearest hand last time), so the shadow does not shiver.
    next.forEach(function (h) {
      var prev = null, bd = Infinity;
      hands.forEach(function (o) { var d = Math.hypot(o.px[0].x - h.px[0].x, o.px[0].y - h.px[0].y); if (d < bd) { bd = d; prev = o; } });
      if (prev && bd < W * 0.15) h.px = h.px.map(function (p, i) { var o = prev.px[i]; return { x: o.x + (p.x - o.x) * 0.6, y: o.y + (p.y - o.y) * 0.6 }; });
    });
    hands = next;
  }
  function size(P) { return Math.hypot(P[0].x - P[9].x, P[0].y - P[9].y) || 1; }

  function camStatus(text) { $("cam-status").textContent = text || ""; }
  function showCam() {
    $("btn-cam").setAttribute("aria-pressed", camOn ? "true" : "false");
    $("cam-label").textContent = camOn ? "Camera off" : "Camera on";
    $("btn-start-cam").hidden = camOn;
    $("meter").hidden = !camOn;
    wrap.classList.toggle("peek", camOn && settings.peek);
    if (scanning()) scanItems();
  }
  function camStart() {
    if (!window.TuneHands) { camStatus("The hand finder could not load. Check the internet connection and reload the page."); return; }
    audio();
    camOn = true; showCam();
    window.TuneHands.start({
      video: video, numHands: 2, cameraId: settings.camera || "",
      onHands: onHands,
      onStatus: function (text, kind) { camStatus(kind === "ready" || kind === "recovered" ? "" : text); },
      turnFor: function (id, label) {
        if (settings.turn === "auto") { var t = settings.turns[label || id]; return { turn: t || 0, auto: true }; }
        return { turn: Number(settings.turn) || 0, auto: false };
      },
      onTurn: function (id, label, turn, found) {
        video.classList.toggle("turned", turn === 180);
        if (found) { var t = Object.assign({}, settings.turns); t[label || id] = turn; setSetting("turns", t); }
      }
    }).then(function () {
      say(($("prompt-title").textContent) + ". " + $("prompt-tip").textContent);
    }).catch(function (err) {
      if (err && err.message === "stopped") return;
      camOn = false; showCam();
    });
  }
  function camStop() {
    if (window.TuneHands) window.TuneHands.stop();
    camOn = false; hands = []; hold = 0; camStatus(""); showCam(); setHum(0);
  }
  $("btn-start-cam").addEventListener("click", camStart);
  $("btn-cam").addEventListener("click", function (e) { if (camOn) camStop(); else camStart(); if (e.detail > 0) this.blur(); });

  /* ---------- Matching ---------- */
  var hold = 0, best = null, lastHint = "", hintAt = 0;
  function match(dt) {
    var meter = $("meter"), fill = $("meter-fill"), text = $("meter-text");
    if (!camOn) return;
    var thr = THRESH[get("level")] || THRESH.easy, need = Number(get("hold")) || 1, id = current(), r;
    if (alive) { meter.className = "meter done"; fill.style.width = "100%"; text.textContent = "It's alive!"; setHum(0); return; }
    if (id === "free") {
      // The best of the puppets (the bird first: its two hands can look like two deer).
      r = null;
      ["bird", "bunny", "dog", "duck", "deer"].forEach(function (k) {
        var s = SP.score(k, hands); s.id = k;
        if (!r || (s.score >= thr && (r.score < thr || (k !== "bird" && r.id !== "bird" && s.score > r.score))) || (r.score < thr && s.score > r.score)) r = s;
      });
    } else { r = SP.score(id, hands); r.id = id; }
    best = r;
    if (!hands.length) hold = 0;
    else if (r.score >= thr) hold += dt;
    else hold = Math.max(0, hold - dt * 2);
    var close = Math.min(1, r.score / thr);
    setHum(hands.length ? close : 0);
    if (!hands.length) { meter.className = "meter"; fill.style.width = "0%"; text.textContent = "Show your hand"; }
    else if (r.score < thr) {
      meter.className = "meter"; fill.style.width = Math.round(close * 70) + "%";
      text.textContent = close > 0.85 ? "So close!" : "Keep going";
      // A tip for the part that is not right yet (said out loud now and then, if Talk is on).
      if (r.hint && id !== "free") {
        $("prompt-tip").textContent = r.hint;
        if (r.hint !== lastHint && performance.now() - hintAt > 2500) { lastHint = r.hint; hintAt = performance.now(); }
        if (performance.now() - lastSaid > 9000 && performance.now() - hintAt > 1500 && r.hint === lastHint) say(r.hint);
      }
    } else {
      meter.className = "meter holding"; fill.style.width = Math.round(70 + 30 * Math.min(1, hold / need)) + "%";
      text.textContent = "Hold it…";
      if (id !== "free") $("prompt-tip").textContent = "That's it! Hold still…";
    }
    meter.setAttribute("aria-valuenow", String(Math.round(close * 100)));
    if (hold >= need && hands.length) {
      var used = [hands[r.hand >= 0 ? r.hand : 0]];
      if (r.hand2 != null) used.push(hands[r.hand2]);
      comeAlive(r.id, used.map(function (h) { return h.px; }));
    }
  }

  /* ---------- Coming to life ---------- */
  var alive = null, sparks = [];
  function comeAlive(id, handPts) {
    if (alive) return;
    var p = SP.byId[id] || SP.byId.bunny;
    id = p.id;
    if (!handPts || !handPts.length) handPts = ghost ? ghost.hands : [];
    if (!handPts.length) return;
    audio();
    // Where the hand was, and how big.
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, s = 0;
    handPts.forEach(function (P) { P.forEach(function (q) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }); s = Math.max(s, size(P)); });
    var cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, dir;
    if (id === "dog" || id === "duck") { var P = handPts[0]; dir = P[12].x >= P[0].x ? 1 : -1; }
    else dir = cx < W / 2 ? 1 : -1;
    var unit = Math.max(26, Math.min(s * (id === "deer" ? 0.75 : 0.95), H * 0.2));
    // A picture of the hand's shadow at that moment: it fades as the animal appears.
    var snap = document.createElement("canvas"); snap.width = sh.width; snap.height = sh.height;
    var sg = snap.getContext("2d"); sg.scale(sh.width / W, sh.height / H); sg.fillStyle = sg.strokeStyle = theme().shadow;
    handPts.forEach(function (P) { SP.drawHand(sg, P, size(P), 0); });
    var b = BOX[id];
    alive = { id: id, t: 0, dir: dir, unit: unit, x: cx, y: cy + (-(b[1] + b[3]) / 2) * unit * 0.9, snap: snap, sounds: ANIMAL_SOUNDS[id], next: 0, every: 0 };
    hold = 0;
    for (var i = 0; i < (reduceMotion ? 0 : 36); i++) {
      var a = Math.random() * Math.PI * 2, v = 60 + Math.random() * 220;
      sparks.push({ x: cx + (Math.random() - 0.5) * (x1 - x0) * 0.6, y: cy + (Math.random() - 0.5) * (y1 - y0) * 0.6, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, life: 0.7 + Math.random() * 0.6, t: 0 });
    }
    SFX.chime();
    say(p.alive);
    $("prompt-title").textContent = p.alive.split("!")[0] + "!";
    $("prompt-tip").textContent = p.alive.split("!").slice(1).join("!").trim();
  }
  function aliveDone() {
    var id = alive.id; alive = null;
    var cur = current();
    if (get("after") === "next" && cur !== "free") {
      var i = ORDER.indexOf(cur); choose(ORDER[(i + 1) % (ORDER.length - 1)], true);
    } else choose(cur, false);
    void id;
  }
  function stepAlive(dt) {
    if (!alive) return;
    var a = alive, prev = a.t;
    a.t += dt;
    var S = a.sounds;
    if (S) {
      S.at.forEach(function (e) { if (prev < e[0] && a.t >= e[0]) SFX[e[1]](); });
      if (a.t >= S.every[0]) {
        var n0 = Math.floor((prev - S.every[0]) / S.every[1]), n1 = Math.floor((a.t - S.every[0]) / S.every[1]);
        if (n1 > n0 || prev < S.every[0]) SFX[S.every[2]]();
      }
    }
    // Gone when it is off the wall (or after a while).
    var m = SP.animal(a.id).move(a.t), sc = (m.sc || 1) * a.unit, x = a.x + m.x * a.unit * a.dir, y = a.y + m.y * a.unit;
    var off = x < -3 * sc || x > W + 3 * sc || y < -3.5 * sc || y > H + 3 * sc;
    if ((off && a.t > 1.2) || a.t > 12) aliveDone();
  }
  function drawAlive(g) {
    var a = alive, A = SP.animal(a.id), m = A.move(a.t), sc = (m.sc || 1) * a.unit;
    var fade = Math.min(1, a.t / 0.6);
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
    if (fade < 1) { g.globalAlpha = 1 - fade; g.drawImage(a.snap, 0, 0); }
    // The animal on its own layer first, so it fades in as one shadow (no darker overlaps).
    anx.setTransform(1, 0, 0, 1, 0, 0); anx.clearRect(0, 0, an.width, an.height);
    anx.setTransform(an.width / W, 0, 0, an.height / H, 0, 0);
    anx.translate(a.x + m.x * a.unit * a.dir, a.y + m.y * a.unit);
    anx.scale(a.dir * sc, sc);
    if (m.rot) anx.rotate(m.rot);
    if (fade < 1) anx.scale(0.85 + 0.15 * fade, 0.85 + 0.15 * fade);
    anx.fillStyle = anx.strokeStyle = theme().shadow; anx.lineCap = anx.lineJoin = "round";
    A.draw(anx, a.t, m);
    g.globalAlpha = fade; g.drawImage(an, 0, 0);
    g.restore();
  }

  /* ---------- Drawing ---------- */
  var lastT = performance.now();
  function frame(now) {
    var dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
    match(dt);
    stepAlive(dt);
    var t = theme();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(bg, 0, 0);
    // The guide hand (hidden while an animal is alive).
    if (ghost && get("ghost") && !alive) {
      ctx.globalAlpha = reduceMotion ? 0.85 : 0.7 + 0.2 * Math.sin(now / 450);
      ctx.drawImage(ghostCv, 0, 0); ctx.globalAlpha = 1;
    }
    // The shadow layer: the hands (faint while an animal is alive) and the animal.
    shx.setTransform(1, 0, 0, 1, 0, 0); shx.clearRect(0, 0, sh.width, sh.height);
    shx.setTransform(sh.width / W, 0, 0, sh.height / H, 0, 0);
    shx.fillStyle = shx.strokeStyle = t.shadow;
    if (hands.length) {
      hands.forEach(function (h) { SP.drawHand(shx, h.px, size(h.px), 0); });
      if (alive) { // the hands go faint while the animal is alive
        shx.save(); shx.setTransform(1, 0, 0, 1, 0, 0); shx.globalCompositeOperation = "destination-out";
        shx.fillStyle = "rgba(0,0,0,0.7)"; shx.fillRect(0, 0, sh.width, sh.height); shx.restore();
      }
    }
    if (alive) drawAlive(shx);
    var holding = !alive && camOn && best && hands.length && hold > 0;
    ctx.save();
    ctx.globalAlpha = settings.wall === "contrast" ? 1 : 0.9;
    if (holding || settings.wall === "night") { ctx.shadowColor = holding ? t.glow : t.shadow; ctx.shadowBlur = (holding ? 30 : 18) * dpr; }
    ctx.drawImage(sh, 0, 0, canvas.width, canvas.height);
    ctx.restore();
    // Sparkles when the shadow comes to life.
    if (sparks.length) {
      ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = t.spark;
      sparks = sparks.filter(function (p) {
        p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 120 * dt;
        var k = 1 - p.t / p.life; if (k <= 0) return false;
        ctx.globalAlpha = k; ctx.beginPath();
        var r = 3 + 5 * k;
        ctx.moveTo(p.x, p.y - r); ctx.lineTo(p.x + r * 0.3, p.y - r * 0.3); ctx.lineTo(p.x + r, p.y); ctx.lineTo(p.x + r * 0.3, p.y + r * 0.3);
        ctx.lineTo(p.x, p.y + r); ctx.lineTo(p.x - r * 0.3, p.y + r * 0.3); ctx.lineTo(p.x - r, p.y); ctx.lineTo(p.x - r * 0.3, p.y - r * 0.3); ctx.fill();
        return true;
      });
      ctx.restore();
    }
    requestAnimationFrame(frame);
  }

  /* ---------- Press: tap the wall, a switch, Space or Enter ---------- */
  function press() {
    if (scanning()) pickLit(); else bringToLife();
  }
  function bringToLife() {
    if (alive) return;
    var id = current();
    if (id === "free") id = ["bunny", "dog", "bird", "duck", "deer"][Math.floor(Math.random() * 5)];
    // With the camera on and a hand that is nearly right, that hand comes to life; otherwise the guide hand does.
    var thr = THRESH[get("level")] || THRESH.easy;
    if (camOn && hands.length && best && best.score >= thr * 0.6 && current() !== "free") comeAlive(id, [hands[Math.max(0, best.hand)].px].concat(best.hand2 != null ? [hands[best.hand2].px] : []));
    else {
      var gh = current() === "free" ? layoutGhost(id) : ghost;
      comeAlive(id, gh ? gh.hands : null);
    }
  }
  $("btn-life").addEventListener("click", function (e) { e.stopPropagation(); bringToLife(); if (e.detail > 0) this.blur(); });
  wrap.addEventListener("click", function (e) { if (e.target === $("btn-start-cam") || $("btn-start-cam").contains(e.target)) return; audio(); press(); });
  document.addEventListener("keydown", function (e) {
    if (!$("panel-settings").hidden || !$("panel-fullscreen").hidden) { if (e.key === "Escape") closePanels(); return; }
    var tag = (e.target && e.target.tagName) || "";
    if (e.key === "Escape" && pseudoFs) { toggleFullscreen(); return; }
    if (/^(BUTTON|A|SELECT|INPUT)$/.test(tag) && !scanning()) {
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") { /* leave buttons to the browser */ }
      return;
    }
    if (e.key === " " || e.key === "Enter") { e.preventDefault(); if (!e.repeat) { audio(); press(); } }
    else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      var i = ORDER.indexOf(current()), n = ORDER.length;
      choose(ORDER[(i + (e.key === "ArrowRight" ? 1 : n - 1)) % n], true);
    }
  });

  /* ---------- Switch scanning ---------- */
  var scan = { i: -1, timer: 0, items: [] };
  function scanning() { return get("press") === "scan"; }
  function scanItems() {
    scan.items = Array.prototype.slice.call(document.querySelectorAll(".scan-item, #btn-life, #btn-cam, #btn-start-cam")).filter(function (b) { return !b.hidden && b.offsetParent; });
  }
  function light(i) {
    scan.items.forEach(function (b) { b.classList.remove("scan-on"); });
    scan.i = i;
    var b = scan.items[i]; if (b) { b.classList.add("scan-on"); announce(b.textContent.trim()); }
  }
  function applyScan() {
    clearInterval(scan.timer);
    document.querySelectorAll(".scan-on").forEach(function (b) { b.classList.remove("scan-on"); });
    $("scan-hint").hidden = !scanning();
    root.classList.toggle("scanning", scanning());
    if (!scanning()) return;
    scanItems(); light(-1);
    scan.timer = setInterval(function () {
      if (!$("panel-settings").hidden || alive) return;
      scanItems(); if (!scan.items.length) return;
      light((scan.i + 1) % scan.items.length);
    }, (Number(settings.scanSpeed) || 2) * 1000);
  }
  function pickLit() {
    var b = scan.items[scan.i];
    if (!b) return;
    b.click();
  }

  /* ---------- Settings panel ---------- */
  var lastFocus = null;
  function showPanel(id, from) {
    lastFocus = from || document.activeElement;
    $(id).hidden = false;
    var h = $(id).querySelector("h2"); if (h) h.focus();
  }
  function closePanels() {
    ["panel-settings", "panel-fullscreen"].forEach(function (id) { $(id).hidden = true; });
    if (lastFocus && lastFocus.focus && !scanning()) lastFocus.focus();
  }
  document.querySelectorAll("[data-close]").forEach(function (b) { b.addEventListener("click", closePanels); });
  document.querySelectorAll(".overlay").forEach(function (o) { o.addEventListener("click", function (e) { if (e.target === o) closePanels(); }); });
  $("btn-settings").addEventListener("click", function () { refreshCameras(); showPanel("panel-settings", this); });
  function sel(id, key, after) {
    var el = $(id); el.value = String(get(key));
    el.addEventListener("change", function () { setSetting(key, el.value); if (after) after(); });
  }
  function chk(id, key, after) {
    var el = $(id); el.checked = !!get(key);
    el.addEventListener("change", function () { setSetting(key, el.checked); if (after) after(); });
  }
  sel("set-level", "level"); sel("set-hold", "hold"); sel("set-after", "after");
  sel("set-wall", "wall", function () { paintWall(); makeGhost(); });
  chk("set-ghost", "ghost"); chk("set-sounds", "sounds", function () { setHum(0); }); chk("set-talk", "talk", function () { if (!settings.talk && synth) synth.cancel(); });
  chk("set-hum", "hum", function () { setHum(0); });
  sel("set-press", "press", applyScan); sel("set-scan-speed", "scanSpeed", applyScan);
  sel("set-turn", "turn", function () { if (window.TuneHands && window.TuneHands.retune) window.TuneHands.retune(); });
  chk("set-peek", "peek", showCam);
  var camSel = $("set-camera");
  function refreshCameras() {
    if (!window.TuneHands) return;
    window.TuneHands.listCameras().then(function (list) {
      camSel.innerHTML = "";
      var o = document.createElement("option"); o.value = ""; o.textContent = "The usual (front) camera"; camSel.appendChild(o);
      list.forEach(function (d, i) { var x = document.createElement("option"); x.value = d.deviceId; x.textContent = window.TuneHands.cameraName(d, i); camSel.appendChild(x); });
      camSel.value = settings.camera || "";
      if (camSel.value !== (settings.camera || "")) camSel.value = "";
    });
  }
  camSel.addEventListener("change", function () { setSetting("camera", camSel.value); if (camOn) camStart(); });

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
    if (on && !was) { announce("Full screen. Space, Enter or a tap brings the puppet to life. To leave, use the Exit full screen button in the top corner."); if (document.activeElement) document.activeElement.blur(); }
    else if (!on && was && !scanning()) $("btn-fullscreen").focus();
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

  // The camera off when the page is hidden (another tab, the iPad going to sleep).
  document.addEventListener("visibilitychange", function () { if (document.hidden && camOn) camStop(); });
  window.addEventListener("pagehide", function () { if (camOn) camStop(); });

  /* ---------- Start ---------- */
  fit();
  choose(current(), false);
  showCam();
  applyScan();
  if (isStandalone()) { pseudoFs = true; updateFs(); }
  requestAnimationFrame(frame);

  // For testing: feed made-up hands (21 points each, in wall pixels) and look at the state.
  window.__shadow = {
    state: function () { return { puppet: current(), camOn: camOn, hands: hands.length, hold: hold, best: best && { id: best.id, score: best.score, hint: best.hint }, alive: alive && { id: alive.id, t: alive.t } }; },
    feed: function (list) { hands = list.map(function (px) { return { px: px }; }); lastSeen = performance.now(); },
    ghostHands: function () { return ghost ? ghost.hands : []; },
    camOn: function (on) { camOn = on; showCam(); },
    press: press, choose: choose
  };
})();
