# scripts/release_history.py - Which releases a rollback can still go back to, and what each was built from.
#
# Rollback keeps the last releases, and the newest release of each of the last site versions, so words published many times
# in a row never push out the earlier site. The store's "versions" key names each kept release's site and corpus version.

import json
import os

# Releases kept for rollback, and site versions whose newest release is kept beyond them; other folders are deleted after a switch
KEEP = 5
SITE_KEEP = 5


def built_from(root) -> str:
    """The build's "<site version>/<corpus tag>", with a part left empty when the build doesn't name it."""
    parts = []
    for rel, key in (("version.json", "version"), ("knowledge/corpus.json", "tag")):
        try:
            with open(os.path.join(root, rel), encoding="utf-8") as f:
                parts.append(str(json.load(f)[key]))
        except (OSError, ValueError, KeyError):
            parts.append("")
    return "/".join(parts)


def keep_releases(history, versions) -> list:
    """The history, newest first, cut to the last KEEP releases and the newest of each of the last SITE_KEEP site versions.
    A release with no recorded site version counts as a version of its own."""
    seen, kept_ids = set(), []
    for i, rid in enumerate(history):
        site = versions.get(rid, "").split("/")[0] or rid
        newest = site not in seen
        seen.add(site)
        if i < KEEP or (newest and len(seen) <= SITE_KEEP):
            kept_ids.append(rid)
    return kept_ids


def show(history, versions, live) -> None:
    """Say what each kept release was built from."""
    for rid in history:
        site, _, words = versions.get(rid, "").partition("/")
        print(f"kept {rid}: site {site or 'unknown'}, corpus {words or 'unknown'}{' (live)' if rid == live else ''}")
