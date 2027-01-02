// scripts/knowledge-lib.mjs - What the Knowledge Center pages and their PDFs share: where each corpus document
// lives on the site, and how its links are pointed at those places.
//
// The corpus export (tools/export.mjs --target knowledge) has already turned every document into HTML, so
// nothing here parses Markdown. This module only decides addresses.

import { readFileSync } from "node:fs"
import { join, posix } from "node:path"
import { formFields } from "./forms-lib.mjs"


export const SITE = "https://neon1.tech"
export const BASE = "/knowledge/"
export const CORPUS_BLOB = "https://github.com/neon1llc/neon1-corpus/blob/main/"

// Escapes text for HTML written by hand
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#x27;" }
export const esc = (text) => String(text ?? "").replace(/[&<>"']/g, (c) => ESC[c])

// Text of an HTML fragment: tags go (repeated until none are left, so a split tag can't survive), each becomes gap,
// and entities decode with &amp; last so "&amp;lt;" stays "&lt;". Whitespace is left for the caller
const ENTITY = { "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#x27;": "'", "&#39;": "'", "&nbsp;": " " }
export function htmlText(html, gap = "") {
  let text = String(html ?? ""), last
  do { last = text; text = text.replace(/<[^>]+>/g, gap) } while (text !== last)
  return text.replace(/&(lt|gt|quot|#x27|#39|nbsp);/g, (e) => ENTITY[e]).replace(/&amp;/g, "&")
}

// Words a section's ids may start with, so "policy-privacy" on the policies shelf becomes /knowledge/policies/privacy/
const PREFIXES = {
  policies: ["policies-", "policy-"],
  products: ["products-", "product-"],
  "case-studies": ["case-studies-", "case-"],
  // The shelf took documents from company, services, and policies, keeping their ids, so those prefixes still give the short address
  engagement: ["engagement-", "company-", "policy-"],
}
export function slugOf(id, section) {
  for (const p of PREFIXES[section] ?? [`${section}-`]) if (id.startsWith(p) && id.length > p.length) return id.slice(p.length)
  return id
}


// The whole export: the manifest, every document with its address, and lookups by id and by corpus path
export function load(exportDir) {
  const manifest = JSON.parse(readFileSync(join(exportDir, "manifest.json"), "utf8"))
  // The corpus lists each shelf's documents by id, in card order. An older corpus release has no lists, and there a
  // document's folder is its shelf
  const shelfOf = new Map(Object.entries(manifest.shelves).flatMap(([key, s]) => (s.docs ?? []).map((id) => [id, key])))
  const docs = manifest.files.map((entry) => {
    const doc = JSON.parse(readFileSync(join(exportDir, entry.json), "utf8"))
    const slug = slugOf(doc.id, doc.section)
    const dir = `${BASE}${doc.section}/${slug}/`
    const pdf = doc.data.pdf ? `${dir}neon1-${slug}.pdf` : null
    return { ...doc, shelf: shelfOf.get(doc.id) ?? doc.section, slug, url: dir, pdf }
  })
  const byId = new Map(docs.map((d) => [d.id, d]))
  const bySource = new Map(docs.map((d) => [d.source, d]))
  const shelves = Object.entries(manifest.shelves).map(([key, s]) => {
    const on = docs.filter((d) => d.shelf === key)
    if (s.docs) on.sort((a, b) => s.docs.indexOf(a.id) - s.docs.indexOf(b.id))
    return { key, ...s, url: `${BASE}#${key}`, docs: on }
  })
  // Shelves in their groups, resources first, in the order the corpus gives
  const groups = Object.entries(manifest.groups ?? {}).map(([key, g]) => ({ key, ...g, shelves: shelves.filter((s) => s.group === key) })).filter((g) => g.shelves.length)
  return { manifest, docs, byId, bySource, shelves, groups }
}


// Points every relative link in a document's HTML at its page in the Knowledge Center, or at the corpus on
// GitHub when the document isn't shown here. absolute: true writes full URLs, for PDFs that travel on their own
export function relink(html, doc, { bySource }, { absolute = false } = {}) {
  const from = posix.dirname(doc.source)
  const fixedPaths = { "/#projects": "/#cases", "https://neon1.tech/#projects": "/#cases", "https://www.neon1.tech/#projects": "/#cases", "/knowledge/company/history/": "/knowledge/case-studies/where-neon1-started/" }
  return html.replace(/href="([^"]+)"/g, (whole, href) => {
    if (fixedPaths[href]) return `href="${fixedPaths[href]}"`
    if (/^[a-z]+:/i.test(href) || href.startsWith("#") || href.startsWith("/")) return whole
    const [path, hash] = href.split("#")
    const target = posix.normalize(posix.join(from, path))
    const page = bySource.get(target)
    const url = page ? (absolute ? SITE : "") + page.url : CORPUS_BLOB + target
    return `href="${url}${hash ? `#${hash}` : ""}"`
  })
}


// "2026-11-09" as "November 9, 2026", the way the site writes dates
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
export function longDate(iso) {
  const [y, m, d] = String(iso).split("-").map(Number)
  return y && m && d ? `${MONTHS[m - 1]} ${d}, ${y}` : String(iso ?? "")
}

// The day a post stands on, wherever it is listed (the blog, its timeline, the home page's articles): the day it's about (about_on),
// one post to a day. A post from a corpus release without it stands on its publication day
export const postDay = (data) => data.about_on ?? data.public_on ?? data.created

// The label for a document's type, as a reader would say it
export const TYPE_LABELS = {
  page: "Page", standard: "Standard", guide: "Guide", policy: "Policy", template: "Template", form: "Form",
  example: "Filled-out example", faq: "Questions", "case-study": "Case study", comparison: "Comparison", directive: "Directive",
}


// ---- Body repair, done once here so the page and the PDF agree ----

// Text of some HTML, spaces collapsed and lowercased, for comparing headings
const plain = (s) => htmlText(s).replace(/\s+/g, " ").trim().toLowerCase()

// The page's own heading is the generated title, so a body <h1> that repeats it is dropped (even when a callout comes
// first), and any other body <h1> becomes an <h2>. The document then has exactly one H1.
export function singleH1(html, title) {
  const want = plain(title)
  return html
    .replace(/<h1\b[^>]*>([\s\S]*?)<\/h1>\s*/g, (whole, inner) => (plain(inner) === want ? "" : whole))
    .replace(/<h1\b([^>]*)>([\s\S]*?)<\/h1>/g, "<h2$1>$2</h2>")
}

// Links to this site's own origin are internal: written as paths so they open in the same tab. Other http(s)
// links are marked external and open in a new tab. mailto: and the like are left alone.
const SAME_ORIGIN = /^https?:\/\/(?:www\.)?neon1\.tech(?=[/?#]|$)/i
export function classifyLinks(html) {
  return html
    .replace(/<a href="(https?:[^"]+)">/g, (whole, href) => {
      if (SAME_ORIGIN.test(href)) return `<a href="${href.replace(SAME_ORIGIN, "") || "/"}">`
      return `<a class="ext" href="${href}" target="_blank" rel="noopener">`
    })
    // An address or a number opens the reader's own mail or phone app, in place, and is marked like any outbound link
    .replace(/<a href="((?:mailto|tel):[^"]+)">/g, (whole, href) => `<a class="ext" href="${href}">`)
}

