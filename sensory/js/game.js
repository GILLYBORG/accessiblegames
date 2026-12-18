/*
 * Sensory Room: calm cause-and-effect activities.
 * Every activity answers the same inputs:
 *   - touch, mouse or pen: tap and move
 *   - any key or switch (Space, Enter...): a "switch press"
 *   - eye gaze / head mouse: rest the pointer for the dwell time (Settings)
 * Nothing flashes: colour changes fade over seconds, and there is no right or wrong.
 */
(function () {
  "use strict";
  var cfg = window.SENSORY_CONFIG;
  var $ = function (id) { return document.getElementById(id); };
  var root = document.documentElement;
  var STORE_KEY = "sensory-room-settings-v1";
  var TAU = Math.PI * 2;

  /* ---------- Settings ---------- */
  var reduceMotion = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  var settings = Object.assign({}, cfg.defaults);
  if (reduceMotion) settings.calm = true;
  try {
    var saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    if (saved) Object.assign(settings, saved);
  } catch (e) { /* ignore */ }
  // Link options (?calm=1, &dwell=1.5, &bongo=echo...) win for this visit only. linkOnly keeps what
  // the device had saved before, so changing some other setting does not save the link's value
  // for every activity. Changing that same setting in Settings makes it the device's choice again.
  var linkOnly = {};
  function fromLink(key, value) {
    if (!(key in linkOnly)) linkOnly[key] = { before: settings[key] };
    settings[key] = value;
    linkOnly[key].link = value;
  }
  function saveSettings() {
    writeMenuScan(settings.scan);
    var keep = Object.assign({}, settings);
    Object.keys(linkOnly).forEach(function (k) {
      if (settings[k] !== linkOnly[k].link) delete linkOnly[k]; // changed in Settings: keep the new choice
      else keep[k] = linkOnly[k].before;
    });
    try { localStorage.setItem(STORE_KEY, JSON.stringify(keep)); } catch (e) { /* ignore */ }
  }
  var params = new URLSearchParams(location.search);
  if (params.has("calm")) fromLink("calm", params.get("calm") === "1");
  if (params.has("dwell")) fromLink("dwell", Math.max(0, parseFloat(params.get("dwell")) || 0));
  if (params.has("sound")) fromLink("sound", params.get("sound") !== "0");
  // Menu switch scanning starts OFF each time someone lands on the site. Once turned on, it stays on
  // while moving between the home page and the menus in the same tab (sessionStorage), so a switch
  // user is not stranded. A link with ?scan=1 turns it on from the start.
  var MENU_SCAN_KEY = "ag-menu-scan";
  function readMenuScan() { try { return sessionStorage.getItem(MENU_SCAN_KEY) === "1"; } catch (e) { return false; } }
  function writeMenuScan(on) { try { sessionStorage.setItem(MENU_SCAN_KEY, on ? "1" : "0"); } catch (e) {} }
  settings.scan = readMenuScan();
  if (params.has("scan")) { settings.scan = params.get("scan") !== "0"; writeMenuScan(settings.scan); }
  if (params.has("size")) fromLink("size", Math.max(1, Math.min(2, parseFloat(params.get("size")) || 1)));

  var live = $("live");
  var announceTimer = null;
  function announce(text) {
    live.textContent = "";
    clearTimeout(announceTimer);
    announceTimer = setTimeout(function () { live.textContent = text; }, 60);
  }
  var lastSpoken = 0;
  function announceSometimes(text) { // for frequent events, at most every 4 seconds
    var now = Date.now();
    if (now - lastSpoken < 4000) return;
    lastSpoken = now;
    announce(text);
  }

  function rand(a, b) { return a + Math.random() * (b - a); }
  function pick(list) { return list[Math.floor(Math.random() * list.length)]; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function easeOut(t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); }
  function calm() { return !!settings.calm; }
  function sizeK() { return settings.size || 1; }

  /* ---------- Sound: soft synthesized chimes (Web Audio) ---------- */
  var actx = null, master = null, echo = null;
  function setupAudio() {
    if (actx) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      actx = new AC();
      master = actx.createGain();
      var comp = actx.createDynamicsCompressor();
      master.connect(comp);
      comp.connect(actx.destination);
      // A gentle echo makes the chimes sound like a big soft room.
      echo = actx.createGain();
      echo.gain.value = 0.28;
      var delay = actx.createDelay(1.5);
      delay.delayTime.value = 0.33;
      var fb = actx.createGain();
      fb.gain.value = 0.38;
      var tone = actx.createBiquadFilter();
      tone.type = "lowpass";
      tone.frequency.value = 2200;
      echo.connect(delay);
      delay.connect(tone);
      tone.connect(fb);
      fb.connect(delay);
      tone.connect(master);
      applyVolume();
    } catch (e) { actx = null; }
  }
  function applyVolume() {
    if (!master) return;
    var v = settings.sound ? (clamp(settings.volume, 0, 100) / 100) * (calm() ? 0.55 : 0.85) : 0;
    master.gain.setTargetAtTime(v, actx.currentTime, 0.05);
  }
  // iPads only allow sound that starts during a real tap or key press.
  var unlocked = false;
  function unlockAudio() {
    setupAudio();
    // While Sing and See listens, the iPad must stay in "play-and-record" ("playback" turns the microphone off).
    try { if (navigator.audioSession) navigator.audioSession.type = micInUse() ? "play-and-record" : "playback"; } catch (e) { /* ignore */ }
    try { if (actx && actx.state !== "running" && actx.resume) { var rp = actx.resume(); if (rp && rp.catch) rp.catch(function () {}); } } catch (e) { /* ignore */ }
    if (!actx || (unlocked && actx.state === "running")) return;
    unlocked = true;
    try {
      var b = actx.createBuffer(1, 1, 22050), s = actx.createBufferSource();
      s.buffer = b; s.connect(actx.destination); s.start(0);
    } catch (e) { /* ignore */ }
  }
  // pointerdown and touchstart too, so the sound engine is made (and asked to
  // start) the moment a finger goes down, before the activity plays its sound.
  var lastGesture = 0;
  ["pointerdown", "touchstart", "touchend", "pointerup", "click", "keydown"].forEach(function (type) {
    document.addEventListener(type, function () { lastGesture = Date.now(); unlockAudio(); }, { capture: true, passive: true });
  });
  // Ready when running, or still starting up after a tap or key press: then the
  // sound is queued and plays as soon as the engine starts, instead of being lost.
  function audioReady() {
    if (!actx || !settings.sound) return false;
    if (actx.state === "running") return true;
    return actx.state !== "closed" && Date.now() - lastGesture < 1500;
  }

  // Notes from a pentatonic scale, so any mix of notes sounds pleasant.
  var STEPS = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3];
  function noteFreq(i) {
    i = Math.round(i);
    var oct = Math.floor(i / 5), step = ((i % 5) + 5) % 5;
    return 196 * STEPS[step] * Math.pow(2, oct); // starts at G3
  }
  var lastNoteAt = -1; // not 0: the clock reads 0 until the engine starts, so 0 would block the first note
  // A bell-like note. opts: gain, attack, decay, type, delay, bend (start pitch factor)
  function chime(freq, opts) {
    if (!audioReady()) return;
    opts = opts || {};
    var now = actx.currentTime;
    if (!opts.delay) {
      if (now - lastNoteAt < 0.06) return; // never a burst of clicks
      lastNoteAt = now;
    }
    var t = now + (opts.delay || 0);
    var attack = opts.attack || 0.012;
    var decay = (opts.decay || 1.6) * (calm() ? 1.25 : 1);
    var peak = (opts.gain || 0.22);
    var partials = opts.type === "pad" ? [[1, 1], [2, 0.12]] : [[1, 1], [2.01, 0.22], [3.02, 0.06]];
    partials.forEach(function (p) {
      var osc = actx.createOscillator(), g = actx.createGain();
      osc.type = opts.type === "pad" ? "triangle" : "sine";
      var f = freq * p[0];
      if (opts.bend) {
        osc.frequency.setValueAtTime(f * opts.bend, t);
        osc.frequency.exponentialRampToValueAtTime(f, t + 0.09);
      } else {
        osc.frequency.value = f;
      }
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak * p[1], t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay / p[0]);
      osc.connect(g);
      g.connect(master);
      g.connect(echo);
      osc.start(t);
      osc.stop(t + attack + decay + 0.05);
    });
  }
  function arpeggio(start, count, gap, opts) {
    for (var i = 0; i < count; i++) {
      chime(noteFreq(start + i * 2), Object.assign({}, opts, { delay: 0.001 + i * gap }));
    }
  }

  /* ---------- Canvas ---------- */
  var play = $("play"), canvas = $("canvas"), ctx = canvas.getContext("2d");
  var W = 0, H = 0, dpr = 1, maxDpr = Math.min(window.devicePixelRatio || 1, 2);
  function fitCanvas() {
    var r = play.getBoundingClientRect();
    if (!r.width || !r.height) return;
    var newW = Math.round(r.width), newH = Math.round(r.height);
    dpr = maxDpr;
    canvas.width = Math.round(newW * dpr);
    canvas.height = Math.round(newH * dpr);
    var changed = newW !== W || newH !== H;
    W = newW; H = newH;
    if (changed && current && current.resize) current.resize();
  }
  function unit() { return Math.min(W, H) / 700 * sizeK(); } // scale for "how big"

  // Soft glowing dots, drawn once per colour and reused (fast on iPads).
  var glowCache = {};
  function glow(hue, sat, light) {
    var key = Math.round(hue / 6) * 6 + "|" + sat + "|" + light;
    if (glowCache[key]) return glowCache[key];
    var c = document.createElement("canvas");
    c.width = c.height = 64;
    var g = c.getContext("2d");
    var grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    var h = Math.round(hue / 6) * 6;
    grad.addColorStop(0, "hsla(" + h + "," + sat + "%," + Math.min(95, light + 30) + "%,1)");
    grad.addColorStop(0.25, "hsla(" + h + "," + sat + "%," + light + "%,0.75)");
    grad.addColorStop(1, "hsla(" + h + "," + sat + "%," + light + "%,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    glowCache[key] = c;
    return c;
  }
  function sat() { return calm() ? 55 : 90; }
  function light() { return calm() ? 50 : 58; }

  // Pictures from config (optional).
  function loadPictures(list) {
    return (list || []).map(function (src) {
      var img = new Image();
      img.src = src;
      return img;
    });
  }
  function ready(img) { return img && img.complete && img.naturalWidth > 0; }
  // The teacher's own pictures ("Add your own picture") win over the ones in config.js.
  function picturesFor(activity) {
    var fromConfig = loadPictures(activity.pictures);
    return function () {
      var mine = settings.useMine !== false && window.SensoryPictures ? window.SensoryPictures.images() : [];
      return mine.length ? mine : fromConfig;
    };
  }

  /* ---------- Realistic bubbles (shared by Bubble Float and Fish Tank) ----------
     Two layers, each drawn once and reused:
       film: a clear centre, a bright rim and a rainbow soap-film shimmer (this layer slowly turns)
       light: highlights that always stay on the top-left, where the light comes from */
  var bubbleFilm = {}, bubbleLight = null, BS = 192;
  function filmLayer(tint) {
    var key = Math.round(tint / 30) * 30;
    if (bubbleFilm[key]) return bubbleFilm[key];
    var c = document.createElement("canvas");
    c.width = c.height = BS;
    var g = c.getContext("2d"), m = BS / 2, R = m - 2;
    // rainbow shimmer around the edge: many thin wedges of colour
    for (var i = 0; i < 72; i++) {
      var a0 = i / 72 * TAU, a1 = (i + 1.3) / 72 * TAU;
      var h = (key + Math.sin(a0 * 2) * 70 + Math.sin(a0 * 3 + 1) * 50 + 360) % 360;
      g.fillStyle = "hsl(" + Math.round(h) + ",95%,65%)";
      g.beginPath(); g.moveTo(m, m); g.arc(m, m, R, a0, a1); g.closePath(); g.fill();
    }
    // keep the colour only near the rim: clear in the middle, strongest just inside the edge
    g.globalCompositeOperation = "destination-in";
    var mask = g.createRadialGradient(m, m, 0, m, m, R);
    mask.addColorStop(0, "rgba(0,0,0,0.03)");
    mask.addColorStop(0.55, "rgba(0,0,0,0.07)");
    mask.addColorStop(0.82, "rgba(0,0,0,0.32)");
    mask.addColorStop(0.95, "rgba(0,0,0,0.6)");
    mask.addColorStop(1, "rgba(0,0,0,0.15)");
    g.fillStyle = mask;
    g.fillRect(0, 0, BS, BS);
    g.globalCompositeOperation = "source-over";
    // bright, thin outer edge
    g.lineWidth = 2;
    g.strokeStyle = "rgba(255,255,255,0.55)";
    g.beginPath(); g.arc(m, m, R - 1, 0, TAU); g.stroke();
    g.lineWidth = 3;
    g.strokeStyle = "rgba(255,255,255,0.12)";
    g.beginPath(); g.arc(m, m, R - 5, 0, TAU); g.stroke();
    bubbleFilm[key] = c;
    return c;
  }
  function lightLayer() {
    if (bubbleLight) return bubbleLight;
    var c = document.createElement("canvas");
    c.width = c.height = BS;
    var g = c.getContext("2d"), m = BS / 2, R = m - 2;
    // a soft curved window reflection on the top-left
    g.save();
    g.translate(m - R * 0.38, m - R * 0.42);
    g.rotate(-0.75);
    var w = g.createRadialGradient(0, 0, 0, 0, 0, R * 0.42);
    w.addColorStop(0, "rgba(255,255,255,0.9)");
    w.addColorStop(0.45, "rgba(255,255,255,0.45)");
    w.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = w;
    g.beginPath(); g.ellipse(0, 0, R * 0.42, R * 0.22, 0, 0, TAU); g.fill();
    g.restore();
    // a tiny bright sparkle
    var d = g.createRadialGradient(m - R * 0.55, m - R * 0.2, 0, m - R * 0.55, m - R * 0.2, R * 0.08);
    d.addColorStop(0, "rgba(255,255,255,0.95)");
    d.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = d;
    g.beginPath(); g.arc(m - R * 0.55, m - R * 0.2, R * 0.08, 0, TAU); g.fill();
    // a faint second reflection on the opposite side (light passing through)
    g.save();
    g.translate(m + R * 0.45, m + R * 0.5);
    g.rotate(-0.75);
    var o = g.createRadialGradient(0, 0, 0, 0, 0, R * 0.3);
    o.addColorStop(0, "rgba(255,255,255,0.35)");
    o.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = o;
    g.beginPath(); g.ellipse(0, 0, R * 0.3, R * 0.1, 0, 0, TAU); g.fill();
    g.restore();
    bubbleLight = c;
    return c;
  }
  // SG's own bubble picture (config bubblePicture). Shrunk once into a big and a
  // small copy so tiny Fish Tank bubbles stay smooth. The drawn bubble is the fallback.
  var bubbleArt = null, bubbleArtSizes = null;
  function bubbleArtFor(r) {
    if (!bubbleArt && cfg.bubblePicture) { bubbleArt = new Image(); bubbleArt.src = cfg.bubblePicture; }
    if (!ready(bubbleArt)) return null;
    if (!bubbleArtSizes) {
      bubbleArtSizes = [256, 64].map(function (n) {
        var c = document.createElement("canvas");
        c.width = c.height = n;
        var cg = c.getContext("2d");
        cg.imageSmoothingQuality = "high";
        cg.drawImage(bubbleArt, 0, 0, n, n);
        return c;
      });
    }
    return r * (window.devicePixelRatio || 1) > 40 ? bubbleArtSizes[0] : bubbleArtSizes[1];
  }
  // phase makes the shimmer swirl and the bubble wobble a little as it floats.
  // alpha (optional) lets the picture bubble show a little of what is behind it.
  function drawBubble(g, x, y, r, tint, phase, alpha) {
    var sx = 1 + Math.sin(phase * 1.7) * 0.035, sy = 1 - Math.sin(phase * 1.7) * 0.035;
    var art = bubbleArtFor(r);
    g.save();
    g.translate(x, y);
    g.scale(sx, sy);
    if (art) {
      g.globalAlpha *= alpha == null ? 1 : alpha;
      g.drawImage(art, -r, -r, r * 2, r * 2);
      // a faint rainbow film that slowly swirls, like real soap
      if (r > 10) {
        g.globalAlpha *= 0.3;
        g.rotate(phase * 0.35);
        g.drawImage(filmLayer(tint), -r * 0.97, -r * 0.97, r * 1.94, r * 1.94);
      }
      g.restore();
      return;
    }
    g.save();
    g.rotate(phase * 0.35);
    g.drawImage(filmLayer(tint), -r, -r, r * 2, r * 2);
    g.restore();
    g.drawImage(lightLayer(), -r, -r, r * 2, r * 2);
    g.restore();
  }

  /* =====================================================================
     Activity 1: Light Painting
     ===================================================================== */
  function LightPainting() {
    var dots = [], rings = [], ribbons = [], motes = [];
    var hue = rand(0, 360), travelled = 0, lastPos = {};
    function life() { return calm() ? 2.8 : 1.8; }
    function addDot(x, y, size) {
      dots.push({ x: x, y: y, s: size, h: hue, age: 0 });
      if (dots.length > (calm() ? 500 : 900)) dots.splice(0, dots.length - (calm() ? 500 : 900));
    }
    function paintTo(id, x, y) {
      var s = 26 * unit();
      var last = lastPos[id];
      if (!last) { addDot(x, y, s); lastPos[id] = { x: x, y: y }; return; }
      var dx = x - last.x, dy = y - last.y, d = Math.sqrt(dx * dx + dy * dy);
      var step = Math.max(2, s * 0.18), n = Math.min(40, Math.floor(d / step));
      for (var i = 1; i <= n; i++) addDot(last.x + dx * i / n, last.y + dy * i / n, s);
      if (n > 0) lastPos[id] = { x: x, y: y };
      hue = (hue + d * 0.12) % 360;
      travelled += d;
      if (travelled > 160 * unit() + 60) { // a soft note now and then, higher near the top
        travelled = 0;
        chime(noteFreq(12 - (y / H) * 10), { gain: 0.1, decay: 1.4 });
      }
    }
    function ripple(x, y, big) {
      var r = (big ? 260 : 170) * unit();
      rings.push({ x: x, y: y, r: r, h: hue, age: 0, life: calm() ? 3 : 2.2 });
      rings.push({ x: x, y: y, r: r * 0.6, h: (hue + 40) % 360, age: -0.25, life: calm() ? 3 : 2.2 });
      for (var i = 0; i < 10; i++) {
        var a = i / 10 * TAU;
        addDot(x + Math.cos(a) * 12 * unit(), y + Math.sin(a) * 12 * unit(), 34 * unit());
      }
    }
    return {
      start: function () {
        motes = [];
        for (var i = 0; i < 26; i++) motes.push({ x: Math.random(), y: Math.random(), p: rand(0, TAU), s: rand(0.5, 1.4) });
      },
      down: function (id, x, y) {
        lastPos[id] = null;
        paintTo(id, x, y);
        ripple(x, y, false);
        chime(noteFreq(12 - (y / H) * 10), { gain: 0.2 });
      },
      move: function (id, x, y) { paintTo(id, x, y); },
      up: function (id) { lastPos[id] = null; },
      dwell: function (x, y) { ripple(x, y, true); chime(noteFreq(12 - (y / H) * 10), { gain: 0.2 }); },
      press: function () {
        // A ribbon of light swirls across the screen by itself.
        ribbons.push({
          t: 0, life: calm() ? 4 : 3,
          cx: rand(0.3, 0.7) * W, cy: rand(0.3, 0.7) * H,
          ax: rand(0.25, 0.4) * W, ay: rand(0.2, 0.35) * H,
          fx: rand(0.7, 1.2), fy: rand(1.2, 1.8), ph: rand(0, TAU), id: "r" + Math.random()
        });
        arpeggio(Math.floor(rand(4, 8)), 3, 0.16, { gain: 0.16 });
        announceSometimes("A ribbon of light.");
      },
      update: function (dt) {
        var L = life();
        for (var i = dots.length - 1; i >= 0; i--) { dots[i].age += dt; if (dots[i].age > L) dots.splice(i, 1); }
        for (i = rings.length - 1; i >= 0; i--) { rings[i].age += dt; if (rings[i].age > rings[i].life) rings.splice(i, 1); }
        for (i = ribbons.length - 1; i >= 0; i--) {
          var r = ribbons[i];
          r.t += dt;
          var k = r.t * 1.6;
          paintTo(r.id, r.cx + Math.sin(k * r.fx + r.ph) * r.ax, r.cy + Math.sin(k * r.fy) * r.ay);
          if (r.t > r.life) { delete lastPos[r.id]; ribbons.splice(i, 1); }
        }
        motes.forEach(function (m) { m.p += dt * 0.3; m.y -= dt * 0.006 * m.s; if (m.y < -0.05) m.y = 1.05; });
      },
      draw: function (g, time) {
        var bg = g.createLinearGradient(0, 0, 0, H);
        bg.addColorStop(0, "#070b1f");
        bg.addColorStop(1, "#0d0820");
        g.fillStyle = bg;
        g.fillRect(0, 0, W, H);
        g.globalCompositeOperation = "lighter";
        // Faint floating specks so the screen is never completely still.
        motes.forEach(function (m) {
          var s = 6 * unit() * m.s;
          g.globalAlpha = 0.25 + 0.15 * Math.sin(m.p);
          g.drawImage(glow(220, 40, 60), m.x * W + Math.sin(m.p) * 10 - s, m.y * H - s, s * 2, s * 2);
        });
        var L = life(), S = sat(), Li = light();
        for (var i = 0; i < dots.length; i++) {
          var d = dots[i], f = 1 - d.age / L;
          var s = d.s * (0.6 + 0.6 * (1 - f));
          g.globalAlpha = f * f;
          g.drawImage(glow(d.h, S, Li), d.x - s, d.y - s, s * 2, s * 2);
        }
        g.globalAlpha = 1;
        rings.forEach(function (r) {
          if (r.age < 0) return;
          var f = r.age / r.life;
          g.strokeStyle = "hsla(" + Math.round(r.h) + "," + S + "%," + (Li + 10) + "%," + (0.55 * (1 - f)) + ")";
          g.lineWidth = Math.max(2, 5 * unit() * (1 - f));
          g.beginPath();
          g.arc(r.x, r.y, r.r * easeOut(f), 0, TAU);
          g.stroke();
        });
        g.globalCompositeOperation = "source-over";
      }
    };
  }

  /* ---------- SG's bubble machine (config bubbleMachine) ----------
     SG's flat cartoon machine has a see-through oval where the wand wheel is.
     Behind it we draw the inside of the opening and a wheel of 6 wand rings that
     turns. Numbers below are in the picture's own pixels (334 x 470). */
  function BubbleMachine() {
    var img = new Image(), MW = 334, MH = 470, HUB = [226.5, 145.5];
    img.src = cfg.bubbleMachine;
    var HOLE = { x: 229.6, y: 147.7, rx: 61, ry: 75.5 }; // the oval opening
    // The wheel is seen a little from the side: a wand at angle a sits at
    // HUB + (ux * X[0] + uy * X[1], ux * Y[0] + uy * Y[1]) with ux = sin a, uy = -cos a.
    var X = [37.2, 6.4], Y = [-5.8, 47];
    var N = 6, angle = 0.05, spin = 0, ringSprite = null, place = { x: 0, y: 0, s: 1 };
    var ORANGE = "#f7965a", ORANGE_DARK = "#d9661f", SHADOW = "rgba(10,50,100,0.35)";
    function ring() { // one flat wand ring like the ones in SG's picture, drawn once
      if (ringSprite) return ringSprite;
      var c = document.createElement("canvas"), n = 96, m = n / 2;
      c.width = c.height = n;
      var g = c.getContext("2d");
      g.lineWidth = 15;
      g.strokeStyle = ORANGE_DARK;
      g.beginPath(); g.ellipse(m, m + 2, 30, 33, 0, 0, TAU); g.stroke();
      g.strokeStyle = ORANGE;
      g.beginPath(); g.ellipse(m - 1, m, 30, 33, 0, 0, TAU); g.stroke();
      ringSprite = c;
      return c;
    }
    function wand(a, R) { // where a wand ring sits, in picture pixels
      var ux = Math.sin(a), uy = -Math.cos(a);
      return [HUB[0] + (ux * X[0] + uy * X[1]) * R, HUB[1] + (ux * Y[0] + uy * Y[1]) * R];
    }
    return {
      ready: function () { return ready(img); },
      layout: function (scale) { // bottom left, about 40% of the height (up to twice that while in use)
        var h = Math.min(H * 0.42, W * 0.5) * (scale || 1);
        h = Math.min(h, H * 0.95, W * 0.8 * MH / MW);
        var s = h / MH;
        place = { x: Math.max(48, W * 0.04), y: H - h + 4 * s, s: s }; // clear of the corner lock button
      },
      hit: function (x, y) {
        var p = place;
        return x > p.x + 10 * p.s && x < p.x + (MW - 4) * p.s && y > p.y + 10 * p.s && y < p.y + MH * p.s;
      },
      // where a new bubble comes out: the opening, a little right of its middle
      mouth: function () {
        var p = place;
        return { x: p.x + (HOLE.x + 20) * p.s, y: p.y + (HOLE.y - 15) * p.s, s: p.s };
      },
      update: function (dt, extra) { // extra: how much faster than its slow idle turn
        spin += ((extra || 0) - spin) * Math.min(1, dt * (extra ? 1.5 : 0.8));
        angle += ((calm() ? 0.25 : 0.4) + spin) * dt;
      },
      draw: function (g) {
        if (!ready(img)) return;
        var p = place, i;
        g.save();
        g.translate(p.x, p.y);
        g.scale(p.s, p.s);
        g.save();
        g.beginPath(); g.ellipse(HOLE.x, HOLE.y, HOLE.rx + 1, HOLE.ry + 1, 0, 0, TAU); g.clip();
        // the inside: an orange inner wall (top right) around a blue back
        g.fillStyle = "#c95a0a";
        g.fillRect(HOLE.x - HOLE.rx - 2, HOLE.y - HOLE.ry - 2, HOLE.rx * 2 + 4, HOLE.ry * 2 + 4);
        var back = g.createLinearGradient(0, HOLE.y - HOLE.ry, 0, HOLE.y + HOLE.ry);
        back.addColorStop(0, "#1f6fae"); back.addColorStop(1, "#3aa0dc");
        g.fillStyle = back;
        g.beginPath(); g.ellipse(HOLE.x - 7, HOLE.y + 7, HOLE.rx - 6, HOLE.ry - 6, 0, 0, TAU); g.fill();
        // spokes, ring shadows, rings, hub
        var spots = [];
        for (i = 0; i < N; i++) spots.push(wand(angle + i / N * TAU, 1));
        g.lineCap = "round";
        g.strokeStyle = SHADOW; g.lineWidth = 6;
        spots.forEach(function (w) { g.beginPath(); g.moveTo(HUB[0] - 3, HUB[1] + 5); g.lineTo(w[0] - 3, w[1] + 5); g.stroke(); });
        var rs = ring();
        g.globalAlpha = 0.35;
        spots.forEach(function (w) { g.drawImage(rs, w[0] - 18 - 3, w[1] - 18 + 5, 36, 36); });
        g.globalAlpha = 1;
        g.strokeStyle = ORANGE; g.lineWidth = 5.5;
        spots.forEach(function (w) {
          var e = [HUB[0] + (w[0] - HUB[0]) * 0.62, HUB[1] + (w[1] - HUB[1]) * 0.62];
          g.beginPath(); g.moveTo(HUB[0], HUB[1]); g.lineTo(e[0], e[1]); g.stroke();
        });
        spots.forEach(function (w) { g.drawImage(rs, w[0] - 18, w[1] - 18, 36, 36); });
        g.fillStyle = ORANGE_DARK;
        g.beginPath(); g.ellipse(HUB[0], HUB[1] + 1.5, 13, 14, 0, 0, TAU); g.fill();
        g.fillStyle = ORANGE;
        g.beginPath(); g.ellipse(HUB[0] - 0.5, HUB[1], 12.5, 13.5, 0, 0, TAU); g.fill();
        g.restore();
        g.drawImage(img, 0, 0, MW, MH);
        g.restore();
      }
    };
  }

  /* ---------- Bubble Float's background: shimmering light water ----------
     A light aqua pool with soft "caustic" light patterns, like sunlight on the
     bottom of a swimming pool. Two copies of one pattern drift slowly in different
     directions, which makes the light gently shimmer (no flashing). */
  var causticTile = null, causticPat = null;
  function caustics() { // one seamless 256 x 256 tile of bright wavy light lines, made once
    if (causticTile) return causticTile;
    var n = 256, c = document.createElement("canvas");
    c.width = c.height = n;
    var g = c.getContext("2d"), d = g.createImageData(n, n), px = d.data, pts = [], i, x, y;
    for (i = 0; i < 22; i++) pts.push([Math.random() * n, Math.random() * n]);
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
      var d1 = 1e9, d2 = 1e9;
      for (i = 0; i < pts.length; i++) {
        var dx = Math.abs(x - pts[i][0]), dy = Math.abs(y - pts[i][1]);
        if (dx > n / 2) dx = n - dx; if (dy > n / 2) dy = n - dy; // wraps round so the tile repeats
        var dd = dx * dx + dy * dy;
        if (dd < d1) { d2 = d1; d1 = dd; } else if (dd < d2) d2 = dd;
      }
      var edge = Math.sqrt(d2) - Math.sqrt(d1), v = Math.max(0, 1 - edge / 9);
      var k = (y * n + x) * 4;
      px[k] = px[k + 1] = px[k + 2] = 255; px[k + 3] = Math.round(255 * v * v);
    }
    g.putImageData(d, 0, 0);
    causticTile = c;
    return c;
  }
  // SG's own pool picture (config bubbleBackground), made to shimmer: it is drawn in
  // thin bands that sway gently from side to side at different times, like light
  // through moving water, with soft drifting glints on top. Falls back to the drawn water.
  var poolImg = null;
  function drawPool(g, time) {
    if (!poolImg && cfg.bubbleBackground) { poolImg = new Image(); poolImg.src = cfg.bubbleBackground; }
    if (!ready(poolImg)) return false;
    var iw = poolImg.naturalWidth, ih = poolImg.naturalHeight, t = (time || 0) * (calm() ? 0.5 : 1);
    var amp = Math.max(W, H) / 700 * (calm() ? 3 : 5);
    // cover the canvas, a little bigger so the swaying edges never show
    var k = Math.max((W + amp * 4) / iw, (H + amp * 4) / ih), dw = iw * k, dh = ih * k;
    var x0 = (W - dw) / 2, y0 = (H - dh) / 2, bands = 48, bh = dh / bands;
    for (var i = 0; i < bands; i++) {
      var y = y0 + i * bh, dx = Math.sin(t * 0.9 + i * 0.45) * amp + Math.sin(t * 0.37 + i * 0.13) * amp * 0.6;
      g.drawImage(poolImg, 0, i * ih / bands, iw, ih / bands + 1, x0 + dx, y, dw, bh + 1);
    }
    // drifting glints
    var tile = caustics(), sc = Math.max(W, H) / 700 * 2.6, sz = 256 * sc;
    if (!causticPat) causticPat = g.createPattern(tile, "repeat");
    [[10, 6, 0.22], [-7, 9, 0.16]].forEach(function (L, j) {
      var ox = ((t * L[0] + j * 97) % sz + sz) % sz, oy = ((t * L[1] + j * 53) % sz + sz) % sz;
      g.globalAlpha = L[2] * (calm() ? 0.7 : 1) * (0.7 + 0.3 * Math.sin(t * 0.5 + j * 2));
      g.save();
      g.translate(-ox, -oy); g.scale(sc, sc);
      g.fillStyle = causticPat;
      g.fillRect(0, 0, (W + sz) / sc, (H + sz) / sc);
      g.restore();
    });
    g.globalAlpha = 1;
    return true;
  }
  function drawWater(g, time) {
    if (drawPool(g, time)) return;
    var sea = g.createLinearGradient(0, 0, 0, H);
    sea.addColorStop(0, calm() ? "#8fd6ea" : "#7fd3ee");
    sea.addColorStop(1, calm() ? "#3fa8c9" : "#2fa0cc");
    g.fillStyle = sea;
    g.fillRect(0, 0, W, H);
    var tile = caustics(), sc = Math.max(W, H) / 700 * 2.2, sz = 256 * sc, t = (time || 0) * (calm() ? 0.5 : 1);
    [[12, 7, 0.32], [-9, 11, 0.24]].forEach(function (L, j) {
      var ox = ((t * L[0] + j * 97) % sz + sz) % sz, oy = ((t * L[1] + j * 53) % sz + sz) % sz;
      g.globalAlpha = L[2] * (calm() ? 0.7 : 1) * (0.85 + 0.15 * Math.sin(t * 0.4 + j * 2));
      if (!causticPat) causticPat = g.createPattern(tile, "repeat"); // a pattern has no seams between tiles
      g.save();
      g.translate(-ox, -oy); g.scale(sc, sc);
      g.fillStyle = causticPat;
      g.fillRect(0, 0, (W + sz) / sc, (H + sz) / sc);
      g.restore();
    });
    g.globalAlpha = 1;
    // soft light from the surface at the top
    var top = g.createLinearGradient(0, 0, 0, H * 0.35);
    top.addColorStop(0, "rgba(255,255,255,0.35)"); top.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = top;
    g.fillRect(0, 0, W, H * 0.35);
  }

  /* =====================================================================
     Activity 2: Bubble Float
     ===================================================================== */
  function BubbleFloat(activity) {
    var bubbles = [], pops = [], idle = 0, pictures = picturesFor(activity);
    var machine = cfg.bubbleMachine ? BubbleMachine() : null;
    function hasMachine() { return machine && machine.ready(); }
    // The machine only works while it is being used: a finger touching (and holding)
    // it, a mouse or eye-gaze pointer resting on it, or a switch press (a short run).
    // The longer it is used, the faster it spins, the more bubbles pour out and the
    // bigger it grows (up to twice its size). Let go and it stops, then slowly shrinks back.
    var onMachine = {}, hoverT = 0, switchT = 0, holdT = 0, growV = 0, emitT = 0;
    function machineOn() {
      if (hoverT > 0 || switchT > 0) return true;
      for (var k in onMachine) if (onMachine[k]) return true;
      return false;
    }
    function ramp() { var f = Math.min(1, holdT / 7); return f * f * (3 - 2 * f); } // 0 at first, 1 after 7 s
    // As the machine grows the bubbles pour out faster and faster until they flood the page
    // (from about 2 a second up to about 60 a second when it is twice its size).
    function emitEvery() { return (0.42 - 0.34 * ramp()) / (1 + growV * growV * 5) * (calm() ? 2.5 : 1); }
    // SG's machine sound: plays only while the machine is on, faster as it speeds up.
    var hum = { buf: null, loading: false, src: null, gain: null, off: 0 };
    function humUpdate(dt) {
      if (!actx || !cfg.bubbleMachineSound || !hasMachine()) return;
      if (!hum.loading) { hum.loading = true; loadSound(cfg.bubbleMachineSound, function (b) { hum.buf = b; }); }
      var want = machineOn();
      if (want && !hum.src && hum.buf && actx.state === "running") {
        hum.src = actx.createBufferSource(); hum.gain = actx.createGain();
        hum.src.buffer = hum.buf; hum.src.loop = true;
        hum.gain.gain.value = 0.0001;
        hum.src.connect(hum.gain); hum.gain.connect(master);
        hum.src.start(0, Math.random() * hum.buf.duration);
        hum.off = 0;
      }
      if (!hum.src) return;
      // kept low so the pops stand out; it dips a little more for a moment after each pop
      hum.duck = Math.max(0, (hum.duck || 0) - dt);
      var level = want ? (calm() ? 0.12 : 0.2) * (1 + ramp() * 0.4) * (hum.duck > 0 ? 0.45 : 1) : 0.0001;
      hum.gain.gain.setTargetAtTime(level, actx.currentTime, want ? (hum.duck > 0 ? 0.03 : 0.1) : 0.06);
      hum.src.playbackRate.setTargetAtTime(1 + ramp() * (calm() ? 0.15 : 0.35), actx.currentTime, 0.3);
      hum.off = want ? 0 : hum.off + dt;
      if (hum.off > 0.6) humStop();
    }
    // SG's pop recording (config bubblePopSound); the chime is the fallback.
    var popBuf = null, popLoading = false;
    function loadSound(url, done) {
      if (!url || !window.fetch) return;
      fetch(url).then(function (r) { return r.arrayBuffer(); }).then(function (data) {
        return new Promise(function (ok, bad) { var p = actx.decodeAudioData(data, ok, bad); if (p && p.then) p.then(ok, bad); });
      }).then(done).catch(function () { /* keep the built-in sound */ });
    }
    function popSound(size) { // size 0 (small) to 1 (big): big bubbles pop a little lower
      if (!actx || !popBuf) return false;
      var s = actx.createBufferSource(), g = actx.createGain();
      s.buffer = popBuf;
      s.playbackRate.value = 1.25 - clamp(size, 0, 1) * 0.4 + rand(-0.05, 0.05);
      g.gain.value = calm() ? 0.7 : 1;
      hum.duck = 0.35;
      s.connect(g); g.connect(master);
      s.start();
      return true;
    }
    function humStop() {
      if (!hum.src) return;
      try { hum.src.stop(); } catch (e) { /* already stopped */ }
      hum.src.disconnect(); hum.gain.disconnect();
      hum.src = hum.gain = null;
    }
    function fromMachine() {
      var m = machine.mouth();
      // each bubble leaves at its own angle (some flat, some steep) so they spread out
      // the bigger the machine, the wider the spray, so the bubbles fill the whole page
      var a = rand(-0.15 - growV * 0.65, 0.75 + growV * 0.45), v = rand(260, 520) * unit() * (1 + ramp() * 0.6) * (calm() ? 0.6 : 1);
      blow(m.x, m.y + rand(-12, 12) * m.s, 1, { vx: v * Math.cos(a), vy: v * Math.sin(a), small: true });
    }
    var sprites = {};
    function sprite(hue) {
      var key = Math.round(hue / 20) * 20;
      if (sprites[key]) return sprites[key];
      var c = document.createElement("canvas");
      c.width = c.height = 160;
      var g = c.getContext("2d");
      var inner = g.createRadialGradient(80, 80, 40, 80, 80, 76);
      inner.addColorStop(0, "hsla(" + key + ",80%,70%,0.04)");
      inner.addColorStop(0.8, "hsla(" + key + ",85%,70%,0.18)");
      inner.addColorStop(1, "hsla(" + key + ",90%,80%,0.55)");
      g.fillStyle = inner;
      g.beginPath(); g.arc(80, 80, 76, 0, TAU); g.fill();
      g.lineWidth = 3;
      g.strokeStyle = "hsla(" + ((key + 60) % 360) + ",90%,85%,0.7)";
      g.beginPath(); g.arc(80, 80, 75, 0, TAU); g.stroke();
      // shine
      var shine = g.createRadialGradient(52, 50, 0, 52, 50, 26);
      shine.addColorStop(0, "rgba(255,255,255,0.85)");
      shine.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = shine;
      g.beginPath(); g.ellipse(52, 50, 24, 15, -0.6, 0, TAU); g.fill();
      sprites[key] = c;
      return c;
    }
    function blow(x, y, n, opt) {
      var max = calm() ? 45 : 150;
      for (var i = 0; i < n; i++) {
        if (bubbles.length >= max) bubbles.shift();
        var r = rand(28, 62) * unit();
        bubbles.push({
          x: x + (opt ? 0 : rand(-20, 20) * unit()), y: y + (opt ? 0 : rand(-10, 10) * unit()), r: r, grow: 0,
          vx: opt ? opt.vx : 0, kick: opt ? opt.vy : 0, slow: opt ? 0.001 : 0,
          vy: rand(32, 60) * (calm() ? 0.6 : 1) * (80 / (r / unit() + 20)) + 10,
          wob: rand(0.6, 1.3), ph: rand(0, TAU), hue: rand(0, 360), look: 0,
          pic: pictures().length ? pick(pictures()) : null
        });
      }
    }
    function hit(x, y) {
      for (var i = bubbles.length - 1; i >= 0; i--) {
        var b = bubbles[i], dx = x - b.x, dy = y - b.y;
        if (dx * dx + dy * dy < b.r * b.r * 1.15) return i;
      }
      return -1;
    }
    function pop(i) {
      var b = bubbles[i];
      bubbles.splice(i, 1);
      var drops = [];
      for (var k = 0; k < 8; k++) drops.push({ a: k / 8 * TAU + rand(-0.2, 0.2), v: rand(60, 120) * unit() });
      pops.push({ x: b.x, y: b.y, r: b.r, hue: b.hue, age: 0, drops: drops });
      // Big bubbles sound low, small bubbles sound high.
      var note = 13 - (b.r / unit() - 28) / 34 * 9;
      if (!popSound((b.r / unit() - 28) / 34)) chime(noteFreq(note), { gain: 0.24, bend: 0.6, decay: 1.2 });
      announceSometimes("Pop!");
    }
    function sw() { switchT = calm() ? 2 : 1.5; } // a switch press runs the machine for a moment
    return {
      start: function () {
        bubbleArtFor(1);
        if (machine) machine.layout(1);
        blow(W / 2, H * 0.8, 3);
      },
      resize: function () { if (machine) machine.layout(1 + growV); },
      stop: function () { humStop(); },
      down: function (id, x, y) {
        var i = hit(x, y);
        if (i >= 0) pop(i);
        else if (hasMachine() && machine.hit(x, y)) {
          onMachine[id] = true;
          if (!hum.buf) chime(noteFreq(rand(3, 8)), { gain: 0.08, attack: 0.05, decay: 0.8 });
        }
        else { blow(x, y, 2); chime(noteFreq(rand(3, 8)), { gain: 0.08, attack: 0.05, decay: 0.8 }); }
      },
      move: function (id, x, y) { if (id in onMachine) onMachine[id] = hasMachine() && machine.hit(x, y); },
      up: function (id) { delete onMachine[id]; },
      look: function (x, y, dt) { // resting the pointer on a bubble pops it
        var i = hit(x, y);
        if (i < 0) {
          if (hasMachine() && machine.hit(x, y)) hoverT = 0.15; // hovering on the machine
          return false;
        }
        bubbles[i].look += dt;
        if (bubbles[i].look > 0.3) pop(i);
        return true;
      },
      dwell: function (x, y) {
        if (hit(x, y) >= 0) return;
        if (hasMachine() && machine.hit(x, y)) sw(); else blow(x, y, 2);
      },
      press: function () { // a switch press runs the bubble machine for a moment
        if (hasMachine()) sw();
        else blow(rand(0.2, 0.8) * W, H + 40 * unit(), 3);
        if (!(hasMachine() && hum.buf)) chime(noteFreq(rand(3, 8)), { gain: 0.1, attack: 0.05, decay: 0.8 });
      },
      update: function (dt) {
        idle += dt;
        if (!bubbles.length && idle > 3) { idle = 0; blow(rand(0.3, 0.9) * W, H + 50 * unit(), 1); }
        if (bubbles.length) idle = 0;
        hoverT = Math.max(0, hoverT - dt);
        switchT = Math.max(0, switchT - dt);
        var on = hasMachine() && machineOn();
        if (on) {
          holdT += dt;
          growV = Math.min(1, growV + dt / (calm() ? 12 : 8)); // slowly grows, up to twice as big
          emitT += dt;
          var made = 0, cap = calm() ? 40 : 140;
          while (emitT > emitEvery() && made < 4 && bubbles.length < cap) { emitT -= emitEvery(); made++; fromMachine(); }
          if (emitT > emitEvery()) emitT = emitEvery(); // don't save up bubbles while the page is full
        } else {
          holdT = 0;
          growV = Math.max(0, growV - dt / 6); // slowly shrinks back
          emitT = 0.45; // the first bubble comes straight away next time
        }
        humUpdate(dt);
        if (actx && !popLoading) { popLoading = true; loadSound(cfg.bubblePopSound, function (b) { popBuf = b; }); }
        if (machine) {
          var gEase = growV * growV * (3 - 2 * growV);
          machine.layout(1 + gEase);
          machine.update(dt, on ? (2 + ramp() * (calm() ? 6 : 16)) : 0);
        }
        for (var i = bubbles.length - 1; i >= 0; i--) {
          var b = bubbles[i];
          b.grow = Math.min(1, b.grow + dt * 2.5);
          b.ph += dt * b.wob;
          // bubbles from the machine grow slowly as they leave the wand
          if (b.slow) b.grow = Math.min(b.grow, 1 - Math.exp(-(b.slow += dt) * 1.1));
          b.y -= b.vy * dt * (b.vx ? 0.6 : 1);
          b.x += Math.sin(b.ph) * 18 * unit() * dt + b.vx * dt;
          if (b.kick) { b.y -= b.kick * dt; b.kick *= Math.exp(-dt * 0.6); }
          b.vx *= Math.exp(-dt * 0.45);
          if (b.y < -b.r * 1.5 || b.x > W + b.r * 1.5) bubbles.splice(i, 1);
        }
        for (i = pops.length - 1; i >= 0; i--) { pops[i].age += dt; if (pops[i].age > 0.9) pops.splice(i, 1); }
      },
      draw: function (g, time) {
        drawWater(g, time);
        if (machine) machine.draw(g);
        bubbles.forEach(function (b) {
          var r = b.r * easeOut(b.grow) * (1 + Math.sin(b.ph * 2) * 0.03);
          var inside = b.pic && ready(b.pic);
          if (inside && !bubbleArtFor(r)) {
            g.globalAlpha = 0.95;
            g.drawImage(b.pic, b.x - r * 0.68, b.y - r * 0.68, r * 1.36, r * 1.36);
            g.globalAlpha = 1;
          }
          drawBubble(g, b.x, b.y, r, b.hue, b.ph);
          if (inside && bubbleArtFor(r)) {
            // SG's bubble is solid, so the picture goes on top with a thin
            // sheen of the bubble over it to look like it is inside.
            g.drawImage(b.pic, b.x - r * 0.62, b.y - r * 0.62, r * 1.24, r * 1.24);
            drawBubble(g, b.x, b.y, r, b.hue, b.ph, 0.28);
          }
        });
        pops.forEach(function (p) {
          var f = p.age / 0.9;
          g.strokeStyle = "hsla(" + (bubbleArt && ready(bubbleArt) ? 210 : Math.round(p.hue)) + ",80%,62%," + (0.6 * (1 - f)) + ")";
          g.lineWidth = 3;
          g.beginPath(); g.arc(p.x, p.y, p.r * (1 + f * 0.6), 0, TAU); g.stroke();
          g.fillStyle = "rgba(110,175,235," + (0.75 * (1 - f)) + ")";
          p.drops.forEach(function (d) {
            var dist = p.r + d.v * f;
            g.beginPath();
            g.arc(p.x + Math.cos(d.a) * dist, p.y + Math.sin(d.a) * dist + f * f * 30, 4 * unit() + 1, 0, TAU);
            g.fill();
          });
        });
      }
    };
  }

  /* =====================================================================
     Activity 3: Colour Lamp (a lava lamp: glowing blobs rise, sink and merge)
     ===================================================================== */
  function ColourLamp() {
    var colours = cfg.lampColours;
    var index = 0, from = null, to = null, mix = 1;
    var blobs = [], sparks = [], rings = [];
    var small = document.createElement("canvas"), sg = small.getContext("2d"), img = null;
    var SCALE = 5; // the blobs are worked out on a small grid, then smoothly scaled up
    function hexToRgb(h) {
      var n = parseInt(h.slice(1), 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    function paletteRgb(p) { return { bg: hexToRgb(p.bg), c: p.colours.map(hexToRgb) }; }
    function lerp(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
    function now() {
      var t = easeOut(mix);
      return { bg: lerp(from.bg, to.bg, t), c: to.c.map(function (c, i) { return lerp(from.c[i % from.c.length], c, t); }) };
    }
    function maxBlobs() { return calm() ? 7 : 11; }
    function addBlob(x, y, r, rising) {
      while (blobs.length >= maxBlobs()) {
        var old = blobs.filter(function (b) { return !b.leaving; })[0];
        if (!old) break;
        old.leaving = true;
        if (blobs.filter(function (b) { return !b.leaving; }).length < maxBlobs()) break;
      }
      blobs.push({ x: x, y: y, r: r, size: 0, vx: rand(-12, 12), vy: rising ? -rand(20, 40) : rand(-10, 10),
                   heat: rising ? 1 : (Math.random() < 0.5 ? 1 : -1), c: Math.floor(rand(0, 4)), leaving: false, wob: rand(0, TAU) });
    }
    function changeColour() {
      var cur = now();
      index = (index + 1) % colours.length;
      from = cur;
      to = paletteRgb(colours[index]);
      mix = 0;
      var base = [0, 2, 4, 1, 3, 5][index % 6];
      [0, 2, 4].forEach(function (s, i) {
        chime(noteFreq(base + s + 3), { type: "pad", gain: 0.1, attack: 0.5, decay: 3, delay: 0.001 + i * 0.05 });
      });
      announce(colours[index].name);
    }
    function touchAt(x, y) {
      // A new blob of light grows where you touch, the others are gently pushed away,
      // and a soft ring of colour spreads out.
      blobs.forEach(function (b) {
        var dx = b.x - x, dy = b.y - y, d = Math.sqrt(dx * dx + dy * dy) + 1;
        var push = 160 * unit() * Math.max(0, 1 - d / (Math.min(W, H) * 0.6));
        b.vx += dx / d * push; b.vy += dy / d * push;
      });
      addBlob(x, y, rand(55, 85) * unit(), true);
      rings.push({ x: x, y: y, age: 0 });
      for (var i = 0; i < (calm() ? 8 : 16); i++) {
        var a = rand(0, TAU), v = rand(30, 110) * unit();
        sparks.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20, age: 0, life: rand(1.8, 3.2), c: Math.floor(rand(0, 4)) });
      }
      chime(noteFreq(12 - (y / H) * 9), { gain: 0.14, decay: 1.8 });
    }
    return {
      start: function () {
        index = Math.floor(rand(0, colours.length));
        from = to = paletteRgb(colours[index]);
        mix = 1;
        blobs = []; sparks = []; rings = [];
        for (var i = 0; i < (calm() ? 5 : 7); i++) addBlob(rand(0.2, 0.8) * W, rand(0.2, 0.9) * H, rand(45, 80) * unit(), false);
        blobs.forEach(function (b) { b.size = 1; });
        setTimeout(function () { announce(colours[index].name); }, 1200);
      },
      down: function (id, x, y) { touchAt(x, y); },
      move: function (id, x, y) { // dragging stirs the blobs nearby
        blobs.forEach(function (b) {
          var dx = b.x - x, dy = b.y - y;
          if (dx * dx + dy * dy < b.r * b.r * 4) { b.vx += dx * 0.05; b.vy += dy * 0.05; }
        });
      },
      up: function () {},
      dwell: function (x, y) { touchAt(x, y); },
      press: function () {
        changeColour();
        addBlob(rand(0.25, 0.75) * W, H + 40 * unit(), rand(60, 90) * unit(), true);
        for (var i = 0; i < (calm() ? 10 : 22); i++) {
          sparks.push({ x: rand(0, W), y: H + 10, vx: rand(-10, 10), vy: -rand(40, 120) * unit(), age: 0, life: rand(2.5, 4), c: Math.floor(rand(0, 4)) });
        }
      },
      update: function (dt) {
        mix = Math.min(1, mix + dt / 2.5); // colour changes fade over 2.5 s, never a flash
        var top = H * 0.18, bottom = H * 0.86;
        for (var i = blobs.length - 1; i >= 0; i--) {
          var b = blobs[i];
          b.size = b.leaving ? b.size - dt * 0.5 : Math.min(1, b.size + dt * 0.8);
          if (b.size <= 0) { blobs.splice(i, 1); continue; }
          // Warm blobs rise, cool blobs sink, like wax in a lamp.
          if (b.y < top && b.heat > 0 && Math.random() < dt * 0.8) b.heat = -1;
          if (b.y > bottom && b.heat < 0 && Math.random() < dt * 0.8) b.heat = 1;
          b.vy += -b.heat * 22 * unit() * dt;
          b.wob += dt;
          b.vx += Math.sin(b.wob * 0.7) * 6 * unit() * dt;
          b.vx *= 1 - dt * 0.6; b.vy *= 1 - dt * 0.5;
          b.x += b.vx * dt; b.y += b.vy * dt;
          if (b.x < b.r * 0.5) { b.x = b.r * 0.5; b.vx = Math.abs(b.vx); }
          if (b.x > W - b.r * 0.5) { b.x = W - b.r * 0.5; b.vx = -Math.abs(b.vx); }
          if (b.y < -b.r) { b.y = -b.r; b.heat = -1; }
          if (b.y > H + b.r * 1.5) { b.y = H + b.r * 1.5; b.heat = 1; }
        }
        for (i = sparks.length - 1; i >= 0; i--) {
          var s = sparks[i];
          s.age += dt; s.x += s.vx * dt; s.y += s.vy * dt;
          s.vx *= 1 - dt * 0.8; s.vy = s.vy * (1 - dt * 0.8) - 14 * dt;
          if (s.age > s.life) sparks.splice(i, 1);
        }
        for (i = rings.length - 1; i >= 0; i--) { rings[i].age += dt; if (rings[i].age > 2.4) rings.splice(i, 1); }
      },
      draw: function (g) {
        var sw = Math.max(32, Math.round(W / SCALE)), sh = Math.max(24, Math.round(H / SCALE));
        if (small.width !== sw || small.height !== sh || !img) {
          small.width = sw; small.height = sh;
          img = sg.createImageData(sw, sh);
        }
        var p = now(), data = img.data, n = blobs.length;
        var bx = new Float32Array(n), by = new Float32Array(n), rr = new Float32Array(n);
        for (var i = 0; i < n; i++) {
          var b = blobs[i], r = b.r * easeOut(b.size) / SCALE;
          bx[i] = b.x / SCALE; by[i] = b.y / SCALE;
          rr[i] = r * r * (1 + 0.08 * Math.sin(b.wob * 2));
        }
        var cols = blobs.map(function (b) { return p.c[b.c % p.c.length]; });
        var halo = calm() ? 0.3 : 0.45;
        var o = 0;
        for (var y = 0; y < sh; y++) {
          var shadeY = 0.75 + 0.35 * (y / sh); // the lamp is a little brighter at the bottom
          var bgR = p.bg[0] * shadeY, bgG = p.bg[1] * shadeY, bgB = p.bg[2] * shadeY;
          for (var x = 0; x < sw; x++) {
            var f = 0, cr = 0, cg = 0, cb = 0;
            for (i = 0; i < n; i++) {
              var dx = x - bx[i], dy = y - by[i];
              var w = rr[i] / (dx * dx + dy * dy + 1);
              f += w; cr += w * cols[i][0]; cg += w * cols[i][1]; cb += w * cols[i][2];
            }
            if (f > 0) { cr /= f; cg /= f; cb /= f; }
            var inside = f < 0.9 ? 0 : f > 1.1 ? 1 : (f - 0.9) / 0.2;
            var h = Math.min(1, f) * halo;
            var lit = 0.8 + 0.4 * Math.min(1, (f - 1) * 0.6);
            var outR = bgR + cr * h, outG = bgG + cg * h, outB = bgB + cb * h;
            data[o] = outR + (Math.min(255, cr * lit) - outR) * inside;
            data[o + 1] = outG + (Math.min(255, cg * lit) - outG) * inside;
            data[o + 2] = outB + (Math.min(255, cb * lit) - outB) * inside;
            data[o + 3] = 255;
            o += 4;
          }
        }
        sg.putImageData(img, 0, 0);
        g.imageSmoothingEnabled = true;
        if ("imageSmoothingQuality" in g) g.imageSmoothingQuality = "high";
        g.drawImage(small, 0, 0, W, H);
        g.globalCompositeOperation = "lighter";
        rings.forEach(function (rg) {
          var f = rg.age / 2.4, c = p.c[0];
          g.strokeStyle = "rgba(" + Math.round(c[0]) + "," + Math.round(c[1]) + "," + Math.round(c[2]) + "," + (0.45 * (1 - f)) + ")";
          g.lineWidth = 10 * unit() * (1 - f) + 2;
          g.beginPath(); g.arc(rg.x, rg.y, easeOut(f) * 220 * unit(), 0, TAU); g.stroke();
        });
        sparks.forEach(function (s) {
          var c = p.c[s.c % p.c.length], f = 1 - s.age / s.life, sz = 10 * unit() * (0.5 + f);
          var hue = rgbHue(c);
          g.globalAlpha = f;
          g.drawImage(glow(hue, sat(), light()), s.x - sz, s.y - sz, sz * 2, sz * 2);
        });
        g.globalAlpha = 1;
        g.globalCompositeOperation = "source-over";
      }
    };
  }
  function rgbHue(c) {
    var r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    if (!d) return 0;
    var h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return (h * 60 + 360) % 360;
  }

  /* =====================================================================
     Activity 5: Fish Tank
     ===================================================================== */
  function FishTank(activity) {
    var fish = [], weeds = [], bubbles = [], food = [], pebbles = [], pictures = picturesFor(activity);
    // The background picture (config.js fishBackground), used in every mode (SG).
    // Calm mode dims it a little more. The drawn tank only shows if there is no picture.
    var photo = null, photoFailed = false;
    if (cfg.fishBackground) {
      photo = new Image();
      photo.onerror = function () { photoFailed = true; };
      photo.src = cfg.fishBackground;
    }
    function usePhoto() { return ready(photo); }
    // While the picture is still loading, show plain water (not the drawn tank).
    function photoLoading() { return !!photo && !photoFailed && !ready(photo); }
    var sea = (cfg.fishPictures || []).map(function (c) {
      var img = new Image();
      img.src = c.src;
      return { img: img, kind: c.kind || "fish", size: c.size || 1, weight: c.weight == null ? 1 : c.weight, rare: !!c.rare };
    });
    // Which creatures can appear: the teacher's own pictures first, then the config.js pictures.
    function creatures() {
      var pics = pictures();
      if (pics.length) return pics.map(function (img) { return { img: img, kind: "fish", size: 1, weight: 1 }; });
      return sea;
    }
    // Pick one by weight, so a rare one (like the shark) only turns up now and then.
    function pickCreature(avoidRare, from) {
      var list = (from || creatures()).filter(function (c) {
        if (avoidRare && c.rare) return false;
        if (c.rare && fish.some(function (f) { return f.from === c && !f.leaving; })) return false; // one at a time
        if (c.kind === "jelly" && fish.filter(function (f) { return f.jelly; }).length >= 2) return false;
        return true;
      });
      if (!list.length) return null;
      var total = list.reduce(function (a, c) { return a + c.weight; }, 0), r = Math.random() * total;
      for (var i = 0; i < list.length; i++) { r -= list[i].weight; if (r <= 0) return list[i]; }
      return list[list.length - 1];
    }
    function creatureFish(c, n) {
      var f = makeFish(n, c ? c.img : null);
      if (c) {
        f.from = c;
        f.len = rand(80, 100) * unit() * (c.size || 1) * (sea.indexOf(c) >= 0 ? 1 : 0.8);
        f.jelly = c.kind === "jelly";
        if (f.jelly) { f.vx = rand(-6, 6); f.ty = rand(0.2, 0.6) * H; }
      }
      return f;
    }
    function maxVisitors() { return calm() ? 5 : 9; }
    // A touch brings a new fish: it pops in, swims around for a while, then swims away.
    function spawn(x, y) {
      var visitors = fish.filter(function (f) { return f.visitor && !f.leaving; });
      if (visitors.length >= maxVisitors()) leave(visitors[0]); // the one that came first swims off
      var f = creatureFish(pickCreature(false), fish.length);
      f.x = x; f.y = clamp(y, H * 0.08, H * 0.8);
      f.vx = rand(-20, 20); f.vy = 0;
      f.visitor = true; f.age = 0; f.stay = rand(12, 20); f.grow = 0; f.excite = 1;
      newTarget(f);
      fish.push(f);
      if (f.from && f.from.rare) announce("A shark is visiting!");
    }
    function leave(f) {
      f.leaving = true;
      f.tx = f.x < W / 2 ? -f.len * 2 : W + f.len * 2;
      f.ty = f.y + rand(-40, 40) * unit();
    }
    var COLOURS = [ [28, 95], [48, 95], [200, 85], [330, 80], [270, 70], [160, 70], [12, 90] ];
    function makeFish(i, pic) {
      var c = COLOURS[i % COLOURS.length];
      return {
        x: rand(0.15, 0.85) * W, y: rand(0.15, 0.75) * H, vx: rand(-30, 30), vy: 0,
        tx: rand(0.1, 0.9) * W, ty: rand(0.12, 0.78) * H,
        len: rand(70, 120) * unit() * (pic ? 1.25 : 1), hue: c[0] + rand(-8, 8), sat: c[1],
        tail: rand(0, TAU), excite: 0, face: 1, pause: 0, stripes: Math.random() < 0.6, pic: pic || null
      };
    }
    function setup() {
      var count = calm() ? 5 : 7, pics = pictures(), i;
      fish = [];
      if (pics.length) { // the teacher's pictures swim with a few of SG's fish (drawn fish only if there are none)
        var mates = Math.min(3, count);
        for (i = 0; i < mates; i++) fish.push(sea.length ? creatureFish(pickCreature(true, sea), i) : makeFish(i, null));
        for (i = mates; i < count; i++) {
          var p = makeFish(i, pics[(i - mates) % pics.length]);
          p.len = rand(90, 130) * unit();
          fish.push(p);
        }
      } else if (sea.length) { // three fish live in the tank; touches bring visitors
        for (i = 0; i < 3; i++) fish.push(creatureFish(pickCreature(true), i));
      } else {
        for (i = 0; i < count; i++) fish.push(makeFish(i, null));
      }
      weeds = [];
      for (i = 0; i < 9; i++) weeds.push({ x: rand(0.03, 0.97), h: rand(0.18, 0.42), ph: rand(0, TAU), hue: rand(95, 150), w: rand(10, 18) });
      pebbles = [];
      for (i = 0; i < 40; i++) pebbles.push({ x: rand(0, 1), y: rand(0.905, 1), r: rand(3, 9), l: rand(55, 80) });
    }
    function newTarget(f) { f.tx = rand(0.08, 0.92) * W; f.ty = rand(0.1, 0.8) * H; }
    function stir(x, y, all) {
      // Every fish wiggles. Fish near the touch swim over to look; the rest dart to a new spot.
      fish.forEach(function (f) {
        if (f.leaving) return;
        var dx = f.x - x, dy = f.y - y, d = Math.sqrt(dx * dx + dy * dy);
        f.excite = 1;
        f.pause = 0;
        if (!all && d < Math.min(W, H) * 0.55) { f.tx = x + rand(-60, 60) * unit(); f.ty = y + rand(-40, 40) * unit(); }
        else newTarget(f);
      });
    }
    function blowBubbles(x, y, n) {
      for (var i = 0; i < n; i++) bubbles.push({ x: x + rand(-10, 10), y: y, r: rand(3, 8) * unit() + 1, vy: rand(40, 80), ph: rand(0, TAU) });
      if (bubbles.length > 120) bubbles.splice(0, bubbles.length - 120);
    }
    function drawFish(g, f, time) {
      var L = f.len * (f.grow == null ? 1 : easeOut(f.grow)), wig = Math.sin(f.tail) * (0.14 + f.excite * 0.16);
      var angle = clamp(Math.atan2(f.vy, Math.abs(f.vx) + 1), -0.45, 0.45);
      if (usePhoto()) { // a soft light halo keeps fish easy to see against a busy reef
        g.globalAlpha = 0.45;
        g.drawImage(glow(195, 60, 80), f.x - L * 0.85, f.y - L * 0.6, L * 1.7, L * 1.2);
        g.globalAlpha = 1;
      }
      if (f.jelly && ready(f.pic)) { // a jellyfish pulses gently up and down, never flips
        var pulse = Math.sin(f.tail * 0.5);
        var jw = L * 0.75 * (1 - pulse * 0.05), jh = L * 0.75 * f.pic.naturalHeight / f.pic.naturalWidth * (1 + pulse * 0.06);
        g.save();
        g.translate(f.x, f.y);
        g.rotate(clamp(f.vx * 0.004, -0.15, 0.15));
        g.drawImage(f.pic, -jw / 2, -jh * 0.3, jw, jh);
        g.restore();
        return;
      }
      g.save();
      g.translate(f.x, f.y);
      g.scale(f.face, 1);
      g.rotate(angle);
      if (f.pic && ready(f.pic)) {
        // A picture fish wiggles by gently bending side to side.
        g.rotate(wig * 0.35);
        var s = L, ar = f.pic.naturalWidth / f.pic.naturalHeight;
        var w = ar >= 1 ? s : s * ar, h = ar >= 1 ? s / ar : s;
        g.scale(1, 1 + Math.sin(f.tail * 0.5) * 0.03);
        g.drawImage(f.pic, -w / 2, -h / 2, w, h);
        g.restore();
        return;
      }
      var S = calm() ? Math.round(f.sat * 0.65) : f.sat, Lt = calm() ? 52 : 58;
      var main = "hsl(" + Math.round(f.hue) + "," + S + "%," + Lt + "%)";
      var dark = "hsl(" + Math.round(f.hue) + "," + S + "%," + (Lt - 18) + "%)";
      var lightC = "hsl(" + Math.round(f.hue + 10) + "," + S + "%," + (Lt + 18) + "%)";
      var tailY = wig * L;            // the tail swings
      var midY = wig * L * 0.25;      // the body bends a little too
      // tail fin
      g.fillStyle = dark;
      g.beginPath();
      g.moveTo(-L * 0.32, midY * 1.6);
      g.quadraticCurveTo(-L * 0.5, tailY * 0.8 - L * 0.05, -L * 0.62, tailY - L * 0.2);
      g.quadraticCurveTo(-L * 0.54, tailY, -L * 0.62, tailY + L * 0.2);
      g.quadraticCurveTo(-L * 0.5, tailY * 0.8 + L * 0.05, -L * 0.32, midY * 1.6);
      g.fill();
      // top fin
      g.beginPath();
      g.moveTo(L * 0.12, -L * 0.2);
      g.quadraticCurveTo(-L * 0.05, -L * 0.42, -L * 0.2, -L * 0.16 + midY);
      g.closePath();
      g.fill();
      // body
      var grad = g.createLinearGradient(0, -L * 0.25, 0, L * 0.25);
      grad.addColorStop(0, lightC);
      grad.addColorStop(0.55, main);
      grad.addColorStop(1, dark);
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(L * 0.42, 0);
      g.bezierCurveTo(L * 0.36, -L * 0.26, -L * 0.12, -L * 0.28 + midY, -L * 0.34, midY * 1.6);
      g.bezierCurveTo(-L * 0.12, L * 0.26 + midY, L * 0.36, L * 0.24, L * 0.42, 0);
      g.fill();
      if (usePhoto()) { g.strokeStyle = "rgba(8,20,40,0.75)"; g.lineWidth = Math.max(2, L * 0.025); g.stroke(); }
      if (f.stripes) {
        g.save();
        g.clip();
        g.fillStyle = "rgba(255,255,255,0.55)";
        [0.08, -0.12].forEach(function (sx) {
          g.beginPath();
          g.ellipse(L * sx, midY * 0.5, L * 0.035, L * 0.3, 0, 0, TAU);
          g.fill();
        });
        g.restore();
      }
      // side fin, flapping
      g.fillStyle = dark;
      g.beginPath();
      g.ellipse(L * 0.08, L * 0.07, L * 0.1, L * 0.045, 0.6 + Math.sin(f.tail * 1.3) * 0.4, 0, TAU);
      g.fill();
      // eye
      g.fillStyle = "#fff";
      g.beginPath(); g.arc(L * 0.25, -L * 0.05, L * 0.065, 0, TAU); g.fill();
      g.fillStyle = "#101820";
      g.beginPath(); g.arc(L * 0.27, -L * 0.05, L * 0.035, 0, TAU); g.fill();
      g.fillStyle = "rgba(255,255,255,0.9)";
      g.beginPath(); g.arc(L * 0.28, -L * 0.065, L * 0.012, 0, TAU); g.fill();
      g.restore();
    }
    return {
      start: function () { setup(); },
      resize: function () { setup(); },
      down: function (id, x, y) {
        stir(x, y, false);
        spawn(x, y);
        food.push({ x: x, y: y, age: 0 });
        blowBubbles(x, y, calm() ? 4 : 8);
        chime(noteFreq(rand(4, 10)), { gain: 0.2, bend: 0.6, decay: 1.1 });
        announceSometimes("A new fish swims in.");
      },
      move: function () {},
      up: function () {},
      dwell: function (x, y) { this.down(null, x, y); },
      press: function () {
        stir(0, 0, true);
        var sx = rand(0.2, 0.8) * W, sy = rand(0.2, 0.7) * H;
        spawn(sx, sy);
        food.push({ x: sx, y: sy, age: 0 });
        blowBubbles(sx, sy, calm() ? 6 : 12);
        arpeggio(Math.floor(rand(3, 7)), 3, 0.11, { gain: 0.14, bend: 0.7, decay: 1 });
        announceSometimes("A new fish swims in.");
      },
      update: function (dt) {
        for (var v = fish.length - 1; v >= 0; v--) {
          var vf = fish[v];
          if (vf.grow != null) vf.grow = Math.min(1, vf.grow + dt * 1.6);
          if (!vf.visitor) continue;
          vf.age += dt;
          if (!vf.leaving && vf.age > vf.stay) leave(vf);
          if (vf.leaving && (vf.x < -vf.len * 1.2 || vf.x > W + vf.len * 1.2 || vf.y < -vf.len * 1.5)) fish.splice(v, 1);
        }
        fish.forEach(function (f) {
          f.excite = Math.max(0, f.excite - dt / 3);
          if (f.jelly) { // drifts slowly; a touch makes it pulse and push upwards
            f.tail += dt * (2.2 + f.excite * 6);
            var push = Math.max(0, Math.sin(f.tail * 0.5)) * (14 + f.excite * 60) * unit();
            f.vy += (-push + 9 * unit()) * dt;
            f.vy *= 1 - dt * 0.8;
            f.vx += ((f.tx - f.x) * 0.02 - f.vx) * dt * 0.5;
            f.x += f.vx * dt; f.y += f.vy * dt;
            if (f.leaving) { f.vy -= 30 * unit() * dt; return; } // floats away upwards
            if (f.y < H * 0.08) f.vy = Math.abs(f.vy) * 0.5;
            f.y = clamp(f.y, H * 0.06, H * 0.7);
            return;
          }
          var dx = f.tx - f.x, dy = f.ty - f.y, d = Math.sqrt(dx * dx + dy * dy) + 0.001;
          if (d < 30 * unit() && !f.leaving) {
            f.pause += dt;
            if (f.pause > rand(1, 4)) { f.pause = 0; newTarget(f); }
          }
          var speed = (40 + f.excite * 170) * unit();
          var want = d < 30 * unit() && !f.leaving ? 0 : speed;
          var ax = (dx / d * want - f.vx) * (1.2 + f.excite * 2.5);
          var ay = (dy / d * want * 0.6 - f.vy) * (1.2 + f.excite * 2.5);
          f.vx += ax * dt; f.vy += ay * dt;
          f.x += f.vx * dt; f.y += f.vy * dt;
          f.y = clamp(f.y, H * 0.06, H * 0.85);
          // turn round smoothly (the fish squashes, then faces the other way)
          var faceTo = f.vx >= 0 ? 1 : -1;
          if (Math.abs(f.vx) > 4) f.face += (faceTo - f.face) * Math.min(1, dt * 5);
          var sp = Math.sqrt(f.vx * f.vx + f.vy * f.vy) / unit();
          f.tail += dt * (3 + sp * 0.05 + f.excite * 12);
        });
        if (Math.random() < dt * 0.6) blowBubbles(W * 0.88, H * 0.92, 1); // the bubbler in the corner
        for (var i = bubbles.length - 1; i >= 0; i--) {
          var b = bubbles[i];
          b.ph += dt * 3; b.y -= b.vy * dt * unit(); b.x += Math.sin(b.ph) * 12 * dt;
          if (b.y < -10) bubbles.splice(i, 1);
        }
        for (i = food.length - 1; i >= 0; i--) { food[i].age += dt; if (food[i].age > 1.6) food.splice(i, 1); }
      },
      draw: function (g, time) {
        if (usePhoto()) {
          // Fill the screen with the picture (cropped, never stretched).
          var k = Math.max(W / photo.naturalWidth, H / photo.naturalHeight);
          var pw = photo.naturalWidth * k, ph = photo.naturalHeight * k;
          g.drawImage(photo, (W - pw) / 2, (H - ph) / 2, pw, ph);
          // Soften the busy reef with a little water colour so the fish stand out.
          var veil = g.createLinearGradient(0, 0, 0, H);
          var c = calm() ? 0.14 : 0;
          veil.addColorStop(0, "rgba(10,70,110," + (0.08 + c) + ")");
          veil.addColorStop(0.5, "rgba(10,70,110," + (0.22 + c) + ")");
          veil.addColorStop(1, "rgba(6,40,70," + (0.42 + c) + ")");
          g.fillStyle = veil;
          g.fillRect(0, 0, W, H);
        } else {
          var bg = g.createLinearGradient(0, 0, 0, H);
          bg.addColorStop(0, calm() ? "#1a5470" : "#1b6f95");
          bg.addColorStop(0.6, calm() ? "#0f3a55" : "#0f4a6e");
          bg.addColorStop(1, "#082338");
          g.fillStyle = bg;
          g.fillRect(0, 0, W, H);
        }
        if (!usePhoto() && !photoLoading()) {
          // soft moving light on the water
          g.globalCompositeOperation = "lighter";
          g.fillStyle = "rgba(160,220,255," + (calm() ? 0.03 : 0.05) + ")";
          for (var k = 0; k < 6; k++) {
            g.beginPath();
            g.ellipse((k / 6 + Math.sin(time * 0.15 + k) * 0.05) * W, H * (0.08 + 0.05 * Math.sin(time * 0.2 + k * 2)),
                      W * 0.09, H * 0.025, 0, 0, TAU);
            g.fill();
          }
          g.globalCompositeOperation = "source-over";
          // sand and pebbles
          g.fillStyle = "#c8a66b";
          g.beginPath();
          g.moveTo(0, H);
          for (var x = 0; x <= W; x += W / 20) g.lineTo(x, H * 0.91 - Math.sin(x / W * 4) * H * 0.015);
          g.lineTo(W, H);
          g.fill();
          pebbles.forEach(function (p) {
            g.fillStyle = "hsl(30,25%," + p.l + "%)";
            g.beginPath(); g.ellipse(p.x * W, p.y * H, p.r * unit() + 2, (p.r * unit() + 2) * 0.7, 0, 0, TAU); g.fill();
          });
          // swaying water plants
          weeds.forEach(function (w) {
            var x0 = w.x * W, y0 = H * 0.93, h = w.h * H, sw2 = Math.sin(time * 0.8 + w.ph) * h * 0.12;
            g.strokeStyle = "hsl(" + Math.round(w.hue) + "," + (calm() ? 35 : 55) + "%,34%)";
            g.lineWidth = w.w * unit() + 3;
            g.lineCap = "round";
            g.beginPath();
            g.moveTo(x0, y0);
            g.bezierCurveTo(x0 + sw2, y0 - h * 0.35, x0 - sw2, y0 - h * 0.7, x0 + sw2 * 1.4, y0 - h);
            g.stroke();
          });
        }
        // where the touch was: a gentle ripple
        food.forEach(function (fd) {
          var f = fd.age / 1.6;
          g.strokeStyle = "rgba(220,245,255," + (0.5 * (1 - f)) + ")";
          g.lineWidth = 3;
          g.beginPath(); g.arc(fd.x, fd.y, easeOut(f) * 70 * unit() + 6, 0, TAU); g.stroke();
        });
        fish.forEach(function (f) { drawFish(g, f, time); });

        g.lineWidth = 1.5;
        bubbles.forEach(function (b) { drawBubble(g, b.x, b.y, b.r * 1.3, 190, b.ph, 0.8); });
      }
    };
  }

  /* ---------- Soft whoosh and thump for Fireworks (filtered noise, never loud) ---------- */
  var noiseBuf = null;
  function noise() {
    if (noiseBuf || !actx) return noiseBuf;
    noiseBuf = actx.createBuffer(1, actx.sampleRate * 2, actx.sampleRate);
    var d = noiseBuf.getChannelData(0);
    for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
  }
  // kind "whoosh": a soft rising hiss; kind "thump": a gentle low pop
  function softNoise(kind, gain) {
    if (!audioReady() || !noise()) return;
    var t = actx.currentTime, src = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain();
    src.buffer = noiseBuf;
    var len = kind === "whoosh" ? 0.9 : 0.7;
    if (kind === "whoosh") {
      f.type = "bandpass"; f.Q.value = 1.2;
      f.frequency.setValueAtTime(500, t);
      f.frequency.exponentialRampToValueAtTime(2600, t + len);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(gain, t + len * 0.7);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    } else {
      f.type = "lowpass"; f.frequency.value = 380;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(gain, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    }
    src.connect(f); f.connect(g); g.connect(master); g.connect(echo);
    src.start(t, Math.random()); src.stop(t + len + 0.05);
    if (kind === "thump") { // a low round tone under the pop
      var o = actx.createOscillator(), og = actx.createGain();
      o.frequency.setValueAtTime(110, t);
      o.frequency.exponentialRampToValueAtTime(55, t + 0.4);
      og.gain.setValueAtTime(0.0001, t);
      og.gain.linearRampToValueAtTime(gain * 0.9, t + 0.015);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      o.connect(og); og.connect(master);
      o.start(t); o.stop(t + 0.55);
    }
  }

  /* ---------- Big fireworks sounds (regular mode): whistle, bang with echo, crackle ----------
     Built from noise like real fireworks, so there are no sound files to licence.
     Your own recordings can be used instead: see fireworksSounds in config.js. */
  var fwBus = null, fwVerb = null, fwFiles = {};
  function fireworksBus() {
    if (fwBus || !actx) return fwBus;
    // A firm limiter so the bangs are exciting but never painfully loud.
    var lim = actx.createDynamicsCompressor();
    lim.threshold.value = -20; lim.knee.value = 6; lim.ratio.value = 12;
    lim.attack.value = 0.002; lim.release.value = 0.25;
    var out = actx.createGain();
    out.gain.value = 1.0;
    lim.connect(out); out.connect(master);
    fwBus = lim;
    // Outdoor echo: a long, dark, decaying tail like a bang rolling round buildings.
    fwVerb = actx.createConvolver();
    var len = Math.round(actx.sampleRate * 2.8), ir = actx.createBuffer(2, len, actx.sampleRate);
    for (var ch = 0; ch < 2; ch++) {
      var d = ir.getChannelData(ch), lp = 0;
      for (var i = 0; i < len; i++) {
        var t = i / actx.sampleRate;
        lp += ((Math.random() * 2 - 1) - lp) * 0.08; // darker tail
        var slap = t > 0.32 && t < 0.38 ? 2.2 : 1;   // one clear echo off a wall
        d[i] = lp * Math.pow(1 - i / len, 3.2) * slap;
      }
    }
    fwVerb.buffer = ir;
    var vg = actx.createGain();
    vg.gain.value = 0.55;
    fwVerb.connect(vg); vg.connect(lim);
    // Optional recordings from config.js
    var files = cfg.fireworksSounds || {};
    Object.keys(files).forEach(function (k) {
      if (!files[k] || !window.fetch) return;
      fetch(files[k]).then(function (r) { return r.arrayBuffer(); }).then(function (data) {
        return new Promise(function (ok, bad) { var p = actx.decodeAudioData(data, ok, bad); if (p && p.then) p.then(ok, bad); });
      }).then(function (buf) { fwFiles[k] = buf; }).catch(function () { /* use the built-in sound */ });
    });
    return fwBus;
  }
  function fwNoise(t, dur, filterType, f0, f1, gain, attack, toVerb) {
    var src = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain();
    src.buffer = noise();
    f.type = filterType;
    f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(fwBus);
    if (toVerb) g.connect(fwVerb);
    src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.05);
  }
  function playFile(buf, gain) {
    var s = actx.createBufferSource(), g = actx.createGain();
    s.buffer = buf; g.gain.value = gain;
    s.connect(g); g.connect(fwBus);
    s.start();
  }
  function bigFirework(kind, opts) {
    if (!audioReady() || !noise() || !fireworksBus()) return;
    opts = opts || {};
    var t = actx.currentTime + 0.01;
    if (fwFiles[kind]) { playFile(fwFiles[kind], 0.9); return; }
    if (kind === "launch") {
      // a rising whistle with a rushing hiss
      var dur = opts.dur || 1.1, o = actx.createOscillator(), og = actx.createGain(), vib = actx.createOscillator(), vg = actx.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(rand(700, 900), t);
      o.frequency.exponentialRampToValueAtTime(rand(1900, 2500), t + dur);
      vib.frequency.value = 22; vg.gain.value = 18;
      vib.connect(vg); vg.connect(o.frequency);
      og.gain.setValueAtTime(0.0001, t);
      og.gain.linearRampToValueAtTime(0.05, t + 0.15);
      og.gain.setValueAtTime(0.05, t + dur * 0.8);
      og.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(og); og.connect(fwBus);
      o.start(t); vib.start(t); o.stop(t + dur + 0.05); vib.stop(t + dur + 0.05);
      fwNoise(t, dur, "bandpass", 1200, 4000, 0.12, dur * 0.6, false);
      return;
    }
    if (kind === "bang") {
      var big = opts.style === "willow" ? 0.8 : 1;
      // the crack: very fast, bright, then dark
      fwNoise(t, 0.6, "lowpass", 7000, 180, 0.9 * big, 0.003, true);
      // the boom you feel
      var b = actx.createOscillator(), bg = actx.createGain();
      b.frequency.setValueAtTime(rand(75, 95), t);
      b.frequency.exponentialRampToValueAtTime(38, t + 0.6);
      bg.gain.setValueAtTime(0.0001, t);
      bg.gain.linearRampToValueAtTime(0.75 * big, t + 0.008);
      bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
      b.connect(bg); bg.connect(fwBus); bg.connect(fwVerb);
      b.start(t); b.stop(t + 0.85);
      // rumbling tail
      fwNoise(t + 0.05, 1.8, "lowpass", 400, 120, 0.25 * big, 0.08, true);
      // crackle: lots of tiny pops as the stars burn
      var pops = opts.style === "willow" ? 70 : opts.style === "globe" ? 45 : 25;
      var start = opts.style === "willow" ? 0.5 : 0.35, spread = opts.style === "willow" ? 2.2 : 1.3;
      if (fwFiles.crackle) { setTimeout(function () { playFile(fwFiles.crackle, 0.7); }, start * 1000); return; }
      for (var i = 0; i < pops; i++) {
        var pt = t + start + Math.pow(Math.random(), 0.8) * spread;
        fwNoise(pt, rand(0.006, 0.02), "highpass", rand(1800, 4500), rand(1800, 4500), rand(0.05, 0.2), 0.001, i % 4 === 0);
      }
      if (opts.style === "willow") fwNoise(t + 0.4, 2.4, "highpass", 5000, 3000, 0.05, 0.6, false); // sizzle
    }
  }

  /* =====================================================================
     Activity 6: Fireworks (soft glowing bursts: no strobing, no screen flashes)
     ===================================================================== */
  function Fireworks() {
    var rockets = [], sparks = [], stars = [], hills = [];
    var STYLES = ["globe", "ring", "willow", "twotone"];
    function maxShows() { return calm() ? 2 : 5; }
    function launch(tx, ty) {
      if (rockets.length + countBursts() >= maxShows() + 2) return; // keep the sky calm, however fast the presses
      ty = clamp(ty, H * 0.12, H * 0.7);
      var x0 = clamp(tx + rand(-80, 80) * unit(), W * 0.05, W * 0.95);
      var dur = calm() ? 1.6 : 1.1;
      rockets.push({ x0: x0, y0: H + 10, x: x0, y: H + 10, tx: tx, ty: ty, t: 0, dur: dur, hue: rand(0, 360), trail: [] });
      if (calm()) softNoise("whoosh", 0.05); else bigFirework("launch", { dur: dur });
    }
    var burstIds = 0, liveBursts = {};
    function countBursts() { return Object.keys(liveBursts).length; }
    function burst(r) {
      var style = pick(STYLES), id = ++burstIds, n = calm() ? 40 : 70;
      var hue2 = (r.hue + rand(60, 180)) % 360;
      var speed = rand(170, 240) * unit() * (calm() ? 0.75 : 1);
      liveBursts[id] = n;
      for (var i = 0; i < n; i++) {
        var a = i / n * TAU + rand(-0.05, 0.05), v = speed;
        if (style === "globe") v = speed * Math.sqrt(Math.random());
        if (style === "willow") v = speed * rand(0.5, 0.9);
        sparks.push({
          x: r.x, y: r.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
          hue: style === "twotone" && i % 2 ? hue2 : r.hue, age: 0,
          life: style === "willow" ? rand(2.6, 3.4) : rand(1.6, 2.3), fall: style === "willow" ? 1.7 : 1,
          drag: style === "ring" ? 1.6 : 1.1, id: id, tw: rand(0, TAU)
        });
      }
      if (calm()) { // calm mode keeps the soft sounds
        softNoise("thump", 0.06);
        chime(noteFreq(12 - (r.y / H) * 9), { gain: 0.1, decay: 2.2, delay: 0.08 });
      } else {
        bigFirework("bang", { style: style });
      }
      announceSometimes("Fireworks!");
    }
    return {
      start: function () {
        stars = [];
        for (var i = 0; i < 80; i++) stars.push({ x: Math.random(), y: Math.random() * 0.8, s: rand(0.6, 1.8), p: rand(0, TAU) });
        hills = [];
        for (i = 0; i <= 12; i++) hills.push(rand(0.86, 0.93));
        rockets = []; sparks = []; liveBursts = {};
      },
      down: function (id, x, y) { launch(x, y); },
      move: function () {},
      up: function () {},
      dwell: function (x, y) { launch(x, y); },
      press: function () { launch(rand(0.15, 0.85) * W, rand(0.15, 0.45) * H); },
      update: function (dt) {
        for (var i = rockets.length - 1; i >= 0; i--) {
          var r = rockets[i];
          r.t += dt;
          var f = easeOut(r.t / r.dur);
          r.x = r.x0 + (r.tx - r.x0) * f;
          r.y = r.y0 + (r.ty - r.y0) * f;
          r.trail.push({ x: r.x, y: r.y });
          if (r.trail.length > 14) r.trail.shift();
          if (r.t >= r.dur) { burst(r); rockets.splice(i, 1); }
        }
        var g = 60 * unit();
        for (i = sparks.length - 1; i >= 0; i--) {
          var s = sparks[i];
          s.age += dt;
          s.vx *= 1 - dt * s.drag; s.vy = s.vy * (1 - dt * s.drag) + g * s.fall * dt;
          s.x += s.vx * dt; s.y += s.vy * dt;
          if (s.age > s.life) {
            sparks.splice(i, 1);
            if (--liveBursts[s.id] <= 0) delete liveBursts[s.id];
          }
        }
        stars.forEach(function (st) { st.p += dt * 0.5; });
      },
      draw: function (g, time) {
        var bg = g.createLinearGradient(0, 0, 0, H);
        bg.addColorStop(0, "#03040f");
        bg.addColorStop(0.7, "#0b1030");
        bg.addColorStop(1, "#141a40");
        g.fillStyle = bg;
        g.fillRect(0, 0, W, H);
        g.fillStyle = "#fff";
        stars.forEach(function (st) {
          g.globalAlpha = 0.35 + 0.25 * Math.sin(st.p); // slow twinkle
          g.fillRect(st.x * W, st.y * H, st.s, st.s);
        });
        g.globalAlpha = 1;
        g.globalCompositeOperation = "lighter";
        var S = sat(), Li = light();
        rockets.forEach(function (r) {
          r.trail.forEach(function (p, i) {
            var a = (i + 1) / r.trail.length, sz = 6 * unit() * a + 2;
            g.globalAlpha = a * 0.7;
            g.drawImage(glow(40, 80, 65), p.x - sz, p.y - sz, sz * 2, sz * 2);
          });
        });
        // Each spark is a soft glow with a short tail. Brightness is capped so a burst
        // never lights up the whole screen.
        var cap = calm() ? 0.55 : 0.8;
        for (var i = 0; i < sparks.length; i++) {
          var s = sparks[i], f = 1 - s.age / s.life;
          var a = Math.min(1, f * 1.4, s.age / 0.2) * cap * (0.85 + 0.15 * Math.sin(s.tw + s.age * 4)); // fades in, never pops on
          var sz = (7 * unit() + 2) * (0.6 + 0.4 * f);
          var img = glow(s.hue, S, Li);
          g.globalAlpha = a;
          g.drawImage(img, s.x - sz, s.y - sz, sz * 2, sz * 2);
          g.globalAlpha = a * 0.4;
          g.drawImage(img, s.x - s.vx * 0.06 - sz * 0.7, s.y - s.vy * 0.06 - sz * 0.7, sz * 1.4, sz * 1.4);
        }
        g.globalAlpha = 1;
        g.globalCompositeOperation = "source-over";
        // hills along the bottom
        g.fillStyle = "#070a1c";
        g.beginPath();
        g.moveTo(0, H);
        for (var k = 0; k < hills.length; k++) g.lineTo(k / (hills.length - 1) * W, hills[k] * H);
        g.lineTo(W, H);
        g.fill();
      }
    };
  }

  /* =====================================================================
     Activity 4: Look and Bloom
     ===================================================================== */
  function LookAndBloom(activity) {
    var flowers = [], flies = [], pictures = picturesFor(activity);
    var HUES = [330, 285, 200, 45, 15, 165];
    function bloom(x, y) {
      var max = calm() ? 10 : 18;
      var alive = flowers.filter(function (f) { return !f.leaving; });
      if (alive.length >= max) alive[0].leaving = true; // the oldest fades away
      var hue = pick(HUES) + rand(-10, 10);
      flowers.push({ x: x, y: y, size: rand(48, 80) * unit(), hue: hue, petals: Math.floor(rand(5, 9)),
                     spin: rand(-0.4, 0.4), age: 0, ph: rand(0, TAU), fade: 1, leaving: false,
                     pic: pictures().length ? pick(pictures()) : null });
      arpeggio(Math.floor(rand(5, 9)), 3, 0.12, { gain: 0.14, decay: 2 });
      var names = { 330: "pink", 285: "purple", 200: "blue", 45: "yellow", 15: "orange", 165: "green" };
      var nearest = HUES.reduce(function (a, b) { return Math.abs(b - hue) < Math.abs(a - hue) ? b : a; });
      announceSometimes("A " + names[nearest] + " flower opened.");
    }
    function freeSpot() { // somewhere away from the other flowers
      var best = null, bestD = -1;
      for (var i = 0; i < 14; i++) {
        var x = rand(0.12, 0.88) * W, y = rand(0.15, 0.8) * H, d = 1e9;
        flowers.forEach(function (f) { d = Math.min(d, (f.x - x) * (f.x - x) + (f.y - y) * (f.y - y)); });
        if (d > bestD) { bestD = d; best = [x, y]; }
      }
      return best;
    }
    function drawFlower(g, f, time) {
      var open = easeOut(f.age / 1.8);
      var sway = Math.sin(time * 0.6 + f.ph) * 0.06;
      var s = f.size * open;
      g.save();
      g.translate(f.x, f.y);
      g.rotate(sway + f.spin * open);
      g.globalAlpha = f.fade;
      // glow behind the flower
      g.globalCompositeOperation = "lighter";
      var gl = glow(f.hue, sat(), 45);
      g.drawImage(gl, -s * 2.2, -s * 2.2, s * 4.4, s * 4.4);
      g.globalCompositeOperation = "source-over";
      if (f.pic && ready(f.pic)) {
        g.drawImage(f.pic, -s * 1.1, -s * 1.1, s * 2.2, s * 2.2);
      } else {
        var L = calm() ? 60 : 66, S = calm() ? 55 : 85;
        for (var i = 0; i < f.petals; i++) {
          g.save();
          g.rotate(i / f.petals * TAU);
          var grad = g.createLinearGradient(0, 0, 0, -s);
          grad.addColorStop(0, "hsl(" + Math.round(f.hue) + "," + S + "%," + (L - 20) + "%)");
          grad.addColorStop(1, "hsl(" + Math.round(f.hue + 15) + "," + S + "%," + L + "%)");
          g.fillStyle = grad;
          g.beginPath();
          g.ellipse(0, -s * 0.55, s * 0.26, s * 0.55, 0, 0, TAU);
          g.fill();
          g.restore();
        }
        g.fillStyle = "hsl(45," + (calm() ? 60 : 95) + "%,62%)";
        g.beginPath(); g.arc(0, 0, s * 0.22, 0, TAU); g.fill();
      }
      g.restore();
    }
    return {
      start: function () {
        flies = [];
        for (var i = 0; i < 14; i++) flies.push({ x: rand(0, 1), y: rand(0.1, 0.9), vx: rand(-0.02, 0.02), vy: rand(-0.015, 0.015), p: rand(0, TAU) });
      },
      down: function (id, x, y) { bloom(x, y); },
      move: function () {},
      up: function () {},
      dwell: function (x, y) { bloom(x, y); },
      press: function () { var p = freeSpot(); bloom(p[0], p[1]); },
      update: function (dt) {
        for (var i = flowers.length - 1; i >= 0; i--) {
          var f = flowers[i];
          f.age += dt;
          if (f.age > 40) f.leaving = true;
          if (f.leaving) { f.fade -= dt / 3; if (f.fade <= 0) flowers.splice(i, 1); }
        }
        flies.forEach(function (fl) {
          fl.p += dt;
          fl.x += (fl.vx + Math.sin(fl.p * 0.7) * 0.01) * dt;
          fl.y += (fl.vy + Math.cos(fl.p * 0.5) * 0.008) * dt;
          if (fl.x < -0.05) fl.x = 1.05; if (fl.x > 1.05) fl.x = -0.05;
          if (fl.y < 0.05) fl.vy = Math.abs(fl.vy); if (fl.y > 0.92) fl.vy = -Math.abs(fl.vy);
        });
      },
      draw: function (g, time) {
        var bg = g.createLinearGradient(0, 0, 0, H);
        bg.addColorStop(0, "#071226");
        bg.addColorStop(0.7, "#0c1d2c");
        bg.addColorStop(1, "#0a2418");
        g.fillStyle = bg;
        g.fillRect(0, 0, W, H);
        // gentle hills
        g.fillStyle = "#08231a";
        g.beginPath();
        g.moveTo(0, H);
        for (var x = 0; x <= W; x += W / 24) g.lineTo(x, H * 0.9 - Math.sin(x / W * 5 + 1) * H * 0.03);
        g.lineTo(W, H);
        g.closePath();
        g.fill();
        g.globalCompositeOperation = "lighter";
        flies.forEach(function (fl) {
          var s = 9 * unit();
          g.globalAlpha = 0.35 + 0.3 * Math.sin(fl.p * 0.9); // slow, gentle twinkle
          g.drawImage(glow(60, 80, 60), fl.x * W - s, fl.y * H - s, s * 2, s * 2);
        });
        g.globalAlpha = 1;
        g.globalCompositeOperation = "source-over";
        flowers.forEach(function (f) { drawFlower(g, f, time); });
      }
    };
  }

  /* =====================================================================
     Snow Globe: you are inside the globe. Shake it (tap, switch, look, or
     shake the iPad) and the snow swirls. The more you shake, the more it
     snows. Every few shakes the sky changes or an animal comes to visit.
     All sounds are made by the computer (no sound files).
     ===================================================================== */
  function SnowGlobe() {
    var PIC = cfg.snowPictures || {};
    function img(src) { if (!src) return null; var i = new Image(); i.src = src; return i; }
    var cabinImg = img(PIC.cabin), snowmanImg = img(PIC.snowman);
    var ANIMALS = (PIC.animals && PIC.animals.length ? PIC.animals : [
      { kind: "reindeer" }, { kind: "fox" }, { kind: "owl" }, { kind: "bunny" }
    ]).map(function (a) {
      return { kind: a.kind || "picture", name: a.name || a.kind, say: a.say || ("A " + (a.name || a.kind) + " came to visit."), img: img(a.src), size: a.size || 1 };
    });
    var SKIES = [
      { name: "Starry night", say: "A starry night.", top: "#040820", mid: "#0d1b48", low: "#26407a", stars: 1, aurora: 0, hill: ["#dfe9f8", "#93a9d1"], far: "#5a6fa0", light: false },
      { name: "Northern lights", say: "Northern lights are dancing in the sky.", top: "#020d1a", mid: "#06263a", low: "#14405e", stars: 0.7, aurora: 1, hill: ["#d6ecf0", "#86aabb"], far: "#3f6a80", light: false },
      { name: "Pink sunset", say: "A pink sunset.", top: "#251a4d", mid: "#6b3c78", low: "#e0887c", stars: 0.25, aurora: 0, hill: ["#f8e6ee", "#c49dbd"], far: "#8c6a9c", light: false },
      { name: "Snowy day", say: "A snowy day.", top: "#2a5390", mid: "#4f80bf", low: "#93b5df", stars: 0, aurora: 0, hill: ["#ffffff", "#c4d6ee"], far: "#8fb0d8", light: true }
    ];
    var flakes = [], stars = [], trees = [], storm = 0.15, gust = 0, shakes = 0, discoveries = 0;
    var sky = 0, skyFrom = 0, skyT = 1, animal = -1, animalFrom = -1, animalT = 1;
    var wind = null, lastDrag = {}, beat = 0, wasStormy = false, held = {}, heldFor = 0;
    var sprite = null, shade = null, t0 = 0;
    function S() { return Math.min(W, H) / 700; }
    function maxFlakes() { return calm() ? 700 : 2000; }
    function cap() { return calm() ? 0.6 : 1; }
    function target() { return Math.round(maxFlakes() * (0.03 + 0.97 * Math.pow(storm, 1.6))); } // a light sprinkle up to a blizzard
    function horizon() { return H * 0.6; }
    function groundY(x) { return H * 0.76 + Math.sin(x / W * 5 + 0.6) * H * 0.025; }

    function makeSprites() {
      if (sprite) return;
      sprite = document.createElement("canvas"); sprite.width = sprite.height = 48;
      var g = sprite.getContext("2d"), gr = g.createRadialGradient(24, 24, 0, 24, 24, 24);
      gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.35, "rgba(250,252,255,0.9)");
      gr.addColorStop(0.7, "rgba(225,238,255,0.35)"); gr.addColorStop(1, "rgba(220,235,255,0)");
      g.fillStyle = gr; g.fillRect(0, 0, 48, 48);
      shade = document.createElement("canvas"); shade.width = shade.height = 48; // a soft outline so flakes show on a pale sky
      g = shade.getContext("2d"); gr = g.createRadialGradient(24, 24, 0, 24, 24, 24);
      gr.addColorStop(0, "rgba(30,60,110,0.55)"); gr.addColorStop(1, "rgba(30,60,110,0)");
      g.fillStyle = gr; g.fillRect(0, 0, 48, 48);
    }
    function newFlake(fromTop) {
      var z = Math.pow(Math.random(), 0.8) * 0.75 + 0.25;
      return { x: rand(0, W), y: fromTop ? rand(-60, -5) : rand(0, H), z: z, vx: 0, vy: (22 + 50 * z) * S(), ph: rand(0, TAU), spark: Math.random() < 0.28 };
    }

    /* ---- Shaking ---- */
    function shake(strength, dir) {
      var k = strength * (calm() ? 0.6 : 1), s = S();
      var before = storm;
      storm = Math.min(cap(), storm + (calm() ? 0.08 : 0.12) * strength);
      gust = clamp(gust + dir * 1.3 * k, -2.5, 2.5);
      flakes.forEach(function (f) {
        f.vx += dir * rand(30, 150) * s * f.z * k;
        f.vy -= rand(20, 160) * s * f.z * k;
      });
      // snow kicked up from the ground
      var extra = Math.min(Math.round((calm() ? 25 : 60) * strength), maxFlakes() - flakes.length);
      for (var i = 0; i < extra; i++) {
        var f = newFlake(false);
        f.y = rand(H * 0.7, H); f.vy = -rand(120, 360) * s * k; f.vx = dir * rand(20, 140) * s * k;
        flakes.push(f);
      }
      if (snowSound() === "bells") jingle(0.05 + 0.05 * strength, 3);
      else if (snowSound() === "music") chime(noteFreq(10 + Math.floor(rand(0, 4))), { gain: 0.07, decay: 2.6 });
      if (before < 0.68 && storm >= 0.68) announce(calm() ? "Lots of snow!" : "A blizzard!");
      else announceSometimes(storm > 0.4 ? "More snow!" : "The snow swirls around.");
      shakes++;
      if (shakes % 3 === 0) discover();
    }
    function discover() {
      if (discoveries++ % 2 === 0) {
        animalFrom = animal; animal = (animal + 1) % ANIMALS.length; animalT = 0;
        setTimeout(function () { announce(ANIMALS[animal].say); }, 1500);
      } else {
        skyFrom = sky; sky = (sky + 1) % SKIES.length; skyT = 0;
        setTimeout(function () { announce(SKIES[sky].say); }, 1500);
      }
    }

    /* ---- Sounds: wind, plus music box or sleigh bells ---- */
    function snowSound() { return settings.snowSound || "wind"; }
    function startWind() {
      if (wind || !audioReady() || !noise()) return;
      var src = actx.createBufferSource();
      src.buffer = noiseBuf; src.loop = true;
      var body = actx.createBiquadFilter(); body.type = "bandpass"; body.Q.value = 0.9; body.frequency.value = 420;
      var howl = actx.createBiquadFilter(); howl.type = "bandpass"; howl.Q.value = 7; howl.frequency.value = 760;
      var soft = actx.createBiquadFilter(); soft.type = "lowpass"; soft.frequency.value = 1800;
      var howlG = actx.createGain(), out = actx.createGain();
      howlG.gain.value = 0.3; out.gain.value = 0.0001;
      src.connect(body); body.connect(soft);
      src.connect(howl); howl.connect(howlG); howlG.connect(soft);
      soft.connect(out); out.connect(master);
      src.start();
      wind = { src: src, body: body, howl: howl, howlG: howlG, out: out, drift: 0, driftV: 0 };
    }
    // level 0 is a soft whisper of wind, level 1 is a howling blizzard
    function setWind(level, dt) {
      if (!wind) return;
      var t = actx.currentTime;
      wind.driftV = (wind.driftV + rand(-1, 1) * dt * 2) * (1 - dt * 0.8);
      wind.drift = clamp(wind.drift + wind.driftV * dt, -1, 1);
      var f = (calm() ? 260 : 300) + (calm() ? 500 : 1000) * level + 120 * wind.drift * (0.4 + level);
      wind.body.frequency.setTargetAtTime(f, t, 0.2);
      wind.howl.frequency.setTargetAtTime(f * 1.8 + 150 * wind.drift * level, t, 0.25);
      wind.howlG.gain.setTargetAtTime(0.15 + 0.9 * level, t, 0.2); // the whistle and howl come in as it gets stormy
      var g = 0.012 + (calm() ? 0.25 : 0.6) * Math.pow(level, 1.3);
      wind.out.gain.setTargetAtTime(Math.max(0.0001, g * (1 + 0.3 * wind.drift)), t, 0.18);
    }
    function stopWind() {
      if (!wind) return;
      var w = wind; wind = null;
      try { w.out.gain.setTargetAtTime(0.0001, actx.currentTime, 0.15); w.src.stop(actx.currentTime + 0.8); } catch (e) { /* ignore */ }
    }
    // A small sleigh bell: a few bright, quickly fading metal tones.
    function jingle(gain, count) {
      if (!audioReady()) return;
      gain *= calm() ? 0.6 : 1;
      for (var n = 0; n < (count || 1); n++) {
        var t = actx.currentTime + n * 0.09 + rand(0, 0.03);
        for (var i = 0; i < 4; i++) {
          var o = actx.createOscillator(), g = actx.createGain(), f = rand(2600, 5200), d = rand(0.12, 0.3);
          o.frequency.value = f;
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(gain / 4, t + 0.003);
          g.gain.exponentialRampToValueAtTime(0.0001, t + d);
          o.connect(g); g.connect(master); g.connect(echo);
          o.start(t); o.stop(t + d + 0.02);
          t += rand(0.005, 0.02);
        }
      }
    }
    var tune = 9;
    function playBeat(dt) {
      var mode = snowSound();
      if (mode === "wind" || !audioReady()) return;
      beat -= dt;
      if (beat > 0) return;
      if (mode === "music") { // a gentle music box that wanders up and down the scale
        beat = calm() ? 1.6 : 1.15;
        tune = clamp(tune + pick([-2, -1, -1, 1, 1, 2, 0]), 6, 15);
        chime(noteFreq(tune), { gain: 0.06, decay: 2.4, delay: 0.001 });
        if (Math.random() < 0.3) chime(noteFreq(tune - 5), { gain: 0.035, decay: 2.8, delay: 0.3 });
      } else { // sleigh bells ring faster in a heavier snowfall
        beat = (calm() ? 1.1 : 0.75) - 0.35 * storm;
        jingle(0.012 + 0.03 * storm, 1);
      }
    }

    /* ---- Drawing the world ---- */
    function drawSky(g, s, a, time) {
      g.globalAlpha = a;
      var gr = g.createLinearGradient(0, 0, 0, horizon() + H * 0.1);
      gr.addColorStop(0, s.top); gr.addColorStop(0.55, s.mid); gr.addColorStop(1, s.low);
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
      if (s.stars) {
        g.fillStyle = "#fff";
        stars.forEach(function (st) {
          g.globalAlpha = a * s.stars * (0.4 + 0.25 * Math.sin(st.p + time * 0.5));
          g.fillRect(st.x * W, st.y * horizon(), st.s, st.s);
        });
      }
      if (s.aurora) { // slow curtains of light, never flashing
        g.globalCompositeOperation = "lighter";
        [[150, 0.0, 0.18], [175, 1.7, 0.26], [280, 3.1, 0.34]].forEach(function (c) {
          var base = H * c[2], amp = H * 0.05, al = calm() ? 0.12 : 0.2, top = [], bot = [];
          for (var x = -10; x <= W + 30; x += 20) {
            var y = base + Math.sin(x / W * 4 + time * 0.25 + c[1]) * amp + Math.sin(x / W * 9 - time * 0.17) * amp * 0.4;
            var h = H * (0.12 + 0.05 * Math.sin(x / W * 6 + time * 0.3 + c[1]));
            top.push([x, y - h]); bot.push([x, y + h * 0.15]);
          }
          var gr2 = g.createLinearGradient(0, base - amp * 1.4 - H * 0.17, 0, base + amp * 1.4 + H * 0.03);
          gr2.addColorStop(0, "hsla(" + c[0] + ",80%,60%,0)");
          gr2.addColorStop(0.42, "hsla(" + c[0] + ",80%,60%,0)");
          gr2.addColorStop(0.8, "hsla(" + c[0] + ",80%,62%," + al + ")");
          gr2.addColorStop(1, "hsla(" + c[0] + ",80%,62%,0)");
          g.globalAlpha = a; g.fillStyle = gr2;
          g.beginPath(); g.moveTo(top[0][0], top[0][1]);
          top.forEach(function (pt) { g.lineTo(pt[0], pt[1]); });
          for (var j = bot.length - 1; j >= 0; j--) g.lineTo(bot[j][0], bot[j][1]);
          g.closePath(); g.fill();
        });
        g.globalCompositeOperation = "source-over";
      }
      // far hills
      g.globalAlpha = a; g.fillStyle = s.far;
      g.beginPath(); g.moveTo(0, H);
      for (var x = 0; x <= W + 20; x += 20) g.lineTo(x, horizon() - Math.sin(x / W * 3.2 + 1) * H * 0.04 - Math.sin(x / W * 8) * H * 0.012);
      g.lineTo(W, H); g.closePath(); g.fill();
      g.globalAlpha = 1;
    }
    function drawGround(g, s, a) {
      g.globalAlpha = a;
      var gr = g.createLinearGradient(0, H * 0.72, 0, H);
      gr.addColorStop(0, s.hill[0]); gr.addColorStop(1, s.hill[1]);
      g.fillStyle = gr;
      g.beginPath(); g.moveTo(0, H);
      for (var x = 0; x <= W + 20; x += 20) g.lineTo(x, groundY(x));
      g.lineTo(W, H); g.closePath(); g.fill();
      g.globalAlpha = 1;
    }
    function drawTree(g, x, y, h) {
      g.fillStyle = "#4b2e1e"; g.fillRect(x - h * 0.05, y - h * 0.12, h * 0.1, h * 0.14);
      for (var k = 0; k < 3; k++) {
        var ty = y - h * 0.1 - k * h * 0.27, tw = h * (0.4 - k * 0.09);
        g.fillStyle = calm() ? "#2f5e4a" : "#1d6a44";
        g.beginPath(); g.moveTo(x - tw, ty); g.lineTo(x + tw, ty); g.lineTo(x, ty - h * 0.42); g.closePath(); g.fill();
        g.fillStyle = "rgba(240,247,255,0.95)";
        g.beginPath(); g.moveTo(x - tw * 0.9, ty); g.quadraticCurveTo(x - tw * 0.3, ty - h * 0.06, x, ty - h * 0.02); g.quadraticCurveTo(x + tw * 0.3, ty - h * 0.07, x + tw * 0.9, ty); g.lineTo(x + tw * 0.75, ty - h * 0.04); g.lineTo(x - tw * 0.75, ty - h * 0.04); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(x - tw * 0.3, ty - h * 0.3); g.lineTo(x + tw * 0.3, ty - h * 0.3); g.lineTo(x, ty - h * 0.42); g.closePath(); g.fill();
      }
    }
    function drawPicture(g, im, x, y, h) { // bottom-centre at x,y
      var w = h * im.naturalWidth / im.naturalHeight;
      g.drawImage(im, x - w / 2, y - h, w, h);
    }
    function drawCabin(g, x, y, h, time) {
      if (ready(cabinImg)) { drawPicture(g, cabinImg, x, y + h * 0.04, h * 1.25); return; }
      var w = h * 1.1;
      g.fillStyle = "#6e3b2c"; g.fillRect(x + w * 0.18, y - h * 1.12, w * 0.14, h * 0.4); // chimney
      g.fillStyle = "#a8553a"; g.fillRect(x - w / 2, y - h * 0.62, w, h * 0.66);
      g.strokeStyle = "rgba(80,35,20,0.35)"; g.lineWidth = Math.max(1, h * 0.015);
      for (var i = 1; i < 5; i++) { g.beginPath(); g.moveTo(x - w / 2, y - h * 0.62 + i * h * 0.13); g.lineTo(x + w / 2, y - h * 0.62 + i * h * 0.13); g.stroke(); }
      g.fillStyle = "#5a2f26";
      g.beginPath(); g.moveTo(x - w * 0.62, y - h * 0.6); g.lineTo(x, y - h * 1.08); g.lineTo(x + w * 0.62, y - h * 0.6); g.closePath(); g.fill();
      g.fillStyle = "#f6faff"; // snow on the roof
      g.beginPath(); g.moveTo(x - w * 0.66, y - h * 0.58); g.lineTo(x, y - h * 1.12); g.lineTo(x + w * 0.66, y - h * 0.58);
      g.quadraticCurveTo(x + w * 0.6, y - h * 0.66, x + w * 0.55, y - h * 0.66); g.lineTo(x, y - h * 1.02); g.lineTo(x - w * 0.55, y - h * 0.66); g.quadraticCurveTo(x - w * 0.6, y - h * 0.66, x - w * 0.66, y - h * 0.58); g.fill();
      var glowA = 0.55 + 0.07 * Math.sin(time * 0.6); // a slow warm glow, never a flicker
      g.globalAlpha = glowA; g.drawImage(glow(40, 90, 62), x - w * 0.42, y - h * 0.58, w * 0.5, w * 0.5); g.globalAlpha = 1;
      g.fillStyle = "#ffd27a"; g.fillRect(x - w * 0.3, y - h * 0.45, w * 0.24, h * 0.2);
      g.strokeStyle = "#5a2f26"; g.lineWidth = Math.max(1, h * 0.025);
      g.strokeRect(x - w * 0.3, y - h * 0.45, w * 0.24, h * 0.2);
      g.beginPath(); g.moveTo(x - w * 0.18, y - h * 0.45); g.lineTo(x - w * 0.18, y - h * 0.25); g.stroke();
      g.fillStyle = "#3b2018"; g.fillRect(x + w * 0.1, y - h * 0.4, w * 0.2, h * 0.44);
    }
    // arm (optional): { side: 1 or -1, tip: [x, y] } moves one stick arm, to take and put on the hat
    function drawSnowman(g, x, y, h, arm) {
      if (ready(snowmanImg)) { drawPicture(g, snowmanImg, x, y + h * 0.03, h * 1.1); return; }
      var r = h * 0.2;
      g.fillStyle = "rgba(60,80,120,0.18)"; g.beginPath(); g.ellipse(x, y + r * 0.1, r * 1.4, r * 0.25, 0, 0, TAU); g.fill();
      g.strokeStyle = "#5a3a22"; g.lineWidth = Math.max(1.5, h * 0.02); g.lineCap = "round";
      var lt = arm && arm.side < 0 ? arm.tip : [x - r * 1.8, y - r * 3.3], rt = arm && arm.side > 0 ? arm.tip : [x + r * 1.7, y - r * 3.4];
      g.beginPath(); g.moveTo(x - r * 0.7, y - r * 2.6); g.lineTo(lt[0], lt[1]); g.moveTo(x + r * 0.7, y - r * 2.6); g.lineTo(rt[0], rt[1]); g.stroke();
      [[0, r * 1.15, r * 1.2], [0, r * 2.85, r * 0.85], [0, r * 4.0, r * 0.6]].forEach(function (c) {
        var gr = g.createRadialGradient(x - c[2] * 0.35, y - c[1] - c[2] * 0.35, c[2] * 0.1, x, y - c[1], c[2]);
        gr.addColorStop(0, "#ffffff"); gr.addColorStop(1, "#cfdcf0");
        g.fillStyle = gr; g.beginPath(); g.arc(x, y - c[1], c[2], 0, TAU); g.fill();
      });
      g.fillStyle = "#c0392b"; g.fillRect(x - r * 0.75, y - r * 3.55, r * 1.5, r * 0.28); g.fillRect(x + r * 0.2, y - r * 3.5, r * 0.3, r * 0.9);
      g.fillStyle = "#1b1f2a";
      g.beginPath(); g.arc(x - r * 0.22, y - r * 4.12, r * 0.08, 0, TAU); g.arc(x + r * 0.22, y - r * 4.12, r * 0.08, 0, TAU); g.fill();
      [2.55, 2.85, 3.15].forEach(function (k) { g.beginPath(); g.arc(x, y - r * k, r * 0.07, 0, TAU); g.fill(); });
      g.fillStyle = "#f08a24"; g.beginPath(); g.moveTo(x, y - r * 3.98); g.lineTo(x + r * 0.7, y - r * 3.9); g.lineTo(x, y - r * 3.82); g.closePath(); g.fill();
    }
    // The visiting animals, drawn standing at x,y and about h tall.
    function drawAnimal(g, a, x, y, h, time, run) { // run: a running step (the fox fetching the hat)
      if (ready(a.img)) { drawPicture(g, a.img, x, y + h * 0.03, h * a.size); return; }
      g.save(); g.translate(x, y); g.scale(h / 100, h / 100);
      var bob = Math.sin(time * 1.2) * 1.2;
      g.fillStyle = "rgba(60,80,120,0.18)"; g.beginPath(); g.ellipse(0, 2, 40, 6, 0, 0, TAU); g.fill();
      if (a.kind === "bunny") {
        g.fillStyle = "#f4f4f6";
        g.beginPath(); g.ellipse(-6, -20, 24, 20, 0, 0, TAU); g.fill();
        g.beginPath(); g.arc(14, -40 + bob, 14, 0, TAU); g.fill();
        g.beginPath(); g.ellipse(8, -68 + bob, 5, 18, -0.15, 0, TAU); g.ellipse(19, -66 + bob, 5, 18, 0.2, 0, TAU); g.fill();
        g.fillStyle = "#f2a7bb"; g.beginPath(); g.ellipse(8, -68 + bob, 2.2, 12, -0.15, 0, TAU); g.ellipse(19, -66 + bob, 2.2, 12, 0.2, 0, TAU); g.fill();
        g.fillStyle = "#fff"; g.beginPath(); g.arc(-29, -22, 7, 0, TAU); g.fill();
        g.fillStyle = "#1b1f2a"; g.beginPath(); g.arc(20, -43 + bob, 2.4, 0, TAU); g.fill();
        g.fillStyle = "#e57a96"; g.beginPath(); g.arc(27, -38 + bob, 2, 0, TAU); g.fill();
      } else if (a.kind === "fox") {
        g.fillStyle = "#e0702a";
        g.beginPath(); g.moveTo(-28, -28); g.quadraticCurveTo(-62, -40, -60, -10); g.quadraticCurveTo(-48, -2, -28, -18); g.fill(); // tail
        g.fillStyle = "#fff"; g.beginPath(); g.arc(-58, -14, 6, 0, TAU); g.fill();
        g.fillStyle = "#3a2418"; [-20, -8, 12, 22].forEach(function (lx, li) {
          if (run == null) { g.fillRect(lx, -16, 5, 16); return; }
          g.save(); g.translate(lx + 2.5, -16); g.rotate(Math.sin(run + (li % 2) * Math.PI) * 0.6); g.fillRect(-2.5, 0, 5, 16); g.restore();
        });
        g.fillStyle = "#e0702a"; g.beginPath(); g.ellipse(0, -26, 32, 14, 0, 0, TAU); g.fill();
        g.beginPath(); g.moveTo(22, -40 + bob); g.lineTo(26, -62 + bob); g.lineTo(34, -46 + bob); g.lineTo(42, -60 + bob); g.lineTo(44, -40 + bob); g.closePath(); g.fill();
        g.beginPath(); g.arc(34, -40 + bob, 12, 0, TAU); g.fill();
        g.beginPath(); g.moveTo(40, -44 + bob); g.lineTo(56, -36 + bob); g.lineTo(40, -32 + bob); g.closePath(); g.fill();
        g.fillStyle = "#fff"; g.beginPath(); g.moveTo(30, -34 + bob); g.lineTo(56, -36 + bob); g.lineTo(38, -28 + bob); g.closePath(); g.fill();
        g.beginPath(); g.ellipse(18, -22, 9, 7, 0, 0, TAU); g.fill();
        g.fillStyle = "#1b1f2a"; g.beginPath(); g.arc(38, -43 + bob, 2.2, 0, TAU); g.arc(56, -36 + bob, 2.4, 0, TAU); g.fill();
      } else if (a.kind === "owl") {
        g.fillStyle = "#6b4a2e"; g.fillRect(-16, -14, 32, 14); // stump
        g.fillStyle = "#f4f8ff"; g.fillRect(-18, -16, 36, 4);
        g.fillStyle = "#8a6440"; g.beginPath(); g.ellipse(0, -46 + bob, 22, 30, 0, 0, TAU); g.fill();
        g.beginPath(); g.moveTo(-18, -66 + bob); g.lineTo(-14, -80 + bob); g.lineTo(-6, -70 + bob); g.moveTo(18, -66 + bob); g.lineTo(14, -80 + bob); g.lineTo(6, -70 + bob); g.fill();
        g.fillStyle = "#e8d7bd"; g.beginPath(); g.ellipse(0, -36 + bob, 13, 16, 0, 0, TAU); g.fill();
        var blink = (time % 6) < 0.18 ? 0.15 : 1; // a slow, occasional blink
        [-9, 9].forEach(function (ex) {
          g.fillStyle = "#f5e6c8"; g.beginPath(); g.arc(ex, -60 + bob, 9, 0, TAU); g.fill();
          g.fillStyle = "#f2b630"; g.beginPath(); g.ellipse(ex, -60 + bob, 6, 6 * blink, 0, 0, TAU); g.fill();
          g.fillStyle = "#1b1f2a"; g.beginPath(); g.ellipse(ex, -60 + bob, 3, 3 * blink, 0, 0, TAU); g.fill();
        });
        g.fillStyle = "#e08a1e"; g.beginPath(); g.moveTo(-3, -53 + bob); g.lineTo(3, -53 + bob); g.lineTo(0, -46 + bob); g.closePath(); g.fill();
      } else { // reindeer
        g.strokeStyle = "#6a4528"; g.lineWidth = 3; g.lineCap = "round";
        g.beginPath(); // antlers
        g.moveTo(30, -66 + bob); g.lineTo(22, -92 + bob); g.moveTo(25, -82 + bob); g.lineTo(14, -88 + bob); g.moveTo(23, -88 + bob); g.lineTo(28, -98 + bob);
        g.moveTo(36, -66 + bob); g.lineTo(42, -92 + bob); g.moveTo(40, -82 + bob); g.lineTo(50, -88 + bob); g.moveTo(41, -88 + bob); g.lineTo(37, -98 + bob);
        g.stroke();
        g.fillStyle = "#5b3a22"; [-24, -12, 14, 26].forEach(function (lx) { g.fillRect(lx, -24, 5, 24); });
        g.fillStyle = "#8a5a34"; g.beginPath(); g.ellipse(0, -32, 36, 16, 0, 0, TAU); g.fill();
        g.beginPath(); g.moveTo(18, -40); g.lineTo(26, -62 + bob); g.lineTo(38, -60 + bob); g.lineTo(34, -36); g.closePath(); g.fill();
        g.beginPath(); g.ellipse(36, -62 + bob, 12, 8, 0.3, 0, TAU); g.fill();
        g.fillStyle = "#efe2cf"; g.beginPath(); g.ellipse(-30, -38, 6, 5, 0, 0, TAU); g.fill(); g.beginPath(); g.ellipse(26, -44, 6, 9, 0, 0, TAU); g.fill();
        g.fillStyle = "#1b1f2a"; g.beginPath(); g.arc(36, -65 + bob, 2.2, 0, TAU); g.arc(47, -58 + bob, 3, 0, TAU); g.fill();
      }
      g.restore();
    }
    function drawFlakes(g, near, time) {
      var s = S() * sizeK(), lightSky = SKIES[sky].light && skyT > 0.5;
      for (var i = 0; i < flakes.length; i++) {
        var f = flakes[i];
        if ((f.z >= 0.55) !== near) continue;
        var sz = (3 + 15 * f.z * f.z) * s, stretch = 1 + Math.min(2.2, Math.abs(f.vx) / (260 * S())); // blown snow streaks sideways
        var a = (0.45 + 0.55 * f.z) * (f.fade === undefined ? 1 : f.fade);
        if (lightSky) { g.globalAlpha = a * 0.6; g.drawImage(shade, f.x - sz * 0.75, f.y - sz * 0.75, sz * 1.5, sz * 1.5); }
        g.globalAlpha = a;
        g.drawImage(sprite, f.x - sz * stretch / 2, f.y - sz / 2, sz * stretch, sz);
        if (f.spark && stretch < 1.5) { // a gentle twinkle (several seconds per cycle)
          var tw = Math.max(0, Math.sin(f.ph * 0.6 + time * 0.8));
          if (tw > 0.2) {
            var L = sz * 0.9 * tw;
            g.globalAlpha = 0.7 * tw * a;
            g.fillStyle = "#fff";
            g.fillRect(f.x - L, f.y - 0.6 * s, L * 2, 1.2 * s);
            g.fillRect(f.x - 0.6 * s, f.y - L, 1.2 * s, L * 2);
          }
        }
      }
      g.globalAlpha = 1;
    }
    function drawGlass(g) { // hints of the curved glass all around you
      var cx = W / 2, cy = H * 0.48, R = Math.hypot(W, H) * 0.5;
      var v = g.createRadialGradient(cx, cy, R * 0.55, cx, cy, R);
      v.addColorStop(0, "rgba(160,200,255,0)");
      v.addColorStop(0.75, "rgba(120,170,230,0.10)");
      v.addColorStop(1, "rgba(10,20,50,0.55)");
      g.fillStyle = v; g.fillRect(0, 0, W, H);
      g.lineCap = "round";
      [[1.08, 1.3, 0.09, 0.05], [1.12, 1.2, 0.12, 0.014], [1.74, 1.84, 0.06, 0.03]].forEach(function (h) {
        g.strokeStyle = "rgba(255,255,255," + h[2] + ")";
        g.lineWidth = Math.max(3, Math.min(W, H) * h[3]);
        g.beginPath(); g.ellipse(cx, cy, W * 0.47, H * 0.46, 0, Math.PI * h[0], Math.PI * h[1]); g.stroke();
      });
    }
    function scene() { // where things stand, so the animal never stands on the cabin
      return { cabin: W * 0.66, snowman: W * 0.24, animal: W * 0.44 };
    }
    /* ---- The snowman's top hat: it wobbles while you hold, blows off after
       3 seconds, and the fox brings it back ---- */
    var hat = { state: "on", t: 0, x: 0, y: 0, ang: 0, k: 0 }, fox = null;
    var FOX = ANIMALS.filter(function (a) { return a.kind === "fox"; })[0] || { kind: "fox", img: null, size: 1 };
    function sm() { // where the snowman is, and the size of his head
      var u = Math.min(W, H), h = u * 0.28, r = h * 0.2, x = scene().snowman, y = groundY(x) + u * 0.02;
      if (ready(snowmanImg)) return { x: x, y: y, r: r, headX: x, headY: y - h * 1.02, headR: r * 0.6 };
      return { x: x, y: y, r: r, headX: x, headY: y - r * 4.0, headR: r * 0.6 };
    }
    function onHead() { var m = sm(); return { x: m.headX + m.headR * 0.05, y: m.headY - m.headR * 0.72, s: m.headR }; }
    function foxH() { return Math.min(W, H) * 0.2; }
    function mouth() { var hh = foxH(); return { x: fox.x + fox.face * 0.56 * hh, y: groundY(fox.x) + Math.min(W, H) * 0.02 - 0.34 * hh }; }
    function armBase(side) { var m = sm(); return [m.x + side * m.r * 0.7, m.y - m.r * 2.6]; }
    function armTip(side, ang) { var b = armBase(side), L = sm().r * 1.3; return [b[0] + Math.cos(ang) * L, b[1] + Math.sin(ang) * L]; }
    function restAng(side) { return Math.atan2(-0.75, side * 1); }
    function windDir() { return gust * 90 + Math.pow(storm, 2) * 520 >= 0 ? 1 : -1; }
    function liftHat(x, y) {
      hat.state = "fly"; hat.t = 0; hat.x = x; hat.y = y; hat.ph = rand(0, TAU);
      hat.vx = windDir() * W * 0.5; hat.vy = -H * 0.8; hat.spin = windDir() * 5;
    }
    function updateHat(dt, holding) {
      var m = sm(), spd = W * (calm() ? 0.2 : 0.28);
      hat.t += dt;
      hat.big = (hat.big || 1) + ((hat.state === "fly" ? (calm() ? 1.5 : 1.8) : 1) - (hat.big || 1)) * Math.min(1, dt * 2.5); // bigger while flying, easy to follow
      if (hat.state === "on") {
        var k = holding ? Math.min(1, heldFor / 3) : 0;
        hat.k += (k - hat.k) * Math.min(1, dt * 5);
        if (holding && heldFor >= 3) { // whoosh, off it goes
          var o = onHead();
          liftHat(o.x, o.y);
          hat.k = 0;
          announce("Whoosh! The wind blew the snowman's hat off!");
        }
      } else if (hat.state === "fly") { // while you hold, the hat flies all around the screen
        if (!holding) { hat.state = "fall"; hat.t = 0; announceSometimes("The hat is falling down."); }
        else {
          var tt = hat.t, ux = W * (0.5 + 0.4 * Math.sin(tt * 0.83 + hat.ph) * Math.cos(tt * 0.37)),
              uy = H * (0.36 + 0.24 * Math.sin(tt * 1.21 + hat.ph * 2));
          var push = windDir() * W * 0.08 * storm;
          hat.vx += ((ux + push - hat.x) * 2.2 - hat.vx) * dt * 1.6;
          hat.vy += ((uy - hat.y) * 2.2 - hat.vy) * dt * 1.6;
          hat.x = clamp(hat.x + hat.vx * dt, W * 0.06, W * 0.94);
          hat.y = clamp(hat.y + hat.vy * dt, H * 0.08, H * 0.72);
          hat.spin += (Math.sin(tt * 0.7 + hat.ph) * 6 - hat.spin) * dt;
          hat.ang += hat.spin * dt;
        }
      } else if (hat.state === "fall") { // let go: it drops to the ground right where it is
        hat.vy += H * 1.4 * dt;
        hat.vx *= Math.exp(-dt * 2);
        hat.x = clamp(hat.x + hat.vx * dt + Math.sin(hat.t * 6) * W * 0.04 * dt, W * 0.05, W * 0.95);
        hat.y += hat.vy * dt;
        var rest = hat.vx >= 0 ? 1.45 : -1.45; // lands lying on its side
        hat.spin *= Math.exp(-dt * 3);
        hat.ang += hat.spin * dt;
        var yLand = groundY(hat.x) + Math.min(W, H) * 0.012 - m.headR * 0.75;
        if (hat.y >= yLand) {
          hat.state = "ground"; hat.t = 0; hat.y = yLand; hat.vx = hat.vy = 0;
          hat.ang = rest;
        }
      } else if (hat.state === "ground") {
        if (holding && heldFor > 0.4) { liftHat(hat.x, hat.y); announceSometimes("Whoosh! Up goes the hat again!"); }
        else if (hat.t > 1 && !holding && storm < 0.15 && !fox) { // once the snow has died down, the fox comes to help
          var pos = scene(), visiting = animal >= 0 && ANIMALS[animal].kind === "fox" && animalT >= 1;
          var edge = hat.x > m.x ? W * 1.1 : -W * 0.1; // comes in from the far side, never through the snowman
          var home = visiting ? pos.animal : edge;
          fox = { x: home, home: home, hideVisitor: visiting, face: hat.x > home ? 1 : -1, run: 0 };
          hat.state = "fetch"; hat.t = 0;
          announce("Here comes the fox to get the hat.");
        }
      } else if (hat.state === "fetch" && holding && heldFor > 0.4) { // blown away again before the fox gets there
        liftHat(hat.x, hat.y);
        fox.leaving = true;
        announceSometimes("Whoosh! Up goes the hat again!");
      }
      if (!fox) return;
      var hh = foxH();
      function goTo(tx) {
        var d = tx - fox.x;
        if (Math.abs(d) < 2) { fox.x = tx; fox.run = 0; return true; }
        fox.face = d > 0 ? 1 : -1;
        fox.x += fox.face * Math.min(Math.abs(d), spd * dt);
        fox.run += dt * 14;
        return false;
      }
      if (hat.state === "fetch") { // run to the hat, nose first
        if (goTo(hat.x - (hat.x > fox.x ? 1 : -1) * 0.5 * hh)) { hat.state = "pickup"; hat.t = 0; fox.face = hat.x > fox.x ? 1 : -1; hat.gx = hat.x; hat.gy = hat.y; hat.gang = hat.ang; }
      } else if (hat.state === "pickup") {
        var q = Math.min(1, hat.t / 0.6), mo = mouth();
        hat.x = hat.gx + (mo.x - hat.gx) * q; hat.y = hat.gy + (mo.y + m.headR * 0.4 - hat.gy) * q; hat.ang = hat.gang + (fox.face * 0.35 - hat.gang) * q;
        if (q >= 1) { hat.state = "carry"; hat.t = 0; hat.side = fox.x >= m.x ? 1 : -1; }
      } else if (hat.state === "carry") { // bring it to the snowman's hand
        var reach = armTip(hat.side, Math.atan2(0.9, hat.side * 0.45));
        var target = reach[0] + hat.side * 0.66 * hh;
        var done = goTo(target);
        var mo2 = mouth(); hat.x = mo2.x; hat.y = mo2.y + m.headR * 0.4; hat.ang = fox.face * 0.35;
        if (done) { fox.face = -hat.side; hat.state = "give"; hat.t = 0; hat.hx = hat.x; hat.hy = hat.y; }
      } else if (hat.state === "give") { // the snowman reaches down and takes it
        var q2 = easeOut(Math.min(1, hat.t / 0.9)), a0 = restAng(hat.side), a1 = Math.atan2(0.9, hat.side * 0.45);
        hat.armAng = a0 + (a1 - a0) * q2;
        var tp = armTip(hat.side, hat.armAng); hat.x = hat.hx + (tp[0] - hat.hx) * q2; hat.y = hat.hy + (tp[1] - hat.hy) * q2; hat.ang = fox.face * 0.35 * (1 - q2);
        if (q2 >= 1) { hat.state = "place"; hat.t = 0; announceSometimes("The fox gave the hat back."); }
      } else if (hat.state === "place") { // and puts it back on
        var q3 = Math.min(1, hat.t / 1.6), b0 = Math.atan2(0.9, hat.side * 0.45), b1 = Math.atan2(-1, hat.side * 0.15);
        hat.armAng = b0 + (b1 - b0) * easeOut(Math.min(1, q3 / 0.6));
        var tip = armTip(hat.side, hat.armAng), o2 = onHead();
        if (q3 < 0.6) { hat.x = tip[0]; hat.y = tip[1]; hat.ang = 0; }
        else { var w = easeOut((q3 - 0.6) / 0.4); hat.x = tip[0] + (o2.x - tip[0]) * w; hat.y = tip[1] + (o2.y - tip[1]) * w; hat.ang = 0; }
        if (q3 >= 1) { hat.state = "on"; hat.t = 0; hat.armAng = null; hat.k = 0; fox.leaving = true; announce("The snowman's hat is back on."); }
      }
      if (fox && fox.leaving) {
        if (goTo(fox.home)) { fox = null; }
      }
    }
    function drawHat(g, x, y, sz, ang) { // a classic black top hat; x,y is the middle of the brim
      g.save(); g.translate(x, y); g.rotate(ang);
      var bw = sz * 1.25, cw = sz * 0.78, ch = sz * 1.55;
      g.fillStyle = "#15171d";
      g.beginPath(); g.moveTo(-cw * 0.92, 0); g.lineTo(-cw, -ch); g.quadraticCurveTo(0, -ch - sz * 0.12, cw, -ch); g.lineTo(cw * 0.92, 0); g.closePath(); g.fill();
      g.fillStyle = "#2c3140"; // a soft shine down one side
      g.fillRect(-cw * 0.7, -ch * 0.92, cw * 0.22, ch * 0.75);
      g.fillStyle = "#8e1f2a"; // the band
      g.beginPath(); g.moveTo(-cw * 0.93, -sz * 0.08); g.lineTo(-cw * 0.95, -sz * 0.36); g.lineTo(cw * 0.95, -sz * 0.36); g.lineTo(cw * 0.93, -sz * 0.08); g.closePath(); g.fill();
      g.fillStyle = "#15171d";
      g.beginPath(); g.ellipse(0, 0, bw, sz * 0.17, 0, 0, TAU); g.fill();
      g.restore();
    }
    function drawHatNow(g, time) {
      var o;
      if (hat.state === "on") {
        o = onHead();
        var k = hat.k, dir = windDir();
        var wob = Math.sin(time * (7 + 9 * k)) * 0.28 * k + dir * 0.3 * k; // wobbles and leans into the wind
        var lift = Math.abs(Math.sin(time * (9 + 8 * k))) * o.s * 0.45 * k;
        hat.ang = wob;
        drawHat(g, o.x + dir * o.s * 0.25 * k, o.y - lift, o.s, wob);
      } else {
        drawHat(g, hat.x, hat.y, sm().headR * (hat.big || 1), hat.ang);
      }
    }
    function drawFox(g, time) {
      if (!fox) return;
      var hh = foxH(), y = groundY(fox.x) + Math.min(W, H) * 0.02;
      g.save(); g.translate(fox.x, 0); g.scale(fox.face, 1);
      drawAnimal(g, FOX, 0, y, hh, time, fox.run ? fox.run : null);
      g.restore();
    }


    return {
      start: function () {
        makeSprites();
        flakes = []; stars = []; trees = [];
        for (var i = 0; i < 90; i++) stars.push({ x: Math.random(), y: Math.random() * 0.9, s: rand(1, 2.2), p: rand(0, TAU) });
        storm = 0.12; gust = 0.4;
        for (i = 0; i < target(); i++) flakes.push(newFlake(false));
        t0 = 0;
      },
      stop: function () { stopWind(); held = {}; },
      holdExtra: 12, // holding builds the snow, so going back to the menu needs a longer hold here
      hold: function (on) { if (on) held.key = 1; else delete held.key; },
      down: function (id, x, y) { lastDrag[id] = { x: x, y: y }; held["p" + id] = 1; shake(0.7, x < W / 2 ? 1 : -1); },
      move: function (id, x, y) { // dragging stirs the snow near the finger
        var q = lastDrag[id];
        if (!q) return;
        lastDrag[id] = { x: x, y: y };
        var dx = clamp(x - q.x, -60, 60), dy = clamp(y - q.y, -60, 60), r = 170 * S() * sizeK();
        if (Math.abs(dx) + Math.abs(dy) < 1) return;
        var k = calm() ? 5 : 8;
        flakes.forEach(function (f) {
          var ex = f.x - x, ey = f.y - y, d2 = ex * ex + ey * ey;
          if (d2 > r * r) return;
          var w = 1 - d2 / (r * r);
          f.vx += dx * k * w; f.vy += dy * k * w;
        });
        gust = clamp(gust + dx * 0.004, -2.5, 2.5);
      },
      up: function (id) { delete lastDrag[id]; delete held["p" + id]; },
      dwell: function (x) { shake(0.8, x < W / 2 ? 1 : -1); },
      press: function () { shake(0.7, Math.random() < 0.5 ? -1 : 1); },
      update: function (dt) {
        startWind();
        t0 += dt;
        var s = S();
        // Holding a touch, key or switch makes the snow heavier and heavier.
        // Letting go, it calms down again to a light snowfall.
        var holding = Object.keys(held).length > 0;
        if (holding) {
          heldFor += dt;
          storm = Math.min(cap(), storm + (calm() ? 0.2 : 0.33) * dt); // about 3 seconds to a full blizzard
          gust = clamp(gust + Math.sin(heldFor * 0.7) * dt * 0.8, -2.5, 2.5); // the wind swirls around while you hold
          if (heldFor > 1.5 && storm >= cap() - 0.02) announceSometimes(calm() ? "Lots of snow." : "A blizzard!");
        } else {
          heldFor = 0;
          storm += (0.06 - storm) * dt * 0.7; // calms down quickly once you let go
        }
        updateHat(dt, holding);
        if (storm > 0.5) wasStormy = true;
        if (wasStormy && storm < 0.25) { wasStormy = false; announceSometimes("The snow is settling."); }
        gust *= Math.exp(-dt * 0.7);
        if (skyT < 1) skyT = Math.min(1, skyT + dt / 3);
        if (animalT < 1) animalT = Math.min(1, animalT + dt / 2.5);
        var swirl = storm * storm;
        for (var i = flakes.length - 1; i >= 0; i--) {
          var f = flakes[i];
          f.ph += dt;
          var fall = (20 + 48 * f.z) * s * (1 - 0.35 * swirl);
          var blow = Math.pow(storm, 2) * (calm() ? 220 : 520) * (0.75 + 0.25 * Math.sin(t0 * 0.4)); // the blizzard wind blows sideways
          var tx = (gust * 90 + blow) * s * f.z + Math.sin(f.ph * 0.9) * (8 + 14 * f.z) * s
                 + Math.sin(f.y * 0.012 + t0 * 0.7 + f.ph * 0.2) * swirl * 140 * s * f.z;
          var ty = fall + Math.cos(f.x * 0.009 + t0 * 0.5) * swirl * 70 * s * f.z;
          f.vx += (tx - f.vx) * dt * 1.3;
          f.vy += (ty - f.vy) * dt * 1.3;
          f.x += f.vx * dt; f.y += f.vy * dt;
          if (f.x < -20) f.x += W + 40; else if (f.x > W + 20) f.x -= W + 40;
          if (f.y < -80) { f.y = -80; f.vy = Math.abs(f.vy) * 0.3; }
          if (f.fade !== undefined) { f.fade -= dt / 0.9; if (f.fade <= 0) { flakes.splice(i, 1); continue; } }
          if (f.y > H + 20) { // reached the ground: fall again from the top, if the snow is still busy
            if (flakes.length > target()) flakes.splice(i, 1);
            else { var n = newFlake(true); flakes[i] = n; }
          }
        }
        // after letting go, extra snow gently fades away
        var fading = 0;
        for (var m = 0; m < flakes.length; m++) if (flakes[m].fade !== undefined) fading++;
        var toFade = Math.ceil((flakes.length - fading - target()) * dt * 2.5);
        for (m = 0; m < flakes.length && toFade > 0; m++) {
          var fm = flakes[(m * 7919 + Math.floor(t0 * 60)) % flakes.length];
          if (fm.fade === undefined) { fm.fade = 1; toFade--; }
        }
        // while held, new snow appears all over (it swirls in); otherwise it falls in from the top
        var add = holding ? 40 : 1;
        for (var n = 0; n < add && flakes.length < target(); n++) if (Math.random() < 0.6) flakes.push(newFlake(!holding));
        setWind(clamp(storm + Math.abs(gust) * 0.08, 0, 1), dt);
        playBeat(dt);
      },
      draw: function (g, time) {
        var a = SKIES[skyFrom], b = SKIES[sky];
        drawSky(g, a, 1, time);
        if (skyT < 1 || skyFrom !== sky) drawSky(g, b, easeOut(skyT), time);
        drawFlakes(g, false, time); // far snow, behind everything
        var pos = scene(), u = Math.min(W, H);
        // trees along the back
        [[0.06, 0.26], [0.13, 0.19], [0.86, 0.24], [0.94, 0.3], [0.38, 0.13]].forEach(function (t) { drawTree(g, W * t[0], groundY(W * t[0]) - H * 0.04, u * t[1]); });
        drawGround(g, a, 1);
        if (skyT < 1 || skyFrom !== sky) drawGround(g, b, easeOut(skyT));
        drawCabin(g, pos.cabin, groundY(pos.cabin) + u * 0.01, u * 0.24, time);
        var arm = hat.armAng != null ? { side: hat.side, tip: armTip(hat.side, hat.armAng) } : null;
        drawSnowman(g, pos.snowman, groundY(pos.snowman) + u * 0.02, u * 0.28, arm);
        if (hat.state === "on") drawHatNow(g, time);
        var ah = u * 0.2, hideFox = fox && fox.hideVisitor;
        if (animalFrom >= 0 && animalT < 1) { g.globalAlpha = 1 - animalT; drawAnimal(g, ANIMALS[animalFrom], pos.animal, groundY(pos.animal) + u * 0.02, ah, time); }
        if (animal >= 0 && !(hideFox && ANIMALS[animal].kind === "fox")) { g.globalAlpha = easeOut(animalT); drawAnimal(g, ANIMALS[animal], pos.animal, groundY(pos.animal) + u * 0.02, ah, time); }
        g.globalAlpha = 1;
        drawFox(g, time);
        var airborne = hat.state === "fly" || hat.state === "fall";
        if (hat.state !== "on" && !airborne) drawHatNow(g, time); // in the snow, or carried in the fox's mouth
        drawFlakes(g, true, time); // near snow, in front
        if (storm > 0.25) { // a white-out haze in a blizzard, thicker near the ground
          var hz = Math.pow((storm - 0.25) / 0.75, 1.4) * (calm() ? 0.25 : 0.5);
          var hg = g.createLinearGradient(0, 0, 0, H);
          hg.addColorStop(0, "rgba(228,236,248," + (hz * 0.6).toFixed(3) + ")");
          hg.addColorStop(1, "rgba(238,244,252," + hz.toFixed(3) + ")");
          g.fillStyle = hg; g.fillRect(0, 0, W, H);
        }
        if (airborne) drawHatNow(g, time); // the flying hat stays clear, in front of the blizzard
        drawGlass(g);
      }
    };
  }

  /* ---------- Bongo Drums: five cause-and-effect drum games ----------
     All the sounds are made by the computer (no sound files to licence).
     The game is chosen in Settings ("Bongo game") or with ?bongo=jam, band, roll, animals or echo. */
  var BONGO_MODES = {
    jam: {
      name: "Bongo Jam", hint: "Tap a drum to play it.",
      label: "Bongo jam. Two big bongo drums. Tap a drum, or press a switch, to play it. Every hit makes a splash of colour."
    },
    band: {
      name: "Play-along band", hint: "Drum and the band plays along. Stop and the music stops.",
      label: "Play-along band. Play the bongos and a band plays music with you. When you stop drumming, the music stops. Drum again to start it again."
    },
    roll: {
      name: "Drumroll", hint: "Hold down for a drumroll. Let go for a big crash!",
      label: "Drumroll. Hold your finger, key or switch down for a drumroll that gets louder and faster. Let go for a big cymbal crash."
    },
    animals: {
      name: "Dancing animals", hint: "Drum to make the animals dance. Drum lots and more come!",
      label: "Dancing animals. Every drum hit makes the animals dance. Keep drumming and more animals come to join the party."
    },
    echo: {
      name: "Echo game", hint: "Listen to the monster, then play it back.",
      label: "Echo game. A friendly monster plays a few drum beats. Then it is your turn to play them back on your drums: the big drum or the small drum, in the same order. Copy it and the monster cheers. If it is not quite the same, the monster says good try and plays it again."
    }
  };
  if (params.has("bongo") && BONGO_MODES[params.get("bongo")]) fromLink("bongoMode", params.get("bongo"));
  function bongoMode() { return BONGO_MODES[settings.bongoMode] ? settings.bongoMode : "jam"; }
  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function perfNow() { return performance.now() / 1000; }

  // Sound: a drum bus with a small wooden room around it.
  var bgBus = null, bgVerb = null;
  function bongoBus() {
    if (bgBus || !actx) return bgBus;
    try {
      bgBus = actx.createGain();
      var comp = actx.createDynamicsCompressor();
      comp.threshold.value = -12; comp.knee.value = 6; comp.ratio.value = 5;
      comp.attack.value = 0.002; comp.release.value = 0.15;
      bgBus.connect(comp); comp.connect(master);
      var len = Math.floor(actx.sampleRate * 0.6), ir = actx.createBuffer(2, len, actx.sampleRate);
      for (var c = 0; c < 2; c++) {
        var d = ir.getChannelData(c);
        for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4);
      }
      var conv = actx.createConvolver(); conv.buffer = ir;
      bgVerb = actx.createGain(); bgVerb.gain.value = 0.22;
      bgVerb.connect(conv); conv.connect(comp);
    } catch (e) { bgBus = null; }
    return bgBus;
  }
  // One bongo hit. side 0 is the big low drum, side 1 the small high drum.
  // edge: hit near the rim for a brighter, ringing sound.
  function bongoHit(side, vel, edge, delay) {
    if (!audioReady() || !bongoBus() || !noise()) return;
    var t = actx.currentTime + (delay || 0), soft = calm();
    vel = clamp(vel, 0.08, 1) * (soft ? 0.55 : 0.9);
    var f = (side ? 540 : 360) * rand(0.985, 1.015) * (edge ? 1.03 : 0.96);
    var dec = (side ? 0.2 : 0.3) * (edge ? 1.15 : 0.8);
    var out = actx.createGain(), tone = actx.createBiquadFilter();
    out.gain.value = vel;
    tone.type = "lowpass"; tone.frequency.value = soft ? 2400 : 7000;
    out.connect(tone); tone.connect(bgBus); tone.connect(bgVerb);
    // the drum skin rings at a few pitches that drop quickly after the hit
    [[1, 0.8, 1], [1.59, 0.3, 0.55], [2.14, 0.16, 0.4], [2.65, 0.07, 0.3]].forEach(function (m) {
      var o = actx.createOscillator(), g = actx.createGain(), ff = f * m[0], d = dec * m[2];
      o.frequency.setValueAtTime(ff * 1.25, t);
      o.frequency.exponentialRampToValueAtTime(ff, t + 0.028);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(m[1], t + (soft ? 0.004 : 0.0015));
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g); g.connect(out);
      o.start(t); o.stop(t + d + 0.03);
    });
    // the slap of the hand on the skin
    var n = actx.createBufferSource(), bp = actx.createBiquadFilter(), ng = actx.createGain();
    var nd = edge ? 0.05 : 0.03;
    n.buffer = noiseBuf; bp.type = "bandpass"; bp.frequency.value = edge ? 3400 : 1900; bp.Q.value = 0.8;
    ng.gain.setValueAtTime((edge ? 0.6 : 0.35) * (soft ? 0.5 : 1), t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + nd);
    n.connect(bp); bp.connect(ng); ng.connect(out);
    n.start(t, Math.random() * 1.5); n.stop(t + nd + 0.02);
  }
  // A cymbal crash: bright noise plus a shimmer of metal tones. size 0..1
  function cymbalCrash(size) {
    if (!audioReady() || !bongoBus() || !noise()) return;
    var t = actx.currentTime, soft = calm();
    size = clamp(size, 0.25, 1);
    var dur = (soft ? 1.5 : 2.8) * (0.55 + 0.45 * size), peak = (soft ? 0.22 : 0.55) * (0.45 + 0.55 * size);
    var out = actx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(peak, t + 0.004);
    out.gain.exponentialRampToValueAtTime(peak * 0.4, t + 0.15);
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    var hp = actx.createBiquadFilter(), lp = actx.createBiquadFilter();
    hp.type = "highpass"; hp.frequency.value = soft ? 2600 : 3200;
    lp.type = "lowpass"; lp.frequency.value = soft ? 6500 : 13000;
    hp.connect(lp); lp.connect(out); out.connect(bgBus); out.connect(bgVerb);
    var n = actx.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
    n.connect(hp); n.start(t, Math.random()); n.stop(t + dur + 0.1);
    var mg = actx.createGain(); mg.gain.value = 0.1; mg.connect(hp);
    [263, 400, 421, 474, 587, 845].forEach(function (fq) {
      var o = actx.createOscillator(); o.type = "square"; o.frequency.value = fq * 1.7;
      o.connect(mg); o.start(t); o.stop(t + dur + 0.1);
    });
  }
  // The play-along band: bass, keys, marimba and shaker.
  function bandNote(kind, freq, t, gain, dest) {
    var o, g, f;
    if (kind === "shaker") {
      if (!noise()) return;
      var n = actx.createBufferSource(); f = actx.createBiquadFilter(); g = actx.createGain();
      n.buffer = noiseBuf; f.type = "highpass"; f.frequency.value = 6500;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
      n.connect(f); f.connect(g); g.connect(dest); n.start(t, Math.random() * 1.5); n.stop(t + 0.1);
      return;
    }
    var spec = {
      bass: { types: [["triangle", 1, 1], ["sine", 2, 0.35]], dec: 0.42, att: 0.008, lp: 900 },
      keys: { types: [["triangle", 1, 1], ["sine", 2, 0.2]], dec: 0.28, att: 0.005, lp: 2600 },
      marimba: { types: [["sine", 1, 1], ["sine", 3.98, 0.18]], dec: 0.55, att: 0.003, lp: 5000 }
    }[kind];
    f = actx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = spec.lp; f.connect(dest);
    spec.types.forEach(function (p) {
      o = actx.createOscillator(); g = actx.createGain();
      o.type = p[0]; o.frequency.value = freq * p[1];
      var d = spec.dec / (p[1] > 2 ? 3 : 1);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain * p[2], t + spec.att);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g); g.connect(f); o.start(t); o.stop(t + d + 0.05);
    });
  }
  // A happy "ta-da" for the echo game.
  function cheerSound(big) {
    arpeggio(10, big ? 5 : 4, 0.09, { gain: 0.16, decay: 1.4 });
    if (big) setTimeout(function () { cymbalCrash(0.3); }, 380);
  }

  var DANCERS = [
    { kind: "frog", name: "frog", body: "#4cc46a", belly: "#d3f5b8" },
    { kind: "bear", name: "bear", body: "#a8703f", belly: "#ecd0a6" },
    { kind: "penguin", name: "penguin", body: "#2f3a52", belly: "#f4f6fb" },
    { kind: "cat", name: "cat", body: "#f29a3a", belly: "#ffe4bd" },
    { kind: "bunny", name: "bunny", body: "#efe9f4", belly: "#ffd6e6" }
  ];
  // The echo game: the monster plays one of these, then it is the student's turn.
  // Each beat is [time in beats, drum] where drum 0 is the big drum, 1 the small one.
  var ECHO_PATTERNS = [
    [[0, 0], [1, 1]],
    [[0, 0], [1, 0]],
    [[0, 1], [1, 1]],
    [[0, 0], [1, 1], [2, 0]],
    [[0, 0], [1, 0], [2, 1]],
    [[0, 1], [0.5, 1], [1.5, 0]],
    [[0, 0], [1, 1], [2, 0], [3, 1]],
    [[0, 0], [0.5, 0], [1.5, 1], [2.5, 1]],
    [[0, 1], [1, 0], [1.5, 0], [2.5, 1]],
    [[0, 0], [1, 0], [2, 1], [2.5, 1], [3.5, 0]]
  ];
  // The band: 4 bars of G, Em, C, D, in eighth notes.
  var BAND = {
    bass: [43, 40, 48, 50],
    chords: [[59, 62, 67], [59, 64, 67], [60, 64, 67], [57, 62, 66]],
    tune: [74, 0, 71, 0, 67, 69, 71, 0, 71, 0, 67, 0, 64, 0, 67, 0, 76, 0, 74, 72, 71, 0, 67, 0, 69, 0, 66, 0, 69, 71, 74, 0]
  };

  function Bongos() {
    var mode = bongoMode(), M = BONGO_MODES[mode];
    var drums = [
      { side: 0, hue: 22, x: 0, y: 0, r: 0, k: 1.08, flash: 0, dent: 0, wob: 0, hint: 0, ripples: [] },
      { side: 1, hue: 200, x: 0, y: 0, r: 0, k: 0.9, flash: 0, dent: 0, wob: 0, hint: 0, ripples: [] }
    ];
    var bits = [], glows = [], notes = [], beams = 0, altSide = 0, t0 = 0, hits = [], total = 0;
    var holds = {}, roll = null, pendingAuto = 0, cym = { tilt: 0, v: 0, shine: 0 };
    var band = { on: false, level: 0, until: 0, step: 0, next: 0, out: null, pulse: 0 };
    var dancers = [], fewerFor = 0, nextDancer = 1;
    var echo = { state: "wait", t: 0, idx: 0, pat: null, played: 0, tries: [], last: 0, replays: 0, misses: 0, said: "", jump: 0, jv: 0, arm: [0, 0], mini: [0, 0], happy: 0 };
    function S() { return Math.min(W, H) / 700; }
    function calmK() { return calm() ? 0.5 : 1; }

    /* ---- Layout: the drums sit at the bottom; the top is for the cymbal, animals or monster ---- */
    function layout() {
      var top = mode === "animals" || mode === "echo" ? 0.52 : mode === "roll" ? 0.36 : 0.16;
      var avail = H * (0.97 - top);
      var r = Math.min(W * 0.2, avail / 2.1, H * 0.27) * Math.min(1.15, 0.9 + 0.1 * sizeK());
      var headY = H * 0.95 - r * 1.08 * 1.22;
      drums[0].r = r * drums[0].k; drums[1].r = r * drums[1].k;
      drums[0].x = W / 2 - r * 1.16; drums[1].x = W / 2 + r * 1.16;
      drums[0].y = drums[1].y = headY;
    }
    function whichDrum(x, y) {
      var best = 0, bestD = Infinity;
      drums.forEach(function (d, i) {
        var dx = (x - d.x) / d.r, dy = (y - d.y) / (d.r * 0.42), dd = Math.sqrt(dx * dx + dy * dy);
        if (dd < bestD) { bestD = dd; best = i; }
      });
      if (bestD > 1.25) best = x < W / 2 ? 0 : 1; // anywhere on the screen plays the nearest drum
      return { side: best, d: bestD };
    }

    /* ---- Hitting a drum ---- */
    function hit(side, vel, edge, x, y, quiet) {
      var d = drums[side];
      vel = vel === undefined ? 0.85 : vel;
      if (!quiet) bongoHit(side, vel, edge);
      d.flash = Math.min(1, d.flash + 0.55 * vel); d.dent = 1;
      if (d.ripples.length < 6) d.ripples.push({ x: x === undefined ? 0 : clamp((x - d.x) / d.r, -0.7, 0.7), y: y === undefined ? 0 : clamp((y - d.y) / (d.r * 0.42), -0.7, 0.7), t: 0 });
      splash(side, vel, x, y);
      hits.push(perfNow()); total++;
      if (hits.length > 60) hits.shift();
      onHit(side);
    }
    function splash(side, vel, x, y) {
      var d = drums[side], s = S() * sizeK(), n = Math.round((roll ? 3 : mode === "jam" ? 22 : 12) * calmK() * (0.5 + vel));
      var hx = x === undefined ? d.x : clamp(x, d.x - d.r * 0.8, d.x + d.r * 0.8);
      var hy = y === undefined ? d.y : clamp(y, d.y - d.r * 0.3, d.y + d.r * 0.3);
      var hue = (d.hue + rand(-40, 40) + total * 17) % 360;
      for (var i = 0; i < n && bits.length < 500; i++) {
        var a = rand(-Math.PI * 0.95, -Math.PI * 0.05), sp = rand(180, 620) * s * (calm() ? 0.6 : 1) * (0.6 + 0.5 * vel);
        bits.push({ x: hx, y: hy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: rand(5, 14) * s, hue: (hue + rand(-25, 25) + 360) % 360, life: 0, max: rand(0.8, 1.4) * (calm() ? 1.3 : 1), kind: "drop" });
      }
      if (!roll || roll.n % 3 === 0) glows.push({ x: hx, y: hy - d.r * 0.2, r: d.r * 1.6, hue: hue, a: (roll ? 0.2 : 0.38) * calmK() + 0.1, life: 0, max: 1.1 });
      if (glows.length > 8) glows.shift();
    }
    function confetti(x, y, count, spread) {
      var s = S() * sizeK();
      for (var i = 0; i < count && bits.length < 600; i++) {
        var a = rand(-Math.PI, 0), sp = rand(200, 800) * s * spread * (calm() ? 0.6 : 1);
        bits.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120 * s, r: rand(6, 12) * s, hue: rand(0, 360), life: 0, max: rand(1.6, 2.6), kind: "paper", rot: rand(0, TAU), vr: rand(-8, 8) });
      }
    }
    function recentHits(sec) {
      var now = perfNow(), n = 0;
      for (var i = hits.length - 1; i >= 0 && now - hits[i] < sec; i--) n++;
      return n;
    }
    function onHit(side) {
      if (mode === "band") startBand();
      else if (mode === "animals") danceAll();
      else if (mode === "echo" && echo.state === "turn") {
        echo.tries.push(side); echo.last = perfNow();
      }
    }

    /* ---- Play-along band ---- */
    function startBand() {
      band.until = perfNow() + (calm() ? 3.2 : 2.6); // keeps playing for a moment after the last hit
      if (band.on) return;
      band.on = true;
      band.next = perfNow() + 0.06;
      if (audioReady() && bongoBus()) {
        band.out = actx.createGain(); band.out.gain.value = 0.0001;
        band.out.connect(bgBus);
        band.out.gain.setTargetAtTime(calm() ? 0.5 : 0.75, actx.currentTime, 0.05);
      }
      announceSometimes("The band is playing!");
    }
    function stopBand(say) {
      if (!band.on) return;
      band.on = false;
      if (band.out) {
        var o = band.out; band.out = null;
        try { o.gain.setTargetAtTime(0.0001, actx.currentTime, 0.12); setTimeout(function () { try { o.disconnect(); } catch (e) { /* ignore */ } }, 1500); } catch (e) { /* ignore */ }
      }
      if (say) announce("The music stopped. Play the drums to start it again.");
    }
    function updateBand(dt) {
      var now = perfNow();
      if (band.on && now > band.until) stopBand(true);
      band.level += ((band.on ? 1 : 0) - band.level) * Math.min(1, dt * (band.on ? 6 : 3));
      band.pulse *= Math.exp(-dt * 5);
      if (!band.on) return;
      var stepLen = 60 / (calm() ? 84 : 100) / 2;
      while (band.next < now + 0.12) {
        var st = band.step % 32, bar = Math.floor(st / 8), b = st % 8, when = band.next;
        if (band.out && audioReady()) {
          var t = actx.currentTime + Math.max(0, when - now), out = band.out;
          var root = BAND.bass[bar];
          if (b === 0 || b === 3) bandNote("bass", mtof(root), t, 0.55, out);
          if (b === 4) bandNote("bass", mtof(root + 7), t, 0.45, out);
          if (b === 7) bandNote("bass", mtof(root + 12), t, 0.35, out);
          if (b === 1 || b === 3 || b === 6) BAND.chords[bar].forEach(function (m) { bandNote("keys", mtof(m), t, 0.07, out); });
          if (BAND.tune[st]) bandNote("marimba", mtof(BAND.tune[st]), t, 0.2, out);
          bandNote("shaker", 0, t, b % 2 ? 0.12 : 0.06, out);
        }
        if (b % 2 === 0) queueBeat(when, st);
        band.step++;
        band.next += stepLen;
      }
    }
    var beatQueue = [];
    function queueBeat(when, st) { beatQueue.push({ t: when, st: st }); }
    function flushBeats() {
      var now = perfNow();
      while (beatQueue.length && beatQueue[0].t <= now) {
        var q = beatQueue.shift();
        band.pulse = 1;
        if (BAND.tune[q.st] && notes.length < 30) {
          var d = drums[q.st % 4 < 2 ? 0 : 1], s = S() * sizeK();
          notes.push({ x: d.x + rand(-d.r * 0.6, d.r * 0.6), y: d.y - d.r * 0.4, vx: rand(-30, 30) * s, vy: -rand(70, 120) * s, hue: rand(0, 360), life: 0, max: 3.2, sz: rand(16, 26) * s, two: Math.random() < 0.4 });
        }
      }
    }

    /* ---- Drumroll ---- */
    function startRoll(auto) {
      if (roll) { if (!auto) roll.auto = 0; return; }
      roll = { t: 0, next: perfNow(), side: 0, auto: auto || 0, n: 0 };
    }
    function updateRoll(dt) {
      if (pendingAuto && perfNow() - pendingAuto > 0.08) { pendingAuto = 0; startRoll(1.6); }
      var anyHeld = Object.keys(holds).length > 0;
      if (!roll) return;
      roll.t += dt;
      var k = easeOut(Math.min(1, roll.t / 3.5));
      var gap = calm() ? 0.22 - 0.12 * k : 0.17 - 0.125 * k;
      var now = perfNow();
      while (roll.next <= now) {
        hit(roll.side, 0.3 + 0.65 * k, roll.n % 4 === 3, undefined, undefined, false);
        roll.side ^= 1; roll.n++;
        roll.next += gap;
      }
      drums.forEach(function (d) { d.wob = Math.sin(now * 60 + d.side) * k * d.r * 0.012 * calmK(); });
      cym.shine = Math.max(cym.shine, k * 0.6);
      if (k > 0.97) announceSometimes("A big drumroll! Let go for the crash.");
      if ((roll.auto && roll.t >= roll.auto) || (!roll.auto && !anyHeld)) endRoll();
    }
    function endRoll() {
      if (!roll) return;
      var r = roll; roll = null;
      drums.forEach(function (d) { d.wob = 0; });
      if (r.t < 0.3 && !r.auto) { announceSometimes("Hold down for a drumroll."); return; } // a quick tap is just one hit
      var size = clamp(r.t / 3.5, 0.25, 1);
      cymbalCrash(size);
      cym.v += (calm() ? 3 : 7) * size; cym.shine = 1;
      var cp = cymbalPos();
      confetti(cp.x, cp.y, Math.round((30 + 110 * size) * calmK()), 0.6 + 0.6 * size);
      announce(size > 0.8 ? "Crash! What a drumroll!" : "Crash!");
    }
    function cymbalPos() {
      var cr = drums[0].r * 0.8;
      return { x: W / 2, y: Math.max(cr * 0.72 + 16, drums[0].y - drums[0].r * 1.45), r: cr };
    }

    /* ---- Dancing animals ---- */
    function addDancer(i) {
      var s = dancerSize(), fromLeft = dancers.length % 2 === 0;
      dancers.push({ a: DANCERS[i % DANCERS.length], x: fromLeft ? -s : W + s, tx: 0, jy: 0, jv: 0, tilt: 0, tt: 0, arm: 0, squash: 0, out: false, face: fromLeft ? 1 : -1, ph: rand(0, TAU), move: 0 });
      placeDancers();
    }
    function dancerSize() { return Math.min(H * 0.17, W / 8) * Math.min(1.2, 0.9 + 0.1 * sizeK()); }
    function maxDancers() { return calm() ? 3 : 5; }
    function placeDancers() {
      var stay = dancers.filter(function (d) { return !d.out; }), n = stay.length;
      stay.forEach(function (d, i) { d.tx = W * (i + 1) / (n + 1); });
    }
    function danceAll() {
      var s = dancerSize(), g = 2600 * S();
      dancers.forEach(function (d, i) {
        if (d.out) return;
        d.move = (d.move + 1) % 4;
        setTimeout(function () {
          var h = s * (calm() ? 0.2 : 0.38) * (d.move === 2 ? 1.4 : 1);
          if (d.jy > -2) d.jv = -Math.sqrt(2 * g * h);
          d.squash = -0.12;
          d.tt = d.move === 1 ? 0.22 : d.move === 3 ? -0.22 : 0;
          d.arm = 1;
        }, i * 45);
      });
      var want = Math.min(maxDancers(), 1 + Math.floor(recentHits(6) / 4));
      var count = dancers.filter(function (d) { return !d.out; }).length;
      if (want > count) {
        var idx = nextDancer++;
        addDancer(idx);
        var nm = DANCERS[idx % DANCERS.length].name;
        setTimeout(function () { announce("A " + nm + " joined the dance!"); }, 400);
      }
    }
    function updateDancers(dt) {
      var s = dancerSize(), g = 2600 * S();
      var want = Math.min(maxDancers(), 1 + Math.floor(recentHits(6) / 4));
      var stay = dancers.filter(function (d) { return !d.out; });
      if (stay.length > want && stay.length > 1) {
        fewerFor += dt;
        if (fewerFor > 3) { // the newest animal waves goodbye and walks off
          fewerFor = 0;
          var last = stay[stay.length - 1];
          last.out = true; last.tx = last.x < W / 2 ? -s * 2 : W + s * 2;
          placeDancers();
        }
      } else fewerFor = 0;
      for (var i = dancers.length - 1; i >= 0; i--) {
        var d = dancers[i];
        var speed = (d.out ? 1.2 : 2.4) * (calm() ? 0.6 : 1);
        var dx = d.tx - d.x;
        d.x += dx * Math.min(1, dt * speed);
        if (Math.abs(dx) > 4) d.face = dx > 0 ? 1 : -1;
        if (Math.abs(dx) > s * 0.3 && d.jy >= 0 && d.jv >= 0) d.jv = -Math.sqrt(2 * g * s * 0.12); // little hops while walking
        d.jv += g * dt; d.jy += d.jv * dt;
        if (d.jy > 0) { if (d.jv > 300 * S()) d.squash = 0.14; d.jy = 0; d.jv = 0; }
        d.squash *= Math.exp(-dt * 9);
        d.tilt += (d.tt - d.tilt) * Math.min(1, dt * 10);
        d.tt *= Math.exp(-dt * 2.5);
        d.arm *= Math.exp(-dt * 3);
        d.ph += dt;
        if (d.out && (d.x < -s * 1.5 || d.x > W + s * 1.5)) dancers.splice(i, 1);
      }
    }

    /* ---- Echo game ---- */
    function beatLen() { return calm() ? 0.62 : 0.48; }
    function echoNext() {
      var i = echo.idx < ECHO_PATTERNS.length ? echo.idx : 3 + Math.floor(Math.random() * (ECHO_PATTERNS.length - 3));
      echo.idx++;
      echo.pat = ECHO_PATTERNS[i]; echo.replays = 0; echo.misses = 0;
      echoListen();
    }
    function echoListen() {
      echo.state = "listen"; echo.t = perfNow() + 0.9; echo.played = 0; echo.tries = [];
      announce("Listen to the monster.");
    }
    function updateEcho(dt) {
      var now = perfNow(), e = echo;
      if (e.state === "wait") { if (now > e.t) echoNext(); }
      else if (e.state === "listen") {
        while (e.played < e.pat.length && now >= e.t + e.pat[e.played][0] * beatLen()) {
          var side = e.pat[e.played][1];
          bongoHit(side, 0.8, false);
          e.mini[side] = 1; e.arm[side] = 1; drums[side].hint = 1;
          e.played++;
        }
        var end = e.t + e.pat[e.pat.length - 1][0] * beatLen() + 0.7;
        if (e.played >= e.pat.length && now > end) {
          e.state = "turn"; e.turnAt = now; e.tries = [];
          announce("Your turn!");
        }
      } else if (e.state === "turn") {
        if (e.tries.length) {
          if (now - e.last > (calm() ? 1.7 : 1.3) || e.tries.length >= e.pat.length + 4) echoResult();
        } else if (now - e.turnAt > 9 && e.replays < 1) { e.replays++; echoListen(); }
      } else if (e.state === "cheer") {
        if (now > e.t) echoNext();
      } else if (e.state === "again") {
        if (now > e.t) {
          if (e.misses >= 3) { e.idx = Math.max(0, e.idx - 2); echoNext(); } // after 3 tries, an easier one
          else { e.replays = 0; echoListen(); } // the monster plays the same beats again
        }
      }
      e.jv += 2600 * S() * dt; e.jump += e.jv * dt;
      if (e.jump > 0) { e.jump = 0; e.jv = 0; }
      e.mini[0] *= Math.exp(-dt * 6); e.mini[1] *= Math.exp(-dt * 6);
      e.arm[0] *= Math.exp(-dt * 7); e.arm[1] *= Math.exp(-dt * 7);
      e.happy *= Math.exp(-dt * 0.8);
    }
    // The same drums in the same order (big or small, and how many) counts as copied.
    function echoMatch(i) { return i < echo.pat.length && i < echo.tries.length && echo.pat[i][1] === echo.tries[i]; }
    function echoResult() {
      var e = echo, same = e.tries.length === e.pat.length && e.pat.every(function (p, i) { return echoMatch(i); });
      if (same) { // copied: a big cheer, then a new pattern
        e.state = "cheer"; e.t = perfNow() + 2.6; e.happy = 1;
        e.said = pick(["You copied it!", "Perfect echo!", "Just like me!", "You got it!"]);
        e.jv = -Math.sqrt(2 * 2600 * S() * monsterSize() * (calm() ? 0.2 : 0.4));
        cheerSound(true);
        var m = monsterPos();
        confetti(m.x, m.y - monsterSize() * 0.4, Math.round(80 * calmK()), 1);
        announce(e.said);
        return;
      }
      // not quite: a kind word, then the monster plays the same beats again
      e.misses++;
      e.state = "again"; e.t = perfNow() + 2.6; e.happy = 0.25;
      e.said = e.misses >= 3 ? "Good try! Let's try a new one." : pick(["Good try! Listen again.", "Nice try! Let's listen again.", "Let's try that again!"]);
      chime(noteFreq(7), { gain: 0.12, decay: 1.2 });
      chime(noteFreq(9), { gain: 0.12, decay: 1.2, delay: 0.18 });
      announce(e.said);
    }
    function monsterSize() { return Math.min(H * 0.16, W * 0.14) * Math.min(1.2, 0.9 + 0.1 * sizeK()); }
    function monsterPos() { return { x: W * 0.36, y: H * 0.3 }; }

    /* ---- Drawing ---- */
    function drawBackground(g, time) {
      var c = calm();
      var bg = g.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, c ? "#120a1f" : "#1d0f33");
      bg.addColorStop(0.6, c ? "#1c1029" : "#341545");
      bg.addColorStop(1, c ? "#24150f" : "#3d2412");
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      // the wooden stage floor
      var fy = drums[0].y + drums[0].r * 0.75;
      var fl = g.createLinearGradient(0, fy, 0, H);
      fl.addColorStop(0, c ? "#3a2414" : "#5a3418"); fl.addColorStop(1, c ? "#1e120a" : "#2c180b");
      g.fillStyle = fl; g.fillRect(0, fy, W, H - fy);
      g.strokeStyle = "rgba(0,0,0,0.18)"; g.lineWidth = 2;
      for (var i = 1; i < 5; i++) { var yy = fy + (H - fy) * i / 5; g.beginPath(); g.moveTo(0, yy); g.lineTo(W, yy); g.stroke(); }
      // a warm spotlight on the drums
      var sp = g.createRadialGradient(W / 2, drums[0].y, 0, W / 2, drums[0].y, Math.max(W, H) * 0.6);
      sp.addColorStop(0, c ? "rgba(255,200,140,0.12)" : "rgba(255,200,140,0.2)"); sp.addColorStop(1, "rgba(255,200,140,0)");
      g.fillStyle = sp; g.fillRect(0, 0, W, H);
      // band mode: coloured stage lights sway while the music plays
      if (mode === "band" && band.level > 0.01) {
        var left = Math.max(0, band.until - perfNow()), fade = band.on ? Math.min(1, 0.4 + left / 1.5) : 1;
        g.save(); g.globalCompositeOperation = "lighter";
        [0.2, 0.5, 0.8].forEach(function (fx, j) {
          var ang = Math.sin(time * 0.6 + j * 2.1) * 0.35, hue = (time * 20 + j * 120) % 360;
          var x0 = W * fx, len = H * 1.1, wdt = W * 0.16;
          g.save(); g.translate(x0, -10); g.rotate(ang);
          var lg = g.createLinearGradient(0, 0, 0, len);
          var a = band.level * fade * (c ? 0.1 : 0.18) * (0.75 + 0.25 * band.pulse);
          lg.addColorStop(0, "hsla(" + hue + ",90%,65%," + a + ")"); lg.addColorStop(1, "hsla(" + hue + ",90%,65%,0)");
          g.fillStyle = lg;
          g.beginPath(); g.moveTo(-wdt * 0.12, 0); g.lineTo(wdt * 0.12, 0); g.lineTo(wdt, len); g.lineTo(-wdt, len); g.closePath(); g.fill();
          g.restore();
        });
        g.restore();
      }
    }
    function drawDrum(g, d) {
      var r = d.r, ry = r * 0.42, x = d.x + d.wob, y = d.y + d.dent * r * 0.025, sh = r * 0.88, bw = r * 0.86;
      // shadow
      g.fillStyle = "rgba(0,0,0,0.35)";
      g.beginPath(); g.ellipse(x, d.y + sh + ry * 0.45, r * 1.0, ry * 0.5, 0, 0, TAU); g.fill();
      // wooden shell, a little narrower at the bottom
      var wood = g.createLinearGradient(x - r, 0, x + r, 0);
      wood.addColorStop(0, "#3d1a08"); wood.addColorStop(0.28, "#a85a24"); wood.addColorStop(0.42, "#dc9450");
      wood.addColorStop(0.62, "#9a4c1c"); wood.addColorStop(1, "#331505");
      g.fillStyle = wood;
      g.save();
      g.beginPath(); g.moveTo(x - r, y);
      g.lineTo(x - bw, y + sh);
      g.ellipse(x, y + sh, bw, ry * 0.8, 0, Math.PI, 0, true);
      g.lineTo(x + r, y); g.closePath(); g.fill();
      g.clip(); // the painted band stays on the shell
      // a painted band in the drum's own colour (orange for the big drum, blue for the small one)
      var band2 = d.side ? "#3fb4ff" : "#ff8a3d", by = y + sh * 0.62, bww = r - (r - bw) * 0.62;
      g.strokeStyle = band2; g.lineWidth = Math.max(4, r * 0.13);
      g.beginPath(); g.ellipse(x, by, bww * 0.99, ry * 0.9, 0, Math.PI * 0.03, Math.PI * 0.97); g.stroke();
      g.strokeStyle = "rgba(255,230,170,0.7)"; g.lineWidth = Math.max(1.5, r * 0.025);
      [-1, 1].forEach(function (o) { g.beginPath(); g.ellipse(x, by + o * r * 0.085, bww * 0.99, ry * 0.9, 0, Math.PI * 0.03, Math.PI * 0.97); g.stroke(); });
      g.restore();
      // short metal tuning lugs under the rim
      g.strokeStyle = "#cfd3da"; g.lineCap = "round"; g.lineWidth = Math.max(3, r * 0.055);
      [-0.7, -0.24, 0.24, 0.7].forEach(function (f) {
        var lx = x + f * r * 0.97, ly = y + ry * Math.sqrt(1 - f * f) * 0.95;
        g.beginPath(); g.moveTo(lx, ly); g.lineTo(lx - f * (r - bw) * 0.3, ly + sh * 0.3); g.stroke();
      });
      g.lineCap = "butt";
      // the drum skin
      var hy = y;
      var skin = g.createRadialGradient(x - r * 0.25, hy - ry * 0.3, r * 0.05, x, hy, r);
      skin.addColorStop(0, "#fbf1d8"); skin.addColorStop(0.7, "#ecd6a6"); skin.addColorStop(1, "#c9a66b");
      g.fillStyle = skin;
      g.beginPath(); g.ellipse(x, hy, r * 0.95, ry * 0.92, 0, 0, TAU); g.fill();
      // glow of colour when it is hit, and ripples across the skin
      g.save();
      g.beginPath(); g.ellipse(x, hy, r * 0.95, ry * 0.92, 0, 0, TAU); g.clip();
      if (d.flash > 0.01) {
        g.fillStyle = "hsla(" + d.hue + ",90%,60%," + (d.flash * (calm() ? 0.3 : 0.5)).toFixed(3) + ")";
        g.fillRect(x - r, hy - ry, r * 2, ry * 2);
      }
      if (d.hint > 0.01) { // the echo monster played this drum
        g.fillStyle = "hsla(285,90%,70%," + (d.hint * 0.45).toFixed(3) + ")";
        g.fillRect(x - r, hy - ry, r * 2, ry * 2);
      }
      d.ripples.forEach(function (rp) {
        var k = rp.t / 0.7, rr = r * (0.1 + 0.9 * k);
        g.strokeStyle = "rgba(120,70,20," + (0.45 * (1 - k)).toFixed(3) + ")";
        g.lineWidth = Math.max(2, r * 0.03 * (1 - k));
        g.beginPath(); g.ellipse(x + rp.x * r * 0.9, hy + rp.y * ry * 0.9, rr, rr * 0.42, 0, 0, TAU); g.stroke();
      });
      g.restore();
      // the metal rim
      var rim = g.createLinearGradient(x - r, hy - ry, x + r, hy + ry);
      rim.addColorStop(0, "#f2f4f7"); rim.addColorStop(0.5, "#8d939c"); rim.addColorStop(1, "#e3e6ea");
      g.strokeStyle = rim; g.lineWidth = Math.max(3, r * 0.08);
      g.beginPath(); g.ellipse(x, hy, r * 0.97, ry * 0.95, 0, 0, TAU); g.stroke();
    }
    function drawBlock(g) { // the wooden block that joins the two drums
      var a = drums[0], b = drums[1], y = a.y + a.r * 0.35, h = a.r * 0.28;
      g.fillStyle = "#6e3412";
      g.fillRect(a.x + a.r * 0.85, y, (b.x - b.r * 0.85) - (a.x + a.r * 0.85), h);
      g.fillStyle = "rgba(255,210,150,0.25)";
      g.fillRect(a.x + a.r * 0.85, y, (b.x - b.r * 0.85) - (a.x + a.r * 0.85), h * 0.25);
    }
    function drawCymbal(g, time) {
      var p = cymbalPos(), r = p.r;
      // stand
      g.strokeStyle = "#9aa0aa"; g.lineWidth = Math.max(3, r * 0.06);
      g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x, drums[0].y + drums[0].r * 0.2); g.stroke();
      // the ring of lights fills up as the drumroll grows
      // an arch of light bulbs that light up one by one as the drumroll grows
      var k = roll ? Math.min(1, roll.t / 3.5) : 0, n = 10, br = Math.max(6, r * 0.09);
      for (var i = 0; i < n; i++) {
        var a = Math.PI + (i / (n - 1)) * Math.PI, on = k * n > i + 0.01;
        var lx = p.x + Math.cos(a) * r * 1.2, ly = p.y - r * 0.05 + Math.sin(a) * r * 0.62;
        g.fillStyle = "rgba(0,0,0,0.45)"; g.beginPath(); g.arc(lx, ly, br * 1.35, 0, TAU); g.fill();
        g.fillStyle = on ? "hsl(" + (50 - i * 5) + ",100%," + (calm() ? 60 : 68) + "%)" : "rgba(255,255,255,0.14)";
        g.beginPath(); g.arc(lx, ly, br, 0, TAU); g.fill();
      }
      g.save(); g.translate(p.x, p.y); g.rotate(cym.tilt);
      if (cym.shine > 0.02) {
        g.globalCompositeOperation = "lighter";
        var gl = glow(45, 90, 60), gs = r * 2.6 * (0.6 + 0.4 * cym.shine);
        g.globalAlpha = cym.shine * (calm() ? 0.35 : 0.6);
        g.drawImage(gl, -gs / 2, -gs / 2, gs, gs);
        g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
      }
      var gold = g.createLinearGradient(-r, 0, r, 0);
      gold.addColorStop(0, "#a0701c"); gold.addColorStop(0.35, "#ffe08a"); gold.addColorStop(0.55, "#e6b444"); gold.addColorStop(1, "#8c5e14");
      g.fillStyle = gold;
      g.beginPath(); g.ellipse(0, 0, r, r * 0.16, 0, 0, TAU); g.fill();
      g.strokeStyle = "rgba(120,80,10,0.5)"; g.lineWidth = 1.5;
      [0.45, 0.7].forEach(function (f) { g.beginPath(); g.ellipse(0, 0, r * f, r * 0.16 * f, 0, 0, TAU); g.stroke(); });
      g.fillStyle = "#c99a35"; g.beginPath(); g.ellipse(0, -r * 0.04, r * 0.18, r * 0.08, 0, 0, TAU); g.fill();
      g.restore();
    }
    function drawDancer(g, d, baseY, time) {
      var s = dancerSize(), a = d.a, kind = a.kind;
      // shadow
      var sk = 1 / (1 - d.jy / (s * 2));
      g.fillStyle = "rgba(0,0,0," + (0.3 * Math.min(1, sk)).toFixed(3) + ")";
      g.beginPath(); g.ellipse(d.x, baseY, s * 0.42 * Math.min(1, sk), s * 0.08, 0, 0, TAU); g.fill();
      var bob = Math.sin(d.ph * 3) * s * 0.02;
      g.save(); g.translate(d.x, baseY + d.jy + bob); g.rotate(d.tilt);
      g.scale(1 - d.squash, 1 + d.squash);
      var body = a.body, dark = kind === "penguin" ? "#1d2436" : "rgba(0,0,0,0.25)";
      // feet
      g.fillStyle = kind === "penguin" ? "#f5a623" : kind === "frog" ? "#3aa856" : body;
      g.beginPath(); g.ellipse(-s * 0.18, -s * 0.03, s * 0.15, s * 0.07, 0, 0, TAU); g.ellipse(s * 0.18, -s * 0.03, s * 0.15, s * 0.07, 0, 0, TAU); g.fill();
      // arms: up when the drum is hit
      var up = d.arm, sw = Math.sin(d.ph * 4) * 0.2;
      g.strokeStyle = body; g.lineCap = "round"; g.lineWidth = s * (kind === "penguin" ? 0.13 : 0.1);
      [-1, 1].forEach(function (sd) {
        var ang = (0.5 + sw * sd) * (1 - up) + (-0.9) * up;
        g.beginPath(); g.moveTo(sd * s * 0.3, -s * 0.6);
        g.lineTo(sd * (s * 0.3 + Math.cos(ang) * s * 0.32), -s * 0.6 + Math.sin(ang) * s * 0.32 * (1 - 2 * up) + up * -s * 0.05); g.stroke();
      });
      g.lineCap = "butt";
      // body and tummy
      g.fillStyle = body;
      g.beginPath(); g.ellipse(0, -s * 0.45, s * 0.36, s * 0.42, 0, 0, TAU); g.fill();
      g.fillStyle = a.belly;
      g.beginPath(); g.ellipse(0, -s * 0.4, s * 0.24, s * 0.3, 0, 0, TAU); g.fill();
      // head and ears
      var hy = -s * 1.05, hr = s * (kind === "frog" ? 0.34 : 0.32);
      g.fillStyle = body;
      if (kind === "bear") { g.beginPath(); g.arc(-hr * 0.75, hy - hr * 0.75, hr * 0.35, 0, TAU); g.arc(hr * 0.75, hy - hr * 0.75, hr * 0.35, 0, TAU); g.fill(); }
      if (kind === "cat") {
        g.beginPath(); g.moveTo(-hr * 0.9, hy - hr * 0.3); g.lineTo(-hr * 0.6, hy - hr * 1.25); g.lineTo(-hr * 0.1, hy - hr * 0.8);
        g.moveTo(hr * 0.9, hy - hr * 0.3); g.lineTo(hr * 0.6, hy - hr * 1.25); g.lineTo(hr * 0.1, hy - hr * 0.8); g.fill();
      }
      if (kind === "bunny") {
        var flop = Math.sin(d.ph * 5) * 0.12 + d.tilt;
        [-1, 1].forEach(function (sd) {
          g.save(); g.translate(sd * hr * 0.42, hy - hr * 0.7); g.rotate(sd * 0.15 - flop);
          g.fillStyle = body; g.beginPath(); g.ellipse(0, -hr * 0.75, hr * 0.26, hr * 0.8, 0, 0, TAU); g.fill();
          g.fillStyle = "#ffc2d8"; g.beginPath(); g.ellipse(0, -hr * 0.75, hr * 0.13, hr * 0.6, 0, 0, TAU); g.fill();
          g.restore();
        });
      }
      g.fillStyle = body;
      g.beginPath();
      if (kind === "frog") g.ellipse(0, hy + hr * 0.15, hr * 1.2, hr * 0.85, 0, 0, TAU); else g.arc(0, hy, hr, 0, TAU);
      g.fill();
      if (kind === "penguin") { g.fillStyle = a.belly; g.beginPath(); g.ellipse(0, hy + hr * 0.2, hr * 0.7, hr * 0.62, 0, 0, TAU); g.fill(); }
      if (kind === "bear" || kind === "cat") { g.fillStyle = a.belly; g.beginPath(); g.ellipse(0, hy + hr * 0.35, hr * 0.45, hr * 0.32, 0, 0, TAU); g.fill(); }
      // eyes (the frog's sit on top of its head)
      var ey = kind === "frog" ? hy - hr * 0.55 : hy - hr * 0.1, ex = kind === "frog" ? hr * 0.55 : hr * 0.38;
      if (kind === "frog") { g.fillStyle = body; g.beginPath(); g.arc(-ex, ey, hr * 0.38, 0, TAU); g.arc(ex, ey, hr * 0.38, 0, TAU); g.fill(); }
      var blink = Math.sin(d.ph * 0.9 + d.x) > 0.985;
      g.fillStyle = "#fff";
      g.beginPath(); g.arc(-ex, ey, hr * 0.24, 0, TAU); g.arc(ex, ey, hr * 0.24, 0, TAU); g.fill();
      g.fillStyle = "#1a1a24";
      if (blink) { g.fillRect(-ex - hr * 0.2, ey - 1, hr * 0.4, 3); g.fillRect(ex - hr * 0.2, ey - 1, hr * 0.4, 3); }
      else { g.beginPath(); g.arc(-ex + hr * 0.04, ey + hr * 0.03, hr * 0.13, 0, TAU); g.arc(ex + hr * 0.04, ey + hr * 0.03, hr * 0.13, 0, TAU); g.fill(); }
      // nose or beak, and a big smile
      if (kind === "penguin") { g.fillStyle = "#f5a623"; g.beginPath(); g.moveTo(-hr * 0.15, hy + hr * 0.15); g.lineTo(hr * 0.15, hy + hr * 0.15); g.lineTo(0, hy + hr * 0.42); g.fill(); }
      else if (kind !== "frog") { g.fillStyle = kind === "bunny" ? "#ff8fb4" : "#3a2216"; g.beginPath(); g.ellipse(0, hy + hr * 0.22, hr * 0.12, hr * 0.08, 0, 0, TAU); g.fill(); }
      g.strokeStyle = "#3a2216"; g.lineWidth = Math.max(2, s * 0.025);
      g.beginPath(); g.arc(0, hy + hr * (kind === "frog" ? 0.15 : 0.3), hr * (kind === "frog" ? 0.55 : 0.28) * (1 + up * 0.25), 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
      if (kind === "cat") {
        g.lineWidth = 1.5; g.strokeStyle = "rgba(60,30,10,0.6)";
        [-1, 1].forEach(function (sd) { for (var w = -1; w <= 1; w++) { g.beginPath(); g.moveTo(sd * hr * 0.3, hy + hr * 0.3); g.lineTo(sd * hr * 0.95, hy + hr * (0.25 + w * 0.12)); g.stroke(); } });
      }
      // rosy cheeks
      g.fillStyle = "rgba(255,120,150,0.35)";
      g.beginPath(); g.arc(-hr * 0.6, hy + hr * 0.25, hr * 0.14, 0, TAU); g.arc(hr * 0.6, hy + hr * 0.25, hr * 0.14, 0, TAU); g.fill();
      g.restore();
    }
    function drawMonster(g, time) {
      var e = echo, m = monsterSize(), p = monsterPos(), x = p.x, y = p.y + e.jump;
      var mini = { r: m * 0.42, y: p.y + m * 0.78 };
      // its own little bongos
      [0, 1].forEach(function (sd) {
        var d = { side: sd, hue: drums[sd].hue, x: x + (sd ? 1 : -1) * m * 0.55, y: mini.y, r: mini.r * (sd ? 0.9 : 1.08), flash: e.mini[sd], dent: e.mini[sd], wob: 0, hint: 0, ripples: [] };
        drawDrum(g, d);
      });
      var squ = Math.sin(time * 2) * 0.03;
      g.save(); g.translate(x, y);
      // horns
      g.fillStyle = "#ffd65c";
      g.beginPath(); g.moveTo(-m * 0.45, -m * 0.6); g.lineTo(-m * 0.62, -m * 1.05); g.lineTo(-m * 0.2, -m * 0.75);
      g.moveTo(m * 0.45, -m * 0.6); g.lineTo(m * 0.62, -m * 1.05); g.lineTo(m * 0.2, -m * 0.75); g.fill();
      // body
      var bodyG = g.createRadialGradient(-m * 0.2, -m * 0.4, m * 0.1, 0, -m * 0.1, m * 0.9);
      bodyG.addColorStop(0, "#c58bff"); bodyG.addColorStop(1, "#7a3fd1");
      g.fillStyle = bodyG;
      g.beginPath(); g.ellipse(0, -m * 0.1, m * 0.72 * (1 + squ), m * 0.68 * (1 - squ), 0, 0, TAU); g.fill();
      // arms reach to the little drums
      g.strokeStyle = "#8f52e0"; g.lineCap = "round"; g.lineWidth = m * 0.14;
      [0, 1].forEach(function (sd) {
        var dir = sd ? 1 : -1, down = e.arm[sd], cheer = Math.min(1, e.happy * 1.5);
        // resting hands hover over its drums, a beat brings a hand down, a cheer throws them up
        var hx = dir * m * (0.55 + 0.35 * cheer), hy2 = (m * 0.42 + down * m * 0.32) * (1 - cheer) + cheer * -m * 0.85;
        var sx = dir * m * 0.58, sy = -m * 0.05;
        g.strokeStyle = "#8f52e0"; g.lineWidth = m * 0.15;
        g.beginPath(); g.moveTo(sx, sy); g.lineTo(hx, hy2 - e.jump * 0); g.stroke();
        g.fillStyle = "#a66bf0"; g.beginPath(); g.arc(hx, hy2, m * 0.13, 0, TAU); g.fill();
      });
      g.lineCap = "butt";
      // eyes look at the drum it is playing, or at you
      var look = e.state === "listen" ? (e.arm[1] > e.arm[0] ? 1 : -1) * 0.3 * Math.max(e.arm[0], e.arm[1]) : 0;
      [-1, 1].forEach(function (sd) {
        g.fillStyle = "#fff"; g.beginPath(); g.arc(sd * m * 0.25, -m * 0.3, m * 0.17, 0, TAU); g.fill();
        g.fillStyle = "#1a1030"; g.beginPath(); g.arc(sd * m * 0.25 + look * m * 0.2, -m * 0.27 + (e.state === "listen" ? m * 0.04 : 0), m * 0.08, 0, TAU); g.fill();
      });
      // mouth: an O while it listens to you, a big smile when it cheers
      g.fillStyle = "#3a0f4d";
      if (e.state === "turn") { g.beginPath(); g.ellipse(0, m * 0.08, m * 0.09, m * 0.11, 0, 0, TAU); g.fill(); }
      else { g.beginPath(); g.arc(0, m * 0.0, m * (0.22 + 0.12 * e.happy), 0.1 * Math.PI, 0.9 * Math.PI); g.closePath(); g.fill(); }
      g.restore();
      drawBubble2(g, x + m * 0.95, p.y - m * 0.85, m, time);
    }
    function drawBubble2(g, x, y, m, time) {
      var e = echo, text = e.state === "listen" ? "Listen..." : e.state === "turn" ? "Your turn!" : e.state === "cheer" || e.state === "again" ? e.said : "";
      if (!text) return;
      var fs = Math.max(20, Math.round(m * 0.32));
      g.font = "700 " + fs + "px 'Atkinson Hyperlegible', system-ui, sans-serif";
      var tw = g.measureText(text).width, pad = fs * 0.6, bw = tw + pad * 2, bh = fs * 1.7;
      x = Math.min(x, W - bw - 10);
      var pulse = e.state === "turn" ? 1 + Math.sin(time * 4) * 0.03 : 1;
      g.save(); g.translate(x + bw / 2, y + bh / 2); g.scale(pulse, pulse); g.translate(-(x + bw / 2), -(y + bh / 2));
      g.fillStyle = e.state === "turn" ? "#fff6c9" : "#ffffff";
      g.beginPath();
      if (g.roundRect) g.roundRect(x, y, bw, bh, bh / 2); else g.rect(x, y, bw, bh);
      g.moveTo(x + bh * 0.4, y + bh - 2); g.lineTo(x + bh * 0.05, y + bh + fs * 0.55); g.lineTo(x + bh * 0.95, y + bh - 2);
      g.fill();
      g.fillStyle = "#2a1640"; g.textBaseline = "middle"; g.textAlign = "left";
      g.fillText(text, x + pad, y + bh / 2 + 1);
      g.restore();
      // the beats to copy, as dots: orange is the big drum, blue the small drum.
      if (!e.pat) return;
      var dots = e.pat, n = dots.length, dr = Math.max(9, m * 0.11), gap = dr * 2.8;
      var dx0 = x + pad * 0.5, dy = y + bh + fs * 1.2;
      // top row: the monster's beats. Bottom row: what you played. A white ring
      // shows a beat you matched, but only once your turn is over.
      var judged = e.state === "cheer" || e.state === "again";
      for (var i = 0; i < n; i++) {
        var sd = dots[i][1], shown = e.state === "listen" ? i < e.played : true;
        var cx = dx0 + i * gap;
        g.globalAlpha = shown ? 1 : 0.25;
        g.fillStyle = sd ? "#3fb4ff" : "#ff8a3d";
        g.beginPath(); g.arc(cx, dy, dr * (sd ? 0.85 : 1.05), 0, TAU); g.fill();
        if (judged && echoMatch(i)) { g.strokeStyle = "#fff"; g.lineWidth = 3; g.beginPath(); g.arc(cx, dy, dr * 1.35, 0, TAU); g.stroke(); }
      }
      g.globalAlpha = 1;
      if (e.state === "turn" || judged) {
        for (i = 0; i < Math.min(e.tries.length, n + 4); i++) {
          var cx2 = dx0 + i * gap;
          if (cx2 > W - dr) break;
          g.fillStyle = e.tries[i] ? "#3fb4ff" : "#ff8a3d";
          g.beginPath(); g.arc(cx2, dy + dr * 3, dr * (e.tries[i] ? 0.85 : 1.05), 0, TAU); g.fill();
          if (judged && !echoMatch(i)) { // a different drum, or an extra beat
            g.strokeStyle = "rgba(255,255,255,0.55)"; g.lineWidth = 2; g.setLineDash([4, 4]);
            g.beginPath(); g.arc(cx2, dy + dr * 3, dr * 1.35, 0, TAU); g.stroke(); g.setLineDash([]);
          }
        }
      }
    }
    function drawNote(g, n) {
      var a = clamp(Math.min(n.life / 0.3, (n.max - n.life) / 0.8), 0, 1), s = n.sz;
      g.globalAlpha = a * 0.9;
      g.fillStyle = "hsl(" + n.hue + ",85%,70%)"; g.strokeStyle = g.fillStyle; g.lineWidth = Math.max(2, s * 0.14);
      g.beginPath(); g.ellipse(n.x, n.y, s * 0.42, s * 0.3, -0.4, 0, TAU); g.fill();
      g.beginPath(); g.moveTo(n.x + s * 0.36, n.y - s * 0.05); g.lineTo(n.x + s * 0.36, n.y - s * 1.2);
      if (n.two) { g.lineTo(n.x + s * 1.2, n.y - s * 1.35); g.lineTo(n.x + s * 1.2, n.y - s * 0.2); g.stroke(); g.beginPath(); g.ellipse(n.x + s * 0.84, n.y - s * 0.15, s * 0.42, s * 0.3, -0.4, 0, TAU); g.fill(); }
      else { g.quadraticCurveTo(n.x + s * 0.9, n.y - s * 0.9, n.x + s * 0.8, n.y - s * 0.5); g.stroke(); }
      g.globalAlpha = 1;
    }

    return {
      label: M.label,
      hint: M.name + ": " + M.hint,
      holdExtra: mode === "roll" ? 10 : 0, // holding is the drumroll here, so going back to the menu needs a longer hold
      start: function () {
        layout();
        if (mode === "animals") addDancer(0);
        if (mode === "echo") { echo.state = "wait"; echo.t = perfNow() + 1.6; }
        setTimeout(function () { announce(M.name + ". " + M.hint); }, 700);
      },
      resize: function () { layout(); placeDancers(); },
      stop: function () { stopBand(false); roll = null; holds = {}; pendingAuto = 0; },
      hold: function (on) {
        if (mode !== "roll") return;
        if (on) { pendingAuto = 0; holds.key = 1; startRoll(0); } else delete holds.key;
      },
      down: function (id, x, y) {
        var w = whichDrum(x, y), edge = w.d > 0.62 && w.d < 1.25;
        if (mode === "roll") { holds["p" + id] = 1; if (!roll) startRoll(0); return; }
        hit(w.side, 0.85, edge, x, y);
      },
      move: function () {},
      up: function (id) { delete holds["p" + id]; },
      dwell: function (x, y) {
        var w = whichDrum(x, y);
        if (mode === "roll") { startRoll(1.6); return; }
        hit(w.side, 0.85, false, x, y);
      },
      press: function (key) {
        if (mode === "roll") { if (!roll) pendingAuto = perfNow(); return; } // a tap from Switch Control gets a short drumroll
        var how = settings.bongoSwitch || "turns", side;
        if (key === "ArrowLeft") side = 0;
        else if (key === "ArrowRight") side = 1;
        else if (how === "two" && (key === " " || key === "Spacebar")) side = 0;
        else if (how === "two" && key === "Enter") side = 1;
        if (side === undefined && how === "both") { hit(0, 0.7, false); hit(1, 0.7, false); return; }
        if (side === undefined) { side = altSide; altSide ^= 1; }
        hit(side, 0.85, false);
      },
      update: function (dt) {
        t0 += dt;
        if (mode === "band") { updateBand(dt); flushBeats(); }
        if (mode === "roll") updateRoll(dt);
        if (mode === "animals") updateDancers(dt);
        if (mode === "echo") updateEcho(dt);
        drums.forEach(function (d) {
          d.flash *= Math.exp(-dt * 4); d.dent *= Math.exp(-dt * 14); d.hint *= Math.exp(-dt * 3);
          for (var i = d.ripples.length - 1; i >= 0; i--) { d.ripples[i].t += dt; if (d.ripples[i].t > 0.7) d.ripples.splice(i, 1); }
        });
        // the cymbal swings after a crash
        cym.v += (-cym.tilt * 60 - cym.v * 4) * dt; cym.tilt += cym.v * dt * 0.1;
        cym.tilt = clamp(cym.tilt, -0.5, 0.5);
        if (!roll) cym.shine *= Math.exp(-dt * 1.6);
        var gr = 900 * S();
        for (var i = bits.length - 1; i >= 0; i--) {
          var b = bits[i];
          b.life += dt;
          if (b.life > b.max) { bits.splice(i, 1); continue; }
          if (b.kind === "paper") { b.vx *= Math.exp(-dt * 1.8); b.vy = b.vy * Math.exp(-dt * 1.8) + gr * 0.5 * dt; b.rot += b.vr * dt; }
          else b.vy += gr * dt;
          b.x += b.vx * dt; b.y += b.vy * dt;
        }
        for (i = glows.length - 1; i >= 0; i--) { glows[i].life += dt; if (glows[i].life > glows[i].max) glows.splice(i, 1); }
        for (i = notes.length - 1; i >= 0; i--) {
          var n = notes[i]; n.life += dt; n.x += n.vx * dt + Math.sin(n.life * 3) * 0.4; n.y += n.vy * dt;
          if (n.life > n.max) notes.splice(i, 1);
        }
      },
      draw: function (g, time) {
        if (!drums[0].r) layout();
        drawBackground(g, time);
        // soft coloured glows behind the drums
        g.save(); g.globalCompositeOperation = "lighter";
        glows.forEach(function (gl) {
          var k = gl.life / gl.max, a = gl.a * (1 - k) * Math.min(1, gl.life / 0.08);
          var img = glow(gl.hue, sat(), light()), sz = gl.r * 2 * (0.8 + 0.4 * k);
          g.globalAlpha = a; g.drawImage(img, gl.x - sz / 2, gl.y - sz / 2, sz, sz);
        });
        g.globalAlpha = 1; g.restore();
        if (mode === "roll") drawCymbal(g, time);
        if (mode === "animals") {
          var baseY = H * 0.47;
          g.fillStyle = "rgba(255,255,255,0.05)"; g.fillRect(0, baseY - 2, W, 4);
          dancers.forEach(function (d) { drawDancer(g, d, baseY, time); });
        }
        if (mode === "echo") drawMonster(g, time);
        drawBlock(g);
        drawDrum(g, drums[0]); drawDrum(g, drums[1]);
        notes.forEach(function (n) { drawNote(g, n); });
        // colourful splashes and confetti
        bits.forEach(function (b) {
          var a = clamp(1 - (b.life / b.max), 0, 1);
          g.globalAlpha = Math.min(1, a * 1.6);
          g.fillStyle = "hsl(" + b.hue + "," + sat() + "%," + light() + "%)";
          if (b.kind === "paper") {
            g.save(); g.translate(b.x, b.y); g.rotate(b.rot);
            g.fillRect(-b.r / 2, -b.r * 0.3, b.r, b.r * 0.6 * Math.abs(Math.cos(b.rot * 1.3)) + 1);
            g.restore();
          } else {
            g.beginPath(); g.arc(b.x, b.y, b.r * (0.6 + 0.4 * a), 0, TAU); g.fill();
            g.fillStyle = "rgba(255,255,255,0.45)";
            g.beginPath(); g.arc(b.x - b.r * 0.25, b.y - b.r * 0.25, b.r * 0.25, 0, TAU); g.fill();
          }
        });
        g.globalAlpha = 1;
      }
    };
  }

  /* =====================================================================
     Sing and See (id "sing"): the picture answers any sound the microphone
     hears: a voice, a hum, a clap, a drum or an instrument. Louder sounds make
     bigger, brighter changes; higher notes sit higher and change the colour
     (low = red, high = purple). Three pictures, picked in Settings:
     Ripples, Garden and Sun. A tap, a look or a switch press makes a
     "pretend sound", so everyone can play, with or without a voice.
     PRIVACY: the microphone is only measured, many times a second, on this
     device (how loud, how high). Nothing is recorded, saved or sent, and the
     microphone is turned off when you leave the activity or hide the page.
     It plays no sound of its own (that would feed back into the microphone).
     ===================================================================== */
  var SING_STYLES = { ripples: 1, garden: 1, sun: 1, paint: 1, fireworks: 1, creatures: 1, photo: 1, galaxy: 1 };
  function singStyle() { return SING_STYLES[settings.singStyle] ? settings.singStyle : "ripples"; }
  // How loud (in dB) a sound must be to count, for each "How easily it hears" choice.
  var SING_FLOOR = { 1: -38, 2: -48, 3: -58, 4: -68 };
  function singFloor() { return SING_FLOOR[settings.singSens] || SING_FLOOR[2]; }
  var SING_HINTS = {
    ripples: "Make a sound and watch the ripples. High notes go up, low notes go down.",
    garden: "Sing, hum or play to grow the flowers. Low notes grow the red ones, high notes the purple ones.",
    sun: "Sing and the sun shines. High notes lift it up, low notes bring it down.",
    paint: "Sound paints the picture. High notes paint higher, and the note picks the colour.",
    fireworks: "Clap or make a loud sound for a firework. A long sound sends rockets up.",
    creatures: "Make a sound and the fish swim to it. Make it loud and they dance!",
    photo: "Make a sound and the picture comes into focus and glows.",
    galaxy: "Sing and the stars swirl faster and brighter. The note changes the colour."
  };
  if (params.has("sing") && SING_STYLES[params.get("sing")]) fromLink("singStyle", params.get("sing"));
  if (params.has("sens")) fromLink("singSens", clamp(Math.round(parseFloat(params.get("sens")) || 2), 1, 4));

  // The microphone (kept outside the activity so a style change does not ask again).
  var singMic = null, singState = "off", singTriedAt = 0, singWanted = false, singErrorAt = 0;
  function micInUse() { return !!singMic || singState === "asking"; }
  // iPad Safari: "playback" (used so sound works on silent) cannot use the microphone.
  function micSession(type) { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch (e) { /* ignore */ } }
  function micFlag(on) { if (window.AudioWake) window.AudioWake.recording = on; }
  function singStartMic() {
    if (singMic || singState === "asking") return;
    singTriedAt = Date.now();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      singState = "none"; singErrorAt = Date.now();
      announce("This browser cannot use the microphone here. Tapping still makes the picture move.");
      return;
    }
    setupAudio();
    singWanted = true;
    singState = "asking";
    micFlag(true);
    micSession("play-and-record");
    var gum = function (c) { return navigator.mediaDevices.getUserMedia(c); };
    // Plain, unprocessed sound, so instruments and soft hums come through as they are.
    gum({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, video: false })["catch"](function (err) {
      if (err && (err.name === "NotAllowedError" || err.name === "SecurityError")) throw err;
      return gum({ audio: true, video: false });
    }).then(function (stream) {
      if (singState !== "asking" || !actx) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      try {
        var src = actx.createMediaStreamSource(stream), an = actx.createAnalyser(), sink = actx.createGain();
        an.fftSize = 2048;
        an.smoothingTimeConstant = 0.55;
        sink.gain.value = 0; // silent: Safari only measures sound that goes somewhere
        src.connect(an); an.connect(sink); sink.connect(actx.destination);
        singMic = { stream: stream, src: src, an: an, sink: sink,
                    time: new Float32Array(an.fftSize), bytes: null, freq: new Uint8Array(an.frequencyBinCount) };
      } catch (e) {
        stream.getTracks().forEach(function (t) { t.stop(); });
        singState = "error"; singErrorAt = Date.now(); micFlag(false); micSession("playback");
        return;
      }
      singState = "on";
      if (actx.state !== "running" && actx.resume) { try { actx.resume(); } catch (e) { /* ignore */ } }
      announce("Listening. Sing, hum, clap or play.");
      stream.getAudioTracks().forEach(function (tr) {
        tr.addEventListener("ended", function () { if (singMic && singMic.stream === stream) { singStopMic(); singWanted = false; } });
      });
    }, function (err) {
      micFlag(false);
      micSession("playback");
      if (singState !== "asking") return;
      var n = err && err.name;
      singState = n === "NotFoundError" ? "none" : n === "NotAllowedError" || n === "SecurityError" ? "blocked" : "error";
      singWanted = false;
      singErrorAt = Date.now();
      announce(singState === "blocked" ? "The microphone is blocked for this page. Tapping still makes the picture move."
             : singState === "none" ? "No microphone was found. Tapping still makes the picture move."
             : "The microphone could not start. Tapping still makes the picture move.");
    });
  }
  function singStopMic() {
    var m = singMic;
    singMic = null;
    if (m) {
      try { m.src.disconnect(); m.an.disconnect(); m.sink.disconnect(); } catch (e) { /* ignore */ }
      m.stream.getTracks().forEach(function (t) { t.stop(); }); // the microphone light goes off
    }
    if (singState === "on" || singState === "asking") singState = "off";
    micFlag(false);
    micSession("playback");
  }

  function SingAndSee() {
    var snd = { level: 0, raw: 0, pitchT: 0.5, pitched: false, hue: 140, onset: false, clap: false, bands: new Float32Array(24) };
    var ambient = -95, avgRaw = 0, lastOnset = 0, pitchSm = -1, nowT = 0, style = singStyle();
    var fake = { cur: 0, held: false, until: 0, pitchT: 0.5, x: -1, y: -1, kick: false };
    var dec = null, nsdf = null, bandEdges = null, edgesFor = 0;

    function toT(hz) { return clamp(Math.log(hz / 90) / Math.log(10), 0, 1); } // 90 Hz to 900 Hz

    // The note's pitch (autocorrelation, McLeod style). Returns null when there is no clear note.
    function detectPitch(buf, sr) {
      var step = sr > 30000 ? 2 : 1, n = Math.min(1024, Math.floor(buf.length / step)), i;
      if (!dec || dec.length !== n) { dec = new Float32Array(n); nsdf = new Float32Array(n); }
      for (i = 0; i < n; i++) dec[i] = buf[i * step];
      var fs = sr / step;
      var minLag = Math.max(2, Math.floor(fs / 1100)), maxLag = Math.min(Math.floor(n / 2) - 1, Math.ceil(fs / 70));
      var m = n - maxLag, e0 = 0, el = 0;
      for (i = 0; i < m; i++) e0 += dec[i] * dec[i];
      if (e0 < 1e-7) return null;
      for (i = minLag; i < minLag + m; i++) el += dec[i] * dec[i];
      for (var lag = minLag; lag <= maxLag; lag++) {
        var r = 0;
        for (i = 0; i < m; i++) r += dec[i] * dec[i + lag];
        nsdf[lag] = 2 * r / (e0 + el + 1e-12);
        if (lag + m < n) el += dec[lag + m] * dec[lag + m] - dec[lag] * dec[lag];
      }
      // Peaks after the first dip below zero; take the first one close to the best.
      var peaks = [], below = false, bestV = 0, curLag = -1, curV = -1;
      for (lag = minLag; lag <= maxLag; lag++) {
        var v = nsdf[lag];
        if (v < 0) {
          if (curLag > 0) { peaks.push([curLag, curV]); curLag = -1; curV = -1; }
          below = true;
          continue;
        }
        if (below && v > curV) { curV = v; curLag = lag; }
      }
      if (curLag > 0) peaks.push([curLag, curV]);
      peaks.forEach(function (p) { if (p[1] > bestV) bestV = p[1]; });
      if (bestV < 0.5) return null;
      var pick1 = null;
      for (i = 0; i < peaks.length; i++) if (peaks[i][1] >= bestV * 0.88) { pick1 = peaks[i]; break; }
      var L = pick1[0], a = nsdf[L - 1] || 0, b = nsdf[L], c = L + 1 <= maxLag ? nsdf[L + 1] : b;
      var den = a - 2 * b + c, shift = den ? clamp(0.5 * (a - c) / den, -0.5, 0.5) : 0;
      return { hz: fs / (L + shift), clarity: pick1[1] };
    }
    function makeEdges(sr, bins) {
      bandEdges = [];
      var binHz = sr / 2 / bins;
      for (var k = 0; k <= 24; k++) bandEdges.push(Math.max(1, Math.round(80 * Math.pow(6000 / 80, k / 24) / binHz)));
      edgesFor = sr;
    }

    function listen(dt) {
      var raw = 0, pitched = false, pT = -1, i;
      for (i = 0; i < 24; i++) snd.bands[i] *= Math.max(0, 1 - dt * 6);
      if (singMic && actx) {
        var an = singMic.an, b = singMic.time;
        if (an.getFloatTimeDomainData) an.getFloatTimeDomainData(b);
        else {
          if (!singMic.bytes) singMic.bytes = new Uint8Array(an.fftSize);
          an.getByteTimeDomainData(singMic.bytes);
          for (i = 0; i < b.length; i++) b[i] = (singMic.bytes[i] - 128) / 128;
        }
        var sum = 0;
        for (i = 0; i < b.length; i++) sum += b[i] * b[i];
        var db = 20 * Math.log(Math.sqrt(sum / b.length) || 1e-7) / Math.LN10;
        // The room's steady background noise: learnt quickly when it gets quieter, very slowly when louder.
        if (db < ambient) ambient += (db - ambient) * Math.min(1, dt * 3);
        else ambient += (db - ambient) * Math.min(1, dt * 0.012);
        var floor = Math.max(singFloor(), Math.min(ambient + 6, singFloor() + 14));
        raw = clamp((db - floor) / 36, 0, 1);
        if (raw > 0.03) {
          var p = detectPitch(b, actx.sampleRate);
          if (p && p.clarity > 0.62 && p.hz > 70 && p.hz < 1100) { pitched = true; pT = toT(p.hz); }
        }
        // Loudness in 24 bands, low to high, for the Sun's rays.
        an.getByteFrequencyData(singMic.freq);
        var f = singMic.freq;
        if (edgesFor !== actx.sampleRate) makeEdges(actx.sampleRate, f.length);
        var gate = raw > 0.02 ? 0.35 + 0.65 * raw : 0;
        var wsum = 0, msum = 0;
        for (var k = 0; k < 24; k++) {
          var lo = bandEdges[k], hi = Math.max(lo + 1, bandEdges[k + 1]), mx = 0;
          for (var j = lo; j < hi && j < f.length; j++) if (f[j] > mx) mx = f[j];
          var v = clamp((mx / 255 - 0.3) / 0.6, 0, 1) * gate;
          if (v > snd.bands[k]) snd.bands[k] = v;
          wsum += v * k; msum += v;
        }
        if (!pitched && msum > 0.2) pT = clamp(wsum / msum / 23 * 1.3 - 0.1, 0, 1); // noisy sounds: colour by brightness
      }
      // The pretend sound from a tap, a look or a switch.
      var want = fake.held || nowT < fake.until ? 0.8 : 0;
      fake.cur += (want - fake.cur) * Math.min(1, dt * (want > fake.cur ? 10 : 3));
      if (fake.cur > 0.02 && fake.cur >= raw) {
        raw = fake.cur; pitched = true; pT = fake.pitchT;
        for (i = 0; i < 24; i++) {
          var d = (i / 23 - fake.pitchT) * 4.5;
          var fv = fake.cur * (Math.exp(-d * d) * 0.9 + 0.15 * Math.max(0, Math.sin(nowT * 7 + i)));
          if (fv > snd.bands[i]) snd.bands[i] = fv;
        }
      }
      var attack = calm() ? 5 : 16, release = calm() ? 1.3 : 2.8;
      snd.level += (raw - snd.level) * Math.min(1, dt * (raw > snd.level ? attack : release));
      snd.raw = raw;
      snd.pitched = pitched && pT >= 0;
      if (pT >= 0 && raw > 0.03) pitchSm = pitchSm < 0 ? pT : pitchSm + (pT - pitchSm) * Math.min(1, dt * (calm() ? 4 : 10));
      snd.pitchT = pitchSm < 0 ? 0.5 : pitchSm;
      snd.hue = snd.pitchT * 285;
      // A sudden sound: a clap, a drum hit, the start of a note.
      snd.onset = false;
      if ((fake.kick || (raw > 0.3 && raw - avgRaw > 0.22)) && nowT - lastOnset > 0.28) {
        snd.onset = true; snd.clap = !fake.kick && !pitched; lastOnset = nowT;
      }
      fake.kick = false;
      avgRaw += (raw - avgRaw) * Math.min(1, dt * 6);
    }

    function pretend(x, y, seconds, held) {
      fake.held = !!held;
      fake.until = nowT + (seconds || 0);
      fake.kick = true;
      fake.x = x; fake.y = y;
      if (x == null) { fake.pitchT = style === "garden" ? leastGrownT() : pick([0.1, 0.3, 0.5, 0.7, 0.9]) + rand(-0.05, 0.05); fake.x = fake.y = -1; }
      else fake.pitchT = posToT(x, y);
    }
    function posToT(x, y) { return style === "garden" ? clamp(x / W, 0, 1) : clamp((0.84 - y / H) / 0.66, 0, 1); }
    function wantMic() {
      if (singMic || singState === "asking") return;
      if (singState === "off" || Date.now() - singTriedAt > 5000) singStartMic();
    }

    /* ---------- Ripples ---------- */
    var rings = [], drops = [], orb = { x: 0.5, y: 0.6, acc: 0, ph: 0 };
    function ring(x, y, hue, s, big) {
      var max = calm() ? 14 : 34;
      if (rings.length >= max) rings.shift();
      var u = unit();
      rings.push({ x: x, y: y, r: (big ? 26 : 10) * u, hue: hue, a: (0.25 + 0.55 * s) * (calm() ? 0.7 : 1),
                   w: (2 + 7 * s) * u * (big ? 1.5 : 1), v: (45 + 160 * s) * u * (big ? 1.5 : 1), life: 0, big: big });
    }
    function updateRipples(dt) {
      moveOrb(dt);
      orb.acc += snd.level * (calm() ? 2.5 : 6) * dt;
      while (orb.acc >= 1) { orb.acc -= 1; ring(orb.x * W, orb.y * H, snd.hue + rand(-12, 12), snd.level, false); }
      if (snd.onset) {
        ring(orb.x * W, orb.y * H, snd.clap ? 45 : snd.hue, Math.max(0.6, snd.raw), true);
        if (snd.clap) {
          var n = calm() ? 4 : 9;
          for (var i = 0; i < n; i++) {
            var a = rand(-Math.PI * 0.95, -Math.PI * 0.05), sp = rand(160, 320) * unit();
            drops.push({ x: orb.x * W, y: orb.y * H, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, hue: rand(30, 60) });
          }
          announceSometimes("Splash!");
        }
      }
      for (var k = rings.length - 1; k >= 0; k--) {
        var r = rings[k];
        r.life += dt; r.r += r.v * dt; r.v *= Math.max(0, 1 - dt * 0.3);
        if (r.life > (calm() ? 5 : 4)) rings.splice(k, 1);
      }
      for (k = drops.length - 1; k >= 0; k--) {
        var d = drops[k];
        d.life += dt; d.x += d.vx * dt; d.y += d.vy * dt; d.vy += 420 * unit() * dt;
        if (d.life > 0.9) { ring(d.x, d.y, d.hue, 0.3, false); drops.splice(k, 1); } // lands with a little ripple
      }
    }
    function drawRipples(g, time) {
      var bg = g.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, "#030b1c"); bg.addColorStop(1, "#0a2240");
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      // calm water: a few slow shimmering lines
      g.lineWidth = 2;
      for (var i = 0; i < 9; i++) {
        var y = H * (0.12 + i * 0.1) + Math.sin(time * 0.4 + i) * 6;
        g.strokeStyle = "rgba(120,170,255," + (0.05 + 0.04 * snd.level) + ")";
        g.beginPath();
        for (var x = 0; x <= W; x += W / 16) g.lineTo(x, y + Math.sin(x / W * 6 + time * 0.7 + i) * 5);
        g.stroke();
      }
      g.globalCompositeOperation = "lighter";
      var life = calm() ? 5 : 4, S = sat(), Lt = light();
      rings.forEach(function (r) {
        var f = 1 - r.life / life, a = r.a * f * f;
        if (a <= 0.01) return;
        g.lineWidth = r.w * (0.5 + 0.5 * f);
        g.strokeStyle = r.big && r.hue === 45 ? "hsla(45,90%,80%," + a + ")" : "hsla(" + Math.round(r.hue) + "," + S + "%," + Lt + "%," + a + ")";
        g.beginPath(); g.arc(r.x, r.y, r.r, 0, TAU); g.stroke();
        g.lineWidth = Math.max(1, r.w * 0.35);
        g.strokeStyle = "hsla(" + Math.round(r.hue) + "," + S + "%," + Lt + "%," + a * 0.45 + ")";
        g.beginPath(); g.arc(r.x, r.y, r.r * 0.78, 0, TAU); g.stroke();
      });
      drops.forEach(function (d) {
        var s = 12 * unit();
        g.drawImage(glow(d.hue, S, 70), d.x - s, d.y - s, s * 2, s * 2);
      });
      var s2 = (34 + 120 * snd.level) * unit() * (calm() ? 0.8 : 1);
      g.globalAlpha = 0.35 + 0.6 * snd.level;
      g.drawImage(glow(snd.hue, S, Lt), orb.x * W - s2, orb.y * H - s2, s2 * 2, s2 * 2);
      g.globalAlpha = 1;
      g.globalCompositeOperation = "source-over";
    }

    /* ---------- Garden ---------- */
    var HUES = [[350, "red"], [25, "orange"], [52, "yellow"], [130, "green"], [188, "turquoise"], [228, "blue"], [285, "purple"]];
    var CALM_HUES = [HUES[0], HUES[2], HUES[3], HUES[5], HUES[6]];
    var plants = [], sparks = [], party = 0, lastSlot = -1, plantsCalm = null;
    function makePlants() {
      plantsCalm = calm();
      var list = calm() ? CALM_HUES : HUES;
      plants = list.map(function (h, i) {
        return { hue: h[0], name: h[1], grow: 0, tall: [0.5, 0.42, 0.56, 0.46, 0.58, 0.44, 0.52][i % 7], sway: 0, swayV: 0, open: false, lit: 0 };
      });
      party = 0; lastSlot = -1;
    }
    function leastGrownT() {
      if (!plants.length) return 0.5;
      var best = 0;
      plants.forEach(function (p, i) { if (p.grow < plants[best].grow) best = i; });
      return plants.length > 1 ? best / (plants.length - 1) : 0.5;
    }
    function updateGarden(dt) {
      if (plantsCalm !== calm()) makePlants();
      var N = plants.length, i;
      plants.forEach(function (p) { p.lit *= Math.max(0, 1 - dt * 3); });
      if (!party) {
        if (snd.level > 0.04) {
          var slot = snd.pitched ? Math.round(snd.pitchT * (N - 1)) : lastSlot >= 0 ? lastSlot : Math.round(leastGrownT() * (N - 1));
          var p = plants[clamp(slot, 0, N - 1)];
          p.lit = Math.max(p.lit, snd.level);
          p.grow = Math.min(1, p.grow + snd.level * (calm() ? 0.18 : 0.32) * dt);
          p.swayV += rand(-1, 1) * snd.level * dt * 6;
          if (!p.open && p.grow > 0.62) { p.open = true; announceSometimes("A " + p.name + " flower opened."); }
          if (Math.random() < snd.level * dt * (calm() ? 6 : 14)) {
            var x = (plants.indexOf(p) + 0.5) / N * W, y = H * 0.9 - p.grow * p.tall * H;
            sparks.push({ x: x + rand(-20, 20) * unit(), y: y, vx: rand(-20, 20), vy: -rand(30, 70), life: 0, max: rand(1.5, 3), hue: p.hue });
          }
          lastSlot = slot;
        } else if (snd.level < 0.01) lastSlot = -1;
        if (snd.onset) plants.forEach(function (q) { q.swayV += rand(-1, 1) * 1.5 * (calm() ? 0.5 : 1); });
        var all = true;
        for (i = 0; i < N; i++) if (plants[i].grow < 1) all = false;
        if (all) {
          party = 0.001;
          announce("The whole garden is in bloom!");
          for (i = 0; i < (calm() ? 14 : 36); i++) {
            sparks.push({ x: rand(0, W), y: H * rand(0.5, 0.9), vx: rand(-25, 25), vy: -rand(30, 90), life: 0, max: rand(3, 6), hue: rand(40, 70) });
          }
        }
      } else {
        party += dt;
        if (party > 9) { // the flowers close and go back to seeds, then it starts again
          var done = true;
          plants.forEach(function (q) { q.grow = Math.max(0, q.grow - dt * 0.3); if (q.grow > 0) done = false; if (q.grow < 0.5) q.open = false; });
          if (done) party = 0;
        }
      }
      plants.forEach(function (q) {
        q.swayV += (-q.sway * 7 - q.swayV * 2.2) * dt;
        q.sway += q.swayV * dt;
      });
      for (i = sparks.length - 1; i >= 0; i--) {
        var s = sparks[i];
        s.life += dt; s.x += (s.vx + Math.sin(s.life * 3 + i) * 15) * dt; s.y += s.vy * dt;
        if (s.life > s.max) sparks.splice(i, 1);
      }
      if (sparks.length > 120) sparks.splice(0, sparks.length - 120);
    }
    function drawGarden(g, time) {
      var bg = g.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, "#08142e"); bg.addColorStop(0.75, "#13284a"); bg.addColorStop(1, "#173a2c");
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      // ground
      var ground = H * 0.9;
      g.fillStyle = "#0d2a1c";
      g.beginPath(); g.moveTo(0, H);
      for (var x = 0; x <= W; x += W / 24) g.lineTo(x, ground + Math.sin(x / W * 7) * H * 0.012);
      g.lineTo(W, H); g.closePath(); g.fill();
      var N = plants.length, S = calm() ? 55 : 85, L = calm() ? 58 : 64;
      var head = Math.min(W / N * 0.36, H * 0.11);
      plants.forEach(function (p, i) {
        var bx = (i + 0.5) / N * W, h = p.grow * p.tall * H, tipX = bx + p.sway * 30 * unit() + Math.sin(time * 0.7 + i) * 3 * p.grow, tipY = ground - h;
        // the glow under the flower that is growing now
        if (p.lit > 0.02) {
          g.globalCompositeOperation = "lighter";
          g.globalAlpha = Math.min(0.8, p.lit);
          var gs = head * 1.6;
          g.drawImage(glow(p.hue, S, 50), bx - gs, ground - gs * 0.6, gs * 2, gs * 1.2);
          g.globalAlpha = 1;
          g.globalCompositeOperation = "source-over";
        }
        // seed
        g.fillStyle = "hsl(" + p.hue + ",35%,32%)";
        g.beginPath(); g.ellipse(bx, ground + 2, head * 0.3, head * 0.14, 0, 0, TAU); g.fill();
        if (h < 2) return;
        // stem and leaves
        g.strokeStyle = "hsl(130," + (calm() ? 35 : 55) + "%,38%)";
        g.lineWidth = Math.max(3, head * 0.12);
        g.lineCap = "round";
        g.beginPath(); g.moveTo(bx, ground); g.quadraticCurveTo(bx + p.sway * 10 * unit(), ground - h * 0.5, tipX, tipY); g.stroke();
        if (p.grow > 0.22) {
          var lf = Math.min(1, (p.grow - 0.22) / 0.3) * head * 0.6;
          g.fillStyle = "hsl(130," + (calm() ? 35 : 55) + "%,40%)";
          g.beginPath(); g.ellipse(bx + lf * 0.6, ground - h * 0.35, lf, lf * 0.35, -0.5, 0, TAU); g.fill();
          g.beginPath(); g.ellipse(bx - lf * 0.6, ground - h * 0.55, lf, lf * 0.35, 0.5, 0, TAU); g.fill();
        }
        // bud, then the flower opens
        var openT = easeOut((p.grow - 0.55) / 0.45), s = head * (0.35 + 0.65 * openT);
        g.save();
        g.translate(tipX, tipY);
        g.rotate(p.sway * 0.25);
        g.globalCompositeOperation = "lighter";
        g.globalAlpha = 0.25 + 0.5 * openT + 0.25 * p.lit;
        g.drawImage(glow(p.hue, S, 45), -s * 2, -s * 2, s * 4, s * 4);
        g.globalAlpha = 1;
        g.globalCompositeOperation = "source-over";
        if (openT <= 0) {
          g.fillStyle = "hsl(" + p.hue + "," + S + "%," + (L - 18) + "%)";
          g.beginPath(); g.ellipse(0, -s * 0.2, s * 0.32, s * 0.5, 0, 0, TAU); g.fill();
        } else {
          var petals = 7;
          for (var k = 0; k < petals; k++) {
            g.save();
            g.rotate(k / petals * TAU + time * 0.05);
            var grad = g.createLinearGradient(0, 0, 0, -s);
            grad.addColorStop(0, "hsl(" + p.hue + "," + S + "%," + (L - 22) + "%)");
            grad.addColorStop(1, "hsl(" + (p.hue + 12) + "," + S + "%," + L + "%)");
            g.fillStyle = grad;
            g.beginPath(); g.ellipse(0, -s * 0.5 * openT, s * 0.24, s * 0.5 * Math.max(0.3, openT), 0, 0, TAU); g.fill();
            g.restore();
          }
          g.fillStyle = "hsl(45," + (calm() ? 60 : 95) + "%,62%)";
          g.beginPath(); g.arc(0, 0, s * 0.2, 0, TAU); g.fill();
        }
        g.restore();
      });
      g.globalCompositeOperation = "lighter";
      sparks.forEach(function (sp) {
        var f = 1 - sp.life / sp.max, z = 8 * unit();
        g.globalAlpha = Math.max(0, f) * 0.8;
        g.drawImage(glow(sp.hue, 80, 62), sp.x - z, sp.y - z, z * 2, z * 2);
      });
      g.globalAlpha = 1;
      g.globalCompositeOperation = "source-over";
    }

    /* ---------- Sun ---------- */
    var trail = [], sun = { y: 0.5, r: 0, rot: 0 };
    function updateSun(dt) {
      sun.y += ((0.84 - snd.pitchT * 0.66) - sun.y) * Math.min(1, dt * (snd.level > 0.05 ? 3 : 0.4));
      sun.r += (snd.level - sun.r) * Math.min(1, dt * 6);
      sun.rot += dt * (0.05 + 0.25 * snd.level) * (calm() ? 0.5 : 1);
      trail.push({ age: 0, y: sun.y, l: snd.level, h: snd.hue });
      for (var i = trail.length - 1; i >= 0; i--) { trail[i].age += dt; if (trail[i].age > 5) trail.splice(i, 1); }
      if (snd.onset) ring(W / 2, sun.y * H, snd.clap ? 45 : snd.hue, Math.max(0.6, snd.raw), true);
      for (i = rings.length - 1; i >= 0; i--) {
        var r = rings[i];
        r.life += dt; r.r += r.v * dt * 1.4;
        if (r.life > 3) rings.splice(i, 1);
      }
    }
    function drawSun(g, time) {
      var bg = g.createRadialGradient(W / 2, H * 0.5, 0, W / 2, H * 0.5, Math.max(W, H) * 0.7);
      bg.addColorStop(0, "#160d33"); bg.addColorStop(1, "#05061a");
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      var u = unit(), S = sat(), Lt = light(), cx = W / 2, cy = sun.y * H;
      g.globalCompositeOperation = "lighter";
      g.lineCap = "butt"; // round ends pile up into white where the short pieces overlap
      // the path of the voice, flowing out to both sides
      for (var side = -1; side <= 1; side += 2) {
        for (var i = 1; i < trail.length; i++) {
          var a = trail[i - 1], b = trail[i];
          if (b.l < 0.03 && a.l < 0.03) continue;
          var fa = 1 - b.age / 5;
          g.strokeStyle = "hsla(" + Math.round(b.h) + "," + S + "%," + Lt + "%," + (0.1 + 0.45 * b.l) * fa * (calm() ? 0.7 : 1) + ")";
          g.lineWidth = (3 + 22 * b.l) * u;
          g.beginPath();
          g.moveTo(cx + side * a.age / 5 * W * 0.55, a.y * H);
          g.lineTo(cx + side * b.age / 5 * W * 0.55, b.y * H);
          g.stroke();
        }
      }
      g.lineCap = "round";
      // rays: low sounds at the bottom, high sounds at the top, on both sides
      var R = (55 + 45 * sun.r) * u * (calm() ? 0.85 : 1);
      for (var k = 0; k < 48; k++) {
        var band = k < 24 ? k : 47 - k, v = snd.bands[band];
        var ang = Math.PI / 2 + (k + 0.5) / 48 * TAU + Math.sin(sun.rot) * 0.15;
        var len = R * (0.25 + v * (calm() ? 1.2 : 1.9));
        g.strokeStyle = "hsla(" + Math.round(band / 23 * 285) + "," + S + "%," + Lt + "%," + (0.25 + 0.6 * v) + ")";
        g.lineWidth = Math.max(3, R * 0.11);
        g.beginPath();
        g.moveTo(cx + Math.cos(ang) * R * 1.08, cy + Math.sin(ang) * R * 1.08);
        g.lineTo(cx + Math.cos(ang) * (R * 1.08 + len), cy + Math.sin(ang) * (R * 1.08 + len));
        g.stroke();
      }
      rings.forEach(function (r) {
        var f = 1 - r.life / 3;
        g.lineWidth = r.w * f;
        g.strokeStyle = "hsla(" + Math.round(r.hue) + "," + S + "%,70%," + r.a * f * f + ")";
        g.beginPath(); g.arc(r.x, cy, r.r + R, 0, TAU); g.stroke();
      });
      var gs = R * (2.2 + sun.r);
      g.globalAlpha = 0.45 + 0.4 * sun.r;
      g.drawImage(glow(snd.hue, S, 50), cx - gs, cy - gs, gs * 2, gs * 2);
      g.globalAlpha = 1;
      g.globalCompositeOperation = "source-over";
      var body = g.createRadialGradient(cx - R * 0.3, cy - R * 0.3, R * 0.1, cx, cy, R);
      body.addColorStop(0, "hsl(" + Math.round(snd.hue) + "," + S + "%,86%)");
      body.addColorStop(1, "hsl(" + Math.round(snd.hue) + "," + S + "%," + (Lt - 8) + "%)");
      g.fillStyle = body;
      g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.fill();
      // a friendly face that opens its mouth with the sound
      g.fillStyle = "rgba(20,10,40,0.75)";
      g.beginPath(); g.arc(cx - R * 0.32, cy - R * 0.15, R * 0.09, 0, TAU); g.arc(cx + R * 0.32, cy - R * 0.15, R * 0.09, 0, TAU); g.fill();
      g.beginPath(); g.ellipse(cx, cy + R * 0.3, R * 0.22, R * (0.04 + 0.2 * sun.r), 0, 0, TAU); g.fill();
    }

    /* ---------- The point the sound comes from (Ripples and Creatures) ---------- */
    function moveOrb(dt) {
      orb.ph += dt * 0.12;
      var tx = 0.5 + Math.sin(orb.ph) * 0.22, ty = 0.84 - snd.pitchT * 0.66;
      if (fake.x >= 0 && fake.cur > 0.05) { tx = fake.x / W; ty = fake.y / H; } // follows the finger
      orb.x += (tx - orb.x) * Math.min(1, dt * 2);
      orb.y += (ty - orb.y) * Math.min(1, dt * (snd.level > 0.05 ? 3 : 0.4));
    }
    // A picture drawn to fill the whole scene (cropped, never stretched).
    function drawCover(g, img, x0, y0, w0, h0) {
      var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
      var k = Math.max(w0 / iw, h0 / ih), w = iw * k, h = ih * k;
      g.drawImage(img, x0 + (w0 - w) / 2, y0 + (h0 - h) / 2, w, h);
    }
    function picOK(img) { return !!img && ((img.naturalWidth || 0) > 0 || (img.tagName === "CANVAS" && img.width > 0)); }

    /* ---------- Paint trail: sound paints watercolour strokes; save it as a picture ---------- */
    var paper = null, pctx = null, brush = { x: 0.5, y: 0.5, ph: rand(0, 10), lx: -1, ly: -1 };
    var PAPER = "#fbf6ea";
    function paperFit() {
      var pw = Math.max(1, Math.round(W * dpr)), ph = Math.max(1, Math.round(H * dpr));
      if (paper && paper.width === pw && paper.height === ph) return;
      var old = paper;
      paper = document.createElement("canvas");
      paper.width = pw; paper.height = ph;
      pctx = paper.getContext("2d");
      pctx.fillStyle = PAPER; pctx.fillRect(0, 0, pw, ph);
      if (old) pctx.drawImage(old, 0, 0, pw, ph); // keep the painting when the screen turns
    }
    function clearPaper() { paper = null; brush.lx = -1; if (W) paperFit(); }
    function dab(x, y, r, hue, a) {
      var g = pctx, k = paper.width / W, S = calm() ? 45 : 72, L = calm() ? 62 : 56;
      x *= k; y *= k; r *= k;
      var grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, "hsla(" + Math.round(hue) + "," + S + "%," + L + "%," + a * 0.55 + ")");
      grad.addColorStop(0.8, "hsla(" + Math.round(hue) + "," + S + "%," + (L - 4) + "%," + a + ")"); // darker edge, like watercolour
      grad.addColorStop(1, "hsla(" + Math.round(hue) + "," + S + "%," + L + "%,0)");
      g.fillStyle = grad; // plain layering (not multiply), so paint built up in one place never turns black
      g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    }
    function updatePaint(dt) {
      paperFit();
      brush.ph += dt * (0.2 + 0.5 * snd.level);
      var tx = 0.5 + Math.sin(brush.ph) * 0.36 + Math.sin(brush.ph * 2.3) * 0.07, ty = 0.86 - snd.pitchT * 0.72;
      var touching = fake.x >= 0 && fake.cur > 0.05;
      if (touching) { tx = fake.x / W; ty = fake.y / H; }
      brush.x += (tx - brush.x) * Math.min(1, dt * (touching ? 12 : 2.5));
      brush.y += (ty - brush.y) * Math.min(1, dt * (touching ? 12 : 4));
      var x = brush.x * W, y = brush.y * H;
      if (snd.level > 0.04) {
        var r = (8 + 42 * snd.level) * unit(), a = (calm() ? 0.05 : 0.08) + 0.12 * snd.level;
        var n = 1;
        var gap = brush.lx >= 0 ? Math.hypot(x - brush.lx, y - brush.ly) : r;
        if (gap >= r * 0.3) { // when the brush has hardly moved, wait, so the paint does not pile up
          if (brush.lx >= 0) n = clamp(Math.ceil(gap / (r * 0.35)), 1, 14);
          for (var i = 1; i <= n; i++) {
            var t = i / n;
            dab(brush.lx >= 0 ? brush.lx + (x - brush.lx) * t : x, brush.ly >= 0 ? brush.ly + (y - brush.ly) * t : y,
                r * rand(0.85, 1.1), snd.hue + rand(-8, 8), a / Math.sqrt(n));
          }
          brush.lx = x; brush.ly = y;
        }
      } else brush.lx = -1;
      if (snd.onset) { // a clap flicks little drops of paint
        var m = calm() ? 5 : 12;
        for (var k = 0; k < m; k++) {
          var ang = rand(0, TAU), d = rand(20, 120) * unit();
          dab(x + Math.cos(ang) * d, y + Math.sin(ang) * d, rand(3, 10) * unit(), snd.clap ? rand(0, 360) : snd.hue + rand(-20, 20), 0.35);
        }
      }
    }
    function drawPaint(g, time) {
      if (paper) g.drawImage(paper, 0, 0, W, H);
      else { g.fillStyle = PAPER; g.fillRect(0, 0, W, H); }
      // the tip of the brush, so you can see where the paint will go
      var s = (10 + 30 * snd.level) * unit();
      g.strokeStyle = "hsla(" + Math.round(snd.hue) + ",60%,35%," + (0.35 + 0.4 * snd.level) + ")";
      g.lineWidth = 3;
      g.beginPath(); g.arc(brush.x * W, brush.y * H, s, 0, TAU); g.stroke();
    }
    function saveArt() {
      if (!paper) return;
      var done = function (blob) {
        if (!blob) return;
        var name = "sound-painting.png";
        var file = null;
        try { file = new File([blob], name, { type: "image/png" }); } catch (e) { file = null; }
        if (file && navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
          navigator.share({ files: [file], title: "My sound painting" })["catch"](function () {});
          return;
        }
        var url = URL.createObjectURL(blob), a = document.createElement("a");
        a.href = url; a.download = name;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        announce("The painting was saved as a picture.");
      };
      if (paper.toBlob) paper.toBlob(done, "image/png");
    }

    /* ---------- Fireworks: claps and loud sounds burst into sparks ---------- */
    var fw = [], rockets = [], fwAcc = 0;
    function burst(x, y, hue, power, gold) {
      var n = Math.round((calm() ? 16 : 38) * (0.5 + power)), max = calm() ? 300 : 900;
      for (var i = 0; i < n; i++) {
        var ang = i / n * TAU + rand(-0.12, 0.12), sp = rand(0.45, 1) * (110 + 240 * power) * unit() * (calm() ? 0.7 : 1);
        fw.push({ x: x, y: y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: 0, max: rand(1.2, 2.2) * (calm() ? 1.3 : 1),
                  hue: gold ? rand(35, 55) : hue + rand(-15, 15), light: gold ? 72 : 62 });
      }
      if (fw.length > max) fw.splice(0, fw.length - max);
    }
    function updateFireworks(dt) {
      // a long sound sends rockets up (louder = more); they burst at the height of the note
      fwAcc += snd.level * (calm() ? 0.7 : 1.6) * dt;
      if (fwAcc >= 1) {
        fwAcc = 0;
        if (rockets.length < (calm() ? 2 : 5)) rockets.push({ x: W * rand(0.15, 0.85), y: H + 10, ty: H * (0.8 - snd.pitchT * 0.62), hue: snd.hue, power: snd.level, trail: 0 });
      }
      if (snd.onset) {
        var bx = fake.x >= 0 && fake.cur > 0.02 ? fake.x : W * rand(0.15, 0.85);
        var by = fake.x >= 0 && fake.cur > 0.02 ? fake.y : H * (0.78 - snd.pitchT * 0.6);
        burst(bx, by, snd.hue, Math.max(0.55, snd.raw), snd.clap);
        if (snd.clap) announceSometimes("Bang! A firework.");
      }
      var rise = (H * 0.9 + 200) * (calm() ? 0.55 : 0.85);
      for (var i = rockets.length - 1; i >= 0; i--) {
        var r = rockets[i];
        r.y -= rise * dt;
        r.trail += dt;
        if (r.y <= r.ty) { burst(r.x, r.y, r.hue, Math.max(0.35, r.power), false); rockets.splice(i, 1); }
      }
      var drag = Math.max(0, 1 - dt * 1.3), grav = 70 * unit() * dt;
      for (i = fw.length - 1; i >= 0; i--) {
        var s = fw[i];
        s.life += dt; s.vx *= drag; s.vy = s.vy * drag + grav; s.x += s.vx * dt; s.y += s.vy * dt;
        if (s.life > s.max) fw.splice(i, 1);
      }
    }
    function drawFireworks(g, time) {
      var bg = g.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, "#03041a"); bg.addColorStop(1, "#141a3c");
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      g.fillStyle = "#060814"; // hills
      g.beginPath(); g.moveTo(0, H);
      for (var x = 0; x <= W; x += W / 20) g.lineTo(x, H * 0.93 - Math.sin(x / W * 5 + 0.8) * H * 0.03);
      g.lineTo(W, H); g.closePath(); g.fill();
      g.globalCompositeOperation = "lighter";
      var S = sat(), u = unit();
      rockets.forEach(function (r) {
        var z = 9 * u;
        g.globalAlpha = 0.85;
        g.drawImage(glow(r.hue, S, 70), r.x - z, r.y - z, z * 2, z * 2);
        for (var k = 1; k <= 5; k++) {
          var zz = z * (1 - k / 7);
          g.globalAlpha = 0.5 * (1 - k / 6);
          g.drawImage(glow(r.hue, S, 60), r.x - zz, r.y + k * 9 * u - zz, zz * 2, zz * 2);
        }
      });
      fw.forEach(function (s) {
        var f = 1 - s.life / s.max, z = (5 + 6 * f) * u;
        g.globalAlpha = Math.min(0.85, f * 1.2) * (calm() ? 0.7 : 1);
        g.drawImage(glow(s.hue, S, s.light), s.x - z, s.y - z, z * 2, z * 2);
      });
      g.globalAlpha = 1;
      g.globalCompositeOperation = "source-over";
    }

    /* ---------- Creatures: SG's fish swim to the sound and dance when it is loud ---------- */
    var swimmers = [], seaBg = null, seaPics = null;
    function makeSwimmers() {
      if (!seaBg && cfg.fishBackground) { seaBg = new Image(); seaBg.src = cfg.fishBackground; }
      if (!seaPics) {
        seaPics = (cfg.fishPictures || []).filter(function (c) { return !c.rare; }).map(function (c) {
          var img = new Image(); img.src = c.src;
          return { img: img, jelly: c.kind === "jelly", size: c.size || 1 };
        });
      }
      var mine = settings.useMine !== false && window.SensoryPictures ? window.SensoryPictures.images() : [];
      var kinds = mine.length ? mine.map(function (img) { return { img: img, jelly: false, size: 1 }; }) : seaPics;
      swimmers = [];
      var n = calm() ? 5 : 8;
      for (var i = 0; i < n; i++) {
        var k = kinds.length ? kinds[i % kinds.length] : null;
        swimmers.push({ x: rand(0.1, 0.9) * (W || 800), y: rand(0.2, 0.8) * (H || 600), vx: rand(-30, 30), vy: rand(-10, 10), face: Math.random() < 0.5 ? -1 : 1,
                        kind: k, hue: rand(0, 360), ph: rand(0, TAU), home: i / n * TAU, wx: rand(0.1, 0.9), wy: rand(0.2, 0.8), wt: rand(2, 6) });
      }
    }
    function updateCreatures(dt) {
      moveOrb(dt);
      var lvl = snd.level, u = unit(), ox = orb.x * W, oy = orb.y * H;
      swimmers.forEach(function (f, i) {
        var tx, ty;
        if (lvl > 0.05) { // come to the sound and swim around it, closer and faster when it is louder
          f.home += dt * (0.4 + 2.6 * lvl) * (i % 2 ? 1 : -1);
          var R = (110 + 160 * (1 - lvl)) * u;
          tx = ox + Math.cos(f.home) * R; ty = oy + Math.sin(f.home) * R * 0.6;
        } else { // quiet: wander about the tank
          f.wt -= dt;
          if (f.wt < 0) { f.wx = rand(0.08, 0.92); f.wy = rand(0.15, 0.85); f.wt = rand(3, 7); }
          tx = f.wx * W; ty = f.wy * H;
        }
        var acc = (lvl > 0.05 ? 2.2 : 0.6) * (calm() ? 0.6 : 1);
        f.vx += (tx - f.x) * acc * dt; f.vy += (ty - f.y) * acc * dt;
        var damp = Math.max(0, 1 - dt * 1.6);
        f.vx *= damp; f.vy *= damp;
        var maxV = (50 + 260 * lvl) * u * (calm() ? 0.6 : 1), v = Math.hypot(f.vx, f.vy);
        if (v > maxV) { f.vx *= maxV / v; f.vy *= maxV / v; }
        if (snd.onset) { f.vx += rand(-1, 1) * 160 * u; f.vy -= rand(40, 140) * u; } // a jump on a clap
        f.x += f.vx * dt; f.y += f.vy * dt;
        f.x = clamp(f.x, 20, W - 20); f.y = clamp(f.y, 20, H - 20);
        if (f.vx > 6) f.face = 1; else if (f.vx < -6) f.face = -1;
        f.ph += dt * (3 + 12 * lvl);
      });
      if (snd.onset && snd.clap) announceSometimes("The fish jump!");
    }
    function drawCreatures(g, time) {
      if (picOK(seaBg)) {
        drawCover(g, seaBg, 0, 0, W, H);
        g.fillStyle = "rgba(0,12,36," + (calm() ? 0.5 : 0.32) + ")";
        g.fillRect(0, 0, W, H);
      } else {
        var bg = g.createLinearGradient(0, 0, 0, H);
        bg.addColorStop(0, "#0a4f7a"); bg.addColorStop(1, "#04182e");
        g.fillStyle = bg; g.fillRect(0, 0, W, H);
      }
      var u = unit(), lvl = snd.level;
      // the light where the sound is
      if (lvl > 0.02) {
        var z = (60 + 120 * lvl) * u;
        g.globalCompositeOperation = "lighter";
        g.globalAlpha = 0.25 + 0.5 * lvl;
        g.drawImage(glow(snd.hue, sat(), 60), orb.x * W - z, orb.y * H - z, z * 2, z * 2);
        g.globalAlpha = 1;
        g.globalCompositeOperation = "source-over";
      }
      swimmers.forEach(function (f) {
        var L = 80 * u * (f.kind ? f.kind.size : 1), dance = Math.sin(f.ph) * (0.08 + 0.3 * lvl);
        g.save();
        g.translate(f.x, f.y + Math.sin(f.ph * 0.5) * 6 * lvl * u);
        if (f.kind && picOK(f.kind.img)) {
          var img = f.kind.img, ar = (img.naturalWidth || img.width) / (img.naturalHeight || img.height);
          var w = ar >= 1 ? L : L * ar, h = ar >= 1 ? L / ar : L;
          if (!f.kind.jelly) { g.scale(f.face, 1); g.rotate(dance + clamp(f.vy * 0.003, -0.4, 0.4) * f.face); }
          else g.scale(1, 1 + Math.sin(f.ph * 0.5) * 0.06);
          g.drawImage(img, -w / 2, -h / 2, w, h);
        } else { // no pictures: a glowing drawn fish
          g.scale(f.face, 1); g.rotate(dance);
          g.fillStyle = "hsl(" + Math.round(f.hue) + "," + sat() + "%,60%)";
          g.beginPath(); g.ellipse(0, 0, L * 0.4, L * 0.22, 0, 0, TAU); g.fill();
          g.beginPath(); g.moveTo(-L * 0.32, 0); g.lineTo(-L * 0.58, -L * 0.18); g.lineTo(-L * 0.58, L * 0.18); g.closePath(); g.fill();
          g.fillStyle = "#102030"; g.beginPath(); g.arc(L * 0.2, -L * 0.05, L * 0.04, 0, TAU); g.fill();
        }
        g.restore();
      });
    }

    /* ---------- Your own picture: it comes into focus, glows and ripples with the sound ---------- */
    var photoIdx = 0, blurCache = { img: null, c: null }, photoDefault = null, phScale = 1;
    function photoList() {
      var mine = settings.useMine !== false && window.SensoryPictures ? window.SensoryPictures.images() : [];
      return mine.filter(picOK);
    }
    function currentPhoto() {
      var list = photoList();
      if (list.length) return list[photoIdx % list.length];
      if (!photoDefault && cfg.fishBackground) { photoDefault = new Image(); photoDefault.src = cfg.fishBackground; }
      return picOK(photoDefault) ? photoDefault : null;
    }
    function blurred(img) { // a tiny copy, drawn big, looks soft and out of focus
      if (blurCache.img === img) return blurCache.c;
      var c = document.createElement("canvas"), iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
      c.width = 28; c.height = Math.max(1, Math.round(28 * ih / iw));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      blurCache = { img: img, c: c };
      return c;
    }
    function updatePhoto(dt) {
      moveOrb(dt);
      phScale += ((1 + 0.05 * snd.level * (calm() ? 0.5 : 1)) - phScale) * Math.min(1, dt * 8);
      orb.acc += snd.level * (calm() ? 1.5 : 3.5) * dt;
      while (orb.acc >= 1) { orb.acc -= 1; ring(orb.x * W, orb.y * H, snd.hue + rand(-12, 12), snd.level * 0.7, false); }
      if (snd.onset) {
        ring(orb.x * W, orb.y * H, snd.hue, Math.max(0.5, snd.raw), true);
        if (snd.clap && photoList().length > 1) { photoIdx++; announceSometimes("The next picture."); } // a clap changes the picture
      }
      for (var k = rings.length - 1; k >= 0; k--) {
        var r = rings[k];
        r.life += dt; r.r += r.v * dt; r.v *= Math.max(0, 1 - dt * 0.3);
        if (r.life > 3.5) rings.splice(k, 1);
      }
    }
    function drawPhoto(g, time) {
      g.fillStyle = "#05070f"; g.fillRect(0, 0, W, H);
      var img = currentPhoto(), u = unit();
      // coloured glow behind the picture
      var gz = Math.max(W, H) * (0.35 + 0.25 * snd.level);
      g.globalCompositeOperation = "lighter";
      g.globalAlpha = 0.2 + 0.5 * snd.level;
      g.drawImage(glow(snd.hue, sat(), 50), W / 2 - gz, H / 2 - gz, gz * 2, gz * 2);
      g.globalAlpha = 1;
      g.globalCompositeOperation = "source-over";
      if (img) {
        var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
        var k = Math.min(W * 0.86 / iw, H * 0.82 / ih) * phScale, w = iw * k, h = ih * k, x = (W - w) / 2, y = (H - h) / 2;
        g.imageSmoothingEnabled = true;
        g.drawImage(blurred(img), x, y, w, h);              // out of focus when it is quiet
        g.globalAlpha = clamp(snd.level * 1.6, 0, 1);       // a sound brings it into focus
        g.drawImage(img, x, y, w, h);
        g.globalAlpha = 1;
      }
      g.globalCompositeOperation = "lighter";
      var S = sat(), Lt = light();
      rings.forEach(function (r) {
        var f = 1 - r.life / 3.5, a = r.a * f * f * 0.8;
        if (a <= 0.01) return;
        g.lineWidth = r.w * (0.5 + 0.5 * f);
        g.strokeStyle = "hsla(" + Math.round(r.hue) + "," + S + "%," + Lt + "%," + a + ")";
        g.beginPath(); g.arc(r.x, r.y, r.r, 0, TAU); g.stroke();
      });
      g.globalCompositeOperation = "source-over";
      if (!photoList().length) {
        var px = clamp(Math.min(W, H) * 0.03, 15, 22);
        g.font = "700 " + px + "px 'Atkinson Hyperlegible', Verdana, sans-serif";
        g.textAlign = "center";
        var msg = "Use “Add your own picture” at the top to show your own photo.", tw = g.measureText(msg).width;
        g.fillStyle = "rgba(0,0,0,0.6)";
        g.fillRect(W / 2 - tw / 2 - px, px * 0.6, tw + px * 2, px * 1.8);
        g.fillStyle = "#ffffff";
        g.fillText(msg, W / 2, px * 1.85);
        g.textAlign = "start";
      }
    }

    /* ---------- Galaxy: stars swirl faster and brighter with the voice; the pitch sets the colour ---------- */
    var stars = [], galRot = 0, comets = [], starsCalm = null;
    function makeStars() {
      starsCalm = calm();
      stars = [];
      var n = calm() ? 260 : 600;
      for (var i = 0; i < n; i++) {
        var d = Math.pow(Math.random(), 0.65), arm = i % 3;
        stars.push({ d: d, a: arm / 3 * TAU + d * 4.2 + rand(-0.75, 0.75) * (1 - d * 0.3), off: rand(-45, 45), s: rand(0.5, 1.5), tw: rand(0, TAU) });
      }
      comets = [];
      far = [];
      for (i = 0; i < (calm() ? 60 : 140); i++) far.push({ x: Math.random(), y: Math.random(), s: rand(0.4, 1.1), tw: rand(0, TAU) });
    }
    var far = [];
    function updateGalaxy(dt) {
      if (starsCalm !== calm()) makeStars();
      galRot += dt * (0.04 + 1.1 * snd.level * (calm() ? 0.45 : 1));
      if (snd.onset && comets.length < 4) {
        var fromLeft = Math.random() < 0.5;
        comets.push({ x: fromLeft ? -20 : W + 20, y: H * rand(0.1, 0.5), vx: (fromLeft ? 1 : -1) * rand(350, 520) * unit(), vy: rand(60, 160) * unit(), life: 0, hue: snd.hue });
      }
      for (var i = comets.length - 1; i >= 0; i--) {
        var c = comets[i];
        c.life += dt; c.x += c.vx * dt; c.y += c.vy * dt;
        if (c.life > 3) comets.splice(i, 1);
      }
    }
    function drawGalaxy(g, time) {
      g.fillStyle = "#02030c"; g.fillRect(0, 0, W, H);
      var cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.48, u = unit(), lvl = snd.level, S = sat();
      g.globalCompositeOperation = "lighter";
      far.forEach(function (f) { // faraway stars that twinkle slowly
        var z = f.s * 3 * u;
        g.globalAlpha = 0.25 + 0.2 * Math.sin(f.tw + time * 0.8);
        g.drawImage(glow(220, 30, 80), f.x * W - z, f.y * H - z, z * 2, z * 2);
      });
      var core = R * (0.35 + 0.3 * lvl);
      g.globalAlpha = 0.35 + 0.45 * lvl;
      g.drawImage(glow(snd.hue + 25, S, 55), cx - core, cy - core, core * 2, core * 2);
      for (var i = 0; i < stars.length; i++) {
        var st = stars[i], ang = st.a + galRot * (1.5 - st.d);
        var x = cx + Math.cos(ang) * st.d * R * 1.35, y = cy + Math.sin(ang) * st.d * R * 0.8;
        var z = st.s * (2.5 + 5 * lvl) * u * (1.2 - st.d * 0.4);
        g.globalAlpha = (0.3 + 0.55 * lvl) * (0.65 + 0.35 * Math.sin(st.tw + time * 1.5));
        g.drawImage(glow(snd.hue + st.off, S, 62), x - z, y - z, z * 2, z * 2);
      }
      comets.forEach(function (c) {
        for (var k = 0; k < 8; k++) {
          var z = (9 - k) * u * 1.2;
          g.globalAlpha = 0.7 * (1 - k / 8) * Math.max(0, 1 - c.life / 3);
          g.drawImage(glow(c.hue, S, 70), c.x - c.vx * k * 0.012 - z, c.y - c.vy * k * 0.012 - z, z * 2, z * 2);
        }
      });
      g.globalAlpha = 1;
      g.globalCompositeOperation = "source-over";
    }

    /* ---------- What is on top: the microphone note, light and loudness bar ---------- */
    function wrapText(g, text, maxW) {
      var words = text.split(" "), lines = [], line = "";
      words.forEach(function (w) {
        var t = line ? line + " " + w : w;
        if (g.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
      });
      if (line) lines.push(line);
      return lines;
    }
    function drawMicIcon(g, x, y, s, colour) {
      g.strokeStyle = colour; g.fillStyle = colour; g.lineWidth = Math.max(2, s * 0.12); g.lineCap = "round";
      g.beginPath(); g.ellipse(x, y - s * 0.18, s * 0.2, s * 0.32, 0, 0, TAU); g.fill();
      g.beginPath(); g.arc(x, y - s * 0.12, s * 0.36, 0.1 * Math.PI, 0.9 * Math.PI); g.stroke();
      g.beginPath(); g.moveTo(x, y + s * 0.24); g.lineTo(x, y + s * 0.42); g.stroke();
    }
    function drawOverlay(g, time) {
      var px = clamp(Math.min(W, H) * 0.045, 18, 34), font = "'Atkinson Hyperlegible', Verdana, sans-serif";
      var showNote = !singMic && (singState === "off" || singState === "asking" || Date.now() - singErrorAt < 9000);
      if (showNote) {
        var title = singState === "asking" ? "Waiting for the microphone…"
          : singState === "blocked" ? "The microphone is blocked."
          : singState === "none" ? "No microphone was found."
          : singState === "error" ? "The microphone could not start."
          : "Tap, or press a switch, to turn on the microphone.";
        var sub = singState === "asking" ? "If a box asks, choose Allow."
          : singState === "off" ? "Then sing, hum, clap or play. Nothing is recorded."
          : singState === "blocked" ? "An adult can allow the microphone for this page in the browser settings. Tapping still makes the picture move."
          : "Tapping still makes the picture move.";
        var maxW = Math.min(W * 0.84, px * 22);
        g.font = "700 " + px + "px " + font;
        var l1 = wrapText(g, title, maxW);
        g.font = "400 " + Math.round(px * 0.72) + "px " + font;
        var l2 = wrapText(g, sub, maxW);
        var icon = px * 2.2, lh1 = px * 1.25, lh2 = px * 0.95;
        var boxH = icon + lh1 * l1.length + lh2 * l2.length + px * 1.6, boxW = maxW + px * 1.6;
        var bx = (W - boxW) / 2, by = (H - boxH) / 2;
        g.fillStyle = "rgba(6,10,30,0.82)";
        g.beginPath();
        if (g.roundRect) g.roundRect(bx, by, boxW, boxH, px * 0.7); else g.rect(bx, by, boxW, boxH);
        g.fill();
        g.strokeStyle = "rgba(255,255,255,0.35)"; g.lineWidth = 2; g.stroke();
        var pulse = singState === "asking" ? 0.6 + 0.4 * Math.sin(time * 4) : 1;
        g.globalAlpha = pulse;
        drawMicIcon(g, W / 2, by + px * 0.8 + icon * 0.45, icon, "#ffffff");
        g.globalAlpha = 1;
        g.textAlign = "center"; g.textBaseline = "top"; g.fillStyle = "#ffffff";
        var ty = by + px * 0.8 + icon;
        g.font = "700 " + px + "px " + font;
        l1.forEach(function (t) { g.fillText(t, W / 2, ty); ty += lh1; });
        g.font = "400 " + Math.round(px * 0.72) + "px " + font;
        g.fillStyle = "#d8e2ff";
        l2.forEach(function (t) { g.fillText(t, W / 2, ty); ty += lh2; });
        g.textAlign = "start"; g.textBaseline = "alphabetic";
      }
      // A small "Listening" light in the corner, so everyone can see when the microphone is on.
      if (singMic) {
        var s = clamp(Math.min(W, H) * 0.05, 22, 38), x = W - s * 1.6, y = H - s * 1.6;
        g.fillStyle = "rgba(0,0,0,0.45)";
        g.beginPath(); g.arc(x, y, s * 0.8, 0, TAU); g.fill();
        g.strokeStyle = "rgba(120,255,170," + (0.35 + 0.65 * snd.raw) + ")";
        g.lineWidth = 3;
        g.beginPath(); g.arc(x, y, s * (0.8 + 0.25 * snd.raw), 0, TAU); g.stroke();
        drawMicIcon(g, x, y, s * 0.9, "#ffffff");
      }
      if (settings.singMeter && (singMic || fake.cur > 0.02)) {
        var mw = Math.min(W * 0.32, 320), mh = 16, mx = 18, my = H - 30;
        g.font = "700 16px " + font; g.fillStyle = "#ffffff"; g.fillText("Loudness", mx, my - 8);
        g.fillStyle = "rgba(255,255,255,0.18)"; g.fillRect(mx, my, mw, mh);
        g.fillStyle = "#5dff9b"; g.fillRect(mx, my, mw * snd.raw, mh);
        g.strokeStyle = "rgba(255,255,255,0.6)"; g.lineWidth = 2; g.strokeRect(mx, my, mw, mh);
      }
    }

    function restyle() {
      style = singStyle();
      rings = []; drops = []; trail = []; sparks = []; fw = []; rockets = []; comets = [];
      if (style === "garden") makePlants();
      if (style === "creatures") makeSwimmers();
      if (style === "galaxy") makeStars();
      if (style === "paint") clearPaper();
      singButtons();
    }
    var UPDATE = { ripples: updateRipples, garden: updateGarden, sun: updateSun, paint: updatePaint, fireworks: updateFireworks, creatures: updateCreatures, photo: updatePhoto, galaxy: updateGalaxy };
    var DRAW = { ripples: drawRipples, garden: drawGarden, sun: drawSun, paint: drawPaint, fireworks: drawFireworks, creatures: drawCreatures, photo: drawPhoto, galaxy: drawGalaxy };
    var lastReal = 0;
    var api = {
      save: saveArt,
      clearArt: function () { clearPaper(); announce("A new, empty page."); },
      hint: SING_HINTS[style],
      label: "Sing and see. The picture listens through the microphone. Sing, hum, clap or play an instrument and it answers with light and colour: higher notes go higher, louder sounds make bigger changes. A tap or a switch press makes it move too. Nothing is recorded.",
      restyle: function () { restyle(); api.hint = SING_HINTS[style]; return api.hint; },
      start: function () {
        restyle();
        if (singWanted) singStartMic(); // turned on earlier in this visit: carry on listening
      },
      stop: function () { singStopMic(); }, // leaving the activity or hiding the page turns the microphone off
      down: function (id, x, y) { wantMic(); pretend(x, y, 0.3, true); },
      move: function (id, x, y) { if (id === "hover") return; fake.x = x; fake.y = y; fake.pitchT = posToT(x, y); },
      up: function (id) { if (id === "hover") return; fake.held = false; fake.until = nowT + 0.3; },
      dwell: function (x, y) { wantMic(); pretend(x, y, 1.5, false); },
      press: function () { wantMic(); pretend(null, null, 1.2, false); },
      hold: function (on) { if (on) fake.held = true; else { fake.held = false; fake.until = Math.max(fake.until, nowT + 0.3); } },
      update: function () {
        // Real seconds (not slowed in calm mode) for listening.
        var t = performance.now() / 1000, dt = lastReal ? Math.min(0.1, t - lastReal) : 0.016;
        lastReal = t; nowT += dt;
        if (singWanted && !singMic && singState === "off" && !document.hidden) singStartMic(); // back on the page
        if (style !== singStyle()) restyle();
        listen(dt);
        var vdt = dt * (calm() ? 0.75 : 1);
        (UPDATE[style] || updateRipples)(vdt);
      },
      draw: function (g, time) {
        (DRAW[style] || drawRipples)(g, time);
        drawOverlay(g, time);
      }
    };
    return api;
  }

  // Sing and See's extra top-bar buttons: Save picture and New picture (Paint trail), Add your own picture (Your own picture).
  function singButtons() {
    var on = !!(currentInfo && currentInfo.id === "sing"), paint = on && singStyle() === "paint";
    $("btn-save-art").hidden = !paint;
    $("btn-new-art").hidden = !paint;
    showPicturesButton(currentInfo);
  }
  var MAKERS = { sing: SingAndSee, bongo: Bongos, snow: SnowGlobe, fish: FishTank, trails: LightPainting, bubbles: BubbleFloat, lamp: ColourLamp, bloom: LookAndBloom, fireworks: Fireworks };

  /* ---------- Running an activity ---------- */
  var current = null, currentInfo = null, running = false, lastT = 0, clock = 0;
  var slowFrames = 0, frames = 0;
  function loop(t) {
    if (!running) return;
    var dt = lastT ? Math.min(0.05, (t - lastT) / 1000) : 0.016;
    // If this device struggles, draw fewer pixels so movement stays smooth.
    if (lastT && dpr > 1) {
      frames++;
      if (t - lastT > 24) slowFrames++;
      if (frames >= 90) {
        if (slowFrames > 45) { maxDpr = 1; fitCanvas(); }
        frames = slowFrames = 0;
      }
    }
    lastT = t;
    var sdt = dt * (calm() ? 0.6 : 1);
    clock += sdt;
    updateDwell(dt);
    if (hover && current.look) current.look(hover.x, hover.y, dt);
    current.update(sdt);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    current.draw(ctx, clock);
    drawDwell(ctx);
    requestAnimationFrame(loop);
  }
  function startLoop() {
    if (running) return;
    running = true;
    lastT = 0;
    requestAnimationFrame(loop);
  }
  function stopLoop() { running = false; if (current && current.stop) current.stop(); } // e.g. the Snow Globe wind
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) stopLoop();
    else if (current) startLoop();
  });

  /* ---------- Pointer input: touch, mouse, pen, eye gaze ---------- */
  var downs = {}, hover = null, lastPointerDown = 0;
  function pos(e) {
    var r = play.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  play.addEventListener("pointerdown", function (e) {
    if (!current) return;
    e.preventDefault();
    lastPointerDown = Date.now();
    try { play.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    var p = pos(e);
    downs[e.pointerId] = true;
    current.down(e.pointerId, p.x, p.y);
  });
  play.addEventListener("pointermove", function (e) {
    if (!current) return;
    var p = pos(e);
    var isTouch = e.pointerType === "touch";
    if (downs[e.pointerId]) { current.move(e.pointerId, p.x, p.y); return; }
    if (!isTouch) { // mouse, pen or eye gaze resting over the scene
      if (currentInfo.id === "trails") current.move("hover", p.x, p.y);
      hover = p;
      dwellMove(p);
    }
  });
  function endPointer(e) {
    if (!current) return;
    delete downs[e.pointerId];
    current.up(e.pointerId);
  }
  play.addEventListener("pointerup", endPointer);
  play.addEventListener("pointercancel", endPointer);
  play.addEventListener("pointerleave", function (e) {
    if (e.pointerType !== "touch") { hover = null; dwell = null; if (current) current.up("hover"); }
  });
  play.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  // VoiceOver and Switch Control "tap" the scene as a button: treat that as a switch press.
  play.addEventListener("click", function () {
    if (Date.now() - lastPointerDown < 700) return; // a real tap, already handled
    switchPress();
  });

  /* ---------- Dwell (eye gaze): rest the pointer to "tap" ---------- */
  var dwell = null;
  function dwellRadius() { return 36 * Math.max(1, sizeK()); }
  function dwellMove(p) {
    if (!settings.dwell) { dwell = null; return; }
    if (!dwell) { dwell = { x: p.x, y: p.y, t: 0, fired: false }; return; }
    var dx = p.x - dwell.x, dy = p.y - dwell.y;
    if (dx * dx + dy * dy > dwellRadius() * dwellRadius()) dwell = { x: p.x, y: p.y, t: 0, fired: false };
  }
  function updateDwell(dt) {
    if (!dwell || dwell.fired || !settings.dwell) return;
    dwell.t += dt;
    if (dwell.t >= settings.dwell) {
      dwell.fired = true; // look somewhere else before it happens again
      unlockAudio();
      current.dwell(dwell.x, dwell.y);
    }
  }
  function drawDwell(g) {
    if (!dwell || dwell.fired || !settings.dwell || dwell.t < 0.12) return;
    var f = clamp(dwell.t / settings.dwell, 0, 1);
    var r = 26 * Math.max(1, sizeK());
    g.lineWidth = 5;
    g.strokeStyle = "rgba(255,255,255,0.18)";
    g.beginPath(); g.arc(dwell.x, dwell.y, r, 0, TAU); g.stroke();
    g.strokeStyle = "rgba(255,255,255,0.75)";
    g.beginPath(); g.arc(dwell.x, dwell.y, r, -Math.PI / 2, -Math.PI / 2 + f * TAU); g.stroke();
  }

  /* ---------- Keys and switches ---------- */
  var lastSwitch = 0;
  function switchPress(key) {
    if (!current) return;
    var now = Date.now();
    if (now - lastSwitch < (settings.switchGap || 0) * 1000) return;
    lastSwitch = now;
    current.press(key);
  }
  var IGNORE = { Tab: 1, Shift: 1, Control: 1, Alt: 1, Meta: 1, Escape: 1, CapsLock: 1, Fn: 1 };
  var holdTimer = null, hintTimer = null;
  function clearHold() {
    clearTimeout(holdTimer); clearTimeout(hintTimer);
    holdTimer = hintTimer = null;
    $("hold-hint").hidden = true;
  }
  document.addEventListener("keydown", function (e) {
    if (openPanel) return;
    if (IGNORE[e.key] || e.ctrlKey || e.metaKey || e.altKey) return;
    var t = e.target;
    if (!current) { // the menu: with scanning on, any switch picks the lit activity
      if (!settings.scan || scanIndex < 0) return;
      if (t && t.closest && t.closest("button, input, select, a") && !t.closest(".card")) return;
      e.preventDefault();
      if (e.repeat) return;
      var card = document.querySelectorAll(".card")[scanIndex];
      if (card) card.click();
      return;
    }
    if (t && t !== play && t.closest && t.closest("button, input, select, a")) return; // let buttons work
    e.preventDefault();
    if (e.repeat) return; // holding a switch down counts once
    switchPress(e.key);
    if (current.hold) current.hold(true); // e.g. the Snow Globe: holding makes more snow
    // Holding the switch down goes back to the menu.
    clearHold();
    if (settings.holdSeconds > 0) {
      var extra = current.holdExtra || 0, hold = (settings.holdSeconds + extra) * 1000;
      hintTimer = setTimeout(function () { $("hold-hint").hidden = false; }, extra ? hold - 3000 : Math.min(1000, hold / 2));
      holdTimer = setTimeout(function () { clearHold(); showMenu(true); announce("Back to the Sensory Room."); }, hold);
    }
  });
  function letGo() { clearHold(); if (current && current.hold) current.hold(false); }
  document.addEventListener("keyup", letGo);
  window.addEventListener("blur", letGo);

  /* ---------- Switch scanning on the menu ---------- */
  var scanIndex = -1, scanTimer = null;
  function stopScan() {
    clearInterval(scanTimer); scanTimer = null;
    scanIndex = -1;
    document.querySelectorAll(".card.is-scan").forEach(function (c) { c.classList.remove("is-scan"); });
  }
  function scanStep() {
    if (window.FaceSwitch && FaceSwitch.holdsScan()) return; // the face switch moves the light itself
    var cards = document.querySelectorAll(".card");
    if (!cards.length) return;
    lightCard((scanIndex + 1) % cards.length);
  }
  function lightCard(i) {
    var cards = document.querySelectorAll(".card");
    if (scanIndex >= 0 && cards[scanIndex]) cards[scanIndex].classList.remove("is-scan");
    scanIndex = i;
    var c = cards[scanIndex];
    if (!c) return;
    c.classList.add("is-scan");
    c.focus({ preventScroll: true });
    if (c.scrollIntoView) c.scrollIntoView({ block: "nearest" });
  }
  function startScan() {
    stopScan();
    if (!settings.scan || current || openPanel) return;
    lightCard(0);
    scanTimer = setInterval(scanStep, ((window.FaceSwitch && window.FaceSwitch.scanSeconds()) || settings.scanSeconds || 2) * 1000);
  }
  // Face or sound switch: Forward, Back and Select move through the menu (shared/face-switch.js).
  // In an activity there is nothing to move through, so every movement plays.
  if (window.FaceSwitch) FaceSwitch.setScanner({
    items: function () { return settings.scan && scanTimer && !current && !openPanel ? Array.prototype.slice.call(document.querySelectorAll(".card")) : []; },
    index: function () { return scanIndex; },
    go: function (i) { lightCard(i); },
    select: function () { var c = document.querySelectorAll(".card")[scanIndex]; if (c) c.click(); },
    resume: function () { clearInterval(scanTimer); if (settings.scan && !current && !openPanel) scanTimer = setInterval(scanStep, ((window.FaceSwitch && window.FaceSwitch.scanSeconds()) || settings.scanSeconds || 2) * 1000); }
  });

  // The Switch scanning button on the menu does the same as the Settings toggle.
  var btnScan = $("btn-scan");
  function showScanButton() {
    btnScan.setAttribute("aria-pressed", settings.scan ? "true" : "false");
    $("scan-state").textContent = settings.scan ? "On" : "Off";
    $("set-scan").checked = !!settings.scan;
  }
  btnScan.addEventListener("click", function (e) {
    settings.scan = !settings.scan; saveSettings(); showScanButton();
    stopScan();
    if (settings.scan) {
      announce("Switch scanning on. Press your switch when your activity lights up.");
      setTimeout(function () { if (settings.scan && !scanTimer) startScan(); }, 1200);
    } else {
      announce("Switch scanning off.");
    }
    if (e.detail > 0) btnScan.blur(); // after a tap, a switch press should not press this button again
  });
  showScanButton();
  window.addEventListener("pageshow", function (e) { // coming Back from another page
    if (!e.persisted) return;
    settings.scan = readMenuScan(); showScanButton();
    if (!current) startScan();
  });

  /* ---------- Menu ---------- */
  var ART = {
    sing: '<svg viewBox="0 0 160 90" aria-hidden="true"><defs><radialGradient id="o9"><stop offset="0" stop-color="#d6fff0"/><stop offset=".3" stop-color="#5dffb4" stop-opacity=".8"/><stop offset="1" stop-color="#5dffb4" stop-opacity="0"/></radialGradient></defs><rect width="160" height="90" fill="#06142c"/>' +
      '<g fill="none" stroke-width="3"><circle cx="80" cy="42" r="14" stroke="#5dffb4" stroke-opacity=".8"/><circle cx="80" cy="42" r="26" stroke="#3fd0ff" stroke-opacity=".55"/><circle cx="80" cy="42" r="40" stroke="#9b6bff" stroke-opacity=".35"/><circle cx="80" cy="42" r="55" stroke="#ff5f8f" stroke-opacity=".2"/></g>' +
      '<circle cx="80" cy="42" r="16" fill="url(#o9)"/><path d="M12 78q8-10 16 0t16 0 16 0 16 0" fill="none" stroke="#ffd65c" stroke-width="3" stroke-linecap="round"/></svg>',
    bongo: '<svg viewBox="0 0 160 90" aria-hidden="true"><defs><linearGradient id="b8" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d0f33"/><stop offset=".65" stop-color="#341545"/><stop offset="1" stop-color="#3d2412"/></linearGradient><linearGradient id="w8" x1="0" x2="1"><stop offset="0" stop-color="#3d1a08"/><stop offset=".3" stop-color="#a85a24"/><stop offset=".45" stop-color="#dc9450"/><stop offset=".65" stop-color="#9a4c1c"/><stop offset="1" stop-color="#331505"/></linearGradient><radialGradient id="k8" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#fbf1d8"/><stop offset=".7" stop-color="#ecd6a6"/><stop offset="1" stop-color="#c9a66b"/></radialGradient></defs><rect width="160" height="90" fill="url(#b8)"/><rect y="70" width="160" height="20" fill="#5a3418"/>' +
      '<rect x="66" y="58" width="26" height="7" fill="#6e3412"/><path d="M24 50L29 82Q47 90 65 82L70 50Z" fill="url(#w8)"/><path d="M92 54L96 80Q110 86 124 80L128 54Z" fill="url(#w8)"/>' +
      '<ellipse cx="47" cy="50" rx="23" ry="9.5" fill="url(#k8)" stroke="#d9dce1" stroke-width="2.5"/><ellipse cx="110" cy="54" rx="18" ry="7.5" fill="url(#k8)" stroke="#d9dce1" stroke-width="2.5"/>' +
      [[40,30,5,"#ff5f8f"],[52,22,4,"#ffd65c"],[60,34,3.5,"#ff9a3d"],[30,36,3,"#ff7ad9"],[104,34,4.5,"#3fb4ff"],[116,26,3.5,"#2ee6c8"],[124,38,3,"#7f8cff"],[98,22,2.5,"#62ff9e"]].map(function (p) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + p[2] + '" fill="' + p[3] + '"/>'; }).join("") +
      '<path d="M78 20v16" stroke="#fff" stroke-width="2.5"/><ellipse cx="75" cy="37" rx="4" ry="3" fill="#fff"/><path d="M78 20q6 3 5 9" fill="none" stroke="#fff" stroke-width="2.5"/></svg>',
    snow: '<svg viewBox="0 0 160 90" aria-hidden="true"><defs><linearGradient id="s7" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#040820"/><stop offset=".6" stop-color="#0d1b48"/><stop offset="1" stop-color="#26407a"/></linearGradient><radialGradient id="v7" cx=".5" cy=".48" r=".62"><stop offset=".7" stop-color="#78aae6" stop-opacity="0"/><stop offset="1" stop-color="#0a1432" stop-opacity=".6"/></radialGradient><radialGradient id="f7"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="#fff" stop-opacity=".8"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><rect width="160" height="90" fill="url(#s7)"/>' +
      '<path d="M0 90V56Q30 50 60 55T120 52T160 54V90Z" fill="#5a6fa0"/><path d="M14 64L22 46L30 64ZM132 62L141 42L150 62Z" fill="#1d6a44"/><path d="M0 90V68Q40 62 80 68T160 66V90Z" fill="#e8f0fb"/>' +
      '<rect x="96" y="54" width="24" height="15" fill="#a8553a"/><path d="M93 55L108 44L123 55Z" fill="#f6faff"/><rect x="100" y="58" width="6" height="5" fill="#ffd27a"/><circle cx="44" cy="63" r="6" fill="#fff"/><circle cx="44" cy="54" r="4.3" fill="#fff"/><circle cx="44" cy="47" r="3.2" fill="#fff"/>' +
      [[12,14,3],[30,30,4.5],[55,12,2.5],[70,38,5.5],[86,20,3],[104,32,4],[124,14,3.5],[140,34,5],[150,18,2.5],[24,48,3],[62,58,4],[130,70,5],[84,76,3.5],[40,24,2]].map(function (p) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + p[2] + '" fill="url(#f7)"/>'; }).join("") +
      '<rect width="160" height="90" fill="url(#v7)"/><path d="M18 46A76 50 0 0 1 52 8" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="3.5" stroke-linecap="round"/></svg>',
    "peek-colours": '<svg viewBox="0 0 160 90" aria-hidden="true"><rect width="160" height="90" fill="#2f3440"/>' +
      ["#ff6200", "#ff0000", "#000000", "#008000", "#994c00", "#ffffff", "#9619ff", "", "#ffe100", "#ff00aa"].map(function (c, i) {
        var x = 9 + (i % 5) * 29, y = 7 + Math.floor(i / 5) * 40;
        var card = '<rect x="' + x + '" y="' + y + '" width="25" height="36" rx="4" fill="#fff" stroke="#8a8a8a" stroke-width="1.5"/>';
        if (!c) return card + '<g transform="translate(' + (x + 12.5) + ' ' + (y + 18) + ')"><circle cx="-6" cy="-8" r="3.2" fill="#fff" stroke="#7c8ea3"/><circle cx="6" cy="-8" r="3.2" fill="#fff" stroke="#7c8ea3"/><ellipse cy="-1" rx="9" ry="8" fill="#fff" stroke="#7c8ea3"/><circle cx="-3" cy="-3" r="1.2" fill="#1b2330"/><circle cx="3" cy="-3" r="1.2" fill="#1b2330"/><ellipse cy="1" rx="2" ry="1.4" fill="#1b2330"/><ellipse cy="10" rx="10" ry="6" fill="#fff" stroke="#7c8ea3"/></g>';
        return card + '<circle cx="' + (x + 12.5) + '" cy="' + (y + 18) + '" r="10" fill="' + c + '"' + (c === "#ffffff" ? ' stroke="#9a9a9a"' : '') + '/>';
      }).join("") + '</svg>',
    snowball: '<img src="../home/thumbs/snowball.jpg" alt="" style="width:100%;height:100%;aspect-ratio:16/9;object-fit:cover;display:block">',
    drawtune: '<img src="../home/thumbs/draw-tune.jpg" alt="" style="width:100%;height:100%;object-fit:cover;display:block">',
    walk: '<img src="../home/thumbs/snow-walk.jpg" alt="" style="width:100%;height:100%;aspect-ratio:16/9;object-fit:cover;display:block">',
    peek: '<img src="../home/thumbs/peek-and-find.jpg" alt="" style="width:100%;height:100%;object-fit:cover;display:block">',
    fireworks: '<svg viewBox="0 0 160 90" aria-hidden="true"><defs><filter id="a6" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.2"/></filter></defs><rect width="160" height="90" fill="#070a22"/><g filter="url(#a6)" stroke-linecap="round" stroke-width="2.5">' +
      [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map(function (a) {
        var r = a * Math.PI / 180;
        return '<line x1="' + (60 + Math.cos(r) * 8).toFixed(1) + '" y1="' + (36 + Math.sin(r) * 8).toFixed(1) + '" x2="' + (60 + Math.cos(r) * 22).toFixed(1) + '" y2="' + (36 + Math.sin(r) * 22).toFixed(1) + '" stroke="#ff7ad9"/>' +
               '<line x1="' + (115 + Math.cos(r) * 5).toFixed(1) + '" y1="' + (28 + Math.sin(r) * 5).toFixed(1) + '" x2="' + (115 + Math.cos(r) * 14).toFixed(1) + '" y2="' + (28 + Math.sin(r) * 14).toFixed(1) + '" stroke="#ffd65c"/>';
      }).join("") + '</g><path d="M0 90V80L30 76L70 81L110 75L160 79V90Z" fill="#03050f"/></svg>',
    // SG's reef background and fish (made from images/fish-background.jpg and images/fish/).
    fish: '<img src="images/thumb-fish.jpg" alt="" style="width:100%;height:100%;object-fit:cover;display:block">',
    trails: '<svg viewBox="0 0 160 90" aria-hidden="true"><defs><filter id="a1" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="2.5"/></filter><linearGradient id="g1" x1="0" x2="1"><stop offset="0" stop-color="#ff5fae"/><stop offset=".5" stop-color="#ffd65c"/><stop offset="1" stop-color="#3fd0ff"/></linearGradient></defs><rect width="160" height="90" fill="#080c22"/><path d="M15 62C40 10 70 85 92 42S135 20 148 34" fill="none" stroke="url(#g1)" stroke-width="9" stroke-linecap="round" filter="url(#a1)"/><path d="M15 62C40 10 70 85 92 42S135 20 148 34" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="2.5" stroke-linecap="round"/><circle cx="118" cy="66" r="12" fill="none" stroke="#9fe8ff" stroke-opacity=".5" stroke-width="2"/><circle cx="118" cy="66" r="20" fill="none" stroke="#9fe8ff" stroke-opacity=".25" stroke-width="2"/></svg>',
    bubbles: '<svg viewBox="0 0 160 90" aria-hidden="true"><defs><linearGradient id="g2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a3d4f2"/><stop offset="1" stop-color="#e6f5fd"/></linearGradient></defs><rect width="160" height="90" fill="url(#g2)"/><image href="images/bubble.webp" x="30" y="32" width="40" height="40"/><image href="images/bubble.webp" x="82" y="18" width="28" height="28"/><image href="images/bubble.webp" x="112" y="52" width="20" height="20"/><image href="images/bubble.webp" x="71" y="65" width="14" height="14"/></svg>',
    lamp: '<svg viewBox="0 0 160 90" aria-hidden="true"><defs><filter id="a3" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="9"/></filter></defs><rect width="160" height="90" fill="#14072b"/><g filter="url(#a3)"><circle cx="55" cy="40" r="26" fill="#9b4dff"/><circle cx="100" cy="52" r="24" fill="#ff7ad9"/><circle cx="80" cy="25" r="16" fill="#4b5cff"/><circle cx="125" cy="30" r="12" fill="#2ee6c8"/></g></svg>',
    bloom: '<svg viewBox="0 0 160 90" aria-hidden="true"><defs><radialGradient id="g4"><stop offset="0" stop-color="#ff7ab8" stop-opacity=".55"/><stop offset="1" stop-color="#ff7ab8" stop-opacity="0"/></radialGradient></defs><rect width="160" height="90" fill="#071226"/><path d="M0 90V78Q40 70 80 77T160 74V90Z" fill="#08231a"/><circle cx="72" cy="44" r="34" fill="url(#g4)"/><g transform="translate(72 44)" fill="#ff7ab8">' +
      [0, 60, 120, 180, 240, 300].map(function (a) { return '<ellipse cx="0" cy="-12" rx="6" ry="12" transform="rotate(' + a + ')"/>'; }).join("") +
      '<circle r="6" fill="#ffd65c"/></g><g transform="translate(124 30) scale(.55)" fill="#7fb6ff">' +
      [0, 72, 144, 216, 288].map(function (a) { return '<ellipse cx="0" cy="-12" rx="6" ry="12" transform="rotate(' + a + ')"/>'; }).join("") +
      '<circle r="6" fill="#ffd65c"/></g><circle cx="30" cy="30" r="2" fill="#fff59e" opacity=".8"/><circle cx="140" cy="62" r="1.6" fill="#fff59e" opacity=".7"/></svg>'
  };
  function buildMenu() {
    // Cards are grouped under headings by each activity's "group" (config.js).
    // Switch scanning still steps through every .card in order, across the headings.
    var holder = $("cards"), lists = {};
    function listFor(name) {
      name = name || "More";
      if (lists[name]) return lists[name];
      var sec = document.createElement("section"); sec.className = "card-group";
      var h = document.createElement("h3"); h.className = "group-title"; h.textContent = name;
      var ul = document.createElement("ul"); ul.className = "cards";
      sec.appendChild(h); sec.appendChild(ul); holder.appendChild(sec);
      return (lists[name] = ul);
    }
    cfg.activities.forEach(function (a) {
      if (!MAKERS[a.id] && !a.href) return;
      if (a.testing) return; // still being tested: reached by its link (see the testing page), not shown on the menu
      var list = listFor(a.group);
      var li = document.createElement("li");
      var b = document.createElement("button");
      b.type = "button";
      b.className = "card";
      b.dataset.id = a.id;
      b.innerHTML = '<span class="card-art">' + (ART[a.id] || "") + '</span>' +
        '<span class="card-text"><span class="card-name"></span><span class="card-hint"></span></span>';
      b.querySelector(".card-name").textContent = a.name;
      b.querySelector(".card-hint").textContent = a.hint;
      b.addEventListener("click", function () {
        if (a.href) { location.href = a.href; return; }
        openActivity(a.id, true);
      });
      li.appendChild(b);
      list.appendChild(li);
    });
  }
  function infoFor(id) {
    for (var i = 0; i < cfg.activities.length; i++) if (cfg.activities[i].id === id) return cfg.activities[i];
    return null;
  }
  function openActivity(id, push) {
    var info = infoFor(id);
    if (!info || !MAKERS[id]) { showMenu(false); return; }
    if (push) {
      var q = new URLSearchParams(location.search);
      q.set("activity", id);
      try { history.pushState({ activity: id }, "", "?" + q.toString()); } catch (e) { /* ignore */ }
    }
    stopScan();
    clearHold();
    currentInfo = info;
    $("menu").hidden = true;
    play.hidden = false;
    $("btn-menu").hidden = false;
    showPicturesButton(info);
    root.classList.add("in-activity");
    $("status").textContent = info.name + ": " + info.hint;
    play.setAttribute("aria-label", info.label || info.name);
    document.title = info.name + " - " + cfg.title;
    W = H = 0;
    fitCanvas();
    downs = {}; hover = null; dwell = null;
    if (current && current.stop) current.stop();
    $("btn-save-art").hidden = $("btn-new-art").hidden = true;
    current = MAKERS[id](info);
    current.start();
    if (current.hint) $("status").textContent = info.name + ": " + current.hint; // e.g. the bongo game chosen in Settings
    if (current.label) play.setAttribute("aria-label", current.label);
    clock = 0;
    startLoop();
    play.focus();
  }
  function showMenu(push) {
    stopLoop();
    var wasIn = !!current;
    current = null;
    currentInfo = null;
    play.hidden = true;
    $("menu").hidden = false;
    $("btn-menu").hidden = true;
    showPicturesButton(null);
    $("btn-save-art").hidden = $("btn-new-art").hidden = true;
    root.classList.remove("in-activity");
    $("status").textContent = "Choose an activity";
    document.title = cfg.title;
    if (push) {
      var q = new URLSearchParams(location.search);
      q.delete("activity");
      var s = q.toString();
      try { history.pushState({}, "", s ? "?" + s : location.pathname); } catch (e) { /* ignore */ }
    }
    if (wasIn) { var first = document.querySelector(".card"); if (first) first.focus(); }
    startScan();
  }
  window.addEventListener("popstate", function () {
    var id = new URLSearchParams(location.search).get("activity");
    if (id && MAKERS[id]) openActivity(id, false); else showMenu(false);
  });

  /* ---------- Add your own picture ---------- */
  // The button sits inside each activity that can use the teacher's pictures
  // (config.js "ownPictures"), not on the menu. The pictures are shared by those
  // activities until the page is closed or refreshed (never kept by default).
  var picturesBefore = null;
  function showPicturesButton(info) {
    var own = info && info.ownPictures && (info.id !== "sing" || ["photo", "creatures"].indexOf(singStyle()) >= 0);
    $("btn-pictures").hidden = !(own && window.SensoryPictures);
  }
  function alsoUsedIn(id) {
    var names = cfg.activities.filter(function (a) { return a.ownPictures && !a.testing && a.id !== id; })
                              .map(function (a) { return a.name; });
    if (!names.length) return "";
    var list = names.length === 1 ? names[0] : names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
    return "They also show up in " + list + ".";
  }
  function picturesState() {
    return { images: window.SensoryPictures ? window.SensoryPictures.images() : null, use: settings.useMine !== false };
  }
  // After the panel closes, restart the activity so new pictures appear straight away.
  function picturesClosed() {
    var before = picturesBefore, now = picturesState();
    picturesBefore = null;
    if (!before || !currentInfo) return;
    if (before.images === now.images && before.use === now.use) return;
    openActivity(currentInfo.id, false);
    if (now.use && now.images && now.images.length) announce("Your pictures are in " + currentInfo.name + ".");
  }

  /* ---------- Panels ---------- */
  var openPanel = null, returnFocus = null;
  function showPanel(id, opener) {
    openPanel = $(id);
    returnFocus = opener || document.activeElement;
    openPanel.hidden = false;
    stopScan();
    $("app").setAttribute("aria-hidden", "true");
    var heading = openPanel.querySelector("h2");
    setTimeout(function () { heading.focus(); }, 30);
  }
  function hidePanel() {
    if (!openPanel) return;
    var wasPictures = openPanel.id === "panel-pictures";
    openPanel.hidden = true;
    openPanel = null;
    $("app").removeAttribute("aria-hidden");
    if (returnFocus && returnFocus.focus && !returnFocus.hidden && returnFocus.offsetParent !== null) returnFocus.focus();
    else if (current) play.focus();
    if (!current) startScan();
    if (wasPictures) picturesClosed();
  }
  document.querySelectorAll(".overlay").forEach(function (ov) {
    ov.addEventListener("click", function (e) {
      if (e.target === ov || e.target.closest("[data-close]")) hidePanel();
    });
  });
  document.addEventListener("keydown", function (e) {
    if (!openPanel) return;
    if (e.key === "Escape") {
      e.preventDefault();
      if (openPanel.id === "panel-pictures" && window.SensoryPictures && window.SensoryPictures.canEdit()) window.SensoryPictures.cancelEdit();
      else hidePanel();
      return;
    }
    if (e.key === "Tab") { // keep focus inside the open panel
      var items = Array.prototype.filter.call(openPanel.querySelectorAll("button, input, select"),
        function (el) { return el.offsetParent !== null; }); // skip options hidden for this activity
      if (!items.length) return;
      var first = items[0], last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === openPanel.querySelector("h2"))) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault(); first.focus();
      }
    }
  });

  /* ---------- Settings controls ---------- */
  function selectValue(sel, value) {
    var best = sel.options[0], bestD = Infinity;
    for (var i = 0; i < sel.options.length; i++) {
      var d = Math.abs(parseFloat(sel.options[i].value) - value);
      if (d < bestD) { bestD = d; best = sel.options[i]; }
    }
    sel.value = best.value;
  }
  function bindSettings() {
    var sound = $("set-sound"), vol = $("set-volume"), calmBox = $("set-calm"),
        size = $("set-size"), dw = $("set-dwell"), gap = $("set-gap"),
        scan = $("set-scan"), scanSpeed = $("set-scan-speed"), hold = $("set-hold");
    scan.checked = !!settings.scan;
    selectValue(scanSpeed, settings.scanSeconds || 2);
    selectValue(hold, settings.holdSeconds || 0);
    scan.addEventListener("change", function () { settings.scan = scan.checked; saveSettings(); showScanButton(); });
    scanSpeed.addEventListener("change", function () { settings.scanSeconds = parseFloat(scanSpeed.value); saveSettings(); });
    hold.addEventListener("change", function () { settings.holdSeconds = parseFloat(hold.value); saveSettings(); });
    sound.checked = !!settings.sound;
    vol.value = settings.volume;
    vol.setAttribute("aria-valuetext", settings.volume + " percent");
    calmBox.checked = !!settings.calm;
    selectValue(size, settings.size || 1);
    selectValue(dw, settings.dwell || 0);
    selectValue(gap, settings.switchGap || 0);
    sound.addEventListener("change", function () { settings.sound = sound.checked; saveSettings(); applyVolume(); });
    vol.addEventListener("input", function () {
      settings.volume = parseInt(vol.value, 10);
      vol.setAttribute("aria-valuetext", settings.volume + " percent");
      saveSettings(); applyVolume();
    });
    vol.addEventListener("change", function () { chime(noteFreq(7), { gain: 0.2 }); });
    calmBox.addEventListener("change", function () { settings.calm = calmBox.checked; saveSettings(); applyVolume(); });
    size.addEventListener("change", function () { settings.size = parseFloat(size.value); saveSettings(); });
    dw.addEventListener("change", function () { settings.dwell = parseFloat(dw.value); dwell = null; saveSettings(); });
    gap.addEventListener("change", function () { settings.switchGap = parseFloat(gap.value); saveSettings(); });
    var bMode = $("set-bongo-mode"), bSwitch = $("set-bongo-switch");
    if (bMode) {
      bMode.value = bongoMode();
      bMode.addEventListener("change", function () {
        settings.bongoMode = bMode.value; saveSettings();
        if (currentInfo && currentInfo.id === "bongo") openActivity("bongo", false); // start the new game straight away
      });
    }
    if (bSwitch) {
      bSwitch.value = settings.bongoSwitch || "turns";
      bSwitch.addEventListener("change", function () { settings.bongoSwitch = bSwitch.value; saveSettings(); });
    }
    var singSt = $("set-sing-style"), singSens = $("set-sing-sens"), singMeter = $("set-sing-meter");
    if (singSt) {
      singSt.value = singStyle();
      singSt.addEventListener("change", function () {
        settings.singStyle = singSt.value; saveSettings();
        if (current && current.restyle && currentInfo && currentInfo.id === "sing") {
          $("status").textContent = currentInfo.name + ": " + current.restyle(); // the microphone keeps listening
        }
      });
    }
    if (singSens) {
      singSens.value = String(settings.singSens || 2);
      singSens.addEventListener("change", function () { settings.singSens = parseInt(singSens.value, 10); saveSettings(); });
    }
    if (singMeter) {
      singMeter.checked = !!settings.singMeter;
      singMeter.addEventListener("change", function () { settings.singMeter = singMeter.checked; saveSettings(); });
    }
    var snowSnd = $("set-snow-sound");
    if (snowSnd) {
      snowSnd.value = settings.snowSound || "wind"; // (a word, not a number)
      snowSnd.addEventListener("change", function () { settings.snowSound = snowSnd.value; saveSettings(); });
    }
  }

  /* ---------- Teacher lock ---------- */
  // Hides the Home button so students stay in the Sensory Room.
  // Turning it on is one tap; turning it off needs a 3 second press and hold,
  // so a student cannot switch it off by accident. ?lock=1 in a link turns it on.
  var LOCK_HOLD = 3000;
  if (params.get("lock") === "1" && !settings.teacherLock) { settings.teacherLock = true; saveSettings(); }
  var lockBtn = $("btn-lock"), lockTimer = null, ignoreClickUntil = 0;
  lockBtn.style.setProperty("--lock-hold", (LOCK_HOLD / 1000) + "s");
  function showLock() {
    var on = !!settings.teacherLock;
    root.classList.toggle("teacher-lock", on);
    $("lock-state").textContent = on ? "Teacher lock is on. Home is hidden." : "Teacher lock is off.";
    $("lock-label").textContent = on ? "Press and hold to turn off" : "Turn on teacher lock";
    $("lock-shackle").setAttribute("d", on ? "M8 11V8a4 4 0 0 1 8 0v3" : "M8 11V8a4 4 0 0 1 7.5-2");
  }
  function cancelLockHold() {
    if (!lockTimer) return;
    clearTimeout(lockTimer); lockTimer = null;
    lockBtn.classList.remove("is-holding");
  }
  function startLockHold() {
    if (!settings.teacherLock || lockTimer) return;
    lockBtn.classList.add("is-holding");
    announce("Keep holding for 3 seconds to turn off the teacher lock.");
    lockTimer = setTimeout(function () {
      lockTimer = null;
      lockBtn.classList.remove("is-holding");
      settings.teacherLock = false; saveSettings(); showLock();
      ignoreClickUntil = Infinity; // the click that comes when the finger or key lets go must not lock again
      announce("Teacher lock off. The Home button is back.");
    }, LOCK_HOLD);
  }
  lockBtn.addEventListener("click", function () {
    if (Date.now() < ignoreClickUntil) return;
    if (settings.teacherLock) { // a quick tap does nothing but explain
      if (!lockTimer) announce("Teacher lock is on. Press and hold for 3 seconds to turn it off.");
      return;
    }
    settings.teacherLock = true; saveSettings(); showLock();
    announce("Teacher lock on. The Home button is hidden.");
  });
  lockBtn.addEventListener("pointerdown", function (e) {
    if (e.button > 0) return;
    if (lockBtn.setPointerCapture) { try { lockBtn.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } }
    startLockHold();
  });
  function letGoLock() {
    cancelLockHold();
    if (ignoreClickUntil === Infinity) ignoreClickUntil = Date.now() + 400;
  }
  ["pointerup", "pointercancel", "lostpointercapture"].forEach(function (t) { lockBtn.addEventListener(t, letGoLock); });
  lockBtn.addEventListener("contextmenu", function (e) { e.preventDefault(); }); // long press on a touch screen
  lockBtn.addEventListener("keydown", function (e) {
    if (e.key !== " " && e.key !== "Enter") return;
    if (!settings.teacherLock) return; // Enter or Space turns it on as a normal click
    e.preventDefault();
    if (!e.repeat) startLockHold();
  });
  lockBtn.addEventListener("keyup", function (e) {
    if (e.key === " " || e.key === "Enter") letGoLock();
  });
  lockBtn.addEventListener("blur", letGoLock);
  showLock();

  /* ---------- Full screen ---------- */
  function isStandalone() {
    return window.navigator.standalone === true ||
      (window.matchMedia && (window.matchMedia("(display-mode: standalone)").matches ||
                             window.matchMedia("(display-mode: fullscreen)").matches));
  }
  function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function fsSupported() {
    return !!((root.requestFullscreen || root.webkitRequestFullscreen) &&
              (document.fullscreenEnabled || document.webkitFullscreenEnabled));
  }
  // In full screen, hide the top bar and show only an exit button.
  var pseudoFs = false;
  function fallbackFullscreen() {
    pseudoFs = true;
    updateFsButton();
    if (!settings.fsTipSeen && !isStandalone()) {
      settings.fsTipSeen = true;
      saveSettings();
      showPanel("panel-fullscreen", $("btn-exit-fs"));
    }
  }
  function updateFsButton() {
    var on = !!fsElement() || pseudoFs;
    var wasOn = root.classList.contains("is-fullscreen");
    root.classList.toggle("is-fullscreen", on);
    $("btn-exit-fs").hidden = !on;
    $("fullscreen-label").textContent = on ? "Exit full screen" : "Full screen";
    if (on && !wasOn) announce("Full screen. To leave, use the Exit full screen button in the top corner.");
    else if (!on && wasOn) $("btn-fullscreen").focus();
    setTimeout(fitCanvas, 60);
  }
  function toggleFullscreen() {
    if (pseudoFs) { pseudoFs = false; updateFsButton(); return; }
    if (fsElement()) {
      var exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) { var p = exit.call(document); if (p && p.catch) p.catch(function () {}); }
      return;
    }
    if (!fsSupported() || isStandalone()) { fallbackFullscreen(); return; }
    try {
      var req = root.requestFullscreen ? root.requestFullscreen() : root.webkitRequestFullscreen();
      if (req && req.catch) req.catch(fallbackFullscreen);
    } catch (err) { fallbackFullscreen(); }
  }
  document.addEventListener("fullscreenchange", updateFsButton);
  document.addEventListener("webkitfullscreenchange", updateFsButton);

  /* ---------- Start ---------- */
  $("title").textContent = cfg.title;
  buildMenu();
  // Balanced rows: tiles keep one size that follows the screen, a lone tile never
  // stretches, and a group fills its rows evenly (4 tiles in 3 columns become 2 + 2,
  // not 3 + 1) by starting each new row at the first column.
  function balanceMenu() {
    document.querySelectorAll("#cards .cards").forEach(function (ul) {
      var items = ul.children, n = items.length;
      var cols = getComputedStyle(ul).gridTemplateColumns.split(" ").filter(Boolean).length || 1;
      var per = n > cols ? Math.ceil(n / Math.ceil(n / cols)) : n;
      for (var i = 0; i < n; i++) items[i].style.gridColumnStart = (i > 0 && i % per === 0) ? "1" : "";
    });
  }
  balanceMenu();
  window.addEventListener("resize", balanceMenu);
  bindSettings();
  $("btn-menu").addEventListener("click", function () { showMenu(true); });
  $("btn-save-art").addEventListener("click", function () { if (current && current.save) current.save(); });
  $("btn-new-art").addEventListener("click", function () { if (current && current.clearArt) current.clearArt(); });
  // Each activity shows only its own options (plus the ones for every activity); the menu shows
  // the menu scanning options. Marked with data-for="bongo", "snow" or "menu" in index.html.
  function showSettingsFor() {
    var id = currentInfo ? currentInfo.id : "menu";
    document.querySelectorAll("#panel-settings [data-for]").forEach(function (el) {
      el.hidden = el.getAttribute("data-for").split(" ").indexOf(id) < 0;
    });
  }
  $("btn-settings").addEventListener("click", function (e) { showSettingsFor(); showPanel("panel-settings", e.currentTarget); });
  $("btn-pictures").addEventListener("click", function (e) {
    if (!window.SensoryPictures || !currentInfo) return;
    window.SensoryPictures.opened();
    picturesBefore = picturesState();
    $("pics-where").textContent = currentInfo.ownPictures + " " + alsoUsedIn(currentInfo.id);
    showPanel("panel-pictures", e.currentTarget);
  });
  if (window.SensoryPictures) {
    window.SensoryPictures.init({ settings: settings, save: saveSettings, onChange: function () {} });
  }
  if (isStandalone()) { pseudoFs = true; updateFsButton(); }
  $("btn-fullscreen").addEventListener("click", toggleFullscreen);
  $("btn-exit-fs").addEventListener("click", toggleFullscreen);

  if (window.ResizeObserver) new ResizeObserver(function () { if (current) fitCanvas(); }).observe(play);
  window.addEventListener("resize", function () { if (current) fitCanvas(); });

  var startId = params.get("activity");
  if (startId && MAKERS[startId]) openActivity(startId, false);
  else startScan();
})();
