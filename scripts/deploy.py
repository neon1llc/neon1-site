#!/usr/bin/env python3

# scripts/deploy.py - Ship the site as one release and switch every visitor to it at once.
# Usage: python3 scripts/deploy.py id SITE_DIR
#        python3 scripts/deploy.py deploy SITE_DIR BUCKET STORE
#        python3 scripts/deploy.py rollback BUCKET STORE [RELEASE] [--hold]
#        python3 scripts/deploy.py held STORE       (prints the release a rollback is holding, or nothing)
#        python3 scripts/deploy.py resume STORE     (clears the hold)
#        python3 scripts/deploy.py dev SITE_DIR BUCKET STORE KEY      (dev.neon1.tech; KEY is "release" or "branch:<name>")
#
# Pages, scripts, and styles are uploaded whole to releases/<id>/, where <id> is a hash of their
# content, and only then does the store's "release" key name that folder. neon1.tech's router
# (neon1-aws-core, site/functions/site-router.js) reads the key on each request, so
# nobody ever gets a new page with an old script. New folders mean new cache keys, so nothing
# needs invalidating. Fonts and media never change at a path (make manifest) and .well-known is
# read by mail servers and scanners, so those stay shared at the bucket's top.
#
# Rollback keeps the last releases, and the newest release of each of the last site versions, so words published many times
# in a row never push out the earlier site. The store's "versions" key names each kept release's site and corpus version.
#
# A recorded visit links to its page's joined stylesheet (/b/<hash>.css), and a page loaded before a switch still asks
# for its joined scripts (/b/<hash>.js), so each new release also carries the ones earlier releases used, until every
# recording that needs a stylesheet has expired. kept-styles/b/ holds one copy of each, scripts too, and an empty
# kept-styles/left/<file> says when the live site last stopped using it.
#
# A production rollback also writes a "hold" key, "<release> <unix time>". While it is there the 15-minute watch
# publishes nothing, and a run that began before the rollback can't undo it. A deploy started afterwards by a push or
# by hand is a decision to move on, so it goes live and clears the hold; "resume" clears it without a deploy.

import datetime
import hashlib
import json
import os
import random
import re
import subprocess
import sys
import time
from typing import Any

import dev_page

# Shared at the bucket's top rather than per release
SHARED = ("fonts/", "media/", ".well-known/")
# Releases kept for rollback, and site versions whose newest release is kept beyond them; other folders are deleted after a switch
KEEP = 5
SITE_KEEP = 5
# dev.neon1.tech keeps fewer: its own last 3, plus one folder per branch preview
DEV_KEEP = 3
# Days a joined stylesheet or script stays after the live site stops using it. Recordings last 30; dev, which deploys all day, keeps fewer
STYLE_DAYS = 35
DEV_STYLE_DAYS = 3
LONG_CACHE = "public, max-age=31536000, immutable"
SHORT_CACHE = "no-cache"
# The sync skips dotfiles everywhere except the top-level .well-known folder
DOTFILES = ["--exclude", ".*", "--exclude", "*/.*"]
# Files with no extension, which the sync would type as binary: the path inside a release, and its type
TYPED = {"standby/_": "image/png"}


# --- The release's content ---


def site_files(root) -> dict:
    """Map keys to MD5 digests, skipping dotfiles the way the sync does, except .well-known."""
    files = {}
    for folder, dirs, names in os.walk(root):
        dirs[:] = [d for d in dirs if not d.startswith(".") or (folder == root and d == ".well-known")]
        for name in names:
            if name.startswith("."):
                continue
            path = os.path.join(folder, name)
            key = os.path.relpath(path, root).replace(os.sep, "/")
            with open(path, "rb") as f:
                files[key] = hashlib.md5(f.read(), usedforsecurity=False).hexdigest()
    return files


def release_id(root) -> str:
    """Twelve hex digits naming the per-release files' content: the same files, the same release."""
    h = hashlib.sha256()
    for key, digest in sorted(site_files(root).items()):
        if not key.startswith(SHARED):
            h.update(f"{key}\0{digest}\n".encode())
    return h.hexdigest()[:12]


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


# --- AWS calls, through the CLI the workflow already has credentials for ---


