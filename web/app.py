"""The web server: a handful of JSON answers and the pages that show them.

    python -m web                                   on this computer
    uvicorn web.app:app --host 0.0.0.0 --port 10000   on a host

Every /api/ answer is plain data. Market data always goes  visitor -> limits -> DataService (cache)
-> MarketSource, so there is one place to change the limits and one place to change the source.

The pages are one app (static/index.html and its scripts). The server fills in each address's own title
and description, so a link to /markets/AAPL or /bonds says what it is before any script has run.
"""

import hashlib
import html
import logging
import os
import sys
import threading
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, PlainTextResponse, Response
from fastapi.staticfiles import StaticFiles

import insight_core as core

from . import WEB_VERSION, shape
from .config import Settings
from .content import COMPARE, PAGES, content_js
from .limits import (BadRequest, NotFound, VisitorLimiter, clean_mover, clean_overview_range, clean_query,
                     clean_range, clean_symbol, clean_symbols)
from .service import DataService
from .source import SourceBusy, SourceFailed

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
STATIC = os.path.join(HERE, "static")
log = logging.getLogger("insight.web")

# Pictures may come from any https address, because headlines show their publisher's own. The app may be
# shown inside a page of The Milton Review and nowhere else.
SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Content-Security-Policy": "default-src 'self'; img-src 'self' data: blob: https:; object-src 'none'; "
                               "base-uri 'self'; form-action 'self' mailto:; frame-ancestors 'self' "
                               "https://www.themiltonreview.net https://themiltonreview.net https://*.filesusr.com",
}
# The Milton Review's own pages may read these two answers: its page about Insight shows live prices.
THE_SITE = ("https://www.themiltonreview.net", "https://themiltonreview.net")
SHARED_WITH_THE_SITE = ("/api/snapshot", "/api/health")
YEAR = "public, max-age=31536000, immutable"


def theme_css():
    """The Milton colours as CSS variables, written from the same palette the Windows app uses."""
    def block(mode):
        colors = core.build_palette(mode)
        page, ink, accent = colors["BG"], colors["INK"], colors["ACCENT"]
        # words on an accent-coloured button: the page colour if it reads well, otherwise ink
        readable = core.contrast(page, accent) >= 2.4 or core.contrast(page, accent) >= core.contrast(ink, accent)
        lines = [f"  --{name.lower().replace('_', '-')}: {colors[name]};" for name in core.COLOR_NAMES]
        lines.append(f"  --on-accent: {page if readable else ink};")
        lines.append(f"  color-scheme: {mode};")
        return "\n".join(lines)

    light, dark = block("light"), block("dark")
    return ("/* Written by web/app.py from insight_core.THEMES. Change the colours there. */\n"
            f":root {{\n{light}\n}}\n"
            f":root[data-theme=\"dark\"] {{\n{dark}\n}}\n"
            "@media (prefers-color-scheme: dark) {\n"
            f"  :root:not([data-theme=\"light\"]) {{\n{dark}\n  }}\n}}\n")


def memory_mb():
    """How much memory this server is using, when the system will say."""
    try:
        if sys.platform.startswith("linux"):
            with open("/proc/self/statm") as f:
                return round(int(f.read().split()[1]) * os.sysconf("SC_PAGE_SIZE") / 1e6, 1)
        if sys.platform == "win32":
            import ctypes
            from ctypes import wintypes

            class Counters(ctypes.Structure):
                _fields_ = [("cb", wintypes.DWORD), ("PageFaultCount", wintypes.DWORD)] + [
                    (name, ctypes.c_size_t) for name in (
                        "PeakWorkingSetSize", "WorkingSetSize", "QuotaPeakPagedPoolUsage", "QuotaPagedPoolUsage",
                        "QuotaPeakNonPagedPoolUsage", "QuotaNonPagedPoolUsage", "PagefileUsage",
                        "PeakPagefileUsage")]

            counters = Counters()
            counters.cb = ctypes.sizeof(counters)
            kernel32 = ctypes.WinDLL("kernel32")
            kernel32.GetCurrentProcess.restype = wintypes.HANDLE
            psapi = ctypes.WinDLL("psapi")
            psapi.GetProcessMemoryInfo.argtypes = [wintypes.HANDLE, ctypes.POINTER(Counters), wintypes.DWORD]
            if psapi.GetProcessMemoryInfo(kernel32.GetCurrentProcess(), ctypes.byref(counters), counters.cb):
                return round(counters.WorkingSetSize / 1e6, 1)
    except Exception:
        pass
    return None


def fingerprint(*texts):
    """A short code that changes whenever any file of the pages does, so browsers fetch the new ones."""
    digest = hashlib.sha256("".join(texts).encode())
    for name in sorted(os.listdir(STATIC)):
        path = os.path.join(STATIC, name)
        if os.path.isfile(path):
            with open(path, "rb") as f:
                digest.update(name.encode() + f.read())
    return digest.hexdigest()[:10]


