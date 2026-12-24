// Keeps the app's own files in the browser, so it opens at once, even offline or while the server is waking.
// Prices and news are never kept here: those always come from the server.
var VERSION = "insight-{{version}}";
var FILES = ["/theme.css", "/content.js"].concat(["style.css", "theme.js", "core.js", "charts.js", "dialogs.js", "home.js", "markets.js", "news.js", "mine.js",
  "calendar.js", "bonds.js", "search.js", "start.js"].map(function (n) { return "/static/" + n; })).map(function (p) { return p + "?v={{version}}"; })
  .concat(["/static/logo.png", "/static/logo-dark.png", "/static/favicon-48.png", "/static/icon-192.png"]);

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(FILES.concat(["/"])); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (names) {
    return Promise.all(names.filter(function (n) { return n !== VERSION; }).map(function (n) { return caches.delete(n); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.indexOf("/api/") === 0 || url.pathname === "/status" || url.pathname === "/sw.js") return;
  if (e.request.mode === "navigate") {
    // A page: ask the server, but don't wait long. A sleeping server takes up to a minute, and the kept page
    // can start without it.
    e.respondWith(new Promise(function (done) {
      var settled = false;
      function finish(r) { if (!settled && r) { settled = true; done(r); } }
      var timer = setTimeout(function () { caches.match("/").then(finish); }, 1800);
      fetch(e.request).then(function (r) {
        clearTimeout(timer);
        if (r.ok || r.status === 404) return finish(r);
        return caches.match("/").then(function (kept) { finish(kept || r); });
      }).catch(function () { clearTimeout(timer); caches.match("/").then(function (kept) { finish(kept || Response.error()); }); });
    }));
    return;
  }
  e.respondWith(caches.match(e.request).then(function (kept) {
    return kept || fetch(e.request);
  }));
});
