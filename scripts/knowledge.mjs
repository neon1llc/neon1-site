#!/usr/bin/env node

// scripts/knowledge.mjs - Writes the Knowledge Center (/knowledge/) from neon1-corpus, or checks it matches.
// Usage: node scripts/knowledge.mjs sync|check SITE_DIR CORPUS_EXPORT [BLOG_EXPORT] [RELEASES_DIR]   (make knowledge, and make knowledge-check)
//
// CORPUS_EXPORT is the corpus's knowledge bundle (tools/export.mjs --target knowledge) from CORPUS_TAG, the newest
// corpus release unless the Makefile is told otherwise. Every document becomes /knowledge/<shelf>/<slug>/index.html,
// and the shelves and search live at /knowledge/index.html. The folder is built, never committed: make content
// writes it before checks and deploys, so each release carries static pages from one corpus release, and
// /knowledge/corpus.json names that release for the deploy job's watch. The bar and footer come from index.html's
// frame blocks, so they match every other page. sync rewrites the folder; check fails if anything differs.
// PDFs are not written here: scripts/knowledge-pdf.mjs prints them in the deploy job. RELEASES_DIR, from
// scripts/releases.sh, adds /knowledge/releases/: every product's releases from its changelog (scripts/releases-lib.mjs).

import { readFileSync, readdirSync, existsSync } from "node:fs"
import { place, sagaStrip } from "./saga-strip.mjs"
import { sheetBody, letterLogo, kindOf, footText, INITIALED } from "./doc-page.mjs"
import { sheetCss } from "./sheet-css.mjs"
import { join } from "node:path"
import { load, caseFigure, keepCodes, pageBody, labelCells, relink, classifyLinks, bindExtArrows, fillNote, TASK_PATHS, OLD_SHELVES, PDF_SECTIONS, searchIndex, esc, htmlText, longDate, TYPE_LABELS, SITE, BASE, slugOf } from "./knowledge-lib.mjs"
import { gather, releasesBody, olderBody, releasesSections, releasesLd, pinOf, RELEASES_URL, OLDER_URL } from "./releases-lib.mjs"
import { linkIndex, checkGithubLinks } from "./release-links.mjs"
import { releaseItems, docItems, externalItems, feedBody, whatsNewLd, monthLabel, WHATS_NEW_URL } from "./whats-new-lib.mjs"
import { searchBox, homeFrame, page as page_, ORG, WEBSITE, LICENSE, OG_IMAGE, crumbs, band, card as cardOf, CORPUS_LINK, rights, dateFacts, docMain, sectionBar, sitemapWith, syncFolder } from "./page-shell.mjs"


// BLOG_EXPORT, the corpus's blog bundle, adds the blog's posts to llms.txt, which this script writes whole
const [mode, siteDir, exportDir, blogDir, releasesDir] = process.argv.slice(2)
if (!["sync", "check"].includes(mode) || !siteDir || !exportDir) {
  console.error("usage: node scripts/knowledge.mjs sync|check SITE_DIR CORPUS_EXPORT [BLOG_EXPORT] [RELEASES_DIR]")
  process.exit(2)
}

const corpus = load(exportDir)
// Filled-in examples aren't pages of their own: each is an Example button on its blank form or template that opens the
// example's PDF, and a link to an example anywhere opens that PDF too. The old addresses open the PDF (moved(), below)
const EXAMPLES = corpus.docs.filter((d) => d.type === "example" && d.pdf && corpus.byId.has(d.data.example_of))
const exampleIds = new Set(EXAMPLES.map((d) => d.id))
corpus.docs = corpus.docs.filter((d) => !exampleIds.has(d.id))
// An unlisted document (listed: false in the corpus) keeps its page at its address, for links from other pages,
// email, 1NEON, and agreements. It leaves every list: the shelves, the sitemap, llms.txt, and read next,
// and its page asks search engines not to index it. Unlisted is not private
const isListed = (d) => d.data.listed !== false
const everyDoc = corpus.docs
corpus.docs = corpus.docs.filter(isListed)
for (const s of corpus.shelves) s.docs = s.docs.filter((d) => !exampleIds.has(d.id) && isListed(d))
for (const g of corpus.groups) g.shelves = g.shelves.filter((s) => s.docs.length)
corpus.groups = corpus.groups.filter((g) => g.shelves.length)
const toExamplePdfs = (html) => EXAMPLES.reduce((h, e) => h.replaceAll(`href="${e.url}"`, `href="${e.pdf}"`).replaceAll(`href="${SITE}${e.url}"`, `href="${SITE}${e.pdf}"`), html)
const home = readFileSync(join(siteDir, "index.html"), "utf8")
const frame = homeFrame(home)

// An open page: the PDF opens in the browser's own viewer, which can save or print it from there
const ICON_VIEW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5H5V6h5"/></svg>'
// The download arrow cropped to its ink, as js/fill.js draws it
const ICON_DOWN = '<svg viewBox="4 0 16 24" aria-hidden="true"><rect x="4" y="0" width="16" height="24" fill="none" stroke="none"/><path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19h14"/></svg>'
const ICON_PDF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19h14"/></svg>'


// Structured data (ORG, WEBSITE, and crumbs) comes from page-shell.mjs, shared with the blog
// Plain text from a section's HTML, for answers in FAQ data
const plain = (html) => htmlText(html, " ").replace(/\s+/g, " ").trim()


