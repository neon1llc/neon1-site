#!/usr/bin/env python3

# scripts/dev_build.py - Helpers for the dev.neon1.tech targets in the Makefile.
# Usage: python3 scripts/dev_build.py name BRANCH                       (a branch's preview name)
#        python3 scripts/dev_build.py prepare SITE_DIR DEV_DIR CORPUS_TAG (fresh copy to build into)
#        python3 scripts/dev_build.py icons DEV_DIR                    (dev's own mark at every icon address)
#        python3 scripts/dev_build.py link [site|admin]                 (copy a private sign-in link)
#        python3 scripts/dev_build.py relink                            (replace dev's link, if it leaked)
#        python3 scripts/dev_build.py signout STORE                     (sign every device out)
#        python3 scripts/dev_build.py allow EMAIL                       (let someone sign in)
#        python3 scripts/dev_build.py deny EMAIL                        (stop someone signing in)

import glob
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
from typing import Any

# Every dev build lives under here; prepare refuses to clear anything else
DEV_ROOT = ".dev-build"
CORPUS_REPO = "https://github.com/neon1llc/neon1-corpus"
# The two sign-in keys (neon1-aws-core edge-dev/sign-in.tf reads them at the edge)
LINK_PARAM = "/neon1-site/dev/signin_key"
# Each private host's link key and sign-in address; admin-dev's key is checked by neon1-admin's gate
LINKS = {
    "site": (LINK_PARAM, "https://dev.neon1.tech/__signin?k="),
    "admin": ("/neon1-admin/dev/signin_key", "https://admin-dev.neon1.tech/__signin?k="),
}
SESSION_PARAM = "/neon1-site/dev/session_key"
# Who hears when the link or the sessions are reset
OWNER = "pradeep@neon1.tech"
# The 1NEON dev pool, its dev-access group, and the gate's own client there
DEV_POOL = "1neon-dev"
DEV_GROUP = "dev-access"
DEV_CLIENT = "neon1-dev-gate"


def name(branch) -> str:
    """A branch's preview name: lowercase letters, digits, and single dashes, at most 40 characters."""
    n = re.sub(r"-+", "-", re.sub(r"[^a-z0-9]", "-", branch.lower())).strip("-")
    return n[:40].rstrip("-")


def prepare(site_dir, dev_dir, corpus_tag) -> None:
    """Copy the site into dev_dir so content builds there; a corpus branch's checkout is fetched fresh."""
    target = os.path.realpath(dev_dir)
    if not target.startswith(os.path.realpath(DEV_ROOT) + os.sep):
        sys.exit(f"dev-build: {dev_dir} is outside {DEV_ROOT}/")
    shutil.rmtree(target, ignore_errors=True)
    shutil.copytree(site_dir, target)
    # A release tag never changes, so its checkout is reused; a branch moves, so it's fetched again,
    # and its drafts are shown too (a draft branch is how a post is read in place before it's adopted).
    # A CORPUS_DIR already holding the branch's tree (the dev workflow's pinned branch with a release merged
    # in) is used as it is, drafts shown, and not fetched over
    if corpus_tag and not re.fullmatch(r"v\d+\.\d+\.\d+", corpus_tag):
        if os.environ.get("CORPUS_DIR"):
            show_drafts(os.path.join(os.environ["CORPUS_DIR"], "tools", "export.mjs"))
            return
        checkout = os.path.realpath(os.path.join(".corpus", corpus_tag))
        if not checkout.startswith(os.path.realpath(".corpus") + os.sep):
            sys.exit(f"dev-build: bad corpus ref {corpus_tag}")
        shutil.rmtree(checkout, ignore_errors=True)
        os.makedirs(checkout)
        git = ["git", "-C", checkout]
        subprocess.run(["git", "init", "-q", checkout], check=True)
        subprocess.run([*git, "fetch", "-q", "--depth", "1", CORPUS_REPO, corpus_tag], check=True)
        subprocess.run([*git, "checkout", "-q", "FETCH_HEAD"], check=True)
        show_drafts(os.path.join(checkout, "tools", "export.mjs"))


