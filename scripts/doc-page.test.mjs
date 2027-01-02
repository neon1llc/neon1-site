// scripts/doc-page.test.mjs - Checks pure date and formatting helpers for printed document pages.
import { test } from "node:test"
import assert from "node:assert/strict"
import { editionLine, monthYear, parts, sweep } from "./doc-page.mjs"

test("monthYear formats valid edition dates and leaves missing dates empty", () => {
  assert.equal(monthYear("2026-11-05"), "November 2026")
  assert.equal(monthYear("2027-01-01"), "January 2027")
  assert.equal(monthYear(undefined), "")
  assert.equal(monthYear(""), "")
})

test("editionLine joins an edition and date while allowing either to be absent", () => {
  assert.equal(editionLine({ data: { edition: "1.2", updated: "2026-11-05" } }), "Edition 1.2 · November 2026")
  assert.equal(editionLine({ data: { edition: "", updated: "2026-11-05" } }), "November 2026")
  assert.equal(editionLine({ data: { edition: "1.2", updated: "" } }), "Edition 1.2")
})

test("parts formats two through six headings and keeps their escaped text as it is", () => {
  assert.equal(parts("<h2>One</h2>"), "")
  assert.equal(parts("<h2>One</h2><h2><em>Two &amp; three</em></h2>"), '<ol class="parts" aria-label="Parts"><li>One</li><li>Two &amp; three</li></ol>')
  assert.equal(parts(Array.from({ length: 7 }, (_, i) => `<h2>Part ${i + 1}</h2>`).join("")), "")
})

test("sweep scales its curves from the requested radius and height", () => {
  assert.equal(sweep(2, 5, 30), '<svg class="sweep" viewBox="0 0 12 30" aria-hidden="true" focusable="false"><path d="M1 6a5 5 0 0 1 5 5V30M1 1a10 10 0 0 1 10 10V30" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round"/></svg>')
})
