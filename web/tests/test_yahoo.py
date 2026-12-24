"""Tests for the way the server asks Yahoo Finance. A pretend connection answers with small copies of what
Yahoo really sends (recorded in December 2026), so nothing here touches the network.
"""

import json
from datetime import datetime, timezone

import pytest

import insight_core as core
from web.source import DETAIL_FIELDS, SourceBusy, SourceFailed
from web.yahoo import YahooSource, averages, raw

NOW = 1_798_070_000.0               # Wednesday, December 23, 2026, 6:53 PM in New York
OPEN = 1_798_036_200                # 9:30 AM that day
DAY = 86400


class Answer:
    def __init__(self, status, body):
        self.status_code = status
        self.text = body if isinstance(body, str) else json.dumps(body)


class Connection:
    """Answers by the start of the path. Give a function to decide by parameters or by turn."""

    def __init__(self, **answers):
        self.answers, self.asked = answers, []

    def get(self, url, params=None, **_):
        host, _, path = url.partition(".com")
        self.asked.append((host + ".com", path, dict(params or {})))
        for start, answer in self.answers.items():
            if start in path:
                answer = answer(path, params or {}) if callable(answer) else answer
                return answer if isinstance(answer, Answer) else Answer(200, answer)
        return Answer(404, {"error": "nothing here"})


def facts(symbol, price, percent, **more):
    return {"symbol": symbol, "currency": "USD", "fullExchangeName": "NasdaqGS", "instrumentType": "EQUITY",
            "firstTradeDate": 345479400, "gmtoffset": -18000, "regularMarketPrice": price,
            "regularMarketChangePercent": percent, "regularMarketDayHigh": price + 1, "regularMarketDayLow": price - 1,
            "regularMarketVolume": 1000, "shortName": f"{symbol} Inc.", "longName": f"{symbol} Inc.",
            "fiftyTwoWeekHigh": price + 20, "fiftyTwoWeekLow": price - 90, **more}


def spark(**closes):
    return {"spark": {"error": None, "result": [
        {"symbol": symbol, "response": [{"meta": meta, "timestamp": [OPEN - DAY * i for i in range(len(values))][::-1],
                                         "indicators": {"quote": [{"close": values}]}}]}
        for symbol, (meta, values) in closes.items()]}}


def chart(meta, closes, start=None, step=DAY, adjust=None, dividends=()):
    n = len(closes)
    stamps = [(start if start is not None else OPEN - step * (n - 1)) + step * i for i in range(n)]
    result = {"meta": meta, "timestamp": stamps, "indicators": {
        "quote": [{"open": closes, "high": [c and c + 1 for c in closes], "low": [c and c - 1 for c in closes],
                   "close": closes, "volume": [100 + i for i in range(n)]}]}}
    if adjust:
        result["indicators"]["adjclose"] = [{"adjclose": [c and c * adjust for c in closes]}]
    if dividends:
        result["events"] = {"dividends": {str(t): {"date": t, "amount": a} for t, a in dividends}}
    return {"chart": {"result": [result], "error": None}}


