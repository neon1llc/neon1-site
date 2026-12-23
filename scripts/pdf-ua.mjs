// scripts/pdf-ua.mjs - Finishes a PDF that Chromium printed with tagged: true so it meets PDF/UA-1 (ISO 14289-1).
// knowledge-pdf.mjs runs every Knowledge Center PDF through finishPdfUA before writing it.
//
// Chromium (Skia) already writes the structure tree, /Lang, the title, an outline, and a tab order. What it leaves out,
// and this adds, each a failure veraPDF's PDF/UA-1 profile reports on an untouched print:
//   - The XMP metadata stream with dc:title and the PDF/UA identifier (ISO 14289-1 5, 7.1).
//   - Artifact marks: backgrounds, borders, rules, list marks, and the running footer are painted outside any marked
//     content, so each run of untagged painting is wrapped in /Artifact BMC ... EMC (7.1, Matterhorn 01-001).
//   - A role map for PDF 2.0 types (Strong, Em, Aside) onto PDF 1.7's standard ones (7.1, Matterhorn 02-001).
//   - LBody around a list item's contents (7.2, Matterhorn 16-003).
//   - A table cell Chromium dropped because nothing in it painted (a cell to write in), put back as an empty TD in its
//     column, found from the other cells' Headers (7.2, Matterhorn 15-003).
//   - /Contents on each link annotation, the link's own text from the page (7.18.1, 7.18.5, Matterhorn 28-004).
// The same additions that WeasyPrint (pdf_variant pdf/ua-1), Typst, Prince (pdf-profile: PDF/UA-1), and LibreOffice's
// PDF/UA export make. No dependencies: Skia writes a classic xref table with no object streams, which this reads and
// writes whole. Anything else (an xref stream, an encrypted file) is refused rather than guessed at.

import { inflateSync, deflateSync } from "node:zlib"

// ---- Values: numbers and strings keep their source text, so an untouched value is written back byte for byte

const NUM = (v) => ({ t: "num", v: String(v) })
const NAME = (v) => ({ t: "name", v })
const REF = (n, g = 0) => ({ t: "ref", n, g })
const DICT = (entries = []) => ({ t: "dict", m: new Map(entries) })
const isName = (v, n) => v?.t === "name" && (n === undefined || v.v === n)
const isRef = (v) => v?.t === "ref"
const isDict = (v) => v?.t === "dict"
const DELIM = new Set([..."()<>[]{}/%"])
const WS = new Set([0, 9, 10, 12, 13, 32])

// A text string: ASCII as a literal, anything else as UTF-16BE hex with its byte order mark
export function pdfString(s) {
  if (/^[\x20-\x7e]*$/.test(s)) return { t: "str", raw: `(${s.replace(/[\\()]/g, "\\$&")})` }
  const b = [0xfe, 0xff]
  for (const ch of s) {
    const c = ch.codePointAt(0)
    if (c > 0xffff) { const h = 0xd800 + ((c - 0x10000) >> 10), l = 0xdc00 + ((c - 0x10000) & 0x3ff); b.push(h >> 8, h & 255, l >> 8, l & 255) }
    else b.push(c >> 8, c & 255)
  }
  return { t: "str", raw: `<${Buffer.from(b).toString("hex").toUpperCase()}>` }
}

