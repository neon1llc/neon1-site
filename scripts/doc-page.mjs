// scripts/doc-page.mjs - A Knowledge Center document as printed pages: the one HTML every printed form of it uses.
// scripts/knowledge-pdf.mjs prints it with Chromium for the PDFs built with the site; scripts/knowledge.mjs puts the
// same markup on a form's or template's page, where js/fill.js shows it as pages to write on (styled by
// knowledge/sheet.css, made from print.css) and the browser prints those pages as the filled PDF. Change the document
// here or in print.css, never in one of its outputs.

import { relink, singleH1, classifyPdfLinks, bindExtArrows, keepFields, fillNote, esc, TYPE_LABELS, SITE } from "./knowledge-lib.mjs"
import { formFields } from "./forms-lib.mjs"
import { SUMMARY_LABEL } from "./page-shell.mjs"

export const FILLABLE = ["form", "template"]

// The site's horizontal logo, the mark beside the wordmark, as the letterhead draws it: its green becomes the
// letterhead's color, so a case study's green panel can set it in white
export const letterLogo = (svg) => svg.replace(/<title>[^<]*<\/title>/, "").replace(/#246F38/gi, "currentColor").replace("<svg ", '<svg role="img" aria-label="neon1" ')

// The month and year an edition dates from, for the running footer ("November 2026")
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
export const monthYear = (iso) => {
  const [y, m] = String(iso ?? "").split("-").map(Number)
  return y && m ? `${MONTHS[m - 1]} ${y}` : ""
}

// The edition line the footer carries in place of a facts strip on the face, as IRS, USCIS, and Common Paper put a
// form's revision at its foot: "Edition 1.2 · November 2026"
export const editionLine = (d) => [d.data.edition ? `Edition ${d.data.edition}` : "", monthYear(d.data.updated)].filter(Boolean).join(" · ")

// How much a document's type expresses itself on its first page (docs/design/documents.md, Expression). Forms map
// their parts; case studies open on a green panel; reading documents carry the corner sweep; agreements and
// policies stay quiet, with nothing on the page but the words and their structure
export const FAMILY = { form: "form", "case-study": "case", guide: "read", page: "read", faq: "read", comparison: "read", standard: "read", example: "read" }
// A template is filled in like a form, so its parts are numbered like one; an agreement numbers its own clauses. An
// example is drawn as the document it fills in
const familyOf = (d, corpus) => {
  const of = corpus?.byId?.get(d.data.example_of) ?? d
  return of.type === "template" && !INITIALED.has(of.id) ? "form" : FAMILY[of.type] ?? "quiet"
}

// The corner sweep: one group of the mark's strokes, quarter circles that straighten into lines, enlarged. Drawn
// from the logo's own geometry (radii in equal steps, one shared centre), never a picture
export function sweep(n = 6, step = 9, h = 110) {
  const R = n * step
  let d = ""
  for (let k = 1; k <= n; k++) d += `M1 ${R - k * step + 1}a${k * step} ${k * step} 0 0 1 ${k * step} ${k * step}V${h}`
  return `<svg class="sweep" viewBox="0 0 ${R + 2} ${h}" aria-hidden="true" focusable="false"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round"/></svg>`
}

// A form's parts as a map under its title, numbered as its heads are (GOV.UK's task list, on paper). The
// heads come from the rendered page, so their text is already escaped
export function parts(html) {
  const heads = [...String(html).matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/g)].map((m) => m[1].replace(/<[^>]+>/g, "").trim())
  if (heads.length < 2 || heads.length > 6) return ""
  return `<ol class="parts" aria-label="Parts">${heads.map((h) => `<li>${h}</li>`).join("")}</ol>`
}

// What kind of document it is, as its letterhead and footer name it: a page takes its shelf's name
export const kindOf = (d, corpus) => (d.type === "page" ? corpus.manifest.shelves[d.shelf].label : TYPE_LABELS[d.type] ?? d.type)

// The running footer's words: on the left what the document is over its title (an initialed agreement's title sits
// over its initials boxes instead), on the right its edition over the page number
export const footText = (d, kind) => ({ kind: INITIALED.has(d.id) ? "" : `neon1 ${kind}`, doc: d.title, edition: editionLine(d) })

