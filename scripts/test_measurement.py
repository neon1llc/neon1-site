#!/usr/bin/env python3

# scripts/test_measurement.py - Proves a build's pages name the visit collector, bundled or not. Usage: python3 scripts/test_measurement.py (part of make logic)

import contextlib
import io
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dev_build import measurement  # noqa: E402

TAG = '<meta name="neon1-amplify" content="/amplify/v1" />'
PLAIN = '<head><script src="/js/amplify-consent.js" defer></script></head>'
BUNDLED = '<head><script src="/b/aaa.js" defer></script></head>'
OTHER = '<head><script src="/b/bbb.js" defer></script></head>'


def build(pages):
    """Run the step on made-up pages; return each page's count of tags, or None when it stopped."""
    with tempfile.TemporaryDirectory() as folder:
        files = {**pages, "b/aaa.js": 'document.querySelector(\'meta[name="neon1-amplify"]\')', "b/bbb.js": "let menu"}
        os.makedirs(os.path.join(folder, "b"))
        for name, text in files.items():
            with open(os.path.join(folder, name), "w", encoding="utf-8") as f:
                f.write(text)
        try:
            with contextlib.redirect_stdout(io.StringIO()):
                measurement(folder)
                measurement(folder)
        except SystemExit:
            return None
        counts = {}
        for name in pages:
            with open(os.path.join(folder, name), encoding="utf-8") as f:
                counts[name] = f.read().count(TAG)
        return counts


assert build({"dev.html": PLAIN}) == {"dev.html": 1}
assert build({"live.html": BUNDLED, "other.html": OTHER}) == {"live.html": 1, "other.html": 0}
assert build({"other.html": OTHER}) is None
print("measurement: ok (tags plain and bundled pages once, and stops when none load the banner)")
