/* Visual Mixer looks. Each look gets the same few numbers and draws itself:
     P = { more, size, speed, colour, calm, trails } (0 to 1; colour is where we are in the palette)
     points = [{ id, x, y, e }] in stage pixels
   step(dt, P, points, W, H) moves things, draw(ctx, P, W, H) paints them.
   Nothing here flashes: everything fades in and out. */
(function () {
  "use strict";
  var TAU = Math.PI * 2;
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var unit = function (W, H) { return Math.min(W, H) / 100; };

  /* ---------- Colours ---------- */
  var PALETTES = {
    rainbow: [[255, 84, 112], [255, 176, 46], [120, 220, 90], [56, 196, 255], [170, 110, 255]],
    ocean: [[40, 220, 210], [40, 150, 255], [90, 110, 255], [120, 235, 180]],
    sunset: [[255, 95, 60], [255, 165, 50], [255, 80, 140], [170, 80, 220]],
    northern: [[60, 255, 150], [50, 210, 190], [60, 120, 255], [165, 80, 255]],
    contrast: [[255, 221, 0], [255, 255, 255]]
  };
  var STEPS = 24, palette = PALETTES.rainbow, sprites = [], strips = [];
  function mix(t) {
    t = ((t % 1) + 1) % 1 * palette.length;
    var i = Math.floor(t), f = t - i, a = palette[i % palette.length], b = palette[(i + 1) % palette.length];
    return [0, 1, 2].map(function (k) { return Math.round(a[k] + (b[k] - a[k]) * f); });
  }
  function rgba(c, a) { return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a + ")"; }
  function step24(t) { return Math.floor((((t % 1) + 1) % 1) * STEPS) % STEPS; }
  function setPalette(name) { palette = PALETTES[name] || PALETTES.rainbow; sprites = []; strips = []; }
  function glow(i) {                 // a soft round light in one colour
    if (sprites[i]) return sprites[i];
    var c = document.createElement("canvas"), g, r, col = mix(i / STEPS);
    c.width = c.height = 64; g = c.getContext("2d");
    r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    var pale = col.map(function (v) { return Math.round(v + (255 - v) * 0.55); });
    r.addColorStop(0, rgba(pale, 1)); r.addColorStop(0.12, rgba(pale, 0.95)); r.addColorStop(0.24, rgba(col, 0.7)); r.addColorStop(0.5, rgba(col, 0.16)); r.addColorStop(1, rgba(col, 0));
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    return (sprites[i] = c);
  }
  function strip(i) {                // one tall curtain of light
    if (strips[i]) return strips[i];
    var c = document.createElement("canvas"), g, r, low = mix(i / STEPS), high = mix(i / STEPS + 0.3);
    c.width = 1; c.height = 128; g = c.getContext("2d");
    r = g.createLinearGradient(0, 0, 0, 128);
    r.addColorStop(0, rgba(high, 0)); r.addColorStop(0.35, rgba(high, 0.45)); r.addColorStop(0.8, rgba(low, 0.95)); r.addColorStop(0.9, rgba(low, 0.7)); r.addColorStop(1, rgba(low, 0));
    g.fillStyle = r; g.fillRect(0, 0, 1, 128);
    return (strips[i] = c);
  }

  /* ---------- Sparkles ---------- */
  function sparkles() {
    var list = [], layer = document.createElement("canvas"), lctx = layer.getContext("2d"), t = 0, owed = 0, wipe = 0;
    return {
      reset: function () { list = []; layer.width = layer.width; },
      count: function () { return list.length; },
      step: function (dt, P, points, W, H) {
        var u = unit(W, H), cap = P.calm ? 160 : 420, i;
        t += dt;
        var sum = points.reduce(function (s, p) { return s + p.e; }, 0);
        owed = sum ? Math.min(40, owed + dt * P.more * (P.calm ? 45 : 170) * Math.min(1.6, sum)) : 0;
        while (owed >= 1) {
          owed--;
          if (list.length >= cap) continue;
          var pick = Math.random() * sum, at = points[0];
          for (i = 0; i < points.length; i++) { pick -= points[i].e; if (pick <= 0) { at = points[i]; break; } }
          var a = Math.random() * TAU, v = (6 + Math.random() * 48) * u * (0.35 + P.speed * 1.3);
          list.push({ x: at.x + Math.cos(a) * u * 2, y: at.y + Math.sin(a) * u * 2, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
            age: 0, life: (P.calm ? 4 : 2.2) + Math.random() * 2, r: (0.5 + Math.pow(Math.random(), 3) * 1.8) * u * (0.6 + P.size * 1.6), c: step24(P.colour + (Math.random() - 0.5) * 0.3) });
        }
        var pull = (0.3 + P.speed) * u * 30 * dt, drag = Math.exp(-dt * 0.7);
        for (i = list.length - 1; i >= 0; i--) {
          var p = list[i];
          p.age += dt;
          if (p.age > p.life) { list[i] = list[list.length - 1]; list.pop(); continue; }
          // A slow invisible current makes them swirl instead of flying straight.
          var dir = Math.sin(p.x / (u * 17) + t * 0.3) * 2.2 + Math.cos(p.y / (u * 19) - t * 0.25) * 2.2;
          p.vx = p.vx * drag + Math.cos(dir) * pull; p.vy = p.vy * drag + Math.sin(dir) * pull;
          p.x += p.vx * dt; p.y += p.vy * dt;
        }
        wipe += dt;
      },
      draw: function (ctx, P, W, H) {
        if (layer.width !== W || layer.height !== H) { layer.width = W; layer.height = H; }
        // The layer fades a little each frame, which leaves the trails. Plain painting (not adding
        // light) keeps crowded places colourful instead of white.
        var keep = P.trails < 0.02 ? 0 : Math.exp(-wipe / (0.05 + P.trails * 0.65));
        // Very small fades get rounded away and leave ghosts behind, so wait until there is enough to fade.
        if (keep < 0.88) {
          wipe = 0;
          lctx.globalCompositeOperation = "destination-out"; lctx.globalAlpha = 1;
          lctx.fillStyle = "rgba(0,0,0," + (1 - keep) + ")"; lctx.fillRect(0, 0, W, H);
        }
        lctx.globalCompositeOperation = "source-over";
        for (var i = 0; i < list.length; i++) {
          var p = list[i], a = Math.min(1, p.age / 0.25, (p.life - p.age) / 1.2), r = p.r * 2.6;
          lctx.globalAlpha = a * 0.9;
          lctx.drawImage(glow(p.c), p.x - r, p.y - r, r * 2, r * 2);
        }
        ctx.drawImage(layer, 0, 0);
      }
    };
  }

  /* ---------- Ripples ---------- */
  function ripples() {
    var rings = [], next = {}, t = 0;
    return {
      reset: function () { rings = []; next = {}; },
      count: function () { return rings.length; },
      step: function (dt, P, points, W, H) {
        var u = unit(W, H), seen = {};
        t += dt;
        points.forEach(function (p) {
          seen[p.id] = 1;
          if (next[p.id] === undefined) next[p.id] = 0;
          if (t < next[p.id] || rings.length > 28 || P.more * p.e < 0.04) return;
          next[p.id] = t + (P.calm ? 1.2 : 0.5) + (1 - P.more * p.e) * 1.4;
          rings.push({ x: p.x, y: p.y, age: 0, life: 3.2 - P.speed * 1.5, max: (22 + 70 * P.size) * u, w: (1 + 2.4 * P.size) * u, c: P.colour + Math.random() * 0.2, a: 0.45 + 0.5 * p.e });
        });
        for (var id in next) if (!seen[id] && t > next[id]) delete next[id];
        rings = rings.filter(function (r) { r.age += dt; return r.age < r.life; });
      },
      draw: function (ctx) {
        rings.forEach(function (r) {
          var k = r.age / r.life, R = r.max * (1 - Math.pow(1 - k, 1.7)), a = r.a * Math.min(1, r.age / 0.2) * (1 - k);
          for (var j = 0; j < 3; j++) {
            var rr = R * (1 - j * 0.22);
            ctx.globalAlpha = a * (1 - j * 0.28); ctx.strokeStyle = rgba(mix(r.c + j * 0.12), 1); ctx.lineWidth = r.w * (1 - k * 0.5);
            ctx.beginPath(); ctx.arc(r.x, r.y, rr, 0, TAU); ctx.stroke();
          }
        });
        ctx.globalAlpha = 1;
      }
    };
  }

  /* ---------- Curtains of light (from the Northern Lights idea) ---------- */
  function aurora() {
    var BW = 320, BH = 180, buf = document.createElement("canvas"), g, t = 0, level = 0, fx = 0.5, fy = 0.5;
    var haze = document.createElement("canvas"), glowCtx = haze.getContext("2d"); haze.width = 40; haze.height = 23;
    buf.width = BW; buf.height = BH; g = buf.getContext("2d");
    var RIBBONS = [{ y: 0.86, h: 0.62, ph: 0, a: 1 }, { y: 0.66, h: 0.5, ph: 2.1, a: 0.75 }, { y: 1, h: 0.45, ph: 4.2, a: 0.6 }];
    return {
      reset: function () { level = 0; },
      count: function () { return level; },
      step: function (dt, P, points, W, H) {
        t += dt * (0.25 + P.speed * 1.5) * (P.calm ? 0.5 : 1);
        level += (P.more - level) * (1 - Math.exp(-dt / (P.more > level ? 1 : 2.2)));
        if (points.length) {
          var s = 0, x = 0, y = 0; points.forEach(function (p) { s += p.e; x += p.x * p.e; y += p.y * p.e; });
          fx += (x / s / W - fx) * Math.min(1, dt * 1.6); fy += (y / s / H - fy) * Math.min(1, dt * 1.6);
        }
      },
      draw: function (ctx, P, W, H) {
        if (level < 0.01) return;
        g.globalCompositeOperation = "source-over"; g.globalAlpha = 1; g.clearRect(0, 0, BW, BH);
        g.globalCompositeOperation = "screen";
        var w = 2, N = BW / w;             // whole pixels side by side, so no stripes show
        RIBBONS.forEach(function (R, k) {
          for (var c = 0; c < N; c++) {
            var x = c / N;
            var wave = Math.sin(x * 5.2 + t * 0.6 + R.ph) * 0.6 + Math.sin(x * 11.3 - t * 0.45 + R.ph * 2) * 0.4;
            var ray = 0.62 + 0.38 * Math.sin(x * 47 + t * 1.3 + R.ph) * Math.sin(x * 19 - t * 0.7);
            var near = 0.42 + 0.58 * Math.exp(-Math.pow((x - fx) / 0.26, 2));
            var h = BH * R.h * (0.5 + 0.7 * P.size) * (0.8 + 0.3 * wave) * (0.6 + 0.4 * near);
            var base = BH * (R.y + (fy - 0.5) * 0.35 + 0.07 * wave);
            g.globalAlpha = clamp(level * R.a * ray * near * 1.15, 0, 1);
            g.drawImage(strip(step24(P.colour + k * 0.17 + x * 0.35)), c * w, base - h, w, h * 1.1);
          }
        });
        ctx.globalCompositeOperation = "screen"; ctx.imageSmoothingEnabled = true;
        ctx.drawImage(buf, 0, 0, W, H);
        glowCtx.globalCompositeOperation = "copy"; glowCtx.drawImage(buf, 0, 0, 40, 23);   // a tiny copy, stretched back up, is the soft haze
        ctx.globalAlpha = 0.6; ctx.drawImage(haze, 0, 0, W, H); ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
      }
    };
  }

  /* ---------- Bubbles (SG's bubble picture from the Sensory Room) ---------- */
  var bubbleImg = new Image(); bubbleImg.src = "../sensory/images/bubble.webp";
  function bubbles() {
    var list = [], owed = 0, t = 0;
    return {
      reset: function () { list = []; },
      count: function () { return list.length; },
      step: function (dt, P, points, W, H) {
        var u = unit(W, H), cap = P.calm ? 30 : 80;
        t += dt;
        owed = points.length ? Math.min(6, owed + dt * P.more * (P.calm ? 4 : 13)) : 0;
        while (owed >= 1) {
          owed--;
          if (list.length >= cap) break;
          var p = points[Math.floor(Math.random() * points.length)];
          list.push({ x: p.x + (Math.random() - 0.5) * 8 * u, y: p.y, r: (2 + Math.random() * 4) * u * (0.6 + 2 * P.size), age: 0,
            life: 5 + Math.random() * 4, ph: Math.random() * TAU, v: 0.7 + Math.random() * 0.6 });
        }
        list = list.filter(function (b) {
          b.age += dt; b.y -= (5 + 24 * P.speed) * u * b.v * dt; b.x += Math.sin(t * 1.2 + b.ph) * 4 * u * dt;
          return b.age < b.life && b.y > -b.r;
        });
      },
      draw: function (ctx) {
        if (!bubbleImg.complete || !bubbleImg.naturalWidth) return;
        list.forEach(function (b) {
          var grow = Math.min(1, b.age / 0.5), r = b.r * (0.3 + 0.7 * grow);
          ctx.globalAlpha = Math.min(grow, (b.life - b.age) / 0.8);
          ctx.drawImage(bubbleImg, b.x - r, b.y - r, r * 2, r * 2);
        });
        ctx.globalAlpha = 1;
      }
    };
  }

  /* ---------- A picture that wakes up ---------- */
  var pic = new Image(); pic.src = "../northern-lights/arctic-1280.jpg";
  var picUrl = "";
  function setPicture(file, done) {   // kept in memory only
    var url = URL.createObjectURL(file), img = new Image();
    img.onload = function () { if (picUrl) URL.revokeObjectURL(picUrl); picUrl = url; pic = img; done(true); };
    img.onerror = function () { URL.revokeObjectURL(url); done(false); };
    img.src = url;
  }
  function picture() {
    var level = 0, t = 0, whole = document.createElement("canvas"), wctx = whole.getContext("2d");
    return {
      reset: function () {},
      count: function () { return level; },
      step: function (dt, P) {
        t += dt * (0.4 + 2.2 * P.speed) * (P.calm ? 0.5 : 1);
        level += (P.more - level) * (1 - Math.exp(-dt / (P.more > level ? 0.8 : 1.8)));
      },
      draw: function (ctx, P, W, H, full) {
        if (!pic.complete || !pic.naturalWidth) return;
        // An added picture is shown whole; the built-in photo, and any picture in the mirrors, fills the screen.
        var fill = full || !picUrl, iw = pic.naturalWidth, ih = pic.naturalHeight;
        var s = (fill ? Math.max(W / iw, H / ih) * 1.06 : Math.min(W / iw, H / ih) * 0.8) * (1 + 0.25 * P.size * level);
        var w = iw * s, h = ih * s, x = (W - w) / 2, y = (H - h) / 2, n = 48;
        if (whole.width !== W || whole.height !== H) { whole.width = W; whole.height = H; } else wctx.clearRect(0, 0, W, H);
        for (var i = 0; i < n; i++) {  // thin slices sway like water
          var sway = Math.sin(t * 2 + i * 0.28) * W * 0.012 * level * (0.3 + P.speed);
          var top = Math.round(y + h * i / n), next = Math.round(y + h * (i + 1) / n);
          wctx.drawImage(pic, 0, ih * i / n, iw, ih / n, x + sway, top, w, next - top);
        }
        // Faded as one piece, so the slices never show.
        ctx.globalAlpha = 0.12 + 0.88 * level; ctx.drawImage(whole, 0, 0);
        ctx.globalAlpha = 1;
      }
    };
  }

  // Back to front.
  window.MixLooks = {
    order: ["picture", "aurora", "ripples", "bubbles", "sparkles"],
    names: { sparkles: "Sparkles", ripples: "Ripples", aurora: "Curtains of light", bubbles: "Bubbles", picture: "A picture" },
    palettes: Object.keys(PALETTES),
    make: { sparkles: sparkles, ripples: ripples, aurora: aurora, bubbles: bubbles, picture: picture },
    setPalette: setPalette, setPicture: setPicture
  };
})();
