# The page on themiltonreview.net

[themiltonreview.net/insight](https://www.themiltonreview.net/insight) introduces the app. This folder holds
its pictures and, in [`page/`](page), its source.

- **Pictures.** `hero-*` and `phone-*` show the stock page in the eight color themes, `small-*` are the phone
  versions of the seven pages, and `windows*` comes from the build check on GitHub. They show the app with the
  prices of December 23, 2026 and an example portfolio.
- **Page.** `python3 page/build.py` turns the readable sources into three blocks of code for Wix
  (Settings > Custom code, each limited to the Insight page): `style.html` in the head, then `page.html` and
  `script.html` at the end of the body. Wix takes at most 15,000 characters in each.
