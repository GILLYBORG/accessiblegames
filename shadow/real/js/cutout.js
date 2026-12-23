/* Cutout: the real outline of the hands, cut out of the camera picture.

   The hand finder only says roughly where the hands are (21 points each). This looks at the picture
   itself: it learns the colour of these hands (any skin tone, or gloves) from the middle of the
   palms and fingers, learns the colours around them, and decides for every dot of the picture whether
   it is hand. So overlapping fingers, side-on hands and gaps between fingers come out as they really are.
   It keeps going for a few seconds when the hand finder loses a hand (hands often hide each other).

   Two more clues make it cope with a busy room by itself:
   - It remembers what each part of the picture looked like while no hand was there. The same as before = not hand.
   - A skin finder (js/skin.js) can say where skin that is not a face is; setSkin() takes its answer.

   Second way: if it has been shown the empty wall (setEmpty), whatever is different from that is shadow.

   All in memory, in this page. Nothing is kept or sent.

   var cut = Cutout.create();
   cut.take(video, turned)  copies the picture, just before the hand finder looks at it
   cut.look(null, turned, hands, now) (or give the video here instead of take) -> { w, h, mask, arm, size, area, found, mix, dark }
     hands: from TuneHands (pts 0..1, mirrored). mask: 0..1 for each dot. arm: how far down the arm
     (0 = hand; in palm lengths). size: palm length in dots. mix: 0..1 how alike hand and wall colours are.
   cut.drawn(hands, now) -> the same kind of answer, but a hand drawn around the 21 points (needs no clear picture)
   cut.skinBox(hands) -> { x, y, s } the square (in dots of cut.picture()) to give the skin finder, or null
   cut.setSkin(probs, side, box, hands)  its answer, 0..1 for side x side dots of that square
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
    var bL, bU, bV, bN, bT, cL, cU, cV, cOk, cAt = 0, skin = null, skinMap;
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
      bL = new Float32Array(n); bU = new Float32Array(n); bV = new Float32Array(n); bN = new Float32Array(n); bT = new Float64Array(n);
      cL = new Float32Array(n); cU = new Float32Array(n); cV = new Float32Array(n); cOk = new Uint8Array(n); skinMap = new Float32Array(n);
      empty = null; had = false; reset();
    }
    function reset() { learnt = false; last = null; mix = 0; skin = null; kept = []; if (bT) { bT.fill(0); cOk.fill(0); } goodArea = 0; if (mask) mask.fill(0); fg.fill(0); bgd.fill(0); }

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

    /* What was behind: every half second, the parts with no hand in them are remembered. A part is only
       believed after it has been empty for two looks in a row, so a hand the finder has not noticed yet
       is not taken for the room. */
    function remember(now, s, active) {
      if (now - cAt < 450) return;
      cAt = now;
      for (var i = 0; i < n; i++) {
        var free = !active || (dist[i] > s * 0.55 && mask[i] < 0.1 && arm[i] > 9);
        if (!free) { cOk[i] = 0; continue; }
        if (cOk[i]) {
          var d = (Math.abs(L[i] - cL[i]) + Math.abs(U[i] - cU[i]) + Math.abs(V[i] - cV[i]));
          if (bT[i]) { bL[i] += (cL[i] - bL[i]) * 0.5; bU[i] += (cU[i] - bU[i]) * 0.5; bV[i] += (cV[i] - bV[i]) * 0.5; bN[i] += (d - bN[i]) * 0.3; }
          else { bL[i] = cL[i]; bU[i] = cU[i]; bV[i] = cV[i]; bN[i] = d; }
          bT[i] = now;
        }
        cL[i] = L[i]; cU[i] = U[i]; cV[i] = V[i]; cOk[i] = 1;
      }
    }

    function centre(hands) {
      var x = 0, y = 0, k = 0;
      hands.forEach(function (o) { [0, 5, 9, 17].forEach(function (j) { x += o.pts[j].x * w; y += o.pts[j].y * h; k++; }); });
      return k ? { x: x / k, y: y / k, count: hands.length, P: hands.map(function (o) { return o.pts; }) } : null;
    }
    function skinBox(hands) {
      if (!hands.length || !had) return null;
      var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      hands.forEach(function (o) { o.pts.forEach(function (p) { x0 = Math.min(x0, p.x * w); x1 = Math.max(x1, p.x * w); y0 = Math.min(y0, p.y * h); y1 = Math.max(y1, p.y * h); }); });
      // Hands hiding each other: keep the box that held both.
      if (skin && last && hands.length < last.count) { x0 = Math.min(x0, skin.b[0]); x1 = Math.max(x1, skin.b[1]); y0 = Math.min(y0, skin.b[2]); y1 = Math.max(y1, skin.b[3]); }
      if (hands.length === 1) { // the other hand may be hooked onto this one, unseen: look wider around it
        var P = hands[0].pts, z = Math.hypot((P[0].x - P[9].x) * w, (P[0].y - P[9].y) * h) * 1.8, tx = P[4].x * w, ty = P[4].y * h;
        x0 = Math.min(x0, tx - z); x1 = Math.max(x1, tx + z); y0 = Math.min(y0, ty - z * 0.6); y1 = Math.max(y1, ty + z * 0.6);
      }
      var side = Math.max(x1 - x0, y1 - y0) * 1.3;
      return { x: (x0 + x1 - side) / 2, y: (y0 + y1 - side) / 2, s: side, b: [x0, x1, y0, y1] };
    }
    function setSkin(p, side, b, hands) {
      skinMap.fill(-1);
      var k = side / b.s, x0 = Math.max(0, Math.ceil(b.x)), x1 = Math.min(w - 1, Math.floor(b.x + b.s) - 1), y0 = Math.max(0, Math.ceil(b.y)), y1 = Math.min(h - 1, Math.floor(b.y + b.s) - 1);
      for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
        var fx = clamp((x + 0.5 - b.x) * k - 0.5, 0, side - 1.001), fy = clamp((y + 0.5 - b.y) * k - 0.5, 0, side - 1.001), ix = fx | 0, iy = fy | 0, tx = fx - ix, ty = fy - iy, j = iy * side + ix;
        skinMap[y * w + x] = (p[j] * (1 - tx) + p[j + 1] * tx) * (1 - ty) + (p[j + side] * (1 - tx) + p[j + side + 1] * tx) * ty;
      }
      skin = { c: centre(hands), b: b.b };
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
      if (!wall) remember(now, s || h * 0.25, active);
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
      // The skin finder's last answer, moved along with the hands (and trusted less the further they went).
      var sw = 0, ox = 0, oy = 0;
      if (skin) {
        // Same number of hands: how far has any part of them gone, besides moving all together?
        var c = centre(hands), gone = 0;
        if (c && skin.c && c.count === skin.c.count) {
          ox = Math.round(c.x - skin.c.x); oy = Math.round(c.y - skin.c.y);
          c.P.forEach(function (P) {
            var least = 1e9;
            skin.c.P.forEach(function (Q) { var m = 0; [0, 4, 8, 12, 20].forEach(function (j) { m = Math.max(m, Math.hypot((P[j].x - Q[j].x) * w - ox, (P[j].y - Q[j].y) * h - oy)); }); least = Math.min(least, m); });
            gone = Math.max(gone, least);
          });
          gone += Math.hypot(ox, oy) * 0.25;
        }
        // Does it see skin in the middle of the hands at all? (In a dim room, or with gloves, it may not.)
        var yes = 0, cnt = 0;
        for (i = 0; i < n; i += 3) if (dist[i] < 1) {
          var px = i % w - ox, py = ((i / w) | 0) - oy; if (px < 0 || py < 0 || px >= w || py >= h) continue;
          var v0 = skinMap[py * w + px]; if (v0 >= 0) { yes += v0; cnt++; }
        }
        sw = clamp(1.4 - gone / s / 0.12, 0, 1) * (cnt ? smooth(0.5, 0.85, yes / cnt) : 0);
      }
      var cw = 1.15 - 0.55 * sw;
      // Only one hand found: skin joined on to it, near its thumb, is probably the other one.
      var thumb = hands.length === 1 && sw > 0.3 ? { x: hands[0].pts[4].x * w, y: hands[0].pts[4].y * h } : null;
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
          var sp = -1;
          if (sw && (pr > -8 || thumb)) { var sX = i % w - ox, sY = ((i / w) | 0) - oy; if (sX >= 0 && sY >= 0 && sX < w && sY < h) sp = skinMap[sY * w + sX]; }
          if (thumb && pr < 0.8 && sp > 0.55) {
            var td = Math.hypot(i % w - thumb.x, ((i / w) | 0) - thumb.y) / s;
            if (td < 2.7) pr = Math.max(pr, 0.8 - Math.max(0, td - 2.3) * 10);
          }
          if (pr > -8) {
            z = llr[bin[i]] * cw + pr;
            if (bT[i]) {
              var bd = Math.abs(L[i] - bL[i]) * 0.5 + (Math.abs(U[i] - bU[i]) + Math.abs(V[i] - bV[i])) * 1.6, old = (now - bT[i]) / 1000;
              z += clamp((bd / (9 + bN[i] * 1.5) - 1) * 2, -2.4, 1.5) * (old < 3 ? 1 : old > 15 ? 0.3 : 1 - (old - 3) * 0.0583);
            }
            if (sw) {
              // Sure about edges and fingers, sometimes unsure in the middle of a palm: there a "no" counts for less.
              if (sp >= 0) z += sw * (sp > 0.5 ? (sp - 0.5) * 7 : (sp - 0.5) * (a < 0.03 || arm[i] < 9 ? 2 : 9));
            }
          } else z = -9;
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

    /* ---- The other way: a hand drawn around the 21 points ----
       Real hand proportions: every finger tapers from knuckle to tip, the thumb is thick at its base, the palm has
       a rounded heel. Painted once, then softened and firmed up again, which rounds the webs between the fingers. */
    var kept = [], drawnAt = 0;
    function drawn(hands, now, size) {
      if (size) fit(size.w, size.h);
      if (!n) return null;
      had = true;
      var dt = Math.min(0.3, (now - drawnAt) / 1000); drawnAt = now;
      var list = hands.map(function (o) { return o.pts.map(function (p) { return { x: p.x * w, y: p.y * h }; }); });
      function len(P) { return Math.max(Math.hypot(P[0].x - P[9].x, P[0].y - P[9].y), Math.hypot(P[5].x - P[17].x, P[5].y - P[17].y) * 1.25) || 1; }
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
      // A hand hidden behind the other one stays for a moment, moving with it.
      free.forEach(function (o) {
        if (now - o.t > (next.length ? 4000 : 500)) return;
        var m = next[0]; if (m) o.P = o.P.map(function (q) { return { x: q.x + m.dx, y: q.y + m.dy }; });
        next.push(o);
      });
      kept = next.slice(0, 2);
      if (!kept.length) { mask.fill(0); arm.fill(99); last = null; return result(0, 0, false); }
      var s = 0; kept.forEach(function (o) { s = Math.max(s, o.s); });
      last = { t: now, count: kept.length, s: s };
      paintHands(kept.map(function (o) { return o.P; }), s);
      sx.clearRect(0, 0, w, h);
      kept.forEach(function (o) { handShape(o.P, o.s); });
      var d = sx.getImageData(0, 0, w, h).data, i, area = 0, r = Math.max(1, Math.round(s * 0.03));
      box.t = box.t && box.t.length === n ? box.t : new Float32Array(n); box.s = box.s && box.s.length === w ? box.s : new Float32Array(w);
      for (i = 0; i < n; i++) tmp1[i] = d[i * 4 + 3] / 255;
      box(tmp1, tmp2, r); box(tmp2, tmp1, r);
      for (i = 0; i < n; i++) { mask[i] = smooth(0.22, 0.72, tmp1[i]); if (mask[i] > 0.5) area++; }
      return result(s, area, true);
    }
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
      // The arm, a little wider further down.
      var far = { x: P[0].x + ax * s * 1.6, y: P[0].y + ay * s * 1.6 };
      sx.beginPath(); sx.moveTo(W1.x, W1.y); sx.lineTo(far.x - nx * wr * 1.25, far.y - ny * wr * 1.25); sx.lineTo(far.x + nx * wr * 1.25, far.y + ny * wr * 1.25); sx.lineTo(W2.x, W2.y); sx.closePath(); sx.fill(); sx.stroke();
    }

    var out = {};
    function result(s, area, found) {
      out.w = w; out.h = h; out.mask = mask; out.arm = arm; out.size = s; out.area = area; out.found = found;
      out.mix = learnt ? mix : 0; out.dark = learnt && dark; out.holding = !!last; out.wall = !!empty; out.picture = cv;
      return out;
    }
    return {
      take: take, look: look, drawn: drawn, skinBox: skinBox, setSkin: setSkin, picture: function () { return cv; }, reset: reset,
      setEmpty: function () { if (!had) return false; empty = { L: L.slice(), U: U.slice(), V: V.slice() }; reset(); return true; },
      clearEmpty: function () { empty = null; reset(); },
      hasEmpty: function () { return !!empty; }
    };
  }
  window.Cutout = { create: create };
})();