// A string's text, decoding literal escapes, hex, and UTF-16BE
export function textOf(v) {
  if (!v || v.t !== "str") return ""
  let bytes
  if (v.raw[0] === "<") bytes = Buffer.from(v.raw.slice(1, -1).replace(/\s/g, "").padEnd(Math.ceil(v.raw.slice(1, -1).replace(/\s/g, "").length / 2) * 2, "0"), "hex")
  else {
    const out = [], s = v.raw.slice(1, -1)
    for (let i = 0; i < s.length; i++) {
      const c = s[i]
      if (c !== "\\") { out.push(s.charCodeAt(i) & 255); continue }
      const n = s[++i]
      const esc = { n: 10, r: 13, t: 9, b: 8, f: 12, "(": 40, ")": 41, "\\": 92 }[n]
      if (esc !== undefined) out.push(esc)
      else if (/[0-7]/.test(n)) { let o = n; while (o.length < 3 && /[0-7]/.test(s[i + 1])) o += s[++i]; out.push(parseInt(o, 8) & 255) }
      else if (n === "\r") { if (s[i + 1] === "\n") i++ }
      else if (n !== "\n") out.push(s.charCodeAt(i) & 255)
    }
    bytes = Buffer.from(out)
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return bytes.subarray(2).swap16().toString("utf16le")
  return bytes.toString("latin1")
}

class Lexer {
  constructor(s, pos = 0) { this.s = s; this.pos = pos }
  skip() {
    const s = this.s
    for (;;) {
      while (this.pos < s.length && WS.has(s.charCodeAt(this.pos))) this.pos++
      if (s[this.pos] !== "%") return
      while (this.pos < s.length && s[this.pos] !== "\n" && s[this.pos] !== "\r") this.pos++
    }
  }
  // The next token's text and where it started
  token() {
    this.skip()
    const s = this.s, start = this.pos, c = s[start]
    if (start >= s.length) return null
    if (c === "(") {
      let depth = 0, i = start
      for (; i < s.length; i++) {
        if (s[i] === "\\") { i++; continue }
        if (s[i] === "(") depth++
        else if (s[i] === ")" && --depth === 0) break
      }
      this.pos = i + 1
      return { text: s.slice(start, this.pos), start }
    }
    if (c === "<" && s[start + 1] === "<") { this.pos += 2; return { text: "<<", start } }
    if (c === ">" && s[start + 1] === ">") { this.pos += 2; return { text: ">>", start } }
    if (c === "<") { this.pos = s.indexOf(">", start) + 1; return { text: s.slice(start, this.pos), start } }
    if ("[]{}".includes(c)) { this.pos++; return { text: c, start } }
    let i = start + 1
    while (i < s.length && !WS.has(s.charCodeAt(i)) && !DELIM.has(s[i])) i++
    this.pos = i
    return { text: s.slice(start, i), start }
  }
  // One value; a number followed by a number and R is a reference
  value(tok = this.token()) {
    const t = tok.text
    if (t === "<<") {
      const d = DICT()
      for (;;) {
        const k = this.token()
        if (k.text === ">>") return d
        d.m.set(k.text.slice(1), this.value())
      }
    }
    if (t === "[") {
      const a = []
      for (;;) {
        const k = this.token()
        if (k.text === "]") return a
        a.push(this.value(k))
      }
    }
    if (t[0] === "/") return NAME(t.slice(1))
    if (t[0] === "(" || t[0] === "<") return { t: "str", raw: t }
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(t)) {
      if (/^\d+$/.test(t)) {
        const save = this.pos
        const g = this.token(), r = g && this.token()
        if (g && r && /^\d+$/.test(g.text) && r.text === "R") return REF(Number(t), Number(g.text))
        this.pos = save
      }
      return NUM(t)
    }
    return { t: "kw", v: t }
  }
}

function write(v) {
  if (Array.isArray(v)) return `[${v.map(write).join(" ")}]`
  switch (v.t) {
    case "num": return v.v
    case "name": return `/${v.v}`
    case "ref": return `${v.n} ${v.g} R`
    case "str": return v.raw
    case "kw": return v.v
    case "dict": return `<<${[...v.m].map(([k, x]) => `/${k} ${write(x)}`).join("\n")}>>`
  }
  throw new Error(`pdf-ua: can't write ${JSON.stringify(v)}`)
}

// ---- The file: every object read through the xref table, and written back whole with a fresh one

