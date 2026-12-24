// Bond Market: the Treasury yield curve today, a month ago and a year ago, and what it is saying.
(function () {
  "use strict";
  var I = window.Insight, C = I.C, h = I.h;
  function bp(a, b) { return (a - b) * 100; }
  function signed(v) { v = Math.round(v); return v ? I.sign(v) + Math.abs(v) + " bp" : "0 bp"; }
  function onTheDay(v) { return Math.round(v) ? signed(v) + " on the day" : "No change on the day"; }

  I.pages.bonds = {
    title: "Treasury yield curve today, explained",
    open: function (root, _, page) {
      var asof = h("p.small.faint", { role: "status" }, "Loading Treasury data…"), cards = h("div.index-grid", ["10-Year Yield", "2-Year Yield", "2s10s Spread", "3M–10Y Spread"].map(function (n) { return card(n, "—", null, " "); }));
      var curvePlace = h("div"), curve = I.lineChart(curvePlace), spreadPlace = h("div"), spreads = I.lineChart(spreadPlace), table = h("div", I.waiting(11, 15)), summary = h("p.lead", " ");
      function pictureOfCurve() { curve.picture("U.S. Treasury yield curve", asof.textContent); }
      I.add(root, [I.pageHead("Bond Market", "The U.S. Treasury par yield curve, straight from treasury.gov and updated each business day."), asof, cards,
        h("div.bond-grid", h("section", h("div.section-head", h("div", h("h2.serif", "The Yield Curve"), h("p.small.muted", "Today compared with one month and one year ago")), I.camera(pictureOfCurve)), curvePlace),
          h("aside.card.pad", h("h2.serif", "Yields by Maturity"), table)),
        h("section", h("div.section-head", h("div", h("h2.serif", "Recession Watch"), h("p.small.muted", "The gap between long and short Treasury yields. Below zero, the curve is inverted.")),
          I.camera(function () { spreads.picture("Treasury spreads: 10Y – 2Y and 10Y – 3M", "Source: U.S. Treasury"); })), spreadPlace),
        h("section.brief.explain", h("p.eyebrow.accent", "What the curve is saying"), summary,
          h("p", "The yield curve plots what the U.S. government pays to borrow for different lengths of time. Normally, lenders demand more to tie money up for longer, so the curve slopes upward. When short-term yields rise above long-term ones the curve “inverts”, a sign that investors expect the Federal Reserve to cut rates because growth is slowing."),
          h("p", "Inversions of the 2-year/10-year and 3-month/10-year spreads have come before most U.S. recessions since the 1970s, though the lag has ranged from months to years, and a normal curve doesn't rule a recession out."))]);

      function card(name, value, tag, note, way) {
        return h("div.card", h("span.eyebrow", name), h("span.card-value", value), h("span.card-change", { class: way }, tag && h("span.rate." + (tag === "Normal" ? "good" : "weak"), tag), h("span", { class: tag && "muted" }, note)));
      }
      function draw(d) {
        var n = d.dates.length - 1, y = d.yields, today = d.dates[n];
        function back(days) {               // the last business day at least this many days ago
          var limit = new Date(I.day(today) - days * 86400000), i = n;
          while (i >= 0 && I.day(d.dates[i]) > limit) i--;
          return i;
        }
        var month = back(30), year = back(365), ten = y["10Y"], two = y["2Y"], three = y["3M"];
        asof.textContent = "As of " + I.shortDate(I.day(today)) + " · Source: U.S. Department of the Treasury";
        var s2 = bp(ten[n], two[n]), s3 = bp(ten[n], three[n]), t = bp(ten[n], ten[n - 1]), w = bp(two[n], two[n - 1]);
        I.fill(cards, card("10-Year Yield", ten[n].toFixed(2) + "%", null, onTheDay(t), I.trend(Math.round(t))), card("2-Year Yield", two[n].toFixed(2) + "%", null, onTheDay(w), I.trend(Math.round(w))),
          card("2s10s Spread", signed(s2), s2 >= 0 ? "Normal" : "Inverted", onTheDay(s2 - bp(ten[n - 1], two[n - 1]))), card("3M–10Y Spread", signed(s3), s3 >= 0 ? "Normal" : "Inverted", onTheDay(s3 - bp(ten[n - 1], three[n - 1]))));
        function at(i) { return i < 0 ? null : C.maturities.map(function (m) { return y[m][i]; }); }
        var lines = [["Today", n, "ink", 2.3, null, 4.2], ["1 month ago", month, "accent", 1.5, "6 4", 3], ["1 year ago", year, "faint", 1.5, "2 4", 3]].filter(function (l) { return l[1] >= 0; });
        curve.clear();
        curve.show({ labels: C.maturities, axis: "left", height: 400, roomAbove: 0.16, legend: true, label: "Treasury yields from 1 month to 30 years on " + I.shortDate(I.day(today)),
          y: I.axis.yield, series: lines.slice().reverse().map(function (l) {
            return { name: l[0], note: I.shortDate(I.day(d.dates[l[1]])), noteClass: "plain", color: l[2], width: l[3], dash: l[4], dots: l[5], values: at(l[1]),
                     print: l[1] === n && function (i, wide) { return wide > 460 || /^(3M|2Y|10Y|30Y)$/.test(C.maturities[i]); } };
          }), tip: function (i) { return [C.maturities[i].replace("M", " months").replace("Y", " years").replace("1 months", "1 month").replace("1 years", "1 year")].concat(lines.map(function (l) { return { color: l[2], text: l[0] + "  " + (at(l[1])[i] == null ? "—" : at(l[1])[i].toFixed(2) + "%") }; })); } });
        I.fill(table, h("table.data.tight", h("thead", h("tr", h("th", { scope: "col" }, h("span.hidden", "Maturity")), ["Today", "1 mo. change", "1 yr. change"].map(function (x) { return h("th.number", { scope: "col" }, x); }))),
          h("tbody", C.maturities.map(function (m) {
            var now = y[m][n];
            if (now == null) return null;
            return h("tr", h("th", { scope: "row" }, m), h("td.number", h("b", now.toFixed(2) + "%")), [month, year].map(function (i) {
              var then = i >= 0 ? y[m][i] : null, change = then == null ? null : bp(now, then);
              return h("td.number", change == null ? "—" : h("span." + I.trend(Math.round(change)), signed(change)));
            }));
          }))));
        var times = [], a = [], b = [];
        d.dates.forEach(function (day, i) { if (ten[i] != null && two[i] != null && three[i] != null) { times.push(Date.parse(day + "T12:00:00Z") / 1000); a.push(bp(ten[i], two[i])); b.push(bp(ten[i], three[i])); } });
        spreads.clear();
        spreads.show({ times: times, range: "2Y", interval: "1d", axis: "left", height: 310, base: 0, legend: true, label: "The 10-year yield minus the 2-year and 3-month yields since " + I.shortDate(I.day(d.dates[0])),
          y: signed, series: [{ name: "10Y – 2Y", note: signed(a[a.length - 1]), color: "ink", width: 1.8, values: a, zero: true }, { name: "10Y – 3M", note: signed(b[b.length - 1]), color: "accent", width: 1.5, values: b }],
          tip: function (i) { return [I.stamp(times[i], "1d"), { color: "ink", text: "10Y – 2Y  " + signed(a[i]) }, { color: "accent", text: "10Y – 3M  " + signed(b[i]) }]; } });
        var shape = s2 > 25 && s3 > 25 ? "upward sloping" : s2 < 0 && s3 < 0 ? "inverted" : "fairly flat";
        summary.textContent = "The curve is " + shape + ". The 10-year Treasury yields " + ten[n].toFixed(2) + "%, " + Math.abs(Math.round(s2)) + " bp " + (s2 >= 0 ? "above" : "below") + " the 2-year and " + Math.abs(Math.round(s3)) + " bp " + (s3 >= 0 ? "above" : "below") + " the 3-month bill.";
      }
      function load() {
        curve.busy(); spreads.busy();
        I.recent("treasury", 1800, { signal: page.signal }).then(function (d) { if (page.live()) draw(d); }).catch(function (e) {
          if (e.name === "AbortError" || !page.live()) return;
          asof.textContent = "Treasury data isn't available right now.";
          curve.message(e.message); spreads.message(""); I.fill(table);
          page.again(e.retry || 60, load);
        });
      }
      load();
      return { close: function () { curve.close(); spreads.close(); }, refresh: function () { I.forget(); load(); }, picture: pictureOfCurve };
    }
  };
})();
