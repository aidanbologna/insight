// Charts, drawn here as SVG. Colours are read when a chart is drawn, so every theme works and a saved
// picture looks like the screen.
(function () {
  "use strict";
  var I = window.Insight, h = I.h, svg = I.svg;

  I.color = function (name) {
    if (!name || name.charAt(0) === "#") return name;
    return getComputedStyle(document.documentElement).getPropertyValue("--" + name).trim() || "#888888";
  };

  // --- where the lines and labels go -----------------------------------------------------------------
  I.digits = function (step) {            // how many decimals labels this far apart need
    for (var d = 0; d < 4; d++) if (Math.abs(step * Math.pow(10, d) - Math.round(step * Math.pow(10, d))) < 1e-6) return d;
    return 4;
  };
  I.axis = {                              // the wording of the numbers beside a chart
    pct: function (v, step) { return v === 0 ? "0%" : I.pct(v, I.digits(step)); },
    yield: function (v, step) { return v.toFixed(Math.max(1, I.digits(step))) + "%"; },
    price: function (v, step) {
      var d = I.digits(step);
      return v.toLocaleString("en-US", { minimumFractionDigits: d === 1 ? 2 : d, maximumFractionDigits: d === 1 ? 2 : d });
    }
  };
  function niceSteps(low, high, wanted) {         // round numbers for the axis
    var rough = (high - low) / Math.max(wanted, 1) || 1, power = Math.pow(10, Math.floor(Math.log10(rough)));
    var step = [1, 2, 2.5, 5, 10].map(function (m) { return m * power; }).reduce(function (a, b) {      // the nearest one
      return Math.abs(Math.log(b / rough)) < Math.abs(Math.log(a / rough)) ? b : a;
    }), out = [];
    for (var v = Math.ceil(low / step - 1e-9) * step; v <= high + step * 1e-6; v += step) out.push(Math.abs(v) < step * 1e-6 ? 0 : v);
    out.step = step;
    return out;
  }

  var FORMATS = {};
  function format(name, options, zone) {
    var key = name + zone;
    return FORMATS[key] || (FORMATS[key] = I.writer(options, zone));
  }
  function isDaily(interval) { return interval === "1d" || interval === "1wk"; }
  // The date under the pointer. Daily bars carry a day; bars within a day carry a time, shown for New York.
  I.stamp = function (seconds, interval) {
    var d = new Date(seconds * 1000);
    if (!isDaily(interval)) return format("minute", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }, I.eastern)(d);
    return (interval === "1wk" ? "Week of " : "") +
      format("day", { weekday: interval === "1wk" ? undefined : "short", month: "short", day: "numeric", year: "numeric" }, "UTC")(d);
  };

  function timeLabels(times, range, interval, x, room) {
    var zone = isDaily(interval) ? "UTC" : I.eastern, shift = isDaily(interval) ? 0 : -18000;
    var unit = { "1D": "hour", "5D": "day", "1M": "week", "6M": "month", "YTD": "month", "1Y": "month", "2Y": "month", "5Y": "year", "MAX": "year" }[range] || "month";
    var span = times.length ? times[times.length - 1] - times[0] : 0;
    if (unit === "year" && span < 2.5 * 365 * 86400) unit = "month";
    if (unit === "month" && span < 45 * 86400) unit = "week";
    if (unit === "week" && span < 9 * 86400) unit = "day";
    function key(t) {
      var d = new Date((t + shift) * 1000);
      if (unit === "hour") return Math.floor((t + shift) / 3600);
      if (unit === "day") return Math.floor((t + shift) / 86400);
      if (unit === "week") return Math.floor((t + shift) / 86400 / 7 + 3 / 7);      // weeks start on Monday
      return unit === "month" ? d.getUTCFullYear() * 12 + d.getUTCMonth() : d.getUTCFullYear();
    }
    var write = {
      hour: format("hour", { hour: "numeric" }, zone), day: format("dayname", { weekday: "short", day: "numeric" }, zone),
      week: format("week", { month: "short", day: "numeric" }, zone),
      month: format("month", { month: "short" }, zone),
      year: format("year", { year: "numeric" }, zone)
    }[unit];
    var marks = [], before = null;
    times.forEach(function (t, i) {
      var k = key(t);
      if (before !== null && k !== before) marks.push({ i: i, k: k });
      before = k;
    });
    if (unit === "day" && times.length) marks.unshift({ i: 0, k: key(times[0]) });
    var steps = unit === "month" ? [1, 2, 3, 4, 6, 12] : unit === "year" ? [1, 2, 5, 10, 20] : [1, 2, 3, 4, 6, 12];
    var need = { hour: 58, day: 58, week: 58, month: 50, year: 50 }[unit];
    var each = steps.find(function (s) {
      var kept = marks.filter(function (m) { return m.k % s === 0; });
      return kept.length < 2 || (x(kept[kept.length - 1].i) - x(kept[0].i)) / (kept.length - 1) >= need;
    }) || steps[steps.length - 1];
    var last = -1e9;
    return marks.filter(function (m) { return m.k % each === 0; }).map(function (m) {
      var text = write(new Date(times[m.i] * 1000)), january = unit === "month" && m.k % 12 === 0;
      return { i: m.i, text: january ? text + " ’" + String(m.k / 12).slice(-2) : text };
    }).filter(function (m) {
      var at = x(m.i);
      if (at < 16 || at > room - 16 || at - last < need * 0.8) return false;
      last = at;
      return true;
    });
  }

  // o: { times, range, interval } or { labels }; series: [{name, note, color, values, width, dash, area, dots, print(i, W)}],
  //    y(value, step) for the axis, base (a dashed line) and baseText, volume, axis "left" or "right", zero (tint above and below 0)
  function plot(o, W, H) {
    var colors = { border: I.color("border"), faint: I.color("faint"), muted: I.color("muted"), page: I.color(o.on || "bg"), volume: I.color("border") };
    var count = o.labels ? o.labels.length : o.times.length;
    var low = Infinity, high = -Infinity;
    o.series.forEach(function (s) { s.values.forEach(function (v) { if (v != null) { if (v < low) low = v; if (v > high) high = v; } }); });
    if (o.base != null) { low = Math.min(low, o.base); high = Math.max(high, o.base); }
    if (low === Infinity) { low = 0; high = 1; }
    var spread = (high - low) || Math.abs(high) * 0.02 || 1;
    low -= spread * (o.roomBelow || 0.08); high += spread * (o.roomAbove || 0.08);

    var tickCount = Math.max(3, Math.min(7, Math.round(H / 62)));
    var ticks = niceSteps(low, high, tickCount), words = ticks.map(function (v) { return o.y(v, ticks.step); });
    var side = Math.max.apply(null, words.map(function (w) { return w.length; }).concat(o.volume ? [7] : [3])) * 6.3 + 14;
    var left = o.axis === "left", x0 = left ? side : 1, x1 = left ? W - 12 : W - side, top = 10, bottom = H - 26;
    var extra = o.volume ? Math.round((bottom - top) * 0.18) : 0, floor = bottom - (extra ? extra + 10 : 0);
    var pad = o.labels ? Math.min(24, (x1 - x0) * 0.03) : 0;
    function x(i) { return count < 2 ? (x0 + x1) / 2 : x0 + pad + i * (x1 - x0 - 2 * pad) / (count - 1); }
    function y(v) { return top + (high - v) * (floor - top) / (high - low); }
    function f(n) { return Math.round(n * 10) / 10; }
    var font = { "font-size": 11, "font-family": "'Segoe UI', system-ui, Roboto, Arial, sans-serif" };
    function text(tx, ty, words_, more) { return svg("text", Object.assign({ x: f(tx), y: f(ty), fill: colors.faint }, font, more || {}), words_); }

    var root = svg("svg", { viewBox: "0 0 " + W + " " + H, width: W, height: H, xmlns: "http://www.w3.org/2000/svg" });
    ticks.forEach(function (v, n) {
      root.appendChild(svg("line", { x1: x0, x2: x1, y1: f(y(v)), y2: f(y(v)), stroke: colors.border, "stroke-width": 1 }));
      root.appendChild(text(left ? x0 - 8 : x1 + 8, y(v) + 4, words[n], { "text-anchor": left ? "end" : "start" }));
    });
    var marks = o.labels ? o.labels.map(function (t, i) { return { i: i, text: t }; }) : timeLabels(o.times, o.range, o.interval, x, x1);
    marks.forEach(function (m) { root.appendChild(text(x(m.i), H - 8, m.text, { "text-anchor": "middle" })); });

    if (o.volume) {
      var most = Math.max.apply(null, o.volume) || 1, wide = Math.max(1, (x1 - x0) / count * 0.72), bars = "";
      o.volume.forEach(function (v, i) {
        var tall = v / most * extra;
        if (tall > 0.3) bars += "M" + f(x(i)) + " " + bottom + "v-" + f(tall);
      });
      root.appendChild(svg("path", { d: bars, stroke: colors.volume, "stroke-width": f(Math.min(wide, 14)), fill: "none" }));
      root.appendChild(text(left ? x0 - 8 : x1 + 8, bottom - extra + 9, I.big(most), { "text-anchor": left ? "end" : "start" }));
      root.appendChild(svg("line", { x1: x0, x2: x1, y1: bottom, y2: bottom, stroke: colors.border }));
    }
    if (o.base != null) {
      root.appendChild(svg("line", { x1: x0, x2: x1, y1: f(y(o.base)), y2: f(y(o.base)), stroke: colors.faint, "stroke-width": 1, "stroke-dasharray": "2 3" }));
      if (o.baseText) root.appendChild(text(x0 + 4, y(o.base) - 5, o.baseText, { "font-size": 10 }));
    }

    function path(values) {
      var d = "", up = true;
      values.forEach(function (v, i) {
        if (v == null) { up = true; return; }
        d += (up ? "M" : "L") + f(x(i)) + " " + f(y(v));
        up = false;
      });
      return d;
    }
    o.series.forEach(function (s) {
      var color = I.color(s.color), first = s.values.findIndex(function (v) { return v != null; });
      if (first < 0) return;
      var last = s.values.length - 1;
      while (s.values[last] == null) last--;
      if (s.area) root.appendChild(svg("path", { d: path(s.values) + "L" + f(x(last)) + " " + floor + "L" + f(x(first)) + " " + floor + "Z", fill: color, "fill-opacity": 0.08 }));
      if (s.zero) {               // tinted green above zero and red below it
        var line = y(0), closed = path(s.values) + "L" + f(x(last)) + " " + f(line) + "L" + f(x(first)) + " " + f(line) + "Z", id = "z" + I.id();
        [["up", top, line, 0.1], ["down", line, floor, 0.16]].forEach(function (part, n) {
          var from = Math.max(top, Math.min(part[1], floor)), to = Math.max(top, Math.min(part[2], floor));
          root.appendChild(svg("clipPath", { id: id + n }, svg("rect", { x: x0, y: f(from), width: f(x1 - x0), height: f(Math.max(0, to - from)) })));
          root.appendChild(svg("path", { d: closed, fill: I.color(part[0]), "fill-opacity": part[3], "clip-path": "url(#" + id + n + ")" }));
        });
      }
      root.appendChild(svg("path", { d: path(s.values), fill: "none", stroke: color, "stroke-width": s.width || 1.6, "stroke-dasharray": s.dash || null,
                                     "stroke-linejoin": "round", "stroke-linecap": "round" }));
      if (s.dots) s.values.forEach(function (v, i) {
        if (v == null) return;
        root.appendChild(svg("circle", { cx: f(x(i)), cy: f(y(v)), r: s.dots, fill: color, stroke: colors.page, "stroke-width": 1.2 }));
        if (s.print && s.print(i, W)) root.appendChild(text(x(i), y(v) - 9, v.toFixed(2), { "text-anchor": "middle", "font-size": W < 460 ? 9 : 10, fill: colors.muted }));
      });
    });
    return { root: root, x: x, y: y, x0: x0, x1: x1, top: top, bottom: bottom, count: count, page: colors.page };
  }

  // --- a chart on the page ------------------------------------------------------------------------------
  // I.lineChart(host).show(o): o as above, plus height, label (for screen readers) and tip(i), the lines of the readout.
  I.lineChart = function (host) {
    var legend = h("div.legend"), box = h("div.chart", { tabindex: "0", role: "img" }), note = h("div.chart-note", { hidden: true });
    var o = null, p = null, cross = null, at = -1, wide = 0;
    host.appendChild(legend); host.appendChild(box); box.appendChild(note);

    function draw() {
      if (!o) return;
      wide = Math.floor(box.clientWidth);
      if (!wide) return;
      var tall = Math.round(Math.min(o.height || 340, Math.max(230, wide * 0.72)));
      hide();
      if (p) p.root.remove();
      p = plot(o, wide, tall);
      p.root.setAttribute("aria-hidden", "true");
      box.insertBefore(p.root, note);
      cross = svg("g", { visibility: "hidden" }, svg("line", { y1: p.top, y2: p.bottom, stroke: I.color("muted"), "stroke-width": 1, "stroke-dasharray": "2 3" }),
        o.series.map(function (s) { return svg("circle", { r: 4.5, fill: I.color(s.color), stroke: p.page, "stroke-width": 1.5 }); }));
      p.root.appendChild(cross);
    }
    function hide() { at = -1; if (cross) cross.setAttribute("visibility", "hidden"); note.hidden = true; }
    function point(i) {
      if (!p || !o.tip) return;
      i = Math.max(0, Math.min(p.count - 1, i));
      if (i === at) return;
      at = i;
      var x = p.x(i);
      cross.setAttribute("visibility", "visible");
      cross.firstChild.setAttribute("x1", x); cross.firstChild.setAttribute("x2", x);
      o.series.forEach(function (s, n) {
        var c = cross.children[n + 1], v = s.values[i];
        c.setAttribute("visibility", v == null ? "hidden" : "inherit");
        if (v != null) { c.setAttribute("cx", x); c.setAttribute("cy", p.y(v)); }
      });
      I.fill(note, o.tip(i).map(function (line, n) {
        return h(n ? "span" : "strong", line.color ? h("i", { style: { background: I.color(line.color) } }) : null, line.text == null ? line : line.text);
      }));
      note.hidden = false;
      var w = note.offsetWidth, onRight = x + 14 + w < wide;
      note.style.left = Math.max(0, onRight ? x + 14 : x - 14 - w) + "px";
    }
    function follow(e) {
      if (!p) return;
      var r = box.getBoundingClientRect(), px = (e.clientX - r.left) * wide / r.width;
      if (px < p.x0 - 12 || px > p.x1 + 12) return hide();
      var first = p.x(0), step = p.count > 1 ? p.x(1) - first : 1;
      point(Math.round((px - first) / step));
    }
    box.addEventListener("pointermove", follow);
    box.addEventListener("pointerdown", follow);
    box.addEventListener("pointerleave", hide);
    box.addEventListener("blur", hide);
    box.addEventListener("keydown", function (e) {
      var step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!step || !p) return;
      e.preventDefault(); e.stopPropagation();
      point(at < 0 ? p.count - 1 : at + step * (e.shiftKey ? 10 : 1));
    });
    var eye = new ResizeObserver(function () { if (Math.floor(box.clientWidth) !== wide) draw(); });
    eye.observe(box);
    document.addEventListener("themechange", draw);

    return {
      show: function (next) {
        o = next;
        box.classList.remove("is-loading");
        box.setAttribute("aria-label", o.label || "Chart");
        I.fill(legend, (o.series.length > 1 || o.legend) && o.series.map(function (s) {
          return h("span", h("i" + (s.dash ? ".dashed" : ""), { style: { "border-color": s.color.charAt(0) === "#" ? s.color : "var(--" + s.color + ")" } }), s.name,
                   s.note && h("b", { class: s.noteClass }, s.note));
        }));
        draw();
      },
      busy: function () { box.classList.add("is-loading"); hide(); },
      message: function (text) {
        o = null; hide();
        if (p) { p.root.remove(); p = null; }
        box.classList.remove("is-loading");
        legend.textContent = "";
        [].slice.call(box.querySelectorAll(".chart-message")).forEach(function (n) { n.remove(); });
        if (text) box.appendChild(h("p.chart-message", text));
      },
      clear: function () { [].slice.call(box.querySelectorAll(".chart-message")).forEach(function (n) { n.remove(); }); },
      picture: function (title, caption) { if (o) I.picture(title, caption, o, plot(o, 1120, 520)); },
      close: function () { eye.disconnect(); document.removeEventListener("themechange", draw); }
    };
  };

  // --- saving a picture ------------------------------------------------------------------------------------
  function image(address) {
    return new Promise(function (done, fail) {
      var img = new Image();
      img.onload = function () { done(img); };
      img.onerror = fail;
      img.src = address;
    });
  }
  I.picture = function (title, caption, o, p) {
    var drawing = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(p.root));
    var logo = "/static/" + (window.InsightTheme.isDark() ? "logo-dark" : "logo") + ".png";
    Promise.all([image(drawing), image(logo)]).then(function (got) {
      var canvas = document.createElement("canvas"), g = canvas.getContext("2d"), scale = 2, W = 1200, H = 750;
      canvas.width = W * scale; canvas.height = H * scale;
      g.scale(scale, scale);
      g.fillStyle = I.color("bg"); g.fillRect(0, 0, W, H);
      g.fillStyle = I.color("ink"); g.font = "700 30px Georgia, Gelasio, serif"; g.fillText(title, 40, 58, W - 80);
      g.fillStyle = I.color("muted"); g.font = "15px 'Segoe UI', system-ui, Arial, sans-serif"; g.fillText(caption, 40, 86, W - 80);
      var at = 40;
      if (o.series.length > 1) o.series.forEach(function (s) {
        var words = s.name + (s.note ? "  " + s.note : "");
        g.strokeStyle = I.color(s.color); g.lineWidth = 3; g.setLineDash(s.dash ? [5, 4] : []);
        g.beginPath(); g.moveTo(at, 113); g.lineTo(at + 22, 113); g.stroke();
        g.fillText(words, at + 30, 118);
        at += 58 + g.measureText(words).width;
      });
      g.setLineDash([]);
      g.drawImage(got[0], 40, 134, 1120, 520);
      g.drawImage(got[1], 40, 682, 172, 172 * got[1].height / got[1].width);
      g.fillStyle = I.color("faint"); g.textAlign = "right";
      g.fillText("themiltonreview.net/insight  ·  " + I.shortDate(new Date()) + "  ·  Not financial advice", W - 40, 705);
      canvas.toBlob(function (file) { I.download(title.replace(/[^\w .-]+/g, " ").trim() + ".png", file); });
    }).catch(function () { I.status("This browser couldn't save the picture."); });
  };
  I.download = function (name, file) {
    var link = h("a", { href: URL.createObjectURL(file), download: name });
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(link.href); }, 20000);
    I.status("Saved " + name);
  };

  // --- the small month-long line on cards and rows ---------------------------------------------------------
  function drawSpark(node) {
    var values = node.sparkValues, w = node.clientWidth, tall = node.clientHeight, pad = 3;
    node.textContent = "";
    if (!w || !values || values.length < 2) return;
    node.setAttribute("viewBox", "0 0 " + w + " " + tall);
    var low = Math.min.apply(null, values), span = (Math.max.apply(null, values) - low) || 1, step = (w - 2 * pad) / (values.length - 1);
    var points = values.map(function (v, i) { return [(pad + i * step).toFixed(1), (tall - pad - (v - low) * (tall - 2 * pad) / span).toFixed(1)]; });
    var end = points[points.length - 1];
    I.add(node, [svg("line.spark-base", { x1: pad, x2: w - pad, y1: points[0][1], y2: points[0][1] }),
                 svg("polyline.spark-line", { points: points.map(function (p) { return p.join(","); }).join(" ") }),
                 svg("circle.spark-end", { cx: end[0], cy: end[1], r: 2.3 })]);
  }
  var sparkEye = new ResizeObserver(function (entries) { entries.forEach(function (e) { drawSpark(e.target); }); });
  I.spark = function (values, trend) {
    var node = svg("svg", { "class": "spark " + (trend || "flat"), "aria-hidden": "true" });
    node.sparkValues = values;
    sparkEye.observe(node);
    return node;
  };

  // --- the ring that shows how a portfolio is divided --------------------------------------------------------
  I.PIE = ["#D47A5D", "#5B7FA6", "#7E9B6A", "#C9A227", "#8E79AE", "#4E9A9A", "#B5654A", "#9AA0A6"];
  I.ring = function (items, middle) {       // items: [[name, value]], biggest first
    var total = items.reduce(function (t, i) { return t + i[1]; }, 0), from = -Math.PI / 2;
    var root = svg("svg", { viewBox: "0 0 200 200", "class": "ring", role: "img", "aria-label": items.map(function (i) {
      return i[0] + " " + (i[1] / total * 100).toFixed(1) + "%";
    }).join(", ") });
    items.forEach(function (item, n) {
      var turn = item[1] / total * Math.PI * 2, to = from + turn, R = 94, r = 60;
      function at(radius, angle) { return (100 + radius * Math.cos(angle)).toFixed(2) + " " + (100 + radius * Math.sin(angle)).toFixed(2); }
      if (items.length === 1) root.appendChild(svg("circle", { cx: 100, cy: 100, r: (R + r) / 2, fill: "none", stroke: I.PIE[0], "stroke-width": R - r }));
      else root.appendChild(svg("path", { d: "M" + at(R, from) + "A" + R + " " + R + " 0 " + (turn > Math.PI ? 1 : 0) + " 1 " + at(R, to) + "L" + at(r, to) +
        "A" + r + " " + r + " 0 " + (turn > Math.PI ? 1 : 0) + " 0 " + at(r, from) + "Z", fill: I.PIE[n % I.PIE.length], stroke: I.color("surface"), "stroke-width": 2 }));
      from = to;
    });
    root.appendChild(svg("text", { x: 100, y: 99, "text-anchor": "middle", "font-size": middle.length > 9 ? 15 : 18, "font-weight": 700,
                                   "font-family": "Georgia, Gelasio, serif", fill: I.color("ink") }, middle));
    root.appendChild(svg("text", { x: 100, y: 117, "text-anchor": "middle", "font-size": 11, "font-family": "'Segoe UI', system-ui, Arial, sans-serif",
                                   fill: I.color("muted") }, "total"));
    return root;
  };
})();
