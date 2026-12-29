/* HandShadow: a lifelike hand shadow drawn around the 21 points the hand finder gives.

   Real hand proportions: every finger tapers from knuckle to tip, the thumb is thick at its base, the palm has a
   rounded heel, the arm goes on from the wrist. It is painted once, then softened and firmed up again, which rounds
   the webs between the fingers. It needs no clear picture, so the room behind does not matter. (SG chose this over
   cutting the outline out of the camera picture, 2026-12-23.)

   var hs = HandShadow.create();
   hs.look(hands, now, { w, h }) -> answer    follows the hands (from TuneHands) and steadies them; w, h: the camera's
   hs.paint(list, size, w, h) -> answer       just paints these hands: [[21 points in dots], ...]
     answer: { w, h, mask, arm, size, area, found, hands }. mask: 0..1 for each dot. arm: how far down the arm a dot is
     (0 = hand; in palm lengths; 99 = not arm). size: palm length in dots. hands: the points that were painted. */
(function () {
  "use strict";
  var LONG = 400;          // dots along the long side
  var BONES = [[1, 2], [2, 3], [3, 4], [5, 6], [6, 7], [7, 8], [9, 10], [10, 11], [11, 12], [13, 14], [14, 15], [15, 16], [17, 18], [18, 19], [19, 20]];
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function smooth(a, b, v) { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); }

  function create() {
    var w = 0, h = 0, n = 0, kept = [], seenAt = 0;
    var sv = document.createElement("canvas"), sx = sv.getContext("2d", { willReadFrequently: true });
    var dist, arm, mask, tmp1, tmp2;

    function fit(nw, nh) {
      if (nw === w && nh === h) return;
      w = nw; h = nh; n = w * h; sv.width = w; sv.height = h;
      dist = new Float32Array(n); arm = new Float32Array(n); mask = new Float32Array(n); tmp1 = new Float32Array(n); tmp2 = new Float32Array(n);
      box.t = new Float32Array(n); box.s = new Float32Array(w);
    }

    // How far every dot is from the painted ones (two sweeps).
    function spread(out) {
      var x, y, i, v, D = 1.4142;
      for (y = 0, i = 0; y < h; y++) for (x = 0; x < w; x++, i++) {
        v = out[i]; if (!v) continue;
        if (x && out[i - 1] + 1 < v) v = out[i - 1] + 1;
        if (y) {
          if (out[i - w] + 1 < v) v = out[i - w] + 1;
          if (x && out[i - w - 1] + D < v) v = out[i - w - 1] + D;
          if (x < w - 1 && out[i - w + 1] + D < v) v = out[i - w + 1] + D;
        }
        out[i] = v;
      }
      for (y = h - 1, i = n - 1; y >= 0; y--) for (x = w - 1; x >= 0; x--, i--) {
        v = out[i]; if (!v) continue;
        if (x < w - 1 && out[i + 1] + 1 < v) v = out[i + 1] + 1;
        if (y < h - 1) {
          if (out[i + w] + 1 < v) v = out[i + w] + 1;
          if (x < w - 1 && out[i + w + 1] + D < v) v = out[i + w + 1] + D;
          if (x && out[i + w - 1] + D < v) v = out[i + w - 1] + D;
        }
        out[i] = v;
      }
    }

    function box(src, dst, r) { // the average over a (2r+1) square
      var x, y, i, s, a, b;
      for (y = 0; y < h; y++) {
        i = y * w; s = src[i] * (r + 1);
        for (x = 1; x <= r; x++) s += src[i + x];
        for (x = 0; x < w; x++) {
          box.t[i + x] = s;
          a = x + r + 1; b = x - r;
          s += src[i + (a < w ? a : w - 1)] - src[i + (b > 0 ? b : 0)];
        }
      }
      var k = 1 / ((2 * r + 1) * (2 * r + 1)), sum = box.s;
      for (x = 0; x < w; x++) { s = box.t[x] * (r + 1); for (y = 1; y <= r; y++) s += box.t[x + y * w]; sum[x] = s; }
      for (y = 0; y < h; y++) {
        a = Math.min(h - 1, y + r + 1) * w; b = Math.max(0, y - r) * w; i = y * w;
        for (x = 0; x < w; x++) { dst[i + x] = sum[x] * k; sum[x] += box.t[a + x] - box.t[b + x]; }
      }
    }

    // Paint the middle of each hand (thin fingers, a smaller palm) and note the arm behind it.
    function paintHands(list, s) {
      sx.setTransform(1, 0, 0, 1, 0, 0); sx.clearRect(0, 0, w, h);
      sx.strokeStyle = sx.fillStyle = "#fff"; sx.lineCap = sx.lineJoin = "round";
      list.forEach(function (P) {
        sx.lineWidth = Math.max(1.5, s * 0.05);
        sx.beginPath(); BONES.forEach(function (b) { sx.moveTo(P[b[0]].x, P[b[0]].y); sx.lineTo(P[b[1]].x, P[b[1]].y); }); sx.stroke();
        var c = { x: (P[0].x + P[5].x + P[17].x) / 3, y: (P[0].y + P[5].y + P[17].y) / 3 };
        sx.beginPath();
        [0, 1, 5, 9, 13, 17].forEach(function (k, i) { var x = P[k].x + (c.x - P[k].x) * 0.12, y = P[k].y + (c.y - P[k].y) * 0.12; if (i) sx.lineTo(x, y); else sx.moveTo(x, y); });
        sx.closePath(); sx.fill(); sx.stroke();
      });
      var d = sx.getImageData(0, 0, w, h).data, i;
      for (i = 0; i < n; i++) dist[i] = d[i * 4 + 3] > 127 ? 0 : 1e6;
      spread(dist);
      // The arm: a strip going on from each wrist, away from the fingers.
      arm.fill(99);
      list.forEach(function (P) {
        var ax = P[0].x - (P[5].x + P[17].x + P[9].x) / 3, ay = P[0].y - (P[5].y + P[17].y + P[9].y) / 3, m = Math.hypot(ax, ay) || 1;
        ax /= m; ay /= m;
        var R = s * 1.6, x0 = Math.max(0, (P[0].x - R) | 0), x1 = Math.min(w - 1, (P[0].x + R) | 0), y0 = Math.max(0, (P[0].y - R) | 0), y1 = Math.min(h - 1, (P[0].y + R) | 0);
        for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
          var dx = x - P[0].x, dy = y - P[0].y, along = (dx * ax + dy * ay) / s, side = Math.abs(dx * ay - dy * ax) / s;
          if (along < -0.1 || along > 1.5 || side > 0.42 + along * 0.18) continue;
          var j = y * w + x; if (along < arm[j]) arm[j] = Math.max(0, along);
        }
      });
      for (i = 0; i < n; i++) if (arm[i] < 9) arm[i] *= smooth(0.1, 0.3, dist[i] / s); // a hand in front of an arm is still hand
    }

    function len(P) { return Math.max(Math.hypot(P[0].x - P[9].x, P[0].y - P[9].y), Math.hypot(P[5].x - P[17].x, P[5].y - P[17].y) * 1.25) || 1; }
    function look(hands, now, size) {
      var z = LONG / Math.max(size.w, size.h);
      if (Math.round(size.w * z) !== w || Math.round(size.h * z) !== h) kept = [];
      fit(Math.round(size.w * z), Math.round(size.h * z));
      var dt = Math.min(0.3, (now - seenAt) / 1000); seenAt = now;
      var list = hands.map(function (o) { return o.pts.map(function (p) { return { x: p.x * w, y: p.y * h }; }); });
      // Steady when still, quick when moving: each hand follows its nearest one from before.
      var free = kept.slice(), next = list.map(function (P) {
        var best = -1, bd = 1e9, S = len(P);
        free.forEach(function (o, k) { var d = Math.hypot(o.P[9].x - P[9].x, o.P[9].y - P[9].y) + Math.hypot(o.P[0].x - P[0].x, o.P[0].y - P[0].y); if (d < bd) { bd = d; best = k; } });
        if (best < 0 || bd > S * 2.4) return { P: P, s: S, t: now, dx: 0, dy: 0 };
        var o = free.splice(best, 1)[0], Q = P.map(function (p, j) {
          var q = o.P[j], v = Math.hypot(p.x - q.x, p.y - q.y) / S / Math.max(dt, 0.02), a = 1 - Math.exp(-dt * (5 + v * 14));
          return { x: q.x + (p.x - q.x) * a, y: q.y + (p.y - q.y) * a };
        });
        return { P: Q, s: o.s + (S - o.s) * 0.25, t: now, dx: Q[9].x - o.P[9].x, dy: Q[9].y - o.P[9].y };
      });
      // A hand hidden behind the other one stays for a while, moving with it.
      free.forEach(function (o) {
        if (now - o.t > (next.length ? 4000 : 500)) return;
        var m = next[0]; if (m) o.P = o.P.map(function (q) { return { x: q.x + m.dx, y: q.y + m.dy }; });
        next.push(o);
      });
      kept = next.slice(0, 2);
      var s = 0; kept.forEach(function (o) { s = Math.max(s, o.s); });
      return paint(kept.map(function (o) { return o.P; }), s, w, h, kept.map(function (o) { return o.s; }));
    }
    function paint(list, s, pw, ph, sizes) {
      fit(pw, ph);
      if (!list.length) { mask.fill(0); arm.fill(99); return answer([], 0, 0); }
      paintHands(list, s);
      sx.clearRect(0, 0, w, h);
      list.forEach(function (P, k) { handShape(P, sizes ? sizes[k] : s); });
      var d = sx.getImageData(0, 0, w, h).data, i, area = 0, r = Math.max(1, Math.round(s * 0.03));
      for (i = 0; i < n; i++) tmp1[i] = d[i * 4 + 3] / 255;
      box(tmp1, tmp2, r); box(tmp2, tmp1, r);
      for (i = 0; i < n; i++) { mask[i] = smooth(0.22, 0.72, tmp1[i]); if (mask[i] > 0.5) area++; }
      return answer(list, s, area);
    }
    function answer(list, s, area) { return { w: w, h: h, mask: mask, arm: arm, size: s, area: area, found: list.length > 0, hands: list }; }
    function limb(pts, rs) { // round spots joined by tapering sides
      for (var i = 0; i < pts.length; i++) {
        sx.beginPath(); sx.arc(pts[i].x, pts[i].y, rs[i], 0, 7); sx.fill();
        if (!i) continue;
        var a = pts[i - 1], b = pts[i], x = b.x - a.x, y = b.y - a.y, m = Math.hypot(x, y) || 1, nx = -y / m, ny = x / m;
        sx.beginPath(); sx.moveTo(a.x + nx * rs[i - 1], a.y + ny * rs[i - 1]); sx.lineTo(b.x + nx * rs[i], b.y + ny * rs[i]);
        sx.lineTo(b.x - nx * rs[i], b.y - ny * rs[i]); sx.lineTo(a.x - nx * rs[i - 1], a.y - ny * rs[i - 1]); sx.closePath(); sx.fill();
      }
    }
    function handShape(P, s) {
      var gaps = [[5, 9], [9, 13], [13, 17]].map(function (g) { return Math.hypot(P[g[0]].x - P[g[1]].x, P[g[0]].y - P[g[1]].y); });
      var f = clamp((gaps[0] + gaps[1] + gaps[2]) / 3 * 0.52, s * 0.092, s * 0.128); // half a finger's width at its base
      function mix2(a, b, t) { return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; }
      function past(a, b, by) { var x = b.x - a.x, y = b.y - a.y, m = Math.hypot(x, y) || 1; return { x: b.x + x / m * by, y: b.y + y / m * by }; }
      sx.fillStyle = "#fff"; sx.lineJoin = "round";
      [[5, 1], [9, 1.02], [13, 0.97], [17, 0.86]].forEach(function (q) {
        var j = q[0], k = f * q[1], tip = past(P[j + 2], P[j + 3], s * 0.02);
        limb([P[j], mix2(P[j], P[j + 1], 0.55), P[j + 1], mix2(P[j + 1], P[j + 2], 0.5), P[j + 2], tip], [k * 1.08, k * 0.97, k * 0.98, k * 0.88, k * 0.85, k * 0.7]);
      });
      // Fingers held together leave no light between them: fill in where neighbours are close.
      function along(j, t) { t *= 3; var i = Math.min(2, t | 0); return mix2(P[j + i], P[j + i + 1], t - i); }
      [5, 9, 13].forEach(function (j) {
        for (var i = 0; i < 9; i++) {
          var a = along(j, i / 9), b = along(j + 4, i / 9), c = along(j + 4, (i + 1) / 9), d = along(j, (i + 1) / 9);
          if (Math.hypot(d.x - c.x, d.y - c.y) > f * 2.55) break;
          sx.beginPath(); sx.moveTo(a.x, a.y); sx.lineTo(b.x, b.y); sx.lineTo(c.x, c.y); sx.lineTo(d.x, d.y); sx.closePath(); sx.fill();
          sx.lineWidth = 1; sx.strokeStyle = "#fff"; sx.stroke();
        }
      });
      limb([mix2(P[0], P[1], 0.55), P[1], P[2], mix2(P[2], P[3], 0.5), P[3], past(P[3], P[4], s * 0.02)], [f * 1.7, f * 1.75, f * 1.3, f * 1.05, f * 1.08, f * 0.78]);
      // The wrist's two sides, across the arm.
      var ax = P[0].x - (P[5].x + P[9].x + P[17].x) / 3, ay = P[0].y - (P[5].y + P[9].y + P[17].y) / 3, m = Math.hypot(ax, ay) || 1; ax /= m; ay /= m;
      var nx = -ay, ny = ax; if ((P[17].x - P[5].x) * nx + (P[17].y - P[5].y) * ny < 0) { nx = -nx; ny = -ny; }
      var across = clamp(Math.abs((P[17].x - P[5].x) * nx + (P[17].y - P[5].y) * ny) / s, 0.35, 0.8), wr = s * (0.12 + across * 0.2);
      var W1 = { x: P[0].x - nx * wr, y: P[0].y - ny * wr }, W2 = { x: P[0].x + nx * wr, y: P[0].y + ny * wr }, heel = mix2(W2, P[17], 0.45);
      heel = { x: heel.x + nx * s * 0.09, y: heel.y + ny * s * 0.09 };
      sx.beginPath(); sx.moveTo(W1.x, W1.y); sx.lineTo(P[1].x, P[1].y); sx.lineTo(P[2].x, P[2].y); sx.lineTo(P[5].x, P[5].y);
      [5, 9, 13].forEach(function (j) { var a = mix2(P[j], P[j + 1], 0.3), b = mix2(P[j + 4], P[j + 5], 0.3); sx.lineTo((a.x + b.x) / 2, (a.y + b.y) / 2); });
      sx.lineTo(P[17].x, P[17].y); sx.quadraticCurveTo(heel.x, heel.y, W2.x, W2.y); sx.closePath(); sx.fill();
      sx.lineWidth = f * 0.7; sx.strokeStyle = "#fff"; sx.stroke();
      // Seen from the side (the goat), the back of the hand still runs straight from the knuckles to the wrist.
      sx.beginPath(); sx.moveTo(W1.x, W1.y); sx.lineTo(P[5].x, P[5].y); sx.lineTo(P[17].x, P[17].y); sx.lineTo(W2.x, W2.y); sx.closePath(); sx.fill();
      // The arm, a little wider further down.
      var far = { x: P[0].x + ax * s * 1.25, y: P[0].y + ay * s * 1.25 };
      sx.beginPath(); sx.moveTo(W1.x, W1.y); sx.lineTo(far.x - nx * wr * 1.25, far.y - ny * wr * 1.25); sx.lineTo(far.x + nx * wr * 1.25, far.y + ny * wr * 1.25); sx.lineTo(W2.x, W2.y); sx.closePath(); sx.fill(); sx.stroke();
    }
    return { look: look, paint: paint, reset: function () { kept = []; } };
  }
  window.HandShadow = { create: create };
})();
