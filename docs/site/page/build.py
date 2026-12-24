"""Builds the three Wix embeds of the Insight page from the readable sources: python3 build.py
   style.html goes in HEAD; page.html and then script.html at the end of BODY. All three are limited to the
   Insight page in the Wix dashboard (Settings > Custom code). Wix takes at most 15,000 characters in each."""
import html as H, json, os, re
HERE = os.path.dirname(os.path.abspath(__file__))
PICTURE = "https://static.wixstatic.com/media/6845a4_{}~mv2.webp"
def read(name): return open(os.path.join(HERE, name), encoding="utf-8").read()
def squeeze(text):
    text = re.sub(r"/\*(?!IDS).*?\*/", "", text, flags=re.S)
    return "\n".join(line.strip() for line in text.splitlines() if line.strip())
def save(name, text):
    assert text.isascii(), [c for c in text if ord(c) > 126][:5]
    total = 0
    for i, c in enumerate(text): total = (total + ord(c) * (i % 97 + 1)) % 1000000007
    print(f"{name}: {len(text)} characters, checksum {total}"); assert len(text) <= 15000
    open(os.path.join(HERE, "out", name), "w").write(text)
def data(thing): return '<script type="application/ld+json">' + json.dumps(thing, separators=(",", ":")).replace("</", "<\\/") + "</script>"
os.makedirs(os.path.join(HERE, "out"), exist_ok=True)
ids, page = json.loads(read("pictures.json")), re.sub(r">\n<", "><", read("mr-insight.html").strip())
app = json.loads(re.sub(r"PICTURE:([\w-]+)", lambda m: PICTURE.format(ids[m[1]]), read("mr-insight.json")))
plain = lambda text: H.unescape(re.sub(r"<[^>]+>", "", text))
questions = [{"@type": "Question", "name": plain(q), "acceptedAnswer": {"@type": "Answer", "text": plain(a)}} for q, a in re.findall(r"<dt>(.*?)</dt><dd>(.*?)</dd>", page)]
save("style.html", '<style id="mr-insight-css">' + squeeze(read("mr-insight.css")).replace("\n", "") + "</style>" + data(app)
     + data({"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": questions}))
save("page.html", re.sub(r'<img data-k="([^"]+)"', lambda m: '<img loading="lazy" ' + (f'src="{PICTURE.format(ids[m[1]])}" ' if m[1] in ids else "") + f'data-k="{m[1]}"', page))
save("script.html", '<script id="mr-insight-js">' + squeeze(read("mr-insight.js")).replace("{/*IDS*/}", json.dumps(ids, separators=(",", ":"))) + "</script>")
