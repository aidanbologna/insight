// The search box at the top (Ctrl K): stocks, pages, actions, outlets, your own lists and explanations.
(function () {
  "use strict";
  var I = window.Insight, C = I.C, h = I.h, D = I.dialogs, T = window.InsightTheme;
  var GROUPS = ["Go to", "Actions", "Yours", "News", "Help", "Stocks"];

  function everything() {
    var items = [];
    function add(group, title, detail, words, run) { items.push({ group: group, title: title, detail: detail || "", words: words || "", run: run }); }
    function to(path) { return function () { I.go(path); }; }
    C.pages.forEach(function (p) { add("Go to", p.name, "", p.words, to(p.path)); });
    add("Go to", "Compare stocks", "Chart up to 5 stocks against each other", "versus vs comparison", to("/compare"));
    add("Actions", "Import portfolio from CSV", "Fidelity, Schwab, Vanguard, Robinhood or your own spreadsheet", "upload broker file csv import", to("/portfolio#import"));
    add("Actions", "Record a sale", "Press “Sell” on a holding in Portfolio", "sell sold selling sale", to("/portfolio"));
    add("Actions", "Sales history", "Realized gains from shares you sold", "sold realized gains", to("/portfolio#sales"));
    add("Actions", "Price alerts", "Set them from a stock's page, see them on Watchlist", "alert notify notification", to("/watchlist#alerts"));
    add("Actions", T.isDark() ? "Switch to light mode" : "Switch to dark mode", "", "theme dark light night", T.toggle);
    add("Actions", "Colors & appearance", "Color themes, your own colors, color-blind friendly gains and losses", "theme colour palette accent background customize look style colorblind contrast", D.colors);
    add("Actions", "Settings", "How often prices refresh, moving your lists to another device", "settings preferences options refresh backup export", D.settings);
    add("Actions", "Welcome screen", "A quick tour of what's inside", "tour getting started help guide", D.welcome);
    add("Actions", "Send an idea", "Suggest a feature or report a bug", "feedback suggestion bug contact email", D.feedback);
    add("Actions", "Keyboard shortcuts", "", "keys hotkeys", D.shortcuts);
    add("Actions", "How fundamentals are judged", "The rule behind every color", "fundamental analysis ratings criteria", D.criteria);
    add("Actions", "Free articles only", "Hide news behind a paywall", "paywall free subscription", to("/news?free=1"));
    add("Actions", "Subscribe to The Milton Review", "Newsletter on the website", "newsletter subscribe", function () { window.open(C.links.site + "/#newsletter", "_blank", "noopener"); });
    add("Actions", "Get the Windows app", "Free download from The Milton Review", "download install desktop windows", function () { window.open(C.links.insight, "_blank", "noopener"); });
    C.outlets.forEach(function (o) { add("News", o.name, "News outlet · " + o.bias, o.short + " " + o.id + " outlet source", to("/news/" + o.id)); });
    Object.keys(C.topics).forEach(function (t) { if (t !== "All") add("News", t + " news", "Headlines on this topic", C.topics[t].slice(0, 6).join(" "), to("/news?topic=" + encodeURIComponent(t))); });
    var held = {};
    I.keep.get("portfolio").forEach(function (x) { held[x.symbol] = true; add("Yours", x.symbol, "In your portfolio · " + I.shares(x.shares) + " shares", x.name + " holding", to(I.stockPath(x.symbol))); });
    I.keep.get("watchlist").forEach(function (x) { if (!held[x.symbol]) add("Yours", x.symbol, "On your watchlist", x.name, to(I.stockPath(x.symbol))); });
    I.keep.get("alerts").forEach(function (a) { add("Yours", a.symbol + " alert", I.describeAlert(a) + (a.triggered ? " · triggered" : " · watching"), "alert price", to("/watchlist#alerts")); });
    (I.events || []).slice(0, 60).forEach(function (e) { add("Yours", e.title, I.shortDay(I.day(e.date)) + " · Calendar", (e.symbol || "") + " " + e.type, to("/calendar")); });
    C.glossary.forEach(function (g) { add("Help", g.term, g.text.slice(0, 74).replace(/\s+\S*$/, "") + "…", g.words, function () { D.info(g); }); });
    C.fundamentals.forEach(function (g) { g.metrics.forEach(function (m) { add("Help", m.name, m.about.slice(0, 74).replace(/\s+\S*$/, "") + "…", "fundamental ratio metric", function () {
      D.info({ term: m.name, text: m.about + " " + m.rules.map(function (r) { return { good: "Good", fair: "Fair", weak: "Weak" }[r.rating] + ": " + r.text + "."; }).join(" "), page: "Markets" });
    }); }); });
    return items;
  }

  function score(item, q) {               // the order the Windows app puts matches in
    var title = item.title.toLowerCase(), text = (title + " " + item.words + " " + item.detail).toLowerCase();
    if (title === q) return 100;
    if (title.indexOf(q) === 0) return 80;
    var words = text.split(/[^a-z0-9&^.\-]+/).filter(Boolean);
    if (words.some(function (w) { return w.indexOf(q) === 0; })) return 60;
    if ((title + " " + item.words.toLowerCase()).indexOf(q) >= 0) return 40;
    var parts = q.split(/\s+/);
    return parts.length > 1 && parts.every(function (p) { return words.some(function (w) { return w.indexOf(p) === 0; }); }) ? 30 : 0;
  }

  I.setUpSearch = function () {
    var input = document.getElementById("find"), panel = h("div.find-panel", { hidden: true }), list = h("div", { id: "find-list", role: "listbox", "aria-label": "Results" });
    var shown = [], at = -1, turn = 0, timer = null, index = null;
    panel.appendChild(list);
    document.getElementById("finder").appendChild(panel);

    function results(q, remote) {
      index = index || everything();
      if (!q) {
        var quick = index.filter(function (i) { return ["Portfolio", "Calendar", "Compare stocks", "Price alerts", "Colors & appearance"].indexOf(i.title) >= 0; });
        return quick.concat(I.keep.get("recent").slice(0, 3).map(stock));
      }
      var scored = index.map(function (i) { return [score(i, q), i]; }).filter(function (x) { return x[0]; }).sort(function (a, b) { return b[0] - a[0]; });
      var groups = {}, have = {};
      GROUPS.forEach(function (g) { groups[g] = []; });
      scored.forEach(function (x) { var g = groups[x[1].group]; if (g.length < (x[1].group === "Yours" ? 5 : 4)) g.push(x[1]); });
      groups.Stocks = I.known(q).concat(remote || []).filter(function (s) { return have[s.symbol] ? false : (have[s.symbol] = true); }).slice(0, 6).map(stock);
      var exact = groups.Stocks.find(function (s) { return s.title.toLowerCase() === q; });
      var best = exact ? "Stocks" : scored.length && scored[0][0] >= 80 ? scored[0][1].group : groups.Stocks.length ? "Stocks" : null;
      return (best ? [best] : []).concat(GROUPS.filter(function (g) { return g !== best; })).reduce(function (all, g) { return all.concat(groups[g]); }, []).slice(0, 16);
    }
    function stock(s) {
      if (typeof s === "string") s = { symbol: s, name: "Recently opened" };
      return { group: "Stocks", title: s.symbol, detail: s.name || "", hint: s.type || "", run: function () { I.go(I.stockPath(s.symbol)); } };
    }
    function show(items) {
      shown = items; at = items.length && input.value.trim() ? 0 : -1;
      var group = null;
      I.fill(list, items.length ? items.map(function (item, n) {
        var head = item.group !== group ? h("p.find-group", { role: "presentation" }, group = item.group) : null;
        return [head, h("button.find-item", { type: "button", role: "option", id: "find-" + n, tabindex: "-1", "aria-selected": String(n === at), onpointerdown: function (e) { e.preventDefault(); }, onclick: function () { take(n); } },
          h("strong", item.title), h("span", item.detail), item.hint && h("small", item.hint))];
      }) : h("p.muted.find-none", "Nothing found. Try a company name, a ticker or a word like “yield”."));
      panel.hidden = false;
      input.setAttribute("aria-expanded", "true");
      if (at >= 0) input.setAttribute("aria-activedescendant", "find-0"); else input.removeAttribute("aria-activedescendant");
    }
    function close() { panel.hidden = true; index = null; at = -1; input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); }
    function move(by) {
      if (!shown.length) return;
      var old = document.getElementById("find-" + at);
      if (old) old.setAttribute("aria-selected", "false");
      at = at < 0 ? (by > 0 ? 0 : shown.length - 1) : (at + by + shown.length) % shown.length;
      var next = document.getElementById("find-" + at);
      next.setAttribute("aria-selected", "true");
      next.scrollIntoView({ block: "nearest" });
      input.setAttribute("aria-activedescendant", "find-" + at);
    }
    function take(n) {
      var item = shown[n];
      input.value = "";
      input.blur();
      close();
      if (item) item.run();
    }
    function look() {
      var q = input.value.trim().toLowerCase(), mine = ++turn;
      show(results(q));
      clearTimeout(timer);
      if (q.length < 2) return;
      timer = setTimeout(function () {
        I.recent("search?q=" + encodeURIComponent(q.slice(0, 40).replace(/[^\w .&'\-^=]/g, " ").trim() || "a"), 600).then(function (r) {
          if (mine !== turn || document.activeElement !== input) return;
          var kept = at;
          show(results(q, r.results));
          while (kept > 0 && at < kept) move(1);
        }).catch(function () { /* what we already found stays */ });
      }, 240);
    }
    input.addEventListener("focus", look);
    input.addEventListener("input", look);
    input.addEventListener("blur", function () { setTimeout(function () { if (document.activeElement !== input) close(); }, 150); });
    input.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown") { e.preventDefault(); move(1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); move(-1); }
      else if (e.key === "Escape") { input.value = ""; input.blur(); close(); e.stopPropagation(); }
      else if (e.key === "Enter") {
        e.preventDefault();
        if (at >= 0) take(at);
        else if (input.value.trim()) {
          var text = input.value;
          input.value = ""; input.blur(); close();
          I.resolve(text).then(function (s) { I.go(I.stockPath(s.symbol)); }).catch(function (x) { I.status(x.message); });
        }
      }
    });
  };
})();
