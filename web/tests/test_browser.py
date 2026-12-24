"""The pages in a real browser, with the made-up numbers of web/tests/demo.py.

    pip install playwright          then: python -m pytest web/tests/test_browser.py

Skipped when Playwright or Chrome isn't there. Every test also fails if the page logs an error.
"""

import json
import os
import re
import shutil
import socket
import threading
import time

import pytest

import insight_core as core

sync_api = pytest.importorskip("playwright.sync_api")
CHROME = os.environ.get("CHROME") or shutil.which("google-chrome") or shutil.which("chromium") or shutil.which("chrome")
expect = sync_api.expect

HOLDINGS = [{"symbol": "AAPL", "name": "Apple Inc.", "shares": 10, "cost": 210},
            {"symbol": "KO", "name": "The Coca-Cola Company", "shares": 25, "cost": 62}]


@pytest.fixture(scope="module")
def site():
    import uvicorn

    from web.tests.demo import demo_app
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    server = uvicorn.Server(uvicorn.Config(demo_app(), host="127.0.0.1", port=port, log_level="error"))
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    for _ in range(100):
        if server.started:
            break
        time.sleep(0.05)
    yield f"http://127.0.0.1:{port}"
    server.should_exit = True
    thread.join(5)


@pytest.fixture(scope="module")
def browser():
    with sync_api.sync_playwright() as p:
        try:
            chrome = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"]) if CHROME else p.chromium.launch()
        except sync_api.Error as exc:
            pytest.skip(f"no browser to test with: {exc}")
        yield chrome
        chrome.close()


@pytest.fixture
def visit(site, browser):
    """visit("/bonds", width=390, keep={"portfolio": [...]}) opens a page as a returning visitor."""
    contexts, problems = [], []

    def go(path="/", width=1440, height=900, keep=None, welcomed=True, **context):
        c = browser.new_context(viewport={"width": width, "height": height}, base_url=site, accept_downloads=True,
                                has_touch=width < 700, is_mobile=width < 700, **{"service_workers": "block", **context})
        contexts.append(c)
        kept = {"settings": {"welcomed": "x"} if welcomed else {}, **(keep or {})}
        c.add_init_script("try { if (!sessionStorage.ready) { sessionStorage.ready = 1; " + "".join(
            f"localStorage.setItem({json.dumps('insight-' + k)}, {json.dumps(json.dumps(v))});" for k, v in kept.items()) + " } } catch (e) {}")
        page = c.new_page()
        page.on("pageerror", lambda e: problems.append(f"{path}: {e}"))
        page.on("console", lambda m: problems.append(f"{path}: {m.text}") if m.type == "error" else None)
        page.goto(path)
        return page

    yield go
    for c in contexts:
        c.close()
    assert not problems, problems


def kept(page, name):
    return page.evaluate("n => JSON.parse(localStorage.getItem('insight-' + n))", name)


PATHS = ["/", "/markets", "/markets/AAPL", "/markets/^GSPC", "/markets/BTC-USD", "/compare", "/news", "/news/wsj", "/watchlist", "/portfolio",
         "/calendar", "/bonds"]


@pytest.mark.parametrize("width", [320, 390, 768, 1024, 1440])
def test_every_page_fits_every_screen(visit, width):
    page = visit("/", width=width, keep={"portfolio": HOLDINGS, "recent": ["KO", "NVDA"]})
    for path in PATHS:
        page.goto(path)
        page.wait_for_load_state("networkidle")
        assert not page.locator(".waiting").count(), f"{path} is still loading"
        assert page.locator("h1").count() == 1, path
        wider = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        assert wider <= 0, f"{path} is {wider}px wider than a {width}px screen"


def test_the_market_line_is_in_every_footer(visit):
    page = visit("/")
    for path in PATHS:
        page.goto(path)
        expect(page.locator(".site-footer [data-market=text]")).to_contain_text("U.S. markets")


def test_moving_between_pages_without_reloading(visit):
    page = visit("/")
    page.evaluate("window.sameVisit = true")
    page.locator("#nav").get_by_text("Markets", exact=True).click()
    expect(page.locator("h1")).to_have_text("Markets")
    page.locator(".big-row").first.click()
    expect(page.locator("h1")).to_have_text("Apple Inc. (AAPL)")
    assert page.url.endswith("/markets/AAPL") and "Apple" in page.title()
    page.go_back()
    expect(page.locator("h1")).to_have_text("Markets")
    page.keyboard.press("7")
    expect(page.locator("h1")).to_have_text("Bond Market")
    assert page.evaluate("window.sameVisit") is True


