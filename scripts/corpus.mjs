#!/usr/bin/env node

// scripts/corpus.mjs - Writes the case studies, service cards, products rows, articles list, steps and contact facts in index.html from neon1-corpus, or checks they match.
// Usage: node scripts/corpus.mjs sync|check SITE_DIR CORPUS_EXPORT [BLOG_EXPORT KNOWLEDGE_EXPORT]   (make corpus, and make corpus-check in make check)
//
// neon1-corpus holds the words, and this page shows them. CORPUS_EXPORT is a corpus bundle written by its
// tools/export.mjs --target site, from CORPUS_TAG (the newest corpus release unless the Makefile is told
// otherwise). Each generated block sits between <!-- corpus:NAME --> and <!-- /corpus:NAME -->. The committed
// copy is the last sync; every check and deploy runs make content first, so a release always carries the
// blocks of the corpus it was built from, as static HTML: nothing is fetched while someone reads the page.
// sync rewrites the blocks; check fails if a block differs from that corpus, so a hand edit here is caught.

import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { bindExtArrows, classifyLinks, caseFigure, longDate, postDay } from "./knowledge-lib.mjs"
import { stampInk } from "./ink-stamp.mjs"


const [mode, siteDir, exportDir, blogDir, knowledgeDir] = process.argv.slice(2)
if (!["sync", "check"].includes(mode) || !siteDir || !exportDir) {
  console.error("usage: node scripts/corpus.mjs sync|check SITE_DIR CORPUS_EXPORT")
  process.exit(2)
}

const manifest = JSON.parse(readFileSync(join(exportDir, "manifest.json"), "utf8"))
// One exported document by its manifest entry, and every document of a type
const doc = (entry) => JSON.parse(readFileSync(join(exportDir, entry.json), "utf8"))
const ofType = (type) => manifest.files.filter((f) => f.type === type).map(doc)

