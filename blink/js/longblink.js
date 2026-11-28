/* LongBlink: a reusable "long blink = yes" detector that uses the device camera.

   How it works
   - The camera picture goes into Google's MediaPipe Face Landmarker, which runs inside the
     browser. It gives an "eyes closed" score for each video frame. The picture itself is
     never recorded, saved or sent anywhere. Only a few numbers (the settings and the
     calibration levels) are remembered on this device.
   - A yes is counted only when the eyes stay closed for the hold time (1 second by default).
     Normal blinks are much shorter, so they are ignored.
   - Head movement (for example from dystonia) can make the eyes look closed for a moment.
     The movement guard does not count a closed-eyes moment while the head is moving fast,
     has just moved, or is turned or tipped far from where it was during calibration.
   - After a yes, the eyes must open again before another yes can be counted.

   Use in a game (classic script, no build step):
     <script src="../blink/js/longblink.js"></script>
     var blink = LongBlink.create({
       video: someVideoElement,            // optional: shows the camera preview
       onYes: function (e) { ... },        // a long blink happened
       onUpdate: function (s) { ... },     // every frame: s.face, s.level (0 open..1 closed), s.threshold, s.hold (0..1), s.phase, s.note
       onStatus: function (text, kind) {}  // "loading", "ready", "error", "stopped"
     });
     blink.start();    // must follow a tap the first time on iPad (camera permission)
     blink.pause(true); blink.stop();
   Settings and calibration are shared by every game on the site (localStorage "ag-long-blink"). */
