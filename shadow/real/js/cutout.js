/* Cutout: the real outline of the hands, cut out of the camera picture.

   The hand finder only says roughly where the hands are (21 points each). This looks at the picture
   itself: it learns the colour of these hands (any skin tone, or gloves) from the middle of the
   palms and fingers, learns the colours around them, and decides for every dot of the picture whether
   it is hand. So overlapping fingers, side-on hands and gaps between fingers come out as they really are.
   It keeps going for a few seconds when the hand finder loses a hand (hands often hide each other).

   Second way: if it has been shown the empty wall (setEmpty), whatever is different from that is shadow.

   All in memory, in this page. Nothing is kept or sent.

   var cut = Cutout.create();
   cut.take(video, turned)  copies the picture, just before the hand finder looks at it
   cut.look(null, turned, hands, now) (or give the video here instead of take) -> { w, h, mask, arm, size, area, found, mix, dark }
     hands: from TuneHands (pts 0..1, mirrored). mask: 0..1 for each dot. arm: how far down the arm
     (0 = hand; in palm lengths). size: palm length in dots. mix: 0..1 how alike hand and wall colours are.
   cut.setEmpty() uses the last picture as the empty wall; cut.clearEmpty(); cut.reset() */
(function () {
  "use strict";
  var LONG = 400;          // dots along the long side of the picture that is worked on
  var KEEP_MS = 4000;      // how long to go on without the hand finder
  var YB = 12, CB = 32, NB = YB * CB * CB;
  var BONES = [[1, 2], [2, 3], [3, 4], [5, 6], [6, 7], [7, 8], [9, 10], [10, 11], [11, 12], [13, 14], [14, 15], [15, 16], [17, 18], [18, 19], [19, 20]];
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function smooth(a, b, v) { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); }

  function create() {
    var w = 0, h = 0, n = 0;
    var cv = document.createElement("canvas"), cx = cv.getContext("2d", { willReadFrequently: true });
    var sv = document.createElement("canvas"), sx = sv.getContext("2d", { willReadFrequently: true });
    var L, U, V, bin, dist, pdist, arm, prob, mask, tmp1, tmp2, tmp3, tmp4, label, stack;
    var fg = new Float32Array(NB), bgd = new Float32Array(NB), one = new Float32Array(NB), two = new Float32Array(NB), llr = new Float32Array(NB);
    var learnt = false, last = null, goodArea = 0, empty = null, had = false, mix = 0, dark = false;

    function fit(vw, vh) {
      var k = LONG / Math.max(vw, vh), nw = Math.round(vw * k), nh = Math.round(vh * k);
      if (nw === w && nh === h) return;
      w = nw; h = nh; n = w * h;
      cv.width = sv.width = w; cv.height = sv.height = h;
      L = new Float32Array(n); U = new Float32Array(n); V = new Float32Array(n); bin = new Uint16Array(n);
      dist = new Float32Array(n); pdist = new Float32Array(n); arm = new Float32Array(n); prob = new Float32Array(n); mask = new Float32Array(n);
      tmp1 = new Float32Array(n); tmp2 = new Float32Array(n); tmp3 = new Float32Array(n); tmp4 = new Float32Array(n);
      label = new Int32Array(n); stack = new Int32Array(n);
      empty = null; had = false; reset();
    }
    function reset() { learnt = false; last = null; mix = 0; goodArea = 0; if (mask) mask.fill(0); fg.fill(0); bgd.fill(0); }

    function grab(video, turned) {
      cx.setTransform(1, 0, 0, 1, 0, 0);
      if (turned) cx.setTransform(1, 0, 0, -1, 0, h); else cx.setTransform(-1, 0, 0, 1, w, 0);
      cx.drawImage(video, 0, 0, w, h);
      var d = cx.getImageData(0, 0, w, h).data;
      for (var i = 0, p = 0; i < n; i++, p += 4) {
        var r = d[p], g = d[p + 1], b = d[p + 2];
        var y = 0.299 * r + 0.587 * g + 0.114 * b, u = (b - y) * 0.564, v = (r - y) * 0.713;
        L[i] = y; U[i] = u; V[i] = v;
        var yi = (y * YB / 256) | 0, ui = clamp((u + 64) >> 2, 0, 31), vi = clamp((v + 64) >> 2, 0, 31);
        bin[i] = (yi * CB + ui) * CB + vi;
      }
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

    function blurBins(a) { // neighbouring colours count too
      var steps = [1, CB, CB * CB];
      for (var s = 0; s < 3; s++) {
        var st = steps[s], src = s === 0 ? a : s === 1 ? two : one, dst = s === 1 ? one : two;
        for (var i = 0; i < NB; i++) dst[i] = src[i] * 0.5 + (i >= st ? src[i - st] : 0) * 0.25 + (i + st < NB ? src[i + st] : 0) * 0.25;
      }
      return two;
    }
    function norm(a, keep) { var t = 0, i; for (i = 0; i < NB; i++) t += a[i]; if (t > 0) { t = keep / t; for (i = 0; i < NB; i++) a[i] *= t; } }

    function learn(s) {
      // Slowly forget, so a change of light is followed.
      var i, old = learnt ? 0.85 : 0, nf = 0, nb = 0;
      norm(fg, old); norm(bgd, old);
      var fa = learn.a || (learn.a = new Float32Array(NB)), ba = learn.b || (learn.b = new Float32Array(NB));
      fa.fill(0); ba.fill(0);
      var core = Math.max(1, s * 0.03), near = s * 0.36, far = s * 1.3, lum = 0;
      for (i = 0; i < n; i++) {
        var d = dist[i];
        if (d <= core) { fa[bin[i]]++; nf++; lum += L[i]; }
        else if (d > near && !(arm[i] > 0.05 && arm[i] < 9) && mask[i] < 0.3) { var wt = d < far ? 1 : 0.25; ba[bin[i]] += wt; nb += wt; }
      }
      if (nf < 30) return;
      dark = lum / nf < 45;
      var add = learnt ? 0.15 : 1;
      for (i = 0; i < NB; i++) { fg[i] += fa[i] / nf * add; if (nb) bgd[i] += ba[i] / nb * add; }
      learnt = true;
      score();
    }
    function score() {
      var i, eps = 2e-5, both = 0, f = score.f || (score.f = new Float32Array(NB));
      f.set(blurBins(fg)); var b = blurBins(bgd);
      for (i = 0; i < NB; i++) {
        llr[i] = clamp(Math.log((f[i] + eps) / (b[i] + eps)), -4, 4);
        both += Math.min(f[i], b[i]);
      }
      mix = mix * 0.8 + both * 0.2;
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

    function take(video, turned) {
      fit(video.videoWidth || video.width, video.videoHeight || video.height);
      grab(video, turned); had = true;
    }
    function look(video, turned, hands, now) {
      var i;
      if (video) take(video, turned); // (or take() was called when the hand finder got the picture)
      if (!had) return null;
      box.t = box.t && box.t.length === n ? box.t : new Float32Array(n); box.s = box.s && box.s.length === w ? box.s : new Float32Array(w);
      var list = hands.map(function (o) { return o.pts.map(function (p) { return { x: p.x * w, y: p.y * h }; }); });
      var s = 0;
      list.forEach(function (P) { s = Math.max(s, Math.hypot(P[0].x - P[9].x, P[0].y - P[9].y), Math.hypot(P[5].x - P[17].x, P[5].y - P[17].y) * 1.25); });
      if (last && s) s = last.s + (s - last.s) * 0.4;
      var lost = last && list.length < last.count, fresh = last && now - last.t < KEEP_MS;
      if (list.length && !(lost && fresh)) last = { t: now, count: list.length, s: s };
      var useOld = lost && fresh;
      if (list.length) { paintHands(list, s); if (useOld) last.s = s; }
      else { dist.fill(1e6); if (!useOld) arm.fill(99); s = last ? last.s : 0; }
      var wall = !!empty, active = list.length > 0 || useOld;
      if (!active && !wall) {
        last = null;
        var left = 0; for (i = 0; i < n; i++) { mask[i] *= 0.6; left += mask[i]; }
        return result(s, left, false);
      }
      if (list.length) learn(s);
      if (useOld) { for (i = 0; i < n; i++) pdist[i] = mask[i] > 0.5 ? 0 : 1e6; spread(pdist); }
      s = s || h * 0.25;

      // The light may have changed since the empty wall was seen (cameras adjust themselves).
      var gain = 1, cutAt = 17;
      function diff(j) {
        var dl = L[j] - empty.L[j] * gain, du = U[j] - empty.U[j] * gain, dv = V[j] - empty.V[j] * gain;
        return Math.sqrt(dl * dl * 0.25 + (du * du + dv * dv) * 4);
      }
      if (wall) {
        var rs = [];
        for (i = 0; i < n; i += 37) if (empty.L[i] > 12 && mask[i] < 0.2) rs.push(L[i] / empty.L[i]);
        rs.sort(function (a, b) { return a - b; }); if (rs.length > 40) gain = clamp(rs[rs.length >> 1], 0.5, 2);
        // How different is "different"? A few times the flicker of the empty parts (less in a dim room).
        var ds = [];
        for (i = 0; i < n; i += 37) if (mask[i] < 0.2 && dist[i] > s * 0.4) ds.push(diff(i));
        ds.sort(function (a, b) { return a - b; }); if (ds.length > 40) cutAt = clamp(ds[ds.length >> 1] * 3, 7, 17);
      }
      // When hands and wall look alike, trust the hand finder's shape more than the colours.
      var edge = 0.09 - 0.075 * clamp(mix * 2.5 - 0.1, 0, 1);
      for (i = 0; i < n; i++) {
        var z = 0;
        if (wall) {
          z = clamp((diff(i) - cutAt) * 5 / cutAt, -4, 4);
          if (learnt && list.length) {
            var q = dist[i] / s;
            if (q < 1.5) z += llr[bin[i]] * 0.35;
            z += q < 0.03 ? 4 : q < edge ? 1.5 : 0;
          }
        } else {
          var a = dist[i] / s, pr = a < 0.03 ? 4 : a < edge ? 1.5 : a < edge + 0.1 ? 1.5 - (a - edge) * 15 : -(a - edge - 0.1) * 28;
          if (arm[i] < 9) pr = Math.max(pr, 0.6 - arm[i] * 0.5);
          if (useOld) { var o = pdist[i] / s, po = o < 0.01 ? 1.6 : 0.6 - o * 22; if (po > pr) pr = po; }
          if (pr > -8) z = llr[bin[i]] * 1.15 + pr; else z = -9;
        }
        prob[i] = 1 / (1 + Math.exp(-z));
      }
      snapToEdges(clamp(Math.round(s * 0.05), 2, 6));
      var area = tidy(s, wall, list.length > 0);
      if (list.length && !useOld) goodArea = goodArea ? goodArea * 0.8 + area * 0.2 : area;
      else if (!wall && area > goodArea * 1.6) { last = null; area = 0; prob.fill(0); } // it has run away: let go
      // Steady over time, but quick where the picture really changed.
      for (i = 0; i < n; i++) { var t = prob[i], e = t - mask[i]; mask[i] += e * (e > 0.5 || e < -0.5 ? 0.75 : 0.45); }
      return result(s, area, area > s * s * 0.4);
    }

    // Move the edge of the mask onto the edge in the picture (a "guided filter").
    function snapToEdges(r) {
      var i, eps = 60;
      box(L, tmp1, r); box(prob, tmp2, r);
      for (i = 0; i < n; i++) { tmp3[i] = L[i] * prob[i]; tmp4[i] = L[i] * L[i]; }
      box(tmp3, tmp3, r); box(tmp4, tmp4, r);
      for (i = 0; i < n; i++) { var a = (tmp3[i] - tmp1[i] * tmp2[i]) / (tmp4[i] - tmp1[i] * tmp1[i] + eps); tmp3[i] = a; tmp4[i] = tmp2[i] - a * tmp1[i]; }
      box(tmp3, tmp3, r); box(tmp4, tmp4, r);
      for (i = 0; i < n; i++) prob[i] = smooth(0.25, 0.75, tmp3[i] * L[i] + tmp4[i]);
    }

    // Keep only what belongs to the hands, and fill pinholes.
    function tidy(s, wall, seeded) {
      var i, id = 0, total = 0, sizes = [0], touch = [0], x;
      label.fill(0);
      function flood(start, on) {
        id++; var top = 0, c = 0, t = 0; stack[top++] = start; label[start] = id;
        while (top) {
          var p = stack[--top]; c++; x = p % w;
          if (on && (seeded ? dist[p] < 1.5 : mask[p] > 0.5)) t++;
          if (x && !label[p - 1] && (prob[p - 1] > 0.5) === on) { label[p - 1] = id; stack[top++] = p - 1; }
          if (x < w - 1 && !label[p + 1] && (prob[p + 1] > 0.5) === on) { label[p + 1] = id; stack[top++] = p + 1; }
          if (p >= w && !label[p - w] && (prob[p - w] > 0.5) === on) { label[p - w] = id; stack[top++] = p - w; }
          if (p < n - w && !label[p + w] && (prob[p + w] > 0.5) === on) { label[p + w] = id; stack[top++] = p + w; }
        }
        sizes[id] = c; touch[id] = t;
      }
      var kinds = [0];
      for (i = 0; i < n; i++) if (!label[i]) { var on = prob[i] > 0.5; flood(i, on); kinds[id] = on ? 1 : 0; }
      var hole = s * s * 0.012, big = wall ? n * 0.004 : s * s * 0.02;
      for (i = 0; i < n; i++) {
        var k = label[i];
        if (kinds[k]) { if (sizes[k] < big || (!wall && !touch[k])) prob[i] = 0; else total++; }
        else if (sizes[k] < hole) { prob[i] = 1; total++; }
        // A soft edge that belongs to a piece thrown away goes too.
        else if (prob[i] > 0.02) {
          x = i % w;
          var keep = (x && good(label[i - 1])) || (x < w - 1 && good(label[i + 1])) || (i >= w && good(label[i - w])) || (i < n - w && good(label[i + w]));
          if (!keep) prob[i] = Math.min(prob[i], 0.2);
        }
      }
      function good(k) { return kinds[k] && sizes[k] >= big && (wall || touch[k]); }
      return total;
    }

    var out = {};
    function result(s, area, found) {
      out.w = w; out.h = h; out.mask = mask; out.arm = arm; out.size = s; out.area = area; out.found = found;
      out.mix = learnt ? mix : 0; out.dark = learnt && dark; out.holding = !!last; out.wall = !!empty; out.picture = cv;
      return out;
    }
    return {
      take: take, look: look, reset: reset,
      setEmpty: function () { if (!had) return false; empty = { L: L.slice(), U: U.slice(), V: V.slice() }; reset(); return true; },
      clearEmpty: function () { empty = null; reset(); },
      hasEmpty: function () { return !!empty; }
    };
  }
  window.Cutout = { create: create };
})();