// Card text is escaped the way the rest of the page is, apostrophes included
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#x27;" }
const esc = (text) => String(text).replace(/[&<>"']/g, (c) => ESC[c])

// The corpus writes plain HTML. The page wants links out marked and opened in a new tab (links to neon1.tech itself,
// such as the free 1NEON account, become paths that open in the same tab, as in the Knowledge Center), and tables without
// thead and tbody, as its case panel styles them
// Links between corpus documents name their Markdown sources (../engagement/contact.md). On the home page the contact
// document is the contact section itself, and every other document is its Knowledge Center page (RC-C1)
const forPage = (html) =>
  bindExtArrows(html
    .replace(/<a href="(?:\.\.\/)+(?:company|engagement)\/contact\.md">/g, '<a href="#contact">')
    .replace(/<a href="(?:\.\.\/)+([a-z0-9-]+)\/([a-z0-9-]+)\.md">/g, '<a href="/knowledge/$1/$2/">')
    .replace(/<a href="(https?:[^"]+)">/g, (tag) => classifyLinks(tag))
    .replace(/<\/?(thead|tbody)>/g, "")
    .replace(/<(h[1-6]) id="[^"]*">/g, "<$1>"))

const ARROW = '<svg data-content viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg>'
// A case study's four sections, one per NEON phase: the key in the corpus, the key and the front-matter summary it
// had before neon1-corpus renamed them (so a build from an older corpus release still fills the card), and the word
// that names the phase on the card and in the opened study
const STAGES = [
  { word: "needs", was: "the-problem", short: "short_problem", old: "short_needs" },
  { word: "execute", was: "the-work", short: "short_work", old: "short_execute" },
  { word: "observe", was: "the-results", short: "short_results", old: "short_observe" },
  { word: "normalize", was: "after-handover", short: "short_after", old: "short_normalize" },
]
// The opened study is headed by the same word as the card, whatever the corpus release calls the section
const stageOf = (key) => STAGES.find((s) => s.word === key || s.was === key)
const capital = (word) => word[0].toUpperCase() + word.slice(1)



// The case panel leaves client quotes out; the home page shows one under the cases, and the case study keeps it
const withoutQuotes = (html) => html.replace(/(<p>[^<]*client's words:<\/p>)?<blockquote>[\s\S]*?<\/blockquote>/g, "")

// The kind of work, then in what capacity and when, such as "Partner engagement: As neon1, 2026". The corpus
// export (from v0.42) writes the kind's label and says "not yet confirmed" for a missing role or year, so every
// card carries its context; an older export without them shows whatever it has
const confirmed = (v) => typeof v === "string" && v.trim() !== "" && v.trim() !== "TBD"
const roleLine = (d) => {
  // Client work assumes neon1, so a neon1 or subcontracted engagement's label already says the role (Pradeep, 2026-11-15)
  const role = d.kind === "neon1" || d.kind === "partner" || d.kind === "community" ? null : d.role
  const facts = [role, d.when].filter(confirmed).join(", ")
  if (!d.kind_label) return facts
  return confirmed(role) ? `${d.kind_label}: ${facts}` : [d.kind_label, facts].filter(Boolean).join(", ")
}

// One case study card. The full story waits in a template until js/cases.js opens it
function caseCard(c) {
  const d = c.data
  if (!d.kind_label) console.warn(`corpus: case ${d.key} has no kind yet; its card shows only its role and years`)
  // How the engagement ran (a scoped project, a phased one), after the kind and year; the corpus names it from v0.55
  const role = [roleLine(d), d.engagement].filter(Boolean).join(" · ")
  const facts = Array.isArray(d.highlights) && d.highlights.length ? `<ul class="case-facts">${d.highlights.map((h) => `<li>${esc(h)}</li>`).join("")}</ul>` : ""
  // The card tells the need and the work; the figure and the opened study tell the rest
  const glance = STAGES.slice(0, 2).map((s) => `<dt>${s.word}</dt><dd>${esc(d[s.short] ?? d[s.old])}</dd>`).join("")
  const fig = caseFigure(d)
  const deep = c.sections
    .filter((s) => stageOf(s.key))
    .map((s) => `<h4>${capital(stageOf(s.key).word)}</h4>${withoutQuotes(forPage(s.html).replace(/\n/g, ""))}`)
    .join("")
  return [
    `        <article class="case reveal-on${fig ? " has-fig" : ""}" id="case-${d.key}">`,
    `          <p class="idx">${esc(`${d.client} · ${d.area}`)}</p>`,
    ...(CASE_ART[d.key] ? [`          <svg class="svc-art" viewBox="0 0 96 56" aria-hidden="true" focusable="false">${CASE_ART[d.key]}</svg>`] : []),
    `          <h3>${esc(c.title)}</h3>`,
    ...(role ? [`          <p class="role">${esc(role)}</p>`] : []),
    ...(fig ? [`          ${fig}`] : []),
    `          <dl class="glance">${glance}</dl>`,
    `          <p class="stat"><b>${esc(d.stat_key)}</b> ${esc(d.stat)}</p>`,
    `          <button class="open" type="button" data-case="${d.key}" aria-haspopup="dialog" aria-label="Open case study: ${esc(c.title)}">${ARROW}</button>`,
    `          <template class="deep">${facts}${deep}<p class="svc-next"><a href="/#contact" data-view="contact">Ask about something similar</a></p></template>`,
    `        </article>`,
  ].join("\n")
}

// A service card, from the card_ fields of its Knowledge Center page. Links in the related-work line are Markdown with
// site addresses; one to a section or card of this page (/#case-...) becomes a link within it
const inline = (text) => esc(text).replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, words, to) => `<a href="${to.startsWith("/#") ? to.slice(1) : to}">${words}</a>`)
// A small drawing on each service card, in the drawing language of "Start wherever you are": gray is what the visitor has,
// green is what the work adds. Kept here, not in the corpus, because it is the site's art, not its words
const SVC_ART = {
  software: '<rect class="have" x="2" y="6" width="92" height="44" rx="5"/><path class="have" d="M2 16H94"/><rect class="have" x="10" y="23" width="26" height="8" rx="2"/><rect class="have" x="10" y="36" width="26" height="8" rx="2"/><rect class="add fill" x="46" y="23" width="40" height="21" rx="3" pathLength="1"/><path class="add thin mid" d="M53 30H73M53 37H66" pathLength="1"/>',
  workflow: '<rect class="have" x="2" y="6" width="22" height="16" rx="4"/><rect class="have" x="37" y="34" width="22" height="16" rx="4"/><rect class="have" x="72" y="6" width="22" height="16" rx="4"/><path class="add" d="M24 14H30Q34 14 34 18V38Q34 42 37 42" pathLength="1"/><path class="add mid" d="M59 42Q62 42 62 38V18Q62 14 66 14H72" pathLength="1"/>',
  cloud: '<rect class="have dash" x="2" y="18" width="24" height="24" rx="4"/><path class="add thin" d="M32 30H50M46.5 26.5L50 30L46.5 33.5" pathLength="1"/><rect class="add fill mid" x="58" y="6" width="36" height="12" rx="3" pathLength="1"/><rect class="add fill mid" x="58" y="22" width="36" height="12" rx="3" pathLength="1"/><rect class="add fill late" x="58" y="38" width="36" height="12" rx="3" pathLength="1"/>',
  modernization: '<rect class="have dash" x="2" y="14" width="30" height="28" rx="4"/><path class="have" d="M9 22H25M9 28H21M9 34H23"/><path class="add thin" d="M38 28H56M52.5 24.5L56 28L52.5 31.5" pathLength="1"/><rect class="add fill mid" x="62" y="14" width="32" height="28" rx="4" pathLength="1"/><path class="add thin late" d="M69 22H87M69 28H83M69 34H85" pathLength="1"/>',
  networks: '<rect class="have" x="38" y="2" width="20" height="12" rx="3"/><path class="have" d="M48 14V22M14 22H82M14 22V30M48 22V30M82 22V30"/><rect class="have" x="6" y="34" width="16" height="12" rx="3"/><rect class="have" x="40" y="34" width="16" height="12" rx="3"/><rect class="have" x="74" y="34" width="16" height="12" rx="3"/><rect class="add thin" x="1" y="28" width="26" height="24" rx="5" pathLength="1"/><rect class="add thin mid" x="35" y="28" width="26" height="24" rx="5" pathLength="1"/><rect class="add thin late" x="69" y="28" width="26" height="24" rx="5" pathLength="1"/>',
  security: '<g transform="translate(-16 0)"><rect class="have" x="28" y="14" width="40" height="28" rx="4"/><path class="have" d="M35 22H61M35 28H55M35 34H58"/><rect class="add" x="18" y="4" width="60" height="48" rx="10" pathLength="1"/><circle class="add fill late" cx="78" cy="44" r="8" pathLength="1"/><path class="add thin late" d="M74.5 44L77 46.5L81.5 41.5" pathLength="1"/></g>',
  support: '<rect class="have" x="8" y="10" width="44" height="30" rx="3"/><path class="have" d="M2 46H58"/><rect class="have" x="66" y="12" width="20" height="34" rx="4"/><path class="have" d="M73 41H79"/><circle class="add fill mid" cx="52" cy="40" r="10" pathLength="1"/><path class="add late" d="M47.5 40L50.8 43.3L56.5 37" pathLength="1"/>',
}
const CASE_ART = {
  accounting: '<rect class="have" x="2" y="12" width="30" height="38" rx="3"/><rect class="have" x="12" y="5" width="30" height="38" rx="3"/><path class="have" d="M18 15H36M18 22H36M18 29H28"/><circle class="add fill mid" cx="68" cy="25" r="14" pathLength="1"/><path class="add" d="M78 35L91 49" pathLength="1"/><path class="add thin late" d="M61 25L66 30L75 20" pathLength="1"/>',
  dermatology: '<rect class="have dash" x="2" y="6" width="28" height="12" rx="3"/><rect class="have dash" x="2" y="22" width="28" height="12" rx="3"/><rect class="have dash" x="2" y="38" width="28" height="12" rx="3"/><path class="add thin" d="M36 28H52M48.5 24.5L52 28L48.5 31.5" pathLength="1"/><rect class="add fill mid" x="58" y="4" width="36" height="48" rx="5" pathLength="1"/><path class="add thin late" d="M65 16H87M65 24H87M65 32H79" pathLength="1"/><path class="add thin late" d="M80 42L83 45L89 38" pathLength="1"/>',
  business: '<rect class="have" x="2" y="4" width="26" height="12" rx="3"/><rect class="have" x="2" y="22" width="26" height="12" rx="3"/><rect class="have" x="2" y="40" width="26" height="12" rx="3"/><path class="add thin" d="M28 10H38Q44 10 44 17V23Q44 28 50 28" pathLength="1"/><path class="add thin mid" d="M28 28H50" pathLength="1"/><path class="add thin late" d="M28 46H38Q44 46 44 39V33Q44 28 50 28" pathLength="1"/><rect class="add fill mid" x="56" y="10" width="38" height="36" rx="4" pathLength="1"/><path class="add thin late" d="M63 20H87M63 28H80M63 36H84" pathLength="1"/>',
  migration: '<rect class="have dash" x="2" y="6" width="28" height="18" rx="3"/><path class="have" d="M8 15H14"/><rect class="have dash" x="2" y="32" width="28" height="18" rx="3"/><path class="have" d="M8 41H14"/><path class="add thin" d="M36 28H52M48.5 24.5L52 28L48.5 31.5" pathLength="1"/><path class="add fill mid" d="M64 42H86Q93 42 93 34Q93 27 85 27Q84 17 75 17Q66 17 65 27Q58 28 58 35Q58 42 64 42Z" pathLength="1"/><path class="add thin late" d="M69 33L74 38L84 28" pathLength="1"/>',
}
function serviceCard(s) {
  const d = s.data, id = `service-${d.card_key}`, title = esc(d.card_title || d.title)
  const facts = d.card_facts.map((f) => { const at = f.indexOf(": "); return `              <dt>${esc(f.slice(0, at))}</dt><dd>${esc(f.slice(at + 2))}</dd>` })
  return [
    `        <article class="svc reveal-on" id="${id}" aria-labelledby="${id}-h">`,
    ...(SVC_ART[d.card_key] ? [`          <svg class="svc-art" viewBox="0 0 96 56" aria-hidden="true" focusable="false">${SVC_ART[d.card_key]}</svg>`] : []),
    `          <h3 id="${id}-h">${title}</h3>`,
    `          <p class="svc-line">${esc(d.card_line)}</p>`,
    `          <ul class="svc-when">`,
    ...d.card_when.map((w) => `            <li>${esc(w)}</li>`),
    `          </ul>`,
    `          <p class="svc-cue">details</p>`,
    `          <button class="open" type="button" data-case="${id}" aria-haspopup="dialog" aria-label="Open service: ${title}">${ARROW}</button>`,
    `          <template class="deep">`,
    `            <dl class="svc-facts">`,
    ...facts,
    `              <dt>Related work</dt><dd>${inline(d.card_related)}</dd>`,
    `            </dl>`,
    `            <p class="svc-next link-row"><a href="/knowledge/guides/${d.id.replace(/^guides-/, "")}/">full description</a><span class="sep" aria-hidden="true">\\</span><a href="/#contact" data-view="contact">${esc(d.card_cta.charAt(0).toLowerCase() + d.card_cta.slice(1))}</a></p>`,
    `          </template>`,
    `        </article>`,
  ].join("\n")
}

// Every exported document, for the blocks that read fields from more than one type
const docs = manifest.files.map(doc)
// Markdown links in a landing field. A link out is marked and opens in a new tab, with its last word bound to the arrow
const extLink = (words, to) => { const at = words.lastIndexOf(" ") + 1; return `<a class="ext" href="${to}" target="_blank" rel="noopener">${words.slice(0, at)}<span class="ext-end">${words.slice(at)}</span></a>` }
const prose = (text) => esc(text).replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, words, to) => (/^https?:/.test(to) ? extLink(words, to) : `<a href="${to}">${words}</a>`))

