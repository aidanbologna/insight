// Light and dark, the eight colour themes and your own colours. Runs before the page is drawn, so the wrong
// colours never flash. The maths is the same as build_palette() in insight_core.py (a test compares the two).
(function () {
  "use strict";
  var KEY = "insight-look";                 // {mode: "light" | "dark" | null, preset, updown, custom: {light: {}, dark: {}}}
  var OLD_KEY = "insight-theme";            // what the first web version saved: just "light" or "dark"
  var root = document.documentElement;
  var C = (window.INSIGHT || {}).colors;

  function read() {
    try {
      var look = JSON.parse(localStorage.getItem(KEY) || "null");
      if (look && typeof look === "object") return look;
      var old = localStorage.getItem(OLD_KEY);
      return { mode: old === "light" || old === "dark" ? old : null };
    } catch (e) { return {}; }
  }
  function write(look) {
    try { localStorage.setItem(KEY, JSON.stringify(look)); } catch (e) { /* private window: lasts until reload */ }
  }

  // --- colour maths ----------------------------------------------------------------------------------
  function isHex(v) { return typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v); }
  function parts(color) { return [1, 3, 5].map(function (i) { return parseInt(color.substr(i, 2), 16); }); }
  function even(x) {                        // rounds halves to the even number, as Python does
    var r = Math.round(x);
    return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
  }
  function blend(color, other, amount) {    // amount 0 gives color, 1 gives other
    var a = parts(color), b = parts(other);
    return "#" + a.map(function (x, i) { return ("0" + even(x + (b[i] - x) * amount).toString(16)).slice(-2); }).join("");
  }
  function luminance(color) {
    return parts(color).reduce(function (total, v, i) {
      v /= 255;
      return total + [0.2126, 0.7152, 0.0722][i] * (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
    }, 0);
  }
  function contrast(a, b) {
    var x = luminance(a), y = luminance(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }
  function copy(from, into) { Object.keys(from || {}).forEach(function (k) { into[k] = from[k]; }); return into; }

  function palette(mode, look) {
    look = look || {};
    var custom = {}, given = (look.custom || {})[mode] || {};
    Object.keys(given).forEach(function (k) { if (C.names.indexOf(k) >= 0 && isHex(given[k])) custom[k] = given[k]; });
    var family = custom.BG ? (luminance(custom.BG) < 0.2 ? "dark" : "light") : mode;
    var chosen = copy((C.presets[look.preset] || {})[family], {});
    if (look.updown === "colorblind") copy(C.colorblind[family], chosen);
    copy(custom, chosen);
    var base = C.themes[family], colors = copy(chosen, copy(base, {}));
    var dark = luminance(colors.BG) < 0.2;
    function card() { return dark ? blend(colors.BG, colors.INK, 0.045) : blend(colors.BG, "#FFFFFF", 0.85); }
    function mix(name, value) { if (!(name in chosen)) colors[name] = value; }
    if (contrast(colors.INK, colors.BG) < 3) colors.INK = base.INK;        // text has to stay readable
    var changed = {};
    C.names.forEach(function (n) { if (colors[n].toLowerCase() !== base[n].toLowerCase()) changed[n] = true; });
    if (changed.BG || changed.INK) mix("SURFACE", card());
    if (contrast(colors.INK, colors.SURFACE) < 3) colors.SURFACE = card();
    if (changed.BG || changed.INK) {
      mix("SAND", blend(colors.BG, colors.INK, dark ? 0.09 : 0.05));
      mix("BORDER", blend(colors.BG, colors.INK, dark ? 0.165 : 0.11));
      mix("MUTED", blend(colors.INK, colors.BG, 0.27));
      mix("FAINT", blend(colors.INK, colors.BG, dark ? 0.46 : 0.5));
    }
    if (changed.ACCENT) mix("ACCENT_DARK", blend(colors.ACCENT, "#000000", 0.16));
    ["ACCENT", "UP", "DOWN", "FAIR"].forEach(function (n) {
      if (changed[n] || colors.SURFACE.toLowerCase() !== base.SURFACE.toLowerCase())
        mix(n + "_SOFT", blend(colors.SURFACE, colors[n], 0.16));
    });
    return colors;
  }

  // --- putting it on the page ---------------------------------------------------------------------------
  function deviceMode() {
    return window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  function modeOf(look) { return look.mode === "light" || look.mode === "dark" ? look.mode : deviceMode(); }
  function plain(look) {
    return (!look.preset || look.preset === "Milton") && look.updown !== "colorblind" &&
      !Object.keys((look.custom || {}).light || {}).length && !Object.keys((look.custom || {}).dark || {}).length;
  }

  function apply(look) {
    var mode = modeOf(look);
    if (look.mode) root.dataset.theme = mode; else delete root.dataset.theme;
    C.names.forEach(function (n) { root.style.removeProperty("--" + n.toLowerCase().replace("_", "-")); });
    root.style.removeProperty("--on-accent");
    root.style.removeProperty("color-scheme");
    var dark = mode === "dark";
    if (!plain(look)) {                     // Milton's own colours come from /theme.css
      var colors = palette(mode, look);
      C.names.forEach(function (n) { root.style.setProperty("--" + n.toLowerCase().replace("_", "-"), colors[n]); });
      var a = contrast(colors.BG, colors.ACCENT), b = contrast(colors.INK, colors.ACCENT);
      root.style.setProperty("--on-accent", a >= 2.4 || a >= b ? colors.BG : colors.INK);
      dark = luminance(colors.BG) < 0.2;
      root.style.setProperty("color-scheme", dark ? "dark" : "light");
    }
    root.dataset.dark = dark ? "yes" : "no";        // which logo and icon to show
  }

  var look = C ? read() : {};
  if (C) apply(look);

  window.InsightTheme = {
    get: function () { return JSON.parse(JSON.stringify(look)); },
    set: function (next) {
      look = next;
      write(look);
      apply(look);
      document.dispatchEvent(new CustomEvent("themechange"));
    },
    palette: palette, contrast: contrast, luminance: luminance, isHex: isHex, modeOf: modeOf,
    isDark: function () { return root.dataset.dark === "yes"; },
    toggle: function () {
      var next = window.InsightTheme.get();
      next.mode = modeOf(look) === "dark" ? "light" : "dark";
      window.InsightTheme.set(next);
    }
  };

  if (window.matchMedia) {
    var device = matchMedia("(prefers-color-scheme: dark)");
    var follow = function () { if (!look.mode) { apply(look); document.dispatchEvent(new CustomEvent("themechange")); } };
    if (device.addEventListener) device.addEventListener("change", follow); else device.addListener(follow);
  }

  document.addEventListener("DOMContentLoaded", function () {
    var button = document.getElementById("theme-toggle");
    if (button) button.addEventListener("click", window.InsightTheme.toggle);
  });
})();
