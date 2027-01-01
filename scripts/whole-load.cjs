#!/usr/bin/env node
// scripts/whole-load.cjs - Every page arrives whole. Scripts, fonts, images, and fetches are held back, as on a slow
// link, and the screen is sampled every frame: whatever is on it at the first paint must be all that is ever on it,
// in the same places. Anything that appears, leaves, or moves afterwards fails. What is meant to arrive later is
// named in LATER below, with its reason. Usage: node scripts/whole-load.cjs [SITE_DIR] (needs Playwright)
const fs = require("fs"), path = require("path")
const { chromium } = require("playwright")
const { serve } = require("./static-server.cjs")

const root = path.resolve(process.argv[2] || path.join(__dirname, "../src/app/public"))
// What the edge sends for an unknown address (neon1-aws-core site/functions/site-router.js)
const NOT_FOUND = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>neon1 · not found</title><meta name="robots" content="noindex"><link rel="stylesheet" href="/shared/neon1.css"><link rel="stylesheet" href="/shared/not-found.css"></head><body><canvas id="rain" aria-hidden="true"></canvas><canvas id="lens" aria-hidden="true"></canvas><main class="nf glass glass-pane"><h1 class="glitch" data-text="404">404</h1><p>There\'s nothing at this address.<a href=/>Home</a><a href=/knowledge/>Knowledge Center</a><a href=/1NEON/>1NEON</a><a href=/#contact>Contact</a></main><script type="module" src="/shared/not-found.js"></script></body></html>'
const LATER = [
  "canvas", // the rain and other drawings behind the page
  "[data-amplify-ui], [data-amplify-consent]", // the privacy notice lies over the page and moves nothing
  ".n1chat-launch", // Neo's launcher fades in over the page
  ".pill-btn", // the landing pill fades in once its styles land
  ".pf-strip", // the landing's line of who the work is for turns by itself
  ".reveal", // the landing's designed entrance: the slogan rises into place
]
// Marks how far the browser reads before a script can hold it: the body's first script, or the end of main. A busy
// machine can paint a half-read file, which is not the first paint this check is about, so sampling starts at the mark.
const marked = (html) => {
  const body = html.indexOf("<body"), script = html.indexOf("<script", body), end = html.indexOf("</main>", body)
  // A form's sheet scripts, partway up, are not held (below), so its mark is at the end of main
  const at = script > 0 && script < end && !/sheet(-fit)?\.js/.test(html.slice(script, html.indexOf(">", script))) ? script : end
  return at < 0 ? html : html.slice(0, at) + "<i data-html-read hidden></i>" + html.slice(at)
}

