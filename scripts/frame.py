#!/usr/bin/env python3

# scripts/frame.py - Keeps the shared bar and footer markup the same on every page.
# Usage: python3 scripts/frame.py sync|check src/app/public
#
# The home page (index.html) is the one source. Each block it marks with
# <!-- frame:NAME --> ... <!-- /frame:NAME --> is copied, as is, into every other page that
# loads /css/frame.css. sync writes the copies; check fails if any page has drifted or lacks
# a block, so an edit made on another page is caught instead of silently overwritten. Both also
# check that the home page's phone menu holds every bar link with the same words.

import pathlib
import re
import sys
from typing import Any

# A marked block, with its name and everything between the markers
BLOCK = re.compile(r"<!-- frame:([\w-]+) -->(.*?)<!-- /frame:\1 -->", re.S)
SOURCE = "index.html"
USES_FRAME = 'href="/css/frame.css"'


def blocks(text) -> dict:
    """The marked blocks in a page, by name."""
    return {m.group(1): m.group(2) for m in BLOCK.finditer(text)}


# The bar's links before its shared actions, and the phone menu's links, as (href, words) pairs
LINK = re.compile(r'<a [^>]*?href="([^"]+)"[^>]*>(.*?)</a>', re.S)


def links(html) -> list[tuple[str, str]]:
    """(href, words) for each link; marks inside it (a > or an arrow) are not words."""
    return [(href, re.sub(r"<[^>]+>", "", inner).strip()) for href, inner in LINK.findall(html)]
BAR = re.compile(r'<ul class="links">(.*?)<!-- frame:actions -->', re.S)
MENU = re.compile(r'<div class="menu" id="menu" hidden>\s*<ul>(.*?)</ul>', re.S)


def menu_problems(home) -> list[str]:
    """The phone menu is the bar for small screens, so it must hold every bar link with the same words."""
    bar, menu = BAR.search(home), MENU.search(home)
    if not bar or not menu:
        return [f"{SOURCE}: bar links or phone menu not found"]
    have = set(links(menu.group(1)))
    return [f"{SOURCE}: the phone menu lacks the bar's link {words!r} ({href})"
            for href, words in links(bar.group(1)) if (href, words) not in have]


def main() -> None:
    """Copy the bar and footer from the home page into every page (sync), or fail if any differ (check)."""
    if len(sys.argv) != 3 or sys.argv[1] not in ("sync", "check"):
        sys.exit("usage: frame.py sync|check SITE_DIR")
    mode, root = sys.argv[1], pathlib.Path(sys.argv[2])
    source = blocks((root / SOURCE).read_text())
    if not source:
        sys.exit(f"frame: {SOURCE} marks no blocks")

    # Every other page on the shared frame gets every block
    problems = menu_problems((root / SOURCE).read_text())
    for page in sorted(root.glob("*.html")):
        if page.name == SOURCE or USES_FRAME not in (text := page.read_text()):
            continue
        have = blocks(text)
        for name, body in source.items():
            if name not in have:
                problems.append(f"{page.name}: missing block {name}")
            elif have[name] != body:
                problems.append(f"{page.name}: block {name} differs from {SOURCE}")
        if mode == "sync":
            new = BLOCK.sub(lambda m: f"<!-- frame:{m.group(1)} -->{source.get(m.group(1), m.group(2))}<!-- /frame:{m.group(1)} -->", text)
            if new != text:
                page.write_text(new)
                print(f"frame: updated {page.name}")

    # Every page that sets the look (loads /js/theme.js) and has stylesheets links /css/first.css after it and before any other sheet,
    # so Matrix's dark ground is there on the first paint whatever arrives late. Every page under the site, not a sample
    sheet = re.compile(r'<link rel="stylesheet" href="([^"]+)"')
    for page in sorted(root.rglob("*.html")):
        text = page.read_text()
        if '<script src="/js/theme.js"></script>' not in text:
            continue
        sheets = sheet.findall(text)
        name = page.relative_to(root)
        if sheets and (sheets[0] != "/css/first.css" or text.index("/js/theme.js") > text.index("/css/first.css")):
            problems.append(f"{name}: /css/first.css is not the first stylesheet, right after /js/theme.js")

    # Sync can fill in changed blocks but not place a missing one
    missing = [p for p in problems if "missing" in p]
    if mode == "check" and problems or missing:
        sys.exit("\n".join(problems if mode == "check" else missing) + "\nframe: run make frame, or add the missing markers")
    if mode == "check":
        print("frame: every page matches index.html")


if __name__ == "__main__":
    main()
