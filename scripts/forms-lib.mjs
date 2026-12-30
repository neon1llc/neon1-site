// scripts/forms-lib.mjs - Fill-in fields for the knowledge center's forms and templates, on the page and in
// the PDF. The corpus writes a field as "**Label:** ____", several on one line for a row, a label with more
// "____" lines under it for a longer answer, and a signature block as a table whose first column names the
// lines (Name, Title, Signature, Date). Here those become labelled write-in lines: the label above its line,
// fields in a row sharing the width, a date shorter, a signature taller, and each party's block side by side.
// Anything else (a blank in the middle of a sentence, a table cell) stays as it was.


const BLANK = /<span class="blank"[^>]*><\/span>/
const TOKEN = /<strong>([^<]*)<\/strong>|<span class="blank"[^>]*><\/span>|<br\s*\/?>|\s+|[^<\s]+|<[^>]+>/g
const SIGN_ROWS = new Set(["name", "printed name", "title", "signature", "date", "initials", "organization", "company", "address", "notice address", "email"])

// Text helpers: tags stripped, a label without its trailing colon or period, and HTML-escaped text
const plain = (html) => html.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").trim()
const labelText = (s) => s.trim().replace(/[:.]\s*$/, "")
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c])


/** The kind of line a label wants: a date is short, a signature or initials tall, the rest ordinary */
export function fieldKind(label) {
  if (/signature|initials/i.test(label)) return "f-sig"
  if (/\bdate\b|^date|number$|^no\.?$/i.test(label)) return "f-short"
  return ""
}


/** One field: its label above, then one or more lines to write on (or the value already printed there) */
export function field(label, lines = 1, value = "") {
  const name = labelText(label)
  const kind = fieldKind(name)
  const wide = lines > 1 ? " f-wide" : ""
  const first = value
    ? `<span class="f-line f-filled"><span>${value}</span></span>`
    : `<span class="f-line" role="img" aria-label="${esc(name)}, to fill in"></span>`
  const more = '<span class="f-line" aria-hidden="true"></span>'.repeat(Math.max(0, lines - 1))
  return `<div class="f${kind ? ` ${kind}` : ""}${wide}"><span class="f-label">${name}</span>${first}${more}</div>`
}


/** A paragraph as fields, or undefined when it isn't only labels and blanks (or prose followed by lines) */
export function paragraphFields(inner) {
  const toks = inner.match(TOKEN) ?? []
  const kinds = toks.map((t) => (t.startsWith("<strong>") ? "L" : BLANK.test(t) ? "B" : /^(\s+|<br\s*\/?>)$/.test(t) ? "" : "T"))
  const seq = kinds.filter(Boolean).join("")
  // Labels, each followed by one or more blanks: a row of fields (a label with several lines spans the row)
  if (/^(LB+)+$/.test(seq)) {
    const out = []
    toks.forEach((t, i) => {
      if (kinds[i] === "L") out.push({ label: t.replace(/<\/?strong>/g, ""), lines: 0 })
      else if (kinds[i] === "B") out.at(-1).lines++
    })
    return `<div class="fields">${out.map((f) => field(f.label, f.lines)).join("")}</div>`
  }
  // A row where some labels already carry a short value ("**Prepared by:** Pradeep Tathineni"): printed on its line
  if (/^(L(B+|T+))+$/.test(seq) && seq.includes("B")) {
    const out = []
    toks.forEach((t, i) => {
      if (kinds[i] === "L") out.push({ label: t.replace(/<\/?strong>/g, ""), lines: 0, value: "" })
      else if (kinds[i] === "B") out.at(-1).lines++
      else if (out.length) out.at(-1).value += /^<br/.test(t) ? " " : t
    })
    if (out.every((f) => f.value.trim().length <= 60)) return `<div class="fields">${out.map((f) => field(f.label, Math.max(f.lines, 1), f.value.trim())).join("")}</div>`
  }
  // Prose (which may start with a bold lead-in) and then only lines: the prose, then a write-in area under it
  const cut = kinds.indexOf("B")
  // ...only when the lines start on a line of their own, so a blank ending a sentence stays inline
  if (/^[LT]+B+$/.test(seq) && seq.includes("T") && /\n/.test(toks[cut - 1] ?? "")) {
    const lines = (seq.match(/B+$/) ?? [""])[0].length
    const prose = toks.slice(0, cut).join("").trim()
    const area = '<span class="f-line" aria-hidden="true"></span>'.repeat(lines)
    return `<p>${prose}</p><div class="fields"><div class="f f-wide f-area" role="img" aria-label="lines to fill in">${area}</div></div>`
  }
  return undefined
}


