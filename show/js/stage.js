/* Assembly Show stage: draws one cue (video, sound, picture or words) with fades.

   The same code runs in two places:
   - the projector window (full screen, sound on), and
   - the small preview on the presenter's screen (always silent when the
     projector window is open; it follows the projector's time).
   The presenter page tells both what to do. Nothing here is saved anywhere. */
(function () {
  "use strict";

  function Stage(root, opts) {
    opts = opts || {};
    this.root = root;
    this.doc = root.ownerDocument;
    root.classList.add("stage");
    root.innerHTML = '<div class="st-gap"><div class="st-words"></div></div><div class="st-media"></div><div class="st-black"></div>';
    this.gapWords = root.querySelector(".st-gap .st-words");
    this.layer = root.querySelector(".st-media");
    this.blackEl = root.querySelector(".st-black");
    this.muted = !!opts.muted;
    this.el = null;        // the <video>, <audio> or <img> playing now
    this.cue = null;
    this.level = 0;        // fade level, 0 to 1 (multiplies the cue's volume)
    this.ramp = null;
    this.token = 0;
    this.onTime = null;    // function (time, duration)
    this.onEnded = null;   // function ()
    this.onError = null;   // function (message)
  }

  Stage.prototype.setGap = function (gap) {
    var words = gap && gap.mode === "words" ? (gap.text || "") : "";
    this.gapWords.textContent = words;
    this.gapWords.classList.toggle("small", words.length > 40);
  };

  Stage.prototype.setBlack = function (on) { this.blackEl.classList.toggle("on", !!on); };

  Stage.prototype.setMuted = function (muted) {
    this.muted = !!muted;
    if (this.el && "muted" in this.el) this.el.muted = this.muted;
  };

  Stage.prototype.isMedia = function () { return !!(this.el && "currentTime" in this.el); };
  Stage.prototype.time = function () { return this.isMedia() ? this.el.currentTime : 0; };
  Stage.prototype.duration = function () { return this.isMedia() && isFinite(this.el.duration) ? this.el.duration : 0; };
  Stage.prototype.paused = function () { return this.isMedia() ? this.el.paused : true; };

  Stage.prototype._applyVolume = function () {
    if (!this.isMedia() || !this.cue) return;
    var v = (this.cue.volume == null ? 1 : this.cue.volume) * this.level;
    this.el.volume = Math.max(0, Math.min(1, v));
  };

  /* Fade the sound level and the picture to `to` (0 or 1) over `secs`. */
  Stage.prototype._fade = function (to, secs) {
    var self = this;
    clearInterval(this.ramp);
    secs = Math.max(0, secs || 0);
    this.layer.style.transition = secs ? "opacity " + secs + "s linear" : "none";
    // The picture only fades for video, pictures and words, never the gap screen.
    this.layer.style.opacity = String(to);
    if (!secs) { this.level = to; this._applyVolume(); return; }
    var from = this.level, start = Date.now();
    this.ramp = setInterval(function () {
      var k = Math.min(1, (Date.now() - start) / (secs * 1000));
      self.level = from + (to - from) * k;
      self._applyVolume();
      if (k >= 1) clearInterval(self.ramp);
    }, 30);
  };

  /* Show a cue. cue = { kind: video|audio|image|title, url, words, volume, loop }.
     opts = { startAt: seconds, play: true/false, fadeIn: seconds } */
  Stage.prototype.load = function (cue, opts) {
    opts = opts || {};
    var self = this, doc = this.doc, token = ++this.token;
    this.clear();
    this.token = token;
    this.cue = cue;
    var layer = this.layer, el = null;
    layer.classList.toggle("has-picture", cue.kind === "video" || cue.kind === "image" || cue.kind === "title" || (cue.kind === "audio" && !!cue.words));

    if (cue.kind === "video" || cue.kind === "audio") {
      el = doc.createElement(cue.kind);
      el.preload = "auto";
      if (cue.kind === "video") { el.playsInline = true; el.setAttribute("playsinline", ""); }
      el.muted = this.muted;
      el.loop = !!cue.loop;
      el.src = cue.url;
      el.addEventListener("timeupdate", function () {
        if (token === self.token && self.onTime) self.onTime(el.currentTime, isFinite(el.duration) ? el.duration : 0);
      });
      el.addEventListener("ended", function () {
        if (token === self.token && self.onEnded) self.onEnded();
      });
      el.addEventListener("error", function () {
        if (token === self.token && self.onError) self.onError("This file would not play.");
      });
      if (opts.startAt) {
        var seekOnce = function () { try { el.currentTime = opts.startAt; } catch (e) { /* ignore */ } };
        if (el.readyState >= 1) seekOnce(); else el.addEventListener("loadedmetadata", seekOnce, { once: true });
      }
      layer.appendChild(el);
      if (cue.kind === "audio" && cue.words) layer.appendChild(this._words(cue.words, "st-words"));
    } else if (cue.kind === "image") {
      el = doc.createElement("img");
      el.alt = "";
      el.src = cue.url;
      layer.appendChild(el);
    } else {
      layer.appendChild(this._words(cue.words || "", "st-title"));
    }
    this.el = el;

    this.level = 0;
    this._applyVolume();
    this.layer.style.transition = "none";
    this.layer.style.opacity = "0";
    void this.layer.offsetWidth; // so the fade-in starts from 0
    if (opts.play !== false) this.play();
    this._fade(1, opts.fadeIn || 0);
  };

  Stage.prototype._words = function (text, cls) {
    var d = this.doc.createElement("div");
    d.className = cls + (text.length > 40 ? " small" : "");
    d.textContent = text;
    return d;
  };

  Stage.prototype.play = function () {
    if (!this.isMedia()) return;
    var self = this, el = this.el, p = el.play();
    if (p && p.catch) p.catch(function (err) {
      if (el !== self.el) return;
      // A browser that blocks sound until a click: play silently rather than not at all.
      if (err && err.name === "NotAllowedError" && !el.muted) {
        el.muted = true;
        el.play().catch(function () {});
        if (self.onError) self.onError("The browser blocked the sound. Click anywhere in this window once, then press Go again.");
      }
    });
  };

  Stage.prototype.pause = function () { if (this.isMedia()) this.el.pause(); };

  Stage.prototype.seek = function (t) {
    if (!this.isMedia()) return;
    try { this.el.currentTime = Math.max(0, t); } catch (e) { /* ignore */ }
  };

  /* Fade out over secs, then clear (back to the gap screen). Resolves when done. */
  Stage.prototype.fadeOut = function (secs) {
    var self = this, token = this.token;
    this._fade(0, secs);
    return new Promise(function (resolve) {
      setTimeout(function () {
        if (token === self.token) self.clear();
        resolve();
      }, Math.max(0, secs || 0) * 1000 + 20);
    });
  };

  /* Cut to the gap screen now. */
  Stage.prototype.clear = function () {
    this.token++;
    clearInterval(this.ramp);
    if (this.el && this.isMedia()) {
      try { this.el.pause(); this.el.removeAttribute("src"); this.el.load(); } catch (e) { /* ignore */ }
    }
    this.el = null;
    this.cue = null;
    this.layer.innerHTML = "";
    this.layer.classList.remove("has-picture");
    this.layer.style.transition = "none";
    this.layer.style.opacity = "1";
  };

  window.ShowStage = Stage;
})();