def measurement(dev_dir) -> None:
    """Switch the privacy banner on in a build: its pages name the collector at /amplify/v1. Every dev build, and the
    production deploy when the VISIT_COUNTING variable is on. A production build has already merged the banner's script into
    a bundle (scripts/bundle.mjs), so its pages name that bundle instead. No page to tag stops the build: it would
    otherwise ship recording nothing."""
    scripts = ["amplify-consent.js"]
    for bundle in glob.glob(os.path.join(dev_dir, "b", "*.js")):
        with open(bundle, encoding="utf-8") as f:
            if "neon1-amplify" in f.read():
                scripts.append("/b/" + os.path.basename(bundle))
    tagged = 0
    tag = '<meta name="neon1-amplify" content="/amplify/v1" />'
    for root, _, files in os.walk(dev_dir):
        for file in files:
            if not file.endswith(".html"):
                continue
            path = os.path.join(root, file)
            with open(path, encoding="utf-8") as f:
                html = f.read()
            if not any(script in html for script in scripts):
                continue
            tagged += 1
            if tag not in html:
                with open(path, "w", encoding="utf-8") as f:
                    f.write(html.replace("</head>", f"  {tag}\n</head>", 1))
    if not tagged:
        sys.exit("dev-build: no page loads the privacy banner's script, so visits would not be recorded")
    print(f"dev-build: {tagged} pages name the visit collector")


def show_drafts(export) -> None:
    """Let this dev-only checkout's export include status: draft documents beside adopted ones."""
    with open(export, encoding="utf-8") as f:
        code = f.read()
    adopted = 'd.data.status === "adopted"'
    if adopted not in code:
        print("dev-build: the corpus export's status filter changed; drafts won't show")
        return
    with open(export, "w", encoding="utf-8") as f:
        f.write(code.replace(adopted, '["adopted", "draft"].includes(d.data.status)', 1))
    print("dev-build: corpus drafts included")


# Dev's mark (src/dev-icons/, from the brand set's neon1-dev-icon/favicon) and every address it is served at.
# A browser keeps an icon by its address, so pages link the favicon-dev names; the site's own names carry the
# same mark for a browser or bookmark that asks for them unprompted. Each name starts with "favicon" because
# those are the only icon addresses dev's gate serves without a sign-in, which is how a bookmark fetches one
DEV_ICONS = {
    "tab-48-light.png": ("favicon-dev-light.png", "favicon-tab-light.png", "favicon-48.png"),
    "tab-48-dark.png": ("favicon-dev-dark.png", "favicon-tab-dark.png"),
    "favicon.svg": ("favicon-dev.svg", "favicon.svg", "favicon-awake.svg", "favicon-matrix.svg"),
    "touch.png": ("favicon-dev-touch.png", "apple-touch-icon.png"),
    "icon-192.png": ("favicon-192.png",),
    "tab.ico": ("favicon.ico",),
}
DEV_LINKS = {
    'href="/favicon-tab-light.png"': 'href="/favicon-dev-light.png"',
    'href="/favicon-tab-dark.png"': 'href="/favicon-dev-dark.png"',
    'href="/favicon.svg"': 'href="/favicon-dev.svg"',
    'href="/apple-touch-icon.png"': 'href="/favicon-dev-touch.png"',
}


def icons(dev_dir) -> None:
    """Put dev's mark at every icon address in the build and point each page at it."""
    source = os.path.join(os.path.dirname(os.path.dirname(os.path.realpath(__file__))), "src", "dev-icons")
    for art, names in DEV_ICONS.items():
        for n in names:
            shutil.copyfile(os.path.join(source, art), os.path.join(dev_dir, n))
    pages = 0
    for folder, _, files in os.walk(dev_dir):
        for f in files:
            if not f.endswith(".html"):
                continue
            path = os.path.join(folder, f)
            with open(path, encoding="utf-8") as fh:
                was = fh.read()
            now = was
            for old, new in DEV_LINKS.items():
                now = now.replace(old, new)
            if now != was:
                with open(path, "w", encoding="utf-8") as fh:
                    fh.write(now)
            pages += 'href="/favicon-dev-' in now
    if not pages:
        sys.exit("dev-build: no page links an icon; the head's icon links changed")
    print(f"dev-build: dev's mark on {pages} pages")