APPLE = {
    "price": {"symbol": "AAPL", "quoteType": "EQUITY", "shortName": "Apple Inc.", "longName": "Apple Inc.",
              "exchangeName": "NasdaqGS", "currency": "USD", "regularMarketPrice": {"raw": 342.43, "fmt": "342.43"},
              "regularMarketPreviousClose": {"raw": 341.54}, "marketCap": {"raw": 4976254910464}},
    "summaryProfile": {"sector": "Technology", "industry": "Consumer Electronics",
                       "longBusinessSummary": "Apple Inc. designs phones.", "website": "https://www.apple.com"},
    "summaryDetail": {"trailingPE": {"raw": 38.175}, "forwardPE": {"raw": 32.387}, "beta": {"raw": 1.071},
                      "dividendRate": {"raw": 1.08}, "trailingAnnualDividendYield": {"raw": 0.0031},
                      "payoutRatio": {"raw": 0.118}, "averageVolume": {"raw": 44640900}, "navPrice": {}},
    "defaultKeyStatistics": {"trailingEps": {"raw": 8.97}, "pegRatio": {"raw": 3.86}, "priceToBook": {"raw": 44.4},
                             "enterpriseToEbitda": {"raw": 29.163}, "lastDividendValue": {"raw": 0.27},
                             "earningsQuarterlyGrowth": {"raw": 0.118}},
    "financialData": {"grossMargins": {"raw": 0.48786}, "profitMargins": {"raw": 0.27604},
                      "revenueGrowth": {"raw": 0.117}, "debtToEquity": {"raw": 84.286},
                      "recommendationKey": "buy"},
    "calendarEvents": {"earnings": {"earningsDate": [{"raw": 1801170000}], "isEarningsDateEstimate": True,
                                    "earningsAverage": {"raw": 2.91638}, "revenueAverage": {"raw": 156576228620}},
                       "exDividendDate": {"raw": 1794441600}, "dividendDate": {"raw": 1794787200}},
    "earnings": {
        "earningsChart": {"quarterly": [
            {"date": "2Q2026", "actual": {"raw": 2.02}, "estimate": {"raw": 1.89243}, "surprisePct": "6.74",
             "periodEndDate": 1782777600, "reportedDate": 1785443428},
            {"date": "3Q2026", "actual": {"raw": 2.1}, "estimate": {"raw": 1.98483}, "surprisePct": "5.8",
             "periodEndDate": 1790726400, "reportedDate": 1793655000},
            {"date": "4Q2026", "estimate": {"raw": 2.9}}]},
        "financialsChart": {"quarterly": [
            {"date": "3Q2026", "revenue": {"raw": 114477000000}, "earnings": {"raw": 30711000000}}]}}}


def source(**answers):
    connection = Connection(**answers)
    yahoo = YahooSource(session=connection, clock=lambda: NOW)
    return yahoo, connection


# --- prices --------------------------------------------------------------------------------------------
def test_a_whole_page_of_prices_costs_one_request():
    symbols = [symbol for _, symbol, _ in core.SNAPSHOT]
    yahoo, connection = source(spark=spark(**{s: (facts(s, 100.0, 1.0), [98.0, 99.0099, 100.0]) for s in symbols}))
    found = yahoo.quotes(symbols)
    assert set(found) == set(symbols) and len(connection.asked) == 1
    assert connection.asked[0][2]["symbols"] == ",".join(symbols)


def test_more_than_twenty_symbols_are_split():
    symbols = [f"S{i}" for i in range(33)]
    yahoo, connection = source(spark=lambda path, p: spark(**{s: (facts(s, 10.0, 0.0), [10.0, 10.0])
                                                              for s in p["symbols"].split(",")}))
    assert len(yahoo.quotes(symbols)) == 33
    assert [len(p["symbols"].split(",")) for _, _, p in connection.asked] == [20, 13]


def test_the_change_is_measured_from_the_official_close():
    # a stock: yesterday's close is in the month's prices
    quote = YahooSource._quote(facts("AAPL", 342.43, 0.261), [340.0, 341.54, 342.43])
    assert quote["prev"] == 341.54 and quote["change"] == pytest.approx(0.89) and quote["pct"] == pytest.approx(0.2606, abs=1e-3)
    # the Dow: Yahoo's daily list holds a slightly different close, so its own change is used
    dow = facts("^DJI", 50106.46, 0.653, fulldayPrice=50106.46, fulldayChange=325.23)
    quote = YahooSource._quote(dow, [49574.63, 49799.83, 50106.46])
    assert quote["prev"] == pytest.approx(49781.23) and quote["change"] == pytest.approx(325.23)
    assert quote["spark"] == [49574.63, 49799.83, 50106.46] and quote["high"] == 50107.46


def test_unknown_symbols_are_left_out():
    yahoo, _ = source(spark=spark(AAPL=(facts("AAPL", 5.0, 0.0), [5.0, 5.0])))
    assert list(yahoo.quotes(["AAPL", "ZZZZNOPE"])) == ["AAPL"]
    yahoo, _ = source()                             # Yahoo answers "404" when it knows none of them
    assert yahoo.quotes(["ZZZZNOPE"]) == {}


