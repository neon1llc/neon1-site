// scripts/whats-new-lib.mjs - The "What's new" page (/knowledge/company/whats-new/): one feed of releases, updated
// documents, and hand-listed updates, newest day first, back to the first commits. scripts/knowledge.mjs calls
// feedBody() with the releases gathered by releases-lib.mjs, the corpus documents, and scripts/whats-new-external.json.
// Releases and documents are never typed here, so the page can't drift from GitHub or the corpus.

import { esc, longDate, classifyLinks, bindExtArrows, BASE, SITE } from "./knowledge-lib.mjs"
import { releaseUrl } from "./releases-lib.mjs"
import { historyUrl } from "./release-links.mjs"

// The day neon1.tech went back up (the 2025 landing page was restored on 2026-11-05). Releases and hand-listed
// updates reach further back; documents count from here
export const SINCE = "2026-11-05"

// More documents than this on one day fold into a single line, so a corpus-wide edit doesn't bury the releases
const FOLD_AT = 6
const OPEN_DAYS = 7
const MONTH_FOLD_AT = 3

export const WHATS_NEW_URL = `${BASE}company/whats-new/`


// ---- Turning sources into one list of items ----

// Plain version order, newest last
const cmp = (a, b) => {
  const p = (v) => v.replace(/^v/, "").split(".").map(Number)
  const [x, y] = [p(a), p(b)]
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]
  return 0
}

// One item per product per day: the newest version that day, and how many shipped. Pre-releases drop out.
// notes ({ "repo@version": text }) says what an early release changed, on its row
export function releaseItems(all, notes = {}) {
  const byKey = new Map()
  for (const r of all) {
    if (r.version.includes("-") || !r.date) continue
    const key = `${r.date}|${r.repo}`
    if (!byKey.has(key)) byKey.set(key, { kind: "release", date: r.date, repo: r.repo, name: r.name, runs: [] })
    byKey.get(key).runs.push(r)
  }
  return [...byKey.values()].map(({ runs, ...it }) => {
    const top = runs.sort((a, b) => cmp(b.version, a.version))[0]
    const note = notes[`${it.repo}@${top.version}`]
    // The day's older versions, each with its own address
    const earlier = runs.slice(1).map((r) => ({ version: r.version, tagged: r.tagged, heading: r.heading }))
    return { ...it, version: top.version, tagged: top.tagged, heading: top.heading, earlier, ...(note ? { note } : {}) }
  })
}

// Corpus documents updated since SINCE. A document is new for its first week (NEW_DAYS from the day it was written), and
// updated after that, so a page written weeks ago doesn't read as new each time it's edited
const NEW_DAYS = 7
const days = (a, b) => (Date.parse(b) - Date.parse(a)) / 86400000
export function docItems(docs) {
  return docs
    .filter((d) => d.data.updated && d.data.updated >= SINCE)
    .map((d) => ({ kind: "doc", date: d.data.updated, title: d.title, url: d.url, source: d.source, fresh: (d.data.created || "") >= SINCE && days(d.data.created, d.data.updated) <= NEW_DAYS }))
}

// Entries of the hand-kept file: { date, source, title, url }. Anything malformed fails the build rather than showing half a row
export function externalItems(list) {
  return list.map((e, i) => {
    for (const k of ["date", "source", "title", "url"]) if (!e[k]) throw new Error(`whats-new-external.json item ${i} has no ${k}`)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date)) throw new Error(`whats-new-external.json item ${i} has a date that is not YYYY-MM-DD`)
    if (!/^https:\/\//.test(e.url)) throw new Error(`whats-new-external.json item ${i} needs an https url`)
    return { kind: "external", ...e }
  })
}


// ---- The page ----

// Newest day first; inside a day: releases, then outside updates, then documents
const ORDER = { release: 0, external: 1, doc: 2 }
const label = (i) => i.name || i.source || i.title
export function groupByDay(items) {
  const days = new Map()
  for (const it of items) (days.get(it.date) ?? days.set(it.date, []).get(it.date)).push(it)
  return [...days.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, list]) => ({ date, list: list.sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || label(a).localeCompare(label(b))) }))
}