def aws(*args, capture=True) -> Any:
    """Run an aws CLI command; return its parsed JSON output when there is any."""
    out = subprocess.run(["aws", *args], check=True, text=True, stdout=subprocess.PIPE if capture else None)
    return json.loads(out.stdout) if capture and out.stdout.strip() else None


def store_arn(store) -> str:
    """The store's ARN, from its name."""
    return aws("cloudfront", "describe-key-value-store", "--name", store, "--output", "json")["KeyValueStore"]["ARN"]


def store_state(store) -> tuple[str, str, str, list, str, dict]:
    """The store's ARN, its ETag (each write must name it), the live release, recent releases, any hold, and each
    release's "<site version>/<corpus tag>"."""
    arn = store_arn(store)
    etag, keys = store_keys(arn)
    history = [h for h in keys.get("history", "").split(",") if h]
    versions = dict(v.split("=", 1) for v in keys.get("versions", "").split(",") if "=" in v)
    return arn, etag, keys.get("release", ""), history, keys.get("hold", ""), versions


def switch(arn, etag, release, history, hold="", held="", versions=None) -> None:
    """Point the site at a release, in one write with the history that rollback reads and the hold: set when hold
    is given, cleared when one was there (held) and none is given."""
    puts = [{"Key": "release", "Value": release}, {"Key": "history", "Value": ",".join(history)}]
    puts += [{"Key": "hold", "Value": hold}] if hold else []
    puts += [{"Key": "versions", "Value": ",".join(f"{r}={versions[r]}" for r in history if r in versions)}] if versions else []
    drop = ["--deletes", json.dumps([{"Key": "hold"}])] if held and not hold else []
    aws("cloudfront-keyvaluestore", "update-keys", "--kvs-arn", arn, "--if-match", etag, "--puts", json.dumps(puts),
        *drop, "--output", "json")


def refuse_if_held(held) -> None:
    """Stop a watch run, or one that began before the rollback (RUN_STARTED, unix time), from undoing it."""
    if not held:
        return
    release, _, when = held.partition(" ")
    started = int(os.environ.get("RUN_STARTED") or time.time())
    if os.environ.get("EVENT") == "schedule" or started <= int(when or 0):
        sys.exit(f"deploy: a rollback is holding release {release}. Push a change or start a new deploy run to move on,"
                 " or run make resume to clear the hold")
    print(f"clearing the hold on release {release}")


def folders(bucket) -> list:
    """Release folders in the bucket, by id."""
    out = aws("s3api", "list-objects-v2", "--bucket", bucket, "--prefix", "releases/", "--delimiter", "/",
              "--query", "CommonPrefixes[].Prefix", "--output", "json") or []
    return [p[len("releases/"):-1] for p in out]


def fresh(bucket, rid, minutes=15) -> bool:
    """True when a release folder changed in the last few minutes. Dev runs can overlap, so one run's folder
    may be uploaded but not yet switched to (and so not named by any key) while another run cleans up."""
    # Another run may have emptied the folder since it was listed; then there is nothing to keep
    stamps = aws("s3api", "list-objects-v2", "--bucket", bucket, "--prefix", f"releases/{rid}/",
                 "--query", "Contents[].LastModified", "--output", "json")
    if not stamps:
        return False
    when = datetime.datetime.fromisoformat(max(stamps).replace("Z", "+00:00"))
    return datetime.datetime.now(datetime.timezone.utc) - when < datetime.timedelta(minutes=minutes)


# --- Commands ---


def put_typed(root, bucket, rid) -> None:
    """Upload the extension-less files with the type they need; the sync leaves them out."""
    for rel, ctype in TYPED.items():
        if os.path.exists(os.path.join(root, rel)):
            aws("s3", "cp", os.path.join(root, rel), f"s3://{bucket}/releases/{rid}/{rel}", "--no-progress",
                "--content-type", ctype, "--cache-control", SHORT_CACHE, capture=False)


def kept(bucket, prefix) -> dict[str, datetime]:
    """File name to when it was written, for everything directly under a prefix."""
    found = aws("s3api", "list-objects-v2", "--bucket", bucket, "--prefix", prefix,
                "--query", "Contents[].[Key,LastModified]", "--output", "json") or []
    return {k[len(prefix):]: datetime.datetime.fromisoformat(t.replace("Z", "+00:00")) for k, t in found}


