#!/usr/bin/env python3
"""Builds the Cornera website: one static copy of every page per language.

English is written at the root, every other language under /<code>/.

    python3 tools/build.py [--output _site]

Page sources are in site/*.html and use these placeholders:

    {{some.key}}      text from i18n/<lang>.json ("strings"); may hold inline HTML
    {{>name}}         site/_partials/name.html
    {{@root}}         path back to the site root ("" or "../")
    {{@lang}}         the page's language tag
    {{@head}}         canonical link, hreflang alternates and og:locale
    {{@picker}}       the language menu
    {{@js}}           JSON of every "js.*" string, for site.js
    {{@suggest}}      JSON of the "view this page in <language>" prompts, for lang.js
    {{@every:x}}      JSON of the strings x.h, x.p and x.b in the other languages
    {{@studioImg}}    language subfolder prefix for Studio screenshots ("" or "fr/", ...)
    {{@nav:page}}     ' aria-current="page"' when the page being built is page.html

Styles and scripts get "?v=<hash of the file>", so a browser never shows a new page
with an old copy.

The build stops if a language lacks a key that a page uses, or holds a key that English lacks.
"""

import argparse
import hashlib
import html
import json
import re
import shutil
import sys
from pathlib import Path

SITE_URL = "https://cornera.net"
LANGUAGES = ("en", "fr", "de", "it", "es")
ROOT = Path(__file__).resolve().parent.parent
PLACEHOLDER = re.compile(r"\{\{([^{}]+)\}\}")
ASSET = re.compile(r'(?<=")((?:\.\./|/)?(assets/[\w./-]+\.(?:css|js)))(?=")')
# Pages with one address for all languages, which translate themselves in the
# browser: where each is written.
ONCE = {"404.html": "404.html", "share.html": "s/index.html"}


def load_languages():
    languages = {}
    for code in LANGUAGES:
        data = json.loads((ROOT / "i18n" / f"{code}.json").read_text(encoding="utf-8"))
        if data["meta"]["code"] != code:
            raise SystemExit(f"i18n/{code}.json: meta.code is not {code!r}")
        languages[code] = data
    english = set(languages["en"]["strings"])
    for code, data in languages.items():
        keys = set(data["strings"])
        if keys != english:
            missing = sorted(english - keys)
            extra = sorted(keys - english)
            raise SystemExit(f"i18n/{code}.json: missing {missing}, not in English {extra}")
    return languages


def url(code, page):
    slug = "" if page == "index.html" else page
    return f"{SITE_URL}/{slug}" if code == "en" else f"{SITE_URL}/{code}/{slug}"


def relative(current, target, page):
    """Link from a page in one language to the same page in another."""
    slug = "" if page == "index.html" else page
    up = "" if current == "en" else "../"
    return f"{up}{'' if target == 'en' else target + '/'}{slug}" or "./"


def strip_tags(text):
    return html.unescape(re.sub(r"<[^>]+>", "", text))


def json_ld(code, page, languages):
    s = languages[code]["strings"]
    if page == "index.html":
        faqs = [
            {
                "@type": "Question",
                "name": strip_tags(s[f"faq.q{i}"]),
                "acceptedAnswer": {"@type": "Answer", "text": strip_tags(s[f"faq.a{i}"])},
            }
            for i in range(1, 10)
        ]
        data = {
            "@context": "https://schema.org",
            "@graph": [
                {
                    "@type": "Organization",
                    "name": "Cornera",
                    "url": f"{SITE_URL}/",
                    "logo": f"{SITE_URL}/assets/img/app-icon.png",
                    "email": "support@cornera.net",
                    "sameAs": ["https://github.com/cornera-org"],
                },
                {
                    "@type": "Product",
                    "name": "Cornera Mako",
                    "description": strip_tags(s["home.desc"]),
                    "image": f"{SITE_URL}/assets/img/og.png",
                    "brand": {"@type": "Brand", "name": "Cornera"},
                },
                {
                    "@type": "FAQPage",
                    "mainEntity": faqs,
                },
            ],
        }
        return f'<script type="application/ld+json">{script_json(data)}</script>'
    if page == "studio.html":
        data = {
            "@context": "https://schema.org",
            "@type": "SoftwareApplication",
            "name": "Cornera Studio",
            "applicationCategory": "UtilitiesApplication",
            "operatingSystem": "Linux, Windows, macOS, Web",
            "description": strip_tags(s["studio.desc"]),
            "url": url(code, "studio.html"),
            "downloadUrl": "https://github.com/cornera-org/studio/releases",
            "image": f"{SITE_URL}/assets/img/og-studio.png",
            "isAccessibleForFree": True,
            "offers": {"@type": "Offer", "price": "0", "priceCurrency": "EUR"},
            "license": "https://www.gnu.org/licenses/gpl-3.0.html",
        }
        return f'<script type="application/ld+json">{script_json(data)}</script>'
    return ""


