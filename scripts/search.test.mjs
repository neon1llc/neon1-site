// scripts/search.test.mjs - The search the Knowledge Center and the blog share (js/search-core.js): how it reads words, ranks, and picks passages,
// and the visitor questions in search-questions.mjs against the built indexes (make content first).

import test from "node:test"
import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { linesOf, parseQuery, prepare, search, toText } from "../src/app/public/js/search-core.js"
import { distance, stem } from "../src/app/public/js/search-words.js"
import { htmlToLines, indexEntry } from "./knowledge-lib.mjs"
import { QUESTIONS } from "./search-questions.mjs"

const site = join(import.meta.dirname, "..", "src", "app", "public")
const page = (name, text, more = {}) => ({ u: `/${name}/`, t: name, s: "", sh: "Shelf", ty: "Guide", k: [["part", "A part", text]], ...more })
const filler = (n) => Array.from({ length: n }, (_, i) => `filler${i}`).join(" ")
const names = (docs, q) => search(prepare({ docs }), q).results.map((r) => r.title)
const said = (parts) => parts.map((p) => (p.hit ? `[${p.text}]` : p.text)).join("")

test("a page that holds the words together comes before one that scatters them, in whatever order they are typed", () => {
  const docs = [page("Scattered", `Lamp here. ${filler(80)} river there. ${filler(80)} candle last.`), page("Together", `${filler(160)} the river lamp and candle ${filler(10)}`)]
  for (const q of ["lamp river candle", "candle lamp river", "river candle lamp"]) assert.deepEqual(names(docs, q), ["Together", "Scattered"], q)
})

test("a title outranks a heading, and a heading outranks the text", () => {
  const docs = [page("Text", "something about a lantern"), page("Heading", "something else", { k: [["x", "Lantern", "something else"]] }), page("Lantern", "something else")]
  assert.deepEqual(names(docs, "lantern"), ["Lantern", "Heading", "Text"])
})

test("another ending finds the word, and a plain ending is all that comes off", () => {
  for (const [a, b] of [["pricing", "prices"], ["families", "family"], ["automating", "automation"], ["planning", "plan"], ["backups", "backup"], ["hiring", "hire"]]) assert.equal(stem(a), stem(b), `${a} and ${b}`)
  for (const w of ["business", "access", "use", "news"]) assert.ok(stem(w).length >= 3 && w.startsWith(stem(w)), w)
  assert.equal(stem("business"), "business")
})

test("a typo finds the word and says what it was read as; a short word or a number is never guessed at", () => {
  assert.equal(distance("pasword", "password", 1), 1)
  assert.equal(distance("recieve", "receive", 1), 1) // a swapped pair is one slip
  const docs = [page("One", "Keep a password safe in 2016")]
  const res = search(prepare({ docs }), "pasword")
  assert.deepEqual(res.read, [{ from: "pasword", to: "password" }])
  assert.equal(res.results.length, 1)
  assert.equal(search(prepare({ docs }), "2017").results.length, 0)
  assert.equal(search(prepare({ docs }), "saf 2016").read.length, 0)
})

test("a short word is taken whole when a page has it, and as a beginning when none does", () => {
  const docs = [page("Has it", "the AI tool"), page("Has not", "an aid and an aim")]
  assert.deepEqual(names(docs, "ai"), ["Has it"])
  assert.deepEqual(names([docs[1]], "ai"), ["Has not"])
})

test("a phrase in quotes is found as written, and as plain words when no page has it, with a word about that", () => {
  const docs = [page("Exact", "a warm cup of tea"), page("Both", "a cup that is warm")]
  assert.deepEqual(names(docs, "\"warm cup\""), ["Exact"])
  const res = search(prepare({ docs }), "\u201ccup warm\u201d")
  assert.ok(res.unquoted && res.results.length === 2)
})

test("when no page holds every word, the closest come back and each says what it lacks", () => {
  const docs = [page("One", "a lamp"), page("Two", "a lamp by the river")]
  const res = search(prepare({ docs }), "lamp river zeppelin")
  assert.ok(res.relaxed)
  assert.equal(res.results[0].title, "Two")
  assert.deepEqual(res.results[0].missing, ["zeppelin"])
  assert.deepEqual(parseQuery("  ?! "), [])
  assert.equal(search(prepare({ docs }), "?!").results.length, 0)
})