class Pdf {
  constructor(buf) {
    this.buf = buf
    const s = (this.s = buf.toString("latin1"))
    const at = s.lastIndexOf("startxref")
    if (at < 0) throw new Error("pdf-ua: no startxref")
    let off = Number(/startxref\s+(\d+)/.exec(s.slice(at))[1])
    if (!s.startsWith("xref", off)) throw new Error("pdf-ua: only a classic xref table is supported")
    this.offsets = new Map()
    this.trailer = null
    while (off !== undefined) {
      const lx = new Lexer(s, off + 4)
      for (;;) {
        const a = lx.token()
        if (a.text === "trailer") break
        const count = Number(lx.token().text)
        let n = Number(a.text)
        lx.skip()
        for (let i = 0; i < count; i++, n++) {
          const e = s.slice(lx.pos, lx.pos + 20)
          lx.pos += 20
          if (e[17] === "n" && !this.offsets.has(n)) this.offsets.set(n, Number(e.slice(0, 10)))
        }
      }
      const tr = lx.value()
      this.trailer ??= tr
      if (tr.m.has("Encrypt")) throw new Error("pdf-ua: encrypted PDFs are not supported")
      off = tr.m.has("Prev") ? Number(tr.m.get("Prev").v) : undefined
    }
    this.objects = new Map()
    for (const [n, o] of this.offsets) this.objects.set(n, this.read(o))
    this.next = Math.max(...this.objects.keys()) + 1
  }
  read(off) {
    const lx = new Lexer(this.s, off)
    lx.token(); const g = Number(lx.token().text); lx.token()
    const value = lx.value()
    const save = lx.pos
    const k = lx.token()
    if (k?.text !== "stream") { lx.pos = save; return { g, value, stream: null } }
    let p = lx.pos
    if (this.s[p] === "\r") p++
    if (this.s[p] === "\n") p++
    const len = this.deref(value.m.get("Length"))
    return { g, value, stream: this.buf.subarray(p, p + Number(len.v)) }
  }
  deref(v) {
    if (!isRef(v)) return v
    const o = this.objects?.get(v.n)
    if (o) return o.value
    return this.read(this.offsets.get(v.n)).value
  }
  add(value, stream = null) {
    const n = this.next++
    this.objects.set(n, { g: 0, value, stream })
    return REF(n)
  }
  // A stream's bytes, inflated when it is Flate-compressed and nothing else; null when it can't be read
  data(n) {
    const o = this.objects.get(n)
    const f = this.deref(o.value.m.get("Filter"))
    if (!f) return o.stream
    const fs = Array.isArray(f) ? f : [f]
    if (fs.length !== 1 || !isName(fs[0], "FlateDecode") || o.value.m.has("DecodeParms")) return null
    return inflateSync(o.stream)
  }
  setData(n, bytes) {
    const o = this.objects.get(n)
    o.stream = deflateSync(bytes)
    o.value.m.set("Filter", NAME("FlateDecode"))
    o.value.m.delete("DecodeParms")
  }
  save() {
    const parts = [Buffer.from("%PDF-1.7\n%\xe2\xe3\xcf\xd3\n", "latin1")]
    let len = parts[0].length
    const offs = new Map()
    const push = (b) => { parts.push(b); len += b.length }
    for (const n of [...this.objects.keys()].sort((a, b) => a - b)) {
      const o = this.objects.get(n)
      offs.set(n, len)
      if (o.stream) {
        o.value.m.set("Length", NUM(o.stream.length))
        push(Buffer.from(`${n} ${o.g} obj\n${write(o.value)}\nstream\n`, "latin1"))
        push(o.stream)
        push(Buffer.from("\nendstream\nendobj\n", "latin1"))
      } else push(Buffer.from(`${n} ${o.g} obj\n${write(o.value)}\nendobj\n`, "latin1"))
    }
    const size = this.next
    let xref = `xref\n0 ${size}\n0000000000 65535 f \n`
    for (let n = 1; n < size; n++) xref += offs.has(n) ? `${String(offs.get(n)).padStart(10, "0")} ${String(this.objects.get(n).g).padStart(5, "0")} n \n` : "0000000000 00000 f \n"
    const trailer = DICT([["Size", NUM(size)], ["Root", this.trailer.m.get("Root")]])
    if (this.trailer.m.has("Info")) trailer.m.set("Info", this.trailer.m.get("Info"))
    if (this.trailer.m.has("ID")) trailer.m.set("ID", this.trailer.m.get("ID"))
    push(Buffer.from(`${xref}trailer\n${write(trailer)}\nstartxref\n${len}\n%%EOF\n`, "latin1"))
    return Buffer.concat(parts)
  }
}

// ---- Structure

// ISO 32000-1 14.8.4's standard structure types; anything else needs a role map entry
const STANDARD = new Set(("Document Part Art Sect Div BlockQuote Caption TOC TOCI Index NonStruct Private P H H1 H2 H3 H4 H5 H6 " +
  "L LI Lbl LBody Table TR TH TD THead TBody TFoot Span Quote Note Reference BibEntry Code Link Annot Ruby RB RT RP Warichu WT WP " +
  "Figure Formula Form").split(" "))
// PDF 2.0's types that Chromium writes, onto their nearest PDF 1.7 type
const ROLES = { Strong: "Span", Em: "Span", Sub: "Span", Aside: "Div", Title: "P", FENote: "Note", DocumentFragment: "Div", Artifact: "NonStruct" }