def head(code, page, languages):
    og_img = "og-studio.png" if page == "studio.html" else "og.png"
    og_alt = languages[code]["strings"]["studio.title" if page == "studio.html" else "home.title"]
    lines = [f'<link rel="canonical" href="{url(code, page)}" />']
    for other, data in languages.items():
        lines.append(f'<link rel="alternate" hreflang="{data["meta"]["htmlLang"]}" href="{url(other, page)}" />')
    lines.append(f'<link rel="alternate" hreflang="x-default" href="{url("en", page)}" />')
    lines.append(f'<meta property="og:url" content="{url(code, page)}" />')
    lines.append(f'<meta property="og:locale" content="{languages[code]["meta"]["ogLocale"]}" />')
    lines.append(f'<meta property="og:image" content="{SITE_URL}/assets/img/{og_img}" />')
    lines.append('<meta property="og:image:width" content="1200" />')
    lines.append('<meta property="og:image:height" content="630" />')
    lines.append(f'<meta property="og:image:alt" content="{html.escape(og_alt, quote=True)}" />')
    ld = json_ld(code, page, languages)
    if ld:
        lines.append(ld)
    return "\n    ".join(lines)


def picker(code, page, languages):
    items = []
    for other, data in languages.items():
        current = ' aria-current="page"' if other == code else ""
        items.append(
            f'<li><a href="{relative(code, other, page)}" data-lang="{other}" lang="{data["meta"]["htmlLang"]}"'
            f' hreflang="{data["meta"]["htmlLang"]}"{current}>{html.escape(data["meta"]["name"])}</a></li>'
        )
    label = html.escape(languages[code]["strings"]["ui.language"], quote=True)
    return (
        f'<details class="lang-picker"><summary aria-label="{label}">'
        '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><circle cx="8" cy="8" r="6.2"/>'
        '<ellipse cx="8" cy="8" rx="3" ry="6.2"/><path d="M2 8h12"/></svg>'
        f"<span>{code.upper()}</span></summary><ul>{''.join(items)}</ul></details>"
    )


def script_json(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")


def render(source, code, page, languages, partials):
    strings = languages[code]["strings"]

    def replace(match):
        token = match.group(1).strip()
        if token.startswith(">"):
            return PLACEHOLDER.sub(replace, partials[token[1:]])
        if token == "@root":
            return "" if code == "en" else "../"
        if token == "@lang":
            return languages[code]["meta"]["htmlLang"]
        if token == "@head":
            return head(code, page, languages)
        if token == "@picker":
            return picker(code, page, languages)
        if token == "@js":
            return script_json({k[3:]: v for k, v in strings.items() if k.startswith("js.")})
        if token == "@suggest":
            return script_json(
                {
                    other: {"text": data["strings"]["ui.suggest"], "yes": data["strings"]["ui.suggestYes"], "href": relative(code, other, page)}
                    for other, data in languages.items()
                    if other != code
                }
            )
        if token.startswith("@every:"):
            return script_json(
                {
                    other: {k: data["strings"][f"{token[7:]}.{k}"] for k in "hpb"}
                    for other, data in languages.items()
                    if other != "en"
                }
            )
        if token == "@studioImg":
            return "" if code == "en" else f"{code}/"
        if token.startswith("@nav:"):
            return ' aria-current="page"' if page == token[5:] + ".html" else ""
        if token not in strings:
            raise SystemExit(f"site/{page}: no string {token!r} in i18n/{code}.json")
        return strings[token]

    return PLACEHOLDER.sub(replace, source)


def version_assets(text, site):
    def replace(match):
        digest = hashlib.sha256((site / match.group(2)).read_bytes()).hexdigest()[:10]
        return f"{match.group(1)}?v={digest}"

    return ASSET.sub(replace, text)


def build(output):
    languages = load_languages()
    site = ROOT / "site"
    partials = {p.stem: p.read_text(encoding="utf-8") for p in (site / "_partials").glob("*.html")}
    pages = sorted(p.name for p in site.glob("*.html"))

    if output.exists():
        shutil.rmtree(output)
    shutil.copytree(site, output, ignore=shutil.ignore_patterns("_partials", "*.html"))
    (output / ".nojekyll").write_text("")

    used = set()
    written = 0
    for page in pages:
        source = (site / page).read_text(encoding="utf-8")
        targets = ("en",) if page in ONCE else languages
        for code in targets:
            target = output / ONCE.get(page, page) if code == "en" else output / code / page
            target.parent.mkdir(parents=True, exist_ok=True)
            text = render(source, code, page, languages, partials)
            target.write_text(version_assets(text, site), encoding="utf-8")
            written += 1
        used.update(t.strip() for t in PLACEHOLDER.findall(source))
    for partial in partials.values():
        used.update(t.strip() for t in PLACEHOLDER.findall(partial))

    unused = sorted(
        k for k in languages["en"]["strings"] if k not in used and not k.startswith(("js.", "ui."))
    )
    if unused:
        raise SystemExit(f"i18n: strings no page uses: {unused}")

    listed = [p for p in pages if p not in ONCE]
    entries = "".join(f"<url><loc>{url(code, page)}</loc></url>" for page in listed for code in languages)
    (output / "sitemap.xml").write_text(
        f'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{entries}</urlset>\n'
    )
    return written


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--output", default="_site", type=Path)
    args = parser.parse_args()
    output = args.output if args.output.is_absolute() else ROOT / args.output
    count = build(output)
    print(f"{count} pages in {output}")


if __name__ == "__main__":
    sys.exit(main())
