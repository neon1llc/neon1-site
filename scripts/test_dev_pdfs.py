#!/usr/bin/env python3

# scripts/test_dev_pdfs.py - Checks which download failures dev_pdfs treats as missing PDFs.
# Usage: python3 scripts/test_dev_pdfs.py

import os
import sys
import tempfile
import unittest
import urllib.error
from unittest.mock import patch

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dev_pdfs


class FetchTests(unittest.TestCase):
    def test_404_is_reported_as_not_live(self):
        error = urllib.error.HTTPError("https://neon1.tech/knowledge/test.pdf", 404, "missing", {}, None)
        with tempfile.TemporaryDirectory() as root, patch.object(dev_pdfs.urllib.request, "urlopen", side_effect=error):
            self.assertEqual(dev_pdfs.fetch(root, "/knowledge/test.pdf"), "/knowledge/test.pdf")

    def test_server_error_stops_with_clear_message(self):
        error = urllib.error.HTTPError("https://neon1.tech/knowledge/test.pdf", 503, "unavailable", {}, None)
        with tempfile.TemporaryDirectory() as root, patch.object(dev_pdfs.urllib.request, "urlopen", side_effect=error):
            with self.assertRaisesRegex(RuntimeError, r"dev-pdfs: failed to fetch .*503"):
                dev_pdfs.fetch(root, "/knowledge/test.pdf")


if __name__ == "__main__":
    unittest.main()
