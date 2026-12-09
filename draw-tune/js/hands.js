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

  var landmarkerPromise = null;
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
        return isSafari() ? make("CPU") : make("GPU").catch(function () { return make("CPU"); });
      });
    });
    landmarkerPromise.catch(function () { landmarkerPromise = null; });
    return landmarkerPromise;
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
    var lm = res && res.landmarks && res.landmarks[0];
    if (!lm) { st.onHand(null, now); return; }
    st.onHand({
      t: now,
      tip: { x: 1 - lm[8].x, y: lm[8].y },             // pointing finger tip, mirrored like a mirror
      thumb: { x: 1 - lm[4].x, y: lm[4].y },           // thumb tip
      size: d2(lm[0], lm[9]) || 0.1,                   // wrist to middle knuckle (how big the hand looks)
      pinch: d2(lm[4], lm[8]) / (d2(lm[0], lm[9]) || 0.1), // finger-thumb gap, in hand sizes
      index: reach(lm, 8, 6), middle: reach(lm, 12, 10), ring: reach(lm, 16, 14), pinky: reach(lm, 20, 18),
      pts: lm.map(function (q) { return { x: 1 - q.x, y: q.y }; }), // all 21 points of the hand, for its outline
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
    var my = st = { video: opts.video, stream: null, raf: 0, vfc: 0, lmk: null, lastT: 0, lastVideoTime: -1, onHand: opts.onHand || function () {} };
    var status = opts.onStatus || function () {};
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      var e0 = new Error(window.isSecureContext ? "This browser cannot use the camera." : "The camera only works on a secure (https) page.");
      status(e0.message, "error");
      st = null;
      return Promise.reject(e0);
    }
    status("Starting the camera…", "loading");
    return navigator.mediaDevices.getUserMedia({
            // A sharper picture helps the hand finder when the hand is small or far away.
      video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }, audio: false
    }).then(function (stream) {
      if (st !== my) { stream.getTracks().forEach(function (t) { t.stop(); }); throw new Error("stopped"); }
      my.stream = stream;
      my.video.muted = true; my.video.setAttribute("playsinline", ""); my.video.setAttribute("muted", "");
      my.video.srcObject = stream;
      var p = my.video.play(); if (p && p.catch) p.catch(function () {});
      status("Getting the hand finder ready…", "loading");
      return load();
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

  window.TuneHands = { start: start, stop: stop, on: function () { return !!st; } };
})();