def test_unknown_stocks_and_pages_say_so(site, browser):
    c = browser.new_context(base_url=site)
    page = c.new_page()                                 # the browser logs a 404, so errors aren't checked here
    page.goto("/markets/ZZZZZZ")
    expect(page.locator("h1")).to_have_text("No match for ZZZZZZ")
    page.goto("/nowhere")
    expect(page.locator("h1")).to_have_text("There's no page here")
    c.close()


def test_the_search_box(visit):
    page = visit("/news")
    page.keyboard.press("Control+k")
    expect(page.locator(".find-panel")).to_be_visible()
    page.keyboard.type("tesla")
    expect(page.locator(".find-item").first).to_contain_text("TSLA")
    page.keyboard.press("Enter")
    expect(page.locator("h1")).to_have_text("Tesla (TSLA)")
    page.keyboard.press("/")
    page.keyboard.type("yield curve")
    page.locator(".find-item", has_text="Yield curve").first.click()
    expect(page.locator("dialog h2")).to_contain_text("ield curve")
    page.keyboard.press("Escape")
    expect(page.locator("dialog")).to_have_count(0)
    page.locator("#find").fill("dark mode")
    page.locator(".find-item", has_text="Switch to dark mode").click()
    assert page.evaluate("document.documentElement.dataset.dark") == "yes"


def test_the_chart_ranges_layers_and_readout(visit):
    page = visit("/markets/AAPL")
    chart = page.locator(".stock-chart .chart")
    expect(chart).to_have_attribute("aria-label", re.compile("AAPL price chart, past year"))
    for name, words in (("1D", "today"), ("MAX", "all time"), ("6M", "past 6 months")):
        page.locator(".chips[aria-label=Period] .chip", has_text=re.compile(f"^{name}$")).click()
        expect(page.locator(".period")).to_contain_text(words)
    page.locator("body").press("ArrowRight")
    expect(page.locator(".period")).to_contain_text("year to date")
    page.get_by_role("button", name="200-day average").click()
    expect(page.locator(".legend")).to_contain_text("200-day average")
    box = chart.bounding_box()
    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + 100)
    expect(page.locator(".chart-note")).to_be_visible()
    expect(page.locator(".chart-note")).to_contain_text("2026")
    page.locator(".metric").first.hover()
    expect(page.locator(".tip")).to_contain_text("P/E")


def test_saving_a_picture_of_the_chart(visit):
    page = visit("/markets/AAPL")
    expect(page.locator(".stock-chart svg").first).to_be_visible()
    with page.expect_download() as waiting:
        page.get_by_role("button", name="Save a picture").click()
    assert waiting.value.suggested_filename.endswith(".png")
    with open(waiting.value.path(), "rb") as f:
        assert f.read(8) == b"\x89PNG\r\n\x1a\n"


def test_watchlist_alerts_and_sorting(visit):
    page = visit("/markets/KO", keep={"watchlist": [{"symbol": "MSFT", "name": "Microsoft"}, {"symbol": "AAPL", "name": "Apple"}]})
    page.get_by_role("button", name="+ Add to Watchlist").click()
    expect(page.get_by_role("button", name="In your Watchlist")).to_be_visible()
    page.get_by_role("button", name="Set price alert").click()
    page.get_by_label("Price", exact=True).fill("1")
    page.get_by_role("button", name="Save alert").click()
    assert kept(page, "alerts")[0]["value"] == 1
    page.locator("#nav").get_by_text("Watchlist").click()
    expect(page.locator(".watch tbody tr")).to_have_count(3)
    expect(page.locator("#banner")).to_contain_text("KO: rises above 1.00")          # it is already above 1
    page.locator(".watch thead button", has_text="Symbol").click()
    assert page.locator(".watch tbody tr .c-symbol a").all_inner_texts() == ["AAPL", "KO", "MSFT"]
    page.get_by_placeholder("Add a symbol").fill("costco")
    page.get_by_role("button", name="Add", exact=True).click()
    expect(page.locator(".watch tbody tr")).to_have_count(4)
    page.get_by_role("button", name="Remove MSFT").click()
    assert [w["symbol"] for w in kept(page, "watchlist")] == ["AAPL", "KO", "COST"]


