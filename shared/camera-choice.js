/* CameraChoice: a "Which camera" chooser for any page that uses the camera.
   Every new camera app adds one (SG, 2026-12-20), so a USB webcam can be picked as well as the
   built-in camera.

   The choice is the same one Blink Yes, the face switch, Shape Explorer and Drawn To Sound use: one
   camera id remembered on this device (localStorage "ag-long-blink", field "camera"). Only the id is
   kept, never a picture.

   Use:
     <script src="../shared/camera-choice.js?v=20261220a"></script>
     var cam = CameraChoice.attach({
       select: document.getElementById("set-camera"),  // optional <select> (hidden if fewer than 2 cameras)
       button: document.getElementById("btn-switch-cam"), // optional "Switch camera" button (same)
       onChange: function (deviceId) { restartMyCamera(); } // the adult picked another camera
     });
     CameraChoice.open({ width: { ideal: 640 } }).then(function (stream) { video.srcObject = stream; cam.refresh(); });
     // After a camera starts, call cam.refresh() so the names show (browsers hide them until allowed).

   Plugging in the chosen camera calls onChange so the page can switch to it; unplugging the camera in
   use calls onChange("") (the usual camera).
*/
(function () {
  "use strict";
  var KEY = "ag-long-blink";

  function saved() {
    try { return (JSON.parse(localStorage.getItem(KEY)) || {}).camera || ""; } catch (e) { return ""; }
  }
  function remember(id) {
    try { var s = JSON.parse(localStorage.getItem(KEY)) || {}; s.camera = id || ""; localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* private mode */ }
  }
  // The cameras (with ids; before the camera is allowed some browsers give none).
  function list() {
    var md = navigator.mediaDevices;
    if (!md || !md.enumerateDevices) return Promise.resolve([]);
    return md.enumerateDevices().then(function (d) {
      return d.filter(function (x) { return x.kind === "videoinput" && x.deviceId; });
    }).catch(function () { return []; });
  }
  // Computers often add a code to the name, like "(046d:0825)". Leave it off.
  function name(d, i) { return ((d && d.label) || "").replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, "") || "Camera " + ((i || 0) + 1); }
  function inUse(stream) {
    var tr = stream && stream.getVideoTracks && stream.getVideoTracks()[0];
    try { return (tr && tr.getSettings && tr.getSettings().deviceId) || ""; } catch (e) { return ""; }
  }
  // Open the chosen camera (or the front camera). Falls back to the front camera if the chosen one is gone.
  function open(video, audio) {
    var md = navigator.mediaDevices;
    if (!md || !md.getUserMedia) return Promise.reject(new Error("This browser cannot use the camera."));
    var id = saved(), v = Object.assign({}, video || {});
    if (id) v.deviceId = { exact: id }; else if (!v.facingMode) v.facingMode = "user";
    return md.getUserMedia({ video: v, audio: !!audio }).catch(function (err) {
      if (id && err && (err.name === "OverconstrainedError" || err.name === "NotFoundError")) {
        var f = Object.assign({}, video || {}); delete f.deviceId; f.facingMode = "user";
        return md.getUserMedia({ video: f, audio: !!audio });
      }
      throw err;
    });
  }

  function attach(o) {
    o = o || {};
    var cams = [], current = "";
    function show(el, yes) { if (el) el.hidden = !yes; }
    function paint() {
      var chosen = current || saved();
      if (o.select) {
        o.select.innerHTML = "";
        cams.forEach(function (d, i) { var op = document.createElement("option"); op.value = d.deviceId; op.textContent = name(d, i); o.select.appendChild(op); });
        if (cams.some(function (d) { return d.deviceId === chosen; })) o.select.value = chosen;
      }
      show(o.select && (o.select.closest && o.select.closest("label, .field, .set-row") || o.select), cams.length > 1);
      show(o.button, cams.length > 1);
    }
    function pick(id) {
      remember(id); current = id; paint();
      if (o.onChange) try { o.onChange(id); } catch (e) { /* ignore */ }
    }
    function refresh(stream) {
      if (stream) current = inUse(stream);
      return list().then(function (l) { cams = l; paint(); return l; });
    }
    if (o.select) o.select.addEventListener("change", function () { pick(o.select.value); });
    if (o.button) o.button.addEventListener("click", function () {
      if (cams.length < 2) return;
      var cur = current || saved(), i = -1;
      cams.forEach(function (d, k) { if (d.deviceId === cur) i = k; });
      pick(cams[(i + 1) % cams.length].deviceId);
    });
    try {
      navigator.mediaDevices.addEventListener("devicechange", function () {
        var had = cams.map(function (d) { return d.deviceId; });
        refresh().then(function (l) {
          var has = function (id) { return l.some(function (d) { return d.deviceId === id; }); };
          var want = saved();
          if (want && want !== current && has(want) && had.indexOf(want) < 0 && o.onChange) o.onChange(want);
          else if (current && !has(current) && o.onChange) { current = ""; o.onChange(""); }
        });
      });
    } catch (e) { /* old browser */ }
    refresh();
    return { refresh: refresh, pick: pick, cameras: function () { return cams.slice(); } };
  }

  window.CameraChoice = { attach: attach, open: open, list: list, name: name, saved: saved, remember: remember, inUse: inUse };
})();
