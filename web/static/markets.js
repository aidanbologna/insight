// Markets: the overview, one stock, and comparing up to five.
(function () {
  "use strict";
  var I = window.Insight, C = I.C, h = I.h;
  var INDEX_COLORS = ["ink", "accent", "#5B7FA6", "#7E9B6A"], COMPARE_COLORS = ["#D47A5D", "#5B7FA6", "#7E9B6A", "#C9A227", "#8E79AE"];
  var POPULAR = ["AAPL", "MSFT", "NVDA", "TSLA", "AMZN", "SPY", "QQQ", "BTC-USD"];
  var WORDS = { good: "Good", fair: "Fair", weak: "Weak" };
  I.INDEX_COLORS = INDEX_COLORS;

  // --- the search box and the row of suggestions at the top of all three -----------------------------------
  function finder(placeholder, buttonText, onPick) {
    var input = h("input.field", { type: "text", placeholder: placeholder, "aria-label": placeholder, maxlength: 40 }), say = h("p.small.down", { role: "alert" });
    var form = h("form.finder-form", { onsubmit: function (e) {
      e.preventDefault();
      say.textContent = "";
      I.resolve(input.value).then(function (s) { input.value = ""; onPick(s.symbol, s.name); }).catch(function (x) { say.textContent = x.message; });
    } }, input, h("button.button", { type: "submit" }, buttonText));
    var list = I.suggest(input, function (symbol, name) { input.value = ""; list.close(); onPick(symbol, name); });
    return { form: form, say: say, input: input };
  }
  function openStock(symbol) { I.go(I.stockPath(symbol)); }
  function quickRow() {
    var recent = I.keep.get("recent");
    function chip(s) { return h("a.chip", { href: I.stockPath(s) }, s); }
    return h("div.quick", h("span.eyebrow", "Popular"), POPULAR.map(chip), recent.length ? [h("span.eyebrow.gap", "Recent"), recent.map(function (s) { return h("a.chip.outline", { href: I.stockPath(s) }, s); })] : null);
  }
  function head(title, subtitle) {
    var find = finder("Search e.g. AAPL or Tesla", "Search", openStock);
    return I.pageHead(title, subtitle, [find.form, h("a.button.button-ghost", { href: "/compare" }, "Compare stocks"), find.say]);
  }

  // ------------------------------------------------------------------------------------------ overview ----
  I.pages.markets = {
    title: "Markets",
    open: function (root, _, page) {
      var range = I.keep.setting("indexRange", "1M"), cards = {}, note = h("p.small.muted", "Percent change over the period, to compare how each index has moved.");
      var row = h("div.index-grid", C.indexes.map(function (x, i) {
        var value = h("span.card-value", "—"), change = h("span.card-change", " ");
        cards[x[1]] = { value: value, change: change };
        return h("a.card.link-card", { href: I.stockPath(x[1]) }, h("span.eyebrow.with-dot", h("i", { style: { background: INDEX_COLORS[i].charAt(0) === "#" ? INDEX_COLORS[i] : "var(--" + INDEX_COLORS[i] + ")" } }), x[0]), value, change);
      }));
      var place = h("div"), chart = I.lineChart(place), sectors = h("div.sectors", I.waiting(11, 14)), big = h("div.big-list", I.waiting(12, 20)), updated = h("span.small.faint");
      I.add(root, [head("Markets", "Today's market at a glance. Search any stock, ETF, index or crypto by ticker or company name."), quickRow(), row,
        h("section", h("div.section-head", h("h2.serif", "Major Indices"), h("div.tools", I.chips(C.overviewRanges, range, function (v) { range = v; I.keep.change("indexRange", v); loadChart(); }, "Period"),
          I.camera(function () { chart.picture("Major U.S. stock indices", "Percent change, " + C.rangeWords[range]); }))), note, place),
        h("section.lower", h("div.card.pad", h("h2.serif", "Sector Performance"), h("p.small.muted", "Today, for the 11 parts of the S&P 500"), sectors),
          h("div.card.pad", h("div.card-head", h("h2.serif", "Largest Companies"), updated), h("p.small.muted", "Open any company for its chart, statistics and fundamentals"), big))]);

      function load() {
        var symbols = C.indexes.concat(C.sectors).map(function (x) { return x[1]; }).concat(C.companies.map(function (x) { return x[0]; }));
        I.api("quotes?symbols=" + encodeURIComponent(symbols.join(",")), { signal: page.signal }).then(function (data) {
          if (!page.live()) return;
          var q = data.quotes;
          Object.keys(cards).forEach(function (s) {
            if (!q[s]) return;
            cards[s].value.textContent = I.price(q[s].last);
            cards[s].change.textContent = I.change(q[s].change) + "  (" + I.pct(q[s].pct) + ")";
            cards[s].change.className = "card-change " + I.trend(q[s].change);
          });
          var most = Math.max.apply(null, C.sectors.map(function (s) { return q[s[1]] ? Math.abs(q[s[1]].pct) : 0; })) || 1;
          I.fill(sectors, C.sectors.map(function (s) {
            var p = q[s[1]] && q[s[1]].pct, way = I.trend(p), wide = p == null ? 0 : Math.abs(p) / most * 50;
            return h("a.sector", { href: I.stockPath(s[1]) }, h("span", s[0]), h("span.bar", h("i", { class: way, style: { width: wide + "%", left: (p < 0 ? 50 - wide : 50) + "%" } })), h("b." + way, I.pct(p)));
          }));
          I.fill(big, C.companies.map(function (c) {
            var x = q[c[0]];
            return h("a.big-row", { href: I.stockPath(c[0]) }, h("strong", c[0]), h("span.muted", c[1]), h("span.num", x ? I.price(x.last) : "—"), x ? I.pill(x.pct) : h("span"), I.spark(x ? x.spark : [], x ? I.trend(x.change) : "flat"));
          }));
          updated.textContent = (data.stale ? "Numbers from " : "Updated ") + I.when(data.as_of);
          page.again(I.pace(data.refresh_seconds), load);
        }).catch(function (e) {
          if (e.name === "AbortError" || !page.live()) return;
          if (big.querySelector(".waiting")) { I.fill(big, I.trouble(e, load)); I.fill(sectors); }
          I.status(e.message);
          page.again(e.retry || 30, load);
        });
      }
      function loadChart() {
        var asked = range;
        chart.busy();
        I.recent("indexes?range=" + range, 300, { signal: page.signal }).then(function (d) {
          if (asked !== range || !page.live()) return;
          chart.clear();
          chart.show({ times: d.t, range: range, interval: { "1D": "5m", "5D": "30m", "5Y": "1wk" }[range] || "1d", height: 350, base: 0,
            label: "Percent change of the four big U.S. indexes, " + d.words, y: I.axis.pct,
            series: C.indexes.map(function (x, i) {
              var line = d.series[x[1]] || [], from = line.find(function (v) { return v != null; }), values = line.map(function (v) { return v == null ? null : (v / from - 1) * 100; });
              return { name: x[0], color: INDEX_COLORS[i], width: i ? 1.5 : 2, values: values, note: I.pct(values[values.length - 1]) };
            }).filter(function (s) { return s.values.length; }),
            tip: function (i) {
              return [I.stamp(d.t[i], { "1D": "5m", "5D": "30m", "5Y": "1wk" }[range] || "1d")].concat(C.indexes.map(function (x, n) {
                var line = d.series[x[1]]; if (!line || line[i] == null) return null;
                return { color: INDEX_COLORS[n], text: x[0] + "  " + I.pct((line[i] / line.find(function (v) { return v != null; }) - 1) * 100) };
              }).filter(Boolean));
            } });
        }).catch(function (e) { if (e.name !== "AbortError" && page.live()) chart.message(e.message); });
      }
      load();
      loadChart();
      return { refresh: function () { I.forget(); load(); loadChart(); }, close: chart.close,
               picture: function () { chart.picture("Major U.S. stock indices", "Percent change, " + C.rangeWords[range]); },
               step: function (n) { step(root, n); } };
    }
  };
  function step(root, n) {                // ← and → press the chip before or after the one in use
    var chips = [].slice.call(root.querySelectorAll(".tools .chips:first-child .chip")), at = chips.findIndex(function (c) { return c.getAttribute("aria-pressed") === "true"; });
    if (chips.length) chips[(at + n + chips.length) % chips.length].click();
  }

  // ------------------------------------------------------------------------------------------ one stock ----
  I.pages.stock = {
    title: "Markets",
    open: function (root, symbol, page) {
      var range = I.keep.setting("range", "1Y"), layers = I.keep.setting("layers", ["50-day average", "Volume"]), bars = null, info = null, chartTurn = 0;
      var name = h("h1.stock-name", symbol), where = h("p.small.faint", " "), price = h("span.price", " "), change = h("span.lead", ""), asof = h("p.small.faint", " ");
      var place = h("div.stock-chart"), chart = I.lineChart(place), period = h("p.period", " ");
      var ranges = I.chips(C.ranges, range, function (v) { range = v; I.keep.change("range", v); loadChart(); }, "Period");
      var rated = h("section.stock-rated", { hidden: true }), news = h("div.stories", I.waiting(8, 14)), side = h("aside.stock-side");
      var watch = h("button.button.wide", { type: "button", onclick: function () {
        if (I.watching(symbol)) I.unwatch(symbol); else I.watch(symbol, info ? info.name : "");
      } }), alertNote = h("p.small.faint.alert-note");
      var stats = h("div.card.pad", h("h2.serif", "Key Statistics"), I.waiting(9, 14)), earn = h("div.card.pad", { hidden: true }), about = h("section.stock-about", { hidden: true });
      I.title(symbol + " stock chart and ratings");
      var find = finder("Search e.g. AAPL or Tesla", "Search", openStock);

      I.add(root, [
        h("div.stock-top", h("a.strong.back", { href: "/markets" }, "← Market overview"), h("div.page-side", find.form, find.say)),
        h("div.stock-grid", h("div.stock-main",
          h("div.stock-head", h("div", name, where), h("div.stock-price", h("p", price, " ", change), asof)),
          h("div.tools", ranges, h("div.tools-right", I.toggles(["50-day average", "200-day average", "Volume"], layers, function (on) { layers = on; I.keep.change("layers", on); draw(); }, "Show on the chart"), I.camera(picture))),
          period, place, rated,
          h("section.stock-news", h("h2.serif", "Related Financial News"), news)),
          I.add(side, [watch, h("div.button-pair", h("button.button.button-ghost.small", { type: "button", onclick: function () { I.dialogs.alert(symbol, info ? info.name : symbol, info && info.price.last); } }, "Set price alert"),
            h("a.button.button-ghost.small", { href: "/compare?symbols=" + encodeURIComponent(symbol) + (symbol === "SPY" ? ",QQQ" : ",SPY") }, "Compare")), alertNote, stats, earn, about]))
      ]);

      function mark() {
        var on = I.watching(symbol), n = I.keep.get("alerts").filter(function (a) { return a.symbol === symbol && !a.triggered; }).length;
        watch.textContent = on ? "✓ In your Watchlist" : "+ Add to Watchlist";
        watch.className = "button wide" + (on ? " button-ghost" : "");
        watch.setAttribute("aria-pressed", String(on));
        I.fill(alertNote, n ? [n + " active price alert" + (n > 1 ? "s" : "") + ". ", h("a", { href: "/watchlist" }, "See them")] : null);
      }
      var unwatch = [I.keep.watch("watchlist", mark), I.keep.watch("alerts", mark)];
      mark();

      function loadInfo(quiet) {
        I.api("stock/" + encodeURIComponent(symbol), { signal: page.signal }).then(function (d) {
          if (!page.live()) return;
          var first = !info;
          info = d;
          name.textContent = d.long_name + " (" + d.symbol + ")";
          I.title(d.name + " (" + d.symbol + ") stock chart and ratings");
          where.textContent = [d.exchange, d.currency].filter(Boolean).join(" · ");
          price.textContent = I.price(d.price.last);
          change.textContent = d.price.change == null ? "" : I.change(d.price.change) + " (" + I.pct(d.price.pct) + ") today";
          change.className = "lead " + I.trend(d.price.change);
          asof.textContent = (d.stale ? "Older numbers, from " : (I.market.open ? "Live" : "At close") + " · as of ") + I.when(d.as_of) + ". Prices may be delayed.";
          I.fill(stats, h("h2.serif", "Key Statistics"), h("dl.stats", d.statistics.map(function (s) { return h("div", h("dt", s.label), h("dd", s.value)); })));
          drawEarnings(earn, d);
          drawRatings(rated, d);
          var text = d.about || "";
          about.hidden = !text;
          if (text) {
            var short = text.length > 520 ? text.slice(0, 520).replace(/\s+\S*$/, "") + "…" : text, body = h("p.small.muted", short);
            I.fill(about, h("h2.serif", "About " + d.name), body, text.length > 520 && h("button.text-button", { type: "button", onclick: function (e) { body.textContent = text; e.target.remove(); } }, "Read more"));
          }
          if (first) { I.remember(symbol); if (range === "1D") draw(); loadNews(); }
          page.again(I.pace(I.market.open ? 60 : 900), function () { loadInfo(true); if (range === "1D" || range === "5D") loadChart(true); });
        }).catch(function (e) {
          if (e.name === "AbortError" || !page.live()) return;
          if (e.code === "not_found" || e.code === "bad_request") return missing(e);
          if (!info) { I.fill(stats, h("h2.serif", "Key Statistics"), I.trouble(e, function () { loadInfo(); })); if (news.querySelector(".waiting")) loadNews(); }
          if (!quiet) I.status(e.message);
          page.again(e.retry || 30, function () { loadInfo(true); });
        });
      }
      function missing(e) {
        chart.close();
        I.fill(root, h("div.empty-state", h("h1.page-title", "No match for " + symbol), h("p.muted", e.message + " Try a company name, like Costco, or a ticker, like COST."), find.form, find.say));
        find.input.focus();
      }

      function loadChart(quiet) {
        var turn = ++chartTurn, asked = range;
        if (!quiet) chart.busy();
        I.recent("history/" + encodeURIComponent(symbol) + "?range=" + range, range === "1D" ? 55 : 600, { signal: page.signal }).then(function (d) {
          if (turn !== chartTurn || !page.live()) return;
          bars = d;
          bars.asked = asked;
          chart.clear();
          draw();
        }).catch(function (e) {
          if (e.name === "AbortError" || turn !== chartTurn || !page.live()) return;
          chart.message(e.code === "not_found" ? "No prices for this period." : e.message);
        });
      }
      function draw() {
        if (!bars) return;
        var daily = bars.interval === "1d" || bars.interval === "1wk", close = bars.close, oneDay = bars.asked === "1D";
        var before = oneDay && info && info.price.prev != null ? info.price.prev : null, base = before != null ? before : close[0];
        var last = oneDay && info && info.price.last != null ? info.price.last : close[close.length - 1], moved = base ? (last / base - 1) * 100 : 0, way = I.trend(moved);
        var weekly = bars.interval === "1wk", series = [{ name: "Price", color: way === "flat" ? "ink" : way, width: 1.8, values: close, area: true }];
        if (daily && layers.indexOf("50-day average") >= 0 && bars.ma50.some(function (v) { return v != null; })) series.push({ name: weekly ? "10-week average" : "50-day average", color: "accent", width: 1.3, values: bars.ma50 });
        if (daily && layers.indexOf("200-day average") >= 0 && bars.ma200.some(function (v) { return v != null; })) series.push({ name: weekly ? "40-week average" : "200-day average", color: "faint", width: 1.3, dash: "5 4", values: bars.ma200 });
        var volume = layers.indexOf("Volume") >= 0 && bars.volume.some(function (v) { return v > 0; }) ? bars.volume : null;
        period.textContent = I.pct(moved) + " " + bars.words;
        period.className = "period " + way;
        chart.show({ times: bars.t, range: bars.asked, interval: bars.interval, height: 430, series: series, volume: volume, base: before, baseText: before != null ? "Previous close" : null,
          label: symbol + " price chart, " + bars.words + ": " + I.pct(moved), y: I.axis.price,
          tip: function (i) {
            return [I.stamp(bars.t[i], bars.interval), I.price(close[i]) + "   " + I.pct((close[i] / base - 1) * 100), volume && volume[i] ? "Volume " + I.big(volume[i]) : null].filter(Boolean);
          } });
      }
      function picture() { chart.picture((info ? info.name : symbol) + " (" + symbol + ")", [price.textContent, period.textContent].join("  ·  ")); }

      function loadNews() {
        I.recent("stock/" + encodeURIComponent(symbol) + "/news", 600, { signal: page.signal }).then(function (d) {
          if (!page.live()) return;
          if (!d.stories.length) return I.fill(news, h("p.muted", "No recent finance stories about " + (d.names[0] || symbol) + " were found."));
          I.fill(news, d.stories.map(function (s) { return I.story(s); }), h("p.small.faint", d.followed + " from the 24 followed outlets, with bias ratings · " + d.others + " from other websites · finance stories only"));
          var spot = earn.querySelector(".coverage");
          if (spot && d.earnings_story) I.fill(spot, I.outside(d.earnings_story.link, d.earnings_story.title, "strong"), h("span.small.faint", " " + I.sourceName(d.earnings_story)));
        }).catch(function (e) { if (e.name !== "AbortError" && page.live()) I.fill(news, I.trouble(e, loadNews)); });
      }

      loadInfo();
      loadChart();
      return { close: function () { chart.close(); unwatch.forEach(function (f) { f(); }); }, picture: picture, back: "/markets",
               refresh: function () { I.forget(); loadInfo(); loadChart(); loadNews(); }, step: function (n) { step(root, n); } };
    }
  };

  function drawEarnings(box, d) {
    var e = d.earnings;
    box.hidden = !e;
    if (!e) return;
    var kids = [h("h2.serif", "Latest Earnings")], next = e.next, days = next ? I.daysUntil(dayIn(next.date)) : null, when = next && dayWords(next.date);
    if (next && days <= 7) kids.push(h("div.soon", h("strong", "Earnings report " + (next.expected ? "expected " : "") + I.inDays(days)), h("span", when + (next.time ? " · " + next.time : "")),
      next.estimate != null && h("span.muted", "Analysts expect " + I.money(next.estimate) + " a share")));
    if (e.last) {
      var l = e.last;
      kids.push(h("p.reported", h("span.small.muted", "Reported " + I.shortDate(l.date)), h("span.rate." + (l.rating || "none"), l.word + (l.surprise == null ? "" : " " + I.pct(l.surprise, 1)))));
      kids.push(h("dl.stats", h("div", h("dt", "Per share"), h("dd", I.money(l.eps), l.estimate != null && h("small", " vs " + I.money(l.estimate) + " expected"))),
        l.revenue && h("div", h("dt", "Revenue"), h("dd", "$" + I.big(l.revenue), l.revenue_growth != null && h("small", " " + I.pct(l.revenue_growth, 1) + " in a year")))));
      kids.push(h("div.summary", h("p", l.summary), h("p.coverage")));
    }
    if (e.record.length) kids.push(h("div.record", h("span.small.muted", "Beat estimates in " + e.beats + " of the last " + e.record.length + " quarters"), h("span.squares", e.record.map(function (r) {
      return h("i.rate-" + (r.rating || "none"), { tabindex: "0", "data-tip-tap": true, "data-tip": I.shortDate(r.date) + ": " + (r.rating === "fair" ? "in line with estimates" : r.word.toLowerCase() + " by " + Math.abs(r.surprise).toFixed(1) + "%") });
    }))));
    if (next && days > 7) kids.push(h("p.small.muted", "Next report " + (next.expected ? "expected " : "") + when + ", " + I.inDays(days)));
    I.fill(box, kids);
  }
  function dayIn(iso) {                   // the date in New York of a moment
    var p = {};
    new Intl.DateTimeFormat("en-CA", { timeZone: I.eastern, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(iso)).forEach(function (x) { p[x.type] = x.value; });
    return p.year + "-" + p.month + "-" + p.day;
  }
  var weekday = I.writer({ weekday: "short", month: "short", day: "numeric" }, I.eastern);
  function dayWords(iso) { return weekday(iso); }

  function drawRatings(box, d) {
    var f = d.fundamentals;
    box.hidden = !f;
    if (!f) return;
    I.fill(box, h("div.section-head", h("div", h("h2.serif", "Fundamental Analysis"), h("p.small.muted", [d.sector, d.industry, "judged against general rules of thumb"].filter(Boolean).join(" · "))),
        h("div.tally", ["good", "fair", "weak"].map(function (r) { return h("span.rate." + r, f.counts[r] + " " + WORDS[r].toLowerCase()); }))),
      h("div.rating-grid", f.groups.map(function (g) {
        return h("div.card.pad", h("h3", g.name), g.metrics.map(function (m) {
          return h("div.metric", { tabindex: "0", "data-tip-tap": true, "data-tip": m.name + "\n" + m.about + "\n" + m.rules.map(function (r) { return WORDS[r.rating] + ": " + r.text; }).join("   ") },
            h("span", m.name), h("span.rate." + (m.rating || "none"), m.value));
        }));
      })), h("p.small.muted.spread", h("button.text-button", { type: "button", onclick: I.dialogs.criteria }, "How is each value judged? →"), h("span", "Point at or tap any value for what it means. Educational only, not financial advice.")));
  }

  // ------------------------------------------------------------------------------------------ comparing ----
  I.pages.compare = {
    title: "Compare stocks side by side",
    open: function (root, _, page) {
      var asked = new URLSearchParams(location.search), RANGES = ["1M", "6M", "YTD", "1Y", "5Y"], turn = 0;
      var symbols = (asked.get("symbols") || I.keep.setting("compare", "AAPL,MSFT,GOOGL")).toUpperCase().split(",").filter(function (s) { return /^[\^A-Z0-9.\-=]{1,12}$/.test(s); }).slice(0, 5);
      var range = RANGES.indexOf(asked.get("range")) >= 0 ? asked.get("range") : "1Y";
      var find = finder("Add a symbol to compare", "Add", add), tags = h("div.tags"), place = h("div"), chart = I.lineChart(place), table = h("div.card.table-scroll.compare-table", I.waiting(10, 16));
      I.add(root, [h("a.strong.back", { href: "/markets" }, "← Market overview"),
        I.pageHead("Compare", "Up to 5 stocks, ETFs or crypto: percent change over the period, and key numbers side by side.", [find.form, find.say]),
        h("div.tools", I.chips(RANGES, range, function (v) { range = v; load(); }, "Period"), h("div.tools-right", tags, I.camera(picture))), place, table]);

      function add(symbol) {
        if (symbols.indexOf(symbol) >= 0) return;
        if (symbols.length >= 5) { find.say.textContent = "You can compare up to 5 at once. Remove one first."; return; }
        symbols.push(symbol);
        load();
      }
      function picture() { chart.picture(symbols.join(", "), "Percent change, " + C.rangeWords[range]); }
      function load() {
        var mine = ++turn;
        history.replaceState({}, "", "/compare?symbols=" + encodeURIComponent(symbols.join(",")).replace(/%2C/g, ",") + "&range=" + range);
        I.keep.change("compare", symbols.join(","));
        I.fill(tags, symbols.map(function (s, i) {
          return h("span.tag", h("i", { style: { background: COMPARE_COLORS[i] } }), h("a", { href: I.stockPath(s) }, s), h("button.icon-button", { type: "button", "aria-label": "Remove " + s, onclick: function () {
            symbols = symbols.filter(function (x) { return x !== s; });
            load();
          } }, I.icon("close", 14)));
        }));
        if (!symbols.length) { chart.message("Add a stock above to start comparing."); I.fill(table); return; }
        chart.busy();
        Promise.all(symbols.map(function (s) {
          var path = encodeURIComponent(s);
          return Promise.all([I.recent("history/" + path + "?range=" + range, 600, { signal: page.signal }), I.recent("stock/" + path, 300, { signal: page.signal })])
            .then(function (r) { return { symbol: s, bars: r[0], info: r[1] }; }).catch(function (e) { if (e.name === "AbortError") throw e; return { symbol: s, error: e }; });
        })).then(function (rows) {
          if (mine !== turn || !page.live()) return;
          var good = rows.filter(function (r) { return r.bars; }), bad = rows.filter(function (r) { return !r.bars; });
          find.say.textContent = bad.length ? "Couldn't load " + bad.map(function (r) { return r.symbol; }).join(", ") + ". " + bad[0].error.message : "";
          if (!good.length) { chart.message("Nothing to compare yet."); I.fill(table); return; }
          draw(good);
        }).catch(function (e) { if (e.name !== "AbortError") throw e; });
      }
      function draw(rows) {
        // line the symbols up by date, from the first day they all have a price
        var days = {}, columns = rows.map(function (r) {
          var by = {};
          r.bars.t.forEach(function (t, i) { var d = Math.floor((t - 18000) / 86400) + (r.info.type === "CRYPTOCURRENCY" ? 1 : 0); by[d] = r.bars.close[i]; days[d] = days[d] || t; });
          return by;
        });
        var stock = rows.findIndex(function (r) { return r.info.type !== "CRYPTOCURRENCY"; });
        var order = Object.keys(stock >= 0 ? columns[stock] : days).map(Number).sort(function (a, b) { return a - b; }), held = columns.map(function () { return null; }), lines = columns.map(function () { return []; }), times = [];
        order.forEach(function (d) {
          columns.forEach(function (by, n) { if (by[d] != null) held[n] = by[d]; });
          if (held.some(function (v) { return v == null; })) return;
          times.push(days[d]);
          held.forEach(function (v, n) { lines[n].push(v); });
        });
        if (times.length < 2) return chart.message("These don't share enough days to compare over this period.");
        var series = rows.map(function (r, n) {
          var values = lines[n].map(function (v) { return (v / lines[n][0] - 1) * 100; });
          return { name: r.symbol, color: COMPARE_COLORS[symbols.indexOf(r.symbol)], width: 1.9, values: values, note: I.pct(values[values.length - 1], 1) };
        });
        chart.clear();
        chart.show({ times: times, range: range, interval: "1d", height: 390, base: 0, series: series, legend: true, label: "Percent change of " + symbols.join(", ") + ", " + C.rangeWords[range],
          y: I.axis.pct, tip: function (i) { return [I.stamp(times[i], "1d")].concat(series.map(function (s) { return { color: s.color, text: s.name + "  " + I.pct(s.values[i], 1) }; })); } });
        var ROWS = ["Price", "Today", "Period change", "Market cap", "P/E (TTM)", "Forward P/E", "Profit margin", "Revenue growth", "Debt / Equity", "Dividend yield", "Beta", "Fundamentals"];
        I.fill(table, h("table.data.compare", h("thead", h("tr", h("th", { scope: "col" }, ""), rows.map(function (r) {
          return h("th.number", { scope: "col" }, h("a", { href: I.stockPath(r.symbol) }, r.symbol), h("small", r.info.name));
        }))), h("tbody", ROWS.map(function (row) {
          return h("tr", h("th", { scope: "row" }, row), rows.map(function (r, n) {
            var p = r.info.price, c = r.info.compare[row], f = r.info.fundamentals;
            if (row === "Price") return h("td.number", I.price(p.last));
            if (row === "Today") return h("td.number", h("span." + I.trend(p.pct), I.pct(p.pct)));
            if (row === "Period change") { var v = series[n].values[series[n].values.length - 1]; return h("td.number", h("b." + I.trend(v), I.pct(v))); }
            if (row === "Fundamentals") return h("td.number", f ? h("span.tally", ["good", "fair", "weak"].map(function (k) { return h("span.rate." + k, f.counts[k]); })) : "—");
            return h("td.number", c && c.rating ? h("span.rate." + c.rating, c.value) : c ? c.value : "—");
          }));
        }))));
      }
      load();
      return { close: chart.close, back: "/markets", picture: picture, refresh: function () { I.forget(); load(); }, step: function (n) { step(root, n); } };
    }
  };
})();