// Every structure element in document order, with its parent, as [ref or null, dict, parent dict]
function elements(pdf) {
  const root = pdf.deref(pdf.deref(pdf.trailer.m.get("Root")).m.get("StructTreeRoot"))
  const out = []
  const visit = (k, parent) => {
    if (Array.isArray(k)) return k.forEach((x) => visit(x, parent))
    const d = pdf.deref(k)
    if (!isDict(d) || !d.m.has("S")) return
    out.push({ ref: isRef(k) ? k : null, d, parent })
    if (d.m.has("K")) visit(d.m.get("K"), d)
  }
  if (root?.m.has("K")) visit(root.m.get("K"), root)
  return { root, out }
}

const kidsOf = (d) => { const k = d.m.get("K"); return k === undefined ? [] : Array.isArray(k) ? k : [k] }
const typeOf = (pdf, k) => { const d = pdf.deref(k); return isDict(d) && d.m.has("S") ? d.m.get("S").v : null }

// Every value in the parent tree, so an element that moves can be repointed: [array or holder, index]
function parentTreeSlots(pdf, root) {
  const slots = []
  const visit = (node) => {
    node = pdf.deref(node)
    if (!isDict(node)) return
    const nums = node.m.get("Nums")
    if (nums) for (let i = 1; i < nums.length; i += 2) {
      const v = pdf.deref(nums[i])
      if (Array.isArray(v)) v.forEach((_, j) => slots.push([v, j]))
      else slots.push([nums, i])
    }
    for (const kid of node.m.get("Kids") ?? []) visit(kid)
  }
  visit(root.m.get("ParentTree"))
  return slots
}

function roleMap(pdf, root, els) {
  const used = new Set(els.map((e) => e.d.m.get("S").v))
  const map = pdf.deref(root.m.get("RoleMap")) ?? DICT()
  let added = 0
  for (const s of used) if (!STANDARD.has(s) && !map.m.has(s)) { map.m.set(s, NAME(ROLES[s] ?? "NonStruct")); added++ }
  if (map.m.size) root.m.set("RoleMap", map)
  return added
}

// A list item holds a label and a body: everything that isn't the label moves into a new LBody
function listBodies(pdf, root, els) {
  const slots = parentTreeSlots(pdf, root)
  let added = 0
  for (const e of els) {
    if (e.d.m.get("S").v !== "LI" || !e.ref) continue
    const kids = kidsOf(e.d)
    const body = kids.filter((k) => !["Lbl", "LBody"].includes(typeOf(pdf, k)))
    if (!body.length) continue
    const lbody = DICT([["Type", NAME("StructElem")], ["S", NAME("LBody")], ["P", e.ref], ["K", body]])
    if (e.d.m.has("Pg")) lbody.m.set("Pg", e.d.m.get("Pg"))
    const ref = pdf.add(lbody)
    for (const k of body) { const d = pdf.deref(k); if (isDict(d) && d.m.has("S")) d.m.set("P", ref) }
    e.d.m.set("K", [...kids.filter((k) => !body.includes(k)), ref])
    // Marked content and annotations that belonged to the item now belong to its body
    for (const [arr, i] of slots) if (isRef(arr[i]) && arr[i].n === e.ref.n) arr[i] = ref
    added++
  }
  return added
}

// A cell's attribute value under the Table owner
function tableAttr(pdf, cell, key) {
  const a = pdf.deref(cell.m.get("A"))
  for (const x of Array.isArray(a) ? a : a ? [a] : []) {
    const d = pdf.deref(x)
    if (isDict(d) && d.m.has(key)) return pdf.deref(d.m.get(key))
  }
}

