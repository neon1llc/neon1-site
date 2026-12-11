// scripts/doc-page.mjs - A Knowledge Center document as printed pages: the one HTML every printed form of it uses.
// scripts/knowledge-pdf.mjs prints it with Chromium for the PDFs built with the site; scripts/knowledge.mjs puts the
// same markup on a form's or template's page, where js/fill.js shows it as pages to write on (styled by
// knowledge/sheet.css, made from print.css) and the browser prints those pages as the filled PDF. Change the document
// here or in print.css, never in one of its outputs.

import { relink, singleH1, classifyPdfLinks, bindExtArrows, keepFields, fillNote, esc, longDate, TYPE_LABELS, SITE } from "./knowledge-lib.mjs"
import { formFields } from "./forms-lib.mjs"

export const FILLABLE = ["form", "template"]

// The site's stacked logo, the mark over the wordmark, as the letterhead draws it
export const stackedLogo = (svg) => svg.replace(/<title>[^<]*<\/title>/, "").replace(/#246F38/gi, "currentColor").replace("<svg ", '<svg role="img" aria-label="neon1" ')

// The facts under the title, as the page shows them: a strip of small labels over values, "For" on a line of its own
export function facts(d) {
  const pairs = [
    ["Type", TYPE_LABELS[d.type] ?? d.type],
    d.data.edition ? ["Edition", d.data.edition] : null,
    // Published is when the content first appeared; Updated shows only once it has changed since
    d.data.created ? ["Published", longDate(d.data.created)] : null,
    !d.data.created || d.data.created !== d.data.updated ? ["Updated", longDate(d.data.updated)] : null,
    d.data.reviewed ? ["Facts checked", longDate(d.data.reviewed)] : null,
  ].filter(Boolean)
  const item = ([k, v], wide = false) => `<div${wide ? ' class="wide"' : ""}><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`
  const all = pairs.map((p) => item(p))
  if (d.data.audience) all.push(item(["For", d.data.audience], true))
  return `<dl class="facts" aria-label="About this document">${all.join("")}</dl>`
}

// Outbound links are marked for the arrow; on the site (not absolute) they also open in a new tab, as every
// outbound link there does
const links = (html, absolute) => {
  const marked = classifyPdfLinks(html)
  return absolute ? marked : marked.replace(/<a\b(?=[^>]*\bclass="[^"]*\bext\b)(?=[^>]*\bhref="https?:)(?![^>]*\btarget=)([^>]*)>/g, '<a$1 target="_blank" rel="noopener">')
}

// The short version under the facts, when the document has one, with links that work from paper too
export const shortOf = (d, corpus, absolute = true) => (d.shortHtml?.length ? `<section class="short"><p class="short-label">The short version</p><ul>${d.shortHtml.map((h) => `<li>${bindExtArrows(links(relink(h, d, corpus, { absolute }).replace(/href="#/g, `href="${absolute ? SITE : ""}${d.url}#`), absolute))}</li>`).join("")}</ul></section>` : "")

// Keep the colophon with the last paginated section and distinguish outbound links in the print layout
export function pdfBody(d, corpus, absolute = true) {
  const body = bindExtArrows(links(relink(formFields(singleH1(d.html, d.title)), d, corpus, { absolute }), absolute))
  const note = fillNote(d)
  const colophon = `© neon1 LLC (neon1.tech). Shared under CC BY-ND 4.0: copy and share it word for word with credit.${note ? ` ${esc(note)}` : ""} The latest version is at <a href="${SITE}${d.url}">${esc(`neon1.tech${d.url}`)}</a>.`
  return `${keepFields(body)}<p class="colophon">${colophon}</p>`
}

// The photograph at the head of page 1, by document, then by type. Each is a free photo under the Unsplash License
// (no permission or credit needed; credits kept in media/docs/CREDITS.md). It sets the scene the way a proposal
// deck's cover does, then fades into the page so the words start on white
export const COVERS = {
  id: {
    "templates-proposal": "proposal", "forms-intake": "intake", "forms-publication-permission": "permission",
    "templates-services-agreement": "agreement", "templates-business-associate-agreement": "agreement", "templates-care-plan": "agreement", "policy-service-agreement": "agreement", "templates-partner-responsibilities": "agreement",
    "guides-use-case-networks": "networks", "guides-use-case-security-awareness": "security", "guides-use-case-security-readiness": "security", "policy-security": "security",
    "guides-use-case-custom-software": "software", "guides-use-case-workflows": "workflows", "guides-use-case-tech-support": "support",
    "guides-use-case-cloud": "cloud", "guides-use-case-modernization": "cloud", "guides-password-manager-for-family": "family",
    "case-answers-in-seconds": "software", "case-intake-out-of-the-inbox": "workflows", "case-one-view-of-the-shop": "casestudy", "case-two-offices-off-local-servers": "networks",
    "case-security-for-non-security-people": "security", "case-cameras-to-grandmas-email": "family", "case-where-neon1-started": "desk", "case-free-work-before-neon1": "conversation",
  },
  type: { form: "conversation", example: "conversation", template: "proposal", "case-study": "casestudy", guide: "guide", policy: "policy", standard: "policy", page: "desk", faq: "desk", comparison: "desk" },
}
export const coverOf = (d) => process.env.KC_NOPHOTO ? null : COVERS.id[d.id] ?? COVERS.id[d.data.example_of] ?? COVERS.type[d.type] ?? null

// The month and year a version was issued, as a form's revision line has it: "November 2026"
const issued = (iso) => (iso ? new Date(`${String(iso).slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }) : "")
export const versionLine = (d) => [d.data.edition ? `Version ${d.data.edition}` : "", issued(d.data.updated)].filter(Boolean).join(", ")

// Page 1's head: the cover photograph fading to white, the logo over it, then the kind of document, its title, and
// its one-line summary. The version and date go in the footer, where forms and agreements keep them. On the site
// (absolute: false, links relative) the body is a div, since the page around it has its own main
export function sheetBody(d, corpus, logo, { absolute = true } = {}) {
  const shelf = corpus.manifest.shelves[d.section].label
  const kind = d.type === "page" ? shelf : TYPE_LABELS[d.type] ?? d.type
  const cover = coverOf(d)
  const src = cover ? `${absolute ? "../src/app/public" : ""}/media/docs/${cover}.jpg`.replace("public//", "public/") : ""
  return `<header class="letterhead cover${cover ? " has-photo" : ""}">
    ${cover ? `<img class="cover-photo" src="${src}" alt="">` : ""}
    <div class="brand">${logo}</div>
    <div class="titles">
      ${d.data.fictional ? '<p class="flag">Fictional example</p>' : ""}
      <p class="kind">${esc(kind)}</p>
      <h1>${esc(d.title)}</h1>
      <p class="summary">${esc(d.summary)}</p>
    </div>
  </header>
  ${shortOf(d, corpus, absolute)}
  ${absolute ? `<main class="doc">${pdfBody(d, corpus, absolute)}</main>` : `<div class="doc">${pdfBody(d, corpus, absolute)}</div>`}`
}

// Running footer on every page, as on neon1's letters: the document centered in italics, the slogan in
// green under it, and the page number at the right. Chromium draws it in its own frame, so styles are inline and
// Figtree comes from the copy make knowledge-pdf installs (knowledge/fonts)
// Agreements that two parties sign on paper carry both parties' initials on every page, so no page can be swapped
// after signing. Signed electronically in 1NEON, the signature's fingerprint of the exact text does that instead
export const INITIALED = new Map([["templates-services-agreement", "Client"], ["templates-business-associate-agreement", "Covered entity"], ["templates-care-plan", "Client"]])

export function footerHtml(d) {
  const version = versionLine(d)
  return `<div style="width:100%;margin:0 0.75in;display:grid;grid-template-columns:1fr auto 1fr;align-items:end;font-family:Figtree,Helvetica,sans-serif;font-size:7.5pt;color:#59625c;">
    <span>${INITIALED.has(d.id) ? `<span style="display:inline-grid;grid-template-columns:auto auto 0.5in auto 0.5in;gap:4pt;align-items:end;font-size:7pt;white-space:nowrap;"><b>Initials</b> ${esc(INITIALED.get(d.id))} <span style="border-bottom:0.6pt solid #59625c;height:12pt;"></span> neon1 <span style="border-bottom:0.6pt solid #59625c;height:12pt;"></span></span>` : `<span style="white-space:nowrap;">neon1 ${esc(TYPE_LABELS[d.type] ?? "")} · ${esc(d.title)}<br>${esc(version)}</span>`}</span>
    <span style="text-align:center;line-height:1.45;"><b style="color:#246F38;font-style:italic;">1 is glad to be of service.</b></span>
    <span style="text-align:right;white-space:nowrap;">Page <span class="pageNumber"></span> of <span class="totalPages"></span></span>
  </div>`
}

// Page breaks that keep ideas whole. The page is laid out at the printed width, then each section (an h2 and
// what follows it) is checked against where the pages fall: a section that would split, but fits on one page,
// moves to a new page when that leaves at most a third of a page empty. Inside a section longer than a page,
// each h3 group gets the same test with a quarter page. Anything else flows, so space isn't wasted.
// Measures match @page in print.css: Letter, 7in wide, 9.5in tall inside the margins, at 96 px an inch
export const PAGE_W = 8.5 * 96, PAGE_H = 9.5 * 96
// Page 1 has no top margin (@page :first in print.css), so it holds this much more than the pages after it
export const COVER_LEAD = 0.65 * 96
export function paginate({ H, lead = 0, snug = false, compact = false }) {
  document.body.classList.toggle("compact", compact)
  const main = document.querySelector("main")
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
  const top = (el) => el.getBoundingClientRect().top + scrollY - lead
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
    const end = () => main.getBoundingClientRect().bottom + scrollY - lead + shift
    for (const el of [...main.querySelectorAll(".fresh")].reverse()) {
      if ((end() % H) / H >= 0.25) break
      const push = Number(el.dataset.push)
      if (Math.ceil((end() - push) / H) >= Math.ceil(end() / H)) break
      el.classList.remove("fresh")
      shift -= push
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