def test_portfolio_add_sell_undo(visit):
    page = visit("/portfolio", keep={"portfolio": HOLDINGS})
    expect(page.locator(".hold tbody tr")).to_have_count(2)
    page.get_by_label("Symbol").fill("NVDA")
    page.get_by_label("Shares", exact=True).fill("4")
    page.get_by_label("Average price paid").fill("$1,20")          # as people type it
    page.get_by_role("button", name="Save holding").click()
    expect(page.locator(".hold tbody tr")).to_have_count(3)
    assert kept(page, "portfolio")[2] == {"symbol": "NVDA", "name": "Nvidia", "shares": 4, "cost": 120}
    page.locator(".hold tbody tr", has_text="KO").get_by_role("button", name="Sell").click()
    page.get_by_label("Shares to sell").fill("5")
    page.get_by_label("Sale price per share").fill("70")
    expect(page.locator(".result")).to_contain_text("realized gain +$40.00")
    page.get_by_role("button", name="Record sale").click()
    assert [x["shares"] for x in kept(page, "portfolio")] == [10, 20, 4] and kept(page, "sales")[0]["gain"] == 40
    page.get_by_role("button", name="Undo", exact=True).click()
    assert kept(page, "sales") == [] and kept(page, "portfolio")[1]["shares"] == 25
    assert kept(page, "portfolio")[1]["cost"] == 62
    page.get_by_role("button", name="Remove AAPL").click()
    expect(page.locator(".hold tbody tr")).to_have_count(2)
    page.locator("#banner").get_by_role("button", name="Undo").click()
    expect(page.locator(".hold tbody tr")).to_have_count(3)


BROKER = """\ufeffPositions for account XXXX-1234 as of 12/23/2026


"Symbol","Description","Qty (Quantity)","Price","Mkt Val (Market Value)","Cost Basis"
"AAPL","APPLE INC","12","$342.40","$4,108.80","$2,400.00"
"BRK/B","BERKSHIRE HATHAWAY CLASS B","2","$505.00","$1,010.00","$800.00"
"Cash & Cash Investments","--","--","--","$150.00","--"
"Account Total","","","","$5,268.80","$3,200.00"
"""


def test_importing_and_exporting_a_file(visit):
    page = visit("/portfolio", keep={"portfolio": HOLDINGS})
    page.get_by_label("Choose a CSV file").set_input_files({"name": "positions.csv", "mimeType": "text/csv", "buffer": BROKER.encode()})
    expect(page.locator("dialog")).to_contain_text("2 holdings found")
    page.get_by_role("button", name="Import 2").click()
    held = {x["symbol"]: x for x in kept(page, "portfolio")}
    assert set(held) == {"AAPL", "KO", "BRK-B"} and held["AAPL"]["shares"] == 12 and held["AAPL"]["cost"] == 200
    assert held["BRK-B"]["cost"] == 400
    expect(page.locator(".hold tbody tr")).to_have_count(3)
    expect(page.locator(".hold tbody")).not_to_contain_text("…")
    with page.expect_download() as waiting:
        page.get_by_role("button", name="Export CSV").click()
    with open(waiting.value.path(), encoding="utf-8-sig") as f:
        rows = f.read().splitlines()
    assert rows[0].startswith("Symbol,Name,Shares,Average Cost") and len(rows) == 4


FILES = {       # what the Windows app's parse_portfolio_csv makes of the same files
    "a broker's": (BROKER, [("AAPL", 12, 200), ("BRK-B", 2, 400)], 2),
    "a plain list": ("Ticker,Shares,Average Cost\nVOO,6.5,480\nKO,10,\n", [("VOO", 6.5, 480), ("KO", 10, None)], 0),
    "a European one": ("Symbol;Quantity;Average Cost\nMSFT;2,5;401,20\n", [("MSFT", 2.5, 401.2)], 0),
    "two accounts": ("Symbol,Quantity,Cost Basis Per Share\nAAPL,1,100\nAAPL,3,200\n-AAPL270115C300,1,5\n", [("AAPL", 4, 175)], 1),
}


