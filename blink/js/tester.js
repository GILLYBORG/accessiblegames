/* Blink Yes page: test and tune the long-blink detector (js/longblink.js), and use it to
   ask simple yes / not yes questions. Partner can always undo a wrong yes. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var root = document.documentElement;

  var blink = LongBlink.create({
    video: $("video"),
    onYes: function () { gotYes(false); },
    onUpdate: render,
    onStatus: onStatus,
    onCameras: showCameras,
    onPending: function (e) {
      stopAskWait();
      clearTimeout(resultTimer);
      showResult("is-pending", "Yes?");
      $("btn-undo").disabled = false;
      announce("Yes? Press That wasn't a yes within " + e.seconds + " seconds to cancel.");
    },
    onCancel: function () {
      showResult("is-undone", "Not counted");
      announce("That yes was cancelled.");
      setCount();
      clearTimeout(resultTimer);
      resultTimer = setTimeout(function () { if (asking) { showResult("", "Waiting for yes"); startAskWait(); } else idle(); }, 1500);
    }
  });
  var S = blink.settings;
  function GI() { return blink.gestureInfo(); }
  function CF() { return blink.config(); }
  function isMic() { return !!GI().mic; }
  function watchWord() { return isMic() ? "Listening" : "Watching"; }
  if (S.askWait === undefined) S.askWait = 0;
  if (S.speak === undefined) S.speak = true;

  var count = 0, log = [], asking = null, resultTimer = 0, waitTimer = 0, waitRaf = 0;

  function announce(text) { var l = $("live"); l.textContent = ""; setTimeout(function () { l.textContent = text; }, 40); }

  /* ---------- Camera ---------- */
  function onStatus(text, kind) {
    var dev = isMic() ? "microphone" : "camera", Dev = isMic() ? "Microphone" : "Camera";
    $("cam-status").textContent = kind === "ready" ? GI().watch + (isMic() ? ". Only the loudness is measured, on this device. Nothing is recorded or saved." : ". The camera picture stays on this device and is never saved.") : text;
    $("cam-off-text").textContent = kind === "loading" ? text : kind === "error" ? Dev + " not started" : Dev + " is off";
    var on = kind === "ready";
    $("cam-off").hidden = on && !isMic();
    if (on && isMic()) $("cam-off-text").textContent = "Listening (no camera)";
    $("btn-camera").textContent = on ? "Stop " + dev : kind === "loading" ? "Starting…" : "Start " + dev;
    $("btn-camera").disabled = kind === "loading";
    $("btn-pause").disabled = !on;
    if (!on) setPill(Dev + " off", "");
    linkCalVideo();
  }
  function toggleCamera() {
    if (blink.isRunning()) { blink.stop(); return; }
    blink.start().catch(function () {});
  }
  function setPill(text, cls) {
    ["pill", "cal-pill"].forEach(function (id) { var p = $(id); p.textContent = text; p.className = "pill" + (cls ? " " + cls : ""); });
  }
  function linkCalVideo() {
    var v = $("cal-video"), src = blink.video.srcObject || null;
    if (v.srcObject !== src) { v.srcObject = src; if (src) { var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); } }
  }
  // The camera chooser (by the camera and in Settings). Shown when there are 2 or more cameras.
  function showCameras(list, inUse) {
    var n = 0;
    ["cam-select", "set-camera"].forEach(function (id) { n = LongBlink.fillCameraSelect($(id), list, inUse); });
    $("cam-pick").hidden = n < 2;
    $("field-camera").hidden = n < 2;
  }
  function listCameras() { blink.cameras().then(function (list) { showCameras(list, blink.cameraId()); }); }
  function togglePause() {
    if (!blink.isRunning()) return;
    blink.pause(!blink.isPaused());
    $("btn-pause").textContent = blink.isPaused() ? "Carry on watching" : "Pause watching";
    announce(blink.isPaused() ? "Paused. Nothing is counted." : "Watching again.");
  }

  /* ---------- Meter ---------- */
  var lastNote = "";
  function render(st) {
    var pct = Math.round(st.level * 100);
    $("meter-fill").style.width = pct + "%";
    if (openPanel && openPanel.id === "panel-calib") { $("cal-meter").style.width = pct + "%"; $("cal-meter").classList.toggle("is-closed", st.level >= st.threshold); }
    $("meter-fill").classList.toggle("is-closed", st.level >= st.threshold);
    $("meter-line").style.left = (st.threshold * 100).toFixed(1) + "%";
    $("cal-line").style.left = (st.threshold * 100).toFixed(1) + "%";
    $("meter-num").textContent = st.face ? pct + "%" : "–";
    $("hold-fill").style.width = Math.round(st.hold * 100) + "%";
    $("hold-fill").classList.toggle("is-blocked", st.phase === "blocked");
    var H = Number(CF().hold) || 0;
    $("hold-num").textContent = (st.hold * H).toFixed(1) + " of " + H.toFixed(1) + " s";
    if (st.phase === "off") setPill(isMic() ? "Microphone off" : "Camera off", "");
    else if (isMic()) setPill(st.phase === "waiting" ? "Not listening while speaking" : st.phase === "paused" ? "Paused" : "Listening", st.phase === "paused" || st.phase === "waiting" ? "warn" : "ok");
    else if (st.phase === "paused") setPill("Paused", "warn");
    else if (!st.face) setPill("Looking for a face", "warn");
    else if (st.moving) setPill("Head moving", "warn");
    else if (st.offPose) setPill("Head turned away", "warn");
    else setPill("Face found", "ok");
    // Keep the last useful note on screen for a moment.
    if (st.note !== lastNote) { lastNote = st.note; if (st.note) $("note").textContent = st.note; }
  }

  /* ---------- Answers ---------- */
  function showResult(kind, text) {
    var r = $("result");
    r.classList.remove("is-yes", "is-notyes", "is-undone", "is-pending");
    if (kind) r.classList.add(kind);
    $("result-big").textContent = text;
  }
  function idle() {
    clearTimeout(resultTimer);
    if (asking) return;
    $("result-q").textContent = "";
    showResult("", watchWord());
  }
  function timeNow() { return new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" }); }
  function addLog(entry) {
    log.push(entry);
    var li = document.createElement("li");
    li.textContent = entry.text;
    entry.li = li;
    $("log").insertBefore(li, $("log").firstChild);
    while ($("log").children.length > 8) $("log").removeChild($("log").lastChild);
  }
  function setCount() {
    $("count").textContent = count;
    $("count-word").textContent = count === 1 ? "yes" : "yeses";
    $("btn-undo").disabled = !blink.hasPending() && !log.some(function (e) { return e.yes && !e.undone; });
  }
  function gotYes(partner) {
    if (partner && blink.hasPending()) { blink.confirmNow(); return; }
    var q = asking;
    stopAskWait();
    asking = null;
    count += 1;
    addLog({ yes: true, q: q, text: timeNow() + (q ? " · " + q + " · " : " · ") + "Yes" + (partner ? " (partner)" : "") });
    setCount();
    clearTimeout(resultTimer);
    showResult("is-yes", "YES");
    if (partner) { blink.unlockAudio(); if (S.sound) blink.chime(); }
    announce(q ? "Yes. " + q : "Yes");
    resultTimer = setTimeout(function () { if (!asking) { $("result-q").textContent = ""; showResult("", watchWord()); } }, q ? 6000 : 2500);
  }
  function gotNotYes(timedOut) {
    if (!timedOut && blink.cancel()) { clearTimeout(resultTimer); }
    if (!asking) return;
    var q = asking;
    stopAskWait();
    asking = null;
    addLog({ yes: false, q: q, text: timeNow() + " · " + q + " · Not yes" + (timedOut ? " (no answer)" : "") });
    showResult("is-notyes", "Not yes");
    announce("Not yes. " + q);
    clearTimeout(resultTimer);
    resultTimer = setTimeout(function () { if (!asking) idle(); }, 6000);
  }
  function undo() {
    if (blink.cancel()) return; // a "Yes?" check was running: that wasn't a yes
    for (var i = log.length - 1; i >= 0; i--) {
      var e = log[i];
      if (e.yes && !e.undone) {
        e.undone = true;
        if (e.li) { e.li.classList.add("undone"); e.li.textContent += " · undone"; }
        count = Math.max(0, count - 1);
        setCount();
        clearTimeout(resultTimer);
        announce("Yes undone.");
        if (e.q) { ask(e.q, true); return; }   // back to waiting for the answer
        showResult("is-undone", "Undone");
        resultTimer = setTimeout(idle, 1800);
        return;
      }
    }
  }

  /* ---------- Asking a question ---------- */
  function ask(text, again) {
    text = (text || "").trim();
    if (!text) { $("question").focus(); return; }
    blink.unlockAudio();
    if (!blink.isRunning()) blink.start().catch(function () {});
    clearTimeout(resultTimer);
    stopAskWait();
    asking = text;
    $("result-q").textContent = text;
    showResult("", "Waiting for yes");
    if (S.speak && !again && window.speechSynthesis && window.SpeechSynthesisUtterance) {
      try { speechSynthesis.cancel(); var u = new SpeechSynthesisUtterance(text); u.rate = 0.9; speechSynthesis.speak(u); } catch (err) { /* no voice */ }
    }
    announce(text);
    startAskWait();
  }
  function startAskWait() {
    var secs = Number(S.askWait) || 0;
    if (!secs) return;
    $("wait").hidden = false;
    $("wait-text").textContent = "No yes after " + secs + " seconds counts as not yes.";
    var t0 = performance.now(), total = secs * 1000;
    (function tick() {
      var p = Math.min(1, (performance.now() - t0) / total);
      $("wait-fill").style.width = (p * 100).toFixed(1) + "%";
      if (p < 1) waitRaf = requestAnimationFrame(tick);
    })();
    waitTimer = setTimeout(function () { gotNotYes(true); }, total);
  }
  function stopAskWait() {
    clearTimeout(waitTimer); cancelAnimationFrame(waitRaf);
    $("wait").hidden = true; $("wait-fill").style.width = "0";
  }

  /* ---------- Calibration ---------- */
  var openRes = null, calBusy = false;
  function calProgress(ms) {
    $("cal-progress").hidden = false;
    var t0 = performance.now();
    (function tick() {
      var p = Math.min(1, (performance.now() - t0) / ms);
      $("cal-fill").style.width = (p * 100).toFixed(1) + "%";
      if (p < 1) requestAnimationFrame(tick); else $("cal-progress").hidden = true;
    })();
  }
  function ensureCamera() { return blink.isRunning() ? Promise.resolve() : blink.start(); }
  function calButtons() {
    $("btn-cal-open").disabled = calBusy;
    $("btn-cal-closed").disabled = calBusy || !openRes;
  }
  function savedText() {
    var c = CF().calib;
    $("cal-saved").textContent = c && c.at ? "Calibrated " + new Date(c.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) + "." : "Not calibrated yet. Typical settings are being used.";
    $("btn-cal-reset").hidden = !c;
  }
  function calOpen() {
    calBusy = true; calButtons();
    $("cal-msg").textContent = "Starting the camera…";
    ensureCamera().then(function () {
      $("cal-msg").textContent = GI().rest + "…";
      calProgress(3000);
      return blink.calibrateOpen(3000);
    }).then(function (r) {
      calBusy = false;
      if (!r.ok) { $("cal-msg").textContent = isMic() ? "That didn't work. Try step 1 again." : "The face was not seen clearly. Move the camera so the whole face shows, then try step 1 again."; calButtons(); return; }
      openRes = r;
      $("step-open").classList.add("done");
      $("cal-msg").textContent = "Step 1 done. Now step 2.";
      calButtons();
      $("btn-cal-closed").focus();
    }).catch(function (err) {
      calBusy = false; calButtons();
      $("cal-msg").textContent = err.message;
    });
  }
  function calClosed() {
    if (!openRes) return;
    calBusy = true; calButtons();
    var wasPaused = blink.isPaused();
    blink.pause(true); // don't count the calibration blink as a yes
    $("cal-msg").textContent = "Now " + GI().doIt + "…";
    $("cal-suggest").hidden = true;
    calProgress(8000);
    blink.calibrateClosed(openRes, 8000).then(function (r) {
      calBusy = false;
      blink.pause(wasPaused);
      if (!r.ok) {
        $("cal-msg").textContent = r.reason === "face" ? (isMic() ? "That didn't work. Try step 2 again." : "The face was not seen clearly. Try step 2 again.")
          : blink.gesture() === "blink" ? "The eyes did not look closed for long enough. Try step 2 again, or step 1 first if the camera moved."
          : "Not enough change from step 1 was seen (" + GI().doIt + "). Try step 2 again with a bigger movement" + (isMic() ? " or a louder sound" : "") + ", or step 1 first if " + (isMic() ? "the room got noisier." : "the camera moved.");
        calButtons(); return;
      }
      blink.applyCalibration(openRes, r);
      $("step-closed").classList.add("done");
      var sug = blink.suggestHold(openRes, r);
      $("cal-msg").textContent = isMic()
        ? "Done. The line is now between the room's noise and the student's sound. Try it: the sound should go past the line. Drag the line on the meter (or use Loudness needed in Settings) if it needs changing."
        : "Calibrated. Close this and try " + GI().doIt + ". The meter should go past the line.";
      showSens();
      if (sug) showSuggestion(sug);
      savedText(); calButtons();
    });
  }
  var suggested = null;
  function showSuggestion(sug) {
    suggested = sug;
    var bl = blink.gesture() === "blink", H = Number(CF().hold) || 0;
    var said = bl ? (sug.count > 1 ? "The shortest of their " + sug.count + " long blinks lasted about " : "Their long blink lasted about ") + sug.longBlink.toFixed(1) + " seconds"
      : (sug.count > 1 ? "The shortest of their " + sug.count + " yeses lasted about " : "Their yes lasted about ") + sug.longBlink.toFixed(1) + " seconds";
    said += sug.normalMax > 0 ? (bl ? ", and their ordinary blinks about " : ", and small movements at rest about ") + sug.normalMax.toFixed(1) + " seconds. " : ". ";
    $("cal-suggest-text").textContent = said + "Suggested hold time: " + sug.hold.toFixed(1) + " seconds (now " + H.toFixed(1) + " s).";
    $("btn-cal-use").textContent = "Use " + sug.hold.toFixed(1) + " seconds";
    $("btn-cal-use").disabled = Math.abs(sug.hold - H) < 0.05;
    $("cal-suggest").hidden = false;
  }
  function useSuggestion() {
    if (!suggested) return;
    CF().hold = suggested.hold; blink.save();
    $("set-hold").value = String(suggested.hold);
    $("set-hold").dispatchEvent(new Event("input"));
    showSuggestion(suggested);
    $("cal-msg").textContent = "Hold time set to " + suggested.hold.toFixed(1) + " seconds.";
  }
  function calReset() {
    blink.resetCalibration(); openRes = null;
    $("step-open").classList.remove("done"); $("step-closed").classList.remove("done");
    $("cal-msg").textContent = "Calibration forgotten.";
    savedText(); calButtons();
  }

  /* ---------- Settings ---------- */
  function bindRange(id, key, outId, fmt) {
    var input = $(id), out = $(outId);
    input.value = String(S[key]);
    var show = function () { out.textContent = fmt(Number(input.value)); };
    show();
    input.addEventListener("input", function () { S[key] = Number(input.value); show(); blink.save(); });
  }
  function bindSel(id, key, num) {
    var sel = $(id);
    sel.value = String(S[key]);
    sel.addEventListener("change", function () { S[key] = num ? Number(sel.value) : sel.value; blink.save(); });
  }
  function bindChk(id, key, after) {
    var c = $(id);
    c.checked = !!S[key];
    c.addEventListener("change", function () { S[key] = c.checked; blink.save(); if (after) after(); });
  }
  function applyVideo() { $("cam").classList.toggle("no-video", !S.showVideo); }
  // Hold time and sensitivity belong to the gesture in use.
  function bindGestureRange(id, key, outId, fmt) {
    var input = $(id), out = $(outId);
    var show = function () { out.textContent = fmt(Number(input.value)); };
    input.addEventListener("input", function () { CF()[key] = Number(input.value); show(); blink.save(); });
    return function () { input.value = String(CF()[key]); show(); };
  }
  var showHold = bindGestureRange("set-hold", "hold", "hold-out", function (v) { return v.toFixed(1) + " seconds"; });
  // Sensitivity (1 to 10). For a sound it is the line instead: how loud counts, 5 to 95 % of the meter.
  function showSens() {
    var x = $("set-sens");
    if (isMic()) { x.min = "5"; x.max = "95"; x.step = "1"; x.value = String(Math.round(blink.line() * 100)); $("sens-name").textContent = "Loudness needed (the line on the meter)"; $("sens-out").textContent = x.value + "%"; }
    else { x.min = "1"; x.max = "10"; x.step = "1"; x.value = String(CF().sensitivity); $("sens-name").textContent = "Sensitivity"; $("sens-out").textContent = x.value + " of 10"; }
  }
  $("set-sens").addEventListener("input", function () {
    var v = Number($("set-sens").value);
    if (isMic()) blink.setLine(v / 100); else { CF().sensitivity = v; blink.save(); }
    showSens();
  });
  ["meter-track", "cal-track"].forEach(function (id) { LongBlink.bindLineDrag($(id), function () { return blink; }, function () { showSens(); }); });
  bindRange("set-gap", "gap", "gap-out", function (v) { return v.toFixed(1) + " seconds"; });
  bindSel("set-eyes", "eyes"); bindSel("set-guard", "guard"); bindSel("set-wait", "askWait", true);
  bindChk("set-sound", "sound"); bindChk("set-progress", "progressSound"); bindSel("set-check", "check", true); bindChk("set-speak", "speak"); bindChk("set-video", "showVideo", applyVideo);
  $("set-volume").value = String(S.volume);
  $("set-volume").addEventListener("input", function () { S.volume = Number($("set-volume").value); blink.save(); });
  var rotSel = $("set-rotate");
  rotSel.value = String(S.rotate == null ? "auto" : S.rotate);
  rotSel.addEventListener("change", function () { blink.setRotate(rotSel.value); });
  $("set-mirror").checked = S.mirror !== false;
  $("set-mirror").addEventListener("change", function () { blink.setMirror($("set-mirror").checked); });
  blink.addPreview($("cal-video"));
  ["cam-select", "set-camera"].forEach(function (id) {
    $(id).addEventListener("change", function () {
      var v = $(id).value;
      blink.useCamera(v).then(function () {
        announce("Camera changed.");
        // Not started yet: start with the chosen camera (choosing is a tap, so the browser allows it).
        if (!blink.isRunning()) blink.start().catch(function () {});
      });
    });
  });
  listCameras();
  applyVideo();

  /* ---------- What counts as yes ---------- */
  var HOLD_HELP = {
    blink: "A normal blink is about 0.1 to 0.4 seconds. Shorter is less tiring. Make this longer if ordinary blinks are counting as yes, or turn on the \"Yes?\" check below. Calibrate suggests a time from the student's own long blinks.",
    sound: "How long the sound must last. Make this longer if short noises (a cough, a chair) count as yes. Nothing counts while the page itself is speaking.",
    other: "How long the movement must be held. Make this longer if everyday movements (talking, a quick smile) count as yes, or turn on the \"Yes?\" check below. Calibrate suggests a time from the student's own movement."
  };
  var SENS_HELP = {
    blink: "Higher: half-closed eyes are enough. Lower: the eyes must be fully shut. The line on the meter moves when you change this.",
    sound: "Higher: a quieter sound is enough. Lower: the sound must be louder. The line on the meter moves when you change this.",
    other: "Higher: a smaller movement is enough. Lower: the movement must be bigger. The line on the meter moves when you change this."
  };
  function showGesture() {
    var g = blink.gesture(), I = GI(), kind = g === "blink" ? "blink" : g === "sound" ? "sound" : "other";
    ["gesture-select", "set-gesture"].forEach(function (id) { $(id).value = g; });
    $("s-blink").textContent = I.name;
    $("hold-name").textContent = I.meter;
    $("meter-name").textContent = I.meter; $("cal-meter-name").textContent = I.meter;
    $("hold-desc").textContent = HOLD_HELP[kind]; $("sens-desc").textContent = SENS_HELP[kind];
    $("eyes-wrap").hidden = g !== "blink";
    $("guard-wrap").hidden = !!(I.head || I.mic);
    $("progress-label").textContent = g === "blink" ? "Sounds while the eyes are closed" : "Sounds while holding the yes (" + I.meter.toLowerCase() + ")";
    $("cal1-title").textContent = "1. " + I.rest;
    $("cal1-setup").textContent = I.mic ? "Put the device where it can hear the student." : "Set up the camera so the whole face is in the picture.";
    $("cal1-help").textContent = I.restHelp;
    $("cal2-title").textContent = "2. " + I.doIt.charAt(0).toUpperCase() + I.doIt.slice(1);
    $("cal2-help").textContent = I.doHelp;
    $("cam").classList.toggle("is-mic", !!I.mic);
    $("meter-track").classList.toggle("drag-line", !!I.mic); $("cal-track").classList.toggle("drag-line", !!I.mic);
    $("cal-line").hidden = !I.mic;
    $("meter-line").title = I.mic ? "Drag the line: a sound louder than this counts" : "Counts above this line";
    if (!asking) showResult("", watchWord());
    showHold(); showSens(); savedText();
    openRes = null; $("step-open").classList.remove("done"); $("step-closed").classList.remove("done"); $("cal-suggest").hidden = true;
    if (!blink.isRunning()) onStatus("", "stopped");
  }
  ["gesture-select", "set-gesture"].forEach(function (id) {
    LongBlink.fillGestureSelect($(id), blink.gesture());
    $(id).addEventListener("change", function () {
      blink.setGesture($(id).value);
      showGesture();
      announce("Yes is now: " + GI().name);
    });
  });
  // ?gesture=mouth (or brows, smile, pucker, nod, turn, sound, blink) chooses what counts as yes.
  var pg = (location.search.match(/[?&]gesture=([A-Za-z]+)/) || [])[1];
  if (pg && LongBlink.validGesture(pg)) blink.setGesture(pg);
  showGesture();

  /* ---------- Panels ---------- */
  var openPanel = null, returnFocus = null;
  function showPanel(id, from) {
    if (openPanel) hidePanel();
    openPanel = $(id); returnFocus = from || document.activeElement;
    openPanel.hidden = false;
    var h = openPanel.querySelector("h2"); if (h) h.focus();
    if (id === "panel-calib") { linkCalVideo(); savedText(); calButtons(); $("cal-msg").textContent = blink.isRunning() ? "" : "The camera will start when you begin step 1."; }
  }
  function hidePanel() {
    if (!openPanel) return;
    openPanel.hidden = true; openPanel = null;
    if (returnFocus && returnFocus.focus) returnFocus.focus();
  }
  Array.prototype.forEach.call(document.querySelectorAll("[data-close]"), function (b) { b.addEventListener("click", hidePanel); });
  Array.prototype.forEach.call(document.querySelectorAll(".overlay"), function (o) {
    o.addEventListener("click", function (e) { if (e.target === o) hidePanel(); });
  });

  /* ---------- Full screen ---------- */
  function isStandalone() {
    return window.navigator.standalone === true || (window.matchMedia && (matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: fullscreen)").matches));
  }
  function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function fsSupported() { return !!((root.requestFullscreen || root.webkitRequestFullscreen) && (document.fullscreenEnabled || document.webkitFullscreenEnabled)); }
  var pseudoFs = false;
  function fallbackFullscreen() {
    pseudoFs = true; updateFs();
    if (!S.fsTipSeen && !isStandalone()) { S.fsTipSeen = true; blink.save(); showPanel("panel-fullscreen", $("btn-exit-fs")); }
  }
  function updateFs() {
    var on = !!fsElement() || pseudoFs, was = root.classList.contains("is-fullscreen");
    root.classList.toggle("is-fullscreen", on);
    $("btn-exit-fs").hidden = !on;
    $("fullscreen-label").textContent = on ? "Exit full screen" : "Full screen";
    if (on && !was) announce("Full screen. To leave, use the Exit full screen button in the top corner.");
    else if (!on && was) $("btn-fullscreen").focus();
  }
  function toggleFullscreen() {
    if (pseudoFs) { pseudoFs = false; updateFs(); return; }
    if (fsElement()) { var ex = document.exitFullscreen || document.webkitExitFullscreen; if (ex) { var p = ex.call(document); if (p && p.catch) p.catch(function () {}); } return; }
    if (!fsSupported() || isStandalone()) { fallbackFullscreen(); return; }
    try { var r = root.requestFullscreen ? root.requestFullscreen() : root.webkitRequestFullscreen(); if (r && r.catch) r.catch(fallbackFullscreen); }
    catch (err) { fallbackFullscreen(); }
  }
  document.addEventListener("fullscreenchange", updateFs);
  document.addEventListener("webkitfullscreenchange", updateFs);

  /* ---------- Buttons and keys ---------- */
  $("btn-camera").addEventListener("click", toggleCamera);
  $("btn-pause").addEventListener("click", togglePause);
  $("btn-undo").addEventListener("click", undo);
  $("btn-ask").addEventListener("click", function () { ask($("question").value); });
  $("question").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); ask($("question").value); } });
  $("btn-calibrate").addEventListener("click", function (e) { showPanel("panel-calib", e.currentTarget); });
  $("btn-settings").addEventListener("click", function (e) { showPanel("panel-settings", e.currentTarget); });
  $("btn-cal-open").addEventListener("click", calOpen);
  $("btn-cal-closed").addEventListener("click", calClosed);
  $("btn-cal-reset").addEventListener("click", calReset);
  $("btn-cal-use").addEventListener("click", useSuggestion);
  $("btn-fullscreen").addEventListener("click", toggleFullscreen);
  $("btn-exit-fs").addEventListener("click", toggleFullscreen);
  document.addEventListener("keydown", function (e) {
    if (openPanel) { if (e.key === "Escape") { e.preventDefault(); hidePanel(); } return; }
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    var t = e.target;
    if (t && t.closest && t.closest("input, select, textarea")) return;
    var k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (k === "u" || k === "Backspace") { e.preventDefault(); undo(); }
    else if (k === "y") { e.preventDefault(); gotYes(true); }
    else if (k === "n") { e.preventDefault(); gotNotYes(false); }
    else if (k === "p") { e.preventDefault(); togglePause(); }
    else if (k === "Escape" && pseudoFs) toggleFullscreen();
  });

  setCount();
  savedText();
  // ?camera=1 starts the camera straight away (the browser still asks for permission).
  if (/[?&]camera=1\b/.test(location.search)) blink.start().catch(function () {});
  window.__blinkYes = { blink: blink, undo: undo, ask: ask };
})();
