// scripts/pdf-fields.mjs - Makes the blanks and checklist boxes of a printed document real PDF form fields, so the
// download can be typed into in any PDF reader, and js/blanks.js can fill it with what was typed on the page.
// Chromium writes no form fields but does write a link annotation exactly where a link is drawn, so each place gets an
// empty link first (mark, run in the page) and each link becomes a field after printing (addFields).

import { createRequire } from "node:module"

const require = createRequire(new URL("../knowledge/package.json", import.meta.url))
const PLACE = "https://field.invalid/"

// In the print page: every blank and box, numbered in document order, which is the order js/blanks.js counts them in
export function mark(place) {
  const link = (host, kind, n, style) => {
    const a = document.createElement("a")
    a.href = `${place}${kind}${n}`
    a.style.cssText = `position:absolute;${style}`
    host.style.position = "relative"
    host.append(a)
  }
  const found = document.querySelectorAll("main .blank, main input[type=checkbox], main .f")
  found.forEach((el, n) => {
    if (el.matches("input")) link(el.closest("li"), "c", n, "left:0;top:2.5pt;width:11pt;height:11pt")
    // A labelled field takes one box over all its ruled lines
    else if (el.matches(".f")) {
      el.style.position = "relative"
      const top = el.querySelector(".f-line")?.offsetTop ?? 0
      link(el, "m", n, `left:0;right:0;top:${top}px;bottom:0`)
    } else link(el, el.closest("td") ? "m" : "f", n, "left:0;right:0;top:0;bottom:0")
  })
  return found.length
}

// places: how many mark() found. Fewer fields than that would put typed words in the wrong places, so the build stops
export async function addFields(bytes, places) {
  const { PDFDocument, PDFName } = require("pdf-lib")
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false })
  const form = pdf.getForm()
  let made = 0
  for (const page of pdf.getPages()) {
    const annots = page.node.Annots()
    for (let i = (annots?.size() ?? 0) - 1; i >= 0; i--) {
      const annot = pdf.context.lookup(annots.get(i))
      const uri = annot.lookup(PDFName.of("A"))?.lookup(PDFName.of("URI"))?.decodeText()
      if (!uri?.startsWith(PLACE)) continue
      const [x1, y1, x2, y2] = annot.lookup(PDFName.of("Rect")).asArray().map((v) => v.asNumber())
      annots.remove(i)
      const name = uri.slice(PLACE.length)
      const box = { x: x1, y: y1, width: x2 - x1, height: y2 - y1, borderWidth: 0, backgroundColor: undefined, borderColor: undefined }
      if (name.startsWith("c")) form.createCheckBox(name).addToPage(page, box)
      else {
        const field = form.createTextField(name)
        if (name.startsWith("m")) field.enableMultiline()
        field.addToPage(page, box)
        field.setFontSize(9)
      }
      made++
    }
  }
  if (made !== places) throw new Error(`pdf-fields: ${made} fields for ${places} places`)
  return made ? await pdf.save({ updateFieldAppearances: true }) : bytes
}

export { PLACE }
