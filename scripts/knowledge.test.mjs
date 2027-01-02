// scripts/knowledge.test.mjs - Behavior tests for the knowledge center generator: one H1, internal links, counts
// from the manifest, task paths that fail loudly, and search that finds the words people use. Run: node --test scripts/
import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs"
import { join, dirname } from "node:path"
import { tmpdir } from "node:os"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import { keepCodes, TASK_PATHS, singleH1, classifyLinks, classifyPdfLinks, catalogFacts, labelCells, keepFields, fillNote, FILL_NOTE, load, htmlToText, homeCards, searchIndex, pdfSections, postDay } from "./knowledge-lib.mjs"
import { parseWhen, place, sagaStrip } from "./saga-strip.mjs"
import { prepare, search } from "../src/app/public/js/search-core.js"
import { stem, SYNONYMS, normalize } from "../src/app/public/js/search-words.js"

const here = dirname(fileURLToPath(import.meta.url))
const SHELVES = { guides: { label: "Guides", description: "How-tos.", group: "resources" }, faq: { label: "Questions", description: "Answers.", group: "resources" } }

// A small export in the corpus's bundle shape. Every task-path document exists; a few more carry the test's cases
function fixture({ dropId = null, noPdf = [] } = {}) {
  const root = mkdtempSync(join(tmpdir(), "kc-test-"))
  const exp = join(root, "export")
  const site = join(root, "site")
  mkdirSync(exp, { recursive: true })
  mkdirSync(join(site, "knowledge"), { recursive: true })
  const docs = new Map()
  // Fixture builders: a document by id, and one of its sections
  const add = (id, title, html, extra = {}) => docs.set(id, {
    id, type: "guide", section: extra.section ?? "guides", title, summary: extra.summary ?? `About ${title}.`, source: `corpus/${id}.md`,
    data: { pdf: !noPdf.includes(id), updated: "2026-11-09", ...extra.data },
    html,
    sections: extra.sections ?? [{ key: "lead", heading: "", headingHtml: "", html }],
  })
  for (const id of TASK_PATHS.flatMap((p) => p.ids)) add(id, `Doc ${id}`, "<p>Plain.</p>")
  const sec = (key, heading, body) => ({ key, heading, headingHtml: heading, html: body })
  add("guides-use-case-cloud", "Use case: cloud", '<aside class="callout"><p>Note</p></aside><h1 id="x">Use case: cloud</h1><p>Body.</p><h2 id="a">Part</h2>')
  add("faq-1neon-help", "1NEON help", '<p>See <a href="https://neon1.tech/knowledge/guides/before-you-buy/">the buying guide</a> and <a href="https://example.org/x">elsewhere</a>.</p>', {
    section: "faq",
    sections: [sec("lead", "", "<p>Short answers.</p>"), sec("sign-in", "Signing in", "<p>1NEON supports passkeys (WebAuthn) and an authenticator app (TOTP) for two-factor sign-in.</p>")],
  })
  add("guides-password-manager-for-family", "Password manager for a family", "<p>Turn on MFA and 2FA everywhere. Check the Wi-Fi router too, and your home WiFi password.</p>")
  add("guides-how-it-goes", "How a first call goes", "<p>Thirty minutes, free, and plain.</p>")
  add("guides-spot-phishing", "Spotting phishing", "<p>Phishing messages and ransomware demands are the two things I see most.</p>")
  add("guides-backups-you-can-trust", "Backups you can trust", "<h2 id=\"ransom\">Ransomware</h2><p>A backup you cannot restore is not a backup. Backups matter against ransomware.</p>", {
    sections: [sec("lead", "", "<p>Start here.</p>"), sec("ransom", "Ransomware", "<p>Ransomware locks your files, so a backup you cannot restore is not a backup.</p>")],
  })
  if (dropId) docs.delete(dropId)
  const list = [...docs.values()]
  for (const d of list) writeFileSync(join(exp, `${d.id}.json`), JSON.stringify(d))
  writeFileSync(join(exp, "manifest.json"), JSON.stringify({ target: "knowledge", groups: { resources: { label: "For you", description: "Docs." } }, shelves: SHELVES, files: list.map((d) => ({ id: d.id, json: `${d.id}.json` })) }))
  // An empty frame block for the fixture home page
  const frame = (n) => `<!-- frame:${n} -->x<!-- /frame:${n} -->`
  // The bar and phone menu links come from the home page, so the fixture home page carries a few
  const bar = `<ul class="links">\n        <li><a href="#work">code</a></li>\n        <li><a href="/knowledge/">knowledge</a></li>\n        ${frame("actions")}</ul>`
  const menu = `<div class="menu" id="menu" hidden>\n    <ul>\n      <li><a href="#work">code</a></li>\n      <li><a href="/1NEON/" data-handoff>1NEON client portal</a></li>\n    </ul>\n  </div>`
  writeFileSync(join(site, "index.html"), `<meta name="version" content="v0">${["icons", "fonts", "logo", "theme", "menu-button", "footer"].map(frame).join("")}${bar}${menu}`)
  writeFileSync(join(site, "sitemap.xml"), "<urlset>\n  <!-- knowledge -->\n  <!-- /knowledge -->\n</urlset>")
  return { exp, site, list }
}

// Runs the generator on a fixture, and reads a file it wrote
const build = (f) => spawnSync(process.execPath, [join(here, "knowledge.mjs"), "sync", f.site, f.exp], { encoding: "utf8" })
const read = (f, path) => readFileSync(join(f.site, path), "utf8")

