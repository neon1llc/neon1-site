"""scripts/dev_page.py - Put dev.neon1.tech/__preview's page (scripts/dev-page/) in the dev bucket, with what each
preview now holds (media/dev.json). deploy.py's dev command calls it; neon1.tech never gets these files."""

from collections.abc import Callable
import datetime
import json
import os
import subprocess

import dev_build

SHORT_CACHE = "no-cache"


def mark(root: str, preview: str) -> None:
    """Add the preview mark to each of a preview build's pages; the dev release and neon1.tech never carry it."""
    tag = f'<script src="/media/dev-mark.js" data-preview="{preview}" defer></script>\n</body>'
    for folder, _, names in os.walk(root):
        for page in (os.path.join(folder, n) for n in names if n.endswith(".html")):
            with open(page, encoding="utf-8") as f:
                html = f.read()
            head, found, tail = html.rpartition("</body>")
            if found and "/media/dev-mark.js" not in html:
                with open(page, "w", encoding="utf-8") as f:
                    f.write(head + tag + tail)


def about(rid: str, root: str) -> str:
    """What the store keeps beside a key, so a later deploy can list it: release, version, commit, and time."""
    with open(os.path.join(root, "version.json"), encoding="utf-8") as f:
        version = json.load(f)["version"]
    commit = subprocess.run(["git", "rev-parse", "--short=8", "HEAD"], check=True, text=True,
                            stdout=subprocess.PIPE).stdout.strip()
    at = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
    return f"{rid} {version} {commit} {at}"


def live_names() -> set[str] | None:
    """The preview names of branches GitHub still has, or None when it can't be asked."""
    try:
        heads = subprocess.run(["git", "ls-remote", "--heads", "origin"], check=True, text=True, timeout=30,
                               stdout=subprocess.PIPE).stdout.split()[1::2]
    except (subprocess.SubprocessError, OSError):
        return None
    return {dev_build.name(ref.removeprefix("refs/heads/")) for ref in heads}


def publish(aws: Callable, bucket: str, keys: dict[str, str]) -> None:
    """Upload the page and its list: the dev release and each preview whose branch still exists."""
    here = os.path.join(os.path.dirname(os.path.abspath(__file__)), "dev-page")
    for name, served in (("dev.html", "dev.html"), ("dev.css", "dev.css"), ("dev.js", "dev.js"), ("mark.js", "dev-mark.js")):
        aws("s3", "cp", os.path.join(here, name), f"s3://{bucket}/media/{served}", "--no-progress",
            "--cache-control", SHORT_CACHE, capture=False)
    # The deploy role may list the bucket but not read releases, so a key recorded by no deploy gets its folder's date
    stamps = aws("s3api", "list-objects-v2", "--bucket", bucket, "--prefix", "releases/",
                 "--query", "Contents[?ends_with(Key, '/index.html')].[Key, LastModified]", "--output", "json") or []
    dates = {key.split("/")[1]: when for key, when in stamps if key.count("/") == 2}
    names = live_names()
    builds = {}
    for key, rid in keys.items():
        branch = key.removeprefix("branch:")
        if key != "release" and not key.startswith("branch:"):
            continue
        # A corpus preview is no site branch, so only the others can have been deleted
        if key != "release" and names is not None and branch not in names and not branch.startswith("corpus-"):
            continue
        noted = keys.get("about:" + key, "").split(" ")
        if len(noted) == 4 and noted[0] == rid:
            builds[key] = {"version": noted[1], "commit": noted[2], "at": noted[3]}
        else:
            builds[key] = {"at": dates.get(rid, "")}
    subprocess.run(["aws", "s3", "cp", "-", f"s3://{bucket}/media/dev.json", "--content-type", "application/json",
                    "--cache-control", SHORT_CACHE], check=True, text=True, input=json.dumps(builds))
