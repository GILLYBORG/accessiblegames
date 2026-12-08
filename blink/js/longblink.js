/* LongBlink: a reusable "long blink = yes" detector that uses the device camera.

   How it works
   - The camera picture goes into Google's MediaPipe Face Landmarker, which runs inside the
     browser. It gives an "eyes closed" score for each video frame. The picture itself is
     never recorded, saved or sent anywhere. Only a few numbers (the settings and the
     calibration levels) are remembered on this device.
   - A yes is counted only when the eyes stay closed for the hold time (0.5 seconds by default).
     Most normal blinks are shorter, so they are ignored. Calibration suggests a hold time
     from the student's own long blinks.
   - Sounds for the student (who cannot see the screen with eyes closed): a soft click when a
     long blink starts counting, a soft rising tone while the eyes stay closed, and a pop when
     the yes counts, so they know they can open their eyes.
   - Optional "Yes?" check: after a long blink it says "Yes?" and waits a few seconds, so the
     partner can cancel a yes that wasn't meant (blink.cancel()).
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
       onStatus: function (text, kind) {}, // "loading", "ready", "error", "stopped"
       // optional:
       yesSound: false,                    // don't play the chime on yes (the game makes its own)
       volume: function () { return 60; }, // use the game's volume (0..100) for the blink sounds
       say: function (text) {},            // speak "Yes?" with the game's own voice
       shouldCheck: function () { return true; }, // false = skip the "Yes?" check this time
       onPending: function (e) {},         // "Yes?" check started (e.seconds to cancel)
       onCancel: function () {}            // the partner cancelled that yes
       audioContext: function () { return ctx; }, // use the game's own sound engine (one engine per page)
       onLog: function (text) {},          // hear what the camera is doing (for finding problems)
       listening: function () { return true; }, // false while the game can't take an answer
       onCameras: function (list, inUseId) {}, // the cameras changed (plugged in, unplugged, named after permission)
       pageSound: function () { return false; }, // "Any sound": true while the page plays its own sound (not counted)
       onMeasure: function (m, t) {}         // every tracked frame's measurement (give it to other.feed(m, t))
     });
     blink.start();    // must follow a tap the first time on iPad (camera permission)
     blink.pause(true); blink.stop();
     blink.cancel();     // during a "Yes?" check: that wasn't a yes (returns true if one was cancelled)
     blink.confirmNow(); // during a "Yes?" check: count it now
   Settings and calibration are shared by every game on the site (localStorage "ag-long-blink").

   Other gestures (also called FaceGesture): the same detector can count a different movement as
   yes: open and close the mouth, raise the eyebrows, smile, purse the lips, nod, turn the head, or any sound into the microphone (no camera). See GESTURES below.
     LongBlink.create({ gesture: "mouth", ... })  // this page's own choice (not saved)
     blink.setGesture("smile")                    // choose and remember (site-wide); setGesture(g, false): this page only
     blink.config()                               // { hold, sensitivity, calib } of the gesture in use; change, then blink.save()
     blink.gestureInfo()                          // words for the page: name, meter, watch, ask, release, rest, doIt ...
   Every gesture has its own hold time, sensitivity and calibration. In the state, level means
   "how much of the gesture" (0 at rest .. 1 doing it fully). */
