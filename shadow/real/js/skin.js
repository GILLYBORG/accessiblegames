/* SkinFinder: a small on-device helper that says which dots of a picture are skin but not face.
   Google MediaPipe Image Segmenter with the selfie multiclass model (Apache 2.0, ../vendor/), using the same
   library copy as Blink Yes. It works in its own thread (skin-worker.js); the picture goes nowhere else.
   SkinFinder.load() -> Promise.  waiting(): it is loading or working (false once it has failed)
   SkinFinder.ask(canvas, box, done): done(probs, side) comes a little later. One question at a time: returns false if busy. */
(function () {
  "use strict";
  var SCRIPT = (document.currentScript && document.currentScript.src) || location.href;
  var SIDE = 256, worker = null, loading = null, ready = false, busy = null, id = 0, bad = 0, took = 0;
  var cv = document.createElement("canvas"), cx = cv.getContext("2d", { willReadFrequently: true });
  cv.width = cv.height = SIDE;

  function stop(why) { ready = false; busy = null; if (worker) worker.terminate(); worker = null; console.warn("[Skin finder] off:", why); }
  function load() {
    if (loading) return loading;
    loading = new Promise(function (ok, no) {
      worker = new Worker(new URL("skin-worker.js?v=20261223b", SCRIPT).href);
      worker.onerror = function (e) { stop(e.message); no(new Error(e.message || "worker")); };
      worker.onmessage = function (e) {
        var m = e.data;
        if (m.type === "ready") { ready = true; ok(true); return; }
        if (m.type === "failed") { stop(m.why); no(new Error(m.why)); return; }
        if (!busy || busy.id !== m.id) return;
        var b = busy, ms = performance.now() - b.t; busy = null; took = took ? took * 0.7 + ms * 0.3 : ms;
        if (m.p) { bad = 0; b.done(m.p, m.side); } else if (++bad > 3) stop(m.why);
      };
      worker.postMessage({ type: "load", lib: new URL("../../../blink/vendor/mediapipe/", SCRIPT).href, model: new URL("../vendor/selfie_multiclass_256x256.tflite", SCRIPT).href });
    });
    loading.catch(function () { /* the outline still works without it */ });
    return loading;
  }
  function ask(canvas, box, done) {
    if (!ready || busy) return false;
    var k = SIDE / box.s;
    cx.fillStyle = "#808080"; cx.fillRect(0, 0, SIDE, SIDE); cx.imageSmoothingQuality = "high";
    cx.drawImage(canvas, -box.x * k, -box.y * k, canvas.width * k, canvas.height * k);
    var d = cx.getImageData(0, 0, SIDE, SIDE);
    busy = { id: ++id, t: performance.now(), done: done };
    worker.postMessage({ type: "look", id: id, picture: d }, [d.data.buffer]);
    return true;
  }
  window.SkinFinder = { load: load, ask: ask, ready: function () { return ready; }, waiting: function () { return !!worker; }, took: function () { return took; } };
})();