// One row. Each version links to its own release; a document links to its page, and "updated" to its changes
const versionLink = (it, r, text) => `<a href="${esc(releaseUrl({ ...r, repo: it.repo }))}">${esc(text)}</a>`
function itemHtml(it) {
  if (it.kind === "release") {
    const also = it.earlier?.length ? `<span class="kc-new-n"> · also ${it.earlier.map((r) => versionLink(it, r, r.version)).join(", ")}</span>` : ""
    return `<li>${versionLink(it, it, `${it.name} ${it.version}`)}${also}${it.note ? `<span class="kc-new-n"> · ${esc(it.note)}</span>` : ""}</li>`
  }
  if (it.kind === "external") return `<li><a href="${esc(it.url)}">${esc(it.source)}: ${esc(it.title)}</a></li>`
  const state = it.fresh ? "new" : it.source ? `<a href="${esc(historyUrl(it.source))}">updated</a>` : "updated"
  return `<li><a href="${esc(it.url)}">${esc(it.title)}</a><span class="kc-new-n"> · ${state}</span></li>`
}

// One day: its date as a heading, then its items; a long run of documents folds
function dayHtml({ date, list }) {
  const docs = list.filter((i) => i.kind === "doc")
  const rest = list.filter((i) => i.kind !== "doc")
  const folded = docs.length > FOLD_AT
  const docHtml = folded
    ? `\n<details class="n1-fold kc-fold kc-new-docs"><summary>${docs.length} documents updated</summary><ul class="kc-new-list">${docs.map(itemHtml).join("")}</ul></details>`
    : ""
  const shown = [...rest, ...(folded ? [] : docs)]
  return `<section class="kc-new-day" aria-labelledby="d-${date}">
<h3 id="d-${date}">${longDate(date)}</h3>
${shown.length ? `<ul class="kc-new-list">${shown.map(itemHtml).join("")}</ul>` : ""}${docHtml}
</section>`
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
// "Month YYYY" for an ISO date
export const monthLabel = (iso) => `${MONTHS[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}`

// The body docMain wraps: one heading per month, days under it. sections feeds docMain's contents list
export function feedBody(items) {
  const days = groupByDay(items)
  const months = []
  for (const d of days) {
    const key = d.date.slice(0, 7)
    if (!months.length || months.at(-1).key !== key) months.push({ key, label: monthLabel(d.date), days: [] })
    months.at(-1).days.push(d)
  }
  // The newest OPEN_DAYS days stay open. In a month with more days than that leaves room for, the rest fold under one
  // line, so a busy month doesn't push every older month a long scroll down. A few leftover days aren't worth a fold
  let room = OPEN_DAYS
  const html = months.map((m) => {
    const open = m.days.slice(0, room), rest = m.days.slice(room)
    room -= open.length
    const body = rest.length > MONTH_FOLD_AT
      ? `${open.map(dayHtml).join("\n")}\n<details class="n1-fold kc-fold kc-new-month"><summary>${rest.length} ${open.length ? "earlier days" : "days"}</summary>\n${rest.map(dayHtml).join("\n")}\n</details>`
      : m.days.map(dayHtml).join("\n")
    return `<h2 id="m-${m.key}">${m.label}</h2>\n${body}`
  }).join("\n\n")
  return { html: `<div data-close-all>\n${bindExtArrows(classifyLinks(html))}\n</div>`, sections: months.map((m) => ({ heading: m.label, key: `m-${m.key}` })), latest: days[0]?.date, first: days.at(-1)?.date }
}

// The What's new page's structured data
export const whatsNewLd = (updated) => ({ "@type": "CollectionPage", "@id": `${SITE}${WHATS_NEW_URL}#page`, url: `${SITE}${WHATS_NEW_URL}`, name: "What's new at neon1", inLanguage: "en-US", ...(updated ? { dateModified: updated } : {}) })
