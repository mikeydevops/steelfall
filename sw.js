/* Steelfall offline cache. Registered only over https (see index.html).
   Network first, so a new version shows as soon as the phone is online; the cache answers when it is not. */
'use strict';
var CACHE = 'steelfall-app-55';
var CORE = ['./', './index.html', './style.css', './data.js', './sim.js', './space.js', './game.js', './render.js', './ui.js', './manifest.json',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png', './icons/favicon-32.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(CORE); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

/* a slow network gives up after 4 seconds and the cached copy is used */
function timed(req) {
  return new Promise(function (ok, no) {
    var t = setTimeout(function () { no(new Error('slow')); }, 4000);
    fetch(req).then(function (r) { clearTimeout(t); ok(r); }, function (err) { clearTimeout(t); no(err); });
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(timed(req).then(function (res) {
    if (res && res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); }
    return res;
  }).catch(function () {
    return caches.match(req).then(function (hit) {
      return hit || caches.match(req, { ignoreSearch: true }).then(function (h2) {
        return h2 || (req.mode === 'navigate' ? caches.match('./index.html') : undefined);
      });
    });
  }));
});
