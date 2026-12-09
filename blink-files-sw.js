/* Keeps the face and hand tracking files (blink/vendor/ and draw-tune/vendor/) on this device.

   Why: those files are big (about 14 MB). With a copy on the device the camera starts quickly
   and still works on a weak or missing internet connection.
   What it touches: ONLY files under blink/vendor/ and draw-tune/vendor/. Every other file of every
   game loads from the internet exactly as before. It is registered by blink/js/longblink.js (pages
   that use the long blink camera) and draw-tune/js/hands.js (Drawn To Sound). Nothing about the camera picture is ever stored here.
   If the files in blink/vendor/ are ever replaced, change VERSION so devices get the new ones. */
"use strict";
var VERSION = "mediapipe-0.10.21-v1";
var CACHE = "blink-files-" + VERSION;
var VENDOR = new URL("blink/vendor/", self.location.href).pathname;
var VENDOR2 = new URL("draw-tune/vendor/", self.location.href).pathname;

self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf("blink-files-") === 0 && k !== CACHE; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function ours(url) {
  try { var u = new URL(url); return u.origin === self.location.origin && (u.pathname.indexOf(VENDOR) === 0 || u.pathname.indexOf(VENDOR2) === 0); } catch (e) { return false; }
}
function key(url) { var u = new URL(url); u.search = ""; u.hash = ""; return u.href; }

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET" || !ours(req.url) || req.headers.has("range")) return; // everything else: as usual
  e.respondWith(caches.open(CACHE).then(function (cache) {
    return cache.match(key(req.url)).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && res.status === 200 && (res.type === "basic" || res.type === "default")) cache.put(key(req.url), res.clone()).catch(function () {});
        return res;
      });
    });
  }));
});

// The page says which files it used once face tracking has loaded. They are in the browser's own
// cache by then, so keeping them does not download them again.
self.addEventListener("message", function (e) {
  var d = e.data;
  if (!d || d.type !== "keep" || !Array.isArray(d.files)) return;
  e.waitUntil(caches.open(CACHE).then(function (cache) {
    return Promise.all(d.files.filter(ours).map(function (url) {
      var k = key(url);
      return cache.match(k).then(function (hit) {
        if (hit) return;
        return fetch(k).then(function (res) { if (res.ok && res.status === 200) return cache.put(k, res); }).catch(function () {});
      });
    }));
  }));
});