test("a body H1 that repeats the title is dropped, even after a callout, leaving one H1", () => {
  const f = fixture()
  assert.equal(build(f).status, 0)
  const html = read(f, "knowledge/guides/use-case-cloud/index.html")
  assert.equal((html.match(/<h1\b/g) || []).length, 1)
  assert.match(html, /<h2 id="a">Part<\/h2>/)
  assert.equal((singleH1("<h1>Other</h1><p>x</p>", "Title").match(/<h1/g) || []).length, 0, "a different body H1 is demoted, not kept")
  assert.match(singleH1("<h1>Other</h1>", "Title"), /<h2>Other<\/h2>/)
})

test("same-origin absolute links are internal; other origins open in a new tab", () => {
  assert.equal(classifyLinks('<a href="https://neon1.tech/knowledge/x/">a</a>'), '<a href="/knowledge/x/">a</a>')
  assert.equal(classifyLinks('<a href="https://neon1.tech">a</a>'), '<a href="/">a</a>')
  assert.match(classifyLinks('<a href="https://example.org/">a</a>'), /target="_blank" rel="noopener"/)
  // A lookalike host is not this site
  assert.match(classifyLinks('<a href="https://neon1.tech.evil.example/">a</a>'), /target="_blank"/)
  const f = fixture()
  build(f)
  const html = read(f, "knowledge/faq/1neon-help/index.html")
  assert.match(html, /<a href="\/knowledge\/guides\/before-you-buy\/">the buying guide<\/a>/)
  for (const tag of html.match(/<a [^>]*>/g)) assert.ok(!(tag.includes("neon1.tech") && tag.includes("_blank")), tag)
})

test("PDF links retain absolute destinations and distinguish outbound links", () => {
  assert.equal(classifyPdfLinks('<a href="https://neon1.tech/knowledge/x/">inside</a>'), '<a href="https://neon1.tech/knowledge/x/">inside</a>')
  assert.equal(classifyPdfLinks('<a href="https://example.org/x">outside</a>'), '<a class="ext" href="https://example.org/x">outside</a>')
  assert.equal(classifyPdfLinks('<a class="note" href="mailto:hello@example.org">email</a>'), '<a class="note ext" href="mailto:hello@example.org">email</a>')
  assert.equal(classifyPdfLinks('<a href="tel:+14243263661">call</a>'), '<a class="ext" href="tel:+14243263661">call</a>')
})

test("counts and the PDF claim come from the manifest, in the head only", () => {
  const f = fixture({ noPdf: ["guides-spot-phishing", "faq-1neon-help"] })
  build(f)
  const total = f.list.length
  const pdfs = f.list.filter((d) => d.data.pdf).length
  const facts = catalogFacts(load(f.exp).docs)
  assert.equal(facts.count, total)
  assert.equal(facts.pdfs, pdfs)
  const html = read(f, "knowledge/index.html")
  const claim = `${total} documents, ${pdfs} with a PDF to download`
  // No document or PDF count anywhere on the page, the description meta included (2026-11-15)
  assert.ok(!html.includes(claim), "no count line")
  assert.ok(html.includes(`content="neon1&#x27;s public documents`), "description meta")
  assert.doesNotMatch(html, /each with a PDF/)
  // Every document with a PDF says so, and a document without one does not
  assert.equal(catalogFacts([{ pdf: null }]).pdfClaim, "")
})

// The corpus names each shelf's documents. A page keeps its folder's address whatever shelf it is on, its breadcrumb and
// search entry name the shelf, and the address of a shelf that joined another still opens there
test("shelves come from the corpus's lists, in their order, and no address changes with them", () => {
  const f = fixture()
  const file = join(f.exp, "manifest.json")
  const manifest = JSON.parse(readFileSync(file, "utf8"))
  const ids = f.list.map((d) => d.id).filter((id) => id !== "faq-1neon-help").reverse()
  manifest.shelves = {
    security: { label: "Security", description: "Safe.", group: "resources", docs: ids },
    engagement: { label: "Hiring", description: "Start.", group: "resources", docs: ["faq-1neon-help"] },
  }
  writeFileSync(file, JSON.stringify(manifest))
  const built = build(f)
  assert.equal(built.status, 0, built.stderr)
  const corpus = load(f.exp)
  assert.deepEqual(corpus.shelves.map((s) => s.docs.map((d) => d.id)), [ids, ["faq-1neon-help"]])
  const page = read(f, "knowledge/faq/1neon-help/index.html")
  assert.ok(page.includes('href="/knowledge/#engagement">Hiring</a>'))
  const index = read(f, "knowledge/index.html")
  assert.match(index, /<section class="kc-shelf" id="security"[^>]*>\s*<span class="kc-old" id="guides"><\/span>/)
  assert.match(index, /<section class="kc-shelf" id="engagement"[^>]*>\s*<span class="kc-old" id="faq"><\/span>/)
  assert.equal(JSON.parse(read(f, "knowledge/search-index.json")).docs.find((d) => d.t === "1NEON help").sh, "Hiring")
})

test("task paths link existing documents, and the build fails when one disappears", () => {
  const f = fixture()
  assert.equal(build(f).status, 0)
  const html = read(f, "knowledge/index.html")
  assert.equal(TASK_PATHS.length, 4)
  for (const p of TASK_PATHS) {
    assert.ok(p.ids.length >= 2 && p.ids.length <= 3)
    for (const id of p.ids) assert.ok(html.includes(`<li><a href="${load(f.exp).byId.get(id).url}">`), id)
  }
  assert.match(html, /href="\/#contact"/)
  const gone = fixture({ dropId: TASK_PATHS[0].ids[0] })
  const r = build(gone)
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, new RegExp(TASK_PATHS[0].ids[0]))
})