// Rows that span fewer columns than the table get back the empty cells Chromium left out, in their columns
function tableRows(pdf, els) {
  let added = 0
  for (const t of els.filter((e) => e.d.m.get("S").v === "Table")) {
    const rows = []
    const collect = (d) => { for (const k of kidsOf(d)) { const s = typeOf(pdf, k); if (s === "TR") rows.push({ ref: k, d: pdf.deref(k) }); else if (["THead", "TBody", "TFoot"].includes(s)) collect(pdf.deref(k)) } }
    collect(t.d)
    const cellsOf = (r) => kidsOf(r.d).filter((k) => ["TH", "TD"].includes(typeOf(pdf, k)))
    const span = (k) => Number(tableAttr(pdf, pdf.deref(k), "ColSpan")?.v ?? 1)
    const width = (r) => cellsOf(r).reduce((n, k) => n + span(k), 0)
    const cols = Math.max(0, ...rows.map(width))
    // Column header ids, by column, from the rows that are all headers. Chromium gives a header an ID only when a cell
    // names it, so a column whose cells all dropped out has none, and its new cell names no header
    const ids = []
    for (const r of rows) {
      const cells = cellsOf(r)
      if (!cells.length || cells.some((k) => typeOf(pdf, k) !== "TH")) continue
      let c = 0
      for (const k of cells) { const id = pdf.deref(pdf.deref(k).m.get("ID")); for (let i = 0; i < span(k); i++, c++) ids[c] ??= id ? textOf(id) : undefined }
    }
    for (const r of rows) {
      const short = cols - width(r)
      if (short <= 0 || !r.ref || !isRef(r.ref)) continue
      const cells = cellsOf(r)
      // Place each present cell in its column by its first column header; give up on the row if one can't be placed
      const at = new Map()
      let placed = true
      for (const k of cells) {
        const h = tableAttr(pdf, pdf.deref(k), "Headers")
        const col = (Array.isArray(h) ? h : []).map((x) => ids.indexOf(textOf(pdf.deref(x)))).find((i) => i >= 0)
        if (col === undefined || at.has(col) || span(k) !== 1) { placed = false; break }
        at.set(col, k)
      }
      const td = (col) => {
        const d = DICT([["Type", NAME("StructElem")], ["S", NAME("TD")], ["P", r.ref]])
        if (col !== undefined && ids[col]) d.m.set("A", DICT([["O", NAME("Table")], ["Headers", [pdfString(ids[col])]]]))
        added++
        return pdf.add(d)
      }
      const other = kidsOf(r.d).filter((k) => !cells.includes(k))
      if (placed) r.d.m.set("K", [...other, ...Array.from({ length: cols }, (_, c) => at.get(c) ?? td(c))])
      else r.d.m.set("K", [...kidsOf(r.d), ...Array.from({ length: short }, () => td())])
    }
  }
  return added
}