def test_indexes_share_one_list_of_days_and_weekends_drop_out():
    saturday = OPEN - 4 * DAY
    data = spark(**{"^GSPC": (facts("^GSPC", 3.0, 0.0), [1.0, None, 3.0]), "BTC-USD": (facts("BTC-USD", 9.0, 0.0), [7.0, 8.0, 9.0])})
    data["spark"]["result"][1]["response"][0]["timestamp"] = [OPEN - 2 * DAY, saturday, OPEN]
    yahoo, _ = source(spark=data)
    found = yahoo.closes(["BTC-USD"])
    assert found["t"] == [OPEN - 2 * DAY, OPEN]
    assert found["series"] == {"^GSPC": [1.0, 3.0], "BTC-USD": [7.0, 9.0]}


# --- charts ---------------------------------------------------------------------------------------------
def test_every_daily_range_is_cut_from_one_download():
    closes = [100.0 + i for i in range(400)]
    yahoo, connection = source(**{"/v8/finance/chart/AAPL": chart(facts("AAPL", 499.0, 0.2), closes, adjust=0.5)})
    month, year = yahoo.history("AAPL", "1M"), yahoo.history("AAPL", "1Y")
    assert len(connection.asked) == 1
    assert len(month["t"]) == 31 and len(year["t"]) == 366 and year["t"][-1] == OPEN
    assert month["close"][-1] == 249.5 and month["high"][-1] == 250.0       # restated for dividends
    assert month["ma50"][0] is not None                 # the averages know the days before the ones shown
    assert month["ma50"][-1] == pytest.approx(sum(closes[-50:]) / 50 * 0.5)
    assert datetime.fromtimestamp(yahoo.history("AAPL", "YTD")["t"][0], timezone.utc).strftime("%m-%d") == "01-01"


def test_all_time_uses_weekly_prices_for_old_companies():
    def answer(path, params):
        if params.get("interval") == "1wk":
            assert params["period1"] == 345479400
            return chart(facts("AAPL", 60.0, 0.0), [float(i) for i in range(1, 61)], step=7 * DAY)
        return chart(facts("AAPL", 60.0, 0.0), [50.0, 55.0, 60.0])
    yahoo, _ = source(**{"/v8/finance/chart/": answer})
    bars = yahoo.history("AAPL", "MAX")
    assert bars["interval"] == "1wk" and len(bars["t"]) == 60
    assert bars["ma50"][9] == 5.5 and bars["ma50"][8] is None and bars["ma200"][39] == 20.5


def test_a_day_in_five_minute_steps_skips_gaps_and_a_missing_symbol_is_none():
    yahoo, connection = source(**{"/v8/finance/chart/AAPL": chart(facts("AAPL", 3.0, 0.0), [1.0, None, 3.0], step=300)})
    bars = yahoo.history("AAPL", "1D")
    assert bars["interval"] == "5m" and bars["close"] == [1.0, 3.0] and "ma50" not in bars
    assert connection.asked[0][2] == {"range": "1d", "interval": "5m", "includePrePost": "false"}
    assert yahoo.history("ZZZZNOPE", "1Y") is None


def test_averages():
    assert averages([1, 2, 3, None, 5], 2) == [None, 1.5, 2.5, 2.5, 4.0]
    assert raw({"raw": 3, "fmt": "3"}) == 3 and raw(4) == 4 and raw({}) is None


# --- company details ----------------------------------------------------------------------------------------
def service_door(**more):
    return {"getcrumb": Answer(200, "abc123"), "quoteSummary": {"quoteSummary": {"result": [APPLE]}}, **more}


def test_details_come_from_the_service_when_it_answers():
    yahoo, connection = source(**service_door())
    found = yahoo.details("AAPL")
    assert found["regularMarketPrice"] == 342.43 and found["sector"] == "Technology" and "partial" not in found
    assert found["fullExchangeName"] == "NasdaqGS" and found["pegRatio"] == 3.86 and found["dividendRate"] == 1.08
    assert set(found) <= set(DETAIL_FIELDS) | {"dividendRate", "trailingAnnualDividendRate"}
    yahoo.earnings("AAPL")
    assert sum("quoteSummary" in path for _, path, _ in connection.asked) == 1      # one download, two answers


