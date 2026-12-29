// scripts/login-edges.mjs - What crosses an edge in a login box. It runs in the page, on whichever step is showing, so a product's own step pictures can use it too.
// Measured as drawn: the letters themselves, not the element that holds them.

/** Everything drawn in the box stays between its fields' left and right edges; the words over a field also clear its corners, and nothing overlaps */
export function edges(box) {
  const faults = [], short = (el) => (el.textContent.trim() || el.id || el.type || el.localName).slice(0, 30)
  const seen = (el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !el.closest(".sr, .visually-hidden, [data-off-screen]")
  const ink = (node) => { const range = document.createRange(); range.selectNodeContents(node); return [...range.getClientRects()].filter((r) => r.width > 1) }
  const form = box.querySelector("form") ?? box, at = form.getBoundingClientRect(), pad = getComputedStyle(form)
  const left = at.left + parseFloat(pad.paddingLeft), right = at.right - parseFloat(pad.paddingRight)
  const drawn = []
  const walk = document.createTreeWalker(box, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
  while (walk.nextNode()) {
    const node = walk.currentNode, el = node.nodeType === 3 ? node.parentElement : node
    if (el.closest("svg, .n1-logo") || !seen(el)) continue
    if (node.nodeType === 3) { if (node.data.trim()) drawn.push(...ink(node).map((r) => ({ el, r }))) }
    else if (el.matches("input, select, textarea, button, img, canvas")) drawn.push({ el, r: el.getBoundingClientRect(), control: true })
  }
  // A finger needs 44px, and a dropdown stands as tall as the fields around it
  for (const el of box.querySelectorAll(".n1-field > :is(input, select), .n1-go, .n1-or")) if (seen(el) && el.getBoundingClientRect().height < 43.5) faults.push(`"${short(el)}" is ${Math.round(el.getBoundingClientRect().height)}px tall, under 44`)
  for (const { el, r } of drawn) {
    if (r.right < -1000) continue // a field only bots see, kept far off the page
    if (r.left < left - 0.5) faults.push(`"${short(el)}" is ${(left - r.left).toFixed(1)}px past the left edge`)
    if (r.right > right + 0.5) faults.push(`"${short(el)}" is ${(r.right - right).toFixed(1)}px past the right edge`)
  }
  for (const field of box.querySelectorAll(".n1-field")) {
    const input = field.querySelector(":scope > :is(input, select)")
    if (!input || !seen(field)) continue
    const at = input.getBoundingClientRect(), corner = parseFloat(getComputedStyle(input).borderTopLeftRadius) || 0
    for (const { el, r } of drawn) if (el !== input && field.contains(el) && !el.contains(input) && !input.contains(el)) {
      if (r.left < at.left + corner - 0.5) faults.push(`"${short(el)}" starts over the field's left corner`)
      if (r.right > at.right - corner + 0.5) faults.push(`"${short(el)}" ends ${r.right > at.right ? "past the field" : "over the field's right corner"}`)
    }
    // The label and what stands beside it never meet
    const rects = (part) => drawn.filter(({ el }) => part?.contains(el)).map(({ r }) => r)
    for (const a of rects(field.querySelector(":scope > label"))) for (const b of rects(field.querySelector(":scope > .n1-aside"))) {
      if (a.right > b.left - 2 && a.left < b.right && a.bottom > b.top + 1 && a.top < b.bottom - 1) faults.push("the label runs into what is beside it")
    }
  }
  return [...new Set(faults)]
}
