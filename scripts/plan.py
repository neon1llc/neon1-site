#!/usr/bin/env python3

# scripts/plan.py - Decide what a deploy run builds: the corpus release, the other repositories' releases, and whether to go.
# Usage: EVENT=push python3 scripts/plan.py   (prints key=value lines for $GITHUB_OUTPUT; warnings go to stderr)
#
# The corpus is taken from its published releases, not any tag, and pinned to that release's commit, which must be on
# the corpus's main branch: every job of the run builds those bytes. GH_TOKEN, when set, signs the GitHub API reads.
#
# Of the other repositories, the newest tag of each wins. A repository whose tags can't be read (renamed, made private, a GitHub
# failure) keeps the tag the live site names, and one the live site doesn't name either is left out, so a single
# repository never blocks a release. On a schedule the run goes ahead only for a corpus release newer than the live site's, and only
# with the site as released: work on main that has no approved deploy yet is never published along with it.

import json
import os
import re
import subprocess
import sys
import time
from typing import Any
import urllib.parse
import urllib.request

ORG = "https://github.com/neon1llc/"
HOME = "https://neon1.tech/"
SITE = HOME + "knowledge/"
STANDBY = "https://standby.neon1.tech/"
API = "https://api.github.com/repos/neon1llc/neon1-corpus/"
VERSION = re.compile(r"v\d+\.\d+\.\d+")
TOP = re.compile(r"^## (v\d+\.\d+\.\d+)", re.M)
# Files a visitor never gets, so a difference in them is no reason to hold the words back. Not CHANGELOG.md: the releases page prints it
UNSHIPPED = re.compile(r"\.github/.*|README\.md|docs/.*|scripts/(plan|test_\w+)\.py")
TAG = re.compile(r"refs/tags/(v\d+\.\d+\.\d+)$")
HERE = os.path.dirname(os.path.abspath(__file__))


def newest_tag(repo) -> str:
    """The repository's highest vX.Y.Z tag, or "" when it has none or can't be read."""
    out = subprocess.run(["git", "ls-remote", "--tags", "--refs", ORG + repo, "v*"], text=True, capture_output=True)
    tags = [m.group(1) for line in out.stdout.splitlines() if (m := TAG.search(line))]
    return max(tags, key=version_key, default="")


def version_key(tag) -> list[int]:
    return [int(n) for n in tag[1:].split(".")]


def api(path) -> Any:
    """One GitHub API read about the corpus, or None when it can't be read."""
    request = urllib.request.Request(API + path, headers={"Accept": "application/vnd.github+json"})
    if token := os.environ.get("GH_TOKEN"):
        request.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(request, timeout=15) as r:
            return json.loads(r.read())
    except (OSError, ValueError):
        return None


def tag_commit(tag) -> str:
    """The commit a corpus tag names (an annotated tag's peeled line), or ""."""
    out = subprocess.run(["git", "ls-remote", ORG + "neon1-corpus", f"refs/tags/{tag}", f"refs/tags/{tag}^{{}}"],
                         text=True, capture_output=True)
    refs = dict(line.split("\t")[::-1] for line in out.stdout.splitlines())
    return refs.get(f"refs/tags/{tag}^{{}}") or refs.get(f"refs/tags/{tag}", "")


def corpus_release(read=api, commit_of=tag_commit) -> tuple[str, str]:
    """The highest published corpus release as (tag, commit), or ("", "") when it can't be vouched for."""
    releases = read("releases?per_page=30") or []
    tags = [r["tag_name"] for r in releases if not r["draft"] and not r["prerelease"] and VERSION.fullmatch(r["tag_name"])]
    if not tags:
        return "", ""
    tag = max(tags, key=version_key)
    commit = commit_of(tag)
    if not commit:
        return "", ""
    if (read(f"compare/{commit}...main") or {}).get("status") not in ("ahead", "identical"):
        warn(f"neon1-corpus {tag} is not shown to be on its main branch; not building it")
        return "", ""
    return tag, commit


def unreleased(live: str) -> str:
    """Why main can't go out as it is with new words, or "" when it's the site that is live, bar files no visitor gets."""
    with open(os.path.join(HERE, "..", "CHANGELOG.md"), encoding="utf-8") as f:
        top = TOP.search(f.read())
    tag = top.group(1) if top else ""
    if not tag or live != tag:
        return f"main is at {tag or 'no version'} and the live site at {live or 'a version that could not be read'}"
    out = subprocess.run(["git", "diff", "--name-only", f"refs/tags/{tag}", "HEAD"], cwd=HERE, text=True, capture_output=True)
    if out.returncode:
        return f"{tag} could not be compared with main"
    waiting = [f for f in out.stdout.splitlines() if not UNSHIPPED.fullmatch(f)]
    return f"main has work after {tag} that isn't released, such as {waiting[0]}" if waiting else ""


def live_json(name) -> tuple[dict, bool]:
    """One of the live site's data files. Returns (data, on_standby); data is {} when it can't be read."""
    try:
        with urllib.request.urlopen(urllib.parse.urljoin(SITE, name), timeout=15) as r:
            if r.url.startswith(STANDBY):
                return {}, True
            return json.loads(r.read()), False
    except (OSError, ValueError):
        return {}, False


def warn(text) -> None:
    """A warning on the run's page, which doesn't fail it."""
    print(f"::warning::{text}", file=sys.stderr)


def plan(event, repos, newest, live_corpus, live_pin, standby, corpus_ref="") -> tuple[str, str, bool]:
    """Returns (corpus_tag, releases_pin, go). newest maps each repository to its newest tag, or "" when unknown; the
    corpus's entry is its newest published release.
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


def main() -> None:
    """Read GitHub and the live site, then print the plan."""
    with open(os.path.join(HERE, "release-repos.txt"), encoding="utf-8") as f:
        repos = f.read().split()
    corpus, standby = live_json("corpus.json")
    releases, _ = live_json("releases.json")
    started = int(time.time())
    release, commit = corpus_release()
    # The watch publishes corpus releases, which have an approval of their own. Another repository's tag has none here, so it waits
    # for the next site deploy
    shown = dict(p.split("@", 1) for p in releases.get("pin", "").split(",") if "@" in p)
    watch = os.environ.get("EVENT") == "schedule"
    newest = {r: shown.get(r, "") if watch else newest_tag(r) for r in repos if r != "neon1-corpus"}
    newest["neon1-corpus"] = release
    tag, pin, go = plan(os.environ.get("EVENT", ""), repos, newest,
                        corpus.get("tag", ""), releases.get("pin", ""), standby, os.environ.get("CORPUS_REF", ""))
    # Without a release record the run keeps the corpus the live site shows, by the commit it recorded
    if tag != release:
        commit = corpus.get("commit", "") if tag == corpus.get("tag") else ""
    version = live_json("/version.json")[0].get("version", "")
    live = f"v{version}" if VERSION.fullmatch(f"v{version}") else ""
    if watch and tag == corpus.get("tag"):
        go = False
    if go and watch and not shown:
        # The build fills a missing pin with each repository's newest tag, which nobody has approved here
        warn("the live releases could not be read; the next watch tries again")
        go = False
    if go and watch and (why := unreleased(live)):
        warn(f"{why}; new words wait for the next site deploy")
        go = False
    new = "false" if tag == corpus.get("tag") else "true"
    print(f"live={live}\ncorpus_new={new}")
    print(f"corpus_commit={commit}\ncorpus_tag={tag}\nreleases_pin={pin}\ngo={'true' if go else 'false'}\nstarted={started}")


if __name__ == "__main__":
    main()
