// Calendar: Fed meetings and economic reports for everyone, earnings and dividends for your own stocks.
(function () {
  "use strict";
  var I = window.Insight, h = I.h;
  var KINDS = { earnings: "Earnings", dividend: "Dividend", fed: "The Fed", economy: "Economy" };
  var longDay = I.writer({ weekday: "long", month: "long", day: "numeric" }), shortDay = I.writer({ weekday: "short", month: "short", day: "numeric" });

  I.pages.calendar = {
    open: function (root, _, page) {
      var show = "", result = null, list = h("div.events", I.waiting(12, 16)), next = h("div", I.waiting(5, 18)), about = h("p.small.muted");
      I.add(root, [I.pageHead("Calendar", "Earnings, dividends, Fed meetings and key economic reports for the next four months."),
        h("div.tools", I.chips([["All", ""], ["Earnings", "earnings"], ["Dividends", "dividend"], ["The Fed", "fed"], ["Economy", "economy"]], show, function (v) { show = v; draw(); }, "Kind of event")),
        h("div.calendar-grid", h("section", list), h("aside", h("div.card.pad", h("h2.serif", "Coming Up"), next), h("div.brief", h("h2.serif", "About these dates"), about)))]);

      function mine() {
        var have = {};
        return I.keep.get("portfolio").concat(I.keep.get("watchlist")).map(function (x) { return x.symbol; }).filter(function (s) { return have[s] ? false : (have[s] = true); }).slice(0, 40);
      }
      function row(e) {
        var inside = [h("span.kind." + e.type, KINDS[e.type]), h("span.event-text", h("strong", e.title), e.detail && h("small", e.detail)), h("span.small.muted", e.time)];
        return e.symbol ? h("a.event", { href: I.stockPath(e.symbol) }, inside) : h("div.event", inside);
      }
      function draw() {
        if (!result) return;
        var events = result.events.filter(function (e) { return !show || e.type === show; }), day = null;
        I.fill(list, events.length ? events.slice(0, 200).map(function (e) {
          var head = null;
          if (e.date !== day) {
            day = e.date;
            head = h("h2.event-day", longDay(I.day(e.date)), h("small", I.inDays(I.daysUntil(e.date))));
          }
          return [head, row(e)];
        }) : h("p.muted.empty-line", show === "earnings" || show === "dividend" ? ["Nothing scheduled for the stocks you follow. ", h("a", { href: "/watchlist" }, "Add some to your watchlist"), " to see their dates here."] : "Nothing scheduled in this category for the next few months."));
        var today = I.today(), now = I.minutesNow();
        function over(e) {                // today's report, already out
          var at = /^(\d+):(\d+) ([AP])M/.exec(e.time || "");
          return e.date === today && at && now > at[1] % 12 * 60 + +at[2] + (at[3] === "P" ? 720 : 0);
        }
        var picks = [["fed", "Fed decision"], ["Consumer Price", "Inflation (CPI)"], ["Jobs report", "Jobs report"], ["GDP", "GDP"], ["earnings", "Next earnings"]].map(function (p) {
          var e = result.events.find(function (x) { return (x.type === p[0] || x.title.indexOf(p[0]) === 0) && !over(x); });
          return e && h("div.next-row", h("strong", p[1]), h("span", shortDay(I.day(e.date)), h("small", e.type === "earnings" ? e.title.replace(/ earnings$/, "") + ", " + I.inDays(I.daysUntil(e.date)) : I.inDays(I.daysUntil(e.date)))));
        }).filter(Boolean);
        I.fill(next, picks.length ? picks : h("p.muted", "Nothing yet."));
        about.textContent = "Earnings and dividends are shown for the " + mine().length + " stocks in your watchlist and portfolio. Fed meetings come from the Federal Reserve; CPI and jobs reports from the Bureau of Labor Statistics; " +
          "GDP and PCE inflation from the Bureau of Economic Analysis; retail sales from the Census Bureau. Times are Eastern." + (result.failed.length ? " Couldn't reach: " + result.failed.join(", ") + "." : "");
      }
      function load() {
        I.recent("calendar?symbols=" + encodeURIComponent(mine().join(",")), 900, { signal: page.signal }).then(function (d) {
          if (!page.live()) return;
          result = d;
          I.events = d.events;
          draw();
        }).catch(function (e) { if (e.name !== "AbortError" && page.live() && !result) I.fill(list, I.trouble(e, load)); });
      }
      load();
      var off = [I.keep.watch("watchlist", load), I.keep.watch("portfolio", load)];
      return { close: function () { off.forEach(function (f) { f(); }); }, refresh: function () { I.forget(); load(); } };
    }
  };
})();
