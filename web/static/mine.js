// Your own lists, kept in this browser: the watchlist with its price alerts, and the portfolio with sales,
// dividends and a broker's CSV in and out.
(function () {
  "use strict";
  var I = window.Insight, C = I.C, h = I.h;

  function askQuotes(symbols, signal) {   // any number of symbols, 40 at a time
    var groups = [];
    for (var i = 0; i < symbols.length; i += 40) groups.push(symbols.slice(i, i + 40));
    return Promise.all(groups.map(function (g) { return I.api("quotes?symbols=" + encodeURIComponent(g.join(",")), { signal: signal }); })).then(function (all) {
      return all.reduce(function (a, b) { return Object.assign({}, b, { quotes: Object.assign({}, a.quotes, b.quotes), missing: (a.missing || []).concat(b.missing), stale: a.stale || b.stale }); }, { quotes: {} });
    });
  }
  function cross(label, onclick) { return h("button.icon-button.row-button", { type: "button", "aria-label": label, "data-tip": label, onclick: onclick }, I.icon("close", 15)); }

  // -------------------------------------------------------------------------------------------- watchlist ----
  var COLUMNS = [["Symbol", "symbol", ""], ["Name", "name", ""], ["Last", "last", "number"], ["Change", "change", "number"], ["% change", "pct", "number"], ["Day range", null, "number"], ["Volume", "volume", "number"], ["1 month", null, "month"], ["", null, "number"]];

  I.pages.watchlist = {
    title: "Stock watchlist with price alerts",
    open: function (root, _, page) {
      var quotes = {}, sort = null, busyUntil = 0, say = h("p.small.faint", { role: "status" }, " "), table = h("div.card.table-scroll"), alerts = h("div.card.pad");
      var input = h("input.field", { type: "text", placeholder: "Add a symbol, e.g. COST", "aria-label": "Add a symbol to your watchlist", maxlength: 40 });
      var form = h("form.finder-form", { onsubmit: function (e) { e.preventDefault(); add(input.value); } }, input, h("button.button", { type: "submit" }, "Add"));
      var list = I.suggest(input, function (symbol) { list.close(); add(symbol); });
      I.add(root, [I.pageHead("Watchlist", "The stocks you want to keep an eye on. Open a row for its chart, or press a column to sort.", form), say, table,
        h("section", { id: "alerts" }, h("div.section-head", h("div", h("h2.serif", "Price Alerts"), h("p.small.muted", "Set them from any stock's page with “Set price alert”. You'll be told here while the app is open in a tab.")),
          h("button.text-button", { type: "button", onclick: function () { I.keep.set("alerts", I.keep.get("alerts").filter(function (a) { return !a.triggered; })); } }, "Clear triggered")), alerts)]);

      function add(text) {
        if (!text.trim()) return;
        input.value = "";
        say.className = "small faint"; say.textContent = "Looking up " + text.trim() + "…";
        I.resolve(text).then(function (s) {
          if (I.watching(s.symbol)) { say.textContent = s.symbol + " is already on your watchlist."; return; }
          busyUntil = Date.now() + 5000;              // leave "Added" up long enough to read
          I.watch(s.symbol, s.name);
          say.className = "small up"; say.textContent = "Added " + s.symbol + ".";
        }).catch(function (e) { say.className = "small down"; say.textContent = e.message; });
      }
      function sorted(items) {
        if (!sort) return items;
        function value(w) { var q = quotes[w.symbol]; return sort.by === "symbol" ? w.symbol : sort.by === "name" ? (w.name || (q && q.name) || "").toLowerCase() : q ? q[sort.by] : null; }
        return items.slice().sort(function (a, b) {
          var x = value(a), y = value(b);
          if (x == null || y == null) return (x == null) - (y == null);
          return (x < y ? -1 : x > y ? 1 : 0) * (sort.down ? -1 : 1);
        });
      }
      function press(by) {                // biggest first, smallest first, then your own order
        var down = by !== "symbol" && by !== "name";
        if (!sort || sort.by !== by) sort = { by: by, down: down };
        else if (sort.down === down) sort.down = !down;
        else sort = null;
        draw();
      }
      function draw() {
        var items = I.keep.get("watchlist");
        if (!items.length) return I.fill(table, h("p.muted.empty-line", "Your watchlist is empty. Add a symbol above, or press “Add to Watchlist” on any stock's page."));
        I.fill(table, h("table.data.rows.watch", h("thead", h("tr", COLUMNS.map(function (c) {
          var on = sort && sort.by === c[1];
          return h("th." + (c[2] || "text"), { scope: "col", "aria-sort": on ? (sort.down ? "descending" : "ascending") : null }, c[1] ? h("button", { type: "button", onclick: function () { press(c[1]); } }, c[0], on ? (sort.down ? " ▼" : " ▲") : "") : c[0] || h("span.hidden", "Remove"));
        }))), h("tbody", sorted(items).map(function (w) {
          var q = quotes[w.symbol], way = q ? I.trend(q.change) : "flat", name = w.name || (q && q.name) || "";
          return h("tr", { onclick: function (e) { if (!e.target.closest("a,button")) I.go(I.stockPath(w.symbol)); } },
            h("td.c-symbol", h("a.strong", { href: I.stockPath(w.symbol) }, w.symbol), h("small.phone", name)), h("td.c-name.muted", name), h("td.number.c-last", h("b", q ? I.price(q.last) : "…")),
            h("td.number.c-change", q && h("span." + way, I.change(q.change))), h("td.number.c-pct", q && I.pill(q.pct)), h("td.number.small.muted.c-range", q && I.price(q.low) + " – " + I.price(q.high)),
            h("td.number.small.muted.c-volume", q && I.big(q.volume)), h("td.c-month", q && I.spark(q.spark, way)), h("td.number.c-remove", cross("Remove " + w.symbol, function () { I.unwatch(w.symbol); I.status("Removed " + w.symbol); })));
        }))));
      }
      function drawAlerts() {
        var items = I.keep.get("alerts").sort(function (a, b) { return !!a.triggered - !!b.triggered || (a.symbol < b.symbol ? -1 : 1); });
        I.fill(alerts, items.length ? items.map(function (a) {
          return h("div.alert-row", h("a.strong", { href: I.stockPath(a.symbol) }, a.symbol), h("span", I.describeAlert(a)), h("span.small." + (a.triggered ? "up" : "faint"), a.triggered ? "Triggered " + I.when(a.triggered) + " at " + I.price(a.price) : "Watching"),
            cross("Remove this alert", function () { I.keep.set("alerts", I.keep.get("alerts").filter(function (x) { return x.id !== a.id; })); }));
        }) : h("p.muted", "No alerts yet."));
      }
      function load() {
        var symbols = I.keep.get("watchlist").map(function (w) { return w.symbol; });
        draw();
        if (!symbols.length) { say.textContent = " "; return; }
        askQuotes(symbols, page.signal).then(function (d) {
          if (!page.live()) return;
          Object.assign(quotes, d.quotes);
          draw();
          if (Date.now() > busyUntil) { say.className = "small faint"; say.textContent = (d.stale ? "Numbers from " : "Updated ") + I.when(d.as_of) + " · " + symbols.length + (symbols.length === 1 ? " symbol" : " symbols"); }
          I.checkAlerts(d.quotes);
          page.again(I.pace(d.refresh_seconds), load);
        }).catch(function (e) {
          if (e.name === "AbortError" || !page.live()) return;
          say.className = "small down"; say.textContent = e.message;
          page.again(e.retry || 30, load);
        });
      }
      load();
      drawAlerts();
      if (location.hash === "#alerts") setTimeout(function () { document.getElementById("alerts").scrollIntoView(); }, 60);
      var off = [I.keep.watch("watchlist", load), I.keep.watch("alerts", drawAlerts)];
      return { close: function () { off.forEach(function (f) { f(); }); }, refresh: load };
    }
  };

  // --- alerts: looked at with every fetch of prices, and by themselves every few minutes ----------------------
  I.checkAlerts = function (quotes) {
    var fired = [], all = I.keep.get("alerts").map(function (a) {
      var q = quotes[a.symbol];
      if (a.triggered || !q) return a;
      var hit = a.kind === "above" ? q.last >= a.value : a.kind === "below" ? q.last <= a.value : Math.abs(q.pct) >= a.value;
      if (!hit) return a;
      var done = Object.assign({}, a, { triggered: new Date().toISOString(), price: q.last });
      fired.push([done, q]);
      return done;
    });
    if (!fired.length) return;
    I.keep.set("alerts", all);
    fired.forEach(function (f) {
      var text = f[0].symbol + ": " + I.describeAlert(f[0]).toLowerCase() + ". Now " + I.price(f[1].last) + " (" + I.pct(f[1].pct) + " today).";
      I.banner("Price alert. " + text, "See " + f[0].symbol, function () { I.go(I.stockPath(f[0].symbol)); });
      if ("Notification" in window && Notification.permission === "granted") {
        try { new Notification(f[0].symbol + " price alert", { body: text, icon: "/static/icon-192.png" }); } catch (e) { /* some phones only allow this from a service worker */ }
      }
    });
  };
  I.watchAlerts = function () {
    setTimeout(function () {
      var symbols = I.keep.get("alerts").filter(function (a) { return !a.triggered; }).map(function (a) { return a.symbol; }).filter(function (s, i, all) { return all.indexOf(s) === i; }).slice(0, 40);
      (symbols.length ? askQuotes(symbols).then(function (d) { I.checkAlerts(d.quotes); }).catch(function () {}) : Promise.resolve()).then(I.watchAlerts);
    }, I.pace(I.market.open ? 60 : 900) * 1000);
  };

  // -------------------------------------------------------------------------------------------- portfolio ----
  var RANGES = ["1M", "6M", "YTD", "1Y", "5Y"];
  I.pages.portfolio = {
    title: "Free portfolio tracker with no account",
    open: function (root, _, page) {
      var quotes = {}, profiles = {}, past = null, split = "Holdings", range = "1Y", known = "";
      function box(label, attrs) { return h("label.stacked", h("span", label), h("input.field", Object.assign({ type: "text", autocomplete: "off" }, attrs))); }
      var symbolBox = box("Symbol", { placeholder: "e.g. AAPL", maxlength: 40 }), sharesBox = box("Shares", { placeholder: "e.g. 10", inputmode: "decimal" }), costBox = box("Average price paid", { placeholder: "e.g. 180", inputmode: "decimal" });
      var symbol = symbolBox.lastChild, shares = sharesBox.lastChild, cost = costBox.lastChild;
      var TIP = "Saving a symbol you already own updates it. To add many at once, use Import CSV or drop a CSV file anywhere on this page.", say = h("p.small.faint", { role: "status" }, TIP);
      var file = h("input.hidden", { type: "file", accept: ".csv,.txt,text/csv", "aria-label": "Choose a CSV file", onchange: function () { if (file.files[0]) read(file.files[0]); file.value = ""; } });
      var form = h("form.card.pad.holding-form", { onsubmit: function (e) { e.preventDefault(); save(); } }, h("p.eyebrow.accent", "Add or update a holding"), h("div.holding-fields", symbolBox, sharesBox, costBox, h("button.button", { type: "submit" }, "Save holding")), say);
      var body = h("div"), sales = h("section");
      I.add(root, [I.pageHead("Portfolio", "Track what you own or practice with: value, gains, allocation and dividend income. Saved only in this browser.", [h("button.button", { type: "button", onclick: function () { file.click(); } }, "Import CSV"), h("button.button.button-ghost", { type: "button", onclick: exportFile }, "Export CSV"), file]), form, body, sales]);
      var list = I.suggest(symbol, function (s) { symbol.value = s; list.close(); shares.focus(); });

      // the parts below the form, drawn once and then only filled
      var cards = h("div.index-grid"), table = h("div.card.table-scroll"), ring = h("div.ring-box"), perfPlace = h("div"), perf = I.lineChart(perfPlace), dividends = h("div.card.table-scroll.pad");
      var empty = h("div.empty-state", h("h2.serif", "Nothing here yet"), h("p", "Add your first holding above, for example AAPL, 10 shares at $180, to see its value, gains and allocation. Practice holdings work just as well as real ones."),
        h("p.muted", "Already tracking it somewhere else? Download a positions CSV from your broker, or save your spreadsheet as CSV, and press Import CSV."), h("p", h("button.button.button-ghost", { type: "button", onclick: function () {
          I.keep.set("portfolio", [{ symbol: "AAPL", name: "Apple Inc.", shares: 10, cost: 210 }, { symbol: "KO", name: "The Coca-Cola Company", shares: 25, cost: 62 }, { symbol: "VOO", name: "Vanguard S&P 500 ETF", shares: 6, cost: 480 }]);
        } }, "Try it with an example")));
      var full = [cards, h("section", h("h2.serif", "Holdings"), table), h("section.portfolio-charts", h("div.card.pad", h("div.card-head", h("h2.serif", "Allocation"), I.chips(["Holdings", "Sectors"], split, function (v) { split = v; drawRing(); }, "Divide by")), ring),
        h("div.card.pad", h("div.card-head", h("h2.serif", "Performance"), h("div.tools-right", I.chips(RANGES, range, function (v) { range = v; drawPast(); }, "Period"), I.camera(function () { perf.picture("My portfolio and the S&P 500", "Percent change, " + C.rangeWords[range]); }))), h("p.small.muted", "How today's holdings would have done over the period, next to the S&P 500. Dividends aren't counted."), perfPlace)),
        h("section", h("h2.serif", "Dividend Income"), h("p.small.muted", "Estimated from each company's current yearly dividend. Dividends can change."), dividends)];

      function holdings() { return I.keep.get("portfolio"); }
      function rows() {
        return holdings().map(function (x) {
          var q = quotes[x.symbol], p = profiles[x.symbol] || {}, price = q ? q.last : null, value = price == null ? null : price * x.shares, paid = x.cost == null ? null : x.cost;
          return { symbol: x.symbol, name: p.name || (q && q.name) || x.name || "", shares: x.shares, cost: paid, price: price, value: value, day: q ? q.change * x.shares : null, dayPct: q ? q.pct : null,
                   gain: value != null && paid != null ? value - paid * x.shares : null, gainPct: price != null && paid ? (price / paid - 1) * 100 : null, dividend: p.dividend || 0, income: (p.dividend || 0) * x.shares, sector: p.sector || "Other", held: x };
        });
      }
      function sum(list, key) { return list.reduce(function (t, r) { return t + (r[key] || 0); }, 0); }

      function draw() {
        var all = rows();
        if (!all.length) { if (body.firstChild !== empty) I.fill(body, empty); drawSales(); return; }
        if (body.firstChild !== cards) I.fill(body, full);
        var priced = all.filter(function (r) { return r.value != null; }), total = sum(priced, "value"), withCost = priced.filter(function (r) { return r.cost != null; });
        var paid = withCost.reduce(function (t, r) { return t + r.cost * r.shares; }, 0), gain = sum(withCost, "value") - paid, day = sum(priced, "day"), income = sum(all, "income"), missing = priced.length - withCost.length;
        function card(name, value, note, way) { return h("div.card", h("span.eyebrow", name), h("span.card-value", { class: way }, value), h("span.card-change.plain", note)); }
        I.fill(cards, card("Total value", priced.length ? I.money(total) : "…", all.length + (all.length === 1 ? " holding" : " holdings") + " · cost " + I.money(paid, false, 0)),
          card("Today", priced.length ? I.money(day, true) : "…", priced.length ? I.pct(day / (total - day) * 100) : " ", I.trend(day)),
          card("Total gain", withCost.length ? I.money(gain, true) : "—", (paid ? I.pct(gain / paid * 100) : " ") + (missing ? " · " + missing + " without a cost" : ""), I.trend(gain)),
          card("Yearly dividends", I.money(income), total ? (income / total * 100).toFixed(2) + "% yield on value" : " "));
        I.fill(table, h("table.data.rows.hold", h("thead", h("tr", ["Symbol", "Name"].map(function (t) { return h("th.text", { scope: "col" }, t); }), ["Shares", "Avg cost", "Price", "Value", "Today", "Total gain", "Weight", ""].map(function (t) { return h("th.number", { scope: "col" }, t || h("span.hidden", "Actions")); }))),
          h("tbody", all.map(function (r) {
            return h("tr", { onclick: function (e) { if (!e.target.closest("a,button")) I.go(I.stockPath(r.symbol)); } }, h("td.c-symbol", h("a.strong", { href: I.stockPath(r.symbol) }, r.symbol), h("small.phone", I.shares(r.shares) + " shares")), h("td.c-name.muted", r.name), h("td.number.c-shares", I.shares(r.shares)),
              h("td.number.c-cost", r.cost == null ? h("button.text-button", { type: "button", onclick: function () { edit(r.held); } }, "add") : I.money(r.cost)), h("td.number.c-price", r.price == null ? "…" : I.price(r.price)), h("td.number.c-value", h("b", r.value == null ? "…" : I.money(r.value))),
              h("td.number.c-day", h("span." + I.trend(r.day), r.day == null ? "" : I.money(r.day, true))), h("td.number.c-gain", h("span." + I.trend(r.gain), r.gain == null ? "—" : [I.money(r.gain, true), h("small", " " + I.pct(r.gainPct))])), h("td.number.small.muted.c-weight", r.value && total ? (r.value / total * 100).toFixed(1) + "%" : ""),
              h("td.number.c-actions", h("button.text-button", { type: "button", "data-tip": "Record selling some or all of these shares", onclick: function () { I.dialogs.sell(r.held, r.price); } }, "Sell"),
                h("button.icon-button.row-button", { type: "button", "aria-label": "Edit " + r.symbol, "data-tip": "Edit " + r.symbol, onclick: function () { edit(r.held); } }, I.icon("pencil", 15)), cross("Remove " + r.symbol + " without recording a sale", function () { remove(r.symbol); })));
          }))));
        drawRing(); drawDividends(all); drawSales();
      }
      function remove(s) {
        var before = holdings();
        I.keep.set("portfolio", before.filter(function (x) { return x.symbol !== s; }));
        I.banner("Removed " + s + " from your portfolio.", "Undo", function () { I.keep.set("portfolio", before); });
      }
      function drawRing() {
        var groups = {}, all = rows().filter(function (r) { return r.value; }), total = sum(all, "value");
        all.forEach(function (r) { var k = split === "Holdings" ? r.symbol : r.sector; groups[k] = (groups[k] || 0) + r.value; });
        var items = Object.keys(groups).map(function (k) { return [k, groups[k]]; }).sort(function (a, b) { return b[1] - a[1]; });
        if (items.length > 7) items = items.slice(0, 6).concat([["Other", items.slice(6).reduce(function (t, i) { return t + i[1]; }, 0)]]);
        I.fill(ring, items.length ? [I.ring(items, I.money(total, false, 0)), h("ul.ring-key", items.map(function (i, n) { return h("li", h("i", { style: { background: I.PIE[n] } }), h("span", i[0]), h("b", (i[1] / total * 100).toFixed(1) + "%")); }))] : I.waiting(5, 18));
      }
      function drawPast() {
        if (!past || !holdings().length) return;
        var held = holdings().filter(function (x) { return past.series[x.symbol]; }), index = past.series["^GSPC"], n = past.t.length;
        if (!held.length || !index) return perf.message("No price history for these holdings.");
        var end = past.t[n - 1], days = { "1M": 30, "6M": 182, "1Y": 365, "5Y": 99999 }[range], from = range === "YTD" ? Date.UTC(new Date(end * 1000).getUTCFullYear(), 0, 1) / 1000 : end - days * 86400, times = [], mine = [], spx = [];
        past.t.forEach(function (t, i) {
          if (t < from || index[i] == null || held.some(function (x) { return past.series[x.symbol][i] == null; })) return;
          times.push(t); spx.push(index[i]);
          mine.push(held.reduce(function (v, x) { return v + past.series[x.symbol][i] * x.shares; }, 0));
        });
        if (times.length < 2) return perf.message("Not enough shared history for this period.");
        function change(line) { return line.map(function (v) { return (v / line[0] - 1) * 100; }); }
        mine = change(mine); spx = change(spx);
        perf.clear();
        perf.show({ on: "surface", times: times, range: range, interval: "1d", height: 300, base: 0, legend: true, label: "Your holdings and the S&P 500, " + C.rangeWords[range], y: I.axis.pct,
          series: [{ name: "Your holdings", note: I.pct(mine[mine.length - 1], 1), color: "accent", width: 2.1, values: mine }, { name: "S&P 500", note: I.pct(spx[spx.length - 1], 1), color: "faint", width: 1.6, values: spx }],
          tip: function (i) { return [I.stamp(times[i], "1d"), { color: "accent", text: "Your holdings  " + I.pct(mine[i], 1) }, { color: "faint", text: "S&P 500  " + I.pct(spx[i], 1) }]; } });
      }
      function drawDividends(all) {
        var payers = all.filter(function (r) { return r.dividend > 0; }).sort(function (a, b) { return b.income - a.income; }), total = sum(payers, "income");
        I.fill(dividends, payers.length ? [h("table.data.tight.pays", h("thead", h("tr", h("th.text", { scope: "col" }, "Symbol"), ["Per share a year", "Shares", "Yearly income", "Yield on cost"].map(function (t) { return h("th.number", { scope: "col" }, t); }))), h("tbody", payers.map(function (r) {
          return h("tr", h("td", h("strong", r.symbol)), h("td.number", I.money(r.dividend)), h("td.number.muted", I.shares(r.shares)), h("td.number", h("b.up", I.money(r.income))), h("td.number.muted", r.cost ? (r.dividend / r.cost * 100).toFixed(2) + "%" : "—"));
        }))), h("p.strong.total-line", "About " + I.money(total) + " a year, or " + I.money(total / 12) + " a month on average.")] : h("p.muted", Object.keys(profiles).length ? "None of your holdings pay a dividend right now." : "Looking up dividends…"));
      }
      function drawSales() {
        var items = I.keep.get("sales").sort(function (a, b) { return a.date < b.date ? 1 : -1; });
        if (!items.length) { sales.textContent = ""; return; }
        var year = I.today().slice(0, 4), gained = function (list) { return list.reduce(function (t, s) { return t + (s.gain || 0); }, 0); };
        I.fill(sales, h("h2.serif", { id: "sales" }, "Sales History"), h("p.small.muted", "Shares you've sold and the gain or loss you locked in. Undo puts the shares back."), h("div.card.table-scroll.pad", h("table.data.tight.sold", h("thead", h("tr", h("th.text", { scope: "col" }, "Date"), h("th.text", { scope: "col" }, "Symbol"),
          ["Shares", "Sale price", "Avg cost", "Proceeds", "Realized gain", ""].map(function (t) { return h("th.number", { scope: "col" }, t || h("span.hidden", "Undo")); }))), h("tbody", items.map(function (s) {
            return h("tr", h("td.small.muted.day", I.shortDate(I.day(s.date))), h("td", h("strong", s.symbol), h("small.phone", I.shares(s.shares) + (s.shares === 1 ? " share" : " shares"))), h("td.number", I.shares(s.shares)), h("td.number", I.money(s.price)), h("td.number.muted", s.cost ? I.money(s.cost) : "—"), h("td.number", I.money(s.shares * s.price)),
              h("td.number", h("b." + I.trend(s.gain), s.gain == null ? "—" : I.money(s.gain, true)), s.cost && h("small." + I.trend(s.gain), " " + I.pct((s.price / s.cost - 1) * 100))), h("td.number", h("button.text-button", { type: "button", onclick: function () { undo(s); } }, "Undo")));
          }))), h("p.strong.total-line", "Realized in " + year + ": " + I.money(gained(items.filter(function (s) { return s.date.slice(0, 4) === year; })), true) + " · All time: " + I.money(gained(items), true))));
      }
      function undo(s) {                  // put the shares back, blending the average cost if some are still held
        var list = holdings(), now = list.find(function (x) { return x.symbol === s.symbol; });
        if (now) {
          var parts = [[now.shares, now.cost], [s.shares, s.cost]].filter(function (p) { return p[1] != null; }), n = parts.reduce(function (t, p) { return t + p[0]; }, 0);
          list = list.map(function (x) { return x === now ? Object.assign({}, x, { shares: x.shares + s.shares, cost: n ? parts.reduce(function (t, p) { return t + p[0] * p[1]; }, 0) / n : null }) : x; });
        } else list.push({ symbol: s.symbol, name: s.name, shares: s.shares, cost: s.cost });
        I.keep.set("sales", I.keep.get("sales").filter(function (x) { return x.id !== s.id; }));
        I.keep.set("portfolio", list);
        I.status("Undid the sale of " + I.shares(s.shares) + " " + s.symbol);
      }

      function number(input) { var v = parseFloat(input.value.replace(/[$,\s]/g, "")); return isFinite(v) ? v : null; }
      function save() {
        var text = symbol.value.trim(), n = number(shares), c = number(cost);
        if (!text || !n || n <= 0 || c == null || c < 0) { say.className = "small down"; say.textContent = "Enter a symbol, a number of shares and the average price you paid."; (text ? n > 0 ? cost : shares : symbol).focus(); return; }
        say.className = "small faint"; say.textContent = "Looking up " + text + "…";
        I.resolve(text).then(function (s) {
          var list = holdings(), at = list.findIndex(function (x) { return x.symbol === s.symbol; }), entry = { symbol: s.symbol, name: s.name || (at >= 0 ? list[at].name : ""), shares: n, cost: c };
          if (at >= 0) list[at] = entry; else list.push(entry);
          [symbol, shares, cost].forEach(function (x) { x.value = ""; });
          say.className = "small up"; say.textContent = "Saved " + s.symbol + ": " + I.shares(n) + " shares at " + I.money(c) + ".";
          I.keep.set("portfolio", list);
        }).catch(function (e) { say.className = "small down"; say.textContent = e.message; });
      }
      function edit(x) {
        symbol.value = x.symbol; shares.value = x.shares; cost.value = x.cost == null ? "" : x.cost;
        say.className = "small faint"; say.textContent = "Editing " + x.symbol + ". Change the numbers and press Save holding.";
        form.scrollIntoView({ block: "center" });
        (x.cost == null ? cost : shares).focus();
      }
      function read(f) {
        f.arrayBuffer().then(function (bytes) {
          var text;
          try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch (e) { text = new TextDecoder("windows-1252").decode(bytes); }
          I.dialogs.importFile(I.readCsv(text), f.name);
        }).catch(function (e) { say.className = "small down"; say.textContent = e.shown ? e.message : "That file couldn't be read. Save it as CSV and try again."; });
      }
      function exportFile() {
        var all = rows();
        if (!all.length) { say.className = "small down"; say.textContent = "Nothing to export yet. Add a holding first."; return; }
        var total = sum(all, "value");
        function cell(v) { return v == null ? "" : typeof v === "number" ? String(Math.round(v * 100) / 100) : /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
        var lines = [["Symbol", "Name", "Shares", "Average Cost", "Price", "Market Value", "Today's Change", "Total Gain", "Total Gain %", "Weight %"]].concat(all.map(function (r) {
          return [r.symbol, r.name, String(r.shares), r.cost, r.price, r.value, r.day, r.gain, r.gainPct, r.value && total ? r.value / total * 100 : null];
        }));
        I.download("Insight by Milton portfolio " + I.today() + ".csv", new Blob(["\ufeff" + lines.map(function (l) { return l.map(cell).join(","); }).join("\r\n") + "\r\n"], { type: "text/csv" }));
      }

      function load() {
        var symbols = holdings().map(function (x) { return x.symbol; });
        draw();
        if (!symbols.length) return;
        askQuotes(symbols, page.signal).then(function (d) {
          if (!page.live()) return;
          Object.assign(quotes, d.quotes);
          draw();
          I.checkAlerts(d.quotes);
          page.again(I.pace(d.refresh_seconds), load);
        }).catch(function (e) { if (e.name !== "AbortError" && page.live()) { say.className = "small down"; say.textContent = e.message; page.again(e.retry || 30, load); } });
        var key = symbols.slice().sort().join(",");
        if (key === known) return drawPast();
        known = key;
        for (var i = 0; i < symbols.length; i += 40) I.recent("profiles?symbols=" + encodeURIComponent(symbols.slice(i, i + 40).join(",")), 3600, { signal: page.signal }).then(function (d) {
          if (page.live()) { Object.assign(profiles, d.profiles); draw(); }
        }).catch(function () { /* the table is still right without sectors and dividends */ });
        perf.busy();
        I.recent("closes?symbols=" + encodeURIComponent(symbols.slice().sort().slice(0, 39).join(",")), 900, { signal: page.signal }).then(function (d) { if (page.live()) { past = d; drawPast(); } }).catch(function (e) { if (e.name !== "AbortError" && page.live()) perf.message(e.message); });
      }
      load();
      if (location.hash === "#sales") setTimeout(function () { sales.scrollIntoView(); }, 60);
      if (location.hash === "#import") say.textContent = "Press Import CSV and choose the file from your broker, or drop it anywhere on this page.";
      var off = [I.keep.watch("portfolio", load), I.keep.watch("sales", drawSales)];
      function over(e) { if (e.dataTransfer && [].indexOf.call(e.dataTransfer.types, "Files") >= 0) { e.preventDefault(); root.classList.add("is-dropping"); } }
      function leave(e) { if (!e.relatedTarget) root.classList.remove("is-dropping"); }
      function drop(e) {
        root.classList.remove("is-dropping");
        var f = e.dataTransfer && e.dataTransfer.files[0];
        if (!f) return;
        e.preventDefault();
        if (/\.(csv|txt)$/i.test(f.name)) read(f); else { say.className = "small down"; say.textContent = "Only CSV files can be imported. Save your spreadsheet as CSV first."; }
      }
      document.addEventListener("dragover", over); document.addEventListener("dragleave", leave); document.addEventListener("drop", drop);
      return { close: function () { perf.close(); off.forEach(function (f) { f(); }); document.removeEventListener("dragover", over); document.removeEventListener("dragleave", leave); document.removeEventListener("drop", drop); root.classList.remove("is-dropping"); },
               refresh: function () { I.forget(); known = ""; load(); }, picture: function () { perf.picture("My portfolio and the S&P 500", "Percent change, " + C.rangeWords[range]); } };
    }
  };

  // --- reading a broker's CSV, with the rules of the Windows app -----------------------------------------------
  function splitCsv(text, mark) {
    var rows = [], row = [], cell = "", quoted = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
      else if (c === '"') quoted = true;
      else if (c === mark) { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
      else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }
  I.readCsv = function (text) {
    text = text.replace(/^\ufeff/, "");
    var start = text.slice(0, 4096), counts = [",", ";", "\t"].map(function (m) { return start.split(m).length; }), mark = [",", ";", "\t"][counts.indexOf(Math.max.apply(null, counts))];
    var lines = splitCsv(text, mark), comma = mark === ";", columns = null, headAt = 0, skip = new RegExp(C.csv.skip, "i");
    function wrong(message) { var e = new Error(message); e.shown = true; return e; }
    lines.slice(0, 60).some(function (row, i) {           // broker files often start with lines about the account
      var found = {};
      row.forEach(function (cell, c) {
        var key = cell.toLowerCase().replace(/[^a-z]/g, "");
        Object.keys(C.csv.columns).forEach(function (f) { if (!(f in found) && C.csv.columns[f].indexOf(key) >= 0) found[f] = c; });
      });
      if ("symbol" in found && "shares" in found) { columns = found; headAt = i; return true; }
      return false;
    });
    if (!columns) throw wrong("Couldn't find the holdings table. The file needs a column for the symbol (such as “Symbol” or “Ticker”) and one for the number of shares (such as “Shares” or “Quantity”).");
    function number(t) {
      t = (t || "").trim().replace(/[$%+]/g, "");
      if (comma && t.indexOf(".") < 0) t = t.replace(",", ".");
      t = t.replace(/,/g, "");
      var minus = /^\(.*\)$/.test(t);
      t = t.replace(/[()]/g, "").trim();
      if (!/^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t)) return null;
      return minus ? -parseFloat(t) : parseFloat(t);
    }
    var holdings = {}, order = [], skipped = [];
    lines.slice(headAt + 1).forEach(function (row, i) {
      if (row.filter(function (x) { return x.trim(); }).length <= 1) return;
      function cell(f) { return f in columns ? (row[columns[f]] || "").trim() : ""; }
      var given = cell("symbol"), name = cell("name"), line = headAt + 2 + i, s = given.toUpperCase().replace(/\*+$/, "").trim();
      if (/^[A-Z]{1,5}[./][A-Z]$/.test(s)) s = s.replace(/[./]/, "-");      // BRK.B is BRK-B at Yahoo
      if (!s) return skipped.push([line, row[0] || "", "no symbol"]);
      if (/\*\*$/.test(given) || skip.test(given) || skip.test(name)) return skipped.push([line, given, "cash, money market or a total line"]);
      if (/ /.test(s) || !/^[\^A-Z0-9.\-=]{1,10}$/.test(s)) return skipped.push([line, given, "not a stock or fund symbol, such as an option"]);
      var n = number(cell("shares"));
      if (!n || n <= 0) return skipped.push([line, given, "no number of shares"]);
      var c = number(cell("cost_each"));
      if (!c && "cost_total" in columns) { var total = number(cell("cost_total")); c = total ? total / n : null; }
      c = c || null;                      // a cost of 0 almost always means it wasn't filled in
      var have = holdings[s];
      if (have) {                         // the same stock in two accounts: add the shares, average the cost
        var parts = [[have.shares, have.cost], [n, c]].filter(function (p) { return p[1] != null; }), all = parts.reduce(function (t, p) { return t + p[0]; }, 0);
        have.cost = all ? parts.reduce(function (t, p) { return t + p[0] * p[1]; }, 0) / all : null;
        have.shares += n;
      } else { holdings[s] = { symbol: s, name: name, shares: n, cost: c }; order.push(s); }
    });
    if (!order.length) throw wrong("The file has the right columns, but no holdings could be read from it.");
    return { holdings: order.map(function (s) { return holdings[s]; }), skipped: skipped,
             columns: Object.keys(columns).map(function (f) { return "“" + lines[headAt][columns[f]].trim() + "” as " + C.csv.labels[f]; }) };
  };
})();
