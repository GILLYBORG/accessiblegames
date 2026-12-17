/* Assembly Show: the presenter (control) window.

   - A running order of cues: video, sound, pictures and words screens.
   - Files stay in memory on this computer (object URLs). They are never
     uploaded or saved; a refresh forgets them.
   - The running order (names and settings, no files) is kept in this
     browser and can be saved to a file, so after a refresh you only add the
     files again; they are matched by file name.
   - The projector window (screen.html) shows only the media. This window
     drives it, and shows a silent preview that follows it. */
(function () {
  "use strict";

  var STORE = "ag-show-order";
  var $ = function (id) { return document.getElementById(id); };

  var cues = [];
  var gap = { mode: "black", text: "" };
  var live = -1;          // index of the cue on screen now (-1: none)
  var next = 0;           // index of the cue Go will start
  var phase = "idle";     // idle | playing | paused | holding | waiting | fading
  var token = 0;          // changes whenever the show moves on, to cancel old timers
  var black = false;
  var holdEnd = 0, holdLeft = 0, holdTimer = null;   // pictures and words screens shown for N seconds
  var waitEnd = 0, waitTimer = null;                 // "a few seconds after the one before"
  var endFading = false;
  var openId = null;      // the cue whose settings are open
  var uid = 1;

  var preview = new ShowStage($("preview"), { muted: false });
  var proj = null;        // projector window
  var projStage = null;
  var projFull = false;

  /* ---------- Helpers ---------- */
  function fmt(s) {
    if (!isFinite(s) || s < 0) s = 0;
    s = Math.round(s);
    var m = Math.floor(s / 60), r = s % 60;
    return m + ":" + (r < 10 ? "0" : "") + r;
  }
  function extOf(name) { var m = /\.([a-z0-9]+)$/i.exec(name || ""); return m ? m[1].toLowerCase() : ""; }
  function kindOf(file) {
    var t = file.type || "", e = extOf(file.name);
    if (/^video\//.test(t) || /^(mp4|m4v|mov|webm|mkv|avi|wmv|mpg|mpeg|3gp)$/.test(e)) return "video";
    if (/^audio\//.test(t) || /^(mp3|m4a|wav|aac|ogg|oga|flac|wma|aif|aiff)$/.test(e)) return "audio";
    if (/^image\//.test(t) || /^(jpg|jpeg|png|gif|webp|heic|svg)$/.test(e)) return "image";
    return "";
  }
  function niceName(fileName) {
    return fileName.replace(/\.[a-z0-9]+$/i, "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim() || fileName;
  }
  function say(msg) { $("status").textContent = msg; }
  function typingIn(el) { return el && (el.tagName === "INPUT" && !/^(checkbox|radio|range|button)$/.test(el.type) || el.tagName === "TEXTAREA" || el.tagName === "SELECT"); }

  function cancelWait() { clearTimeout(waitTimer); waitEnd = 0; if (phase === "waiting") phase = "ended"; }
  function isOn() { return live >= 0 && (phase === "playing" || phase === "paused" || phase === "holding" || phase === "fading"); }
  function newCue(kind) {
    var c = { id: uid++, kind: kind, name: "", fileName: "", fileSize: 0, url: "", file: null,
      state: "ok", note: "", duration: 0, thumb: "",
      start: "go", wait: 3, fadeIn: 0, fadeOut: 0, hold: 0, after: "gap", volume: 1, loop: false, words: "" };
    if (kind === "video") { c.fadeIn = 0.5; c.fadeOut = 1; }
    if (kind === "audio") { c.fadeIn = 0; c.fadeOut = 2; }
    if (kind === "image" || kind === "title") { c.fadeIn = 1; c.fadeOut = 1; }
    return c;
  }
  function playable(c) { return c && (c.kind === "title" || (c.url && c.state !== "bad" && c.state !== "missing")); }
  function nextPlayable(from) {
    for (var i = Math.max(0, from); i < cues.length; i++) if (playable(cues[i])) return i;
    return cues.length;
  }
  function stageCue(c) { return { kind: c.kind, url: c.url, words: c.words, volume: c.volume, loop: c.loop }; }
  function stages() { return projStage ? [projStage, preview] : [preview]; }
  function master() { return projStage || preview; }

  /* ---------- Adding files and checking they will play ---------- */
  function addFiles(list) {
    var files = Array.prototype.slice.call(list || []);
    if (!files.length) return;
    var added = 0, matched = 0, skipped = [];
    files.forEach(function (file) {
      if (/\.json$/i.test(file.name)) { readOrder(file); return; }
      var kind = kindOf(file);
      if (!kind) { skipped.push(file.name); return; }
      // A cue waiting for this file (from a saved running order)?
      var c = cues.find(function (q) { return q.state === "missing" && q.fileName === file.name; }) ||
              cues.find(function (q) { return q.state === "missing" && niceName(q.fileName) === niceName(file.name); });
      if (c) { matched++; c.kind = kind; } else { c = newCue(kind); c.name = niceName(file.name); cues.push(c); added++; }
      c.file = file; c.fileName = file.name; c.fileSize = file.size;
      if (c.url) URL.revokeObjectURL(c.url);
      c.url = URL.createObjectURL(file);
      c.state = "checking"; c.note = "Checking…";
      check(c);
    });
    if (live < 0) next = nextPlayable(0);
    var bits = [];
    if (added) bits.push(added + (added === 1 ? " file added" : " files added"));
    if (matched) bits.push(matched + " matched to the saved running order");
    if (skipped.length) bits.push("Not a sound, video or picture file: " + skipped.join(", "));
    say(bits.join(". ") + (bits.length ? "." : ""));
    changed();
  }

  /* Load the file in a hidden player: does this browser play it? Also finds the length and a thumbnail. */
  function check(c) {
    var url = c.url;
    function done(state, note) {
      if (c.url !== url) return;
      c.state = state; c.note = note;
      if (live < 0 && (next >= cues.length || !playable(cues[next]))) next = nextPlayable(0);
      render();
    }
    if (c.kind === "image") {
      var img = new Image();
      img.onload = function () { c.thumb = url; done("ok", "Picture"); };
      img.onerror = function () { done("bad", "This picture won't open here. Save it as JPG or PNG."); };
      img.src = url;
      return;
    }
    var el = document.createElement(c.kind);
    el.muted = true; el.preload = "metadata";
    if (c.kind === "video") { el.playsInline = true; }
    var timer = setTimeout(function () { finish("bad", "This file didn't load. Try converting it to MP4 (H.264) or MP3."); }, 15000);
    var finished = false;
    function finish(state, note) {
      if (finished) return;
      finished = true; clearTimeout(timer);
      try { el.removeAttribute("src"); el.load(); } catch (e) { /* ignore */ }
      done(state, note);
    }
    el.addEventListener("error", function () {
      var e = extOf(c.fileName);
      finish("bad", (e ? e.toUpperCase() + " files" : "This file") + " won't play in this browser. Convert it to " + (c.kind === "video" ? "MP4 (H.264)." : "MP3."));
    });
    el.addEventListener("loadedmetadata", function () {
      c.duration = isFinite(el.duration) ? el.duration : 0;
      if (c.kind === "audio") { finish("ok", "Sound"); return; }
      if (!el.videoWidth) { finish("warn", "Only the sound will play: this browser can't show the picture. Convert it to MP4 (H.264)."); return; }
      // Grab a thumbnail a little way in.
      var at = Math.min(1, c.duration / 3 || 0);
      el.addEventListener("seeked", function () {
        try {
          var cv = document.createElement("canvas");
          cv.width = 160; cv.height = 90;
          var ctx = cv.getContext("2d"), w = el.videoWidth, h = el.videoHeight, s = Math.min(160 / w, 90 / h);
          ctx.fillStyle = "#000"; ctx.fillRect(0, 0, 160, 90);
          ctx.drawImage(el, (160 - w * s) / 2, (90 - h * s) / 2, w * s, h * s);
          c.thumb = cv.toDataURL("image/jpeg", 0.7);
        } catch (e) { /* no thumbnail */ }
        finish("ok", "Video " + el.videoWidth + "×" + el.videoHeight);
      }, { once: true });
      try { el.currentTime = at; } catch (e) { finish("ok", "Video"); }
    });
    el.src = url;
  }

  /* ---------- Running order: keep, save and open (names and settings only, never files) ---------- */
  var KEEP = ["kind", "name", "nameAuto", "fileName", "fileSize", "start", "wait", "fadeIn", "fadeOut", "hold", "after", "volume", "loop", "words"];
  function orderData() {
    return { app: "assembly-show", version: 1, gap: gap, cues: cues.map(function (c) {
      var o = {}; KEEP.forEach(function (k) { o[k] = c[k]; }); return o;
    }) };
  }
  function keep() { try { localStorage.setItem(STORE, JSON.stringify(orderData())); } catch (e) { /* private mode */ } }
  function applyOrder(data, replace) {
    if (!data || !Array.isArray(data.cues)) throw new Error("not a running order");
    if (replace) { stopNow(); cues.forEach(function (c) { if (c.url) URL.revokeObjectURL(c.url); }); cues = []; }
    // Files already added keep playing: match them by file name.
    var have = cues.slice(); if (!replace) cues = [];
    data.cues.forEach(function (o) {
      var c = newCue(o.kind || "video");
      KEEP.forEach(function (k) { if (o[k] !== undefined) c[k] = o[k]; });
      var f = have.find(function (h) { return h.file && h.fileName === c.fileName; });
      if (c.kind === "title") c.state = "ok";
      else if (f) { c.file = f.file; c.url = f.url; c.state = f.state; c.note = f.note; c.duration = f.duration; c.thumb = f.thumb; have.splice(have.indexOf(f), 1); }
      else { c.state = "missing"; c.note = "Add the file again: " + c.fileName; }
      cues.push(c);
    });
    have.forEach(function (h) { cues.push(h); }); // files not in the order go at the end
    if (data.gap) { gap = { mode: data.gap.mode === "words" ? "words" : "black", text: String(data.gap.text || "") }; showGapSettings(); }
    live = -1; next = nextPlayable(0);
    changed();
  }
  function readOrder(file) {
    var r = new FileReader();
    r.onload = function () {
      try { applyOrder(JSON.parse(r.result), true); say("Running order opened. Add the files to match it."); }
      catch (e) { say("That file isn't an Assembly Show running order."); }
    };
    r.readAsText(file);
  }
  function saveOrder() {
    var blob = new Blob([JSON.stringify(orderData(), null, 2)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "assembly-running-order.json";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    say("Running order saved (the list and settings, not the files).");
  }

  /* ---------- The show ---------- */
  function go() {
    clearTimeout(waitTimer);
    if (next >= cues.length || !playable(cues[next])) {
      next = nextPlayable(next);
      if (next >= cues.length) {
        // End of the list: Go fades out whatever is still up.
        if (live >= 0 && phase !== "idle") fadeOutNow();
        return;
      }
    }
    var target = next;
    if (live >= 0 && (phase === "playing" || phase === "paused" || phase === "holding")) {
      var t = ++token, secs = Math.min(cues[live].fadeOut || 0, 3);
      phase = "fading"; update();
      fadeAll(secs).then(function () { if (t === token) start(target); });
    } else {
      start(target);
    }
  }

  function fadeAll(secs) {
    clearTimeout(holdTimer);
    return Promise.all(stages().map(function (s) { return s.fadeOut(secs); }));
  }

  function start(i) {
    var c = cues[i];
    if (!playable(c)) { next = nextPlayable(i + 1); update(); return; }
    var t = ++token;
    clearTimeout(waitTimer); clearTimeout(holdTimer); waitEnd = 0;
    live = i; next = nextPlayable(i + 1); endFading = false;
    phase = "playing";
    stages().forEach(function (s) { s.load(stageCue(c), { play: true, fadeIn: c.fadeIn }); });
    if (proj && proj.hideHint) try { proj.hideHint(); } catch (e) { /* ignore */ }
    if ((c.kind === "image" || c.kind === "title") && c.hold > 0) {
      holdEnd = Date.now() + c.hold * 1000;
      holdTimer = setTimeout(function () { if (t === token) endOfCue(true); }, c.hold * 1000);
    } else if (c.kind === "image" || c.kind === "title") {
      phase = "holding";
    }
    wakeLock();
    render();
  }

  /* The live cue reached its end. faded: true when the picture is already fading or gone. */
  function endOfCue(needFade) {
    if (live < 0) return;
    var c = cues[live], t = ++token;
    var finish = function () {
      if (t !== token) return;
      if (c.kind === "video" && c.after === "hold" && !needFade) { phase = "holding"; }
      else { stages().forEach(function (s) { s.clear(); }); phase = "ended"; }
      afterEnd();
    };
    if (needFade && c.fadeOut) { phase = "fading"; update(); fadeAll(c.fadeOut).then(finish); }
    else finish();
  }

  /* What happens after a cue ends: the next one may start on its own. */
  function afterEnd() {
    var n = cues[next];
    if (n && playable(n) && n.start === "auto") { start(next); return; }
    if (n && playable(n) && n.start === "wait") {
      var t = token;
      phase = phase === "holding" ? "holding" : "waiting";
      waitEnd = Date.now() + n.wait * 1000;
      waitTimer = setTimeout(function () { if (t === token) start(next); }, n.wait * 1000);
    }
    render();
  }

  function onMasterTime(time, dur) {
    if (live < 0) return;
    var c = cues[live];
    // Start the fade out so it finishes as the cue ends.
    if (!c.loop && c.fadeOut && dur && !endFading && phase === "playing" && dur - time <= c.fadeOut) {
      endFading = true;
      var t = ++token;
      phase = "fading"; update();
      fadeAll(Math.max(0.2, dur - time)).then(function () {
        if (t !== token) return;
        token++; stages().forEach(function (s) { s.clear(); }); phase = "ended"; afterEnd();
      });
    }
  }
  function onMasterEnded() {
    if (live < 0 || endFading) return;
    endOfCue(false);
  }
  function onStageError(msg) { say(msg); }

  function bindMaster() {
    [preview, projStage].forEach(function (s) {
      if (!s) return;
      s.onTime = s === master() ? onMasterTime : null;
      s.onEnded = s === master() ? onMasterEnded : null;
      s.onError = s === master() ? onStageError : null;
    });
    preview.setMuted(!!projStage);
  }

  function togglePause() {
    if (live < 0) return;
    if (phase === "playing") {
      stages().forEach(function (s) { s.pause(); });
      if (holdEnd && cues[live].hold) { holdLeft = Math.max(0, holdEnd - Date.now()); clearTimeout(holdTimer); }
      phase = "paused";
    } else if (phase === "paused") {
      stages().forEach(function (s) { s.play(); });
      var c = cues[live];
      if ((c.kind === "image" || c.kind === "title") && c.hold > 0) {
        var t = token;
        holdEnd = Date.now() + holdLeft;
        holdTimer = setTimeout(function () { if (t === token) endOfCue(true); }, holdLeft);
      }
      phase = "playing";
    }
    update();
  }

  function fadeOutNow() {
    if (phase === "waiting") { token++; cancelWait(); update(); return; }
    if (!isOn()) return;
    var t = ++token, secs = Math.max(cues[live].fadeOut || 0, 2);
    cancelWait();
    phase = "fading"; update();
    // A fade done by hand never starts the next cue: press Go when ready.
    fadeAll(secs).then(function () { if (t === token) { phase = "ended"; render(); } });
  }

  function stopNow() {
    token++;
    cancelWait(); clearTimeout(holdTimer);
    stages().forEach(function (s) { s.clear(); });
    phase = live >= 0 ? "ended" : "idle";
    render();
  }

  function toggleBlack() {
    black = !black;
    stages().forEach(function (s) { s.setBlack(black); });
    update();
  }

  function moveNext(d) {
    if (!cues.length) return;
    var i = next;
    do { i += d; } while (i >= 0 && i < cues.length && !playable(cues[i]));
    if (i >= 0 && i < cues.length) { next = i; cancelWait(); render(); }
  }

  /* ---------- Projector window ---------- */
  function openProjector() {
    if (proj && !proj.closed) {
      try { proj.focus(); } catch (e) { /* ignore */ }
      say("The projector window is already open. Click it once to make it full screen.");
      return;
    }
    var w = Math.round(screen.availWidth * 0.5), h = Math.round(w * 9 / 16);
    var feats = "popup,width=" + w + ",height=" + h + ",left=" + Math.round((screen.availWidth - w) / 2) + ",top=60";
    proj = window.open("screen.html", "assemblyShowProjector", feats);
    if (!proj) { $("projStatus").innerHTML = "<b>The browser blocked the projector window.</b> Allow pop-ups for this site, then press Open projector window again."; return; }
    placeOnSecondScreen();
    updateProj();
  }

  /* Chrome and Edge: with permission, put the projector window on the other screen by itself. */
  function placeOnSecondScreen() {
    if (!("getScreenDetails" in window)) {
      $("projStatus").innerHTML = "Drag the projector window onto the projector screen, then <b>click it once</b> to make it full screen.";
      return;
    }
    window.getScreenDetails().then(function (sd) {
      var other = sd.screens.find(function (s) { return s !== sd.currentScreen; });
      if (!other) { $("projStatus").innerHTML = "Only one screen found. Plug in the projector (as an extended display, not mirrored), then press <b>Move to projector</b>."; return; }
      if (!proj || proj.closed) return;
      proj.moveTo(other.availLeft, other.availTop);
      proj.resizeTo(other.availWidth, other.availHeight);
      $("projStatus").innerHTML = "The projector window is on <b>" + (other.label || "the second screen") + "</b>. Click it once to make it full screen.";
    }).catch(function () {
      $("projStatus").innerHTML = "Drag the projector window onto the projector screen, then <b>click it once</b> to make it full screen.";
    });
  }

  function updateProj() {
    var open = proj && !proj.closed;
    $("projLabel").textContent = open ? (projFull ? "Projector is full screen" : "Move to projector") : "Open projector window";
    $("projBtn").classList.toggle("primary", !open || !projFull);
    if (!open) $("projStatus").textContent = "No projector window yet. Until you open one, the sound plays from this window.";
    else if (projFull) $("projStatus").innerHTML = "<b>Projector ready.</b> It shows only the media. Keep this window on your laptop screen.";
  }

  var ShowApp = {
    projectorReady: function (win) {
      proj = win;
      projStage = win.stage;
      projStage.setGap(gap);
      projStage.setBlack(black);
      // Join mid-show: start from where the preview is.
      if (live >= 0 && preview.cue) {
        var c = cues[live];
        projStage.load(stageCue(c), { startAt: preview.time(), play: phase === "playing", fadeIn: 0 });
      }
      bindMaster();
      updateProj();
    },
    projectorGone: function (win) {
      if (win !== proj) return;
      var wasMaster = projStage === master();
      projStage = null; proj = null; projFull = false;
      bindMaster();
      // The show goes on: the preview now plays with sound.
      if (wasMaster && preview.isMedia() && phase === "playing") preview.play();
      updateProj();
    },
    hasProjector: function (win) { return proj === win && !!projStage; },
    projectorState: function (full) { projFull = full; updateProj(); },
    key: function (e) { return onKey(e, true); }
  };
  window.ShowApp = ShowApp;
  setInterval(function () {
    if (proj && proj.closed) ShowApp.projectorGone(proj);
  }, 1000);
  window.__show = { cues: function () { return cues; }, state: function () { return { live: live, next: next, phase: phase, black: black }; }, go: go, keep: function () { keep(); render(); } };

  /* ---------- Keyboard ---------- */
  function onKey(e, fromProjector) {
    if (!fromProjector && typingIn(e.target)) return false;
    if (e.metaKey || e.ctrlKey || e.altKey) return false;
    var k = e.key;
    if (k === " " || k === "Spacebar" || k === "Enter" && fromProjector) { go(); return true; }
    if (k === "p" || k === "P") { togglePause(); return true; }
    if (k === "f" || k === "F") { fadeOutNow(); return true; }
    if (k === "b" || k === "B" || k === ".") { toggleBlack(); return true; }
    if (k === "Escape" && !fromProjector) { stopNow(); return true; }
    if (k === "ArrowDown") { moveNext(1); return true; }
    if (k === "ArrowUp") { moveNext(-1); return true; }
    return false;
  }
  document.addEventListener("keydown", function (e) { if (onKey(e, false)) e.preventDefault(); }, true);

  /* ---------- Drawing the page ---------- */
  var tpl = $("cueTpl");
  var startLabel = { go: "Press Go", auto: "Auto", wait: "Wait" };
  function thumbFor(c, box) {
    box.style.backgroundImage = c.thumb ? "url(" + c.thumb + ")" : "";
    box.innerHTML = "";
    if (c.thumb) return;
    if (c.kind === "audio") box.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V6l10-2v12" fill="none" stroke="#ffd23f" stroke-width="2.2" stroke-linejoin="round"/><circle cx="6.5" cy="18" r="2.6" fill="#ffd23f"/><circle cx="16.5" cy="16" r="2.6" fill="#ffd23f"/></svg>';
    else if (c.kind === "title") box.textContent = (c.words || "Words").slice(0, 24);
    else if (c.state === "missing") box.textContent = "missing";
  }
  function metaHTML(c) {
    var bits = [];
    var kindName = { video: "Video", audio: "Sound", image: "Picture", title: "Words screen" }[c.kind];
    if (c.state === "missing") return '<span class="bad">' + esc(c.note) + "</span>";
    if (c.state === "bad") return '<span class="bad">' + esc(c.note) + "</span>";
    if (c.state === "checking") return "Checking…";
    bits.push(kindName);
    if (c.duration) bits.push(fmt(c.duration));
    if ((c.kind === "image" || c.kind === "title") ) bits.push(c.hold ? c.hold + " s" : "until Go");
    if (c.loop) bits.push("repeats");
    if (c.fadeIn || c.fadeOut) bits.push("fade " + (c.fadeIn || 0) + "/" + (c.fadeOut || 0) + " s");
    if (c.volume < 1 && c.kind !== "image" && c.kind !== "title") bits.push("volume " + Math.round(c.volume * 100) + "%");
    var s = esc(bits.join(" · "));
    if (c.state === "warn") s += ' <span class="warn">' + esc(c.note) + "</span>";
    return s;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (ch) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]; }); }

  function render() {
    var list = $("list");
    list.innerHTML = "";
    cues.forEach(function (c, i) {
      var li = tpl.content.firstElementChild.cloneNode(true);
      li.dataset.id = c.id;
      li.classList.toggle("is-live", i === live && isOn());
      li.classList.toggle("is-next", i === next);
      li.classList.toggle("is-missing", c.state === "missing");
      li.classList.toggle("is-bad", c.state === "bad");
      li.querySelector(".num").textContent = i + 1;
      thumbFor(c, li.querySelector(".thumb"));
      li.querySelector(".name").textContent = c.name || c.fileName || "Words screen";
      li.querySelector(".meta").innerHTML = metaHTML(c);
      var pill = li.querySelector(".pill");
      pill.textContent = c.start === "wait" ? "Wait " + c.wait + " s" : startLabel[c.start];
      pill.className = "pill " + c.start;
      var set = li.querySelector(".cue-set"), openBtn = li.querySelector(".open");
      var isOpen = openId === c.id;
      set.hidden = !isOpen;
      openBtn.setAttribute("aria-expanded", String(isOpen));
      openBtn.textContent = isOpen ? "Close" : "Settings";
      if (isOpen) fillSettings(c, set);
      list.appendChild(li);
    });
    var missing = cues.filter(function (c) { return c.state === "missing"; });
    $("missing").hidden = !missing.length;
    $("missing").textContent = missing.length ? "Your running order is here. Add the files again to fill it in (" + missing.length + " still to add). They are matched by file name." : "";
    update();
  }

  function fillSettings(c, set) {
    set.querySelectorAll("[data-k]").forEach(function (inp) {
      var k = inp.dataset.k, v = c[k];
      if (inp.type === "checkbox") inp.checked = !!v;
      else if (k === "volume") inp.value = Math.round(v * 100);
      else inp.value = String(v);
    });
    set.querySelector(".vol-num").textContent = Math.round(c.volume * 100) + "%";
    var media = c.kind === "video" || c.kind === "audio";
    set.querySelector(".for-wait").hidden = c.start !== "wait";
    set.querySelector(".for-hold").hidden = media;
    set.querySelector(".for-video").hidden = c.kind !== "video";
    set.querySelectorAll(".for-media").forEach(function (el) { el.hidden = !media; });
    var w = set.querySelector(".for-words");
    w.hidden = c.kind === "video" || c.kind === "image";
    w.firstChild.textContent = c.kind === "audio" ? "Words on the screen while it plays (optional)" : "Words on the screen";
  }

  /* The live panel: preview badge, times, Go label, next up. Runs often. */
  function update() {
    var c = live >= 0 ? cues[live] : null;
    var on = !!c && isOn();
    $("nowName").textContent = on ? (c.name || "Words screen") : (live >= 0 ? "Finished: " + (cues[live].name || "Words screen") : "Nothing playing");
    var badge = $("liveBadge");
    badge.className = "badge" + (black ? " black" : on ? (phase === "paused" ? " paused" : " live") : "");
    badge.textContent = black ? "Black screen" : !on ? (phase === "waiting" ? "Waiting" : "Between items") :
      phase === "paused" ? "Paused" : phase === "fading" ? "Fading" : "Live";
    $("blackBtn").setAttribute("aria-pressed", String(black));
    $("pauseLabel").textContent = phase === "paused" ? "Resume" : "Pause";
    $("pauseBtn").disabled = !(phase === "playing" || phase === "paused");
    $("fadeBtn").disabled = !on;

    // Times
    var m = master(), el = 0, total = 0;
    if (on && m.isMedia()) { el = m.time(); total = m.duration() || c.duration; }
    else if (on && c.hold) { total = c.hold; el = c.hold - Math.max(0, (phase === "paused" ? holdLeft : holdEnd - Date.now()) / 1000); }
    $("elapsed").textContent = fmt(el);
    var left = total ? total - el : 0;
    $("left").textContent = on && total ? (c.loop ? "repeat" : "-" + fmt(left)) : on ? "until Go" : "";
    $("left").classList.toggle("soon", on && total && !c.loop && left < 10);
    var seek = $("seek");
    seek.disabled = !(on && m.isMedia() && total);
    if (!seekDragging) seek.value = total ? Math.round(el / total * 1000) : 0;

    // Countdown to an automatic start
    var cd = $("countdown");
    if (phase === "waiting" || (phase === "holding" && waitEnd > Date.now() && cues[next] && cues[next].start === "wait")) {
      cd.hidden = false;
      cd.textContent = "Next starts by itself in " + Math.ceil(Math.max(0, waitEnd - Date.now()) / 1000) + " s (or press Go now)";
    } else if (on && cues[next] && cues[next].start === "auto" && !c.loop && (total || 0) > 0) {
      cd.hidden = false;
      cd.textContent = "Then " + (cues[next].name || "the next item") + " starts by itself";
    } else cd.hidden = true;

    // Go button and next up
    var n = cues[next];
    $("goNext").textContent = n ? "Next: " + (next + 1) + ". " + (n.name || "Words screen") : cues.length ? (on ? "End of the list (fades out)" : "End of the list") : "Add files to start";
    $("goBtn").disabled = !n && !on;
    var card = $("nextCard");
    if (n) {
      card.innerHTML = '<span class="thumb"></span><span><b></b><span></span></span>';
      thumbFor(n, card.querySelector(".thumb"));
      card.querySelector("b").textContent = (next + 1) + ". " + (n.name || "Words screen");
      card.querySelector("span span").textContent = (n.start === "go" ? "Starts when you press Go" : n.start === "auto" ? "Starts right after this one ends" : "Starts " + n.wait + " s after this one ends") + (n.duration ? " · " + fmt(n.duration) : "");
    } else card.textContent = cues.length ? "That's the end of the list." : "Nothing yet";
  }

  var seekDragging = false;
  $("seek").addEventListener("input", function () { seekDragging = true; });
  $("seek").addEventListener("change", function () {
    seekDragging = false;
    var d = master().duration();
    if (!d) return;
    var t = this.value / 1000 * d;
    endFading = false;
    stages().forEach(function (s) { s.seek(t); });
  });

  // Keep the times moving, and keep the silent preview in step with the projector.
  setInterval(function () {
    update();
    if (projStage && preview.isMedia() && projStage.isMedia()) {
      var diff = Math.abs(preview.time() - projStage.time());
      if (diff > 0.4) preview.seek(projStage.time());
      if (preview.paused() !== projStage.paused()) { if (projStage.paused()) preview.pause(); else preview.play(); }
    }
  }, 250);

  function changed() { keep(); render(); }

  /* ---------- Settings inputs ---------- */
  var list = $("list");
  list.addEventListener("click", function (e) {
    var li = e.target.closest(".cue"); if (!li) return;
    var id = Number(li.dataset.id), i = cues.findIndex(function (c) { return c.id === id; }), c = cues[i];
    var act = e.target.closest("[data-act]");
    if (act) {
      var a = act.dataset.act;
      if (a === "remove") {
        if (i === live && isOn()) { say("That one is playing. Stop it first."); return; }
        if (c.url) URL.revokeObjectURL(c.url);
        cues.splice(i, 1);
        if (live === i) live = -1; else if (live > i) live--;
        if (next > i) next--;
        if (next >= cues.length || !playable(cues[next])) next = nextPlayable(next);
        openId = null;
      } else if (a === "up" || a === "down") move(i, a === "up" ? i - 1 : i + 1);
      else if (a === "next") { if (playable(c)) { next = i; cancelWait(); } }
      else if (a === "copy") {
        cues.forEach(function (q) { if (q.kind === c.kind) { q.fadeIn = c.fadeIn; q.fadeOut = c.fadeOut; } });
        say("Fades copied to every " + ({ video: "video", audio: "sound", image: "picture", title: "words screen" }[c.kind]) + ".");
      }
      changed();
      return;
    }
    if (e.target.closest(".cue-set") || e.target.closest(".grip")) return;
    // Click the row: open or close its settings.
    openId = openId === id ? null : id;
    render();
  });
  list.addEventListener("dblclick", function (e) {
    var li = e.target.closest(".cue"); if (!li || e.target.closest(".cue-set")) return;
    var i = cues.findIndex(function (c) { return c.id === Number(li.dataset.id); });
    if (playable(cues[i])) { next = i; go(); }
  });
  function onSetting(e) {
    var inp = e.target; if (!inp.dataset || !inp.dataset.k) return;
    var li = inp.closest(".cue"), c = cues.find(function (q) { return q.id === Number(li.dataset.id); });
    var k = inp.dataset.k;
    if (inp.type === "checkbox") c[k] = inp.checked;
    else if (k === "volume") { c.volume = inp.value / 100; li.querySelector(".vol-num").textContent = inp.value + "%"; }
    else if (k === "wait" || k === "fadeIn" || k === "fadeOut" || k === "hold") c[k] = Number(inp.value);
    else c[k] = inp.value;
    if (k === "name") c.nameAuto = false;
    // A words screen is named after its first line until you give it a name.
    if (k === "words" && c.kind === "title" && c.nameAuto !== false) {
      c.name = (c.words.split("\n")[0] || "Words screen").trim().slice(0, 50) || "Words screen";
      var nm = li.querySelector('[data-k="name"]'); if (nm) nm.value = c.name;
    }
    // Live changes reach the screen straight away where they can.
    if (cues.indexOf(c) === live && (k === "volume" || k === "loop" || k === "words")) {
      stages().forEach(function (s) {
        if (!s.cue) return;
        s.cue.volume = c.volume; s.cue.loop = c.loop;
        if (s.el && "loop" in s.el) s.el.loop = c.loop;
        s._applyVolume();
      });
    }
    keep();
    if (e.type === "change") {
      if (k === "name" || k === "words") { li.querySelector(".name").textContent = c.name || "Words screen"; update(); }
      else render();
      var again = list.querySelector('.cue[data-id="' + c.id + '"] [data-k="' + k + '"]');
      if (again && document.activeElement !== again) again.focus();
    }
  }
  list.addEventListener("input", onSetting);
  list.addEventListener("change", onSetting);

  function move(from, to) {
    if (to < 0 || to >= cues.length || from === to) return;
    var liveCue = cues[live], nextCue = cues[next];
    var c = cues.splice(from, 1)[0];
    cues.splice(to, 0, c);
    live = liveCue ? cues.indexOf(liveCue) : -1;
    next = nextCue ? cues.indexOf(nextCue) : nextPlayable(0);
  }

  // Drag a row by its handle to move it.
  var dragId = null;
  list.addEventListener("dragstart", function (e) {
    var li = e.target.closest(".cue"); if (!li) return;
    dragId = Number(li.dataset.id);
    e.dataTransfer.effectAllowed = "move";
    try { e.dataTransfer.setData("text/plain", "cue"); e.dataTransfer.setDragImage(li, 20, 20); } catch (err) { /* ignore */ }
  });
  list.addEventListener("dragover", function (e) {
    if (dragId == null) return;
    e.preventDefault();
    list.querySelectorAll(".drag-over").forEach(function (x) { x.classList.remove("drag-over"); });
    var li = e.target.closest(".cue"); if (li) li.classList.add("drag-over");
  });
  list.addEventListener("drop", function (e) {
    if (dragId == null) return;
    e.preventDefault(); e.stopPropagation();
    var li = e.target.closest(".cue");
    var from = cues.findIndex(function (c) { return c.id === dragId; });
    var to = li ? cues.findIndex(function (c) { return c.id === Number(li.dataset.id); }) : cues.length - 1;
    dragId = null;
    move(from, to);
    changed();
  });
  list.addEventListener("dragend", function () { dragId = null; render(); });

  // Drop files anywhere on the page.
  var depth = 0;
  document.addEventListener("dragenter", function (e) { if (dragId == null && e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, "Files") >= 0) { depth++; document.body.classList.add("dragging"); } });
  document.addEventListener("dragleave", function () { if (--depth <= 0) { depth = 0; document.body.classList.remove("dragging"); } });
  document.addEventListener("dragover", function (e) { if (dragId == null) e.preventDefault(); });
  document.addEventListener("drop", function (e) {
    if (dragId != null) return;
    e.preventDefault(); depth = 0; document.body.classList.remove("dragging");
    if (e.dataTransfer && e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
  });

  /* ---------- Buttons ---------- */
  $("pick").addEventListener("change", function () { addFiles(this.files); this.value = ""; });
  $("openOrder").addEventListener("change", function () { if (this.files[0]) readOrder(this.files[0]); this.value = ""; });
  $("saveOrder").addEventListener("click", saveOrder);
  $("addTitle").addEventListener("click", function () {
    var c = newCue("title"); c.name = "Words screen"; c.words = "Welcome!";
    cues.push(c); openId = c.id;
    if (live < 0 && next >= cues.length - 1) next = nextPlayable(0);
    changed();
    var ta = list.querySelector('.cue[data-id="' + c.id + '"] textarea');
    if (ta) { ta.focus(); ta.select(); }
  });
  $("clearAll").addEventListener("click", function () {
    if (!cues.length) return;
    if (!window.confirm("Clear the whole running order? The files will need adding again.")) return;
    stopNow();
    cues.forEach(function (c) { if (c.url) URL.revokeObjectURL(c.url); });
    cues = []; live = -1; next = 0; openId = null; phase = "idle";
    try { localStorage.removeItem(STORE); } catch (e) { /* ignore */ }
    render();
  });
  $("goBtn").addEventListener("click", go);
  $("pauseBtn").addEventListener("click", togglePause);
  $("fadeBtn").addEventListener("click", fadeOutNow);
  $("stopBtn").addEventListener("click", stopNow);
  $("blackBtn").addEventListener("click", toggleBlack);
  $("projBtn").addEventListener("click", function () {
    if (proj && !proj.closed) { placeOnSecondScreen(); try { proj.focus(); } catch (e) { /* ignore */ } }
    else openProjector();
  });

  function showGapSettings() {
    document.querySelectorAll('input[name="gap"]').forEach(function (r) { r.checked = r.value === gap.mode; });
    $("gapText").value = gap.text;
    stages().forEach(function (s) { s.setGap(gap); });
  }
  document.querySelectorAll('input[name="gap"]').forEach(function (r) {
    r.addEventListener("change", function () { gap.mode = r.value; showGapSettings(); keep(); });
  });
  $("gapText").addEventListener("input", function () {
    gap.text = this.value;
    if (gap.text && gap.mode !== "words") gap.mode = "words";
    showGapSettings(); keep();
  });

  // Keep the laptop awake during the show.
  var lock = null;
  function wakeLock() {
    if (lock || !navigator.wakeLock) return;
    navigator.wakeLock.request("screen").then(function (l) { lock = l; l.addEventListener("release", function () { lock = null; }); }).catch(function () {});
  }
  document.addEventListener("visibilitychange", function () { if (!document.hidden && phase !== "idle") wakeLock(); });

  // A refresh would lose the files: ask first when there are some.
  window.addEventListener("beforeunload", function (e) {
    if (cues.some(function (c) { return c.url; })) { e.preventDefault(); e.returnValue = ""; }
  });
  window.addEventListener("pagehide", function () {
    if (proj && !proj.closed) try { proj.stage.clear(); } catch (e) { /* ignore */ }
  });

  /* ---------- Start ---------- */
  bindMaster();
  try {
    var saved = JSON.parse(localStorage.getItem(STORE) || "null");
    if (saved && saved.cues && saved.cues.length) applyOrder(saved, true);
    else if (saved && saved.gap) { gap = saved.gap; showGapSettings(); }
  } catch (e) { /* nothing kept */ }
  showGapSettings();
  updateProj();
  render();
})();
