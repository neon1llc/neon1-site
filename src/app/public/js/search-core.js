// src/app/public/js/search-core.js - The one search the Knowledge Center and the blog share, with no page code, so the browser and the
// tests run the same thing. Words, their endings, and typos are in js/search-words.js. It reads a search-index.json (scripts/knowledge-lib.mjs, indexEntry) and runs whole in the browser.
//
// How a page is ranked, with where each idea comes from:
//   - BM25F: a rare word counts for more than a common one, and a title or heading for more than the text (as Lunr and MiniSearch do)
//   - closeness: words that sit together in one passage count for more than the same words spread over a page (Meilisearch's
//     proximity rule; the short window follows Tao and Zhai, "An exploration of proximity measures in information retrieval", 2007)
//   - endings, unfinished words, and typos: an exact word counts most, then another ending, then a longer word it starts, then a
//     spelling one or two letters away, tried only when no page has the word as typed (Meilisearch's typo rule)
//   - passages: a page's best places are found one by one, each with its own link (Pagefind's sub-results)

import { STOP, SYNONYMS, distance, normalize, slips, stem, tokens } from "./search-words.js"

// Where a match counts most: the title, then a heading, then the summary, then the body. These are the BM25F
// field weights: a word in the title is worth as much as twenty in the body, before rarity and length are counted
export const WEIGHTS = { title: 20, heading: 6, summary: 4, body: 1 }
// BM25's two knobs: k1 says how fast repeats stop adding (a word 3 times is not 3 times as relevant), and b how
// much a long field is discounted against the average (a short title should not lose to a long page)
export const K1 = 1.2
export const LENGTH_B = { title: 0.3, heading: 0.05, summary: 0.5, body: 0.75 }
// The most repeats of a word one field can earn credit for, so a long page repeating a word doesn't outrank a
// title that says it once
export const TF_CAP = { title: 3, heading: 2, summary: 2, body: 5 }
// How much each kind of match counts beside the word itself. A phrase that means the same ("health information") is surer than a single
// word that does, and another ending of such a word ("hour" for "office hours") is the least sure
const KIND = { exact: 1, ending: 0.97, synonym: 0.9, looser: 0.9, phrase: 0.98, start: 0.5, typo: 0.8 }
// Closeness is worth up to this share of the most a query's words could score
const CLOSE = 0.6
// The widest stretch of words read as one passage, and how fast distance costs: words this far apart count half as close
const WINDOW = 40
const HALF = 12
// A page whose words sit at least this close together is about the search, even when no heading names it
const NEAR = 0.55
// How many places one page may offer
const PLACES = 5

// Templates, forms, and examples are what a reader fills in or copies, not usually what a question is after, so
// they rank a little lower than a guide or an answer with the same match
const BLANKS = new Set(["Template", "Form", "Filled-out example"])
const BLANK_PRIOR = 0.85
// "What is 1NEON" asks what a thing is. A policy about it names it too, but doesn't say what it is
const DEFINES = /^whats? /
const POLICY_PRIOR = 0.85
// A card on the home page is short, so its title weighs heavily. A guide that answers the question should still
// come first; the card keeps its full weight only when the search is its name
const CARD_PRIOR = 0.6
// A guide says how to do a thing; a case study says it was once done
const CASE_PRIOR = 0.95


// ---- The query ----

// The query as clauses. A clause is one thing to find: a phrase in quotes, a group of words that mean the same, or a word. `ways` are the
// phrases that satisfy it, `label` is how the reader wrote it
export function parseQuery(query) {
  const clauses = []
  let text = String(query ?? "")
  text = text.replace(/["\u201c\u201d]([^"\u201c\u201d]+)["\u201c\u201d]/g, (_, inner) => {
    const words = normalize(inner)
    if (words) clauses.push({ quoted: true, label: inner.trim(), ways: [words] })
    return " | "
  })
  let rest = ` ${text.split("|").map(normalize).filter(Boolean).join(" ")} `
  for (const group of SYNONYMS) {
    // Longest variant first, so "two factor" is taken whole
    // and every variant at once, so "how much does it cost" asks about price once
    const hits = [...group].sort((a, b) => b.length - a.length).filter((v) => rest.includes(` ${v} `) && (rest = rest.replaceAll(` ${v} `, " ")))
    if (hits.length) clauses.push({ label: hits.join(" "), typed: hits.length, ways: [...hits, ...group.filter((v) => !hits.includes(v))] })
  }
  const words = [...new Set(rest.split(" ").filter(Boolean))]
  const kept = words.filter((w) => !STOP.has(w))
  // A query made only of common words ("how", "what is") would otherwise match nothing, though titles such as
  // "How neon1 works" start with exactly those. Then the common words are the query
  for (const w of kept.length || clauses.length ? kept : words) clauses.push({ label: w, ways: [w], word: true })
  return clauses
}


