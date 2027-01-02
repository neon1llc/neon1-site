// scripts/blog-date.test.mjs - Checks RSS dates use New York's seasonal UTC offset.

import test from "node:test"
import assert from "node:assert/strict"
import { rfc822 } from "./blog-date.mjs"

test("RSS date uses daylight saving time in summer", () => {
  assert.equal(rfc822("2026-07-15"), "Wed, 15 Jul 2026 12:00:00 -0400")
})

test("RSS date uses standard time in winter", () => {
  assert.equal(rfc822("2026-01-15"), "Thu, 15 Jan 2026 12:00:00 -0500")
})
