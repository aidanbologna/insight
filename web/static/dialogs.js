// The windows that open over a page: welcome, settings, colours, shortcuts, ideas, explanations, price
// alerts, selling shares and importing a broker's file.
(function () {
  "use strict";
  var I = window.Insight, C = I.C, h = I.h, T = window.InsightTheme;
  var D = I.dialogs = {};

  // One window at a time, closed with Esc, the cross or a click outside it.
  function open(title, body, buttons, wide) {
    var before = document.activeElement;
    [].forEach.call(document.querySelectorAll("dialog"), function (d) { d.close(); });
    var id = "d" + I.id();
    var name = h("h2", { id: id, tabindex: "-1" }, title);
    var box = h("dialog.sheet" + (wide ? ".wide" : ""), { "aria-labelledby": id },
      h("div.sheet-head", name,
        h("button.icon-button", { type: "button", "aria-label": "Close", onclick: function () { box.close(); } }, I.icon("close", 20))),
      h("div.sheet-body", body), buttons && h("div.sheet-foot", buttons));
    box.addEventListener("close", function () { box.remove(); if (before && before.focus && document.contains(before)) before.focus({ preventScroll: true }); });
    box.addEventListener("pointerdown", function (e) { if (e.target === box) box.close(); });
    document.body.appendChild(box);
    box.showModal();
    name.focus();                         // so a screen reader starts with what the window is
    return box;
  }
  function heading(text) { return h("h3.eyebrow.accent", text); }
  function button(text, onclick, ghost) { return h("button.button" + (ghost ? ".button-ghost" : ""), { type: "button", onclick: onclick }, text); }
  function number(input) {
    var v = parseFloat(String(input.value).replace(/[$,%\s]/g, ""));
    return isFinite(v) ? v : null;
  }
  function field(label, attrs, after) {
    var input = h("input.field", Object.assign({ id: "f" + I.id(), type: "text", autocomplete: "off" }, attrs));
    return { input: input, row: h("div.form-row", h("label", { "for": input.id }, label), h("div.form-value", input, after)) };
  }

  // --- first visit ---------------------------------------------------------------------------------------
  var INSIDE = [["home", "Today's brief and a snapshot of the market"], ["markets", "Charts, key numbers and earnings for any stock"],
                ["news", "24 outlets, labelled by political lean and paywall"], ["watchlist", "Stocks to keep an eye on, with price alerts"],
                ["portfolio", "Track real or practice holdings and how they're doing"], ["calendar", "Earnings dates, Fed meetings and economic reports"],
                ["bonds", "Treasury yields and what the yield curve is saying"]];
  D.welcome = function () {
    I.keep.change("welcomed", document.body.dataset.version);
    var box = open("Welcome to Insight by Milton", [
      h("p.muted", "Follow the markets, read the news behind the moves and keep track of a portfolio. Choose anything below to go straight there."),
      heading("What's inside"),
      h("div.inside", INSIDE.map(function (x) {
        var page = C.pages.find(function (p) { return p.id === x[0]; });
        return h("a.inside-card", { href: page.path, onclick: function () { box.close(); } }, h("strong", page.name), h("span", x[1]));
      }), h("button.inside-card", { type: "button", onclick: function () { box.close(); document.getElementById("find").focus(); } },
            h("strong", "Search · Ctrl K"), h("span", "Any stock, page or term, like “P/E” or “yield curve”"))),
      heading("Good to know"),
      h("ul.plain",
        h("li", h("strong", "Nothing here is real money. "), "The app never buys or sells anything, and nothing in it is financial advice."),
        h("li", h("strong", "Prices can run a little behind. "), "They come from Yahoo Finance and may be delayed by up to 15 minutes."),
        h("li", h("strong", "Your lists stay on this device. "), "There is no account. Your watchlist and portfolio are saved in this browser, and Settings can move them to another one."))
    ], [button("Get started", function () { box.close(); }), h("button.text-button", { type: "button", onclick: D.colors }, "Change the colors")], true);
  };

  // --- settings ----------------------------------------------------------------------------------------------
  D.settings = function () {
    var file = h("input", { type: "file", accept: "application/json,.json", "class": "hidden", "aria-label": "Choose a backup file" });
    var note = h("p.small.muted", { role: "status" }, "Everything you save stays in this browser. To use it on another device, download a backup here and load it there.");
    file.addEventListener("change", function () {
      if (!file.files[0]) return;
      file.files[0].text().then(function (text) {
        var data = JSON.parse(text);
        if (data.app !== C.app) throw new Error("not ours");
        ["watchlist", "portfolio", "sales", "alerts", "recent"].forEach(function (n) { if (Array.isArray(data[n])) I.keep.set(n, data[n]); });
        if (data.look) T.set(data.look);
        note.textContent = "Loaded. Your lists and colors are in place.";
        I.open(true);
      }).catch(function () { note.textContent = "That file isn't a backup from Insight by Milton."; });
      file.value = "";
    });
    open("Settings", [
      heading("Price refresh"),
      I.chips([["Live · 1 min", "live"], ["Balanced · 5 min", "balanced"], ["Light · 15 min", "light"]], I.keep.setting("refresh", C.defaultPace),
              function (v) { I.keep.change("refresh", v); I.status("Prices now refresh every " + (C.paces[v] === 1 ? "minute" : C.paces[v] + " minutes")); }, "How often prices refresh"),
      h("p.small.muted", "How often the page you're looking at fetches new prices by itself. While the stock market is closed they are checked every " +
        C.closedMinutes + " minutes at most. Press R to refresh right away."),
      heading("Your lists"),
      h("div.button-row", button("Download a backup", function () {
        var data = { app: C.app, saved: new Date().toISOString(), look: T.get() };
        ["watchlist", "portfolio", "sales", "alerts", "recent"].forEach(function (n) { data[n] = I.keep.get(n); });
        I.download("Insight by Milton backup " + I.today() + ".json", new Blob([JSON.stringify(data, null, 1)], { type: "application/json" }));
      }, true), button("Load a backup", function () { file.click(); }, true), file),
      note,
      heading("More"),
      h("div.button-row", h("button.text-button", { type: "button", onclick: D.colors }, "Colors & appearance"),
        h("button.text-button", { type: "button", onclick: D.welcome }, "Welcome screen"),
        h("button.text-button", { type: "button", onclick: D.shortcuts }, "Keyboard shortcuts"),
        h("a", { href: "/status" }, "Server status"))
    ]);
  };

  // --- colours -------------------------------------------------------------------------------------------------
  var OWN = [["ACCENT", "Accent"], ["BG", "Background"], ["SURFACE", "Cards"], ["INK", "Text"], ["UP", "Gains"], ["DOWN", "Losses"]];
  D.colors = function () {
    var look = T.get(), first = T.get(), themes = h("div.themes", { role: "group", "aria-label": "Color theme" }), own = h("div.own-colors");
    look.preset = look.preset || "Milton";
    look.custom = look.custom || {};
    function mode() { return T.modeOf(look); }
    function draw() {
      T.set(look);
      I.fill(themes, Object.keys(C.colors.presets).map(function (name) {
        var p = T.palette(mode(), { preset: name });
        return h("button.theme-card", { type: "button", "aria-pressed": String(look.preset === name), style: { background: p.BG, color: p.INK, "border-color": p.BORDER },
          onclick: function () { look.preset = name; draw(); } },
          h("span", name), h("i", { style: { background: p.ACCENT } }), h("i", { style: { background: p.UP } }), h("i", { style: { background: p.DOWN } }));
      }));
      var mine = look.custom[mode()] || {}, shown = T.palette(mode(), look);
      I.fill(own, OWN.map(function (c) {
        var id = "c" + c[0];
        return h("div.own-color", h("input", { type: "color", id: id, value: shown[c[0]].toLowerCase(), onchange: function (e) {
          look.custom[mode()] = Object.assign({}, mine);
          look.custom[mode()][c[0]] = e.target.value.toUpperCase();
          draw();
        } }), h("label", { "for": id }, c[1]), mine[c[0]] && h("button.text-button", { type: "button", "aria-label": "Reset " + c[1], onclick: function () {
          delete look.custom[mode()][c[0]];
          draw();
        } }, "Reset"));
      }));
    }
    var box = open("Colors & appearance", [
      heading("Mode"),
      I.chips([["Light", "light"], ["Dark", "dark"], ["Match this device", ""]], look.mode || "", function (v) { look.mode = v || null; draw(); }, "Light or dark"),
      heading("Color theme"), themes,
      heading("Gains and losses"),
      I.chips([["Green / red", "classic"], ["Blue / orange (color-blind friendly)", "colorblind"]], look.updown === "colorblind" ? "colorblind" : "classic",
              function (v) { look.updown = v; draw(); }, "Colors for gains and losses"),
      heading("Your own colors"), own
    ], [button("Done", function () { box.close(); }), h("button.text-button", { type: "button", onclick: function () { T.set(first); box.close(); } }, "Undo my changes"),
        h("button.text-button", { type: "button", onclick: function () { T.set({ mode: null }); D.colors(); } }, "Original look")], true);
    draw();
  };

  // --- shortcuts, ideas, explanations -----------------------------------------------------------------------------
  D.shortcuts = function () {
    var keys = [["1 to 7", "Home, Markets, News, Watchlist, Portfolio, Calendar, Bond Market"], ["Ctrl K  or  /", "Search stocks and everything in the app"],
                ["Esc", "Go back: from a stock to the market, from an outlet to all news"], ["← and →", "Change a chart's range, from 1D to MAX"],
                ["S", "Save a picture of the page's main chart"], ["R", "Refresh this page"], ["D", "Switch between light and dark"], ["?", "Show this list"]];
    open("Keyboard shortcuts", h("dl.keys", keys.map(function (k) { return [h("dt", h("kbd", k[0])), h("dd", k[1])]; })));
  };

  D.ideaForm = function (done) {
    var kind = "Idea", id = "m" + I.id(), text = h("textarea.field", { id: id, rows: 4, maxlength: 1500, placeholder: "What should the app do, or what isn't working?" });
    var who = h("input.field", { type: "text", placeholder: "Your name (optional)", "aria-label": "Your name (optional)", autocomplete: "name", maxlength: 60 });
    var note = h("p.small.muted", { role: "status" }, "Opens your email with the message ready to send.");
    return h("form.idea", { onsubmit: function (e) {
      e.preventDefault();
      if (!text.value.trim()) { note.textContent = "Write your idea first, then press Send."; note.className = "small down"; text.focus(); return; }
      location.href = "mailto:" + C.links.email + "?subject=" + encodeURIComponent("Insight by Milton: " + kind) + "&body=" +
        encodeURIComponent(text.value.trim() + "\n\n" + (who.value.trim() || "Someone using Insight by Milton") + "\nSent from the web version");
      note.className = "small up";
      note.textContent = "Your email is opening with the message in it. Press Send there.";
      if (done) done();
    } }, I.chips(["Idea", "Bug report", "Other"], "Idea", function (v) { kind = v; }, "Kind of message"),
      h("label.hidden", { "for": id }, "Your message"), text, h("div.idea-foot", who, h("button.button", { type: "submit" }, "Send")), note);
  };
  D.feedback = function () { open("Send an idea", [h("p.muted", "Suggest a feature or report something that isn't working. It goes straight to The Milton Review."), D.ideaForm()]); };

  D.info = function (item) {
    var page = C.pages.find(function (p) { return p.name === item.page; });
    var box = open(item.term, h("p.lead", item.text), page && [button("Open " + page.name, function () { box.close(); I.go(page.path); })]);
  };

  var WORDS = { good: "Good", fair: "Fair", weak: "Weak" };
  D.criteria = function () {
    open("How fundamentals are judged", [
      h("p.muted", "Each value is compared with a general rule of thumb. What counts as good differs between industries, so use the colors as a starting point, not a verdict."),
      C.fundamentals.map(function (g) {
        return [heading(g.name), h("dl.criteria", g.metrics.map(function (m) {
          return h("div", h("dt", m.name), h("dd", h("p", m.about), h("p.rules", m.rules.map(function (r) {
            return h("span.rate." + r.rating, h("b", WORDS[r.rating]), " " + r.text);
          }))));
        }))];
      })], null, true);
  };

  // --- price alerts ------------------------------------------------------------------------------------------------
  I.describeAlert = function (a) {
    return a.kind === "above" ? "Rises above " + I.price(a.value) : a.kind === "below" ? "Falls below " + I.price(a.value) : "Moves " + a.value + "% in a day";
  };
  D.alert = function (symbol, name, price) {
    var kind = "above", value = field("Price", { inputmode: "decimal" }), unit = h("span.muted", "US$");
    value.row.querySelector(".form-value").appendChild(unit);
    var note = h("p.small.muted", { role: "status" }, "You'll see it here while this page is open, even in another tab. Turn on notifications and it can also pop up on your screen.");
    function start() {
      value.input.value = kind === "move" ? "3" : price ? (price * (kind === "above" ? 1.05 : 0.95)).toFixed(price < 1 ? 4 : 2) : "";
      unit.textContent = kind === "move" ? "% up or down" : "US$";
      value.row.querySelector("label").textContent = kind === "move" ? "Change" : "Price";
    }
    function save() {
      var v = number(value.input);
      if (!v || v <= 0) { note.className = "small down"; note.textContent = "Enter a number greater than zero."; value.input.focus(); return; }
      I.keep.set("alerts", I.keep.get("alerts").concat([{ id: I.id(), symbol: symbol, name: name, kind: kind, value: v, triggered: null }]));
      if ("Notification" in window && Notification.permission === "default") Notification.requestPermission();
      box.close();
      I.status("Alert saved for " + symbol);
    }
    var active = I.keep.get("alerts").filter(function (a) { return a.symbol === symbol && !a.triggered; });
    var box = open("Price alert for " + symbol, h("form", { onsubmit: function (e) { e.preventDefault(); save(); } },
      I.chips([["Rises above", "above"], ["Falls below", "below"], ["Moves in a day", "move"]], kind, function (v) { kind = v; start(); }, "When to tell you"), value.row, note,
      active.length ? h("p.small", "Already watching: " + active.map(I.describeAlert).join("; ") + ".") : null, h("button.hidden", { type: "submit", tabindex: "-1" }, "Save")),
      [button("Save alert", save), button("Cancel", function () { box.close(); }, true)]);
    start();
    value.input.focus();
    value.input.select();
  };

  // --- selling shares ----------------------------------------------------------------------------------------------------
  D.sell = function (holding, price) {
    var all = h("button.text-button", { type: "button", onclick: function () { count.input.value = holding.shares; preview(); } }, "Sell all");
    var count = field("Shares to sell", { inputmode: "decimal", placeholder: "up to " + I.shares(holding.shares), oninput: preview }, all);
    var each = field("Sale price per share", { inputmode: "decimal", placeholder: "e.g. 340.00", oninput: preview, value: price ? price.toFixed(2) : "" });
    var day = field("Date of sale", { type: "date", value: I.today(), max: I.today() });
    var result = h("p.result", { role: "status" }), note = h("p.small.muted", "The rest of the holding keeps its average cost. You can undo a sale under Sales History.");
    function preview() {
      var n = number(count.input), p = number(each.input);
      result.className = "result";
      if (!n || !p) { result.textContent = ""; return; }
      var text = "Proceeds " + I.money(n * p);
      if (holding.cost) {
        var gain = (p - holding.cost) * n;
        text += " · realized gain " + I.money(gain, true) + " (" + I.pct((p / holding.cost - 1) * 100) + ")";
        result.classList.add(I.trend(gain));
      } else text += " · gain unknown, because there is no average cost";
      result.textContent = text;
    }
    function wrong(text, where) { note.className = "small down"; note.textContent = text; where.focus(); }
    function save() {
      var n = number(count.input), p = number(each.input);
      if (!n || n <= 0 || n > holding.shares + 1e-9) return wrong("Enter how many shares you sold, up to " + I.shares(holding.shares) + ".", count.input);
      if (!p || p <= 0) return wrong("Enter the price you sold at.", each.input);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day.input.value)) return wrong("Enter the date of the sale.", day.input);
      I.keep.set("sales", I.keep.get("sales").concat([{ id: I.id(), symbol: holding.symbol, name: holding.name || "", shares: n, price: p, cost: holding.cost == null ? null : holding.cost,
                                                       date: day.input.value, gain: holding.cost == null ? null : (p - holding.cost) * n }]));
      var left = holding.shares - n;
      I.keep.set("portfolio", I.keep.get("portfolio").filter(function (x) { return x.symbol !== holding.symbol || left > 1e-9; }).map(function (x) {
        return x.symbol === holding.symbol ? Object.assign({}, x, { shares: Math.round(left * 1e8) / 1e8 }) : x;
      }));
      box.close();
      I.status("Recorded the sale of " + I.shares(n) + " " + holding.symbol + " at " + I.money(p));
    }
    var box = open("Sell " + holding.symbol, h("form", { onsubmit: function (e) { e.preventDefault(); save(); } },
      h("p.muted", "You own " + I.shares(holding.shares) + " shares" + (holding.cost ? " at an average cost of " + I.money(holding.cost) : "") + "."),
      count.row, each.row, day.row, result, note, h("button.hidden", { type: "submit", tabindex: "-1" }, "Save")),
      [button("Record sale", save), button("Cancel", function () { box.close(); }, true)]);
    count.input.focus();
  };

  // --- importing a broker's file --------------------------------------------------------------------------------------------
  D.importFile = function (found, name) {
    var replace = I.keep.get("portfolio").length ? "add" : "replace";
    var skipped = found.skipped.length ? h("details", h("summary", found.skipped.length + (found.skipped.length === 1 ? " row was" : " rows were") + " left out"),
      h("ul.plain.small", found.skipped.slice(0, 12).map(function (s) { return h("li", "Row " + s[0] + (s[1] ? " (" + s[1] + ")" : "") + ": " + s[2]); }))) : null;
    var box = open("Import from " + name, [
      h("p", found.holdings.length + (found.holdings.length === 1 ? " holding" : " holdings") + " found. Columns used: " + found.columns.join(", ") + "."),
      h("div.table-scroll", h("table.data", h("thead", h("tr", h("th", "Symbol"), h("th", "Name"), h("th.number", "Shares"), h("th.number", "Average cost"))),
        h("tbody", found.holdings.slice(0, 60).map(function (x) {
          return h("tr", h("td", h("strong", x.symbol)), h("td.muted", x.name), h("td.number", I.shares(x.shares)), h("td.number", x.cost == null ? "not given" : I.money(x.cost)));
        })))), skipped,
      I.keep.get("portfolio").length ? [heading("What to do with your current holdings"),
        I.chips([["Keep them and update matches", "add"], ["Replace them", "replace"]], replace, function (v) { replace = v; }, "Current holdings")] : null
    ], [button("Import " + found.holdings.length, function () {
      var fresh = found.holdings.map(function (x) { return { symbol: x.symbol, name: x.name, shares: x.shares, cost: x.cost }; }), have = {};
      fresh.forEach(function (x) { have[x.symbol] = true; });
      I.keep.set("portfolio", (replace === "replace" ? [] : I.keep.get("portfolio").filter(function (x) { return !have[x.symbol]; })).concat(fresh));
      box.close();
      I.status("Imported " + fresh.length + (fresh.length === 1 ? " holding" : " holdings"));
    }), button("Cancel", function () { box.close(); }, true)], true);
  };

  D.message = function (title, text) { open(title, h("p", text)); };

  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-open]");
    if (b && D[b.dataset.open]) D[b.dataset.open]();
  });
})();