// ---- The index ----

// Reads each text into words once, so a search only compares numbers, and measures the whole for BM25: how many pages there are and
// the average length of each field
export function prepare(index) {
  const ids = new Map(), vocabulary = []
  const read = (text) => {
    const list = tokens(text)
    const words = new Int32Array(list.length)
    list.forEach((t, i) => {
      if (!ids.has(t.w)) { ids.set(t.w, vocabulary.length); vocabulary.push(t.w) }
      words[i] = ids.get(t.w)
    })
    return { words, at: list, plain: ` ${list.map((t) => t.w).join(" ")} ` }
  }
  const entries = index.docs.map((doc) => {
    const sections = doc.k.map(([id, heading, text]) => ({ id, heading, text, h: read(heading), b: read(text) }))
    const title = read(doc.t), summary = read(`${doc.s} ${doc.sh} ${doc.ty}`)
    // The shelf and type, which name what a page is ("Policies"), so "AI policy" counts as about a policy
    const label = read(`${doc.sh} ${doc.ty}`)
    const sum = (part) => sections.reduce((n, s) => n + s[part].words.length, 0)
    return { doc, title, summary, label, sections, length: { title: title.words.length, summary: summary.words.length, heading: sum("h"), body: sum("b") } }
  })
  const n = entries.length
  const avg = Object.fromEntries(Object.keys(WEIGHTS).map((f) => [f, Math.max(1, entries.reduce((t, e) => t + e.length[f], 0) / Math.max(1, n))]))
  return { entries, avg, n, ids, vocabulary, stems: vocabulary.map(stem) }
}

// What each clause accepts, as word numbers: `one` maps a word to how much it counts, `runs` are phrases of several words. A word no
// page holds is tried with a letter or two changed, and `read` says what it was taken for
function compile(index, clause) {
  const { ids, vocabulary, stems } = index
  const one = new Map(), runs = []
  const accept = (id, weight) => { if (!(one.get(id) >= weight)) one.set(id, weight) }
  // A word itself and its other endings
  const forms = (word) => {
    const root = stem(word), found = []
    stems.forEach((s, id) => { if (s === root || vocabulary[id] === word) found.push([id, vocabulary[id] === word ? KIND.exact : KIND.ending]) })
    return found
  }
  clause.ways.forEach((way, i) => {
    const words = way.split(" "), scale = i < (clause.typed ?? 1) ? 1 : KIND.synonym
    if (words.length === 1) { for (const [id, w] of clause.quoted ? [[ids.get(way), 1]] : forms(way)) if (id !== undefined) accept(id, scale < 1 && w < 1 ? scale * KIND.looser : w * scale); return }
    const steps = words.map((w) => new Map(clause.quoted ? [[ids.get(w), 1]] : forms(w)))
    if (steps.every((s) => s.size && !s.has(undefined))) runs.push({ steps, weight: i < (clause.typed ?? 1) ? 1 : KIND.phrase })
  })
  let read = null
  if (clause.word) {
    const word = clause.ways[0]
    // Words it starts: "phish" finds "phishing". A word of up to three letters is taken as whole when some page has it, or "AI" would find
    // "aid" and "PO" would find "policy"
    if (word.length > 3 || !ids.has(word)) vocabulary.forEach((v, id) => { if (v.length > word.length && v.startsWith(word) && !one.has(id)) accept(id, ids.has(word) ? KIND.start : 0.9) })
    if (!one.size) {
      let limit = slips(word), near = []
      vocabulary.forEach((v, id) => {
        // Only the last letter apart is more likely another word ("employee", "employer") than a slip
        if (!limit || STOP.has(v) || (v.length === word.length && v.slice(0, -1) === word.slice(0, -1))) return
        const d = distance(word, v, limit)
        if (d === Infinity) return
        if (d < limit) { limit = d; near = [] }
        near.push(id)
      })
      if (near.length) {
        const uses = new Map(near.map((id) => [id, 0]))
        for (const e of index.entries) for (const s of e.sections) for (const w of s.b.words) if (uses.has(w)) uses.set(w, uses.get(w) + 1)
        const best = near.sort((a, b) => uses.get(b) - uses.get(a) || a - b)[0]
        read = vocabulary[best]
        for (const [id, w] of forms(read)) accept(id, w * KIND.typo)
      }
    }
  }
  return { one, runs, read }
}

