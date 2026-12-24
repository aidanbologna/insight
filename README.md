<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.png">
    <img src="assets/logo.png" alt="Insight by Milton" width="300">
  </picture>
</p>

<p align="center">
  A free stock market app in plain English, from <a href="https://www.themiltonreview.net"><strong>The Milton Review</strong></a>
  <br>Use it in your browser or install it on Windows. No account and no ads.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/python-3.10%2B-3572A5?logo=python&logoColor=white" alt="Python"/>
  <img src="https://img.shields.io/badge/runs%20in-any%20browser%20%C2%B7%20Windows-0078d4" alt="Runs in any browser and on Windows"/>
  <img src="https://img.shields.io/badge/version-v12.1-D47A5D" alt="v12.1"/>
  <img src="https://img.shields.io/badge/data-Yahoo%20Finance-6001D2" alt="Yahoo Finance"/>
</p>

<p align="center">
  <a href="https://insight-by-milton.onrender.com">
    <img src="https://img.shields.io/badge/Open%20in%20your%20browser-nothing%20to%20install-1C1C1C?style=for-the-badge" alt="Open Insight by Milton in your browser" height="46">
  </a>
  &nbsp;
  <a href="https://github.com/aidanbologna/insight/releases/latest/download/InsightByMilton-Setup.exe">
    <img src="https://img.shields.io/badge/Download%20for%20Windows-InsightByMilton--Setup.exe-D47A5D?style=for-the-badge" alt="Download Insight by Milton for Windows" height="46">
  </a>
</p>

<p align="center">
  <sub>Windows 10 or 11 &nbsp;·&nbsp; 63 MB &nbsp;·&nbsp; no Python and no administrator password needed &nbsp;·&nbsp; <a href="#install-on-windows">how to install</a>
  <br>The browser version runs on a free server that sleeps when nobody is using it, so the first page can take up to a minute.</sub>
</p>

<br>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/demo-dark.gif">
    <img src="assets/demo.gif" alt="Insight by Milton demo — Home, Markets, News, Portfolio and Bond Market" width="900">
  </picture>
</p>

---

## Install on Windows

No Python, no zip to extract and no administrator password.

