/* Draw a Tune: draw in the air with a hand in front of the camera.

   Uses Google MediaPipe Hand Landmarker (Apache 2.0). The library is the same copy Blink Yes uses
   (../blink/vendor/mediapipe/); the hand model is in ../vendor/hand_landmarker.task.
   Privacy: the camera picture goes only to the hand finder, inside this browser, frame by frame.
   Nothing is recorded, saved or sent anywhere, and the camera turns off when the page is hidden.

   TuneHands.start({ video, onHand, onStatus }) -> Promise
     onHand(h) about 30 times a second: h = null (no hand seen), or
       { x, y: the tip of the pointing finger, 0..1 across the picture as the child sees it (mirrored),
         point: true when only the pointing finger is up, pinch: true when finger and thumb touch }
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

  var st = null; // { video, stream, raf, onHand, lastT }
  function d2(a, b) { var x = a.x - b.x, y = a.y - b.y; return Math.sqrt(x * x + y * y); }
  // A finger is "up" when its tip is much further from the wrist than its middle joint.
  function up(lm, tip, pip) { return d2(lm[tip], lm[0]) > d2(lm[pip], lm[0]) * 1.12; }

  function loop() {
    if (!st) return;
    st.raf = requestAnimationFrame(loop);
    var v = st.video, now = performance.now();
    if (!st.lmk || v.readyState < 2 || now - st.lastT < 30) return; // about 30 times a second
    st.lastT = now;
    var res;
    try { res = st.lmk.detectForVideo(v, now); } catch (e) { return; }
    var lm = res && res.landmarks && res.landmarks[0];
    if (!lm) { st.onHand(null); return; }
    var size = d2(lm[0], lm[9]) || 0.1; // wrist to the knuckle of the middle finger
    var index = up(lm, 8, 6), middle = up(lm, 12, 10), ring = up(lm, 16, 14), pinky = up(lm, 20, 18);
    st.onHand({
      x: 1 - lm[8].x, y: lm[8].y,
      point: index && !middle && !ring && !pinky,
      pinch: d2(lm[4], lm[8]) < size * 0.45,
      vw: v.videoWidth, vh: v.videoHeight
    });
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
    var my = st = { video: opts.video, stream: null, raf: 0, lmk: null, lastT: 0, onHand: opts.onHand || function () {} };
    var status = opts.onStatus || function () {};
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      var e0 = new Error(window.isSecureContext ? "This browser cannot use the camera." : "The camera only works on a secure (https) page.");
      status(e0.message, "error");
      st = null;
      return Promise.reject(e0);
    }
    status("Starting the camera…", "loading");
    return navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } }, audio: false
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
      loop();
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
    if (st.stream) st.stream.getTracks().forEach(function (t) { t.stop(); });
    if (st.video) { try { st.video.pause(); } catch (e) { /* ignore */ } st.video.srcObject = null; }
    st = null;
  }

  window.TuneHands = { start: start, stop: stop, on: function () { return !!st; } };
})();
