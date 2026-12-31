"""scripts/dev_page.py - Put dev.neon1.tech/__preview's page (scripts/dev-page/) in the dev bucket, with what each
preview now holds (media/dev.json). deploy.py's dev command calls it; neon1.tech never gets these files."""

from collections.abc import Callable
import datetime
import json
import os
import subprocess

SHORT_CACHE = "no-cache"


def publish(aws: Callable, root: str, bucket: str, switched: tuple[str, str], keys: dict[str, str]) -> None:
    """Upload the page and record the build just switched to; switched is its store key and release id."""
    key, rid = switched
    here = os.path.join(os.path.dirname(os.path.abspath(__file__)), "dev-page")
    for name in ("dev.html", "dev.js"):
        aws("s3", "cp", os.path.join(here, name), f"s3://{bucket}/media/{name}", "--no-progress",
            "--cache-control", SHORT_CACHE, capture=False)
    try:
        builds = aws("s3", "cp", f"s3://{bucket}/media/dev.json", "-") or {}
    except subprocess.CalledProcessError:
        builds = {}  # the first deploy has none
    with open(os.path.join(root, "version.json"), encoding="utf-8") as f:
        version = json.load(f)["version"]
    commit = subprocess.run(["git", "rev-parse", "--short=8", "HEAD"], check=True, text=True,
                            stdout=subprocess.PIPE).stdout.strip()
    at = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
    builds[key] = {"version": version, "commit": commit, "release": rid, "at": at}
    # Every preview is listed; details show only while they still describe the release its key names, since a branch
    # without this file deploys without recording them
    builds = {k: b if (b := builds.get(k, {})).get("release") == v else {}
              for k, v in keys.items() if k == "release" or k.startswith("branch:")}
    subprocess.run(["aws", "s3", "cp", "-", f"s3://{bucket}/media/dev.json", "--content-type", "application/json",
                    "--cache-control", SHORT_CACHE], check=True, text=True, input=json.dumps(builds))