(function () {
  "use strict";

  var KEY = "ag-long-blink";
  var SCRIPT_URL = (document.currentScript && document.currentScript.src) || location.href;
  var BASE = new URL("../vendor/", SCRIPT_URL).href;

  var DEFAULTS = {
    v: 2,                // settings version
    gesture: "blink",    // what counts as yes: a key of GESTURES (Blink Yes page; a game can choose its own)
    gest: null,          // hold, sensitivity and calibration of the other gestures: { mouth: {hold, sensitivity, calib}, ... }
    hold: 0.5,           // seconds the eyes must stay closed
    sensitivity: 5,      // 1 (eyes must be fully shut) .. 10 (half closed is enough)
    eyes: "both",        // "both" | "left" | "right" (left / right of the picture on screen)
    guard: "gentle",     // head movement guard: "off" | "gentle" | "strict"
    gap: 1.5,            // seconds after a yes before another can count
    sound: true,         // chime when a yes counts
    progressSound: true, // click, rising tone and pop while the eyes are closed
    check: 0,            // "Yes?" check: seconds the partner has to cancel (0 = off)
    volume: 70,
    showVideo: true,
    camera: "",          // chosen camera deviceId ("" = front camera)
    rotate: "auto",      // turn the camera picture: "auto" (find the face) | 0 | 90 | 180 | 270 degrees clockwise
    autoRot: 0,          // the turn "auto" found last time, so it starts the right way up
    autoRotBy: null,     // the same, for each camera (by deviceId)
    mirror: true,        // show the picture like a mirror
    calib: null          // { blend:{open,closed}, earL:{open,closed}, earR:{open,closed}, pose:{yaw,pitch,roll}, at }
  };
  // Movement guard limits. speed: face widths per second. turn: degrees per second.
  // yaw/pitch: degrees away from the calibrated head position. settle: ms after a big movement.
  var GUARDS = {
    off:    { speed: Infinity, turn: Infinity, yaw: Infinity, pitch: Infinity, settle: 0 },
    gentle: { speed: 0.9, turn: 70, yaw: 32, pitch: 24, settle: 250 },
    strict: { speed: 0.45, turn: 35, yaw: 20, pitch: 14, settle: 450 }
  };
  // Without calibration, typical levels. For the other gestures "open" means at rest and
  // "closed" means doing the gesture (the names come from the long blink).
  var TYPICAL = {
    blend: { open: 0.05, closed: 0.62 }, earL: { open: 0.30, closed: 0.10 }, earR: { open: 0.30, closed: 0.10 },
    mouth: { open: 0.02, closed: 0.45 }, brows: { open: 0.08, closed: 0.6 }, smile: { open: 0.04, closed: 0.6 },
    pucker: { open: 0.05, closed: 0.6 },
    nod: { open: 0, closed: 20 }, turn: { open: 0, closed: 32 }, // degrees away from the usual head position
    turnL: { open: 0, closed: 32 }, turnR: { open: 0, closed: 32 },
    sound: { open: 0.22, closed: 0.55 } // loudness: 0 = -60 dB .. 1 = 0 dB
  };

  /* ---- Gestures ----
     Each one is a face movement the student holds for the hold time to say yes, then lets go
     before the next yes. They all use the same camera, face tracking, sounds, "Yes?" check,
     calibration and hold time code. Every gesture has its own hold time, sensitivity and
     calibration (the long blink keeps its own at the top of the settings, as before).
     Words: meter = what the meter shows, ask = what to do (for the game's hint), release = what
     happens before the next yes. head = a head movement (pitch: up/down, yaw: side to side). */
  var GESTURES = {
    blink:  { name: "Long blink", ask: "Long blink", meter: "Eyes closed", watch: "Watching for a long blink", release: "Waiting for eyes to open", hold: 0.5, minHold: 0.3, minRange: 0.15,
              rest: "Eyes open, looking at the screen", restHelp: "Ask the student to look at the screen with their eyes open and relaxed.", doIt: "a long-blink yes", doHelp: "Ask the student for a long-blink yes, as long as it feels comfortable.", short: "Short blink" },
    mouth:  { name: "Open and close the mouth", ask: "Open and close your mouth", meter: "Mouth open", watch: "Watching for an open mouth", release: "Waiting for the mouth to close", hold: 0.4, minHold: 0.15, minRange: 0.12,
              rest: "Mouth closed and relaxed", restHelp: "Ask the student to keep their mouth closed and relaxed, looking at the screen.", doIt: "opening the mouth", doHelp: "Ask the student to open their mouth wide, hold it a moment, then close it." },
    brows:  { name: "Raise the eyebrows", ask: "Raise your eyebrows", meter: "Eyebrows up", watch: "Watching for raised eyebrows", release: "Waiting for the eyebrows to come down", hold: 0.4, minHold: 0.15, minRange: 0.1,
              rest: "Face relaxed", restHelp: "Ask the student to relax their face, looking at the screen.", doIt: "raised eyebrows", doHelp: "Ask the student to raise their eyebrows, hold a moment, then relax." },
    smile:  { name: "Smile", ask: "Smile", meter: "Smile", watch: "Watching for a smile", release: "Waiting for the smile to relax", hold: 0.5, minHold: 0.15, minRange: 0.12,
              rest: "Face relaxed", restHelp: "Ask the student to relax their face (no smile), looking at the screen.", doIt: "a big smile", doHelp: "Ask the student for a big smile, held a moment, then relax." },
    // Puffed cheeks was tried and taken out (2026-12-02): MediaPipe's cheekPuff score hardly moves
    // on real faces, so it never counted.
    pucker: { name: "Purse the lips", ask: "Purse your lips", meter: "Lips pursed", watch: "Watching for pursed lips", release: "Waiting for the lips to relax", hold: 0.4, minHold: 0.15, minRange: 0.1,
              rest: "Face relaxed", restHelp: "Ask the student to relax their face, looking at the screen.", doIt: "pursed lips", doHelp: "Ask the student to purse their lips (like a kiss), hold a moment, then relax." },
    // Looking up (eyeLookUp scores) was tried and taken out (2026-12-02): it didn't count on a real iPad.
    nod:    { name: "Nod (head down, then up)", ask: "Nod", meter: "Head down", watch: "Watching for a nod", release: "Waiting for the head to come back", hold: 0.25, minHold: 0.15, minRange: 8, head: "pitch", sens: 3,
              rest: "Head still, looking at the screen", restHelp: "Ask the student to keep their head still, looking at the screen.", doIt: "a nod", doHelp: "Ask the student to nod: head down, then back up. Two or three nods are best." },
    turn:   { name: "Turn the head to the side", ask: "Turn your head", meter: "Head turned", watch: "Watching for a head turn", release: "Waiting for the head to turn back", hold: 0.4, minHold: 0.2, minRange: 12, head: "yaw", sens: 3,
              rest: "Head still, looking at the screen", restHelp: "Ask the student to keep their head still, looking at the screen.", doIt: "a head turn", doHelp: "Ask the student to turn their head to one side, then back. Either side counts." },
    // One side only (for a game moved with two head turns: right = forward, left = back). "Left" and
    // "right" are the student's own. The side comes from where the nose moves in the camera picture.
    turnL:  { name: "Turn the head left", ask: "Turn your head left", meter: "Head turned left", watch: "Watching for a head turn left", release: "Waiting for the head to turn back", hold: 0.4, minHold: 0.2, minRange: 12, head: "yaw", side: "L", sens: 3,
              rest: "Head still, looking at the screen", restHelp: "Ask the student to keep their head still, looking at the screen.", doIt: "a head turn to the left", doHelp: "Ask the student to turn their head to their left, then back to the middle." },
    turnR:  { name: "Turn the head right", ask: "Turn your head right", meter: "Head turned right", watch: "Watching for a head turn right", release: "Waiting for the head to turn back", hold: 0.4, minHold: 0.2, minRange: 12, head: "yaw", side: "R", sens: 3,
              rest: "Head still, looking at the screen", restHelp: "Ask the student to keep their head still, looking at the screen.", doIt: "a head turn to the right", doHelp: "Ask the student to turn their head to their right, then back to the middle." },
    // Not the camera: the microphone. Any sound (voice, hum, a tap) loud enough for the hold time.
    sound:  { name: "Any sound (microphone, no camera)", ask: "Make a sound", meter: "Sound", watch: "Listening for a sound", release: "Waiting for quiet", hold: 0.3, minHold: 0.1, minRange: 0.08, mic: true,
              rest: "Quiet", restHelp: "Keep the room as quiet as it usually is during the game (no one talking) for 3 seconds.", doIt: "a sound", doHelp: "Ask the student to make their sound (voice, hum, tap) two or three times, with quiet in between.", short: "Short sound" }
  };
  var GESTURE_ORDER = ["blink", "mouth", "brows", "smile", "pucker", "nod", "turn", "turnL", "turnR", "sound"];
  function validGesture(g) { return g && Object.prototype.hasOwnProperty.call(GESTURES, g) ? g : ""; }
  // The hold time, sensitivity and calibration for one gesture (inside settings s).
  function gestureConfig(s, g) {
    g = validGesture(g) || validGesture(s.gesture) || "blink";
    if (g === "blink") return s;
    if (!s.gest || typeof s.gest !== "object") s.gest = {};
    var G0 = GESTURES[g];
    if (!s.gest[g]) s.gest[g] = { hold: G0.hold, sensitivity: G0.sens || 5, calib: null, v: 2 };
    // Version 2 (2026-12-02): nod and head turn start less sensitive (they counted by mistake).
    if (G0.head && s.gest[g].v !== 2) { s.gest[g].hold = G0.hold; s.gest[g].sensitivity = G0.sens; s.gest[g].v = 2; }
    return s.gest[g];
  }

  function loadSettings() {
    var s = {};
    try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { s = {}; }
    // Version 1 saved a 1 second hold by default. Move anyone still on that old default to 0.5 s.
    if (!s.v) { if (s.hold === 1) s.hold = DEFAULTS.hold; s.v = DEFAULTS.v; }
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
  // A one-side head turn: the degrees turned, or 0 when the head turned the other way. In the camera
  // picture (not mirrored) the student's right is on the left, so turning to their right moves the
  // nose to the left (nose offset goes down).
  function sideTurn(pose, base, side) {
    if (!(pose && base && isFinite(base.yaw))) return 0;
    var d = Math.abs(pose.yaw - base.yaw);
    var n = Number(pose.nose), n0 = isFinite(Number(base.nose)) ? Number(base.nose) : 0;
    if (!isFinite(n)) return 0;
    return (side === "R" ? n < n0 : n > n0) ? d : 0;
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
  // Is the face on its side? Uses the face finder's points (0, 1: eyes, 3: mouth). Returns the
  // clockwise turn (0, 90 or 270) that stands it up. The face finder can't tell upside down
  // from the right way up by these points (it puts them the right way up either way), so upside
  // down is found by comparing how sure it is about the picture both ways (see checkTurn).
  function sidewaysTurn(k, w, h) {
    if (!k || k.length < 4) return 0;
    var ex = (k[0].x + k[1].x) / 2 * w, ey = (k[0].y + k[1].y) / 2 * h;
    var a = Math.atan2(k[3].x * w - ex, k[3].y * h - ey) * 180 / Math.PI; // 0 = mouth below the eyes
    return a > 55 && a < 125 ? 90 : a < -55 && a > -125 ? 270 : 0;
  }
  function measure(res, mirror) {
    if (!res || !res.faceLandmarks || !res.faceLandmarks.length) return null;
    var lm = res.faceLandmarks[0];
    var b = {};
    var cats = res.faceBlendshapes && res.faceBlendshapes[0] && res.faceBlendshapes[0].categories;
    if (cats) cats.forEach(function (c) { b[c.categoryName] = c.score; });
    var sh = function (k) { return Number(b[k]) || 0; };
    var bl = sh("eyeBlinkLeft"), br = sh("eyeBlinkRight");
    // Eye corners: 33/133 and 362/263. Lids: 159/145, 158/153 and 386/374, 385/380.
    var eA = ear(lm, 33, 133, 159, 145, 158, 153), eB = ear(lm, 362, 263, 386, 374, 385, 380);
    var aLeft = (lm[33].x + lm[133].x) < (lm[362].x + lm[263].x); // is eye A on the left of the camera picture?
    // "left" means the left of the picture on screen. The preview is usually mirrored, so then that is
    // the right of the camera picture.
    if (mirror === false) aLeft = !aLeft;
    var earLeftScreen = aLeft ? eB : eA, earRightScreen = aLeft ? eA : eB;
    var w = dist(lm[234], lm[454]) || 0.0001;
    var pose = poseFrom(res.facialTransformationMatrixes && res.facialTransformationMatrixes[0]);
    if (pose) pose.nose = (lm[1].x - (lm[234].x + lm[454].x) / 2) / w; // nose left (-) or right (+) of the face middle
    return {
      blend: (bl + br) / 2,
      earL: earLeftScreen, earR: earRightScreen,
      // Other gestures (MediaPipe face blendshapes, 0 = not at all .. 1 = fully)
      mouth: sh("jawOpen"),
      brows: Math.max(sh("browInnerUp"), (sh("browOuterUpLeft") + sh("browOuterUpRight")) / 2),
      smile: (sh("mouthSmileLeft") + sh("mouthSmileRight")) / 2,
      pucker: sh("mouthPucker"),
      cx: lm[1].x, cy: lm[1].y, w: w,
      pose: pose
    };
  }

  /* ---- MediaPipe loading (shared by every detector on the page) ---- */
  var landmarkerPromise = null, finderPromise = null, visionFiles = null;
  function loadLandmarker() {
    if (landmarkerPromise) return landmarkerPromise;
    landmarkerPromise = import(BASE + "mediapipe/vision_bundle.mjs").then(function (vision) {
      return vision.FilesetResolver.forVisionTasks(BASE + "mediapipe/wasm").then(function (files) {
        visionFiles = { vision: vision, files: files };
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
        var made = isSafari() ? make("CPU") : make("GPU").catch(function () { return make("CPU"); });
        return made.then(function (lmk) { keepOnDevice(files); return lmk; });
      });
    });
    landmarkerPromise.catch(function () { landmarkerPromise = null; });
    return landmarkerPromise;
  }

  /* ---- Keep the face tracking files on this device ----
     The face tracking files are big (about 14 MB). After they have loaded once, a small helper
     (blink-files-sw.js at the top of the site) keeps a copy on this device, so the camera starts
     quickly next time and still works on a weak or missing internet connection. It only ever
     handles the files in blink/vendor/; every other file loads from the internet as usual. */
  var swReg = null;
  function registerKeeper() {
    if (swReg || !("serviceWorker" in navigator) || !window.isSecureContext) return swReg;
    try {
      swReg = navigator.serviceWorker.register(new URL("../../blink-files-sw.js", SCRIPT_URL).href, { scope: new URL("./", location.href).href });
      swReg.catch(function () { swReg = null; });
    } catch (e) { swReg = null; }
    return swReg;
  }
  function keepOnDevice(files) {
    var reg = registerKeeper();
    if (!reg) return;
    var list = [BASE + "mediapipe/vision_bundle.mjs", BASE + "face_landmarker.task", BASE + "face_detector.tflite"];
    if (files && files.wasmLoaderPath) list.push(new URL(files.wasmLoaderPath, location.href).href);
    if (files && files.wasmBinaryPath) list.push(new URL(files.wasmBinaryPath, location.href).href);
    // The files are in the browser's own cache by now, so this does not download them again.
    navigator.serviceWorker.ready.then(function (r) {
      if (r.active) r.active.postMessage({ type: "keep", files: list });
    }).catch(function () { /* not kept: they just load from the internet next time */ });
  }
  registerKeeper();
  // A small face finder (the one inside the face landmarker), used only to work out which way up
  // the camera picture is. If it can't load, the picture is simply not turned automatically.
  function loadFinder() {
    if (finderPromise) return finderPromise;
    finderPromise = loadLandmarker().then(function () {
      return visionFiles.vision.FaceDetector.createFromOptions(visionFiles.files, {
        baseOptions: { modelAssetPath: BASE + "face_detector.tflite", delegate: "CPU" },
        runningMode: "IMAGE",
        minDetectionConfidence: 0.3
      });
    });
    finderPromise.catch(function () { finderPromise = null; });
    return finderPromise;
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
      moving: false, offPose: false, yesCount: 0, pending: false
    };
    var CUE = 0.12; // seconds closed before the click and rising tone start (most quick blinks are over by then)
    var cueOn = false, pending = null;
    var smooth = null, prev = null, speedE = 0, turnE = 0, lastBigMove = -1e9;
    var armed = false, calmStart = 0, calmLen = 0, calmEnd = 0; // head gestures
    var holdStart = 0, holdSpoiled = "", dipStart = 0, needOpen = false, openSince = 0, lastYes = -1e9, faceLostAt = 0;

    function status(text, kind) { if (opts.onStatus) opts.onStatus(text, kind || "info"); }
    // For finding problems: opts.onLog(text) hears what the camera is doing (Shape Explorer ?debug=1).
    function log(text) { if (opts.onLog) { try { opts.onLog(text); } catch (e) { /* ignore */ } } }
    // Which gesture counts as yes. opts.gesture (or setGesture(g, false)) is this page's own choice;
    // otherwise the site-wide saved choice.
    var ownGesture = validGesture(opts.gesture);
    var gesture = ownGesture || validGesture(settings.gesture) || "blink";
    function G() { return GESTURES[gesture]; }
    function C() { return gestureConfig(settings, gesture); }   // hold, sensitivity, calib of the gesture
    function isHead() { return !!G().head; }
    function isMic() { return !!G().mic; }
    function levels(sig) {
      if (sig === "sound") return { open: 0, closed: 1 }; // the sound meter shows the real loudness; the line is set directly
      var c = gesture === "blink" ? settings.calib && settings.calib[sig] : C().calib;
      var min = gesture === "blink" ? 0.01 : G().minRange * 0.5;
      return c && isFinite(c.open) && isFinite(c.closed) && Math.abs(c.closed - c.open) > min ? c : TYPICAL[sig];
    }
    function signal() {
      if (gesture !== "blink") return gesture;
      return settings.eyes === "left" ? "earL" : settings.eyes === "right" ? "earR" : "blend";
    }
    // Head gestures: how far (degrees) the head is from where it usually is.
    function headValue(pose, base) {
      var ax = G().head;
      if (!(pose && base && isFinite(base[ax]))) return 0;
      if (G().side) return sideTurn(pose, base, G().side);
      var d = pose[ax] - base[ax], dir = ax === "pitch" && C().calib && C().calib.dir;
      return dir ? Math.max(0, d * dir) : Math.abs(d); // a calibrated nod only counts in its own direction
    }
    function normalize(sig, v, open) { var c = levels(sig); if (open == null) open = c.open; return clamp((v - open) / (c.closed - open), 0, 1); }

    /* ---- Following the student's own "eyes open" level and head position ----
       Where the student looks changes how open the eyes look to the camera. Looking down at a
       phone's screen (at a game's question or shape, below the camera) makes open eyes look half
       closed, compared with calibration looking at the camera picture near the camera. Then the
       eyes never looked "open again" after a yes, so no more yeses counted, and the head looked
       "turned away". So the open level and the head position follow what has been usual over the
       last few seconds (within limits). Calibration is still the starting point. */
    var hist = { sig: "", v: [], t: [] }, openAdj = null, openAdjAt = 0;
    var poseHist = [], poseBase = null, poseBaseAt = 0;
    function usualOpen(sig, raw, t) {
      var c = levels(sig);
      if (isHead() || isMic()) return c.open; // a head gesture is measured from the usual head position already
      if (hist.sig !== sig) { hist = { sig: sig, v: [], t: [] }; openAdj = null; }
      hist.v.push(raw); hist.t.push(t);
      while (hist.t.length && t - hist.t[0] > 8000) { hist.t.shift(); hist.v.shift(); }
      if (t - openAdjAt > 500 && hist.v.length >= 12) {
        openAdjAt = t;
        var dir = c.closed > c.open ? 1 : -1, range = Math.abs(c.closed - c.open);
        var q = quantile(hist.v, dir > 0 ? 0.2 : 0.8), drift = (q - c.open) * dir;
        // Only when the usual open level has moved clearly towards closed; at most half way.
        openAdj = drift > range * 0.1 ? c.open + dir * Math.min(drift, range * 0.5) : null;
      }
      return openAdj == null ? c.open : openAdj;
    }
    function usualPose(pose, eyesOpen, t) {
      if (pose && eyesOpen) { poseHist.push({ t: t, p: pose }); }
      while (poseHist.length && t - poseHist[0].t > 10000) poseHist.shift();
      if (t - poseBaseAt > 500) {
        poseBaseAt = t;
        poseBase = poseHist.length >= 12 ? {
          yaw: median(poseHist.map(function (e) { return e.p.yaw; })),
          pitch: median(poseHist.map(function (e) { return e.p.pitch; })),
          nose: median(poseHist.map(function (e) { return isFinite(e.p.nose) ? e.p.nose : 0; }))
        } : null;
      }
      return poseBase;
    }
    function farFrom(pose, ref, g) { return !!(ref && (Math.abs(pose.yaw - ref.yaw) > g.yaw || Math.abs(pose.pitch - ref.pitch) > g.pitch)); }
    // The sound line (how loud counts) is set directly: by calibration, dragging the line, or the slider.
    function soundLine() { var v = Number(C().line); return isFinite(v) && v > 0 ? clamp(v, 0.05, 0.95) : 0.45; }
    // Below this the gesture still counts as held (a short dip is not the end), and the student
    // must come back below "reopen" before the next yes.
    // (Sound: close to the line, so a noisy room just under the line still counts as quiet.)
    function holdLevel(thr) { return isMic() ? thr - 0.04 : thr * 0.8; }
    function reopenLevel(thr) { return isMic() ? Math.max(0.02, thr - 0.05) : thr * 0.6; }
    function dipMs() { return isMic() ? 250 : 140; } // a voice has short gaps between sounds
    function threshold() { if (isMic()) return soundLine(); return clamp(0.78 - ((Number(C().sensitivity) || 5) - 1) * 0.05, 0.25, 0.85); }
    // A head gesture IS a head movement, so the movement guard doesn't apply to it.
    function guard() { return isHead() || isMic() ? GUARDS.off : GUARDS[settings.guard] || GUARDS.gentle; }
    function holdTime() { var h = Number(C().hold); return isFinite(h) && h > 0 ? h : G().hold; }

    function step(m, t, talking) {
      if (talking) { if (holdStart || (smooth != null && smooth >= threshold())) needOpen = true; holdStart = 0; dipStart = 0; st.hold = 0; cueOff(); st.face = true; return; }
      var g = guard(), thr = threshold(), reopen = reopenLevel(thr);
      st.threshold = thr; st.gesture = gesture; st.holdTime = holdTime();
      if (m && isHead()) m[gesture] = headValue(m.pose, poseBase || (C().calib && C().calib.pose));
      if (collector) collector.push({ m: m, t: t });
      if (!m) {
        if (st.face) faceLostAt = t;
        st.face = false; st.level = 0; st.hold = 0; prev = null; smooth = null;
        if (holdStart) { holdStart = 0; }
        needOpen = false; cueOff();
        st.phase = paused ? "paused" : "noface"; st.note = "Looking for a face";
        return;
      }
      if (!st.face) lastBigMove = t; // treat a face that just came back as "just moved"
      st.face = true;
      var sig = signal();
      var raw = m[sig];
      if (!isFinite(raw)) { if (gesture === "blink") raw = m.blend, sig = "blend"; else raw = levels(sig).open; }
      var openLvl = usualOpen(sig, raw, t);
      var lvl = normalize(sig, raw, openLvl);
      st.open = openLvl; st.calibOpen = levels(sig).open;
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
      var cp = (C().calib && C().calib.pose) || (settings.calib && settings.calib.pose);
      // Turned away: far from the calibrated position AND from where the head has usually been lately.
      var usual = m.pose ? usualPose(m.pose, smooth < reopen, t) : null;
      st.offPose = !isHead() && !isMic() && !!(m.pose && cp && farFrom(m.pose, cp, g) && (!usual || farFrom(m.pose, usual, g)));
      st.pose = m.pose;

      if (paused) { st.phase = "paused"; st.hold = 0; holdStart = 0; st.note = "Paused"; cueOff(); return; }

      // The game isn't taking an answer right now (for example while it gives feedback). Don't count
      // a blink (and don't play the "counted" pop), and the eyes must open before the next yes.
      var listen = true;
      try { listen = !opts.listening || opts.listening() !== false; } catch (e) { listen = true; }
      if (!listen) {
        if (holdStart || smooth >= thr) needOpen = true;
        holdStart = 0; dipStart = 0; st.hold = 0; cueOff();
        st.phase = "waiting"; st.note = "Waiting for the next question";
        return;
      }

      // After a yes the eyes must open again.
      if (needOpen) {
        if (smooth < reopen) { if (!openSince) openSince = t; if (t - openSince > 150) { needOpen = false; openSince = 0; } }
        else openSince = 0;
        st.phase = "yes"; st.hold = needOpen ? 1 : 0; st.note = needOpen ? "Yes! " + G().release : "";
        if (needOpen) return;
      }

      // Head gestures: the head must have been still in its usual place just before (a deliberate
      // movement, not drifting), and the yes counts when it comes back.
      if (isHead()) {
        if (smooth < reopen) { if (!calmStart) calmStart = t; }
        else if (calmStart) { calmLen = t - calmStart; calmEnd = t; calmStart = 0; }
      }
      var closed = holdStart ? smooth >= holdLevel(thr) : smooth >= thr;
      if (closed) {
        dipStart = 0;
        if (!holdStart) {
          holdStart = t; holdSpoiled = ""; armed = false;
          if (t - lastBigMove < g.settle) holdSpoiled = "head moved";
          if (isHead() && (calmLen < 500 || t - calmEnd > 1200)) holdSpoiled = "head was not still first";
          else if (isHead() && t - calmEnd > 500) holdSpoiled = "head moved too slowly (a nod or turn is quick)";
        }
        if (st.moving) holdSpoiled = "head moved";
        else if (st.offPose) holdSpoiled = "head turned away";
        var held = (t - holdStart) / 1000;
        var hold = holdTime();
        st.hold = clamp(held / hold, 0, 1);
        if (holdSpoiled) { st.phase = "blocked"; st.note = G().meter + ", but the " + holdSpoiled + ". Not counted."; cueOff(); return; }
        if (t - lastYes < settings.gap * 1000 || pending) { st.phase = "wait"; st.note = pending ? "Checking the last yes." : "Just had a yes. Waiting a moment."; return; }
        st.phase = "holding"; st.note = G().meter + " " + held.toFixed(1) + " s";
        if (isHead() && held > hold + 3) { holdSpoiled = "head stayed there too long"; armed = false; return; }
        if (held >= hold && (settled || (finderAt && t - finderAt > 3000) || t - startedAt > 15000)) {
          if (!isHead()) fire(t, held);
          else if (!armed) { armed = true; cueOff(); st.note = "Now back to the middle for yes"; }
          else st.note = "Now back to the middle for yes";
        }
        else if (!cueOn && held >= Math.min(CUE, hold * 0.5)) { cueOn = true; cueStart(hold - held); }
      } else if (holdStart) {
        // A very short flicker open (tracking noise) does not end the hold.
        if (!dipStart) dipStart = t;
        if (armed && smooth < reopen) { var hl = (dipStart - holdStart) / 1000; armed = false; dipStart = 0; fire(t, hl); return; }
        if (t - dipStart > (armed ? 1000 : dipMs())) {
          if (armed) { armed = false; holdStart = 0; dipStart = 0; st.hold = 0; st.phase = "open"; st.note = "Didn't come back to the middle. Not a yes."; return; }
          var len = (dipStart - holdStart) / 1000;
          holdStart = 0; dipStart = 0; st.hold = 0; cueOff();
          st.phase = "open";
          st.note = holdSpoiled ? "Not counted: the " + holdSpoiled + "." : len < holdTime() ? (G().short || "Too short") + " (" + len.toFixed(1) + " s). Not a yes." : "";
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
      cueOff();
      if (settings.progressSound) pop();
      var e = { time: Date.now(), held: held, count: st.yesCount, gesture: gesture };
      var secs = Number(settings.check) || 0;
      if (secs > 0 && (!opts.shouldCheck || opts.shouldCheck())) {
        pending = { e: e, timer: setTimeout(commit, secs * 1000) };
        st.pending = true; st.note = "Yes? Waiting " + secs + " s in case it wasn't a yes.";
        setTimeout(function () {
          if (!pending) return;
          askSound();
          if (opts.say) opts.say("Yes?"); else defaultSay("Yes?");
        }, settings.progressSound ? 180 : 0);
        if (opts.onPending) opts.onPending({ seconds: secs, held: held });
        return;
      }
      yes(e);
    }
    function yes(e) {
      if (settings.sound && opts.yesSound !== false) chime();
      if (opts.onYes) opts.onYes(e);
    }
    function commit() {
      if (!pending) return;
      var e = pending.e; clearTimeout(pending.timer); pending = null; st.pending = false;
      if (st.note.indexOf("Yes?") === 0) st.note = "Yes!";
      yes(e);
    }
    function cancel() {
      if (!pending) return false;
      clearTimeout(pending.timer); pending = null; st.pending = false;
      st.yesCount = Math.max(0, st.yesCount - 1); st.note = "That yes was cancelled.";
      if (opts.onCancel) opts.onCancel();
      if (opts.onUpdate) opts.onUpdate(st);
      return true;
    }
    function defaultSay(text) {
      if (!window.speechSynthesis || !window.SpeechSynthesisUtterance || vol() <= 0) return;
      try { var u = new SpeechSynthesisUtterance(text); u.rate = 0.95; u.volume = vol() / 100; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (err) { /* no voice */ }
    }

    /* ---- Turning the picture ----
       Some cameras (often a plug-in webcam, or one clipped on upside down) send the picture upside down
       or on its side. Face tracking only finds faces that are the right way up, so the picture is
       turned before it goes to the face tracker, and the preview is turned the same way.
       "auto": if no face is found, other turns are tried quietly; if a face is found the wrong way up,
       the picture is turned to stand it upright. The turn that works is remembered. */
    var settled = true, startedAt = 0, finderAt = 0; // "auto": no yes counts until the picture is known to be the right way up
    var rot = 0, finder = null, lastCheck = 0, checksSinceStart = 0, votes = [], frames = 0;
    var canvas = null, cctx = null, canvas2 = null, cctx2 = null, previews = [video];
    function fixedTurn() { var r = Number(settings.rotate); return settings.rotate === "auto" || !isFinite(r) ? -1 : ((r % 360) + 360) % 360; }
    function setRot(r, remember) {
      r = ((r % 360) + 360) % 360;
      if (r !== rot) { rot = r; prev = null; smooth = null; holdStart = 0; votes = []; cueOff(); applyPreview(); }
      if (remember && settings.rotate === "auto") {
        // Remembered for each camera, so a built-in camera and an upside-down plug-in one each
        // start the right way up.
        var id = cameraId(), by = Object.assign({}, settings.autoRotBy || {});
        if (settings.autoRot !== r || (id && by[id] !== r)) {
          settings.autoRot = r; if (id) by[id] = r; settings.autoRotBy = by;
          var cur = loadSettings(); cur.autoRot = r; cur.autoRotBy = by; saveSettings(cur); // keep other pages' changes
        }
      }
      st.rotation = rot;
    }
    // maxSide: make the copy smaller (the face finder only needs a small picture, and a phone is
    // much quicker with one).
    function drawTurned(cv, cx, r, maxSide) {
      var k = maxSide ? Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight)) : 1;
      var w = Math.round(video.videoWidth * k), h = Math.round(video.videoHeight * k), side = r === 90 || r === 270;
      var cw = side ? h : w, ch = side ? w : h;
      if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
      cx.setTransform(1, 0, 0, 1, 0, 0);
      cx.translate(cw / 2, ch / 2);
      cx.rotate(r * Math.PI / 180);
      cx.drawImage(video, -w / 2, -h / 2, w, h);
      return cv;
    }
    function frameFor(r) {
      if (!r) return video;
      if (!canvas) { canvas = document.createElement("canvas"); cctx = canvas.getContext("2d"); }
      return drawTurned(canvas, cctx, r);
    }
    function applyPreview() {
      previews.forEach(function (el) {
        if (!el || !el.style) return;
        var s = 1;
        if (rot === 90 || rot === 270) {
          var W = el.clientWidth, H = el.clientHeight;
          if (W && H) {
            var fit = (window.getComputedStyle ? getComputedStyle(el).objectFit : "") || "contain";
            var vw = video.videoWidth || 4, vh = video.videoHeight || 3;
            if (fit === "cover") s = Math.max(W / H, H / W);
            else { var k = Math.min(W / vw, H / vh); s = Math.min(W / (vh * k), H / (vw * k)); } // fit the turned picture in the box
          }
        }
        el.style.transform = (settings.mirror === false ? "" : "scaleX(-1) ") + "rotate(" + rot + "deg)" + (s !== 1 ? " scale(" + s.toFixed(3) + ")" : "");
      });
    }
    window.addEventListener("resize", applyPreview);
    // "auto": now and then, ask the face finder how sure it is that there is a face in the picture
    // as it is, and turned upside down (and on its sides if neither finds one). An upside-down face
    // is found much less surely. After 3 checks in a row agree on a different turn, use it.
    function bestFace(r) {
      if (!canvas2) { canvas2 = document.createElement("canvas"); cctx2 = canvas2.getContext("2d"); }
      var cv = drawTurned(canvas2, cctx2, r, 320), res = finder.detect(cv), best = null;
      (res && res.detections || []).forEach(function (d) {
        var sc = d.categories && d.categories[0] ? d.categories[0].score : 0;
        if (!best || sc > best.score) best = { score: sc, k: d.keypoints, w: cv.width, h: cv.height };
      });
      return best;
    }
    function checkTurn(t) {
      if (fixedTurn() >= 0 || !finder || pending || paused) return;
      // Often just after the camera starts or while no face is found; otherwise every 3 seconds.
      var every = checksSinceStart < 8 || !st.face ? 400 : 3000;
      if (t - lastCheck < every) return;
      lastCheck = t; checksSinceStart++;
      var cur = bestFace(rot), flip = bestFace((rot + 180) % 360);
      var pick = rot, pickFace = cur, s0 = cur ? cur.score : 0, s1 = flip ? flip.score : 0;
      if (s1 > s0 + 0.12) { pick = (rot + 180) % 360; pickFace = flip; }
      if (!cur && !flip) {
        [90, 270].forEach(function (d) {
          var f = bestFace((rot + d) % 360);
          if (f && (!pickFace || f.score > pickFace.score)) { pick = (rot + d) % 360; pickFace = f; }
        });
      }
      if (!pickFace) { votes = []; return; }
      pick = (pick + sidewaysTurn(pickFace.k, pickFace.w, pickFace.h)) % 360;
      votes.push(pick); if (votes.length > 3) votes.shift();
      if (votes.length === 3 && votes[0] === votes[1] && votes[1] === votes[2]) {
        if (pick !== rot) setRot(pick, true);
        else if (settings.autoRot !== rot) setRot(rot, true);
        votes = []; settled = true;
      }
    }

    // Health: when the camera picture last moved, and how face tracking is going.
    var lastFrameAt = 0, lastDetectOk = 0, detectFails = 0, detectMs = 0, nextDetectAt = 0;
    var fpsCount = 0, fpsAt = 0;
    var watchdog = 0, nudgedAt = 0, recovering = false, restarts = [], camGen = 0;

    function loop() {
      if (!running) return;
      raf = requestAnimationFrame(loop);
      if (!landmarker || recovering || video.readyState < 2 || !video.videoWidth) return;
      if (video.currentTime === lastVideoTime) return;
      lastVideoTime = video.currentTime;
      var now = performance.now();
      lastFrameAt = now;
      // A phone can't always track every frame. Leave it time between frames for the picture,
      // the game and the sounds, so nothing gets stuck (at most about two thirds of the time).
      if (now < nextDetectAt) return;
      var t = now;
      if (t <= lastTs) t = lastTs + 1;
      lastTs = t;
      if (++frames % 30 === 1) applyPreview(); // the preview box may have changed size
      try { checkTurn(t); } catch (e) { finder = null; settled = true; } // never let this stop the watching
      var res, t0 = performance.now();
      try {
        res = landmarker.detectForVideo(frameFor(rot), t);
        detectFails = 0; lastDetectOk = t0;
        fpsCount++; if (t0 - fpsAt >= 1000) { st.fps = Math.round(fpsCount * 1000 / (t0 - fpsAt)); fpsCount = 0; fpsAt = t0; }
      } catch (e) {
        if (++detectFails === 1 && window.console) console.warn("LongBlink: face tracking problem", e);
        return;
      } finally {
        var d = performance.now() - t0;
        detectMs = detectMs ? detectMs * 0.85 + d * 0.15 : d;
        nextDetectAt = performance.now() + Math.min(detectMs * 0.5, 150);
        st.detectMs = Math.round(detectMs);
      }
      // A problem in one frame (for example with a sound) must never stop the camera watching.
      var mm = null;
      try { mm = measure(res, settings.mirror); step(mm, t); } catch (e) { reportOnce(e); }
      try { if (opts.onUpdate) opts.onUpdate(st); } catch (e) { reportOnce(e); }
      // Other detectors can watch for other movements on the same camera (see feed below).
      if (opts.onMeasure) { try { opts.onMeasure(mm && settled ? Object.assign({}, mm) : null, t); } catch (e) { reportOnce(e); } }
    }

    /* ---- Keeping the camera going ----
       On an iPhone or iPad the camera picture can stop: the phone may pause the video, end the
       camera when it is busy or hot, or lose the face tracker's drawing memory. Every second this
       checks that the picture is still moving and face tracking still works. If not, it nudges the
       video, then starts the camera (or face tracking) again by itself and says so on screen.
       If that keeps failing (3 times in a minute), it stops and asks for a tap on Start camera. */
    function playVideo() { try { var p = video.play(); if (p && p.catch) p.catch(function () {}); } catch (e) { /* ignore */ } }
    function checkHealth() {
      if (!running || recovering || document.hidden) return;
      if (isMic()) return;
      var now = performance.now();
      var track = stream && stream.getVideoTracks()[0];
      if (!track || track.readyState === "ended") { recover("camera", "The camera stopped."); return; }
      if (video.paused) playVideo();
      var still = now - lastFrameAt;
      if (still > 6000) { recover("camera", "The camera picture froze."); return; }
      if (still > 2500 && now - nudgedAt > 2500) {
        // Often enough to get an iPhone's picture moving again.
        nudgedAt = now; log("picture still for " + Math.round(still) + " ms: nudging the video");
        try { if (video.srcObject !== stream) video.srcObject = stream; else { video.srcObject = null; video.srcObject = stream; } } catch (e) { /* ignore */ }
        playVideo();
      }
      if (landmarker && detectFails >= 10 && now - lastDetectOk > 4000) recover("tracker", "Face tracking stopped.");
    }
    function recover(kind, why) {
      var now = performance.now();
      restarts = restarts.filter(function (x) { return now - x < 60000; });
      if (restarts.length >= 3) { giveUp(why); return; }
      restarts.push(now);
      recovering = true;
      st.recoveries = (st.recoveries || 0) + 1; st.lastRecovery = why;
      holdStart = 0; dipStart = 0; smooth = null; prev = null; st.hold = 0; cueOff();
      if (window.console) console.warn("LongBlink: " + why + " Starting the " + kind + " again.");
      log("restart " + kind + ": " + why);
      status(why + " Starting it again…", "loading");
      if (opts.onRecover) { try { opts.onRecover({ kind: kind, reason: why }); } catch (e) { /* ignore */ } }
      (kind === "tracker" ? restartTracker() : restartCamera()).then(function () {
        if (!running) return;
        recovering = false;
        var t = performance.now();
        lastFrameAt = t; lastDetectOk = t; detectFails = 0; lastVideoTime = -1; nudgedAt = t;
        status(G().watch, "ready");
      }).catch(function (err) {
        recovering = false;
        if (!running || (err && err.message === "stopped")) return;
        giveUp(kind === "camera" ? friendly(err) : why);
      });
    }
    function giveUp(why) {
      stop();
      status(why + " Tap Start camera to try again.", "error");
    }
    function attachStream(s) {
      var old = stream;
      stream = s;
      video.srcObject = s;
      playVideo();
      // Other previews of the same camera (for example on the calibration screen) follow along.
      previews.forEach(function (el) {
        if (el && el !== video && el.srcObject && el.srcObject === old) {
          el.srcObject = s; try { var p = el.play(); if (p && p.catch) p.catch(function () {}); } catch (e) { /* ignore */ }
        }
      });
      s.getVideoTracks().forEach(function (tr) {
        tr.addEventListener("mute", function () { log("camera muted by the device"); });
        tr.addEventListener("unmute", function () { log("camera unmuted"); });
        tr.addEventListener("ended", function () {
          log("camera ended");
          if (running && !recovering && stream === s && !document.hidden) recover("camera", "The camera stopped.");
        });
      });
    }
    function restartCamera() {
      var gen = ++camGen, old = stream, before = cameraId();
      if (old) old.getTracks().forEach(function (tr) { tr.stop(); });
      return openCamera().then(function (s) {
        if (!running || gen !== camGen) { s.getTracks().forEach(function (tr) { tr.stop(); }); throw new Error("stopped"); }
        stream = old; // so the previews know which stream to swap
        attachStream(s);
        if (cameraId() !== before) cameraChanged();
      });
    }

    /* ---- Choosing the camera ----
       settings.camera is the chosen camera ("" = the built-in front camera). It is remembered on
       this device. Plugging in the chosen camera switches to it; unplugging the camera in use
       switches to another one. */
    function cameraId() {
      var tr = stream && stream.getVideoTracks()[0];
      try { return (tr && tr.getSettings && tr.getSettings().deviceId) || ""; } catch (e) { return ""; }
    }
    function listCameras() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return Promise.resolve([]);
      return navigator.mediaDevices.enumerateDevices().then(function (d) {
        var cams = d.filter(function (x) { return x.kind === "videoinput"; });
        var named = cams.filter(function (x) { return x.deviceId; });
        return named.length ? named : cams;
      }).catch(function () { return []; });
    }
    function tellCameras() {
      if (!opts.onCameras) return;
      listCameras().then(function (list) { try { opts.onCameras(list, cameraId()); } catch (e) { /* ignore */ } });
    }
    // A different camera is now in use: start it the right way up (as found for that camera before),
    // or find which way up it is.
    function cameraChanged() {
      if (fixedTurn() < 0) {
        var by = settings.autoRotBy || {}, id = cameraId();
        if (id && by[id] != null) setRot(Number(by[id]));
        else settled = false; // no yes until it knows which way up this camera is
        checksSinceStart = 0; lastCheck = 0; votes = []; startedAt = performance.now();
      }
      tellCameras();
    }
    function switchCamera(msg) {
      if (recovering || !running) return Promise.resolve();
      recovering = true;
      holdStart = 0; dipStart = 0; smooth = null; prev = null; st.hold = 0; cueOff();
      log(msg);
      status(msg, "loading");
      return restartCamera().then(function () {
        if (!running) return;
        recovering = false;
        var t = performance.now();
        lastFrameAt = t; lastDetectOk = t; detectFails = 0; lastVideoTime = -1; nudgedAt = t;
        status(G().watch, "ready");
        tellCameras();
      }).catch(function (err) {
        recovering = false;
        if (!running || (err && err.message === "stopped")) return;
        giveUp(friendly(err));
      });
    }
    function useCamera(id) {
      settings.camera = id || "";
      var cur = loadSettings(); cur.camera = settings.camera; saveSettings(cur);
      if (!running || (id && id === cameraId())) { tellCameras(); return Promise.resolve(); }
      return switchCamera("Changing the camera…");
    }
    function onDeviceChange() {
      listCameras().then(function (list) {
        try { if (opts.onCameras) opts.onCameras(list, cameraId()); } catch (e) { /* ignore */ }
        if (!running || recovering) return;
        var cur = cameraId();
        var has = function (id) { return list.some(function (d) { return d.deviceId === id; }); };
        if (settings.camera && settings.camera !== cur && has(settings.camera)) switchCamera("The chosen camera was plugged in. Changing to it…");
        else if (cur && list.length && list[0].deviceId && !has(cur)) switchCamera("The camera was unplugged. Changing camera…");
      });
    }
    try { if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener("devicechange", onDeviceChange); } catch (e) { /* ignore */ }
    function restartTracker() {
      var old = landmarker;
      landmarker = null;
      try { if (old && old.close) old.close(); } catch (e) { /* ignore */ }
      landmarkerPromise = null;
      return loadLandmarker().then(function (lmk) {
        if (!running) { try { lmk.close(); } catch (e) { /* ignore */ } landmarkerPromise = null; throw new Error("stopped"); }
        landmarker = lmk;
      });
    }
    // An iPhone may pause the video (for example when another sound starts). Play it again.
    video.addEventListener("pause", function () {
      if (running && !recovering && !document.hidden && stream) log("video paused by the device");
      if (running && !recovering && !document.hidden && stream) setTimeout(function () { if (running && video.paused) playVideo(); }, 250);
    });

    var reported = false;
    function reportOnce(e) {
      if (reported) return; reported = true;
      if (window.console) console.error("LongBlink:", e);
      try { if (tone) { tone = null; } settings.progressSound = false; } catch (x) { /* ignore */ }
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
      if (isMic()) return startMic();
      status("Starting the camera…", "loading");
      st.phase = "loading";
      return openCamera().then(function (s) {
        attachStream(s);
        status("Loading face tracking…", "loading");
        return loadLandmarker();
      }).then(function (lmk) {
        if (!stream) throw new Error("stopped");
        landmarker = lmk; running = true; lastVideoTime = -1; recovering = false;
        var now = performance.now();
        lastFrameAt = now; lastDetectOk = now; detectFails = 0; nudgedAt = now; restarts = []; nextDetectAt = 0;
        clearInterval(watchdog); watchdog = setInterval(checkHealth, 1000);
        var fixed = fixedTurn(), by = settings.autoRotBy || {}, known = by[cameraId()];
        setRot(fixed >= 0 ? fixed : known != null ? Number(known) : Number(settings.autoRot) || 0); applyPreview();
        checksSinceStart = 0; lastCheck = 0; votes = []; startedAt = performance.now(); finderAt = 0; settled = fixed >= 0;
        tellCameras(); // the camera names can be read now that the camera is allowed
        loadFinder().then(function (f) { finder = f; finderAt = performance.now(); }).catch(function () { finder = null; settled = true; });
        st.phase = "noface"; st.note = "Looking for a face";
        status(G().watch, "ready");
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
    /* ---- The microphone (the "Any sound" gesture) ----
       Only the loudness is measured, many times a second, inside the browser. Nothing is recorded,
       saved or sent. Echo cancellation keeps the game's own sounds out where the device can, and
       nothing counts while the page is speaking (see listening below). */
    var mic = null; // { stream, ctx, own, src, an, buf, timer }
    function startMic() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        var e0 = new Error(location.protocol === "https:" || location.hostname === "localhost" ? "This browser cannot use the microphone." : "The microphone only works on a secure (https) page.");
        status(e0.message, "error"); return Promise.reject(e0);
      }
      status("Starting the microphone…", "loading");
      st.phase = "loading";
      return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, video: false }).then(function (s) {
        var ctx = ready() ? actx : null, own = false;
        if (!ctx) { var AC = window.AudioContext || window.webkitAudioContext; ctx = new AC(); own = true; if (!actx) actx = ctx; }
        if (ctx.state === "suspended" && ctx.resume) ctx.resume();
        var src = ctx.createMediaStreamSource(s), an = ctx.createAnalyser();
        an.fftSize = 1024; src.connect(an); // not connected to the speakers
        mic = { stream: s, ctx: ctx, own: own, src: src, an: an, buf: new Float32Array(an.fftSize), timer: 0 };
        running = true; lastTs = 0; settled = true;
        st.phase = "open"; st.note = "";
        status(G().watch, "ready");
        document.addEventListener("visibilitychange", onVisibility);
        s.getAudioTracks().forEach(function (tr) {
          tr.addEventListener("ended", function () { if (running && mic && mic.stream === s) giveUp("The microphone stopped."); });
        });
        mic.timer = setInterval(micTick, 33);
      }).catch(function (err) {
        stopMic();
        var n = err && err.name;
        var msg = n === "NotAllowedError" || n === "SecurityError" ? "The microphone is blocked. Allow the microphone for this page in the browser settings, then try again."
          : n === "NotFoundError" ? "No microphone was found." : n === "NotReadableError" ? "The microphone is busy. Close other apps that use it, then try again."
          : (err && err.message) || "Something went wrong starting the microphone.";
        status(msg, "error");
        throw new Error(msg);
      });
    }
    // Echo cancellation is off: on an iPhone it turns other sound down and changes the levels. So the
    // page's own sounds are left out by not listening while they play (speech, pop, chime).
    var speakingUntil = 0, env = 0;
    function muteFor(sec) { speakingUntil = Math.max(speakingUntil, performance.now() + sec * 1000 + 250); }
    function micTick() {
      if (!running || !mic) return;
      if (mic.ctx.state === "suspended" && mic.ctx.resume) mic.ctx.resume();
      var b = mic.buf, sum = 0;
      if (mic.an.getFloatTimeDomainData) mic.an.getFloatTimeDomainData(b);
      else { var u = new Uint8Array(b.length); mic.an.getByteTimeDomainData(u); for (var j = 0; j < u.length; j++) b[j] = (u[j] - 128) / 128; }
      for (var i = 0; i < b.length; i++) sum += b[i] * b[i];
      var rms = Math.sqrt(sum / b.length), db = 20 * Math.log10(rms || 1e-6);
      var t = performance.now(); if (t <= lastTs) t = lastTs + 1; lastTs = t;
      // Spoken words from this page (questions, "Yes?") are not the student's sound.
      if (window.speechSynthesis && speechSynthesis.speaking) speakingUntil = t + 400;
      // The page's own game sounds (a page can tell us: opts.pageSound() true while it plays sound).
      try { if (opts.pageSound && opts.pageSound()) speakingUntil = t + 250; } catch (e) { /* ignore */ }
      // Rises at once, falls gently, so the short gaps in a voice or hum don't end the sound.
      var lvl = clamp((db + 60) / 60, 0, 1);
      env = Math.max(lvl, env - 0.02);
      var m = { sound: env, cx: 0, cy: 0, w: 1, pose: null, db: db };
      var talk = t < speakingUntil;
      try { if (talk) { step(null, t, true); } else step(m, t); } catch (e) { reportOnce(e); }
      if (talk) { st.level = env; st.phase = "waiting"; st.note = "Not listening while the page makes a sound"; }
      try { if (opts.onUpdate) opts.onUpdate(st); } catch (e) { reportOnce(e); }
    }
    function stopMic() {
      if (!mic) return;
      clearInterval(mic.timer);
      try { mic.src.disconnect(); } catch (e) { /* ignore */ }
      mic.stream.getTracks().forEach(function (tr) { tr.stop(); });
      if (mic.own && mic.ctx !== actx && mic.ctx.close) { try { mic.ctx.close(); } catch (e) { /* ignore */ } }
      mic = null;
    }

    function stopStream() {
      if (stream) stream.getTracks().forEach(function (tr) { tr.stop(); });
      stream = null;
      try { video.srcObject = null; } catch (e) { /* ignore */ }
    }
    function stop() {
      running = false; cancelAnimationFrame(raf); clearInterval(watchdog); recovering = false; camGen++;
      stopMic();
      document.removeEventListener("visibilitychange", onVisibility);
      stopStream();
      holdStart = 0; needOpen = false; st.phase = "off"; st.face = false; st.hold = 0; st.level = 0;
      cueOff(); cancel();
      if (opts.onUpdate) opts.onUpdate(st);
      status(isMic() ? "Microphone off" : "Camera off", "stopped");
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
    // Head gestures: measure each frame from the calibrated head position.
    function fromPose(list, pose) {
      if (!isHead()) return list;
      return list.map(function (e) {
        if (!e.m) return e;
        var m = Object.assign({}, e.m), ax = G().head;
        m[gesture] = !(m.pose && pose) ? 0 : G().side ? sideTurn(m.pose, pose, G().side) : Math.abs(m.pose[ax] - pose[ax]); // both ways while calibrating (one side for turnL / turnR)
        return { m: m, t: e.t };
      });
    }
    // Step 1: at rest (for the long blink: eyes open).
    function calibrateOpen(ms) {
      return collect(ms || 3000).then(function (list) {
        var faces = list.map(function (e) { return e.m; }).filter(Boolean);
        if (faces.length < Math.max(5, list.length * 0.6)) return { ok: false, reason: "face" };
        // Use the most-open (most at rest) moments, so a blink during this step doesn't spoil it.
        var pick = function (k, q) { return quantile(faces.map(function (f) { return f[k]; }).filter(isFinite), q); };
        var poses = faces.map(function (f) { return f.pose; }).filter(Boolean);
        var res = {
          ok: true, gesture: gesture, frames: list,
          blend: pick("blend", 0.3), earL: pick("earL", 0.7), earR: pick("earR", 0.7),
          pose: poses.length ? { yaw: median(poses.map(function (p) { return p.yaw; })), pitch: median(poses.map(function (p) { return p.pitch; })), roll: median(poses.map(function (p) { return p.roll; })), nose: median(poses.map(function (p) { return isFinite(p.nose) ? p.nose : 0; })) } : null
        };
        if (gesture !== "blink") {
          if (isHead()) { if (!res.pose) return { ok: false, reason: "face" }; res[gesture] = 0; res.frames = fromPose(list, res.pose); }
          else if (isMic()) res[gesture] = pick(gesture, 0.9); // the louder moments of the room noise
          else res[gesture] = pick(gesture, 0.3);
        }
        return res;
      });
    }
    // Step 2: the student gives one or more yeses (long blinks, or the gesture) during this time.
    // We take the strongest moments.
    function calibrateClosed(open, ms) {
      return collect(ms || 8000).then(function (all) {
        all = fromPose(all, open.pose);
        var list = all.map(function (e) { return e.m; });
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
        var res = { ok: true, gesture: gesture, frames: all, blend: sustained("blend", true), earL: sustained("earL", false), earR: sustained("earR", false) };
        if (gesture === "blink") { if (!(res.blend - open.blend > 0.15)) return { ok: false, reason: "closed" }; return res; }
        res[gesture] = sustained(gesture, true);
        if (!(res[gesture] - open[gesture] > G().minRange)) return { ok: false, reason: "closed" };
        if (isMic()) return res;
        if (G().head === "pitch" && open.pose) {
          // Which way the student nods (down, or up): the side of the biggest moves.
          var ds = [];
          all.forEach(function (e) { if (e.m && e.m.pose && e.m[gesture] > res[gesture] * 0.5) ds.push(e.m.pose.pitch - open.pose.pitch); });
          var md = median(ds); res.dir = md > 0 ? 1 : md < 0 ? -1 : 0;
        }
        // Ask for a little less than the strongest moment, so an ordinary yes reaches it.
        res[gesture] = open[gesture] + (res[gesture] - open[gesture]) * 0.85;
        return res;
      });
    }
    // How long each eyes-closed (or gesture) stretch lasted (seconds), using the new calibration levels.
    function closedRuns(frames, open, closed) {
      var sig = signal(), lo = open[sig], hi = closed[sig];
      if (isMic()) { lo = 0; hi = 1; }
      if (gesture === "blink" && (!isFinite(lo) || !isFinite(hi) || Math.abs(hi - lo) < 0.01)) { sig = "blend"; lo = open.blend; hi = closed.blend; }
      if (!isFinite(lo) || !isFinite(hi) || hi === lo) return [];
      var thr = threshold(), runs = [], start = 0, last = 0, dip = 0;
      (frames || []).forEach(function (e) {
        var v = e.m ? e.m[sig] : NaN;
        var shut = isFinite(v) && clamp((v - lo) / (hi - lo), 0, 1) >= (start ? holdLevel(thr) : thr);
        if (shut) { if (!start) start = e.t; last = e.t; dip = 0; }
        else if (start) {
          if (!dip) dip = e.t;
          if (e.t - dip > dipMs()) { runs.push((last - start) / 1000 + 0.033); start = 0; dip = 0; }
        }
      });
      if (start) runs.push((last - start) / 1000 + 0.033);
      return runs;
    }
    // Suggest a hold time from the yeses in step 2 and the ordinary movements (blinks) in step 1.
    function suggestHold(open, closed) {
      var lo = G().minHold;
      var longs = closedRuns(closed.frames, open, closed);
      var longest = longs.length ? Math.max.apply(null, longs) : 0;
      if (longest < Math.min(0.25, lo + 0.05)) return null;
      longs = longs.filter(function (x) { return x >= longest * 0.5; });
      var shortest = Math.min.apply(null, longs);
      var normal = closedRuns(open.frames, open, closed);
      var normalMax = normal.length ? Math.max.apply(null, normal) : 0;
      var h = Math.max(shortest * 0.6, normalMax + 0.15, lo);
      h = Math.min(h, Math.max(lo, shortest - 0.1));
      h = clamp(Math.round(h * 10) / 10, lo, 3);
      return { hold: h, longBlink: Math.round(shortest * 10) / 10, count: longs.length, normalMax: Math.round(normalMax * 10) / 10 };
    }
    function applyCalibration(open, closed) {
      var at = new Date().toISOString();
      if (gesture === "blink") {
        var mk = function (k) { return { open: open[k], closed: closed[k] }; };
        settings.calib = { blend: mk("blend"), earL: mk("earL"), earR: mk("earR"), pose: open.pose, at: at };
      } else if (isMic()) {
        // The line goes a bit under half way from the room's noise to the student's sound.
        var noise = open.sound, loud = closed.sound;
        C().calib = { noise: noise, sound: loud, at: at };
        C().line = Math.round(clamp(noise + (loud - noise) * 0.45, 0.05, 0.95) * 100) / 100;
      } else {
        C().calib = { open: open[gesture], closed: closed[gesture], pose: open.pose, dir: closed.dir || 0, at: at };
      }
      persist(function (cur) {
        if (gesture === "blink") cur.calib = settings.calib;
        else { var gc = gestureConfig(cur, gesture); gc.calib = C().calib; if (isMic()) gc.line = C().line; }
      });
      hist = { sig: "", v: [], t: [] }; openAdj = null;
    }
    // Save a change, keeping changes made on other pages (for example another tab) to other settings.
    function persist(change) {
      var cur = loadSettings(); change(cur); saveSettings(cur);
      // Keep this page's copy of the other gestures' settings in step.
      settings.gest = cur.gest;
    }
    function setGesture(g, save) {
      g = validGesture(g) || "blink";
      if (save === false) ownGesture = g;
      else { ownGesture = ""; settings.gesture = g; persist(function (cur) { cur.gesture = g; }); }
      if (g === gesture) return;
      var wasMic = isMic(), wasRunning = running;
      gesture = g;
      if (wasRunning && wasMic !== isMic()) { stop(); start().catch(function () {}); }
      // Start fresh: the levels mean something else now.
      smooth = null; holdStart = 0; dipStart = 0; needOpen = false; openSince = 0; st.hold = 0; st.level = 0;
      hist = { sig: "", v: [], t: [] }; openAdj = null; poseHist = []; poseBase = null; poseBaseAt = 0;
      cueOff(); cancel();
      st.gesture = g; st.holdTime = holdTime();
      if (running && !recovering) status(G().watch, "ready");
      if (opts.onUpdate) opts.onUpdate(st);
    }

    /* Sound */
    var actx = null;
    // opts.audioContext(): the game's own sound engine, so the page uses one sound engine, not two
    // (on an iPhone a second one can interrupt the game's spoken words).
    function ready() {
      var g = null;
      try { g = opts.audioContext ? opts.audioContext() : null; } catch (e) { g = null; }
      if (g && g !== actx) actx = g;
      return !!actx;
    }
    function unlockAudio() {
      if (ready() && opts.audioContext) { if (actx.state === "suspended" && actx.resume) actx.resume(); return; }
      if (opts.audioContext) return; // the game makes its sound engine on its own tap
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!actx) { try { actx = new AC(); } catch (e) { return; } }
      if (actx.state === "suspended" && actx.resume) actx.resume();
    }
    function vol() { var v = opts.volume ? Number(opts.volume()) : settings.volume; return isFinite(v) ? clamp(v, 0, 100) : 70; }
    function note(freq, at, len, peak, type, toFreq) {
      var o = actx.createOscillator(), g = actx.createGain();
      o.type = type || "sine";
      o.frequency.setValueAtTime(freq, at);
      if (toFreq) o.frequency.exponentialRampToValueAtTime(toFreq, at + len * 0.6);
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(peak, at + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, at + len);
      o.connect(g); g.connect(actx.destination);
      o.start(at); o.stop(at + len + 0.05);
    }
    var tone = null; // the rising tone while the eyes are closed
    function cueStart(left) {
      if (isMic()) return; // the microphone would hear the tone and keep the "sound" going
      if (!settings.progressSound || !ready() || vol() <= 0) return;
      try {
        var now = actx.currentTime, v = vol() / 100;
        note(1400, now, 0.05, v * 0.12, "triangle"); // soft click
        var o = actx.createOscillator(), g = actx.createGain();
        o.type = "sine";
        o.frequency.setValueAtTime(330, now);
        o.frequency.exponentialRampToValueAtTime(660, now + Math.max(0.15, left));
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(v * 0.09, now + 0.08);
        o.connect(g); g.connect(actx.destination);
        o.start(now);
        tone = { o: o, g: g };
      } catch (e) { tone = null; }
    }
    function cueOff() {
      cueOn = false;
      if (!tone || !actx) { tone = null; return; }
      try {
        var now = actx.currentTime;
        tone.g.gain.cancelScheduledValues(now);
        tone.g.gain.setValueAtTime(Math.max(0.0001, tone.g.gain.value), now);
        tone.g.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
        tone.o.stop(now + 0.1);
      } catch (e) { /* ignore */ }
      tone = null;
    }
    function pop() {
      if (!ready() || vol() <= 0) return;
      if (isMic()) muteFor(0.15);
      try { var now = actx.currentTime, v = vol() / 100; note(420, now, 0.14, v * 0.35, "sine", 1250); } catch (e) { /* ignore */ }
    }
    function askSound() {
      if (!ready() || vol() <= 0) return;
      if (isMic()) muteFor(0.5);
      try { var now = actx.currentTime, v = vol() / 100 * 0.18; note(587.33, now, 0.22, v); note(880, now + 0.16, 0.3, v); } catch (e) { /* ignore */ }
    }
    function chime() {
      if (!ready() || vol() <= 0) return;
      if (isMic()) muteFor(0.85);
      var now = actx.currentTime, vol0 = vol() / 100 * 0.3;
      [[523.25, 0], [659.25, 0.12], [783.99, 0.24]].forEach(function (n) {
        var o = actx.createOscillator(), g = actx.createGain();
        o.type = "sine"; o.frequency.value = n[0];
        g.gain.setValueAtTime(0.0001, now + n[1]);
        g.gain.exponentialRampToValueAtTime(vol0, now + n[1] + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + n[1] + 0.6);
        o.connect(g); g.connect(actx.destination);
        o.start(now + n[1]); o.stop(now + n[1] + 0.65);
      });
    }

    return {
      start: start,
      stop: stop,
      pause: function (on) { paused = !!on; holdStart = 0; cueOff(); if (paused) cancel(); },
      cancel: cancel,
      confirmNow: commit,
      hasPending: function () { return !!pending; },
      isRunning: function () { return running; },
      isPaused: function () { return paused; },
      state: st,
      video: video,
      settings: settings,
      save: function () { saveSettings(settings); },
      reload: function () {
        Object.assign(settings, loadSettings());
        if (!ownGesture && validGesture(settings.gesture) && settings.gesture !== gesture) setGesture(settings.gesture, true);
        var f = fixedTurn(), k = (settings.autoRotBy || {})[cameraId()];
        setRot(f >= 0 ? f : k != null ? Number(k) : Number(settings.autoRot) || 0); applyPreview();
      },
      // Turn the picture now (r: "auto" or 0/90/180/270 clockwise) and remember it.
      setRotate: function (r) {
        settings.rotate = r === "auto" ? "auto" : Number(r);
        if (r === "auto") { checksSinceStart = 0; votes = []; } else setRot(Number(r));
        saveSettings(settings); applyPreview();
      },
      setMirror: function (on) { settings.mirror = !!on; saveSettings(settings); applyPreview(); },
      // Another video element showing the same camera (it is turned and mirrored the same way).
      addPreview: function (el) { if (el && previews.indexOf(el) < 0) previews.push(el); applyPreview(); },
      rotation: function () { return rot; },
      resetCalibration: function () {
        if (gesture === "blink") settings.calib = null; else C().calib = null;
        persist(function (cur) { if (gesture === "blink") cur.calib = null; else gestureConfig(cur, gesture).calib = null; });
      },
      // Which face movement counts as yes (a key of LongBlink.GESTURES). save false: only on this page.
      gesture: function () { return gesture; },
      setGesture: setGesture,
      gestureInfo: function () { return G(); },
      // The hold time, sensitivity and calibration of the gesture in use (change, then save()).
      config: function () { return C(); },
      // The sound line (0..1 of the meter): how loud counts as yes.
      line: function () { return soundLine(); },
      setLine: function (v) {
        var x = Math.round(clamp(Number(v) || 0.45, 0.05, 0.95) * 100) / 100;
        C().line = x; persist(function (cur) { gestureConfig(cur, gesture).line = x; });
        st.threshold = x; if (opts.onUpdate) opts.onUpdate(st);
        return x;
      },
      calibrateOpen: calibrateOpen,
      calibrateClosed: calibrateClosed,
      applyCalibration: applyCalibration,
      suggestHold: suggestHold,
      unlockAudio: unlockAudio,
      chime: chime,
      pop: pop,
      cameras: listCameras,
      cameraId: cameraId,          // the camera in use now ("" if off)
      useCamera: useCamera,        // choose a camera by deviceId ("" = built-in front camera); switches now if on
      // Change to the next camera in the list. Resolves with the camera now chosen (or null).
      nextCamera: function () {
        return listCameras().then(function (list) {
          if (list.length < 2) return null;
          var cur = cameraId() || settings.camera, i = -1;
          list.forEach(function (d, k) { if (d.deviceId === cur) i = k; });
          var n = list[(i + 1) % list.length];
          return useCamera(n.deviceId).then(function () { return n; });
        });
      },
      // Watch for this detector's movement in measurements from another detector's camera
      // (opts.onMeasure there). Several movements, one camera. Also for testing without a camera.
      feed: function (m, t) { step(m, t); if (opts.onUpdate) opts.onUpdate(st); },
      _feed: function (m, t) { step(m, t); if (opts.onUpdate) opts.onUpdate(st); }
    };
  }

  // Fill a <select> with the cameras (for a "Camera" chooser on a page). Shows the camera in use, or
  // the chosen one. Returns how many cameras there are (pages hide the chooser if fewer than 2).
  function fillCameraSelect(sel, list, inUseId) {
    if (!sel) return 0;
    list = list.filter(function (d) { return d.deviceId; }); // before the camera is allowed they have no ids
    var chosen = inUseId || loadSettings().camera || "";
    sel.innerHTML = "";
    list.forEach(function (d, i) {
      var op = document.createElement("option");
      op.value = d.deviceId;
      // Computers often add a code to the name, like "(046d:0825)". Leave it off.
      op.textContent = (d.label || "").replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, "") || "Camera " + (i + 1);
      sel.appendChild(op);
    });
    if (list.some(function (d) { return d.deviceId === chosen; })) sel.value = chosen;
    return list.length;
  }

  // Fill a <select> with the gestures (for a "Yes is" chooser).
  function fillGestureSelect(sel, chosen) {
    if (!sel) return;
    sel.innerHTML = "";
    GESTURE_ORDER.forEach(function (g) {
      var op = document.createElement("option"); op.value = g; op.textContent = GESTURES[g].name; sel.appendChild(op);
    });
    sel.value = validGesture(chosen) || "blink";
  }

  // Let the adult drag the line on a meter (track element) to set how loud counts (sound only).
  // getDetector() returns the detector; onChange(line) after each change.
  function bindLineDrag(track, getDetector, onChange) {
    if (!track) return;
    var dragging = false;
    function active() { var d = getDetector(); return d && d.gestureInfo && d.gestureInfo().mic ? d : null; }
    function setFrom(e) {
      var d = active(); if (!d) return;
      var r = track.getBoundingClientRect(); if (!r.width) return;
      var v = d.setLine((e.clientX - r.left) / r.width);
      if (onChange) onChange(v);
    }
    track.addEventListener("pointerdown", function (e) {
      if (!active()) return;
      dragging = true; try { track.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
      setFrom(e); e.preventDefault();
    });
    track.addEventListener("pointermove", function (e) { if (dragging) setFrom(e); });
    ["pointerup", "pointercancel"].forEach(function (k) { track.addEventListener(k, function () { dragging = false; }); });
  }

  window.LongBlink = {
    bindLineDrag: bindLineDrag,
    create: create, fillCameraSelect: fillCameraSelect, fillGestureSelect: fillGestureSelect,
    loadSettings: loadSettings, saveSettings: saveSettings, DEFAULTS: DEFAULTS, preload: loadLandmarker,
    GESTURES: GESTURES, GESTURE_ORDER: GESTURE_ORDER, gestureConfig: gestureConfig, validGesture: validGesture
  };
  // The same detector under a name that says what it does now.
  window.FaceGesture = window.LongBlink;
})();
