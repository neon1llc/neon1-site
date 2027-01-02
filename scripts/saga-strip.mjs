// scripts/saga-strip.mjs - Draws Saga's strip of months from the dated rows of the document, so the chart cannot disagree with the list.
// One mark for each entry at its date, a range as a bar, years under the strip, and "neon1 LLC formed" the one labeled point. Gray is what
// was there before neon1 LLC was formed, green is the work since, as in the landing's drawings (DESIGN.md, Depth). Marks that would touch
// stack upward. Every size is an svg attribute, since the page's policy allows no inline style, and the words (the label and the years) are
// HTML laid out on the same percentages, so they stay 12px however narrow the strip is drawn. Nothing waits on a script. Assistive
// technology gets one image (an empty element carrying the text alternative) and the whole svg is hidden from it: axe's nested-interactive
// flags links inside an image or a hidden group even at tabindex -1, and the list below says the same as the marks.

import { esc } from "./knowledge-lib.mjs"

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
const MON = `(${MONTHS.join("|")})`
// A month name's index, January as 0
const at = (name) => MONTHS.indexOf(name)

// Where an entry sits, in months since year 0 (March 2026 = 2026 * 12 + 2): a day is its place in the month (and `half`, the middle of the half-month it falls in, where the strip draws it), a month alone is its middle,
// and a range runs from the start of its first month to the end of its last. The When column's own wording, so a new shape fails the build
export function parseWhen(when) {
  const t = String(when).replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim()
  let m
  if ((m = new RegExp(`^${MON} (\\d{1,2}), (\\d{4})$`).exec(t))) {
    const days = new Date(Date.UTC(+m[3], at(m[1]) + 1, 0)).getUTCDate()
    if (+m[2] < 1 || +m[2] > days) throw new Error(`saga: invalid day in "${t}"`)
    return { from: +m[3] * 12 + at(m[1]) + (+m[2] - 0.5) / days, to: null, half: +m[3] * 12 + at(m[1]) + (+m[2] <= 15 ? 0.25 : 0.75), id: `${m[3]}-${String(at(m[1]) + 1).padStart(2, "0")}-${String(m[2]).padStart(2, "0")}` }
  }
  if ((m = new RegExp(`^${MON} (\\d{4})$`).exec(t))) return { from: +m[2] * 12 + at(m[1]) + 0.5, to: null, id: `${m[2]}-${String(at(m[1]) + 1).padStart(2, "0")}` }
  if ((m = new RegExp(`^${MON} to ${MON} (\\d{4})$`).exec(t))) {
    if (at(m[2]) < at(m[1])) throw new Error(`saga: reversed range in "${t}"`)
    return { from: +m[3] * 12 + at(m[1]), to: +m[3] * 12 + at(m[2]) + 1, id: `${m[3]}-${String(at(m[1]) + 1).padStart(2, "0")}` }
  }
  if ((m = new RegExp(`^${MON} (\\d{4}) to ${MON} (\\d{4})$`).exec(t))) {
    if (+m[4] * 12 + at(m[3]) < +m[2] * 12 + at(m[1])) throw new Error(`saga: reversed range in "${t}"`)
    return { from: +m[2] * 12 + at(m[1]), to: +m[4] * 12 + at(m[3]) + 1, id: `${m[2]}-${String(at(m[1]) + 1).padStart(2, "0")}` }
  }
  throw new Error(`saga: cannot place "${t}" on the strip; the When column takes "Month D, YYYY", "Month YYYY", "Month to Month YYYY" or "Month YYYY to Month YYYY"`)
}

const PM = 12      // user units for a month
const R = 2.8      // a point's radius; a bar is as thick as a point is wide
const PITCH = 7.6  // one lane
const GAP = 1.4    // what marks keep between them
const BASE = 5     // under the lowest lane, room for the baseline and its ticks
const TOP = 3

// Each entry with its place and the address its mark and its list item share. Entries on one day take -2, -3 after the first
export function place(entries) {
  const seen = new Map()
  return entries.map((e) => {
    const p = parseWhen(e.when)
    const n = (seen.get(p.id) ?? 0) + 1
    seen.set(p.id, n)
    return { ...e, ...p, id: `saga-${p.id}${n > 1 ? `-${n}` : ""}` }
  })
}