test("a passage is the matching line with the line above and below, and a page's other places follow", () => {
  const html = "<p>First line.</p><ul><li>Above it</li><li>The <strong>lamp</strong>, by the river</li><li>Below it</li></ul><p>Last.</p>"
  assert.equal(htmlToLines(html), "First line.\nAbove it\nThe lamp, by the river\nBelow it\nLast.")
  const doc = { ...page("Page", ""), k: [["a", "First", htmlToLines(html)], ["b", "Second", "Another lamp stands by a river."]] }
  const [r] = search(prepare({ docs: [doc] }), "river lamp").results
  assert.equal(r.places.length, 2)
  const place = r.places.find((p) => p.url.endsWith("#a"))
  assert.deepEqual([said(place.before), said(place.match), said(place.after)], ["Above it", "The [lamp], by the [river]", "Below it"])
  assert.equal(place.text, "The lamp, by the river")
})

test("long paragraphs split into sentences, and a link opens at its line", () => {
  const long = `One is short. ${"Two goes on for a good while so the paragraph is long. ".repeat(4)}Version 2.0 of it, e.g. this, stays whole.`
  const lines = linesOf(long).map((l) => long.slice(l.from, l.to))
  assert.equal(lines[0], "One is short.")
  assert.equal(lines.at(-1), "Version 2.0 of it, e.g. this, stays whole.")
  assert.equal(toText("/a/#b", "well-kept, for now"), "/a/#b:~:text=well%2Dkept%2C%20for%20now")
  assert.equal(toText("/a/", "word"), "/a/")
  assert.match(toText("/a/", filler(20)), /^\/a\/#:~:text=filler0%20[^,]*filler4,filler15%20.*filler19$/)
})

test("only a draft is marked as one, and Sources stay out", () => {
  const sections = [{ key: "lead", heading: "", html: "<p>Text</p>" }, { key: "sources", heading: "Sources", html: "<p>Cited</p>" }]
  const entry = (draft) => indexEntry({ url: "/x/", title: "X", summary: "", shelf: "S", type: "Post", draft, sections })
  assert.equal(entry(true).dr, 1)
  assert.ok(!("dr" in entry(false)))
  assert.ok(!JSON.stringify(entry(false)).includes("Cited"))
})


// ---- The built site ----

const file = (where) => join(site, where, "search-index.json")
const built = existsSync(file("blog")) && existsSync(file("knowledge"))
const indexes = built && { kc: JSON.parse(readFileSync(file("knowledge"), "utf8")), blog: JSON.parse(readFileSync(file("blog"), "utf8")) }
const base = { kc: "/knowledge/", blog: "/blog/" }
const short = (where, url) => url.replace(base[where], "").replace(/^\/#/, "#").replace(/\/(?=#|$)/, "")

test("each question a visitor might type opens the page that answers it", { skip: !built }, () => {
  const ready = { kc: prepare(indexes.kc), blog: prepare(indexes.blog) }
  const has = (where, slug) => slug.startsWith("#") || indexes[where].docs.some((d) => short(where, d.u) === slug.split("#")[0])
  const wrong = []
  for (const { where, q, first = [], none, relaxed } of QUESTIONS) {
    // A release leaves out posts not published yet, so their questions wait with them
    if (!none && !first.some((f) => has(where, f))) { if (where === "kc") wrong.push(`${q}: no page left that answers it`); continue }
    const res = search(ready[where], q), top = res.results[0] && short(where, res.results[0].url)
    if (none ? top : !first.some((f) => (f.includes("#") ? f === top : f === top?.split("#")[0]))) wrong.push(`${q}: wanted ${none ? "nothing" : first.join(" or ")}, got ${top}`)
    else if (relaxed && !res.relaxed) wrong.push(`${q}: should say no page has every word`)
  }
  assert.deepEqual(wrong, [])
})

test("the blog's search holds the posts its page lists and no others, with the same ones marked as drafts", { skip: !built }, () => {
  const html = readFileSync(join(site, "blog", "index.html"), "utf8")
  const listed = html.split('<li class="kc-card">').slice(1).map((li) => [li.match(/href="(\/blog\/[^"]+)"/)[1], li.includes("bl-draft")])
  assert.ok(listed.length)
  assert.deepEqual(indexes.blog.docs.map((d) => [d.u, Boolean(d.dr)]).sort(), listed.sort())
})
