// Home: today's brief, the market snapshot, The Milton Review's latest articles and today's movers.
(function () {
  "use strict";
  var I = window.Insight, C = I.C, h = I.h;

  I.quoteText = function (card) {         // value, change and direction, written for the kind of thing it is
    var way = I.trend(card.change);
    if (card.last == null) return { value: "—", change: " ", trend: "flat" };
    if (card.kind === "yield") return { value: card.last.toFixed(2) + "%", change: I.sign(card.change) + Math.abs(card.change * 100).toFixed(1) + " bp", trend: way };
    return { value: (card.kind === "usd" ? "$" : "") + I.price(card.last), change: I.change(card.change) + "  (" + I.pct(card.pct) + ")", trend: way };
  };

  function snapshotCard(card) {
    var t = I.quoteText(card);
    return h("a.card.link-card", { href: I.stockPath(card.symbol) },
      h("span.card-top", h("span.eyebrow", card.label), h("span.symbol", card.symbol)),
      h("span.card-value", t.value), h("span.card-change." + t.trend, t.change), I.spark(card.spark || [], t.trend));
  }
  function emptyCard(item) {
    return h("div.card", { "aria-hidden": "true" }, h("span.card-top", h("span.eyebrow", item[0]), h("span.symbol", item[1])), h("span.card-value", "—"),
             h("span.card-change", " "), h("span.spark"));
  }

  function article(a) {
    var minute = a.author || "The Milton Review";
    return I.outside(a.link, [
      h("span.article-image", a.image && h("img", { src: a.image, alt: "", loading: "lazy", referrerpolicy: "no-referrer", onerror: function (e) { e.target.remove(); } })),
      h("span.article-text",
        h("span.by", h("span.initial", { "aria-hidden": "true" }, minute.charAt(0).toUpperCase()), h("span", h("b", minute), a.date && h("small", I.shortDate(a.date)))),
        h("strong.article-title", a.title), h("span.article-summary", a.summary))
    ], "card link-card article");
  }

  I.pages.home = {
    title: "Free stock market app from The Milton Review",
    open: function (root, _, page) {
      document.title = C.pages[0].title;
      var date = h("h2.brief-date", " "), brief = h("p.brief-text", "Gathering today's numbers…");
      var updated = h("p.updated", { role: "status" }, "Loading…"), notice = h("p.notice", { hidden: true });
      var grid = h("div.snapshot-grid", C.snapshot.map(emptyCard)), articles = h("div.article-grid.latest", [1, 2, 3].map(function () { return h("div.card.article", I.waiting(5)); }));
      var movers = h("div.movers"), kind = "day_gainers", mine = h("div.your-list");

      I.add(root, [
        h("section.hero",
          h("div", h("h1", "Insight", h("br"), "by Milton"),
            h("p.lead", "Market data, economic signals and clear summaries for the curious reader. A companion to The Milton Review."),
            h("p.hero-buttons", h("a.button", { href: "/markets" }, "Explore Markets"), I.outside(C.links.site, "Read The Milton Review", "button button-ghost"))),
          h("aside.brief", { "aria-labelledby": "brief-title" }, h("p.eyebrow.accent", { id: "brief-title" }, "Today's brief"), date,
            h("p.market-status", h("span.dot", { "data-market": "dot" }), h("span", { "data-market": "text" }, " ")), h("hr"), brief, h("p", h("a.strong", { href: "/markets" }, "Open the full market view →")))),
        h("section", { "aria-labelledby": "snapshot-title" }, h("div.section-header", h("h2.display", { id: "snapshot-title" }, "Market Snapshot"), updated), notice, grid),
        mine,
        h("section", { "aria-labelledby": "insights-title" }, h("div.section-header", h("h2.display", { id: "insights-title" }, "Featured Insights"),
          I.outside(C.links.blog, "View all posts →", "strong")), articles),
        h("section.movers-row", h("div.card.pad", h("div.card-head", h("h2.serif", "Today's Movers"),
          I.chips([["Gainers", "day_gainers"], ["Losers", "day_losers"], ["Most Active", "most_actives"]], kind, function (v) { kind = v; loadMovers(); }, "Which stocks")), movers),
          h("aside.brief.about-milton", h("div", h("p.eyebrow.accent", "The Milton Review"), h("h2.serif", "Economics in plain English"),
            h("p", "One complicated topic per article, explained so anyone can follow the news. New articles arrive by email."),
            h("p", I.outside(C.links.site + "/#newsletter", "Subscribe", "button"))),
            h("div", h("h3", "Also on Windows"), h("p", "The same seven pages in a free desktop app. It needs no browser, and a price alert can pop up even while it's minimized."),
              h("p", I.outside(C.links.insight, "Get the Windows app →", "strong"))))),
        h("section.card.pad.idea-box", h("div", h("h2.serif", "Have an idea?"), h("p.muted", "Suggest a feature, report something that isn't working, or tell us what you'd like to read about. Every message goes straight to The Milton Review.")), I.dialogs.ideaForm()),
        quoteBand(page)
      ]);

      function show(data) {
        I.fill(grid, data.cards.map(snapshotCard));
        date.textContent = data.date;
        brief.textContent = data.brief;
        updated.className = "updated";
        updated.textContent = (data.stale ? "Numbers from " : "Updated ") + I.when(data.as_of);
        notice.hidden = !data.notice;
        notice.textContent = data.notice || "";
      }
      function load() {
        I.api("snapshot", { signal: page.signal }).then(function (data) {
          if (!page.live()) return;
          show(data);
          page.again(I.pace(data.refresh_seconds), load);
        }).catch(function (e) {
          if (e.name === "AbortError" || !page.live()) return;
          updated.className = "updated is-problem";
          updated.textContent = e.message;
          page.again(e.retry || 30, load);
        });
      }
      function loadMovers() {
        var asked = kind;
        I.fill(movers, I.waiting(7, 15));
        I.recent("movers?kind=" + kind, 300, { signal: page.signal }).then(function (data) {
          if (asked !== kind || !page.live()) return;
          I.fill(movers, data.rows.length ? data.rows.slice(0, 7).map(function (m) {
            return h("a.mover", { href: I.stockPath(m.symbol) }, h("strong", m.symbol), h("span.muted", m.name), h("span.num", I.price(m.price)), I.pill(m.pct));
          }) : h("p.muted", "Nothing to show yet today."));
        }).catch(function (e) { if (e.name !== "AbortError" && page.live()) I.fill(movers, I.trouble(e, loadMovers)); });
      }

      load();
      loadMovers();
      I.recent("articles", 1800, { signal: page.signal }).then(function (data) {
        if (page.live()) I.fill(articles, data.articles.slice(0, 3).map(article));
      }).catch(function (e) { if (e.name !== "AbortError" && page.live()) I.fill(articles, I.trouble(e)); });
      return { refresh: function () { I.forget(); load(); loadMovers(); } };
    }
  };

  // Lines from investors and economists, a new one every 12 seconds unless someone is reading it.
  function quoteBand(page) {
    var order = C.quotes.slice().sort(function () { return Math.random() - 0.5; }), at = 0, still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    var text = h("p"), who = h("footer"), band = h("blockquote.quote-band", text, who), held = false;
    function next() { text.textContent = "“" + order[at][0] + "”"; who.textContent = "— " + order[at][1]; at = (at + 1) % order.length; }
    next();
    band.addEventListener("pointerenter", function () { held = true; });
    band.addEventListener("pointerleave", function () { held = false; });
    var timer = still ? null : setInterval(function () { if (!page.live()) clearInterval(timer); else if (!held && !document.hidden) next(); }, 12000);
    return band;
  }
})();