def test_a_token_that_ran_out_is_replaced():
    turns = iter([Answer(401, "Invalid Crumb"), Answer(401, "Invalid Crumb")])
    yahoo, connection = source(**service_door(quoteSummary=lambda path, p: next(
        turns, {"quoteSummary": {"result": [APPLE]}})))
    assert yahoo.details("AAPL")["trailingPE"] == 38.175
    assert sum("getcrumb" in path for _, path, _ in connection.asked) == 2


@pytest.mark.parametrize("symbol, written", [("AAPL", "AAPL"), ("^GSPC", "%5EGSPC"), ("GC=F", "GC=F")])
def test_the_quote_page_is_the_second_door(symbol, written):
    page = ('<script type="application/json" data-sveltekit-fetched data-url="https://query1.finance.yahoo.com/v10/'
            f'finance/quoteSummary/{written}?formatted=true&amp;modules=price">'
            + json.dumps({"status": 200, "body": json.dumps({"quoteSummary": {"result": [APPLE]}})}) + "</script>")
    yahoo, connection = source(**{"getcrumb": Answer(429, "Too Many Requests"), "/quote/": Answer(200, page)})
    assert yahoo.details(symbol)["longBusinessSummary"].startswith("Apple")
    assert yahoo.details_door.shut_for() > 0 and yahoo.backoff_seconds() == 0       # prices are still open
    assert connection.asked[-1][0] == "https://finance.yahoo.com"


def test_with_both_doors_shut_the_ratios_are_worked_out():
    def lines(path, params):
        rows = {"trailingGrossProfit": [("2026-09-30", 40.0)], "trailingCostOfRevenue": [("2026-09-30", 60.0)],
                "trailingNetIncome": [("2026-09-30", 20.0)], "trailingOperatingIncome": [("2026-09-30", 25.0)],
                "quarterlyStockholdersEquity": [("2025-09-30", 60.0), ("2026-09-30", 100.0)],
                "quarterlyTotalDebt": [("2026-09-30", 50.0)], "quarterlyOrdinarySharesNumber": [("2026-09-30", 10.0)],
                "quarterlyOperatingRevenue": [("2025-09-30", 20.0), ("2026-09-30", 25.0)],
                "trailingCashDividendsPaid": [("2026-09-30", -5.0)]}
        return {"timeseries": {"result": [{"meta": {"type": [name]}, name: [
            {"asOfDate": day, "reportedValue": {"raw": value}} for day, value in values]} for name, values in rows.items()]}}

    prices = [50.0 + (i % 7) for i in range(1300)]
    yahoo, _ = source(**{
        "getcrumb": Answer(429, ""), "/quote/": Answer(503, ""), "timeseries": lines,
        "/v1/finance/search": {"quotes": [{"symbol": "XYZ", "sectorDisp": "Energy", "industryDisp": "Oil", "quoteType": "EQUITY"}]},
        "/v8/finance/chart/": lambda path, p: chart(facts(path.split("/")[-1].split("?")[0], 54.0, 0.0), prices,
                                                    dividends=[(OPEN - 30 * DAY, 0.5), (OPEN - 800 * DAY, 9.0)])})
    found = yahoo.details("XYZ")
    assert found["partial"] is True and found["sector"] == "Energy"
    assert found["grossMargins"] == 0.4 and found["profitMargins"] == 0.2 and found["returnOnEquity"] == 0.25
    assert found["debtToEquity"] == 50 and found["trailingPE"] == 27 and found["marketCap"] == 540
    assert found["revenueGrowth"] == 0.25 and found["payoutRatio"] == 0.25
    assert found["trailingAnnualDividendYield"] == pytest.approx(0.5 / 54) and found["beta"] == pytest.approx(1.0)
    with pytest.raises(SourceBusy):
        yahoo.earnings("XYZ")
    assert yahoo.profile("XYZ")["partial"] is True