// The strip over placed entries ({ when, what, mark, from, to, id } from place); origin and end are the first and last month drawn, in parseWhen's units
export function sagaStrip(placed, { origin, end, alt }) {
  const months = end - origin + 1
  const W = months * PM
  const marks = placed.map((m) => ({ ...m, x0: (m.from - origin) * PM, x1: m.to === null ? null : (m.to - origin) * PM }))
  const formed = marks.find((m) => m.mark)
  // A single day is drawn in its half-month's column (days 1 to 15, 16 to the end), so stacks stand straight on an even grid; ranges and
  // the formed mark keep their exact dates. A column that falls on the formed line moves just clear of it
  for (const m of marks) {
    if (m.x1 !== null || m.mark || m.half === undefined) continue
    m.x0 = (m.half - origin) * PM
    const clear = R + 3
    if (Math.abs(m.x0 - formed.x0) < clear) m.x0 = formed.x0 + (m.x0 < formed.x0 ? -clear : clear)
  }
  if (!formed) throw new Error("saga: no entry is marked (neon1 LLC formed) for the strip")
  // Ranges first, so they sit on the baseline; then points by date. Each takes the lowest lane with room
  const order = [...marks.filter((m) => m.x1 !== null).sort((a, b) => a.x0 - b.x0), ...marks.filter((m) => m.x1 === null).sort((a, b) => a.x0 - b.x0)]
  const lanes = []
  for (const m of order) {
    const r = m.mark ? R + 1 : R
    const a = m.x1 === null ? m.x0 - r : m.x0
    const b = m.x1 === null ? m.x0 + r : Math.max(m.x1, m.x0 + 2 * R)
    let lane = lanes.findIndex((taken) => taken.every(([c, d]) => b + GAP <= c || a - GAP >= d))
    if (lane < 0) lane = lanes.push([]) - 1
    lanes[lane].push([a, b])
    m.lane = lane
    m.a = a
    m.b = b
  }
  const H = TOP + lanes.length * PITCH + BASE
  const cy = (lane) => +(H - BASE - lane * PITCH - PITCH / 2).toFixed(2)
  const f = (n) => +n.toFixed(2)
  const pct = (x) => f((x / W) * 100)

  // Months on the baseline, years as taller ticks with a faint rule up the strip
  const first = origin
  const ticks = []
  for (let i = 0; i <= months; i++) {
    const x = f(i * PM), year = (first + i) % 12 === 0
    if (year && i > 0 && i < months) ticks.push(`<path class="kc-yr-rule" d="M${x} ${TOP}V${H - 1}"/>`)
    ticks.push(`<path class="kc-mo-tick" d="M${x} ${H - 1}v${year ? -4 : -2}"/>`)
  }
  const shapes = [...marks].sort((a, b) => a.x0 - b.x0).map((m) => {
    const plain = (html) => html.replace(/<[^>]+>/g, "").replace(/&(amp|lt|gt|quot|#39);/g, (_, e) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" })[e])
    const label = esc(`${plain(m.when)} · ${plain(m.what)}`)
    const y = cy(m.lane)
    const era = m.mark ? "is-mark" : m.x0 < formed.x0 ? "is-before" : "is-after"
    const body = m.x1 === null
      ? `<circle class="kc-mk" cx="${f(m.x0)}" cy="${y}" r="${m.mark ? R + 1 : R}"/>`
      : `<rect class="kc-mk" x="${f(m.x0)}" y="${f(y - R)}" width="${f(Math.max(m.x1 - m.x0, 2 * R))}" height="${2 * R}" rx="${R}"/>`
    // The press target is the mark's own lane and a little to each side, so a thin bar or a lone point still takes a finger
    const hx = f(m.a - GAP / 2), hw = f(m.b - m.a + GAP)
    return `<a class="kc-mark ${era}" href="#${m.id}" tabindex="-1"><title>${label}</title><rect class="kc-hit" x="${hx}" y="${f(y - PITCH / 2)}" width="${hw}" height="${PITCH}"/>${body}</a>`
  })
  // The label's x and the year labels' x, as shares of the strip, which the HTML rows below and above use for their gaps
  const years = []
  for (let i = 0; i < months; i++) if (i === 0 || (first + i) % 12 === 0) years.push({ y: Math.floor((first + i) / 12), x: i * PM })
  const gap = (w) => `<svg class="kc-gap" width="${w}%" height="1" aria-hidden="true" focusable="false"></svg>`
  const yearRow = years.map((y, i) => `<span class="kc-yr">${y.y}</span>${i < years.length - 1 ? gap(pct(years[i + 1].x - y.x)) : ""}`).join("")
  const flagRule = `<path class="kc-formed-rule" d="M${f(formed.x0)} ${TOP}V${H - BASE}"/>`
  return `<figure class="kc-strip">
<span class="kc-sr" role="img" aria-label="${esc(alt)}"></span>
<div class="kc-strip-flag" aria-hidden="true">${gap(pct(formed.x0))}<span>neon1 LLC formed</span></div>
<svg class="kc-strip-svg" viewBox="0 0 ${f(W)} ${H}" aria-hidden="true">${ticks.join("")}<path class="kc-baseline" d="M0 ${H - 1}H${f(W)}"/>${flagRule}${shapes.join("")}</svg>
<div class="kc-strip-years" aria-hidden="true">${yearRow}</div>
</figure>`
}
