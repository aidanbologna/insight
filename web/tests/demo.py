"""The whole app with made-up numbers, for working on the pages without asking anyone for data.

    python -m web.tests.demo          then open http://127.0.0.1:8200

The prices are random walks that come out the same every time. Nothing here touches the network.
"""

import math
import random
import time
from datetime import datetime, timedelta, timezone

import insight_core as core
from web.app import create_app
from web.config import Settings
from web.feeds import shorten
from web.source import MarketSource

START = {"^GSPC": 7378.4, "^DJI": 50106.5, "^IXIC": 25028.9, "^RUT": 2688.8, "^TNX": 5.028, "GC=F": 3640.0, "CL=F": 81.2,
         "BTC-USD": 46968.0, "AAPL": 342.4, "MSFT": 511.0, "NVDA": 140.8, "GOOGL": 301.2, "AMZN": 262.0, "META": 702.0,
         "AVGO": 318.0, "TSLA": 402.0, "BRK-B": 505.0, "JPM": 311.0, "LLY": 904.0, "V": 352.0, "WMT": 102.0, "XOM": 118.0,
         "MA": 566.0, "NFLX": 98.2, "COST": 951.0, "UNH": 339.0, "KO": 93.6, "SPY": 736.0, "VOO": 676.0, "QQQ": 610.0}
NAMES = {**{s: n for s, n in core.BIG_STOCKS}, "KO": "The Coca-Cola Company", "AAPL": "Apple Inc.", "SPY": "SPDR S&P 500 ETF Trust",
         "VOO": "Vanguard S&P 500 ETF", "QQQ": "Invesco QQQ Trust", "BTC-USD": "Bitcoin USD", "^GSPC": "S&P 500"}
FUNDS = {"SPY", "VOO", "QQQ", *(s for _, s in core.SECTORS)}
DAY = 86400


def walk(symbol, count, last, swing, drift=0.0):
    dice = random.Random(f"{symbol}{count}{swing}")
    values = [last]
    for _ in range(count - 1):
        values.append(max(values[-1] * (1 - drift + dice.gauss(0, swing)), 0.01))
    return [round(v, 4) for v in reversed(values)]


