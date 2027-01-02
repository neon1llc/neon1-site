// scripts/widths-check.test.mjs - Checks the shared breakpoint parser and its width calculations.
import { test } from "node:test"
import assert from "node:assert/strict"
import { WIDTHS, offList } from "./widths-check.mjs"

test("the shared width list stays ordered from phone to wide desktop", () => {
  assert.deepEqual(WIDTHS, [360, 400, 520, 640, 760, 900, 1023, 1200, 1440])
  assert.deepEqual([...WIDTHS].sort((a, b) => a - b), WIDTHS)
})

test("offList accepts shared pixel and rem breakpoints on either media side", () => {
  assert.deepEqual(offList("@media (max-width: 640px) and (min-width: 40.0625rem)"), [])
  assert.deepEqual(offList("@media (max-width: 639px)"), ["max-width: 639px"])
  assert.deepEqual(offList("@media (min-width: 640px)"), ["min-width: 640px"])
})

test("offList accepts equivalent range syntax and skips marked lines", () => {
  assert.deepEqual(offList("@media (width <= 640px) or (641px <= width)"), [])
  assert.deepEqual(offList("@media (width < 640px)"), ["width < 640px"])
  assert.deepEqual(offList("@media (width < 500px) /* widths-ok: legacy */"), [])
  assert.deepEqual(offList(".card { width: 640px }"), [])
})