// Where the clauses land in one text: [{ at, length, clause, weight }], in reading order
function hitsIn({ words }, compiled) {
  const hits = []
  for (let at = 0; at < words.length; at++) compiled.forEach(({ one, runs }, clause) => {
    let best = one.has(words[at]) ? { at, length: 1, clause, weight: one.get(words[at]) } : null
    for (const { steps, weight } of runs) {
      if (at + steps.length <= words.length && steps.every((s, i) => s.has(words[at + i])) && !(best?.weight > weight)) best = { at, length: steps.length, clause, weight }
    }
    if (best) hits.push(best)
  })
  return hits
}


// ---- Ranking ----

// How close n clauses stand when they span this many words: 1 when side by side, half when HALF words lie between them
const closeness = (span, n) => (n < 2 ? 1 : 1 / (1 + Math.max(0, span - n) / HALF))

// The good stretches of one section, best first: each window of nearby hits scores its clauses' rarity, times how close they stand.
// A clause named in the section's heading counts for every stretch under it
function stretches(section, hits, inHeading, idf) {
  const found = []
  const named = [...inHeading.keys()].reduce((t, c) => t + idf[c] * inHeading.get(c), 0)
  if (!hits.length) return inHeading.size ? [{ from: 0, to: 0, first: 0, last: -1, value: named, close: inHeading.size > 1 ? 1 : 0, covers: new Set(inHeading.keys()) }] : []
  for (let i = 0; i < hits.length; i++) {
    const has = new Map()
    let best = null
    for (let j = i; j < hits.length && hits[j].at + hits[j].length - hits[i].at <= WINDOW; j++) {
      const { clause, weight } = hits[j]
      if (!(has.get(clause) >= weight)) has.set(clause, weight); else if (j > i) continue
      const near = closeness(hits[j].at + hits[j].length - hits[i].at - (hits[j].length - 1), has.size)
      let sum = 0
      for (const [c, w] of has) sum += idf[c] * w
      const value = sum * near + named
      if (!best || value > best.value) best = { from: hits[i].at, to: hits[j].at + hits[j].length, first: i, last: j, value, body: sum * near, covers: new Set([...has.keys(), ...inHeading.keys()]) }
    }
    found.push(best)
  }
  found.sort((a, b) => b.value - a.value || a.from - b.from)
  const kept = []
  for (const s of found) if (!kept.some((k) => s.from < k.to && k.from < s.to)) kept.push(s)
  return kept
}

