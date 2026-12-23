/* The skin finder's own thread, so the shadow keeps moving smoothly while it thinks. See skin.js. */
"use strict";
var seg = null, SKIN = 2; // 0 background, 1 hair, 2 body skin, 3 face skin, 4 clothes, 5 other
self.onmessage = function (e) {
  var m = e.data;
  if (m.type === "load") {
    import(m.lib + "vision_bundle.mjs").then(function (v) {
      return v.FilesetResolver.forVisionTasks(m.lib + "wasm").then(function (files) {
        // Always on the processor: it has a thread to itself, and leaves the graphics chip to the hand finder.
        return v.ImageSegmenter.createFromOptions(files, { baseOptions: { modelAssetPath: m.model, delegate: "CPU" }, runningMode: "IMAGE", outputConfidenceMasks: true, outputCategoryMask: false });
      });
    }).then(function (s) { seg = s; self.postMessage({ type: "ready" }); })
      .catch(function (err) { self.postMessage({ type: "failed", why: String(err && err.message || err) }); });
    return;
  }
  var res = null;
  try {
    res = seg.segment(m.picture);
    var k = res.confidenceMasks[SKIN], p = k.getAsFloat32Array().slice(), side = k.width;
    res.close();
    self.postMessage({ type: "answer", id: m.id, p: p, side: side }, [p.buffer]);
  } catch (err) {
    self.postMessage({ type: "answer", id: m.id, p: null, why: String(err && err.message || err) });
  }
};
