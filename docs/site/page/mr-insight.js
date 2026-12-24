/* The Insight page (/insight): puts the page's content (#mr-in, written above this script) in place of the old
   box, follows the site's light and dark mode, and runs the color themes, the seven pages and the live prices. */
(function () {
  var D = document, R = D.documentElement, P = D.getElementById("mr-in"), W = window, t = 0;
  if (!P) return;
  if (W.__mrIn || !/^\/insight\/?$/.test(location.pathname)) { P.remove(); return; }
  W.__mrIn = true;
  var APP = "https://insight-by-milton.onrender.com/", M = "https://static.wixstatic.com/media/6845a4_", IDS = {/*IDS*/};
  var SMALL = W.matchMedia("(max-width:760px)");
  function all(q, f) { Array.prototype.forEach.call(P.querySelectorAll(q), f); }
  function dark() { return R.classList.contains("mr-dark"); }

  /* Wix redraws its sections now and then, so the page is put back whenever it has been taken out. */
  function place() {
    var host = D.querySelector("main section");
    if (!host || P.parentNode === host) return;
    R.setAttribute("data-mr-in", "");
    host.appendChild(P);
  }

  /* pictures: a light and a dark one, and on phones a picture of the app on a phone */
  function address(name) {
    name += dark() ? "-dark" : "";
    return W.__inPics ? W.__inPics + name + ".webp" : M + IDS[name] + "~mv2.webp";
  }
  function pictures() {
    all("img[data-k]", function (i) {
      var small = SMALL.matches && i.dataset.s, u = address(small || i.dataset.k);
      if (i.getAttribute("src") === u) return;
      if (small) { i.removeAttribute("width"); i.removeAttribute("height"); }
      if (!i.complete || !i.getAttribute("src")) { i.src = u; return; }
      var next = new Image();                           /* fetched first, so the picture never goes blank */
      next.onload = next.onerror = function () { i.src = u; };
      next.src = u;
    });
  }

  /* color themes */
  var looks = P.querySelector(".in-looks"), hero = P.querySelector(".in-pic img");
  "Milton D47A5D,Ocean 2E6F9E,Forest 3C7A57,Plum 7B4B94,Rose C2476D,Gold C08A2B,Graphite 5F7183,High contrast 0B4FC4".split(",").forEach(function (s, n) {
    var b = D.createElement("button"), name = s.slice(0, -7), key = name.toLowerCase().replace(" ", "-");
    b.type = "button";
    b.title = name;
    b.setAttribute("aria-label", name);
    b.setAttribute("aria-pressed", !n);
    b.style.setProperty("--c", "#" + s.slice(-6));
    b.onclick = function () {
      all(".in-looks button", function (o) { o.setAttribute("aria-pressed", o === b); });
      hero.dataset.k = "hero-" + key;
      hero.dataset.s = "phone-" + key;
      pictures();
    };
    looks.appendChild(b);
  });

  /* the seven pages: one open at a time */
  all(".in-tabs button", function (b) {
    var box = b.parentNode.parentNode;
    b.type = "button";
    b.setAttribute("aria-expanded", box.classList.contains("on"));
    b.onclick = function () {
      all(".in-tabs>div", function (o) {
        o.classList.toggle("on", o === box);
        o.querySelector("button").setAttribute("aria-expanded", o === box);
      });
    };
  });

  /* The Windows file only helps on Windows, so elsewhere the button leads to the section about it. */
  P.querySelector("[data-win]").onclick = function (e) {
    var to = P.querySelector("#windows");
    if (!/Windows/.test(navigator.userAgent)) e.preventDefault();
    to.scrollIntoView({ behavior: W.matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
    to.focus({ preventScroll: true });
  };

  /* Live prices. Asking for them also wakes the app's server, so it is ready when someone opens the app. */
  var live = P.querySelector(".in-live"), list = live.querySelector("ul"), say = live.querySelector("p"), rows = [];
  function add(tag, to, text) { var e = D.createElement(tag); e.textContent = text; to.appendChild(e); return e; }
  "S&P 500,Dow Jones,Nasdaq,Russell 2000,10-Yr Treasury,Gold,Crude Oil,Bitcoin".split(",").forEach(function (n) {
    var li = add("li", list, "");
    add("span", li, n);
    rows.push([add("b", li, "..."), add("i", li, "...")]);
  });
  live.hidden = false;
  function num(v, d) { return Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function prices() {
    var slow = setTimeout(function () { say.textContent = "Waking the app up. The first prices can take a minute."; }, 3000);
    fetch(APP + "api/snapshot").then(function (r) { if (!r.ok) throw r; return r.json(); }).then(function (d) {
      d.cards.forEach(function (c, n) {
        var y = c.kind === "yield", up = c.change > 0, sign = up ? "+" : c.change < 0 ? "-" : "";
        if (!rows[n]) return;
        rows[n][0].textContent = (c.kind === "usd" ? "$" : "") + num(c.last, 2) + (y ? "%" : "");
        rows[n][1].textContent = sign + (y ? num(c.change * 100, 1) + " bp" : num(c.pct, 2) + "%");
        rows[n][1].className = c.change ? up ? "up" : "down" : "";
      });
      say.textContent = d.market.text + ". Prices from Yahoo Finance can be late.";
    }).catch(function () {
      say.textContent = "The prices couldn't be loaded just now. You can see them in the app.";
    }).then(function () { clearTimeout(slow); });
  }

  place();
  pictures();
  prices();
  if (SMALL.addEventListener) SMALL.addEventListener("change", pictures);
  new MutationObserver(pictures).observe(R, { attributes: true, attributeFilter: ["class"] });
  new MutationObserver(function () { clearTimeout(t); t = setTimeout(place, 50); }).observe(D.body, { childList: true, subtree: true });
  if (location.hash === "#windows") setTimeout(function () { P.querySelector("#windows").scrollIntoView(); }, 600);
})();
