#!/usr/bin/env python3

# scripts/test_unreleased.py - What the watch may publish by itself: a new corpus release, on the site as released, and nothing else.
# Usage: python3 scripts/test_unreleased.py (part of make logic). Kept as it is today when an earlier release is put back
# (.github/workflows/release-control.yml), so it tests plan.py alone.

import contextlib
import io
import os
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import plan as planner  # noqa: E402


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


class Watch(unittest.TestCase):
    """A tag in another repository waits for the next site deploy. Only the corpus, whose release has its own approval, goes out alone."""

    def run_plan(self, event, corpus, pin="neon1-corpus@v1.0.0,refmark@v1.0.0"):
        live = {"corpus.json": {"tag": "v1.0.0", "commit": "a"}, "releases.json": {"pin": pin} if pin else {}, "/version.json": {"version": "1.0.0"}}
        with (mock.patch.object(planner, "live_json", lambda name: (live[name], False)), mock.patch.object(planner, "newest_tag", lambda repo: "v9.0.0" if repo == "refmark" else ""),
              mock.patch.object(planner, "corpus_release", lambda: (corpus, "b")), mock.patch.object(planner, "unreleased", lambda live: ""),
              mock.patch.dict(os.environ, {"EVENT": event, "CORPUS_REF": ""}), contextlib.redirect_stdout(io.StringIO()) as out, contextlib.redirect_stderr(io.StringIO())):
            planner.main()
        return dict(line.split("=", 1) for line in out.getvalue().splitlines())

    def test_another_repositorys_tag_starts_nothing(self):
        self.assertEqual(self.run_plan("schedule", "v1.0.0")["go"], "false")

    def test_a_new_corpus_release_goes_alone(self):
        said = self.run_plan("schedule", "v1.1.0")
        self.assertEqual((said["go"], said["corpus_tag"]), ("true", "v1.1.0"))
        self.assertIn("refmark@v1.0.0", said["releases_pin"])

    def test_unread_live_releases_publish_nothing(self):
        for corpus in ("v1.0.0", "v1.1.0"):
            self.assertEqual(self.run_plan("schedule", corpus, pin="")["go"], "false")

    def test_a_site_deploy_takes_them_all(self):
        self.assertIn("refmark@v9.0.0", self.run_plan("workflow_dispatch", "v1.0.0")["releases_pin"])


if __name__ == "__main__":
    unittest.main()