def create_app(source=None, settings=None, clock=time.time, sleep=time.sleep, feeds=None):
    """Build the server. Tests pass their own sources, settings and clock."""
    settings = settings or Settings.from_env()
    if source is None:
        from .yahoo import YahooSource
        source = YahooSource()
    if feeds is None:
        from .feeds import Feeds
        feeds = Feeds()
    service = DataService(source, per_minute=settings.source_per_minute, burst=settings.source_burst,
                          max_wait=settings.source_max_wait, max_entries=settings.cache_entries,
                          max_numbers=settings.cache_numbers, clock=clock, sleep=sleep, feeds=feeds)
    visitors = VisitorLimiter(settings.visitor_per_minute, settings.visitor_burst, clock=clock)
    css, words = theme_css(), content_js()
    version = fingerprint(css, words)

    @asynccontextmanager
    async def lifespan(app):
        log.info("Insight by Milton web %s started. Data source: %s", WEB_VERSION, source.name)
        if settings.warm_up:
            threading.Timer(1.5, service.warm_up).start()
        yield
        totals = service.status()["totals"]
        log.info("Stopping after %d s. Fetches: %s", int(clock() - service.started), totals)

    app = FastAPI(title="Insight by Milton", version=WEB_VERSION, lifespan=lifespan,
                  docs_url=None, redoc_url=None, openapi_url=None)
    app.state.service, app.state.visitors, app.state.settings = service, visitors, settings
    app.add_middleware(GZipMiddleware, minimum_size=900)

    def address_of(request):
        if settings.visitor_address == "forwarded":     # behind a host's proxy the socket is the proxy
            first = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
            if first:
                return first[:64]
        return request.client.host if request.client else "unknown"

    def problem(status, code, message, retry_after=None):
        headers = {"Cache-Control": "no-store"}
        if retry_after:
            headers["Retry-After"] = str(int(retry_after))
        return JSONResponse({"error": {"code": code, "message": message, "retry_after": retry_after}},
                            status_code=status, headers=headers)

    @app.middleware("http")
    async def limits_and_headers(request: Request, call_next):
        path = request.url.path
        if path.startswith("/api/") and path != "/api/health":
            allowed, wait = visitors.allow(address_of(request))
            if not allowed:
                return problem(429, "too_many_requests",
                               "This address is asking very quickly. Please wait a moment and try again.", wait)
        response = await call_next(request)
        for name, value in SECURITY_HEADERS.items():
            response.headers.setdefault(name, value)
        if path in SHARED_WITH_THE_SITE:
            response.headers.add_vary_header("Origin")
            if request.headers.get("origin") in THE_SITE:
                response.headers["Access-Control-Allow-Origin"] = request.headers["origin"]
        if path.startswith("/api/"):
            response.headers.setdefault("Cache-Control", "no-store")
        elif path.startswith("/static/"):       # the address carries the version, so it can be kept for good
            response.headers["Cache-Control"] = YEAR if request.query_params.get("v") == version else "no-cache"
        return response

    @app.exception_handler(BadRequest)
    async def bad_request(request, error):
        return problem(400, "bad_request", str(error))

    @app.exception_handler(NotFound)
    async def not_found(request, error):
        return problem(404, "not_found", str(error))

    @app.exception_handler(SourceBusy)
    async def source_busy(request, error):
        return problem(503, "source_busy", str(error), error.retry_after)

    @app.exception_handler(SourceFailed)
    async def source_failed(request, error):
        return problem(502, "source_failed", str(error), 30)

    # --- data -------------------------------------------------------------------------------------
    @app.api_route("/api/health", methods=["GET", "HEAD"])
    def health():
        """Answers without touching the data source, so a host can check it as often as it likes. A page asks
        it first, to wake the server and to say whether the market is open while the prices are on their way."""
        return {"status": "ok", "app": core.APP_NAME, "web_version": WEB_VERSION,
                "uptime_seconds": int(clock() - service.started), "market": shape.market()}

    @app.get("/api/snapshot")
    def snapshot():
        priced, _ = service.quotes([symbol for _, symbol, _ in core.SNAPSHOT])
        return shape.snapshot(service, priced)

    @app.get("/api/quotes")
    def quotes(symbols: str = ""):
        wanted = clean_symbols(symbols)
        priced, missing = service.quotes(wanted)
        return shape.quotes(service, priced, missing)

    @app.get("/api/movers")
    def movers(kind: str = "day_gainers"):
        kind = clean_mover(kind)
        return shape.movers(service, kind, service.movers(kind))

    @app.get("/api/indexes")
    def indexes(range: str = "1M"):
        range_key = clean_overview_range(range)
        answer = service.indexes(range_key)
        if answer.value is None:
            raise NotFound("No index prices for this range.")
        return shape.lines(service, range_key, core.RANGE_WORDS[range_key], answer)

    @app.get("/api/closes")
    def closes(symbols: str = ""):
        """Five years of closes for a portfolio, next to the S&P 500."""
        answer = service.closes(clean_symbols(symbols))
        if answer.value is None:
            raise NotFound("No prices found for these symbols.")
        return shape.lines(service, "5Y", core.RANGE_WORDS["5Y"], answer)

    @app.get("/api/profiles")
    def profiles(symbols: str = ""):
        return shape.profiles(service, service.profiles(clean_symbols(symbols)))

    @app.get("/api/history/{symbol}")
    def history(symbol: str, range: str = "1Y"):
        symbol, range_key = clean_symbol(symbol), clean_range(range)
        answer = service.history(symbol, range_key)
        if answer.value is None:
            raise NotFound(f"No price data found for “{symbol}”.")
        return shape.history(service, symbol, range_key, answer)

    @app.get("/api/stock/{symbol}")
    def stock(symbol: str):
        symbol = clean_symbol(symbol)
        details = service.details(symbol)
        if details.value is None:
            raise NotFound(f"Couldn't find “{symbol}”.")
        earnings = None
        if details.value.get("quoteType") == "EQUITY":      # funds, indexes and crypto have no earnings
            try:
                earnings = service.earnings(symbol)
            except (SourceBusy, SourceFailed):
                earnings = None                              # the rest of the page is still worth showing
        return shape.stock(service, symbol, details, earnings)

    @app.get("/api/stock/{symbol}/news")
    def stock_news(symbol: str):
        symbol = clean_symbol(symbol)
        try:
            details = service.details(symbol).value or {}
        except (SourceBusy, SourceFailed):
            details = {}                                     # well-known names can still be looked for
        answer, coverage = service.stock_news(symbol, details), None
        if answer.value and details.get("quoteType") == "EQUITY":
            try:
                last = ((service.earnings(symbol).value or {}).get("last") or {}).get("date")
                coverage = feeds.earnings_story(symbol, answer.value["names"],
                                                answer.value["stories"] + answer.value["more"], last)
            except (SourceBusy, SourceFailed):
                pass
        return shape.stock_news(symbol, answer, coverage)

    @app.get("/api/news")
    def news():
        return shape.news(service.news())

    @app.get("/api/news/{outlet}")
    def outlet_news(outlet: str):
        if outlet not in core.SOURCES_BY_ID:
            raise NotFound("That isn't one of the 24 outlets.")
        return shape.outlet(outlet, service.news())

    @app.get("/api/articles")
    def articles():
        return shape.articles(service.milton())

    @app.get("/api/treasury")
    def treasury():
        return shape.treasury(service.treasury())

    @app.get("/api/calendar")
    def calendar(symbols: str = ""):
        wanted = clean_symbols(symbols, most=40) if symbols.strip(", ") else []
        return shape.calendar(service.economy(), service.profiles(wanted) if wanted else {})

    @app.get("/api/search")
    def search(q: str = ""):
        query = clean_query(q)
        return shape.search(service, query, service.search(query))

    @app.get("/api/status")
    def status(request: Request):
        """How the data fetches have gone since the server started."""
        report = service.status()
        report["visitors"] = dict(visitors.status(), address_from=settings.visitor_address,
                                  forwarding_steps_on_this_request=len(
                                      [p for p in request.headers.get("x-forwarded-for", "").split(",") if p.strip()]))
        report["memory_mb"] = memory_mb()
        report["web_version"] = WEB_VERSION
        return report

    # --- pages ------------------------------------------------------------------------------------
    with open(os.path.join(STATIC, "index.html"), encoding="utf-8") as f:
        shell = f.read().replace("{{version}}", version).replace("{{year}}", str(core.now_eastern().year))

    def address(request):
        return (settings.address or str(request.base_url)).rstrip("/")

    def page(request, spec, path=None, title=None, description=None, status=200):
        """The app's one page, with this address's own title, description and heading filled in."""
        text, base = shell, address(request)
        for name, value in (("title", title or spec["title"]), ("description", description or spec["description"]),
                            ("address", base + (path or spec["path"])), ("base", base), ("heading", spec["name"]),
                            ("page", spec["id"])):
            text = text.replace("{{" + name + "}}", html.escape(value, quote=True))
        return HTMLResponse(text, status_code=status, headers={"Cache-Control": "no-cache"})

    def add_page(spec):
        @app.api_route(spec["path"], methods=["GET", "HEAD"], include_in_schema=False)
        def show(request: Request):
            return page(request, spec)

    for spec in PAGES:
        add_page(spec)
    by_id = {spec["id"]: spec for spec in PAGES}

    @app.api_route(COMPARE["path"], methods=["GET", "HEAD"], include_in_schema=False)
    def compare_page(request: Request, symbols: str = ""):
        try:
            wanted = clean_symbols(symbols, most=5) if symbols.strip(", ") else []
        except BadRequest:                  # the page itself says what it couldn't find
            wanted = []
        return page(request, COMPARE, title=f"{' vs '.join(wanted)}: stock comparison | {core.APP_NAME}"
                    if len(wanted) > 1 else None)

    @app.api_route("/markets/{symbol}", methods=["GET", "HEAD"], include_in_schema=False)
    def stock_page(request: Request, symbol: str):
        symbol = clean_symbol(symbol)
        name = dict(core.BIG_STOCKS).get(symbol)
        return page(request, by_id["markets"], f"/markets/{symbol}",
                    f"{name + ' (' + symbol + ')' if name else symbol} stock chart and ratings | {core.APP_NAME}",
                    f"{name or symbol}: price chart from one day to all time, key statistics, the last earnings report in "
                    "plain English and a rating of its fundamentals. Free, no account.")

    @app.api_route("/news/{outlet}", methods=["GET", "HEAD"], include_in_schema=False)
    def outlet_page(request: Request, outlet: str):
        known = core.SOURCES_BY_ID.get(outlet)
        if not known:
            return page(request, by_id["news"], status=404)
        return page(request, by_id["news"], f"/news/{outlet}",
                    f"{known['name']}: bias rating and top stories | {core.APP_NAME}",
                    f"{known['name']} is rated {known['bias']} by AllSides. See what it covers, who owns it and its "
                    "latest business headlines.")

    @app.api_route("/status", methods=["GET", "HEAD"], include_in_schema=False)
    def status_page():
        return FileResponse(os.path.join(STATIC, "status.html"), headers={"Cache-Control": "no-cache"})

    @app.get("/robots.txt", include_in_schema=False)
    def robots(request: Request):
        return PlainTextResponse(f"User-agent: *\nDisallow: /api/\nDisallow: /status\n\n"
                                 f"Sitemap: {address(request)}/sitemap.xml\n")

    @app.get("/sitemap.xml", include_in_schema=False)
    def sitemap(request: Request):
        paths = [spec["path"] for spec in PAGES + [COMPARE]] + [f"/markets/{symbol}" for symbol, _ in core.BIG_STOCKS]
        lines = "".join(f"  <url><loc>{html.escape(address(request) + path)}</loc></url>\n" for path in paths)
        return Response('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/'
                        f'sitemap/0.9">\n{lines}</urlset>\n', media_type="application/xml")

    @app.get("/theme.css", include_in_schema=False)
    def theme():
        return Response(css, media_type="text/css", headers={"Cache-Control": "public, max-age=3600"})

    @app.get("/content.js", include_in_schema=False)
    def words_for_the_pages(v: str = ""):
        return Response(words, media_type="text/javascript",
                        headers={"Cache-Control": YEAR if v == version else "no-cache"})

    @app.get("/sw.js", include_in_schema=False)
    def service_worker():
        """Keeps the app's own files in the browser, so it opens at once even while the server is waking."""
        with open(os.path.join(STATIC, "sw.js"), encoding="utf-8") as f:
            return Response(f.read().replace("{{version}}", version), media_type="text/javascript",
                            headers={"Cache-Control": "no-cache"})

    @app.get("/manifest.webmanifest", include_in_schema=False)
    def manifest():
        return FileResponse(os.path.join(STATIC, "manifest.webmanifest"), media_type="application/manifest+json",
                            headers={"Cache-Control": "no-cache"})

    @app.exception_handler(404)
    async def no_such_page(request: Request, error):
        if request.url.path.startswith(("/api/", "/static/", "/assets/")) or "." in request.url.path:
            return problem(404, "not_found", "There is nothing at this address.")
        return page(request, dict(by_id["home"], id="missing", name="Page not found"), request.url.path,
                    f"Page not found | {core.APP_NAME}", status=404)

    def shared_file(route, *parts):
        path = os.path.join(ROOT, *parts)

        @app.get(route, include_in_schema=False)
        def send():
            if not os.path.isfile(path):
                return Response(status_code=404)
            return FileResponse(path, headers={"Cache-Control": "public, max-age=86400"})

    shared_file("/assets/logo.png", "assets", "logo.png")
    shared_file("/assets/logo-dark.png", "assets", "logo-dark.png")
    shared_file("/favicon.ico", "icon.ico")

    app.mount("/static", StaticFiles(directory=STATIC), name="static")
    return app


if not logging.getLogger("insight.web").handlers:
    _handler = logging.StreamHandler()
    _handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
    log.addHandler(_handler)
    log.setLevel(logging.INFO)

app = create_app()