// A products row. The version stays with each repository's release, so the one already on the page is kept. A repository
// with no release yet shows its license alone
const page0 = readFileSync(join(siteDir, "index.html"), "utf8")
const versionOf = (repo) => (page0.match(new RegExp(`github\\.com/neon1llc/${repo}"[^\\n]*?<p class="state" data-v="(v\\d+\\.\\d+\\.\\d+)"`)) || [])[1]
// What each repository stands on, from repo_uses: "name | Uses | repo, repo"
const uses = new Map(docs.flatMap((x) => x.data.repo_uses || []).map((u) => u.split(" | ")).map(([repo, verb, on]) => [repo, { verb, on: on.split(", ") }]))
const listed = new Intl.ListFormat("en", { type: "conjunction" })
function repoRows(group) {
  const rows = []
  for (const { data: d } of docs) {
    if (d.row_repo && d.row_group === group) rows.push({ order: d.row_order, repo: d.row_repo, name: d.row_name, license: d.row_license, line: d.row_line, link: d.row_link })
    for (const r of d.repo_rows || []) {
      const [g, order, repo, name, license, ...line] = r.split(" | ")
      if (g === group) rows.push({ order: Number(order), repo, name, license, line: line.join(" | ") })
    }
  }
  if (!rows.length) return null
  const above = new Map()
  return rows.sort((a, b) => a.order - b.order).map((r) => {
    const version = versionOf(r.repo), on = uses.get(r.repo)
    // The rows tell how neon1 is built, so one can only stand on what the reader has already met
    const early = on?.on.find((x) => !above.has(x))
    if (early) { console.error(`corpus: ${r.repo} uses ${early}, which is not in a row above it; fix the order or repo_uses`); process.exit(1) }
    above.set(r.repo, r.name)
    // A product whose code is private opens on this site instead (row_link)
    // A name with hyphens stays in one piece at a line's end
    const base = on ? ` <span class="uses">${esc(on.verb)} ${listed.format(on.on.map((x) => `<span class="nw">${esc(above.get(x))}</span>`))}.</span>` : ""
    return `          <div class="row repo" id="repo-${r.repo}"><h3>${r.link ? `<a href="${r.link}">${esc(r.name)}</a>` : extLink(esc(r.name), `https://github.com/neon1llc/${r.repo}`)}</h3><p class="state"${version ? ` data-v="${version}"` : ""}><span class="lic">${esc(r.license)}</span></p><p>${esc(r.line)}${base}</p></div>`
  }).join("\n")
}