/** A signature table (first column Name, Title, Signature, Date) as one block per party, side by side */
export function signTable(table) {
  const heads = [...table.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => m[1])
  const rows = [...table.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => c[1]))
    .filter((r) => r.length)
  if (!rows.length || heads.length < 2 || !rows.every((r) => SIGN_ROWS.has(plain(r[0]).toLowerCase()))) return undefined
  const parties = heads.slice(1).map((h, col) => {
    const fields = rows.map((r) => {
      const cell = r[col + 1] ?? ""
      return field(plain(r[0]), 1, BLANK.test(cell) || !plain(cell) ? "" : cell.trim())
    }).join("")
    return `<div class="sign"><p class="sign-party">${h}</p>${fields}</div>`
  })
  return `<div class="sign-blocks">${parties.join("")}</div>`
}


/** "____" alone on the line under a field or a lead-in is one more line to write on, but Markdown reads it as a
 * rule. Each such rule joins the paragraph above as a blank, so the field above gets its extra lines */
export function moreLines(html) {
  return html.replace(/<p>((?:(?!<\/p>)[\s\S])*)<\/p>((?:\s*<hr\s*\/?>)+)/g, (whole, inner, rules) => {
    if (!BLANK.test(inner) && !/:\s*$/.test(plain(inner))) return whole
    return `<p>${inner}${'\n<span class="blank"></span>'.repeat(rules.match(/<hr/g).length)}</p>`
  })
}

/** A blank alone in its paragraph, list item, or cell is a whole line to write on. A blank with words around it
 * ("within ____ days") stays in the sentence, which CSS can't tell apart, since :only-child ignores text */
export function lineBlanks(html) {
  return html.replace(/<(p|li|td)([^>]*)>(\s*)<span class="blank"([^>]*)><\/span>(\s*)<\/\1>/g,
    (m, tag, attrs, a, rest, b) => `<${tag}${attrs}>${a}<span class="blank blank-line"${rest}></span>${b}</${tag}>`)
    // (a checklist item's blank sits in the label beside its box)
    .replace(/(<label>\s*<input type="checkbox"[^>]*>\s*<span class="blank)("[^>]*><\/span>\s*<\/label>)/g, "$1 blank-line$2")
}

// One block of fields: its write-in fields hold spans only, so the first </div></div> closes it
const FIELDS = '<div class="fields">(?:<div class="f[^"]*"[^>]*>(?:(?!</div>)[\\s\\S])*</div>)+</div>'

/** Fields that end in a signature (name, title, signature, date) stay on one page, so no one signs a page apart
 * from the lines that say who signed */
export function signoff(html) {
  return html.replace(new RegExp(`(?:${FIELDS}\\s*){2,}`, "g"), (run) => {
    if (!run.includes("f-sig")) return run
    const tail = run.match(/\s*$/)[0]
    return `<div class="signoff">${run.trimEnd()}</div>${tail}`
  })
}

/** A choice printed as box characters ("☐ Yes ☐ No", a chosen one ☒) as boxes that can be ticked, drawn like a
 * checklist's. Choices in one cell or sentence are answers to one question (js/doc-model.js Check) */
export const boxes = (html) => html.replace(/(☐|☒)\s*/g, (m, c) => `<span class="check${c === "☒" ? " on" : ""}" role="img" aria-label="${c === "☒" ? "Chosen" : "Not chosen"}"></span>`)

/** Every field paragraph and signature table in a document's HTML, rebuilt as write-in fields */
export function formFields(html) {
  return signoff(lineBlanks(moreLines(boxes(html))
    .replace(/<table>[\s\S]*?<\/table>/g, (t) => signTable(t) ?? t)
    .replace(/<p>([\s\S]*?)<\/p>/g, (p, inner) => (BLANK.test(inner) ? paragraphFields(inner) ?? p : p))))
}
