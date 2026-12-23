"""Yahoo Finance as a MarketSource, asked as lightly as possible.

Why this doesn't use yfinance the way the Windows app does: a person's computer has an address of its
own, but a web host shares one address with many other sites, and Yahoo turns a shared address away
after a few quick requests. yfinance asks once for every symbol and needs a login token first. The
addresses used here need no token, and one request covers up to 20 symbols, so the whole Home page
costs one request and the Markets page two.

Company details can come through three doors, tried in this order:

    1. "details"  Yahoo's details service. Small answers, but it wants a token.
    2. "page"     the public quote page, which carries the same details inside it. Bigger, no token.
    3. worked out from price history and the company's published statements, when both are shut.

Every door has its own pause after it says "too many requests", so one closed door doesn't stop the rest.
"""

import html
import json
import math
import random
import re
import threading
import time
from datetime import datetime, timezone
from urllib.parse import quote as url_quote

import insight_core as core

from .source import DETAIL_FIELDS, MarketSource, SourceBusy, SourceFailed

API_HOSTS = ("https://query1.finance.yahoo.com", "https://query2.finance.yahoo.com")
SITE = "https://finance.yahoo.com"
AT_ONCE = 20                    # the most symbols Yahoo takes in one request
DAILY_KEEP = 15 * 60            # seconds ten years of daily prices are reused, so changing the range is instant
SUMMARY_KEEP = 10 * 60          # seconds a company's details are reused between the pages that need them
MODULES = ("quoteType,price,summaryProfile,summaryDetail,defaultKeyStatistics,financialData,"
           "calendarEvents,earnings")
FUND_TYPES = {"ETF", "MUTUALFUND"}
STATEMENT_LINES = (
    "trailingGrossProfit", "trailingCostOfRevenue", "trailingOperatingRevenue", "trailingOperatingIncome",
    "trailingNetIncome", "trailingNetIncomeCommonStockholders", "trailingFreeCashFlow",
    "trailingCashDividendsPaid", "trailingEnterprisesValueEBITDARatio",
    "quarterlyOperatingRevenue", "quarterlyNetIncome", "quarterlyNetIncomeCommonStockholders",
    "quarterlyTotalDebt", "quarterlyStockholdersEquity", "quarterlyTotalAssets", "quarterlyCurrentAssets",
    "quarterlyCurrentLiabilities", "quarterlyCashCashEquivalentsAndShortTermInvestments",
    "quarterlyReceivables", "quarterlyOrdinarySharesNumber")


# --- small helpers -----------------------------------------------------------------------------------
def number(value, digits=4):
    """A float safe to send as JSON: rounded, with "not a number" turned into None."""
    try:
        value = float(value)
    except (TypeError, ValueError):
        return None
    return round(value, digits) if math.isfinite(value) else None


def raw(value):
    """Yahoo writes numbers as 1.23 or as {"raw": 1.23, "fmt": "1.23"}. Either way: the number."""
    if isinstance(value, dict):
        return value.get("raw")
    return value


def when(seconds):
    return datetime.fromtimestamp(seconds, timezone.utc)


def eastern(moment):
    return moment.astimezone(core.EASTERN) if core.EASTERN else moment


def averages(values, length):
    """The average of the last `length` values at each point; None until there are enough."""
    out, total, held = [], 0.0, []
    for v in values:
        if v is None:
            out.append(out[-1] if out else None)
            continue
        held.append(v)
        total += v
        if len(held) > length:
            total -= held.pop(0)
        out.append(total / length if len(held) == length else None)
    return out


class Door:
    """One way of asking Yahoo. After "too many requests" it stays shut for a minute, twice as long each
    time it happens again soon after, and never more than ten minutes."""

    def __init__(self, name, clock=time.time):
        self.name, self.clock = name, clock
        self.until, self.strikes, self.last_refusal = 0.0, 0, 0.0
        self.counts = {"ok": 0, "nothing": 0, "refused": 0, "failed": 0}
        self.last_problem = None

    def shut_for(self):
        return max(0.0, self.until - self.clock())

    def refused(self, problem):
        now = self.clock()
        self.strikes = self.strikes + 1 if now - self.last_refusal < 30 * 60 else 1
        self.last_refusal = now
        self.until = now + min(10, 2 ** (self.strikes - 1)) * 60 * random.uniform(1.0, 1.25)
        self.counts["refused"] += 1
        self.last_problem = problem[:160]

    def failed(self, problem):
        self.counts["failed"] += 1
        self.last_problem = problem[:160]