// Outbound links are marked for the arrow; on the site (not absolute) they also open in a new tab, as every
// outbound link there does
const links = (html, absolute) => {
  const marked = classifyPdfLinks(html)
  return absolute ? marked : marked.replace(/<a\b(?=[^>]*\bclass="[^"]*\bext\b)(?=[^>]*\bhref="https?:)(?![^>]*\btarget=)([^>]*)>/g, '<a$1 target="_blank" rel="noopener">')
}

// The Summary box under the facts, when the document has one, with links that work from paper too
export const shortOf = (d, corpus, absolute = true) => (d.shortHtml?.length ? `<section class="short"><p class="short-label">${SUMMARY_LABEL}</p><ul>${d.shortHtml.map((h) => `<li>${bindExtArrows(links(relink(h, d, corpus, { absolute }).replace(/href="#/g, `href="${absolute ? SITE : ""}${d.url}#`), absolute))}</li>`).join("")}</ul></section>` : "")

// Keep the colophon with the last paginated section and distinguish outbound links in the print layout
export function pdfBody(d, corpus, absolute = true) {
  const body = bindExtArrows(links(relink(formFields(singleH1(d.html, d.title)), d, corpus, { absolute }), absolute))
  const note = fillNote(d)
  // A picture's full-size link works from paper too
  const linked = absolute ? body.replaceAll('href="/knowledge/images/', `href="${SITE}/knowledge/images/`) : body
  const colophon = `© neon1 LLC (neon1.tech). Shared under CC BY-ND 4.0: copy and share it word for word with credit.${note ? ` ${esc(note)}` : ""} The latest version is at <a href="${SITE}${d.url}">${esc(`neon1.tech${d.url}`)}</a>.`
  return `${keepFields(linked)}<p class="colophon">${colophon}</p>`
}

// The letterhead, summary, facts, Summary box, and body: everything on the pages but the running footer. On the
// site (absolute: false, links relative) the body is a div, since the page around it has its own main
export function sheetBody(d, corpus, logo, { absolute = true } = {}) {
  const fillable = FILLABLE.includes(d.type)
  const kind = kindOf(d, corpus)
  const family = familyOf(d, corpus)
  // One date at the top: the document's own Date field when it asks for one there
  const dated = /<strong>Date:?<\/strong>/.test(d.html.split("<strong>Signature")[0].split("<h2").slice(0, 2).join("<h2"))
  const summary = `<p class="summary">${esc(d.summary)}</p>`
  return `<header class="letterhead fam-${family}">
    <div class="lh-top"><div class="brand">${logo}</div><p class="kind">${esc(kind)}</p></div>
    <div class="titles">
      ${d.data.fictional ? '<p class="flag">Fictional example</p>' : ""}
      ${d.data.audience ? `<p class="for">For ${esc(d.data.audience.charAt(0).toLowerCase() + d.data.audience.slice(1))}</p>` : ""}
      <h1>${esc(d.title)}</h1>
      ${d.data.byline ? `<p class="for">By ${esc(d.data.byline)}</p>` : ""}
      ${family === "case" ? summary : ""}
      ${fillable && !dated ? '<p class="filled">Filled in <span class="blank"></span></p>' : ""}
    </div>
    ${family === "case" || family === "read" ? sweep(family === "case" ? 7 : 6, family === "case" ? 11 : 9, family === "case" ? 150 : 96) : ""}
  </header>
  ${family === "case" ? "" : summary}
  ${family === "form" ? parts(d.html) : ""}
  ${shortOf(d, corpus, absolute)}
  ${absolute ? `<main class="doc">${pdfBody(d, corpus, absolute)}</main>` : `<div class="doc">${pdfBody(d, corpus, absolute)}</div>`}`
}

// Running footer on every page, as on neon1's letters: the document centered in italics, the slogan in
// green under it, and the page number at the right. Chromium draws it in its own frame, so styles are inline and
// Figtree comes from the copy make knowledge-pdf installs (knowledge/fonts)
// Agreements that two parties sign on paper carry both parties' initials on every page, so no page can be swapped
// after signing. Signed electronically in 1NEON, the signature's fingerprint of the exact text does that instead
export const INITIALED = new Map([["templates-services-agreement", "Client"], ["templates-business-associate-agreement", "Covered entity"], ["templates-care-plan", "Client"]])

// fonts: an @font-face block for the footer, since Chromium's footer template can't load the page's fonts by URL
export function footerHtml(d, kind, fonts = "") {
  const { kind: what, doc, edition } = footText(d, kind)
  const mono = "font-family:'Foot Mono','JetBrains Mono',Menlo,monospace;"
  const initials = INITIALED.has(d.id) ? `<span style="display:inline-grid;grid-template-columns:auto auto 0.5in auto 0.5in;gap:4pt;align-items:end;white-space:nowrap;font-family:'Foot Sans',Figtree,Helvetica,sans-serif;"><b>Initials</b> ${esc(INITIALED.get(d.id))} <span style="border-bottom:0.6pt solid #59625c;height:11pt;"></span> neon1 <span style="border-bottom:0.6pt solid #59625c;height:11pt;"></span></span>` : ""
  return `${fonts ? `<style>${fonts}</style>` : ""}<div style="width:100%;margin:0 0.75in;display:grid;grid-template-columns:1fr auto 1fr;align-items:end;font-family:'Foot Sans',Figtree,Helvetica,sans-serif;font-size:7pt;color:#59625c;line-height:1.5;">
    <span style="${mono}">${what ? `${esc(what)}<br>` : ""}${esc(doc)}${initials ? `<br>${initials}` : ""}</span>
    <span style="text-align:center;"><b style="color:#246F38;font-style:italic;font-weight:600;font-size:8.5pt;">1 is glad to be of service.</b></span>
    <span style="text-align:right;${mono}">${esc(edition)}<br><span class="pageNumber"></span> / <span class="totalPages"></span></span>
  </div>`
}

// Page breaks that keep ideas whole. The page is laid out at the printed width, then each section (an h2 and
// what follows it) is checked against where the pages fall: a section that would split, but fits on one page,
// moves to a new page when that leaves at most a third of a page empty. Inside a section longer than a page,
// each h3 group gets the same test with a quarter page. Anything else flows, so space isn't wasted.
// Measures match @page in print.css: Letter, 7in wide, 9.5in tall inside the margins, at 96 px an inch
export const PAGE_W = 7 * 96, PAGE_H = 9.5 * 96
export function paginate({ H, snug = false }) {
  const main = document.querySelector("main")
  // Wraps each tag heading and what follows it, up to the next one, in a box of class cls
  const group = (parent, tag, cls) => {
    const kids = [...parent.children]
    let box = null
    for (const el of kids) {
      if (el.tagName === tag) {
        box = document.createElement(tag === "H2" ? "section" : "div")
        box.className = cls
        el.before(box)
      }
      if (box) box.append(el)
    }
  }
  group(main, "H2", "sec")
  for (const sec of main.querySelectorAll(".sec")) group(sec, "H3", "sub")
  // An element's top in the document; SLOP is the px a block may overrun a page before it moves
  const top = (el) => el.getBoundingClientRect().top + scrollY
  const SLOP = 14
  // One full layout pass: section and group moves, then the last-page guard. Returns the page count and how
  // full the last page is
  const layout = () => {
    for (const el of main.querySelectorAll(".fresh")) el.classList.remove("fresh")
    let shift = 0
    const place = (el, waste) => {
      const y = top(el) + shift, h = el.getBoundingClientRect().height
      const used = y % H, left = H - used
      if (h + SLOP > left && h <= H - SLOP && left <= H * waste && used > H * 0.05) {
        el.classList.add("fresh")
        el.dataset.push = left
        shift += left
        return true
      }
      return false
    }
    for (const sec of main.querySelectorAll(".sec")) {
      const isFinalColophonSection = sec.contains(main.querySelector(".colophon"))
      if (!isFinalColophonSection && place(sec, 1 / 3)) continue
      if (sec.getBoundingClientRect().height <= H) continue
      const subs = [...sec.querySelectorAll(":scope > .sub")]
      // A section's first group moving would strand its heading and a line or two at the foot of a page, so
      // when the intro before it is short, the whole section starts on the new page instead
      const intro = subs[0] ? top(subs[0]) - top(sec) : Infinity
      const y = top(sec) + shift
      if (subs[0] && intro < H * 0.2 && (y % H) + intro + subs[0].getBoundingClientRect().height + SLOP > H && (H - (y % H)) <= H / 3) {
        sec.classList.add("fresh")
        sec.dataset.push = H - (y % H)
        shift += H - (y % H)
      }
      for (const sub of subs) {
        if (!sub.contains(main.querySelector(".colophon"))) place(sub, 1 / 4)
      }
    }
    // A last page under a quarter full undoes the latest moves, newest first, while undoing one saves a whole
    // page: a section split across pages wastes less than a page with a few lines on it. Signature blocks and
    // signers' fields still never split (break-inside in print.css)
    const end = () => main.getBoundingClientRect().bottom + scrollY + shift
    for (const el of [...main.querySelectorAll(".fresh")].reverse()) {
      if ((end() % H) / H >= 0.25) break
      const push = Number(el.dataset.push)
      if (Math.ceil((end() - push) / H) >= Math.ceil(end() / H)) break
      el.classList.remove("fresh")
      shift -= push
    }
    // Undoing one move at a time can miss a page that only undoing every move saves; a page saved beats a section
    // kept whole (js/sheet.js makes the same try)
    const moved = [...main.querySelectorAll(".fresh")]
    if (moved.length) {
      const all = moved.reduce((sum, el) => sum + Number(el.dataset.push), 0)
      if (Math.ceil((end() - all) / H) < Math.ceil(end() / H)) {
        for (const el of moved) el.classList.remove("fresh")
        shift -= all
      }
    }
    return { pages: Math.ceil(end() / H), last: (end() % H) / H }
  }
  document.body.classList.toggle("snug", snug)
  const first = layout()
  if (snug || first.last >= 0.25 || first.pages < 2) return { ...first, snug }
  // Still a few lines over: set the document a little snugger (print.css body.snug), and keep that only when it
  // saves the page. The printer checks the real page count too (knowledge-pdf.mjs), since a block that can't
  // split can push a page over where this estimate doesn't see it
  document.body.classList.add("snug")
  const tight = layout()
  if (tight.pages < first.pages) return { ...tight, snug: true }
  document.body.classList.remove("snug")
  return { ...layout(), snug: false }
}