// Every Knowledge Center page is the shared page (scripts/page-shell.mjs) with its own styles and scripts
const page = ({ extraScripts = [], extraStyles = [], ...opts }) => page_(frame, {
  ...opts,
  current: "knowledge",
  generator: "scripts/knowledge.mjs from neon1-corpus. Edit the corpus, then run make knowledge",
  styles: ["/css/knowledge.css", "/shared/doc.css", ...extraStyles],
  scripts: ["/js/fold.js", "/js/section-bar.js", "/js/knowledge-groups.js", ...extraScripts],
})


// A document as a small card: title, summary, and whether it has a PDF. The shelf heading already
// names the type, so the card doesn't repeat it; a case study (or an example shown beside them) leads with its
// kind, such as "Partner engagement", so one kind of work is never mistaken for another. Search reads
// search-index.json, not the cards. A client case also shows its headline result (stat_key) before the PDF mark
const card = (d) => cardOf({ url: d.url, kicker: d.data.kind_label ? esc(d.data.kind_label) : "", title: d.title, summary: d.summary, tags: [...(CLIENT_KINDS.has(d.data.kind) && d.data.stat_key ? [d.data.stat_key] : []), ...(d.pdf ? ["PDF"] : [])] })

// Case studies by kind: client work (neon1's own engagements, then partner work, then neon1 as its own client) leads the shelf, and the other
// work (founder experience, community education, and independent demonstrations, which live on other shelves
// such as the fictional bakery proposal) follows in its own fold, so the two are never mistaken for each other
const KIND_ORDER = ["neon1", "partner", "own", "founder", "community", "demonstration"]
const CLIENT_KINDS = new Set(["neon1", "partner", "own"])
const byKind = (a, b) => KIND_ORDER.indexOf(a.data.kind) - KIND_ORDER.indexOf(b.data.kind) || (a.data.order ?? 0) - (b.data.order ?? 0)


// About neon1 shows Pradeep's photo under its summary, as the landing's about section did before that section became this page (2026-12-18)
const PORTRAIT = `
        <figure class="kc-portrait"><picture><source type="image/webp" srcset="/media/pradeep-380.webp" /><img src="/media/pradeep-380.jpg" width="380" height="380" decoding="async" alt="Pradeep Tathineni, smiling, in a blue suit jacket with green leaves behind him" /></picture></figure>`

// The four task paths come from knowledge-lib.mjs. The build fails if a chosen document disappears, so a path never points at nothing
const PATHS = TASK_PATHS
for (const p of PATHS) for (const id of p.ids) if (!corpus.byId.has(id) || !isListed(corpus.byId.get(id))) {
  console.error(`knowledge: task path "${p.title}" names ${id}, which is not in the corpus export`)
  process.exit(1)
}

// The index's "Start here" task paths, four ways in by need
function pathsSection() {
  return `    <section class="kc-paths" aria-labelledby="kc-paths-h">
      <div class="kc-shelf-head">
        <h2 id="kc-paths-h">Start here<span class="kc-n" aria-hidden="true"> ${new Set(PATHS.flatMap((p) => p.ids)).size}</span></h2>
        <div class="kc-shelf-desc"><p>Four ways in, by need.</p></div>
      </div>
      <ul class="kc-path-list">
${PATHS.map((p) => `        <li class="kc-path">
          <h3>${esc(p.title)}</h3>
          <p>${esc(p.blurb)}</p>
          <ul>
${p.ids.map((id) => `            <li><a href="${corpus.byId.get(id).url}">${esc(corpus.byId.get(id).title)}</a></li>`).join("\n")}
          </ul>
        </li>`).join("\n")}
      </ul>
      <p class="kc-paths-more">Not sure where you fit? <a href="/#services">See services</a> or <a href="/#contact">get in touch</a>.${releasesDir ? ` <a href="${RELEASES_URL}">Releases</a> lists product changes.` : ""}</p>
    </section>`
}


// The front door: what this is, a search box, then the two groups and their shelves, cards in the
// corpus's order. Documents for developers sit in a closed fold at a shelf's end
const DEVELOPERS = "Developers"
const cardList = (docs) => `<ul class="kc-cards">
${docs.map(card).join("\n")}
        </ul>`
// The documents a shelf shows, in the places it shows them: the cards, other work, then developers' fold.
// The group counts in the nav strip and each group's header are taken from these same lists, so they match the cards
function shelfDocs(s) {
  let rest = s.docs.filter((d) => d.data.audience !== DEVELOPERS)
  let other = []
  if (s.key === "case-studies") {
    const all = [...rest, ...corpus.docs.filter((d) => d.shelf !== s.key && d.data.kind === "demonstration")].sort(byKind)
    rest = all.filter((d) => CLIENT_KINDS.has(d.data.kind))
    other = all.filter((d) => !CLIENT_KINDS.has(d.data.kind))
  }
  const dev = s.docs.filter((d) => d.data.audience === DEVELOPERS)
  return { rest, other, dev }
}
const groupCount = (g) => new Set(g.shelves.flatMap((s) => Object.values(shelfDocs(s)).flat().map((d) => d.id))).size
const countMark = (g) => `<span class="kc-n" aria-hidden="true"> ${groupCount(g)}</span>`
const shelfCount = (s) => new Set(Object.values(shelfDocs(s)).flat().map((d) => d.id)).size
const shelfMark = (s) => `<span class="kc-n" aria-hidden="true"> ${shelfCount(s)}</span>`

// On a phone a long shelf shows its first three cards and this button for the rest (js/knowledge-groups.js
// reveals it and opens the shelf); without scripts every card shows and the button stays hidden
const more = (s, n) => (n > 4 ? `
        <button type="button" class="kc-all" aria-expanded="false" hidden>${n - 3} more in ${esc(s.label.toLowerCase())}</button>` : "")