class YahooSource(MarketSource):
    name = "Yahoo Finance"

    def __init__(self, session=None, clock=time.time):
        self.clock = clock
        self._session = session
        self._lock = threading.Lock()
        self.prices = Door("prices", clock)         # quotes, charts, movers, search, statements
        self.details_door = Door("details", clock)
        self.page = Door("page", clock)
        self._host = 0                              # which of the two API hosts answered last
        self._crumb = None
        self._daily, self._summaries = {}, {}       # symbol -> (time fetched, value)

    # --- asking -----------------------------------------------------------------------------------------
    def session(self):
        """Made on first use: loading the library takes a moment and a sleeping server should wake fast."""
        with self._lock:
            if self._session is None:
                from curl_cffi import requests as browser_like
                self._session = browser_like.Session(impersonate="chrome", timeout=12)
            return self._session

    def _get(self, door, path, params=None, hosts=API_HOSTS):
        """The answer's text, or None when Yahoo has nothing under that name (404).
        Both hosts are tried before giving up. Raises SourceBusy when they say "too many requests"."""
        shut = door.shut_for()
        if shut:
            raise SourceBusy(f"{self.name} has asked this site to slow down.", shut)
        problem = None
        order = [hosts[(self._host + i) % len(hosts)] for i in range(len(hosts))]
        for host in order:
            try:
                answer = self.session().get(host + path, params=params)
            except Exception as exc:                # no connection, or it took too long
                problem = SourceFailed(f"{type(exc).__name__}: {exc}"[:200])
                continue
            if answer.status_code == 404:
                door.counts["nothing"] += 1
                return None
            if answer.status_code == 200:
                if len(hosts) > 1:
                    self._host = hosts.index(host)
                door.counts["ok"] += 1
                return answer.text
            if answer.status_code == 429:
                problem = SourceBusy(f"{self.name} has asked this site to slow down.", 60)
            elif not isinstance(problem, SourceBusy):
                problem = SourceFailed(f"{path.split('?')[0]} answered {answer.status_code}")
                problem.status = answer.status_code
        if isinstance(problem, SourceBusy):
            door.refused(f"429 on {path}")
            raise SourceBusy(str(problem), door.shut_for() or 60)
        door.failed(str(problem))
        raise problem

    def _json(self, door, path, params=None):
        text = self._get(door, path, params)
        if text is None:
            return None
        try:
            return json.loads(text)
        except ValueError:
            door.failed(f"unreadable answer from {path}")
            raise SourceFailed(f"{self.name} sent something unreadable.") from None

    def backoff_seconds(self):
        return self.prices.shut_for()

    def resting(self, kind):
        """Company details have doors of their own, so they can still come while prices are resting."""
        if kind in ("details", "earnings", "profile"):
            return min(door.shut_for() for door in (self.prices, self.details_door, self.page))
        return self.prices.shut_for()

    def is_rate_limit(self, error):
        return isinstance(error, SourceBusy)

    def doors(self):
        """For the status page: how each way of asking has gone."""
        return [{"name": d.name, "shut_seconds": int(d.shut_for()), "last_problem": d.last_problem, **d.counts}
                for d in (self.prices, self.details_door, self.page)]

    # --- prices -----------------------------------------------------------------------------------------
    def _spark(self, symbols, **params):
        """{symbol: (facts, times, closes)} for up to 20 symbols in one request."""
        data = self._json(self.prices, "/v7/finance/spark", {"symbols": ",".join(symbols), **params})
        found = {}
        for item in ((data or {}).get("spark") or {}).get("result") or []:
            answer = (item.get("response") or [None])[0]
            if not answer or not answer.get("meta"):
                continue
            closes = (((answer.get("indicators") or {}).get("quote") or [{}])[0].get("close")) or []
            found[item["symbol"]] = (answer["meta"], answer.get("timestamp") or [], closes)
        return found

    def quotes(self, symbols):
        symbols, found = list(symbols), {}
        for i in range(0, len(symbols), AT_ONCE):
            for symbol, (facts, _, closes) in self._spark(symbols[i:i + AT_ONCE], range="1mo",
                                                          interval="1d").items():
                priced = self._quote(facts, closes)
                if priced:
                    found[symbol] = priced
        return found

    @staticmethod
    def _quote(facts, closes):
        """The latest price with its change since the last session's close."""
        closes = [c for c in closes if c is not None]
        last = facts.get("regularMarketPrice")
        last = last if last is not None else closes[-1] if closes else None
        if last is None:
            return None
        percent = facts.get("regularMarketChangePercent")
        before = closes[-2] if len(closes) > 1 else None
        if percent is not None:
            # Yahoo gives the exact percentage but not the exact close it is measured from. The close in the
            # month's prices is that number for most symbols; for some indexes it is a different one.
            exact = last / (1 + percent / 100) if percent > -100 else None
            change = facts.get("fulldayChange")
            if exact is None:
                before = last
            elif before is None or abs(before / exact - 1) > 3e-5:
                same = change is not None and facts.get("fulldayPrice") == last
                before = last - change if same and abs((last - change) / exact - 1) < 3e-5 else exact
        before = before if before else last
        closes = closes[:-1] + [last] if closes else [last]
        return {"last": last, "prev": before, "change": last - before,
                "pct": (last / before - 1) * 100 if before else 0.0,
                "high": facts.get("regularMarketDayHigh") or last, "low": facts.get("regularMarketDayLow") or last,
                "volume": facts.get("regularMarketVolume") or 0, "spark": closes[-22:],
                "name": core.tidy_name(facts.get("shortName") or facts.get("longName") or ""),
                "type": facts.get("instrumentType") or ""}

    def indexes(self, range_key):
        """The four big indexes over a range: {"t": [...], "series": {symbol: [closes]}}."""
        period, interval = core.OVERVIEW_RANGES[range_key]
        return self._aligned([symbol for _, symbol in core.INDEXES], period, interval)

    def closes(self, symbols):
        """Five years of daily closes for a portfolio, next to the S&P 500."""
        return self._aligned(list(dict.fromkeys([*symbols, "^GSPC"])), "5y", "1d")

    def _aligned(self, symbols, period, interval):
        """Closes of several symbols on one shared list of times. A symbol that didn't trade at a moment
        keeps its last price; before its first price it has None."""
        found = {}
        for i in range(0, len(symbols), AT_ONCE):
            found.update(self._spark(symbols[i:i + AT_ONCE], range=period, interval=interval))
        if not found:
            return None
        daily = interval in ("1d", "1wk")
        columns, times = {}, {}
        for symbol, (facts, stamps, closes) in found.items():
            shift = facts.get("gmtoffset") or 0
            column = {}
            for stamp, close in zip(stamps, closes):
                if close is None:
                    continue
                key = (stamp + shift) // 86400 if daily else stamp      # days line up by date, not by minute
                column[key] = close
                times.setdefault(key, stamp)
            columns[symbol] = column
        if "^GSPC" in columns and len(columns) > 1 and daily:           # leave out weekends (crypto trades then)
            keep = set(columns["^GSPC"])
            times = {k: t for k, t in times.items() if k in keep}
        order = sorted(times)
        series = {}
        for symbol, column in columns.items():
            line, last = [], None
            for key in order:
                last = column.get(key, last)
                line.append(number(last))
            series[symbol] = line
        return {"t": [times[k] for k in order], "series": series}

    # --- charts -----------------------------------------------------------------------------------------
    def _chart(self, symbol, **params):
        """(facts, bars, dividends) from Yahoo's chart service, or None when it has no prices."""
        data = self._json(self.prices, "/v8/finance/chart/" + url_quote(symbol, safe=""), params)
        result = ((data or {}).get("chart") or {}).get("result") or []
        if not result or not result[0].get("timestamp"):
            return None
        answer = result[0]
        table = answer["indicators"]["quote"][0]
        adjusted = (answer["indicators"].get("adjclose") or [{}])[0].get("adjclose")
        bars = {name: [] for name in ("t", "open", "high", "low", "close", "volume")}
        shift = answer["meta"].get("gmtoffset") or 0
        for i, stamp in enumerate(answer["timestamp"]):
            close = table["close"][i]
            if close is None:
                continue
            # past prices are restated for dividends, as the Windows app does, so returns are fair
            factor = adjusted[i] / close if adjusted and adjusted[i] and close else 1.0
            row = [stamp] + [None if table[n][i] is None else table[n][i] * factor for n in ("open", "high", "low")]
            row += [close * factor, table["volume"][i] or 0]
            if params.get("interval") == "1d" and bars["t"] and \
                    (bars["t"][-1] + shift) // 86400 == (stamp + shift) // 86400:
                for name in bars:                   # today's bar can come twice: keep the newer one
                    bars[name].pop()
            for name, value in zip(bars, row):
                bars[name].append(value)
        if not bars["t"]:
            return None
        paid = ((answer.get("events") or {}).get("dividends") or {}).values()
        dividends = sorted((d["date"], d["amount"]) for d in paid if d.get("amount"))
        return answer["meta"], bars, dividends

    def _ten_years(self, symbol):
        """Ten years of daily prices, kept for 15 minutes: every range from 1M to 5Y is cut from it."""
        kept = self._daily.get(symbol)
        if kept and self.clock() - kept[0] < DAILY_KEEP:
            return kept[1]
        try:
            found = self._chart(symbol, range="10y", interval="1d", events="div,split")
        except (SourceBusy, SourceFailed):
            if kept:
                return kept[1]
            raise
        self._keep(self._daily, symbol, found, most=60)
        return found

    def _keep(self, store, key, value, most):
        with self._lock:
            store[key] = (self.clock(), value)
            while len(store) > most:
                del store[min(store, key=lambda k: store[k][0])]

    def history(self, symbol, range_key):
        _, interval, span = core.RANGES[range_key]
        if interval != "1d":                        # 1D and 5D: prices through the day
            found = self._chart(symbol, range=core.RANGES[range_key][0], interval=interval, includePrePost="false")
            return found and self._columns(interval, found[1])
        found = self._ten_years(symbol)
        if found is None:
            return None
        facts, bars, _ = found
        if range_key == "MAX":
            began = facts.get("firstTradeDate")
            if began is not None and bars["t"][0] - began > 40 * 86400:     # older than the ten years held
                weekly = self._chart(symbol, period1=int(began), period2=int(self.clock()), interval="1wk")
                if weekly:      # 10 and 40 weeks are the weekly versions of the 50 and 200 day averages
                    return self._columns("1wk", weekly[1], averages(weekly[1]["close"], 10),
                                         averages(weekly[1]["close"], 40))
        ma50, ma200 = averages(bars["close"], 50), averages(bars["close"], 200)
        shift = facts.get("gmtoffset") or 0
        last = bars["t"][-1] + shift
        if span == "ytd":
            start = datetime(when(last).year, 1, 1, tzinfo=timezone.utc).timestamp()
        elif span:
            start = last - span * 86400
        else:
            start = -math.inf
        first = next((i for i, t in enumerate(bars["t"]) if t + shift >= start), 0)
        cut = {name: values[first:] for name, values in bars.items()}
        return self._columns("1d", cut, ma50[first:], ma200[first:])

    @staticmethod
    def _columns(interval, bars, ma50=None, ma200=None):
        out = {"interval": interval, "t": list(bars["t"])}
        for name in ("open", "high", "low", "close"):
            out[name] = [number(v) for v in bars[name]]
        out["volume"] = [number(v, 0) for v in bars["volume"]]
        if ma50 is not None:
            out["ma50"], out["ma200"] = [number(v) for v in ma50], [number(v) for v in ma200]
        return out

    # --- finding things ---------------------------------------------------------------------------------
    def search(self, query):
        data = self._json(self.prices, "/v1/finance/search",
                          {"q": query, "quotesCount": 8, "newsCount": 0, "listsCount": 0})
        found = []
        for item in (data or {}).get("quotes") or []:
            if item.get("symbol") and item.get("isYahooFinance", True):
                found.append({"symbol": item["symbol"],
                              "name": core.tidy_name(item.get("shortname") or item.get("longname") or ""),
                              "type": item.get("typeDisp") or item.get("quoteType") or "",
                              "exchange": item.get("exchDisp") or item.get("exchange") or "",
                              "sector": item.get("sectorDisp") or item.get("sector") or "",
                              "industry": item.get("industryDisp") or item.get("industry") or ""})
        return found

    def movers(self, kind):
        """Today's biggest gainers, losers or most traded stocks."""
        data = self._json(self.prices, "/v1/finance/screener/predefined/saved",
                          {"scrIds": kind, "count": 10, "formatted": "false"})
        lists = ((data or {}).get("finance") or {}).get("result") or [{}]
        return [{"symbol": q["symbol"], "name": core.tidy_name(q.get("shortName") or q.get("longName") or ""),
                 "price": number(raw(q.get("regularMarketPrice"))),
                 "pct": number(raw(q.get("regularMarketChangePercent")))}
                for q in lists[0].get("quotes") or [] if q.get("symbol")]

    # --- company details ----------------------------------------------------------------------------------
    def _summary(self, symbol):
        """Yahoo's own details for one symbol as {module: facts}, through whichever door is open.
        None when both doors are shut or Yahoo has nothing; the caller then works things out itself."""
        kept = self._summaries.get(symbol)
        if kept and self.clock() - kept[0] < SUMMARY_KEEP:
            return kept[1]
        for ask in (self._summary_from_service, self._summary_from_page):
            try:
                found = ask(symbol)
            except (SourceBusy, SourceFailed):
                continue
            if found:
                self._keep(self._summaries, symbol, found, most=200)
                return found
        return kept[1] if kept else None

    def _summary_from_service(self, symbol):
        door = self.details_door
        for _ in range(2):
            if self._crumb is None:
                if door.shut_for():
                    raise SourceBusy("The details service is resting.", door.shut_for())
                try:
                    self.session().get("https://fc.yahoo.com/", allow_redirects=True)     # sets the cookie
                except Exception:
                    pass                            # it always answers "not found", but the cookie is what counts
                crumb = (self._get(door, "/v1/test/getcrumb") or "").strip()
                if not crumb or len(crumb) > 40 or "<" in crumb:
                    door.refused("no token")
                    raise SourceFailed("no token")
                self._crumb = crumb
            try:
                data = self._json(door, "/v10/finance/quoteSummary/" + url_quote(symbol, safe=""),
                                  {"modules": MODULES, "formatted": "false", "crumb": self._crumb,
                                   "enableQSPExpandedEarnings": "true", "corsDomain": "finance.yahoo.com"})
            except SourceFailed as exc:
                if getattr(exc, "status", None) in (401, 403):      # the token has run out: fetch a new one
                    self._crumb = None
                    continue
                raise
            result = ((data or {}).get("quoteSummary") or {}).get("result") or []
            return result[0] if result else None
        door.refused("the token was turned down twice")
        return None

    def _summary_from_page(self, symbol):
        text = self._get(self.page, f"/quote/{url_quote(symbol, safe='')}/", hosts=(SITE,))
        if not text:
            return None
        marker = "/v10/finance/quoteSummary/" + url_quote(symbol, safe="")
        for tag in re.finditer(r"<script\b([^>]*)>(.*?)</script>", text, re.S):
            if "data-url" in tag.group(1) and marker in html.unescape(tag.group(1)):
                try:
                    body = json.loads(json.loads(tag.group(2))["body"])
                    return body["quoteSummary"]["result"][0]
                except (ValueError, KeyError, IndexError, TypeError):
                    break
        self.page.failed("the page came without its details")
        return None

    @staticmethod
    def _facts(summary):
        """One flat set of facts under the names insight_core's rules use (DETAIL_FIELDS)."""
        facts = {}
        for module in ("defaultKeyStatistics", "summaryDetail", "financialData", "summaryProfile", "assetProfile",
                       "quoteType", "price"):
            for name, value in (summary.get(module) or {}).items():
                value = raw(value)
                if isinstance(value, bool) or not isinstance(value, (int, float, str)) or value == "":
                    continue
                if isinstance(value, float) and not math.isfinite(value):
                    continue
                facts[name] = value
        facts["fullExchangeName"] = facts.get("exchangeName") or facts.get("exchange")
        for short, tidy in (("sector", "sectorDisp"), ("industry", "industryDisp")):
            if facts.get(tidy):
                facts[short] = facts[tidy]
        if not facts.get("trailingAnnualDividendYield") and facts.get("yield"):     # how funds report it
            facts["trailingAnnualDividendYield"] = facts["yield"]
        return facts

    def details(self, symbol):
        summary = self._summary(symbol)
        facts = self._facts(summary) if summary else None
        partial = facts is None
        if partial:
            facts = self._worked_out(symbol)
            if facts is None:
                return None
        if not facts.get("quoteType") and core.is_missing(facts.get("regularMarketPrice")):
            return None         # Yahoo knows neither what it is nor what it costs: not a real symbol
        kept = {name: facts[name] for name in (*DETAIL_FIELDS, "dividendRate", "trailingAnnualDividendRate")
                if facts.get(name) is not None}
        kept.setdefault("symbol", symbol)
        if partial:
            kept["partial"] = True
        return kept

    def _worked_out(self, symbol):
        """The same facts worked out from ten years of prices and the published statements."""
        found = self._ten_years(symbol)
        if found is None:
            return None
        meta, bars, dividends = found
        price = meta.get("regularMarketPrice") or bars["close"][-1]
        facts = {"symbol": symbol, "shortName": meta.get("shortName"), "longName": meta.get("longName"),
                 "quoteType": meta.get("instrumentType"), "currency": meta.get("currency"),
                 "fullExchangeName": meta.get("fullExchangeName"), "regularMarketPrice": price,
                 "regularMarketDayLow": meta.get("regularMarketDayLow"),
                 "regularMarketDayHigh": meta.get("regularMarketDayHigh"),
                 "regularMarketVolume": meta.get("regularMarketVolume"),
                 "fiftyTwoWeekLow": meta.get("fiftyTwoWeekLow"), "fiftyTwoWeekHigh": meta.get("fiftyTwoWeekHigh"),
                 "regularMarketOpen": bars["open"][-1]}
        priced = self._quote(meta, bars["close"][-3:])
        facts["regularMarketPreviousClose"] = priced["prev"] if priced else None
        traded = [v for v in bars["volume"][-63:] if v]
        if traded:
            facts["averageVolume"] = sum(traded) / len(traded)
        year = [amount for stamp, amount in dividends if stamp > self.clock() - 370 * 86400]
        if year and price:
            facts["trailingAnnualDividendRate"] = sum(year)
            facts["trailingAnnualDividendYield"] = sum(year) / price
            facts["lastDividendValue"] = dividends[-1][1]
        try:
            for item in self.search(symbol):
                if item["symbol"] == symbol:
                    facts["sector"], facts["industry"] = item["sector"] or None, item["industry"] or None
                    break
            if facts["quoteType"] == "EQUITY":
                facts["beta"] = self._beta(symbol, bars)
                facts.update(self._statements(symbol, price))
        except (SourceBusy, SourceFailed):
            pass                                    # the chart and the price are still worth showing
        return facts

    def _beta(self, symbol, bars):
        """How much the stock moves with the S&P 500: five years of monthly changes."""
        market = self._ten_years("^GSPC")
        if market is None or symbol == "^GSPC":
            return None

        def months(prices):
            ends = {}
            for stamp, close in zip(prices["t"], prices["close"]):
                day = when(stamp)
                ends[day.year * 12 + day.month] = close
            return {m: ends[m] / ends[m - 1] - 1 for m in ends if m - 1 in ends and ends[m - 1]}

        mine, index = months(bars), months(market[1])
        shared = sorted(set(mine) & set(index))[-60:]
        if len(shared) < 24:
            return None
        a, b = [mine[m] for m in shared], [index[m] for m in shared]
        mean_a, mean_b = sum(a) / len(a), sum(b) / len(b)
        spread = sum((y - mean_b) ** 2 for y in b)
        return sum((x - mean_a) * (y - mean_b) for x, y in zip(a, b)) / spread if spread else None

    def _statements(self, symbol, price):
        """The ratios insight_core judges, worked out from the company's published statements."""
        now = int(self.clock())
        data = self._json(self.prices, "/ws/fundamentals-timeseries/v1/finance/timeseries/" + url_quote(symbol, safe=""),
                          {"symbol": symbol, "type": ",".join(STATEMENT_LINES), "period1": now - 560 * 86400,
                           "period2": now})
        lines = {}
        for item in ((data or {}).get("timeseries") or {}).get("result") or []:
            name = (item.get("meta") or {}).get("type", [None])[0]
            rows = [(row["asOfDate"], raw(row["reportedValue"])) for row in item.get(name) or [] if row]
            if rows:
                lines[name] = sorted(rows)

        def latest(name):
            return lines[name][-1][1] if name in lines else None

        def year_before(name):
            """The value for the same quarter a year earlier."""
            rows = lines.get(name) or []
            if not rows:
                return None
            last = datetime.fromisoformat(rows[-1][0])
            return next((v for day, v in rows if abs((last - datetime.fromisoformat(day)).days - 365) <= 20), None)

        def ratio(a, b):
            return a / b if a is not None and b else None

        def typical(name):
            """The average of now and a year ago, the usual base for returns."""
            pair = [v for v in (latest(name), year_before(name)) if v is not None]
            return sum(pair) / len(pair) if pair else None

        profit, gross = latest("trailingNetIncome"), latest("trailingGrossProfit")
        common = latest("trailingNetIncomeCommonStockholders") or profit
        cost = latest("trailingCostOfRevenue")
        sales = gross + cost if gross is not None and cost is not None else latest("trailingOperatingRevenue")
        equity, shares = latest("quarterlyStockholdersEquity"), latest("quarterlyOrdinarySharesNumber")
        liquid = [v for v in (latest("quarterlyCashCashEquivalentsAndShortTermInvestments"),
                              latest("quarterlyReceivables")) if v is not None]
        debts_due = latest("quarterlyCurrentLiabilities")
        earned = ratio(common, shares)              # earnings per share
        facts = {"grossMargins": ratio(gross, sales), "operatingMargins": ratio(latest("trailingOperatingIncome"), sales),
                 "profitMargins": ratio(profit, sales), "returnOnEquity": ratio(profit, typical("quarterlyStockholdersEquity")),
                 "returnOnAssets": ratio(profit, typical("quarterlyTotalAssets")),
                 "currentRatio": ratio(latest("quarterlyCurrentAssets"), debts_due),
                 "quickRatio": ratio(sum(liquid), debts_due) if liquid else None,
                 "freeCashflow": latest("trailingFreeCashFlow"), "trailingEps": earned,
                 "enterpriseToEbitda": latest("trailingEnterprisesValueEBITDARatio")}
        owed = ratio(latest("quarterlyTotalDebt"), equity)
        facts["debtToEquity"] = owed * 100 if owed is not None else None    # Yahoo writes 0.84 as 84
        for name, line in (("revenueGrowth", "quarterlyOperatingRevenue"), ("earningsGrowth", "quarterlyNetIncome")):
            now_, before = latest(line), year_before(line)
            facts[name] = now_ / before - 1 if now_ is not None and before and before > 0 else None
        paid = latest("trailingCashDividendsPaid")
        if profit and profit > 0:
            facts["payoutRatio"] = -paid / profit if paid else 0.0
        if shares and price:
            value = shares * price
            facts["marketCap"] = value
            facts["trailingPE"] = price / earned if earned and earned > 0 else None
            facts["priceToBook"] = ratio(value, equity)
            facts["priceToSalesTrailing12Months"] = ratio(value, sales)
        return {name: value for name, value in facts.items() if value is not None}

    # --- earnings and dates -----------------------------------------------------------------------------
    def earnings(self, symbol):
        summary = self._summary(symbol)
        if not summary:
            if self.details_door.shut_for() or self.page.shut_for():
                raise SourceBusy("Earnings are resting for a moment.", 60)
            return None
        facts = self._facts(summary)
        report = summary.get("earnings") or {}
        quarters = [{k: raw(v) for k, v in q.items()} for q in (report.get("earningsChart") or {}).get("quarterly") or []]
        quarters = [q for q in quarters if q.get("actual") is not None and q.get("reportedDate")]
        quarters.sort(key=lambda q: q["reportedDate"])
        result = {"last": None, "next": self._next_report(summary), "record": []}
        for q in quarters[-4:]:
            surprise = self._surprise(q)
            if surprise is not None:
                result["record"].append((when(q["reportedDate"]), surprise))
        if quarters:
            q = quarters[-1]
            reported = when(q["reportedDate"])
            timing = self._timing(reported)
            books = {b.get("date"): b for b in (report.get("financialsChart") or {}).get("quarterly") or []}
            book = books.get(q.get("date")) or {}
            profit, growth = raw(book.get("earnings")), facts.get("earningsQuarterlyGrowth")
            sales_growth = facts.get("revenueGrowth")
            result["last"] = {
                "date": reported, "timing": timing, "eps": float(q["actual"]),
                "estimate": number(q.get("estimate")), "surprise": self._surprise(q),
                "revenue": raw(book.get("revenue")),
                "revenue_growth": sales_growth * 100 if sales_growth is not None and book else None,
                "quarter": when(q["periodEndDate"]).replace(tzinfo=None) if q.get("periodEndDate") else None,
                "net_income": profit,
                "net_income_prev": profit / (1 + growth) if profit and profit > 0 and growth is not None
                and growth > -1 else None,
                "reaction": self._reaction(symbol, reported, timing)}
        return result if result["last"] or result["next"] else None

    @staticmethod
    def _surprise(q):
        given = number(q.get("surprisePct"), 2)
        if given is not None:
            return given
        actual, estimate = q.get("actual"), q.get("estimate")
        return round((actual / estimate - 1) * 100, 2) if actual is not None and estimate and estimate > 0 else None

    @staticmethod
    def _timing(moment):
        """'before the market opens', 'after the market closes'... from the time of a report."""
        local = eastern(moment)
        minutes = local.hour * 60 + local.minute
        if minutes == 0:
            return "time not confirmed yet"
        if minutes < 9 * 60 + 30:
            return "before the market opens"
        return "after the market closes" if minutes >= 16 * 60 else "during market hours"

    def _next_report(self, summary):
        dates = (summary.get("calendarEvents") or {}).get("earnings") or {}
        stamps = [raw(d) for d in dates.get("earningsDate") or []]
        stamps = [s for s in stamps if s and s > self.clock() - 12 * 3600]
        if not stamps:
            return None
        moment = when(min(stamps))
        timing = self._timing(moment)
        unsure = bool(dates.get("isEarningsDateEstimate"))
        return {"date": moment, "timing": timing, "expected": unsure,
                "time": "" if unsure or "confirmed" in timing else core.clock_time(eastern(moment)) + " ET",
                "estimate": number(raw(dates.get("earningsAverage"))),
                "revenue_estimate": number(raw(dates.get("revenueAverage")), 0)}

    def _reaction(self, symbol, reported, timing):
        """How the stock moved on the first trading day after the report: (percent, words) or None."""
        try:
            found = self._ten_years(symbol)
        except (SourceBusy, SourceFailed):
            return None
        if found is None:
            return None
        meta, bars, _ = found
        shift = meta.get("gmtoffset") or 0
        days = [when(t + shift).date() for t in bars["t"]]
        report = eastern(reported).date()
        late = timing == "after the market closes"      # the move shows up the next morning
        before = [i for i, d in enumerate(days) if (d <= report if late else d < report)]
        after = [i for i, d in enumerate(days) if (d > report if late else d >= report)]
        if not before or not after:
            return None
        move = (bars["close"][after[0]] / bars["close"][before[-1]] - 1) * 100
        return move, "the next trading day" if late else "on the day of the report"

    def profile(self, symbol):
        """What the Portfolio and Calendar pages need about a symbol: its sector, its dividend and the
        dates coming up. None when Yahoo doesn't know it."""
        summary = self._summary(symbol)
        facts = self._facts(summary) if summary else self._worked_out(symbol)
        if not facts:
            return None
        kind = facts.get("quoteType")
        out = {"symbol": symbol, "name": core.tidy_name(facts.get("shortName") or facts.get("longName") or ""),
               "type": kind,
               "sector": "ETFs & funds" if kind in FUND_TYPES else "Crypto" if kind == "CRYPTOCURRENCY"
               else facts.get("sector") or "Other",
               "dividend": facts.get("dividendRate") or facts.get("trailingAnnualDividendRate") or 0,
               "last_dividend": facts.get("lastDividendValue"), "earnings": None, "ex_dividend": None,
               "dividend_paid": None, "partial": summary is None}
        if summary:
            out["earnings"] = self._next_report(summary) if kind == "EQUITY" else None
            dates = summary.get("calendarEvents") or {}
            for name, field in (("ex_dividend", "exDividendDate"), ("dividend_paid", "dividendDate")):
                stamp = raw(dates.get(field))
                if stamp and stamp > self.clock() - 86400:
                    out[name] = when(stamp)
        return out
