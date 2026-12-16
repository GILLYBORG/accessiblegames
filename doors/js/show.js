/* Holiday Doors: setup list + the hands-free show.

   Show timeline (repeats forever, nobody needs to touch anything):
     grid  - every door in a grid, snow falling ("Grid time between doors")
     spot  - the next door glows, grows to fill the screen, its decorations
             lift off and move (sway, wiggle, bounce, pulse, float, twinkle),
             settle back, and the door shrinks back into its place.
   Doors where no decorations were found get sparkles, a slow zoom and a
   shimmer of light instead.

   Privacy: photos live only in this page's memory (canvases). Nothing is
   uploaded or stored; refresh and they are gone. Only the show settings
   (title, timings, checkboxes) are remembered on this device.

   Keys in the show: Esc stops, Space pauses, Right arrow skips to the next door.
   Test hook: window.__doors */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var MAX_SIDE = 1280;
  var KEY = "ag-doors";
  var reduced = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ================= settings ================= */
  var settings = { title: "Happy Holidays!", secs: 12, gap: 5, order: "list", motion: "gentle", names: true, snow: true };
  try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (_) {}
  function save() { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (_) {} }
  $("title").value = settings.title; $("secs").value = String(settings.secs); $("gap").value = String(settings.gap);
  $("order").value = settings.order; $("motion").value = settings.motion; $("names").checked = settings.names; $("snow").checked = settings.snow;
  $("title").oninput = function (e) { settings.title = e.target.value; save(); };
  ["secs", "gap"].forEach(function (k) { $(k).onchange = function (e) { settings[k] = +e.target.value; save(); }; });
  ["order", "motion"].forEach(function (k) { $(k).onchange = function (e) { settings[k] = e.target.value; save(); }; });
  ["names", "snow"].forEach(function (k) { $(k).onchange = function (e) { settings[k] = e.target.checked; save(); }; });

  /* ================= doors (in memory only) ================= */
  var doors = [], nextId = 1, queue = [], working = false;

  // iPads cannot pick folders; hide that button there.
  var isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (isIOS || !("webkitdirectory" in document.createElement("input"))) $("pickDirBtn").hidden = true;

  function nameFromFile(fname) {
    var n = fname.replace(/^.*[\\/]/, "").replace(/\.[a-z0-9]+$/i, "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();
    if (/^(img|image|dsc|dscn|dcim|pxl|photo|screenshot|screen shot|picture|pic)\b[\s\-]*[\d\s\-:.]*$/i.test(n) || /^[\d\s\-:.]+$/.test(n)) return "";
    return n;
  }
  function natural(a, b) { return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }); }

  function photoCanvas(src, w, h) {
    var s = Math.min(1, MAX_SIDE / Math.max(w, h));
    var c = DoorDetect.makeCanvas(w * s, h * s), ctx = c.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(src, 0, 0, c.width, c.height);
    return c;
  }
  function loadFile(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () { var c = photoCanvas(img, img.naturalWidth, img.naturalHeight); URL.revokeObjectURL(url); img.src = ""; resolve(c); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("decode")); };
      img.src = url;
    });
  }

  function addDoor(name, sample) {
    var d = { id: nextId++, name: name, sample: !!sample, photo: null, info: null, prep: null, thumb: null, el: null };
    doors.push(d); renderItem(d); return d;
  }

  function addFiles(files) {
    files = Array.prototype.filter.call(files, function (f) { return /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|heic|heif|bmp)$/i.test(f.name); });
    files.sort(function (a, b) { return natural(a.webkitRelativePath || a.name, b.webkitRelativePath || b.name); });
    files.forEach(function (f) { var d = addDoor(nameFromFile(f.name)); queue.push({ door: d, file: f }); });
    pump(); updateStatus();
  }

  function addSamples() {
    if (doors.some(function (d) { return d.sample; })) return;
    for (var i = 0; i < DoorSamples.count; i++) { var d = addDoor("", true); queue.push({ door: d, sample: i }); }
    pump(); updateStatus();
  }

  // One photo at a time, with a breath between, so the page stays responsive on an iPad.
  function pump() {
    if (working || !queue.length) { updateStatus(); return; }
    working = true;
    var job = queue.shift(), d = job.door;
    var got = job.sample != null
      ? Promise.resolve(DoorSamples.make(job.sample)).then(function (s) { d.name = d.name || s.name; if (d.el) d.el.querySelector("input").value = d.name; return photoCanvas(s.canvas, s.canvas.width, s.canvas.height); })
      : loadFile(job.file);
    got.then(function (photo) {
      if (doors.indexOf(d) < 0) return;
      d.photo = photo;
      d.info = DoorDetect.analyse(photo);
    }).catch(function () { d.failed = true; })
      .then(function () { renderItem(d); working = false; setTimeout(pump, 30); });
  }

  function updateStatus() {
    var ready = doors.filter(function (d) { return d.info; }).length;
    var busy = doors.length - ready - doors.filter(function (d) { return d.failed; }).length;
    $("status").textContent = !doors.length ? "No photos yet. Add your door photos, or try the sample doors." :
      ready + (ready === 1 ? " door ready" : " doors ready") + (busy > 0 ? ". Finding decorations on " + busy + " more..." : ".");
    $("clear").hidden = !doors.length;
  }

  function renderItem(d) {
    if (!d.el) {
      var li = document.createElement("li"); li.className = "door";
      li.innerHTML = '<canvas width="160" height="190"></canvas><input type="text" maxlength="40" placeholder="Class name (optional)"><div class="found">Finding decorations...</div>' +
        '<div class="acts"><button type="button" class="btn prev">Preview</button><button type="button" class="btn ghost del">Remove</button></div>';
      var input = li.querySelector("input");
      input.value = d.name;
      input.setAttribute("aria-label", "Class name");
      input.oninput = function () { d.name = input.value; };
      li.querySelector(".del").onclick = function () {
        doors.splice(doors.indexOf(d), 1); queue = queue.filter(function (j) { return j.door !== d; });
        li.remove(); d.photo = d.info = d.prep = d.thumb = null; updateStatus();
      };
      li.querySelector(".prev").onclick = function () { if (d.info) startShow({ preview: d, fullscreen: false }); };
      $("list").appendChild(li); d.el = li;
    }
    var cv = d.el.querySelector("canvas"), found = d.el.querySelector(".found"), prev = d.el.querySelector(".prev");
    prev.disabled = !d.info;
    if (d.failed) { found.textContent = "Could not open this photo. Try a JPEG or PNG."; return; }
    if (!d.info) return;
    var p = DoorDetect.previewCanvas(d.info);
    cv.width = p.width; cv.height = p.height; cv.getContext("2d").drawImage(p, 0, 0);
    var n = d.info.pieces.length;
    found.innerHTML = n ? "<b>" + n + "</b> decoration" + (n === 1 ? "" : "s") + " will move (outlined)" : "Sparkle and shimmer (no single decorations found)";
  }

  $("pick").onchange = function (e) { addFiles(e.target.files); e.target.value = ""; };
  $("pickDir").onchange = function (e) { addFiles(e.target.files); e.target.value = ""; };
  $("samples").onclick = addSamples;
  $("clear").onclick = function () {
    doors.forEach(function (d) { if (d.el) d.el.remove(); d.photo = d.info = d.prep = d.thumb = null; });
    doors = []; queue = []; updateStatus();
  };
  updateStatus();

  /* ================= the show ================= */
  var stage = $("stage"), ctx = stage.getContext("2d");
  var W = 0, H = 0, DPR = 1, layout = null, bgGrad = null, titleCanvas = null;
  var running = false, paused = false, raf = 0, last = 0, clock = 0;
  var list = [], pos = -1, phase = "grid", phaseStart = 0, cur = null, next = null, previewOnly = null;
  var snow = [], sparkles = [], wakeLock = null, awakeTimer = 0;
  var ZOOM = 1.3;

  function easeInOut(x) { x = Math.max(0, Math.min(1, x)); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }
  function smooth(a, b, x) { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); }
  function rr(c, x, y, w, h, r) {
    c.beginPath();
    if (c.roundRect) { c.roundRect(x, y, w, h, r); return; }
    c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }

  function showDoors() { return doors.filter(function (d) { return d.info && d.photo; }); }

  function computeLayout() {
    var ds = showDoors(), n = ds.length;
    var titleH = settings.title.trim() ? Math.round(H * 0.12) : Math.round(H * 0.03);
    var gap = Math.max(8, Math.round(Math.min(W, H) * 0.018));
    var ar = 0.75;
    if (n) { var a = ds.map(function (d) { return d.photo.width / d.photo.height; }).sort(); ar = a[a.length >> 1]; }
    var areaW = W - gap * 2, areaH = H - titleH - gap * 2, best = null;
    for (var cols = 1; cols <= Math.max(1, n); cols++) {
      var rows = Math.ceil(n / cols) || 1;
      var cw = (areaW - gap * (cols - 1)) / cols, ch = (areaH - gap * (rows - 1)) / rows;
      var dw = Math.min(cw, ch * ar);
      if (!best || dw > best.dw) best = { cols: cols, rows: rows, cw: cw, ch: ch, dw: dw };
    }
    var cells = [], gridH = best.rows * best.ch + (best.rows - 1) * gap;
    var top = titleH + gap + (areaH - gridH) / 2;
    // Shrink cells to the door shape so the grid is centred and tidy.
    var cellW = Math.min(best.cw, best.ch * ar), cellH = cellW / ar;
    ds.forEach(function (d, i) {
      var r = Math.floor(i / best.cols), c = i % best.cols;
      var inRow = Math.min(best.cols, n - r * best.cols);
      var rowW = inRow * cellW + (inRow - 1) * gap, left = (W - rowW) / 2;
      var cx = left + c * (cellW + gap), cy = top + r * (best.ch + gap) + (best.ch - cellH) / 2;
      var a = d.photo.width / d.photo.height, w = Math.min(cellW, cellH * a), h = w / a;
      cells.push({ door: d, x: cx + (cellW - w) / 2, y: cy + (cellH - h) / 2, w: w, h: h });
    });
    var capH = settings.names ? Math.round(H * 0.12) : Math.round(H * 0.04);
    layout = { cells: cells, titleH: titleH, gap: gap, capH: capH };
    // Thumbnails with a white frame and shadow baked in, so the grid is cheap to draw.
    cells.forEach(function (cell) {
      var d = cell.door, m = Math.ceil(Math.max(6, cell.w * 0.06)), bw = Math.max(2, cell.w * 0.025);
      var t = DoorDetect.makeCanvas((cell.w + m * 2) * DPR, (cell.h + m * 2) * DPR), tc = t.getContext("2d");
      tc.scale(DPR, DPR);
      tc.shadowColor = "rgba(0,0,0,.5)"; tc.shadowBlur = m * 0.8; tc.shadowOffsetY = m * 0.25;
      tc.fillStyle = "#fff"; rr(tc, m - bw, m - bw, cell.w + bw * 2, cell.h + bw * 2, bw * 2); tc.fill();
      tc.shadowColor = "transparent"; tc.imageSmoothingQuality = "high";
      tc.drawImage(d.photo, m, m, cell.w, cell.h);
      if (settings.names && d.name && cell.w > 110) {
        var fs = Math.max(12, Math.min(cell.w * 0.11, 30));
        tc.font = "900 " + fs + "px Nunito, system-ui, sans-serif"; tc.textAlign = "center"; tc.textBaseline = "middle";
        var tw = Math.min(cell.w - 8, tc.measureText(d.name).width + fs);
        tc.fillStyle = "rgba(11,22,49,.82)"; rr(tc, m + (cell.w - tw) / 2, m + cell.h - fs * 1.7, tw, fs * 1.5, fs * 0.75); tc.fill();
        tc.fillStyle = "#fff"; tc.fillText(d.name, m + cell.w / 2, m + cell.h - fs * 0.95, cell.w - fs);
      }
      cell.thumb = t; cell.m = m;
    });
    // Title, drawn once.
    titleCanvas = null;
    if (settings.title.trim()) {
      var fsT = titleH * 0.62;
      titleCanvas = DoorDetect.makeCanvas(W * DPR, titleH * DPR);
      var tt = titleCanvas.getContext("2d"); tt.scale(DPR, DPR);
      tt.font = "900 " + fsT + "px Nunito, system-ui, sans-serif"; tt.textAlign = "center"; tt.textBaseline = "middle";
      tt.shadowColor = "rgba(255,210,63,.7)"; tt.shadowBlur = fsT * 0.35;
      tt.fillStyle = "#fff"; tt.fillText(settings.title.trim(), W / 2, titleH * 0.58, W * 0.94);
    }
  }

  function spotRect(d) {
    var top = layout.titleH + layout.gap, availH = H - top - layout.capH, availW = W * 0.92;
    var a = d.photo.width / d.photo.height, w = Math.min(availW, availH * a), h = w / a;
    return { x: (W - w) / 2, y: top + (availH - h) / 2, w: w, h: h };
  }

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 1.5);
    W = window.innerWidth; H = window.innerHeight;
    stage.width = Math.round(W * DPR); stage.height = Math.round(H * DPR);
    bgGrad = ctx.createLinearGradient(0, 0, 0, H * DPR);
    bgGrad.addColorStop(0, "#0b1631"); bgGrad.addColorStop(1, "#1f3566");
    computeLayout(); makeSnow();
  }

  /* ---------- snow ---------- */
  var flake = (function () {
    var c = DoorDetect.makeCanvas(32, 32), x = c.getContext("2d"), g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.45, "rgba(255,255,255,.85)"); g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g; x.fillRect(0, 0, 32, 32); return c;
  })();
  var spark = (function () {
    var c = DoorDetect.makeCanvas(64, 64), x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,230,1)"); g.addColorStop(0.25, "rgba(255,235,150,.6)"); g.addColorStop(1, "rgba(255,220,120,0)");
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    x.fillStyle = "rgba(255,255,240,.95)";
    x.beginPath(); x.moveTo(32, 0); x.quadraticCurveTo(35, 29, 64, 32); x.quadraticCurveTo(35, 35, 32, 64); x.quadraticCurveTo(29, 35, 0, 32); x.quadraticCurveTo(29, 29, 32, 0); x.fill();
    return c;
  })();
  function makeSnow() {
    var n = Math.min(reduced ? 90 : 220, Math.round(W * H / 8000));
    snow = [];
    for (var i = 0; i < n; i++) snow.push({ x: Math.random() * W, y: Math.random() * H, r: 2 + Math.random() * 5, v: 18 + Math.random() * 40, ph: Math.random() * 6.28, a: 0.45 + Math.random() * 0.5 });
  }
  function drawSnow(dt) {
    for (var i = 0; i < snow.length; i++) {
      var f = snow[i];
      f.y += f.v * (0.6 + f.r / 8) * dt; f.x += Math.sin(clock * 0.6 + f.ph) * 12 * dt;
      if (f.y > H + 10) { f.y = -10; f.x = Math.random() * W; }
      ctx.globalAlpha = f.a; ctx.drawImage(flake, f.x - f.r * 1.5, f.y - f.r * 1.5, f.r * 3, f.r * 3);
    }
    ctx.globalAlpha = 1;
  }

  /* ---------- order ---------- */
  function nextDoor() {
    var ds = showDoors();
    if (!ds.length) return null;
    if (pos + 1 >= list.length || list.some(function (d) { return ds.indexOf(d) < 0; })) {
      var lastD = list[list.length - 1];
      list = ds.slice();
      if (settings.order === "shuffle") {
        for (var i = list.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = list[i]; list[i] = list[j]; list[j] = t; }
        if (list.length > 1 && list[0] === lastD) { list.push(list.shift()); }
      }
      pos = -1;
    }
    return list[++pos];
  }
  function cellOf(d) { for (var i = 0; i < layout.cells.length; i++) if (layout.cells[i].door === d) return layout.cells[i]; return null; }
  function prepare(d) {
    if (d && !d.prep) d.prep = DoorDetect.prepare(d.photo, d.info);
  }

  function goGrid() {
    if (cur) cur.prep = null; // free the cut-outs between turns
    cur = null; phase = "grid"; phaseStart = clock;
    next = nextDoor();
    prepare(next);
  }
  function goSpot(d) {
    cur = d; next = null; phase = "spot"; phaseStart = clock; sparkles = [];
    prepare(cur);
    cur.prep.sprites.forEach(function (s, i) { s.ph = (s.seed % 628) / 100; s.delay = i * 0.28; });
  }

  /* ---------- one door, close up ---------- */
  function envelope(local, s) {
    var hold = settings.secs, up = ZOOM + 0.4 + s.delay, down = ZOOM + hold - 1.0;
    return smooth(up, up + 0.7, local) * (1 - smooth(down, down + 0.8, local));
  }

  function drawSpot(d, rect, local, dt) {
    var prep = d.prep, k = rect.w / d.photo.width, hold = settings.secs;
    var amp = (settings.motion === "lively" ? 1.7 : 1) * (reduced ? 0.5 : 1);
    var bw = Math.max(3, rect.w * 0.012);
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,.55)"; ctx.shadowBlur = 30; ctx.shadowOffsetY = 8;
    ctx.fillStyle = "#fff"; rr(ctx, rect.x - bw, rect.y - bw, rect.w + bw * 2, rect.h + bw * 2, bw * 2); ctx.fill();
    ctx.restore();

    var still = !prep.sprites.length;
    ctx.save();
    rr(ctx, rect.x, rect.y, rect.w, rect.h, 2); ctx.clip();
    if (still) { // slow zoom in and back for doors with nothing to lift
      var z = 1 + 0.06 * amp * Math.sin(Math.PI * smooth(ZOOM, ZOOM + hold, local));
      ctx.translate(rect.x + rect.w / 2, rect.y + rect.h / 2); ctx.scale(z, z); ctx.translate(-rect.x - rect.w / 2, -rect.y - rect.h / 2);
    }
    ctx.drawImage(prep.plate, rect.x, rect.y, rect.w, rect.h);
    ctx.restore();

    // Decorations
    var t = clock;
    prep.sprites.forEach(function (s) {
      var e = envelope(local, s), ph = s.ph, px = s.x + s.w / 2, py = s.y + s.h / 2;
      var dx = 0, dy = 0, rot = 0, sx = 1, sy = 1, glow = 0;
      if (s.kind === "sway") { py = s.y; rot = e * amp * 0.08 * Math.sin(t * 1.7 + ph); }
      else if (s.kind === "wiggle") { rot = e * amp * 0.065 * Math.sin(t * 6 + ph) * (0.6 + 0.4 * Math.sin(t * 0.8 + ph)); }
      else if (s.kind === "bounce") {
        py = s.y + s.h; var b = Math.abs(Math.sin(t * 2.8 + ph)), c = Math.max(0, 1 - b * 5);
        dy = -e * amp * s.h * 0.1 * b; sx = 1 + 0.07 * e * c; sy = 1 - 0.07 * e * c;
      }
      else if (s.kind === "pulse") { sx = sy = 1 + e * amp * 0.06 * Math.sin(t * 2.4 + ph); }
      else if (s.kind === "float") { dy = e * amp * s.h * 0.05 * Math.sin(t * 1.4 + ph); rot = e * amp * 0.035 * Math.sin(t * 1.1 + ph); }
      else { sx = sy = 1 + e * amp * 0.03 * Math.sin(t * 3 + ph); glow = e * Math.pow(Math.max(0, Math.sin(t * 2.5 + ph)), 3); }
      var lift = 1 + 0.05 * e;
      ctx.save();
      ctx.translate(rect.x + (px + dx) * k, rect.y + (py + dy) * k);
      ctx.rotate(rot); ctx.scale(lift * sx, lift * sy);
      if (e > 0.01) {
        ctx.globalAlpha = 0.55 * e;
        ctx.drawImage(s.shadow, (s.x - s.pad - px) * k, (s.y - s.pad - py + s.h * 0.05 * e) * k, s.shadow.width * k, s.shadow.height * k);
        ctx.globalAlpha = 1;
      }
      ctx.drawImage(s.cut, (s.x - px) * k, (s.y - py) * k, s.w * k, s.h * k);
      if (glow > 0.02) {
        ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = 0.4 * glow;
        ctx.drawImage(s.cut, (s.x - px) * k, (s.y - py) * k, s.w * k, s.h * k);
        ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1;
      }
      ctx.restore();
      if ((s.kind === "twinkle" && e > 0.3 && Math.random() < dt * 2.5) || (e > 0.5 && Math.random() < dt * 0.35)) {
        sparkles.push({ x: (s.x + Math.random() * s.w) / d.photo.width, y: (s.y + Math.random() * s.h) / d.photo.height, born: clock, life: 0.9 + Math.random() * 0.6, size: 0.03 + Math.random() * 0.03 });
      }
    });

    // Sparkles across the door, more when nothing moves.
    var holdOn = smooth(ZOOM, ZOOM + 0.5, local) * (1 - smooth(ZOOM + hold - 0.6, ZOOM + hold, local));
    var rate = (still ? 9 : 2.5) * holdOn;
    if (Math.random() < rate * dt) sparkles.push({ x: Math.random(), y: Math.random(), born: clock, life: 1 + Math.random() * 0.8, size: 0.03 + Math.random() * 0.04 });
    ctx.globalCompositeOperation = "lighter";
    sparkles = sparkles.filter(function (p) {
      var u = (clock - p.born) / p.life; if (u >= 1) return false;
      var a = Math.sin(Math.PI * u), sz = rect.w * p.size * (0.6 + 0.6 * a);
      ctx.globalAlpha = a;
      ctx.save(); ctx.translate(rect.x + p.x * rect.w, rect.y + p.y * rect.h); ctx.rotate(u * 1.2);
      ctx.drawImage(spark, -sz / 2, -sz / 2, sz, sz); ctx.restore();
      return true;
    });

    // A band of light sweeping across the door.
    var every = still ? 3.2 : 5, u2 = ((local - ZOOM) % every) / 1.8;
    if (holdOn > 0 && local > ZOOM && u2 < 1) {
      ctx.save(); rr(ctx, rect.x, rect.y, rect.w, rect.h, 2); ctx.clip();
      ctx.globalAlpha = 0.22 * holdOn;
      var bx = rect.x - rect.w * 0.5 + u2 * rect.w * 2, band = rect.w * 0.28;
      ctx.translate(bx, rect.y + rect.h / 2); ctx.rotate(0.35);
      var g = ctx.createLinearGradient(-band / 2, 0, band / 2, 0);
      g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.5, "rgba(255,255,255,1)"); g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g; ctx.fillRect(-band / 2, -rect.h * 1.5, band, rect.h * 3);
      ctx.restore();
    }
    ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1;
  }

  function drawCaption(d, rect, alpha) {
    if (!settings.names || !d.name || alpha <= 0) return;
    var fs = Math.min(layout.capH * 0.45, W * 0.05);
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.font = "900 " + fs + "px Nunito, system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    var tw = Math.min(W * 0.9, ctx.measureText(d.name).width + fs * 1.6), cy = rect.y + rect.h + layout.capH * 0.5;
    ctx.fillStyle = "rgba(11,22,49,.9)"; rr(ctx, W / 2 - tw / 2, cy - fs * 0.8, tw, fs * 1.6, fs * 0.8); ctx.fill();
    ctx.lineWidth = 4; ctx.strokeStyle = "#ffd23f"; ctx.stroke();
    ctx.fillStyle = "#fff"; ctx.fillText(d.name, W / 2, cy + fs * 0.04, W * 0.86);
    ctx.restore();
  }

  /* ---------- frame ---------- */
  function frame(now) {
    raf = requestAnimationFrame(frame);
    var dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
    if (paused) dt = 0;
    clock += dt;
    var local = clock - phaseStart;

    if (phase === "grid" && local >= settings.gap && next) goSpot(next);
    else if (phase === "grid" && !next) goGrid();
    else if (phase === "spot" && local >= settings.secs + ZOOM * 2) {
      if (previewOnly) { stopShow(); return; }
      goGrid();
    }
    local = clock - phaseStart;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = bgGrad; ctx.fillRect(0, 0, stage.width, stage.height);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (titleCanvas) ctx.drawImage(titleCanvas, 0, 0, W, layout.titleH);

    layout.cells.forEach(function (c) {
      if (phase === "spot" && c.door === cur) {
        ctx.fillStyle = "rgba(255,255,255,.08)"; rr(ctx, c.x, c.y, c.w, c.h, 6); ctx.fill();
        return;
      }
      ctx.drawImage(c.thumb, c.x - c.m, c.y - c.m, c.w + c.m * 2, c.h + c.m * 2);
    });
    // The next door glows just before its turn.
    if (phase === "grid" && next) {
      var gl = smooth(settings.gap - 1.4, settings.gap - 0.3, local), c = cellOf(next);
      if (c && gl > 0) {
        ctx.save(); ctx.globalAlpha = gl * (0.75 + 0.25 * Math.sin(clock * 8));
        ctx.shadowColor = "#ffd23f"; ctx.shadowBlur = 24; ctx.strokeStyle = "#ffd23f"; ctx.lineWidth = Math.max(4, c.w * 0.03);
        rr(ctx, c.x - 6, c.y - 6, c.w + 12, c.h + 12, 10); ctx.stroke(); ctx.restore();
      }
    }

    if (phase === "spot" && cur) {
      var total = settings.secs + ZOOM * 2;
      var p = local < ZOOM ? easeInOut(local / ZOOM) : local > total - ZOOM ? easeInOut((total - local) / ZOOM) : 1;
      var from = cellOf(cur) || { x: W / 2, y: H / 2, w: 1, h: 1 }, to = spotRect(cur);
      var rect = { x: from.x + (to.x - from.x) * p, y: from.y + (to.y - from.y) * p, w: from.w + (to.w - from.w) * p, h: from.h + (to.h - from.h) * p };
      ctx.fillStyle = "rgba(6,12,30," + (0.86 * p) + ")"; ctx.fillRect(0, 0, W, H);
      if (titleCanvas && p > 0) ctx.drawImage(titleCanvas, 0, 0, W, layout.titleH);
      drawSpot(cur, rect, local, dt);
      drawCaption(cur, rect, smooth(0.6, 1, p));
    }
    if (settings.snow) drawSnow(dt);
  }

  /* ---------- start / stop ---------- */
  var pseudoFs = false;
  function fsEl() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function enterFs() {
    var el = document.documentElement, req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req) return;
    try { var p = req.call(el); if (p && p.catch) p.catch(function () {}); } catch (_) {}
  }
  function exitFs() {
    var ex = document.exitFullscreen || document.webkitExitFullscreen;
    if (fsEl() && ex) { try { var p = ex.call(document); if (p && p.catch) p.catch(function () {}); } catch (_) {} }
  }
  function lockScreen() {
    if (!running || !navigator.wakeLock || document.visibilityState !== "visible") return;
    navigator.wakeLock.request("screen").then(function (l) { wakeLock = l; }).catch(function () {});
  }

  function startShow(opts) {
    opts = opts || {};
    if (!showDoors().length) {
      if (!doors.length) addSamples();
      $("status").textContent = "Getting the doors ready... the show starts in a moment.";
      setTimeout(function () { if (showDoors().length) startShow(opts); }, 400);
      return;
    }
    if (opts.fullscreen !== false) enterFs();
    previewOnly = opts.preview || null;
    $("setup").hidden = true; $("show").hidden = false;
    running = true; paused = false; list = []; pos = -1; sparkles = [];
    var go = function () {
      resize();
      if (previewOnly) { goSpot(previewOnly); }
      else { goGrid(); }
      last = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(frame);
    };
    // Wait for the title font so the canvas text is drawn in it.
    var fontsReady = document.fonts && document.fonts.load ? document.fonts.load("900 40px Nunito").catch(function () {}) : Promise.resolve();
    Promise.race([fontsReady, new Promise(function (r) { setTimeout(r, 1500); })]).then(function () { if (running) go(); });
    lockScreen();
    wake();
  }
  function stopShow() {
    if (!running) return;
    running = false; cancelAnimationFrame(raf);
    doors.forEach(function (d) { d.prep = null; });
    cur = next = null;
    if (wakeLock) { try { wakeLock.release(); } catch (_) {} wakeLock = null; }
    exitFs();
    $("show").hidden = true; $("setup").hidden = false;
    updateStatus();
  }

  // Mouse or tap shows the Stop button for a few seconds; otherwise the screen is clean.
  function wake() {
    $("show").classList.add("awake"); clearTimeout(awakeTimer);
    awakeTimer = setTimeout(function () { $("show").classList.remove("awake"); }, 3000);
  }
  $("show").addEventListener("pointermove", wake);
  $("show").addEventListener("pointerdown", wake);
  $("stop").onclick = stopShow;
  $("start").onclick = function () { startShow({}); };
  window.addEventListener("resize", function () { if (running) resize(); });
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") { last = performance.now(); lockScreen(); } });
  window.addEventListener("keydown", function (e) {
    if (!running) return;
    if (e.key === "Escape") { stopShow(); }
    else if (e.key === " ") { paused = !paused; e.preventDefault(); }
    else if (e.key === "ArrowRight") { if (phase === "spot") goGrid(); else if (next) goSpot(next); e.preventDefault(); }
  });

  window.__doors = {
    get doors() { return doors; }, get phase() { return phase; }, get cur() { return cur; }, get clock() { return clock; },
    addSamples: addSamples, startShow: startShow, stopShow: stopShow,
    skip: function (sec) { clock += sec; }, settings: settings
  };
})();
