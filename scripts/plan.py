#!/usr/bin/env python3

# scripts/plan.py - Decide what a deploy run builds: the corpus release, the other repositories' releases, and whether to go.
# Usage: EVENT=push python3 scripts/plan.py   (prints key=value lines for $GITHUB_OUTPUT; warnings go to stderr)
#
# The newest tag of each repository wins. A repository whose tags can't be read (renamed, made private, a GitHub
# failure) keeps the tag the live site names, and one the live site doesn't name either is left out, so a single
# repository never blocks a release. On a schedule the run goes ahead only when the live site shows something older.

import json
import os
import re
import subprocess
import sys
import time
import urllib.request

ORG = "https://github.com/neon1llc/"
SITE = "https://neon1.tech/knowledge/"
STANDBY = "https://standby.neon1.tech/"
TAG = re.compile(r"refs/tags/(v\d+\.\d+\.\d+)$")
HERE = os.path.dirname(os.path.abspath(__file__))


def newest_tag(repo):
    """The repository's highest vX.Y.Z tag, or "" when it has none or can't be read."""
    out = subprocess.run(["git", "ls-remote", "--tags", "--refs", ORG + repo, "v*"], text=True, capture_output=True)
    tags = [m.group(1) for line in out.stdout.splitlines() if (m := TAG.search(line))]
    return max(tags, key=lambda t: [int(n) for n in t[1:].split(".")], default="")


def live_json(name):
    """One of the live site's data files. Returns (data, on_standby); data is {} when it can't be read."""
    try:
        with urllib.request.urlopen(SITE + name, timeout=15) as r:
            if r.url.startswith(STANDBY):
                return {}, True
            return json.loads(r.read()), False
    except (OSError, ValueError):
        return {}, False


def warn(text):
    """A warning on the run's page, which doesn't fail it."""
    print(f"::warning::{text}", file=sys.stderr)


def plan(event, repos, newest, live_corpus, live_pin, standby, corpus_ref=""):
    """Returns (corpus_tag, releases_pin, go). newest maps each repository to its newest tag, or "" when unknown.
    corpus_ref is a branch of neon1-corpus to test with, before it has a release."""
    live = dict(p.split("@", 1) for p in live_pin.split(",") if "@" in p)
    corpus = corpus_ref or newest.get("neon1-corpus") or live_corpus
    if not corpus:
        sys.exit("::error::no neon1-corpus release found, on GitHub or on the live site")
    pin = []
    for repo in repos:
        tag = newest.get(repo) or live.get(repo)
        if not newest.get(repo):
            warn(f"no {repo} release found; " + (f"keeping {tag}, the one the live site shows" if tag else "leaving it off the releases page"))
        if tag:
            pin.append(f"{repo}@{tag}")
    pin = ",".join(pin)
    go = True
    if event == "schedule":
        # Standby sends every address to its own screen: what is live can't be read, and there is nothing to publish to
        go = not standby and (corpus != live_corpus or pin != live_pin)
    return corpus, pin, go


def main():
    """Read GitHub and the live site, then print the plan."""
    with open(os.path.join(HERE, "release-repos.txt"), encoding="utf-8") as f:
        repos = f.read().split()
    corpus, standby = live_json("corpus.json")
    releases, _ = live_json("releases.json")
    started = int(time.time())
    tag, pin, go = plan(os.environ.get("EVENT", ""), repos, {r: newest_tag(r) for r in repos},
                        corpus.get("tag", ""), releases.get("pin", ""), standby, os.environ.get("CORPUS_REF", ""))
    print(f"corpus_tag={tag}\nreleases_pin={pin}\ngo={'true' if go else 'false'}\nstarted={started}")


if __name__ == "__main__":
    main()
