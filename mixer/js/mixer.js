/* Visual Mixer: inputs (touch, eye gaze, switch, movement, sound) drive looks (sparkles, ripples,
   curtains, bubbles, a picture) through four links the adult can change. A mix is only its settings,
   so it lives in the address: refresh keeps it and the link shares it. Pictures are never in the link.

   To add a ready-made mix: add it to MIXES and put a 640 x 360 picture in mixes/<id>.jpg.
   Test hook: window.__mixer */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var all = function (sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); };
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var IN = window.MixInputs, LOOKS = window.MixLooks;
  var params = new URLSearchParams(location.search);

  /* ---------- A mix ---------- */
  var SOURCES = ["touch", "hover", "switch", "move", "sound"];
  var SOURCE_NAMES = { any: "Anything", touch: "Touch or mouse press", hover: "Eye gaze or mouse moving", "switch": "Switch", move: "Body movement", sound: "Sound", none: "Nothing" };
  var LINKS = { more: "More shapes and light", size: "Bigger", speed: "Faster", colour: "Changes colour" };
  var NUMS = { press: [1, 10], moveSens: [0, 100], soundSens: [0, 100], rest: [0, 100], trails: [0, 100] };
  var MIRRORS = ["0", "4", "6", "8", "12"];
  var FLAGS = ["showcam", "flip", "calm", "notes"];
  // Touch and the switch stay on in every ready-made mix, so it still works if the camera or microphone does not.
  var BASE = { inputs: "touch.hover.switch", looks: "sparkles.ripples", press: 3, moveSens: 50, soundSens: 50, rest: 10, trails: 50,
    mirrors: "0", colours: "rainbow", showcam: false, flip: true, calm: false, notes: false,
    more: "any-80", size: "any-40", speed: "any-40", colour: "any-30" };
  var MIXES = {
    sparkle: { name: "Sparkle touch", about: "Touch, look or press" },
    dance: { name: "Dancing sparkles", about: "Move your body (camera)", inputs: "touch.switch.move", looks: "sparkles", showcam: true, trails: 65 },
    sing: { name: "Sing the lights", about: "Sing, hum or clap (microphone)", inputs: "touch.switch.sound", looks: "aurora", colours: "northern", rest: 10, size: "sound-70" },
    bubbles: { name: "Bubble switch", about: "Press a switch or touch", inputs: "touch.switch", looks: "bubbles.ripples", colours: "ocean", press: 4, rest: 0 },
    mirrors: { name: "Magic mirrors", about: "Touch, look or press", mirrors: "8", trails: 75, colours: "sunset", rest: 15 },
    picture: { name: "Wake the picture", about: "Make a sound or press (microphone)", inputs: "touch.switch.sound", looks: "picture", rest: 0, size: "any-60" }
  };
  var S = {};

  // Settings come from links that anyone can type, so every value is checked.
  function load(get) {
    var pick = function (k, ok) { var v = get(k); return v !== null && v !== undefined && ok(String(v)) ? String(v) : String(BASE[k]); };
    var set = function (str, allowed) { var o = {}; allowed.forEach(function (k) { o[k] = str.split(".").indexOf(k) >= 0; }); return o; };
    var N = {};
    N.inputs = set(pick("inputs", function () { return true; }), SOURCES);
    N.looks = set(pick("looks", function (v) { return v.split(".").some(function (k) { return LOOKS.order.indexOf(k) >= 0; }); }), LOOKS.order);
    Object.keys(NUMS).forEach(function (k) {
      var v = get(k), n = v === null || v === undefined || v === "" ? NaN : Number(v);
      N[k] = isFinite(n) ? Math.round(clamp(n, NUMS[k][0], NUMS[k][1])) : BASE[k];
    });
    N.mirrors = Number(pick("mirrors", function (v) { return MIRRORS.indexOf(v) >= 0; }));
    N.colours = pick("colours", function (v) { return LOOKS.palettes.indexOf(v) >= 0; });
    FLAGS.forEach(function (k) { var v = get(k); N[k] = v === null || v === undefined ? BASE[k] : v === true || v === "1"; });
    N.links = {};
    Object.keys(LINKS).forEach(function (k) {
      var m = pick(k, function (v) { var p = /^([a-z]+)-(\d{1,3})$/.exec(v); return !!p && Object.prototype.hasOwnProperty.call(SOURCE_NAMES, p[1]); }).split("-");
      N.links[k] = { from: m[0], amount: clamp(Number(m[1]), 0, 100) };
    });
    return N;
  }
  function names(o) { return Object.keys(o).filter(function (k) { return o[k]; }).join("."); }
  function address() {
    var q = new URLSearchParams();
    q.set("inputs", names(S.inputs)); q.set("looks", names(S.looks));
    Object.keys(NUMS).concat(["mirrors", "colours"]).forEach(function (k) { if (String(S[k]) !== String(BASE[k])) q.set(k, S[k]); });
    FLAGS.forEach(function (k) { if (S[k] !== BASE[k]) q.set(k, S[k] ? "1" : "0"); });
    Object.keys(LINKS).forEach(function (k) { var v = S.links[k].from + "-" + S.links[k].amount; if (v !== BASE[k]) q.set(k, v); });
    return location.origin + location.pathname + "?" + q.toString();
  }
  var saveTimer = 0;
  function changed() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { try { history.replaceState(null, "", address()); } catch (e) { /* ignore */ } }, 500);
    $("share-link").hidden = true;
    $("btn-share").textContent = "Copy the link";
    paintPanel();
  }

  /* ---------- Messages ---------- */
  var sayTimer = 0;
  function say(text) {
    $("status").textContent = text || "";
    clearTimeout(sayTimer);
    if (text) sayTimer = setTimeout(function () { $("status").textContent = ""; }, 9000);
  }

  /* ---------- Camera and microphone follow the tick boxes ---------- */
  var started = false, camChoice = null;
  function syncDevices() {
    var live = started && !document.hidden;
    if (live && S.inputs.move) IN.startCam().then(function (s) { if (s && camChoice) camChoice.refresh(s); }); else IN.stopCam();
    if (live && S.inputs.sound) IN.startMic(); else IN.stopMic();
  }
  document.addEventListener("visibilitychange", function () { if (started) { syncDevices(); stayAwake(); } });
  // A projector or iPad should not go to sleep in the middle.
  function stayAwake() {
    if (started && !document.hidden && navigator.wakeLock) navigator.wakeLock.request("screen").catch(function () {});
  }

  /* ---------- Soft notes: one gentle note when something wakes up ---------- */
  var ac = null, lastNote = 0, wasAwake = false, NOTES = [261.6, 293.7, 329.6, 392, 440, 523.3, 587.3, 659.3];
  function note(x) {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      ac = ac || new AC();
      var t = ac.currentTime + 0.02, f = NOTES[clamp(Math.floor(x * NOTES.length), 0, NOTES.length - 1)];
      [[1, 0.16], [2, 0.05]].forEach(function (h) {
        var o = ac.createOscillator(), g = ac.createGain();
        o.frequency.value = f * h[0];
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(h[1], t + 0.04); g.gain.exponentialRampToValueAtTime(0.0005, t + 1.8);
        o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 1.9);
      });
    } catch (e) { /* no sound */ }
  }
  function maybeNote(points, now) {
    var awake = points.length > 0;
    // A new note when it wakes up, then a slow tune while it keeps going.
    if (S.notes && !S.inputs.sound && awake && now - lastNote > (wasAwake ? 900 : 250)) { lastNote = now; note(points[0].x); }
    wasAwake = awake;
  }

  /* ---------- Drawing ---------- */
  var view = $("view"), vctx = view.getContext("2d", { alpha: false });
  var stage = document.createElement("canvas"), sctx = stage.getContext("2d", { alpha: false });
  var running = {}, quality = 1, slow = 0, base = 0, drive = { more: 0, size: 0, speed: 0, colour: 0 };
  LOOKS.order.forEach(function (k) { running[k] = LOOKS.make[k](); });

  function layout() {
    var css = Math.min(1280, innerWidth * Math.min(window.devicePixelRatio || 1, 2)) * quality;
    var w = Math.max(320, Math.round(css)), h = Math.max(180, Math.round(w * innerHeight / Math.max(1, innerWidth)));
    if (h > 1280) { w = Math.round(w * 1280 / h); h = 1280; }
    if (view.width !== w || view.height !== h) { view.width = w; view.height = h; }
    // In the mirrors everything is painted on a square big enough to turn right round.
    var d = Math.min(1000, Math.ceil(Math.hypot(w, h)));
    if (S.mirrors && stage.width !== d) { stage.width = stage.height = d; }
  }
  addEventListener("resize", layout);

  // Where a point on the screen is on the picture being mirrored: folded into the one real slice.
  function toStage(p) {
    var W = view.width, H = view.height;
    if (!S.mirrors) return { id: p.id, e: p.e, x: p.x * W, y: p.y * H };
    var D = stage.width, k = D / Math.hypot(W, H), dx = (p.x - 0.5) * W * k, dy = (p.y - 0.5) * H * k;
    var a = Math.PI * 2 / S.mirrors, r = Math.hypot(dx, dy), th = Math.atan2(dy, dx);
    th = ((th % (2 * a)) + 2 * a) % (2 * a); if (th > a) th = 2 * a - th;
    return { id: p.id, e: p.e, x: D / 2 + Math.cos(th) * r, y: D / 2 + Math.sin(th) * r };
  }
  function drawMirrors() {
    var W = view.width, H = view.height, n = S.mirrors, a = Math.PI * 2 / n, R = Math.hypot(W, H) / 2, seam = 0.004;
    for (var i = 0; i < n; i++) {
      vctx.save();
      vctx.translate(W / 2, H / 2); vctx.rotate(i * a);
      if (i % 2) { vctx.rotate(a); vctx.scale(1, -1); }
      vctx.beginPath(); vctx.moveTo(0, 0); vctx.arc(0, 0, R + 2, -seam, a + seam); vctx.closePath(); vctx.clip();
      vctx.drawImage(stage, -R, -R, R * 2, R * 2);
      vctx.restore();
    }
  }
  function drawCamera(ctx, W, H) {
    var v = $("cam"), f = Math.max(W / v.videoWidth, H / v.videoHeight), w = v.videoWidth * f, h = v.videoHeight * f;
    ctx.save();
    if (S.flip) { ctx.translate(W, 0); ctx.scale(-1, 1); }
    ctx.globalAlpha = 0.45; ctx.drawImage(v, (W - w) / 2, (H - h) / 2, w, h);
    ctx.restore();
  }

  function energyFrom(from, energy) {
    if (from === "none") return 0;
    if (from !== "any") return energy[from];
    return SOURCES.reduce(function (m, k) { return Math.max(m, energy[k]); }, 0);
  }
  function render(dt) {
    var got = IN.read(dt, S), rest = S.rest / 100, k;
    for (k in drive) drive[k] = S.links[k].amount / 100 * energyFrom(S.links[k].from, got.energy);
    // Each look listens to whichever input "More" is linked to; the others can still change size, speed and colour.
    var from = S.links.more.from;
    var points = got.points.filter(function (p) { return from === "any" || p.src === from; });
    maybeNote(points, performance.now());
    if (!points.length && rest > 0) { var w = IN.wander(9); points = [{ id: "rest", x: w.x, y: w.y, e: 0.6 }]; }
    base = (base + dt * 0.012) % 1;
    var soft = S.calm ? 0.65 : 1;
    var P = { more: clamp(Math.max(rest * 0.6, drive.more), 0, 1) * soft, size: clamp(0.25 + drive.size * 0.75, 0, 1), speed: clamp(0.2 + drive.speed * 0.8, 0, 1) * soft,
      colour: base + drive.colour * 0.6, calm: S.calm, trails: S.trails / 100 };

    var ctx = S.mirrors ? sctx : vctx, W = S.mirrors ? stage.width : view.width, H = S.mirrors ? stage.height : view.height;
    ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1;
    ctx.fillStyle = S.colours === "contrast" ? "#000" : "#070b1a"; ctx.fillRect(0, 0, W, H);
    if (S.showcam && S.inputs.move && IN.camOn() && $("cam").videoWidth) drawCamera(ctx, W, H);
    var placed = points.map(toStage);
    LOOKS.order.forEach(function (name) {
      if (!S.looks[name]) return;
      running[name].step(dt, P, placed, W, H);
      running[name].draw(ctx, P, W, H, !!S.mirrors);
    });
    if (S.mirrors) drawMirrors();
    return got;
  }

  var last = 0, meterAt = 0, paused = false, meters = all("[data-meter]");
  function frame(now) {
    requestAnimationFrame(frame);
    if (paused) { last = now; return; }
    var gap = now - last, dt = clamp(gap / 1000, 0.001, 0.1); last = now;
    var got = render(dt);
    // A slow Chromebook draws fewer dots rather than falling behind.
    if (gap < 500) slow += (gap - slow) * 0.03;
    if (slow > 34 && quality > 0.5) { quality *= 0.8; slow = 20; layout(); }
    if (now - meterAt > 90 && !$("panel-settings").hidden) {
      meterAt = now;
      meters.forEach(function (m) { m.style.setProperty("--v", got.energy[m.dataset.meter].toFixed(2)); });
    }
  }

  /* ---------- The panel ---------- */
  function build() {
    Object.keys(MIXES).forEach(function (id) {
      var m = MIXES[id], b = document.createElement("button"), c = document.createElement("button");
      b.type = c.type = "button"; b.className = "btn"; b.textContent = m.name;
      b.addEventListener("click", function () { useMix(id); });
      $("mix-buttons").appendChild(b);
      c.className = "mix"; c.dataset.mix = id;
      c.innerHTML = '<img src="mixes/' + id + '.jpg" alt="" width="640" height="360"><b>' + m.name + "</b><span>" + m.about + "</span>";
      c.addEventListener("click", function () { useMix(id); begin(); });
      $("start-mixes").appendChild(c);
    });
    LOOKS.order.slice().reverse().forEach(function (k) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "btn"; b.dataset.lookButton = k; b.textContent = LOOKS.names[k];
      b.addEventListener("click", function () { S.looks[k] = !S.looks[k]; running[k].reset(); changed(); });
      $("look-buttons").appendChild(b);
    });
    Object.keys(LINKS).forEach(function (k) {
      var d = document.createElement("div"); d.className = "link";
      d.innerHTML = '<label class="field">' + LINKS[k] + ' <select data-link="' + k + '"></select></label><input type="range" min="0" max="100" step="5" data-amount="' + k + '" aria-label="' + LINKS[k] + ': how strongly">';
      var s = d.querySelector("select");
      Object.keys(SOURCE_NAMES).forEach(function (n) { var o = document.createElement("option"); o.value = n; o.textContent = SOURCE_NAMES[n]; s.appendChild(o); });
      s.addEventListener("change", function () { S.links[k].from = s.value; changed(); });
      d.querySelector("input").addEventListener("input", function (e) { S.links[k].amount = Number(e.target.value); changed(); });
      $("links").appendChild(d);
    });
    all("[data-in]").forEach(function (el) { el.addEventListener("change", function () { S.inputs[el.dataset.in] = el.checked; changed(); syncDevices(); }); });
    all("[data-num]").forEach(function (el) { el.addEventListener("input", function () { S[el.dataset.num] = Number(el.value); changed(); }); });
    all("[data-flag]").forEach(function (el) { el.addEventListener("change", function () { S[el.dataset.flag] = el.checked; changed(); }); });
    all("[data-pick]").forEach(function (el) {
      el.addEventListener("change", function () {
        if (el.dataset.pick === "mirrors") { S.mirrors = Number(el.value); freshStage(); } else { S.colours = el.value; LOOKS.setPalette(S.colours); }
        changed();
      });
    });
    $("set-picture").addEventListener("change", function (e) {
      var f = e.target.files && e.target.files[0]; e.target.value = "";
      if (f) LOOKS.setPicture(f, function (ok) { say(ok ? "Your picture is in the mix." : "That file could not be opened as a picture."); });
    });
  }
  function freshStage() { layout(); LOOKS.order.forEach(function (k) { running[k].reset(); }); }
  function paintPanel() {
    all("[data-in]").forEach(function (el) { el.checked = S.inputs[el.dataset.in]; });
    all("[data-for]").forEach(function (el) { el.hidden = !S.inputs[el.dataset.for]; });
    all("[data-look]").forEach(function (el) { el.hidden = !S.looks[el.dataset.look]; });
    all("[data-look-button]").forEach(function (el) { el.setAttribute("aria-pressed", String(S.looks[el.dataset.lookButton])); });
    all("[data-num]").forEach(function (el) {
      el.value = S[el.dataset.num];
      el.closest("label").querySelector("output").textContent = S[el.dataset.num] + (el.dataset.unit || "%");
    });
    all("[data-flag]").forEach(function (el) { el.checked = S[el.dataset.flag]; });
    all("[data-pick]").forEach(function (el) { el.value = String(S[el.dataset.pick]); });
    all("[data-link]").forEach(function (el) { el.value = S.links[el.dataset.link].from; });
    all("[data-amount]").forEach(function (el) { el.value = S.links[el.dataset.amount].amount; });
    $("notes-help").hidden = !(S.notes && S.inputs.sound);
  }
  function useMix(id) {
    var m = MIXES[id], calm = S.calm;
    S = load(function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; });
    S.calm = calm;                    // Calm is about the student, so it stays on between mixes
    LOOKS.setPalette(S.colours); freshStage(); changed(); syncDevices();
  }

  function openPanel(open) {
    $("panel-settings").hidden = !open;
    $("btn-setup").setAttribute("aria-expanded", String(open));
    $("btn-setup").style.visibility = $("btn-fs").style.visibility = open ? "hidden" : "";
    (open ? $("btn-close") : $("btn-setup")).focus({ preventScroll: true });
    if (!open) $("btn-setup").blur();  // so the next switch press goes to the mix, not the button
  }
  $("btn-setup").addEventListener("click", function () { openPanel(true); });
  $("btn-close").addEventListener("click", function () { openPanel(false); });

  $("btn-share").addEventListener("click", function () {
    var link = address(), box = $("share-link");
    var byHand = function () { box.hidden = false; box.value = link; box.focus(); box.select(); $("btn-share").textContent = "Copy this link:"; };
    if (!navigator.clipboard || !navigator.clipboard.writeText) return byHand();
    navigator.clipboard.writeText(link).then(function () { $("btn-share").textContent = "Copied"; say("Link copied."); }, byHand);
  });

  /* ---------- Switch, keyboard and full screen ---------- */
  var isPress = function (e) { return e.code === "Space" || e.key === "Enter"; };
  addEventListener("keydown", function (e) {
    if (e.key === "Escape") { if (pseudoFs) exitFs(); else if (!$("panel-settings").hidden) openPanel(false); return; }
    if (!isPress(e) || !started) return;
    if (e.target.closest && e.target.closest("button, a, input, select, #panel-settings, [class^='fsl'], [class^='fsw']")) return;
    e.preventDefault();
    if (!e.repeat && S.inputs["switch"]) IN.switchDown(S.press);
  });
  addEventListener("keyup", function (e) { if (isPress(e)) IN.switchUp(); });

  var pseudoFs = false;
  var fsEl = function () { return document.fullscreenElement || document.webkitFullscreenElement; };
  function updateFs() { document.body.classList.toggle("is-fullscreen", !!(fsEl() || pseudoFs)); layout(); }
  function enterFs() {
    var el = document.documentElement, req = el.requestFullscreen || el.webkitRequestFullscreen;
    var fallback = function () { pseudoFs = true; updateFs(); };
    if (!req) return fallback();
    try { var p = req.call(el); if (p && p.catch) p.catch(fallback); } catch (e) { fallback(); }
  }
  function exitFs() {
    if (pseudoFs) { pseudoFs = false; updateFs(); return; }
    var ex = document.exitFullscreen || document.webkitExitFullscreen;
    if (fsEl() && ex) { var p = ex.call(document); if (p && p.catch) p.catch(function () {}); }
  }
  $("btn-fs").addEventListener("click", function () { enterFs(); $("btn-fs").blur(); });
  $("btn-exitfs").addEventListener("click", function () { exitFs(); $("btn-exitfs").blur(); });
  document.addEventListener("fullscreenchange", updateFs);
  document.addEventListener("webkitfullscreenchange", updateFs);
  var cursorTimer = 0;
  addEventListener("pointermove", function () {   // hide a still mouse pointer on the projector
    document.body.classList.remove("idle-cursor"); clearTimeout(cursorTimer);
    cursorTimer = setTimeout(function () { document.body.classList.add("idle-cursor"); }, 3000);
  });

  /* ---------- Start ---------- */
  function begin() {
    started = true;
    document.body.classList.remove("choosing");
    $("start").hidden = true;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    syncDevices(); stayAwake();
  }
  build();
  IN.init({ view: view, video: $("cam"), say: say });
  camChoice = CameraChoice.attach({ select: $("set-camera"), onChange: function () { IN.stopCam(); syncDevices(); } });
  S = load(function (k) { return params.get(k); });
  if (!params.has("calm") && window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) S.calm = true;
  LOOKS.setPalette(S.colours);
  layout(); paintPanel();
  document.body.classList.add("choosing");
  if (params.has("looks") || params.has("inputs")) {   // opened from a shared link
    var uses = SOURCES.filter(function (k) { return S.inputs[k]; }).map(function (k) { return SOURCE_NAMES[k].toLowerCase(); });
    $("shared-uses").textContent = uses.length ? "This mix answers to: " + uses.join(", ") + "." : "This mix plays on its own.";
    $("start-shared").hidden = false; $("start-choose").hidden = true;
    $("btn-go").addEventListener("click", begin);
    $("btn-go").focus();                // a switch press starts it
  }
  requestAnimationFrame(frame);

  window.__mixer = { get S() { return S; }, useMix: useMix, begin: begin, address: address, inputs: IN, drive: drive, looks: running,
    // Draw exact moments: stop the clock, then step it.
    pause: function (on) { paused = on; }, step: function (dt) { return render(dt); }, get quality() { return quality; } };
})();