// Mark links that leave neon1.tech while keeping their absolute addresses for printed copies
export function classifyPdfLinks(html) {
  return html.replace(/<a\b([^>]*\bhref="([^"]+)"[^>]*)>/g, (whole, attrs, href) => {
    if (!/^(?:https?:|mailto:|tel:)/i.test(href) || SAME_ORIGIN.test(href)) return whole
    const classes = attrs.match(/\bclass="([^"]*)"/)
    if (classes) return whole.replace(classes[0], `class="${classes[1].split(/\s+/).includes("ext") ? classes[1] : `${classes[1]} ext`}"`)
    return `<a class="ext"${attrs}>`
  })
}

// An outbound link's arrow is drawn after its last word, and that word and the arrow never part at a line
// break: the last word goes in a nowrap span that carries the arrow (css/frame.css a.ext .ext-end). The rest
// of a long link still wraps normally. Already-bound links are left as they are
export function bindExtArrows(html) {
  return html.replace(/(<a\b(?=[^>]*\bclass="[^"]*\bext\b[^"]*")[^>]*>)([\s\S]*?)(<\/a>)/g, (whole, open, inner, close) => {
    if (inner.includes('class="ext-end"')) return whole
    // The last run of text outside any tag, split at its last space; a link ending in markup binds whole
    const m = /^([\s\S]*\s)?([^\s<>]+)$/.exec(inner)
    if (!m) return `${open}<span class="ext-end">${inner}</span>${close}`
    // A long last word (a pasted address, say) keeps only its last few letters with the arrow, so it can still wrap
    const [lead, word] = [m[1] ?? "", m[2]]
    if (word.length > 20 && !/&/.test(word.slice(-8))) return `${open}${lead}${word.slice(0, -4)}<span class="ext-end">${word.slice(-4)}</span>${close}`
    return `${open}${lead}<span class="ext-end">${word}</span>${close}`
  })
}