// Pages for a query, best first. A clause's score is idf * tf / (k1 + tf): idf makes a rare word count for more than a common one, and
// tf / (k1 + tf) climbs toward 1 as the word's weighted count grows. The page's closest stretch adds up to CLOSE more. The same query over
// the same pages always gives the same order. Every word must match; when nothing holds them all, the pages that hold the most come
// back and `relaxed` says so. `read` lists the words taken for another spelling
export function search(index, query) {
  let clauses = parseQuery(query)
  const nothing = { clauses, results: [], relaxed: false, read: [], unquoted: false, total: 0 }
  if (!clauses.length) return nothing
  let res = rank(index, clauses, query)
  // A phrase no page has is looked for as plain words instead, and the page says so
  if (clauses.some((c) => c.quoted) && (!res.results.length || res.relaxed)) {
    clauses = parseQuery(String(query).replace(/["\u201c\u201d]/g, " "))
    if (clauses.length) res = { ...rank(index, clauses, query), unquoted: true }
  }
  return res
}

function rank(index, clauses, query) {
  const { entries, avg, n } = index
  const compiled = clauses.map((c) => compile(index, c))
  const asked = normalize(query), defines = DEFINES.test(asked)
  const several = asked.includes(" ")

  // One pass over every text: where each clause lands, and its weighted count per page (BM25F's pseudo term frequency)
  const rows = entries.map((entry) => {
    const title = hitsIn(entry.title, compiled), summary = hitsIn(entry.summary, compiled), label = hitsIn(entry.label, compiled)
    const sections = entry.sections.map((s) => ({ s, h: hitsIn(s.h, compiled), b: hitsIn(s.b, compiled) }))
    // Each clause's count in each field, weighted and discounted by length, and how true to the query those matches are: the word itself,
    // another ending, another word for it, or a typo's reading
    const fields = { title: [title], summary: [summary], heading: sections.map((x) => x.h), body: sections.map((x) => x.b) }
    const tf = clauses.map(() => 0), quality = clauses.map(() => 0)
    for (const [f, lists] of Object.entries(fields)) {
      const count = clauses.map(() => 0), truest = clauses.map(() => 0)
      for (const hits of lists) for (const x of hits) { count[x.clause]++; truest[x.clause] = Math.max(truest[x.clause], x.weight) }
      const norm = 1 - LENGTH_B[f] + LENGTH_B[f] * (entry.length[f] / avg[f])
      count.forEach((k, c) => { const part = (WEIGHTS[f] * Math.min(k, TF_CAP[f])) / norm; tf[c] += part; quality[c] += part * truest[c] })
    }
    return { entry, title, summary, label, sections, tf, quality: quality.map((q, c) => (tf[c] ? q / tf[c] : 0)) }
  })
  const idf = clauses.map((_, c) => {
    const df = rows.filter((r) => r.tf[c] > 0).length
    return Math.log(1 + (n - df + 0.5) / (df + 0.5))
  })
  const ceiling = idf.reduce((a, b) => a + b, 0) || 1

  const scored = rows.filter((r) => r.tf.some((t) => t > 0)).map(({ entry, title, summary, label, sections, tf, quality }) => {
    const { doc } = entry
    const words = tf.reduce((t, x, c) => t + (idf[c] * quality[c] * x) / (K1 + x), 0)
    const inTitle = new Set(title.map((h) => h.clause))
    const places = sections.flatMap(({ s, h, b }) => {
      // A heading with nothing of its own under it opens a group, so what follows it answers better. A short heading that names the word is more about it than a long one
      const inHeading = new Map(h.map((x) => [x.clause, (1.6 * x.weight) / (1 + 0.05 * s.h.words.length)]))
      const whole = several && (s.h.plain === ` ${asked} ` ? 1.5 : s.h.plain.includes(` ${asked} `) ? 0.8 : s.b.plain.includes(` ${asked} `) ? 0.5 : 0)
      return stretches(s, b, inHeading, idf).map((x, i) => ({ ...x, section: s, hits: b, named: h, value: (x.value + (whole && !i ? whole * ceiling : 0)) * (s.text ? 1 : 0.5) }))
    }).sort((a, b) => b.value - a.value)
    // How near the page's words ever get, from 0 to 1: in its title, or in its best stretch. The page's title and shelf stand over every
    // stretch, so "proposal template" is close on the Proposal page of the Templates shelf
    const share = (set) => [...set].reduce((t, c) => t + idf[c], 0) / ceiling
    const span = title.length ? title.at(-1).at + title.at(-1).length - title[0].at : 0
    const near = Math.max(
      share(inTitle) * closeness(span, inTitle.size),
      0.9 * share(new Set(summary.map((h) => h.clause))),
      ...places.map((p) => {
        const under = new Set(p.hits.slice(p.first, p.last + 1).map((h) => h.clause)), extra = [...new Set([...p.covers, ...inTitle, ...label.map((h) => h.clause)])].filter((c) => !under.has(c))
        return Math.min(1, (p.body ?? 0) / ceiling + extra.reduce((t, c) => t + idf[c], 0) / ceiling)
      }), 0)
    // Whether the page is about the search rather than passing it by: the query words in its title or a heading carry at least half the
    // query's weight (rarity), so a common word can't decide it; or its words stand close together
    const names = new Set([...title, ...label, ...sections.flatMap((x) => x.h)].map((h) => h.clause))
    const about = share(names) >= 0.5 || (clauses.length > 1 && near >= NEAR)
    const prior = doc.sh === "Home page" && normalize(doc.t) !== asked ? CARD_PRIOR : BLANKS.has(doc.ty) ? BLANK_PRIOR : defines && doc.ty === "Policy" && !label.length ? POLICY_PRIOR : doc.ty === "Case study" ? CASE_PRIOR : 1
    const best = (words + CLOSE * ceiling * near) * prior
    return { entry, title, places, tf, all: tf.every((t) => t > 0), about, covered: share(tf.flatMap((t, c) => (t > 0 ? [c] : []))), total: best, similarity: Math.min(1, words / ceiling), near }
  })

  const byScore = (a, b) => b.total - a.total || a.entry.doc.t.localeCompare(b.entry.doc.t)
  const full = scored.filter((s) => s.all).sort(byScore)
  const relaxed = !full.length && scored.length > 0
  // When few pages hold every word, the nearest of the rest follow them
  const some = relaxed || (full.length < 3 && clauses.length > 2) ? scored.filter((s) => !s.all && (relaxed || s.covered >= 0.6)).sort(byScore).slice(0, relaxed ? Infinity : 5) : []
  const strength = (s) => (!s.all ? "weak" : s.about ? "strong" : "partial")
  const order = { strong: 0, partial: 1, weak: 2 }
  const results = [...full, ...some].map((s) => ({ s, strength: strength(s) })).sort((a, b) => order[a.strength] - order[b.strength]).map(({ s, strength }) => {
    const { doc } = s.entry
    const top = s.places[0]?.value ?? 0
    // The best place, then others nearly as good, one to a section
    const seen = new Set()
    const places = s.places.filter((p, i) => (!i || p.value >= top * 0.5) && !seen.has(p.section) && seen.add(p.section)).slice(0, PLACES).map((p) => placeOf(doc, p))
    if (!places.length) places.push({ url: doc.u, section: "", heading: [], before: [], match: mark(doc.s, hitsIn(tokensAsText(index, doc.s), compiled), tokens(doc.s)), after: [], text: "" })
    return { url: places[0].url, title: doc.t, titled: mark(doc.t, s.title, s.entry.title.at), shelf: doc.sh, type: doc.ty, draft: Boolean(doc.dr), on: doc.on ?? "", score: s.total, similarity: s.similarity, near: s.near, strength, section: places[0].section, places, missing: clauses.filter((_, c) => !(s.tf[c] > 0)).map((c) => c.label) }
  })
  return { clauses, results, relaxed, read: clauses.flatMap((c, i) => (compiled[i].read ? [{ from: c.label, to: compiled[i].read }] : [])), unquoted: false, total: full.length || some.length }
}

// A loose text read with the index's own word numbers
const tokensAsText = ({ ids }, text) => ({ words: tokens(text).map((t) => ids.get(t.w) ?? -1) })


// ---- Passages ----

// A text cut into the lines a reader sees: its paragraphs, list items, and table rows (the index keeps a line break between them), and the
// sentences of a long one
const SENTENCE = /[^.!?]+(?:[.!?]+(?!\s+["\u201c(]?[A-Z0-9])[^.!?]*)*[.!?]*["\u201d)]*\s*/g
export function linesOf(text) {
  const lines = []
  for (const m of text.matchAll(/[^\n]+/g)) {
    if (m[0].length <= 180) { lines.push({ from: m.index, to: m.index + m[0].length }); continue }
    for (const s of m[0].matchAll(SENTENCE)) lines.push({ from: m.index + s.index, to: m.index + s.index + s[0].trimEnd().length })
  }
  return lines.filter((l) => l.to > l.from)
}

// Text as parts, { text, hit }, so the page can mark the hits without reading anything as HTML
function mark(text, hits, at, from = 0, to = text.length) {
  const parts = []
  let last = from
  for (const h of hits) {
    const a = at[h.at].from, b = at[h.at + h.length - 1].to
    if (a < last || b > to) continue
    if (a > last) parts.push({ text: text.slice(last, a), hit: false })
    parts.push({ text: text.slice(a, b), hit: true })
    last = b
  }
  if (last < to) parts.push({ text: text.slice(last, to), hit: false })
  return parts
}
const CONTEXT = 120, MATCH = 260
const wordStart = (text, at) => { const sp = text.indexOf(" ", at); return sp === -1 ? at : sp + 1 }
const wordEnd = (text, at) => { const sp = text.lastIndexOf(" ", at); return sp === -1 ? at : sp }

// One place on a page: the lines that hold the match, the line above, and the line below, with every hit in them, and a link that opens there
function placeOf(doc, { section, hits, named, from, to, last }) {
  const { text } = section, at = section.b.at
  const url = doc.u + (section.id ? `#${section.id}` : "")
  const heading = mark(section.heading, named, section.h.at)
  if (!text) return { url, section: section.heading, heading, before: [], match: [], after: [], text: "" }
  const lines = linesOf(text)
  const start = last < 0 ? 0 : at[from].from, end = last < 0 ? 0 : at[to - 1].to
  const holds = (offset) => Math.max(0, lines.findIndex((l) => offset <= l.to))
  const i = holds(start), j = Math.max(i, holds(end))
  let a = lines[i].from, b = lines[j].to
  // A long match keeps the words around its hits
  let cutA = false, cutB = false
  if (b - a > MATCH) {
    const lead = Math.max(a, Math.min(start - 60, b - MATCH)), tail = Math.max(end + 40, lead + MATCH)
    if (lead > a + 20) { a = wordStart(text, lead); cutA = true }
    if (tail < b - 20) { b = wordEnd(text, tail); cutB = true }
  }
  const dots = (parts, lead, tail) => [...(lead ? [{ text: "\u2026 ", hit: false }] : []), ...parts, ...(tail ? [{ text: " \u2026", hit: false }] : [])]
  let before = [], after = []
  if (i > 0) {
    const l = lines[i - 1], cut = l.to - l.from > CONTEXT
    before = dots(mark(text, hits, at, cut ? wordStart(text, l.to - CONTEXT) : l.from, l.to), cut, false)
  }
  if (j < lines.length - 1) {
    const l = lines[j + 1], cut = l.to - l.from > CONTEXT
    after = dots(mark(text, hits, at, l.from, cut ? wordEnd(text, l.from + CONTEXT) : l.to), false, cut)
  }
  // The line to open at: the one with the first hit, or one cell of it in a table row
  let line = text.slice(lines[i].from, lines[i].to), offset = start - lines[i].from
  for (const cell of line.split(" \u00b7 ")) { if (offset <= cell.length) { line = cell; break } offset -= cell.length + 3 }
  return { url, section: section.heading, heading, before, match: dots(mark(text, hits, at, a, b), cutA, cutB), after, text: last < 0 ? "" : line }
}

// A link's address with the browser's own "go to this text" ending (a text fragment), so a result opens at its line and not only at its
// heading. It is a no-op where the words aren't found, and it never leaves the browser
export function toText(url, line) {
  const words = line.trim().split(/\s+/).filter(Boolean)
  if (words.length < 2) return url
  const safe = (list) => encodeURIComponent(list.join(" ")).replace(/-/g, "%2D")
  const ends = words.length > 12 ? `${safe(words.slice(0, 5))},${safe(words.slice(-5))}` : safe(words)
  return `${url}${url.includes("#") ? "" : "#"}:~:text=${ends}`
}
