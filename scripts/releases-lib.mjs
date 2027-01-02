// scripts/releases-lib.mjs - The Knowledge Center's releases page (/knowledge/releases/), written from each public
// neon1 repository's CHANGELOG.md at its newest release tag. scripts/knowledge.mjs calls releasesPage() with the
// folder that `make releases-export` fills: <repo>.md (the changelog) and <repo>.tags (each tag and its date).
// Nothing is written by hand, so the page can't drift from the changelogs or from GitHub's Releases pages.

import { readFileSync, existsSync } from "node:fs"
import { join } from "node:path"
import { esc, longDate, classifyLinks, bindExtArrows, BASE, SITE } from "./knowledge-lib.mjs"
import { linkEntry, changelogUrl } from "./release-links.mjs"


// ---- Which repositories, under the names readers know them by ----

// Order is the order of the current-versions table. The org profile repository (.github) has no releases
export const PRODUCTS = [
  ["neon1-site", "neon1.tech"],
  ["neon1-1NEON", "1NEON"],
  ["neon1-chat", "Neo"],
  ["neon1-corpus", "Knowledge Center documents"],
  ["neon1-aws-core", "neon1's AWS infrastructure"],
  ["refmark", "Refmark"],
  ["aws-clip", "AWS CLIP"],
  ["ready-secure-go", "Ready Secure Go"],
  ["soc-2-readiness", "SOC 2 readiness"],
  ["compliance-basics", "Compliance basics"],
  ["incident-response-for-small-teams", "Incident response for small teams"],
  ["phishing-awareness-kit", "Phishing awareness kit"],
  ["household-tech-handbook", "Household tech handbook"],
]
export const REPOS = PRODUCTS.map(([r]) => r)
const GH = "https://github.com/neon1llc/"

// How many releases the page shows at most, and how much of their notes it holds. The next ones go to a second page,
// filled the same way, and every release is on GitHub. A page is capped by size because one release's notes can be long
export const RECENT = 30
export const NOTES_BYTES = 80 * 1024


// ---- Reading a changelog ----

