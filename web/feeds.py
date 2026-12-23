"""What doesn't come from the market data source: news, The Milton Review, Treasury yields and the calendar
of economic reports. Each comes straight from its publisher, with the code the Windows app uses.
"""

import csv
import io
import json
import logging
import os
import re
from datetime import datetime, timedelta

import insight_core as core

log = logging.getLogger("insight.web")
SUMMARY_LENGTH = 230            # letters of a story's summary that are sent to the page
KNOWN_DATES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "known_dates.json")


def shorten(text, length=SUMMARY_LENGTH):
    text = (text or "").strip()
    return text if len(text) <= length else text[:length].rsplit(" ", 1)[0].rstrip(",;:. ") + "…"


def story(article):
    """One headline as the pages receive it."""
    link = article["link"]
    return {"source": article["source"], "source_name": article.get("source_name"), "rank": article["rank"],
            "title": article["title"], "link": link if link.startswith(("https://", "http://")) else "",
            "summary": shorten(article["summary"]), "date": article["date"],
            "image": article["image"] if (article.get("image") or "").startswith("https://") else None,
            "access": core.article_access(article)}


class Feeds:
    # --- news ---------------------------------------------------------------------------------------
    def news(self):
        """Every outlet's latest stories: {"stories": [newest first], "by_outlet": {id: [its own order]}}."""
        found = core.fetch_all_news()
        return {"stories": [story(a) for a in core.newest_first(found)],
                "by_outlet": {outlet: [story(a) for a in sorted(articles, key=lambda a: a["rank"])[:12]]
                              for outlet, articles in found.items()},
                "counts": {outlet: len(articles) for outlet, articles in found.items()},
                "pool": found}

    def stock_news(self, symbol, info, news):
        """Finance headlines about one company, and the story that best covers its last earnings report."""
        found = core.fetch_stock_news(symbol, info, (news or {}).get("pool") or {}, limit=60)
        articles = [a for a in found["articles"] if a["link"].startswith(("https://", "http://"))]
        return {"stories": [story(a) for a in articles[:10]], "names": found["names"],
                "more": [story(a) for a in articles[10:]]}

    @staticmethod
    def earnings_story(symbol, names, stories, reported):
        """A story about the report itself: published around that day, with the company near the start of the
        headline. One that anyone can read is preferred."""
        if not reported:
            return None
        lead = re.compile(r"(?<![\w$])(" + "|".join(re.escape(n) for n in [*names, symbol]) + r")(?![\w])", re.I)
        fits = []
        for item in stories:
            named = lead.search(item["title"])
            if (item["date"] and reported - timedelta(days=1) <= item["date"] <= reported + timedelta(days=5)
                    and core.EARNINGS_NEWS.search(item["title"]) and named and named.start() <= 40):
                fits.append(item)
        order = {"free": 0, None: 1, "limited": 2, "paywall": 3}
        return min(fits, key=lambda item: order.get(item["access"], 1)) if fits else None

    def milton(self):
        articles = core.fetch_milton_articles(limit=8)
        for article in articles:
            article["summary"] = shorten(article["summary"], 170)
        return articles

    # --- Treasury yields -----------------------------------------------------------------------------
    def treasury(self):
        """The daily yield curve since the start of last year, oldest first:
        {"dates": ["2026-12-22"...], "yields": {"1M": [...], ...}}. Straight from treasury.gov."""
        this_year = core.now_eastern().year
        rows, problem = {}, None
        for year in (this_year - 1, this_year):
            try:
                text = core.http_get(core.TREASURY_URL.format(year=year), timeout=20).decode("utf-8-sig")
            except Exception as exc:        # early in January the new year's file may not exist yet
                problem = exc
                continue
            for row in csv.DictReader(io.StringIO(text)):
                try:
                    day = datetime.strptime(row["Date"], "%m/%d/%Y").date().isoformat()
                except (KeyError, TypeError, ValueError):
                    continue
                rows[day] = [self._yield(row.get(column)) for _, column in core.MATURITIES]
        if not rows:
            raise ConnectionError(f"treasury.gov: {problem or 'no rows'}")
        days = sorted(rows)
        return {"dates": days, "yields": {label: [rows[day][i] for day in days]
                                          for i, (label, _) in enumerate(core.MATURITIES)}}

    @staticmethod
    def _yield(text):
        try:
            return float(text)
        except (TypeError, ValueError):
            return None

    # --- the calendar ----------------------------------------------------------------------------------
    def economy(self):
        """Fed meetings and economic reports: {"events": [...], "failed": [publishers not reached]}.

        The Bureau of Labor Statistics turns away many web hosts. Its dates for the year are announced in
        advance, so they are kept in known_dates.json and used when it can't be reached."""
        events, failed = [], []
        known = self._known_dates()
        for name, fetch in core.ECONOMIC_SOURCES:
            try:
                found = fetch()
                if not found:
                    raise ValueError("no dates on the page")
            except Exception as exc:
                log.warning("calendar: %s: %s", name, str(exc)[:160])
                found = known.get(name) or []
                if not any(e["date"] >= datetime.now() for e in found):
                    failed.append(name)
            events += found
        return {"events": events, "failed": failed}

    @staticmethod
    def _known_dates():
        try:
            with open(KNOWN_DATES, encoding="utf-8") as f:
                listed = json.load(f)["publishers"]
        except (OSError, ValueError, KeyError):
            return {}
        return {name: [{**event, "date": datetime.strptime(event["date"], "%Y-%m-%d")} for event in events]
                for name, events in listed.items()}
