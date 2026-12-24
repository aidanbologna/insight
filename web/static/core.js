// What every page uses: making elements, writing numbers the way the Windows app does, asking the server,
// remembering your lists in this browser, and moving between pages without reloading.
(function () {
  "use strict";
  var C = window.INSIGHT;
  var I = window.Insight = { C: C, pages: {} };
  var SVG = "http://www.w3.org/2000/svg";

  // ------------------------------------------------------------------ making elements ----
  // I.h("p.note", {title: "x", onclick: fn}, "text", [more, nodes])
  function build(make, tag, attrs, children) {
    var bits = tag.split("."), node = make(bits[0] || "div");
    if (bits.length > 1) node.setAttribute("class", bits.slice(1).join(" "));
    if (attrs != null && (attrs.nodeType || typeof attrs !== "object" || Array.isArray(attrs))) {
      children.unshift(attrs);
      attrs = null;
    }
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k.slice(0, 2) === "on") node.addEventListener(k.slice(2), v);
      else if (k === "class") node.setAttribute("class", ((node.getAttribute("class") || "") + " " + v).trim());
      else if (k === "style") Object.keys(v).forEach(function (s) { node.style.setProperty(s, v[s]); });
      else if (k === "value") node.value = v;
      else node.setAttribute(k, v === true ? "" : v);
    });
    I.add(node, children);
    return node;
  }
  I.add = function (node, children) {
    (Array.isArray(children) ? children : [children]).forEach(function (c) {
      if (c == null || c === false || c === "") return;
      if (Array.isArray(c)) I.add(node, c);
      else node.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
    });
    return node;
  };
  I.h = function (tag, attrs) {
    return build(function (t) { return document.createElement(t); }, tag, attrs, [].slice.call(arguments, 2));
  };
  I.svg = function (tag, attrs) {
    return build(function (t) { return document.createElementNS(SVG, t); }, tag, attrs, [].slice.call(arguments, 2));
  };
  I.fill = function (node) {              // empty it, then put these in
    node.textContent = "";
    return I.add(node, [].slice.call(arguments, 1));
  };
  var h = I.h;

  I.icons = {
    camera: "M9 4l-1.500 2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-2.500L15 4H9zm3 4.500a4 4 0 1 1 0 8 4 4 0 0 1 0-8zm0 1.800a2.200 2.200 0 1 0 0 4.400 2.200 2.200 0 0 0 0-4.400z",
    close: "M6.400 5L5 6.400 10.600 12 5 17.600 6.400 19 12 13.400 17.600 19 19 17.600 13.400 12 19 6.400 17.600 5 12 10.600z",
    pencil: "M4 16.500V20h3.500L18 9.500 14.500 6 4 16.500zM20.700 6.800a1 1 0 0 0 0-1.400l-2.100-2.100a1 1 0 0 0-1.400 0L15.600 4.900 19.100 8.400l1.600-1.600z",
    link: "M14 4v2h2.600l-7.300 7.300 1.400 1.400L18 7.400V10h2V4h-6zM5 6v13h13v-6h-2v4H7V8h4V6H5z",
    bell: "M12 3a6 6 0 0 0-6 6v4l-2 3v1h16v-1l-2-3V9a6 6 0 0 0-6-6zm-2 15a2 2 0 0 0 4 0h-4z"
  };
  I.icon = function (name, size) {
    return I.svg("svg", { viewBox: "0 0 24 24", width: size || 16, height: size || 16, "aria-hidden": "true" },
                 I.svg("path", { d: I.icons[name], fill: "currentColor" }));
  };

  // --------------------------------------------- numbers, as the Windows app writes them ----
  function grouped(v, digits) {
    return v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }
  function none(v) { return v == null || v !== v; }
  I.price = function (v) { return none(v) ? "—" : grouped(v, Math.abs(v) < 1 ? 4 : 2); };
  I.sign = function (v) { return v < 0 ? "-" : "+"; };
  I.change = function (v) { return none(v) ? "—" : I.sign(v) + grouped(Math.abs(v), Math.abs(v) < 1 && Math.abs(v) > 0 && Math.abs(v) < 0.01 ? 4 : 2); };
  I.pct = function (v, digits) { return none(v) ? "—" : I.sign(v) + grouped(Math.abs(v), digits == null ? 2 : digits) + "%"; };
  I.big = function (v) {
    if (none(v)) return "—";
    var sizes = [[1e12, "T"], [1e9, "B"], [1e6, "M"], [1e3, "K"]];
    for (var i = 0; i < 4; i++) if (Math.abs(v) >= sizes[i][0]) return grouped(v / sizes[i][0], 2) + sizes[i][1];
    return grouped(v, 0);
  };
  I.money = function (v, signed, digits) {
    if (none(v)) return "—";
    var sign = v < 0 ? "-" : signed && v > 0 ? "+" : "";
    return sign + "$" + grouped(Math.abs(v), digits == null ? 2 : digits);
  };
  I.shares = function (v) { return v.toLocaleString("en-US", { maximumFractionDigits: 6 }); };
  I.trend = function (v) { return none(v) || Math.abs(v) < 1e-9 ? "flat" : v > 0 ? "up" : "down"; };

  // ------------------------------------------------------------------------ dates ----
  var EASTERN = "America/New_York";
  I.eastern = EASTERN;
  function writer(options, zone) {
    if (zone) options.timeZone = zone;
    var format = new Intl.DateTimeFormat("en-US", options);
    return function (d) { return format.format(d instanceof Date ? d : new Date(d)); };
  }
  I.clock = writer({ hour: "numeric", minute: "2-digit" });
  I.shortDay = writer({ month: "short", day: "numeric" });
  I.shortDate = writer({ month: "short", day: "numeric", year: "numeric" });
  I.writer = writer;
  I.when = function (iso) {                 // "6:29 PM", or "Dec 22, 6:29 PM" when it isn't today
    var d = new Date(iso);
    if (isNaN(d)) return "";
    return (d.toDateString() === new Date().toDateString() ? "" : I.shortDay(d) + ", ") + I.clock(d);
  };
  I.ago = function (iso) {
    if (!iso) return "";
    var s = Math.max(0, (Date.now() - new Date(iso)) / 1000);
    if (s < 3600) return (Math.floor(s / 60) || 1) + "m ago";
    if (s < 86400) return Math.floor(s / 3600) + "h ago";
    if (s < 7 * 86400) return Math.floor(s / 86400) + "d ago";
    return I.shortDay(iso);
  };
  I.day = function (text) {                 // "2026-12-23" as that day here, not the evening before
    var p = text.slice(0, 10).split("-");
    return new Date(+p[0], p[1] - 1, +p[2]);
  };
  I.today = function () {                   // today's date in New York, as "2026-12-23"
    var p = {};
    new Intl.DateTimeFormat("en-CA", { timeZone: EASTERN, year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
    return p.year + "-" + p.month + "-" + p.day;
  };
  var hourThere = writer({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, EASTERN);
  I.minutesNow = function () {              // minutes since midnight in New York
    var p = hourThere(new Date()).split(":");
    return p[0] * 60 + +p[1];
  };
  I.daysUntil = function (text) { return Math.round((I.day(text) - I.day(I.today())) / 86400000); };
  I.inDays = function (n) { return n <= 0 ? "today" : n === 1 ? "tomorrow" : "in " + n + " days"; };

  // ------------------------------------------------------------ what this browser keeps ----
  var memory = {}, LISTS = { watchlist: C.watchlist, portfolio: [], sales: [], alerts: [], recent: [] };
  var watchers = {};
  function load(name, fallback) {
    if (name in memory) return memory[name];
    try {
      var text = localStorage.getItem("insight-" + name);
      memory[name] = text == null ? fallback : JSON.parse(text);
    } catch (e) { memory[name] = fallback; }
    return memory[name];
  }
  I.keep = {
    get: function (name) {
      var found = load(name, LISTS[name]);
      return Array.isArray(found) ? found.slice() : (LISTS[name] || []).slice();
    },
    set: function (name, value) {
      memory[name] = value;
      try { localStorage.setItem("insight-" + name, JSON.stringify(value)); }
      catch (e) { I.status("This browser isn't letting the page save. Your lists last until you close it."); }
      (watchers[name] || []).slice().forEach(function (fn) { fn(value); });
    },
    watch: function (name, fn) {
      (watchers[name] = watchers[name] || []).push(fn);
      return function () { watchers[name] = watchers[name].filter(function (f) { return f !== fn; }); };
    },
    setting: function (name, fallback) {
      var all = load("settings", {}) || {};
      return name in all ? all[name] : fallback;
    },
    change: function (name, value) {
      var all = Object.assign({}, load("settings", {}) || {});
      all[name] = value;
      I.keep.set("settings", all);
    }
  };
  window.addEventListener("storage", function (e) {     // another tab changed something
    if (!e.key || e.key.indexOf("insight-") !== 0) return;
    var name = e.key.slice(8);
    delete memory[name];
    (watchers[name] || []).slice().forEach(function (fn) { fn(name in LISTS ? I.keep.get(name) : null); });
  });
  I.id = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); };

  I.watching = function (symbol) { return I.keep.get("watchlist").some(function (w) { return w.symbol === symbol; }); };
  I.watch = function (symbol, name) {
    if (!I.watching(symbol)) I.keep.set("watchlist", I.keep.get("watchlist").concat([{ symbol: symbol, name: name || "" }]));
  };
  I.unwatch = function (symbol) {
    I.keep.set("watchlist", I.keep.get("watchlist").filter(function (w) { return w.symbol !== symbol; }));
  };
  I.remember = function (symbol) {
    I.keep.set("recent", [symbol].concat(I.keep.get("recent").filter(function (s) { return s !== symbol; })).slice(0, 6));
  };

  // ------------------------------------------------------------------ asking the server ----
  // The free host puts the server to sleep when nobody visits, and waking takes up to a minute. While that
  // happens the page says so and asks again by itself.
  var saved = {}, waking = false;
  function pause(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function Problem(message, code, retry) {
    var e = new Error(message);
    e.code = code; e.retry = retry; e.shown = true;
    return e;
  }
  function wakeNotice(on) {
    if (on === waking) return;
    waking = on;
    if (on) I.banner("Waking the data server. It rests when nobody is using it, and is usually up within a minute.", null, null, true);
    else I.banner(null);
  }

  I.api = function (path, options) {
    options = options || {};
    var signal = options.signal, started = Date.now();
    function attempt(turn) {
      return fetch("/api/" + path, { headers: { Accept: "application/json" }, signal: signal }).then(function (r) {
        var kind = r.headers.get("content-type") || "";
        if (kind.indexOf("json") < 0) throw Problem("asleep", "asleep");
        return r.json().then(function (body) {
          wakeNotice(false);
          if (r.ok) { I.market(body.market); return body; }
          var error = body.error || {};
          throw Problem(error.message || "The server couldn't answer that.", error.code, error.retry_after);
        });
      }).catch(function (e) {
        if (e.name === "AbortError") throw e;
        if (e.shown && e.code !== "asleep") throw e;
        if (Date.now() - started > 100000 || navigator.onLine === false) {
          wakeNotice(false);
          throw Problem(navigator.onLine === false ? "You're offline. The numbers come back when your connection does."
            : "Couldn't reach the server. Trying again shortly.", "unreachable", 20);
        }
        if (turn > 0 || Date.now() - started > 3000) wakeNotice(true);
        return pause(Math.min(1500 + turn * 700, 5000)).then(function () { return attempt(turn + 1); });
      });
    }
    return attempt(0);
  };
  // The same, but an answer from the last `seconds` is reused (going back to a page is instant).
  I.recent = function (path, seconds, options) {
    var hit = saved[path];
    if (hit && Date.now() - hit.at < seconds * 1000) return Promise.resolve(hit.body);
    return I.api(path, options).then(function (body) {
      saved[path] = { at: Date.now(), body: body };
      return body;
    });
  };
  I.held = function (path) { return saved[path] && saved[path].body; };       // whatever we have, however old
  I.forget = function () { saved = {}; };

  // ----------------------------------------------------- the strip under the header, the footer ----
  I.banner = function (text, action, onAction, plain) {
    var bar = document.getElementById("banner");
    clearTimeout(I.banner.timer);
    if (!text) { bar.hidden = true; bar.textContent = ""; return; }
    I.fill(bar, h("div.wrap.banner-row", h("span", text),
      action && h("button.text-button.strong", { type: "button", onclick: function () { I.banner(null); onAction(); } }, action),
      !plain && h("button.icon-button", { type: "button", "aria-label": "Close", onclick: function () { I.banner(null); } }, I.icon("close"))));
    bar.hidden = false;
    if (!plain) I.banner.timer = setTimeout(function () { I.banner(null); }, 30000);
  };
  I.status = function (text) {
    var line = document.getElementById("footer-status");
    line.textContent = text || "";
    clearTimeout(I.status.timer);
    if (text) I.status.timer = setTimeout(function () { line.textContent = ""; }, 8000);
  };
  // Whether the market is open. Every answer says so; anything marked data-market shows it.
  var latest = null;
  I.market = function (market) {
    latest = market || latest;
    if (!latest) return;
    I.market.open = latest.open;
    var text = latest.text, left = latest.closes ? Math.floor((new Date(latest.closes) - Date.now()) / 60000) : -1;
    if (left >= 0) text = text.replace(/\d+h \d+m$/, Math.floor(left / 60) + "h " + ("0" + left % 60).slice(-2) + "m");
    [].forEach.call(document.querySelectorAll("[data-market]"), function (node) {
      if (node.dataset.market === "dot") node.classList.toggle("is-open", latest.open);
      else if (node.textContent !== text) node.textContent = text;
    });
  };

  // ------------------------------------------------------------------------ small parts ----
  I.pageHead = function (title, subtitle, side) {
    return h("div.page-head", h("div", h("h1.page-title", title), h("p.page-subtitle", subtitle)), side && h("div.page-side", side));
  };
  I.chips = function (options, chosen, onPick, label) {
    var row = h("div.chips", { role: "group", "aria-label": label || "Choose" });
    options.forEach(function (o) {
      var text = Array.isArray(o) ? o[0] : o, value = Array.isArray(o) ? o[1] : o;
      row.appendChild(h("button.chip", { type: "button", "aria-pressed": String(value === chosen), "data-value": value, onclick: function () {
        row.pick(value);
        onPick(value);
      } }, text));
    });
    row.pick = function (value) {
      [].forEach.call(row.children, function (b) { b.setAttribute("aria-pressed", String(b.dataset.value === String(value))); });
    };
    return row;
  };
  I.toggles = function (options, on, onChange, label) {
    var row = h("div.chips", { role: "group", "aria-label": label });
    options.forEach(function (text) {
      row.appendChild(h("button.chip", { type: "button", "aria-pressed": String(on.indexOf(text) >= 0), onclick: function (e) {
        var b = e.currentTarget, next = b.getAttribute("aria-pressed") !== "true";
        b.setAttribute("aria-pressed", String(next));
        onChange([].filter.call(row.children, function (x) { return x.getAttribute("aria-pressed") === "true"; })
          .map(function (x) { return x.textContent; }));
      } }, text));
    });
    return row;
  };
  I.pill = function (pct) { return h("span.pct." + I.trend(pct), I.pct(pct)); };
  I.camera = function (onclick, what) {
    return h("button.round-button.camera", { type: "button", "aria-label": "Save a picture of " + (what || "this chart"),
                                             "data-tip": "Save a picture of " + (what || "this chart"), onclick: onclick }, I.icon("camera", 17));
  };
  I.waiting = function (rows, tall) {       // grey bars while something loads
    var box = h("div.waiting", { "aria-hidden": "true" });
    for (var i = 0; i < (rows || 3); i++) box.appendChild(h("span", { style: { width: [100, 86, 62, 94, 74][i % 5] + "%", height: (tall || 12) + "px" } }));
    return box;
  };
  I.trouble = function (error, again) {
    return h("div.trouble", { role: "alert" }, h("p", error && error.shown ? error.message : "Something went wrong while showing this."),
             again && h("button.button.button-ghost.small", { type: "button", onclick: again }, "Try again"));
  };
  I.outside = function (href, text, className) {
    return h("a" + (className ? "." + className : ""), { href: href, target: "_blank", rel: "noopener" }, text);
  };

  // Suggestions under a box for typing a stock: known names at once, then matches from the server.
  I.suggest = function (input, onPick) {
    var list = h("ul.suggestions", { role: "listbox", hidden: true }), at = -1, items = [], job = 0, timer = null;
    var holder = h("div.suggest-holder");
    input.parentNode.insertBefore(holder, input);
    holder.appendChild(input);
    holder.appendChild(list);
    list.id = "s" + I.id();
    [["role", "combobox"], ["aria-expanded", "false"], ["aria-controls", list.id], ["aria-autocomplete", "list"], ["autocomplete", "off"],
     ["autocapitalize", "characters"], ["spellcheck", "false"]].forEach(function (a) { input.setAttribute(a[0], a[1]); });
    function close() { list.hidden = true; at = -1; input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); }
    function mark(i) {
      at = i;
      [].forEach.call(list.children, function (li, n) { li.setAttribute("aria-selected", String(n === i)); });
      if (i >= 0) input.setAttribute("aria-activedescendant", list.children[i].id);
    }
    function show(found) {
      items = found.slice(0, 7);
      I.fill(list, items.map(function (s, n) {
        return h("li", { role: "option", id: list.id + n, "aria-selected": "false", onpointerdown: function (e) { e.preventDefault(); take(n); } },
          h("strong", s.symbol), h("span", s.name || ""), h("small", s.type || ""));
      }));
      list.hidden = !items.length;
      input.setAttribute("aria-expanded", String(!!items.length));
      at = -1;
    }
    function take(n) {
      var s = items[n];
      close();
      if (s) onPick(s.symbol, s.name);
    }
    function look() {
      var q = input.value.trim(), turn = ++job;
      if (!q) return close();
      var local = I.known(q);
      show(local);
      clearTimeout(timer);
      if (q.length < 2 && !/^[a-z^]$/i.test(q)) return;
      timer = setTimeout(function () {
        I.recent("search?q=" + encodeURIComponent(q.slice(0, 40)), 600).then(function (r) {
          if (turn !== job || document.activeElement !== input) return;
          var have = {};
          show(local.concat(r.results).filter(function (s) { return have[s.symbol] ? false : (have[s.symbol] = true); }));
        }).catch(function () { /* the names we know are still there */ });
      }, 220);
    }
    input.addEventListener("input", look);
    input.addEventListener("blur", function () { setTimeout(close, 120); });
    input.addEventListener("keydown", function (e) {
      if (list.hidden) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        var n = items.length;
        mark(at < 0 ? (e.key === "ArrowDown" ? 0 : n - 1) : (at + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
      } else if (e.key === "Enter" && at >= 0) { e.preventDefault(); e.stopPropagation(); take(at); }
      else if (e.key === "Escape") { e.stopPropagation(); close(); }
    });
    return { close: close };
  };
  I.known = function (query) {              // stocks this page knows by heart: the big ones and your own
    var q = query.toLowerCase(), names = {};
    C.companies.forEach(function (c) { names[c[0]] = c[1]; });
    [["SPY", "S&P 500 fund (SPDR)"], ["VOO", "S&P 500 fund (Vanguard)"], ["QQQ", "Nasdaq 100 fund"], ["BTC-USD", "Bitcoin"], ["ETH-USD", "Ethereum"]]
      .concat(C.indexes.map(function (x) { return [x[1], x[0]]; }))
      .forEach(function (c) { names[c[0]] = c[1]; });
    I.keep.get("watchlist").concat(I.keep.get("portfolio")).forEach(function (w) { names[w.symbol] = w.name || names[w.symbol] || ""; });
    return Object.keys(names).filter(function (s) {
      return s.toLowerCase().indexOf(q) === 0 || names[s].toLowerCase().split(/[\s.,&]+/).some(function (w) { return w.indexOf(q) === 0; });
    }).sort(function (a, b) { return (b.toLowerCase() === q) - (a.toLowerCase() === q) || (a < b ? -1 : 1); })
      .slice(0, 5).map(function (s) { return { symbol: s, name: names[s], type: "" }; });
  };
  // What someone typed ("tesla", "aapl") as a symbol. Looks a name up; keeps a ticker as it is.
  I.resolve = function (text) {
    var q = text.trim(), upper = q.toUpperCase();
    if (!q) return Promise.reject(Problem("Type a company name or a ticker first.", "empty"));
    var ticker = /^[\^A-Z0-9.\-=]{1,12}$/.test(upper), name = / /.test(q) || !ticker || (/^[a-z]+$/i.test(q) && q.length > 5);
    function search() {
      return I.recent("search?q=" + encodeURIComponent(q.slice(0, 40)), 600).then(function (r) {
        if (!r.results.length) throw Problem("Couldn't find a match for “" + q + "”.", "not_found");
        return r.results[0];
      });
    }
    if (name) return search();
    return I.recent("quotes?symbols=" + encodeURIComponent(upper), 60).then(function (r) {
      return r.quotes[upper] ? { symbol: upper, name: r.quotes[upper].name || "" } : search();
    });
  };

  // ------------------------------------------------------------------------ tooltips ----
  var tip = null, tipFor = null;
  function showTip(node) {
    var text = node.getAttribute("data-tip");
    if (!text) return;
    if (!tip) { tip = h("div.tip", { role: "tooltip", id: "tip" }); document.body.appendChild(tip); }
    tipFor = node;
    I.fill(tip, text.split("\n").map(function (line, i) { return i ? h("span", line) : h("strong", line); }));
    if (text.indexOf("\n") < 0) tip.firstChild.className = "only";
    tip.hidden = false;
    node.setAttribute("aria-describedby", "tip");
    var box = node.getBoundingClientRect(), w = tip.offsetWidth, hh = tip.offsetHeight;
    var left = Math.min(Math.max(8, box.left + box.width / 2 - w / 2), innerWidth - w - 8);
    var top = box.top - hh - 8 < 8 ? box.bottom + 8 : box.top - hh - 8;
    tip.style.left = left + "px";
    tip.style.top = top + "px";
  }
  function hideTip() {
    if (!tipFor) return;
    tipFor.removeAttribute("aria-describedby");
    tipFor = null;
    tip.hidden = true;
  }
  document.addEventListener("pointerover", function (e) {
    var node = e.target.closest && e.target.closest("[data-tip]");
    if (node === tipFor) return;
    hideTip();
    if (node && e.pointerType !== "touch") showTip(node);
  });
  document.addEventListener("focusin", function (e) {
    if (e.target.hasAttribute && e.target.hasAttribute("data-tip") && e.target.matches(":focus-visible")) showTip(e.target);
  });
  document.addEventListener("focusout", hideTip);
  document.addEventListener("click", function (e) {       // on a touch screen, a tap on a value shows its note
    var node = e.target.closest && e.target.closest("[data-tip-tap]");
    if (node && tipFor !== node) { hideTip(); showTip(node); } else hideTip();
  });
  window.addEventListener("scroll", hideTip, { passive: true });

  // -------------------------------------------------------------- moving between pages ----
  // A page is {title, open(root, parts, page)}; open() draws it and may return {close, refresh, back, step, picture}.
  var current = null;
  function route(path) {
    var bits = decodeURIComponent(path).replace(/^\/+|\/+$/g, "").split("/");
    var names = { "": "home", bonds: "bonds", markets: "markets", news: "news", watchlist: "watchlist", portfolio: "portfolio",
                  calendar: "calendar", compare: "compare" };
    var name = names[bits[0]];
    if (!name || bits.length > 2 || (bits.length === 2 && name !== "markets" && name !== "news")) return { name: "missing" };
    if (name === "markets" && bits[1]) return { name: "stock", nav: "markets", arg: bits[1].toUpperCase() };
    if (name === "news" && bits[1]) return { name: "outlet", nav: "news", arg: bits[1] };
    return { name: name, nav: name === "compare" ? "markets" : name };
  }

  I.title = function (text) { document.title = text + " | " + C.app; };
  I.open = function (keepScroll) {
    var to = route(location.pathname), page = I.pages[to.name], root = document.getElementById("page");
    if (current) {
      clearTimeout(current.timer);
      current.stop.abort();
      if (current.handle && current.handle.close) current.handle.close();
    }
    hideTip();
    I.status("");
    var here = current = { name: to.name, stop: new AbortController(), timer: null, due: 0, handle: null };
    root.textContent = "";
    root.dataset.page = to.name;
    [].forEach.call(document.querySelectorAll("#nav .nav-link"), function (a) {
      var on = a.dataset.page === to.nav;
      a.classList.toggle("is-current", on);
      if (on) {
        a.setAttribute("aria-current", "page");
        var strip = a.parentNode;         // on a phone the pages are a sideways strip: bring this one into view
        if (strip.scrollWidth > strip.clientWidth) strip.scrollLeft = a.offsetLeft - strip.clientWidth / 2 + a.offsetWidth / 2;
      } else a.removeAttribute("aria-current");
    });
    if (!keepScroll) window.scrollTo(0, 0);
    var ctx = {
      signal: here.stop.signal,
      live: function () { return current === here; },
      // come back in so many seconds, at the pace chosen in Settings, and only while someone is looking
      again: function (seconds, fn) {
        clearTimeout(here.timer);
        here.fn = fn;
        here.due = Date.now() + seconds * 1000;
        here.timer = setTimeout(function () { if (!document.hidden && current === here) fn(); }, seconds * 1000);
      }
    };
    var known = C.pages.find(function (p) { return p.id === to.name; });       // the seven pages have one title everywhere
    if (known) document.title = known.title; else I.title(page.title);
    try { here.handle = page.open(root, to.arg, ctx) || {}; }
    catch (e) { console.error(e); I.fill(root, I.trouble(e, function () { I.open(); })); }
  };
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden && current && current.fn && Date.now() >= current.due) current.fn();
  });
  I.go = function (path) {
    if (path !== location.pathname + location.search) history.pushState({}, "", path);
    I.open();
    document.getElementById("page").focus({ preventScroll: true });
  };
  I.now = function () { return current; };
  I.stockPath = function (symbol) { return "/markets/" + encodeURIComponent(symbol).replace(/%5E/g, "^").replace(/%3D/g, "="); };
  // Seconds until prices are fetched again: what the server suggests, but never faster than the chosen pace.
  I.pace = function (suggested) {
    var minutes = C.paces[I.keep.setting("refresh", C.defaultPace)] || 5;
    return Math.max(suggested || 60, minutes * 60) * (0.9 + Math.random() * 0.2);
  };
  window.addEventListener("popstate", function () { I.open(true); });
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a[href]");
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target === "_blank" ||
        a.origin !== location.origin || a.hasAttribute("download") || a.getAttribute("href").charAt(0) === "#" || a.pathname === "/status") return;
    e.preventDefault();
    I.go(a.pathname + a.search + a.hash);
  });
})();