// What each query must surface, as document ids. The fixture and the release-built corpus both have to satisfy these
const QUERIES = {
  passkey: ["faq-1neon-help"],
  authenticator: ["faq-1neon-help"],
  mfa: ["guides-password-manager-for-family", "faq-1neon-help"],
  wifi: ["guides-password-manager-for-family"],
  "wi-fi": ["guides-password-manager-for-family"],
  "two factor": ["faq-1neon-help"],
  "two-factor": ["faq-1neon-help"],
  phishing: ["guides-spot-phishing"],
  ransomware: ["guides-backups-you-can-trust"],
}
const rank = (exp, q) => {
  const corpus = load(exp)
  const byUrl = new Map(corpus.docs.map((d) => [d.url, d.id]))
  const index = JSON.parse(readFileSync(join(exp, "..", "site", "knowledge", "search-index.json"), "utf8"))
  return search(prepare(index), q).results.map((r) => byUrl.get(r.url.split("#")[0]))
}

test("the listed queries return relevant documents from the built index", () => {
  const f = fixture()
  build(f)
  for (const [q, ids] of Object.entries(QUERIES)) {
    const got = rank(f.exp, q)
    for (const id of ids) assert.ok(got.includes(id), `${q} should find ${id}, got ${got.join(", ")}`)
  }
  // Title and heading matches outrank a body mention, and a heading match links to its section
  const res = search(prepare(JSON.parse(read(f, "knowledge/search-index.json"))), "ransomware").results
  assert.equal(res[0].url, "/knowledge/guides/backups-you-can-trust/#ransom")
  assert.ok(res[0].places[0].heading.some((p) => p.hit) || res[0].places[0].match.some((p) => p.hit))
  // A query of only common words ("how") still searches, so titles that begin with it come up first
  const how = search(prepare(JSON.parse(read(f, "knowledge/search-index.json"))), "how").results
  assert.ok(how.length > 0, "how finds nothing")
  assert.ok(/^how\b/i.test(how[0].title), `the best match for "how" should be a title that starts with it, got ${how[0]?.title}`)
  // Nonsense finds nothing, so the empty state shows
  assert.equal(search(prepare(JSON.parse(read(f, "knowledge/search-index.json"))), "zzqx").results.length, 0)
})

test("a search snippet keeps a template's blanks and leaves a diagram's link out", () => {
  assert.equal(htmlToText('<p><strong>Monthly fee:</strong> ____, invoiced on the ____ of each month</p>'), "Monthly fee: \u2026, invoiced on the \u2026 of each month")
  assert.equal(htmlToText('<figure><p class="diagram-open"><a href="/a.svg">Open full size</a></p></figure><p>Website</p>'), "Website")
})

test("ranking is BM25: deterministic, a 0 to 1 similarity, titles over repeats, roots over endings", () => {
  const f = fixture()
  build(f)
  const prepared = prepare(JSON.parse(read(f, "knowledge/search-index.json")))
  // The same query over the same documents gives the same numbers, every time
  assert.deepEqual(search(prepared, "backup").results.map((r) => [r.url, r.similarity]), search(prepared, "backup").results.map((r) => [r.url, r.similarity]))
  const r = search(prepared, "backup").results
  for (const x of r) assert.ok(x.similarity > 0 && x.similarity <= 1, `similarity out of range: ${x.similarity}`)
  // Sorted best first, and a title match is the strongest sign
  assert.ok(r.every((x, i) => !i || r[i - 1].similarity >= x.similarity), "results are not best first")
  assert.equal(r[0].title, "Backups you can trust")
  // A word found only in a body scores lower than in a title, and repeating it can't make up the difference
  const body = search(prepared, "restore").results.find((x) => x.title !== "Backups you can trust")
  assert.ok(!body || body.similarity < r[0].similarity, "a body mention outranked a title")
  // "backups" and "pricing"-style endings reduce to a root that also finds the shorter form
  assert.equal(stem("pricing"), "pric"); assert.equal(stem("business"), "business"); assert.equal(stem("backups"), "backup"); assert.equal(stem("use"), "use")
  assert.deepEqual(search(prepared, "backups").results.map((x) => x.url), r.map((x) => x.url))
})

test("results carry a strength: strong in a title or heading, partial in the text, weak when only some words match", () => {
  const f = fixture()
  build(f)
  const prepared = prepare(JSON.parse(read(f, "knowledge/search-index.json")))
  const r = search(prepared, "backup").results
  assert.equal(r[0].strength, "strong")
  for (const x of r) assert.ok(["strong", "partial"].includes(x.strength), `a full match was ${x.strength}`)
  // A word no document holds relaxes the search: what's left holds only some words, so all of it is weak
  const some = search(prepared, "backup zzqx")
  assert.ok(some.relaxed && some.results.length)
  for (const x of some.results) assert.equal(x.strength, "weak")
})

test("synonym groups are normalized, and no word sits in two groups", () => {
  const seen = new Map()
  for (const [g, group] of SYNONYMS.entries()) {
    for (const v of group) {
      assert.equal(v, normalize(v), `"${v}" is not written the way normalize() leaves it`)
      assert.ok(!seen.has(v) || seen.get(v) === g, `"${v}" is in two groups`)
      seen.set(v, g)
    }
  }
})

