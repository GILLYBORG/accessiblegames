/* Visual Mixer inputs. Each one becomes the same simple thing: how strong it is right now
   (0 to 1) and where it is on the screen. The looks never need to know which input it was.

   MixInputs.read(dt, S) -> { energy: { touch, hover, switch, move, sound }, points: [{ id, src, x, y, e }] }
   x and y run from 0 to 1 across the screen.

   Privacy: camera frames are shrunk to 64 x 36 and only compared with the one before; the
   microphone is only measured. Nothing is recorded, saved or sent. */
(function () {
  "use strict";
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var energy = { touch: 0, hover: 0, "switch": 0, move: 0, sound: 0 };
  var say = function () {};          // set by the page: shows a message
  var clock = 0;

  // Rises quickly, fades slowly, so nothing ever flickers.
  function ease(now, target, dt, up, down) {
    return now + (target - now) * (1 - Math.exp(-dt / (target > now ? up : down)));
  }
  function wander(seed) {
    var t = clock * 0.45 + seed;
    return { x: 0.5 + 0.34 * Math.sin(t * 0.9) + 0.08 * Math.sin(t * 2.3), y: 0.5 + 0.26 * Math.sin(t * 1.3 + 1) + 0.08 * Math.sin(t * 2.9) };
  }

  /* ---------- Touch, mouse press, eye gaze and mouse moving ---------- */
  var fingers = new Map();           // pointer id -> { x, y }
  var hover = { x: 0.5, y: 0.5, last: -1e9 };
  function at(e) { return { x: clamp(e.clientX / innerWidth, 0, 1), y: clamp(e.clientY / innerHeight, 0, 1) }; }
  function listen(view) {
    view.addEventListener("pointerdown", function (e) {
      fingers.set(e.pointerId, at(e));
      try { view.setPointerCapture(e.pointerId); } catch (_) { /* gone already */ }
    });
    view.addEventListener("pointermove", function (e) {
      if (fingers.has(e.pointerId)) fingers.set(e.pointerId, at(e));
      else if (e.pointerType !== "touch") { var p = at(e); hover.x = p.x; hover.y = p.y; hover.last = performance.now(); }
    });
    ["pointerup", "pointercancel", "lostpointercapture"].forEach(function (n) {
      view.addEventListener(n, function (e) { fingers.delete(e.pointerId); });
    });
    window.addEventListener("blur", function () { fingers.clear(); press.held = false; });
  }

  /* ---------- Switch ---------- */
  var press = { held: false, until: 0, count: 0 };
  function switchDown(seconds) { press.held = true; press.count++; press.until = performance.now() + seconds * 1000; }
  function switchUp() { press.held = false; }

  /* ---------- Body movement (camera) ---------- */
  var MW = 64, MH = 36, GX = 16, GY = 9, CELL = 4;
  var cam = { video: null, stream: null, state: "off", token: 0, prev: null, spots: [], target: 0, lastLook: 0 };
  var small = document.createElement("canvas"); small.width = MW; small.height = MH;
  var sctx = small.getContext("2d", { willReadFrequently: true });
  function camError(err) {
    var n = err && err.name;
    return n === "NotAllowedError" || n === "SecurityError" ? "The camera is blocked for this page. Touch and the switch still work."
      : n === "NotFoundError" ? "No camera was found. Touch and the switch still work."
      : "The camera could not start. Another app may be using it. Touch and the switch still work.";
  }
  function startCam() {
    if (cam.state === "on" || cam.state === "asking") return Promise.resolve(cam.stream);
    var token = ++cam.token;
    cam.state = "asking";
    return CameraChoice.open({ width: { ideal: 640 }, height: { ideal: 360 } }).then(function (stream) {
      if (token !== cam.token) { stream.getTracks().forEach(function (t) { t.stop(); }); return null; }
      cam.stream = stream; cam.state = "on"; cam.prev = null;
      cam.video.srcObject = stream;
      var p = cam.video.play(); if (p && p.catch) p.catch(function () {});
      say("");
      return stream;
    }, function (err) {
      if (token !== cam.token) return null;
      cam.state = "error"; say(camError(err));
      return null;
    });
  }
  function stopCam() {
    cam.token++;
    if (cam.stream) cam.stream.getTracks().forEach(function (t) { t.stop(); });
    cam.stream = null; cam.state = "off"; cam.prev = null; cam.spots = []; cam.target = 0;
    cam.video.srcObject = null;
  }
  // Compare this frame with the last one and find where things moved.
  function lookForMovement(now, S) {
    var v = cam.video;
    if (now - cam.lastLook < 55 || v.readyState < 2 || !v.videoWidth) return;
    cam.lastLook = now;
    sctx.setTransform(S.flip ? -1 : 1, 0, 0, 1, S.flip ? MW : 0, 0);
    // The same crop as the camera picture on the screen, so lights land on the moving hand.
    var f = Math.max(innerWidth / v.videoWidth, innerHeight / v.videoHeight);
    var sw = innerWidth / f, sh = innerHeight / f;
    sctx.drawImage(v, (v.videoWidth - sw) / 2, (v.videoHeight - sh) / 2, sw, sh, 0, 0, MW, MH);
    var d = sctx.getImageData(0, 0, MW, MH).data, n = MW * MH, lum = new Float32Array(n), i, mean = 0;
    for (i = 0; i < n; i++) lum[i] = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11;
    if (!cam.prev) { cam.prev = lum; return; }
    for (i = 0; i < n; i++) mean += lum[i] - cam.prev[i];
    mean /= n;                       // the camera brightening the whole picture is not movement
    var sens = S.moveSens / 100, floor = 34 - 24 * sens, cells = new Float32Array(GX * GY), moved = 0;
    for (i = 0; i < n; i++) {
      var diff = Math.abs(lum[i] - cam.prev[i] - mean);
      if (diff > floor) { moved++; cells[Math.floor((i % MW) / CELL) + GX * Math.floor(Math.floor(i / MW) / CELL)]++; }
    }
    cam.prev = lum;
    var part = moved / n;
    cam.target = part < 0.003 ? 0 : clamp(Math.sqrt(part) * (1.6 + 3 * sens), 0, 1);
    // Up to four busiest places, kept apart from each other.
    var spots = [];
    while (spots.length < 4) {
      var best = -1, most = 2;
      for (i = 0; i < cells.length; i++) if (cells[i] > most) { most = cells[i]; best = i; }
      if (best < 0) break;
      var cx = best % GX, cy = Math.floor(best / GX), sx = 0, sy = 0, sum = 0;
      for (var y = Math.max(0, cy - 1); y <= Math.min(GY - 1, cy + 1); y++) {
        for (var x = Math.max(0, cx - 1); x <= Math.min(GX - 1, cx + 1); x++) {
          var c = cells[x + y * GX];
          sx += (x + 0.5) * c; sy += (y + 0.5) * c; sum += c; cells[x + y * GX] = 0;
        }
      }
      spots.push({ x: sx / sum / GX, y: sy / sum / GY, e: clamp(sum / 40, 0.3, 1) });
    }
    if (spots.length) cam.spots = spots;
  }

  /* ---------- Sound (microphone) ---------- */
  var mic = { state: "off", token: 0, stream: null, ctx: null, src: null, an: null, sink: null, time: null, freq: null, room: -70, pitch: 0.5 };
  function session(recording) {
    if (window.AudioWake) window.AudioWake.recording = recording;
    try { if (navigator.audioSession) navigator.audioSession.type = recording ? "play-and-record" : "playback"; } catch (e) { /* ignore */ }
  }
  function micError(err) {
    var n = err && err.name;
    return n === "NotAllowedError" || n === "SecurityError" ? "The microphone is blocked for this page. Touch and the switch still work."
      : n === "NotFoundError" ? "No microphone was found. Touch and the switch still work."
      : "The microphone could not start. Touch and the switch still work.";
  }
  function startMic() {
    if (mic.state === "on" || mic.state === "asking") return Promise.resolve();
    var AC = window.AudioContext || window.webkitAudioContext, md = navigator.mediaDevices;
    if (!AC || !md || !md.getUserMedia) { mic.state = "error"; say(micError()); return Promise.resolve(); }
    var token = ++mic.token;
    mic.state = "asking";
    session(true);
    try { mic.ctx = mic.ctx || new AC(); mic.ctx.resume(); } catch (e) { /* handled below */ }
    return md.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, video: false }).catch(function (err) {
      if (err && (err.name === "NotAllowedError" || err.name === "SecurityError")) throw err;
      return md.getUserMedia({ audio: true, video: false });
    }).then(function (stream) {
      if (token !== mic.token) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      mic.stream = stream;
      mic.src = mic.ctx.createMediaStreamSource(stream);
      mic.an = mic.ctx.createAnalyser(); mic.an.fftSize = 2048; mic.an.smoothingTimeConstant = 0.5;
      mic.sink = mic.ctx.createGain(); mic.sink.gain.value = 0;   // Safari only measures sound that goes somewhere
      mic.src.connect(mic.an); mic.an.connect(mic.sink); mic.sink.connect(mic.ctx.destination);
      mic.time = new Uint8Array(mic.an.fftSize); mic.freq = new Uint8Array(mic.an.frequencyBinCount);
      mic.room = -70; mic.state = "on";
      say("");
    }).catch(function (err) {
      if (token !== mic.token) return;
      if (mic.stream) mic.stream.getTracks().forEach(function (t) { t.stop(); });
      mic.stream = null; mic.state = "error"; session(false); say(micError(err));
    });
  }
  function stopMic() {
    mic.token++;
    [mic.src, mic.an, mic.sink].forEach(function (n) { try { if (n) n.disconnect(); } catch (e) { /* ignore */ } });
    if (mic.stream) mic.stream.getTracks().forEach(function (t) { t.stop(); });
    if (mic.state !== "off") session(false);
    mic.stream = mic.src = mic.an = mic.sink = null; mic.state = "off";
  }
  function hear(dt, S) {
    if (mic.state !== "on") return 0;
    var t = mic.time, sum = 0, i;
    mic.an.getByteTimeDomainData(t);
    for (i = 0; i < t.length; i++) { var s = (t[i] - 128) / 128; sum += s * s; }
    var db = 10 * Math.log10(sum / t.length + 1e-8);
    // Slowly learn how loud the room is, so a fan or a hum does not count.
    mic.room += (db - mic.room) * (db < mic.room ? Math.min(1, dt * 2) : Math.min(1, dt * 0.03));
    mic.room = Math.min(mic.room, -30);
    var level = clamp((db - Math.max(mic.room + 6, -34 - S.soundSens * 0.35)) / 24, 0, 1);
    if (level > 0.05) {              // low sounds go left, high sounds go right
      mic.an.getByteFrequencyData(mic.freq);
      var hz = mic.ctx.sampleRate / mic.an.fftSize, peak = 0, where = 0;
      for (i = Math.ceil(80 / hz); i * hz < 2000; i++) if (mic.freq[i] > peak) { peak = mic.freq[i]; where = i * hz; }
      if (where) mic.pitch = ease(mic.pitch, clamp(Math.log(where / 90) / Math.log(14), 0, 1), dt, 0.15, 0.15);
    }
    return Math.sqrt(level);
  }

  /* ---------- All together ---------- */
  function read(dt, S) {
    var now = performance.now(), points = [], w;
    clock += dt;
    var on = S.inputs;

    energy.touch = ease(energy.touch, on.touch && fingers.size ? 1 : 0, dt, 0.12, 0.7);
    if (on.touch) fingers.forEach(function (p, id) { points.push({ id: "touch" + id, src: "touch", x: p.x, y: p.y, e: 1 }); });

    var looking = on.hover && now - hover.last < 700;
    energy.hover = ease(energy.hover, looking ? 0.85 : 0, dt, 0.2, 0.8);
    if (looking) points.push({ id: "hover", src: "hover", x: hover.x, y: hover.y, e: 0.85 });

    var pressed = on["switch"] && (press.held || now < press.until);
    energy["switch"] = ease(energy["switch"], pressed ? 1 : 0, dt, 0.15, 0.9);
    if (pressed) { w = wander(press.count * 1.7); points.push({ id: "switch" + press.count, src: "switch", x: w.x, y: w.y, e: 1 }); }

    if (on.move && cam.state === "on") lookForMovement(now, S); else { cam.target = 0; cam.spots = []; }
    energy.move = ease(energy.move, cam.target, dt, 0.12, 0.6);
    if (cam.target > 0) cam.spots.forEach(function (p, i) { points.push({ id: "move" + i, src: "move", x: p.x, y: p.y, e: p.e }); });

    var heard = on.sound ? hear(dt, S) : 0;
    energy.sound = ease(energy.sound, heard, dt, 0.08, 0.5);
    if (heard > 0.08) { w = wander(3); points.push({ id: "sound", src: "sound", x: 0.1 + 0.8 * mic.pitch, y: w.y, e: heard }); }

    return { energy: energy, points: points };
  }

  window.MixInputs = {
    init: function (o) { say = o.say; cam.video = o.video; listen(o.view); },
    read: read, wander: wander,
    switchDown: switchDown, switchUp: switchUp,
    startCam: startCam, stopCam: stopCam, startMic: startMic, stopMic: stopMic,
    camOn: function () { return cam.state === "on" && cam.video.readyState >= 2; },
    states: function () { return { cam: cam.state, mic: mic.state }; }
  };
})();
