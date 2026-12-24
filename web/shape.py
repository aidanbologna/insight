"""Turns what the data source returned into the plain data the pages receive.

The wording and the rules (today's brief, key statistics, fundamentals ratings, the earnings summary)
all come from insight_core, so the web pages say exactly what the Windows app says.
"""

import math
from datetime import date, datetime, timedelta

import insight_core as core

from .service import iso


def plain(value):
    """Make a value safe to send as JSON: dates become text, "not a number" becomes null."""
    if isinstance(value, dict):
        return {str(k): plain(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [plain(v) for v in value]
    if isinstance(value, bool) or value is None or isinstance(value, (str, int)):
        return value
    if isinstance(value, float):
        return value if math.isfinite(value) else None
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    try:                                    # numpy numbers and anything else number-like
        number = float(value)
        return number if math.isfinite(number) else None
    except (TypeError, ValueError):
        return str(value)


def freshness(service, answers, as_of=None):
    """The "how old is this" part of every answer: when it was fetched, and a sentence if it's old."""
    answers = list(answers)
    stale = any(a.stale for a in answers)
    if as_of is None:
        as_of = min((a.fetched for a in answers), default=service.clock())
    return {"as_of": iso(as_of), "stale": stale, "notice": service.notice() if stale else None,
            "source": service.source.name, "market": market()}


def age(answer):
    """The same for answers that come straight from their publisher."""
    return {"as_of": iso(answer.fetched), "stale": answer.stale, "market": market()}


def quote(q):
    shaped = {"last": round(q["last"], 4), "prev": round(q["prev"], 4), "change": round(q["change"], 4),
              "pct": round(q["pct"], 4), "high": round(q["high"], 4), "low": round(q["low"], 4),
              "volume": q["volume"], "spark": [round(v, 4) for v in q["spark"]]}
    return {**shaped, **{name: q[name] for name in ("name", "type") if q.get(name)}}


def refresh_seconds(anything=True):
    """How often a page of prices should come back: every minute while the market is open and slower while it
    is closed, as in the Windows app. With nothing to show at all, soon, whatever the hour."""
    if not anything:
        return 150
    return 60 if core.market_status()[0] else core.CLOSED_MARKET_MINUTES * 60


def market():
    """Whether the market is open, in words, and the moment it closes so the page can count down to it."""
    is_open, text = core.market_status()
    hours = core.market_hours(core.now_eastern().date()) if is_open else None
    return {"open": is_open, "text": text, "closes": iso(hours[1].timestamp()) if hours else None}


def snapshot(service, priced):
    """The Home page: today's date, the brief and the eight cards."""
    quotes = {sym: a.value for sym, a in priced.items()}
    cards = []
    for label, symbol, kind in core.SNAPSHOT:
        q = quotes.get(symbol)
        cards.append({"label": label, "symbol": symbol, "kind": kind, **(quote(q) if q else {"last": None})})
    return plain({
        "date": core.now_eastern().strftime("%A, %B %d").replace(" 0", " "),
        "brief": core.compose_brief(quotes),
        "cards": cards,
        "refresh_seconds": refresh_seconds(bool(quotes)),
        **freshness(service, priced.values()),
    })


def quotes(service, priced, missing):
    return plain({"quotes": {sym: quote(a.value) for sym, a in priced.items()}, "missing": missing,
                  "refresh_seconds": refresh_seconds(bool(priced)),
                  **freshness(service, priced.values())})


def movers(service, kind, answer):
    return plain({"kind": kind, "rows": answer.value or [], **freshness(service, [answer])})


def lines(service, range_key, words, answer):
    """Several symbols' closes on one list of times: the index chart and the portfolio chart."""
    return plain({"range": range_key, "words": words, **answer.value, **freshness(service, [answer])})


# --- news and The Milton Review ---------------------------------------------------------------------------
def news(answer):
    return plain({"stories": answer.value["stories"], "counts": answer.value["counts"], **age(answer)})


def outlet(outlet_id, answer):
    return plain({"outlet": outlet_id, "stories": answer.value["by_outlet"].get(outlet_id, [])[:9], **age(answer)})


def stock_news(symbol, answer, coverage):
    found = answer.value or {"stories": [], "names": []}
    followed = sum(1 for item in found["stories"] if item["source"] in core.SOURCES_BY_ID)
    return plain({"symbol": symbol, "stories": found["stories"], "names": found["names"], "followed": followed,
                  "others": len(found["stories"]) - followed, "earnings_story": coverage, **age(answer)})


def articles(answer):
    return plain({"articles": answer.value or [], **age(answer)})


# --- bonds and the calendar -------------------------------------------------------------------------------
def treasury(answer):
    return plain({**answer.value, **age(answer)})


def company_events(profile):
    """The dates coming up for one company, worded like the Windows app's calendar."""
    name, symbol = profile["name"] or profile["symbol"], profile["symbol"]
    events = []
    report = profile.get("earnings")
    if report:
        parts = []
        if report.get("estimate") is not None:
            parts.append(f"EPS estimate ${report['estimate']:.2f}")
        if report.get("revenue_estimate"):
            parts.append(f"revenue estimate ${core.fmt_big(report['revenue_estimate'])}")
        if report.get("expected"):
            parts.append("date not confirmed yet")
        day = report["date"].astimezone(core.EASTERN) if core.EASTERN else report["date"]
        events.append({"type": "earnings", "date": day.date(), "symbol": symbol, "time": report.get("time") or "",
                       "title": f"{name} earnings", "detail": " · ".join(parts) or "Quarterly results"})
    paid = profile.get("last_dividend")
    each = f" · last dividend ${paid:.2f} per share" if paid else ""
    for field, title, detail in (
            ("ex_dividend", "ex-dividend date", "Own the shares before this day to receive the next dividend"),
            ("dividend_paid", "dividend paid", "Payment date")):
        if profile.get(field):
            events.append({"type": "dividend", "date": profile[field].date(), "symbol": symbol, "time": "",
                           "title": f"{name} {title}", "detail": detail + each})
    return events


def calendar(economy, profiles, days=125):
    """Everything on the calendar for the next four months, in date order."""
    events = [{**e, "date": e["date"].date()} for e in (economy.value or {}).get("events", []) if e.get("date")]
    for answer in profiles.values():
        if answer.value:
            events += company_events(answer.value)
    today = core.now_eastern().date()
    order = {"fed": 0, "economy": 1, "earnings": 2, "dividend": 3}
    events = [e for e in events if today <= e["date"] <= today + timedelta(days=days)]
    events.sort(key=lambda e: (e["date"], order[e["type"]], e["title"]))
    return plain({"today": today, "events": events, "failed": (economy.value or {}).get("failed", []),
                  "companies": sum(1 for a in profiles.values() if a.value), **age(economy)})


def profiles(service, found):
    return plain({"profiles": {symbol: a.value for symbol, a in found.items() if a.value},
                  "missing": [symbol for symbol, a in found.items() if not a.value],
                  **freshness(service, found.values())})


def history(service, symbol, range_key, answer):
    return plain({"symbol": symbol, "range": range_key, "words": core.RANGE_WORDS[range_key], **answer.value,
                  **freshness(service, [answer])})


def search(service, query, answer):
    return plain({"query": query, "results": answer.value or [], **freshness(service, [answer])})


def key_statistics(info):
    """The rows of the Windows app's "Key Statistics" box."""
    def span(low, high):
        if core.is_missing(low) or core.is_missing(high):
            return None
        return f"{core.fmt_price(low)} – {core.fmt_price(high)}"

    dividend = info.get("trailingAnnualDividendYield")
    rows = [
        ("Open", core.fmt_price(info.get("regularMarketOpen") or info.get("open"))),
        ("Previous close", core.fmt_price(info.get("regularMarketPreviousClose"))),
        ("Day range", span(info.get("regularMarketDayLow") or info.get("dayLow"),
                           info.get("regularMarketDayHigh") or info.get("dayHigh"))),
        ("52-week range", span(info.get("fiftyTwoWeekLow"), info.get("fiftyTwoWeekHigh"))),
        ("Volume", core.fmt_big(info.get("regularMarketVolume") or info.get("volume"))),
        ("Avg. volume", core.fmt_big(info.get("averageVolume"))),
        ("Market cap", core.fmt_big(info.get("marketCap"))),
        ("P/E (TTM)", core.fmt_price(info.get("trailingPE"))),
        ("Forward P/E", core.fmt_price(info.get("forwardPE"))),
        ("EPS (TTM)", core.fmt_price(info.get("trailingEps"))),
        ("Dividend yield", f"{dividend * 100:.2f}%" if dividend else None),
        ("Beta", core.fmt_price(info.get("beta"))),
        ("Sector", info.get("sector")),
        ("Industry", info.get("industry")),
    ]
    return [{"label": label, "value": value} for label, value in rows if value and value != "—"]


def comparison(info):
    """The rows of the "Compare stocks" table: {row: {"value", "rating"}}."""
    dividend = info.get("trailingAnnualDividendYield")
    rows = {"Market cap": {"value": core.fmt_big(info.get("marketCap"))},
            "Dividend yield": {"value": f"{dividend * 100:.2f}%" if dividend else "—"},
            "Beta": {"value": core.fmt_price(info.get("beta"))}}
    company = info.get("quoteType") == "EQUITY"
    for _, metrics in core.FUNDAMENTALS:
        for spec in metrics:
            if spec["name"] in ("P/E (TTM)", "Forward P/E", "Profit margin", "Revenue growth", "Debt / Equity"):
                rating, text = core.judge_metric(spec, info) if company else (None, "—")
                rows[spec["name"]] = {"value": text, "rating": rating}
    return rows


def fundamentals(info):
    """Every metric with its good / fair / weak rating. None for funds, indexes, crypto and futures,
    and for companies with too little to judge, exactly as the Windows app hides the section."""
    groups, counts = [], {"good": 0, "fair": 0, "weak": 0}
    for group, metrics in core.FUNDAMENTALS:
        rows = []
        for spec in metrics:
            rating, text = core.judge_metric(spec, info)
            if rating:
                counts[rating] += 1
            rows.append({"name": spec["name"], "value": text, "rating": rating, "about": spec["about"],
                         "rules": [{"rating": r, "text": rule} for r, rule in core.describe_cutoffs(spec)]})
        groups.append({"name": group, "metrics": rows})
    if info.get("quoteType") != "EQUITY" or sum(counts.values()) < 3:
        return None
    return {"counts": counts, "groups": groups}


def earnings(symbol, info, result):
    """The earnings box: last report with its plain-English summary, the record, the next date."""
    if not result or (not result.get("last") and not result.get("next")):
        return None
    shaped = {"last": None, "next": result.get("next"), "record": [], "beats": 0}
    last = result.get("last")
    if last:
        word, rating = core.beat_word(last["surprise"])
        names = core.company_names(symbol, info)
        reaction = last.get("reaction")
        shaped["last"] = {**{k: v for k, v in last.items() if k != "reaction"}, "word": word, "rating": rating,
                          "reaction": {"pct": reaction[0], "when": reaction[1]} if reaction else None,
                          "summary": core.earnings_summary(names[0] if names else symbol, last)}
    for when, surprise in result.get("record") or []:
        word, rating = core.beat_word(surprise)
        shaped["record"].append({"date": when, "surprise": surprise, "word": word, "rating": rating})
    shaped["beats"] = sum(1 for row in shaped["record"] if row["surprise"] > 1)
    return shaped


def stock(service, symbol, details, earnings_answer):
    info = details.value
    last, prev = info.get("regularMarketPrice"), info.get("regularMarketPreviousClose")
    known = not core.is_missing(last) and not core.is_missing(prev)
    answers = [details] + ([earnings_answer] if earnings_answer else [])
    return plain({
        "symbol": symbol,
        "name": core.tidy_name(info.get("shortName") or info.get("longName")) or symbol,
        "long_name": core.tidy_name(info.get("longName") or info.get("shortName")) or symbol,
        "type": info.get("quoteType"),
        "exchange": info.get("fullExchangeName") or info.get("exchange"),
        "currency": info.get("currency"),
        "sector": info.get("sector"),
        "industry": info.get("industry"),
        "about": info.get("longBusinessSummary"),
        "price": {"last": last, "prev": prev, "change": round(last - prev, 4) if known else None,
                  "pct": round((last / prev - 1) * 100, 4) if known and prev else None},
        "statistics": key_statistics(info),
        "compare": comparison(info),
        "fundamentals": fundamentals(info),
        "earnings": earnings(symbol, info, earnings_answer.value) if earnings_answer else None,
        "partial": bool(info.get("partial")),
        **freshness(service, answers, as_of=details.fetched),     # the price's age, not the earnings'
    })
