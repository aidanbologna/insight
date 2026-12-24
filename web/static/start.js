// Starts the app: the first page, the keys, the clock in the footer and the copy kept for the next visit.
(function () {
  "use strict";
  var I = window.Insight, C = I.C, h = I.h, D = I.dialogs;

  I.pages.missing = {
    title: "Page not found",
    open: function (root) {
      I.title("Page not found");
      I.fill(root, h("div.empty-state", h("h1.page-title", "There's no page here"), h("p.muted", "The address may be mistyped, or the page may have moved."), h("p", h("a.button", { href: "/" }, "Go to Home"), " ", h("a.button.button-ghost", { href: "/markets" }, "Open Markets"))));
      return {};
    }
  };

  // hash links ("/watchlist#alerts") go through the same door as everything else
  var go = I.go;
  I.go = function (path) {
    var bits = path.split("#");
    if (bits.length > 1) { history.pushState({}, "", path); I.open(); } else go(path);
  };

  document.addEventListener("keydown", function (e) {
    var typing = /^(input|textarea|select)$/i.test(e.target.tagName) || e.target.isContentEditable, open = document.querySelector("dialog[open]"), page = (I.now() || {}).handle || {};
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); if (open) open.close(); document.getElementById("find").focus(); return; }
    if (typing || open || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "/") { e.preventDefault(); document.getElementById("find").focus(); }
    else if (e.key === "Escape" && page.back) I.go(page.back);
    else if (e.key >= "1" && e.key <= "7") I.go(C.pages[+e.key - 1].path);
    else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && page.step && !e.target.closest(".table-scroll")) page.step(e.key === "ArrowLeft" ? -1 : 1);
    else if (e.key === "s" && page.picture) page.picture();
    else if (e.key === "r" && page.refresh) { I.status("Refreshing…"); page.refresh(); }
    else if (e.key === "d") window.InsightTheme.toggle();
    else if (e.key === "?") D.shortcuts();
  });

  var clock = document.getElementById("clock"), words = I.writer({ weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  function tick() { clock.textContent = words(new Date()); I.market(); }
  tick();
  setInterval(tick, 10000);

  document.getElementById("open-colors").addEventListener("click", D.colors);
  I.setUpSearch();
  I.open();
  I.api("health").catch(function () { /* the page's own requests say what is wrong */ });
  I.watchAlerts();
  // Once, on the first visit to Home. Someone who followed a link to a stock came for the stock.
  if (!I.keep.setting("welcomed") && location.pathname === "/" && window.top === window) setTimeout(D.welcome, 900);

  if ("serviceWorker" in navigator && window.top === window) {
    window.addEventListener("load", function () { navigator.serviceWorker.register("/sw.js").catch(function () { /* the app works without it */ }); });
  }
})();
