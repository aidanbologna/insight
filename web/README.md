# Insight by Milton on the web

The whole app in a browser: Chromebook, Mac, iPad or phone, nothing to install and no account.
It is online at <https://insight-by-milton.onrender.com>.

The seven pages, the search box, the colour themes, the watchlist with price alerts, the portfolio with
sales and CSV import, the ratings and the wording are the Windows app's. The numbers come through a small
Python server that asks each source once and answers everyone from memory.

## What is here

| File | What it does |
|---|---|
| `../insight_core.py` | Shared with the Windows app: outlets, ratings, wording, colours, glossary, market hours, the calendar and news code. |
| `app.py` | The server: the answers below, the pages, and each page's title and description. |
| `source.py` | The one doorway to market data (`MarketSource`). |
| `yahoo.py` | Yahoo Finance behind that doorway. Asks in few, big requests and rests when told to. |
| `feeds.py` | Everything that isn't market data: 24 news outlets, The Milton Review, the Treasury, the government calendars. |
| `service.py` | The shared cache, the ceiling on how fast Yahoo is asked, the counters. |
| `limits.py` | The request limit for each visitor, and the checks on what visitors type. |
| `shape.py` | Turns downloaded data into what the pages receive. |
| `content.py` | The lists, wording and page descriptions, sent to the browser as `/content.js`. |
| `config.py` | The numbers you can tune without touching code. |
| `static/` | The pages: one HTML file, plain JavaScript and CSS, no libraries and nothing to build. |
| `tests/` | Automated tests and `demo.py`, the whole app with made-up numbers. |
| `../Dockerfile`, `../render.yaml` | Instructions the host uses to build and run the server. |

The pages are one app. `index.html` is the frame, `core.js` holds what every page uses, `charts.js` draws the
charts, and each page has its own file (`home.js`, `markets.js`, `news.js`, `mine.js` for the watchlist and
portfolio, `calendar.js`, `bonds.js`). `dialogs.js` has the windows, `search.js` the search box, `theme.js` the
colours, `sw.js` the copy that opens without a connection.

## Run it on this computer

```
pip install -r web/requirements.txt
python -m web                  # real data, http://127.0.0.1:8000
python -m web.tests.demo       # made-up numbers, http://127.0.0.1:8200
```

Tests (they never contact Yahoo; the browser tests are skipped without Chrome and Playwright):

```
pip install pytest httpx playwright
python -m pytest web/tests
```

## What the server answers

Every answer is plain data (JSON) and says when its numbers were fetched (`as_of`), whether they are older
than they should be (`stale`) and whether the market is open (`market`).

| Address | Answer |
|---|---|
| `/api/health` | "ok". Never contacts a source, so the host can check it as often as it likes. |
| `/api/snapshot` | Home: the date, today's brief, the eight snapshot cards. |
| `/api/quotes?symbols=AAPL,MSFT` | Price, day change and a one-month line for up to 40 symbols. |
| `/api/history/AAPL?range=1Y` | Prices for 1D, 5D, 1M, 6M, YTD, 1Y, 5Y or MAX, with the 50 and 200 day averages. |
| `/api/stock/AAPL` | Key statistics, ratings, and the last earnings report with its written summary. |
| `/api/stock/AAPL/news` | Finance stories about one company. |
| `/api/indexes?range=1M`, `/api/closes?symbols=` | Several lines on one list of times, for the index and portfolio charts. |
| `/api/movers?kind=day_gainers` | Today's gainers, losers or most active. |
| `/api/profiles?symbols=` | Sector, dividend and coming dates for the portfolio and the calendar. |
| `/api/news`, `/api/news/wsj` | Headlines from the 24 outlets, or from one. |
| `/api/articles` | The Milton Review's latest articles. |
| `/api/treasury` | Two years of Treasury yields. |
| `/api/calendar?symbols=` | Fed meetings and economic reports, with earnings and dividends for the symbols given. |
| `/api/search?q=costco` | Tickers that match a company name. |
| `/api/status` | How the fetches have gone since the server started. `/status` shows it as a page. |

