#!/usr/bin/env python3

# scripts/test_release_plan.py - What a run publishes, and that a rollback holds. Usage: python3 scripts/test_release_plan.py (part of make logic)

import contextlib
import datetime
import io
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import deploy  # noqa: E402
import plan as planner  # noqa: E402
from plan import corpus_release, plan  # noqa: E402

REPOS = ["neon1-corpus", "refmark"]
LIVE = "neon1-corpus@v1.0.0,refmark@v0.1.0"


class Store:
    """The key value store as the AWS CLI shows it: enough for deploy.py's reads and its one write."""

    def __init__(self, **keys):
        self.keys, self.etag = keys, 1

    def __call__(self, *args, capture=True):
        flag = lambda name: args[args.index(name) + 1]  # noqa: E731
        if args[1] == "describe-key-value-store":
            return {"KeyValueStore": {"ARN": "arn"}} if args[0] == "cloudfront" else {"ETag": str(self.etag)}
        if args[1] == "list-keys":
            return {"Items": [{"Key": k, "Value": v} for k, v in self.keys.items()]}
        if args[1] == "list-objects-v2":
            return ["releases/new/", "releases/old/"] if flag("--prefix") == "releases/" else []
        if args[1] == "update-keys":
            assert flag("--if-match") == str(self.etag)
            self.etag += 1
            for d in json.loads(flag("--deletes")) if "--deletes" in args else []:
                del self.keys[d["Key"]]
            for p in json.loads(flag("--puts")) if "--puts" in args else []:
                self.keys[p["Key"]] = p["Value"]
        return None


class Plan(unittest.TestCase):
    def go(self, event, newest, corpus="v1.0.0", pin=LIVE, standby=False):
        with contextlib.redirect_stderr(io.StringIO()) as err:
            return (*plan(event, REPOS, newest, corpus, pin, standby), err.getvalue())

    def test_watch_waits_until_something_is_newer(self):
        same = {"neon1-corpus": "v1.0.0", "refmark": "v0.1.0"}
        self.assertFalse(self.go("schedule", same)[2])
        self.assertTrue(self.go("schedule", {**same, "refmark": "v0.2.0"})[2])
        self.assertTrue(self.go("push", same)[2])
        self.assertFalse(self.go("schedule", same, "", "", standby=True)[2])

    def test_unreadable_repository_keeps_the_live_tag(self):
        corpus, pin, go, err = self.go("push", {"neon1-corpus": "v1.1.0", "refmark": ""})
        self.assertEqual((corpus, pin, go), ("v1.1.0", "neon1-corpus@v1.1.0,refmark@v0.1.0", True))
        self.assertIn("refmark", err)
        # and alone it is nothing to publish
        self.assertFalse(self.go("schedule", {"neon1-corpus": "v1.0.0", "refmark": ""})[2])

    def test_repository_never_shown_is_left_out(self):
        self.assertEqual(self.go("push", {"neon1-corpus": "v1.0.0"}, pin="neon1-corpus@v1.0.0")[1], "neon1-corpus@v1.0.0")

    def test_no_corpus_anywhere_stops(self):
        with self.assertRaises(SystemExit):
            self.go("push", {}, "", "")

    def test_a_corpus_branch_can_stand_in_for_the_release(self):
        self.assertEqual(plan("workflow_dispatch", REPOS, {r: "v1.0.0" for r in REPOS}, "v1.0.0", LIVE, False, "release/v2.0.0")[0], "release/v2.0.0")

    def test_repository_lists_agree(self):
        with open(os.path.join(HERE, "releases-lib.mjs"), encoding="utf-8") as f:
            shown = re.findall(r'^  \["([\w-]+)", "', f.read(), re.M)
        with open(os.path.join(HERE, "release-repos.txt"), encoding="utf-8") as f:
            self.assertEqual(shown, ["neon1-site", *f.read().split()])