1. **Download** [InsightByMilton-Setup.exe](https://github.com/aidanbologna/insight/releases/latest/download/InsightByMilton-Setup.exe).
2. **Open** the downloaded file.
3. Click **Install**. The app opens when it finishes, and from then on it is in your Start menu and on your desktop.

> **If Windows warns you** &nbsp; The setup file isn't code-signed yet, so Windows is cautious the first time. In the browser choose **Keep**. On the blue *"Windows protected your PC"* box click **More info**, then **Run anyway**.

| | |
|---|---|
| **Update** | Download the newest setup file and run it. Your watchlist, portfolio and settings are kept. |
| **Uninstall** | Settings > Apps > Installed apps > Insight by Milton > Uninstall |
| **Can't run installers?** | Download the portable `.zip` from the [latest release](https://github.com/aidanbologna/insight/releases/latest), choose **Extract All**, then open `insightByMilton.exe` |
| **Computer lab** | `InsightByMilton-Setup.exe --silent` installs without a window. More in [`installers/windows`](installers/windows/README.md) |

---

## About

Insight by Milton is a free market app built by **Aidan Bologna** as a companion to [The Milton Review](https://www.themiltonreview.net), an economics publication that explains one topic at a time in plain English.

The idea started simply: give Milton Review readers a native Windows app that shows the same data the articles talk about, styled to match the site. It grew from a 189-line prototype in June 2026 into a full seven-page application across twelve versions, adding fundamentals analysis, earnings summaries, 24 curated news outlets with political bias ratings, a portfolio tracker, price alerts, an economic calendar, and more. In December 2026 the same seven pages came to the browser, for phones, Macs and school computers.

Everything is built with Python's standard library and a small set of open-source packages. No subscription, no account, no telemetry. (Once a day it asks GitHub whether a newer version exists; that can be switched off in Settings.) Market data comes from Yahoo Finance; news comes straight from each publisher's RSS feed; economic calendar data is pulled from official U.S. government sources.

| | |
|---|---|
| **Author** | Aidan Bologna |
| **Publication** | [The Milton Review](https://www.themiltonreview.net) |
| **Contact** | [aidanbologna@themiltonreview.net](mailto:aidanbologna@themiltonreview.net) |
| **Built with** | Python 3.10+ · Tkinter · yfinance · matplotlib · Pillow |
| **Runs on** | [Any browser](https://insight-by-milton.onrender.com) · Windows 10/11 |
| **Started** | June 2026 |
| **Current version** | v12.1 (December 2026) |

---

## Pages

<table>
<tr>
<td><strong>🏠 Home</strong></td>
<td>Today's Brief, Market Snapshot with sparklines, Milton Review articles, Today's Movers, rotating investor quotes</td>
</tr>
<tr>
<td><strong>📈 Markets</strong></td>
<td>Market overview (indices, sectors, largest companies) · per-stock charts 1D–MAX · moving averages · volume · fundamentals · <strong>earnings</strong> (last report, beat/miss record, upcoming call alert) · compare up to 5 stocks</td>
</tr>
<tr>
<td><strong>📰 News</strong></td>
<td>24 outlets ordered left→right by <a href="https://www.allsides.com/media-bias">AllSides</a> bias rating · topic chips · instant filter · <strong>FREE / LIMITED / PAYWALL</strong> tags on every article</td>
</tr>
<tr>
<td><strong>⭐ Watchlist</strong></td>
<td>Live prices, sparklines, sortable columns, price alerts with Windows notifications</td>
</tr>
<tr>
<td><strong>💼 Portfolio</strong></td>
<td>Holdings · gains · allocation donut · performance vs S&amp;P 500 · dividend income · CSV import/export (Fidelity, Schwab, Vanguard, Robinhood…) · sell shares with realized gain history</td>
</tr>
<tr>
<td><strong>📅 Calendar</strong></td>
<td>Earnings &amp; dividends for your watchlist/portfolio · Fed rate decisions · CPI · jobs report · GDP · PCE · retail sales</td>
</tr>
<tr>
<td><strong>🏦 Bond Market</strong></td>
<td>Live Treasury yield curve vs 1 month / 1 year ago · 2s10s &amp; 3M–10Y spread signals · recession watch</td>
</tr>
</table>

**Search everything — `Ctrl+K`** &nbsp; Stocks, pages, actions, news outlets, your holdings, price alerts, calendar events and plain-English explanations (P/E, yield curve, ex-dividend date…).

**Dark mode** &nbsp; Follows Windows on first launch; toggle with the ☀︎/☽ button.

**Your colors — `Ctrl+,`** &nbsp; The palette button beside the ☀︎/☽ toggle opens *Colors & appearance*:

- **Eight color themes**, each with a light and a dark version: Milton, Ocean, Forest, Plum, Rose, Gold, Graphite and High contrast
- **Blue / orange gains and losses** for red-green color blindness
- **Your own colors** for the accent, background, cards, text, gains and losses, picked from a color wheel or typed as a hex code such as `#D47A5D`
- A live preview before you apply, and text colors that would be unreadable are refused

**Welcome screen** &nbsp; The first launch opens a one-page tour: what each page is for, that nothing in the app is real money, and where prices come from. Reopen it from **Settings**.

**Made for a classroom** &nbsp; Yahoo Finance slows down a network that asks for prices too often, and thirty students on one Wi-Fi connection look like one very busy computer. So the app goes easy on it:

- Prices refresh every **5 minutes** by default. **Settings** (footer, or `Ctrl+K`) offers 1 minute or 15 minutes instead, and `F5` still refreshes at once
- Home, Markets, Watchlist, Portfolio and price alerts share what was already downloaded
- Refreshing pauses while the window is minimized and slows down while the stock market is closed
- If Yahoo answers "too many requests", the app says so, keeps showing the last prices and tries again a few minutes later by itself

**Update notices** &nbsp; When a newer version is published here, a banner offers the download. The check runs once a day and can be turned off in Settings.

---

## Run from source

```bash
pip install -r requirements.txt
python insightByMilton.py
```

The browser version lives in [`web/`](web/README.md) and shares its rules with the app through `insight_core.py`:

```bash
pip install -r web/requirements.txt
python -m web
```

### Build the Windows downloads

Double-click **`build.bat`**, or:

```bat
pip install pyinstaller
python installers\windows\build_installer.py
```

Output in `release\`: **`InsightByMilton-Setup.exe`** (the installer), **`insightByMilton-v12.1-windows.zip`** (portable copy) and **`SHA256SUMS.txt`** (their fingerprints). GitHub builds them after every change, installs them on a clean Windows, opens all seven pages and uninstalls them again, so a broken download is caught before anyone gets it. See [`installers/`](installers/) for details, publishing, Linux and macOS.

---

## News sources

Ratings are [AllSides Media Bias Ratings](https://www.allsides.com/media-bias), checked October 2026.

| Rating | Outlets |
|---|---|
| Left | The Guardian |
| Lean Left | CNBC · The Economist · The New York Times · NPR · Business Insider · CBS News |
| Center | WSJ · MarketWatch · Bloomberg · Financial Times · BBC News · Forbes · The Hill · Fortune · Quartz · Reason |
| Lean Right | Fox Business · Washington Examiner · The Washington Times · Investor's Business Daily |
| Right | New York Post · Breitbart News · The Daily Signal |

---

## Version history

Browse the full history on the [Releases](../../releases) page or the [Commits](../../commits/main) tab.

| | Version | Highlights |
|---|---|---|
| v12.1 | Right Prices & a Browser Version | The day's change matches Yahoo's own figure · market holidays and early closings · GDP and PCE dates · far fewer requests to Yahoo · the same seven pages in your browser |
| v12 | Classroom Ready | First-launch welcome screen · gentler price refresh for shared Wi-Fi · Settings · update notices |
| v11 | Windows Installer & Custom Colors | One-file installer with shortcuts and uninstall · eight color themes · your own colors · color-blind friendly gains and losses · download 44% smaller (113 MB → 63 MB) |
| v10 | Paywall Labels & Better Stock News | FREE / LIMITED / PAYWALL tags · improved stock headline matching · earnings box |
| v9 | Selling & App Search | Sell shares · sales history · Ctrl+K universal search |
| v8 | Portfolio CSV Import | Broker CSV import · drag & drop · export CSV |
| v7 | Portfolio, Calendar & Dark Mode | Portfolio tab · Calendar tab · price alerts · dark mode |
| v6 | Speed & Quality of Life | 4× faster charts · 24 outlets · keyboard shortcuts · window state memory |
| v5 | Chart Screenshots | Branded PNG/JPEG export from every chart |
| v4 | News Sources & Speed | 16 RSS outlets · source pages with bias scale · Markets overview |
| v3 | Fundamentals | Colour-coded fundamental analysis with tooltips and popup |
| v2 | Milton Redesign | Full UI redesign matching themiltonreview.net · all 5 pages live |
| v1 | Original | First prototype — stock chart + Treasury yield curve |

---

## Requirements

```
yfinance>=1.0   pandas   numpy   matplotlib   pillow   tzdata   win11toast   tkinterdnd2
```

App data (watchlist, portfolio, settings, alerts) is stored in `%APPDATA%\InsightByMilton` — never bundled in the exe. Your color choices are saved there too, under `appearance` in `settings.json`.

---

## Disclaimer

Educational commentary only — nothing in this app is financial advice. Market data comes from Yahoo Finance via the unofficial `yfinance` library and may be delayed. Headlines and images belong to their publishers; the app links to the original articles.

---

<p align="center">
  © 2026 The Milton Review &nbsp;·&nbsp;
  <a href="mailto:aidanbologna@themiltonreview.net">aidanbologna@themiltonreview.net</a> &nbsp;·&nbsp;
  <a href="https://www.themiltonreview.net">themiltonreview.net</a>
</p>
