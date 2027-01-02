// scripts/cycles.test.mjs - Ring geometry and arrow paths used by the cycles figure.

import test from "node:test"
import assert from "node:assert/strict"
import { off, leave, inner } from "../src/app/public/js/cycles-ring.js"
import { whole, part, ease, arrow } from "../src/app/public/js/cycles-draw.js"

const svg = () => {
  const el = { attrs: {}, children: [], dataset: {}, setAttribute(k, v) { this.attrs[k] = v }, append(...nodes) { this.children.push(...nodes) } }
  return el
}

test("ring clearance is zero inside a word's ink and Euclidean outside it", () => {
  const ink = { w: 10, t: -5, b: 5 }
  assert.equal(off(0, 0, ink), 0)
  assert.equal(off(13, 9, ink), 5)
})

test("a ring arrow needs no clearance when already clear and finds clearance in either direction", () => {
  const ink = { w: 5, t: -5, b: 5 }
  assert.equal(leave(ink, 0, 20, 40, 1, 1, 4), 0)
  const forward = leave(ink, 0, 20, 20, 1, 1, 8)
  const backward = leave(ink, 0, 20, 20, -1, 1, 8)
  assert.ok(forward > 0 && forward <= 1)
  assert.ok(backward > 0 && backward <= 1)
})

test("an inner return arc is omitted for adjacent phases and returned when the route has room", () => {
  const c = { steps: [{ word: "a" }, { word: "b" }, { word: "c" }, { word: "d" }], mid: { offsetWidth: 10, offsetHeight: 10 } }
  const inks = c.steps.map(() => ({ w: 1, t: -1, b: 1 }))
  const gaps = c.steps.map(() => ({ out: 1 }))
  assert.equal(inner(c, 0, { to: "d", who: "person" }, 30, inks, gaps, 2), null)
  const route = inner(c, 0, { to: "b", who: "person" }, 30, inks, gaps, 2)
  assert.equal(route.i, 0)
  assert.equal(route.t, 1)
  assert.equal(route.line.length, 81)
})

test("line lengths, animation bounds, and arrow heads follow their branch rules", () => {
  assert.equal(whole(20, "both"), 21)
  assert.equal(whole(20, "ai"), 20)
  assert.equal(whole(20, "person"), 21.1)
  assert.equal(part(-1, 0, 1), 0)
  assert.equal(part(2, 0, 1), 1)
  assert.equal(ease(0.25), 0.0625)
  assert.equal(ease(0.75), 0.9375)
  globalThis.document = { createElementNS: () => svg() }
  const result = arrow("person", 30, 0, 1, true)
  assert.equal(result.dataset.who, "person")
  assert.equal(result.children.length, 3)
})