def aws(*args) -> Any:
    """Run an AWS CLI command and return its JSON output, or None when it prints nothing."""
    out = subprocess.run(["aws", *args, "--output", "json"], check=True, text=True, stdout=subprocess.PIPE)
    return json.loads(out.stdout) if out.stdout.strip() else None


def put_secret(name, value) -> None:
    """Overwrite one SecureString; the value goes in through a temp file, never the command line."""
    import tempfile
    with tempfile.NamedTemporaryFile("w", delete=True) as f:
        os.chmod(f.name, 0o600)
        f.write(value)
        f.flush()
        aws("ssm", "put-parameter", "--name", name, "--type", "SecureString", "--overwrite",
            "--value", f"file://{f.name}")


def tell(subject, line) -> None:
    """Email Pradeep when the dev link or sessions are reset, so it never comes as a surprise. No key goes in it.
    A failed send only warns: the change itself has already happened."""
    import tempfile
    url = "https://dev.neon1.tech/"
    notice = {"severity": "info", "title": subject, "text": line, "url": url, "source": "dev-gate",
              "dedupeKey": f"dev-gate-{secrets.token_hex(4)}",
              "email": {"subject": subject, "text": line, "html": f"<p>{line}</p>", "to": [OWNER]}}
    with tempfile.TemporaryDirectory() as d:
        sent, out = os.path.join(d, "notice.json"), os.path.join(d, "out.json")
        with open(sent, "w") as f:
            json.dump(notice, f)
        done = subprocess.run(["aws", "--profile", "neon1", "--region", "us-east-1", "lambda", "invoke",
                               "--function-name", "neon1-notify-prod", "--payload", f"fileb://{sent}", out],
                              capture_output=True, text=True)
        result = {}
        if done.returncode == 0:
            with open(out) as f:
                result = json.load(f) or {}
    if (result.get("delivered") or {}).get("email") in (None, "error"):
        print(f"dev: could not email {OWNER}; tell him: {subject}. {line}")


def link(site) -> None:
    """Copy a host's private sign-in link to the clipboard. It reads the key and changes nothing."""
    if site not in LINKS:
        sys.exit("dev-link: SITE is site or admin")
    name, address = LINKS[site]
    key = aws("ssm", "get-parameter", "--name", name, "--with-decryption")["Parameter"]["Value"]
    subprocess.run(["pbcopy"], input=address + key, text=True, check=True)
    print("The private sign-in link is on the clipboard. Save it as a bookmark or in your password manager.")


def relink() -> None:
    """Replace dev's link key, only for a leaked link: every saved copy stops working within a minute."""
    put_secret(LINK_PARAM, secrets.token_urlsafe(32))
    link("site")
    print("The old link no longer works. Signed-in devices stay in.")
    tell("Your dev sign-in link was replaced", "The saved dev.neon1.tech sign-in link no longer works. Run make dev-link for the new one and save it over the old.")


def signout(store) -> None:
    """A new cookie key, in SSM for the sign-in function and in the store for the gate: every device
    is signed out at once (the store within seconds, the sign-in function within a minute)."""
    key = secrets.token_hex(32)
    put_secret(SESSION_PARAM, key)
    arn = aws("cloudfront", "describe-key-value-store", "--name", store)["KeyValueStore"]["ARN"]
    etag = aws("cloudfront-keyvaluestore", "describe-key-value-store", "--kvs-arn", arn)["ETag"]
    aws("cloudfront-keyvaluestore", "put-key", "--kvs-arn", arn, "--if-match", etag, "--key", "session", "--value", key)
    print("Every device is signed out of dev.neon1.tech; sign in again with the private link (make dev-link)")
    tell("Every device was signed out of dev", "Sign in again with your saved dev.neon1.tech link. The link itself did not change.")