class Unreleased(unittest.TestCase):
    """New words go out only with the site as released: never along with work on main that has no approved deploy."""

    def setUp(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.root = root.name
        self.git("init", "-qb", "main")
        self.write("CHANGELOG.md", "# Changelog\n\n## v1.0.0\n\n- First.\n")
        self.write("scripts/plan.py", "")
        self.commit()
        self.git("tag", "v1.0.0")
        here = mock.patch.object(planner, "HERE", os.path.join(self.root, "scripts"))
        here.start()
        self.addCleanup(here.stop)

    def git(self, *args):
        subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@example.com", *args], cwd=self.root, check=True, capture_output=True)

    def write(self, name, text):
        os.makedirs(os.path.dirname(os.path.join(self.root, name)), exist_ok=True)
        with open(os.path.join(self.root, name), "w", encoding="utf-8") as f:
            f.write(text)

    def commit(self):
        self.git("add", "-A")
        self.git("commit", "-qm", "x")

    def test_the_released_site_carries_new_words(self):
        self.assertEqual(planner.unreleased("v1.0.0"), "")
        self.write(".github/workflows/deploy.yml", "x")
        self.write("README.md", "x")
        self.commit()
        self.assertEqual(planner.unreleased("v1.0.0"), "")

    def test_waiting_work_holds_them(self):
        self.write("src/app/public/index.html", "x")
        self.commit()
        self.assertIn("index.html", planner.unreleased("v1.0.0"))

    def test_another_or_unknown_live_version_holds_them(self):
        for live in ("v0.9.0", ""):
            self.assertTrue(planner.unreleased(live))
        self.write("CHANGELOG.md", "# Changelog\n\n## v1.1.0\n\n- Next.\n")
        self.assertTrue(planner.unreleased("v1.1.0"))


class CorpusRelease(unittest.TestCase):
    """The corpus comes from a published release on its main branch, pinned to that commit."""

    def release(self, tag, **flags):
        return {"tag_name": tag, "draft": False, "prerelease": False, **flags}

    def pick(self, releases, status="ahead"):
        read = lambda path: releases if path.startswith("releases") else {"status": status}
        return corpus_release(read, lambda tag: "c-" + tag)

    def test_highest_published_release_wins(self):
        releases = [self.release("v0.9.0"), self.release("v0.10.0"), self.release("v1.0.0", draft=True), self.release("v0.11.0", prerelease=True)]
        self.assertEqual(self.pick(releases), ("v0.10.0", "c-v0.10.0"))

    def test_a_commit_off_main_is_not_built(self):
        self.assertEqual(self.pick([self.release("v0.10.0")], status="diverged"), ("", ""))

    def test_no_release_record_picks_nothing(self):
        self.assertEqual(corpus_release(lambda path: None, lambda tag: "c"), ("", ""))


class Hold(unittest.TestCase):
    def setUp(self):
        self.store = Store(release="new", history="new,old")
        for p in (mock.patch.object(deploy, "aws", self.store), mock.patch.object(deploy, "release_id", lambda root: "new"),
                  mock.patch.object(deploy, "put_typed", lambda *a: None), mock.patch.object(deploy.time, "time", lambda: 1000),
                  contextlib.redirect_stdout(io.StringIO())):
            p.__enter__()
            self.addCleanup(p.__exit__, None, None, None)

    def deploy(self, event, started):
        with mock.patch.dict(os.environ, {"EVENT": event, "RUN_STARTED": started}):
            deploy.deploy("site", "bucket", "store")

    def test_rollback_holds_against_the_watch_and_earlier_runs(self):
        deploy.rollback("bucket", "store", hold=True)
        self.assertEqual((self.store.keys["release"], self.store.keys["hold"]), ("old", "old 1000"))
        for event, started in (("schedule", "2000"), ("push", "900")):
            with self.assertRaises(SystemExit):
                self.deploy(event, started)
        self.assertEqual(self.store.keys["release"], "old")

    def test_a_later_deploy_goes_live_and_clears_it(self):
        deploy.rollback("bucket", "store", hold=True)
        self.deploy("push", "1100")
        self.assertEqual(self.store.keys, {"release": "new", "history": "new,old"})

    def test_deploying_the_held_release_itself_clears_it(self):
        self.store.keys["hold"] = "new 1000"
        self.deploy("workflow_dispatch", "1100")
        self.assertNotIn("hold", self.store.keys)

    def test_resume_clears_and_keeps_the_release(self):
        deploy.rollback("bucket", "store", hold=True)
        deploy.resume("store")
        self.assertEqual(self.store.keys, {"release": "old", "history": "new,old"})

    def test_dev_rollback_holds_nothing(self):
        deploy.rollback("bucket", "store")
        self.assertNotIn("hold", self.store.keys)


class Styles(unittest.TestCase):
    """A bucket as files in memory, with the few AWS calls carry_styles makes."""

    def setUp(self):
        self.now, self.bucket = datetime.datetime(2026, 12, 1, tzinfo=datetime.timezone.utc), {}
        clock = mock.Mock(wraps=datetime)
        clock.datetime = mock.Mock(wraps=datetime.datetime)
        clock.datetime.now = lambda tz=None: self.now
        for p in (mock.patch.object(deploy, "aws", self.aws), mock.patch.object(deploy, "datetime", clock), contextlib.redirect_stdout(io.StringIO())):
            p.__enter__()
            self.addCleanup(p.__exit__, None, None, None)

    def aws(self, *args, capture=True):
        flag = lambda name: args[args.index(name) + 1]  # noqa: E731
        key = lambda url: url.split("/", 3)[3].rstrip("/")  # noqa: E731
        if args[1] == "list-objects-v2":
            return [[k, t.isoformat()] for k, (t, _) in self.bucket.items() if k.startswith(flag("--prefix"))]
        if args[1] == "put-object":
            self.bucket[flag("--key")] = (self.now, "")
        elif args[1] == "rm":
            self.bucket.pop(key(args[2]))
        else:
            local = not args[2].startswith("s3://")
            # Each made-up file holds its own name
            files = {f: f for f in os.listdir(args[2])} if local else {
                k[len(key(args[2])) + 1:]: body for k, (_, body) in self.bucket.items() if k.startswith(key(args[2]) + "/")}
            for f, body in files.items():
                to = f"{key(args[3])}/{f}"
                if f.endswith(".css") and not (args[1] == "sync" and to in self.bucket):
                    self.bucket[to] = (self.now, body)
        return None

    def release(self, rid, live, *names, day=0):
        """Deploy a build whose joined files are names, some days later; return the stylesheets it answers for."""
        self.now += datetime.timedelta(days=day)
        with tempfile.TemporaryDirectory() as root:
            os.mkdir(os.path.join(root, "b"))
            for name in names:
                with open(os.path.join(root, "b", name), "w") as f:
                    f.write(name)
                self.bucket[f"releases/{rid}/b/{name}"] = (self.now, name)
            deploy.carry_styles(root, "bucket", rid, live, 35)
        return {k.rsplit("/", 1)[1] for k in self.bucket if k.startswith(f"releases/{rid}/b/") and k.endswith(".css")}

    def test_the_first_run_keeps_the_live_release(self):
        self.bucket = {"releases/one/b/one.css": (self.now, "one.css"), "releases/one/b/one.js": (self.now, "one.js")}
        self.assertEqual(self.release("two", "one", "two.css", "two.js"), {"one.css", "two.css"})
        self.assertNotIn("releases/two/b/one.js", self.bucket)

    def test_a_stylesheet_stays_35_days_after_its_last_use(self):
        self.release("one", "", "one.css")
        self.assertIn("one.css", self.release("two", "one", "two.css", day=60))
        self.assertIn("one.css", self.release("three", "two", "three.css", day=35))
        self.assertEqual(self.release("four", "three", "four.css", day=1), {"two.css", "three.css", "four.css"})
        self.assertFalse([k for k in self.bucket if k.startswith("kept-styles/") and k.endswith("/one.css")])

    def test_one_used_again_starts_over(self):
        self.release("one", "", "one.css")
        self.release("two", "one", "two.css", day=1)
        self.release("three", "two", "one.css", day=30)
        self.assertIn("one.css", self.release("four", "three", "four.css", day=30))
        self.assertIn("one.css", self.release("five", "four", "five.css", day=30))

    def test_a_failure_only_warns(self):
        with mock.patch.object(deploy, "aws", side_effect=subprocess.CalledProcessError(1, "aws")):
            with contextlib.redirect_stdout(io.StringIO()) as out:
                deploy.try_carry("site", "bucket", "two", "one", 35)
        self.assertIn("::warning::", out.getvalue())


if __name__ == "__main__":
    unittest.main(argv=[sys.argv[0], "-q"])
