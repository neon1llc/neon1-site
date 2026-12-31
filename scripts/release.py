#!/usr/bin/env python3

# scripts/release.py - Fails if the places that name the release disagree.
# Usage: python3 scripts/release.py src/app/public CHANGELOG.md
#        python3 scripts/release.py --bump X.Y.Z src/app/public CHANGELOG.md
# --bump writes X.Y.Z into every place but the CHANGELOG (whose new top entry is the one thing written by hand),
# then runs the check, so a release is one commit with no identifier left to fix on a second push (make bump VERSION=X.Y.Z).
#
# The release is named in several hand-edited places: the version meta on every page (make verify
# and the white rabbit's media loader read it), the neon1-site row under built (in its data-v, not shown), and the CHANGELOG's top entry.
# A literal ?v=X.Y.Z written into a page, stylesheet, or script must name it too; the scene's loader
# reads the meta at run time instead, so it has no copy to drift.

import json
import pathlib
import re
import sys

META = re.compile(r'<meta name="version" content="([^"]*)"')
SITE_ROW = re.compile(r'github\.com/neon1llc/neon1-site"[^\n]*?<p class="state" data-v="v(\d+\.\d+\.\d+)"')
FOOTER = re.compile(r"<!-- frame:footer -->.*?>v(\d+\.\d+\.\d+)(?:</span>)?</a>.*?<!-- /frame:footer -->", re.S)
TOP_ENTRY = re.compile(r"^## v(\S+)(?: - \d{4}-\d\d-\d\d)?\s*$", re.M)
LITERAL_V = re.compile(r"[?&]v=(\d+\.\d+\.\d+)")
SOURCES = ("*.html", "css/*.css", "js/*.js", "shared/*.js", "shared/*.css")


def bump(root, changelog, version) -> None:
    """Write version into every place that names the release, once the changelog's top entry is that version."""
    if not re.fullmatch(r"\d+\.\d+\.\d+", version):
        sys.exit(f"release: {version!r} isn't X.Y.Z")
    top = TOP_ENTRY.search(changelog.read_text())
    if not top or top.group(1).split()[0] != version:
        sys.exit(f"release: write the '## v{version}' entry at the top of {changelog.name} first")

    def swap(path, pattern, flags=0):
        """Rewrite the version inside each match of pattern in one file."""
        text = path.read_text()
        # Replace the version inside each match only, so no other number on the page is touched
        out = pattern.sub(lambda m: m.group(0).replace(m.group(1), version), text)
        if out != text:
            path.write_text(out)

    for page in sorted(root.glob("*.html")):
        swap(page, META)
    swap(root / "index.html", SITE_ROW)
    swap(root / "index.html", FOOTER)
    meta = json.loads((root / "version.json").read_text())
    meta["version"] = version
    (root / "version.json").write_text(json.dumps(meta, indent=2) + "\n")
    for pattern in SOURCES:
        for f in sorted(root.glob(pattern)):
            swap(f, LITERAL_V)


def main() -> None:
    """Check that every place naming the release agrees, after an optional --bump."""
    if len(sys.argv) == 5 and sys.argv[1] == "--bump":
        bump(pathlib.Path(sys.argv[3]), pathlib.Path(sys.argv[4]), sys.argv[2])
        sys.argv = [sys.argv[0], sys.argv[3], sys.argv[4]]
    if len(sys.argv) != 3:
        sys.exit("usage: release.py [--bump X.Y.Z] SITE_DIR CHANGELOG")
    root, changelog = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])

    # Every place that names a release, as (where, version)
    found = []
    for page in sorted(root.glob("*.html")):
        metas = META.findall(page.read_text())
        if len(metas) != 1:
            sys.exit(f"release: {page.name} has {len(metas)} version metas, expected 1")
        found.append((f"{page.name} meta", metas[0]))
    # The footer no longer names the release (2026-12-04: the version lives on the neon1-site row and what's new);
    # a footer link that comes back must still agree
    footer = FOOTER.search((root / "index.html").read_text())
    if footer:
        found.append(("index.html footer", footer.group(1)))
    found.append(("version.json", json.loads((root / "version.json").read_text())["version"]))
    # The built section's row for this repository names the release being built, like the footer
    row = SITE_ROW.search((root / "index.html").read_text())
    if not row:
        sys.exit("release: index.html has no neon1-site row under built")
    found.append(("index.html neon1-site row", row.group(1)))
    top = TOP_ENTRY.search(changelog.read_text())
    if not top:
        sys.exit(f"release: {changelog.name} has no '## vX.Y.Z' entry")
    found.append((f"{changelog.name} top entry", top.group(1)))
    for pattern in SOURCES:
        for f in sorted(root.glob(pattern)):
            for v in LITERAL_V.findall(f.read_text()):
                found.append((f"{f.relative_to(root)} ?v=", v))

    # One version everywhere, or a list of who says what
    versions = {v for _, v in found}
    if len(versions) != 1:
        sys.exit("release: the release identifiers disagree\n" + "\n".join(f"  {v:<10} {where}" for where, v in found))
    print(f"release: {len(found)} places all name v{versions.pop()}")


if __name__ == "__main__":
    main()
