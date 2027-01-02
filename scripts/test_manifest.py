#!/usr/bin/env python3

# scripts/test_manifest.py - Checks the manifest command's argument handling.
# Usage: python3 scripts/test_manifest.py

import os
import subprocess
import sys
import tempfile
import unittest

SCRIPT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "manifest.py")


class ManifestCliTests(unittest.TestCase):
    def run_cli(self, *args):
        return subprocess.run([sys.executable, SCRIPT, *args], capture_output=True, text=True)

    def test_rejects_wrong_arguments(self):
        result = self.run_cli("unknown", "site", "manifest.json")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("usage:", result.stderr)

    def test_rejects_missing_site_directory(self):
        with tempfile.TemporaryDirectory() as parent:
            missing = os.path.join(parent, "missing")
            manifest = os.path.join(parent, "manifest.json")
            with open(manifest, "w", encoding="utf-8") as f:
                f.write("{}")
            result = self.run_cli("check", missing, manifest)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("not a site directory", result.stderr)

    def test_rejects_missing_manifest_file(self):
        with tempfile.TemporaryDirectory() as root:
            result = self.run_cli("check", root, os.path.join(root, "missing.json"))
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("not a file", result.stderr)


if __name__ == "__main__":
    unittest.main()