const CLIENT_KINDS = new Set(["neon1", "partner"])

const BLOCKS = {
  // The home page's work is client work only: neon1's own engagements and partner subcontracts. Community,
  // founder, and demonstration studies stay in the Knowledge Center (2026-12-04)
  "case-studies": () =>
    ofType("case-study")
      .filter((c) => c.data.consumers.includes("site") && CLIENT_KINDS.has(c.data.kind))
      .sort((a, b) => a.data.order - b.data.order)
      .map(caseCard)
      .join("\n"),
  // Work outside client engagements, listed under the cases: community education and what came before neon1. Each
  // row is a case study's other_ fields, a title with its dates and kind, and opens its Knowledge Center page, or the address in
  // other_link. An older corpus leaves the rows as they are
  "other-work": () => {
    const rows = ofType("case-study")
      .filter((c) => c.data.consumers.includes("site") && !CLIENT_KINDS.has(c.data.kind) && c.data.other_line)
      .sort((a, b) => a.data.other_order - b.data.other_order)
    return rows.length
      ? rows.map((c) => {
          const slug = c.source.replace(/^corpus\//, "").replace(/\.md$/, "")
          const to = c.data.other_link ?? `/knowledge/${slug}/`
          return `          <li class="o-row"><a href="${to}">${esc(c.title)}</a><span class="o-meta">${esc(c.data.other_when)} · <span class="lic">${esc(c.data.role || c.data.kind_label)}</span></span></li>`
        }).join("\n")
      : null
  },
  // The products list, a block per group, from the product pages' row_ fields and the rows of repositories with no page
  "repos-tools": () => repoRows("tools"),
  "repos-guides": () => repoRows("guides"),
  // Articles: the posts and guides the corpus places here (landing_read), in that order, each a row like other work's, with its
  // type and its day: a guide's first publish date, and the day a post stands on in the blog (postDay), so the two lists agree.
  // Without the blog and knowledge exports (an older Makefile), or from a release that places none, the committed rows stay
  articles: () => {
    const bundle = (dir) => (dir && existsSync(join(dir, "manifest.json")) ? JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")).files.map((f) => ({ ...f, doc: JSON.parse(readFileSync(join(dir, f.json), "utf8")) })) : null)
    const posts = bundle(blogDir), kc = bundle(knowledgeDir)
    if (!posts || !kc) return null
    const all = new Map([...posts, ...kc].filter((f) => f.doc.data.landing_read && f.doc.data.status === "adopted").map((f) => [f.source, f]))
    return [...all.values()].sort((a, b) => a.doc.data.landing_read - b.doc.data.landing_read).map((f) => {
      const blog = f.source.startsWith("corpus/blog/"), to = f.source.replace(/^corpus\//, "").replace(/\.md$/, "")
      const day = blog ? postDay(f.doc.data) : f.doc.data.created
      return `          <li class="o-row"><a href="${blog ? "/" : "/knowledge/"}${to}/">${esc(f.title)}</a><span class="o-meta"><span class="lic">${blog ? "Blog" : "Guide"}</span> • <time datetime="${day}">${longDate(day)}</time></span></li>`
    }).join("\n") || null
  },
  // A client's words, beside the cases: the first client case study carrying a quote approved in writing, linked to its page
  quote: () => {
    const c = ofType("case-study").filter((x) => x.data.quote && x.data.quote_by && CLIENT_KINDS.has(x.data.kind)).sort((a, b) => a.data.order - b.data.order)[0]
    if (!c) return null
    const slug = c.source.replace(/^corpus\//, "").replace(/\.md$/, "")
    return [
      `        <blockquote><p>\u201c${esc(c.data.quote)}\u201d</p></blockquote>`,
      `        <figcaption>${esc(c.data.quote_by)}, on the <a href="/knowledge/${slug}/">${esc(c.title.toLowerCase())}</a></figcaption>`,
    ].join("\n")
  },
  // The three steps from the first call to the work, from the Contact page: a title, then its line with any links
  steps: () => {
    const d = docs.find((x) => x.data.landing_steps)
    return d ? d.data.landing_steps.map((t, n) => { const at = t.indexOf(": "); return `          <li class="step" id="step-${n + 1}"><h3>${esc(t.slice(0, at))}</h3><p>${prose(t.slice(at + 2))}</p></li>` }).join("\n") : null
  },
  // One fact per line, no separator characters. Neighbouring facts that are only a link each share a line (the "then" row's three), so they sit together where they fit
  fit: () => {
    const d = docs.find((x) => x.data.landing_fit)
    const group = (html) => html.reduce((out, h) => {
      const only = /^<a [^>]*>.*<\/a>$/.test(h) && h.split("<a ").length === 2
      if (only && out.at(-1)?.links) out.at(-1).items.push(h)
      else out.push({ links: only, items: [h] })
      return out
    }, []).map((g) => (g.links ? `<span class="fact fact-links">${g.items.join(" ")}</span>` : `<span class="fact">${g.items[0]}</span>`)).join("")
    return d ? d.data.landing_fit.map((f) => { const at = f.indexOf(": "); return `        <div><dt>${esc(f.slice(0, at))}</dt><dd>${group(f.slice(at + 2).split(" \\ ").map(prose))}</dd></div>` }).join("\n") : null
  },
  // The service cards, one per Knowledge Center service page that carries card fields. A corpus release from before
  // those fields leaves the committed cards as they are
  services: () => {
    const cards = ofType("guide").filter((g) => g.data.card_key && g.data.consumers.includes("site")).sort((a, b) => a.data.card_order - b.data.card_order)
    return cards.length ? cards.map(serviceCard).join("\n") : null
  },
}



const file = join(siteDir, "index.html")
const page = readFileSync(file, "utf8")
let next = page
const stale = []
// Blocks are built without the icon marks, so they're compared without them and stamped as they're written
const unmarked = (html) => html.replace(/\s+data-ink(-mid)?="[^"]*"/g, "")
for (const [name, build] of Object.entries(BLOCKS)) {
  const re = new RegExp(`(<!-- corpus:${name} [^>]*-->\\n)[\\s\\S]*?(\\n *<!-- /corpus:${name} -->)`)
  if (!re.test(next)) {
    console.error(`corpus: ${file} has no <!-- corpus:${name} --> block`)
    process.exit(1)
  }
  const built = build()
  if (built === null) continue
  const updated = next.replace(re, (_, open, close) => open + built + close)
  if (unmarked(updated) !== unmarked(next)) stale.push(name)
  next = updated
}

if (mode === "sync") {
  const marked = stampInk(next)
  if (marked !== page) writeFileSync(file, marked)
  console.log(stale.length ? `corpus: rewrote ${stale.join(", ")} from ${manifest.digest.slice(0, 19)}` : "corpus: already matches")
} else if (stale.length) {
  console.error(`corpus: ${stale.join(", ")} in index.html differ from the corpus. Edit neon1-corpus, then run make corpus`)
  process.exit(1)
} else console.log(`corpus: generated blocks match ${manifest.digest.slice(0, 19)}`)
