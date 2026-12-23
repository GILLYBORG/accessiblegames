/* Draw a Tune: draw in the air with a hand in front of the camera.

   Uses Google MediaPipe Hand Landmarker (Apache 2.0). The library is the same copy Blink Yes uses
   (../blink/vendor/mediapipe/); the hand model is in ../vendor/hand_landmarker.task.
   Privacy: the camera picture goes only to the hand finder, inside this browser, frame by frame.
   Nothing is recorded, saved or sent anywhere, and the camera turns off when the page is hidden.

   TuneHands.start({ video, onHands, numHands, onStatus }) -> Promise
     onHands(list, time) for every camera picture: list = the hands seen (maybe none), each
       { t, tip, thumb: {x, y} 0..1 across the picture as the child sees it (mirrored),
         size, pinch (finger-thumb gap in hand sizes), index/middle/ring/pinky (how straight each finger is),
         vw, vh (picture size) }
     onPicture(video), optional: called just before each picture is looked at, so a page can copy that
       same picture (looking takes a moment, and the hands move on)
   TuneHands.setNumHands(n) follows 1, 2 or 4 hands. TuneHands.stop() */
(function () {
  "use strict";
  var SCRIPT = (document.currentScript && document.currentScript.src) || location.href;
  var LIB = new URL("../../blink/vendor/mediapipe/", SCRIPT).href;
  var MODEL = new URL("../vendor/hand_landmarker.task", SCRIPT).href;
  var FACE_MODEL = new URL("../../blink/vendor/face_detector.tflite", SCRIPT).href;

  function isSafari() { return /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent); }

  var numHands = 1, lmkNow = null, forceCPU = false;
  // How sure the hand finder must be (Shadow Puppets asks for less, so odd puppet shapes are kept).
  var CONF = { detect: 0.5, presence: 0.5, track: 0.5 };
  // A short log of problems (?debug=1 shows it on the page), so a stuck hand finder can be traced.
  var DEBUG = /[?&]debug=1/.test(location.search), logBox = null, logList = [];
  function log(msg) {
    var line = new Date().toLocaleTimeString() + " " + msg;
    logList.push(line); if (logList.length > 30) logList.shift();
    try { console.warn("[Drawn To Sound]", msg); } catch (e) { /* ignore */ }
    if (!DEBUG) return;
    if (!logBox) {
      logBox = document.createElement("pre");
      logBox.style.cssText = "position:fixed;left:6px;top:6px;z-index:99;max-width:60vw;max-height:40vh;overflow:auto;margin:0;padding:6px;font:12px/1.3 monospace;background:rgba(0,0,0,.8);color:#9f9;pointer-events:none;white-space:pre-wrap";
      document.body.appendChild(logBox);
    }
    logBox.textContent = logList.join("\n");
  }
  // Follow more (or fewer) hands: the hand finder can change this without starting again.
  function setNumHands(n) {
    n = n === 2 || n === 4 ? n : 1;
    if (n === numHands) return;
    numHands = n;
    // The hand finder takes the number of hands only when it is made, so make a new one (about a
    // second; the old one keeps working until the new one is ready).
    if (!lmkNow) return;
    var old = lmkNow;
    lmkNow = null; landmarkerPromise = null; ready = false;
    load().then(function (lmk) {
      if (st && (st.lmk === old || !st.lmk)) st.lmk = lmk;
      try { old.close(); } catch (e) { /* ignore */ }
    }).catch(function () { lmkNow = old; ready = true; landmarkerPromise = Promise.resolve(old); });
  }
  var landmarkerPromise = null, ready = false, visionLib = null, visionFiles = null;
  function load() {
    if (landmarkerPromise) return landmarkerPromise;
    landmarkerPromise = import(LIB + "vision_bundle.mjs").then(function (vision) {
      return vision.FilesetResolver.forVisionTasks(LIB + "wasm").then(function (files) {
        visionLib = vision; visionFiles = files;
        var want = numHands;
        var onCPU = isSafari() || forceCPU;
        function make(delegate) {
          return vision.HandLandmarker.createFromOptions(files, {
            baseOptions: { modelAssetPath: MODEL, delegate: delegate },
            runningMode: "VIDEO",
            numHands: want,
            minHandDetectionConfidence: CONF.detect,
            minHandPresenceConfidence: CONF.presence,
            minTrackingConfidence: CONF.track
          });
        }
        // The GPU is faster on Chromebooks; Safari on an iPad is more reliable on the CPU.
        var made = isSafari() || forceCPU ? make("CPU") : make("GPU").catch(function () { return make("CPU"); });
        return made.then(function (lmk) {
          lmkNow = lmk; ready = true; warmUp(lmk); keepOnDevice(files);
          // The number of hands changed while it was being made: make it again with the new number.
          if (want !== numHands) { var n = numHands; numHands = want; setTimeout(function () { setNumHands(n); }, 0); }
          else if (onCPU !== (isSafari() || forceCPU)) { forceCPU = !forceCPU; setTimeout(function () { useCPU(!forceCPU); }, 0); }
          return lmk;
        });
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

  /* ---- Which way up is the camera? ----
     Some USB webcams are clipped on upside down. As Blink Yes does, look for the child's face in the
     picture the right way up and turned over: the way the face is found much more surely wins.
     Checked a few times when the camera starts (or changes); three checks that agree decide. */
  var finderPromise = null;
  function loadFinder() {
    if (finderPromise) return finderPromise;
    finderPromise = load().then(function () {
      return visionLib.FaceDetector.createFromOptions(visionFiles, {
        baseOptions: { modelAssetPath: FACE_MODEL, delegate: "CPU" }, runningMode: "IMAGE", minDetectionConfidence: 0.3
      });
    });
    finderPromise.catch(function () { finderPromise = null; });
    return finderPromise;
  }
  var tc = null, tg = null;
  function faceScore(v, finder, turn) {
    if (!tc) { tc = document.createElement("canvas"); tg = tc.getContext("2d"); }
    var w = 320, h = Math.round(320 * v.videoHeight / v.videoWidth) || 240;
    tc.width = w; tc.height = h;
    tg.setTransform(1, 0, 0, 1, 0, 0);
    if (turn === 180) { tg.translate(w, h); tg.rotate(Math.PI); }
    tg.drawImage(v, 0, 0, w, h);
    var res = finder.detect(tc), best = 0;
    (res && res.detections || []).forEach(function (d) { var sc = d.categories && d.categories[0] ? d.categories[0].score : 0; if (sc > best) best = sc; });
    return best;
  }
  function checkTurn(my) {
    if (!my.autoTurn) return;
    var votes = [], tries = 0;
    loadFinder().then(function (finder) {
      (function step() {
        if (st !== my || tries++ > 40) return; // about 16 seconds at most
        var v = my.video;
        if (v.readyState >= 2 && v.videoWidth) {
          var up = faceScore(v, finder, 0), over = faceScore(v, finder, 180), pick = -1;
          // Only count it when a face is clearly seen one way (a hand alone must not turn the picture).
          if (Math.max(up, over) >= 0.6) { if (over > up + 0.15) pick = 180; else if (up > over + 0.15) pick = 0; }
          if (pick >= 0) {
            votes.push(pick); if (votes.length > 3) votes.shift();
            if (votes.length === 3 && votes[0] === votes[1] && votes[1] === votes[2]) {
              if (my.turn !== pick) my.turn = pick;
              if (my.onTurn) my.onTurn(cameraId(), cameraLabel(), pick, true);
              return;
            }
          }
        }
        setTimeout(step, 400);
      })();
    }).catch(function () { /* no face finder: the picture stays as it is (the setting can turn it) */ });
  }

  var st = null; // { video, stream, raf, vfc, lmk, lastT, onHands }
  function d2(a, b) { var x = a.x - b.x, y = a.y - b.y; return Math.sqrt(x * x + y * y); }
  // How far each finger is stretched out: tip-to-wrist over middle-joint-to-wrist (about 1 bent, 1.3+ straight).
  // Measured in 3D, in pixels (the hand finder also guesses depth), so a finger pointing towards the
  // camera still counts as straight even though it looks short in the picture.
  function d3(a, b, vw, vh) { var x = (a.x - b.x) * vw, y = (a.y - b.y) * vh, z = ((a.z || 0) - (b.z || 0)) * vw; return Math.sqrt(x * x + y * y + z * z); }
  function reach(lm, tip, pip, vw, vh) { return d3(lm[tip], lm[0], vw, vh) / (d3(lm[pip], lm[0], vw, vh) || 1e-6); }

  // Look at every new camera picture (not on a timer), so no picture is missed or looked at twice.
  function next() {
    if (!st) return;
    var v = st.video;
    // The next look is booked first, so a problem in one look can never stop the looking.
    if (v.requestVideoFrameCallback) st.vfc = v.requestVideoFrameCallback(function () { next(); look(); });
    else st.raf = requestAnimationFrame(function () { next(); look(); });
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
    if (st.onPicture) { try { st.onPicture(v); } catch (e) { log("picture error: " + (e && e.message || e)); } }
    try { res = st.lmk.detectForVideo(v, now); } catch (e) {
      st.errs = (st.errs || 0) + 1;
      if (st.errs === 1 || st.errs % 30 === 0) log("hand finder error: " + (e && e.message || e));
      if (st.errs >= 10) recover("errors");
      return;
    }
    st.errs = 0; st.okAt = performance.now();
    // Mirrored like a mirror; and if the camera is mounted upside down, turned the right way up.
    var turned = st.turn === 180, all = (res && res.landmarks) || [], list = [];
    var vw = v.videoWidth, vh = v.videoHeight;
    all.forEach(function (raw) {
      var lm = raw.map(function (q) { return turned ? { x: q.x, y: 1 - q.y } : { x: 1 - q.x, y: q.y }; });
      // The same hand found twice (it happens now and then): keep one.
      if (list.some(function (o) { return d2(o.pts[0], lm[0]) < 0.03 && d2(o.tip, lm[8]) < 0.03; })) return;
      list.push({
        t: now,
        tip: lm[8],                                      // pointing finger tip
        thumb: lm[4],                                    // thumb tip
        size: d2(lm[0], lm[9]) || 0.1,                   // wrist to middle knuckle (how big the hand looks)
        pinch: d2(lm[4], lm[8]) / (d2(lm[0], lm[9]) || 0.1), // finger-thumb gap, in hand sizes
        index: reach(raw, 8, 6, vw, vh), middle: reach(raw, 12, 10, vw, vh), ring: reach(raw, 16, 14, vw, vh), pinky: reach(raw, 20, 18, vw, vh),
        edge: lm[8].x < 0.05 || lm[8].x > 0.95 || lm[8].y < 0.05 || lm[8].y > 0.95 || lm[0].y > 0.97, // near the side of the picture
        pts: lm,                                         // all 21 points of the hand, for its outline
        vw: v.videoWidth, vh: v.videoHeight
      });
    });
    try { st.onHands(list, now); } catch (e) { log("drawing error: " + (e && e.message || e)); }
  }
  function friendly(err) {
    var n = err && err.name;
    if (n === "NotAllowedError" || n === "SecurityError") return "The camera is blocked. Allow the camera for this page in the browser settings, then try again.";
    if (n === "NotFoundError" || n === "OverconstrainedError") return "No camera was found.";
    if (n === "NotReadableError") return "Another app (or another tab) is using the camera. Close it, then try again.";
    if (n === "AbortError" || n === "TimeoutError") return "The camera took too long to start. Unplug it, plug it in again, wait a few seconds, then press Draw in the air.";
    return (err && err.message) || "The camera could not start.";
  }

  var camLevel = {}; // camera -> which picture size worked (this visit)
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  // getUserMedia that gives up after a while; a camera that answers later is turned off again.
  function withTimeout(p, ms) {
    var done = false;
    return new Promise(function (resolve, reject) {
      var t = setTimeout(function () { done = true; var e = new Error("The camera took too long to start."); e.name = "TimeoutError"; reject(e); }, ms);
      p.then(function (stream) {
        clearTimeout(t);
        if (done) { stream.getTracks().forEach(function (k) { k.stop(); }); return; }
        resolve(stream);
      }, function (err) { clearTimeout(t); if (!done) reject(err); });
    });
  }
  function start(opts) {
    var hadCamera = !!(st && st.stream);
    stop();
    if (opts.cpu && !forceCPU) useCPU(true);
    var my = st = { turn: 0, autoTurn: false, onTurn: opts.onTurn, turnFor: opts.turnFor, video: opts.video, stream: null, raf: 0, vfc: 0, lmk: null, lastT: warmT, lastVideoTime: -1, onHands: opts.onHands || function () {}, onPicture: opts.onPicture };
    setNumHands(opts.numHands);
    var status = opts.onStatus || function () {};
    st.onStatus = status;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      var e0 = new Error(window.isSecureContext ? "This browser cannot use the camera." : "The camera only works on a secure (https) page.");
      status(e0.message, "error");
      st = null;
      return Promise.reject(e0);
    }
    status("Starting the camera…", "loading");
    var finder = load(); // at the same time as the camera (it is usually ready already)
    finder.catch(function () {});
    // A sharper picture helps the hand finder when the hand is small or far away. Some USB webcams
    // (on Windows above all) time out at that size, so then it tries a smaller picture, then
    // whatever the camera likes. What worked is remembered for this visit.
    var tries = [
      { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
      { width: { ideal: 640 }, height: { ideal: 480 } },
      {}
    ];
    var key = opts.cameraId || "front", first = camLevel[key] || 0;
    function ask(i, useId) {
      var v = Object.assign({}, tries[i]);
      if (useId && opts.cameraId) v.deviceId = { exact: opts.cameraId }; else v.facingMode = "user";
      if (i > first) log("camera: trying a simpler picture (" + (i === 1 ? "640x480" : "camera's own") + ")");
      return withTimeout(navigator.mediaDevices.getUserMedia({ video: v, audio: false }), 12000).then(function (stream) {
        camLevel[key] = i;
        return stream;
      }, function (err) {
        if (st !== my) throw err;
        log("camera did not start: " + (err && (err.name + " " + err.message)));
        // The chosen camera is not plugged in: use the usual one.
        if (useId && opts.cameraId && err && (err.name === "OverconstrainedError" || err.name === "NotFoundError")) return ask(0, false);
        // Timed out, or still busy (Windows lets go of a camera a moment after it is stopped): wait, then try simpler.
        if (i < tries.length - 1 && err && /Abort|NotReadable|Timeout|TrackStart/i.test(err.name || "")) {
          status("The camera is slow to start. Trying again…", "loading");
          return wait(800).then(function () { if (st !== my) throw new Error("stopped"); return ask(i + 1, useId); });
        }
        throw err;
      });
    }
    // Changing camera: give the old one a moment to be let go first (Windows needs it).
    return wait(hadCamera ? 400 : 0).then(function () {
      if (st !== my) throw new Error("stopped");
      return ask(first, true);
    }).then(function (stream) {
      if (st !== my) { stream.getTracks().forEach(function (t) { t.stop(); }); throw new Error("stopped"); }
      my.stream = stream;
      my.video.muted = true; my.video.setAttribute("playsinline", ""); my.video.setAttribute("muted", "");
      my.video.srcObject = stream;
      // Which way up: the adult's choice, or what was found for this camera before (then checked again).
      var t = my.turnFor ? my.turnFor(cameraId(), cameraLabel()) : { turn: 0, auto: false };
      my.turn = t.turn; my.autoTurn = t.auto;
      if (my.onTurn) my.onTurn(cameraId(), cameraLabel(), my.turn, false);
      var p = my.video.play(); if (p && p.catch) p.catch(function () {});
      if (!ready) status("Getting the hand finder ready…", "loading");
      return finder;
    }).then(function (lmk) {
      // If a newer hand finder is being made (the number of hands changed), wait for that one.
      return lmkNow && lmkNow !== lmk ? lmkNow : lmkNow ? lmk : load();
    }).then(function (lmk) {
      if (st !== my) throw new Error("stopped");
      my.lmk = lmk;
      status("", "ready");
      log("camera on, hands " + numHands + (forceCPU || isSafari() ? ", CPU" : ""));
      watch(my);
      next();
      checkTurn(my);
    }).catch(function (err) {
      if (err && err.message === "stopped") throw err;
      status(friendly(err), "error");
      stop();
      throw err;
    });
  }

  /* If the hand finder gets stuck (errors, or no answer for a few seconds while the camera picture
     is moving), make a new one, on the CPU this time (slower but works on every computer). */
  // The adult chose where the hand finder runs: make it again there (the old one works until then).
  function useCPU(on) {
    if (on === forceCPU) return;
    forceCPU = on;
    if (!lmkNow) return;
    var old = lmkNow;
    lmkNow = null; landmarkerPromise = null; ready = false;
    load().then(function (lmk) {
      if (st && (st.lmk === old || !st.lmk)) { st.lmk = lmk; st.okAt = performance.now(); }
      try { old.close(); } catch (e) { /* ignore */ }
    }).catch(function () { lmkNow = old; ready = true; landmarkerPromise = Promise.resolve(old); });
  }
  function recover(why) {
    if (!st || st.recovering) return;
    var my = st;
    my.recovering = true;
    log("restarting the hand finder (" + why + (forceCPU ? ", already on CPU" : ", moving to CPU") + ")");
    if (my.onStatus) my.onStatus("The hand finder got stuck. Starting it again…", "loading");
    forceCPU = true;
    var old = lmkNow;
    lmkNow = null; landmarkerPromise = null; ready = false;
    load().then(function (lmk) {
      if (st === my) { my.lmk = lmk; my.errs = 0; my.okAt = performance.now(); if (my.onStatus) my.onStatus("", "recovered"); }
      if (old && old !== lmk) { try { old.close(); } catch (e) { /* ignore */ } }
      my.recovering = false;
    }).catch(function (err) {
      log("could not restart: " + (err && err.message || err));
      if (st === my && my.onStatus) my.onStatus("The hand finder could not start on this computer. Try reloading the page.", "error");
      my.recovering = false;
    });
  }
  function watch(my) {
    my.lastVT = -1; my.okAt = performance.now();
    my.watch = setInterval(function () {
      if (st !== my) { clearInterval(my.watch); return; }
      var v = my.video, moving = v.currentTime !== my.lastVT;
      my.lastVT = v.currentTime;
      if (!my.lmk || my.recovering || document.hidden) { my.okAt = performance.now(); return; }
      if (moving && performance.now() - my.okAt > 5000) recover("no answer for 5 s");
    }, 1500);
  }

  function stop() {
    if (!st) return;
    clearInterval(st.watch);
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
  // The camera's name: kept with the id, because some browsers give a camera a new id now and then.
  function cameraLabel() {
    var tr = st && st.stream && st.stream.getVideoTracks()[0];
    return (tr && tr.label) || "";
  }
  function cameraName(d, i) { return (d.label || "").replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, "") || "Camera " + (i + 1); }

  window.TuneHands = {
    start: start, stop: stop, setNumHands: setNumHands,
    // Call before the hand finder loads (before start or preload). Drawn To Sound keeps 0.5 for all three.
    setConfidence: function (c) { Object.assign(CONF, c || {}); }, useCPU: useCPU, log: function () { return logList.slice(); }, on: function () { return !!st; },
    listCameras: listCameras,
    // Get the hand finder ready in the background (no camera): downloads and sets it up.
    preload: function (n, cpu) { if (cpu) forceCPU = true; if (n) setNumHands(n); return load().then(function () { return true; }); },
    isReady: function () { return ready; }, cameraId: cameraId, cameraLabel: cameraLabel, cameraName: cameraName,
    // The adult changed the setting: apply it now (and look again if it is "find out by itself").
    retune: function () {
      if (!st || !st.turnFor) return;
      var t = st.turnFor(cameraId(), cameraLabel());
      st.turn = t.turn; st.autoTurn = t.auto;
      if (st.onTurn) st.onTurn(cameraId(), cameraLabel(), st.turn, false);
      checkTurn(st);
    }
  };
})();