// An empty mark for each old shelf address that opens here now
const oldShelves = (s) => Object.entries(OLD_SHELVES)
  .filter(([old, now]) => now === s.key && !corpus.shelves.some((x) => x.key === old))
  .map(([old]) => `\n        <span class="kc-old" id="${old}"></span>`).join("")

// One shelf on the index: its documents, then folds for other work and for developers
function shelfSection(s) {
  const { rest, other, dev } = shelfDocs(s)
  const otherFold = other.length
    ? `
        <details class="n1-fold kc-fold" open>
          <summary>Other work</summary>
          ${cardList(other)}
        </details>`
    : ""
  const fold = dev.length
    ? `
        <details class="n1-fold kc-fold">
          <summary>For developers</summary>
          ${cardList(dev)}
        </details>`
    : ""
  return `      <section class="kc-shelf" id="${s.key}" aria-labelledby="${s.key}-h">${oldShelves(s)}
        <div class="kc-shelf-head">
          <h3 id="${s.key}-h">${esc(s.label)}${shelfMark(s)}</h3>
          <div class="kc-shelf-desc"><p>${esc(s.description)}</p></div>
        </div>
        ${cardList(rest)}${more(s, rest.length)}${otherFold}${fold}
      </section>`
}

// The knowledge center's index page, every group and shelf in order
function indexPage() {
  const groups = corpus.groups
    .map((g) => `    <section class="kc-group" id="${g.key}" aria-labelledby="${g.key}-h">
      <div class="kc-group-head">
        <h2 id="${g.key}-h">${esc(g.label)}${countMark(g)}</h2>
        <div class="kc-group-desc"><p>${esc(g.description)}</p></div>
      </div>
${g.shelves.map(shelfSection).join("\n\n")}
    </section>`)
    .join("\n\n")
  const bar = sectionBar(corpus.groups.flatMap((g) => [
    { id: g.key, label: g.label, mark: countMark(g), group: true },
    ...g.shelves.map((s) => ({ id: s.key, label: s.label, mark: shelfMark(s) })),
  ]))
  const search = searchBox({
    label: "Search the Knowledge Center", hint: 'Try "backup" or "passkey"', index: `${BASE}search-index.json`, browse: "kc-browse",
    empty: "No page for that yet", terms: ["backups", "phishing", "proposal", "privacy"],
    help: `<a href="${BASE}faq/1neon-help/">1NEON help</a> covers portal questions. <a href="/#contact">Contact</a> reaches neon1.`,
    other: { index: "/blog/search-index.json", name: "the blog" },
  })
  const main = `${band({ id: "kc-title", eyebrow: "neon1", title: "Knowledge Center", lead: "Guides, policies, and answers.", after: search.box })}${search.results}

    <div id="kc-browse">
${pathsSection()}
${bar}

    <div class="kc-body">
${groups}

    <p class="kc-colophon">These documents come from ${CORPUS_LINK} and are shared under CC BY-ND 4.0.</p>
    </div>
    </div>`
  return page({
    title: "Knowledge Center · neon1",
    description: `neon1's public documents in one place: guides to security and technology, templates and forms, services, case studies, product help, and policies.`,
    path: BASE,
    main,
    kind: "index",
    // An old ?q= address keeps its words out of same-origin request referrers
    referrer: "strict-origin",
    extraScripts: ["/js/search.js"],
    ld: [
      { "@type": "CollectionPage", "@id": `${SITE}${BASE}#page`, url: `${SITE}${BASE}`, name: "neon1 Knowledge Center", inLanguage: "en-US", isPartOf: WEBSITE, publisher: ORG, about: ORG },
      crumbs([["Knowledge Center"]]),
    ],
  })
}


// The first sentence of a summary, for the line a Read next card carries under its title
const firstSentence = (text) => /^.+?[.!?](?=\s|$)/.exec(text)?.[0] ?? text

// Which service a case study shows, which cases a service page names, and which client case follows a case. The corpus
// names a case's service (service: <card_key>); an older export without it falls back to the first service that lists the case
const SERVICES = corpus.docs.filter((d) => d.data.card_key).sort((a, b) => a.data.card_order - b.data.card_order)
const CASES = corpus.docs.filter((d) => d.type === "case-study")
const CLIENT_CASES = CASES.filter((d) => CLIENT_KINDS.has(d.data.kind)).sort(byKind)
// A service's related-work line links its cases as /#case-<key> or by their page's address
const casesOf = (service) => [...String(service.data.card_related ?? "").matchAll(/\]\(([^)]+)\)/g)]
  .map(([, to]) => CASES.find((c) => to === `/#case-${c.data.key}` || to === c.url)).filter(Boolean)
const serviceOf = (c) => SERVICES.find((s) => s.data.card_key === c.data.service) ?? SERVICES.find((s) => casesOf(s).includes(c))
const nextCase = (c) => {
  const at = CLIENT_CASES.indexOf(c)
  return CLIENT_CASES[(at + 1) % CLIENT_CASES.length]
}
// The last paragraph or list item of a body, and whether it links anywhere
const endsWithLink = (html) => {
  const end = Math.max(html.lastIndexOf("</p>"), html.lastIndexOf("</li>"))
  const start = Math.max(html.lastIndexOf("<p", end), html.lastIndexOf("<li", end))
  return end > 0 && /<a\b/.test(html.slice(start, end))
}

// A fact on its own line starts with a capital, as "year not yet confirmed" does mid-sentence elsewhere
const capital = (t) => t.charAt(0).toUpperCase() + t.slice(1)

