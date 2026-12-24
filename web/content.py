"""What the pages need to know that isn't market data: lists, wording, colours, outlets and explanations.
Sent once as a small script (/content.js), written from insight_core so both versions say the same.
"""

import json

import insight_core as core

# One line for each page: what it is called, where it lives and what a search engine should be told.
PAGES = [
    {"id": "home", "path": "/", "name": "Home",
     "title": "Insight by Milton: free stock market app from The Milton Review",
     "description": "A free stock market dashboard for students and curious readers: today's market in plain "
                    "English, stock charts, news from 24 outlets, a portfolio tracker and Treasury yields. No account.",
     "words": "start brief snapshot movers quotes"},
    {"id": "markets", "path": "/markets", "name": "Markets",
     "title": "Stock charts, sectors and company ratings | Insight by Milton",
     "description": "U.S. stock indexes, sectors and the largest companies. Search any stock for its chart, key "
                    "statistics, last earnings report and a plain-English rating of its fundamentals.",
     "words": "stocks overview indices sectors chart"},
    {"id": "news", "path": "/news", "name": "News",
     "title": "Market news from 24 outlets with bias ratings | Insight by Milton",
     "description": "Business and market headlines from 24 news outlets, ordered from left to right by AllSides "
                    "rating, with a tag that says whether each story is free to read.",
     "words": "headlines articles outlets"},
    {"id": "watchlist", "path": "/watchlist", "name": "Watchlist",
     "title": "Stock watchlist with price alerts | Insight by Milton",
     "description": "Keep an eye on the stocks you choose, with one-month charts and price alerts. Saved in your "
                    "own browser, with no account.",
     "words": "saved symbols alerts"},
    {"id": "portfolio", "path": "/portfolio", "name": "Portfolio",
     "title": "Free portfolio tracker with no account | Insight by Milton",
     "description": "Track real or practice holdings: value, gains, allocation, dividends and performance against "
                    "the S&P 500. Import a broker's CSV. Everything stays in your browser.",
     "words": "holdings investments shares gains allocation dividends sales"},
    {"id": "calendar", "path": "/calendar", "name": "Calendar",
     "title": "Earnings, Fed and economic report calendar | Insight by Milton",
     "description": "The next four months of Fed decisions, CPI, jobs, GDP and retail sales reports, with earnings "
                    "and dividend dates for the stocks you follow.",
     "words": "earnings dividends fed cpi jobs gdp events schedule"},
    {"id": "bonds", "path": "/bonds", "name": "Bond Market",
     "title": "Treasury yield curve today, explained | Insight by Milton",
     "description": "The U.S. Treasury yield curve today, a month ago and a year ago, the 2s10s and 3-month spreads, "
                    "and what they say about a recession, in plain English.",
     "words": "treasury yields yield curve bonds recession"},
]
# Reached from Markets, so it isn't one of the seven pages in the menu.
COMPARE = {"id": "compare", "path": "/compare", "name": "Compare",
           "title": "Compare stocks side by side | Insight by Milton",
           "description": "Put up to five stocks, ETFs or cryptocurrencies on one chart and compare their returns, "
                          "valuation, margins, growth, debt and dividends in one table. Free, no account."}


def content():
    order = sorted(core.NEWS_SOURCES, key=lambda s: (core.BIAS_SCALE.index(s["bias"]), s["name"]))
    return {
        "app": core.APP_NAME,
        "links": {"site": core.SITE_URL, "blog": core.BLOG_URL, "releases": core.RELEASES_URL,
                  "setup": core.SETUP_URL, "email": core.CONTACT_EMAIL,
                  "insight": core.SITE_URL + "/insight",
                  "allsides": "https://www.allsides.com/media-bias/media-bias-rating-methods"},
        "pages": PAGES,
        "quotes": core.QUOTES,
        "snapshot": core.SNAPSHOT,
        "indexes": core.INDEXES,
        "sectors": core.SECTORS,
        "companies": core.BIG_STOCKS,
        "watchlist": core.DEFAULT_WATCHLIST,
        "ranges": list(core.RANGES),
        "rangeWords": core.RANGE_WORDS,
        "overviewRanges": list(core.OVERVIEW_RANGES),
        "maturities": [label for label, _ in core.MATURITIES],
        "outlets": [{k: s[k] for k in ("id", "name", "short", "color", "bias", "site", "allsides", "facts", "about",
                                       "access")} for s in order],
        "biasScale": core.BIAS_SCALE, "biasColors": core.BIAS_COLORS, "biasMeaning": core.BIAS_MEANING,
        "topics": core.NEWS_TOPICS,
        "fundamentals": [{"name": group, "metrics": [
            {"name": spec["name"], "about": spec["about"],
             "rules": [{"rating": rating, "text": rule} for rating, rule in core.describe_cutoffs(spec)]}
            for spec in metrics]} for group, metrics in core.FUNDAMENTALS],
        "glossary": [{"term": term, "words": words, "text": text, "page": page}
                     for term, words, text, page in core.GLOSSARY],
        "csv": {"columns": {field: sorted(names) for field, names in core.CSV_COLUMNS.items()},
                "labels": core.CSV_LABELS, "skip": core.NOT_HOLDINGS.pattern},
        "colors": {"names": core.COLOR_NAMES, "themes": core.THEMES, "presets": core.COLOR_PRESETS,
                   "colorblind": core.COLORBLIND_UPDOWN},
        "paces": core.REFRESH_PACES, "defaultPace": core.DEFAULT_PACE, "closedMinutes": core.CLOSED_MARKET_MINUTES,
    }


def content_js():
    text = json.dumps(content(), ensure_ascii=False, separators=(",", ":"))
    return "/* Written by web/content.py from insight_core. */\nwindow.INSIGHT=" + text.replace("</", "<\\/") + ";\n"
