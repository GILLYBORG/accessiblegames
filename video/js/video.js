/* Switch Video: cause and effect with YouTube videos.
   A teacher picks a video (search, or paste a link). Each switch press (any key, a tap anywhere on the
   video, Switch Control or VoiceOver) plays it for a set time, then it stops and waits for the next press.
   The video plays through YouTube's own player (youtube-nocookie.com). Nothing is uploaded.
   Settings and the list of recent videos are saved on this device only. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var root = document.documentElement;
  var params = new URLSearchParams(location.search);
  var config = window.SWITCH_VIDEO_CONFIG || {};
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function now() { return (window.performance && performance.now) ? performance.now() : Date.now(); }

  /* ---------- Settings (saved on this device) ---------- */
  var SKEY = "switch-video-settings", RKEY = "switch-video-recent", KKEY = "switch-video-key";
  function load(key, fallback) { try { var v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; } catch (e) { return fallback; } }
  function store(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* private mode */ } }
  var defaults = {
    play: 5, delay: 0, rest: 1, during: "ignore", fade: true,
    end: "loop", volume: 100, dim: "dim", badge: true, bar: true, say: false, fsTipSeen: false
  };
  var saved = load(SKEY, {});
  if (typeof saved !== "object" || !saved) saved = {};
  var settings = Object.assign({}, defaults, saved);
  function setSetting(key, value) { settings[key] = value; saved[key] = value; store(SKEY, saved); }

  var PLAYS = [0, 2, 3, 5, 8, 10, 15, 20, 30, 45, 60, 120];
  var DELAYS = [0, 0.5, 1, 2, 3];
  var RESTS = [0, 1, 2, 3, 5, 10];
  var DURINGS = ["ignore", "more", "stop"];

  // Teacher links (used for that visit only, not saved):
  //   ?v=VIDEO_ID&play=5 (0 = until the end)&start=1:30&delay=1&rest=2&during=ignore|more|stop&end=loop|stop
  function numParam(name, list) {
    if (!params.has(name)) return null;
    var n = parseFloat(params.get(name));
    return list.indexOf(n) >= 0 ? n : null;
  }
  var p;
  if ((p = numParam("play", PLAYS)) !== null) settings.play = p;
  if ((p = numParam("delay", DELAYS)) !== null) settings.delay = p;
  if ((p = numParam("rest", RESTS)) !== null) settings.rest = p;
  if (DURINGS.indexOf(params.get("during")) >= 0) settings.during = params.get("during");
  if (params.get("end") === "loop" || params.get("end") === "stop") settings.end = params.get("end");

  /* ---------- YouTube links ---------- */
  var ID_RE = /^[A-Za-z0-9_-]{11}$/;
  // "90", "1:30", "1:02:03", "1m30s", "90s" -> seconds (or null)
  function parseTime(s) {
    s = String(s == null ? "" : s).trim().toLowerCase();
    if (!s) return 0;
    if (/^\d+(\.\d+)?$/.test(s)) return Math.floor(parseFloat(s));
    if (/^\d+(:\d{1,2}){1,2}$/.test(s)) return s.split(":").reduce(function (t, x) { return t * 60 + parseInt(x, 10); }, 0);
    var m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(s);
    if (m && (m[1] || m[2] || m[3])) return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0);
    return null;
  }
  function formatTime(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    var h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec % 60;
    return (h ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (s < 10 ? "0" : "") + s;
  }
  // Returns { id, start } or null. Accepts a bare ID or watch, youtu.be, shorts, embed and live links.
  function parseVideo(text) {
    text = String(text || "").trim();
    if (ID_RE.test(text)) return { id: text, start: 0 };
    var url;
    try { url = new URL(/^[a-z]+:\/\//i.test(text) ? text : "https://" + text); } catch (e) { return null; }
    var host = url.hostname.replace(/^(www|m|music)\./, "");
    var id = null;
    if (host === "youtu.be") id = url.pathname.split("/")[1];
    else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      if (url.searchParams.get("v")) id = url.searchParams.get("v");
      else {
        var parts = url.pathname.split("/");
        if (["shorts", "embed", "live", "v"].indexOf(parts[1]) >= 0) id = parts[2];
      }
    }
    if (!id || !ID_RE.test(id)) return null;
    var t = parseTime(url.searchParams.get("t") || url.searchParams.get("start") || "");
    return { id: id, start: t || 0 };
  }

  /* ---------- Recent videos (this device) ---------- */
  var recent = load(RKEY, []);
  if (!Array.isArray(recent)) recent = [];
  recent = recent.filter(function (r) { return r && ID_RE.test(r.id); });
  function saveRecent() { store(RKEY, recent.slice(0, 12)); }
  function remember(v) {
    recent = recent.filter(function (r) { return r.id !== v.id; });
    recent.unshift({ id: v.id, title: v.title || "", start: v.start || 0 });
    recent = recent.slice(0, 12); saveRecent(); renderRecent();
  }
  function updateRecent(id, fields) {
    recent.forEach(function (r) { if (r.id === id) Object.assign(r, fields); });
    saveRecent();
  }
  function thumb(id) { return "https://i.ytimg.com/vi/" + id + "/mqdefault.jpg"; }

  function videoCard(v, opts) {
    var li = document.createElement("li");
    var b = document.createElement("button");
    b.type = "button"; b.className = "video-card";
    var img = document.createElement("img");
    img.src = v.thumb || thumb(v.id); img.alt = ""; img.loading = "lazy"; img.width = 320; img.height = 180;
    var t = document.createElement("strong"); t.textContent = v.title || "YouTube video";
    b.appendChild(img); b.appendChild(t);
    if (v.channel) { var c = document.createElement("span"); c.textContent = v.channel; b.appendChild(c); }
    if (v.start) { var s = document.createElement("span"); s.textContent = "Starts at " + formatTime(v.start); b.appendChild(s); }
    b.addEventListener("click", function () { choose({ id: v.id, title: v.title, start: v.start || 0 }); });
    li.appendChild(b);
    if (opts && opts.remove) {
      var x = document.createElement("button");
      x.type = "button"; x.className = "btn btn-small";
      x.textContent = "Remove";
      x.setAttribute("aria-label", "Remove " + (v.title || "this video") + " from the list");
      x.addEventListener("click", function () {
        recent = recent.filter(function (r) { return r.id !== v.id; }); saveRecent(); renderRecent();
        announce("Removed.");
        var first = $("recent-list").querySelector("button");
        (first || $("link-box")).focus();
      });
      li.appendChild(x);
    }
    return li;
  }
  function renderRecent() {
    var list = $("recent-list");
    list.textContent = "";
    recent.forEach(function (r) { list.appendChild(videoCard(r, { remove: true })); });
    $("recent").hidden = !recent.length;
  }

  /* ---------- Search ---------- */
  function deviceKey() { try { return localStorage.getItem(KKEY) || ""; } catch (e) { return ""; } }
  function searchKey() { return deviceKey() || config.searchKey || ""; }
  function showSearchHelp() {
    $("search-help").textContent = searchKey()
      ? "Shows videos that can play here, with strict SafeSearch."
      : "Opens YouTube in a new tab. Find a video, copy its link (Share, then Copy link), come back and paste it below. To search right here, add a search key in Settings.";
    var st = deviceKey() ? "A search key is saved on this device." :
      config.searchKey ? "This site has a search key, so search works here. You can add your own if it runs out." :
      "No search key yet. Search opens YouTube in a new tab instead.";
    $("key-status").textContent = st;
    $("btn-key-remove").hidden = !deviceKey();
  }
  function decodeEntities(s) { var t = document.createElement("textarea"); t.innerHTML = s || ""; return t.value; }
  var lastQuery = "", nextPage = "";
  function search(q, more) {
    var key = searchKey();
    if (!key) {
      window.open("https://www.youtube.com/results?search_query=" + encodeURIComponent(q), "_blank", "noopener");
      $("link-box").focus();
      return;
    }
    var url = "https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true" +
      "&safeSearch=strict&maxResults=12&q=" + encodeURIComponent(q) + "&key=" + encodeURIComponent(key) +
      (more && nextPage ? "&pageToken=" + encodeURIComponent(nextPage) : "");
    var list = $("results-list");
    $("results").hidden = false;
    if (!more) { list.textContent = ""; }
    $("results-title").textContent = "Searching…";
    $("btn-more").hidden = true;
    fetch(url).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, body: j }; }); })
      .then(function (res) {
        if (!res.ok) {
          var reason = (res.body && res.body.error && res.body.error.errors && res.body.error.errors[0] && res.body.error.errors[0].reason) || "";
          throw new Error(reason === "quotaExceeded" || reason === "dailyLimitExceeded"
            ? "Search has been used a lot today and is resting until tomorrow. Paste a link instead, or add your own key in Settings."
            : (reason === "keyInvalid" || reason === "badRequest" || reason === "forbidden" || reason === "accessNotConfigured" || reason === "ipRefererBlocked")
              ? "The search key did not work. Check it in Settings, or paste a link instead."
              : "Search did not work just now. Paste a link instead, or try again.");
        }
        var items = (res.body.items || []).filter(function (it) { return it.id && ID_RE.test(it.id.videoId || ""); });
        nextPage = res.body.nextPageToken || "";
        $("results-title").textContent = items.length || more ? "Search results for “" + q + "”" : "No videos found for “" + q + "”";
        var firstNew = null;
        items.forEach(function (it) {
          var sn = it.snippet || {};
          var li = videoCard({
            id: it.id.videoId, title: decodeEntities(sn.title), channel: decodeEntities(sn.channelTitle),
            thumb: sn.thumbnails && sn.thumbnails.medium && sn.thumbnails.medium.url
          });
          if (!firstNew) firstNew = li.querySelector("button");
          list.appendChild(li);
        });
        $("btn-more").hidden = !nextPage || !items.length;
        announce(items.length ? items.length + " videos found." : "No videos found.");
        if (more && firstNew) firstNew.focus();
      })
      .catch(function (err) {
        $("results-title").textContent = err && err.message && err.message.indexOf(" ") > 0 ? err.message : "Search did not work just now. Paste a link instead, or try again.";
        announce($("results-title").textContent);
      });
    lastQuery = q;
  }
  $("form-search").addEventListener("submit", function (e) {
    e.preventDefault();
    var q = $("search-box").value.trim();
    if (!q) { $("search-box").focus(); return; }
    // A pasted link in the search box works too.
    var v = /youtu/i.test(q) ? parseVideo(q) : null;
    if (v) { choose(v); return; }
    $("search-box").blur();
    search(q, false);
  });
  $("btn-more").addEventListener("click", function () { if (lastQuery) search(lastQuery, true); });
  $("form-link").addEventListener("submit", function (e) {
    e.preventDefault();
    var v = parseVideo($("link-box").value);
    if (!v) {
      $("link-error").textContent = "That does not look like a YouTube video link. Copy it from YouTube's Share button and try again.";
      $("link-box").focus();
      return;
    }
    $("link-error").textContent = "";
    $("link-box").value = "";
    var known = recent.filter(function (r) { return r.id === v.id; })[0];
    choose({ id: v.id, title: known ? known.title : "", start: v.start || (known ? known.start : 0) });
  });

  /* ---------- Speech and announcements ---------- */
  function announce(text) {
    var live = $("live");
    live.textContent = "";
    setTimeout(function () { live.textContent = text; }, 40);
  }
  function say(text) {
    if (!window.speechSynthesis) return;
    try {
      speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.rate = 0.9; u.lang = "en";
      speechSynthesis.speak(u);
    } catch (e) { /* ignore */ }
  }

  /* ---------- The YouTube player ---------- */
  var player = null, playerReady = false, apiRequested = false, apiTimer = null;
  var current = null;            // { id, title, start }
  var phase = "picker";          // picker | loading | waiting | delay | starting | playing | stopping | error
  var ytState = -1;              // -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued
  var remaining = 0, restUntil = 0, lastPress = -1e9, lastTick = 0;
  var delayTimer = null, startWatch = null, fadeTimer = null, readyTimer = null;
  var letThrough = false;

  function loadApi() {
    if (apiRequested) return;
    apiRequested = true;
    var prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = function () { if (prev) prev(); makePlayer(); };
    var s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.onerror = function () { noYouTube(); };
    document.head.appendChild(s);
    apiTimer = setTimeout(function () { if (!playerReady) noYouTube(); }, 15000);
  }
  function noYouTube() {
    if (playerReady || phase === "picker") return;
    showError("YouTube did not load. The internet may be off, or this network may block YouTube. Try again later, or ask your school's tech team.");
  }
  function makePlayer() {
    if (player || !current) return;
    player = new YT.Player("yt", {
      host: "https://www.youtube-nocookie.com",
      width: "100%", height: "100%",
      videoId: current.id,
      playerVars: {
        autoplay: 0, controls: 0, disablekb: 1, fs: 0, rel: 0, playsinline: 1, iv_load_policy: 3,
        modestbranding: 1, cc_load_policy: 0, enablejsapi: 1, start: current.start || 0,
        origin: location.origin
      },
      events: {
        onReady: function () {
          playerReady = true; clearTimeout(apiTimer);
          try {
            var f = player.getIframe();
            f.setAttribute("tabindex", "-1");
            f.setAttribute("title", "YouTube video");
            f.setAttribute("aria-hidden", "true");
          } catch (e) { /* ignore */ }
          applyVolume();
          readTitle();
          if (phase === "loading") goWaiting(true);
        },
        onStateChange: onState,
        onError: onError
      }
    });
  }
  function readTitle() {
    if (!player || !current) return;
    var tries = 0;
    (function look() {
      var d = null;
      try { d = player.getVideoData && player.getVideoData(); } catch (e) { /* ignore */ }
      if (d && d.title && d.video_id === current.id) {
        if (current.title !== d.title) { current.title = d.title; updateRecent(current.id, { title: d.title }); updateLabels(); }
        return;
      }
      if (++tries < 20) setTimeout(look, 500);
    })();
  }
  function applyVolume() { if (player && player.setVolume) { try { player.setVolume(settings.volume); player.unMute(); } catch (e) { /* ignore */ } } }

  function onState(e) {
    ytState = e.data;
    if (e.data === 1) { // playing
      clearTimeout(startWatch);
      if (letThrough) setLetThrough(false);
      if (phase === "starting" || phase === "waiting" || phase === "delay") {
        clearTimeout(delayTimer);
        phase = "playing";
        remaining = settings.play;
        lastTick = now();
        hideNotice();
        updateLabels();
      }
    } else if (e.data === 0) { // ended
      if (phase === "playing" && settings.play > 0 && settings.end === "loop") {
        try { player.seekTo(current.start || 0, true); player.playVideo(); } catch (err) { /* ignore */ }
      } else if (phase === "playing" || phase === "stopping") {
        try { player.seekTo(current.start || 0, true); player.pauseVideo(); } catch (err) { /* ignore */ }
        goWaiting(false);
      }
    } else if (e.data === 2 && phase === "playing") {
      // Paused by something else (for example the iPad's own controls): wait for the next press.
      goWaiting(false);
    }
  }
  function onError(e) {
    var code = e && e.data;
    var msg = code === 101 || code === 150
      ? "The owner of this video does not let it play on other websites. Please pick a different video."
      : code === 100 ? "This video was not found. It may have been removed or made private. Please pick a different video."
      : code === 2 ? "That video link is not right. Please pick the video again."
      : "This video could not play. Please try again, or pick a different video.";
    showError(msg);
  }
  function showError(msg) {
    phase = "error";
    clearTimers(); setLetThrough(false);
    $("notice-text").textContent = msg;
    $("notice-btn").hidden = false;
    $("notice").hidden = false;
    updateLabels();
  }
  function showNotice(msg) {
    $("notice-text").textContent = msg;
    $("notice-btn").hidden = true;
    $("notice").hidden = false;
  }
  function hideNotice() { $("notice").hidden = true; }
  function setLetThrough(on) { letThrough = on; $("watch").classList.toggle("let-through", on); }
  function clearTimers() {
    clearTimeout(delayTimer); clearTimeout(startWatch); clearInterval(fadeTimer); clearTimeout(readyTimer);
  }

  /* ---------- Press: the switch, a key, or a tap ---------- */
  function press() {
    if (phase === "picker" || openPanel) return;
    var t = now();
    if (t - lastPress < 350) return; // one press, not two (a key and a click together, or a bouncing switch)
    lastPress = t;
    if (phase === "waiting") {
      if (t < restUntil) return;
      if (settings.delay > 0) {
        phase = "delay"; updateLabels();
        delayTimer = setTimeout(startPlaying, settings.delay * 1000);
      } else startPlaying();
    } else if (phase === "playing") {
      if (settings.during === "more") { remaining = settings.play; }
      else if (settings.during === "stop") { stopNow(); }
    } else if (phase === "starting" && letThrough) {
      // nothing: the adult needs to tap the video itself once (see the notice)
    }
  }
  function startPlaying() {
    if (!playerReady) return;
    phase = "starting"; updateLabels();
    try { applyVolume(); player.playVideo(); } catch (e) { /* ignore */ }
    clearTimeout(startWatch);
    // Some iPads only let a video start with sound after a tap on the video itself, once.
    startWatch = setTimeout(function () {
      if (phase === "starting" && ytState !== 1 && ytState !== 3) {
        setLetThrough(true);
        showNotice("Tap the video once to start it. This device needs one tap on the video itself the first time. After that, the switch works.");
      }
    }, 2500);
  }
  function stopNow() {
    if (phase !== "playing") return;
    phase = "stopping"; updateLabels();
    var finish = function () {
      try { player.pauseVideo(); } catch (e) { /* ignore */ }
      applyVolume();
      goWaiting(false);
    };
    if (!settings.fade) { finish(); return; }
    var steps = 8, i = 0;
    clearInterval(fadeTimer);
    fadeTimer = setInterval(function () {
      i++;
      try { player.setVolume(Math.round(settings.volume * (1 - i / steps))); } catch (e) { /* ignore */ }
      if (i >= steps) { clearInterval(fadeTimer); finish(); }
    }, 90);
  }
  function goWaiting(first) {
    clearTimers();
    phase = "waiting";
    var rest = first ? 0 : settings.rest;
    restUntil = now() + rest * 1000;
    $("watch").classList.toggle("resting", rest > 0);
    updateLabels();
    readyTimer = setTimeout(function () {
      $("watch").classList.remove("resting");
      if (phase !== "waiting") return;
      if (!first) {
        if (settings.say) say("Press again!");
        else announce("Stopped. Press again.");
      }
    }, rest * 1000);
  }

  function tick() {
    var t = now(), dt = (t - lastTick) / 1000;
    lastTick = t;
    if (phase === "playing" && settings.play > 0) {
      if (ytState === 1) remaining -= dt;
      if (remaining <= 0) stopNow();
    }
    var showBar = settings.bar && settings.play > 0 && (phase === "playing" || phase === "stopping");
    var frac = phase === "stopping" ? 0 : clamp(remaining / (settings.play || 1), 0, 1);
    $("time-left").classList.toggle("on", showBar);
    $("time-fill").style.transform = "scaleX(" + frac.toFixed(3) + ")";
  }
  setInterval(tick, 100);

  function updateLabels() {
    var w = $("watch");
    w.setAttribute("data-phase", phase);
    w.setAttribute("data-dim", settings.dim);
    w.classList.toggle("no-badge", !settings.badge);
    var title = current && current.title ? current.title : "the video";
    var label = phase === "playing" || phase === "starting" || phase === "delay" ? "Playing " + title
      : phase === "loading" ? "Loading " + title
      : phase === "error" ? "Video could not play"
      : "Press to play " + title;
    $("press").setAttribute("aria-label", label);
    $("press-word").textContent = phase === "loading" ? "Loading" : "Press";
  }

  /* ---------- Screens ---------- */
  function choose(v) {
    current = { id: v.id, title: v.title || "", start: v.start || 0 };
    remember(current);
    showWatch();
  }
  function showWatch() {
    hideNotice(); setLetThrough(false); clearTimers();
    $("picker").hidden = true; $("watch").hidden = false; $("btn-change").hidden = false;
    root.classList.add("in-activity");
    ytState = -1;
    if (player && playerReady) {
      try { player.cueVideoById({ videoId: current.id, startSeconds: current.start || 0 }); } catch (e) { /* ignore */ }
      readTitle();
      goWaiting(true);
    } else {
      phase = "loading";
      if (window.YT && window.YT.Player) makePlayer(); else loadApi();
    }
    updateLabels(); updateShare(); syncStart();
    setTimeout(function () { try { $("press").focus({ preventScroll: true }); } catch (e) { $("press").focus(); } }, 30);
  }
  function showPicker(focus) {
    clearTimers(); setLetThrough(false); hideNotice();
    if (player && playerReady) { try { player.pauseVideo(); applyVolume(); } catch (e) { /* ignore */ } }
    phase = "picker";
    $("watch").hidden = true; $("picker").hidden = false; $("btn-change").hidden = true;
    root.classList.remove("in-activity");
    updateShare();
    if (focus) $("picker-title").focus();
  }
  $("btn-change").addEventListener("click", function () { showPicker(true); });
  $("notice-btn").addEventListener("click", function () { showPicker(true); });
  $("press").addEventListener("click", function () { press(); });

  /* ---------- Keys and switches ---------- */
  var IGNORE_KEYS = { Tab: 1, Shift: 1, Control: 1, Alt: 1, Meta: 1, CapsLock: 1, Escape: 1, OS: 1, Fn: 1 };
  document.addEventListener("keydown", function (e) {
    if (openPanel) {
      if (e.key === "Escape") { e.preventDefault(); hidePanel(); }
      else if (e.key === "Tab") trapTab(e);
      return;
    }
    if (e.key === "Escape") { if (pseudoFs) toggleFullscreen(); return; }
    if ($("watch").hidden || IGNORE_KEYS[e.key] || e.ctrlKey || e.metaKey || e.altKey) return;
    // Enter or Space on a toolbar button does that button's job.
    if (e.target && e.target.closest && e.target.closest(".bar, .notice, .fs-exit")) return;
    e.preventDefault();
    if (e.repeat) return;
    press();
  });

  /* ---------- Panels ---------- */
  var openPanel = null, returnFocus = null;
  function showPanel(id, opener) {
    openPanel = $(id); returnFocus = opener || document.activeElement;
    openPanel.hidden = false;
    $("app").setAttribute("aria-hidden", "true");
    if (id === "panel-settings") { updateShare(); syncStart(); showSearchHelp(); }
    setTimeout(function () { openPanel.querySelector("h2").focus(); }, 30);
  }
  function hidePanel() {
    if (!openPanel) return;
    openPanel.hidden = true; openPanel = null;
    $("app").removeAttribute("aria-hidden");
    if (!$("watch").hidden) { try { $("press").focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    else if (returnFocus && returnFocus.focus && !returnFocus.closest("[hidden]")) returnFocus.focus();
  }
  function trapTab(e) {
    var f = Array.prototype.filter.call(openPanel.querySelectorAll("button, input, select, a[href], [tabindex='-1'][id$='-title']"),
      function (el) { return !el.disabled && !el.closest("[hidden]"); });
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  document.querySelectorAll(".overlay").forEach(function (ov) {
    ov.addEventListener("click", function (e) { if (e.target.closest("[data-close]") || e.target === ov) hidePanel(); });
  });
  $("btn-settings").addEventListener("click", function (e) {
    // Settings pauses the video so the adult can change things calmly.
    if (phase === "playing") stopNow();
    showPanel("panel-settings", e.currentTarget);
  });

  /* ---------- Settings controls ---------- */
  function sel(id, key, num, after) {
    var el = $(id);
    el.value = String(settings[key]);
    el.addEventListener("change", function () { setSetting(key, num ? Number(el.value) : el.value); if (after) after(); updateShare(); });
  }
  function chk(id, key, after) {
    var el = $(id);
    el.checked = !!settings[key];
    el.addEventListener("change", function () { setSetting(key, el.checked); if (after) after(); updateShare(); });
  }
  function bindSettings() {
    sel("set-play", "play", true); sel("set-delay", "delay", true); sel("set-rest", "rest", true);
    sel("set-during", "during"); chk("set-fade", "fade");
    sel("set-end", "end"); sel("set-dim", "dim", false, updateLabels);
    chk("set-badge", "badge", updateLabels); chk("set-bar", "bar"); chk("set-say", "say");
    var vol = $("set-volume");
    vol.value = settings.volume; $("volume-out").textContent = settings.volume + "%";
    vol.addEventListener("input", function () {
      setSetting("volume", Number(vol.value)); $("volume-out").textContent = vol.value + "%";
      if (phase !== "stopping") applyVolume();
    });
    $("set-start").addEventListener("change", function () {
      var el = $("set-start"), s = parseTime(el.value);
      if (s === null) { el.value = current ? formatTime(current.start) : ""; return; }
      if (!current) return;
      current.start = s; updateRecent(current.id, { start: s }); renderRecent();
      el.value = formatTime(s);
      if (playerReady && phase === "waiting") { try { player.seekTo(s, true); player.pauseVideo(); } catch (e) { /* ignore */ } }
      updateShare();
    });
    $("btn-key-save").addEventListener("click", function () {
      var k = $("set-key").value.trim();
      if (!k) { $("set-key").focus(); return; }
      try { localStorage.setItem(KKEY, k); } catch (e) { /* ignore */ }
      $("set-key").value = "";
      showSearchHelp(); announce("Search key saved on this device.");
    });
    $("btn-key-remove").addEventListener("click", function () {
      try { localStorage.removeItem(KKEY); } catch (e) { /* ignore */ }
      showSearchHelp(); announce("Search key removed from this device."); $("set-key").focus();
    });
    $("btn-copy").addEventListener("click", function () {
      var box = $("share-link"), done = function () { announce("Link copied."); $("btn-copy").textContent = "Copied"; setTimeout(function () { $("btn-copy").textContent = "Copy"; }, 2000); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(box.value).then(done, function () { box.select(); });
      else { box.select(); try { document.execCommand("copy"); done(); } catch (e) { /* ignore */ } }
    });
  }
  function syncStart() {
    $("set-start").value = current ? formatTime(current.start) : "";
    $("set-start").disabled = !current;
  }
  function updateShare() {
    $("share-section").hidden = !current;
    if (!current) return;
    var q = "?v=" + current.id + "&play=" + settings.play;
    if (current.start) q += "&start=" + current.start;
    if (settings.delay) q += "&delay=" + settings.delay;
    if (settings.rest !== defaults.rest) q += "&rest=" + settings.rest;
    if (settings.during !== defaults.during) q += "&during=" + settings.during;
    if (settings.end !== defaults.end) q += "&end=" + settings.end;
    $("share-link").value = location.origin + location.pathname + q;
  }

  /* ---------- Full screen ---------- */
  function isStandalone() {
    return window.navigator.standalone === true ||
      (window.matchMedia && (matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: fullscreen)").matches));
  }
  function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function fsSupported() {
    return !!((root.requestFullscreen || root.webkitRequestFullscreen) && (document.fullscreenEnabled || document.webkitFullscreenEnabled));
  }
  var pseudoFs = false;
  function fallbackFullscreen() {
    pseudoFs = true; updateFs();
    if (!settings.fsTipSeen && !isStandalone()) { setSetting("fsTipSeen", true); showPanel("panel-fullscreen", $("btn-exit-fs")); }
  }
  function updateFs() {
    var on = !!fsElement() || pseudoFs, was = root.classList.contains("is-fullscreen");
    root.classList.toggle("is-fullscreen", on);
    $("btn-exit-fs").hidden = !on;
    $("fullscreen-label").textContent = on ? "Exit full screen" : "Full screen";
    if (on && !was) announce("Full screen. To leave, use the Exit full screen button in the top corner.");
    if (!$("watch").hidden && !openPanel) { try { $("press").focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    else if (!on && was) $("btn-fullscreen").focus();
  }
  function toggleFullscreen() {
    if (pseudoFs) { pseudoFs = false; updateFs(); return; }
    if (fsElement()) { var ex = document.exitFullscreen || document.webkitExitFullscreen; if (ex) { var r0 = ex.call(document); if (r0 && r0.catch) r0.catch(function () {}); } return; }
    if (!fsSupported() || isStandalone()) { fallbackFullscreen(); return; }
    try { var r = root.requestFullscreen ? root.requestFullscreen() : root.webkitRequestFullscreen(); if (r && r.catch) r.catch(fallbackFullscreen); }
    catch (err) { fallbackFullscreen(); }
  }
  document.addEventListener("fullscreenchange", updateFs);
  document.addEventListener("webkitfullscreenchange", updateFs);
  $("btn-fullscreen").addEventListener("click", toggleFullscreen);
  $("btn-exit-fs").addEventListener("click", toggleFullscreen);

  // Stop when the page is hidden (another tab, the iPad going to sleep).
  document.addEventListener("visibilitychange", function () {
    if (document.hidden && (phase === "playing" || phase === "starting" || phase === "delay")) {
      clearTimers();
      try { player.pauseVideo(); } catch (e) { /* ignore */ }
      goWaiting(true);
    }
  });

  /* ---------- Start ---------- */
  bindSettings();
  showSearchHelp();
  renderRecent();
  updateLabels();
  var fromLink = parseVideo(params.get("v") || "");
  if (fromLink) {
    var st = parseTime(params.get("start") || "");
    var known = recent.filter(function (r) { return r.id === fromLink.id; })[0];
    choose({ id: fromLink.id, title: known ? known.title : "", start: st || fromLink.start || 0 });
  } else showPicker(false);
  if (isStandalone()) { pseudoFs = true; updateFs(); }

  window.SwitchVideo = {
    state: function () { return { phase: phase, ytState: ytState, remaining: remaining, current: current, letThrough: letThrough, settings: settings }; },
    parseVideo: parseVideo, parseTime: parseTime
  };
})();
