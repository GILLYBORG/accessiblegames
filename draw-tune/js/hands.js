/* Draw a Tune: draw in the air with a hand in front of the camera.

   Uses Google MediaPipe Hand Landmarker (Apache 2.0). The library is the same copy Blink Yes uses
   (../blink/vendor/mediapipe/); the hand model is in ../vendor/hand_landmarker.task.
   Privacy: the camera picture goes only to the hand finder, inside this browser, frame by frame.
   Nothing is recorded, saved or sent anywhere, and the camera turns off when the page is hidden.

   TuneHands.start({ video, onHand, onStatus }) -> Promise
     onHand(h, time) for every camera picture: h = null (no hand seen), or
       { t, tip, thumb: {x, y} 0..1 across the picture as the child sees it (mirrored),
         size, pinch (finger-thumb gap in hand sizes), index/middle/ring/pinky (how straight each finger is),
         vw, vh (picture size) }
   TuneHands.stop() */
(function () {
  "use strict";
  var SCRIPT = (document.currentScript && document.currentScript.src) || location.href;
  var LIB = new URL("../../blink/vendor/mediapipe/", SCRIPT).href;
  var MODEL = new URL("../vendor/hand_landmarker.task", SCRIPT).href;

  function isSafari() { return /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent); }

  var landmarkerPromise = null, ready = false;
  function load() {
    if (landmarkerPromise) return landmarkerPromise;
    landmarkerPromise = import(LIB + "vision_bundle.mjs").then(function (vision) {
      return vision.FilesetResolver.forVisionTasks(LIB + "wasm").then(function (files) {
        function make(delegate) {
          return vision.HandLandmarker.createFromOptions(files, {
            baseOptions: { modelAssetPath: MODEL, delegate: delegate },
            runningMode: "VIDEO",
            numHands: 1,
            minHandDetectionConfidence: 0.5,
            minHandPresenceConfidence: 0.5,
            minTrackingConfidence: 0.5
          });
        }
        // The GPU is faster on Chromebooks; Safari on an iPad is more reliable on the CPU.
        var made = isSafari() ? make("CPU") : make("GPU").catch(function () { return make("CPU"); });
        return made.then(function (lmk) { ready = true; warmUp(lmk); keepOnDevice(files); return lmk; });
      });
    });
    landmarkerPromise.catch(function () { landmarkerPromise = null; });
    return landmarkerPromise;
  }

  // The first look is slow (the hand finder sets itself up then), so do it once on a blank picture
  // straight away, not when the child is waiting.
  var warmT = 0;
  function warmUp(lmk) {
    try {
      var c = document.createElement("canvas"); c.width = 64; c.height = 64;
      c.getContext("2d").fillRect(0, 0, 64, 64);
      warmT = performance.now();
      lmk.detectForVideo(c, warmT);
    } catch (e) { /* ignore: it just warms up on the first camera picture instead */ }
  }

  /* Keep the hand tracking files on this device (about 18 MB), so the next visit starts quickly and
     works on a weak connection. A small helper at the top of the site (blink-files-sw.js, shared
     with Blink Yes) does it; it only ever handles the files in blink/vendor/ and draw-tune/vendor/. */
  var swReg = null;
  function keepOnDevice(files) {
    if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
    try {
      if (!swReg) {
        swReg = navigator.serviceWorker.register(new URL("../../blink-files-sw.js", SCRIPT).href, { scope: new URL("../", SCRIPT).href });
        swReg.catch(function () { swReg = null; });
      }
      var list = [LIB + "vision_bundle.mjs", MODEL];
      if (files && files.wasmLoaderPath) list.push(new URL(files.wasmLoaderPath, location.href).href);
      if (files && files.wasmBinaryPath) list.push(new URL(files.wasmBinaryPath, location.href).href);
      navigator.serviceWorker.ready.then(function (r) { if (r.active) r.active.postMessage({ type: "keep", files: list }); }).catch(function () {});
    } catch (e) { /* not kept: they just load from the internet next time */ }
  }

  var st = null; // { video, stream, raf, vfc, lmk, lastT, onHand }
  function d2(a, b) { var x = a.x - b.x, y = a.y - b.y; return Math.sqrt(x * x + y * y); }
  // How far each finger is stretched out: tip-to-wrist over middle-joint-to-wrist (about 1 bent, 1.3+ straight).
  function reach(lm, tip, pip) { return d2(lm[tip], lm[0]) / (d2(lm[pip], lm[0]) || 1e-6); }

  // Look at every new camera picture (not on a timer), so no picture is missed or looked at twice.
  function next() {
    if (!st) return;
    var v = st.video;
    if (v.requestVideoFrameCallback) st.vfc = v.requestVideoFrameCallback(function () { look(); next(); });
    else st.raf = requestAnimationFrame(function () { look(); next(); });
  }
  function look() {
    if (!st || !st.lmk) return;
    var v = st.video;
    if (v.readyState < 2 || !v.videoWidth) return;
    if (!v.requestVideoFrameCallback) { // older Safari: only when the picture has changed
      if (v.currentTime === st.lastVideoTime) return;
      st.lastVideoTime = v.currentTime;
    }
    var now = performance.now();
    if (now <= st.lastT) now = st.lastT + 1; // the hand finder needs a time that always goes up
    st.lastT = now;
    var res;
    try { res = st.lmk.detectForVideo(v, now); } catch (e) { return; }
    var raw = res && res.landmarks && res.landmarks[0];
    // Mirrored like a mirror; and if the camera is mounted upside down, turned the right way up.
    var turned = st.turn === 180;
    var lm = raw && raw.map(function (q) { return turned ? { x: q.x, y: 1 - q.y } : { x: 1 - q.x, y: q.y }; });
    if (!lm) { st.onHand(null, now); return; }
    st.onHand({
      t: now,
      tip: lm[8],                                      // pointing finger tip
      thumb: lm[4],                                    // thumb tip
      size: d2(lm[0], lm[9]) || 0.1,                   // wrist to middle knuckle (how big the hand looks)
      pinch: d2(lm[4], lm[8]) / (d2(lm[0], lm[9]) || 0.1), // finger-thumb gap, in hand sizes
      index: reach(lm, 8, 6), middle: reach(lm, 12, 10), ring: reach(lm, 16, 14), pinky: reach(lm, 20, 18),
      pts: lm,                                         // all 21 points of the hand, for its outline
      vw: v.videoWidth, vh: v.videoHeight
    }, now);
  }
  function friendly(err) {
    var n = err && err.name;
    if (n === "NotAllowedError" || n === "SecurityError") return "The camera is blocked. Allow the camera for this page in the browser settings, then try again.";
    if (n === "NotFoundError" || n === "OverconstrainedError") return "No camera was found.";
    if (n === "NotReadableError") return "Another app is using the camera. Close it, then try again.";
    return (err && err.message) || "The camera could not start.";
  }

  function start(opts) {
    stop();
    var my = st = { turn: opts.turn || 0, video: opts.video, stream: null, raf: 0, vfc: 0, lmk: null, lastT: warmT, lastVideoTime: -1, onHand: opts.onHand || function () {} };
    var status = opts.onStatus || function () {};
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      var e0 = new Error(window.isSecureContext ? "This browser cannot use the camera." : "The camera only works on a secure (https) page.");
      status(e0.message, "error");
      st = null;
      return Promise.reject(e0);
    }
    status("Starting the camera…", "loading");
    var finder = load(); // at the same time as the camera (it is usually ready already)
    finder.catch(function () {});
    // A sharper picture helps the hand finder when the hand is small or far away.
    var v = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } };
    if (opts.cameraId) v.deviceId = { exact: opts.cameraId }; else v.facingMode = "user";
    return navigator.mediaDevices.getUserMedia({ video: v, audio: false }).catch(function (err) {
      // The chosen camera is not plugged in: use the usual one.
      if (opts.cameraId && err && (err.name === "OverconstrainedError" || err.name === "NotFoundError")) {
        return navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      }
      throw err;
    }).then(function (stream) {
      if (st !== my) { stream.getTracks().forEach(function (t) { t.stop(); }); throw new Error("stopped"); }
      my.stream = stream;
      my.video.muted = true; my.video.setAttribute("playsinline", ""); my.video.setAttribute("muted", "");
      my.video.srcObject = stream;
      var p = my.video.play(); if (p && p.catch) p.catch(function () {});
      if (!ready) status("Getting the hand finder ready…", "loading");
      return finder;
    }).then(function (lmk) {
      if (st !== my) throw new Error("stopped");
      my.lmk = lmk;
      status("", "ready");
      next();
    }).catch(function (err) {
      if (err && err.message === "stopped") throw err;
      status(friendly(err), "error");
      stop();
      throw err;
    });
  }

  function stop() {
    if (!st) return;
    cancelAnimationFrame(st.raf);
    if (st.vfc && st.video.cancelVideoFrameCallback) { try { st.video.cancelVideoFrameCallback(st.vfc); } catch (e) { /* ignore */ } }
    if (st.stream) st.stream.getTracks().forEach(function (t) { t.stop(); });
    if (st.video) { try { st.video.pause(); } catch (e) { /* ignore */ } st.video.srcObject = null; }
    st = null;
  }

  // The cameras on this device (names show once the camera has been allowed).
  function listCameras() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return Promise.resolve([]);
    return navigator.mediaDevices.enumerateDevices().then(function (d) {
      return d.filter(function (x) { return x.kind === "videoinput" && x.deviceId; });
    }).catch(function () { return []; });
  }
  function cameraId() {
    var tr = st && st.stream && st.stream.getVideoTracks()[0];
    try { return (tr && tr.getSettings && tr.getSettings().deviceId) || ""; } catch (e) { return ""; }
  }
  function cameraName(d, i) { return (d.label || "").replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, "") || "Camera " + (i + 1); }

  window.TuneHands = {
    start: start, stop: stop, on: function () { return !!st; },
    listCameras: listCameras,
    // Get the hand finder ready in the background (no camera): downloads and sets it up.
    preload: function () { return load().then(function () { return true; }); },
    isReady: function () { return ready; }, cameraId: cameraId, cameraName: cameraName,
    setTurn: function (t) { if (st) st.turn = t; }
  };
})();
