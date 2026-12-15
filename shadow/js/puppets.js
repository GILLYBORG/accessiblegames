/* Shadow Puppets: the hand shapes, how close a hand is to each one, and the animals that come to life.

   ShadowPuppets.list          the puppets, in the order of the buttons
   ShadowPuppets.ghost(id)     the guide hand(s) for a puppet: [[21 points], ...] in hand units
   ShadowPuppets.drawHand(ctx, pts, size, extra)  fills a hand shadow (21 points, size = palm length in px)
   ShadowPuppets.features(hand)                   finger measures of one seen hand
   ShadowPuppets.score(id, hands)                 0..1 how close the hands are to the puppet, and the weakest part
   ShadowPuppets.animal(id)    { draw(ctx, t), move(t) } the animal shadow that comes to life (1 unit ~ a palm)

   Everything is drawn in code (no pictures). Points: {x, y}, y goes down. */
(function () {
  "use strict";

  function clamp(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function rad(d) { return d * Math.PI / 180; }
  function dist(a, b) { var x = a.x - b.x, y = a.y - b.y; return Math.sqrt(x * x + y * y); }

  /* ---------- A hand, built from a few numbers ----------
     The hand as the light sees it: palm towards the wall, fingers up, thumb on the left.
     Palm length (wrist to the middle finger's knuckle) is 1. Each finger has a curl (0 straight,
     1 folded down onto the palm) and an angle (degrees, 0 = straight up, + = towards the little finger).
     The thumb has an angle (- = out to the side) or aims its tip at a point. */
  var KNUCKLE = { index: [-0.36, -0.93], middle: [-0.06, -1.0], ring: [0.22, -0.95], pinky: [0.46, -0.82] };
  var LENS = { index: [0.5, 0.3, 0.25], middle: [0.55, 0.34, 0.26], ring: [0.5, 0.32, 0.25], pinky: [0.4, 0.25, 0.22] };
  var FIRST = { index: 5, middle: 9, ring: 13, pinky: 17 };

  function buildHand(p) {
    var pts = new Array(21);
    pts[0] = { x: 0, y: 0 };
    ["index", "middle", "ring", "pinky"].forEach(function (f) {
      var o = p.fingers[f], k = KNUCKLE[f], L = LENS[f], a = rad(o.ang || 0), c = o.curl || 0;
      var ux = Math.sin(a), uy = -Math.cos(a), x = k[0], y = k[1], bend = [70, 100, 70], cum = 0;
      pts[FIRST[f]] = { x: x, y: y };
      for (var j = 0; j < 3; j++) {
        cum += bend[j] * c;
        // Bending towards the light: seen from the wall, the finger gets shorter, then folds back over the palm.
        var len = L[j] * Math.cos(rad(cum));
        x += ux * len; y += uy * len;
        pts[FIRST[f] + j + 1] = { x: x, y: y };
      }
    });
    var th = p.thumb || {}, b = { x: -0.3, y: -0.3 };
    pts[1] = b;
    if (th.aim) {
      var t = typeof th.aim === "string" ? pts[FIRST[th.aim] + 3] : { x: th.aim[0], y: th.aim[1] };
      if (th.off) t = { x: t.x + th.off[0], y: t.y + th.off[1] };
      var dx = t.x - b.x, dy = t.y - b.y, n = Math.sqrt(dx * dx + dy * dy) || 1, bow = th.bow == null ? 0.08 : th.bow;
      [0.42, 0.72, 1].forEach(function (f, i) {
        var w = i === 2 ? 0 : bow * Math.sin(Math.PI * f);
        pts[2 + i] = { x: b.x + dx * f - dy / n * w, y: b.y + dy * f + dx / n * w };
      });
    } else {
      var ta = rad(th.ang == null ? -60 : th.ang), tl = th.len || 1, tc = th.curl || 0, x2 = b.x, y2 = b.y, cum2 = 0;
      [0.4, 0.32, 0.27].forEach(function (l, i) {
        cum2 += 25 * tc;
        var ang = ta + rad(cum2);
        x2 += Math.sin(ang) * l * tl; y2 += -Math.cos(ang) * l * tl;
        pts[2 + i] = { x: x2, y: y2 };
      });
    }
    // Mirror, turn, move.
    var r = rad(p.rot || 0), cs = Math.cos(r), sn = Math.sin(r), m = p.mirror ? -1 : 1, ox = p.x || 0, oy = p.y || 0;
    return pts.map(function (q) {
      var x = q.x * m, y = q.y;
      return { x: ox + x * cs - y * sn, y: oy + x * sn + y * cs };
    });
  }

  var together = function (c) { return { index: { curl: c, ang: -3 }, middle: { curl: c, ang: 0 }, ring: { curl: c, ang: 3 }, pinky: { curl: c, ang: 7 } }; };

  /* ---------- The puppets ----------
     tip: said and shown to help make the shape. alive: said when it comes to life. */
  var LIST = [
    { id: "bunny", name: "Bunny", hands: 1,
      tip: "Two fingers up for ears. Fold the other fingers down and hold them with your thumb.",
      alive: "A bunny! Hop, hop, hop!",
      ghost: function () {
        return [buildHand({ fingers: { index: { curl: 0, ang: -13 }, middle: { curl: 0, ang: 9 }, ring: { curl: 1, ang: 6 }, pinky: { curl: 1, ang: 14 } },
          thumb: { aim: "ring", off: [-0.05, 0.02] } })];
      } },
    { id: "dog", name: "Dog", hands: 1,
      tip: "Turn your hand on its side. Fingers together for the nose, thumb up for an ear.",
      alive: "A dog! Woof woof! Off for a walk.",
      ghost: function () {
        var f = together(0.04); f.pinky = { curl: 0.15, ang: 34 };
        return [buildHand({ fingers: f, thumb: { ang: -38, len: 1.15 }, rot: 90 })];
      } },
    { id: "bird", name: "Bird", hands: 2,
      tip: "Two hands. Cross them at the wrists, hook your thumbs together for the head, and spread your fingers like wings.",
      alive: "A bird! Flap, flap, it flies away!",
      ghost: function () {
        var f = { index: { curl: 0, ang: -14 }, middle: { curl: 0, ang: -2 }, ring: { curl: 0, ang: 10 }, pinky: { curl: 0, ang: 22 } };
        return [
          buildHand({ fingers: f, thumb: { ang: -95, len: 1.1 }, mirror: true, rot: -100, x: 0.3, y: 0 }),
          buildHand({ fingers: f, thumb: { ang: -95, len: 1.1 }, rot: 100, x: -0.3, y: 0 })
        ];
      } },
    { id: "duck", name: "Duck", hands: 1,
      tip: "Turn your hand on its side. Keep your fingers together and touch your thumb under them, like a beak.",
      alive: "A duck! Quack quack! Waddle, waddle.",
      ghost: function () {
        var f = { index: { curl: 0.22, ang: 0 }, middle: { curl: 0.18, ang: 2 }, ring: { curl: 0.2, ang: 5 }, pinky: { curl: 0.24, ang: 8 } };
        return [buildHand({ fingers: f, thumb: { aim: "index", off: [-0.1, 0.02], bow: -0.3 }, mirror: true, rot: 90 })];
      } },
    { id: "deer", name: "Deer", hands: 1,
      tip: "Hand up, and spread all your fingers and your thumb wide, like antlers.",
      alive: "A deer! Leap, leap, into the forest!",
      ghost: function () {
        return [buildHand({ fingers: { index: { curl: 0, ang: -22 }, middle: { curl: 0, ang: -5 }, ring: { curl: 0, ang: 12 }, pinky: { curl: 0, ang: 30 } },
          thumb: { ang: -78, len: 1.1 } })];
      } },
    { id: "snake", name: "Snake", hands: 1,
      tip: "Point one finger. Fold the other fingers down.",
      alive: "A snake! Sssss! It slithers away.",
      ghost: function () {
        return [buildHand({ fingers: { index: { curl: 0, ang: 0 }, middle: { curl: 1, ang: 3 }, ring: { curl: 1, ang: 6 }, pinky: { curl: 1, ang: 10 } },
          thumb: { aim: "middle", off: [-0.02, 0.05] }, rot: 90 })];
      } },
    { id: "snail", name: "Snail", hands: 1,
      tip: "Put up your first finger and your little finger, like two horns. Fold the middle two down.",
      alive: "A snail! Slowly, slowly, off it goes.",
      ghost: function () {
        return [buildHand({ fingers: { index: { curl: 0, ang: -12 }, middle: { curl: 1, ang: 2 }, ring: { curl: 1, ang: 6 }, pinky: { curl: 0, ang: 22 } },
          thumb: { aim: "middle", off: [0.02, 0.05] } })];
      } },
    { id: "ball", name: "Ball", hands: 1,
      tip: "Make a fist: fold all your fingers in tight.",
      alive: "A ball! Bounce, bounce, bounce!",
      ghost: function () {
        return [buildHand({ fingers: { index: { curl: 1, ang: -4 }, middle: { curl: 1, ang: 0 }, ring: { curl: 1, ang: 4 }, pinky: { curl: 1, ang: 8 } },
          thumb: { aim: "index", off: [0.12, 0.12] } })];
      } },
    { id: "butterfly", name: "Butterfly", hands: 1, any: true,
      tip: "Show any hand to the camera. Any shape works!",
      alive: "A butterfly! Flutter, flutter, away it goes!",
      ghost: function () {
        return [buildHand({ fingers: { index: { curl: 0.1, ang: -12 }, middle: { curl: 0.08, ang: 0 }, ring: { curl: 0.1, ang: 9 }, pinky: { curl: 0.12, ang: 19 } },
          thumb: { ang: -48 } })];
      } }
  ];
  var BY = {};
  LIST.forEach(function (p) { BY[p.id] = p; });

  /* ---------- The hand's shadow ----------
     A smooth palm, tapered fingers that are rounder at the joints, a thumb joined by its web of skin,
     and a forearm reaching off the wall. extra (px) makes it fatter: used for the guide hand's outline. */
  // Finger widths (radius, in palm lengths) at the knuckle, the two joints and the tip.
  var BONES = [[1, 2, 0.27], [2, 3, 0.24], [3, 4, 0.21],
    [5, 6, 0.22], [6, 7, 0.2], [7, 8, 0.18], [9, 10, 0.23], [10, 11, 0.21], [11, 12, 0.19],
    [13, 14, 0.22], [14, 15, 0.2], [15, 16, 0.18], [17, 18, 0.2], [18, 19, 0.18], [19, 20, 0.16]];
  var RAD = { index: [0.12, 0.108, 0.096, 0.082], middle: [0.124, 0.112, 0.1, 0.085], ring: [0.118, 0.106, 0.094, 0.08], pinky: [0.104, 0.094, 0.084, 0.072] };
  var THUMB_RAD = [0.17, 0.142, 0.122, 0.096];
  function capsule(ctx, a, b, ra, rb) {
    var dx = b.x - a.x, dy = b.y - a.y, d = Math.sqrt(dx * dx + dy * dy);
    ctx.beginPath(); ctx.arc(a.x, a.y, ra, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(b.x, b.y, rb, 0, Math.PI * 2); ctx.fill();
    if (d < 1e-3) return;
    var nx = -dy / d, ny = dx / d;
    ctx.beginPath();
    ctx.moveTo(a.x + nx * ra, a.y + ny * ra); ctx.lineTo(b.x + nx * rb, b.y + ny * rb);
    ctx.lineTo(b.x - nx * rb, b.y - ny * rb); ctx.lineTo(a.x - nx * ra, a.y - ny * ra);
    ctx.closePath(); ctx.fill();
  }
  // A closed smooth curve through points (midpoint quadratic curves).
  function smooth(ctx, pts) {
    var n = pts.length;
    ctx.beginPath();
    ctx.moveTo((pts[n - 1].x + pts[0].x) / 2, (pts[n - 1].y + pts[0].y) / 2);
    for (var i = 0; i < n; i++) {
      var p = pts[i], q = pts[(i + 1) % n];
      ctx.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2);
    }
    ctx.closePath(); ctx.fill();
  }
  function add(p, v, k) { return { x: p.x + v.x * k, y: p.y + v.y * k }; }
  function unit(a, b) { var x = b.x - a.x, y = b.y - a.y, d = Math.sqrt(x * x + y * y) || 1; return { x: x / d, y: y / d }; }
  function drawHand(ctx, P, size, extra, noArm) {
    var e = extra || 0, L = size;
    // Across the wrist, pointing to the thumb's side.
    var up = unit(P[0], P[9]), n = { x: -up.y, y: up.x };
    if ((P[5].x - P[17].x) * n.x + (P[5].y - P[17].y) * n.y < 0) n = { x: -n.x, y: -n.y };
    var half = 0.4 * L + e;
    if (!noArm) {
      // Forearm: away from the fingers, leaning down (arms come up from below the wall).
      var ax = -up.x * 0.55, ay = -up.y * 0.55 + 0.85, an = Math.sqrt(ax * ax + ay * ay);
      ax /= an; ay /= an;
      var m = { x: -ay, y: ax }, len = L * 9, w1 = 0.52 * L + e, base = add(P[0], up, 0.08 * L);
      ctx.beginPath();
      ctx.moveTo(base.x + m.x * half, base.y + m.y * half);
      ctx.quadraticCurveTo(P[0].x + m.x * half * 0.92 + ax * L * 0.5, P[0].y + m.y * half * 0.92 + ay * L * 0.5, P[0].x + ax * len + m.x * w1, P[0].y + ay * len + m.y * w1);
      ctx.lineTo(P[0].x + ax * len - m.x * w1, P[0].y + ay * len - m.y * w1);
      ctx.quadraticCurveTo(P[0].x - m.x * half * 0.92 + ax * L * 0.5, P[0].y - m.y * half * 0.92 + ay * L * 0.5, base.x - m.x * half, base.y - m.y * half);
      ctx.closePath(); ctx.fill();
    }
    // Palm: wrist, the thumb's root, round the knuckles, down the little finger's side.
    var out5 = unit(P[9], P[5]), out17 = unit(P[13], P[17]), k = 0.06 * L + e;
    var palm = [
      add(P[0], n, half * 0.95),
      add(add(P[1], n, 0.1 * L + e), up, -0.05 * L),
      add(P[2], n, 0.06 * L + e),
      add(add(P[5], out5, 0.1 * L + e), up, 0.02 * L),
      add(P[5], up, k), add(P[9], up, k), add(P[13], up, k),
      add(add(P[17], out17, 0.1 * L + e), up, 0.02 * L),
      add({ x: (P[17].x + P[0].x) / 2, y: (P[17].y + P[0].y) / 2 }, n, -(0.38 * L + e)),
      add(P[0], n, -half * 0.95)
    ];
    smooth(ctx, palm);
    // The web of skin between the thumb and the first finger.
    ctx.beginPath();
    ctx.moveTo(P[2].x, P[2].y); ctx.lineTo(P[5].x, P[5].y);
    ctx.quadraticCurveTo((P[2].x + P[5].x) / 2 * 0.6 + P[0].x * 0.4, (P[2].y + P[5].y) / 2 * 0.6 + P[0].y * 0.4, P[1].x, P[1].y);
    ctx.closePath(); ctx.fill();
    // Fingers and thumb: thick rounded strokes, as in the first version (SG liked these better).
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    BONES.forEach(function (bn) {
      ctx.lineWidth = L * bn[2] + e * 2;
      ctx.beginPath(); ctx.moveTo(P[bn[0]].x, P[bn[0]].y); ctx.lineTo(P[bn[1]].x, P[bn[1]].y); ctx.stroke();
    });
  }

  /* ---------- How close is a hand? ---------- */
  function d3(a, b) { var x = a.x - b.x, y = a.y - b.y; return Math.sqrt(x * x + y * y); }
  // pts in pixels. reach: tip-to-wrist over middle-joint-to-wrist (about 1 bent, 1.35 straight).
  function features(h) {
    var P = h.px, size = dist(P[0], P[9]) || 1, f = {};
    ["index", "middle", "ring", "pinky"].forEach(function (n) {
      var r = h[n];
      if (typeof r !== "number") { var b = FIRST[n]; r = d3(P[b + 3], P[0]) / (d3(P[b + 1], P[0]) || 1e-6); }
      f[n] = r;
    });
    f.size = size;
    // Thumb out to the side: far from the first knuckle, and not touching the fingertips.
    var tAng = Math.abs(Math.atan2(P[4].y - P[2].y, P[4].x - P[2].x) - Math.atan2(P[8].y - P[5].y, P[8].x - P[5].x)) * 180 / Math.PI;
    if (tAng > 180) tAng = 360 - tAng;
    var spread = Math.max(clamp((dist(P[4], P[5]) / size - 0.45) / 0.35), clamp((tAng - 22) / 20) * clamp((dist(P[4], P[9]) / size - 0.55) / 0.3));
    f.thumbOut = spread * clamp((Math.min(dist(P[4], P[8]), dist(P[4], P[12])) / size - 0.4) / 0.35);
    // How far apart the fingers are: the angles between neighbouring fingers.
    function dir(b) { var x = P[b + 3].x - P[b].x, y = P[b + 3].y - P[b].y; return Math.atan2(y, x); }
    function gap(a, b) { var d = Math.abs(dir(a) - dir(b)); if (d > Math.PI) d = 2 * Math.PI - d; return d * 180 / Math.PI; }
    f.gapIM = gap(5, 9); f.gapMR = gap(9, 13); f.gapRP = gap(13, 17);
    f.spreadDeg = (f.gapIM + f.gapMR + f.gapRP) / 3;
    f.closeDeg = (f.gapIM + f.gapMR) / 2; // the little finger may drop away (the dog's mouth)
    f.touch = function (a, b) { return clamp((0.6 - dist(P[a], P[b]) / size) / 0.32); };
    return f;
  }
  function straight(r) { return clamp((r - 1.05) / 0.25); }
  function looseStraight(r) { return clamp((r - 0.95) / 0.25); }
  function bent(r) { return clamp((1.3 - r) / 0.3); }

  // Returns { score 0..1, low: the weakest part 0..1, hint: what to change }.
  function rate(terms) {
    var s = 0, low = 1, hint = "";
    terms.forEach(function (t) { s += t[0]; if (t[0] < low) { low = t[0]; hint = t[1]; } });
    // Half the average, half the weakest part: every part of the shape has to be there.
    return { score: 0.5 * s / terms.length + 0.5 * low, low: low, hint: hint };
  }
  function scoreOne(id, f) {
    switch (id) {
      case "bunny": return rate([
        [straight(f.index), "Point your first finger up."], [straight(f.middle), "Put your middle finger up too."],
        [bent(f.ring), "Fold your ring finger down."], [bent(f.pinky), "Fold your little finger down."]]);
      case "dog": return rate([
        [straight(f.index), "Keep your fingers straight."], [straight(f.middle), "Keep your fingers straight."],
        [straight(f.ring), "Keep your fingers straight."],
        [1 - clamp((f.closeDeg - 6) / 10), "Squeeze your fingers together."], [f.thumbOut, "Stick your thumb up for an ear."]]);
      case "deer": return rate([
        [straight(f.index), "Stretch out all your fingers."], [straight(f.middle), "Stretch out all your fingers."],
        [straight(f.ring), "Stretch out all your fingers."], [straight(f.pinky), "Stretch out your little finger."],
        [clamp((f.closeDeg - 5) / 8), "Spread your fingers wide apart."], [f.thumbOut, "Stretch your thumb out too."]]);
      case "duck": return rate([
        [Math.max(f.touch(4, 8), f.touch(4, 12)), "Touch your thumb to your fingertips."],
        [looseStraight(f.middle), "Keep your fingers long, like a beak."], [looseStraight(f.ring), "Keep your fingers long, like a beak."],
        [1 - clamp((f.closeDeg - 8) / 12), "Keep your fingers together."]]);
      case "snake": return rate([
        [straight(f.index), "Point your first finger out straight."], [bent(f.middle), "Fold your middle finger down."],
        [bent(f.ring), "Fold your ring finger down."], [bent(f.pinky), "Fold your little finger down."]]);
      case "snail": return rate([
        [straight(f.index), "Put your first finger up."], [straight(f.pinky), "Put your little finger up."],
        [bent(f.middle), "Fold your middle finger down."], [bent(f.ring), "Fold your ring finger down."]]);
      case "ball": return rate([
        [bent(f.index), "Fold your first finger in."], [bent(f.middle), "Fold your middle finger in."],
        [bent(f.ring), "Fold your ring finger in."], [bent(f.pinky), "Fold your little finger in."]]);
      default: return { score: 1, low: 1, hint: "" };
    }
  }
  function open(f) { return (straight(f.index) + straight(f.middle) + straight(f.ring) + straight(f.pinky)) / 4; }
  // hands: [{ px: [21 points in px], index, middle, ring, pinky (reach, optional) }]
  function score(id, hands) {
    if (!hands || !hands.length) return { score: 0, low: 0, hint: "Show your hand to the camera.", hand: -1 };
    var p = BY[id];
    if (p && p.any) return { score: 1, low: 1, hint: "", hand: 0 };
    var fs = hands.map(features);
    if (id === "bird") {
      if (hands.length < 2) return { score: 0.25, low: 0, hint: "Use both hands.", hand: 0 };
      // The two hands nearest each other.
      var bi = 0, bj = 1, bd = Infinity;
      for (var i = 0; i < hands.length; i++) for (var j = i + 1; j < hands.length; j++) {
        var dd = dist(hands[i].px[0], hands[j].px[0]); if (dd < bd) { bd = dd; bi = i; bj = j; }
      }
      var A = hands[bi].px, B = hands[bj].px, sz = (fs[bi].size + fs[bj].size) / 2;
      var near = Math.max(clamp((1.4 - dist(A[4], B[4]) / sz) / 0.8), clamp((1.6 - dist(A[0], B[0]) / sz) / 0.9));
      var r = rate([[open(fs[bi]), "Spread your fingers out like wings."], [open(fs[bj]), "Spread your fingers out like wings."],
        [near, "Bring your hands together and hook your thumbs."]]);
      r.hand = bi; r.hand2 = bj;
      return r;
    }
    var best = null;
    fs.forEach(function (f, k) { var r = scoreOne(id, f); r.hand = k; if (!best || r.score > best.score) best = r; });
    return best;
  }

  /* ---------- The animals ----------
     Drawn facing right, standing on y = 0, about 2.4 units long. move(t) says where the animal is
     (units from where the hand was) and how it leans; the caller flips it to face left if needed. */
  function ell(ctx, x, y, rx, ry, r) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, r || 0, 0, Math.PI * 2); ctx.fill(); }
  function line(ctx, w, pts) {
    ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(pts[0], pts[1]);
    for (var i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    ctx.stroke();
  }
  function leg(ctx, x, y, len, ang, w, knee) {
    var kx = x + Math.sin(ang) * len * 0.5, ky = y + Math.cos(ang) * len * 0.5;
    var a2 = ang + (knee || 0);
    line(ctx, w, [x, y, kx, ky, kx + Math.sin(a2) * len * 0.5, ky + Math.cos(a2) * len * 0.5]);
  }

  var ANIMALS = {
    dog: {
      draw: function (ctx, t, s) {
        var walk = s.walk, ph = t * 9, sw = walk ? 0.45 : 0, bob = walk ? Math.abs(Math.sin(ph)) * 0.04 : 0;
        ctx.save(); ctx.translate(0, -bob);
        // legs (far pair first)
        leg(ctx, 0.62, -0.6, 0.62, Math.sin(ph + Math.PI) * sw, 0.14, -0.1);
        leg(ctx, -0.55, -0.62, 0.62, Math.sin(ph) * sw, 0.15, 0.25);
        ell(ctx, 0, -0.78, 0.82, 0.3, 0);                // body
        ell(ctx, 0.66, -0.98, 0.24, 0.32, -0.6);         // chest
        ell(ctx, 0.92, -1.32, 0.25, 0.23);               // head
        // snout and a jaw that opens on a bark
        var bark = s.bark || 0;
        ctx.beginPath(); ctx.moveTo(0.95, -1.48); ctx.lineTo(1.42, -1.38); ctx.quadraticCurveTo(1.5, -1.3, 1.4, -1.24); ctx.lineTo(1.0, -1.18); ctx.fill();
        ctx.save(); ctx.translate(1.05, -1.22); ctx.rotate(bark * 0.5);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0.34, 0.02); ctx.quadraticCurveTo(0.36, 0.1, 0.28, 0.1); ctx.lineTo(-0.05, 0.1); ctx.fill();
        ctx.restore();
        // ear (flops while walking)
        ctx.save(); ctx.translate(0.82, -1.45); ctx.rotate(-0.5 + Math.sin(ph * 0.5) * (walk ? 0.2 : 0.05));
        ell(ctx, 0, -0.16, 0.09, 0.2); ctx.restore();
        // tail, wagging
        var wag = Math.sin(t * 16) * 0.25;
        ctx.lineWidth = 0.1; ctx.beginPath(); ctx.moveTo(-0.75, -0.9); ctx.quadraticCurveTo(-1.0, -1.05, -1.08 + wag * 0.3, -1.4 + wag); ctx.stroke();
        // near legs
        leg(ctx, 0.48, -0.6, 0.62, Math.sin(ph) * sw, 0.15, -0.1);
        leg(ctx, -0.68, -0.62, 0.62, Math.sin(ph + Math.PI) * sw, 0.16, 0.25);
        ctx.restore();
      },
      move: function (t) {
        var w = t - 1.1;
        return { x: w > 0 ? w * 1.3 + w * w * 0.25 : 0, y: 0, walk: w > 0, bark: t < 1.1 ? Math.max(0, Math.sin(t * 9)) : 0 };
      }
    },
    bunny: {
      draw: function (ctx, t, s) {
        var air = s.air || 0;
        ctx.save(); ctx.rotate(-air * 0.25);
        ell(ctx, -0.15, -0.5, 0.55, 0.42 - air * 0.06);           // body
        ell(ctx, -0.25 - air * 0.2, -0.16 + air * 0.08, 0.42 + air * 0.15, 0.13, air * 0.4); // back foot, stretches in a hop
        ell(ctx, 0.3 + air * 0.15, -0.12, 0.16, 0.08);            // front paw
        ell(ctx, -0.68, -0.62, 0.14, 0.14);                       // tail
        ell(ctx, 0.42, -0.98, 0.26, 0.23);                        // head
        ell(ctx, 0.58, -0.92, 0.12, 0.1);                         // cheek
        ctx.save(); ctx.translate(0.36, -1.12); ctx.rotate(-0.35 - air * 0.3); ell(ctx, 0, -0.32, 0.08, 0.34); ctx.restore();
        ctx.save(); ctx.translate(0.48, -1.12); ctx.rotate(0.05 - air * 0.3); ell(ctx, 0, -0.34, 0.085, 0.36); ctx.restore();
        ctx.restore();
      },
      move: function (t) {
        var w = t - 0.7;
        if (w <= 0) return { x: 0, y: 0, air: 0, twitch: 1 };
        var hop = 0.55, n = Math.floor(w / hop), f = (w % hop) / hop;
        return { x: (n + f) * 1.25, y: -Math.sin(Math.PI * f) * 0.9, air: Math.sin(Math.PI * f), hop: n };
      }
    },
    bird: {
      draw: function (ctx, t, s) {
        var fl = s.flap;
        ell(ctx, 0, -0.9, 0.5, 0.24, -0.08);                       // body
        ell(ctx, 0.5, -1.08, 0.2, 0.18);                          // head
        ctx.beginPath(); ctx.moveTo(0.66, -1.13); ctx.lineTo(0.95, -1.06); ctx.lineTo(0.66, -1.0); ctx.fill(); // beak
        ctx.beginPath(); ctx.moveTo(-0.38, -0.92); ctx.lineTo(-0.98, -1.08); ctx.lineTo(-0.92, -0.86); ctx.lineTo(-0.98, -0.66); ctx.closePath(); ctx.fill(); // tail
        // the wing: up and down
        var tipY = -0.95 - fl * 0.95, tipX = -0.35 + Math.abs(fl) * 0.1;
        ctx.beginPath(); ctx.moveTo(0.22, -0.98);
        ctx.quadraticCurveTo(0.05, tipY - 0.1 * Math.sign(fl || 1), tipX, tipY);
        ctx.quadraticCurveTo(-0.1, -0.95 - fl * 0.35, -0.28, -0.9);
        ctx.closePath(); ctx.fill();
        if (s.perch) { leg(ctx, 0.05, -0.7, 0.62, 0.15, 0.05, -0.1); leg(ctx, -0.08, -0.7, 0.62, 0.05, 0.05, -0.1); }
      },
      move: function (t) {
        var w = t - 0.5;
        if (w <= 0) return { x: 0, y: 0, flap: Math.sin(t * 22) * 0.6, perch: true };
        return { x: w * 1.4 + w * w * 0.9, y: -(w * 1.6 + w * w * 0.7), flap: Math.sin(t * 20), rot: -0.25, sc: Math.max(0.55, 1 - w * 0.12) };
      }
    },
    duck: {
      draw: function (ctx, t, s) {
        var walk = s.walk, ph = t * 10;
        if (walk) { leg(ctx, 0.05, -0.32, 0.36, Math.sin(ph) * 0.4, 0.07, 0); leg(ctx, -0.15, -0.32, 0.36, -Math.sin(ph) * 0.4, 0.07, 0); }
        else { leg(ctx, 0.05, -0.32, 0.36, 0, 0.07, 0); leg(ctx, -0.15, -0.32, 0.36, 0, 0.07, 0); }
        ell(ctx, 0.12, -0.02, 0.14, 0.04); ell(ctx, -0.08, -0.02, 0.14, 0.04); // feet
        ctx.beginPath();                                          // body, with a pointed tail
        ctx.moveTo(-0.85, -0.82); ctx.quadraticCurveTo(-0.5, -0.66, -0.2, -0.74);
        ctx.quadraticCurveTo(0.5, -0.8, 0.55, -0.52); ctx.quadraticCurveTo(0.5, -0.22, 0, -0.24);
        ctx.quadraticCurveTo(-0.6, -0.24, -0.85, -0.82); ctx.fill();
        line(ctx, 0.18, [0.35, -0.7, 0.42, -1.05]);               // neck
        ell(ctx, 0.45, -1.15, 0.2, 0.18);                         // head
        var q = s.quack || 0;
        ctx.save(); ctx.translate(0.6, -1.15); ctx.rotate(-q * 0.25);
        ell(ctx, 0.17, -0.02, 0.2, 0.055); ctx.restore();
        ctx.save(); ctx.translate(0.6, -1.12); ctx.rotate(q * 0.35);
        ell(ctx, 0.15, 0.02, 0.18, 0.045); ctx.restore();
        ctx.save(); ctx.translate(-0.1, -0.55); ctx.rotate(-0.2); ell(ctx, 0, 0, 0.35, 0.14); ctx.restore(); // wing
      },
      move: function (t) {
        var w = t - 1.1;
        var q = t < 1.1 ? Math.max(0, Math.sin(t * 11)) : 0;
        return { x: w > 0 ? w * 0.95 : 0, y: 0, walk: w > 0, rot: w > 0 ? Math.sin(t * 10) * 0.1 : 0, quack: q };
      }
    },
    deer: {
      draw: function (ctx, t, s) {
        var a = s.air || 0, ph = s.ph || 0;
        var fl = 0.25 + a * 0.6, bl = -0.25 - a * 0.6;
        leg(ctx, 0.55, -1.2, 1.15, fl + 0.1, 0.09, -0.3); leg(ctx, -0.5, -1.2, 1.15, bl - 0.1, 0.1, 0.35);
        ell(ctx, 0, -1.35, 0.68, 0.26, -a * 0.1);                 // body
        line(ctx, 0.22, [0.48, -1.45, 0.76, -1.95]);              // neck
        ctx.save(); ctx.translate(0.86, -2.05); ctx.rotate(0.35); ell(ctx, 0.08, 0, 0.24, 0.12); ctx.restore(); // head
        ctx.save(); ctx.translate(0.72, -2.12); ctx.rotate(-0.7); ell(ctx, 0, -0.1, 0.06, 0.13); ctx.restore(); // ear
        // antlers
        ctx.lineWidth = 0.05;
        line(ctx, 0.055, [0.8, -2.15, 0.72, -2.5, 0.55, -2.75]);
        line(ctx, 0.045, [0.73, -2.45, 0.92, -2.68]); line(ctx, 0.045, [0.64, -2.62, 0.7, -2.85]);
        line(ctx, 0.055, [0.88, -2.14, 0.98, -2.45, 1.0, -2.7]); line(ctx, 0.045, [0.97, -2.4, 1.15, -2.55]);
        ell(ctx, -0.68, -1.45, 0.08, 0.12, -0.5);                 // tail
        leg(ctx, 0.42, -1.2, 1.15, fl - 0.15, 0.1, -0.3); leg(ctx, -0.62, -1.2, 1.15, bl + 0.1, 0.11, 0.35);
        void ph;
      },
      move: function (t) {
        var w = t - 0.9;
        if (w <= 0) return { x: 0, y: 0, air: 0, rot: Math.sin(t * 6) * 0.03 };
        var p = 0.7, n = Math.floor(w / p), f = (w % p) / p;
        return { x: (n + f) * 2.1, y: -Math.sin(Math.PI * f) * 0.85, air: Math.sin(Math.PI * f), rot: -Math.cos(Math.PI * f) * 0.18, hop: n };
      }
    },
    snake: {
      draw: function (ctx, t) {
        ctx.lineWidth = 0.22; ctx.beginPath();
        for (var i = 0; i <= 24; i++) { var x = -1.1 + i * 0.075, y = -0.25 + Math.sin(i * 0.5 - t * 6) * 0.14; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
        ctx.stroke();
        ell(ctx, 0.75, -0.3 + Math.sin(12 - t * 6) * 0.14, 0.2, 0.14);
        line(ctx, 0.03, [0.93, -0.3, 1.1, -0.28, 1.15, -0.34]);
      },
      move: function (t) { return { x: t * 0.8, y: 0 }; }
    },
    snail: {
      draw: function (ctx) {
        ctx.beginPath(); ctx.moveTo(-0.85, -0.05); ctx.lineTo(0.75, -0.05); ctx.quadraticCurveTo(0.95, -0.1, 0.8, -0.45);
        ctx.lineTo(0.55, -0.45); ctx.lineTo(0.45, -0.2); ctx.lineTo(-0.85, -0.2); ctx.closePath(); ctx.fill();
        ell(ctx, -0.1, -0.62, 0.52, 0.5);                         // shell
        line(ctx, 0.045, [0.72, -0.42, 0.66, -0.85]); line(ctx, 0.045, [0.78, -0.42, 0.9, -0.8]);
        ell(ctx, 0.66, -0.86, 0.06, 0.06); ell(ctx, 0.9, -0.81, 0.06, 0.06);
      },
      move: function (t) { return { x: t * 0.3, y: 0 }; }
    },
    ball: {
      draw: function (ctx) {
        ell(ctx, 0, -0.6, 0.6, 0.6);
      },
      move: function (t) { return { x: t, y: -Math.abs(Math.sin(t * 5)) }; }
    },
    butterfly: {
      draw: function (ctx, t, s) {
        var o = s.open == null ? 1 : s.open;
        ctx.save(); ctx.translate(0, -1);
        ctx.save(); ctx.scale(0.2 + 0.8 * o, 1);
        ell(ctx, -0.42, -0.28, 0.42, 0.34, 0.35); ell(ctx, 0.42, -0.28, 0.42, 0.34, -0.35);
        ell(ctx, -0.32, 0.22, 0.3, 0.24, -0.4); ell(ctx, 0.32, 0.22, 0.3, 0.24, 0.4);
        ctx.restore();
        ell(ctx, 0, 0, 0.07, 0.38);
        line(ctx, 0.03, [0, -0.32, -0.15, -0.65]); line(ctx, 0.03, [0, -0.32, 0.15, -0.65]);
        ctx.restore();
      },
      move: function (t) {
        return { x: t * 0.9 + Math.sin(t * 2.5) * 0.6, y: -t * t * 0.35 - t * 0.4 + Math.sin(t * 4) * 0.25, open: Math.abs(Math.cos(t * 13)) };
      }
    }
  };


  /* ---------- The child's own shadow, come to life ----------
     The hand shapes the child made, kept exactly, then moved: the bird's fingers flap like wings, the
     dog's little finger opens and shuts like a barking jaw, the bunny's ears twitch, the duck's thumb
     quacks. Then the whole shadow goes: hops, trots, flies, waddles, leaps or flutters away.
     hands: [[21 points in px]], t: seconds, o: { dir (1 right, -1 left), unit (palm px), cx, cy } */
  function turn(P, idx, pv, a) {
    var c = Math.cos(a), s = Math.sin(a), px = pv.x, py = pv.y;
    idx.forEach(function (i) { var x = P[i].x - px, y = P[i].y - py; P[i] = { x: px + x * c - y * s, y: py + x * s + y * c }; });
  }
  function range(a, b) { var r = []; for (var i = a; i <= b; i++) r.push(i); return r; }
  // Which way to turn a finger so it moves away from (+1) another point.
  function away(P, idx, pv, from) {
    var Q = P.slice(); turn(Q, idx, pv, 0.2);
    var tip = idx[idx.length - 1];
    return dist(Q[tip], from) > dist(P[tip], from) ? 1 : -1;
  }
  var HAND_MOVES = {
    bunny: function (t) {
      var w = t - 0.8;
      if (w <= 0) return { x: 0, y: 0, twitch: Math.sin(t * 18) * (t > 0.2 ? 1 : 0) };
      var hop = 0.6, n = Math.floor(w / hop), f = (w % hop) / hop;
      return { x: (n + f) * 1.6, y: -Math.sin(Math.PI * f) * 1.3, air: Math.sin(Math.PI * f), rot: Math.sin(Math.PI * f) * 0.12, squash: f < 0.15 ? 1 - f / 0.15 : 0 };
    },
    dog: function (t) {
      var w = t - 1.2;
      return { x: w > 0 ? w * 1.7 + w * w * 0.3 : 0, y: w > 0 ? -Math.abs(Math.sin(t * 9)) * 0.12 : 0, rot: w > 0 ? Math.sin(t * 9) * 0.05 : 0,
        bark: t < 1.2 ? Math.max(0, Math.sin(t * 9)) : Math.max(0, Math.sin(t * 4)) * 0.4, ear: Math.sin(t * 11) };
    },
    bird: function (t) {
      var w = t - 0.6;
      if (w <= 0) return { x: 0, y: 0, flap: Math.sin(t * 16) * 0.6 };
      return { x: w * 1.1 + w * w * 0.7, y: -(w * 1.4 + w * w * 0.6), flap: Math.sin(t * 12), rot: -0.15, sc: Math.max(0.5, 1 - w * 0.1) };
    },
    duck: function (t) {
      var w = t - 1.2;
      return { x: w > 0 ? w * 1.2 : 0, y: w > 0 ? -Math.abs(Math.sin(t * 7)) * 0.08 : 0, rot: w > 0 ? Math.sin(t * 7) * 0.12 : 0,
        quack: t < 1.2 ? Math.max(0, Math.sin(t * 11)) : 0 };
    },
    deer: function (t) {
      var w = t - 1.0;
      if (w <= 0) return { x: 0, y: 0, sway: Math.sin(t * 5) };
      var p = 0.75, n = Math.floor(w / p), f = (w % p) / p;
      return { x: (n + f) * 2.6, y: -Math.sin(Math.PI * f) * 1.4, rot: -Math.cos(Math.PI * f) * 0.2, sway: Math.sin(t * 5) };
    },
    snake: function (t) {
      var w = t - 0.8;
      return { x: w > 0 ? w * 1.2 : 0, y: Math.sin(t * 7) * 0.12, rot: Math.sin(t * 7) * 0.18, wiggle: Math.sin(t * 9) };
    },
    snail: function (t) {
      var w = t - 1.0;
      return { x: w > 0 ? w * 0.75 + w * w * 0.08 : 0, y: w > 0 ? -Math.abs(Math.sin(t * 3)) * 0.05 : 0, horns: Math.sin(t * 4) };
    },
    ball: function (t) {
      var w = t - 0.4;
      if (w <= 0) return { x: 0, y: 0, squash: 0 };
      // Bounces, each a little lower, and rolls as it goes.
      var p = 0.55, n = Math.floor(w / p), f = (w % p) / p, h = 1.6 * Math.pow(0.82, n);
      return { x: w * 2.0, y: -Math.sin(Math.PI * f) * h, spin: w * 2.0, squash: f < 0.12 ? 1 - f / 0.12 : 0 };
    },
    butterfly: function (t) {
      return { x: t * 1.1 + Math.sin(t * 2.5) * 0.7, y: -t * t * 0.4 - t * 0.5 + Math.sin(t * 4) * 0.3, flap: Math.abs(Math.cos(t * 12)) };
    }
  };
  function animateHands(id, hands, t, o) {
    var m = (HAND_MOVES[id] || HAND_MOVES.butterfly)(t);
    var out = hands.map(function (H) { return H.map(function (p) { return { x: p.x, y: p.y }; }); });
    var cx = o.cx, cy = o.cy;
    out.forEach(function (P) {
      if (id === "bunny") {
        // Ears twitch, then fold back in a hop.
        var tw = (m.twitch || 0) * 0.1 - (m.air || 0) * 0.25 * o.dir;
        turn(P, range(6, 8), P[5], tw); turn(P, range(10, 12), P[9], -tw * 0.8);
      } else if (id === "dog") {
        // The little finger is the jaw: it opens away from the other fingers. The thumb (the ear) flicks.
        var sj = away(P, range(18, 20), P[17], P[16]);
        turn(P, range(18, 20), P[17], sj * (m.bark || 0) * 0.45);
        turn(P, range(3, 4), P[2], (m.ear || 0) * 0.15);
      } else if (id === "duck") {
        var sq = away(P, range(3, 4), P[2], P[8]);
        turn(P, range(3, 4), P[2], sq * (m.quack || 0) * 0.5);
      } else if (id === "deer") {
        [5, 9, 13, 17].forEach(function (b, k) { turn(P, range(b + 1, b + 3), P[b], (m.sway || 0) * 0.07 * (k % 2 ? 1 : -1)); });
      } else if (id === "snake") {
        // The pointing finger is the snake's head: it sways.
        turn(P, range(6, 8), P[5], (m.wiggle || 0) * 0.25); turn(P, [8], P[7], (m.wiggle || 0) * 0.3);
      } else if (id === "snail") {
        turn(P, range(6, 8), P[5], (m.horns || 0) * 0.12); turn(P, range(18, 20), P[17], -(m.horns || 0) * 0.12);
      } else if (id === "bird") {
        // The fingers are the wings: they turn about the wrist, up and down, mirrored for the two hands.
        var tipX = (P[8].x + P[20].x) / 2, side = tipX < cx ? 1 : -1;
        turn(P, range(5, 20), P[0], side * (m.flap || 0) * 0.4);
      }
    });
    // The whole shadow: squash, flap (butterfly), lean, shrink into the distance, and move.
    var sc = m.sc || 1, rot = ((m.rot || 0) + (m.spin || 0)) * o.dir, c = Math.cos(rot), s = Math.sin(rot);
    var sx = sc * (id === "butterfly" ? 0.25 + 0.75 * (m.flap == null ? 1 : m.flap) : 1);
    var sy = sc * (1 - (m.squash || 0) * 0.12);
    var dx = m.x * o.unit * o.dir, dy = m.y * o.unit;
    return out.map(function (P) {
      return P.map(function (p) {
        var x = (p.x - cx) * sx, y = (p.y - cy) * sy;
        return { x: cx + dx + x * c - y * s, y: cy + dy + x * s + y * c };
      });
    });
  }

  window.ShadowPuppets = {
    list: LIST, byId: BY,
    ghost: function (id) { return BY[id] ? BY[id].ghost() : []; },
    buildHand: buildHand, drawHand: drawHand, features: features, score: score,
    animal: function (id) { return ANIMALS[id]; },
    animateHands: animateHands
  };
})();
