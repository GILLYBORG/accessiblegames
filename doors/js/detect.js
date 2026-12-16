/* Holiday Doors: finds the decorations on a door photo, with no tapping.

   How: the photo is shrunk to about 320 px. The colours in the middle of the
   photo are grouped (k-means, in Lab colour) and the biggest group or two is
   taken to be the door's paper. Anything clearly a different colour is a
   decoration candidate. Candidates are tidied (close small gaps, fill holes),
   split into separate pieces, and kept only if they are a sensible size and
   do not touch the edge of the photo (walls, floor and door frame usually do).

   If nothing good is found (a busy patterned door, a dark photo), the door
   still gets sparkles and shimmer in the show.

   Nothing here leaves the device and nothing is saved. */
(function () {
  "use strict";

  var WORK = 320;          // long side of the analysis picture
  var MAX_PIECES = 10;     // most decorations animated on one door

  var LIN = new Float32Array(256);
  for (var i = 0; i < 256; i++) {
    var c = i / 255;
    LIN[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }
  function fl(t) { return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; }

  function makeCanvas(w, h) {
    var c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
    return c;
  }

  // 3x3 box blur of an RGBA buffer, so paper grain and photo noise do not count as decorations.
  function blurRGB(src, w, h) {
    var out = new Uint8ClampedArray(src.length);
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var r = 0, g = 0, b = 0, n = 0;
        for (var dy = -1; dy <= 1; dy++) {
          var yy = y + dy; if (yy < 0 || yy >= h) continue;
          for (var dx = -1; dx <= 1; dx++) {
            var xx = x + dx; if (xx < 0 || xx >= w) continue;
            var k = (yy * w + xx) * 4;
            r += src[k]; g += src[k + 1]; b += src[k + 2]; n++;
          }
        }
        var o = (y * w + x) * 4;
        out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
      }
    }
    return out;
  }

  function toLab(px, n) {
    var L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n);
    for (var i = 0; i < n; i++) {
      var r = LIN[px[i * 4]], g = LIN[px[i * 4 + 1]], b = LIN[px[i * 4 + 2]];
      var fx = fl((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
      var fy = fl(0.2126 * r + 0.7152 * g + 0.0722 * b);
      var fz = fl((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
      L[i] = 116 * fy - 16; A[i] = 500 * (fx - fy); B[i] = 200 * (fy - fz);
    }
    return { L: L, A: A, B: B };
  }

  // Colour distance that cares less about brightness, so shadows and uneven light on the door matter less.
  function dist(lab, i, c) {
    var dL = (lab.L[i] - c[0]) * 0.5, da = lab.A[i] - c[1], db = lab.B[i] - c[2];
    return Math.sqrt(dL * dL + da * da + db * db);
  }

  function kmeans(lab, idx, k, iters) {
    var centers = [];
    var first = idx[idx.length >> 1];
    centers.push([lab.L[first], lab.A[first], lab.B[first]]);
    var step = Math.max(1, Math.floor(idx.length / 3000));
    while (centers.length < k) { // farthest-point start: plain and repeatable
      var best = -1, bestD = -1;
      for (var s = 0; s < idx.length; s += step) {
        var m = 1e9;
        for (var c = 0; c < centers.length; c++) m = Math.min(m, dist(lab, idx[s], centers[c]));
        if (m > bestD) { bestD = m; best = idx[s]; }
      }
      centers.push([lab.L[best], lab.A[best], lab.B[best]]);
    }
    var assign = new Int32Array(idx.length), counts;
    for (var it = 0; it < iters; it++) {
      var sums = centers.map(function () { return [0, 0, 0]; });
      counts = centers.map(function () { return 0; });
      for (var j = 0; j < idx.length; j++) {
        var bi = 0, bd = 1e9;
        for (var q = 0; q < k; q++) { var d = dist(lab, idx[j], centers[q]); if (d < bd) { bd = d; bi = q; } }
        assign[j] = bi; counts[bi]++;
        sums[bi][0] += lab.L[idx[j]]; sums[bi][1] += lab.A[idx[j]]; sums[bi][2] += lab.B[idx[j]];
      }
      for (q = 0; q < k; q++) if (counts[q]) centers[q] = [sums[q][0] / counts[q], sums[q][1] / counts[q], sums[q][2] / counts[q]];
    }
    return { centers: centers, counts: counts, assign: assign };
  }

  // Square dilation of a 0/1 mask, done in two passes.
  function dilate(m, w, h, r) {
    var tmp = new Uint8Array(m.length), out = new Uint8Array(m.length), x, y, d;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      var v = 0;
      for (d = -r; d <= r && !v; d++) { var xx = x + d; if (xx >= 0 && xx < w && m[y * w + xx]) v = 1; }
      tmp[y * w + x] = v;
    }
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      var u = 0;
      for (d = -r; d <= r && !u; d++) { var yy = y + d; if (yy >= 0 && yy < h && tmp[yy * w + x]) u = 1; }
      out[y * w + x] = u;
    }
    return out;
  }
  function invert(m) { var o = new Uint8Array(m.length); for (var i = 0; i < m.length; i++) o[i] = m[i] ? 0 : 1; return o; }
  function erode(m, w, h, r) { return invert(dilate(invert(m), w, h, r)); }

  // Split a mask into separate pieces (8-connected).
  function label(m, w, h) {
    var lab = new Int32Array(m.length), stack = new Int32Array(m.length), comps = [];
    for (var s = 0; s < m.length; s++) {
      if (!m[s] || lab[s]) continue;
      var id = comps.length + 1, sp = 0, area = 0, x0 = w, y0 = h, x1 = 0, y1 = 0, sx = 0, sy = 0;
      stack[sp++] = s; lab[s] = id;
      while (sp) {
        var p = stack[--sp], px = p % w, py = (p / w) | 0;
        area++; sx += px; sy += py;
        if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py;
        for (var dy = -1; dy <= 1; dy++) {
          var ny = py + dy; if (ny < 0 || ny >= h) continue;
          for (var dx = -1; dx <= 1; dx++) {
            var nx = px + dx; if (nx < 0 || nx >= w) continue;
            var q = ny * w + nx;
            if (m[q] && !lab[q]) { lab[q] = id; stack[sp++] = q; }
          }
        }
      }
      comps.push({ id: id, area: area, x0: x0, y0: y0, x1: x1, y1: y1, cx: sx / area, cy: sy / area });
    }
    return { lab: lab, comps: comps };
  }

  // The piece's own mask in its box, with any holes inside it filled
  // (a snowman's white belly on white paper is still part of the snowman).
  function pieceMask(labels, w, comp) {
    var bw = comp.x1 - comp.x0 + 1, bh = comp.y1 - comp.y0 + 1, n = bw * bh;
    var m = new Uint8Array(n), seen = new Uint8Array(n), stack = new Int32Array(n), sp = 0, x, y;
    for (y = 0; y < bh; y++) for (x = 0; x < bw; x++) m[y * bw + x] = labels[(y + comp.y0) * w + x + comp.x0] === comp.id ? 1 : 0;
    function push(i) { if (!m[i] && !seen[i]) { seen[i] = 1; stack[sp++] = i; } }
    for (x = 0; x < bw; x++) { push(x); push((bh - 1) * bw + x); }
    for (y = 0; y < bh; y++) { push(y * bw); push(y * bw + bw - 1); }
    while (sp) {
      var p = stack[--sp], px = p % bw, py = (p / bw) | 0;
      if (px > 0) push(p - 1); if (px < bw - 1) push(p + 1);
      if (py > 0) push(p - bw); if (py < bh - 1) push(p + bw);
    }
    var area = 0;
    for (var i = 0; i < n; i++) { if (!m[i] && !seen[i]) m[i] = 1; area += m[i]; }
    return { m: m, w: bw, h: bh, area: area };
  }

  function chooseKind(p, W, H) {
    var aspect = p.h / p.w, fill = p.area / (p.w * p.h), rel = p.area / (W * H);
    if (aspect > 1.7) return "sway";
    if (rel < 0.006) return "twinkle";
    if (fill > 0.6 && aspect > 0.75 && aspect < 1.35) return ["bounce", "pulse"][p.seed % 2];
    return ["wiggle", "float", "bounce", "sway", "twinkle"][p.seed % 5];
  }

  /* analyse(photoCanvas) -> { w, h, scale, pieces: [...], fgShare, small }
     Fast (a few tens of ms): run once per photo when it is added. */
  function analyse(photo) {
    var s = WORK / Math.max(photo.width, photo.height);
    var w = Math.max(8, Math.round(photo.width * s)), h = Math.max(8, Math.round(photo.height * s));
    var small = makeCanvas(w, h), sctx = small.getContext("2d", { willReadFrequently: true });
    sctx.imageSmoothingQuality = "high";
    sctx.drawImage(photo, 0, 0, w, h);
    var raw = sctx.getImageData(0, 0, w, h).data, n = w * h;
    var lab = toLab(blurRGB(raw, w, h), n);

    // Sample the middle of the photo, where the door is.
    var idx = [];
    for (var y = Math.floor(h * 0.15); y < h * 0.85; y++)
      for (var x = Math.floor(w * 0.2); x < w * 0.8; x++) idx.push(y * w + x);
    var km = kmeans(lab, idx, 5, 8);
    var order = km.counts.map(function (c, i) { return i; }).sort(function (a, b) { return km.counts[b] - km.counts[a]; });
    var bg = [order[0]];
    if (km.counts[order[1]] / idx.length > 0.2) bg.push(order[1]);
    var bgShare = bg.reduce(function (t, i) { return t + km.counts[i]; }, 0) / idx.length;

    // How far paper pixels stray from their own colour sets the threshold (textured paper gets more room).
    var ds = [];
    for (var j = 0; j < idx.length; j += 3) if (bg.indexOf(km.assign[j]) >= 0) ds.push(dist(lab, idx[j], km.centers[km.assign[j]]));
    ds.sort(function (a, b) { return a - b; });
    var d90 = ds.length ? ds[Math.floor(ds.length * 0.9)] : 10;
    var T = Math.min(40, Math.max(15, d90 * 1.7));

    var fg = new Uint8Array(n), fgCount = 0, centerFg = 0;
    for (var i = 0; i < n; i++) {
      var md = 1e9;
      for (var b = 0; b < bg.length; b++) md = Math.min(md, dist(lab, i, km.centers[bg[b]]));
      if (md > T) { fg[i] = 1; fgCount++; }
    }
    for (j = 0; j < idx.length; j++) centerFg += fg[idx[j]];
    var fgShare = centerFg / idx.length;

    var result = { w: w, h: h, scale: photo.width / w, pieces: [], fgShare: fgShare, bgShare: bgShare, small: small };
    // A busy or patterned door: no single paper colour. Sparkle only.
    if (bgShare < 0.3 || fgShare > 0.45) { result.reason = "busy"; return result; }

    var r = Math.max(1, Math.round(w / 160));
    var mask = erode(dilate(fg, w, h, 2 * r), w, h, 2 * r);   // close small gaps
    mask = dilate(erode(mask, w, h, r), w, h, r);             // drop specks
    var L = label(mask, w, h);
    var minA = n * 0.0018, maxA = n * 0.14, edge = 2;
    var kept = [];
    L.comps.forEach(function (c) {
      var bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1;
      if (c.area < minA || c.area > maxA) return;
      if (c.x0 < edge || c.y0 < edge || c.x1 >= w - edge || c.y1 >= h - edge) return; // walls, floor, frame
      if (bw > w * 0.7 || bh > h * 0.7) return;             // long trims and frames
      if (bw < 5 || bh < 5) return;
      if (c.area / (bw * bh) < 0.08) return;                // thin outlines
      kept.push(c);
    });
    kept.sort(function (a, b) { return b.area - a.area; });
    kept = kept.slice(0, MAX_PIECES);
    result.pieces = kept.map(function (c, k) {
      var pm = pieceMask(L.lab, w, c);
      var p = { x: c.x0, y: c.y0, w: pm.w, h: pm.h, area: pm.area, mask: pm.m, cx: c.cx, cy: c.cy, seed: (c.x0 * 7 + c.y0 * 13 + k) | 0 };
      p.kind = chooseKind(p, w, h);
      return p;
    });
    if (!result.pieces.length) result.reason = "none";
    return result;
  }

  /* prepare(photo, info) -> { plate, sprites }
     plate: the photo with the decorations painted out (filled from the paper around them),
     sprites: each decoration cut out at full size, with a soft shadow for when it lifts.
     Made just before a door's turn and dropped after, to save memory on iPads. */
  function prepare(photo, info) {
    var W = photo.width, H = photo.height, w = info.w, h = info.h, S = W / w;
    var plate = makeCanvas(W, H), pctx = plate.getContext("2d");
    pctx.drawImage(photo, 0, 0);
    if (!info.pieces.length) return { plate: plate, sprites: [] };

    // 1. Paint out the decorations on the small picture: grow the colour in from the edges.
    var sctx = info.small.getContext("2d", { willReadFrequently: true });
    var img = sctx.getImageData(0, 0, w, h), px = img.data, n = w * h;
    var hole = new Uint8Array(n);
    info.pieces.forEach(function (p) {
      for (var y = 0; y < p.h; y++) for (var x = 0; x < p.w; x++) if (p.mask[y * p.w + x]) hole[(y + p.y) * w + x + p.x] = 1;
    });
    hole = dilate(hole, w, h, 2);
    var R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n), known = new Uint8Array(n), i;
    for (i = 0; i < n; i++) { R[i] = px[i * 4]; G[i] = px[i * 4 + 1]; B[i] = px[i * 4 + 2]; known[i] = hole[i] ? 0 : 1; }
    for (var pass = 0; pass < 400; pass++) {
      var front = [];
      for (i = 0; i < n; i++) {
        if (known[i]) continue;
        var x0 = i % w, y0 = (i / w) | 0, r = 0, g = 0, b = 0, c = 0;
        for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
          var xx = x0 + dx, yy = y0 + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          var q = yy * w + xx; if (known[q]) { r += R[q]; g += G[q]; b += B[q]; c++; }
        }
        if (c) front.push(i, r / c, g / c, b / c);
      }
      if (!front.length) break;
      for (var f = 0; f < front.length; f += 4) { i = front[f]; R[i] = front[f + 1]; G[i] = front[f + 2]; B[i] = front[f + 3]; known[i] = 1; }
    }
    for (pass = 0; pass < 4; pass++) { // soften streaks
      var R2 = R.slice(), G2 = G.slice(), B2 = B.slice();
      for (i = 0; i < n; i++) {
        if (!hole[i]) continue;
        var xa = i % w, ya = (i / w) | 0, rr = 0, gg = 0, bb = 0, cc = 0;
        for (var ey = -2; ey <= 2; ey++) for (var ex = -2; ex <= 2; ex++) {
          var x2 = xa + ex, y2 = ya + ey; if (x2 < 0 || y2 < 0 || x2 >= w || y2 >= h) continue;
          var k = y2 * w + x2; rr += R2[k]; gg += G2[k]; bb += B2[k]; cc++;
        }
        R[i] = rr / cc; G[i] = gg / cc; B[i] = bb / cc;
      }
    }
    var fill = makeCanvas(w, h), fctx = fill.getContext("2d"), fimg = fctx.createImageData(w, h);
    for (i = 0; i < n; i++) {
      fimg.data[i * 4] = R[i]; fimg.data[i * 4 + 1] = G[i]; fimg.data[i * 4 + 2] = B[i]; fimg.data[i * 4 + 3] = hole[i] ? 255 : 0;
    }
    fctx.putImageData(fimg, 0, 0);
    pctx.imageSmoothingEnabled = true; pctx.imageSmoothingQuality = "high";
    pctx.drawImage(fill, 0, 0, W, H);

    // 2. Cut each decoration out of the full-size photo.
    var sprites = info.pieces.map(function (p) {
      var pad = 1, mw = p.w + pad * 2, mh = p.h + pad * 2;
      var mc = makeCanvas(mw, mh), mctx = mc.getContext("2d"), mi = mctx.createImageData(mw, mh);
      var grown = dilate(p.mask, p.w, p.h, 1);
      for (var y = 0; y < p.h; y++) for (var x = 0; x < p.w; x++) if (grown[y * p.w + x]) mi.data[((y + pad) * mw + x + pad) * 4 + 3] = 255;
      mctx.putImageData(mi, 0, 0);
      var sx = (p.x - pad) * S, sy = (p.y - pad) * S, sw = mw * S, sh = mh * S;
      var cut = makeCanvas(sw, sh), cctx = cut.getContext("2d");
      cctx.imageSmoothingEnabled = true; cctx.imageSmoothingQuality = "high";
      cctx.drawImage(mc, 0, 0, cut.width, cut.height);
      cctx.globalCompositeOperation = "source-in";
      cctx.drawImage(photo, -sx, -sy);
      // Shadow: drawn far off to one side so only its shadow lands on the canvas.
      var P = Math.round(Math.max(cut.width, cut.height) * 0.12) + 4;
      var sh2 = makeCanvas(cut.width + P * 2, cut.height + P * 2), shctx = sh2.getContext("2d");
      shctx.shadowColor = "rgba(0,0,0,1)"; shctx.shadowBlur = P * 0.5; shctx.shadowOffsetX = sh2.width + 50;
      shctx.drawImage(cut, P - sh2.width - 50, P);
      return { cut: cut, shadow: sh2, pad: P, x: sx, y: sy, w: cut.width, h: cut.height, kind: p.kind, seed: p.seed,
               area: p.area / (w * h) };
    });
    return { plate: plate, sprites: sprites };
  }

  // Small preview for the setup list: the photo with each found decoration outlined in yellow.
  function previewCanvas(info) {
    var w = info.w, h = info.h, c = makeCanvas(w, h), ctx = c.getContext("2d");
    ctx.drawImage(info.small, 0, 0);
    var img = ctx.getImageData(0, 0, w, h), d = img.data;
    info.pieces.forEach(function (p) {
      for (var y = 0; y < p.h; y++) for (var x = 0; x < p.w; x++) {
        var i = y * p.w + x; if (!p.mask[i]) continue;
        var edgePx = x === 0 || y === 0 || x === p.w - 1 || y === p.h - 1 || !p.mask[i - 1] || !p.mask[i + 1] || !p.mask[i - p.w] || !p.mask[i + p.w];
        if (!edgePx) continue;
        var k = ((y + p.y) * w + x + p.x) * 4; d[k] = 255; d[k + 1] = 216; d[k + 2] = 0;
      }
    });
    ctx.putImageData(img, 0, 0);
    return c;
  }

  window.DoorDetect = { analyse: analyse, prepare: prepare, previewCanvas: previewCanvas, makeCanvas: makeCanvas };
})();