## How it protects its sources and itself

- **One cache for everyone.** Prices last 55 seconds, daily charts 15 minutes, company details 5 minutes,
  earnings 6 hours, news 10 minutes. Thirty students opening the same stock cause one download, and people who
  ask at the same moment share it.
- **Few requests.** Yahoo gives out up to 20 prices in one request, and one public page holds everything about a
  company, so a page of 60 prices costs three requests.
- **Resting.** Each way of asking Yahoo rests by itself when it answers "Too Many Requests": one minute, doubling
  to ten at most. The others carry on. Meanwhile the server serves what it has, marked as older.
- **A ceiling** on how fast Yahoo is asked: 120 requests a minute, 30 at once.
- **A limit for each visitor address**: 600 requests a minute, 120 at once. A classroom usually shares one
  address, so this is sized for a room.
- **Checked input.** A ticker must be 1 to 12 letters, digits or `. - ^ =` before anything is looked up.
- **Bounded memory.** The cache drops its oldest answers past 2000 of them, or about 50 MB of numbers.
- **No visitor data.** No accounts and no database. Watchlists, portfolios and colours stay in the visitor's own
  browser; Settings can move them to another device. Addresses are held in memory for the limit above and
  forgotten after ten quiet minutes.

Tune it with environment variables (in Render: the service's **Environment** page):

| Variable | Default | Meaning |
|---|---|---|
| `INSIGHT_SOURCE_PER_MINUTE`, `INSIGHT_SOURCE_BURST` | 120, 30 | Ceiling on requests to Yahoo |
| `INSIGHT_SOURCE_MAX_WAIT` | 8 | Seconds a visitor may wait for a turn |
| `INSIGHT_VISITOR_PER_MINUTE`, `INSIGHT_VISITOR_BURST` | 600, 120 | Requests from one address |
| `INSIGHT_VISITOR_ADDRESS` | `socket` | `forwarded` behind a host's proxy (set in `render.yaml`) |
| `INSIGHT_ADDRESS` | Render's own | The public address, for links and the sitemap. Set it when a custom domain is added. |
| `INSIGHT_WARM_UP` | on at Render | Fetch the first things visitors need as soon as the server starts |
| `INSIGHT_CACHE_ENTRIES`, `INSIGHT_CACHE_NUMBERS` | 2000, 1500000 | Answers kept in memory |

## Putting a change online

1. Push to the `web-version` branch.
2. In [Render](https://dashboard.render.com), open **insight-by-milton** and choose **Manual Deploy > Deploy latest
   commit**. It takes about a minute. Automatic deploys are off, so nothing changes by itself.
3. Check `/api/health`, the Home page, one stock and `/status`.

The service is on Render's free plan (Oregon). It sleeps after 15 minutes without visitors and takes up to a
minute to wake; the page says so and carries on by itself. Changing `plan: free` to `plan: starter` in
`render.yaml` keeps it awake (paid).

What to look at on `/status`:

| | Good sign | Bad sign |
|---|---|---|
| Fetches that worked | Nearly all of them | |
| Told to slow down | 0, or rare | Regular, for the same way of asking |
| Memory in use | Well under 512 MB | Close to it |

## Things to know

- **The data source.** Prices come from addresses Yahoo Finance uses for its own site. Yahoo doesn't offer them as
  a service, so they can change or stop, and showing them to the public is not something it has agreed to. If that
  becomes a problem, write another `MarketSource` (see `source.py`) for a provider with a key and pass it to
  `create_app(source=...)`. The cache, the limits and the pages stay as they are.
- **Colours are worked out twice**, in `insight_core.build_palette()` and in `theme.js`, so nothing flashes while a
  page loads. A test compares the two.
- **Market holidays** are worked out from the exchange's rules in `insight_core.market_calendar()` and tested against
  its published list.
