// scripts/beside.test.mjs - A supporting box goes beside the passage it follows, and stays put when it has none or would stand taller
import { test } from "node:test"
import assert from "node:assert/strict"
import { beside, blocks } from "./beside.mjs"

const long = `<p>${"word ".repeat(120)}</p>`
const tip = '<aside class="callout tip"><p class="callout-title">Tip</p><p>Short and useful.</p></aside>'

test("the body splits into its top-level pieces and joins back unchanged", () => {
  const body = `<h2 id="a">A</h2>\n${long}\n<ul><li>one <b>two</b><br></li></ul>\n${tip}`
  assert.equal(blocks(body).join(""), body)
  assert.equal(blocks(body).filter((b) => b.trim()).length, 4)
})

test("a box after a passage stands beside it, the passage first", () => {
  const out = beside(`<h2 id="a">A</h2>\n${long}\n<ul><li>one</li></ul>\n${tip}\n<p>After.</p>`)
  assert.match(out, /<h2 id="a">A<\/h2>\n<div class="kc-beside"><div class="kc-beside-main"><p>.*<\/ul><\/div>\n<aside class="callout tip">.*<\/aside><\/div>\n<p>After\.<\/p>$/s)
})

test("a box that opens its section, or outweighs its passage, stays where it is", () => {
  const opens = `<h2 id="a">A</h2>\n${tip}\n${long}`
  assert.equal(beside(opens), opens)
  const heavy = `<p>Short.</p>\n<blockquote><p>${"word ".repeat(120)}</p></blockquote>`
  assert.equal(beside(heavy), heavy)
})

test("a bulleted list of four or more short items is marked for two columns; steps, long items, and nested lists are not", async () => {
  const { columns } = await import("./beside.mjs")
  const short = "<ul><li>One</li><li>Two</li><li>Three</li><li>Four</li></ul>"
  assert.equal(columns(short), short.replace("<ul>", '<ul class="kc-cols">'))
  for (const same of [short.replaceAll("ul>", "ol>"), short.replace("<li>Four</li>", ""), short.replace("One", "word ".repeat(12)), short.replace("One", "One<ul><li>in</li></ul>")]) assert.equal(columns(same), same)
})