def pool() -> tuple[str, str]:
    """The dev pool's id and the gate client's id."""
    pools = aws("cognito-idp", "list-user-pools", "--max-results", "60")["UserPools"]
    pid = next(p["Id"] for p in pools if p["Name"] == DEV_POOL)
    clients = aws("cognito-idp", "list-user-pool-clients", "--user-pool-id", pid, "--max-results", "60")["UserPoolClients"]
    return pid, next(c["ClientId"] for c in clients if c["ClientName"] == DEV_CLIENT)


def check_email(email) -> None:
    """A plain address only: it goes into a Cognito filter expression."""
    if not re.fullmatch(r"[^@\s\"'\\]+@[^@\s\"'\\]+\.[^@\s\"'\\]+", email):
        sys.exit(f"dev: {email!r} is not an email address")


def allow(email) -> None:
    """Let someone sign in to dev: a dev account if they have none (no invite email), then the group."""
    check_email(email)
    pid, _ = pool()
    found = aws("cognito-idp", "list-users", "--user-pool-id", pid, "--filter", f'email = "{email}"')["Users"]
    if found:
        user = found[0]["Username"]
    else:
        user = aws("cognito-idp", "admin-create-user", "--user-pool-id", pid, "--username", email,
                   "--message-action", "SUPPRESS", "--user-attributes", f"Name=email,Value={email}",
                   "Name=email_verified,Value=true")["User"]["Username"]
        print(f"created a dev account for {email}")
    aws("cognito-idp", "admin-add-user-to-group", "--user-pool-id", pid, "--username", user, "--group-name", DEV_GROUP)
    print(f"{email} may sign in to dev.neon1.tech (an email code works; a passkey is quicker).")
    print("Sign in with the private link (make dev-link), then add a passkey in 1NEON dev.")


def deny(email) -> None:
    """Take someone out of dev-access; their account stays, and make dev-signout ends live sessions."""
    check_email(email)
    pid, _ = pool()
    found = aws("cognito-idp", "list-users", "--user-pool-id", pid, "--filter", f'email = "{email}"')["Users"]
    if not found:
        sys.exit(f"dev-deny: no dev account for {email}")
    aws("cognito-idp", "admin-remove-user-from-group", "--user-pool-id", pid, "--username", found[0]["Username"],
        "--group-name", DEV_GROUP)
    print(f"{email} can no longer sign in to dev.neon1.tech; run make dev-signout to end their sessions now.")


def main() -> None:
    """Run the subcommand named on the command line."""
    a = sys.argv[1:]
    if a[:1] == ["name"] and len(a) == 2:
        print(name(a[1]))
    elif a[:1] == ["measurement"] and len(a) == 2:
        measurement(a[1])
    elif a[:1] == ["prepare"] and len(a) in (3, 4):
        prepare(a[1], a[2], a[3] if len(a) == 4 else "")
    elif a[:1] == ["icons"] and len(a) == 2:
        icons(a[1])
    elif a[:1] == ["link"] and len(a) in (1, 2):
        link(a[1] if len(a) == 2 else "site")
    elif a == ["relink"]:
        relink()
    elif a[:1] == ["signout"] and len(a) == 2:
        signout(a[1])
    elif a[:1] == ["allow"] and len(a) == 2:
        allow(a[1])
    elif a[:1] == ["deny"] and len(a) == 2:
        deny(a[1])
    else:
        sys.exit("usage: dev_build.py name BRANCH | prepare SITE_DIR DEV_DIR [CORPUS_TAG] | icons DEV_DIR | link [site|admin] | relink | signout STORE | allow EMAIL | deny EMAIL")


if __name__ == "__main__":
    main()