// Each link annotation's /Contents: the text of the page's link with its address, taken in order per address
function linkContents(pdf, root, els, links) {
  const byUri = new Map()
  for (const l of links) { if (!byUri.has(l.href)) byUri.set(l.href, []); byUri.get(l.href).push(l.text) }
  // StructParent number to element, for annotations
  const ptree = new Map()
  const visit = (node) => {
    node = pdf.deref(node)
    const nums = node?.m.get("Nums")
    if (nums) for (let i = 0; i < nums.length; i += 2) { const v = nums[i + 1]; if (isRef(v)) ptree.set(Number(nums[i].v), v.n) }
    for (const kid of node?.m.get("Kids") ?? []) visit(kid)
  }
  visit(root.m.get("ParentTree"))
  const annots = []
  for (const page of pagesOf(pdf)) for (const a of pdf.deref(page.m.get("Annots")) ?? []) {
    const d = pdf.deref(a)
    if (!isName(d.m.get("Subtype"), "Link") || d.m.has("Contents")) continue
    const act = pdf.deref(d.m.get("A"))
    const uri = isDict(act) && act.m.has("URI") ? textOf(pdf.deref(act.m.get("URI"))) : ""
    annots.push({ d, uri, el: d.m.has("StructParent") ? ptree.get(Number(d.m.get("StructParent").v)) : undefined })
  }
  // Link elements in document order, each taking the next text for its address
  const text = new Map()
  for (const e of els) {
    if (e.d.m.get("S").v !== "Link" || !e.ref) continue
    const mine = annots.filter((a) => a.el === e.ref.n)
    if (!mine.length) continue
    const queue = byUri.get(mine[0].uri)
    text.set(e.ref.n, queue?.length ? queue.shift() : undefined)
  }
  for (const a of annots) {
    const t = (a.el !== undefined && text.get(a.el)) || a.uri.replace(/^https?:\/\//, "").replace(/\/$/, "") || "Link"
    a.d.m.set("Contents", pdfString(t))
  }
  return annots.length
}

function pagesOf(pdf) {
  const out = []
  const visit = (node) => {
    const d = pdf.deref(node)
    if (isName(d.m.get("Type"), "Page")) out.push(d)
    else for (const k of pdf.deref(d.m.get("Kids")) ?? []) visit(k)
  }
  visit(pdf.deref(pdf.trailer.m.get("Root")).m.get("Pages"))
  return out
}

// ---- Artifacts

const PATH = new Set(["m", "re"])
const SHOW = new Set(["Tj", "TJ", "'", '"'])
const PAINT_ALONE = new Set(["Do", "sh", "BI"])

// Wraps each run of painting outside marked content in /Artifact BMC ... EMC. A run never straddles q/Q or BT/ET,
// never starts inside a path, and stops before any marked content. An XObject that carries marked content of its
// own is left out of a run (its insides are finished separately), so tagged content never sits inside an artifact
export function markArtifacts(bytes, tagged = () => false) {
  const s = bytes.toString("latin1")
  const lx = new Lexer(s)
  const inserts = []
  let mc = 0, q = 0, inText = false, open = null, operands = [], opStart = -1, runs = 0
  const begin = (at) => { inserts.push([at, "/Artifact BMC\n"]); open = { q, inText }; runs++ }
  const end = (at) => { if (open) { inserts.push([at, "\nEMC\n"]); open = null } }
  for (;;) {
    const tok = lx.token()
    if (!tok) break
    const t = tok.text
    const isOperand = t[0] === "/" || t[0] === "(" || t[0] === "<" || t === "[" || /^[+-]?(\d+\.?\d*|\.\d+)$/.test(t) || t === "true" || t === "false" || t === "null"
    if (isOperand) {
      if (opStart < 0) opStart = tok.start
      if (t === "[" || t === "<<") { lx.pos = tok.start; lx.value() }
      operands.push(s.slice(tok.start, lx.pos))
      continue
    }
    const at = opStart >= 0 ? opStart : tok.start
    const op = t
    if (op === "BDC" || op === "BMC") { end(at); mc++ }
    else if (op === "EMC") mc = Math.max(0, mc - 1)
    else if (op === "q") q++
    else if (op === "Q") { if (open && q - 1 < open.q) end(at); q-- }
    else if (op === "BT") { end(at); inText = true }
    else if (op === "ET") { if (open?.inText) end(at); inText = false }
    else if (mc === 0) {
      const name = operands.at(-1)
      if (op === "Do" && tagged(name)) end(at)
      else if (!open && (PATH.has(op) || SHOW.has(op) || PAINT_ALONE.has(op))) begin(at)
    }
    if (op === "BI") {
      // An inline image's data runs to EI
      const ei = /\sEI(?=[\s]|$)/g
      ei.lastIndex = lx.pos
      const m = ei.exec(s)
      lx.pos = m ? m.index + m[0].length : s.length
    }
    operands = []
    opStart = -1
  }
  end(s.length)
  if (!inserts.length) return { bytes, runs }
  let out = "", last = 0
  for (const [at, text] of inserts) { out += s.slice(last, at) + text; last = at }
  out += s.slice(last)
  return { bytes: Buffer.from(out, "latin1"), runs }
}

function artifacts(pdf) {
  const mcidCache = new Map()
  // Whether an XObject, or one it draws, holds marked content
  const holdsTags = (ref, seen = new Set()) => {
    if (!isRef(ref)) return false
    if (mcidCache.has(ref.n)) return mcidCache.get(ref.n)
    if (seen.has(ref.n)) return false
    seen.add(ref.n)
    const o = pdf.objects.get(ref.n)
    let has = false
    if (o?.stream && isName(o.value.m.get("Subtype"), "Form")) {
      const data = pdf.data(ref.n)
      has = data === null || /BDC|BMC/.test(data.toString("latin1"))
      if (!has) for (const v of xobjects(o.value).values()) if (holdsTags(v, seen)) { has = true; break }
    }
    mcidCache.set(ref.n, has)
    return has
  }
  const xobjects = (owner) => new Map([...(pdf.deref(pdf.deref(owner.m.get("Resources"))?.m.get("XObject"))?.m ?? new Map())].map(([k, v]) => [`/${k}`, v]))
  let runs = 0
  const done = new Set()
  const finish = (n, owner) => {
    if (done.has(n)) return
    done.add(n)
    const data = pdf.data(n)
    if (data === null) return
    const xo = xobjects(owner)
    const r = markArtifacts(data, (name) => holdsTags(xo.get(name)))
    if (r.runs) { pdf.setData(n, r.bytes); runs += r.runs }
    // Forms with marked content of their own get the same treatment inside
    for (const v of xo.values()) if (isRef(v) && holdsTags(v)) finish(v.n, pdf.objects.get(v.n).value)
  }
  for (const page of pagesOf(pdf)) {
    let c = page.m.get("Contents")
    if (Array.isArray(pdf.deref(c))) {
      // Several content streams become one, so a run can't be cut by a stream boundary
      const parts = pdf.deref(c).map((r) => pdf.data(r.n))
      if (parts.some((p) => p === null)) continue
      c = pdf.add(DICT(), Buffer.alloc(0))
      pdf.setData(c.n, Buffer.concat(parts.flatMap((p) => [p, Buffer.from("\n")])))
      page.m.set("Contents", c)
    }
    if (isRef(c)) finish(c.n, page)
  }
  return runs
}

// ---- Metadata

const xmlEsc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

function xmp({ title, lang, producer, creator, created }) {
  return `<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:dc="http://purl.org/dc/elements/1.1/"
    xmlns:pdf="http://ns.adobe.com/pdf/1.3/"
    xmlns:xmp="http://ns.adobe.com/xap/1.0/"
    xmlns:pdfuaid="http://www.aiim.org/pdfua/ns/id/">
   <dc:format>application/pdf</dc:format>
   <dc:title><rdf:Alt><rdf:li xml:lang="x-default">${xmlEsc(title)}</rdf:li></rdf:Alt></dc:title>
   <dc:language><rdf:Bag><rdf:li>${xmlEsc(lang)}</rdf:li></rdf:Bag></dc:language>
   <pdf:Producer>${xmlEsc(producer)}</pdf:Producer>
   <xmp:CreatorTool>${xmlEsc(creator)}</xmp:CreatorTool>${created ? `\n   <xmp:CreateDate>${created}</xmp:CreateDate>\n   <xmp:ModifyDate>${created}</xmp:ModifyDate>` : ""}
   <pdfuaid:part>1</pdfuaid:part>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`
}

// D:YYYYMMDDHHmmSS+HH'mm' to the ISO 8601 form XMP takes
const isoDate = (d) => { const m = /^D:(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})([+-]\d{2})'(\d{2})/.exec(d); return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}${m[7]}:${m[8]}` : "" }

// ---- The whole finish. links: the page's links in document order, as { href, text }
export function finishPdfUA(buf, { title, lang = "en", links = [] } = {}) {
  const pdf = new Pdf(buf)
  const catalog = pdf.deref(pdf.trailer.m.get("Root"))
  const info = pdf.deref(pdf.trailer.m.get("Info")) ?? DICT()
  if (!pdf.trailer.m.has("Info")) pdf.trailer.m.set("Info", pdf.add(info))
  title ||= textOf(pdf.deref(info.m.get("Title")))
  if (!title) throw new Error("pdf-ua: a PDF/UA document needs a title")
  info.m.set("Title", pdfString(title))
  if (!catalog.m.has("Lang")) catalog.m.set("Lang", pdfString(lang))
  lang = textOf(pdf.deref(catalog.m.get("Lang"))) || lang
  if (!pdf.deref(catalog.m.get("StructTreeRoot"))) throw new Error("pdf-ua: print with tagged: true; this PDF has no structure tree")
  catalog.m.set("MarkInfo", DICT([["Marked", { t: "kw", v: "true" }]]))
  const vp = pdf.deref(catalog.m.get("ViewerPreferences")) ?? DICT()
  vp.m.set("DisplayDocTitle", { t: "kw", v: "true" })
  catalog.m.set("ViewerPreferences", vp)

  const { root, out: els } = elements(pdf)
  const report = {
    roles: roleMap(pdf, root, els),
    lbody: listBodies(pdf, root, els),
    cells: tableRows(pdf, els),
    links: linkContents(pdf, root, els, links),
    artifacts: artifacts(pdf),
  }
  const meta = xmp({
    title, lang,
    producer: textOf(pdf.deref(info.m.get("Producer"))) || "neon1",
    creator: textOf(pdf.deref(info.m.get("Creator"))) || "neon1",
    created: isoDate(textOf(pdf.deref(info.m.get("CreationDate")))),
  })
  catalog.m.set("Metadata", pdf.add(DICT([["Type", NAME("Metadata")], ["Subtype", NAME("XML")]]), Buffer.from(meta, "utf8")))
  return { pdf: pdf.save(), report }
}