// The first page under a folder, so each generated page type is sampled without naming a document that may move
const first = (dir) => {
  const under = path.join(root, dir)
  if (!fs.existsSync(under)) return null
  const name = fs.readdirSync(under, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()
    .find((n) => fs.existsSync(path.join(under, n, "index.html")))
  return name ? `/${dir}/${name}/` : null
}
// A long document, whose "On this page" list has sections under sections
const PAGES = ["/knowledge/forms/intake/", "/knowledge/templates/proposal/", "/nothing-here", "/", "/knowledge/", "/knowledge/company/whats-new/", "/knowledge/company/about/", first("knowledge"), "/blog/", first("blog")]
  .filter((u) => u && (u === "/nothing-here" || fs.existsSync(path.join(root, u.endsWith("/") ? u + "index.html" : u))))
const STATES = [{ id: "first-visit" }, { id: "saved-dark", look: ["sentinel", "dark"] }, { id: "saved-matrix", look: ["matrix", "dark"] }]

const SAMPLE = (later) => {
  const skip = later.join(",")
  window.__whole = { first: null, changes: new Map() }
  const seen = () => {
    const now = new Set()
    for (const el of document.body?.querySelectorAll("*") ?? []) {
      const text = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(" ").replace(/\s+/g, " ").trim()
      // (a form's blank has no words; in a table cell the editor makes the whole cell the field)
      const blank = el.matches(".kc-sheet .blank") && !el.closest("td")
      if (!text && !blank && !/^(img|svg|input|select|textarea|button|video|iframe)$/i.test(el.tagName)) continue
      if (el.closest(skip) || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
      // The words' own box, not the element's: what moves is what's read, whichever element the editor wraps it in
      let r = el.getBoundingClientRect()
      // (a box too small to see is a screen reader's words, not on the page)
      if (text && r.width >= 2 && r.height >= 2 && !/^(input|select|textarea|button)$/i.test(el.tagName)) {
        const boxes = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).flatMap((n) => { const range = document.createRange(); range.selectNodeContents(n); return [...range.getClientRects()] })
        if (boxes.length) r = new DOMRect(...(([x, y, right, bottom]) => [x, y, right - x, bottom - y])([Math.min(...boxes.map((b) => b.left)), Math.min(...boxes.map((b) => b.top)), Math.max(...boxes.map((b) => b.right)), Math.max(...boxes.map((b) => b.bottom))]))
      }
      if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.right <= 0 || r.top >= innerHeight || r.left >= innerWidth) continue
      // (text is told by its words and box: the editor draws a paragraph where the page had a span)
      // (of words, not the width: an editable line counts the space it wrapped at, and a re-wrap shows in the places below)
      now.add(blank ? `blank at ${Math.round(r.x)} ${Math.round(r.width)} wide` : `${text ? "text" : el.tagName.toLowerCase()} "${text.slice(0, 32)}" at ${Math.round(r.x)},${Math.round(r.y)} ${text ? "" : `${Math.round(r.width)}x`}${Math.round(r.height)}`)
    }
    return now
  }
  const t0 = performance.now()
  const tick = () => {
    const now = seen(), w = window.__whole, t = Math.round(performance.now() - t0)
    if (!w.first) { if (now.size && document.querySelector("[data-html-read]")) w.first = now }
    else {
      for (const s of now) if (!w.first.has(s) && !w.changes.has("+ " + s)) w.changes.set("+ " + s, t)
      for (const s of w.first) if (!now.has(s) && !w.changes.has("- " + s)) w.changes.set("- " + s, t)
    }
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}

;(async () => {
  const { base, server } = await serve(root, { missing: marked(NOT_FOUND), edit: (body, { html }) => (html ? marked(String(body)) : body) })
  const browser = await chromium.launch()
  const bad = []
  let loads = 0
  for (const url of PAGES) for (const state of STATES) for (const [width, height] of [[393, 800], [1440, 900]]) {
    // The Matrix landing is a moving scene (decoding letters, its own buttons once it starts), so it is not held to this
  if (url === "/" && state.id === "saved-matrix") continue
  const context = await browser.newContext({ viewport: { width, height } })
    if (state.look) await context.addInitScript(([s, m]) => { localStorage.setItem("neon1.style", s); localStorage.setItem("neon1.mode", m) }, state.look)
    await context.addInitScript(SAMPLE, LATER)
    const page = await context.newPage()
    await page.route("**/*", async (route) => {
      // Fonts are preloaded and not held: a late web font still swaps in, which this check does not cover
      // A form's two sheet scripts are not held either: the parser stops for them and the built page preloads them
      // ahead of its stylesheet (scripts/bundle.mjs), so they are there for the first paint
      if (!["document", "stylesheet", "font"].includes(route.request().resourceType()) && !/\/js\/sheet(-fit)?\.js$/.test(route.request().url())) await new Promise((ok) => setTimeout(ok, 700))
      route.continue().catch(() => {})
    })
    await page.goto(base + url, { waitUntil: "commit" })
    await page.waitForTimeout(6000)
    const found = await page.evaluate(() => ({ painted: !!window.__whole.first, changes: [...window.__whole.changes] }))
    // A thing that goes and comes back within 2px, saying the same, is a rounding of where it sits, not a move
    const near = (a, b) => { const [ka, na] = [a.replace(/-?\d+/g, "#"), a.match(/-?\d+/g)], [kb, nb] = [b.replace(/-?\d+/g, "#"), b.match(/-?\d+/g)]; return ka.slice(2) === kb.slice(2) && na?.every((n, i) => Math.abs(n - nb[i]) <= 2) }
    const all = found.changes.map(([s]) => s)
    found.changes = found.changes.filter(([s]) => !all.some((o) => o[0] !== s[0] && near(s, o)))
    const tag = `${url} ${state.id} ${width}`
    loads++
    if (!found.painted) bad.push(`${tag}: nothing was ever shown`)
    else if (found.changes.length) bad.push(`${tag}: ${found.changes.length} changes after first paint\n    ${found.changes.slice(0, 6).map(([s, t]) => `${t}ms ${s}`).join("\n    ")}`)
    await context.close()
  }
  // Someone coming back to a form they wrote on never sees the blank page first: its words wait for the editor
  for (const url of PAGES.filter((u) => /\/(forms|templates)\//.test(u))) for (const [width, height] of [[393, 800], [1440, 900]]) {
    const context = await browser.newContext({ viewport: { width, height } })
    const page = await context.newPage()
    await page.goto(base + url)
    await page.waitForSelector(".kc-sheet[data-ready]", { state: "attached" })
    await page.click(".kc-sheet .kc-title")
    await page.keyboard.type("Mine ")
    await page.waitForFunction(() => Object.keys(localStorage).some((k) => k.startsWith("neon1.fill.") && k !== "neon1.fill.view"))
    await context.addInitScript(() => {
      window.__early = 0
      const tick = () => {
        const sheet = document.querySelector(".kc-sheet")
        const words = sheet?.querySelector(".titles h1")
        if (words && !("ready" in sheet.dataset) && words.checkVisibility({ visibilityProperty: true, opacityProperty: true })) window.__early++
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
    await page.route("**/*.js", async (route) => {
      if (!/\/js\/sheet(-fit)?\.js$/.test(route.request().url())) await new Promise((ok) => setTimeout(ok, 150))
      route.continue().catch(() => {})
    })
    await page.reload()
    await page.waitForSelector(".kc-sheet[data-ready]", { state: "attached" })
    const found = await page.evaluate(() => ({ early: window.__early, mine: document.querySelector(".kc-sheet .kc-title").textContent.includes("Mine") }))
    loads++
    if (found.early || !found.mine) bad.push(`${url} returning ${width}: ${found.mine ? `the blank page showed for ${found.early} frames before the draft` : "the draft did not come back"}`)
    await context.close()
  }
  await browser.close()
  server.close()
  console.log(bad.length ? `whole-load: ${bad.length} of ${loads} loads came in pieces\n  ${bad.join("\n  ")}` : `whole-load: ${loads} loads arrived whole`)
  process.exit(bad.length ? 1 : 0)
})()
