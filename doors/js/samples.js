/* Holiday Doors: sample doors drawn in code, so the show can be tried before
   the real photos are taken. Each one is made to look like a photo: a wall
   around the door, a frame, paper on the door, cut-out decorations, uneven
   light and a little grain. They go through the same decoration finder as
   real photos. */
(function () {
  "use strict";

  function rng(seed) { return function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }

  function star(ctx, x, y, r, points, inner, color) {
    ctx.beginPath();
    for (var i = 0; i < points * 2; i++) {
      var a = -Math.PI / 2 + i * Math.PI / points, rr = i % 2 ? r * inner : r;
      ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath(); ctx.fillStyle = color; ctx.fill();
  }
  function circle(ctx, x, y, r, color) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill(); }

  var DRAW = {
    snowman: function (ctx, x, y, s) {
      circle(ctx, x, y + 70 * s, 62 * s, "#fbfbf7"); circle(ctx, x, y - 10 * s, 46 * s, "#fbfbf7"); circle(ctx, x, y - 75 * s, 34 * s, "#fbfbf7");
      ctx.fillStyle = "#1b1b1b"; ctx.fillRect(x - 36 * s, y - 112 * s, 72 * s, 10 * s); ctx.fillRect(x - 24 * s, y - 160 * s, 48 * s, 50 * s);
      circle(ctx, x - 11 * s, y - 80 * s, 5 * s, "#1b1b1b"); circle(ctx, x + 11 * s, y - 80 * s, 5 * s, "#1b1b1b");
      ctx.beginPath(); ctx.moveTo(x, y - 72 * s); ctx.lineTo(x + 30 * s, y - 66 * s); ctx.lineTo(x, y - 62 * s); ctx.fillStyle = "#f28c28"; ctx.fill();
      ctx.fillStyle = "#d62839"; ctx.fillRect(x - 40 * s, y - 50 * s, 80 * s, 14 * s); ctx.fillRect(x + 14 * s, y - 50 * s, 16 * s, 50 * s);
      [0, 25, 50].forEach(function (d) { circle(ctx, x, y - 10 * s + d * s, 5 * s, "#1b1b1b"); });
    },
    star: function (ctx, x, y, s) { star(ctx, x, y, 70 * s, 5, 0.45, "#ffd23f"); star(ctx, x, y, 34 * s, 5, 0.45, "#fff3b0"); },
    tree: function (ctx, x, y, s) {
      ctx.fillStyle = "#6b3e1f"; ctx.fillRect(x - 14 * s, y + 70 * s, 28 * s, 34 * s);
      [[-10, 70, 100], [-60, 82, 60], [-105, 62, 16]].forEach(function (t) {
        ctx.beginPath(); ctx.moveTo(x, y + t[0] * s - 70 * s); ctx.lineTo(x + t[1] * s, y + t[2] * s); ctx.lineTo(x - t[1] * s, y + t[2] * s); ctx.closePath();
        ctx.fillStyle = "#1e8c45"; ctx.fill();
      });
      ["#ff595e", "#ffca3a", "#8ac926", "#1982c4", "#ff924c"].forEach(function (c, i) { circle(ctx, x + (i % 2 ? 1 : -1) * (12 + i * 9) * s, y + (i * 30 - 40) * s, 9 * s, c); });
      star(ctx, x, y - 182 * s, 22 * s, 5, 0.45, "#ffd23f");
    },
    snowflake: function (ctx, x, y, s) {
      ctx.save(); ctx.translate(x, y); ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 11 * s; ctx.lineCap = "round";
      for (var i = 0; i < 6; i++) {
        ctx.rotate(Math.PI / 3); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -62 * s);
        ctx.moveTo(0, -36 * s); ctx.lineTo(-18 * s, -52 * s); ctx.moveTo(0, -36 * s); ctx.lineTo(18 * s, -52 * s); ctx.stroke();
      }
      ctx.restore(); circle(ctx, x, y, 14 * s, "#ffffff");
    },
    gingerbread: function (ctx, x, y, s) {
      ctx.save(); ctx.strokeStyle = "#a0612b"; ctx.lineCap = "round"; ctx.lineWidth = 42 * s;
      ctx.beginPath(); ctx.moveTo(x - 55 * s, y - 20 * s); ctx.lineTo(x + 55 * s, y - 20 * s);
      ctx.moveTo(x, y - 30 * s); ctx.lineTo(x, y + 30 * s);
      ctx.moveTo(x - 10 * s, y + 30 * s); ctx.lineTo(x - 35 * s, y + 90 * s); ctx.moveTo(x + 10 * s, y + 30 * s); ctx.lineTo(x + 35 * s, y + 90 * s);
      ctx.stroke(); ctx.restore();
      circle(ctx, x, y - 70 * s, 40 * s, "#a0612b");
      circle(ctx, x - 14 * s, y - 76 * s, 5 * s, "#ffffff"); circle(ctx, x + 14 * s, y - 76 * s, 5 * s, "#ffffff");
      [0, 22].forEach(function (d) { circle(ctx, x, y - 12 * s + d * s, 6 * s, "#ff5d8f"); });
      ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 5 * s; ctx.beginPath(); ctx.arc(x, y - 66 * s, 16 * s, 0.2, Math.PI - 0.2); ctx.stroke();
    },
    mitten: function (ctx, x, y, s) {
      ctx.fillStyle = "#e63946"; ctx.beginPath(); ctx.ellipse(x, y - 10 * s, 48 * s, 64 * s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(x - 46 * s, y + 4 * s, 18 * s, 34 * s, -0.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#ffffff"; ctx.fillRect(x - 46 * s, y + 46 * s, 92 * s, 34 * s);
      star(ctx, x + 4 * s, y - 16 * s, 20 * s, 6, 0.4, "#ffffff");
    },
    present: function (ctx, x, y, s) {
      ctx.fillStyle = "#3a86ff"; ctx.fillRect(x - 55 * s, y - 45 * s, 110 * s, 100 * s);
      ctx.fillStyle = "#ffbe0b"; ctx.fillRect(x - 10 * s, y - 45 * s, 20 * s, 100 * s); ctx.fillRect(x - 55 * s, y - 5 * s, 110 * s, 20 * s);
      ctx.beginPath(); ctx.ellipse(x - 22 * s, y - 58 * s, 24 * s, 14 * s, 0.4, 0, Math.PI * 2); ctx.ellipse(x + 22 * s, y - 58 * s, 24 * s, 14 * s, -0.4, 0, Math.PI * 2); ctx.fill();
    },
    penguin: function (ctx, x, y, s) {
      ctx.fillStyle = "#222a36"; ctx.beginPath(); ctx.ellipse(x, y, 52 * s, 80 * s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#fdfdf8"; ctx.beginPath(); ctx.ellipse(x, y + 14 * s, 34 * s, 58 * s, 0, 0, Math.PI * 2); ctx.fill();
      circle(ctx, x - 12 * s, y - 44 * s, 6 * s, "#222a36"); circle(ctx, x + 12 * s, y - 44 * s, 6 * s, "#222a36");
      ctx.fillStyle = "#f4a259"; ctx.beginPath(); ctx.moveTo(x - 9 * s, y - 34 * s); ctx.lineTo(x + 9 * s, y - 34 * s); ctx.lineTo(x, y - 22 * s); ctx.fill();
      ctx.beginPath(); ctx.ellipse(x - 20 * s, y + 80 * s, 18 * s, 8 * s, 0, 0, Math.PI * 2); ctx.ellipse(x + 20 * s, y + 80 * s, 18 * s, 8 * s, 0, 0, Math.PI * 2); ctx.fill();
    },
    hat: function (ctx, x, y, s) {
      ctx.fillStyle = "#7b2cbf"; ctx.beginPath(); ctx.moveTo(x - 60 * s, y + 30 * s); ctx.quadraticCurveTo(x - 50 * s, y - 70 * s, x + 10 * s, y - 70 * s); ctx.quadraticCurveTo(x + 60 * s, y - 60 * s, x + 60 * s, y + 30 * s); ctx.fill();
      ctx.fillStyle = "#ffffff"; ctx.fillRect(x - 68 * s, y + 20 * s, 136 * s, 30 * s); circle(ctx, x + 10 * s, y - 78 * s, 22 * s, "#ffffff");
    },
    moon: function (ctx, x, y, s, paper) {
      circle(ctx, x, y, 60 * s, "#f6e27f"); circle(ctx, x + 26 * s, y - 14 * s, 54 * s, paper);
    }
  };

  // Six sample doors: paper colour, decorations, class name.
  var DOORS = [
    { name: "Room 3", paper: "#2a64b8", wall: "#e8dcc4", items: ["snowman", "snowflake", "snowflake", "star", "mitten"], text: "LET IT SNOW" },
    { name: "Room 7", paper: "#b3202f", wall: "#d9d4cb", items: ["tree", "present", "present", "star", "gingerbread"], text: "ROOM 7" },
    { name: "Room 12", paper: "#1d6b3a", wall: "#efe7d6", items: ["gingerbread", "gingerbread", "gingerbread", "star", "hat"], text: "HOT COCOA" },
    { name: "Room 15", paper: "#14284a", wall: "#e3dfd5", items: ["moon", "star", "star", "star", "penguin", "snowflake"], text: "" },
    { name: "Room 21", paper: "#e9e3d3", wall: "#c9d6e0", items: ["penguin", "penguin", "mitten", "hat", "snowman"], text: "CHILL OUT" },
    { name: "Room 24", paper: "pattern", wall: "#e6dccb", items: [], text: "" }
  ];

  function makeDoor(i) {
    var d = DOORS[i % DOORS.length], rand = rng(1234 + i * 77);
    var W = 900, H = 1200, c = document.createElement("canvas"); c.width = W; c.height = H;
    var ctx = c.getContext("2d");
    ctx.fillStyle = d.wall; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#9a8f80"; ctx.fillRect(0, H - 70, W, 70); // floor
    var dx = 170, dy = 90, dw = 560, dh = H - 70 - dy;
    ctx.fillStyle = "#5a3b22"; ctx.fillRect(dx - 26, dy - 26, dw + 52, dh + 26); // frame
    if (d.paper === "pattern") {
      // A busy wrapping-paper door with no single background colour: tests the sparkle-only fallback.
      var cols = ["#d62839", "#ffffff", "#2a9d8f", "#ffd23f"];
      for (var yy = 0; yy < dh; yy += 40) for (var xx = 0; xx < dw; xx += 40) {
        ctx.fillStyle = cols[((xx + yy) / 40) % 4]; ctx.fillRect(dx + xx, dy + yy, 40, 40);
      }
    } else { ctx.fillStyle = d.paper; ctx.fillRect(dx, dy, dw, dh); }
    // Door handle and window strip (things that are part of the door, not decorations)
    circle(ctx, dx + dw - 40, dy + dh * 0.55, 14, "#b9b2a5");
    if (d.text) {
      ctx.fillStyle = d.paper === "#e9e3d3" ? "#2a64b8" : "#ffffff";
      ctx.font = "900 64px Nunito, 'Arial Black', sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(d.text, dx + dw / 2, dy + 80);
    }
    // Place decorations on a loose grid so they do not overlap.
    var slots = [[0.28, 0.32], [0.72, 0.34], [0.5, 0.55], [0.26, 0.78], [0.74, 0.78], [0.5, 0.2]];
    d.items.forEach(function (name, k) {
      var sl = slots[k % slots.length], s = 0.78 + rand() * 0.3;
      var x = dx + dw * sl[0] + (rand() - 0.5) * 30, y = dy + dh * sl[1] + (rand() - 0.5) * 30;
      DRAW[name](ctx, x, y, s, d.paper);
    });
    // Photo look: uneven light and grain.
    var g = ctx.createRadialGradient(W * 0.45, H * 0.35, 100, W * 0.5, H * 0.5, H * 0.8);
    g.addColorStop(0, "rgba(255,255,240,0.10)"); g.addColorStop(1, "rgba(0,0,0,0.28)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    var img = ctx.getImageData(0, 0, W, H), p = img.data;
    for (var q = 0; q < p.length; q += 4) { var nz = (rand() - 0.5) * 16; p[q] += nz; p[q + 1] += nz; p[q + 2] += nz; }
    ctx.putImageData(img, 0, 0);
    return { canvas: c, name: d.name };
  }

  window.DoorSamples = { count: DOORS.length, make: makeDoor };
})();