def carry_joined(root, bucket, rid, live, days) -> None:
    """Put earlier releases' joined stylesheets and scripts in the new release's folder too, so recorded visits still
    draw and pages already open still find their scripts."""
    now = datetime.datetime.now(datetime.timezone.utc)
    ours = {f[len("b/"):] for f in site_files(root) if re.fullmatch(r"b/[^/]+\.(css|js)", f)}
    store, left = f"s3://{bucket}/kept-styles", kept(bucket, "kept-styles/left/")
    quiet = ["--no-progress", "--only-show-errors", "--exclude", "*"]
    only = [*quiet, "--include", "*.css", "--include", "*.js"]
    names = kept(bucket, "kept-styles/b/")
    # The first time for a kind of file, the live release's own are the ones about to go
    first = [a for ext in (".css", ".js") if not any(n.endswith(ext) for n in names) for a in ("--include", f"*{ext}")]
    if first and live:
        aws("s3", "cp", f"s3://{bucket}/releases/{live}/b/", f"{store}/b/", "--recursive", "--copy-props", "metadata-directive",
            *quiet, *first, capture=False)
        names = kept(bucket, "kept-styles/b/")
    aws("s3", "sync", os.path.join(root, "b"), f"{store}/b", *only, "--cache-control", SHORT_CACHE, capture=False)
    for name in sorted(set(names) | ours):
        mark = f"kept-styles/left/{name}"
        if name in ours:
            if name in left:
                aws("s3", "rm", f"s3://{bucket}/{mark}", "--only-show-errors", capture=False)
        elif name not in left:
            aws("s3api", "put-object", "--bucket", bucket, "--key", mark, "--output", "json")
        elif now - left[name] > datetime.timedelta(days=days):
            for key in (f"kept-styles/b/{name}", mark):
                aws("s3", "rm", f"s3://{bucket}/{key}", "--only-show-errors", capture=False)
    aws("s3", "cp", f"{store}/b/", f"s3://{bucket}/releases/{rid}/b/", "--recursive", "--copy-props", "metadata-directive",
        *only, capture=False)
    print(f"carried the stylesheets and scripts of earlier releases, for {days} days")


def try_carry(*args) -> None:
    """Earlier releases' files going missing is no reason to hold a release back, so a failure here only warns."""
    try:
        carry_joined(*args)
    except (subprocess.CalledProcessError, OSError) as error:
        print(f"::warning::earlier recordings and open pages may lose their styles and scripts: {error}")


def deploy(root, bucket, store) -> None:
    """Upload the release, switch the store's release key to it, and prune folders outside the kept history."""
    rid = release_id(root)
    arn, etag, live, history, held, versions = store_state(store)
    refuse_if_held(held)
    print(f"release {rid} (live: {live or 'none'})")

    # Shared files first, so a release never points at a font or model that isn't there yet; never
    # deleted, since a page left open from an older release may still ask for them
    aws("s3", "sync", root, f"s3://{bucket}", "--no-progress", "--exclude", "*", "--include", "fonts/*",
        "--include", "media/*", *DOTFILES, "--cache-control", LONG_CACHE, capture=False)
    aws("s3", "sync", root, f"s3://{bucket}", "--no-progress", "--exclude", "*", "--include", ".well-known/*",
        "--cache-control", SHORT_CACHE, capture=False)
    if live == rid:
        if held:
            switch(arn, etag, rid, history, held=held)
        print(f"release {rid} is already live")
        return

    # The whole release, into its own folder; nobody is served from it yet
    aws("s3", "sync", root, f"s3://{bucket}/releases/{rid}", "--delete", "--no-progress",
        "--exclude", "fonts/*", "--exclude", "media/*", "--exclude", "standby/_", *DOTFILES,
        "--cache-control", SHORT_CACHE, capture=False)
    put_typed(root, bucket, rid)
    try_carry(root, bucket, rid, live, STYLE_DAYS)

    # One write moves every visitor to it
    if (built := built_from(root)) != "/":
        versions[rid] = built
    history = keep_releases([rid] + [h for h in history if h != rid], versions)
    switch(arn, etag, rid, history, held=held, versions=versions)
    print(f"release {rid} is live")

    # Folders that fell out of the history go; the history, the live one, the one before it, and a held one are never touched
    for old in folders(bucket):
        if old not in history and old not in (rid, live, held.split(" ")[0]):
            print(f"removing release {old}")
            aws("s3", "rm", f"s3://{bucket}/releases/{old}/", "--recursive", "--only-show-errors", capture=False)