// A dated log (neon1's History) reads as one vertical timeline, the line and dots the home page's process steps used:
// each When / What happened / Record table row becomes one entry, with its record linked beneath it. The year headings
// sit on the same line as larger marks and keep their ids, so the page index still jumps to them
const TIMELINES = new Set(["company-history"])
const cellsOf = (row) => [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1])
// Saga opens with a strip of months drawn from these same rows, from the first one to the document's own month. Its text alternative is
// the old chart's, trimmed to what the strip shows
const SAGA_ALT = "neon1 from September 2024 to today, one mark for each dated entry below. Free work and teaching until neon1 LLC was formed on July 24, 2025. Since then, first clients and the first site, two subcontracted AI and cloud engagements, and from November 2026 the client portal, Neo, the public corpus, and infrastructure as code."
const asTimeline = (html, d) => {
  // Every row of every table, newest first as written, placed on the strip's months
  const rows = [...html.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((m) => cellsOf(m[1])).filter((c) => c.length >= 2)
  const placed = place(rows.map(([when, what]) => ({ when, what, mark: /<strong>/.test(what) })))
  let n = 0
  const lists = html.replace(/<table>[\s\S]*?<\/table>/g, (table) => {
    const own = [...table.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((m) => cellsOf(m[1])).filter((c) => c.length >= 2)
    return `<ol class="kc-timeline">${own.map(([when, what, rec]) => `<li id="${placed[n++].id}"><p class="kc-tl-when">${when}</p><p class="kc-tl-what">${what}</p>${rec ? `<p class="kc-tl-rec">${rec}</p>` : ""}</li>`).join("")}</ol>`
  })
  const marked = lists.replace(/<h2 (id="[^"]*")>([\s\S]*?)<\/h2>(\s*<ol class="kc-timeline">)/g, '<h2 class="kc-tl-year" $1>$2</h2>$3')
  const start = marked.indexOf('<h2 class="kc-tl-year"'), end = marked.lastIndexOf("</ol>")
  if (start < 0 || end < start) return marked
  // The strip runs from the earliest entry to the month the document was last updated, or to its latest entry if that is later
  const spans = placed.flatMap((e) => [e.from, e.to ?? e.from])
  const [uy, um] = String(d.data.updated ?? "").split("-").map(Number)
  const strip = sagaStrip(placed, { origin: Math.floor(Math.min(...spans)), end: Math.max(Math.floor(Math.max(...spans)), uy ? uy * 12 + um - 1 : 0), alt: SAGA_ALT })
  return `${marked.slice(0, start)}${strip}\n<div class="kc-tl-run">\n${marked.slice(start, end + 5)}\n</div>${marked.slice(end + 5)}`
}

// One document: where it sits, its title and facts, the PDF, the text, and where to go next
// A form's or template's examples, and what each button says: "Example", or "Example with options" beside another
// The plain example first, then any named one
const examplesOf = (d) => EXAMPLES.filter((e) => e.data.example_of === d.id).sort((a, b) => a.title.length - b.title.length)
const exampleLabel = (d, e) => {
  if (examplesOf(d).length < 2) return "Example"
  const rest = e.title.replace(/, filled in$/, "").replace(d.title, "").trim()
  return rest ? `Example ${rest}` : "Example"
}

const NOINDEX = (d) => (isListed(d) ? "" : '\n  <meta name="robots" content="noindex" />')
const DATED = (d) => d.type === "policy" || d.id === "policy-service-agreement"
// One document's page: its facts (type, edition, dates, case details), body, and what to read next
function docPage(d) {
  const shelf = corpus.manifest.shelves[d.shelf]
  const facts = [
    ["Type", TYPE_LABELS[d.type] ?? d.type],
    // An edition and dates matter where the words bind someone: the policies and the agreement. Elsewhere they
    // stay in the corpus and the page's structured data
    ...(DATED(d) ? [d.data.edition ? ["Edition", d.data.edition] : null, ...dateFacts(d.data.created, d.data.updated)] : []),
    d.data.reviewed ? ["Facts checked", longDate(d.data.reviewed)] : null,
    d.data.audience ? ["For", d.data.audience] : null,
    // A case study's kind, role, and years. The corpus export says "not yet confirmed" for a missing role or
    // year, and an older export without a kind leaves that line out
    d.data.kind_label ? ["Kind", d.data.kind_label] : null,
    d.data.role && d.data.role !== "TBD" ? ["Role", capital(d.data.role)] : null,
    d.data.when && d.data.when !== "TBD" ? ["When", capital(d.data.when)] : null,
    d.data.engagement ? ["Engagement", d.data.engagement] : null,
    Array.isArray(d.data.highlights) && d.data.highlights.length ? ["Highlights", d.data.highlights.join(" · ")] : null,
  ].filter(Boolean)

  const pairs = []
  if (d.data.example_of && corpus.byId.has(d.data.example_of)) pairs.push(["The blank version", corpus.byId.get(d.data.example_of)])
  const related = (d.data.related ?? []).map((id) => corpus.byId.get(id)).filter((r) => r && !exampleIds.has(r.id) && !pairs.some(([, p]) => p.id === r.id))

  // A related document as a read-next card, kicked by its shelf
  const shelfOf = (r) => corpus.manifest.shelves[r.shelf].label
  const asNext = (r) => ({ url: r.url, kicker: shelfOf(r), title: r.title, summary: firstSentence(r.summary) })
  // A case leads to its service, then the next client case; a service to the case that shows it. What the page already related follows, three cards in all
  const lead = d.type === "case-study" ? [serviceOf(d), nextCase(d)] : d.data.card_key ? [casesOf(d)[0]] : []
  const next = [
    ...pairs.map(([label, p]) => ({ cls: "kc-pair", url: p.url, kicker: label, title: p.title, summary: firstSentence(p.summary) })),
    ...[...lead, ...related].filter((r, i, all) => r && r.id !== d.id && isListed(r) && all.indexOf(r) === i).map(asNext),
  ].slice(0, lead.length ? 3 : Infinity)
  let body = TIMELINES.has(d.id) ? asTimeline(pageBody(d, corpus), d) : pageBody(d, corpus)
  // A case study whose last line gives no way to start ends on one
  if (d.type === "case-study" && !endsWithLink(body)) body += '\n<p class="kc-ask"><a href="/#contact">Ask about something similar</a></p>'
  // The Summary box, linked the same way as the text
  const short = (d.shortHtml ?? []).map((h) => keepCodes(bindExtArrows(classifyLinks(relink(h, d, corpus)))))
  // The actions row also draws the line under the header, so it stays even when a document has no PDF
  // A form or template arrives with the actions its editor keeps (js/fill.js): Download PDF, which saves the blank
  // until the editor takes it over, and its examples set quiet beside it
  const actions = FILLABLE.has(d.type) && d.pdf ? `
        <div class="kc-actions kc-actions-fill">
          <a class="btn btn-primary" href="${d.pdf}" download>${ICON_DOWN}Download PDF</a>
          <div class="kc-actions-quiet">${examplesOf(d).map((e) => `
            <a class="btn btn-ghost kc-example" href="${e.pdf}" target="_blank" rel="noopener">${esc(exampleLabel(d, e))}<span class="kc-sr"> (fictional, opens in a new tab)</span></a>`).join("")}
            <button type="button" class="btn btn-ghost kc-view" hidden></button>
          </div>
        </div>` : `
        <div class="kc-actions">${d.pdf ? `
          <a class="btn btn-primary" href="${d.pdf}" download>${ICON_PDF}Download PDF</a>
          <a class="btn btn-outline" href="${d.pdf}" target="_blank" rel="noopener">${ICON_VIEW}Preview<span class="kc-sr"> (opens in a new tab)</span></a>` : ""}${PDF_SECTIONS.filter((s) => s.from === d.id).map((s) => `
          <a class="btn btn-ghost" href="${BASE}${s.section}/${s.slug}/neon1-${s.slug}.pdf" download>${ICON_PDF}${s.label}</a>`).join("")}${examplesOf(d).map((e) => `
          <a class="btn btn-ghost kc-example" href="${e.pdf}" target="_blank" rel="noopener">${esc(exampleLabel(d, e))}<span class="kc-sr"> (fictional, opens in a new tab)</span></a>`).join("")}
        </div>`
  const main = docMain({
    crumbs: [["Knowledge Center", BASE], [shelf.label, `${BASE}#${d.shelf}`]],
    flag: d.data.fictional ? '<p class="kc-flag">Fictional example</p>' : "",
    title: d.title, summary: d.summary, figure: d.type === "case-study" ? (caseFigure(d.data) ?? "") : d.id === "company-about" ? PORTRAIT : "", facts, short, actions, sections: d.sections, body, next,
    colophon: `${rights(d.source)} ${esc(fillNote(d))}`,
    // Forms and templates show their printed pages (scripts/doc-page.mjs, styled by knowledge/sheet.css), which
    // js/fill.js makes writable; Download PDF prints those pages
    sheet: FILLABLE.has(d.type) ? sheet(d) : "",
  })
  // An article for every document; a questions page also lists each question with its answer
  const url = SITE + d.url
  const article = {
    "@type": d.type === "faq" ? "FAQPage" : "Article",
    "@id": `${url}#page`,
    url,
    [d.type === "faq" ? "name" : "headline"]: d.title,
    description: d.summary,
    ...(d.shortHtml?.length ? { abstract: d.shortHtml.map((h) => plain(h.replace(/\s*<a href="#[^"]*">[^<]*<\/a>\.?/g, ""))).join(" ") } : {}),
    inLanguage: "en-US",
    ...(d.data.created ? { datePublished: d.data.created } : {}),
    dateModified: d.data.updated,
    ...(d.data.edition ? { version: d.data.edition } : {}),
    author: ORG,
    publisher: ORG,
    isPartOf: WEBSITE,
    license: LICENSE,
    image: OG_IMAGE,
    ...(d.data.audience ? { audience: { "@type": "Audience", audienceType: d.data.audience } } : {}),
  }
  if (d.type === "faq") article.mainEntity = d.sections.filter((x) => x.heading?.endsWith("?") && x.html)
    .map((x) => ({ "@type": "Question", name: x.heading, acceptedAnswer: { "@type": "Answer", text: plain(x.html) } }))
  const ld = [article, crumbs([["Knowledge Center", `${SITE}${BASE}`], [shelf.label, `${SITE}${BASE}#${d.shelf}`], [d.title]])]
  const fillable = FILLABLE.has(d.type)
  // The security baseline's attacks become doors to shut (js/doors.js)
  const doors = body.includes('id="which-doors-are-open"')
  // The first hour's four mornings become a drill by the clock (js/drill.js), in the doors' box
  const drill = body.includes('id="try-the-first-hour"')
  const tryIt = doors ? { extraScripts: ["/js/doors.js"], extraStyles: ["/css/doors.css"] } : drill ? { extraScripts: ["/js/drill.js"], extraStyles: ["/css/doors.css", "/css/drill.css"] } : {}
  return page({ title: `${d.title} · neon1 Knowledge Center`, description: d.summary, path: d.url, main, kind: "doc", ld, ...tryIt, ...(fillable ? { extraScripts: ["/js/fill.js"], extraStyles: ["/knowledge/sheet.css", "/css/fill.css"], head: `${NOINDEX(d)}\n  <script src="/js/sheet-wait.js" data-fill="${esc(d.id)}"></script>${PRELOADS}` } : isListed(d) ? {} : { head: NOINDEX(d) }) })
}
// What js/fill.js imports, and what those import, asked for with the page instead of one after another
const importsOf = (file) => [...readFileSync(new URL(`../src/app/public${file}`, import.meta.url), "utf8").matchAll(/^import .* from "\.\/([^"]+)"/gm)].map((m) => `/js/${m[1]}`)
const PRELOADS = [...new Set(importsOf("/js/fill.js").flatMap((f) => [f, ...(f.includes("/vendor/") ? [] : importsOf(f))]))].map((f) => `\n  <link rel="modulepreload" href="${f}" />`).join("")
const FILLABLE = new Set(["form", "template"])
const LOGO = letterLogo(readFileSync(new URL("../src/app/public/media/neon1-logo-v6-horizontal.svg", import.meta.url), "utf8"))
// The pages of a document, with what its running footer says (doc-page.mjs footText) and whose initials it asks for
const sheet = (d) => {
  const foot = footText(d, kindOf(d, corpus))
  return `<div class="kc-sheet${FILLABLE.has(d.type) ? " fillable" : ""}" data-fill="${esc(d.id)}" data-foot-kind="${esc(foot.kind)}" data-foot-doc="${esc(foot.doc)}" data-foot-edition="${esc(foot.edition)}"${INITIALED.has(d.id) ? ` data-initials="${esc(INITIALED.get(d.id))}"` : ""}>
  ${labelCells(sheetBody(d, corpus, LOGO, { absolute: false }))}
</div>`
}


// Everything the folder should hold, by path under the site
const want = new Map([["knowledge/index.html", indexPage()]])
for (const d of everyDoc) want.set(`${d.url.slice(1)}index.html`, toExamplePdfs(docPage(d)))
// The search index sits beside the shelves and is fetched only when someone searches
// The search still finds an unlisted page: someone who types a question gets the page that answers it
want.set("knowledge/search-index.json", JSON.stringify(searchIndex({ ...corpus, docs: everyDoc }, home)) + "\n")
// The releases page: current versions, then the newest releases across every product, from each repository's
// changelog. releases.json names the tags it read, so the deploy watch republishes when any product releases
const releases = releasesDir ? gather(releasesDir) : null
// The corpus checkout being built, for the links into its files
const corpusDir = process.env.CORPUS_DIR ?? ""
if (releases) {
  const updated = releases.all[0]?.date
  const main = docMain({
    crumbs: [["Knowledge Center", BASE], ["Releases"]],
    title: "Releases",
    summary: "What changed in each neon1 product.",
    facts: [updated ? ["Updated", longDate(updated)] : null].filter(Boolean),
    sections: releasesSections,
    body: releasesBody(releases, linkIndex({ docs: corpus.docs, corpusDir, siteDir, tags: releases.tags })),
    colophon: "Every release is also on its repository's GitHub Releases page.",
  })
  want.set(`${RELEASES_URL.slice(1)}index.html`, page({
    title: "Releases · neon1 Knowledge Center",
    description: "What changed in neon1.tech, 1NEON, Neo, the Knowledge Center documents, and neon1's public tools.",
    path: RELEASES_URL, main, kind: "doc",
    ld: [releasesLd(updated), crumbs([["Knowledge Center", `${SITE}${BASE}`], ["Releases"]])],
  }))
  const older = olderBody(releases, linkIndex({ docs: corpus.docs, corpusDir, siteDir, tags: releases.tags }))
  if (older) want.set(`${OLDER_URL.slice(1)}index.html`, page({
    title: "Older releases · neon1 Knowledge Center",
    description: "Earlier changes in neon1.tech, 1NEON, Neo, the Knowledge Center documents, and neon1's public tools.",
    path: OLDER_URL, kind: "doc",
    main: docMain({
      crumbs: [["Knowledge Center", BASE], ["Releases", RELEASES_URL], ["Older"]],
      title: "Older releases",
      summary: "Earlier changes in each neon1 product.",
      facts: [],
      sections: [{ heading: "Older releases", key: "older" }],
      body: older,
      colophon: "Every release is also on its repository's GitHub Releases page.",
    }),
    ld: [crumbs([["Knowledge Center", `${SITE}${BASE}`], ["Releases", `${SITE}${RELEASES_URL}`], ["Older releases", `${SITE}${OLDER_URL}`]])],
  }))
  want.set("knowledge/releases.json", JSON.stringify({ pin: pinOf(releasesDir) }) + "\n")
  // What's new: the same releases, the corpus documents' update dates, and the hand-kept outside list, one feed by day
  const feed = feedBody([
    ...releaseItems(releases.all, JSON.parse(readFileSync(new URL("./whats-new-notes.json", import.meta.url), "utf8"))),
    ...docItems(corpus.docs),
    ...externalItems(JSON.parse(readFileSync(new URL("./whats-new-external.json", import.meta.url), "utf8"))),
  ])
  const feedMain = docMain({
    crumbs: [["Knowledge Center", BASE], ["What's new"]],
    title: "What's new",
    summary: `Releases and updated documents across neon1, since ${monthLabel(feed.first)}.`,
    facts: [feed.latest ? ["Updated", longDate(feed.latest)] : null].filter(Boolean),
    sections: feed.sections,
    body: feed.html,
    colophon: `Release notes are on the <a href="${RELEASES_URL}">releases page</a>.`,
  })
  want.set(`${WHATS_NEW_URL.slice(1)}index.html`, page({
    title: "What's new · neon1 Knowledge Center",
    description: "Releases and updated documents across neon1.tech, 1NEON, Neo, the Knowledge Center, and neon1's public tools.",
    path: WHATS_NEW_URL, main: feedMain, kind: "doc", extraScripts: ["/js/close-all.js"],
    ld: [whatsNewLd(feed.latest), crumbs([["Knowledge Center", `${SITE}${BASE}`], ["What's new"]])],
  }))
}
// A release tag, corpus file, or heading these two pages name must exist, or the build stops
if (releases) {
  const written = [RELEASES_URL, OLDER_URL, WHATS_NEW_URL].map((u) => want.get(`${u.slice(1)}index.html`) ?? "").join("\n")
  const broken = checkGithubLinks(written, { tags: releases.tags, changelogs: releases.changelogs, corpusDir })
  if (broken.length) { console.error(`knowledge: broken release links\n  ${broken.join("\n  ")}`); process.exit(1) }
}
// Which corpus release these pages came from. The deploy workflow's watch reads it from the live site and
// publishes when a newer release exists, so it must name the tag and the bundle's digest exactly
want.set("knowledge/corpus.json", JSON.stringify({ tag: process.env.CORPUS_TAG || "local", commit: process.env.CORPUS_COMMIT || undefined, digest: corpus.manifest.digest }) + "\n")
// Pages that left the Knowledge Center but still live in the corpus on GitHub (corpus v0.40: the standards, the
// charter, How neon1.tech works, and five education products). Each old address keeps a small page that sends a
// reader, or a saved link, to the document on GitHub, so nothing someone bookmarked turns into a 404
const RETIRED = {
  "company/charter": "company/charter.md",
  // Out of the Knowledge Center 2026-12-04 (corpus content/unlist-brand-pages): pages about neon1 itself rather than help for a reader
  "company/names": "company/names.md",
  "company/mission": "company/mission.md",
  "company/glossary": "company/glossary.md",
  "company/how-it-works": "company/how-it-works.md",
  "neo/motifs": null,
  // Merged into another page: a value that starts with "/" is an address on this site
  "guides/outline-a-project": "/knowledge/guides/free-accounts/#what-to-write",
  // Merged into another page, 2026-12-15 (corpus redesign/kc): each old address opens the section the text moved to
  "case-studies/where-neon1-started": "/knowledge/company/history/#where-neon1-started",
  // The question was renamed after neon1-corpus v0.60.0, and the site ships before the corpus: the first heading the page has
  "engagement/publishing-client-work": ["/knowledge/faq/working-with-neon1/#will-you-publish-our-project", "/knowledge/faq/working-with-neon1/#publishing-client-work"],
  "guides/first-call": "/knowledge/engagement/contact/#getting-ready-for-a-first-call",
  "guides/use-case-security-awareness": "/knowledge/guides/use-case-security-readiness/#security-awareness",
  "forms/tool-decision": "/knowledge/templates/decision-review/#tool-and-architecture-decision",
  "templates/services-agreement": "/knowledge/engagement/service-agreement/#the-blank-agreement-template",
  "templates/partner-responsibilities": "/knowledge/engagement/service-agreement/#partner-responsibilities",
  // Out of the Knowledge Center, kept in the corpus for Neo (2026-12-15): the reading list sends a reader to the index, the other two to GitHub
  "company/sources": "/knowledge/",
  "forms/metric-record": "forms/metric-record.md",
  "landscape/open-source-shortlist": "landscape/open-source-shortlist.md",
  ...Object.fromEntries(["code-style", "customers", "design-and-accessibility", "development",
    "discovery-and-delivery", "documentation", "measurement", "operating-principles", "outreach", "partners",
    "reliability-and-recovery", "security-and-data", "technology-decisions", "testing-and-review", "version-control",
    "versioning", "writing", "ai-quality"].map((n) => [`standards/${n}`, `standards/${n}.md`])),
  // Merged into How neon1 runs itself (corpus content/unassuming): four studies of neon1's own systems
  ...Object.fromEntries(["neon1-client-portal", "neon1-sign-in", "neon1-visit-monitoring", "neon1-recovery"]
    .map((n) => [`case-studies/${n}`, "/knowledge/case-studies/neon1-runs-itself/"])),
  ...Object.fromEntries(["soc-it-2-me", "there-are-no-incidents", "you-have-20-seconds-to-comply", "phish-out-of-water",
    "home-is-where-the-smart-is"].map((n) => [`products/${n}`, `products/${n}.md`])),
}
const moved = (to) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="0; url=${to}">
<link rel="canonical" href="${to}">
<title>Moved · neon1</title>
</head>
<body><p>This page moved to <a href="${to}">${to}</a>.</p></body>
</html>
`
// Whether the page an address names has the heading it opens
const opens = (to) => {
  const [page, id] = to.slice(1).split("#")
  return want.get(`${page}index.html`)?.includes(`id="${id}"`)
}
for (const [path, to] of Object.entries(RETIRED)) {
  const key = `knowledge/${path}/index.html`
  if (want.has(key)) continue
  const source = Array.isArray(to) ? to.find(opens) ?? to[0] : to
  const onSite = source?.startsWith("/")
  want.set(key, moved(onSite ? source : source ? `https://github.com/neon1llc/neon1-corpus/blob/main/corpus/${source}` : "/knowledge/"))
}

// The old example pages open the example's PDF
for (const e of EXAMPLES) want.set(`${e.url.slice(1)}index.html`, moved(e.pdf))
// Each example's pages, which its form's page shows in place of its own when Example is pressed
for (const e of EXAMPLES) want.set(`${e.url.slice(1)}sheet.json`, JSON.stringify({ title: e.title, pdf: e.pdf, html: sheet(e) }) + "\n")
// The printed page's styles for the screen, made from knowledge/print.css (scripts/sheet-css.mjs)
want.set("knowledge/sheet.css", sheetCss(readFileSync(new URL("../knowledge/print.css", import.meta.url), "utf8")))

// Diagrams the documents draw (neon1-corpus tools/diagrams.mjs), served beside them as image files
const diagramsDir = join(exportDir, "diagrams")
if (existsSync(diagramsDir)) for (const f of readdirSync(diagramsDir)) if (f.endsWith(".svg")) want.set(`knowledge/diagrams/${f}`, readFileSync(join(diagramsDir, f), "utf8"))

// Pictures the documents show (neon1-corpus images/), served the same way
const imagesDir = join(exportDir, "images")
if (existsSync(imagesDir)) for (const f of readdirSync(imagesDir)) if (f.endsWith(".png")) want.set(`knowledge/images/${f}`, readFileSync(join(imagesDir, f)))

// The sitemap lists every knowledge center page between its <!-- knowledge --> markers, with each document's updated date
const sitemapFile = join(siteDir, "sitemap.xml")
const sitemapNow = readFileSync(sitemapFile, "utf8")
const lastmod = corpus.docs.map((d) => d.data.updated).sort().at(-1)
const sitemapWant = sitemapWith(sitemapNow, "knowledge", [[`${SITE}${BASE}`, lastmod], ...(releases ? [[`${SITE}${RELEASES_URL}`, releases.all[0]?.date], [`${SITE}${WHATS_NEW_URL}`, releases.all[0]?.date]] : []), ...corpus.docs.map((d) => [`${SITE}${d.url}`, d.data.updated])])

// llms.txt (llmstxt.org): a plain map of the site for AI assistants and answer engines, written from the same
// corpus so it never drifts from the pages. Each shelf lists its documents with their one-line summaries
const llmsFile = join(siteDir, "llms.txt")
const llmsNow = existsSync(llmsFile) ? readFileSync(llmsFile, "utf8") : ""
const homeDesc = home.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? "neon1 LLC"
const llmsShelves = corpus.shelves.map((s) => {
  const docs = s.docs
  if (!docs.length) return ""
  return `\n## ${s.label}\n\n${docs.map((d) => `- [${d.title}](${SITE}${d.url}): ${d.summary}${d.data.fictional ? " (fictional example)" : ""}`).join("\n")}\n`
}).join("")
// The blog's posts, newest first, each at /blog/<slug>/ (scripts/blog.mjs writes the pages). A post is dated by the
// day it went public, or the day it was written until then
const postDay = (d) => d.data.public_on ?? d.data.created
const blogPosts = blogDir
  ? JSON.parse(readFileSync(join(blogDir, "manifest.json"), "utf8")).files
    .map((f) => JSON.parse(readFileSync(join(blogDir, f.json), "utf8"))).filter((d) => d.type === "post")
    .sort((a, b) => postDay(b).localeCompare(postDay(a)))
  : []
const llmsBlog = blogPosts.length
  ? `\n## Blog\n\n${blogPosts.map((d) => `- [${d.title}](${SITE}/blog/${slugOf(d.id, "blog")}/): ${d.summary} (${postDay(d)})`).join("\n")}\n`
  : ""
const llmsWant = `# neon1

> ${homeDesc}

neon1 is the independent engineering and technology consulting practice of neon1 LLC. Work is remote, on site by arrangement, or over a secure temporary connection. Contact: hello@neon1.tech, +1 424-326-3661, or the form at ${SITE}/#contact.

- [Home page](${SITE}/): services, client work (craft), products, highlights, and contact
- [About neon1](${SITE}${BASE}company/about/): who runs neon1, with links to its history, capabilities, and registration
- [Knowledge Center](${SITE}${BASE}): every public document below, most with a PDF to download
${blogPosts.length ? `- [Blog](${SITE}/blog/): posts on local businesses' questions, the whats and whys of neon1, and lessons from its public repositories ([RSS](${SITE}/blog/feed.xml))\n` : ""}- Source for these documents: https://github.com/neon1llc/neon1-corpus (CC BY-ND 4.0)
${llmsShelves}${llmsBlog}`

// Write or check the folder, PDFs left alone since the deploy job writes those. The search index is the one file
// that holds every document's text, so it has its own cap. CloudFront compresses it to about a third on the
// wire, and it's fetched once, on the first search
// What's new lists every release and dated document, so it grows with them: 200 KB is about 20 KB on the wire
syncFolder({
  name: "knowledge", mode, siteDir, folder: "knowledge", want,
  extras: [
    { file: sitemapFile, now: sitemapNow, want: sitemapWant, label: "sitemap.xml knowledge block" },
    { file: llmsFile, now: llmsNow, want: llmsWant, label: "llms.txt" },
  ],
  skip: (f) => f.endsWith(".pdf"),
  limit: (path) => (path.endsWith(".json") ? 384 : path.endsWith("whats-new/index.html") ? 200 : 120) * 1024,
  hint: "run make knowledge to rewrite the knowledge center from the corpus",
})
