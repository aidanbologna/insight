// News: headlines from 24 outlets ordered from left to right, and a page about each outlet.
(function () {
  "use strict";
  var I = window.Insight, C = I.C, h = I.h;
  var OUTLETS = {}, ACCESS = { free: ["Free", "Free to read"], limited: ["Limited", "A few free articles, then a subscription"], paywall: ["Paywall", "Needs a subscription"] };
  C.outlets.forEach(function (o) { OUTLETS[o.id] = o; });
  var TOPICS = {};
  Object.keys(C.topics).forEach(function (name) {
    var words = C.topics[name];
    if (words.length) TOPICS[name] = new RegExp("(^|[^a-z0-9])(" + words.map(function (w) { return w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }).join("|") + ")(?![a-z0-9])", "i");
  });

  I.sourceName = function (s) { return s.source_name || (OUTLETS[s.source] || {}).name || ""; };
  function badge(o) { return h("span.badge", { style: { background: o.color } }, o.short); }
  function leaning(rating) { return h("span.leaning.b" + C.biasScale.indexOf(rating), rating); }
  function scale(rating) {
    var at = C.biasScale.indexOf(rating);
    return h("span.scale", { role: "img", "aria-label": "Rated " + rating, "data-tip": "AllSides rating: " + rating }, C.biasScale.map(function (b, i) { return h("i.b" + i + (i === at ? ".on" : "")); }));
  }
  function access(s) { return s.access ? h("span.access." + s.access, { title: ACCESS[s.access][1] }, ACCESS[s.access][0]) : null; }

  var opened = {};
  I.story = function (s) {
    var o = OUTLETS[s.source];
    return h("article.story", h("p.story-top", o ? [h("a.story-outlet", { href: "/news/" + o.id }, badge(o), h("b", o.name)), leaning(o.bias)] : h("b", I.sourceName(s)), h("span.faint", I.ago(s.date)), access(s)),
      h("h3", h("a" + (opened[s.link] ? ".seen" : ""), { href: s.link, target: "_blank", rel: "noopener", onclick: function (e) { opened[s.link] = true; e.currentTarget.classList.add("seen"); } }, s.title)),
      s.summary && h("p.small.muted", s.summary));
  };

  I.pages.news = {
    title: "Market news from 24 outlets with bias ratings",
    open: function (root, _, page) {
      var topic = "All", query = "", free = false, limit = 30, stories = null;
      var asked = new URLSearchParams(location.search).get("topic");
      if (asked && C.topics[asked]) topic = asked;
      if (new URLSearchParams(location.search).get("free")) free = true;
      var box = h("input.field", { type: "search", placeholder: "Filter headlines, e.g. inflation", "aria-label": "Filter headlines", oninput: function () { query = box.value.trim().toLowerCase(); limit = 30; draw(); } });
      var title = h("h2.serif", "Latest Headlines"), count = h("span.small.faint", { role: "status" }), list = h("div.stories", I.waiting(14, 14)), more = h("button.button.button-ghost", { type: "button", hidden: true, onclick: function () { limit += 30; draw(); } }, "Show more headlines");
      var counts = {}, outlets = h("div.outlets", C.outlets.map(function (o) {
        counts[o.id] = h("span.small.faint");
        return h("a.outlet-row", { href: "/news/" + o.id }, badge(o), h("span", o.name), counts[o.id], scale(o.bias));
      }));
      var milton = h("div.milton-list");
      var topics = I.chips(Object.keys(C.topics), topic, function (v) { topic = v; limit = 30; draw(); }, "Topic");
      I.add(root, [I.pageHead("News", "Headlines from " + C.outlets.length + " outlets across the political spectrum. Open a headline to read it on the publisher's site, or an outlet to learn about it.", box),
        h("div.tools", topics, I.toggles(["Free to read only"], free ? ["Free to read only"] : [], function (on) { free = !!on.length; limit = 30; draw(); }, "Reading access")),
        h("div.news-grid", h("section", h("div.section-head.ruled", title, count), list, h("p.center", more)),
          h("aside", h("div.card.pad", h("h2.serif", "Browse by Source"), h("p.small.muted", "Ordered from left to right by AllSides Media Bias Rating"), outlets, h("p.small", I.outside(C.links.allsides, "About AllSides ratings →", "strong"))),
            h("div.brief", h("div.card-head", h("h2.serif", "The Milton Review"), I.outside(C.links.blog, "Visit the site →", "strong small")), milton)))]);

      function draw() {
        if (!stories) return;
        var words = query.split(/\s+/).filter(Boolean), pattern = TOPICS[topic];
        var found = stories.filter(function (s) {
          if (free && s.access !== "free") return false;
          var text = s.title + " " + s.summary;
          if (pattern && !pattern.test(text)) return false;
          text = text.toLowerCase();
          return words.every(function (w) { return text.indexOf(w) >= 0; });
        });
        title.textContent = query ? "Results for “" + query + "”" : topic === "All" ? "Latest Headlines" : topic;
        count.textContent = "Showing " + Math.min(limit, found.length) + " of " + found.length;
        I.fill(list, found.length ? found.slice(0, limit).map(I.story) : h("p.muted.empty-line", "No headlines match. Try another word or topic."));
        more.hidden = found.length <= limit;
      }
      function load() {
        I.recent("news", 480, { signal: page.signal }).then(function (d) {
          if (!page.live()) return;
          stories = d.stories;
          C.outlets.forEach(function (o) { counts[o.id].textContent = d.counts[o.id] ? d.counts[o.id] + (d.counts[o.id] === 1 ? " story" : " stories") : "offline"; });
          draw();
          page.again(600, function () { I.forget(); load(); });
        }).catch(function (e) { if (e.name !== "AbortError" && page.live() && !stories) I.fill(list, I.trouble(e, load)); });
      }
      load();
      I.recent("articles", 1800, { signal: page.signal }).then(function (d) {
        if (page.live()) I.fill(milton, d.articles.slice(0, 6).map(function (a) { return I.outside(a.link, [h("strong", a.title), h("small", a.author + (a.date ? " · " + I.shortDate(a.date) : ""))], "milton-row"); }));
      }).catch(function () { /* the headlines are what this page is for */ });
      return { refresh: function () { I.forget(); load(); } };
    }
  };

  I.pages.outlet = {
    title: "News",
    open: function (root, id, page) {
      var o = OUTLETS[id], grid = h("div.article-grid", [1, 2, 3].map(function () { return h("div.card.article", I.waiting(5)); }));
      if (!o) return I.pages.missing.open(root);
      I.title(o.name + ": bias rating and top stories");
      I.add(root, [h("a.strong.back", { href: "/news" }, "← All news"),
        h("div.outlet-head", h("span.badge.large", { style: { background: o.color } }, o.short), h("div", h("h1.page-title", o.name), h("p", I.outside(o.site, o.site.replace("https://", "").replace("www.", "") + " ↗", "strong"), " ", o.access && access(o)))),
        h("div.outlet-grid", h("section", h("h2.serif", "About"), h("p", o.about), h("dl.stats", Object.keys(o.facts).map(function (k) { return h("div", h("dt", k), h("dd", o.facts[k])); }))),
          h("aside.card.pad", h("h2.serif", "Political Leaning"), h("p", leaning(o.bias)), h("div.wide-scale", C.biasScale.map(function (b, i) { return h("span.b" + i + (b === o.bias ? ".on" : ""), h("i"), b); })),
            h("p", C.biasMeaning[o.bias]), h("p.small.muted", "Rating: AllSides Media Bias Rating™, based on blind surveys of readers across the spectrum, editorial reviews and independent research. It describes the outlet's online news coverage, not individual articles."),
            h("p.small", I.outside(o.allsides, "See " + o.name + " on AllSides →", "strong")))),
        h("section", h("div.section-header", h("h2.display", "Top Stories"), h("p.updated", "In the order " + o.name + " features them")), grid)]);
      I.recent("news/" + id, 480, { signal: page.signal }).then(function (d) {
        if (!page.live()) return;
        I.fill(grid, d.stories.length ? d.stories.map(function (s) {
          return I.outside(s.link, [h("span.article-image", h("span.badge", { style: { background: o.color } }, o.short), s.image && h("img", { src: s.image, alt: "", loading: "lazy", referrerpolicy: "no-referrer", onerror: function (e) { e.target.remove(); } })),
            h("span.article-text", h("span.story-top", h("span.faint", I.ago(s.date)), access(s)), h("strong.article-title.sans", s.title), s.summary && h("span.article-summary", s.summary))], "card link-card article");
        }) : h("p.muted", "Couldn't load stories from " + o.name + " right now."));
      }).catch(function (e) { if (e.name !== "AbortError" && page.live()) I.fill(grid, I.trouble(e, function () { I.open(); })); });
      return { back: "/news", refresh: function () { I.forget(); I.open(true); } };
    }
  };
})();