class DemoSource(MarketSource):
    name = "Made-up data"

    def last(self, symbol):
        return START.get(symbol) or (30 + random.Random(symbol).random() * 200 if symbol.isalpha() and len(symbol) < 5
                                     or symbol in {s for _, s in core.SECTORS} else None)

    def quotes(self, symbols):
        found = {}
        for s in symbols:
            last = self.last(s)
            if last is None:
                continue
            spark = walk(s, 22, last, 0.012)
            prev = spark[-2]
            found[s] = {"last": last, "prev": prev, "change": last - prev, "pct": (last / prev - 1) * 100, "high": last * 1.008,
                        "low": last * 0.991, "volume": 24_300_000 + len(s) * 1e6, "spark": spark, "name": NAMES.get(s, s + " Inc.")}
        return found

    def _bars(self, symbol, count, step, swing, interval, drift=0.0):
        last = self.last(symbol)
        if last is None:
            return None
        now = int(time.time()) // DAY * DAY - DAY + 52200
        stamps = [now - step * i for i in range(count * (7 if step == DAY else 1) // (5 if step == DAY else 1) + 2)]
        if step == DAY:
            stamps = [t for t in stamps if datetime.fromtimestamp(t, timezone.utc).weekday() < 5]
        stamps = stamps[:count][::-1]
        close = walk(symbol, count, last, swing, drift)
        dice = random.Random(symbol)
        bars = {"interval": interval, "t": stamps, "close": close, "open": close, "high": [v * 1.01 for v in close],
                "low": [v * 0.99 for v in close], "volume": [int(2e7 * (0.6 + dice.random())) for _ in close]}
        if interval != "5m" and interval != "30m":
            for name, n in (("ma50", 50), ("ma200", 200)):
                bars[name] = [round(sum(close[max(0, i - n + 1):i + 1]) / min(n, i + 1), 4) for i in range(count)]
        return bars

    def history(self, symbol, range_key):
        if range_key == "1D":
            return self._bars(symbol, 79, 300, 0.0014, "5m")
        if range_key == "5D":
            return self._bars(symbol, 65, 1800, 0.003, "30m")
        if range_key == "MAX":
            return self._bars(symbol, 1500, 7 * DAY, 0.03, "1wk", 0.002)
        return self._bars(symbol, {"1M": 22, "6M": 126, "YTD": 246, "1Y": 252, "5Y": 1257}[range_key], DAY, 0.012, "1d", 0.0005)

    def _lines(self, symbols, count, step, swing):
        found = {s: self._bars(s, count, step, swing, "1d") for s in symbols}
        found = {s: b for s, b in found.items() if b}
        return {"t": next(iter(found.values()))["t"], "series": {s: b["close"] for s, b in found.items()}}

    def indexes(self, range_key):
        count, step = {"1D": (79, 300), "5D": (65, 1800), "1M": (22, DAY), "6M": (126, DAY), "YTD": (246, DAY), "1Y": (252, DAY),
                       "5Y": (261, 7 * DAY)}[range_key]
        return self._lines([s for _, s in core.INDEXES], count, step, 0.0015 if step < DAY else 0.008)

    def closes(self, symbols):
        return self._lines([*symbols, "^GSPC"], 1257, DAY, 0.011)

    def details(self, symbol):
        last = self.last(symbol)
        if last is None:
            return None
        kind = "ETF" if symbol in FUNDS else "CRYPTOCURRENCY" if symbol.endswith("-USD") else "INDEX" if symbol[0] == "^" else "EQUITY"
        quote = self.quotes([symbol])[symbol]
        facts = {"symbol": symbol, "shortName": NAMES.get(symbol, symbol + " Inc."), "longName": NAMES.get(symbol, symbol + " Inc."),
                 "quoteType": kind, "fullExchangeName": "NasdaqGS", "currency": "USD", "regularMarketPrice": last,
                 "regularMarketPreviousClose": quote["prev"], "regularMarketOpen": last * 0.998, "regularMarketDayLow": quote["low"],
                 "regularMarketDayHigh": quote["high"], "regularMarketVolume": quote["volume"], "averageVolume": 44_640_900,
                 "fiftyTwoWeekLow": last * 0.71, "fiftyTwoWeekHigh": last * 1.05}
        if kind == "EQUITY":
            facts.update(sector="Technology", industry="Consumer Electronics", marketCap=4.976e12, trailingPE=38.2, forwardPE=32.4,
                         trailingEps=8.97, trailingAnnualDividendYield=0.0031, beta=1.071, pegRatio=3.86, priceToBook=44.4,
                         priceToSalesTrailing12Months=10.4, enterpriseToEbitda=29.2, grossMargins=0.488, operatingMargins=0.33,
                         profitMargins=0.276, returnOnEquity=1.42, returnOnAssets=0.259, revenueGrowth=0.117, earningsGrowth=0.141,
                         debtToEquity=84.3, currentRatio=1.02, quickRatio=0.83, freeCashflow=105.7e9, payoutRatio=0.118,
                         longBusinessSummary="This company designs, makes and sells things that people carry around all day. " * 9)
        return facts

    def earnings(self, symbol):
        now = datetime.now(timezone.utc)
        return {"last": {"date": now - timedelta(days=51), "timing": "after the market closes", "eps": 2.1, "estimate": 1.98,
                         "surprise": 5.8, "revenue": 114.48e9, "revenue_growth": 11.7, "quarter": datetime(2026, 9, 30),
                         "net_income": 30.71e9, "net_income_prev": 27.47e9, "reaction": (-1.9, "the next trading day")},
                "next": {"date": now + timedelta(days=5 if symbol == "NVDA" else 36), "timing": "after the market closes", "time": "",
                         "expected": True, "estimate": 2.92},
                "record": [(now - timedelta(days=330), 6.3), (now - timedelta(days=240), 0.4), (now - timedelta(days=145), -3.7),
                           (now - timedelta(days=51), 5.8)]}

    def search(self, query):
        q = query.lower()
        return [{"symbol": s, "name": n, "type": "Equity", "exchange": "NASDAQ"} for s, n in NAMES.items()
                if q in n.lower() or s.lower().startswith(q)][:8]

    def movers(self, kind):
        dice = random.Random(kind)
        rows = [("SA", "Seabridge Gold, Inc."), ("ALM", "Almonty Industries Inc."), ("WOLF", "Wolfspeed, Inc."), ("RIVN", "Rivian Automotive, Inc."),
                ("PLTR", "Palantir Technologies Inc."), ("SOFI", "SoFi Technologies, Inc."), ("F", "Ford Motor Company"), ("T", "AT&T Inc.")]
        dice.shuffle(rows)
        down = kind == "day_losers"
        return [{"symbol": s, "name": n, "price": round(9 + dice.random() * 90, 2), "pct": (-1 if down else 1) * round(15 - i * 1.4, 2)}
                for i, (s, n) in enumerate(rows)]

    def profile(self, symbol):
        if self.last(symbol) is None:
            return None
        now, dice = datetime.now(timezone.utc), random.Random(symbol)
        kind = "ETF" if symbol in FUNDS else "EQUITY"
        return {"symbol": symbol, "name": NAMES.get(symbol, symbol + " Inc."), "type": kind,
                "sector": "ETFs & funds" if kind == "ETF" else dice.choice(["Technology", "Consumer Defensive", "Healthcare"]),
                "dividend": round(dice.random() * 4, 2), "last_dividend": 0.27, "partial": False,
                "earnings": None if kind == "ETF" else {"date": now + timedelta(days=dice.randint(8, 50)), "time": "", "estimate": 2.92,
                                                        "revenue_estimate": 156.6e9, "expected": True},
                "ex_dividend": now + timedelta(days=dice.randint(10, 60)), "dividend_paid": None}


class DemoFeeds:
    HEADLINES = ["Stocks rise as investors weigh the Fed's next move", "Oil slips after a surprise build in crude inventories",
                 "Why grocery prices are still climbing faster than wages", "Chip makers rally on new demand for AI servers",
                 "Mortgage rates fall to their lowest level since spring", "Retailers report strong holiday sales, with a catch",
                 "Bitcoin steadies after a volatile week for crypto", "What the jobs report means for interest rates",
                 "A small bank's big bet on commercial real estate", "Earnings preview: five companies to watch"]

    def _stories(self):
        now, out = datetime.now(timezone.utc), []
        for n in range(150):
            source = core.NEWS_SOURCES[n * 7 % len(core.NEWS_SOURCES)]
            out.append({"source": source["id"], "source_name": None, "rank": n, "title": self.HEADLINES[n % 10], "link": f"https://example.com/{n}",
                        "summary": shorten("The first lines of a story, long enough to run past one line on most screens and show how the page wraps them. " * 2),
                        "date": now - timedelta(minutes=9 * n + 3), "image": None, "access": source["access"]})
        return out

    def news(self):
        stories = self._stories()
        by = {s["id"]: [x for x in stories if x["source"] == s["id"]] for s in core.NEWS_SOURCES}
        return {"stories": stories, "by_outlet": by, "counts": {k: len(v) * 4 for k, v in by.items()}, "pool": {}}

    def stock_news(self, symbol, info, news):
        return {"stories": self._stories()[:8], "more": [], "names": [symbol]}

    @staticmethod
    def earnings_story(symbol, names, stories, reported):
        return stories[0] if stories else None

    def milton(self):
        rows = [("Economics Scores a Touchdown: The Moral Hazard of the NFL Helmet", "Stefan Bartl", "2026-12-21"),
                ("25 Economics Essay Topics for This Winter", "Aidan Bologna", "2026-12-14"), ("How Do Politician Trading Apps Work?", "Aidan Bologna", "2026-11-20"),
                ("SpaceX IPO: What Does It Mean?", "Aidan Bologna", "2026-10-30")]
        return [{"title": t, "link": core.SITE_URL, "summary": "One complicated topic, explained in plain English for anyone who follows the news.",
                 "date": datetime.fromisoformat(d), "image": None, "author": a} for t, a, d in rows]

    def treasury(self):
        base = [4.35, 4.46, 4.66, 4.75, 4.86, 4.86, 4.87, 4.93, 5.03, 5.45, 5.42]
        days, day = [], datetime.now()
        while len(days) < 494:
            if day.weekday() < 5:
                days.append(day.date().isoformat())
            day -= timedelta(days=1)
        days.reverse()
        return {"dates": days, "yields": {label: [round(base[i] - 0.9 * (1 - n / 493) * (1 if i > 5 else -0.4) + 0.12 * math.sin(n / 19 + i / 3), 2)
                                                  for n in range(494)] for i, (label, _) in enumerate(core.MATURITIES)}}

    def economy(self):
        now = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)
        rows = [(16, "economy", "Jobs report (Employment Situation)", "Hiring and unemployment for December 2026", "8:30 AM ET"),
                (21, "economy", "Consumer Price Index (CPI)", "Inflation for December 2026", "8:30 AM ET"),
                (23, "economy", "Retail sales", "Consumer spending at stores for December 2026", "8:30 AM ET"),
                (35, "fed", "Fed interest-rate decision", "FOMC meeting January 26-27", "2:00 PM ET"),
                (36, "economy", "GDP (economic growth)", "GDP (Advance Estimate), 4th Quarter", "8:30 AM ET")]
        return {"events": [{"type": t, "date": now + timedelta(days=n), "time": at, "title": title, "detail": detail} for n, t, title, detail, at in rows],
                "failed": []}


def demo_app():
    return create_app(source=DemoSource(), feeds=DemoFeeds(), settings=Settings(visitor_per_minute=0, source_per_minute=0))


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(demo_app(), host="127.0.0.1", port=8200, log_level="warning")
