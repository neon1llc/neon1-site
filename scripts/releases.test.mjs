// scripts/releases.test.mjs - Behavior tests for the releases page: which changelog entries count, their dates,
// their order across products, and the small Markdown they're written in. Run: node --test scripts/
import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { parseChangelog, parseTags, compareVersions, entryHtml, gather, releasesBody, olderBody, NOTES_BYTES } from "./releases-lib.mjs"

// Unreleased work and the intro never show; pre-releases under "Before v0.1.0" do, without their commit notes
test("only released entries are read", () => {
  const e = parseChangelog(`# Changelog\n\nIntro.\n\n## Unreleased\n\n- Not yet.\n\n## v0.2.0 - 2026-11-15\n\n### Added\n- Two.\n\n## v0.1.0\n\n- One.\n\n## Before v0.1.0\n\nWords.\n\n### v0.1.0-alpha.1 - 2026-11-01\n<!-- commit: abc1234 -->\n- Early.\n`)
  assert.deepEqual(e.map((x) => [x.version, x.date]), [["v0.2.0", "2026-11-15"], ["v0.1.0", ""], ["v0.1.0-alpha.1", "2026-11-01"]])
  assert.equal(e[2].md, "- Early.")
  assert.ok(!e.some((x) => x.md.includes("Not yet")))
})

test("versions sort newest first, a pre-release below its release", () => {
  assert.deepEqual(["v0.1.0-alpha.2", "v0.10.0", "v0.1.0", "v0.9.1"].sort(compareVersions), ["v0.10.0", "v0.9.1", "v0.1.0", "v0.1.0-alpha.2"])
})

test("malformed tag file rows do not mark releases as tagged", () => {
  const dir = mkdtempSync(join(tmpdir(), "rel-test-"))
  writeFileSync(join(dir, "neon1-site.md"), "## v0.2.0\n\n- Site release.\n")
  writeFileSync(join(dir, "neon1-site.tags"), "v0.2.0\nnot-a-version 2026-11-14\nv0.1.0 2026-11-14\n")
  assert.deepEqual([...parseTags("v0.2.0\nnot-a-version 2026-11-14\nv0.1.0 2026-11-14\n")], [["v0.1.0", "2026-11-14"]])
  assert.equal(gather(dir).all[0].tagged, false)
})

test("entries render escaped, with labels, nested bullets, and repository links at the tag", () => {
  const html = entryHtml("### Fixed\n- **Bold** `a<b>` and [the standard](docs/x.md)\n  wrapped on.\n  - nested\n", "neon1-chat", "v0.2.2")
  assert.match(html, /<p class="kc-rel-kind">Fixed<\/p>/)
  assert.match(html, /<strong>Bold<\/strong> <code>a&lt;b&gt;<\/code>/)
  assert.match(html, /href="https:\/\/github.com\/neon1llc\/neon1-chat\/blob\/v0.2.2\/docs\/x.md"/)
  assert.match(html, /wrapped on\.<ul><li>nested<\/li><\/ul>/)
})

// A wrapped line continues the bullet right above it, nested or not; parent bullets and paragraphs wrap as they did
test("a wrapped line stays with its own bullet", () => {
  const render = (md) => entryHtml(md, "neon1-chat", "v0.2.2")
  assert.equal(render("- Parent\n  - Nested text that\n    continues here"), "<ul>\n<li>Parent<ul><li>Nested text that continues here</li></ul></li>\n</ul>")
  assert.equal(render("- Parent text that\n  continues here"), "<ul>\n<li>Parent text that continues here</li>\n</ul>")
  assert.equal(render("Paragraph text that\ncontinues here"), "<p>Paragraph text that continues here</p>")
})

// Dates come from the changelog, else the tag, else the next newer entry; products interleave by date
test("gather dates and orders releases across products", () => {
  const dir = mkdtempSync(join(tmpdir(), "rel-test-"))
  writeFileSync(join(dir, "neon1-site.md"), "## v0.2.0\n\n- Site two.\n\n## v0.1.1\n\n- Untagged.\n")
  writeFileSync(join(dir, "neon1-site.tags"), "v0.2.0 2026-11-14\n")
  writeFileSync(join(dir, "neon1-1NEON.md"), "## v0.3.0 - 2026-11-15\n\n- Portal.\n")
  const r = gather(dir)
  assert.deepEqual(r.all.map((x) => [x.repo, x.version, x.date, x.tagged]), [
    ["neon1-1NEON", "v0.3.0", "2026-11-15", false], ["neon1-site", "v0.2.0", "2026-11-14", true], ["neon1-site", "v0.1.1", "2026-11-14", false]])
  assert.deepEqual(r.current.map((c) => c.version), ["v0.2.0", "v0.3.0"])
  const body = releasesBody(r)
  // Version links are outbound links like the rest; an untagged version points at the changelog instead of a release
  assert.match(body, /class="ext kc-ver" href="https:\/\/github.com\/neon1llc\/neon1-site\/releases\/tag\/v0.2.0"/)
  assert.match(body, /neon1-site\/blob\/main\/CHANGELOG.md/)
})

test("long notes move the next releases to the older page, newest first, and neither page outgrows its share", () => {
  const all = Array.from({ length: 12 }, (_, i) => ({ repo: "neon1-site", name: "neon1.tech", version: `v0.${20 - i}.0`, date: "2026-12-01", heading: "", tagged: true, md: `- ${"word ".repeat(4000)}` }))
  const data = { all, current: [all[0]] }
  const main = releasesBody(data), older = olderBody(data)
  const shown = (html) => [...html.matchAll(/<h3 id="neon1-site-(v[\d.]+)"/g)].map((m) => m[1])
  assert.ok(shown(main).length && shown(older).length)
  assert.deepEqual([...shown(main), ...shown(older)], all.slice(0, shown(main).length + shown(older).length).map((r) => r.version))
  for (const html of [main, older]) assert.ok(Buffer.byteLength(html) < NOTES_BYTES * 1.2)
  assert.match(main, /releases\/older\/">Older releases/)
  assert.equal(olderBody({ all: all.slice(0, 1), current: [] }), "")
})