// A document's body as the web page shows it
// Checkboxes in forms, templates, and examples are printed marks, not controls: the page saves nothing, so
// they show their state without taking focus or clicks (AS-08). Fill in a downloaded or printed copy
export function staticChecks(html) {
  return html.replace(/<input type="checkbox"( checked)?>/g, (whole, on) => `<input type="checkbox"${on ?? ""} disabled>`)
}

// A form's short name (W-2, W-12s) stays on one line: a browser may otherwise end the line at its hyphen
export function keepCodes(html) {
  return html.replace(/<(svg|pre|script|style)\b[\s\S]*?<\/\1>|<[^>]*>|\b[A-Z]{1,3}-\d{1,3}[a-z]?\b/g, (part) => (part[0] === "<" ? part : `<span class="kc-code">${part}</span>`))
}

// A document's body as the page shows it: one H1, form fields, site links, classified links, kept arrows, and labeled cells
export function pageBody(doc, corpus) {
  return keepCodes(labelCells(bindExtArrows(staticChecks(classifyLinks(relink(formFields(singleH1(doc.html, doc.title)), doc, corpus))))))
}

// A table of three or more columns stacks each row on a phone (css/knowledge.css): the first cell is the row's title and every other
// cell carries its column's name, written here since a stylesheet cannot read it. Comparison tables draw their own phone layout.
// A table whose cells are all short fits a phone as it is, and is easier to compare that way
const SHORT_CELL = 26
// A column that only describes the row (best for, what it covers) is marked data-plain: under the title its value says so by itself
const PLAIN = /^(best for|who|kind|work|document|what i did|what it(['\u2019]s for| covers| keeps| means| did| holds| does\b.*))$/i
export function labelCells(html) {
  return html.replace(/<table(?![^>]*\bcompare\b)[^>]*>[\s\S]*?<\/table>/g, (table) => {
    const head = /<thead[^>]*>([\s\S]*?)<\/thead>/.exec(table)
    if (!head) return table
    const heads = [...head[1].matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)]
      .map((m) => htmlText(m[1]).replace(/\s+/g, " ").trim())
    if (heads.length < 3) return table
    const cells = [...table.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map((m) => htmlText(m[1]).trim())
    if (heads.length === 3 && cells.every((c) => c.length <= SHORT_CELL)) return table.replace(/^<table/, '<table class="fits"')
    return table.replace(/<tr\b[^>]*>[\s\S]*?<\/tr>/g, (row) => {
      if (/<th\b/.test(row)) return row
      let i = -1
      return row.replace(/<td\b([^>]*)>/g, (whole, attrs) => (++i > 0 && heads[i] ? `<td${attrs} data-label="${esc(heads[i])}"${PLAIN.test(heads[i]) ? " data-plain" : ""}>` : whole))
    })
  })
}

// Counts and the PDF claim, read from the documents so no sentence can say more than the manifest does
export function catalogFacts(docs) {
  const count = docs.length
  const pdfs = docs.filter((d) => d.pdf).length
  const pdfClaim = pdfs === 0 ? "" : `${pdfs} with a PDF to download`
  return { count, pdfs, pdfClaim, summary: `${count} documents${pdfClaim ? `, ${pdfClaim}` : ""}` }
}


// A case's figure: the result drawn, before then after. The landing's card and the head of the case's Knowledge Center page
// both draw it from here, and css/frame.css styles it. Each row is "value | part | part". When both rows have one numeric part,
// the parts are amounts and each bar is its share of the larger one, so the picture is to scale; otherwise the parts are words,
// drawn as equal blocks across the track. The bar's width is an attribute, since the page's policy allows no inline style.
// figure_link rings the after blocks as one whole and leads a dashed line to a word. Several blocks that became one are marked data-merge.
// A case without it (an older corpus release) has no figure
const NUM = /^\d+(\.\d+)?$/
export function caseFigure(d) {
  if (!Array.isArray(d.figure) || d.figure.length !== 2 || !d.figure_label) return null
  const rows = d.figure.map((r) => r.split(" | ").map((x) => x.trim()))
  const amounts = rows.every((r) => r.length === 2 && NUM.test(r[1]))
  const top = amounts ? Math.max(...rows.map((r) => Number(r[1]))) : 0
  // A row's track: a bar sized against the larger amount, or the row's words as blocks
  const track = ([, ...parts]) => amounts
    ? `<svg class="fig-bar" width="${Math.round((Number(parts[0]) / top) * 10000) / 100}%" height="10" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true" focusable="false"></svg>`
    : parts.map((w) => `<span class="fig-block"><span>${esc(w)}</span></span>`).join("")
  const merges = !amounts && rows[0].length > 2 && rows[1].length === 2
  // A ring drawn around the merged result, and one before or after row
  const ringed = (html) => `<span class="fig-ring"><svg aria-hidden="true" focusable="false"><rect width="100%" height="100%" rx="14" pathLength="1"/></svg>${html}</span><span class="fig-link">${esc(d.figure_link)}</span>`
  const row = (r, kind) => `<div class="fig-row is-${kind}"><span class="fig-v">${esc(r[0])}</span><span class="fig-track${amounts ? "" : " is-words"}">${kind === "after" && d.figure_link && !amounts ? ringed(track(r)) : track(r)}</span></div>`
  return `<div class="case-fig"${merges ? " data-merge" : ""}><p class="fig-label">${esc(d.figure_label)}</p>${row(rows[0], "before")}${row(rows[1], "after")}</div>`
}


// ---- Search index ----

// A section's HTML as plain text for searching and previews, one line for each paragraph, list item, or table row, so a result can show
// the line above and below the one it found
export function htmlToLines(html) {
  // Buttons, forms, and a diagram's link are controls, not content: a preview should never read "Print Download"
  const plain = String(html).replace(/<p class="diagram-open">[\s\S]*?<\/p>/g, " ").replace(/<(button|form|script|style|svg)\b[\s\S]*?<\/\1>/gi, " ")
  // The page's own line breaks mean nothing; the ends of blocks do. Cells of a row are set apart by a middle dot
  const lines = plain.replace(/\s+/g, " ").replace(/<\/t[dh]>\s*(?=<t[dh]\b)/g, " \u00b7 ").replace(/<\/?(p|li|ul|ol|h[1-6]|tr|table|aside|div|blockquote|figure|figcaption|dt|dd|pre)\b[^>]*>|<br\b[^>]*>/g, "\n")
  return htmlText(lines).replace(/_{2,}/g, "\u2026").replace(/[*_`]/g, "").split("\n")
    // A row's empty cells, blanks to fill in, leave no dots behind
    .map((l) => l.split(" \u00b7 ").map((c) => c.replace(/\s+/g, " ").trim()).filter((c) => c && c !== "\u00b7").join(" \u00b7 ")).filter(Boolean).join("\n")
}
export const htmlToText = (html) => htmlToLines(html).replace(/\n/g, " ")

// One small JSON file the browser fetches on first use: for each document its title, summary, shelf, and sections
// as plain text with the anchor each heading has on the page. Matching, weights, and synonyms live in the
// browser module (js/search-core.js), so the file holds only text. The blog writes its own the same way (scripts/blog.mjs)
export const indexEntry = ({ url, title, summary, shelf, type, draft, sections }) => ({
  u: url, t: title, s: summary, sh: shelf, ty: type, ...(draft ? { dr: 1 } : {}),
  // [anchor id, heading, text]; the lead has no heading. Citations say where a method comes from, not what a
  // document is about, so a Sources section stays out of search
  k: sections.filter((x) => x.heading !== "Sources").flatMap((x) => [...subsections(x)]).filter((x) => x[2] || x[1]),
})
export function searchIndex(corpus, home = "") {
  const cards = homeCards(home).map((c) => ({ u: `/#${c.id}`, t: c.title, s: c.text.slice(0, 160), sh: "Home page", ty: "Page", k: [["", "", c.text]] }))
  return { v: 2, docs: [...cards, ...corpus.docs.map((d) => indexEntry({ ...d, shelf: corpus.manifest.shelves[d.shelf].label, type: TYPE_LABELS[d.type] ?? d.type }))] }
}

// The home page's cards, so a search finds them and lands on them (js/land.js). Ids are fixed in index.html or
// written by scripts/corpus.mjs, never taken from a card's words. Each card is its own search document
const HOME_CARD = /<(article|details|div)\b[^>]*\sid="((?:service|product|products|repo)-(?![\w-]*-h")[\w.-]+|other-work)"[^>]*>/g
export function homeCards(html) {
  return [...html.matchAll(HOME_CARD)].map((m) => {
    // The element's own end: count this tag's openings and closings from its start
    const tags = new RegExp(`<(/?)${m[1]}\\b[^>]*>`, "g")
    tags.lastIndex = m.index
    let depth = 0, t
    while ((t = tags.exec(html))) if ((depth += t[1] ? -1 : 1) === 0) break
    const inner = html.slice(m.index, t ? tags.lastIndex : html.length).replace(/<svg\b.*?<\/svg>|<!--.*?-->/gs, "")
    const words = (part) => htmlText(part, " ").replace(/\s+/g, " ").trim()
    const title = words(inner.match(m[1] === "details" ? /<summary>(.*?)<\/summary>/s : /<h3[^>]*>(.*?)<\/h3>|class="prod-name"[^>]*>(.*?)<\/a>/s)?.slice(1).find(Boolean) ?? "")
    const text = words(inner)
    return { id: m[2], title: m[2].startsWith("products-") ? `Open source: ${title}` : title, text }
  }).filter((c) => c.title)
}

// A section as search entries: its own text, then each H3 (a question in an FAQ) as an entry with the H3's own anchor,
// so a result links to the answer and not to the top of a long section
function* subsections(x) {
  const parts = x.html.split(/<h3 id="([^"]+)"[^>]*>(.*?)<\/h3>/s)
  yield [x.heading ? x.key : "", x.heading || "", htmlToLines(parts[0])]
  for (let i = 1; i < parts.length; i += 3) yield [parts[i], htmlToText(parts[i + 1]), htmlToLines(parts[i + 2])]
}


// Shelves that joined another, by the shelf their address opens now, so a saved link to /knowledge/#guides still lands
export const OLD_SHELVES = { guides: "security", landscape: "technology", forms: "templates", faq: "engagement", standards: "company" }

// Four ways in for someone who doesn't know the library's shelves yet, with documents chosen by id
export const TASK_PATHS = [
  { key: "considering", title: "Considering a project", blurb: "Before a first call or a purchase.",
    ids: ["company-contact", "guides-before-you-buy", "case-security-for-non-security-people"] },
  { key: "recurring", title: "Fixing a recurring problem", blurb: "The same thing keeps going wrong.",
    ids: ["guides-backups-you-can-trust", "guides-use-case-security-awareness"] },
  { key: "using", title: "Using 1NEON", blurb: "Portal answers, and what it is.",
    ids: ["faq-1neon-help", "product-1neon"] },
  { key: "diligence", title: "Technical due diligence", blurb: "How data is handled, what is recorded, and how security issues are reported.",
    ids: ["policy-privacy", "company-publishing-client-work", "policy-security"] },
]


// A bold label and the blank after it travel as one unit, so a line break never strands a date's blank on the next line
const BLANK = '<span class="blank"[^>]*></span>'
export const keepFields = (html) => html.replace(new RegExp(`(<strong>[^<]*</strong>)\\s*(${BLANK})`, "g"), '<span class="field">$1 $2</span>')


// Templates, forms, and the examples that fill them may be completed and reused; the blank is not for republishing.
// Other document types keep only the CC BY-ND credit line
export const FILL_NOTE = "You may fill in, adapt, and share completed copies of this template for your own work, with or without credit. Please don't republish the blank template as your own."
export const fillNote = (doc) => (["template", "form", "example"].includes(doc.type) ? FILL_NOTE : "")


// A section of one document that still prints as a PDF of its own. The blank services agreement lives inside the
// Service agreement page (corpus redesign/kc), but a client who signs on paper still needs it as its own document
// with a page-by-page Initials footer, so it is printed from that section as it was before it moved: its subheadings
// back at the top level, under its own title, edition, and address. The edition and date are the blank form's
// own: the corpus page names them (form_edition, form_updated), and its check raises them whenever the form's words change.
// The ones here are for a corpus release from before it did.
export const PDF_SECTIONS = [{
  from: "policy-service-agreement", start: "the-blank-agreement-template", end: "partner-responsibilities",
  id: "templates-services-agreement", slug: "services-agreement", section: "templates", type: "template",
  title: "Services agreement",
  summary: "The short agreement a client and neon1 sign once, before any paid work: how work is agreed, paid for, accepted, owned, and ended.",
  edition: "2.2", created: "2025-09-16", updated: "2026-11-27", label: "Blank agreement (PDF)",
}]

// The documents PDF_SECTIONS describe, each shaped like a corpus document so the printer treats it like one
export function pdfSections(corpus) {
  return PDF_SECTIONS.flatMap((s) => {
    const parent = corpus.byId.get(s.from)
    if (!parent) return []
    const at = parent.html.indexOf(`<h2 id="${s.start}">`)
    const to = parent.html.indexOf(`<h2 id="${s.end}">`)
    if (at < 0) return []
    if (to < at) throw new Error(`knowledge: ${s.from} has no section ${s.start} before ${s.end}`)
    const html = parent.html.slice(at, to).replace(/^<h2 id="[^"]*">[\s\S]*?<\/h2>\s*/, "").replace(/<(\/?)h3\b/g, "<$1h2")
    const dir = `${BASE}${s.section}/${s.slug}/`
    return [{
      ...parent, id: s.id, section: s.section, type: s.type, title: s.title, summary: s.summary, shortHtml: [], sections: [],
      html, slug: s.slug, url: dir, pdf: `${dir}neon1-${s.slug}.pdf`, pdfOnly: true, from: parent,
      data: { ...parent.data, edition: parent.data.form_edition ?? s.edition, created: s.created, updated: parent.data.form_updated ?? s.updated, pdf: true, featured: false },
    }]
  })
}