// Every "## vX.Y.Z" or "### vX.Y.Z-alpha.N" heading starts an entry, with an optional " - YYYY-MM-DD"; any other
// "## " heading (Unreleased, Before v0.1.0) ends one. Unreleased work is never shown
const HEAD = /^(#{2,3}) (v\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?)(?:\s*[-–]\s*(\d{4}-\d{2}-\d{2}))?\s*$/
export function parseChangelog(text) {
  const out = []
  let cur = null
  for (const line of text.split("\n")) {
    const m = line.match(HEAD)
    if (m) { cur = { version: m[2], date: m[3] || "", heading: line.replace(/^#+ /, "").trim(), lines: [] }; out.push(cur); continue }
    if (line.startsWith("## ")) { cur = null; continue }
    if (cur && !line.trim().startsWith("<!-- commit:")) cur.lines.push(line)
  }
  return out.map((e) => ({ version: e.version, date: e.date, heading: e.heading, md: e.lines.join("\n").trim() }))
}

// "v0.13.0 2026-11-15" per line, from git for-each-ref on the repository's tags
export function parseTags(text) {
  const rows = text.split("\n").map((line) => line.trim().split(/\s+/))
  const valid = rows.filter(([tag, date]) =>
    /^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?$/.test(tag) && /^\d{4}-\d{2}-\d{2}$/.test(date))
  return new Map(valid)
}

// Newest first by number; a pre-release sorts below its release
export function compareVersions(a, b) {
  // A version as [major, minor, patch, pre]; a release with no pre-release part gets Infinity, so it ranks above its pre-releases
  const parse = (v) => { const m = v.match(/^v(\d+)\.(\d+)\.(\d+)(?:-[a-z]+\.(\d+))?/) || []; return [+m[1], +m[2], +m[3], m[4] === undefined ? Infinity : +m[4]] }
  const x = parse(a), y = parse(b)
  for (let i = 0; i < 4; i++) if (x[i] !== y[i]) return y[i] - x[i]
  return 0
}


// ---- A changelog entry's Markdown as HTML ----

// Changelogs use a small part of Markdown: headings, bullets (one level of nesting), paragraphs, bold, code, and
// links. Everything is escaped first. A relative link points into its repository at that release's tag
function inline(text, repo, tag) {
  const codes = []
  // Code is lifted out of the already escaped text, so it is never escaped twice or read as bold or a link
  let s = esc(text).replace(/`([^`]+)`/g, (_, c) => `\u0000${codes.push(c) - 1}\u0000`)
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
    const url = href.replace(/&amp;/g, "&")
    const abs = /^(https?:|mailto:|#)/.test(url) ? url : `${GH}${repo}/blob/${tag}/${url.replace(/^\.?\//, "")}`
    return `<a href="${esc(abs)}">${label}</a>`
  })
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[+i]}</code>`)
}

// One changelog entry's Markdown (paragraphs and nested lists) as HTML
export function entryHtml(md, repo, tag) {
  const out = []
  let para = [], list = null
  // Ends the open paragraph or list
  const flushPara = () => { if (para.length) out.push(`<p>${inline(para.join(" "), repo, tag)}</p>`); para = [] }
  const flushList = () => {
    if (!list) return
    out.push(`<ul>\n${list.map((i) => `<li>${inline(i.text, repo, tag)}${i.sub.length ? `<ul>${i.sub.map((s) => `<li>${inline(s, repo, tag)}</li>`).join("")}</ul>` : ""}</li>`).join("\n")}\n</ul>`)
    list = null
  }
  for (const raw of md.split("\n")) {
    const line = raw.replace(/\s+$/, "")
    const head = line.match(/^#{3,6} (.+)/)
    const item = line.match(/^- (.*)/)
    const sub = line.match(/^ {2,}- (.*)/)
    if (!line.trim()) { flushPara(); flushList(); continue }
    if (head) { flushPara(); flushList(); out.push(`<p class="kc-rel-kind">${inline(head[1], repo, tag)}</p>`); continue }
    if (item) { flushPara(); list ??= []; list.push({ text: item[1], sub: [] }); continue }
    if (sub && list) { list.at(-1).sub.push(sub[1]); continue }
    // A wrapped line continues the bullet (nested or not) or paragraph above it
    if (list) {
      const last = list.at(-1)
      if (last.sub.length) last.sub[last.sub.length - 1] += " " + line.trim()
      else last.text += " " + line.trim()
    } else para.push(line.trim())
  }
  flushPara(); flushList()
  return out.join("\n")
}


// ---- Gathering every release ----

// One release per changelog entry. Its date is the changelog's, or else its tag's, or else (an entry never
// tagged, which some early site versions are) the date of the next newer entry. Only tagged versions link to
// their GitHub release
export function gather(dir) {
  const all = [], current = [], tagSets = new Map(), changelogs = new Map()
  for (const [repo, name] of PRODUCTS) {
    const file = join(dir, `${repo}.md`)
    if (!existsSync(file)) continue
    const tags = existsSync(join(dir, `${repo}.tags`)) ? parseTags(readFileSync(join(dir, `${repo}.tags`), "utf8")) : new Map()
    const text = readFileSync(file, "utf8")
    const entries = parseChangelog(text)
    tagSets.set(repo, new Set(tags.keys()))
    changelogs.set(repo, text)
    let carry = ""
    for (const e of entries) {
      const date = e.date || tags.get(e.version) || carry
      carry = date
      all.push({ repo, name, ...e, date, tagged: tags.has(e.version) })
    }
    const top = entries.find((e) => !e.version.includes("-"))
    // The same entry, so a version with no tag yet (this site's own, until it is live) links to its changelog heading
    if (top) current.push(all.find((x) => x.repo === repo && x.version === top.version))
  }
  all.sort((a, b) => b.date.localeCompare(a.date) || compareVersions(a.version, b.version) || REPOS.indexOf(a.repo) - REPOS.indexOf(b.repo))
  return { all, current, tags: tagSets, changelogs }
}


// ---- The page ----

// Under the company shelf: neon1.tech sends a one-level folder such as /knowledge/releases/ to that shelf on the
// front page (neon1-aws-core site-router.js), so a page of its own needs two levels
export const RELEASES_URL = `${BASE}company/releases/`
export const OLDER_URL = `${RELEASES_URL}older/`

// The body docMain wraps: the current versions, then the newest releases across every product
// A version opens its release on GitHub, so it is an outbound link like the others: a new tab, with the arrow after its last
// word. It keeps the mono face the version numbers had (css/knowledge.css a.kc-ver)
const plainOut = (href, text) => `<a class="ext kc-ver" href="${href}" target="_blank" rel="noopener"><span class="ext-end">${text}</span></a>`
export const releaseUrl = (r) => (r.tagged ? `${GH}${r.repo}/releases/tag/${r.version}` : changelogUrl(r))
export function releasesBody({ all, current }, links) {
  // Each product links to its whole history on GitHub; the version opens that release's notes
  const table = `<h2 id="current">Current versions</h2>
<table>
<thead><tr><th>Product</th><th>Version</th></tr></thead>
<tbody>
${current.map((c) => `<tr><td><a href="${GH}${c.repo}/releases">${esc(c.name)}</a></td><td>${plainOut(releaseUrl(c), c.version)}</td></tr>`).join("\n")}
</tbody>
</table>`
  const { recent, older } = pagesOf(all, links)
  const html = `${table}

<h2 id="recent">Newest releases</h2>
${recent.join("\n")}${older.length ? `\n<p><a href="${OLDER_URL}">Older releases</a></p>` : ""}`
  return bindExtArrows(classifyLinks(html))
}

// The second page's body, or "" while every release shown fits on the first
export function olderBody({ all }, links) {
  const { older } = pagesOf(all, links)
  return older.length ? bindExtArrows(classifyLinks(`<h2 id="older">Older releases</h2>\n${older.join("\n")}`)) : ""
}

// One release as its block on either page
const block = (r, links) => `<section class="kc-rel" aria-labelledby="${r.repo}-${r.version}">
<h3 id="${r.repo}-${r.version}">${esc(r.name)} ${plainOut(releaseUrl(r), r.version)}</h3>
<p class="kc-rel-date">${r.date ? longDate(r.date) : ""}</p>
${linkEntry(entryHtml(r.md, r.repo, r.tagged === false ? "main" : r.version), links)}
</section>`

// Newest first into the first page, then the second: each takes blocks up to RECENT and NOTES_BYTES, and at least one
function pagesOf(all, links) {
  let next = 0
  const fill = () => {
    const out = []
    for (let bytes = 0; next < all.length && out.length < RECENT; next++) {
      const html = block(all[next], links)
      bytes += Buffer.byteLength(html)
      if (out.length && bytes > NOTES_BYTES) break
      out.push(html)
    }
    return out
  }
  const recent = fill()
  return { recent, older: fill() }
}

export const releasesSections = [{ heading: "Current versions", key: "current" }, { heading: "Newest releases", key: "recent" }]

// The pin the deploy watch compares: every repository's newest tag, so a new release anywhere republishes the page
export const pinOf = (dir) => (existsSync(join(dir, "pin.txt")) ? readFileSync(join(dir, "pin.txt"), "utf8").trim() : "local")

// The releases page's structured data
export const releasesLd = (updated) => ({ "@type": "CollectionPage", "@id": `${SITE}${RELEASES_URL}#page`, url: `${SITE}${RELEASES_URL}`, name: "neon1 releases", inLanguage: "en-US", ...(updated ? { dateModified: updated } : {}) })