test("a reader's plain words find the documents that use the formal ones", () => {
  const f = fixture()
  build(f)
  const prepared = prepare(JSON.parse(read(f, "knowledge/search-index.json")))
  // "restore" and "recovery" are backup words now: both find the backups guide
  for (const q of ["restore", "recovery"]) assert.ok(search(prepared, q).results.some((r) => r.title === "Backups you can trust"), `${q} should find the backups guide`)
})

// The same queries against the real export of CORPUS_TAG, when a checkout has built one (make knowledge-export)
const realExport = join(here, "..", ".corpus", "export", "knowledge")
test("the listed queries return documents from the built corpus", { skip: !existsSync(join(realExport, "manifest.json")) }, () => {
  const site = mkdtempSync(join(tmpdir(), "kc-real-"))
  mkdirSync(join(site, "knowledge"), { recursive: true })
  const src = join(here, "..", "src", "app", "public")
  writeFileSync(join(site, "index.html"), readFileSync(join(src, "index.html")))
  writeFileSync(join(site, "sitemap.xml"), readFileSync(join(src, "sitemap.xml")))
  assert.equal(spawnSync(process.execPath, [join(here, "knowledge.mjs"), "sync", site, realExport]).status, 0)
  const corpus = load(realExport)
  const byUrl = new Map(corpus.docs.map((d) => [d.url, d.id]))
  const prepared = prepare(JSON.parse(readFileSync(join(site, "knowledge", "search-index.json"), "utf8")))
  const expect = {
    passkey: "faq-1neon-help", authenticator: "faq-1neon-help", mfa: "guides-use-case-security-readiness", wifi: "guides-password-manager-for-family",
    "wi-fi": "guides-password-manager-for-family", "two factor": "guides-use-case-security-readiness", "two-factor": "guides-use-case-security-readiness",
    phishing: "guides-use-case-security-readiness", ransomware: "guides-backups-you-can-trust",
  }
  for (const [q, id] of Object.entries(expect)) {
    const got = search(prepared, q).results.map((r) => byUrl.get(r.url.split("#")[0]))
    // The top 10: product pages on the same topic (Phish Out of Water) can fairly rank beside the guide
    assert.ok(got.slice(0, 10).includes(id), `${q} should rank ${id} near the top, got ${got.slice(0, 10).join(", ")}`)
  }
})