def dev_switch(arn, key, rid, first=None, tries=8, note="") -> dict | None:
    """Point one dev key at a release. Several runs can finish together (a push to dev and its branch preview
    start at the same moment), and each key value store write must name the store's current ETag, so a run
    that lost the race would fail after uploading everything. Each later try reads the ETag and the keys fresh, writes
    only this key (and the history, for the dev release), and tries again from fresh state if another run wrote
    in between. first is the (ETag, keys) the run read before uploading: the first try writes with them, and
    a store changed since then fails that write, so only a lost race pays for reading again (each key value
    store call is billed). Returns the keys as written."""
    for attempt in range(1, tries + 1):
        if attempt == 1 and first:
            etag, keys = first[0], dict(first[1])
        else:
            etag, keys = store_keys(arn)
        puts = [{"Key": key, "Value": rid}]
        if key == "release":
            history = [rid] + [h for h in keys.get("history", "").split(",") if h and h != rid]
            keys["history"] = ",".join(history[:DEV_KEEP])
            puts.append({"Key": "history", "Value": keys["history"]})
        keys[key] = rid
        if note:
            keys["about:" + key] = note
            puts.append({"Key": "about:" + key, "Value": note})
        try:
            aws("cloudfront-keyvaluestore", "update-keys", "--kvs-arn", arn, "--if-match", etag,
                "--puts", json.dumps(puts), "--output", "json")
            return keys
        except subprocess.CalledProcessError:
            if attempt == tries:
                raise
            # Another run wrote first: wait a moment, different for each run, then read the store again
            print(f"another run changed the store; trying again ({attempt}/{tries - 1})")
            time.sleep(1 + random.random() * 3)


def store_keys(arn) -> tuple[str, dict]:
    """The store's ETag, read before its keys, so a write naming it fails if the keys changed after."""
    etag = aws("cloudfront-keyvaluestore", "describe-key-value-store", "--kvs-arn", arn, "--output", "json")["ETag"]
    items = aws("cloudfront-keyvaluestore", "list-keys", "--kvs-arn", arn, "--page-size", "50", "--output", "json").get("Items", [])
    return etag, {i["Key"]: i["Value"] for i in items}


def dev(root, bucket, store, key) -> None:
    """dev.neon1.tech: the same upload, then one key switches. "release" is the dev branch (with a short
    history for make dev-rollback); "branch:<name>" is a branch preview. No tags, no IndexNow, no verify
    against neon1.tech: dev releases are never releases of the site."""
    if key != "release" and not re.fullmatch(r"branch:[a-z0-9][a-z0-9-]{0,39}", key):
        sys.exit(f"dev: bad key {key!r}")
    if key != "release":
        dev_page.mark(root, key.removeprefix("branch:"))
    rid = release_id(root)
    arn = store_arn(store)
    etag, keys = store_keys(arn)
    if len(keys.get("session", "")) < 32:
        print("dev: no session key yet, so dev.neon1.tech stays closed to everyone (make dev-signout sets one)")
    print(f"{key} -> release {rid} (was {keys.get(key) or 'none'})")

    # Shared files, then the release folder, exactly as the live deploy does them, except that dev's fonts and
    # media also revalidate every time (production keeps them immutable), so a changed one shows at once
    aws("s3", "sync", root, f"s3://{bucket}", "--no-progress", "--exclude", "*", "--include", "fonts/*",
        "--include", "media/*", *DOTFILES, "--cache-control", SHORT_CACHE, capture=False)
    aws("s3", "sync", root, f"s3://{bucket}", "--no-progress", "--exclude", "*", "--include", ".well-known/*",
        "--cache-control", SHORT_CACHE, capture=False)
    if keys.get(key) != rid:
        aws("s3", "sync", root, f"s3://{bucket}/releases/{rid}", "--delete", "--no-progress",
            "--exclude", "fonts/*", "--exclude", "media/*", "--exclude", "standby/_", *DOTFILES,
            "--cache-control", SHORT_CACHE, capture=False)
        put_typed(root, bucket, rid)
        if key == "release":
            try_carry(root, bucket, rid, keys.get(key, ""), DEV_STYLE_DAYS)
        keys = dev_switch(arn, key, rid, first=(etag, keys), note=dev_page.about(rid, root))
    print(f"{key} is release {rid}")
    try:
        dev_page.publish(aws, bucket, keys)
    except (subprocess.CalledProcessError, OSError, ValueError) as error:
        print(f"::warning::dev.neon1.tech/__preview may list an older build: {error}")

    # Keep every folder a key or the history still names; drop the rest
    wanted = {v for k, v in keys.items() if k == "release" or k.startswith("branch:")}
    wanted |= {h for h in keys.get("history", "").split(",") if h}
    for old in folders(bucket):
        if old not in wanted:
            if fresh(bucket, old):
                print(f"keeping release {old}: another run may be about to switch to it")
                continue
            print(f"removing release {old}")
            aws("s3", "rm", f"s3://{bucket}/releases/{old}/", "--recursive", "--only-show-errors", capture=False)


