// scripts/beside.mjs - Sets a document's supporting boxes (a tip, a note, an example, a quotation) beside the passage they
// follow. A box and the run of paragraphs and lists just before it, within one section, go into one .kc-beside: the words in
// .kc-beside-main, the box after them. A wide column draws the two side by side, starting level (css/knowledge.css); a phone and
// print keep them in the order written. A box with nothing before it in its section, or one that would stand taller than its
// passage, stays where it is.
const VOID = new Set(["br", "img", "hr", "input", "meta", "link", "source", "wbr", "col"])
const PROSE = /^<(p|ul|ol)[\s>]/
const BOX = /^<(aside class="callout|blockquote[\s>])/
const chars = (html) => html.replace(/<[^>]+>/g, "").length
// The side column holds about 40 characters a line where the words hold about 100
const fits = (box, run) => chars(box) / 40 <= run.reduce((n, b) => n + chars(b), 0) / 100 + 2

// The body's top-level pieces, in order: each element with all it holds, and the text between them
export function blocks(html) {
  const out = []
  let depth = 0, from = 0
  for (const m of html.matchAll(/<(\/?)([a-zA-Z][\w-]*)[^>]*?(\/?)>/g)) {
    const [tag, close, name, self] = m
    if (VOID.has(name.toLowerCase()) || self) continue
    if (!close) { if (!depth && m.index > from) { out.push(html.slice(from, m.index)); from = m.index } depth += 1; continue }
    depth -= 1
    if (!depth) { out.push(html.slice(from, m.index + tag.length)); from = m.index + tag.length }
  }
  if (from < html.length) out.push(html.slice(from))
  return out
}

export function beside(body) {
  const all = blocks(body), out = []
  for (const b of all) {
    if (!BOX.test(b)) { out.push(b); continue }
    // Back over the paragraphs and lists just before the box, and the blank text between them
    let at = out.length
    while (at > 0 && (PROSE.test(out[at - 1]) || !out[at - 1].trim())) at -= 1
    while (at < out.length && !out[at].trim()) at += 1
    const run = out.slice(at)
    if (!run.some((x) => PROSE.test(x)) || !fits(b, run)) { out.push(b); continue }
    out.length = at
    out.push(`<div class="kc-beside"><div class="kc-beside-main">${run.join("").trim()}</div>\n${b}</div>`)
  }
  return out.join("")
}

// A bulleted list of four or more short items, where each fits one line in half the words' width and none holds a list of
// its own, is marked to run in two columns on a computer (css/knowledge.css). Numbered steps and long items are left alone
const SHORT = 42
export function columns(body) {
  return blocks(body).map((b) => {
    if (!/^<ul[\s>]/.test(b) || /<(ul|ol)[\s>]/.test(b.slice(3))) return b
    const items = [...b.matchAll(/<li[\s>][\s\S]*?<\/li>/g)].map(([li]) => chars(li))
    if (items.length < 4 || items.some((n) => n > SHORT)) return b
    return b.replace(/^<ul(?: class="([^"]*)")?/, (m, c) => `<ul class="${c ? `${c} ` : ""}kc-cols"`)
  }).join("")
}