// Plain questions a reader asks, with the pages that answer each. The first result must be one of them (a later
// position for the hours questions: the 1NEON help also has a hours-worked question). Written 2026-12-23 from a run
// of 40 questions that missed; a miss here is a ranking change to look at, not always a fault
const ASKED = {
  passkey: ["faq/1neon-help"], "sign in code": ["faq/1neon-help", "faq/bright-help"], "didn't get the code": ["faq/1neon-help"],
  "free account": ["guides/free-accounts"], "free accounts": ["guides/free-accounts"],
  "who is neon1": ["company/about"], "about neon1": ["company/about"],
  "AI policy": ["policies/ai-use"], "ai use": ["policies/ai-use"],
  "proposal template": ["templates/proposal"], proposal: ["templates/proposal", "engagement/pricing", "faq/1neon-help"],
  "offboarding employee": ["guides/joiners-and-leavers"], onboarding: ["guides/joiners-and-leavers"],
  "delete my account": ["faq/1neon-help", "policies/privacy", "policies/terms", "guides/free-accounts"],
  "incident response": ["guides/first-hour"], "what to do after a breach": ["guides/first-hour"],
  backup: ["guides/backups-you-can-trust"], "cloud bill": ["guides/cloud-bills"], "password manager": ["guides/password-manager-for-family"],
  BAA: ["guides/do-you-need-a-baa", "templates/business-associate-agreement"], HIPAA: ["guides/do-you-need-a-baa", "templates/business-associate-agreement"],
  privacy: ["policies/privacy"], cookies: ["policies/cookies"], accessibility: ["policies/accessibility"], terms: ["policies/terms"],
  "security vulnerability": ["policies/security"], "report a bug": ["engagement/contact", "faq/1neon-help"],
  "email spoofing": ["guides/email-authentication"], "SPF DKIM DMARC": ["guides/email-authentication"],
  price: ["engagement/pricing"], "how much does it cost": ["engagement/pricing", "faq/working-with-neon1", "guides/before-you-buy"],
  "what is 1NEON": ["products/1neon", "faq/1neon-help"], "book a call": ["engagement/contact"],
  "what is bright": ["products/bright", "faq/bright-help"], "what is your privacy policy": ["policies/privacy"],
}
const HOURS = ["business hours", "office hours", "hours"]
test("plain questions put the page that answers them first", { skip: !existsSync(join(realExport, "manifest.json")) }, () => {
  const site = mkdtempSync(join(tmpdir(), "kc-asked-"))
  mkdirSync(join(site, "knowledge"), { recursive: true })
  const src = join(here, "..", "src", "app", "public")
  writeFileSync(join(site, "index.html"), readFileSync(join(src, "index.html")))
  writeFileSync(join(site, "sitemap.xml"), readFileSync(join(src, "sitemap.xml")))
  assert.equal(spawnSync(process.execPath, [join(here, "knowledge.mjs"), "sync", site, realExport]).status, 0)
  const prepared = prepare(JSON.parse(readFileSync(join(site, "knowledge", "search-index.json"), "utf8")))
  const at = (q) => search(prepared, q).results.map((r) => r.url.replace("/knowledge/", "").replace(/#.*/, "").replace(/\/$/, ""))
  for (const [q, ok] of Object.entries(ASKED)) assert.ok(ok.includes(at(q)[0]), `"${q}" should open ${ok.join(" or ")} first, got ${at(q)[0]}`)
  for (const q of HOURS) assert.ok(at(q).slice(0, 3).includes("engagement/contact"), `"${q}" should show the contact page in its top 3, got ${at(q).slice(0, 3).join(", ")}`)
  // A question in an FAQ is its own result, linked to the answer
  const hit = search(prepared, "passkey").results[0]
  assert.match(hit.url, /^\/knowledge\/faq\/1neon-help\/#.*passkey/)
  // A question typed whole links to its own answer, not to another section that repeats "what" more often
  assert.match(search(prepared, "What's a passkey?").results[0].url, /^\/knowledge\/faq\/1neon-help\/#.*passkey/)
  // Only where the corpus has that question (the 1NEON help ships with 1NEON's releases)
  if (prepared.entries.some((e) => e.sections.some((x) => x.id === "what-if-a-quick-fix-turns-out-bigger")))
    assert.match(search(prepared, "What if a quick fix turns out bigger?").results[0].url, /#what-if-a-quick-fix-turns-out-bigger/)
})

test("a printed label and its blank are wrapped as one unit", () => {
  const blank = '<span class="blank" role="img" aria-label="blank to fill in"></span>'
  assert.equal(keepFields(`<strong>Date:</strong> ${blank}`), `<span class="field"><strong>Date:</strong> ${blank}</span>`)
  assert.equal(keepFields("<strong>Note:</strong> text"), "<strong>Note:</strong> text")
})

test("only templates, forms, and examples carry the fill-in permission", () => {
  for (const type of ["template", "form", "example"]) assert.equal(fillNote({ type }), FILL_NOTE)
  for (const type of ["guide", "policy", "standard", "faq"]) assert.equal(fillNote({ type }), "")
  const f = fixture()
  f.list.find((d) => d.id === "guides-spot-phishing").type = "template"
  writeFileSync(join(f.exp, "guides-spot-phishing.json"), JSON.stringify(f.list.find((d) => d.id === "guides-spot-phishing")))
  build(f)
  assert.ok(read(f, "knowledge/guides/spot-phishing/index.html").includes("Please don&#x27;t republish the blank template as your own."))
  assert.ok(!read(f, "knowledge/guides/use-case-cloud/index.html").includes("republish the blank"))
})

// An outbound link's last word carries the arrow and never parts from it at a line break
test("bindExtArrows keeps the arrow with the last word", async () => {
  const { bindExtArrows } = await import("./knowledge-lib.mjs")
  assert.equal(bindExtArrows('<a class="ext" href="x">WCAG 2.2</a>'), '<a class="ext" href="x">WCAG <span class="ext-end">2.2</span></a>')
  assert.equal(bindExtArrows('<a class="ext" href="x">one</a>'), '<a class="ext" href="x"><span class="ext-end">one</span></a>')
  assert.equal(bindExtArrows('<a class="ext" href="x"><code>a b</code></a>'), '<a class="ext" href="x"><span class="ext-end"><code>a b</code></span></a>')
  const once = bindExtArrows('<a class="ext" href="x">a b</a>')
  assert.equal(bindExtArrows(once), once)
  assert.match(bindExtArrows('<a class="ext" href="x">github.com/neon1llc/neon1-corpus</a>'), /neon1llc\/neon1-co<span class="ext-end">rpus<\/span>/)
})

test("the bar and phone menu use the home page's links and words, pointed back at the home page", () => {
  const f = fixture()
  assert.equal(build(f).status, 0)
  const html = read(f, "knowledge/index.html")
  assert.match(html, /<li><a href="\/#work">code<\/a><\/li>/)
  assert.match(html, /<a href="\/knowledge\/" aria-current="page">knowledge<\/a>/)
  assert.match(html, /<a href="\/1NEON\/" data-handoff>1NEON client portal<\/a>/)
  assert.doesNotMatch(html, /tools I'm building|href="#work"/)
})

// Labels the stylesheet sets in capitals keep neon1 lowercase: the name is wrapped only in text, never in a link's address
test("keepBrandCase wraps neon1 in capitalized labels and nowhere else", async () => {
  const { keepBrandCase } = await import("./page-shell.mjs")
  const lc = '<span class="lc">neon1</span>'
  assert.equal(keepBrandCase("<table><tr><th>What it does for neon1</th><td>neon1 LLC</td></tr></table>"), `<table><tr><th>What it does for ${lc}</th><td>neon1 LLC</td></tr></table>`)
  assert.equal(keepBrandCase('<span class="kc-kicker">neon1 engagement</span>'), `<span class="kc-kicker">${lc} engagement</span>`)
  assert.equal(keepBrandCase('<li class="kc-nav-group"><a href="#about" data-group>About neon1<span class="kc-n"> 3</span></a></li>'), `<li class="kc-nav-group"><a href="#about" data-group>About ${lc}<span class="kc-n"> 3</span></a></li>`)
  assert.equal(keepBrandCase('<th><a href="https://github.com/neon1llc/x">neon1llc</a></th>'), `<th><a href="https://github.com/neon1llc/x">${lc}llc</a></th>`)
  assert.equal(keepBrandCase("<p>neon1 in a paragraph</p>"), "<p>neon1 in a paragraph</p>")
})

// Addresses and numbers open the reader's own app in place and are marked like any outbound link
test("classifyLinks marks mailto and tel links as outbound without opening a tab", async () => {
  const { classifyLinks } = await import("./knowledge-lib.mjs")
  assert.equal(classifyLinks('<a href="mailto:hello@neon1.tech">hello@neon1.tech</a>'), '<a class="ext" href="mailto:hello@neon1.tech">hello@neon1.tech</a>')
  assert.equal(classifyLinks('<a href="tel:+14243263661">call</a>'), '<a class="ext" href="tel:+14243263661">call</a>')
  assert.equal(classifyLinks('<a href="https://example.com/">x</a>'), '<a class="ext" href="https://example.com/" target="_blank" rel="noopener">x</a>')
})

test("form fields: a row of labels with lines, a longer answer, prose with lines, and signature blocks", async () => {
  const { formFields } = await import("./forms-lib.mjs")
  const b = '<span class="blank" role="img" aria-label="blank to fill in"></span>'
  const row = formFields(`<p><strong>Project:</strong> ${b} <strong>Date:</strong> ${b}</p>`)
  assert.match(row, /^<div class="fields"><div class="f"><span class="f-label">Project<\/span><span class="f-line" role="img"/)
  assert.match(row, /<div class="f f-short"><span class="f-label">Date<\/span>/)
  const long = formFields(`<p><strong>Why:</strong> ${b}\n${b}\n${b}</p>`)
  assert.equal((long.match(/class="f-line/g) ?? []).length, 3)
  assert.match(long, /f-wide/)
  const prose = formFields(`<p>In your words:\n${b}\n${b}</p>`)
  assert.match(prose, /^<p>In your words:<\/p><div class="fields"><div class="f f-wide f-area"/)
  // A blank inside a sentence stays inline
  const inline = `<p>Approved with changes: ${b} and noted</p>`
  assert.equal(formFields(inline), inline)
  const table = `<table><thead><tr><th></th><th>Client</th><th>neon1 LLC</th></tr></thead><tbody><tr><td>Name</td><td>${b}</td><td>Pradeep Tathineni</td></tr><tr><td>Signature</td><td>${b}</td><td>${b}</td></tr></tbody></table>`
  const sign = formFields(table)
  assert.match(sign, /^<div class="sign-blocks"><div class="sign"><p class="sign-party">Client<\/p>/)
  assert.match(sign, /<span class="f-line f-filled"><span>Pradeep Tathineni<\/span><\/span>/)
  assert.match(sign, /<div class="f f-sig"><span class="f-label">Signature<\/span>/)
  // An ordinary table keeps its cells; a cell that holds only a blank is a line to write on
  const other = `<table><thead><tr><th></th><th>Before</th></tr></thead><tbody><tr><td>Scope</td><td>${b}</td></tr></tbody></table>`
  assert.equal(formFields(other), other.replace('class="blank"', 'class="blank blank-line"'))
})

test("form fields: a lone blank is a whole line, one in a sentence stays inline, and a signer's lines stay together", async () => {
  const { formFields } = await import("./forms-lib.mjs")
  const b = '<span class="blank" role="img" aria-label="blank to fill in"></span>'
  assert.equal(formFields(`<li>within ${b} days</li>`), `<li>within ${b} days</li>`)
  assert.match(formFields(`<li>${b}</li>`), /class="blank blank-line"/)
  assert.match(formFields(`<li class="task"><label><input type="checkbox"> ${b}</label></li>`), /class="blank blank-line"/)
  assert.doesNotMatch(formFields(`<li class="task"><label><input type="checkbox"> Within ${b}</label></li>`), /blank-line/)
  assert.match(formFields(`<td>Within ${b}</td>`), /^<td>Within <span class="blank" /)
  const signer = formFields(`<p><strong>Name:</strong> ${b}</p>\n<p><strong>Signature:</strong> ${b}</p>\n<p><strong>Date:</strong> ${b}</p>\n<p>Next</p>`)
  assert.match(signer, /^<div class="signoff"><div class="fields">[\s\S]*f-short[\s\S]*<\/div><\/div><\/div>\n<p>Next<\/p>$/)
  // Fields with no signature among them are left as they are
  assert.doesNotMatch(formFields(`<p><strong>Name:</strong> ${b}</p>\n<p><strong>Team:</strong> ${b}</p>`), /signoff/)
})

test("form fields: a short printed value sits on its line beside blank ones", async () => {
  const { formFields } = await import("./forms-lib.mjs")
  const b = '<span class="blank" role="img" aria-label="blank to fill in"></span>'
  const out = formFields(`<p><strong>Prepared by:</strong> Pradeep Tathineni, neon1 <strong>Prepared for:</strong> ${b}</p>`)
  assert.match(out, /<span class="f-label">Prepared by<\/span><span class="f-line f-filled"><span>Pradeep Tathineni, neon1<\/span><\/span>/)
  // A long sentence after a label is prose, not a field
  const prose = `<p><strong>Note:</strong> ${"word ".repeat(20)}and then ${b}</p>`
  assert.equal(formFields(prose), prose)
})

test("a \"____\" line under a field or a lead-in is one more line to write on, not a rule", async () => {
  const { formFields } = await import("./forms-lib.mjs")
  const field = formFields('<p><strong>In your words:</strong> <span class="blank"></span></p>\n<hr>\n<h2 id="x">Next</h2>')
  assert.ok(!field.includes("<hr>"))
  assert.equal((field.match(/class="f-line"/g) ?? []).length, 2)
  assert.ok(field.includes("f-wide"))
  const lead = formFields("<p>In your words, from our call:</p>\n<hr>\n<hr>")
  assert.ok(!lead.includes("<hr>") && lead.includes("f-area"))
  // A rule after ordinary prose stays a rule
  assert.ok(formFields("<p>The end.</p>\n<hr>").includes("<hr>"))
})


test("box characters become choices that can be ticked, a chosen one kept", async () => {
  const { formFields } = await import("./forms-lib.mjs")
  const out = formFields("<table><tbody><tr><td>Logo</td><td>☐ Yes ☒ No</td></tr></tbody></table>")
  assert.ok(out.includes('<span class="check" role="img" aria-label="Not chosen"></span>Yes <span class="check on" role="img" aria-label="Chosen"></span>No'))
})

test("a draft from an earlier edition gives its answers to the document as it is now", async () => {
  const { bones, carry, upgrade } = await import("../src/app/public/js/doc-model.js")
  // Editor JSON builders: text, a labeled field, and a document
  const text = (t) => [{ type: "text", text: t }]
  const field = (label, answer) => ({ type: "field", content: [{ type: "fieldLabel", content: text(label) }, { type: "fieldAnswer", content: [{ type: "paragraph", ...(answer ? { content: text(answer) } : {}) }] }] })
  const doc = (...content) => ({ type: "doc", content })
  const old = doc(field("Project", "Clinic intake"), field("Approver", ""))
  const now = doc({ type: "paragraph", content: text("A new first line.") }, field("Approver", ""), field("Project", ""))
  const moved = carry(old, now, true)
  assert.equal(moved.count, 1)
  assert.equal(moved.doc.content[2].content[1].content[0].content[0].text, "Clinic intake")
  assert.deepEqual(now.content[2].content[1].content, [{ type: "paragraph" }], "the original is left alone")
  // An answer whose field is gone: the draft is shown as it was, or, when it can't be, the answer goes at the end
  const gone = doc(field("Approver", ""))
  assert.equal(carry(old, gone, true).doc, null)
  assert.equal(carry(old, gone, false).doc.content.at(-1).content[0].text, "Project: Clinic intake")
  // A draft from before answers held paragraphs reads the same
  const before = doc({ type: "field", content: [{ type: "fieldLabel", content: text("Project") }, { type: "fieldAnswer", content: text("Clinic intake") }] }, { type: "field", content: [{ type: "fieldLabel", content: text("Approver") }, { type: "fieldAnswer" }] })
  assert.deepEqual(upgrade(before), old)
  // What was written in a cell's box, from before a cell held text, moves into the cell as it is now
  const cell = (inner, attrs) => ({ type: "tableCell", ...(attrs ? { attrs } : {}), content: [{ type: "paragraph", ...(inner ? { content: inner } : {}) }] })
  const table = (kid) => doc({ type: "table", content: [{ type: "tableRow", content: [cell(text("Check")), cell(text("Seen"))] }, { type: "tableRow", content: [cell(text("Main task")), kid] }] })
  const boxed = upgrade(table(cell([{ type: "blank", attrs: { value: "Works", line: true } }])))
  assert.deepEqual(boxed, table(cell(text("Works"), { class: "write" })))
  assert.equal(carry(boxed, table(cell(null, { class: "write" })), true).doc.content[0].content[1].content[1].content[0].content[0].text, "Works")
  // Two documents that differ only in answers have the same bones
  assert.equal(bones(old), bones(doc(field("Project", ""), field("Approver", "Dana"))))
  assert.notEqual(bones(old), bones(now))
})

test("a table of three or more columns names each cell's column for the phone's cards, and marks the ones that describe the row; two columns and comparisons stay as they are", () => {
  const t3 = "<table><thead><tr><th>Service</th><th>What it covers</th><th>Call when &amp; so</th></tr></thead><tbody><tr><td>A</td><td>b</td><td>a cell too long to sit in a narrow column</td></tr></tbody></table>"
  const out = labelCells(t3)
  assert.ok(out.includes('<td>A</td><td data-label="What it covers" data-plain>b</td><td data-label="Call when &amp; so">a cell too long to sit in a narrow column</td>'))
  const t2 = "<table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>"
  assert.equal(labelCells(t2), t2)
  const cmp = t3.replace("<table>", '<table class="compare">')
  assert.equal(labelCells(cmp), cmp)
  // Three columns of short cells stay a real table, so its headings still name each column
  const short = t3.replace("a cell too long to sit in a narrow column", "c")
  assert.equal(labelCells(short), short.replace("<table>", '<table class="fits">'))
})

// Saga's strip of months: the When column's wording places each entry, and marks that would touch stack upward
test("saga strip places dates, ranges, and months, and stacks touching marks", () => {
  const o = 2024 * 12 + 7
  assert.equal(parseWhen("February 29, 2024").id, "2024-02-29")
  assert.equal(parseWhen("December 31, 2025").id, "2025-12-31")
  assert.throws(() => parseWhen("February 29, 2025"), /invalid day/)
  assert.throws(() => parseWhen("April 31, 2026"), /invalid day/)
  assert.throws(() => parseWhen("October to September 2026"), /reversed range/)
  assert.throws(() => parseWhen("January 2027 to December 2026"), /reversed range/)
  assert.equal(parseWhen("August 2024 to July 2025").from, o)
  assert.equal(parseWhen("<strong>August 2024 to July 2025</strong>").to, 2025 * 12 + 7)
  assert.equal(parseWhen("September to October 2026").to, 2026 * 12 + 10)
  assert.equal(parseWhen("November 2025").from, 2025 * 12 + 10.5)
  assert.throws(() => parseWhen("Spring 2026"), /cannot place/)
  const rows = [["July 24, 2025", "Formed", true], ["August 1, 2025", "Near"], ["November 10, 2026", "A"], ["November 12, 2026", "B"], ["November 20, 2026", "C"]].map(([when, what, mark]) => ({ when, what, mark }))
  const placed = place(rows)
  assert.deepEqual(placed.map((p) => p.id), ["saga-2025-07-24", "saga-2025-08-01", "saga-2026-11-10", "saga-2026-11-12", "saga-2026-11-20"])
  const svg = sagaStrip(placed, { origin: o, end: 2026 * 12 + 11, alt: "alt" })
  const dots = [...svg.matchAll(/<circle class="kc-mk" cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/g)].map((m) => ({ x: +m[1], y: +m[2], r: +m[3] }))
  // dots: formed, Aug 1, Nov 10, Nov 12, Nov 20
  assert.equal(dots[2].x, dots[3].x, "days in one half-month share a column")
  assert.notEqual(dots[2].x, dots[4].x, "the second half of the month is the next column")
  assert.notEqual(dots[2].y, dots[3].y, "entries in one column stack")
  assert.ok(Math.hypot(dots[1].x - dots[0].x, dots[1].y - dots[0].y) > dots[0].r + dots[1].r + 1, "a column beside the formed line does not touch it")
  assert.match(svg, /neon1 LLC formed/)
})

test("every card the search names on the home page exists there and has a title", () => {
  const home = readFileSync(new URL("../src/app/public/index.html", import.meta.url), "utf8")
  const cards = homeCards(home)
  for (const id of ["service-cloud", "product-1neon", "product-bright", "products-tools", "repo-refmark", "other-work"]) assert.ok(cards.some((c) => c.id === id), id)
  assert.equal(new Set(cards.map((c) => c.id)).size, cards.length)
  const hit = search(prepare(searchIndex({ docs: [], manifest: { shelves: {} } }, home)), "refmark").results[0]
  assert.equal(hit.url, "/#repo-refmark")
})

test("a form's short name stays on one line, and tags and drawings are left alone", () => {
  assert.equal(keepCodes('<a href="/W-2">W-2s and a well-1 pump</a>'), '<a href="/W-2"><span class="kc-code">W-2s</span> and a well-1 pump</a>')
  assert.equal(keepCodes("<svg><text>W-2</text></svg><pre>W-2</pre>"), "<svg><text>W-2</text></svg><pre>W-2</pre>")
})

test("the blank agreement prints with the edition its words carry in the corpus", () => {
  const parent = (data) => ({ id: "policy-service-agreement", data: { edition: "2.7", updated: "2026-12-28", ...data }, html: '<h2 id="the-blank-agreement-template">The blank agreement</h2><h3 id="a">1. How</h3><p>Text.</p><h2 id="partner-responsibilities">Partner</h2>' })
  const print = (data) => { const p = parent(data); return pdfSections({ byId: new Map([[p.id, p]]) })[0].data }
  const { edition, updated } = print({ form_edition: "9.1", form_updated: "2026-12-29" })
  assert.deepEqual({ edition, updated }, { edition: "9.1", updated: "2026-12-29" })
  // A corpus release from before the page named one
  assert.equal(print({}).edition, "2.2")
})

test("the home page's articles give a post the day the blog gives it, and a guide its first publish date", () => {
  assert.equal(postDay({ about_on: "2025-09-07", public_on: "2026-11-15", created: "2026-11-12" }), "2025-09-07")
  assert.equal(postDay({ public_on: "2026-11-15", created: "2026-11-12" }), "2026-11-15")
  assert.equal(postDay({ created: "2026-11-12" }), "2026-11-12")
  // The generator itself, on a home page that holds only empty blocks
  const root = mkdtempSync(join(tmpdir(), "home-test-"))
  const bundle = (name, docs) => {
    const dir = join(root, name)
    mkdirSync(dir)
    for (const d of docs) writeFileSync(join(dir, `${d.id}.json`), JSON.stringify(d))
    writeFileSync(join(dir, "manifest.json"), JSON.stringify({ digest: "sha256:test", files: docs.map((d) => ({ id: d.id, json: `${d.id}.json`, source: d.source, title: d.title, type: d.type })) }))
    return dir
  }
  const post = { id: "blog-why", type: "post", title: "Why", source: "corpus/blog/why.md", data: { status: "adopted", landing_read: 1, about_on: "2025-09-07", public_on: "2026-11-15", created: "2026-11-12" } }
  const guide = { id: "guides-buy", type: "guide", title: "Buy", source: "corpus/guides/buy.md", data: { status: "adopted", landing_read: 2, created: "2025-09-10", updated: "2026-12-30" } }
  const blocks = ["case-studies", "fit", "other-work", "quote", "repos-tools", "repos-guides", "repos-site", "articles", "steps", "services"]
  mkdirSync(join(root, "site"))
  writeFileSync(join(root, "site", "index.html"), blocks.map((b) => `<!-- corpus:${b} generated -->\nold\n<!-- /corpus:${b} -->`).join("\n"))
  const run = spawnSync(process.execPath, [join(here, "corpus.mjs"), "sync", join(root, "site"), bundle("site-export", []), bundle("blog", [post]), bundle("knowledge", [guide])], { encoding: "utf8" })
  assert.equal(run.status, 0, run.stderr)
  const home = readFileSync(join(root, "site", "index.html"), "utf8")
  assert.match(home, /<a href="\/blog\/why\/">Why<\/a>.*<time datetime="2025-09-07">September 7, 2025<\/time>/)
  assert.match(home, /<a href="\/knowledge\/guides\/buy\/">Buy<\/a>.*<time datetime="2025-09-10">September 10, 2025<\/time>/)
})