def dev_drop(bucket, store, key) -> None:
    """Forget a branch preview (its folder goes on the next dev deploy)."""
    if not key.startswith("branch:"):
        sys.exit("dev-drop: only branch previews can be dropped")
    arn = store_arn(store)
    etag = aws("cloudfront-keyvaluestore", "describe-key-value-store", "--kvs-arn", arn, "--output", "json")["ETag"]
    aws("cloudfront-keyvaluestore", "delete-key", "--kvs-arn", arn, "--if-match", etag, "--key", key, "--output", "json")
    print(f"dropped {key}")


def rollback(bucket, store, target=None, hold=False) -> None:
    """Point the release key back at target, or at the release before the live one, and hold it there on request."""
    arn, etag, live, history, _, versions = store_state(store)
    for rid in history:
        site, _, words = versions.get(rid, "").partition("/")
        print(f"kept {rid}: site {site or 'unknown'}, corpus {words or 'unknown'}{' (live)' if rid == live else ''}")
    if target is None:
        # The release before the live one in the history
        older = history[history.index(live) + 1:] if live in history else history[1:]
        if not older:
            sys.exit("rollback: no earlier release in the history")
        target = older[0]
    if target not in folders(bucket):
        sys.exit(f"rollback: releases/{target}/ is not in the bucket")
    # Everything newer than the target leaves the history, so a later rollback can't return to the release this one leaves
    history = history[history.index(target):] if target in history else [target] + [h for h in history if h != live]
    switch(arn, etag, target, history, hold=f"{target} {int(time.time())}" if hold else "")
    print(f"release {target} is live (was {live or 'none'})")
    if hold:
        print("held: the watch publishes nothing until a new deploy or make resume")


def resume(store) -> None:
    """Clear a rollback's hold, so the watch publishes again."""
    arn, etag, _, _, held, _ = store_state(store)
    if not held:
        print("nothing is held")
        return
    aws("cloudfront-keyvaluestore", "update-keys", "--kvs-arn", arn, "--if-match", etag,
        "--deletes", json.dumps([{"Key": "hold"}]), "--output", "json")
    print(f"cleared the hold on release {held.split()[0]}; the watch publishes again within 15 minutes")


def main() -> None:
    """Run the subcommand named on the command line."""
    args = sys.argv[1:]
    if args[:1] == ["id"] and len(args) == 2:
        print(release_id(args[1]))
    elif args[:1] == ["deploy"] and len(args) == 4:
        deploy(*args[1:])
    elif args[:1] == ["rollback"] and len([a for a in args if a != "--hold"]) in (3, 4):
        rollback(*[a for a in args[1:] if a != "--hold"], hold="--hold" in args)
    elif args[:1] == ["held"] and len(args) == 2:
        print(store_state(args[1])[4].split(" ")[0])
    elif args[:1] == ["resume"] and len(args) == 2:
        resume(args[1])
    elif args[:1] == ["dev"] and len(args) == 5:
        dev(*args[1:])
    elif args[:1] == ["dev-drop"] and len(args) == 4:
        dev_drop(*args[1:])
    else:
        sys.exit("usage: deploy.py id SITE_DIR | deploy SITE_DIR BUCKET STORE | rollback BUCKET STORE [RELEASE] [--hold]"
                 " | held STORE | resume STORE"
                 " | dev SITE_DIR BUCKET STORE KEY | dev-drop BUCKET STORE KEY")


if __name__ == "__main__":
    main()