@pytest.mark.parametrize("kind", FILES)
def test_files_are_read_as_the_windows_app_reads_them(visit, kind):
    text, holdings, skipped = FILES[kind]
    found = visit("/portfolio").evaluate("text => Insight.readCsv(text)", text)
    assert [(x["symbol"], x["shares"], x["cost"]) for x in found["holdings"]] == holdings
    assert len(found["skipped"]) == skipped


def test_every_window_opens_and_closes(visit):
    page = visit("/")
    for name, title in (("settings", "Settings"), ("shortcuts", "Keyboard shortcuts"), ("feedback", "Send an idea"), ("welcome", "Welcome to Insight by Milton"),
                        ("criteria", "How fundamentals are judged"), ("colors", "Colors & appearance")):
        page.evaluate("name => Insight.dialogs[name]()", name)
        expect(page.locator("dialog h2")).to_have_text(title)
        page.locator("dialog").get_by_role("button", name="Close").click()
        expect(page.locator("dialog")).to_have_count(0)


def test_the_first_visit_is_greeted_once(visit):
    page = visit("/", welcomed=False)
    expect(page.locator("dialog h2")).to_have_text("Welcome to Insight by Milton")
    page.get_by_role("button", name="Get started").click()
    page.reload()
    page.wait_for_timeout(1300)
    expect(page.locator("dialog")).to_have_count(0)


def test_the_browsers_colours_match_the_windows_apps(visit):
    """theme.js works palettes out for itself, so nothing flashes; it has to agree with build_palette()."""
    page = visit("/")
    looks = [{"preset": name} for name in core.COLOR_PRESETS] + [
        {"updown": "colorblind"}, {"preset": "Ocean", "updown": "colorblind"}, {"custom": {"light": {"ACCENT": "#3355AA"}}},
        {"custom": {"light": {"BG": "#101820", "INK": "#F0F0F0"}, "dark": {"BG": "#FFFFFF"}}}, {"custom": {"light": {"INK": "#FDFBF0"}}}]
    for look in looks:
        for mode in ("light", "dark"):
            ours = page.evaluate("([mode, look]) => InsightTheme.palette(mode, look)", [mode, look])
            theirs = core.build_palette(mode, look)
            assert {k: v.upper() for k, v in ours.items()} == {k: theirs[k].upper() for k in ours}, (look, mode)


def test_the_look_is_remembered(visit):
    page = visit("/")
    page.get_by_role("button", name="Colors and appearance").click()
    page.locator(".theme-card").nth(2).click()
    page.get_by_role("button", name="Blue / orange").click()
    page.get_by_role("button", name="Done").click()
    page.reload()
    look = kept(page, "look")
    assert look["preset"] == list(core.COLOR_PRESETS)[2] and look["updown"] == "colorblind"
    expected = core.build_palette("light", look)
    assert page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--up').trim()").upper() == expected["UP"].upper()


def test_a_sleeping_server_is_waited_for(visit, site, browser):
    """The free host answers with its own page while the server wakes. The app says so and keeps asking."""
    c = browser.new_context(base_url=site)
    c.add_init_script("localStorage.setItem('insight-settings', '{\"welcomed\":\"x\"}')")
    page, turns = c.new_page(), []

    def sleepy(route):
        turns.append(1)
        if len(turns) < 5:
            route.fulfill(status=503, content_type="text/html", body="<html>waking up</html>")
        else:
            route.continue_()
    page.route("**/api/snapshot", sleepy)
    page.goto("/")
    expect(page.locator("#banner")).to_contain_text("Waking the data server", timeout=9000)
    expect(page.locator(".snapshot-grid a").first).to_be_visible(timeout=20000)
    expect(page.locator("#banner")).to_be_hidden()
    c.close()


def test_the_app_opens_without_a_connection_after_the_first_visit(visit, site, browser):
    c = browser.new_context(base_url=site, service_workers="allow")
    page = c.new_page()
    page.goto("/")
    page.evaluate("navigator.serviceWorker.ready.then(() => true)")
    page.reload()
    page.wait_for_load_state("networkidle")
    c.set_offline(True)
    page.goto("/portfolio")
    expect(page.locator("h1")).to_have_text("Portfolio")
    c.close()


def test_the_status_page(visit):
    page = visit("/status")
    expect(page.locator("h1")).to_contain_text("status", ignore_case=True)
    expect(page.locator("body")).not_to_contain_text("undefined")
