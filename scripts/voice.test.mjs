// scripts/voice.test.mjs - The voice check catches the owner's name and first person, and passes the reader's own words
import { test } from "node:test"
import assert from "node:assert/strict"
import { findings } from "./voice.mjs"

test("neon1's pages can't name the owner or say I", () => {
  for (const bad of ["<p>I build it.</p>", "<h2>Why I started neon1</h2>", '<meta name="description" content="Work with me." />', "<p>Ask Pradeep.</p>",
    '<a href="https://www.linkedin.com/in/someone/">profile</a>', '<script type="application/ld+json">{"name": "Pradeep Tathineni"}</script>'])
    assert.equal(findings(bad, "index.html").length, 1, bad)
})

test("the reader's own words and About pass", () => {
  for (const good of ["<h2>Can I start without a call?</h2>", "<p>Choose <strong>This wasn't me</strong>.</p>", "<label>Remember me</label>", '<a href="/1NEON/me">profile</a>',
    "<p>I confirm that I am authorized to sign.</p>", "<p>neon1 builds it.</p>"])
    assert.deepEqual(findings(good, "index.html"), [], good)
  assert.deepEqual(findings("<p>I'm Pradeep Tathineni.</p>", "knowledge/company/about/index.html"), [])
  assert.deepEqual(findings("<blockquote><p>Please help me book.</p></blockquote>", "blog/a-post/index.html"), [])
  assert.equal(findings("<blockquote><p>Please help me book.</p></blockquote>", "index.html").length, 1)
  assert.deepEqual(findings("<h3>I lost my phone.</h3>", "knowledge/faq/1neon-help/index.html"), [])
})

test("an opinion post says I only under its author's byline", () => {
  const by = '<dd><a href="/knowledge/company/about/" rel="author">Pradeep Tathineni</a></dd><p>I think so.</p>'
  assert.deepEqual(findings(by, "blog/an-opinion/index.html"), [])
  assert.equal(findings("<p>I think so.</p>", "blog/a-post/index.html").length, 1)
  assert.deepEqual(findings(by, "knowledge/guides/backups-you-can-trust/index.html"), [])
  assert.equal(findings("<p>I think so.</p>", "knowledge/guides/backups-you-can-trust/index.html").length, 1)
  assert.ok(findings(by, "index.html").length)
  const item = (creator) => `<item>${creator}<content:encoded><![CDATA[<p>I think so.</p>]]></content:encoded></item>`
  assert.deepEqual(findings(item("<dc:creator>Pradeep Tathineni</dc:creator>"), "blog/feed.xml"), [])
  assert.equal(findings(item("") + item("<dc:creator>Pradeep Tathineni</dc:creator>"), "blog/feed.xml").length, 1)
})
