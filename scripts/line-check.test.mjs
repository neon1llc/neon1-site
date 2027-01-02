// scripts/line-check.test.mjs - Checks filtering, thresholds, and grouping for measured line marks.

import test from "node:test"
import assert from "node:assert/strict"
import { misses } from "./line-check.mjs"

const row = (path, what, off, more = {}) => ({ path, what, off, ...more })

test("ignores explained rows and misses at or below the ordinary boundary", () => {
  assert.deepEqual(misses([
    row("p", "dot", 0.75),
    row("p", "explained", 1, { why: "rounding" }),
    row("p", "miss", 0.751),
  ]), [row("p", "miss", 0.751)])
})

test("uses the stricter arrow threshold and honors the supplied limit", () => {
  assert.deepEqual(misses([
    row("p", "arrow", 0.51, { arrow: true, size: 12 }),
    row("p", "large arrow", 0.8, { arrow: true, size: 40 }),
    row("p", "ordinary", 0.6),
  ]), [row("p", "arrow", 0.51, { arrow: true, size: 12 }), row("p", "large arrow", 0.8, { arrow: true, size: 40 })])
  assert.deepEqual(misses([row("p", "ordinary", 1.1)], 1), [row("p", "ordinary", 1.1)])
})

test("returns only the largest miss for each mark kind and path", () => {
  const strongest = row("p", "dot", -1.2)
  assert.deepEqual(misses([row("p", "dot", 0.9), strongest, row("q", "dot", 1)]), [strongest, row("q", "dot", 1)])
})