def test_the_earnings_box():
    yahoo, _ = source(**service_door(), **{"/v8/finance/chart/AAPL": chart(
        facts("AAPL", 342.43, 0.3), [100.0, 100.0, 103.0], start=1793655000 - 2 * DAY - 25200)})
    found = yahoo.earnings("AAPL")
    last = found["last"]
    assert last["eps"] == 2.1 and last["surprise"] == 5.8 and last["revenue"] == 114477000000
    assert last["revenue_growth"] == pytest.approx(11.7) and last["net_income_prev"] == pytest.approx(27.47e9, rel=1e-3)
    assert last["quarter"] == datetime(2026, 9, 30) and last["timing"] == "after the market closes"
    assert [round(x, 2) for _, x in found["record"]] == [6.74, 5.8]
    assert found["next"]["estimate"] == 2.9164 and found["next"]["expected"] is True and found["next"]["time"] == ""
    text = core.earnings_summary("Apple", last)
    assert text.startswith("Apple beat expectations for the quarter ended September 30, with earnings of $2.10 a share")
    assert "Revenue rose 11.7% from a year earlier to $114.48B" in text


def test_a_profile_has_the_sector_the_dividend_and_the_dates():
    yahoo, _ = source(**service_door())
    found = yahoo.profile("AAPL")
    assert (found["sector"], found["dividend"], found["last_dividend"]) == ("Technology", 1.08, 0.27)
    assert found["earnings"]["date"].date().isoformat() == "2027-01-28"
    assert found["ex_dividend"] is None                     # November's date has passed


# --- going easy on Yahoo -------------------------------------------------------------------------------------
def test_too_many_requests_on_both_hosts_rests_that_door():
    yahoo, connection = source(spark=Answer(429, "Too Many Requests"))
    with pytest.raises(SourceBusy):
        yahoo.quotes(["AAPL"])
    assert [host for host, _, _ in connection.asked] == ["https://query1.finance.yahoo.com", "https://query2.finance.yahoo.com"]
    assert 60 <= yahoo.backoff_seconds() <= 75 and yahoo.is_rate_limit(SourceBusy("x", 1))
    with pytest.raises(SourceBusy):
        yahoo.quotes(["AAPL"])
    assert len(connection.asked) == 2                       # it didn't ask again while resting
    assert yahoo.resting("details") == 0                    # company details can still come through their own doors


def test_the_second_host_is_tried_and_remembered():
    def answer(path, params):
        return Answer(500, "") if len(connection.asked) == 1 else spark(AAPL=(facts("AAPL", 5.0, 0.0), [5.0, 5.0]))
    yahoo, connection = source(spark=answer)
    assert yahoo.quotes(["AAPL"])["AAPL"]["last"] == 5.0
    yahoo.quotes(["AAPL"])
    assert [host[8:14] for host, _, _ in connection.asked] == ["query1", "query2", "query2"]


def test_a_broken_answer_is_a_failure_not_a_crash():
    yahoo, _ = source(spark=Answer(200, "<html>"))
    with pytest.raises(SourceFailed):
        yahoo.quotes(["AAPL"])
    assert yahoo.doors()[0]["failed"] == 1


# --- finding things ---------------------------------------------------------------------------------------------
def test_search_and_movers():
    yahoo, _ = source(**{
        "/v1/finance/search": {"quotes": [{"symbol": "COST", "shortname": "Costco Wholesale Corporation", "typeDisp": "Equity",
                                           "exchDisp": "NASDAQ", "isYahooFinance": True}, {"name": "a private company"}]},
        "/v1/finance/screener": {"finance": {"result": [{"quotes": [
            {"symbol": "SA", "shortName": "Seabridge Gold, Inc.", "regularMarketPrice": 24.65,
             "regularMarketChangePercent": 14.5446}]}]}}})
    assert [r["symbol"] for r in yahoo.search("costco")] == ["COST"]
    assert yahoo.movers("day_gainers") == [{"symbol": "SA", "name": "Seabridge Gold, Inc.", "price": 24.65, "pct": 14.5446}]