(function () {
  "use strict";

  var KEY = "ag-long-blink";
  var SCRIPT_URL = (document.currentScript && document.currentScript.src) || location.href;
  var BASE = new URL("../vendor/", SCRIPT_URL).href;

  var DEFAULTS = {
    hold: 1.0,           // seconds the eyes must stay closed
    sensitivity: 5,      // 1 (eyes must be fully shut) .. 10 (half closed is enough)
    eyes: "both",        // "both" | "left" | "right" (left / right of the picture on screen)
    guard: "gentle",     // head movement guard: "off" | "gentle" | "strict"
    gap: 1.5,            // seconds after a yes before another can count
    sound: true,
    volume: 70,
    showVideo: true,
    camera: "",          // chosen camera deviceId ("" = front camera)
    calib: null          // { blend:{open,closed}, earL:{open,closed}, earR:{open,closed}, pose:{yaw,pitch,roll}, at }
  };
  // Movement guard limits. speed: face widths per second. turn: degrees per second.
  // yaw/pitch: degrees away from the calibrated head position. settle: ms after a big movement.
  var GUARDS = {
    off:    { speed: Infinity, turn: Infinity, yaw: Infinity, pitch: Infinity, settle: 0 },
    gentle: { speed: 0.9, turn: 70, yaw: 32, pitch: 24, settle: 250 },
    strict: { speed: 0.45, turn: 35, yaw: 20, pitch: 14, settle: 450 }
  };
  // Without calibration, typical levels.
  var TYPICAL = { blend: { open: 0.05, closed: 0.62 }, earL: { open: 0.30, closed: 0.10 }, earR: { open: 0.30, closed: 0.10 } };

  function loadSettings() {
    var s = {};
    try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { s = {}; }
    return Object.assign({}, DEFAULTS, s);
  }
  function saveSettings(s) {
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* private mode: settings just won't be remembered */ }
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function median(a) { if (!a.length) return NaN; var b = a.slice().sort(function (x, y) { return x - y; }); var m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; }
  function quantile(a, q) { if (!a.length) return NaN; var b = a.slice().sort(function (x, y) { return x - y; }); return b[clamp(Math.round(q * (b.length - 1)), 0, b.length - 1)]; }
  function isSafari() { var ua = navigator.userAgent; return /Safari/.test(ua) && !/Chrome|Chromium|CriOS|Edg|Android/.test(ua) || /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); }

  /* ---- Face measurements from one MediaPipe result ---- */
  function dist(a, b) { var dx = a.x - b.x, dy = a.y - b.y; return Math.sqrt(dx * dx + dy * dy); }
  // Eye openness (height / width). Uses two lid pairs per eye.
  function ear(lm, c1, c2, t1, b1, t2, b2) {
    var w = dist(lm[c1], lm[c2]); if (!w) return NaN;
    return (dist(lm[t1], lm[b1]) + dist(lm[t2], lm[b2])) / (2 * w);
  }
  function poseFrom(matrix) {
    if (!matrix || !matrix.data || matrix.data.length < 16) return null;
    var m = matrix.data; // column-major 4x4
    var r = function (i, j) { return m[j * 4 + i]; };
    var deg = 180 / Math.PI;
    return {
      yaw: Math.atan2(-r(2, 0), Math.sqrt(r(2, 1) * r(2, 1) + r(2, 2) * r(2, 2))) * deg,
      pitch: Math.atan2(r(2, 1), r(2, 2)) * deg,
      roll: Math.atan2(r(1, 0), r(0, 0)) * deg
    };
  }
  function measure(res) {
    if (!res || !res.faceLandmarks || !res.faceLandmarks.length) return null;
    var lm = res.faceLandmarks[0];
    var bl = 0, br = 0;
    var cats = res.faceBlendshapes && res.faceBlendshapes[0] && res.faceBlendshapes[0].categories;
    if (cats) cats.forEach(function (c) {
      if (c.categoryName === "eyeBlinkLeft") bl = c.score;
      else if (c.categoryName === "eyeBlinkRight") br = c.score;
    });
    // Eye corners: 33/133 and 362/263. Lids: 159/145, 158/153 and 386/374, 385/380.
    var eA = ear(lm, 33, 133, 159, 145, 158, 153), eB = ear(lm, 362, 263, 386, 374, 385, 380);
    var aLeft = (lm[33].x + lm[133].x) < (lm[362].x + lm[263].x); // is eye A on the left of the camera picture?
    // The preview is shown mirrored, like a mirror. "left" means the left of the picture on screen,
    // which is the right of the camera picture.
    var earLeftScreen = aLeft ? eB : eA, earRightScreen = aLeft ? eA : eB;
    var w = dist(lm[234], lm[454]) || 0.0001;
    return {
      blend: (bl + br) / 2,
      earL: earLeftScreen, earR: earRightScreen,
      cx: lm[1].x, cy: lm[1].y, w: w,
      pose: poseFrom(res.facialTransformationMatrixes && res.facialTransformationMatrixes[0])
    };
  }

  /* ---- MediaPipe loading (shared by every detector on the page) ---- */
  var landmarkerPromise = null;
  function loadLandmarker() {
    if (landmarkerPromise) return landmarkerPromise;
    landmarkerPromise = import(BASE + "mediapipe/vision_bundle.mjs").then(function (vision) {
      return vision.FilesetResolver.forVisionTasks(BASE + "mediapipe/wasm").then(function (files) {
        function make(delegate) {
          return vision.FaceLandmarker.createFromOptions(files, {
            baseOptions: { modelAssetPath: BASE + "face_landmarker.task", delegate: delegate },
            runningMode: "VIDEO",
            numFaces: 1,
            outputFaceBlendshapes: true,
            outputFacialTransformationMatrixes: true,
            minFaceDetectionConfidence: 0.5,
            minFacePresenceConfidence: 0.5,
            minTrackingConfidence: 0.5
          });
        }
        // The GPU is faster on Chromebooks. Safari on iPad is more reliable on the CPU.
        if (isSafari()) return make("CPU");
        return make("GPU").catch(function () { return make("CPU"); });
      });
    });
    landmarkerPromise.catch(function () { landmarkerPromise = null; });
    return landmarkerPromise;
  }

  function create(opts) {
    opts = opts || {};
    var settings = loadSettings();
    var video = opts.video || document.createElement("video");
    video.setAttribute("playsinline", ""); video.setAttribute("muted", ""); video.muted = true; video.autoplay = true;
    var stream = null, landmarker = null, running = false, paused = false, raf = 0, lastVideoTime = -1, lastTs = 0;
    var collector = null;

    // Detector state
    var st = {
      face: false, level: 0, raw: 0, threshold: 0.5, hold: 0, phase: "off", note: "",
      moving: false, offPose: false, yesCount: 0
    };
    var smooth = null, prev = null, speedE = 0, turnE = 0, lastBigMove = -1e9;
    var holdStart = 0, holdSpoiled = "", dipStart = 0, needOpen = false, openSince = 0, lastYes = -1e9, faceLostAt = 0;

    function status(text, kind) { if (opts.onStatus) opts.onStatus(text, kind || "info"); }
    function levels(sig) {
      var c = settings.calib && settings.calib[sig];
      return c && isFinite(c.open) && isFinite(c.closed) && Math.abs(c.closed - c.open) > 0.01 ? c : TYPICAL[sig];
    }
    function signal() { return settings.eyes === "left" ? "earL" : settings.eyes === "right" ? "earR" : "blend"; }
    function normalize(sig, v) { var c = levels(sig); return clamp((v - c.open) / (c.closed - c.open), 0, 1); }
    function threshold() { return clamp(0.78 - (settings.sensitivity - 1) * 0.05, 0.25, 0.85); }
    function guard() { return GUARDS[settings.guard] || GUARDS.gentle; }

    function step(m, t) {
      var g = guard(), thr = threshold(), reopen = thr * 0.6;
      st.threshold = thr;
      if (collector) collector.push(m);
      if (!m) {
        if (st.face) faceLostAt = t;
        st.face = false; st.level = 0; st.hold = 0; prev = null; smooth = null;
        if (holdStart) { holdStart = 0; }
        needOpen = false;
        st.phase = paused ? "paused" : "noface"; st.note = "Looking for a face";
        return;
      }
      if (!st.face) lastBigMove = t; // treat a face that just came back as "just moved"
      st.face = true;
      var sig = signal();
      var raw = m[sig];
      if (!isFinite(raw)) raw = m.blend, sig = "blend";
      var lvl = normalize(sig, raw);
      smooth = smooth === null ? lvl : smooth * 0.45 + lvl * 0.55;
      st.raw = raw; st.level = smooth;

      // Head movement
      if (prev) {
        var dt = Math.max(1, t - prev.t) / 1000;
        var sp = Math.sqrt(Math.pow(m.cx - prev.cx, 2) + Math.pow(m.cy - prev.cy, 2)) / m.w / dt;
        var tu = 0;
        if (m.pose && prev.pose) tu = Math.max(Math.abs(m.pose.yaw - prev.pose.yaw), Math.abs(m.pose.pitch - prev.pose.pitch), Math.abs(m.pose.roll - prev.pose.roll)) / dt;
        var a = Math.min(1, dt / 0.15);
        speedE += (sp - speedE) * a; turnE += (tu - turnE) * a;
      }
      prev = { t: t, cx: m.cx, cy: m.cy, pose: m.pose };
      st.moving = speedE > g.speed || turnE > g.turn;
      if (st.moving) lastBigMove = t;
      var cp = settings.calib && settings.calib.pose;
      st.offPose = !!(cp && m.pose && (Math.abs(m.pose.yaw - cp.yaw) > g.yaw || Math.abs(m.pose.pitch - cp.pitch) > g.pitch));

      if (paused) { st.phase = "paused"; st.hold = 0; holdStart = 0; st.note = "Paused"; return; }

      // After a yes the eyes must open again.
      if (needOpen) {
        if (smooth < reopen) { if (!openSince) openSince = t; if (t - openSince > 150) { needOpen = false; openSince = 0; } }
        else openSince = 0;
        st.phase = "yes"; st.hold = needOpen ? 1 : 0; st.note = needOpen ? "Yes! Waiting for eyes to open" : "";
        if (needOpen) return;
      }

      var closed = holdStart ? smooth >= thr * 0.8 : smooth >= thr;
      if (closed) {
        dipStart = 0;
        if (!holdStart) {
          holdStart = t; holdSpoiled = "";
          if (t - lastBigMove < g.settle) holdSpoiled = "head moved";
        }
        if (st.moving) holdSpoiled = "head moved";
        else if (st.offPose) holdSpoiled = "head turned away";
        var held = (t - holdStart) / 1000;
        st.hold = clamp(held / settings.hold, 0, 1);
        if (holdSpoiled) { st.phase = "blocked"; st.note = "Eyes closed, but the " + holdSpoiled + ". Not counted."; return; }
        if (t - lastYes < settings.gap * 1000) { st.phase = "wait"; st.note = "Just had a yes. Waiting a moment."; return; }
        st.phase = "holding"; st.note = "Eyes closed " + held.toFixed(1) + " s";
        if (held >= settings.hold) fire(t, held);
      } else if (holdStart) {
        // A very short flicker open (tracking noise) does not end the hold.
        if (!dipStart) dipStart = t;
        if (t - dipStart > 140) {
          var len = (dipStart - holdStart) / 1000;
          holdStart = 0; dipStart = 0; st.hold = 0;
          st.phase = "open";
          st.note = holdSpoiled ? "Not counted: the " + holdSpoiled + "." : len < settings.hold ? "Short blink (" + len.toFixed(1) + " s). Not a yes." : "";
          if (opts.onIgnored) opts.onIgnored({ length: len, reason: holdSpoiled || "short" });
        }
      } else {
        st.phase = "open"; st.hold = 0;
        if (st.note && st.note.indexOf("Looking") === 0) st.note = "";
      }
    }
    function fire(t, held) {
      lastYes = t; needOpen = true; openSince = 0; holdStart = 0; st.yesCount += 1;
      st.phase = "yes"; st.hold = 1; st.note = "Yes!";
      if (settings.sound) chime();
      if (opts.onYes) opts.onYes({ time: Date.now(), held: held, count: st.yesCount });
    }

    function loop() {
      if (!running) return;
      raf = requestAnimationFrame(loop);
      if (!landmarker || video.readyState < 2 || !video.videoWidth) return;
      if (video.currentTime === lastVideoTime) return;
      lastVideoTime = video.currentTime;
      var t = performance.now();
      if (t <= lastTs) t = lastTs + 1;
      lastTs = t;
      var res;
      try { res = landmarker.detectForVideo(video, t); } catch (e) { return; }
      step(measure(res), t);
      if (opts.onUpdate) opts.onUpdate(st);
    }

    function openCamera() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        return Promise.reject(new Error(location.protocol === "https:" || location.hostname === "localhost" ? "This browser cannot use the camera." : "The camera only works on a secure (https) page."));
      }
      var v = { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } };
      if (settings.camera) v.deviceId = { exact: settings.camera }; else v.facingMode = "user";
      return navigator.mediaDevices.getUserMedia({ video: v, audio: false }).catch(function (err) {
        if (settings.camera && err && (err.name === "OverconstrainedError" || err.name === "NotFoundError")) {
          return navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
        }
        throw err;
      });
    }
    function friendly(err) {
      var n = err && err.name;
      if (n === "NotAllowedError" || n === "SecurityError") return "The camera is blocked. Allow the camera for this page in the browser settings, then try again.";
      if (n === "NotFoundError" || n === "OverconstrainedError") return "No camera was found.";
      if (n === "NotReadableError" || n === "AbortError") return "The camera is busy. Close other apps or tabs that use it, then try again.";
      return (err && err.message) || "Something went wrong starting the camera.";
    }

    function start() {
      if (running) return Promise.resolve();
      unlockAudio();
      status("Starting the camera…", "loading");
      st.phase = "loading";
      return openCamera().then(function (s) {
        stream = s;
        video.srcObject = s;
        var p = video.play(); if (p && p.catch) p.catch(function () {});
        status("Loading face tracking…", "loading");
        return loadLandmarker();
      }).then(function (lmk) {
        if (!stream) throw new Error("stopped");
        landmarker = lmk; running = true; lastVideoTime = -1;
        st.phase = "noface"; st.note = "Looking for a face";
        status("Watching for a long blink", "ready");
        document.addEventListener("visibilitychange", onVisibility);
        loop();
      }).catch(function (err) {
        stopStream();
        if (err && err.message === "stopped") return;
        var msg = friendly(err);
        status(msg, "error");
        throw new Error(msg);
      });
    }
    function stopStream() {
      if (stream) stream.getTracks().forEach(function (tr) { tr.stop(); });
      stream = null;
      try { video.srcObject = null; } catch (e) { /* ignore */ }
    }
    function stop() {
      running = false; cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVisibility);
      stopStream();
      holdStart = 0; needOpen = false; st.phase = "off"; st.face = false; st.hold = 0; st.level = 0;
      if (opts.onUpdate) opts.onUpdate(st);
      status("Camera off", "stopped");
    }
    // Leaving the tab turns the camera off; coming back turns it on again.
    var hiddenStop = false;
    function onVisibility() {
      if (document.hidden && running) { hiddenStop = true; stop(); }
    }
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden && hiddenStop) { hiddenStop = false; start().catch(function () {}); }
    });

    /* Calibration: collect measurements for ms milliseconds. */
    function collect(ms) {
      return new Promise(function (resolve) {
        var list = [];
        collector = list;
        setTimeout(function () { collector = null; resolve(list); }, ms);
      });
    }
    function calibrateOpen(ms) {
      return collect(ms || 3000).then(function (list) {
        var faces = list.filter(Boolean);
        if (faces.length < Math.max(5, list.length * 0.6)) return { ok: false, reason: "face" };
        // Use the most-open moments, so a blink during this step doesn't spoil it.
        var pick = function (k, q) { return quantile(faces.map(function (f) { return f[k]; }).filter(isFinite), q); };
        var poses = faces.map(function (f) { return f.pose; }).filter(Boolean);
        return {
          ok: true,
          blend: pick("blend", 0.3), earL: pick("earL", 0.7), earR: pick("earR", 0.7),
          pose: poses.length ? { yaw: median(poses.map(function (p) { return p.yaw; })), pitch: median(poses.map(function (p) { return p.pitch; })), roll: median(poses.map(function (p) { return p.roll; })) } : null
        };
      });
    }
    // The student gives one long blink during this time. We take the most-closed moments.
    function calibrateClosed(open, ms) {
      return collect(ms || 6000).then(function (list) {
        var faces = list.filter(Boolean);
        if (faces.length < 8) return { ok: false, reason: "face" };
        // The most-closed level that lasted at least 3 frames in a row (so one noisy frame doesn't count).
        var sustained = function (k, closedIsHigh) {
          var v = list.map(function (f) { return f ? f[k] : NaN; }), best = NaN;
          for (var i = 0; i + 3 <= v.length; i++) {
            var w = v.slice(i, i + 3);
            if (!w.every(isFinite)) continue;
            var x = closedIsHigh ? Math.min.apply(null, w) : Math.max.apply(null, w);
            if (!isFinite(best) || (closedIsHigh ? x > best : x < best)) best = x;
          }
          return best;
        };
        var res = { ok: true, blend: sustained("blend", true), earL: sustained("earL", false), earR: sustained("earR", false) };
        if (!(res.blend - open.blend > 0.15)) return { ok: false, reason: "closed" };
        return res;
      });
    }
    function applyCalibration(open, closed) {
      var mk = function (k) { return { open: open[k], closed: closed[k] }; };
      settings.calib = { blend: mk("blend"), earL: mk("earL"), earR: mk("earR"), pose: open.pose, at: new Date().toISOString() };
      saveSettings(settings);
    }

    /* Sound */
    var actx = null;
    function unlockAudio() {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!actx) { try { actx = new AC(); } catch (e) { return; } }
      if (actx.state === "suspended" && actx.resume) actx.resume();
    }
    function chime() {
      if (!actx || settings.volume <= 0) return;
      var now = actx.currentTime, vol = settings.volume / 100 * 0.3;
      [[523.25, 0], [659.25, 0.12], [783.99, 0.24]].forEach(function (n) {
        var o = actx.createOscillator(), g = actx.createGain();
        o.type = "sine"; o.frequency.value = n[0];
        g.gain.setValueAtTime(0.0001, now + n[1]);
        g.gain.exponentialRampToValueAtTime(vol, now + n[1] + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + n[1] + 0.6);
        o.connect(g); g.connect(actx.destination);
        o.start(now + n[1]); o.stop(now + n[1] + 0.65);
      });
    }

    return {
      start: start,
      stop: stop,
      pause: function (on) { paused = !!on; holdStart = 0; },
      isRunning: function () { return running; },
      isPaused: function () { return paused; },
      state: st,
      video: video,
      settings: settings,
      save: function () { saveSettings(settings); },
      reload: function () { Object.assign(settings, loadSettings()); },
      resetCalibration: function () { settings.calib = null; saveSettings(settings); },
      calibrateOpen: calibrateOpen,
      calibrateClosed: calibrateClosed,
      applyCalibration: applyCalibration,
      unlockAudio: unlockAudio,
      chime: chime,
      cameras: function () {
        if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return Promise.resolve([]);
        return navigator.mediaDevices.enumerateDevices().then(function (d) { return d.filter(function (x) { return x.kind === "videoinput"; }); });
      },
      // For testing without a camera: feed one measurement (or null for no face).
      _feed: function (m, t) { step(m, t); if (opts.onUpdate) opts.onUpdate(st); }
    };
  }

  window.LongBlink = { create: create, loadSettings: loadSettings, saveSettings: saveSettings, DEFAULTS: DEFAULTS, preload: loadLandmarker };
})();
