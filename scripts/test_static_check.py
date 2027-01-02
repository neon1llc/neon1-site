#!/usr/bin/env python3

# scripts/test_static_check.py - Checks the static check command's argument handling.
# Usage: python3 scripts/test_static_check.py

import os
import subprocess
import sys
import tempfile
import unittest

SCRIPT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static_check.py")


class StaticCheckCliTests(unittest.TestCase):
    def run_cli(self, *args):
        return subprocess.run([sys.executable, SCRIPT, *args], capture_output=True, text=True)

    def test_rejects_missing_argument(self):
        result = self.run_cli()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("usage:", result.stderr)

    def test_rejects_missing_site_directory(self):
        with tempfile.TemporaryDirectory() as parent:
            missing = os.path.join(parent, "missing")
            result = self.run_cli(missing)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("not a site directory", result.stderr)


if __name__ == "__main__":
    unittest.main()
